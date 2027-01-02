import type {
  ActivePheromoneLureState,
  ColonySupplyShuttle,
  DefencePlatform,
  FreeTraderVessel,
  HydroponicsState,
  LocalSystemVessel,
  NpcHailEvent,
  OwnedShip,
  PlanetaryColony,
  RefineryJob,
  SectorData,
  ShipyardCompletedEvent,
  ShipyardJob,
  StationBuildCompletedEvent,
  StationBuildJob,
  StationDeckState,
  StationTrafficState,
  StationVitals,
  TerrariumState,
  UniverseState,
  WarehouseInventory,
} from '../../types/universe';
import { tickColoniesAndShuttles } from '../colonies';
import { tickDefencePlatforms, tickStationVitals } from '../defence';
import { tickFreeTraders } from '../freeTraders';
import { getHydroponicsOdds, tickHydroponicsState } from '../hydroponics';
import { tickPheromoneLure, tickTerrariumState } from '../terrarium';
import {
  formatNpcBorderHailMessage,
  getNpcFactionClaimAt,
  getNpcOutpostPosition,
  getNpcSecondaryInfrastructure,
  getNpcSectorRoleAt,
  NPC_HAIL_COOLDOWN_SECONDS,
} from '../npcFactions';
import { getSectorSystemCenter, sectorKey } from '../orbitalMath';
import { tickRefineryJobs } from '../refinery';
import { tickShipyardJobs } from '../shipyard';
import { getStationModifiers, tickStationBuildJobs } from '../stationDecks';
import { tickStationTraffic } from '../stationTraffic';
import {
  applyWarehouseAdditions,
  createAmbientNpcVesselsForSector,
  tickLocalSystemVessels,
} from '../systemFleet';
import {
  getResolvedOutpostPosition,
  resolveActiveSectorOutpost,
} from '../territory';

export interface StationAndFleetParams {
  state: UniverseState;
  dt: number;
  worldTime: number;
  didWarp: boolean;
  currentGridX: number;
  currentGridY: number;
  x: number;
  y: number;
  isDocked: boolean;
  currentBeamSector: SectorData;
  sectors: Record<string, SectorData>;
  hangarShips: OwnedShip[];
  credits: number;
  eventCounter: number;
  hull: number;
  maxHull: number;
  hullChanged: boolean;
  refinerySpeedMilestoneMultiplier: number;
  defencePlatforms?: DefencePlatform[];
  stationVitals?: Record<string, StationVitals>;
}

export interface StationAndFleetResult {
  freeTraders: FreeTraderVessel[];
  playerSystemVessels: LocalSystemVessel[];
  ambientNpcVessels: LocalSystemVessel[];
  stationTraffic: StationTrafficState;
  lastNpcHailEvent: NpcHailEvent | null;
  lastNpcHailTime: number;
  outpostWarehouse: WarehouseInventory;
  credits: number;
  hull: number;
  hangarShips: OwnedShip[];
  eventCounter: number;
  refineryJobs: RefineryJob[];
  refineryCompletedCounter: number;
  shipyardJobs: ShipyardJob[];
  shipyardCompletedCounter: number;
  lastShipyardCompletedEvent: ShipyardCompletedEvent | null;
  stationDecks: StationDeckState;
  stationBuildJobs: StationBuildJob[];
  stationBuildCompletedCounter: number;
  lastStationBuildCompletedEvent: StationBuildCompletedEvent | null;
  hydroponicsState: HydroponicsState;
  terrariumState: TerrariumState;
  activePheromoneLure: ActivePheromoneLureState | null;
  defencePlatforms: DefencePlatform[];
  stationVitals: Record<string, StationVitals>;
  planetaryColonies: Record<string, PlanetaryColony>;
  colonyShuttles: ColonySupplyShuttle[];
}

export function stepStationAndFleet(
  params: StationAndFleetParams,
): StationAndFleetResult {
  const {
    state,
    dt,
    worldTime,
    didWarp,
    currentGridX,
    currentGridY,
    x,
    y,
    isDocked,
    currentBeamSector,
    sectors,
    maxHull,
    refinerySpeedMilestoneMultiplier,
  } = params;

  let hangarShips = params.hangarShips;
  let credits = params.credits;
  let eventCounter = params.eventCounter;
  let hull = params.hull;
  let hullChanged = params.hullChanged;

  const freeTraders = tickFreeTraders(
    state.freeTraders ?? [],
    {
      globalSeed: state.globalSeed,
      galaxyConfig: state.galaxyConfig,
      playerGridX: currentGridX,
      playerGridY: currentGridY,
      playerX: x,
      playerY: y,
      npcFactions: state.npcFactions,
      sectors,
    },
    dt,
  );

  // Local autonomous system vessels (player-owned & NPC enclave traffic)
  const resolvedPlayerOutpost = resolveActiveSectorOutpost(
    currentBeamSector,
    state.homeBase,
    state.claimedTerritories,
  );
  const playerSystemAnchor = resolvedPlayerOutpost
    ? getResolvedOutpostPosition(resolvedPlayerOutpost, worldTime)
    : { x: 0, y: 1200 };

  const playerFleetTick = tickLocalSystemVessels(
    state.playerSystemVessels ?? [],
    currentBeamSector,
    playerSystemAnchor,
    worldTime,
    state.globalSeed,
    dt,
    sectors,
  );
  let outpostWarehouse = state.outpostWarehouse;
  if (playerFleetTick.warehouseAdditions.length > 0) {
    outpostWarehouse = applyWarehouseAdditions(
      outpostWarehouse,
      playerFleetTick.warehouseAdditions,
    );
  }
  if (playerFleetTick.creditsEarned > 0) {
    credits += playerFleetTick.creditsEarned;
  }

  let lastNpcHailEvent: NpcHailEvent | null = state.lastNpcHailEvent ?? null;
  let lastNpcHailTime = state.lastNpcHailTime ?? -Infinity;

  const sectorNpcOwner = getNpcFactionClaimAt(
    state.npcFactions,
    currentGridX,
    currentGridY,
  );
  let ambientNpcVessels = state.ambientNpcVessels ?? [];
  if (didWarp) {
    ambientNpcVessels = sectorNpcOwner
      ? createAmbientNpcVesselsForSector(
          sectorNpcOwner,
          currentBeamSector,
          worldTime,
        )
      : [];
    if (
      sectorNpcOwner &&
      worldTime - lastNpcHailTime >= NPC_HAIL_COOLDOWN_SECONDS
    ) {
      const role =
        getNpcSectorRoleAt(sectorNpcOwner, currentGridX, currentGridY) ??
        'BORDER';
      const formatted = formatNpcBorderHailMessage(
        sectorNpcOwner,
        role,
        state.playerIdentity.empireName,
      );
      eventCounter += 1;
      lastNpcHailEvent = {
        id: eventCounter,
        factionId: sectorNpcOwner.id,
        shortCode: sectorNpcOwner.shortCode,
        factionName: sectorNpcOwner.name,
        sectorRole: role,
        message: `${formatted.title}. ${formatted.subtitle}`,
        worldTime,
      };
      lastNpcHailTime = worldTime;
    }
  } else if (sectorNpcOwner && ambientNpcVessels.length === 0) {
    ambientNpcVessels = createAmbientNpcVesselsForSector(
      sectorNpcOwner,
      currentBeamSector,
      worldTime,
    );
  } else if (!sectorNpcOwner && ambientNpcVessels.length > 0) {
    ambientNpcVessels = [];
  }

  if (sectorNpcOwner && ambientNpcVessels.length > 0) {
    const npcInfra = getNpcSecondaryInfrastructure(
      sectorNpcOwner,
      currentBeamSector,
      worldTime,
    );
    const npcAnchor =
      sectorNpcOwner.capitalQ === currentGridX &&
      sectorNpcOwner.capitalR === currentGridY
        ? getNpcOutpostPosition(sectorNpcOwner, currentBeamSector, worldTime)
        : npcInfra
          ? npcInfra.position
          : getSectorSystemCenter(currentBeamSector);
    ambientNpcVessels = tickLocalSystemVessels(
      ambientNpcVessels,
      currentBeamSector,
      npcAnchor,
      worldTime,
      state.globalSeed,
      dt,
    ).vessels;
  }

  const stationMods = getStationModifiers(state);

  // Passive docked hull regeneration from Repair & Upgrade Bay Mk II–III / Power Core
  // (only applies when docked at a player-owned outpost, not NPC Leisure Stations)
  const isDockedAtPlayerOutpost =
    isDocked && (state.ship.dockedStationKind ?? 'PLAYER_OUTPOST') === 'PLAYER_OUTPOST';
  if (
    isDockedAtPlayerOutpost &&
    stationMods.dockedHullRegenPerSec > 0 &&
    hull > 0 &&
    hull < maxHull &&
    dt > 0
  ) {
    hull = Math.min(maxHull, hull + stationMods.dockedHullRegenPerSec * dt);
    hullChanged = true;
  }

  // Persist live hull integrity back onto the active OwnedShip in the hangar roster
  if (hullChanged) {
    hangarShips = hangarShips.map((s) =>
      s.id === state.activeShipId ? { ...s, currentHull: hull } : s,
    );
  }

  const sourceStationVitals = params.stationVitals ?? state.stationVitals;
  const homeKey = state.homeBase
    ? sectorKey(state.homeBase.q, state.homeBase.r)
    : null;
  const isHomeCritical = homeKey
    ? !!sourceStationVitals?.[homeKey]?.isCritical
    : false;
  const productionDt = isHomeCritical ? 0 : dt;

  // Advance active timed Refinery & Processing jobs at the Home Outpost (paused if Critical)
  const refineryTick = tickRefineryJobs(
    state.refineryJobs,
    outpostWarehouse,
    productionDt,
    {
      speedMultiplier:
        refinerySpeedMilestoneMultiplier *
        stationMods.refinerySpeedMultiplier,
      bonusOutputChance: stationMods.refineryBonusOutputChance,
      bonusSeedCounter: state.refineryCompletedCounter + eventCounter,
    },
  );
  const refineryCompletedCounter =
    state.refineryCompletedCounter + refineryTick.completedBatchesCount;

  // Advance active timed Shipyard drydock construction jobs (paused if Critical)
  const shipyardTick = tickShipyardJobs(
    state.shipyardJobs,
    hangarShips,
    eventCounter,
    productionDt,
    stationMods.shipyardSpeedMultiplier,
  );
  hangarShips = shipyardTick.nextHangarShips;
  eventCounter = shipyardTick.nextEventCounter;
  const shipyardCompletedCounter =
    state.shipyardCompletedCounter + shipyardTick.completedCount;
  const lastShipyardCompletedEvent =
    shipyardTick.lastCompletedEvent ?? state.lastShipyardCompletedEvent;

  // Advance active timed Station Deck construction & Mk I–III upgrade jobs (paused if Critical)
  const stationBuildTick = tickStationBuildJobs(
    state.stationBuildJobs,
    state.stationDecks,
    eventCounter,
    productionDt,
  );
  eventCounter = stationBuildTick.nextEventCounter;
  const stationBuildCompletedCounter =
    state.stationBuildCompletedCounter + stationBuildTick.completedCount;
  const lastStationBuildCompletedEvent =
    stationBuildTick.lastCompletedEvent ?? state.lastStationBuildCompletedEvent;

  // Advance ephemeral ambient civilian traffic around player stations (Repair & Upgrade Bay Lv 2+)
  const stationTraffic = tickStationTraffic({
    traffic: state.stationTraffic,
    didWarp,
    sectorKey: currentBeamSector.key,
    globalSeed: state.globalSeed,
    stationDecks: stationBuildTick.nextDecks,
    resolvedOutpost: resolvedPlayerOutpost,
    worldTime,
    dt,
  });

  // Advance active Hydroponics Deck grow beds (paused if Critical)
  const hydroOdds = getHydroponicsOdds(state);
  const hydroTick = tickHydroponicsState(
    state.hydroponicsState,
    productionDt,
    hydroOdds.effectiveSpeedMultiplier,
  );

  // Advance Bio Terrarium specimen care decay, passive bio-harvests, and bio-livery unlocks
  const terrariumTick = tickTerrariumState(
    state.terrariumState,
    productionDt,
    stationBuildTick.nextDecks.BIO_TERRARIUM ?? 0,
  );
  const activePheromoneLure = tickPheromoneLure(
    state.activePheromoneLure ?? null,
    dt,
  );

  // Advance timed orbital defence platform construction, upgrades & slow out-of-combat regen
  const defencePlatforms = tickDefencePlatforms(
    params.defencePlatforms ?? state.defencePlatforms,
    dt,
  );
  const stationVitals = tickStationVitals(sourceStationVitals, dt);

  // Advance established planetary colonies & live crop-driven supply shuttles
  const colonyTick = tickColoniesAndShuttles({
    colonies: state.planetaryColonies ?? {},
    shuttles: state.colonyShuttles ?? [],
    warehouse: refineryTick.nextWarehouse,
    credits,
    currentSector: currentBeamSector,
    homeBase: state.homeBase,
    claimedTerritories: state.claimedTerritories,
    worldTime,
    dt,
    didWarp,
  });
  credits = colonyTick.credits;

  return {
    freeTraders,
    playerSystemVessels: playerFleetTick.vessels,
    ambientNpcVessels,
    stationTraffic,
    lastNpcHailEvent,
    lastNpcHailTime,
    outpostWarehouse: colonyTick.warehouse,
    credits,
    hull,
    hangarShips,
    eventCounter,
    refineryJobs: refineryTick.nextJobs,
    refineryCompletedCounter,
    shipyardJobs: shipyardTick.nextJobs,
    shipyardCompletedCounter,
    lastShipyardCompletedEvent,
    stationDecks: stationBuildTick.nextDecks,
    stationBuildJobs: stationBuildTick.nextJobs,
    stationBuildCompletedCounter,
    lastStationBuildCompletedEvent,
    hydroponicsState: hydroTick.nextState,
    terrariumState: terrariumTick.nextState,
    activePheromoneLure,
    defencePlatforms,
    stationVitals,
    planetaryColonies: colonyTick.colonies,
    colonyShuttles: colonyTick.shuttles,
  };
}
