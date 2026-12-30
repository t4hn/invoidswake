import type {
  ActiveSalvageFuse,
  AsteroidNodeRuntimeState,
  ContractEvent,
  DiscoveryState,
  ExhaustParticle,
  GalacticRoute,
  GateCoreRecoveredEvent,
  HexDirection,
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
  SurveyContract,
  UniverseState,
} from '../../types/universe';
import {
  advanceContractsOnHarvest,
  advanceContractsOnSalvage,
} from '../contracts';
import { createIdleScoopState, stepProximityScoop } from '../harvesting';
import {
  addItemToShipHold,
  getInventoryItemDef,
  getShipFreeCapacityForItem,
} from '../inventory';
import { tryDecodeSalvageLead } from '../leads';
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

  if (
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

  return {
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
