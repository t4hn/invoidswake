import { describe, expect, it } from 'vitest';
import type {
  BioSpeciesKind,
  HostileArchetypeId,
  SimulationInput,
  StasisSpecimenMetadata,
} from '../../types/universe';
import { adminSpawnFaunaNearShip, adminTeleportHomeDocked } from '../admin';
import { BIO_COLOR_VARIANTS, FAUNA_COLOR_VARIANTS } from '../colorVariants';
import { pickBioColorVariant, spawnDebugBioNearShip } from '../ecology';
import {
  createUniverseState,
  getCurrentSector,
  updateSimulation,
} from '../engine';
import {
  createSectorHostiles,
  getHostileSpec,
  pickFaunaColorVariant,
} from '../hostiles';
import {
  addSpecimenPodToShipHold,
  getInventoryItemDef,
  isCargoSlotLocked,
  offloadAllShipCargoToWarehouse,
  toggleLockedInventoryItem,
  transferShipSlotToWarehouse,
  transferStoredSpecimenToShip,
} from '../inventory';
import { SeededRng } from '../prng';
import {
  collectSectorScanContacts,
  tickScannerRuntime,
  triggerSensorPulse,
} from '../scanner';
import { getActiveOwnedShip, getEffectiveShipSpec } from '../ships';
import {
  CURRENT_SAVE_VERSION,
  DEFAULT_SAVED_OPTIONS,
  exportSaveJson,
  importSaveJson,
} from '../storage';
import { generateSector } from '../worldGen';
import {
  BIO_SPECIES_PROFILES,
  CONTAINMENT_CLOSE_RANGE,
  getSpecimenLockKey,
  HOSTILE_CAPTURE_HULL_THRESHOLD,
  HOSTILE_FAUNA_PROFILES,
  STASIS_SPECIMEN_POD_ITEM_ID,
} from '../xenobiology';

const IDLE_INPUT: SimulationInput = {
  moveX: 0,
  moveY: 0,
  shiftBoostHeld: false,
  cruiseToggleJustPressed: false,
  miningBeamHeld: false,
};

describe('Xenobiology Pass 1: Wildlife, Scale Hierarchy, Scanning, Containment & Save Persistence', () => {
  it('defines deterministic weighted color morphs for all 7 docile and 7 hostile wildlife species', () => {
    const bioSpecies: BioSpeciesKind[] = [
      'VOID_LEVIATHAN',
      'CORONA_MANTA',
      'ASTEROID_SWARMER',
      'AETHER_JELLY',
      'GLACIAL_NAUTILUS',
      'PRISM_STRIDER',
      'SOLAR_DRIFTER',
    ];
    const hostileFauna: HostileArchetypeId[] = [
      'VOID_MITE',
      'PLASMA_WASP',
      'CRAG_LEECH',
      'RIFT_STALKER',
      'SPORE_MEDUSA',
      'ABYSSAL_HYDRA',
      'SOLAR_BEHEMOTH',
    ];

    for (const sp of bioSpecies) {
      const variants = BIO_COLOR_VARIANTS[sp];
      expect(variants.length).toBeGreaterThanOrEqual(4);
      expect(variants.some((v) => v.rarity === 'COMMON')).toBe(true);
      expect(variants.some((v) => v.rarity === 'UNCOMMON')).toBe(true);
      expect(variants.some((v) => v.rarity === 'RARE')).toBe(true);
      expect(variants.some((v) => v.rarity === 'APEX')).toBe(true);
      expect(BIO_SPECIES_PROFILES[sp]).toBeDefined();

      // Determinism check
      const pickA = pickBioColorVariant(sp, new SeededRng(4242));
      const pickB = pickBioColorVariant(sp, new SeededRng(4242));
      expect(pickA.id).toBe(pickB.id);
    }

    for (const arch of hostileFauna) {
      const variants = FAUNA_COLOR_VARIANTS[arch];
      expect(variants?.length).toBeGreaterThanOrEqual(4);
      expect(variants?.some((v) => v.rarity === 'COMMON')).toBe(true);
      expect(variants?.some((v) => v.rarity === 'UNCOMMON')).toBe(true);
      expect(variants?.some((v) => v.rarity === 'RARE')).toBe(true);
      expect(variants?.some((v) => v.rarity === 'APEX')).toBe(true);
      expect(HOSTILE_FAUNA_PROFILES[arch]).toBeDefined();

      const pickA = pickFaunaColorVariant(arch, new SeededRng(9001));
      const pickB = pickFaunaColorVariant(arch, new SeededRng(9001));
      expect(pickA?.id).toBe(pickB?.id);
    }
  });

  it('enforces a clear visual sprite scale and hitbox hierarchy across lethal xenos from swarmers to colossal apex predators', () => {
    const mite = getHostileSpec('VOID_MITE');
    const wasp = getHostileSpec('PLASMA_WASP');
    const leech = getHostileSpec('CRAG_LEECH');
    const stalker = getHostileSpec('RIFT_STALKER');
    const medusa = getHostileSpec('SPORE_MEDUSA');
    const hydra = getHostileSpec('ABYSSAL_HYDRA');
    const behemoth = getHostileSpec('SOLAR_BEHEMOTH');

    // Visual drawWidth progression
    expect(mite.drawWidth).toBeLessThan(wasp.drawWidth);
    expect(wasp.drawWidth).toBeLessThan(leech.drawWidth);
    expect(leech.drawWidth).toBeLessThan(stalker.drawWidth);
    expect(stalker.drawWidth).toBeLessThan(medusa.drawWidth);
    expect(medusa.drawWidth).toBeLessThan(hydra.drawWidth);
    expect(hydra.drawWidth).toBeLessThan(behemoth.drawWidth);
    expect(behemoth.drawWidth).toBeGreaterThanOrEqual(120);

    // Collision radius progression
    expect(mite.collisionRadius).toBeLessThan(wasp.collisionRadius);
    expect(wasp.collisionRadius).toBeLessThan(leech.collisionRadius);
    expect(stalker.collisionRadius).toBeLessThan(medusa.collisionRadius);
    expect(medusa.collisionRadius).toBeLessThan(hydra.collisionRadius);
    expect(hydra.collisionRadius).toBeLessThan(behemoth.collisionRadius);

    // Temperament & size class metadata
    expect(mite.sizeClass).toBe('SWARMER');
    expect(wasp.sizeClass).toBe('SMALL');
    expect(leech.sizeClass).toBe('MEDIUM');
    expect(medusa.sizeClass).toBe('LARGE');
    expect(hydra.temperament).toBe('APEX_HOSTILE');
    expect(hydra.sizeClass).toBe('LARGE');
    expect(behemoth.temperament).toBe('APEX_HOSTILE');
    expect(behemoth.sizeClass).toBe('COLOSSAL');
    expect(behemoth.maxHull).toBeGreaterThan(mite.maxHull * 4);
  });

  it('spawns new non-lethal and lethal biome wildlife deterministically across procedural sectors', () => {
    const seenBio = new Set<BioSpeciesKind>();
    const seenHostileFauna = new Set<HostileArchetypeId>();
    const seed = 'XENO-BIOME-SURVEY-2027';

    for (let q = 8; q <= 24; q++) {
      for (let r = 8; r <= 24; r++) {
        const sector = generateSector(seed, q, r);
        for (const bio of sector.bioSpawns) {
          seenBio.add(bio.species);
        }
        const hostiles = createSectorHostiles({
          globalSeed: seed,
          sector,
        });
        for (const h of hostiles) {
          if (h.factionId === 'VOID_FAUNA') {
            seenHostileFauna.add(h.archetypeId);
          }
        }
      }
    }

    // All 3 new non-lethal species appear across biomes
    expect(seenBio.has('GLACIAL_NAUTILUS')).toBe(true);
    expect(seenBio.has('PRISM_STRIDER')).toBe(true);
    expect(seenBio.has('SOLAR_DRIFTER')).toBe(true);

    // New swarmer and apex hostile xenos appear across biomes
    expect(seenHostileFauna.has('VOID_MITE')).toBe(true);
    expect(seenHostileFauna.has('PLASMA_WASP')).toBe(true);
    expect(seenHostileFauna.has('ABYSSAL_HYDRA')).toBe(true);
    expect(seenHostileFauna.has('SOLAR_BEHEMOTH')).toBe(true);
  });

  it('surfaces species, temperament, size class, and color morph when scanning docile and hostile wildlife', () => {
    let state = createUniverseState('XENO-SCAN-01');
    const sector = getCurrentSector(state);

    // Spawn all 7 docile ecology species and an apex Solar Behemoth right near the ship
    const eco = spawnDebugBioNearShip(
      state.ecology,
      sector,
      state.ship,
      state.worldTime,
    );
    expect(eco.nautiluses.length).toBeGreaterThan(0);
    expect(eco.striders.length).toBeGreaterThan(0);
    expect(eco.drifters.length).toBeGreaterThan(0);

    state = {
      ...state,
      ecology: eco,
    };
    state = adminSpawnFaunaNearShip(state, 'SOLAR_BEHEMOTH');

    const contacts = collectSectorScanContacts(state);
    const nautilusContact = contacts.find((c) =>
      c.targetId.includes('GLACIAL_NAUTILUS'),
    );
    const behemothContact = contacts.find(
      (c) => c.archetypeId === 'BIO_SOLAR_BEHEMOTH',
    );

    expect(nautilusContact).toBeDefined();
    expect(nautilusContact?.bioTemperament).toBe('DOCILE');
    expect(nautilusContact?.bioSizeClass).toBe('SMALL');
    expect(nautilusContact?.bioColorMorph).toBeTruthy();

    expect(behemothContact).toBeDefined();
    expect(behemothContact?.bioTemperament).toBe('APEX_HOSTILE');
    expect(behemothContact?.bioSizeClass).toBe('COLOSSAL');
    expect(behemothContact?.bioColorMorph).toBeTruthy();

    // Run sensor pulse and verify highlights & logbook record xenobiology metadata
    state = triggerSensorPulse(state);
    for (let i = 0; i < 45; i++) {
      state = tickScannerRuntime(state, 0.05);
    }

    const behemothHighlight = state.scanner.highlights.find(
      (h) => h.targetId === behemothContact?.targetId,
    );
    expect(behemothHighlight).toBeDefined();
    expect(behemothHighlight?.bioTemperament).toBe('APEX_HOSTILE');
    expect(behemothHighlight?.bioSizeClass).toBe('COLOSSAL');
    expect(behemothHighlight?.bioColorMorph).toBeTruthy();
    expect(state.logbook.BIO_SOLAR_BEHEMOTH).toBeDefined();
    expect(state.logbook.BIO_GLACIAL_NAUTILUS).toBeDefined();
  });

  it('pacifies and captures docile wildlife into a tracked Stasis Specimen Pod in Ship Cargo', () => {
    let state = createUniverseState('XENO-CAPTURE-DOCILE-01');
    const sector = getCurrentSector(state);
    // Position ship in open space pointing right (angle = 0)
    state = {
      ...state,
      ship: {
        ...state.ship,
        x: 0,
        y: 5200,
        vx: 0,
        vy: 0,
        angle: 0,
        isDocked: false,
      },
      hostiles: [],
    };

    const eco = spawnDebugBioNearShip(
      state.ecology,
      sector,
      state.ship,
      state.worldTime,
    );
    const nautilus = eco.nautiluses[0];
    expect(nautilus).toBeDefined();

    // Place the Glacial Nautilus directly ahead within close containment range
    const placedNautilus = {
      ...nautilus,
      x: state.ship.x + 150,
      y: state.ship.y,
      vx: 0,
      vy: 0,
    };
    state = {
      ...state,
      ecology: {
        ...eco,
        leviathans: [],
        mantas: [],
        swarmerClusters: [],
        jellies: [],
        striders: [],
        drifters: [],
        nautiluses: [placedNautilus],
      },
    };

    // Hold mining beam to auto-engage Containment Beam on wildlife
    let sawContainmentMode = false;
    for (let i = 0; i < 80; i++) {
      // Keep creature pinned directly in front of the beam so orbit drift doesn't break line
      if (state.ecology.nautiluses.length > 0) {
        state = {
          ...state,
          ecology: {
            ...state.ecology,
            nautiluses: [
              {
                ...state.ecology.nautiluses[0],
                x: state.ship.x + 150,
                y: state.ship.y,
              },
            ],
          },
        };
      }
      state = updateSimulation(state, 0.05, {
        ...IDLE_INPUT,
        miningBeamHeld: true,
      });
      if (state.ship.miningBeam.beamMode === 'CONTAINMENT') {
        sawContainmentMode = true;
      }
      if ((state.specimenCapturedCounter ?? 0) > 0) break;
    }

    expect(sawContainmentMode).toBe(true);
    expect(state.specimenCapturedCounter).toBe(1);
    expect(state.ecology.nautiluses).toHaveLength(0);
    expect(state.lastSpecimenCaptureEvent).not.toBeNull();
    expect(state.lastSpecimenCaptureEvent?.speciesId).toBe('GLACIAL_NAUTILUS');
    expect(state.lastSpecimenCaptureEvent?.temperament).toBe('DOCILE');
    expect(state.lastSpecimenCaptureEvent?.sizeClass).toBe('SMALL');

    const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);
    const podSlot = activeShip.cargo.find(
      (s) => s.itemId === STASIS_SPECIMEN_POD_ITEM_ID,
    );
    expect(podSlot).toBeDefined();
    expect(podSlot?.quantity).toBe(1);
    expect(podSlot?.specimen?.speciesName).toBe('Glacial Nautilus');
    expect(podSlot?.specimen?.colorMorphId).toBe(placedNautilus.colorVariantId);
    expect(state.ecology.effects.some((e) => e.kind === 'STASIS_CAPTURE')).toBe(
      true,
    );
  });

  it('non-lethally weakens hostile fauna to 25% hull without killing it, enforces close range, and captures into a Stasis Pod', () => {
    let state = createUniverseState('XENO-CAPTURE-HOSTILE-01');
    state = {
      ...state,
      adminGodMode: true,
      ship: {
        ...state.ship,
        x: 0,
        y: 5200,
        vx: 0,
        vy: 0,
        angle: 0,
        isDocked: false,
      },
      hostiles: [],
      ecology: {
        ...state.ecology,
        leviathans: [],
        mantas: [],
        swarmerClusters: [],
        jellies: [],
        nautiluses: [],
        striders: [],
        drifters: [],
      },
    };

    state = adminSpawnFaunaNearShip(state, 'PLASMA_WASP');
    const waspId = state.hostiles![0].id;
    const maxHull = state.hostiles![0].maxHull;
    const expectedFloor = Math.max(
      1,
      Math.ceil(maxHull * HOSTILE_CAPTURE_HULL_THRESHOLD),
    );

    // Phase 1: Hold Containment Beam at LONG range (> CONTAINMENT_CLOSE_RANGE) — weakens down to 25% floor, NEVER kills, reports MOVE_CLOSER
    let sawMoveCloser = false;
    for (let i = 0; i < 100; i++) {
      state = {
        ...state,
        hostiles: (state.hostiles ?? []).map((h) =>
          h.id === waspId
            ? {
                ...h,
                x: state.ship.x + CONTAINMENT_CLOSE_RANGE + 80,
                y: state.ship.y,
                vx: 0,
                vy: 0,
              }
            : h,
        ),
      };
      state = updateSimulation(state, 0.05, {
        ...IDLE_INPUT,
        miningBeamHeld: true,
      });
      if (state.ship.miningBeam.extractionStatus === 'MOVE_CLOSER') {
        sawMoveCloser = true;
      }
    }

    const weakenedWasp = state.hostiles?.find((h) => h.id === waspId);
    expect(weakenedWasp).toBeDefined();
    expect(weakenedWasp!.hull).toBeGreaterThanOrEqual(expectedFloor);
    expect(weakenedWasp!.hull).toBeLessThanOrEqual(expectedFloor + 1);
    expect(weakenedWasp!.shield).toBe(0);
    expect(sawMoveCloser).toBe(true);
    expect(state.specimenCapturedCounter ?? 0).toBe(0);

    // Phase 2: Move within close range (< CONTAINMENT_CLOSE_RANGE) to complete containment
    for (let i = 0; i < 100; i++) {
      if (state.hostiles?.some((h) => h.id === waspId)) {
        state = {
          ...state,
          hostiles: state.hostiles.map((h) =>
            h.id === waspId
              ? {
                  ...h,
                  x: state.ship.x + 150,
                  y: state.ship.y,
                  vx: 0,
                  vy: 0,
                }
              : h,
          ),
        };
      }
      state = updateSimulation(state, 0.05, {
        ...IDLE_INPUT,
        miningBeamHeld: true,
      });
      if ((state.specimenCapturedCounter ?? 0) > 0) break;
    }

    expect(state.specimenCapturedCounter).toBe(1);
    expect(state.hostiles?.some((h) => h.id === waspId)).toBe(false);
    const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);
    const podSlot = activeShip.cargo.find(
      (s) => s.itemId === STASIS_SPECIMEN_POD_ITEM_ID,
    );
    expect(podSlot?.specimen?.speciesId).toBe('PLASMA_WASP');
    expect(podSlot?.specimen?.category).toBe('HOSTILE_FAUNA');
    expect(podSlot?.specimen?.temperament).toBe('TERRITORIAL');
    expect(podSlot?.specimen?.sizeClass).toBe('SMALL');
  });

  it('aborts containment safely with CARGO_FULL when active ship hold has no empty bays', () => {
    let state = createUniverseState('XENO-CARGO-FULL-01');
    const sector = getCurrentSector(state);
    const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);
    const maxSlots = getEffectiveShipSpec(activeShip).cargoSlots;

    // Fill every cargo bay with iron_ore
    const fullCargo = Array.from({ length: maxSlots }, () => ({
      itemId: 'iron_ore',
      quantity: 10,
    }));

    state = {
      ...state,
      hangarShips: state.hangarShips.map((s) =>
        s.id === activeShip.id ? { ...s, cargo: fullCargo } : s,
      ),
      ship: {
        ...state.ship,
        x: 0,
        y: 5200,
        vx: 0,
        vy: 0,
        angle: 0,
        isDocked: false,
      },
      hostiles: [],
    };

    const eco = spawnDebugBioNearShip(
      state.ecology,
      sector,
      state.ship,
      state.worldTime,
    );
    const drifter = {
      ...eco.drifters[0],
      x: state.ship.x + 140,
      y: state.ship.y,
      vx: 0,
      vy: 0,
    };
    state = {
      ...state,
      ecology: {
        ...eco,
        leviathans: [],
        mantas: [],
        swarmerClusters: [],
        jellies: [],
        nautiluses: [],
        striders: [],
        drifters: [drifter],
      },
    };

    let sawCargoFull = false;
    for (let i = 0; i < 65; i++) {
      state = {
        ...state,
        ecology: {
          ...state.ecology,
          drifters: state.ecology.drifters.map((d) => ({
            ...d,
            x: state.ship.x + 140,
            y: state.ship.y,
          })),
        },
      };
      state = updateSimulation(state, 0.05, {
        ...IDLE_INPUT,
        miningBeamHeld: true,
      });
      if (state.ship.miningBeam.extractionStatus === 'CARGO_FULL') {
        sawCargoFull = true;
      }
    }

    expect(sawCargoFull).toBe(true);
    expect(state.specimenCapturedCounter ?? 0).toBe(0);
    // Creature must remain alive in world when cargo is full
    expect(state.ecology.drifters).toHaveLength(1);
  });

  it('stores Stasis Pods in non-stackable slots, respects per-specimen locks, and transfers cleanly with Homestation Storage Vault', () => {
    expect(getInventoryItemDef(STASIS_SPECIMEN_POD_ITEM_ID)?.maxStackSize).toBe(
      1,
    );

    let state = createUniverseState('XENO-STORAGE-01');
    state = adminTeleportHomeDocked(state);
    const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);
    const maxSlots = getEffectiveShipSpec(activeShip).cargoSlots;

    const specA: StasisSpecimenMetadata = {
      specimenId: 'spec-alpha-1',
      speciesId: 'SOLAR_BEHEMOTH',
      speciesName: 'Solar Behemoth',
      category: 'HOSTILE_FAUNA',
      temperament: 'APEX_HOSTILE',
      sizeClass: 'COLOSSAL',
      colorMorphId: 'BEHEMOTH_VOIDBOUND',
      colorMorphLabel: 'Voidbound',
      variantRarity: 'APEX',
      accentColor: '#A855F7',
      capturedAtWorldTime: 120,
      capturedSectorKey: '18,14',
      capturedSectorName: 'Helios Rim',
    };
    const specB: StasisSpecimenMetadata = {
      specimenId: 'spec-beta-2',
      speciesId: 'PRISM_STRIDER',
      speciesName: 'Prism Strider',
      category: 'DOCILE_ECOLOGY',
      temperament: 'DOCILE',
      sizeClass: 'LARGE',
      colorMorphId: 'STRIDER_SOLAR',
      colorMorphLabel: 'Gilded',
      variantRarity: 'RARE',
      accentColor: '#F59E0B',
      capturedAtWorldTime: 145,
      capturedSectorKey: '17,15',
      capturedSectorName: 'Prism Veil',
    };

    const add1 = addSpecimenPodToShipHold([], maxSlots, specA);
    const add2 = addSpecimenPodToShipHold(add1.nextCargo, maxSlots, specB);
    expect(add1.added).toBe(true);
    expect(add2.added).toBe(true);
    expect(add2.nextCargo).toHaveLength(2);

    state = {
      ...state,
      hangarShips: state.hangarShips.map((s) =>
        s.id === activeShip.id ? { ...s, cargo: add2.nextCargo } : s,
      ),
    };

    // Lock only specA using per-specimen lock key
    state = toggleLockedInventoryItem(state, getSpecimenLockKey(specA.specimenId));
    const currentShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);
    expect(isCargoSlotLocked(currentShip.cargo[0], state.lockedInventoryItemIds)).toBe(
      true,
    );
    expect(isCargoSlotLocked(currentShip.cargo[1], state.lockedInventoryItemIds)).toBe(
      false,
    );

    // Offload all unlocked -> moves specB to storedSpecimens, leaves locked specA on ship
    const offloaded = offloadAllShipCargoToWarehouse(state);
    state = offloaded.nextState;
    expect(offloaded.slotsCleared).toBe(1);
    const shipAfterOffload = getActiveOwnedShip(
      state.hangarShips,
      state.activeShipId,
    );
    expect(shipAfterOffload.cargo).toHaveLength(1);
    expect(shipAfterOffload.cargo[0].specimen?.specimenId).toBe(specA.specimenId);
    expect(state.storedSpecimens ?? []).toHaveLength(1);
    expect((state.storedSpecimens ?? [])[0]).toEqual(specB);

    // Explicitly store specA to vault via transferShipSlotToWarehouse
    const storedA = transferShipSlotToWarehouse(
      state,
      0,
      'ALL',
      STASIS_SPECIMEN_POD_ITEM_ID,
    );
    expect(storedA.moved).toBe(1);
    state = storedA.nextState;
    expect(state.storedSpecimens ?? []).toHaveLength(2);

    // Retrieve specB back to ship via transferStoredSpecimenToShip
    const loadedB = transferStoredSpecimenToShip(state, specB.specimenId);
    expect(loadedB.moved).toBe(true);
    expect(loadedB.holdFull).toBe(false);
    state = loadedB.nextState;
    expect(state.storedSpecimens ?? []).toHaveLength(1);
    expect((state.storedSpecimens ?? [])[0].specimenId).toBe(specA.specimenId);
    const shipAfterLoad = getActiveOwnedShip(
      state.hangarShips,
      state.activeShipId,
    );
    expect(shipAfterLoad.cargo).toHaveLength(1);
    expect(shipAfterLoad.cargo[0].specimen).toEqual(specB);
  });

  it('persists Stasis Specimen Pods in v19+ saves and migrates v18 saves with backward compatibility', () => {
    expect(CURRENT_SAVE_VERSION).toBeGreaterThanOrEqual(19);

    const base = createUniverseState('XENO-SAVE-01');
    const activeShip = getActiveOwnedShip(base.hangarShips, base.activeShipId);

    const onboardSpecimen: StasisSpecimenMetadata = {
      specimenId: 'spec-onboard-1',
      speciesId: 'ABYSSAL_HYDRA',
      speciesName: 'Abyssal Hydra',
      category: 'HOSTILE_FAUNA',
      temperament: 'APEX_HOSTILE',
      sizeClass: 'LARGE',
      colorMorphId: 'HYDRA_ALBINO',
      colorMorphLabel: 'Albino',
      variantRarity: 'APEX',
      accentColor: '#F8FAFC',
      capturedAtWorldTime: 320,
      capturedSectorKey: '19,15',
      capturedSectorName: 'Abyssal Rift',
    };
    const vaultSpecimen: StasisSpecimenMetadata = {
      specimenId: 'spec-vault-2',
      speciesId: 'GLACIAL_NAUTILUS',
      speciesName: 'Glacial Nautilus',
      category: 'DOCILE_ECOLOGY',
      temperament: 'DOCILE',
      sizeClass: 'SMALL',
      colorMorphId: 'NAUTILUS_BIOLUM',
      colorMorphLabel: 'Bioluminescent',
      variantRarity: 'UNCOMMON',
      accentColor: '#22D3EE',
      capturedAtWorldTime: 210,
      capturedSectorKey: '16,16',
      capturedSectorName: 'Origin Sector',
    };

    const modified = {
      ...base,
      hangarShips: base.hangarShips.map((s) =>
        s.id === activeShip.id
          ? {
              ...s,
              cargo: [
                {
                  itemId: STASIS_SPECIMEN_POD_ITEM_ID,
                  quantity: 1,
                  specimen: onboardSpecimen,
                },
              ],
            }
          : s,
      ),
      storedSpecimens: [vaultSpecimen],
      bioSightings: {
        ...base.bioSightings,
        '16,16': [
          'GLACIAL_NAUTILUS',
          'PRISM_STRIDER',
          'SOLAR_DRIFTER',
        ] as BioSpeciesKind[],
      },
    };

    // Full v19 round-trip
    const json = exportSaveJson(modified, DEFAULT_SAVED_OPTIONS);
    const imported = importSaveJson(json);
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;

    const restored = imported.data.state;
    const restoredShip = getActiveOwnedShip(
      restored.hangarShips,
      restored.activeShipId,
    );
    expect(restoredShip.cargo).toHaveLength(1);
    expect(restoredShip.cargo[0].itemId).toBe(STASIS_SPECIMEN_POD_ITEM_ID);
    expect(restoredShip.cargo[0].specimen).toEqual(onboardSpecimen);
    expect(restored.storedSpecimens).toEqual([vaultSpecimen]);
    expect(restored.bioSightings['16,16']).toEqual([
      'GLACIAL_NAUTILUS',
      'PRISM_STRIDER',
      'SOLAR_DRIFTER',
    ]);

    // Backward-compatible migration from a v18 save without storedSpecimens
    const rawV18 = JSON.parse(
      exportSaveJson(base, DEFAULT_SAVED_OPTIONS),
    ) as Record<string, unknown>;
    rawV18.saveVersion = 18;
    delete rawV18.storedSpecimens;

    const migrated = importSaveJson(JSON.stringify(rawV18));
    expect(migrated.ok).toBe(true);
    if (!migrated.ok) return;
    expect(migrated.data.saveVersion).toBe(CURRENT_SAVE_VERSION);
    expect(migrated.data.state.storedSpecimens).toEqual([]);
  });
});
