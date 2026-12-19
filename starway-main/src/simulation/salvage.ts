import {
  ActiveSalvageFuse,
  DeepSpacePoiData,
  ExhaustParticle,
  MiningPickupReadout,
  OwnedShip,
  SalvageBlastEffect,
  SalvageCompletionEvent,
  SalvageDetonationEvent,
  SalvagePoiResolution,
  ScoopState,
  SectorData,
} from '../types/universe';
import { createIdleScoopState } from './harvesting';
import {
  addItemToShipHold,
  getInventoryItemDef,
  getShipFreeCapacityForItem,
} from './inventory';
import {
  getSalvagePoiStatus,
  getSalvageTetherRange,
  isHazardousSalvage,
  isSalvagePoiKind,
  rollSalvageLoot,
  SALVAGE_BLAST_EFFECT_DURATION,
  SALVAGE_CYCLE_DURATION,
  SALVAGE_FUSE_IGNITION_PROGRESS,
} from './salvageCatalog';

export interface StepSalvageParams {
  globalSeed: string;
  sector: SectorData;
  prevScoop: ScoopState;
  shipX: number;
  shipY: number;
  isDocked: boolean;
  cruiseActive: boolean;
  miningBeamActive: boolean;
  hangarShips: OwnedShip[];
  activeShipId: string;
  cargoSlots: number;
  extractionSpeedMultiplier: number;
  salvageStates: Record<string, Record<string, SalvagePoiResolution>>;
  activeSalvageFuses: ActiveSalvageFuse[];
  salvageBlastEffects: SalvageBlastEffect[];
  eventCounter: number;
  miningCargoFullCounter: number;
  salvageFuseAlarmCounter: number;
  dt: number;
}

export interface StepSalvageResult {
  /** Non-null when an unresolved Salvage POI owns the ship's proximity tether this frame. */
  salvageScoop: ScoopState | null;
  hangarShips: OwnedShip[];
  salvageStates: Record<string, Record<string, SalvagePoiResolution>>;
  activeSalvageFuses: ActiveSalvageFuse[];
  salvageBlastEffects: SalvageBlastEffect[];
  eventCounter: number;
  miningCargoFullCounter: number;
  salvageFuseAlarmCounter: number;
  completionEvent: SalvageCompletionEvent | null;
  detonationEvent: SalvageDetonationEvent | null;
  pickupReadouts: Array<Omit<MiningPickupReadout, 'id' | 'age'>>;
  blastParticles: ExhaustParticle[];
  /** Total blast damage to apply to the ship via health.ts this frame. */
  shipBlastDamage: number;
  /** Outward radial knockback velocity delta to add to the ship. */
  knockbackVx: number;
  knockbackVy: number;
  /** Suggested minimum camera shake from any detonation this frame. */
  cameraShakeBoost: number;
  /** World coordinates of any detonation this frame (for Swarmer provocation, etc.). */
  detonationPoints: Array<{ x: number; y: number }>;
}

/**
 * Pure blast damage falloff curve: 100% damage at epicenter, tapering smoothly to 25%
 * at the outer blast perimeter, and 0 outside blastRadius.
 */
export function computeSalvageBlastDamage(
  distance: number,
  blastRadius: number,
  baseDamage: number,
): number {
  if (blastRadius <= 0 || baseDamage <= 0 || distance > blastRadius) {
    return 0;
  }
  const norm = Math.max(0, Math.min(1, distance / blastRadius));
  const falloff = 1 - norm * 0.75;
  return baseDamage * falloff;
}

/**
 * Finds the closest unresolved salvage POI within tether range of (shipX, shipY).
 */
export function findActiveSalvageTarget(
  sector: SectorData,
  salvageStates: Record<string, Record<string, SalvagePoiResolution>>,
  shipX: number,
  shipY: number,
): DeepSpacePoiData | null {
  let best: DeepSpacePoiData | null = null;
  let bestDistSq = Infinity;

  for (const poi of sector.pois) {
    if (!isSalvagePoiKind(poi.kind)) continue;
    const status = getSalvagePoiStatus(salvageStates, sector.key, poi.id);
    if (status !== null) continue;

    const range = getSalvageTetherRange(poi);
    const dx = shipX - poi.x;
    const dy = shipY - poi.y;
    const distSq = dx * dx + dy * dy;
    if (distSq <= range * range && distSq < bestDistSq) {
      bestDistSq = distSq;
      best = poi;
    }
  }

  return best;
}

/**
 * Advances interactive salvage tethering, volatile/booby-trap fuse countdowns,
 * loot transfers, and blast wave detonations for the current sector.
 */
export function stepSalvageSimulation(
  params: StepSalvageParams,
): StepSalvageResult {
  const {
    globalSeed,
    sector,
    prevScoop,
    shipX,
    shipY,
    isDocked,
    cruiseActive,
    miningBeamActive,
    activeShipId,
    cargoSlots,
    extractionSpeedMultiplier,
    dt,
  } = params;

  let hangarShips = params.hangarShips;
  let salvageStates = params.salvageStates;
  let eventCounter = params.eventCounter;
  let miningCargoFullCounter = params.miningCargoFullCounter;
  let salvageFuseAlarmCounter = params.salvageFuseAlarmCounter;
  let completionEvent: SalvageCompletionEvent | null = null;
  let detonationEvent: SalvageDetonationEvent | null = null;
  const pickupReadouts: Array<Omit<MiningPickupReadout, 'id' | 'age'>> = [];
  const blastParticles: ExhaustParticle[] = [];
  let shipBlastDamage = 0;
  let knockbackVx = 0;
  let knockbackVy = 0;
  let cameraShakeBoost = 0;
  const detonationPoints: Array<{ x: number; y: number }> = [];

  // 1. Age existing blast shockwave rings
  const nextBlastEffects: SalvageBlastEffect[] = [];
  for (const fx of params.salvageBlastEffects) {
    const nextAge = fx.age + dt;
    if (nextAge < fx.duration) {
      nextBlastEffects.push({ ...fx, age: nextAge });
    }
  }

  // 2. Tick active volatile / armed scuttle fuses
  const nextFuses: ActiveSalvageFuse[] = [];
  for (const fuse of params.activeSalvageFuses) {
    const nextElapsed = fuse.elapsed + dt;
    if (nextElapsed >= fuse.duration) {
      // Detonate!
      const sectorMap = salvageStates[sector.key] ?? {};
      salvageStates = {
        ...salvageStates,
        [sector.key]: {
          ...sectorMap,
          [fuse.poiId]: 'DETONATED',
        },
      };

      eventCounter += 1;
      nextBlastEffects.push({
        id: eventCounter,
        x: fuse.x,
        y: fuse.y,
        maxRadius: fuse.blastRadius,
        age: 0,
        duration: SALVAGE_BLAST_EFFECT_DURATION,
        color: fuse.hazardKind === 'ARMED_SCUTTLE' ? '#FB7185' : '#F97316',
      });

      detonationPoints.push({ x: fuse.x, y: fuse.y });

      // Burst of fiery shrapnel particles
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2 + (i % 3) * 0.14;
        const spd = 105 + (i % 5) * 68;
        blastParticles.push({
          x: fuse.x,
          y: fuse.y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          life: 0.7 + (i % 4) * 0.22,
          maxLife: 0.7 + (i % 4) * 0.22,
          size: 3.2 + (i % 3) * 2.1,
          cruise: false,
          tint: i % 3 === 0 ? 'CYAN' : 'AMBER',
        });
      }

      const dx = shipX - fuse.x;
      const dy = shipY - fuse.y;
      const dist = Math.hypot(dx, dy);
      let dealt = 0;
      if (!isDocked && dist <= fuse.blastRadius) {
        dealt = computeSalvageBlastDamage(
          dist,
          fuse.blastRadius,
          fuse.blastDamage,
        );
        shipBlastDamage += dealt;
        const nx = dist > 1 ? dx / dist : 1;
        const ny = dist > 1 ? dy / dist : 0;
        const push = 160 + (1 - Math.min(1, dist / fuse.blastRadius)) * 210;
        knockbackVx += nx * push;
        knockbackVy += ny * push;
        cameraShakeBoost = Math.max(cameraShakeBoost, 11.5);
      } else if (dist <= fuse.blastRadius * 2.4) {
        cameraShakeBoost = Math.max(cameraShakeBoost, 4.8);
      }

      eventCounter += 1;
      detonationEvent = {
        id: eventCounter,
        poiId: fuse.poiId,
        poiName: fuse.poiName,
        hazardKind: fuse.hazardKind,
        shipHit: dealt > 0,
        damageDealt: Math.round(dealt),
      };

      pickupReadouts.push({
        x: fuse.x,
        y: fuse.y - 26,
        text:
          fuse.hazardKind === 'ARMED_SCUTTLE'
            ? 'SCUTTLE DETONATED!'
            : 'CORE DETONATED!',
        accentColor: '#FB7185',
        maxAge: 2.1,
        isWarning: true,
      });
    } else {
      nextFuses.push({ ...fuse, elapsed: nextElapsed });
    }
  }

  // 3. Evaluate salvage tether on unresolved Salvage POIs
  let salvageScoop: ScoopState | null = null;
  if (!isDocked && !cruiseActive && !miningBeamActive) {
    const candidate = findActiveSalvageTarget(
      sector,
      salvageStates,
      shipX,
      shipY,
    );

    if (candidate && isSalvagePoiKind(candidate.kind)) {
      const activeShip =
        hangarShips.find((s) => s.id === activeShipId) ?? hangarShips[0];
      const lootBundle = rollSalvageLoot(candidate, globalSeed);
      const anyFits = activeShip
        ? lootBundle.some(
            (entry) =>
              getShipFreeCapacityForItem(
                activeShip.cargo,
                cargoSlots,
                entry.itemId,
              ) > 0,
          )
        : false;

      if (!activeShip || !anyFits) {
        const newlyBlocked =
          !(
            prevScoop.mode === 'SALVAGE_TETHER' &&
            prevScoop.targetId === candidate.id &&
            prevScoop.cargoFull
          );
        if (newlyBlocked) {
          miningCargoFullCounter += 1;
          pickupReadouts.push({
            x: shipX,
            y: shipY - 34,
            text: 'CARGO HOLD FULL',
            accentColor: '#FB7185',
            maxAge: 2.0,
            isWarning: true,
          });
        }

        salvageScoop = {
          active: true,
          mode: 'SALVAGE_TETHER',
          targetId: candidate.id,
          sourceName: candidate.name,
          accentColor: candidate.color,
          sourceX: candidate.x,
          sourceY: candidate.y,
          sourceRadius: candidate.radius,
          progress: 0,
          cargoFull: true,
          scanRequired: false,
        };
      } else {
        const sameTarget =
          prevScoop.active &&
          prevScoop.mode === 'SALVAGE_TETHER' &&
          prevScoop.targetId === candidate.id &&
          !prevScoop.cargoFull;
        const baseProgress = sameTarget ? prevScoop.progress : 0;
        const speedMult = Math.max(0.5, extractionSpeedMultiplier || 1);
        const nextProgress =
          baseProgress + (dt * speedMult) / SALVAGE_CYCLE_DURATION;

        // Trigger volatile / booby-trap fuse once tether firmly locks on
        if (
          isHazardousSalvage(candidate.salvageHazard) &&
          nextProgress >= SALVAGE_FUSE_IGNITION_PROGRESS &&
          !nextFuses.some((f) => f.poiId === candidate.id)
        ) {
          const duration = candidate.fuseDuration ?? 3.4;
          const blastRadius = candidate.blastRadius ?? 310;
          const blastDamage = candidate.blastDamage ?? 75;
          nextFuses.push({
            poiId: candidate.id,
            poiName: candidate.name,
            hazardKind: candidate.salvageHazard,
            x: candidate.x,
            y: candidate.y,
            blastRadius,
            blastDamage,
            elapsed: 0,
            duration,
          });
          salvageFuseAlarmCounter += 1;
          pickupReadouts.push({
            x: candidate.x,
            y: candidate.y - candidate.radius - 20,
            text:
              candidate.salvageHazard === 'ARMED_SCUTTLE'
                ? `⚠ ARMED SCUTTLE · ${duration.toFixed(1)}s`
                : `⚠ REACTOR CRITICAL · ${duration.toFixed(1)}s`,
            accentColor: '#FB7185',
            maxAge: 2.2,
            isWarning: true,
          });
        }

        if (nextProgress >= 1.0) {
          // Award salvage bundle into active ship cargo hold!
          let updatedCargo = activeShip.cargo;
          const awarded: SalvageCompletionEvent['itemsAwarded'] = [];
          let anyDroppedForSpace = false;

          for (const entry of lootBundle) {
            const res = addItemToShipHold(
              updatedCargo,
              cargoSlots,
              entry.itemId,
              entry.quantity,
            );
            updatedCargo = res.nextCargo;
            if (res.added > 0) {
              const def = getInventoryItemDef(entry.itemId);
              const itemName = def?.name ?? entry.itemId;
              awarded.push({
                itemId: entry.itemId,
                itemName,
                quantity: res.added,
              });
              pickupReadouts.push({
                x: candidate.x + (awarded.length - 1) * 14,
                y: candidate.y - 18 - (awarded.length - 1) * 18,
                text: `+${res.added} ${itemName}`,
                accentColor: def?.accentColor ?? candidate.color,
                maxAge: 2.1,
              });
            }
            if (res.remainder > 0) {
              anyDroppedForSpace = true;
            }
          }

          if (awarded.length > 0) {
            hangarShips = hangarShips.map((s) =>
              s.id === activeShip.id ? { ...s, cargo: updatedCargo } : s,
            );
            const sectorMap = salvageStates[sector.key] ?? {};
            salvageStates = {
              ...salvageStates,
              [sector.key]: {
                ...sectorMap,
                [candidate.id]: 'LOOTED',
              },
            };

            const lootSummary = awarded
              .map((a) => `+${a.quantity} ${a.itemName}`)
              .join(' · ');

            eventCounter += 1;
            completionEvent = {
              id: eventCounter,
              poiId: candidate.id,
              poiName: candidate.name,
              poiKind: candidate.kind,
              hazardKind: candidate.salvageHazard ?? 'INTACT',
              lootSummary: anyDroppedForSpace
                ? `${lootSummary} (hold full)`
                : lootSummary,
              itemsAwarded: awarded,
            };
          }

          salvageScoop = createIdleScoopState();
        } else {
          salvageScoop = {
            active: true,
            mode: 'SALVAGE_TETHER',
            targetId: candidate.id,
            sourceName: candidate.name,
            accentColor: candidate.color,
            sourceX: candidate.x,
            sourceY: candidate.y,
            sourceRadius: candidate.radius,
            progress: Math.min(1, Math.max(0, nextProgress)),
            cargoFull: false,
            scanRequired: false,
          };
        }
      }
    }
  }

  return {
    salvageScoop,
    hangarShips,
    salvageStates,
    activeSalvageFuses: nextFuses,
    salvageBlastEffects: nextBlastEffects,
    eventCounter,
    miningCargoFullCounter,
    salvageFuseAlarmCounter,
    completionEvent,
    detonationEvent,
    pickupReadouts,
    blastParticles,
    shipBlastDamage,
    knockbackVx,
    knockbackVy,
    cameraShakeBoost,
    detonationPoints,
  };
}
