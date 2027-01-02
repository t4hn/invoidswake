import React from 'react';
import { Atom, Box, Cpu, Dna, Gem, Layers, Snowflake, Sprout, Wind } from 'lucide-react';
import aetherGelIcon from '../../assets/items/aether-gel.webp';
import bioMutagenVialIcon from '../../assets/items/bio-mutagen-vial.webp';
import hiveResinIcon from '../../assets/items/hive-resin.webp';
import leviathanSporesIcon from '../../assets/items/leviathan-spores.webp';
import mantaScaleIcon from '../../assets/items/manta-scale.webp';
import stasisSpecimenPodIcon from '../../assets/items/stasis-specimen-pod.webp';
import { InventoryItemCategory } from '../../types/universe';

export interface InventoryCategoryIconProps {
  category: InventoryItemCategory;
  color: string;
  /** Optional item ID for bespoke refined material & salvage vector icons. */
  itemId?: string;
  className?: string;
}

export const BESPOKE_INVENTORY_ICON_IDS = [
  // 10 Refined Materials
  'structural_plating',
  'conduit_coil',
  'cryo_coolant',
  'cruise_fuel_cell',
  'overcharge_rounds',
  'reinforced_alloy',
  'avionics_core',
  'flux_cell',
  'quantum_matrix',
  'bio_catalyst',
  // 6 Salvage Items
  'hull_scrap',
  'damaged_avionics',
  'fused_power_core',
  'encrypted_black_box',
  'gate_core',
  'voidgate_kit',
] as const;

export type BespokeInventoryIconId =
  (typeof BESPOKE_INVENTORY_ICON_IDS)[number];

const BESPOKE_ICON_SET = new Set<string>(BESPOKE_INVENTORY_ICON_IDS);

export function hasBespokeInventoryIcon(
  itemId: string | undefined,
): itemId is BespokeInventoryIconId {
  return typeof itemId === 'string' && BESPOKE_ICON_SET.has(itemId);
}

interface SvgIconProps {
  className: string;
  style: React.CSSProperties;
}

function renderBespokeItemIcon(
  itemId: BespokeInventoryIconId,
  { className, style }: SvgIconProps,
): React.ReactElement {
  const baseSvg = {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.75,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className,
    style,
    'aria-hidden': true as const,
  };

  switch (itemId) {
    // --- 8 REFINED MATERIALS ---
    case 'structural_plating':
      // Beveled riveted armor plate with diagonal structural rib
      return (
        <svg {...baseSvg}>
          <path
            d="M4.5 6.5 6.5 4.5h11l2 2v11l-2 2h-11l-2-2v-11Z"
            fill="currentColor"
            fillOpacity="0.14"
          />
          <path d="M8.5 15.5 15.5 8.5" />
          <path d="M8.5 11.5 11.5 8.5" opacity="0.65" />
          <circle cx="7.5" cy="7.5" r="0.8" fill="currentColor" stroke="none" />
          <circle cx="16.5" cy="7.5" r="0.8" fill="currentColor" stroke="none" />
          <circle cx="7.5" cy="16.5" r="0.8" fill="currentColor" stroke="none" />
          <circle cx="16.5" cy="16.5" r="0.8" fill="currentColor" stroke="none" />
        </svg>
      );

    case 'conduit_coil':
      // Wound electromagnetic copper-nickel coil spool with dual leads
      return (
        <svg {...baseSvg}>
          <path d="M3 8.5h3.5M17.5 15.5H21" />
          <rect
            x="6.5"
            y="5"
            width="11"
            height="14"
            rx="2.2"
            fill="currentColor"
            fillOpacity="0.14"
          />
          <path d="M6.5 8.8c3.6-1.2 7.4 1.2 11 0" />
          <path d="M6.5 12c3.6-1.2 7.4 1.2 11 0" />
          <path d="M6.5 15.2c3.6-1.2 7.4 1.2 11 0" />
        </svg>
      );

    case 'cryo_coolant':
      // Pressurized cryo-coolant canister with top valve & internal frost crystal
      return (
        <svg {...baseSvg}>
          <path d="M9.5 3.5h5M12 3.5V6" />
          <rect
            x="6.5"
            y="6"
            width="11"
            height="14.5"
            rx="2.5"
            fill="currentColor"
            fillOpacity="0.14"
          />
          <path d="M12 9.5v7.5M8.8 11.4l6.4 3.7M15.2 11.4l-6.4 3.7" />
        </svg>
      );

    case 'cruise_fuel_cell':
      // Pressurized high-density hydrogen fuel cell canister with gauge bars & thrust chevron
      return (
        <svg {...baseSvg}>
          <path d="M9 3.5h6M10.5 3.5V6M13.5 3.5V6" />
          <rect
            x="6"
            y="6"
            width="12"
            height="14.5"
            rx="2.4"
            fill="currentColor"
            fillOpacity="0.15"
          />
          <path
            d="M12 9.2 14.8 13.6a2.8 2.8 0 1 1-5.6 0L12 9.2Z"
            fill="currentColor"
            fillOpacity="0.32"
          />
          <path d="M8.5 18h7" opacity="0.7" />
        </svg>
      );

    case 'overcharge_rounds':
      // Twin high-energy alloy ordnance cartridges with energized tip chevron
      return (
        <svg {...baseSvg}>
          <path
            d="M7.5 19.5V9.5c0-2.1 1.1-4.3 2.3-5.3 1.2 1 2.2 3.2 2.2 5.3v10h-4.5Z"
            fill="currentColor"
            fillOpacity="0.18"
          />
          <path
            d="M12.5 19.5v-8.5c0-1.9 1-3.9 2.2-4.8 1.2.9 2.3 2.9 2.3 4.8v8.5h-4.5Z"
            fill="currentColor"
            fillOpacity="0.14"
          />
          <path d="M7.5 15.5h4.5M12.5 15.5H17" opacity="0.75" />
          <path d="M6.5 19.5h11" />
        </svg>
      );

    case 'reinforced_alloy':
      // Heavy hexagonal aerospace composite ingot with layered chevron bevel
      return (
        <svg {...baseSvg}>
          <polygon
            points="12 3 19.5 7.2 19.5 16.8 12 21 4.5 16.8 4.5 7.2"
            fill="currentColor"
            fillOpacity="0.15"
          />
          <path d="M8 10.2 12 7.8l4 2.4" />
          <path d="M8 13.8 12 11.4l4 2.4" />
          <path d="M12 11.4V17" opacity="0.7" />
        </svg>
      );

    case 'avionics_core':
      // Precision gold-platinum telemetry processor with pins & sensor reticle
      return (
        <svg {...baseSvg}>
          <rect
            x="6.5"
            y="6.5"
            width="11"
            height="11"
            rx="1.8"
            fill="currentColor"
            fillOpacity="0.16"
          />
          <circle cx="12" cy="12" r="2.4" />
          <path d="M12 9.2V8.2M12 15.8v-1M9.2 12H8.2M15.8 12h-1" />
          <path d="M9.5 3.5v3M14.5 3.5v3M9.5 17.5v3M14.5 17.5v3" />
          <path d="M3.5 9.5h3M3.5 14.5h3M17.5 9.5h3M17.5 14.5h3" />
        </svg>
      );

    case 'flux_cell':
      // Compact fissile-plasma reactor cell with containment rings & flux bolt
      return (
        <svg {...baseSvg}>
          <path d="M8 4h8M8 20h8" />
          <rect
            x="6"
            y="6.2"
            width="12"
            height="11.6"
            rx="2"
            fill="currentColor"
            fillOpacity="0.15"
          />
          <path
            d="M12.6 8.3 9.8 12.2h2.4l-.8 3.5 2.8-3.9h-2.4l.8-3.5Z"
            fill="currentColor"
            fillOpacity="0.45"
          />
        </svg>
      );

    case 'quantum_matrix':
      // Phase-locked crystalline octahedron inside quantum containment ring
      return (
        <svg {...baseSvg}>
          <polygon
            points="12 3.5 18.5 12 12 20.5 5.5 12"
            fill="currentColor"
            fillOpacity="0.16"
          />
          <path d="M5.5 12h13M12 3.5v17" opacity="0.55" />
          <ellipse
            cx="12"
            cy="12"
            rx="8.5"
            ry="3.6"
            transform="rotate(-24 12 12)"
          />
          <circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />
        </svg>
      );

    case 'bio_catalyst':
      // Stabilized xenobiology ampoule housing a glowing organic spore/helix
      return (
        <svg {...baseSvg}>
          <path d="M9.5 3.5h5M10.5 3.5v3.2L6.2 15.2a3.5 3.5 0 0 0 3.1 5.1h5.4a3.5 3.5 0 0 0 3.1-5.1l-4.3-8.5V3.5" fill="currentColor" fillOpacity="0.14" />
          <path d="M8.5 15.5c1.8-1.4 5.2 1.4 7 0" />
          <circle cx="10.5" cy="13.2" r="0.9" fill="currentColor" stroke="none" />
          <circle cx="13.8" cy="17.2" r="1.0" fill="currentColor" stroke="none" />
        </svg>
      );

    // --- 4 SALVAGE ITEMS ---
    case 'hull_scrap':
      // Sheared derelict hull plate fragment with jagged tear & girder bar
      return (
        <svg {...baseSvg}>
          <path
            d="M4.5 6.5 13 4.5l2.2 3.2 4.3-.7-1.4 6.2-3.2 1.2 1.4 4.1-7.8 1-4-3.5 1.8-4.2-1.8-5.3Z"
            fill="currentColor"
            fillOpacity="0.16"
          />
          <path d="M8.5 10.5 14 13.5" opacity="0.7" />
          <circle cx="8" cy="8.2" r="0.75" fill="currentColor" stroke="none" />
          <circle cx="9.2" cy="16.2" r="0.75" fill="currentColor" stroke="none" />
        </svg>
      );

    case 'damaged_avionics':
      // Cracked avionics circuit module with fracture lightning & loose wire leads
      return (
        <svg {...baseSvg}>
          <rect
            x="5"
            y="5.5"
            width="14"
            height="13"
            rx="2"
            fill="currentColor"
            fillOpacity="0.14"
          />
          <path d="M13.5 5.5 10.8 11l2.8 1.2-2.4 6.3" />
          <path d="M8.5 10.5h.01M15.5 14.5h.01" strokeWidth="2.2" />
          <path d="M3 9h2M3 15h2M19 9h2M19 15h2" />
        </svg>
      );

    case 'fused_power_core':
      // Armored salvaged micro-fusion capacitor with fractured containment ring
      return (
        <svg {...baseSvg}>
          <circle
            cx="12"
            cy="12"
            r="7.8"
            strokeDasharray="11 4.5"
            fill="currentColor"
            fillOpacity="0.12"
          />
          <circle
            cx="12"
            cy="12"
            r="3.4"
            fill="currentColor"
            fillOpacity="0.32"
          />
          <path d="M12 4.2V7M12 17v2.8M4.2 12H7M17 12h2.8" />
        </svg>
      );

    case 'encrypted_black_box':
      // Hardened quantum flight-recorder case with lock keyhole & telemetry bars
      return (
        <svg {...baseSvg}>
          <rect
            x="4.5"
            y="5.5"
            width="15"
            height="13"
            rx="2.2"
            fill="currentColor"
            fillOpacity="0.16"
          />
          <path d="M9.5 11.2V9.8a2.5 2.5 0 0 1 5 0v1.4" />
          <rect x="8.6" y="11.2" width="6.8" height="4.6" rx="1" />
          <path d="M7.5 3.5h9" opacity="0.65" />
        </svg>
      );

    case 'gate_core':
      // Ancient stargate hyper-spatial ring core with 4 chevrons & glowing aperture
      return (
        <svg {...baseSvg}>
          <circle
            cx="12"
            cy="12"
            r="7.8"
            fill="currentColor"
            fillOpacity="0.14"
          />
          <circle cx="12" cy="12" r="4.1" fill="currentColor" fillOpacity="0.28" />
          <path d="M12 2.4v2.6M12 19v2.6M2.4 12H5M19 12h2.6" />
          <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
        </svg>
      );

    case 'voidgate_kit':
      // Deployable Voidgate assembly crate with folded stargate ring & beacon pylons
      return (
        <svg {...baseSvg}>
          <polygon
            points="12 2.5 20 7 20 17 12 21.5 4 17 4 7"
            fill="currentColor"
            fillOpacity="0.14"
          />
          <circle cx="12" cy="12" r="4.6" fill="currentColor" fillOpacity="0.24" />
          <path d="M12 5.2v2.2M12 16.6v2.2M5.2 12h2.2M16.6 12h2.2" />
        </svg>
      );
  }
}

export const BIO_MUTAGEN_VIAL_ICON_SRC = bioMutagenVialIcon;

const XENOBIOLOGY_RASTER_ICONS: Readonly<
  Record<string, { src: string; alt: string; rounded?: boolean }>
> = {
  stasis_specimen_pod: {
    src: stasisSpecimenPodIcon,
    alt: 'Stasis Specimen Pod',
    rounded: true,
  },
  leviathan_spores: {
    src: leviathanSporesIcon,
    alt: 'Leviathan Spores',
  },
  manta_scale: {
    src: mantaScaleIcon,
    alt: 'Solar Manta Scale',
  },
  hive_resin: {
    src: hiveResinIcon,
    alt: 'Hive Resin',
  },
  aether_gel: {
    src: aetherGelIcon,
    alt: 'Aether Gel',
  },
  bio_nutrient_concentrate: {
    src: bioMutagenVialIcon,
    alt: 'Bio-Nutrient Concentrate',
  },
  pheromone_lure: {
    src: bioMutagenVialIcon,
    alt: 'Pheromone Stasis Lure',
  },
};

export const InventoryCategoryIcon: React.FC<InventoryCategoryIconProps> = ({
  category,
  color,
  itemId,
  className = 'w-4 h-4',
}) => {
  const style = { color };

  const raster = itemId ? XENOBIOLOGY_RASTER_ICONS[itemId] : undefined;
  if (raster) {
    return (
      <img
        src={raster.src}
        alt={raster.alt}
        className={`${className} object-contain shrink-0 ${raster.rounded ? 'rounded-sm object-cover' : ''}`}
        draggable={false}
      />
    );
  }

  if (hasBespokeInventoryIcon(itemId)) {
    return renderBespokeItemIcon(itemId, { className, style });
  }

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
    case 'HYDROPONICS':
      return <Sprout className={className} style={style} aria-hidden="true" />;
    case 'SHIP_MODULE':
      return <Cpu className={className} style={style} aria-hidden="true" />;
    case 'SALVAGE':
    default:
      return <Box className={className} style={style} aria-hidden="true" />;
  }
};
