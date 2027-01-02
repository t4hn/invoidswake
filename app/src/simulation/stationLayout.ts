import { StationDeckLevelId } from '../types/universe';

export const LOCKED_TOP_STATION_DECK: StationDeckLevelId = 'BRIDGE';

export const DEFAULT_STATION_DECK_ORDER: readonly StationDeckLevelId[] = [
  'BRIDGE',
  'SHIPYARD',
  'REPAIR_UPGRADE',
  'REFINERY',
  'OBSERVATORY',
  'HYDROPONICS',
  'BIO_TERRARIUM',
  'POWER_CORE',
  'CREW_QUARTERS',
  'DEFENCE',
  'STORAGE',
  'TREASURY',
];

const VALID_DECK_IDS = new Set<string>(DEFAULT_STATION_DECK_ORDER);

export function isValidStationDeckLevelId(
  value: unknown,
): value is StationDeckLevelId {
  return typeof value === 'string' && VALID_DECK_IDS.has(value);
}

/**
 * Normalizes any persisted or candidate station deck order:
 * - Command Bridge ('BRIDGE') is ALWAYS locked at index 0 (Deck 01).
 * - Deduplicates remaining valid decks while preserving custom player order.
 * - Appends any missing valid decks in default order for forward compatibility.
 */
export function sanitizeStationDeckOrder(raw: unknown): StationDeckLevelId[] {
  const rest: StationDeckLevelId[] = [];
  const seen = new Set<StationDeckLevelId>([LOCKED_TOP_STATION_DECK]);

  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (!isValidStationDeckLevelId(item)) continue;
      if (seen.has(item)) continue;
      seen.add(item);
      rest.push(item);
    }
  }

  for (const fallback of DEFAULT_STATION_DECK_ORDER) {
    if (!seen.has(fallback)) {
      seen.add(fallback);
      rest.push(fallback);
    }
  }

  return [LOCKED_TOP_STATION_DECK, ...rest];
}

/**
 * Moves a customizable station deck to `targetIndex` (clamped to [1, order.length - 1]).
 * Command Bridge is locked at index 0 and cannot be moved or displaced.
 */
export function reorderStationDeck(
  order: readonly StationDeckLevelId[],
  fromDeck: StationDeckLevelId,
  targetIndex: number,
): StationDeckLevelId[] {
  const normalized = sanitizeStationDeckOrder(order);
  if (fromDeck === LOCKED_TOP_STATION_DECK) return normalized;

  const fromIndex = normalized.indexOf(fromDeck);
  if (fromIndex < 1) return normalized;

  const clampedTarget = Math.max(
    1,
    Math.min(normalized.length - 1, Math.trunc(targetIndex)),
  );
  if (clampedTarget === fromIndex) return normalized;

  const next = [...normalized];
  next.splice(fromIndex, 1);
  next.splice(clampedTarget, 0, fromDeck);
  return next;
}

/**
 * Moves a customizable station deck up (-1) or down (+1) by one floor,
 * never displacing the locked Command Bridge at index 0.
 */
export function moveStationDeckByDelta(
  order: readonly StationDeckLevelId[],
  deckId: StationDeckLevelId,
  delta: -1 | 1,
): StationDeckLevelId[] {
  const normalized = sanitizeStationDeckOrder(order);
  if (deckId === LOCKED_TOP_STATION_DECK) return normalized;

  const currentIdx = normalized.indexOf(deckId);
  if (currentIdx < 1) return normalized;
  return reorderStationDeck(normalized, deckId, currentIdx + delta);
}

export function isDefaultStationDeckOrder(
  order: readonly StationDeckLevelId[],
): boolean {
  const normalized = sanitizeStationDeckOrder(order);
  return DEFAULT_STATION_DECK_ORDER.every((id, idx) => normalized[idx] === id);
}

export function formatStationDeckCode(index: number): string {
  const floor = Math.max(1, Math.trunc(index) + 1);
  return `DECK ${String(floor).padStart(2, '0')}`;
}
