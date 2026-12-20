import { hexDistance } from '../../simulation/hexMath';
import { getOrGenerateSectorByKey } from '../../simulation/sectorCache';
import {
  formatArchetypeLabel,
  formatBioSpeciesName,
  formatPhenomenonKindName,
  getArchetypeAccentColor,
  getBioSpeciesAccentColor,
  getPhenomenonAccentColor,
} from '../../simulation/worldGen';
import { UniverseState } from '../../types/universe';

export const BASE_HEX_RADIUS = 22;
export const MIN_ZOOM = 0.3;
export const MAX_ZOOM = 2.6;
export const PAN_DURATION_MS = 320;
export const TOP_HEADER_HEIGHT = 56;
export const PEEK_HEIGHT = 68;
export const TAB_BAR_HEIGHT = 42;

export type SheetSnap = 'PEEK' | 'HALF' | 'FULL';
export type SheetTab = 'INSPECTOR' | 'BOOKMARKS';

export interface CameraState {
  /** Unbounded unit-radius hex-plane coordinate at the center of the chart canvas. */
  cx: number;
  cy: number;
  zoom: number;
}

export interface NotableDiscovery {
  key: string;
  gridX: number;
  gridY: number;
  title: string;
  category: string;
  accentColor: string;
  priority: number;
}

export interface SnapHeights {
  peek: number;
  half: number;
  full: number;
}

export function computeSnapHeights(viewportHeight: number): SnapHeights {
  const vh = Math.max(360, viewportHeight);
  const full = Math.max(
    PEEK_HEIGHT + 160,
    Math.min(Math.round(vh * 0.82), vh - TOP_HEADER_HEIGHT - 16),
  );
  const idealHalf = Math.round(vh * 0.44);
  const half = Math.max(
    Math.min(280, full - 56),
    Math.min(idealHalf, full - 64),
  );
  return { peek: PEEK_HEIGHT, half, full };
}

/**
 * Automatically derives notable discoveries (sighted cosmic phenomena, spaceborne life,
 * exotic remnants, trinary stars, rogue worlds, and scanned exotic signals) sorted by
 * priority and hex distance from the ship.
 */
export function deriveNotableDiscoveries(
  state: UniverseState,
): NotableDiscovery[] {
  const items: NotableDiscovery[] = [];
  for (const [key, disc] of Object.entries(state.discovery)) {
    if (disc === 'UNEXPLORED') continue;
    const sector = getOrGenerateSectorByKey(state, key);
    if (!sector) continue;

    if (disc === 'VISITED') {
      if (sector.sightedPhenomena.length > 0) {
        for (const phenKind of sector.sightedPhenomena) {
          items.push({
            key: `${key}::phen::${phenKind}`,
            gridX: sector.gridX,
            gridY: sector.gridY,
            title: formatPhenomenonKindName(phenKind),
            category: `${sector.name} · Cosmic Phenomenon`,
            accentColor: getPhenomenonAccentColor(phenKind),
            priority: 0,
          });
        }
      }

      if (sector.sightedSpecies.length > 0) {
        for (const species of sector.sightedSpecies) {
          items.push({
            key: `${key}::bio::${species}`,
            gridX: sector.gridX,
            gridY: sector.gridY,
            title: formatBioSpeciesName(species),
            category: `${sector.name} · Spaceborne Life`,
            accentColor: getBioSpeciesAccentColor(species),
            priority: 0,
          });
        }
      }

      const primary = sector.stars[0];
      if (sector.kind === 'EXOTIC_SYSTEM' && primary) {
        if (primary.objectKind === 'BLACK_HOLE') {
          items.push({
            key,
            gridX: sector.gridX,
            gridY: sector.gridY,
            title: sector.name,
            category: 'Black Hole',
            accentColor: '#F59E0B',
            priority: 1,
          });
        } else if (primary.objectKind === 'NEUTRON_STAR') {
          items.push({
            key,
            gridX: sector.gridX,
            gridY: sector.gridY,
            title: sector.name,
            category: 'Neutron Star',
            accentColor: '#22D3EE',
            priority: 2,
          });
        } else if (primary.objectKind === 'WHITE_DWARF') {
          items.push({
            key,
            gridX: sector.gridX,
            gridY: sector.gridY,
            title: sector.name,
            category: 'White Dwarf',
            accentColor: '#BAE6FD',
            priority: 3,
          });
        }
      } else if (sector.archetype !== 'FRONTIER_STANDARD') {
        items.push({
          key,
          gridX: sector.gridX,
          gridY: sector.gridY,
          title: sector.name,
          category: formatArchetypeLabel(sector.archetype),
          accentColor: getArchetypeAccentColor(sector.archetype),
          priority:
            sector.archetype === 'RELIC_ANOMALY' ||
            sector.archetype === 'BIO_SANCTUARY'
              ? 4
              : 5,
        });
      } else if (sector.kind === 'TRINARY_STAR') {
        items.push({
          key,
          gridX: sector.gridX,
          gridY: sector.gridY,
          title: sector.name,
          category: 'Trinary System',
          accentColor: '#FCD34D',
          priority: 5,
        });
      } else if (sector.pois.some((poi) => poi.kind === 'ROGUE_PLANET')) {
        items.push({
          key,
          gridX: sector.gridX,
          gridY: sector.gridY,
          title: sector.name,
          category: 'Rogue World',
          accentColor: '#A78BFA',
          priority: 6,
        });
      }
    } else if (disc === 'SCANNED' && sector.kind === 'EXOTIC_SYSTEM') {
      items.push({
        key,
        gridX: sector.gridX,
        gridY: sector.gridY,
        title: 'Exotic Signature',
        category: 'Scanned Signal',
        accentColor: '#FBBF24',
        priority: 4,
      });
    }
  }

  items.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    const distA = hexDistance(
      a.gridX,
      a.gridY,
      state.currentGridX,
      state.currentGridY,
    );
    const distB = hexDistance(
      b.gridX,
      b.gridY,
      state.currentGridX,
      state.currentGridY,
    );
    return distA - distB;
  });
  return items;
}
