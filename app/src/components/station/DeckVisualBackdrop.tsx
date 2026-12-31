import React from 'react';
import { DECK_BACKDROP_IMAGES } from '../../assets/deckBackdrops';
import { StationDeckLevelId } from '../../types/universe';

export interface DeckVisualSignals {
  /** Whether the Refinery currently has active smelting/processing jobs. */
  refineryActive?: boolean;
  /** Whether the Observatory is currently recharging after a sweep. */
  observatoryRecharging?: boolean;
  /** Ratio (0..1) of routed reactor power pips in Power Core. */
  powerLoadRatio?: number;
  /** Number of recruited crew members in Crew Quarters. */
  crewCount?: number;
  /** Total crew berth capacity in Crew Quarters. */
  crewCapacity?: number;
  /** Whether any ship hull currently needs repair. */
  needsHullRepair?: boolean;
  /** Whether Shipyard drydock is actively constructing a hull. */
  shipyardBuilding?: boolean;
  /** Whether Command Bridge has completed contracts ready to claim. */
  bridgeContractsReady?: boolean;
  /** Whether Command Bridge has unresolved distress leads. */
  bridgeHasLeads?: boolean;
}

export interface DeckVisualBackdropProps {
  deckId: StationDeckLevelId;
  /** True when a construction or tier-upgrade job is currently active on this deck. */
  isUpgrading?: boolean;
  /** True when rendered on a locked/unconstructed blueprint card. */
  isBlueprint?: boolean;
  /** Optional player-customized deck accent hex color. */
  customDeckColor?: string;
  /** Live state signals that drive per-deck animated motifs. */
  signals?: DeckVisualSignals;
}

/**
 * Matching dark-slate architectural cutaway SVG for Subspace Observatory
 * (astrolabe dome, sweeping parabolic radar dish, starfield & telemetry consoles).
 */
const ObservatoryCutawaySvg: React.FC<{ recharging?: boolean }> = ({
  recharging,
}) => (
  <svg
    viewBox="0 0 800 260"
    preserveAspectRatio="xMaxYMid slice"
    className="w-full h-full"
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="obs-space" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#060c18" />
        <stop offset="55%" stopColor="#0e1430" />
        <stop offset="100%" stopColor="#1b1846" />
      </linearGradient>
      <linearGradient id="obs-beam" x1="0.5" y1="1" x2="0.5" y2="0">
        <stop offset="0%" stopColor="#818cf8" stopOpacity="0.48" />
        <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
      </linearGradient>
      <radialGradient id="obs-dome-glow" cx="65%" cy="45%" r="48%">
        <stop offset="0%" stopColor="#6366f1" stopOpacity="0.28" />
        <stop offset="100%" stopColor="#060c18" stopOpacity="0" />
      </radialGradient>
    </defs>

    {/* Base dark interior */}
    <rect width="800" height="260" fill="url(#obs-space)" />

    {/* Curved Astrodome Sky & Starfield (center-right) */}
    <path
      d="M 355 210 C 370 55, 515 24, 650 30 C 735 34, 785 88, 792 210 Z"
      fill="#050916"
      stroke="#334155"
      strokeWidth="3"
    />
    <path
      d="M 355 210 C 370 55, 515 24, 650 30 C 735 34, 785 88, 792 210 Z"
      fill="url(#obs-dome-glow)"
    />

    {/* Deep-space stars & nebula hints inside dome */}
    <g fill="#e0e7ff" opacity="0.75">
      <circle cx="430" cy="78" r="1.4" />
      <circle cx="485" cy="54" r="1.1" />
      <circle cx="545" cy="68" r="1.8" />
      <circle cx="615" cy="50" r="1.2" />
      <circle cx="695" cy="66" r="1.6" />
      <circle cx="745" cy="94" r="1.2" />
      <circle cx="465" cy="112" r="1" />
      <circle cx="725" cy="138" r="1.5" />
      <circle cx="640" cy="96" r="1.1" />
    </g>

    {/* Dome structural ribs */}
    <g stroke="#293548" strokeWidth="2.5" fill="none" opacity="0.85">
      <path d="M 455 210 Q 470 95 555 34" />
      <path d="M 575 210 Q 595 100 640 31" />
      <path d="M 690 210 Q 705 112 722 52" />
      <path d="M 372 132 Q 575 104 778 132" strokeWidth="1.5" opacity="0.55" />
    </g>

    {/* Left dark bulkhead corridor */}
    <rect x="0" y="24" width="340" height="212" fill="#0b1220" />
    <line x1="340" y1="24" x2="340" y2="236" stroke="#334155" strokeWidth="4" />

    {/* Sweeping Radar Dish & Scan Cone */}
    <g transform="translate(615, 165)">
      {/* Expanding subspace radar ping rings */}
      <circle
        cx="0"
        cy="-24"
        r="24"
        fill="none"
        stroke="#818cf8"
        strokeWidth="1.6"
        className="deck-radar-ping"
      />
      <circle
        cx="0"
        cy="-24"
        r="24"
        fill="none"
        stroke="#38bdf8"
        strokeWidth="1.2"
        className="deck-radar-ping"
        style={{ animationDelay: '1.4s' }}
      />

      {/* Pedestal mount */}
      <path
        d="M -28 45 L -16 8 L 16 8 L 28 45 Z"
        fill="#1e293b"
        stroke="#475569"
        strokeWidth="2"
      />
      <rect
        x="-34"
        y="38"
        width="68"
        height="10"
        rx="2"
        fill="#0f172a"
        stroke="#475569"
        strokeWidth="1.5"
      />

      {/* Articulated sweeping dish assembly */}
      <g
        className={recharging ? 'deck-radar-dish-fast' : 'deck-radar-dish'}
        style={{ transformOrigin: '0px 4px' }}
      >
        {/* Translucent sweeping scan cone */}
        <polygon points="0,-10 -58,-135 58,-135" fill="url(#obs-beam)" />
        {/* Parabolic dish reflector */}
        <path
          d="M -42 -16 Q 0 12 42 -16 L 34 -24 Q 0 -2 -34 -24 Z"
          fill="#334155"
          stroke="#94a3b8"
          strokeWidth="2"
        />
        {/* Feed horn tripod */}
        <line x1="-22" y1="-12" x2="0" y2="-40" stroke="#64748b" strokeWidth="1.8" />
        <line x1="22" y1="-12" x2="0" y2="-40" stroke="#64748b" strokeWidth="1.8" />
        <circle cx="0" cy="-42" r="4.5" fill="#818cf8" />
        <circle cx="0" cy="-42" r="2" fill="#e0e7ff" />
      </g>
    </g>

    {/* Observatory Telemetry Consoles */}
    <g transform="translate(388, 174)">
      <rect
        x="0"
        y="12"
        width="104"
        height="26"
        rx="3"
        fill="#162136"
        stroke="#334155"
        strokeWidth="1.8"
      />
      <rect x="8" y="2" width="38" height="14" rx="2" fill="#1e1b4b" stroke="#818cf8" strokeWidth="1.2" />
      <rect x="54" y="2" width="42" height="14" rx="2" fill="#0f2942" stroke="#38bdf8" strokeWidth="1.2" />
      <line x1="14" y1="9" x2="40" y2="9" stroke="#a5b4fc" strokeWidth="1.5" />
      <line x1="60" y1="9" x2="90" y2="9" stroke="#7dd3fc" strokeWidth="1.5" />
    </g>

    {/* Top & Bottom Structural Deck Trusses */}
    <g fill="#162032" stroke="#334155" strokeWidth="1.5">
      <rect x="0" y="0" width="800" height="24" />
      <rect x="0" y="236" width="800" height="24" />
    </g>
    <g stroke="#29384f" strokeWidth="1.5" opacity="0.9">
      {Array.from({ length: 16 }).map((_, i) => {
        const x = i * 50;
        return (
          <React.Fragment key={i}>
            <line x1={x} y1="2" x2={x + 25} y2="22" />
            <line x1={x + 25} y1="22" x2={x + 50} y2="2" />
            <line x1={x} y1="238" x2={x + 25} y2="258" />
            <line x1={x + 25} y1="258" x2={x + 50} y2="238" />
          </React.Fragment>
        );
      })}
    </g>
  </svg>
);

/**
 * Matching dark-slate architectural cutaway SVG for Shipyard Hangar
 * (drydock bay, overhead gantry cranes, docked vessel silhouette, amber work lights & airlock forcefield).
 */
const ShipyardCutawaySvg: React.FC<{ building?: boolean }> = ({ building }) => (
  <svg
    viewBox="0 0 800 260"
    preserveAspectRatio="xMaxYMid slice"
    className="w-full h-full"
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="shipyard-bay" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stopColor="#09101d" />
        <stop offset="60%" stopColor="#141926" />
        <stop offset="100%" stopColor="#1f1a14" />
      </linearGradient>
      <linearGradient id="shipyard-light" x1="0.5" y1="0" x2="0.5" y2="1">
        <stop offset="0%" stopColor="#fbbf24" stopOpacity="0.34" />
        <stop offset="100%" stopColor="#fbbf24" stopOpacity="0" />
      </linearGradient>
      <linearGradient id="shipyard-field" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stopColor="#38bdf8" stopOpacity="0" />
        <stop offset="70%" stopColor="#38bdf8" stopOpacity="0.22" />
        <stop offset="100%" stopColor="#7dd3fc" stopOpacity="0.48" />
      </linearGradient>
    </defs>

    <rect width="800" height="260" fill="url(#shipyard-bay)" />

    {/* Cavernous Hangar Interior Wall Panels */}
    <g stroke="#243044" strokeWidth="1.5" fill="#101827">
      <rect x="348" y="26" width="440" height="208" />
      <line x1="440" y1="26" x2="440" y2="234" />
      <line x1="560" y1="26" x2="560" y2="234" />
      <line x1="680" y1="26" x2="680" y2="234" />
    </g>

    {/* Overhead Amber Drydock Floodlight Cones */}
    <polygon points="465,36 410,220 520,220" fill="url(#shipyard-light)" />
    <polygon points="625,36 570,220 680,220" fill="url(#shipyard-light)" />

    {/* Hangar Airlock Forcefield on Far Right */}
    <rect x="752" y="28" width="46" height="204" fill="url(#shipyard-field)" />
    <line x1="762" y1="28" x2="762" y2="232" stroke="#38bdf8" strokeWidth="1.5" strokeDasharray="6 6" opacity="0.65" />

    {/* Overhead Gantry Rail & Sliding Crane */}
    <rect x="352" y="42" width="405" height="8" fill="#2b3648" stroke="#475569" strokeWidth="1.2" />
    <g className="deck-gantry-car">
      <rect x="470" y="38" width="38" height="16" rx="2" fill="#d97706" stroke="#fde68a" strokeWidth="1.2" />
      <line x1="489" y1="54" x2="489" y2="104" stroke="#94a3b8" strokeWidth="2.5" />
      <path d="M 478 104 L 489 114 L 500 104" fill="none" stroke="#fbbf24" strokeWidth="2.5" />
    </g>

    {/* Docked Starship Hull Silhouette on Drydock Cradles */}
    <g transform="translate(465, 134)">
      {/* Hull body */}
      <path
        d="M 10 34 L 58 14 L 165 10 L 222 26 L 245 38 L 220 52 L 155 58 L 52 54 Z"
        fill="#273449"
        stroke="#64748b"
        strokeWidth="2.2"
      />
      {/* Cockpit canopy */}
      <path d="M 162 16 L 204 24 L 194 34 L 158 30 Z" fill="#0ea5e9" opacity="0.55" />
      {/* Hull panel stripes */}
      <line x1="65" y1="20" x2="65" y2="52" stroke="#475569" strokeWidth="1.8" />
      <line x1="125" y1="15" x2="125" y2="55" stroke="#475569" strokeWidth="1.8" />
      <rect x="82" y="28" width="34" height="8" rx="1.5" fill="#f59e0b" opacity="0.7" />
      {/* Engine nacelles */}
      <rect x="2" y="24" width="22" height="22" rx="2" fill="#1e293b" stroke="#64748b" strokeWidth="1.6" />
      {/* Support keel cradles */}
      <rect x="64" y="54" width="14" height="46" fill="#334155" stroke="#475569" strokeWidth="1.5" />
      <rect x="162" y="56" width="14" height="44" fill="#334155" stroke="#475569" strokeWidth="1.5" />
    </g>

    {/* Drydock Welding Sparks when actively building */}
    {building && (
      <g>
        <g transform="translate(555, 148)" className="deck-weld-spark">
          <circle cx="0" cy="0" r="10" fill="#fde047" opacity="0.45" />
          <circle cx="0" cy="0" r="4" fill="#ffffff" />
          <line x1="-12" y1="-6" x2="12" y2="6" stroke="#fbbf24" strokeWidth="1.5" />
          <line x1="-8" y1="10" x2="8" y2="-10" stroke="#fef08a" strokeWidth="1.5" />
        </g>
        <g
          transform="translate(652, 162)"
          className="deck-weld-spark"
          style={{ animationDelay: '1.3s' }}
        >
          <circle cx="0" cy="0" r="9" fill="#38bdf8" opacity="0.4" />
          <circle cx="0" cy="0" r="3.5" fill="#ffffff" />
          <line x1="-10" y1="5" x2="10" y2="-5" stroke="#7dd3fc" strokeWidth="1.5" />
        </g>
      </g>
    )}

    {/* Left dark bulkhead corridor */}
    <rect x="0" y="24" width="344" height="212" fill="#0b1220" />
    <line x1="344" y1="24" x2="344" y2="236" stroke="#334155" strokeWidth="4" />

    {/* Top & Bottom Structural Deck Trusses */}
    <g fill="#162032" stroke="#334155" strokeWidth="1.5">
      <rect x="0" y="0" width="800" height="24" />
      <rect x="0" y="236" width="800" height="24" />
    </g>
    <g stroke="#29384f" strokeWidth="1.5" opacity="0.9">
      {Array.from({ length: 16 }).map((_, i) => {
        const x = i * 50;
        return (
          <React.Fragment key={i}>
            <line x1={x} y1="2" x2={x + 25} y2="22" />
            <line x1={x + 25} y1="22" x2={x + 50} y2="2" />
            <line x1={x} y1="238" x2={x + 25} y2="258" />
            <line x1={x + 25} y1="258" x2={x + 50} y2="238" />
          </React.Fragment>
        );
      })}
    </g>
  </svg>
);

/**
 * Per-deck live animated motif overlay layered on top of the cross-section artwork.
 * Kept subtle and positioned along the right visual bay so card text remains crystal clear.
 */
const DeckAnimatedMotif: React.FC<{
  deckId: StationDeckLevelId;
  signals: DeckVisualSignals;
}> = ({ deckId, signals }) => {
  switch (deckId) {
    case 'REFINERY': {
      const active = Boolean(signals.refineryActive);
      const barClass = active ? 'deck-molten-bar' : 'deck-molten-bar-idle';
      return (
        <div className="absolute inset-y-0 right-0 w-44 sm:w-56 overflow-hidden pointer-events-none">
          {/* Warm furnace heat wash when actively smelting */}
          <div
            className="absolute inset-0 transition-opacity duration-500"
            style={{
              opacity: active ? 0.52 : 0.18,
              background:
                'radial-gradient(ellipse at 78% 78%, rgba(251,146,60,0.55) 0%, rgba(234,88,12,0.18) 48%, transparent 78%)',
            }}
          />
          {/* Pulsing molten smelter bars */}
          <div className="absolute bottom-2.5 right-4 flex items-end gap-1.5">
            {[
              { h: 'h-6', delay: '0s' },
              { h: 'h-9', delay: '0.28s' },
              { h: 'h-7', delay: '0.55s' },
              { h: 'h-10', delay: '0.18s' },
              { h: 'h-5', delay: '0.72s' },
            ].map((bar, i) => (
              <span
                key={i}
                className={`w-1.5 ${bar.h} rounded-t-sm ${barClass}`}
                style={{
                  animationDelay: bar.delay,
                  background: active
                    ? 'linear-gradient(to top, #ea580c, #fb923c, #fef08a)'
                    : 'linear-gradient(to top, #7c2d12, #c2410c, #fb923c)',
                  boxShadow: active
                    ? '0 0 10px rgba(251, 146, 60, 0.85)'
                    : '0 0 4px rgba(234, 88, 12, 0.35)',
                }}
              />
            ))}
          </div>
          {/* Rising molten embers when actively processing */}
          {active && (
            <div className="absolute bottom-8 right-5 w-16 h-12">
              {[
                { left: '12%', delay: '0s' },
                { left: '38%', delay: '0.6s' },
                { left: '64%', delay: '1.1s' },
                { left: '84%', delay: '1.6s' },
              ].map((ember, i) => (
                <span
                  key={i}
                  className="deck-ember absolute bottom-0 w-1 h-1 rounded-full bg-amber-300 shadow-[0_0_6px_#fb923c]"
                  style={{ left: ember.left, animationDelay: ember.delay }}
                />
              ))}
            </div>
          )}
        </div>
      );
    }

    case 'POWER_CORE': {
      const load = Math.max(0, Math.min(1, signals.powerLoadRatio ?? 0.35));
      const highLoad = load >= 0.5;
      return (
        <div className="absolute inset-y-0 right-0 w-44 sm:w-56 overflow-hidden pointer-events-none">
          {/* Humming Plasma Torus Energy Halo */}
          <div
            className="absolute right-6 top-1/2 -translate-y-1/2 w-24 h-24 sm:w-28 sm:h-28"
            style={{ opacity: 0.55 + load * 0.4 }}
          >
            <svg viewBox="0 0 100 100" className="w-full h-full">
              <defs>
                <radialGradient id="torus-core" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#fef08a" stopOpacity="0.9" />
                  <stop offset="45%" stopColor="#38bdf8" stopOpacity="0.45" />
                  <stop offset="100%" stopColor="#facc15" stopOpacity="0" />
                </radialGradient>
              </defs>
              <circle
                cx="50"
                cy="50"
                r="26"
                fill="url(#torus-core)"
                className="deck-plasma-core"
              />
              <circle
                cx="50"
                cy="50"
                r="34"
                fill="none"
                stroke="#facc15"
                strokeWidth="1.6"
                strokeDasharray="16 10 6 10"
                opacity="0.75"
                className={
                  highLoad ? 'deck-plasma-ring-fast' : 'deck-plasma-ring'
                }
              />
              <circle
                cx="50"
                cy="50"
                r="23"
                fill="none"
                stroke="#38bdf8"
                strokeWidth="1.5"
                strokeDasharray="10 8"
                opacity="0.8"
                className={
                  highLoad ? 'deck-plasma-ring-fast' : 'deck-plasma-ring'
                }
                style={{ animationDirection: 'reverse' }}
              />
            </svg>
          </div>
        </div>
      );
    }

    case 'CREW_QUARTERS': {
      const capacity = Math.max(3, Math.min(8, signals.crewCapacity ?? 3));
      const occupied = Math.max(0, Math.min(capacity, signals.crewCount ?? 0));
      const windowCount = Math.min(8, Math.max(4, capacity));
      return (
        <div className="absolute inset-y-0 right-0 w-44 sm:w-56 overflow-hidden pointer-events-none">
          {/* Warm habitat glow */}
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(ellipse at 82% 55%, rgba(192,132,252,0.22) 0%, rgba(251,191,36,0.12) 45%, transparent 75%)',
            }}
          />
          {/* Lit Viewport Windows Strip */}
          <div className="absolute bottom-3 right-4 flex items-center gap-1.5 px-2 py-1 rounded-md bg-slate-950/65 border border-purple-400/25 backdrop-blur-[1px]">
            {Array.from({ length: windowCount }).map((_, idx) => {
              const isLit = idx < occupied || (occupied === 0 && idx < 2);
              return (
                <span
                  key={idx}
                  className={`w-2.5 h-3 rounded-[2px] border transition-colors ${
                    isLit
                      ? 'deck-window-lit border-amber-200/70 bg-gradient-to-b from-amber-200 via-amber-300/90 to-purple-300/80 shadow-[0_0_8px_rgba(251,191,36,0.7)]'
                      : 'border-slate-700/80 bg-slate-900/90 opacity-55'
                  }`}
                  style={
                    isLit ? { animationDelay: `${idx * 0.55}s` } : undefined
                  }
                />
              );
            })}
          </div>
        </div>
      );
    }

    case 'BRIDGE': {
      const ready = Boolean(signals.bridgeContractsReady);
      const hasLeads = Boolean(signals.bridgeHasLeads);
      return (
        <div className="absolute inset-y-0 right-0 w-44 sm:w-56 overflow-hidden pointer-events-none">
          {/* Holographic tactical table sweep */}
          <div className="absolute right-8 top-1/2 -translate-y-1/2 w-24 h-12 overflow-hidden opacity-60">
            <div
              className="deck-scan-beam h-full w-6"
              style={{
                background:
                  'linear-gradient(90deg, transparent, rgba(56,189,248,0.55), transparent)',
              }}
            />
          </div>
          {/* Live Bridge Status Beacons */}
          <div className="absolute bottom-3 right-4 flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-sky-400 shadow-[0_0_8px_#38bdf8] animate-pulse" />
            {ready && (
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399] animate-pulse" />
            )}
            {hasLeads && (
              <span className="w-1.5 h-1.5 rounded-full bg-purple-400 shadow-[0_0_8px_#c084fc] animate-pulse" />
            )}
          </div>
        </div>
      );
    }

    case 'STORAGE': {
      return (
        <div className="absolute inset-y-0 right-0 w-44 sm:w-56 overflow-hidden pointer-events-none">
          {/* Overhead automated cargo crane indicator */}
          <div className="absolute top-3 right-6 w-20 h-1 rounded-full bg-slate-800/80">
            <span className="deck-gantry-car block w-3.5 h-1.5 -mt-[1px] rounded-sm bg-teal-300 shadow-[0_0_8px_rgba(45,212,191,0.85)]" />
          </div>
        </div>
      );
    }

    case 'REPAIR_UPGRADE': {
      const damaged = Boolean(signals.needsHullRepair);
      return (
        <div className="absolute inset-y-0 right-0 w-44 sm:w-56 overflow-hidden pointer-events-none">
          {/* Diagnostic gantry scan beam */}
          <div className="absolute right-6 top-1/2 -translate-y-1/2 w-24 h-16 overflow-hidden opacity-65">
            <div
              className="deck-scan-beam h-full w-5"
              style={{
                background: damaged
                  ? 'linear-gradient(90deg, transparent, rgba(251,113,133,0.6), transparent)'
                  : 'linear-gradient(90deg, transparent, rgba(52,211,153,0.5), transparent)',
              }}
            />
          </div>
          {/* Welding arc spark */}
          <span
            className="deck-weld-spark absolute right-14 top-1/2 w-2.5 h-2.5 rounded-full"
            style={{
              backgroundColor: damaged ? '#fda4af' : '#6ee7b7',
              boxShadow: damaged
                ? '0 0 12px 3px rgba(244,63,94,0.8)'
                : '0 0 12px 3px rgba(52,211,153,0.8)',
            }}
          />
        </div>
      );
    }

    // Observatory & Shipyard animate directly inside their SVG cutaways
    default:
      return null;
  }
};

export const DeckVisualBackdrop: React.FC<DeckVisualBackdropProps> = ({
  deckId,
  isUpgrading = false,
  isBlueprint = false,
  customDeckColor,
  signals = {},
}) => {
  const imageSrc = DECK_BACKDROP_IMAGES[deckId];

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]"
    >
      {/* Layer 1: Nano Banana Cross-Section Artwork or Matching Architectural Cutaway SVG */}
      <div
        className={`absolute inset-0 transition-opacity duration-300 ${
          isBlueprint
            ? 'opacity-25 saturate-0 brightness-75'
            : 'opacity-60 group-hover:opacity-75'
        }`}
      >
        {imageSrc ? (
          <img
            src={imageSrc}
            alt=""
            loading="lazy"
            decoding="async"
            className="w-full h-full object-cover object-right select-none"
          />
        ) : deckId === 'OBSERVATORY' ? (
          <ObservatoryCutawaySvg recharging={signals.observatoryRecharging} />
        ) : deckId === 'DEFENCE' ? (
          <svg
            viewBox="0 0 800 260"
            preserveAspectRatio="xMaxYMid slice"
            className="w-full h-full"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="defence-bg" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#12090d" />
                <stop offset="55%" stopColor="#261119" />
                <stop offset="100%" stopColor="#3b1623" />
              </linearGradient>
              <radialGradient id="defence-glow" cx="72%" cy="48%" r="48%">
                <stop offset="0%" stopColor="#fb7185" stopOpacity="0.32" />
                <stop offset="100%" stopColor="#fb7185" stopOpacity="0" />
              </radialGradient>
            </defs>
            <rect width="800" height="260" fill="url(#defence-bg)" />
            <rect width="800" height="260" fill="url(#defence-glow)" />
            <g stroke="#fb7185" strokeOpacity="0.22" fill="none" strokeWidth="1.5">
              <circle cx="580" cy="130" r="52" />
              <circle cx="580" cy="130" r="96" strokeDasharray="6 8" />
              <line x1="460" y1="130" x2="700" y2="130" />
              <line x1="580" y1="15" x2="580" y2="245" />
            </g>
            <g fill="#fb7185" fillOpacity="0.55">
              <polygon points="580,104 602,130 580,156 558,130" />
              <circle cx="676" cy="130" r="6" />
              <circle cx="532" cy="48" r="5" />
            </g>
          </svg>
        ) : deckId === 'HYDROPONICS' ? (
          <svg
            viewBox="0 0 800 260"
            preserveAspectRatio="xMaxYMid slice"
            className="w-full h-full"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="hydro-bg" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#05110e" />
                <stop offset="55%" stopColor="#09241c" />
                <stop offset="100%" stopColor="#0f3a2a" />
              </linearGradient>
              <radialGradient id="hydro-lamp" cx="68%" cy="22%" r="55%">
                <stop offset="0%" stopColor="#34d399" stopOpacity="0.34" />
                <stop offset="55%" stopColor="#10b981" stopOpacity="0.12" />
                <stop offset="100%" stopColor="#05110e" stopOpacity="0" />
              </radialGradient>
            </defs>
            <rect width="800" height="260" fill="url(#hydro-bg)" />
            <path
              d="M 365 215 C 385 52, 520 22, 655 28 C 742 32, 788 86, 794 215 Z"
              fill="#061712"
              stroke="#1e4d3b"
              strokeWidth="3"
            />
            <path
              d="M 365 215 C 385 52, 520 22, 655 28 C 742 32, 788 86, 794 215 Z"
              fill="url(#hydro-lamp)"
            />
            <g stroke="#1b4332" strokeWidth="2" fill="none" opacity="0.8">
              <path d="M 465 215 Q 485 95 560 32" />
              <path d="M 590 215 Q 608 100 652 29" />
              <path d="M 705 215 Q 720 112 736 52" />
            </g>
            <rect x="0" y="24" width="350" height="212" fill="#091512" />
            <line x1="350" y1="24" x2="350" y2="236" stroke="#1e4d3b" strokeWidth="4" />
            {/* Terraced Hydroponics Grow Trays */}
            <g fill="#0f2920" stroke="#34d399" strokeOpacity="0.45" strokeWidth="1.5">
              <rect x="410" y="182" width="160" height="22" rx="4" />
              <rect x="595" y="182" width="160" height="22" rx="4" />
              <rect x="455" y="142" width="255" height="18" rx="4" />
            </g>
            {/* Glowing Flora Silhouettes */}
            <g fill="#34d399" opacity="0.72">
              <ellipse cx="445" cy="176" rx="14" ry="8" />
              <ellipse cx="490" cy="174" rx="18" ry="10" />
              <ellipse cx="535" cy="176" rx="14" ry="8" />
              <ellipse cx="635" cy="175" rx="16" ry="9" />
              <ellipse cx="685" cy="173" rx="20" ry="11" />
              <ellipse cx="730" cy="176" rx="13" ry="8" />
            </g>
            <g fill="#facc15" opacity="0.75">
              <circle cx="520" cy="134" r="5" />
              <circle cx="585" cy="132" r="6.5" />
              <circle cx="650" cy="134" r="5" />
            </g>
            <line x1="0" y1="236" x2="800" y2="236" stroke="#1e3a30" strokeWidth="3" />
          </svg>
        ) : (
          <ShipyardCutawaySvg building={signals.shipyardBuilding} />
        )}
      </div>

      {/* Blueprint cyan wash + subtle engineering grid for unconstructed decks */}
      {isBlueprint && (
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(120deg, rgba(8,18,36,0.72) 0%, rgba(14,48,84,0.34) 100%)',
          }}
        />
      )}

      {/* Layer 2: Readability Scrim (dark left for crisp text, clear right for cross-section) */}
      <div
        className="absolute inset-0"
        style={{
          background: isBlueprint
            ? 'linear-gradient(90deg, rgba(5,10,20,0.92) 0%, rgba(5,10,20,0.82) 50%, rgba(5,10,20,0.52) 100%)'
            : 'linear-gradient(90deg, rgba(6,12,24,0.88) 0%, rgba(6,12,24,0.68) 32%, rgba(6,12,24,0.28) 68%, rgba(6,12,24,0.12) 100%)',
        }}
      />

      {/* Optional subtle custom deck paint ambient tint */}
      {customDeckColor && !isBlueprint && (
        <div
          className="absolute inset-0 opacity-20"
          style={{
            background: `linear-gradient(110deg, ${customDeckColor}55 0%, transparent 52%)`,
          }}
        />
      )}

      {/* Layer 3: Live State-Reactive Animated Motifs (operational decks only) */}
      {!isBlueprint && <DeckAnimatedMotif deckId={deckId} signals={signals} />}

      {/* Layer 4: Animated Yellow-Black Construction Scaffolding Stripes when upgrading/constructing */}
      {isUpgrading && (
        <>
          <div className="deck-scaffolding-wash absolute inset-0" />
          <div className="deck-scaffolding-stripes absolute top-0 inset-x-0 h-1.5 shadow-[0_1px_6px_rgba(250,204,21,0.35)]" />
          <div className="deck-scaffolding-stripes absolute bottom-0 inset-x-0 h-1.5 shadow-[0_-1px_6px_rgba(250,204,21,0.35)]" />
        </>
      )}
    </div>
  );
};
