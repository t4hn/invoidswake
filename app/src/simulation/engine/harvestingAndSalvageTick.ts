import type {
  ActiveSalvageFuse,
  AsteroidNodeRuntimeState,
  BioSpeciesKind,
  ContractEvent,
  DiscoveryState,
  ExhaustParticle,
  GalacticRoute,
  GateCoreRecoveredEvent,
  HexDirection,
  HostileShip,
  LogbookEntry,
  MiningBeamState,
  MiningExtractionStatus,
  MiningHarvestEvent,
  MiningPickupReadout,
  NavigationWaypoint,
  OwnedShip,
  SalvageBlastEffect,
  SalvageCompletionEvent,
  SalvageDetonationEvent,
  SalvageLead,
  SalvageLeadEvent,
  SalvagePoiResolution,
  ScoopState,
  SectorData,
  SectorEcologyState,
  SectorPhenomenaState,
  ShipSpec,
  SpecimenCaptureEvent,
  StasisSpecimenMetadata,
  SurveyContract,
  UniverseState,
  WildlifeBeamTargetTelemetry,
} from '../../types/universe';
import {
  advanceContractsOnHarvest,
  advanceContractsOnSalvage,
} from '../contracts';
import { getBioColorVariant } from '../ecology';
import { createIdleScoopState, stepProximityScoop } from '../harvesting';
import { getHostileColorVariant, getHostileSpec } from '../hostiles';
import {
  addItemToShipHold,
  addSpecimenPodToShipHold,
  getInventoryItemDef,
  getShipCargoCapacity,
  getShipFreeCapacityForItem,
} from '../inventory';
import { tryDecodeSalvageLead } from '../leads';
import {
  getBioArchetypeId,
  getFaunaArchetypeId,
  recordLogbookDiscovery,
} from '../logbook';
import {
  ASTEROID_NODE_REGEN_DURATION,
  MAX_MINING_PICKUPS,
  MINING_BEAM_MAX_RANGE,
  MINING_EXTRACTION_CYCLE_DURATION,
  computeMiningBeamState,
  createIdleMiningBeamState,
  resolveMiningTargetInfo,
  rollRichnessWeightedDeposit,
} from '../mining';
import {
  canPlayerMineInNpcSector,
  getNpcFactionClaimAt,
} from '../npcFactions';
import { RESOURCE_REGISTRY } from '../resources';
import { stepSalvageSimulation } from '../salvage';
import {
  getShipExtractionSpeedMultiplier,
  getShipMiningBeamRange,
} from '../ships';
import { MAX_PARTICLES } from './particlesAndCameraTick';
import {
  FALLEN_VOIDGATE_DRONE_DURATION,
  FALLEN_VOIDGATE_MINING_DURATION,
  FALLEN_VOIDGATE_SALVAGE_RANGE,
  GATE_CORE_MILESTONE_TARGET,
} from '../voidgates';
import {
  BIO_SPECIES_PROFILES,
  CONTAINMENT_CLOSE_RANGE,
  CONTAINMENT_WEAKEN_HULL_DPS,
  CONTAINMENT_WEAKEN_SHIELD_DPS,
  HOSTILE_CAPTURE_HULL_THRESHOLD,
  getContainmentDurationForSize,
  getHostileFaunaProfile,
} from '../xenobiology';

export function appendMiningPickup(
  miningPickups: MiningPickupReadout[],
  eventCounter: number,
  readout: Omit<MiningPickupReadout, 'id' | 'age'>,
): { miningPickups: MiningPickupReadout[]; eventCounter: number } {
  const nextCounter = eventCounter + 1;
  let nextPickups: MiningPickupReadout[] = [
    ...miningPickups,
    {
      ...readout,
      id: nextCounter,
      age: 0,
    },
  ];
  if (nextPickups.length > MAX_MINING_PICKUPS) {
    nextPickups = nextPickups.slice(nextPickups.length - MAX_MINING_PICKUPS);
  }
  return { miningPickups: nextPickups, eventCounter: nextCounter };
}

export interface HarvestingAndSalvageParams {
  state: UniverseState;
  dt: number;
  worldTime: number;
  exitDir: HexDirection | null;
  currentGridX: number;
  currentGridY: number;
  currentBeamSector: SectorData;
  activeSpec: ShipSpec;
  activeWaypoint: NavigationWaypoint | null;
  isDocked: boolean;
  cruiseActive: boolean;
  miningBeamHeld: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  speed: number;
  angle: number;
  orbitSyncPlanetId: string | null;
  discovery: Record<string, DiscoveryState>;
  ecology: SectorEcologyState;
  hostiles?: HostileShip[];
  logbook?: Record<string, LogbookEntry>;
  phenomenaState: SectorPhenomenaState;
  hangarShips: OwnedShip[];
  particles: ExhaustParticle[];
  activeContracts: SurveyContract[];
  lastContractEvent: ContractEvent | null;
  salvageLeads: SalvageLead[];
  lastSalvageLeadEvent: SalvageLeadEvent | null;
  galacticRoute: GalacticRoute | null;
  eventCounter: number;
  cameraShake: number;
  extractionMilestoneMultiplier: number;
  salvageMilestoneMultiplier: number;
}

export interface HarvestingAndSalvageResult {
  vx: number;
  vy: number;
  speed: number;
  cameraShake: number;
  eventCounter: number;
  hangarShips: OwnedShip[];
  particles: ExhaustParticle[];
  ecology: SectorEcologyState;
  hostiles: HostileShip[];
  logbook: Record<string, LogbookEntry>;
  lastSpecimenCaptureEvent: SpecimenCaptureEvent | null;
  specimenCapturedCounter: number;
  activeContracts: SurveyContract[];
  lastContractEvent: ContractEvent | null;
  salvageLeads: SalvageLead[];
  lastSalvageLeadEvent: SalvageLeadEvent | null;
  galacticRoute: GalacticRoute | null;
  asteroidNodes: Record<string, AsteroidNodeRuntimeState>;
  miningPickups: MiningPickupReadout[];
  lastMiningHarvestEvent: MiningHarvestEvent | null;
  miningNodeDepletedCounter: number;
  miningCargoFullCounter: number;
  miningCycleCounter: number;
  nextMiningBeam: MiningBeamState;
  nextScoop: ScoopState;
  salvageStates: Record<string, Record<string, SalvagePoiResolution>>;
  activeSalvageFuses: ActiveSalvageFuse[];
  salvageBlastEffects: SalvageBlastEffect[];
  lastSalvageEvent: SalvageCompletionEvent | null;
  lastSalvageDetonationEvent: SalvageDetonationEvent | null;
  salvageFuseAlarmCounter: number;
  salvageBlastDamage: number;
  salvagedVoidgateWrecks: Record<string, boolean>;
  gateCoresRecovered: number;
  lastGateCoreRecoveredEvent: GateCoreRecoveredEvent | null;
}

export function stepHarvestingAndSalvage(
  params: HarvestingAndSalvageParams,
): HarvestingAndSalvageResult {
  const {
    state,
    dt,
    worldTime,
    exitDir,
    currentGridX,
    currentGridY,
    currentBeamSector,
    activeSpec,
    activeWaypoint,
    isDocked,
    cruiseActive,
    miningBeamHeld,
    x,
    y,
    angle,
    orbitSyncPlanetId,
    discovery,
    phenomenaState,
    extractionMilestoneMultiplier,
    salvageMilestoneMultiplier,
  } = params;

  let {
    vx,
    vy,
    speed,
    cameraShake,
    eventCounter,
    hangarShips,
    particles,
    ecology,
    activeContracts,
    lastContractEvent,
    salvageLeads,
    lastSalvageLeadEvent,
    galacticRoute,
  } = params;

  let hostiles: HostileShip[] = [...(params.hostiles ?? state.hostiles ?? [])];
  let logbook: Record<string, LogbookEntry> = params.logbook ?? state.logbook;
  let lastSpecimenCaptureEvent: SpecimenCaptureEvent | null =
    state.lastSpecimenCaptureEvent ?? null;
  let specimenCapturedCounter = state.specimenCapturedCounter ?? 0;

  // Prune regenerated asteroid nodes & age floating pickup readouts (reset on sector warp)
  let asteroidNodes: Record<string, AsteroidNodeRuntimeState> = {};
  let miningPickups: MiningPickupReadout[] = [];
  if (exitDir === null) {
    let prunedAny = false;
    for (const [nodeId, nodeState] of Object.entries(state.asteroidNodes)) {
      if (
        nodeState.depletedAtWorldTime !== null &&
        worldTime - nodeState.depletedAtWorldTime >=
          ASTEROID_NODE_REGEN_DURATION
      ) {
        prunedAny = true;
      } else {
        asteroidNodes[nodeId] = nodeState;
      }
    }
    if (!prunedAny) {
      asteroidNodes = state.asteroidNodes;
    }

    for (const readout of state.miningPickups) {
      const nextAge = readout.age + dt;
      if (nextAge < readout.maxAge) {
        miningPickups.push({ ...readout, age: nextAge });
      }
    }
  }

  let lastMiningHarvestEvent: MiningHarvestEvent | null =
    state.lastMiningHarvestEvent;
  let miningNodeDepletedCounter = state.miningNodeDepletedCounter;
  let miningCargoFullCounter = state.miningCargoFullCounter;
  let miningCycleCounter = state.miningCycleCounter;

  const scannedSet = new Set(state.scannedBodies[currentBeamSector.key] ?? []);
  const miningBeamMaxRange = getShipMiningBeamRange(
    activeSpec,
    MINING_BEAM_MAX_RANGE,
  );
  const extractionSpeedMult =
    getShipExtractionSpeedMultiplier(activeSpec) *
    extractionMilestoneMultiplier;
  const rawMiningBeam =
    exitDir !== null
      ? createIdleMiningBeamState()
      : computeMiningBeamState(
          state.ship.miningBeam,
          miningBeamHeld && !isDocked,
          x,
          y,
          angle,
          activeSpec.hullType,
          currentBeamSector,
          activeWaypoint,
          asteroidNodes,
          scannedSet,
          worldTime,
          dt,
          miningBeamMaxRange,
          ecology,
          hostiles,
        );

  let nextMiningBeam: MiningBeamState = rawMiningBeam;

  const pushMiningPickup = (
    readout: Omit<MiningPickupReadout, 'id' | 'age'>,
  ) => {
    const res = appendMiningPickup(miningPickups, eventCounter, readout);
    miningPickups = res.miningPickups;
    eventCounter = res.eventCounter;
  };

  let salvagedVoidgateWrecks = state.salvagedVoidgateWrecks ?? {};
  let gateCoresRecovered = state.gateCoresRecovered ?? 0;
  let lastGateCoreRecoveredEvent: GateCoreRecoveredEvent | null =
    state.lastGateCoreRecoveredEvent ?? null;

  const closeCaptureRange = Math.max(
    CONTAINMENT_CLOSE_RANGE,
    miningBeamMaxRange * 0.78,
  );
  let activeDocileContainmentId: string | null = null;

  const emitCaptureBurst = (cx: number, cy: number, color: string, maxR: number) => {
    const nextEffectId = ecology.effectCounter + 1;
    ecology = {
      ...ecology,
      effectCounter: nextEffectId,
      effects: [
        ...ecology.effects,
        {
          id: nextEffectId,
          x: cx,
          y: cy,
          radius: maxR,
          maxRadius: maxR,
          life: 0.75,
          maxLife: 0.75,
          kind: 'STASIS_CAPTURE',
          color,
        },
      ],
    };
  };

  const completeSpecimenCapture = (
    specimen: StasisSpecimenMetadata,
    cx: number,
    cy: number,
    effectRadius: number,
  ): boolean => {
    const activeShip =
      hangarShips.find((s) => s.id === state.activeShipId) ?? hangarShips[0];
    if (!activeShip) return false;
    const maxSlots = getShipCargoCapacity(activeShip, state);
    const { nextCargo, added } = addSpecimenPodToShipHold(
      activeShip.cargo,
      maxSlots,
      specimen,
    );
    if (!added) return false;

    hangarShips = hangarShips.map((s) =>
      s.id === activeShip.id ? { ...s, cargo: nextCargo } : s,
    );
    specimenCapturedCounter += 1;
    eventCounter += 1;
    lastSpecimenCaptureEvent = {
      id: eventCounter,
      specimenId: specimen.specimenId,
      speciesId: specimen.speciesId,
      speciesName: specimen.speciesName,
      colorMorphLabel: specimen.colorMorphLabel,
      variantRarity: specimen.variantRarity,
      temperament: specimen.temperament,
      sizeClass: specimen.sizeClass,
      accentColor: specimen.accentColor,
      sectorName: currentBeamSector.name,
    };

    // Catalog species & color morph in the Galactic Logbook upon containment
    const archId =
      specimen.category === 'HOSTILE_FAUNA'
        ? getFaunaArchetypeId(specimen.speciesId as HostileShip['archetypeId'])
        : getBioArchetypeId(specimen.speciesId as BioSpeciesKind);
    if (archId) {
      const rec = recordLogbookDiscovery(logbook, {
        archetypeId: archId,
        bodyId: `${currentBeamSector.key}:capture:${specimen.specimenId}`,
        bodyName: `${specimen.colorMorphLabel} ${specimen.speciesName}`,
        sectorKey: currentBeamSector.key,
        sectorName: currentBeamSector.name,
        gridX: currentGridX,
        gridY: currentGridY,
        deposits: [],
        variantId: specimen.colorMorphId,
      });
      logbook = rec.nextLogbook;
    }

    emitCaptureBurst(cx, cy, specimen.accentColor, effectRadius);
    const morphPrefix =
      specimen.variantRarity === 'APEX'
        ? `★ ${specimen.colorMorphLabel} `
        : specimen.variantRarity !== 'COMMON'
          ? `${specimen.colorMorphLabel} `
          : '';
    pushMiningPickup({
      x: cx,
      y: cy - 22,
      text: `CAPTURED · ${morphPrefix}${specimen.speciesName}`,
      accentColor: '#2DD4BF',
      maxAge: 2.6,
    });
    return true;
  };

  if (
    exitDir === null &&
    rawMiningBeam.active &&
    rawMiningBeam.hasImpact &&
    rawMiningBeam.targetId &&
    rawMiningBeam.impactKind === 'WILDLIFE_HOSTILE'
  ) {
    const hIdx = hostiles.findIndex((h) => h.id === rawMiningBeam.targetId);
    if (hIdx >= 0) {
      const target = hostiles[hIdx];
      const spec = getHostileSpec(target.archetypeId);
      const variant = getHostileColorVariant(
        target.archetypeId,
        target.colorVariantId,
      );
      const faunaProfile = getHostileFaunaProfile(target.archetypeId);
      const accentColor = variant?.accentColor ?? spec.accentColor;
      const temperament = spec.temperament ?? faunaProfile?.temperament ?? 'TERRITORIAL';
      const sizeClass = spec.sizeClass ?? faunaProfile?.sizeClass ?? 'MEDIUM';
      const captureDuration =
        faunaProfile?.captureDurationSec ?? getContainmentDurationForSize(sizeClass);

      const minWeakenedHull = Math.max(
        1,
        Math.ceil(target.maxHull * HOSTILE_CAPTURE_HULL_THRESHOLD),
      );
      const edgeDist = Math.max(
        0,
        Math.hypot(target.x - x, target.y - y) - spec.collisionRadius,
      );
      const inCaptureRange = edgeDist <= closeCaptureRange;

      let nextShield = target.shield;
      let nextHull = target.hull;
      let nextContainment = target.containmentProgress ?? 0;
      let nextStatus: MiningExtractionStatus = 'WEAKENING';
      let displayProgress = 0;

      // Always gently dampen speed and pause shield regen while stasis beam is locked
      let nextAiState = target.aiState;
      if (nextAiState === 'PATROL' || nextAiState === 'DISENGAGE') {
        nextAiState = 'ENGAGE';
      }

      const needsWeakening =
        nextShield > 0.5 || nextHull > minWeakenedHull + 0.5;

      if (needsWeakening) {
        if (nextShield > 0) {
          nextShield = Math.max(
            0,
            nextShield - CONTAINMENT_WEAKEN_SHIELD_DPS * extractionSpeedMult * dt,
          );
        } else {
          // Non-lethal stasis disruption: strictly clamps at minWeakenedHull, never kills!
          nextHull = Math.max(
            minWeakenedHull,
            nextHull - CONTAINMENT_WEAKEN_HULL_DPS * extractionSpeedMult * dt,
          );
        }
        const totalToDrain = Math.max(
          1,
          target.maxShield + (target.maxHull - minWeakenedHull),
        );
        const remainingToDrain = Math.max(
          0,
          nextShield + Math.max(0, nextHull - minWeakenedHull),
        );
        displayProgress = Math.max(
          0.02,
          Math.min(1, 1 - remainingToDrain / totalToDrain),
        );
        nextStatus = 'WEAKENING';

        hostiles[hIdx] = {
          ...target,
          shield: nextShield,
          hull: nextHull,
          shieldRegenCooldown: Math.max(
            target.shieldRegenCooldown,
            spec.shieldRegenDelay,
          ),
          shieldHitFlash: nextShield > 0 ? Math.max(target.shieldHitFlash, 0.35) : target.shieldHitFlash,
          hullHitFlash: nextShield <= 0 ? Math.max(target.hullHitFlash, 0.35) : target.hullHitFlash,
          aiState: nextAiState,
          stasisSlowTimer: 0.28,
        };
      } else {
        const activeShip =
          hangarShips.find((s) => s.id === state.activeShipId) ?? hangarShips[0];
        const maxSlots = activeShip ? getShipCargoCapacity(activeShip, state) : 0;
        const hasFreeBay = Boolean(activeShip && activeShip.cargo.length < maxSlots);

        if (!hasFreeBay) {
          const newlyBlocked =
            state.ship.miningBeam.extractionStatus !== 'CARGO_FULL';
          if (newlyBlocked) {
            miningCargoFullCounter += 1;
            pushMiningPickup({
              x: x + (rawMiningBeam.endX - x) * 0.25,
              y: y + (rawMiningBeam.endY - y) * 0.25 - 24,
              text: 'CARGO FULL · FREE 1 BAY FOR STASIS POD',
              accentColor: '#FB7185',
              maxAge: 2.2,
              isWarning: true,
            });
          }
          nextStatus = 'CARGO_FULL';
          displayProgress = nextContainment;
          hostiles[hIdx] = {
            ...target,
            shieldRegenCooldown: Math.max(
              target.shieldRegenCooldown,
              spec.shieldRegenDelay,
            ),
            stasisSlowTimer: 0.28,
          };
        } else if (!inCaptureRange) {
          nextStatus = 'MOVE_CLOSER';
          displayProgress = nextContainment;
          hostiles[hIdx] = {
            ...target,
            shieldRegenCooldown: Math.max(
              target.shieldRegenCooldown,
              spec.shieldRegenDelay,
            ),
            stasisSlowTimer: 0.28,
          };
        } else {
          nextContainment = Math.min(
            1,
            nextContainment + (dt * extractionSpeedMult) / captureDuration,
          );
          displayProgress = nextContainment;
          nextStatus = 'CONTAINING';

          if (nextContainment >= 1.0) {
            const specimen: StasisSpecimenMetadata = {
              specimenId: `pod-${currentBeamSector.key}-${target.archetypeId.toLowerCase()}-${Math.round(worldTime * 100)}-${eventCounter + 1}`,
              speciesId: target.archetypeId,
              speciesName: spec.name,
              category: 'HOSTILE_FAUNA',
              temperament,
              sizeClass,
              colorMorphId: variant?.id ?? 'STANDARD',
              colorMorphLabel: variant?.label ?? 'Standard',
              variantRarity: variant?.rarity ?? 'COMMON',
              accentColor,
              capturedAtWorldTime: worldTime,
              capturedSectorKey: currentBeamSector.key,
              capturedSectorName: currentBeamSector.name,
            };
            if (
              completeSpecimenCapture(
                specimen,
                target.x,
                target.y,
                Math.max(54, spec.collisionRadius * 2.1),
              )
            ) {
              hostiles = hostiles.filter((_, idx) => idx !== hIdx);
              nextStatus = 'CAPTURED';
              displayProgress = 0;
            }
          } else {
            hostiles[hIdx] = {
              ...target,
              shieldRegenCooldown: Math.max(
                target.shieldRegenCooldown,
                spec.shieldRegenDelay,
              ),
              containmentProgress: nextContainment,
              stasisSlowTimer: 0.28,
            };
          }
        }
      }

      const telemetry: WildlifeBeamTargetTelemetry = {
        entityId: target.id,
        kind: 'HOSTILE',
        speciesId: target.archetypeId,
        speciesName: spec.name,
        temperament,
        sizeClass,
        colorMorphId: variant?.id ?? 'STANDARD',
        colorMorphLabel: variant?.label ?? 'Standard',
        variantRarity: variant?.rarity ?? 'COMMON',
        accentColor,
        hullRatio: target.maxHull > 0 ? Math.max(0, nextHull / target.maxHull) : 0,
        shieldRatio:
          target.maxShield > 0 ? Math.max(0, nextShield / target.maxShield) : 0,
        captureThreshold: HOSTILE_CAPTURE_HULL_THRESHOLD,
        containmentProgress: nextContainment,
        inCaptureRange,
      };

      nextMiningBeam = {
        ...rawMiningBeam,
        beamMode: 'CONTAINMENT',
        extractionProgress: Math.max(0, Math.min(1, displayProgress)),
        extractionStatus: nextStatus,
        lockedTargetCyclesRemaining: null,
        lockedTargetMaxCycles: null,
        wildlifeTarget: nextStatus === 'CAPTURED' ? null : telemetry,
      };
    }
  } else if (
    exitDir === null &&
    rawMiningBeam.active &&
    rawMiningBeam.hasImpact &&
    rawMiningBeam.targetId &&
    rawMiningBeam.impactKind === 'WILDLIFE_DOCILE'
  ) {
    type DocileLookup = {
      species: BioSpeciesKind;
      id: string;
      x: number;
      y: number;
      radius: number;
      colorVariantId?: string;
      variantLabel?: string;
      variantRarity?: import('../../types/universe').BioVariantRarity;
      accentColor: string;
      containmentProgress: number;
      setProgress: (prog: number) => void;
      removeEntity: () => void;
    };

    const findDocileTarget = (targetId: string): DocileLookup | null => {
      const levIdx = ecology.leviathans.findIndex((e) => e.id === targetId);
      if (levIdx >= 0) {
        const e = ecology.leviathans[levIdx];
        return {
          species: 'VOID_LEVIATHAN',
          id: e.id,
          x: e.x,
          y: e.y,
          radius: BIO_SPECIES_PROFILES.VOID_LEVIATHAN.captureHitRadius * e.scale,
          colorVariantId: e.colorVariantId,
          variantLabel: e.variantLabel,
          variantRarity: e.variantRarity,
          accentColor: e.accentColor || '#2DD4BF',
          containmentProgress: e.containmentProgress ?? 0,
          setProgress: (prog) => {
            ecology = {
              ...ecology,
              leviathans: ecology.leviathans.map((item, idx) =>
                idx === levIdx ? { ...item, containmentProgress: prog } : item,
              ),
            };
          },
          removeEntity: () => {
            ecology = {
              ...ecology,
              leviathans: ecology.leviathans.filter((_, idx) => idx !== levIdx),
            };
          },
        };
      }
      const mantaIdx = ecology.mantas.findIndex((e) => e.id === targetId);
      if (mantaIdx >= 0) {
        const e = ecology.mantas[mantaIdx];
        return {
          species: 'CORONA_MANTA',
          id: e.id,
          x: e.x,
          y: e.y,
          radius: BIO_SPECIES_PROFILES.CORONA_MANTA.captureHitRadius * e.scale,
          colorVariantId: e.colorVariantId,
          variantLabel: e.variantLabel,
          variantRarity: e.variantRarity,
          accentColor: e.wingColor || '#FBBF24',
          containmentProgress: e.containmentProgress ?? 0,
          setProgress: (prog) => {
            ecology = {
              ...ecology,
              mantas: ecology.mantas.map((item, idx) =>
                idx === mantaIdx ? { ...item, containmentProgress: prog } : item,
              ),
            };
          },
          removeEntity: () => {
            ecology = {
              ...ecology,
              mantas: ecology.mantas.filter((_, idx) => idx !== mantaIdx),
            };
          },
        };
      }
      const swIdx = ecology.swarmerClusters.findIndex((e) => e.id === targetId);
      if (swIdx >= 0) {
        const e = ecology.swarmerClusters[swIdx];
        let cx = e.nestX;
        let cy = e.nestY;
        if (e.boids.length > 0) {
          let bx = 0;
          let by = 0;
          for (const b of e.boids) {
            bx += b.x;
            by += b.y;
          }
          cx = bx / e.boids.length;
          cy = by / e.boids.length;
        }
        return {
          species: 'ASTEROID_SWARMER',
          id: e.id,
          x: cx,
          y: cy,
          radius: BIO_SPECIES_PROFILES.ASTEROID_SWARMER.captureHitRadius,
          colorVariantId: e.colorVariantId,
          variantLabel: e.variantLabel,
          variantRarity: e.variantRarity,
          accentColor: e.glowColor || '#A3E635',
          containmentProgress: e.containmentProgress ?? 0,
          setProgress: (prog) => {
            ecology = {
              ...ecology,
              swarmerClusters: ecology.swarmerClusters.map((item, idx) =>
                idx === swIdx ? { ...item, containmentProgress: prog } : item,
              ),
            };
          },
          removeEntity: () => {
            ecology = {
              ...ecology,
              swarmerClusters: ecology.swarmerClusters.filter((_, idx) => idx !== swIdx),
            };
          },
        };
      }
      const jellyIdx = ecology.jellies.findIndex((e) => e.id === targetId);
      if (jellyIdx >= 0) {
        const e = ecology.jellies[jellyIdx];
        return {
          species: 'AETHER_JELLY',
          id: e.id,
          x: e.x,
          y: e.y,
          radius: BIO_SPECIES_PROFILES.AETHER_JELLY.captureHitRadius * e.scale,
          colorVariantId: e.colorVariantId,
          variantLabel: e.variantLabel,
          variantRarity: e.variantRarity,
          accentColor: e.filamentColor || '#C084FC',
          containmentProgress: e.containmentProgress ?? 0,
          setProgress: (prog) => {
            ecology = {
              ...ecology,
              jellies: ecology.jellies.map((item, idx) =>
                idx === jellyIdx ? { ...item, containmentProgress: prog } : item,
              ),
            };
          },
          removeEntity: () => {
            ecology = {
              ...ecology,
              jellies: ecology.jellies.filter((_, idx) => idx !== jellyIdx),
            };
          },
        };
      }
      const nautList = ecology.nautiluses ?? [];
      const nautIdx = nautList.findIndex((e) => e.id === targetId);
      if (nautIdx >= 0) {
        const e = nautList[nautIdx];
        return {
          species: 'GLACIAL_NAUTILUS',
          id: e.id,
          x: e.x,
          y: e.y,
          radius: BIO_SPECIES_PROFILES.GLACIAL_NAUTILUS.captureHitRadius * e.scale,
          colorVariantId: e.colorVariantId,
          variantLabel: e.variantLabel,
          variantRarity: e.variantRarity,
          accentColor: e.ciliaColor || '#38BDF8',
          containmentProgress: e.containmentProgress ?? 0,
          setProgress: (prog) => {
            ecology = {
              ...ecology,
              nautiluses: nautList.map((item, idx) =>
                idx === nautIdx ? { ...item, containmentProgress: prog } : item,
              ),
            };
          },
          removeEntity: () => {
            ecology = {
              ...ecology,
              nautiluses: nautList.filter((_, idx) => idx !== nautIdx),
            };
          },
        };
      }
      const striderList = ecology.striders ?? [];
      const striderIdx = striderList.findIndex((e) => e.id === targetId);
      if (striderIdx >= 0) {
        const e = striderList[striderIdx];
        return {
          species: 'PRISM_STRIDER',
          id: e.id,
          x: e.x,
          y: e.y,
          radius: BIO_SPECIES_PROFILES.PRISM_STRIDER.captureHitRadius * e.scale,
          colorVariantId: e.colorVariantId,
          variantLabel: e.variantLabel,
          variantRarity: e.variantRarity,
          accentColor: e.prismColor || '#818CF8',
          containmentProgress: e.containmentProgress ?? 0,
          setProgress: (prog) => {
            ecology = {
              ...ecology,
              striders: striderList.map((item, idx) =>
                idx === striderIdx ? { ...item, containmentProgress: prog } : item,
              ),
            };
          },
          removeEntity: () => {
            ecology = {
              ...ecology,
              striders: striderList.filter((_, idx) => idx !== striderIdx),
            };
          },
        };
      }
      const drifterList = ecology.drifters ?? [];
      const drifterIdx = drifterList.findIndex((e) => e.id === targetId);
      if (drifterIdx >= 0) {
        const e = drifterList[drifterIdx];
        return {
          species: 'SOLAR_DRIFTER',
          id: e.id,
          x: e.x,
          y: e.y,
          radius: BIO_SPECIES_PROFILES.SOLAR_DRIFTER.captureHitRadius * e.scale,
          colorVariantId: e.colorVariantId,
          variantLabel: e.variantLabel,
          variantRarity: e.variantRarity,
          accentColor: e.sailColor || '#FB923C',
          containmentProgress: e.containmentProgress ?? 0,
          setProgress: (prog) => {
            ecology = {
              ...ecology,
              drifters: drifterList.map((item, idx) =>
                idx === drifterIdx ? { ...item, containmentProgress: prog } : item,
              ),
            };
          },
          removeEntity: () => {
            ecology = {
              ...ecology,
              drifters: drifterList.filter((_, idx) => idx !== drifterIdx),
            };
          },
        };
      }
      return null;
    };

    const docile = findDocileTarget(rawMiningBeam.targetId);
    if (docile) {
      activeDocileContainmentId = docile.id;
      const profile = BIO_SPECIES_PROFILES[docile.species];
      const variant = getBioColorVariant(docile.species, docile.colorVariantId);
      const colorMorphId = variant?.id ?? docile.colorVariantId ?? 'STANDARD';
      const colorMorphLabel = variant?.label ?? docile.variantLabel ?? 'Standard';
      const variantRarity = variant?.rarity ?? docile.variantRarity ?? 'COMMON';

      const edgeDist = Math.max(
        0,
        Math.hypot(docile.x - x, docile.y - y) - docile.radius,
      );
      const inCaptureRange = edgeDist <= closeCaptureRange;
      const activeShip =
        hangarShips.find((s) => s.id === state.activeShipId) ?? hangarShips[0];
      const maxSlots = activeShip ? getShipCargoCapacity(activeShip, state) : 0;
      const hasFreeBay = Boolean(activeShip && activeShip.cargo.length < maxSlots);

      let nextContainment = docile.containmentProgress;
      let nextStatus: MiningExtractionStatus = 'CONTAINING';

      if (!hasFreeBay) {
        const newlyBlocked =
          state.ship.miningBeam.extractionStatus !== 'CARGO_FULL';
        if (newlyBlocked) {
          miningCargoFullCounter += 1;
          pushMiningPickup({
            x: x + (rawMiningBeam.endX - x) * 0.25,
            y: y + (rawMiningBeam.endY - y) * 0.25 - 24,
            text: 'CARGO FULL · FREE 1 BAY FOR STASIS POD',
            accentColor: '#FB7185',
            maxAge: 2.2,
            isWarning: true,
          });
        }
        nextStatus = 'CARGO_FULL';
      } else if (!inCaptureRange) {
        nextStatus = 'MOVE_CLOSER';
      } else {
        nextContainment = Math.min(
          1,
          nextContainment + (dt * extractionSpeedMult) / profile.captureDurationSec,
        );
        if (nextContainment >= 1.0) {
          const specimen: StasisSpecimenMetadata = {
            specimenId: `pod-${currentBeamSector.key}-${docile.species.toLowerCase()}-${Math.round(worldTime * 100)}-${eventCounter + 1}`,
            speciesId: docile.species,
            speciesName: profile.name,
            category: 'DOCILE_ECOLOGY',
            temperament: profile.temperament,
            sizeClass: profile.sizeClass,
            colorMorphId,
            colorMorphLabel,
            variantRarity,
            accentColor: docile.accentColor,
            capturedAtWorldTime: worldTime,
            capturedSectorKey: currentBeamSector.key,
            capturedSectorName: currentBeamSector.name,
          };
          if (
            completeSpecimenCapture(
              specimen,
              docile.x,
              docile.y,
              Math.max(54, docile.radius * 1.65),
            )
          ) {
            docile.removeEntity();
            nextStatus = 'CAPTURED';
            nextContainment = 0;
          }
        } else {
          docile.setProgress(nextContainment);
        }
      }

      const telemetry: WildlifeBeamTargetTelemetry = {
        entityId: docile.id,
        kind: 'DOCILE',
        speciesId: docile.species,
        speciesName: profile.name,
        temperament: profile.temperament,
        sizeClass: profile.sizeClass,
        colorMorphId,
        colorMorphLabel,
        variantRarity,
        accentColor: docile.accentColor,
        hullRatio: 1,
        shieldRatio: 0,
        captureThreshold: 1,
        containmentProgress: nextContainment,
        inCaptureRange,
      };

      nextMiningBeam = {
        ...rawMiningBeam,
        beamMode: 'CONTAINMENT',
        extractionProgress: Math.max(0, Math.min(1, nextContainment)),
        extractionStatus: nextStatus,
        lockedTargetCyclesRemaining: null,
        lockedTargetMaxCycles: null,
        wildlifeTarget: nextStatus === 'CAPTURED' ? null : telemetry,
      };
    }
  } else if (
    exitDir === null &&
    rawMiningBeam.active &&
    rawMiningBeam.hasImpact &&
    rawMiningBeam.targetId
  ) {
    const npcTerritoryOwner = getNpcFactionClaimAt(
      state.npcFactions,
      currentGridX,
      currentGridY,
    );
    if (npcTerritoryOwner && !canPlayerMineInNpcSector(npcTerritoryOwner)) {
      nextMiningBeam = {
        ...rawMiningBeam,
        extractionProgress: 0,
        extractionStatus: 'TERRITORY_RESTRICTED',
        lockedTargetCyclesRemaining: null,
        lockedTargetMaxCycles: null,
      };
    } else {
      const isWreckSalvaged = Boolean(
        salvagedVoidgateWrecks[currentBeamSector.key],
      );
      const resolved = resolveMiningTargetInfo(
        currentBeamSector,
        rawMiningBeam.targetId,
        rawMiningBeam.impactKind,
        scannedSet,
        asteroidNodes,
        worldTime,
        isWreckSalvaged,
      );

      if (!resolved.mineable) {
        nextMiningBeam = {
          ...rawMiningBeam,
          extractionProgress: 0,
          extractionStatus: resolved.status,
          lockedTargetCyclesRemaining: resolved.remainingCycles,
          lockedTargetMaxCycles: resolved.maxCycles,
        };
      } else if (
        rawMiningBeam.impactKind === 'FALLEN_VOIDGATE' &&
        currentBeamSector.fallenVoidgateWreck
      ) {
        const wreck = currentBeamSector.fallenVoidgateWreck;
        const activeShip =
          hangarShips.find((s) => s.id === state.activeShipId) ??
          hangarShips[0];
        const freeGateCoreCap = activeShip
          ? getShipFreeCapacityForItem(
              activeShip.cargo,
              activeSpec.cargoSlots,
              'gate_core',
            )
          : 0;

        if (!activeShip || freeGateCoreCap <= 0) {
          const newlyBlocked =
            state.ship.miningBeam.extractionStatus !== 'CARGO_FULL';
          if (newlyBlocked) {
            miningCargoFullCounter += 1;
            pushMiningPickup({
              x: x + (rawMiningBeam.endX - x) * 0.25,
              y: y + (rawMiningBeam.endY - y) * 0.25 - 24,
              text: 'CARGO HOLD FULL',
              accentColor: '#FB7185',
              maxAge: 2.0,
              isWarning: true,
            });
          }
          nextMiningBeam = {
            ...rawMiningBeam,
            extractionProgress: 0,
            extractionStatus: 'CARGO_FULL',
            lockedTargetCyclesRemaining: 1,
            lockedTargetMaxCycles: 1,
          };
        } else {
          const sameTarget =
            state.ship.miningBeam.active &&
            state.ship.miningBeam.extractionStatus === 'EXTRACTING' &&
            state.ship.miningBeam.targetId === rawMiningBeam.targetId;
          const baseProgress = sameTarget
            ? state.ship.miningBeam.extractionProgress
            : 0;
          let nextProgress =
            baseProgress +
            (dt * extractionSpeedMult) / FALLEN_VOIDGATE_MINING_DURATION;
          let nextStatus: MiningExtractionStatus = 'EXTRACTING';
          let nextCyclesRemaining = 1;

          if (nextProgress >= 1.0) {
            const { nextCargo, added } = addItemToShipHold(
              activeShip.cargo,
              activeSpec.cargoSlots,
              'gate_core',
              1,
            );
            if (added > 0) {
              hangarShips = hangarShips.map((s) =>
                s.id === activeShip.id ? { ...s, cargo: nextCargo } : s,
              );
              salvagedVoidgateWrecks = {
                ...salvagedVoidgateWrecks,
                [currentBeamSector.key]: true,
              };
              gateCoresRecovered += 1;
              eventCounter += 1;
              lastGateCoreRecoveredEvent = {
                id: eventCounter,
                sectorKey: currentBeamSector.key,
                wreckId: wreck.id,
                wreckName: wreck.name,
                totalRecovered: gateCoresRecovered,
                milestoneTarget: GATE_CORE_MILESTONE_TARGET,
                depositedToCargo: true,
                timestamp: worldTime,
              };
              pushMiningPickup({
                x: x + (rawMiningBeam.endX - x) * 0.36,
                y: y + (rawMiningBeam.endY - y) * 0.36 - 18,
                text: '+1 Gate Core',
                accentColor: '#38BDF8',
                maxAge: 2.2,
              });
              nextProgress = 0;
              nextStatus = 'DEPLETED';
              nextCyclesRemaining = 0;
            }
          }

          nextMiningBeam = {
            ...rawMiningBeam,
            extractionProgress: Math.max(0, Math.min(1, nextProgress)),
            extractionStatus: nextStatus,
            lockedTargetCyclesRemaining: nextCyclesRemaining,
            lockedTargetMaxCycles: 1,
          };
        }
      } else {
        const activeShip =
          hangarShips.find((s) => s.id === state.activeShipId) ??
          hangarShips[0];
        const fittableDeposits = activeShip
          ? resolved.deposits.filter(
              (dep) =>
                getShipFreeCapacityForItem(
                  activeShip.cargo,
                  activeSpec.cargoSlots,
                  dep.resourceId,
                ) > 0,
            )
          : [];

        if (!activeShip || fittableDeposits.length === 0) {
          const newlyBlocked =
            state.ship.miningBeam.extractionStatus !== 'CARGO_FULL';
          if (newlyBlocked) {
            miningCargoFullCounter += 1;
            pushMiningPickup({
              x: x + (rawMiningBeam.endX - x) * 0.25,
              y: y + (rawMiningBeam.endY - y) * 0.25 - 24,
              text: 'CARGO HOLD FULL',
              accentColor: '#FB7185',
              maxAge: 2.0,
              isWarning: true,
            });
          }
          nextMiningBeam = {
            ...rawMiningBeam,
            extractionProgress: 0,
            extractionStatus: 'CARGO_FULL',
            lockedTargetCyclesRemaining: resolved.remainingCycles,
            lockedTargetMaxCycles: resolved.maxCycles,
          };
        } else {
          const sameTarget =
            state.ship.miningBeam.active &&
            state.ship.miningBeam.extractionStatus === 'EXTRACTING' &&
            state.ship.miningBeam.targetId === rawMiningBeam.targetId;
          const baseProgress = sameTarget
            ? state.ship.miningBeam.extractionProgress
            : 0;
          let nextProgress =
            baseProgress +
            (dt * extractionSpeedMult) / MINING_EXTRACTION_CYCLE_DURATION;
          let nextStatus: MiningExtractionStatus = 'EXTRACTING';
          let nextCyclesRemaining = resolved.remainingCycles;

          if (nextProgress >= 1.0) {
            miningCycleCounter += 1;
            const rolled = rollRichnessWeightedDeposit(
              fittableDeposits,
              miningCycleCounter,
              rawMiningBeam.targetId,
            );
            const { nextCargo, added } = addItemToShipHold(
              activeShip.cargo,
              activeSpec.cargoSlots,
              rolled.deposit.resourceId,
              rolled.quantity,
            );

            if (added > 0) {
              hangarShips = hangarShips.map((s) =>
                s.id === activeShip.id ? { ...s, cargo: nextCargo } : s,
              );
              const itemDef = getInventoryItemDef(rolled.deposit.resourceId);
              const resDef = RESOURCE_REGISTRY[rolled.deposit.resourceId];
              const itemName =
                itemDef?.name ?? resDef?.name ?? rolled.deposit.resourceId;
              const accentColor =
                resDef?.accentColor ?? itemDef?.accentColor ?? '#FBBF24';

              const minedPlanet =
                rawMiningBeam.impactKind === 'PLANET'
                  ? currentBeamSector.planets.find(
                      (p) => p.id === rawMiningBeam.targetId,
                    )
                  : undefined;

              eventCounter += 1;
              lastMiningHarvestEvent = {
                id: eventCounter,
                itemId: rolled.deposit.resourceId,
                itemName,
                quantity: added,
                targetName: resolved.targetName,
                accentColor,
                context: {
                  sourceKind:
                    rawMiningBeam.impactKind === 'PLANET'
                      ? 'PLANET'
                      : rawMiningBeam.impactKind === 'MOON'
                        ? 'MOON'
                        : 'ASTEROID_BELT',
                  ...(minedPlanet
                    ? { planetCategory: minedPlanet.category }
                    : {}),
                  regionKind: currentBeamSector.regionKind,
                },
              };

              const miningContractRes = advanceContractsOnHarvest(
                activeContracts,
                lastMiningHarvestEvent,
                eventCounter,
                worldTime,
              );
              activeContracts = miningContractRes.nextActiveContracts;
              eventCounter = miningContractRes.nextEventCounter;
              if (miningContractRes.completedEvent) {
                lastContractEvent = miningContractRes.completedEvent;
              }

              pushMiningPickup({
                x: x + (rawMiningBeam.endX - x) * 0.36,
                y: y + (rawMiningBeam.endY - y) * 0.36 - 18,
                text: `+${added} ${itemName}`,
                accentColor,
                maxAge: 1.75,
              });

              if (resolved.isAsteroidNode && resolved.maxCycles !== null) {
                const updatedRemaining = Math.max(
                  0,
                  (resolved.remainingCycles ?? resolved.maxCycles) - 1,
                );
                const depletedNow = updatedRemaining <= 0;
                asteroidNodes = {
                  ...asteroidNodes,
                  [rawMiningBeam.targetId]: {
                    remainingCycles: updatedRemaining,
                    depletedAtWorldTime: depletedNow ? worldTime : null,
                  },
                };
                nextCyclesRemaining = updatedRemaining;
                if (depletedNow) {
                  miningNodeDepletedCounter += 1;
                  nextProgress = 0;
                  nextStatus = 'DEPLETED';
                  pushMiningPickup({
                    x: rawMiningBeam.endX,
                    y: rawMiningBeam.endY - 14,
                    text: 'NODE DEPLETED',
                    accentColor: '#94A3B8',
                    maxAge: 1.45,
                  });
                } else {
                  nextProgress = Math.max(0, nextProgress - 1.0);
                }
              } else {
                nextProgress = Math.max(0, nextProgress - 1.0);
              }

              // Re-check if active ship's cargo hold is now full for all deposits on this target
              if (nextStatus === 'EXTRACTING') {
                const stillFits = resolved.deposits.some(
                  (dep) =>
                    getShipFreeCapacityForItem(
                      nextCargo,
                      activeSpec.cargoSlots,
                      dep.resourceId,
                    ) > 0,
                );
                if (!stillFits) {
                  nextStatus = 'CARGO_FULL';
                  nextProgress = 0;
                  miningCargoFullCounter += 1;
                  pushMiningPickup({
                    x: x + (rawMiningBeam.endX - x) * 0.25,
                    y: y + (rawMiningBeam.endY - y) * 0.25 - 38,
                    text: 'CARGO HOLD FULL',
                    accentColor: '#FB7185',
                    maxAge: 2.0,
                    isWarning: true,
                  });
                }
              }
            } else {
              nextStatus = 'CARGO_FULL';
              nextProgress = 0;
              miningCargoFullCounter += 1;
            }
          }

          nextMiningBeam = {
            ...rawMiningBeam,
            extractionProgress: Math.min(1, Math.max(0, nextProgress)),
            extractionStatus: nextStatus,
            lockedTargetCyclesRemaining: nextCyclesRemaining,
            lockedTargetMaxCycles: resolved.maxCycles,
          };
        }
      }
    }
  }

  // Interactive Derelicts & Salvage POIs: Salvage Tether, Volatile/Booby-Trap Fuses & Detonations
  let salvageStates = state.salvageStates ?? {};
  let activeSalvageFuses =
    exitDir !== null ? [] : (state.activeSalvageFuses ?? []);
  let salvageBlastEffects =
    exitDir !== null ? [] : (state.salvageBlastEffects ?? []);
  let lastSalvageEvent = state.lastSalvageEvent ?? null;
  let lastSalvageDetonationEvent = state.lastSalvageDetonationEvent ?? null;
  let salvageFuseAlarmCounter = state.salvageFuseAlarmCounter ?? 0;
  let salvageBlastDamage = 0;
  let activeSalvageScoop: ScoopState | null = null;

  if (exitDir === null && dt > 0) {
    const salvageRes = stepSalvageSimulation({
      globalSeed: state.globalSeed,
      sector: currentBeamSector,
      prevScoop: state.ship.scoop ?? createIdleScoopState(),
      shipX: x,
      shipY: y,
      isDocked,
      cruiseActive,
      miningBeamActive: nextMiningBeam.active,
      hangarShips,
      activeShipId: state.activeShipId,
      cargoSlots: activeSpec.cargoSlots,
      extractionSpeedMultiplier:
        extractionSpeedMult * salvageMilestoneMultiplier,
      salvageStates,
      activeSalvageFuses,
      salvageBlastEffects,
      eventCounter,
      miningCargoFullCounter,
      salvageFuseAlarmCounter,
      dt,
    });

    activeSalvageScoop = salvageRes.salvageScoop;
    hangarShips = salvageRes.hangarShips;
    salvageStates = salvageRes.salvageStates;
    activeSalvageFuses = salvageRes.activeSalvageFuses;
    salvageBlastEffects = salvageRes.salvageBlastEffects;
    eventCounter = salvageRes.eventCounter;
    miningCargoFullCounter = salvageRes.miningCargoFullCounter;
    salvageFuseAlarmCounter = salvageRes.salvageFuseAlarmCounter;
    if (salvageRes.completionEvent) {
      lastSalvageEvent = salvageRes.completionEvent;

      // Advance active salvage contracts
      const salvageContractRes = advanceContractsOnSalvage(
        activeContracts,
        salvageRes.completionEvent,
        eventCounter,
        worldTime,
      );
      activeContracts = salvageContractRes.nextActiveContracts;
      eventCounter = salvageContractRes.nextEventCounter;
      if (salvageContractRes.completedEvent) {
        lastContractEvent = salvageContractRes.completedEvent;
      }

      // Decode a multi-hop Salvage Lead / Distress Signal and auto-plot via routing.ts when idle
      const decodedLeadRes = tryDecodeSalvageLead({
        globalSeed: state.globalSeed,
        galaxyConfig: state.galaxyConfig,
        currentGridX,
        currentGridY,
        discovery,
        salvageLeads,
        galacticRoute,
        salvageEvent: salvageRes.completionEvent,
        worldTime,
        eventCounter,
      });
      salvageLeads = decodedLeadRes.nextSalvageLeads;
      galacticRoute = decodedLeadRes.nextGalacticRoute;
      eventCounter = decodedLeadRes.nextEventCounter;
      if (decodedLeadRes.leadEvent) {
        lastSalvageLeadEvent = decodedLeadRes.leadEvent;
      }
    }
    if (salvageRes.detonationEvent) {
      lastSalvageDetonationEvent = salvageRes.detonationEvent;
    }
    for (const readout of salvageRes.pickupReadouts) {
      pushMiningPickup(readout);
    }
    if (salvageRes.blastParticles.length > 0) {
      particles = [...particles, ...salvageRes.blastParticles];
      if (particles.length > MAX_PARTICLES) {
        particles = particles.slice(particles.length - MAX_PARTICLES);
      }
    }
    if (salvageRes.cameraShakeBoost > 0) {
      cameraShake = Math.max(cameraShake, salvageRes.cameraShakeBoost);
    }
    if (salvageRes.knockbackVx !== 0 || salvageRes.knockbackVy !== 0) {
      vx += salvageRes.knockbackVx;
      vy += salvageRes.knockbackVy;
      speed = Math.hypot(vx, vy);
    }
    salvageBlastDamage = salvageRes.shipBlastDamage;

    // Nearby derelict detonations startle Asteroid Swarmer nests
    if (
      salvageRes.detonationPoints.length > 0 &&
      ecology.swarmerClusters.length > 0
    ) {
      let provokedAny = false;
      const nextSwarmers = ecology.swarmerClusters.map((cluster) => {
        if (cluster.provoked) return cluster;
        const nearBlast = salvageRes.detonationPoints.some(
          (pt) => Math.hypot(cluster.nestX - pt.x, cluster.nestY - pt.y) <= 950,
        );
        if (!nearBlast) return cluster;
        provokedAny = true;
        return { ...cluster, provoked: true };
      });
      if (provokedAny) {
        ecology = { ...ecology, swarmerClusters: nextSwarmers };
      }
    }
  }

  // Proximity Scoop: Gas Atmospheres, Nebulae, Star Coronas, Exotics, Comets & Non-Lethal Bio-Sampling
  const scoopResult =
    exitDir !== null || activeSalvageScoop !== null
      ? {
          scoop: activeSalvageScoop ?? createIdleScoopState(),
          hangarShips,
          miningCycleCounter,
          eventCounter,
          miningCargoFullCounter,
          harvestEvent: null,
          pickupReadout: null,
        }
      : stepProximityScoop({
          globalSeed: state.globalSeed,
          sector: currentBeamSector,
          ecology,
          phenomenaState,
          prevScoop: state.ship.scoop ?? createIdleScoopState(),
          shipX: x,
          shipY: y,
          isDocked,
          cruiseActive,
          miningBeamActive: nextMiningBeam.active,
          passiveMiningEnabled: state.ship.passiveMiningEnabled !== false,
          hangarShips,
          activeShipId: state.activeShipId,
          cargoSlots: activeSpec.cargoSlots,
          miningCycleCounter,
          eventCounter,
          miningCargoFullCounter,
          extractionSpeedMultiplier: extractionSpeedMult,
          orbitSyncPlanetId,
          scannedBodyIds: scannedSet,
          worldTime,
          dt,
        });

  hangarShips = scoopResult.hangarShips;
  miningCycleCounter = scoopResult.miningCycleCounter;
  eventCounter = scoopResult.eventCounter;
  miningCargoFullCounter = scoopResult.miningCargoFullCounter;
  if (scoopResult.harvestEvent) {
    lastMiningHarvestEvent = scoopResult.harvestEvent;
    const scoopContractRes = advanceContractsOnHarvest(
      activeContracts,
      scoopResult.harvestEvent,
      eventCounter,
      worldTime,
    );
    activeContracts = scoopContractRes.nextActiveContracts;
    eventCounter = scoopContractRes.nextEventCounter;
    if (scoopContractRes.completedEvent) {
      lastContractEvent = scoopContractRes.completedEvent;
    }
  }
  if (scoopResult.pickupReadout) {
    pushMiningPickup(scoopResult.pickupReadout);
  }

  let finalScoop: ScoopState = scoopResult.scoop;

  // Extended Orbital Drone extraction on Fallen Voidgate Wrecks (requires prior Sensor Pulse scan)
  const fallenWreck = currentBeamSector.fallenVoidgateWreck;
  const passiveMiningEnabled = state.ship.passiveMiningEnabled !== false;
  if (
    exitDir === null &&
    dt > 0 &&
    !isDocked &&
    !cruiseActive &&
    !nextMiningBeam.active &&
    !activeSalvageScoop &&
    !finalScoop.active &&
    passiveMiningEnabled &&
    fallenWreck &&
    !salvagedVoidgateWrecks[currentBeamSector.key]
  ) {
    const droneRange = Math.max(
      FALLEN_VOIDGATE_SALVAGE_RANGE,
      fallenWreck.radius + 220,
    );
    const distToWreck = Math.hypot(x - fallenWreck.x, y - fallenWreck.y);
    if (distToWreck <= droneRange) {
      const targetId = `probe-fallen-voidgate-${fallenWreck.id}`;
      if (!scannedSet.has(fallenWreck.id)) {
        finalScoop = {
          active: false,
          mode: 'ORBITAL_PROBE',
          targetId,
          sourceName: fallenWreck.name,
          accentColor: '#38BDF8',
          sourceX: fallenWreck.x,
          sourceY: fallenWreck.y,
          sourceRadius: fallenWreck.radius,
          progress: 0,
          cargoFull: false,
          scanRequired: true,
        };
      } else {
        const activeShip =
          hangarShips.find((s) => s.id === state.activeShipId) ??
          hangarShips[0];
        const freeCap = activeShip
          ? getShipFreeCapacityForItem(
              activeShip.cargo,
              activeSpec.cargoSlots,
              'gate_core',
            )
          : 0;
        const prevScoop = state.ship.scoop ?? createIdleScoopState();
        if (!activeShip || freeCap <= 0) {
          if (!prevScoop.cargoFull) {
            miningCargoFullCounter += 1;
            pushMiningPickup({
              x,
              y: y - 26,
              text: 'CARGO HOLD FULL',
              accentColor: '#FB7185',
              maxAge: 2.0,
              isWarning: true,
            });
          }
          finalScoop = {
            active: true,
            mode: 'ORBITAL_PROBE',
            targetId,
            sourceName: fallenWreck.name,
            accentColor: '#38BDF8',
            sourceX: fallenWreck.x,
            sourceY: fallenWreck.y,
            sourceRadius: fallenWreck.radius,
            progress: 0,
            cargoFull: true,
            scanRequired: false,
          };
        } else {
          const sameTarget =
            prevScoop.active &&
            prevScoop.mode === 'ORBITAL_PROBE' &&
            prevScoop.targetId === targetId;
          const baseProgress = sameTarget ? prevScoop.progress : 0;
          const nextProgress =
            baseProgress +
            (dt * extractionSpeedMult) / FALLEN_VOIDGATE_DRONE_DURATION;

          if (nextProgress >= 1.0) {
            const { nextCargo, added } = addItemToShipHold(
              activeShip.cargo,
              activeSpec.cargoSlots,
              'gate_core',
              1,
            );
            if (added > 0) {
              hangarShips = hangarShips.map((s) =>
                s.id === activeShip.id ? { ...s, cargo: nextCargo } : s,
              );
              salvagedVoidgateWrecks = {
                ...salvagedVoidgateWrecks,
                [currentBeamSector.key]: true,
              };
              gateCoresRecovered += 1;
              eventCounter += 1;
              lastGateCoreRecoveredEvent = {
                id: eventCounter,
                sectorKey: currentBeamSector.key,
                wreckId: fallenWreck.id,
                wreckName: fallenWreck.name,
                totalRecovered: gateCoresRecovered,
                milestoneTarget: GATE_CORE_MILESTONE_TARGET,
                depositedToCargo: true,
                timestamp: worldTime,
              };
              pushMiningPickup({
                x: x + (fallenWreck.x - x) * 0.35,
                y: y + (fallenWreck.y - y) * 0.35 - 18,
                text: '+1 Gate Core',
                accentColor: '#38BDF8',
                maxAge: 2.2,
              });
              finalScoop = createIdleScoopState();
            }
          } else {
            finalScoop = {
              active: true,
              mode: 'ORBITAL_PROBE',
              targetId,
              sourceName: fallenWreck.name,
              accentColor: '#38BDF8',
              sourceX: fallenWreck.x,
              sourceY: fallenWreck.y,
              sourceRadius: fallenWreck.radius,
              progress: Math.max(0, Math.min(1, nextProgress)),
              cargoFull: false,
              scanRequired: false,
            };
          }
        }
      }
    }
  }

  // Gently decay containment progress on any non-targeted docile creatures
  if (dt > 0 && exitDir === null) {
    const decay = dt * 0.25;
    const decayList = <T extends { id: string; containmentProgress?: number }>(
      list: T[],
    ): T[] => {
      let changed = false;
      const next = list.map((item) => {
        if (
          item.id !== activeDocileContainmentId &&
          item.containmentProgress &&
          item.containmentProgress > 0
        ) {
          changed = true;
          return {
            ...item,
            containmentProgress: Math.max(0, item.containmentProgress - decay),
          };
        }
        return item;
      });
      return changed ? next : list;
    };
    const nextLeviathans = decayList(ecology.leviathans);
    const nextMantas = decayList(ecology.mantas);
    const nextSwarmers = decayList(ecology.swarmerClusters);
    const nextJellies = decayList(ecology.jellies);
    const nextNautiluses = decayList(ecology.nautiluses ?? []);
    const nextStriders = decayList(ecology.striders ?? []);
    const nextDrifters = decayList(ecology.drifters ?? []);
    if (
      nextLeviathans !== ecology.leviathans ||
      nextMantas !== ecology.mantas ||
      nextSwarmers !== ecology.swarmerClusters ||
      nextJellies !== ecology.jellies ||
      nextNautiluses !== (ecology.nautiluses ?? []) ||
      nextStriders !== (ecology.striders ?? []) ||
      nextDrifters !== (ecology.drifters ?? [])
    ) {
      ecology = {
        ...ecology,
        leviathans: nextLeviathans,
        mantas: nextMantas,
        swarmerClusters: nextSwarmers,
        jellies: nextJellies,
        nautiluses: nextNautiluses,
        striders: nextStriders,
        drifters: nextDrifters,
      };
    }
  }

  return {
    vx,
    vy,
    speed,
    cameraShake,
    eventCounter,
    hangarShips,
    particles,
    ecology,
    hostiles,
    logbook,
    lastSpecimenCaptureEvent,
    specimenCapturedCounter,
    activeContracts,
    lastContractEvent,
    salvageLeads,
    lastSalvageLeadEvent,
    galacticRoute,
    asteroidNodes,
    miningPickups,
    lastMiningHarvestEvent,
    miningNodeDepletedCounter,
    miningCargoFullCounter,
    miningCycleCounter,
    nextMiningBeam,
    nextScoop: finalScoop,
    salvageStates,
    activeSalvageFuses,
    salvageBlastEffects,
    lastSalvageEvent,
    lastSalvageDetonationEvent,
    salvageFuseAlarmCounter,
    salvageBlastDamage,
    salvagedVoidgateWrecks,
    gateCoresRecovered,
    lastGateCoreRecoveredEvent,
  };
}
