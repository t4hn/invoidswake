import React from 'react';
import { Eye, Sparkles } from 'lucide-react';
import {
  StasisSpecimenMetadata,
  TerrariumMoodStatus,
} from '../../types/universe';

export interface HabitatViewportProps {
  specimen: StasisSpecimenMetadata;
  slotIndex: number;
  mood: TerrariumMoodStatus;
  satiation: number;
  environmentStability: number;
  isPrime: boolean;
  compact?: boolean;
  onInspect?: () => void;
}

type SilhouetteFamily =
  | 'LEVIATHAN'
  | 'MANTA'
  | 'JELLY'
  | 'NAUTILUS'
  | 'SWARMER';

function resolveSilhouetteFamily(speciesId: string): SilhouetteFamily {
  switch (speciesId) {
    case 'VOID_LEVIATHAN':
    case 'ABYSSAL_HYDRA':
      return 'LEVIATHAN';
    case 'CORONA_MANTA':
    case 'PRISM_STRIDER':
    case 'SOLAR_DRIFTER':
    case 'SOLAR_BEHEMOTH':
      return 'MANTA';
    case 'AETHER_JELLY':
    case 'SPORE_MEDUSA':
      return 'JELLY';
    case 'GLACIAL_NAUTILUS':
      return 'NAUTILUS';
    default:
      return 'SWARMER';
  }
}

export const HabitatViewport: React.FC<HabitatViewportProps> = ({
  specimen,
  slotIndex,
  mood,
  satiation,
  environmentStability,
  isPrime,
  compact = true,
  onInspect,
}) => {
  const family = resolveSilhouetteFamily(specimen.speciesId);
  const lowSatiation = satiation < 45;
  const fieldDrift = environmentStability < 45;
  const isThriving = mood === 'THRIVING';
  const accent = specimen.accentColor || '#2DD4BF';
  const primary = accent;

  const moodBadgeClass =
    mood === 'THRIVING'
      ? 'border-emerald-400/55 bg-emerald-950/75 text-emerald-200'
      : mood === 'STABLE'
        ? 'border-sky-400/50 bg-sky-950/75 text-sky-200'
        : 'border-amber-400/50 bg-amber-950/75 text-amber-200';

  return (
    <div
      className={`relative w-full ${
        compact ? 'h-28' : 'h-40'
      } rounded-xl border overflow-hidden select-none bg-[#040914] transition-colors ${
        isPrime
          ? 'border-amber-400/60'
          : fieldDrift
            ? 'border-amber-500/55'
            : isThriving
              ? 'border-teal-400/45'
              : 'border-slate-700/80'
      }`}
      style={{
        boxShadow: isPrime
          ? `inset 0 0 36px ${accent}38, 0 0 18px rgba(251,191,36,0.14)`
          : isThriving
            ? `inset 0 0 32px ${accent}2E`
            : `inset 0 0 22px ${primary}1A`,
      }}
    >
      <style>{`
        @keyframes ivwBioFloat {
          0%, 100% { transform: translateY(0px) rotate(-1.5deg); }
          50% { transform: translateY(-5px) rotate(1.5deg); }
        }
        @keyframes ivwBioParticle {
          0% { transform: translateY(10px) scale(0.8); opacity: 0; }
          35% { opacity: 0.85; }
          100% { transform: translateY(-28px) scale(1.15); opacity: 0; }
        }
        @media (prefers-reduced-motion: reduce) {
          .ivw-bio-anim { animation: none !important; }
        }
      `}</style>

      {/* Subtle habitat depth backdrop & containment grid */}
      <div
        className="absolute inset-0 opacity-65"
        style={{
          background: `radial-gradient(circle at 50% 56%, ${accent}2B 0%, ${primary}14 45%, rgba(4,9,20,0.96) 85%)`,
        }}
      />
      <div
        className="absolute inset-0 opacity-20"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(148,163,184,0.18) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.18) 1px, transparent 1px)',
          backgroundSize: '20px 20px',
        }}
      />

      {/* Ambient containment spores / bubbles */}
      {[
        { left: '16%', top: '70%', size: 4, delay: '0s', dur: '4.2s' },
        { left: '32%', top: '78%', size: 3, delay: '1.1s', dur: '5.1s' },
        { left: '62%', top: '74%', size: 4.5, delay: '0.6s', dur: '4.6s' },
        { left: '78%', top: '68%', size: 3, delay: '1.9s', dur: '5.4s' },
        { left: '48%', top: '82%', size: 3.5, delay: '2.4s', dur: '4.8s' },
      ].map((p, idx) => (
        <span
          key={idx}
          aria-hidden="true"
          className="ivw-bio-anim absolute rounded-full pointer-events-none"
          style={{
            left: p.left,
            top: p.top,
            width: `${p.size}px`,
            height: `${p.size}px`,
            backgroundColor: isPrime && idx % 2 === 0 ? '#FBBF24' : accent,
            boxShadow: `0 0 8px ${accent}`,
            animation: `ivwBioParticle ${p.dur} ease-in-out ${p.delay} infinite`,
          }}
        />
      ))}

      {/* Field-drift subtle scanline tint */}
      {fieldDrift && (
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-amber-500/8 animate-pulse pointer-events-none"
        />
      )}

      {/* Animated Stylized Species Silhouette */}
      <div
        className="ivw-bio-anim absolute inset-0 flex items-center justify-center pointer-events-none"
        style={{
          animation: `ivwBioFloat ${
            mood === 'DORMANT' ? '5.4s' : '3.6s'
          } ease-in-out infinite`,
        }}
      >
        <SpeciesSilhouetteSvg
          family={family}
          primary={primary}
          accent={accent}
          isPrime={isPrime}
          compact={compact}
          filterId={`bio-glow-${slotIndex}-${compact ? 'c' : 'f'}`}
        />
      </div>

      {/* Top Overlay: Bay tag, Prime badge, Mood status */}
      <div className="absolute top-2 left-2 right-2 flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1 min-w-0">
          <span className="px-1.5 py-0.5 rounded bg-slate-950/80 border border-slate-700/80 font-mono text-[9px] text-slate-300 uppercase tracking-wider">
            Bay {String(slotIndex + 1).padStart(2, '0')}
          </span>
          {isPrime && (
            <span className="px-1.5 py-0.5 rounded bg-amber-950/85 border border-amber-400/60 font-mono text-[9px] font-semibold text-amber-200 inline-flex items-center gap-0.5">
              <Sparkles className="w-2.5 h-2.5 text-amber-300" />
              PRIME +25%
            </span>
          )}
        </div>

        <span
          className={`px-1.5 py-0.5 rounded border font-mono text-[9px] uppercase tracking-wider shrink-0 inline-flex items-center gap-1 ${moodBadgeClass}`}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              mood === 'THRIVING'
                ? 'bg-emerald-300 animate-pulse'
                : mood === 'STABLE'
                  ? 'bg-sky-300'
                  : 'bg-amber-300'
            }`}
          />
          {mood}
        </span>
      </div>

      {/* Bottom Overlay: Diegetic status cues + Inspector button */}
      <div className="absolute bottom-1.5 left-2 right-2 flex items-end justify-between gap-1.5">
        <div className="flex flex-wrap items-center gap-1">
          {lowSatiation && (
            <span className="px-1.5 py-0.5 rounded bg-amber-950/90 border border-amber-400/60 font-mono text-[8.5px] text-amber-200 animate-pulse">
              LOW SATIATION
            </span>
          )}
          {fieldDrift && (
            <span className="px-1.5 py-0.5 rounded bg-rose-950/90 border border-rose-400/55 font-mono text-[8.5px] text-rose-200 animate-pulse">
              FIELD DRIFT
            </span>
          )}
          {!lowSatiation && !fieldDrift && isThriving && (
            <span className="px-1.5 py-0.5 rounded bg-slate-950/75 border border-teal-400/35 font-mono text-[8.5px] text-teal-200/90">
              CONTAINMENT NOMINAL
            </span>
          )}
        </div>

        {onInspect && (
          <button
            type="button"
            onClick={onInspect}
            title="Open Specimen Inspector"
            className="h-6 px-2 rounded-md border border-slate-600/80 bg-slate-950/85 hover:border-cyan-400/65 hover:text-cyan-100 text-slate-200 font-mono text-[9.5px] inline-flex items-center gap-1 cursor-pointer transition-colors shrink-0"
          >
            <Eye className="w-3 h-3" />
            Inspect
          </button>
        )}
      </div>
    </div>
  );
};

const SpeciesSilhouetteSvg: React.FC<{
  family: SilhouetteFamily;
  primary: string;
  accent: string;
  isPrime: boolean;
  compact: boolean;
  filterId: string;
}> = ({ family, primary, accent, isPrime, compact, filterId }) => {
  const sizeClass = compact ? 'w-36 h-20' : 'w-52 h-28';

  return (
    <svg
      viewBox="0 0 180 96"
      className={sizeClass}
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <filter id={filterId} x="-25%" y="-25%" width="150%" height="150%">
          <feGaussianBlur stdDeviation="2.6" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {isPrime && (
        <ellipse
          cx="90"
          cy="48"
          rx="62"
          ry="30"
          stroke="#FBBF24"
          strokeOpacity="0.28"
          strokeWidth="1.2"
          strokeDasharray="4 4"
        />
      )}

      {family === 'LEVIATHAN' && (
        <g filter={`url(#${filterId})`}>
          <path
            d="M22 54 C42 26, 68 70, 96 42 C116 24, 138 34, 156 46 C140 58, 118 64, 96 56 C70 80, 44 48, 22 54 Z"
            fill={primary}
            fillOpacity="0.88"
            stroke={accent}
            strokeWidth="2"
          />
          <path
            d="M52 44 L60 28 L70 46 M86 42 L96 24 L106 41 M118 37 L128 24 L136 39"
            stroke={accent}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="141" cy="45" r="3" fill="#FFFFFF" />
          <circle cx="141" cy="45" r="5" fill={accent} fillOpacity="0.45" />
        </g>
      )}

      {family === 'MANTA' && (
        <g filter={`url(#${filterId})`}>
          <path
            d="M90 18 C114 32, 146 34, 162 48 C134 54, 114 58, 96 68 L90 88 L84 68 C66 58, 46 54, 18 48 C34 34, 66 32, 90 18 Z"
            fill={primary}
            fillOpacity="0.86"
            stroke={accent}
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path
            d="M42 46 C62 42, 78 44, 90 54 C102 44, 118 42, 138 46"
            stroke={accent}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <circle cx="84" cy="36" r="2.2" fill="#FFFFFF" />
          <circle cx="96" cy="36" r="2.2" fill="#FFFFFF" />
        </g>
      )}

      {family === 'JELLY' && (
        <g filter={`url(#${filterId})`}>
          <path
            d="M56 46 C56 22, 124 22, 124 46 C112 52, 68 52, 56 46 Z"
            fill={primary}
            fillOpacity="0.82"
            stroke={accent}
            strokeWidth="2"
          />
          <ellipse
            cx="90"
            cy="37"
            rx="18"
            ry="8"
            fill={accent}
            fillOpacity="0.42"
          />
          <path
            d="M68 49 C64 62, 74 70, 68 84 M82 51 C79 65, 86 74, 83 88 M98 51 C101 65, 94 74, 97 88 M112 49 C116 62, 106 70, 112 84"
            stroke={accent}
            strokeWidth="2"
            strokeLinecap="round"
          />
        </g>
      )}

      {family === 'NAUTILUS' && (
        <g filter={`url(#${filterId})`}>
          <circle
            cx="84"
            cy="46"
            r="24"
            fill={primary}
            fillOpacity="0.84"
            stroke={accent}
            strokeWidth="2.2"
          />
          <path
            d="M84 46 m-4 0 a 4 4 0 1 0 8 0 a 9 9 0 1 0 -18 0 a 15 15 0 1 0 30 0"
            stroke={accent}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <path
            d="M107 40 L132 34 M108 47 L136 48 M106 54 L130 61"
            stroke={accent}
            strokeWidth="2"
            strokeLinecap="round"
          />
          <circle cx="101" cy="43" r="2.5" fill="#FFFFFF" />
        </g>
      )}

      {family === 'SWARMER' && (
        <g filter={`url(#${filterId})`}>
          {[
            { x: 90, y: 46, s: 1.15 },
            { x: 56, y: 36, s: 0.78 },
            { x: 124, y: 38, s: 0.78 },
            { x: 64, y: 62, s: 0.72 },
            { x: 118, y: 60, s: 0.72 },
          ].map((b, i) => (
            <g
              key={i}
              transform={`translate(${b.x} ${b.y}) scale(${b.s})`}
            >
              <polygon
                points="14,0 -6,-8 -2,0 -6,8"
                fill={i === 0 ? primary : accent}
                fillOpacity={i === 0 ? 0.92 : 0.75}
                stroke={accent}
                strokeWidth="1.5"
              />
              <circle cx="5" cy="0" r="1.8" fill="#FFFFFF" />
            </g>
          ))}
        </g>
      )}
    </svg>
  );
};
