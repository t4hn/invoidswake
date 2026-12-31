import React from 'react';
import type {
  EmblemIconId,
  EmblemShapeId,
  EmpireHeraldry,
} from '../../types/universe';

export type EmpireEmblemSize = 'xs' | 'sm' | 'md' | 'lg';

const SIZE_PX: Record<EmpireEmblemSize, number> = {
  xs: 24,
  sm: 32,
  md: 48,
  lg: 64,
};

export interface EmpireEmblemBadgeProps {
  heraldry: Pick<
    EmpireHeraldry,
    'primaryColor' | 'accentColor' | 'emblemShape' | 'emblemIcon'
  >;
  size?: EmpireEmblemSize | number;
  className?: string;
  label?: string;
}

function renderShape(
  shape: EmblemShapeId,
  primary: string,
  accent: string,
): React.ReactNode {
  const fill = `${primary}24`;
  switch (shape) {
    case 'HEX':
      return (
        <>
          <polygon
            points="32,4 56,18 56,46 32,60 8,46 8,18"
            fill={fill}
            stroke={primary}
            strokeWidth="2.8"
            strokeLinejoin="round"
          />
          <polygon
            points="32,10 51,21 51,43 32,54 13,43 13,21"
            fill="none"
            stroke={accent}
            strokeWidth="1"
            strokeOpacity="0.45"
          />
        </>
      );
    case 'SHIELD':
      return (
        <>
          <path
            d="M32 5 L54 13 V31 C54 45 44 54 32 59 C20 54 10 45 10 31 V13 Z"
            fill={fill}
            stroke={primary}
            strokeWidth="2.8"
            strokeLinejoin="round"
          />
          <path
            d="M32 10 L49 16.5 V31 C49 41.5 41 49 32 53.5 C23 49 15 41.5 15 31 V16.5 Z"
            fill="none"
            stroke={accent}
            strokeWidth="1"
            strokeOpacity="0.45"
          />
        </>
      );
    case 'DIAMOND':
      return (
        <>
          <polygon
            points="32,4 59,32 32,60 5,32"
            fill={fill}
            stroke={primary}
            strokeWidth="2.8"
            strokeLinejoin="round"
          />
          <polygon
            points="32,11 52,32 32,53 12,32"
            fill="none"
            stroke={accent}
            strokeWidth="1"
            strokeOpacity="0.45"
          />
        </>
      );
    case 'RING':
      return (
        <>
          <circle
            cx="32"
            cy="32"
            r="26"
            fill={fill}
            stroke={primary}
            strokeWidth="2.8"
          />
          <circle
            cx="32"
            cy="32"
            r="20.5"
            fill="none"
            stroke={accent}
            strokeWidth="1.1"
            strokeOpacity="0.5"
          />
        </>
      );
    case 'CHEVRON':
      return (
        <>
          <path
            d="M10 12 H54 V35 L32 58 L10 35 Z"
            fill={fill}
            stroke={primary}
            strokeWidth="2.8"
            strokeLinejoin="round"
          />
          <path
            d="M15 17 H49 V33 L32 51 L15 33 Z"
            fill="none"
            stroke={accent}
            strokeWidth="1"
            strokeOpacity="0.45"
          />
        </>
      );
    case 'OCTAGON':
      return (
        <>
          <polygon
            points="21,6 43,6 58,21 58,43 43,58 21,58 6,43 6,21"
            fill={fill}
            stroke={primary}
            strokeWidth="2.8"
            strokeLinejoin="round"
          />
          <polygon
            points="23,11 41,11 53,23 53,41 41,53 23,53 11,41 11,23"
            fill="none"
            stroke={accent}
            strokeWidth="1"
            strokeOpacity="0.45"
          />
        </>
      );
    case 'CREST':
      return (
        <>
          <path
            d="M12 11 Q32 4 52 11 L56 29 Q52 49 32 59 Q12 49 8 29 Z"
            fill={fill}
            stroke={primary}
            strokeWidth="2.8"
            strokeLinejoin="round"
          />
          <path
            d="M17 15.5 Q32 10.5 47 15.5 L50 29 Q46.5 44.5 32 52.5 Q17.5 44.5 14 29 Z"
            fill="none"
            stroke={accent}
            strokeWidth="1"
            strokeOpacity="0.45"
          />
        </>
      );
    case 'ORBIT':
      return (
        <>
          <circle
            cx="32"
            cy="32"
            r="22"
            fill={fill}
            stroke={primary}
            strokeWidth="2.4"
          />
          <ellipse
            cx="32"
            cy="32"
            rx="28"
            ry="11"
            transform="rotate(-24 32 32)"
            fill="none"
            stroke={accent}
            strokeWidth="2"
            strokeOpacity="0.82"
          />
          <circle cx="55.5" cy="21" r="2.6" fill={accent} />
        </>
      );
  }
}

function renderIcon(icon: EmblemIconId, accent: string): React.ReactNode {
  switch (icon) {
    case 'STAR':
      return (
        <polygon
          points="32,17 36,27 47,27 38,34 41,45 32,38.5 23,45 26,34 17,27 28,27"
          fill={accent}
        />
      );
    case 'COMPASS':
      return (
        <>
          <polygon points="32,16 36.5,27.5 48,32 36.5,36.5 32,48 27.5,36.5 16,32 27.5,27.5" fill={accent} />
          <circle cx="32" cy="32" r="3.4" fill="#0B1220" />
        </>
      );
    case 'ANCHOR':
      return (
        <g
          fill="none"
          stroke={accent}
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="32" cy="20" r="3.2" />
          <line x1="32" y1="23.5" x2="32" y2="45" />
          <line x1="24.5" y1="29.5" x2="39.5" y2="29.5" />
          <path d="M20 37 C20 43.5 25.5 46.5 32 46.5 C38.5 46.5 44 43.5 44 37" />
        </g>
      );
    case 'NOVA':
      return (
        <g stroke={accent} strokeLinecap="round">
          <line x1="32" y1="15" x2="32" y2="49" strokeWidth="2.4" />
          <line x1="15" y1="32" x2="49" y2="32" strokeWidth="2.4" />
          <line x1="20.5" y1="20.5" x2="43.5" y2="43.5" strokeWidth="1.9" />
          <line x1="43.5" y1="20.5" x2="20.5" y2="43.5" strokeWidth="1.9" />
          <circle cx="32" cy="32" r="5" fill={accent} />
        </g>
      );
    case 'WING':
      return (
        <path
          d="M16 25 L32 32 L48 25 L43 34 L32 44 L21 34 Z M32 19 L36 27 L32 30 L28 27 Z"
          fill={accent}
        />
      );
    case 'PICKAXE':
      return (
        <g
          fill="none"
          stroke={accent}
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M19 25 Q32 15 45 25" />
          <line x1="32" y1="21" x2="32" y2="46" />
          <line x1="24" y1="45" x2="40" y2="34" strokeOpacity="0.45" strokeWidth="1.6" />
        </g>
      );
    case 'CRATE':
      return (
        <g
          fill="none"
          stroke={accent}
          strokeWidth="2.4"
          strokeLinejoin="round"
        >
          <polygon points="32,17 45,24.5 45,39.5 32,47 19,39.5 19,24.5" fill={`${accent}22`} />
          <polyline points="19,24.5 32,32 45,24.5" />
          <line x1="32" y1="32" x2="32" y2="47" />
        </g>
      );
    case 'WRECK':
      return (
        <g fill={accent}>
          <polygon points="18,34 31,20 35,28 26,38" />
          <polygon points="30,39 39,24 47,29 36,44" fillOpacity="0.82" />
          <circle cx="43" cy="20" r="2.1" />
          <circle cx="21" cy="23" r="1.6" />
        </g>
      );
    case 'HEX_CORE':
      return (
        <g>
          <polygon
            points="32,18 44,25 44,39 32,46 20,39 20,25"
            fill="none"
            stroke={accent}
            strokeWidth="2.6"
          />
          <polygon points="32,24.5 38.5,28.2 38.5,35.8 32,39.5 25.5,35.8 25.5,28.2" fill={accent} />
        </g>
      );
    case 'ORBITAL':
      return (
        <g fill="none" stroke={accent} strokeWidth="2.2">
          <circle cx="32" cy="32" r="5.5" fill={accent} />
          <circle cx="32" cy="32" r="11.5" strokeOpacity="0.85" />
          <circle cx="43.5" cy="32" r="2.6" fill={accent} stroke="none" />
          <circle cx="24" cy="23.5" r="2" fill={accent} stroke="none" />
        </g>
      );
    case 'BEACON':
      return (
        <g fill="none" stroke={accent} strokeWidth="2.4" strokeLinecap="round">
          <polygon points="32,19 25,44 39,44" fill={`${accent}28`} strokeLinejoin="round" />
          <circle cx="32" cy="19" r="3" fill={accent} stroke="none" />
          <path d="M23 22 A11 11 0 0 1 25 14" strokeOpacity="0.8" />
          <path d="M41 22 A11 11 0 0 0 39 14" strokeOpacity="0.8" />
        </g>
      );
    case 'CROWN':
      return (
        <polygon
          points="17,40 19,23 26.5,30 32,19 37.5,30 45,23 47,40"
          fill={accent}
          stroke={accent}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      );
  }
}

/**
 * Reusable geometric SVG empire emblem combining an outer heraldic frame and center sigil.
 */
export const EmpireEmblemBadge: React.FC<EmpireEmblemBadgeProps> = ({
  heraldry,
  size = 'md',
  className = '',
  label,
}) => {
  const px = typeof size === 'number' ? size : SIZE_PX[size];
  return (
    <svg
      width={px}
      height={px}
      viewBox="0 0 64 64"
      className={`shrink-0 ${className}`}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {renderShape(
        heraldry.emblemShape,
        heraldry.primaryColor,
        heraldry.accentColor,
      )}
      {renderIcon(heraldry.emblemIcon, heraldry.accentColor)}
    </svg>
  );
};
