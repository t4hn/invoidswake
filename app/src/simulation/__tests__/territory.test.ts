import { describe, expect, it } from 'vitest';
import {
  adminGrantCredits,
  adminStockWarehouse,
  adminTeleportToSector,
} from '../admin';
import {
  calculateTerritoryClaimCost,
  canClaimTerritory,
  claimTerritorySystem,
  createUniverseState,
  findNearestRespawnAnchor,
  getClaimedTerritoryAt,
  getCurrentSector,
  getOrGenerateSector,
  getResolvedOutpostPosition,
  isSectorClaimed,
  renameClaimedCelestialBody,
  renameClaimedSector,
  renameClaimedTerritoryOutpost,
  resolveActiveSectorOutpost,
  respawnShipAtHomeBase,
} from '../engine';
import {
  hydrateSaveData,
  loadFallbackOptions,
  serializeSaveData,
} from '../storage';

describe('territory claiming and frontier outposts', () => {
  it('enforces visited requirement, credit/material costs, and scales cost by count and distance', () => {
    let state = createUniverseState('TERRITORY-TEST-SEED');
    const adjQ = state.currentGridX + 1;
    const adjR = state.currentGridY;

    // Unvisited sector cannot be claimed
    const unvisitedCheck = canClaimTerritory(state, adjQ, adjR);
    expect(unvisitedCheck.allowed).toBe(false);
    expect(unvisitedCheck.reason).toBe('UNVISITED');

    // Visit adjacent sector without enough funds -> blocked by INSUFFICIENT_FUNDS
    state = adminTeleportToSector(state, adjQ, adjR).nextState;
    const brokeCheck = canClaimTerritory(state, adjQ, adjR);
    expect(brokeCheck.allowed).toBe(false);
    expect(brokeCheck.reason).toBe('INSUFFICIENT_FUNDS');

    // Adjacent vs. distant exclave quote: distant exclave incurs surcharge
    const adjQuote = calculateTerritoryClaimCost(state, adjQ, adjR);
    const farQuote = calculateTerritoryClaimCost(
      state,
      state.currentGridX + 4,
      state.currentGridY,
    );
    expect(adjQuote.distanceSurchargeCredits).toBe(0);
    expect(farQuote.distanceSurchargeCredits).toBeGreaterThan(0);
    expect(farQuote.credits).toBeGreaterThan(adjQuote.credits);

    // Fund player and claim adjacent sector
    state = adminGrantCredits(state, 20000);
    state = adminStockWarehouse(state, 50);
    const prevCredits = state.credits;
    const claimRes = claimTerritorySystem(state, adjQ, adjR, 'Aegis Relay');
    expect(claimRes.claimed).toBe(true);
    expect(claimRes.territory?.outpostName).toBe('Aegis Relay');
    expect(claimRes.nextState.credits).toBe(prevCredits - adjQuote.credits);
    expect(isSectorClaimed(claimRes.nextState, adjQ, adjR)).toBe(true);

    // Next claim costs more due to existingClaimCount scaling
    const nextQuote = calculateTerritoryClaimCost(
      claimRes.nextState,
      adjQ + 1,
      adjR,
    );
    expect(nextQuote.baseCredits).toBeGreaterThan(adjQuote.baseCredits);
  });

  it('resolves a dockable Frontier Outpost in claimed sectors (including planetless sectors) and supports renaming', () => {
    let state = createUniverseState('TERRITORY-OUTPOST-SEED');
    const targetQ = state.currentGridX + 1;
    const targetR = state.currentGridY - 1;
    state = adminTeleportToSector(state, targetQ, targetR).nextState;
    state = adminGrantCredits(state, 25000);
    state = adminStockWarehouse(state, 50);

    const claimRes = claimTerritorySystem(state, targetQ, targetR);
    expect(claimRes.claimed).toBe(true);
    state = claimRes.nextState;

    const sector = state.sectors[`${targetQ},${targetR}`];
    const resolved = resolveActiveSectorOutpost(
      sector,
      state.homeBase,
      state.claimedTerritories,
    );
    expect(resolved).not.toBeNull();
    expect(resolved?.kind).toBe('FRONTIER_OUTPOST');
    const pos = getResolvedOutpostPosition(resolved!, state.worldTime);
    expect(Number.isFinite(pos.x)).toBe(true);
    expect(Number.isFinite(pos.y)).toBe(true);

    state = renameClaimedTerritoryOutpost(state, targetQ, targetR, 'Vanguard Watch');
    expect(getClaimedTerritoryAt(state, targetQ, targetR)?.outpostName).toBe(
      'Vanguard Watch',
    );
  });

  it('respawns destroyed ships at the nearest claimed Frontier Outpost and persists claims through save/load', () => {
    let state = createUniverseState('TERRITORY-RESPAWN-SEED');
    const farQ = state.currentGridX + 5;
    const farR = state.currentGridY;

    state = adminTeleportToSector(state, farQ, farR).nextState;
    state = adminGrantCredits(state, 50000);
    state = adminStockWarehouse(state, 50);

    const claimRes = claimTerritorySystem(state, farQ, farR, 'Deep Reach Relay');
    expect(claimRes.claimed).toBe(true);
    state = claimRes.nextState;

    // Move 1 hex further out -> nearest respawn anchor should be Deep Reach Relay, not Home Capital
    state = adminTeleportToSector(state, farQ + 1, farR).nextState;
    const anchor = findNearestRespawnAnchor(state);
    expect(anchor.q).toBe(farQ);
    expect(anchor.r).toBe(farR);
    expect(anchor.isCapital).toBe(false);

    const respawned = respawnShipAtHomeBase(state);
    expect(respawned.currentGridX).toBe(farQ);
    expect(respawned.currentGridY).toBe(farR);
    expect(respawned.ship.isDocked).toBe(true);
    expect(respawned.ship.dockedStationName).toBe('Deep Reach Relay');

    // Serialize & restore save
    const saved = serializeSaveData(respawned, loadFallbackOptions());
    const { state: restored } = hydrateSaveData(saved);
    expect(restored.claimedTerritories[`${farQ},${farR}`]?.outpostName).toBe(
      'Deep Reach Relay',
    );
    expect(restored.ship.isDocked).toBe(true);
    expect(restored.ship.dockedStationName).toBe('Deep Reach Relay');
  });

  it('allows renaming the Home Capital and claimed systems, blocks unclaimed ones, and persists through save/load', () => {
    let state = createUniverseState('TERRITORY-RENAME-SYS');
    const capQ = state.homeBase!.q;
    const capR = state.homeBase!.r;
    const unclaimedQ = capQ + 2;
    const unclaimedR = capR;

    // Unclaimed system cannot be renamed
    const blocked = renameClaimedSector(state, unclaimedQ, unclaimedR, 'Forbidden Name');
    expect(blocked).toBe(state);

    // Home Capital can be renamed
    state = renameClaimedSector(state, capQ, capR, 'Sol Prime');
    expect(getCurrentSector(state).name).toBe('Sol Prime');

    // Claimed frontier territory can be renamed
    state = adminTeleportToSector(state, unclaimedQ, unclaimedR).nextState;
    state = adminGrantCredits(state, 50000);
    state = adminStockWarehouse(state, 50);
    const claimRes = claimTerritorySystem(state, unclaimedQ, unclaimedR);
    expect(claimRes.claimed).toBe(true);
    state = renameClaimedSector(claimRes.nextState, unclaimedQ, unclaimedR, 'Aegis Reach');
    expect(getCurrentSector(state).name).toBe('Aegis Reach');

    // Persists through save/load
    const saved = serializeSaveData(state, loadFallbackOptions());
    const { state: restored } = hydrateSaveData(saved);
    expect(restored.customSectorNames?.[`${capQ},${capR}`]).toBe('Sol Prime');
    expect(restored.customSectorNames?.[`${unclaimedQ},${unclaimedR}`]).toBe('Aegis Reach');
    expect(getCurrentSector(restored).name).toBe('Aegis Reach');
  });

  it('scales claim cost higher the further a system is from the Home Capital, even when adjacent to an existing claim', () => {
    let state = createUniverseState('TERRITORY-CAPITAL-DIST-SEED');
    const capQ = state.homeBase!.q;
    const capR = state.homeBase!.r;

    // Claim distance-1 system from capital
    state = adminTeleportToSector(state, capQ + 1, capR).nextState;
    state = adminGrantCredits(state, 50000);
    state = adminStockWarehouse(state, 50);
    const claim1 = claimTerritorySystem(state, capQ + 1, capR);
    expect(claim1.claimed).toBe(true);
    state = claim1.nextState;

    // Quote at distance 1 from capital (another neighbor of capital) vs distance 2 (adjacent to claim1)
    const dist1Quote = calculateTerritoryClaimCost(state, capQ - 1, capR);
    const dist2Quote = calculateTerritoryClaimCost(state, capQ + 2, capR);
    const dist5Quote = calculateTerritoryClaimCost(state, capQ + 5, capR);

    expect(dist1Quote.distanceFromCapital).toBe(1);
    expect(dist2Quote.distanceFromCapital).toBe(2);
    expect(dist2Quote.distanceToNearestClaim).toBe(1);
    expect(dist2Quote.distanceSurchargeCredits).toBeGreaterThan(
      dist1Quote.distanceSurchargeCredits,
    );
    expect(dist2Quote.credits).toBeGreaterThan(dist1Quote.credits);
    expect(dist5Quote.credits).toBeGreaterThan(dist2Quote.credits);
  });

  it('allows renaming planets and stars in Home Capital or claimed systems, blocks unclaimed ones, and persists through save/load', () => {
    let state = createUniverseState('TERRITORY-RENAME-BODY');
    const capQ = state.homeBase!.q;
    const capR = state.homeBase!.r;
    const capSector = getCurrentSector(state);
    const star = capSector.stars[0];
    const planet = capSector.planets[0];
    const planetWithMoon = capSector.planets.find((p) => p.moons.length > 0);
    const moon = planetWithMoon?.moons[0];
    expect(star).toBeDefined();
    expect(planet).toBeDefined();

    // Rename star, planet, and moon (if present) in Home Capital
    state = renameClaimedCelestialBody(state, capQ, capR, star.id, 'Helios Prime');
    state = renameClaimedCelestialBody(state, capQ, capR, planet.id, 'Terra Nova');
    if (moon) {
      state = renameClaimedCelestialBody(state, capQ, capR, moon.id, 'Selene Minor');
    }
    expect(getCurrentSector(state).stars[0].name).toBe('Helios Prime');
    expect(getCurrentSector(state).planets[0].name).toBe('Terra Nova');
    if (moon && planetWithMoon) {
      const updatedParent = getCurrentSector(state).planets.find(
        (p) => p.id === planetWithMoon.id,
      );
      expect(updatedParent?.moons[0].name).toBe('Selene Minor');
    }

    // Unclaimed system body rename is blocked
    const unclaimedQ = capQ + 2;
    const unclaimedR = capR;
    state = adminTeleportToSector(state, unclaimedQ, unclaimedR).nextState;
    const unclaimedSector = getCurrentSector(state);
    const unclaimedBody = unclaimedSector.planets[0] ?? unclaimedSector.stars[0];
    if (unclaimedBody) {
      const blocked = renameClaimedCelestialBody(
        state,
        unclaimedQ,
        unclaimedR,
        unclaimedBody.id,
        'Blocked Name',
      );
      expect(blocked).toBe(state);
    }

    // Persists through save/load
    const saved = serializeSaveData(state, loadFallbackOptions());
    const { state: restored } = hydrateSaveData(saved);
    const restoredCap = getOrGenerateSector(restored, capQ, capR);
    expect(restored.customBodyNames?.[`${capQ},${capR}:${star.id}`]).toBe('Helios Prime');
    expect(restored.customBodyNames?.[`${capQ},${capR}:${planet.id}`]).toBe('Terra Nova');
    expect(restoredCap.stars[0].name).toBe('Helios Prime');
    expect(restoredCap.planets[0].name).toBe('Terra Nova');
    if (moon && planetWithMoon) {
      expect(restored.customBodyNames?.[`${capQ},${capR}:${moon.id}`]).toBe('Selene Minor');
      const restoredParent = restoredCap.planets.find(
        (p) => p.id === planetWithMoon.id,
      );
      expect(restoredParent?.moons[0].name).toBe('Selene Minor');
    }
  });
});
