import { describe, expect, it } from 'vitest';
import { createUniverseState, DEFAULT_SEED } from '../engine';
import { createDefaultGalaxyConfig } from '../galaxyConfig';
import {
  COMMANDER_CALLSIGN_MAX_LENGTH,
  COMMANDER_NAME_MAX_LENGTH,
  createDefaultPlayerIdentity,
  deriveShortCode,
  EMPIRE_COLOR_SWATCHES,
  EMPIRE_NAME_MAX_LENGTH,
  FLAGSHIP_NAME_MAX_LENGTH,
  formatFreeTraderGreeting,
  formatNpcOutpostGreeting,
  formatTransponderShipName,
  getPlayerOriginMeta,
  getPolityTypeSpec,
  HOME_STATION_NAME_MAX_LENGTH,
  MOTTO_MAX_LENGTH,
  PLAYER_ORIGIN_CATALOG,
  POLITY_TYPE_CATALOG,
  randomizeCommander,
  randomizeEmpireName,
  randomizeFlagshipName,
  randomizeHeraldry,
  randomizeHomeStationName,
  randomizeMotto,
  randomizePlayerIdentity,
  resolvePlayerPrimaryColor,
  sanitizePlayerIdentity,
  sanitizeShortCode,
  updatePlayerIdentity,
} from '../identity';
import { getStarterShipLiveryIds, isStarterShipLiveryId } from '../liveries';
import { createInitialNpcFactions } from '../npcFactions';
import { DEFAULT_STATION_NAME } from '../orbitalMath';
import { DEFAULT_STATION_PRIMARY_COLOR } from '../stationDecks';

describe('player identity', () => {
  it('provides clean defaults and approved origin catalog names', () => {
    const def = createDefaultPlayerIdentity();
    expect(def.empireName).toBe('Starway Charter');
    expect(def.shortCode).toBe('STW');
    expect(def.polityType).toBe('SURVEY_CHARTER');
    expect(def.originId).toBe('STARWAY_CHARTER');
    expect(def.starterLiveryId).toBe('STANDARD');
    expect(def.heraldry.primaryColor).toBe(DEFAULT_STATION_PRIMARY_COLOR);
    expect(def.homeStationName).toBeUndefined();
    expect(def.flagshipName).toBeUndefined();

    expect(PLAYER_ORIGIN_CATALOG.map((o) => o.name)).toEqual([
      'Starway Charter',
      'Recon Vanguard',
      'Belt Syndicate',
      'Free Haulers',
      'Void Salvagers',
      'Dark Core',
    ]);
    expect(POLITY_TYPE_CATALOG).toHaveLength(7);

    // Every catalog livery & swatch paired livery must be an unlocked starter livery
    for (const origin of PLAYER_ORIGIN_CATALOG) {
      expect(isStarterShipLiveryId(origin.suggestedLiveryId)).toBe(true);
      expect(getPlayerOriginMeta(origin.id).id).toBe(origin.id);
    }
    for (const swatch of EMPIRE_COLOR_SWATCHES) {
      expect(isStarterShipLiveryId(swatch.pairedLiveryId)).toBe(true);
    }
    expect(getPolityTypeSpec('MERCHANT_LINE').label).toBe('Merchant Line');
  });

  it('derives and sanitizes short transponder codes cleanly', () => {
    expect(deriveShortCode('Free Hold of Kestrel')).toBe('FHK');
    expect(deriveShortCode('Belt Syndicate')).toBe('BSY');
    expect(deriveShortCode('Aether')).toBe('AET');
    expect(deriveShortCode('of the and')).toBe('OTA');
    expect(deriveShortCode('!!!')).toBe('STW');

    expect(sanitizeShortCode('vgr')).toBe('VGR');
    expect(sanitizeShortCode('ab-cd-ef')).toBe('ABCD');
    expect(sanitizeShortCode('x', 'Kestrel Syndicate')).toBe('KSY');
    expect(sanitizeShortCode('', '')).toBe('STW');
  });

  it('sanitizes whitespace, lengths, empty motto, locked liveries, and optional fields', () => {
    const dirty = {
      empireName: `   Solstice   Compact   ${'X'.repeat(50)}`,
      shortCode: 'a',
      polityType: 'NOT_A_POLITY',
      motto: '',
      commanderName: `  Mara    ${'V'.repeat(40)}`,
      commanderCallsign: '  nova-rider-extra-long  ',
      heraldry: {
        primaryColor: 'not-a-color',
        accentColor: '#a1b2c3',
        emblemShape: 'TRIANGLE',
        emblemIcon: 'LASER',
      },
      originId: 'UNKNOWN_ORIGIN',
      starterLiveryId: 'WAKE_SOVEREIGN', // milestone-locked, must reset
      homeStationName: '   ',
      flagshipName: `  SV   Far   Horizon   ${'Z'.repeat(30)}`,
    };

    const clean = sanitizePlayerIdentity(dirty);
    expect(clean.empireName.length).toBeLessThanOrEqual(EMPIRE_NAME_MAX_LENGTH);
    expect(clean.empireName.startsWith('Solstice Compact')).toBe(true);
    expect(clean.shortCode).toBe('SCX');
    expect(clean.polityType).toBe('SURVEY_CHARTER');
    expect(clean.motto).toBe(''); // explicit empty string preserved
    expect(clean.commanderName.length).toBeLessThanOrEqual(
      COMMANDER_NAME_MAX_LENGTH,
    );
    expect(clean.commanderCallsign.length).toBeLessThanOrEqual(
      COMMANDER_CALLSIGN_MAX_LENGTH,
    );
    expect(clean.commanderCallsign).toBe('NOVA-RIDER-EXTRA');
    expect(clean.heraldry.primaryColor).toBe(DEFAULT_STATION_PRIMARY_COLOR);
    expect(clean.heraldry.accentColor).toBe('#A1B2C3');
    expect(clean.heraldry.emblemShape).toBe('HEX');
    expect(clean.heraldry.emblemIcon).toBe('COMPASS');
    expect(clean.originId).toBe('STARWAY_CHARTER');
    expect(clean.starterLiveryId).toBe('STANDARD');
    expect('homeStationName' in clean).toBe(false);
    expect(clean.flagshipName).toBeDefined();
    expect(clean.flagshipName!.length).toBeLessThanOrEqual(
      FLAGSHIP_NAME_MAX_LENGTH,
    );

    // Non-string motto falls back to default motto
    const missingMotto = sanitizePlayerIdentity({ motto: 123 });
    expect(missingMotto.motto).toBe(createDefaultPlayerIdentity().motto);
  });

  it('produces deterministic, varied, idempotently sanitized randomized identities', () => {
    const a = randomizePlayerIdentity('SEED-ALPHA-1');
    const b = randomizePlayerIdentity('SEED-ALPHA-1');
    expect(a).toEqual(b);
    expect(sanitizePlayerIdentity(a)).toEqual(a);

    const starterSet = new Set(getStarterShipLiveryIds());
    const distinctEmpires = new Set<string>();
    const distinctCommanders = new Set<string>();
    const distinctMottos = new Set<string>();
    const distinctStations = new Set<string>();
    const distinctFlagships = new Set<string>();

    for (let i = 0; i < 24; i++) {
      const seed = `VARIETY-SEED-${i}`;
      const rolled = randomizePlayerIdentity(seed);
      expect(sanitizePlayerIdentity(rolled)).toEqual(rolled);
      expect(starterSet.has(rolled.starterLiveryId)).toBe(true);
      expect(rolled.empireName.length).toBeLessThanOrEqual(EMPIRE_NAME_MAX_LENGTH);
      expect(rolled.motto.length).toBeLessThanOrEqual(MOTTO_MAX_LENGTH);
      expect(rolled.commanderName.length).toBeLessThanOrEqual(
        COMMANDER_NAME_MAX_LENGTH,
      );
      expect(rolled.commanderCallsign.length).toBeLessThanOrEqual(
        COMMANDER_CALLSIGN_MAX_LENGTH,
      );

      distinctEmpires.add(randomizeEmpireName(seed).empireName);
      distinctCommanders.add(randomizeCommander(seed).commanderName);
      distinctMottos.add(randomizeMotto(seed));
      const station = randomizeHomeStationName(seed);
      expect(station.length).toBeLessThanOrEqual(HOME_STATION_NAME_MAX_LENGTH);
      distinctStations.add(station);
      const flagship = randomizeFlagshipName(seed);
      expect(flagship.length).toBeLessThanOrEqual(FLAGSHIP_NAME_MAX_LENGTH);
      distinctFlagships.add(flagship);

      const heraldry = randomizeHeraldry(seed);
      expect(heraldry.primaryColor).toMatch(/^#[0-9A-F]{6}$/);
      expect(heraldry.accentColor).toMatch(/^#[0-9A-F]{6}$/);
    }

    expect(distinctEmpires.size).toBeGreaterThan(8);
    expect(distinctCommanders.size).toBeGreaterThan(8);
    expect(distinctMottos.size).toBeGreaterThan(5);
    expect(distinctStations.size).toBeGreaterThan(8);
    expect(distinctFlagships.size).toBeGreaterThan(8);

    // Respects explicit originId override
    const beltRoll = randomizePlayerIdentity('BELT-ROLL-99', {
      originId: 'BELT_SYNDICATE',
    });
    expect(beltRoll.originId).toBe('BELT_SYNDICATE');
  });

  it('wires default and custom playerIdentity cleanly into createUniverseState', () => {
    const defaultState = createUniverseState(DEFAULT_SEED);
    expect(defaultState.playerIdentity).toEqual(createDefaultPlayerIdentity());
    expect(defaultState.stationColors).toEqual({ deckColors: {} });
    expect(defaultState.hangarShips[0]?.liveryId).toBeUndefined();
    expect(defaultState.hangarShips[0]?.customName).toBe('Helios Surveyor');
    if (defaultState.homeBase) {
      expect(defaultState.homeBase.stationName).toBe(DEFAULT_STATION_NAME);
    }

    const customState = createUniverseState(DEFAULT_SEED, {
      playerIdentity: {
        empireName: 'Cinder Belt Syndicate',
        shortCode: 'CBS',
        polityType: 'FRONTIER_SYNDICATE',
        motto: 'Cut deep, refine clean.',
        commanderName: 'Tovin Kestrel',
        commanderCallsign: 'ANVIL',
        originId: 'BELT_SYNDICATE',
        starterLiveryId: 'FOUNDRY_HAZARD',
        homeStationName: 'Cinder Drydock',
        flagshipName: 'ISV Iron Keel',
        heraldry: {
          primaryColor: '#F97316',
          accentColor: '#FACC15',
          emblemShape: 'SHIELD',
          emblemIcon: 'PICKAXE',
        },
      },
    });

    expect(customState.playerIdentity.empireName).toBe('Cinder Belt Syndicate');
    expect(customState.stationColors.primaryColor).toBe('#F97316');
    expect(customState.hangarShips[0]?.liveryId).toBe('FOUNDRY_HAZARD');
    expect(customState.hangarShips[0]?.customName).toBe('ISV Iron Keel');
    if (customState.homeBase) {
      expect(customState.homeBase.stationName).toBe('Cinder Drydock');
    }

    // Milestone-locked liveries are blocked at galaxy creation
    const blockedLiveryState = createUniverseState(DEFAULT_SEED, {
      playerIdentity: {
        starterLiveryId: 'WAKE_SOVEREIGN',
      },
    });
    expect(blockedLiveryState.playerIdentity.starterLiveryId).toBe('STANDARD');
    expect(blockedLiveryState.hangarShips[0]?.liveryId).toBeUndefined();
  });

  it('supports updatePlayerIdentity, transponder formatting, and primary color fallback', () => {
    const base = createUniverseState(DEFAULT_SEED);
    expect(updatePlayerIdentity(base, {})).toBe(base);

    const updated = updatePlayerIdentity(base, {
      shortCode: 'fhl',
      heraldry: { primaryColor: '#f59e0b' },
    });
    expect(updated).not.toBe(base);
    expect(updated.playerIdentity.shortCode).toBe('FHL');
    expect(updated.playerIdentity.heraldry.primaryColor).toBe('#F59E0B');
    // Unchanged nested heraldry fields preserved
    expect(updated.playerIdentity.heraldry.emblemIcon).toBe('COMPASS');

    // No-op update returns same state reference
    expect(
      updatePlayerIdentity(updated, {
        shortCode: 'FHL',
        heraldry: { primaryColor: '#F59E0B' },
      }),
    ).toBe(updated);

    // Transponder formatting without double-prefix
    expect(
      formatTransponderShipName(updated.playerIdentity, 'Dawnrunner'),
    ).toBe('[FHL] Dawnrunner');
    expect(
      formatTransponderShipName(updated.playerIdentity, '[fhl] Dawnrunner'),
    ).toBe('[FHL] Dawnrunner');
    expect(formatTransponderShipName(updated.playerIdentity, '')).toBe('[FHL]');

    // resolvePlayerPrimaryColor prefers stationColors over heraldry
    expect(resolvePlayerPrimaryColor(updated)).toBe('#F59E0B');
    expect(
      resolvePlayerPrimaryColor({
        ...updated,
        stationColors: { primaryColor: '#2DD4BF', deckColors: {} },
      }),
    ).toBe('#2DD4BF');
  });

  it('interpolates NPC outpost greetings and personalizes Free Trader hails', () => {
    const identity = sanitizePlayerIdentity({
      empireName: 'Kestrel Free Haulers',
      shortCode: 'KFH',
      polityType: 'MERCHANT_LINE',
      commanderName: 'Nadia Sato',
      commanderCallsign: 'TRANSIT',
    });

    const interpolated = formatNpcOutpostGreeting(
      'Hail [{shortCode}] {empireName} ({polityLabel}) — Cmdr. {commanderName} "{commanderCallsign}".',
      identity,
    );
    expect(interpolated).toBe(
      'Hail [KFH] Kestrel Free Haulers (Merchant Line) — Cmdr. Nadia Sato "TRANSIT".',
    );

    // Legacy greeting with no tokens swaps "traveler" for Commander name
    expect(
      formatNpcOutpostGreeting(
        'Transponder verified, traveler. Welcome.',
        identity,
      ),
    ).toBe('Transponder verified, Commander Nadia Sato. Welcome.');
    expect(
      formatNpcOutpostGreeting('Clear skies ahead.', identity),
    ).toBe('Clear skies ahead.');

    // Every generated NPC enclave greeting resolves cleanly with no leftover tokens
    const factions = createInitialNpcFactions(
      'GREETING-CHECK-01',
      createDefaultGalaxyConfig('GREETING-CHECK-01'),
    );
    for (const faction of factions) {
      const line = formatNpcOutpostGreeting(faction.greeting, identity);
      expect(line).not.toMatch(/\{[a-zA-Z]+\}/);
      expect(
        line.includes('KFH') ||
          line.includes('Kestrel Free Haulers') ||
          line.includes('Nadia Sato') ||
          line.includes('TRANSIT'),
      ).toBe(true);
    }

    const traderLine = formatFreeTraderGreeting('Capt. Rylan Morrow', identity);
    expect(traderLine).toContain('[KFH]');
    expect(traderLine).toContain('Nadia Sato');
    expect(traderLine).toContain('Capt. Rylan Morrow');
  });
});
