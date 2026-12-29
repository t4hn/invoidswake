import { describe, expect, it } from 'vitest';
import {
  BESPOKE_INVENTORY_ICON_IDS,
  hasBespokeInventoryIcon,
} from '../../components/shared/InventoryCategoryIcon';
import { REFINED_MATERIAL_REGISTRY } from '../refinery';
import { SALVAGE_ITEM_REGISTRY } from '../salvageCatalog';

describe('Bespoke Inventory Icons', () => {
  it('provides a bespoke vector icon for every refined material and salvage item', () => {
    const refinedIds = Object.keys(REFINED_MATERIAL_REGISTRY);
    const salvageIds = Object.keys(SALVAGE_ITEM_REGISTRY);

    expect(refinedIds.length).toBe(10);
    expect(salvageIds.length).toBe(6);

    for (const id of refinedIds) {
      expect(hasBespokeInventoryIcon(id)).toBe(true);
    }
    for (const id of salvageIds) {
      expect(hasBespokeInventoryIcon(id)).toBe(true);
    }
    expect(hasBespokeInventoryIcon('gate_core')).toBe(true);
    expect(hasBespokeInventoryIcon('voidgate_kit')).toBe(true);

    expect(BESPOKE_INVENTORY_ICON_IDS.length).toBe(
      refinedIds.length + salvageIds.length,
    );
    expect(hasBespokeInventoryIcon('iron_ore')).toBe(false);
    expect(hasBespokeInventoryIcon(undefined)).toBe(false);
  });
});
