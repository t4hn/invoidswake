import React from 'react';
import { Atom, Box, Cpu, Dna, Gem, Layers, Snowflake, Wind } from 'lucide-react';
import { InventoryItemCategory } from '../../types/universe';

export interface InventoryCategoryIconProps {
  category: InventoryItemCategory;
  color: string;
  className?: string;
}

export const InventoryCategoryIcon: React.FC<InventoryCategoryIconProps> = ({
  category,
  color,
  className = 'w-4 h-4',
}) => {
  const style = { color };
  switch (category) {
    case 'RAW_ORE':
      return <Gem className={className} style={style} aria-hidden="true" />;
    case 'ICE':
      return (
        <Snowflake className={className} style={style} aria-hidden="true" />
      );
    case 'VOLATILE_GAS':
      return <Wind className={className} style={style} aria-hidden="true" />;
    case 'EXOTIC_MATTER':
      return <Atom className={className} style={style} aria-hidden="true" />;
    case 'XENOBIOLOGY':
      return <Dna className={className} style={style} aria-hidden="true" />;
    case 'REFINED_MATERIAL':
      return <Layers className={className} style={style} aria-hidden="true" />;
    case 'SHIP_MODULE':
      return <Cpu className={className} style={style} aria-hidden="true" />;
    case 'SALVAGE':
    default:
      return <Box className={className} style={style} aria-hidden="true" />;
  }
};
