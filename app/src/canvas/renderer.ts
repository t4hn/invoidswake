import { PlanetData, SectorData, UniverseState, Vec2 } from '../types/universe';
import {
  getCurrentSector,
  getResolvedOutpostPosition,
  resolveActiveSectorOutpost,
} from '../simulation/engine';
import { evaluateAmbientSectorHazard } from '../simulation/hazards';
import { evaluateSolarFlarePrecursors } from '../simulation/phenomena';
import { isWarpDriveUnlocked } from '../simulation/progression';
import {
  formatSalvagePoiShortLabel,
  getSalvagePoiStatus,
  isSalvagePoiKind,
} from '../simulation/salvageCatalog';
import { getActiveShipSpec } from '../simulation/ships';
import {
  getOutpostPosition,
  getPhenomenonPosition,
  getPlanetPosition,
  getPoiPosition,
  getSectorOutpost,
  getSectorSystemCenter,
  getStarPosition,
  resolveWaypointTarget,
  sampleGalacticBackdropAtWorldPos,
} from '../simulation/worldGen';
import {
  buildBioSporeDriftContext,
  buildGraveyardDebrisContext,
  buildPhenomenaBleedContext,
  drawBioluminescentSporeDrift,
  drawCoordinateGridAndBounds,
  drawForegroundMicroDust,
  drawMidgroundPhenomenaBleed,
  drawMilkyWayBand,
  drawMilkyWayBandStars,
  drawNebulaBackdrop,
  drawParallaxStarfields,
} from './backdrop';
import {
  drawAsteroidBelts,
  drawDeepSpacePois,
  drawOrbitalPaths,
  drawPlanetsAndMoons,
  drawStars,
} from './celestial';
import { drawSpaceborneEcosystem } from './ecology';
import {
  drawFreeTraders,
  drawLocalSystemVessels,
  drawNpcFactionOutpost,
  drawNpcSecondaryInfrastructure,
} from './npc';
import {
  getNpcCapitalFactionAt,
  getNpcFactionClaimAt,
  getNpcSecondaryInfrastructure,
} from '../simulation/npcFactions';
import { drawMiningBeam, drawMiningPickupReadouts } from './mining';
import { drawFrontierOutpost, drawOrbitalOutpost } from './outpost';
import {
  computeWarpFovMultiplier,
  drawAmbientSurgeOverlay,
  drawHexBorderIndicators,
  drawOffscreenTargetIndicator,
  drawScannerPulsesAndBrackets,
  drawThermalCoronaVignette,
  drawWarpEdgeFlash,
  drawWorldWaypointReticle,
  HudScreenRect,
} from './overlays';
import {
  drawCosmicPhenomenaLayer,
  drawEccentricComets,
  drawSolarFlares,
} from './phenomena';
import { drawExhaustAndShip } from './ship';
import {
  drawColonyCityLightsLayer,
  drawColonyShuttlesLayer,
} from './colonies';
import { drawStationTrafficLayer } from './stationTraffic';
import { drawHostilesLayer } from './hostiles';
import { drawWeaponsLayer } from './weapons';
import { drawSectorVoidgates } from './voidgates';
import {
  drawLeisureStation,
  drawLeisureStationGlyph,
} from './leisureStation';
import {
  getLeisureStationPosition,
  resolveActiveSectorLeisureStation,
} from '../simulation/leisure';
import type { RenderOptions } from './utils';

export type { RenderOptions } from './utils';
export type { DockedOutpostScreenBounds } from './outpost';
export { getDockedOutpostScreenBounds } from './outpost';
export { drawShipHullMiniSilhouette } from './ship';
export { drawVoidgateGlyph } from './voidgates';
export { drawLeisureStationGlyph };

/**
 * Selects the focal planet (or fallback star/POI) and frames it gently in the lower third
 * of the viewport for Title Showcase Mode so the live cosmos breathes beneath the menu stack.
 */
function computeTitleShowcaseCamera(
  sector: SectorData,
  outpostHostPlanet: PlanetData | null,
  primaryStarPos: Vec2,
  worldTime: number,
  cssWidth: number,
  cssHeight: number,
): { camX: number; camY: number; zoom: number } {
  let targetX = 0;
  let targetY = 0;
  let targetRadius = 85;
  let isStarTarget = false;

  if (outpostHostPlanet) {
    const pos = getPlanetPosition(outpostHostPlanet, worldTime);
    targetX = pos.x;
    targetY = pos.y;
    targetRadius = outpostHostPlanet.hasRings
      ? outpostHostPlanet.radius * 1.25
      : outpostHostPlanet.radius;
  } else if (sector.planets.length > 0) {
    let bestPlanet = sector.planets[0];
    let bestScore = -1;
    for (const p of sector.planets) {
      let score = p.radius;
      if (p.hasRings) score += 55;
      if (p.category === 'TERRAN' || p.category === 'OCEANIC') score += 48;
      else if (p.category === 'GAS_GIANT' || p.category === 'ICE_GIANT') score += 34;
      else if (p.category === 'VOLCANIC') score += 26;
      score += p.moons.length * 14;
      if (score > bestScore) {
        bestScore = score;
        bestPlanet = p;
      }
    }
    const pos = getPlanetPosition(bestPlanet, worldTime);
    targetX = pos.x;
    targetY = pos.y;
    targetRadius = bestPlanet.hasRings
      ? bestPlanet.radius * 1.25
      : bestPlanet.radius;
  } else if (sector.stars.length > 0) {
    targetX = primaryStarPos.x;
    targetY = primaryStarPos.y;
    targetRadius = Math.max(sector.stars[0].radius * 1.45, 95);
    isStarTarget = true;
  } else if (sector.pois.length > 0) {
    const poiPos = getPoiPosition(sector.pois[0], worldTime);
    targetX = poiPos.x;
    targetY = poiPos.y;
    targetRadius = Math.max(sector.pois[0].radius, 80);
  }

  const isPortrait = cssHeight > cssWidth;
  const targetVisualRadius = Math.min(
    cssWidth * (isPortrait ? 0.23 : 0.16),
    cssHeight * (isPortrait ? 0.155 : 0.17),
    152,
  );
  const rawZoom = targetVisualRadius / Math.max(targetRadius, 44);
  const zoom = isStarTarget
    ? Math.max(0.42, Math.min(1.05, rawZoom))
    : Math.max(0.55, Math.min(1.48, rawZoom));

  // Position focal body gracefully in the open lower third of the screen (~76% down)
  const lowerThirdShiftPx = cssHeight * (isPortrait ? 0.265 : 0.245);

  // Subtle slow orbital sway so the camera breathes over the illuminated horizon
  const swayAngle = worldTime * 0.11;
  const swayX = Math.cos(swayAngle) * (targetRadius * 0.34 + 20);
  const swayY = Math.sin(swayAngle * 0.68) * (targetRadius * 0.16 + 10);

  return {
    camX: targetX + swayX,
    camY: targetY - lowerThirdShiftPx / zoom + swayY,
    zoom,
  };
}

/**
 * Pure HTML5 Canvas drawing entrypoint.
 * Reads UniverseState without mutating simulation state.
 */
export function renderUniverse(
  ctx: CanvasRenderingContext2D,
  state: UniverseState,
  cssWidth: number,
  cssHeight: number,
  options: RenderOptions = {},
): void {
  const showcaseBlend = Math.max(
    0,
    Math.min(
      1,
      options.titleShowcaseBlend !== undefined
        ? options.titleShowcaseBlend
        : options.titleScreenMode
          ? 1
          : 0,
    ),
  );
  const isPureShowcase = showcaseBlend >= 0.995;
  const flightVisibility = 1 - showcaseBlend;
  const guideFade = Math.max(0, Math.min(1, (flightVisibility - 0.25) / 0.75));
  const showFlightLabels = flightVisibility > 0.35;

  const topHudHeight = options.topHudHeight ?? 10;
  const showGridGuides = options.showGridGuides ?? true;
  const showOrbitalPaths = options.showOrbitalPaths ?? true;
  const showAsteroidBeltBands = options.showAsteroidBeltBands ?? false;
  const showEdgeIndicators = options.showEdgeIndicators ?? true;
  const topEdgeSafeY = topHudHeight + 76;
  const sector = getCurrentSector(state);

  // Primary star position for directional planetary terminator lighting
  const primaryStarPos: Vec2 =
    sector.stars.length > 0
      ? getStarPosition(sector.stars[0], state.worldTime)
      : { x: 0, y: 0 };

  const cometFocusPos: Vec2 =
    sector.stars.length === 1 ? primaryStarPos : { x: 0, y: 0 };

  const resolvedOutpost = resolveActiveSectorOutpost(
    sector,
    state.homeBase,
    state.claimedTerritories,
  );
  const outpostHostPlanet = resolvedOutpost?.hostPlanet ?? null;

  // Compute active flight camera
  let flightCamX = state.ship.x;
  let flightCamY = state.ship.y;
  const mobileScale = cssWidth < 640 ? 0.78 : 1.0;
  const warpFovMult = computeWarpFovMultiplier(
    state.warpFlashAlpha,
    state.warpFlashBlocked,
  );
  const flightZoom =
    state.cameraZoom * mobileScale * (1 + (warpFovMult - 1) * flightVisibility);

  if (!isPureShowcase) {
    if (state.cameraShake > 0.05) {
      flightCamX += Math.sin(state.worldTime * 91.7) * state.cameraShake * 2.2 * flightVisibility;
      flightCamY += Math.cos(state.worldTime * 77.3) * state.cameraShake * 2.2 * flightVisibility;
    }

    // Subtle heat-shimmer ripple when skimming a star corona or passing through a Solar Flare
    const activeShimmerHeat = Math.max(
      state.ship.thermalHeat,
      state.phenomenaState.flareShimmerIntensity,
    );
    if (activeShimmerHeat > 0.18) {
      const shimmer = (activeShimmerHeat - 0.18) * 3.8 * flightVisibility;
      flightCamX += Math.sin(state.worldTime * 34.5) * shimmer;
      flightCamY += Math.cos(state.worldTime * 29.1) * shimmer;
    }
  }

  let camX = flightCamX;
  let camY = flightCamY;
  let zoom = flightZoom;

  if (showcaseBlend > 0.001) {
    const showcaseCam = computeTitleShowcaseCamera(
      sector,
      outpostHostPlanet,
      primaryStarPos,
      state.worldTime,
      cssWidth,
      cssHeight,
    );
    camX = flightCamX + (showcaseCam.camX - flightCamX) * showcaseBlend;
    camY = flightCamY + (showcaseCam.camY - flightCamY) * showcaseBlend;
    zoom = flightZoom + (showcaseCam.zoom - flightZoom) * showcaseBlend;
  }

  const resolvedWaypoint =
    showFlightLabels && state.activeWaypoint
      ? resolveWaypointTarget(
          sector,
          state.activeWaypoint,
          state.worldTime,
          state.phenomenaState,
          state.homeBase,
        )
      : null;

  // Sample continuous galactic star-density noise & seamless global coordinates at current camera position
  const galacticBackdrop = sampleGalacticBackdropAtWorldPos(
    state.globalSeed,
    state.currentGridX,
    state.currentGridY,
    camX,
    camY,
    state.galaxyConfig,
  );

  // Evaluate sector phenomena bleed-through (Black Hole lensing, Supernova Remnant wisps, Magnetar flux & EM ripples)
  const phenomenaBleed = buildPhenomenaBleedContext(
    sector,
    state.phenomenaState,
    state.worldTime,
    camX,
    camY,
    zoom,
    cssWidth,
    cssHeight,
  );

  // Evaluate mid-ground bioluminescent spore drift in thick nebulae inhabited by Void Leviathans / Bio-Sanctuaries
  const bioSporeDrift = buildBioSporeDriftContext(sector, state.ecology);

  // Evaluate mid-ground drifting hull debris shards in Ship Graveyard sectors
  const graveyardDebris = buildGraveyardDebrisContext(sector);

  // 1. Adaptive deep-space base, sweeping golden Milky Way band, & 3-layer parallax nebula clouds
  drawNebulaBackdrop(
    ctx,
    cssWidth,
    cssHeight,
    sector,
    camX,
    camY,
    galacticBackdrop,
  );

  // 2. Adaptive parallax starfields, phenomena bleed-through, spore drift, & graveyard debris
  drawParallaxStarfields(
    ctx,
    cssWidth,
    cssHeight,
    camX,
    camY,
    galacticBackdrop,
    state.worldTime,
    state.ship.vx,
    state.ship.vy,
    state.ship.cruiseActive,
    showcaseBlend > 0.2,
    phenomenaBleed,
    bioSporeDrift,
    graveyardDebris,
  );

  // 3. World-space geometry
  ctx.save();
  ctx.translate(cssWidth * 0.5, cssHeight * 0.5);
  ctx.scale(zoom, zoom);
  ctx.translate(-camX, -camY);

  if (showGridGuides && guideFade > 0.01) {
    ctx.save();
    ctx.globalAlpha = guideFade;
    drawCoordinateGridAndBounds(
      ctx,
      cssWidth,
      cssHeight,
      camX,
      camY,
      zoom,
      state.sectorHexRadius,
      !isWarpDriveUnlocked(state.progression),
    );
    ctx.restore();
  }

  // Rare Cosmic Phenomena (Supernova Remnants, Proto-Planetary Disks, Magnetars/Ion Storms, EM Pulse Waves)
  drawCosmicPhenomenaLayer(
    ctx,
    sector,
    state.phenomenaState,
    state.worldTime,
    zoom,
    camX,
    camY,
    cssWidth,
    cssHeight,
    topEdgeSafeY,
    showFlightLabels,
  );

  drawAsteroidBelts(
    ctx,
    sector.asteroidBelts,
    primaryStarPos,
    state.asteroidNodes,
    state.scannedBodies[sector.key] ?? [],
    state.worldTime,
    zoom,
    camX,
    camY,
    cssWidth,
    cssHeight,
    getSectorSystemCenter(sector),
    showAsteroidBeltBands && guideFade > 0.01,
  );

  const effectiveOrbitalPaths = showOrbitalPaths && guideFade > 0.01;
  if (effectiveOrbitalPaths) {
    ctx.save();
    ctx.globalAlpha = guideFade;
    drawOrbitalPaths(ctx, sector, zoom);
    ctx.restore();
  }

  const flarePrecursors = evaluateSolarFlarePrecursors(sector, state.worldTime);
  drawStars(
    ctx,
    sector.stars,
    state.worldTime,
    zoom,
    camX,
    camY,
    cssWidth,
    cssHeight,
    topEdgeSafeY,
    showFlightLabels,
    state.phenomenaState.solarFlares,
    flarePrecursors,
  );

  // Dynamic Solar Flares & Coronal Mass Ejections along active M, K, and B stars
  drawSolarFlares(ctx, state.phenomenaState.solarFlares, state.worldTime, zoom);

  drawPlanetsAndMoons(
    ctx,
    sector.planets,
    primaryStarPos,
    state.worldTime,
    zoom,
    state.ship.x,
    state.ship.y,
    showFlightLabels ? state.ship.orbitSyncPlanetId : null,
    camX,
    camY,
    cssWidth,
    cssHeight,
    topEdgeSafeY,
    showFlightLabels,
    effectiveOrbitalPaths,
    outpostHostPlanet?.id ?? null,
  );

  drawColonyCityLightsLayer(
    ctx,
    state,
    primaryStarPos,
    zoom,
    camX,
    camY,
    cssWidth,
    cssHeight,
  );

  if (resolvedOutpost && resolvedOutpost.kind === 'CAPITAL' && outpostHostPlanet) {
    drawOrbitalOutpost(
      ctx,
      resolvedOutpost.outpost,
      outpostHostPlanet,
      primaryStarPos,
      state,
      zoom,
      camX,
      camY,
      cssWidth,
      cssHeight,
      topEdgeSafeY,
      showFlightLabels,
      effectiveOrbitalPaths,
    );
  } else if (resolvedOutpost && resolvedOutpost.kind === 'FRONTIER_OUTPOST') {
    drawFrontierOutpost(
      ctx,
      resolvedOutpost,
      state,
      zoom,
      camX,
      camY,
      cssWidth,
      cssHeight,
      topEdgeSafeY,
      showFlightLabels,
      effectiveOrbitalPaths,
    );
  }

  drawDeepSpacePois(
    ctx,
    sector.pois,
    state.worldTime,
    zoom,
    camX,
    camY,
    cssWidth,
    cssHeight,
    topEdgeSafeY,
    showFlightLabels,
    state.salvageStates?.[sector.key],
    state.scannedBodies[sector.key],
    state.activeSalvageFuses,
    state.salvageBlastEffects,
  );

  // Ancient Voidgates & Fallen Voidgate Wrecks
  drawSectorVoidgates(ctx, state, sector, state.worldTime, showFlightLabels);

  // Dynamic Eccentric Comets with anti-solar ion & dust tails
  drawEccentricComets(
    ctx,
    state.phenomenaState.liveComets,
    cometFocusPos,
    state.worldTime,
    zoom,
    camX,
    camY,
    cssWidth,
    cssHeight,
    effectiveOrbitalPaths,
    showFlightLabels,
  );

  drawSpaceborneEcosystem(
    ctx,
    state.ecology,
    state.worldTime,
    zoom,
    camX,
    camY,
    cssWidth,
    cssHeight,
  );

  if (resolvedWaypoint && state.activeWaypoint) {
    ctx.save();
    ctx.globalAlpha = guideFade;
    drawWorldWaypointReticle(
      ctx,
      state.activeWaypoint,
      resolvedWaypoint.pos,
      resolvedWaypoint.radius,
      state.ship.x,
      state.ship.y,
      state.worldTime,
      zoom,
    );
    ctx.restore();
  }

  if (
    guideFade > 0.01 &&
    (state.scanner.activePulses.length > 0 ||
      state.scanner.highlights.length > 0)
  ) {
    ctx.save();
    ctx.globalAlpha = guideFade;
    drawScannerPulsesAndBrackets(ctx, state, zoom);
    ctx.restore();
  }

  if (!isPureShowcase) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, flightVisibility * 1.5);
    drawHostilesLayer(
      ctx,
      state,
      zoom,
      camX,
      camY,
      cssWidth,
      cssHeight,
      showFlightLabels,
    );
    drawStationTrafficLayer(
      ctx,
      state,
      primaryStarPos,
      zoom,
      camX,
      camY,
      cssWidth,
      cssHeight,
      showFlightLabels,
    );
    drawColonyShuttlesLayer(
      ctx,
      state,
      primaryStarPos,
      zoom,
      camX,
      camY,
      cssWidth,
      cssHeight,
      showFlightLabels,
    );
    drawExhaustAndShip(ctx, state, primaryStarPos, zoom);
    drawWeaponsLayer(ctx, state, zoom);
    if (state.miningPickups.length > 0) {
      drawMiningPickupReadouts(ctx, state.miningPickups, zoom);
    }
    ctx.restore();
  }

  ctx.restore();

  // 3a. Screen-space NPC outposts, secondary relays/beacons, local autonomous vessels, and Free Traders
  const npcCapitalFaction = getNpcCapitalFactionAt(
    state.npcFactions,
    state.currentGridX,
    state.currentGridY,
  );
  if (npcCapitalFaction) {
    drawNpcFactionOutpost(
      ctx,
      npcCapitalFaction,
      sector,
      state.ship.x,
      state.ship.y,
      state.worldTime,
      zoom,
      camX,
      camY,
      cssWidth,
      cssHeight,
      showFlightLabels,
      primaryStarPos,
    );
  } else {
    const npcClaimOwner = getNpcFactionClaimAt(
      state.npcFactions,
      state.currentGridX,
      state.currentGridY,
    );
    if (npcClaimOwner) {
      const infra = getNpcSecondaryInfrastructure(
        npcClaimOwner,
        sector,
        state.worldTime,
      );
      if (infra) {
        drawNpcSecondaryInfrastructure(
          ctx,
          npcClaimOwner,
          infra,
          state.worldTime,
          zoom,
          camX,
          camY,
          cssWidth,
          cssHeight,
          showFlightLabels,
        );
      }
    }
  }

  // Uncommon NPC Leisure Station promenade ring
  const activeLeisureStation = resolveActiveSectorLeisureStation(
    sector,
    state.homeBase,
    state.npcFactions,
  );
  if (activeLeisureStation) {
    const isDockedAtLeisure =
      state.ship.isDocked &&
      state.ship.dockedStationKind === 'LEISURE_STATION';
    drawLeisureStation(
      ctx,
      activeLeisureStation,
      sector,
      state.ship.x,
      state.ship.y,
      isDockedAtLeisure,
      state.worldTime,
      zoom,
      camX,
      camY,
      cssWidth,
      cssHeight,
      showFlightLabels,
    );
  }

  const combinedLocalVessels = [
    ...(state.playerSystemVessels ?? []),
    ...(state.ambientNpcVessels ?? []),
  ];
  if (combinedLocalVessels.length > 0) {
    drawLocalSystemVessels(
      ctx,
      combinedLocalVessels,
      state.currentGridX,
      state.currentGridY,
      state.worldTime,
      zoom,
      camX,
      camY,
      cssWidth,
      cssHeight,
      showFlightLabels,
    );
  }

  if (state.freeTraders && state.freeTraders.length > 0) {
    drawFreeTraders(
      ctx,
      state.freeTraders,
      state.currentGridX,
      state.currentGridY,
      state.ship.x,
      state.ship.y,
      state.worldTime,
      zoom,
      camX,
      camY,
      cssWidth,
      cssHeight,
      showFlightLabels,
    );
  }

  // 3b. Foreground micro-dust motes (~1.2x parallax) & velocity-scaled supercruise speed-lines
  if (!isPureShowcase && flightVisibility > 0.02) {
    ctx.save();
    ctx.globalAlpha = flightVisibility;
    drawForegroundMicroDust(
      ctx,
      cssWidth,
      cssHeight,
      galacticBackdrop,
      state.worldTime,
      state.ship.vx,
      state.ship.vy,
      state.ship.cruiseActive,
      state.warpFlashBlocked ? 0 : state.warpFlashAlpha,
    );
    ctx.restore();
  }

  // 4. Screen-space navigation cues (hidden in Title Showcase Mode, faded in smoothly on launch)
  if (guideFade > 0.01) {
    ctx.save();
    ctx.globalAlpha = guideFade;
    const indicatorTopMargin = topHudHeight + 78;
    const indicatorBottomMargin = 98;
    const indicatorSideMargin = 32;

    // Reserve active HUD chrome zones and track placed off-screen landmark boxes
    // so labels (e.g. OUTPOST & TRINARY) never overlap each other or crowd SCAN IN RANGE.
    const lowerCornerZoneW = Math.min(286, cssWidth * 0.44);
    const lowerCornerZoneH = Math.min(176, Math.max(150, cssHeight * 0.24));
    const placedIndicatorBoxes: HudScreenRect[] = [
      // Top-left corner Minimap Radar
      { left: 0, right: 146, top: 0, bottom: 148 },
      // Top-right Cruise toggle & transient warnings
      { left: cssWidth - 216, right: cssWidth, top: 0, bottom: 88 },
      // Bottom-left thumb zone (Mining Beam + SCAN IN RANGE context pill)
      {
        left: 0,
        right: lowerCornerZoneW,
        top: cssHeight - lowerCornerZoneH,
        bottom: cssHeight,
      },
      // Bottom-right thumb zone (Joystick / mirrored Mining Beam + SCAN IN RANGE)
      {
        left: cssWidth - lowerCornerZoneW,
        right: cssWidth,
        top: cssHeight - lowerCornerZoneH,
        bottom: cssHeight,
      },
      // Bottom-center App Drawer trigger
      {
        left: cssWidth * 0.5 - 52,
        right: cssWidth * 0.5 + 52,
        top: cssHeight - 86,
        bottom: cssHeight,
      },
    ];

    // Prominent emerald off-screen directional chevron for active Navigation Waypoint
    if (resolvedWaypoint && state.activeWaypoint) {
      drawOffscreenTargetIndicator(
        ctx,
        cssWidth,
        cssHeight,
        camX,
        camY,
        zoom,
        resolvedWaypoint.pos.x,
        resolvedWaypoint.pos.y,
        `WP · ${state.activeWaypoint.label}`,
        '#34D399',
        indicatorTopMargin,
        indicatorBottomMargin,
        indicatorSideMargin,
        placedIndicatorBoxes,
      );
    }

    // Capital or Claimed Frontier Outpost off-screen indicator
    if (resolvedOutpost) {
      const isWaypointTarget =
        state.activeWaypoint?.targetKind === 'OUTPOST' &&
        state.activeWaypoint.targetId === resolvedOutpost.outpost.id;
      if (!isWaypointTarget) {
        const outpostPos = getResolvedOutpostPosition(
          resolvedOutpost,
          state.worldTime,
        );
        drawOffscreenTargetIndicator(
          ctx,
          cssWidth,
          cssHeight,
          camX,
          camY,
          zoom,
          outpostPos.x,
          outpostPos.y,
          'OUTPOST',
          resolvedOutpost.kind === 'CAPITAL' ? '#FBBF24' : '#38BDF8',
          indicatorTopMargin,
          indicatorBottomMargin,
          indicatorSideMargin,
          placedIndicatorBoxes,
        );
      }
    }

    // Uncommon NPC Leisure Station off-screen indicator
    if (activeLeisureStation) {
      const leisurePos = getLeisureStationPosition(
        activeLeisureStation,
        sector,
        state.worldTime,
      );
      drawOffscreenTargetIndicator(
        ctx,
        cssWidth,
        cssHeight,
        camX,
        camY,
        zoom,
        leisurePos.x,
        leisurePos.y,
        'LEISURE',
        activeLeisureStation.accentColor,
        indicatorTopMargin,
        indicatorBottomMargin,
        indicatorSideMargin,
        placedIndicatorBoxes,
      );
    }

    if (sector.stars.length > 0) {
      const primaryStar = sector.stars[0];
      const isWaypointTarget =
        state.activeWaypoint?.targetKind === 'STAR' &&
        state.activeWaypoint.targetId === primaryStar.id;
      if (!isWaypointTarget) {
        let label = 'STAR';
        if (primaryStar.objectKind === 'BLACK_HOLE') {
          label =
            primaryStar.singularityClass === 'SUPERMASSIVE'
              ? 'SUPERMASSIVE'
              : 'BLACK HOLE';
        }
        else if (primaryStar.objectKind === 'NEUTRON_STAR') label = 'NEUTRON';
        else if (primaryStar.objectKind === 'WHITE_DWARF') label = 'W. DWARF';
        else if (sector.stars.length === 2) label = 'BINARY';
        else if (sector.stars.length === 3) label = 'TRINARY';

        drawOffscreenTargetIndicator(
          ctx,
          cssWidth,
          cssHeight,
          camX,
          camY,
          zoom,
          primaryStarPos.x,
          primaryStarPos.y,
          label,
          primaryStar.color,
          indicatorTopMargin,
          indicatorBottomMargin,
          indicatorSideMargin,
          placedIndicatorBoxes,
        );
      }
    }

    // Subtle off-screen indicators for Rare Cosmic Phenomena
    for (const phen of state.phenomenaState.activePhenomena) {
      if (phen.hostStarId) continue;
      const isWaypointTarget =
        state.activeWaypoint?.targetKind === 'PHENOMENON' &&
        state.activeWaypoint.targetId === phen.id;
      if (isWaypointTarget) continue;

      const pos = getPhenomenonPosition(phen, sector, state.worldTime);
      const shortLabel =
        phen.kind === 'SUPERNOVA_REMNANT'
          ? 'REMNANT'
          : phen.kind === 'MAGNETAR'
            ? 'MAGNETAR'
            : phen.kind === 'ION_STORM'
              ? 'ION STORM'
              : 'DISK';
      drawOffscreenTargetIndicator(
        ctx,
        cssWidth,
        cssHeight,
        camX,
        camY,
        zoom,
        pos.x,
        pos.y,
        shortLabel,
        phen.primaryColor,
        indicatorTopMargin,
        indicatorBottomMargin,
        indicatorSideMargin,
        placedIndicatorBoxes,
      );
    }

    // Subtle off-screen indicator for nearby Eccentric Comets
    for (const comet of state.phenomenaState.liveComets) {
      const isWaypointTarget =
        state.activeWaypoint?.targetKind === 'COMET' &&
        state.activeWaypoint.targetId === comet.data.id;
      if (isWaypointTarget) continue;

      const distToShip = Math.hypot(
        comet.x - state.ship.x,
        comet.y - state.ship.y,
      );
      if (distToShip > 7200) continue;

      drawOffscreenTargetIndicator(
        ctx,
        cssWidth,
        cssHeight,
        camX,
        camY,
        zoom,
        comet.x,
        comet.y,
        'COMET',
        comet.data.ionColor,
        indicatorTopMargin,
        indicatorBottomMargin,
        indicatorSideMargin,
        placedIndicatorBoxes,
      );
    }

    for (const poi of sector.pois) {
      const isWaypointTarget =
        state.activeWaypoint?.targetKind === 'POI' &&
        state.activeWaypoint.targetId === poi.id;
      if (isWaypointTarget) continue;

      if (
        isSalvagePoiKind(poi.kind) &&
        getSalvagePoiStatus(state.salvageStates, sector.key, poi.id) !== null
      ) {
        continue;
      }

      const shortLabel = isSalvagePoiKind(poi.kind)
        ? formatSalvagePoiShortLabel(poi.kind)
        : poi.kind === 'ANCIENT_RUINS'
          ? 'RUINS'
          : poi.kind === 'ROGUE_PLANET'
            ? 'ROGUE'
            : poi.kind === 'COMET_CLUSTER'
              ? 'COMETS'
              : 'POCKET';
      const poiPos = getPoiPosition(poi, state.worldTime);
      drawOffscreenTargetIndicator(
        ctx,
        cssWidth,
        cssHeight,
        camX,
        camY,
        zoom,
        poiPos.x,
        poiPos.y,
        shortLabel,
        poi.color,
        indicatorTopMargin,
        indicatorBottomMargin,
        indicatorSideMargin,
        placedIndicatorBoxes,
      );
    }

    if (showEdgeIndicators) {
      drawHexBorderIndicators(ctx, state, cssWidth, cssHeight, topHudHeight);
    }

    // Subtle thermal corona / Solar Flare warning vignette
    drawThermalCoronaVignette(
      ctx,
      cssWidth,
      cssHeight,
      Math.max(
        state.ship.thermalHeat,
        state.phenomenaState.flareShimmerIntensity * 0.85,
      ),
      state.worldTime,
    );

    // Ambient Class II–III sector surge warning / active overlay
    if (!state.ship.isDocked && !state.ambientSurgeSheltered) {
      const surgeHazard = evaluateAmbientSectorHazard(sector, state.worldTime);
      drawAmbientSurgeOverlay(
        ctx,
        cssWidth,
        cssHeight,
        sector.hazardProfile,
        surgeHazard.surgeWarning,
        surgeHazard.surgeActive,
        surgeHazard.surgeIntensity,
        state.worldTime,
      );
    }

    // Subtle Neutron Star relativistic screen bloom when swept by beam
    if (state.ship.beamSweepGlow > 0.04) {
      ctx.fillStyle = `rgba(103, 232, 249, ${(state.ship.beamSweepGlow * 0.1).toFixed(3)})`;
      ctx.fillRect(0, 0, cssWidth, cssHeight);
    }

    drawWarpEdgeFlash(
      ctx,
      cssWidth,
      cssHeight,
      state.warpFlashAlpha,
      state.warpFlashDirection,
      state.warpFlashBlocked,
    );
    ctx.restore();
  }
}

