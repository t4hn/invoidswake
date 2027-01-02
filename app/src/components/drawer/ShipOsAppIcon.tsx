import React from 'react';
import starChartIconSrc from '../../assets/app-icons/star-chart.webp';
import systemMapIconSrc from '../../assets/app-icons/system-map.webp';
import telemetryIconSrc from '../../assets/app-icons/telemetry.webp';

export type ShipOsAppId =
  | 'SHIP_STATUS'
  | 'STAR_CHART'
  | 'SYSTEM_MAP'
  | 'TELEMETRY'
  | 'OPTIONS'
  | 'SCANNER'
  | 'LOGBOOK'
  | 'CARGO'
  | 'COMMS'
  | 'COMMANDER'
  | 'ADMIN';

const WEBP_APP_ICONS: Partial<Record<ShipOsAppId, string>> = {
  STAR_CHART: starChartIconSrc,
  SYSTEM_MAP: systemMapIconSrc,
  TELEMETRY: telemetryIconSrc,
};

export interface ShipOsAppIconProps {
  appId: ShipOsAppId;
  className?: string;
}

const OptionsEmblemSvg: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 128 128" className={className} aria-hidden="true">
    <defs>
      <radialGradient id="os-opt-bg" cx="50%" cy="50%" r="48%">
        <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.22" />
        <stop offset="100%" stopColor="#07101E" stopOpacity="0" />
      </radialGradient>
      <linearGradient id="os-opt-metal" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#94A3B8" />
        <stop offset="48%" stopColor="#475569" />
        <stop offset="100%" stopColor="#1E293B" />
      </linearGradient>
      <linearGradient id="os-opt-plate" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#1E293B" />
        <stop offset="100%" stopColor="#0B1424" />
      </linearGradient>
      <filter id="os-opt-glow" x="-30%" y="-30%" width="160%" height="160%">
        <feGaussianBlur stdDeviation="2.4" result="blur" />
        <feMerge>
          <feMergeNode in="blur" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
    </defs>
    <rect width="128" height="128" fill="#07101E" />
    <circle cx="64" cy="64" r="56" fill="url(#os-opt-bg)" />

    {/* Brushed titanium chamfered console housing */}
    <path
      d="M32 28 H96 L104 36 V92 L96 100 H32 L24 92 V36 Z"
      fill="url(#os-opt-plate)"
      stroke="url(#os-opt-metal)"
      strokeWidth="3.5"
    />
    <path
      d="M35 33 H93 L99 39 V89 L93 95 H35 L29 89 V39 Z"
      fill="none"
      stroke="#64748B"
      strokeOpacity="0.35"
      strokeWidth="1.2"
    />

    {/* Recessed slider tracks */}
    <rect x="37" y="44" width="54" height="5" rx="2.5" fill="#09111F" stroke="#334155" strokeWidth="1" />
    <rect x="37" y="61.5" width="54" height="5" rx="2.5" fill="#09111F" stroke="#334155" strokeWidth="1" />
    <rect x="37" y="79" width="54" height="5" rx="2.5" fill="#09111F" stroke="#334155" strokeWidth="1" />

    {/* Active luminous fills */}
    <g filter="url(#os-opt-glow)">
      <rect x="38" y="45" width="32" height="3" rx="1.5" fill="#38BDF8" />
      <rect x="38" y="62.5" width="16" height="3" rx="1.5" fill="#38BDF8" />
      <rect x="38" y="80" width="40" height="3" rx="1.5" fill="#38BDF8" />
    </g>

    {/* Metallic slider knobs with glowing cores */}
    {[
      { cx: 71, cy: 46.5 },
      { cx: 54, cy: 64 },
      { cx: 78, cy: 81.5 },
    ].map((k, idx) => (
      <g key={idx}>
        <circle
          cx={k.cx}
          cy={k.cy}
          r="7.5"
          fill="url(#os-opt-metal)"
          stroke="#CBD5E1"
          strokeWidth="1.4"
        />
        <circle
          cx={k.cx}
          cy={k.cy}
          r="3.2"
          fill="#E0F2FE"
          filter="url(#os-opt-glow)"
        />
      </g>
    ))}
  </svg>
);

const ScannerEmblemSvg: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 128 128" className={className} aria-hidden="true">
    <defs>
      <radialGradient id="os-scan-bg" cx="50%" cy="50%" r="48%">
        <stop offset="0%" stopColor="#22D3EE" stopOpacity="0.24" />
        <stop offset="100%" stopColor="#07101E" stopOpacity="0" />
      </radialGradient>
      <linearGradient id="os-scan-metal" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#94A3B8" />
        <stop offset="50%" stopColor="#475569" />
        <stop offset="100%" stopColor="#1E293B" />
      </linearGradient>
      <linearGradient id="os-scan-sweep" x1="0.5" y1="0.5" x2="1" y2="0">
        <stop offset="0%" stopColor="#22D3EE" stopOpacity="0.55" />
        <stop offset="100%" stopColor="#22D3EE" stopOpacity="0.04" />
      </linearGradient>
      <filter id="os-scan-glow" x="-30%" y="-30%" width="160%" height="160%">
        <feGaussianBlur stdDeviation="2.3" result="blur" />
        <feMerge>
          <feMergeNode in="blur" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
    </defs>
    <rect width="128" height="128" fill="#07101E" />
    <circle cx="64" cy="64" r="56" fill="url(#os-scan-bg)" />

    {/* Outer brushed titanium sensor bezel */}
    <circle
      cx="64"
      cy="64"
      r="41"
      fill="#081525"
      stroke="url(#os-scan-metal)"
      strokeWidth="5"
    />
    {/* Notched outer lugs */}
    <path
      d="M58 19 H70 M58 109 H70 M19 58 V70 M109 58 V70"
      stroke="#94A3B8"
      strokeWidth="3.2"
      strokeLinecap="round"
    />

    {/* Concentric range rings & crosshairs */}
    <circle cx="64" cy="64" r="30" fill="none" stroke="#22D3EE" strokeOpacity="0.32" strokeWidth="1.2" />
    <circle cx="64" cy="64" r="18" fill="none" stroke="#22D3EE" strokeOpacity="0.4" strokeWidth="1.2" />
    <path
      d="M28 64 H100 M64 28 V100"
      stroke="#22D3EE"
      strokeOpacity="0.22"
      strokeWidth="1"
    />

    {/* Radar sweep cone */}
    <path d="M64 64 L64 27 A37 37 0 0 1 95 45 Z" fill="url(#os-scan-sweep)" />
    <line
      x1="64"
      y1="64"
      x2="95"
      y2="45"
      stroke="#67E8F9"
      strokeWidth="2.2"
      strokeLinecap="round"
      filter="url(#os-scan-glow)"
    />

    {/* Center emitter & detected blips */}
    <g filter="url(#os-scan-glow)">
      <circle cx="64" cy="64" r="4" fill="#CFFAFE" />
      <circle cx="77" cy="46" r="3.4" fill="#67E8F9" />
      <circle cx="46" cy="52" r="2.6" fill="#22D3EE" />
      <circle cx="74" cy="80" r="2.8" fill="#22D3EE" />
    </g>
  </svg>
);

const LogbookEmblemSvg: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 128 128" className={className} aria-hidden="true">
    <defs>
      <radialGradient id="os-log-bg" cx="50%" cy="50%" r="48%">
        <stop offset="0%" stopColor="#FBBF24" stopOpacity="0.22" />
        <stop offset="100%" stopColor="#07101E" stopOpacity="0" />
      </radialGradient>
      <linearGradient id="os-log-metal" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#94A3B8" />
        <stop offset="50%" stopColor="#475569" />
        <stop offset="100%" stopColor="#1E293B" />
      </linearGradient>
      <linearGradient id="os-log-cover" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#263244" />
        <stop offset="100%" stopColor="#0F172A" />
      </linearGradient>
      <filter id="os-log-glow" x="-30%" y="-30%" width="160%" height="160%">
        <feGaussianBlur stdDeviation="2.4" result="blur" />
        <feMerge>
          <feMergeNode in="blur" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
    </defs>
    <rect width="128" height="128" fill="#07101E" />
    <circle cx="64" cy="64" r="56" fill="url(#os-log-bg)" />

    {/* Armored sci-fi codex / field guide */}
    <rect
      x="30"
      y="23"
      width="68"
      height="82"
      rx="8"
      fill="url(#os-log-cover)"
      stroke="url(#os-log-metal)"
      strokeWidth="3.5"
    />
    {/* Metallic spine */}
    <path
      d="M42 24 V104"
      stroke="#64748B"
      strokeWidth="2.4"
      strokeOpacity="0.7"
    />
    <rect x="33" y="34" width="6" height="10" rx="1.5" fill="#94A3B8" />
    <rect x="33" y="84" width="6" height="10" rx="1.5" fill="#94A3B8" />

    {/* Glowing amber star-compass emblem on cover */}
    <g filter="url(#os-log-glow)">
      <circle
        cx="69"
        cy="58"
        r="15"
        fill="none"
        stroke="#F59E0B"
        strokeOpacity="0.75"
        strokeWidth="1.8"
      />
      <path
        d="M69 40 L73 54 L87 58 L73 62 L69 76 L65 62 L51 58 L65 54 Z"
        fill="#FDE68A"
        stroke="#F59E0B"
        strokeWidth="1.2"
      />
      {/* Data lines below emblem */}
      <line x1="53" y1="84" x2="85" y2="84" stroke="#FBBF24" strokeWidth="2.4" strokeLinecap="round" />
      <line x1="57" y1="91" x2="81" y2="91" stroke="#F59E0B" strokeOpacity="0.7" strokeWidth="2" strokeLinecap="round" />
    </g>
  </svg>
);

const CargoEmblemSvg: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 128 128" className={className} aria-hidden="true">
    <defs>
      <radialGradient id="os-cargo-bg" cx="50%" cy="50%" r="48%">
        <stop offset="0%" stopColor="#FB923C" stopOpacity="0.22" />
        <stop offset="100%" stopColor="#07101E" stopOpacity="0" />
      </radialGradient>
      <linearGradient id="os-cargo-top" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#64748B" />
        <stop offset="100%" stopColor="#334155" />
      </linearGradient>
      <linearGradient id="os-cargo-left" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#334155" />
        <stop offset="100%" stopColor="#1E293B" />
      </linearGradient>
      <linearGradient id="os-cargo-right" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#1E293B" />
        <stop offset="100%" stopColor="#0F172A" />
      </linearGradient>
      <filter id="os-cargo-glow" x="-30%" y="-30%" width="160%" height="160%">
        <feGaussianBlur stdDeviation="2.2" result="blur" />
        <feMerge>
          <feMergeNode in="blur" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
    </defs>
    <rect width="128" height="128" fill="#07101E" />
    <circle cx="64" cy="64" r="56" fill="url(#os-cargo-bg)" />

    {/* Isometric armored cargo container */}
    <polygon
      points="64,24 100,44 64,64 28,44"
      fill="url(#os-cargo-top)"
      stroke="#94A3B8"
      strokeWidth="2.2"
      strokeLinejoin="round"
    />
    <polygon
      points="28,44 64,64 64,104 28,84"
      fill="url(#os-cargo-left)"
      stroke="#64748B"
      strokeWidth="2.2"
      strokeLinejoin="round"
    />
    <polygon
      points="100,44 64,64 64,104 100,84"
      fill="url(#os-cargo-right)"
      stroke="#475569"
      strokeWidth="2.2"
      strokeLinejoin="round"
    />

    {/* Armored reinforcement ribs */}
    <path
      d="M46,34 L82,54 M46,54 L82,34"
      stroke="#1E293B"
      strokeWidth="2.5"
      strokeLinecap="round"
    />

    {/* Luminous orange lock bars & manifest pips */}
    <g filter="url(#os-cargo-glow)">
      <line x1="36" y1="60" x2="56" y2="71" stroke="#FB923C" strokeWidth="3.2" strokeLinecap="round" />
      <line x1="36" y1="72" x2="56" y2="83" stroke="#F97316" strokeWidth="2.6" strokeLinecap="round" />
      <line x1="72" y1="71" x2="92" y2="60" stroke="#FDBA74" strokeWidth="3.2" strokeLinecap="round" />
      <line x1="72" y1="83" x2="92" y2="72" stroke="#FB923C" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="64" cy="44" r="4" fill="#FED7AA" />
    </g>
  </svg>
);

const CommsEmblemSvg: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 128 128" className={className} aria-hidden="true">
    <defs>
      <radialGradient id="os-comms-bg" cx="50%" cy="50%" r="48%">
        <stop offset="0%" stopColor="#C084FC" stopOpacity="0.24" />
        <stop offset="100%" stopColor="#07101E" stopOpacity="0" />
      </radialGradient>
      <linearGradient id="os-comms-metal" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#CBD5E1" />
        <stop offset="50%" stopColor="#475569" />
        <stop offset="100%" stopColor="#1E293B" />
      </linearGradient>
      <filter id="os-comms-glow" x="-30%" y="-30%" width="160%" height="160%">
        <feGaussianBlur stdDeviation="2.4" result="blur" />
        <feMerge>
          <feMergeNode in="blur" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
    </defs>
    <rect width="128" height="128" fill="#07101E" />
    <circle cx="64" cy="64" r="56" fill="url(#os-comms-bg)" />

    {/* Subspace wave arcs */}
    <g filter="url(#os-comms-glow)" fill="none" strokeLinecap="round">
      <path d="M44 37 A28 28 0 0 0 44 75" stroke="#A855F7" strokeWidth="2.8" strokeOpacity="0.65" />
      <path d="M84 37 A28 28 0 0 1 84 75" stroke="#A855F7" strokeWidth="2.8" strokeOpacity="0.65" />
      <path d="M34 29 A41 41 0 0 0 34 83" stroke="#C084FC" strokeWidth="2.4" strokeOpacity="0.45" />
      <path d="M94 29 A41 41 0 0 1 94 83" stroke="#C084FC" strokeWidth="2.4" strokeOpacity="0.45" />
      <path d="M53 45 A15 15 0 0 0 53 67" stroke="#E9D5FF" strokeWidth="3" />
      <path d="M75 45 A15 15 0 0 1 75 67" stroke="#E9D5FF" strokeWidth="3" />
    </g>

    {/* Armored relay tower & base */}
    <path
      d="M64 56 L51 98 H77 Z"
      fill="url(#os-comms-metal)"
      stroke="#94A3B8"
      strokeWidth="2"
      strokeLinejoin="round"
    />
    <rect
      x="44"
      y="96"
      width="40"
      height="7"
      rx="3"
      fill="#334155"
      stroke="#94A3B8"
      strokeWidth="1.6"
    />
    {/* Luminous transmitter beacon */}
    <circle
      cx="64"
      cy="56"
      r="6.5"
      fill="#F3E8FF"
      stroke="#C084FC"
      strokeWidth="2"
      filter="url(#os-comms-glow)"
    />
  </svg>
);

const CommanderEmblemSvg: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 128 128" className={className} aria-hidden="true">
    <defs>
      <radialGradient id="os-cmd-bg" cx="50%" cy="50%" r="48%">
        <stop offset="0%" stopColor="#34D399" stopOpacity="0.24" />
        <stop offset="100%" stopColor="#07101E" stopOpacity="0" />
      </radialGradient>
      <linearGradient id="os-cmd-metal" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#CBD5E1" />
        <stop offset="50%" stopColor="#475569" />
        <stop offset="100%" stopColor="#1E293B" />
      </linearGradient>
      <linearGradient id="os-cmd-shield" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#1E293B" />
        <stop offset="100%" stopColor="#091322" />
      </linearGradient>
      <filter id="os-cmd-glow" x="-30%" y="-30%" width="160%" height="160%">
        <feGaussianBlur stdDeviation="2.4" result="blur" />
        <feMerge>
          <feMergeNode in="blur" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
    </defs>
    <rect width="128" height="128" fill="#07101E" />
    <circle cx="64" cy="64" r="56" fill="url(#os-cmd-bg)" />

    {/* Armored hexagonal command crest */}
    <polygon
      points="64,20 98,38 98,78 64,106 30,78 30,38"
      fill="url(#os-cmd-shield)"
      stroke="url(#os-cmd-metal)"
      strokeWidth="3.5"
      strokeLinejoin="round"
    />
    <polygon
      points="64,27 91,42 91,74 64,97 37,74 37,42"
      fill="none"
      stroke="#34D399"
      strokeOpacity="0.32"
      strokeWidth="1.3"
      strokeLinejoin="round"
    />

    {/* Glowing ascending command chevrons & apex star */}
    <g filter="url(#os-cmd-glow)">
      <path
        d="M64 34 L67 41 L74 41.8 L68.8 46.5 L70.2 53.5 L64 49.8 L57.8 53.5 L59.2 46.5 L54 41.8 L61 41 Z"
        fill="#A7F3D0"
        stroke="#34D399"
        strokeWidth="1"
        strokeLinejoin="round"
      />
      <path
        d="M46 69 L64 58 L82 69"
        fill="none"
        stroke="#6EE7B7"
        strokeWidth="3.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M49 81 L64 71 L79 81"
        fill="none"
        stroke="#34D399"
        strokeOpacity="0.82"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </g>
  </svg>
);

const AdminEmblemSvg: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 128 128" className={className} aria-hidden="true">
    <defs>
      <radialGradient id="os-admin-bg" cx="50%" cy="50%" r="48%">
        <stop offset="0%" stopColor="#10B981" stopOpacity="0.22" />
        <stop offset="100%" stopColor="#07101E" stopOpacity="0" />
      </radialGradient>
      <linearGradient id="os-admin-metal" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#94A3B8" />
        <stop offset="50%" stopColor="#475569" />
        <stop offset="100%" stopColor="#1E293B" />
      </linearGradient>
      <linearGradient id="os-admin-screen" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#0E1C28" />
        <stop offset="100%" stopColor="#07111A" />
      </linearGradient>
      <filter id="os-admin-glow" x="-30%" y="-30%" width="160%" height="160%">
        <feGaussianBlur stdDeviation="2.2" result="blur" />
        <feMerge>
          <feMergeNode in="blur" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
    </defs>
    <rect width="128" height="128" fill="#07101E" />
    <circle cx="64" cy="64" r="56" fill="url(#os-admin-bg)" />

    {/* Armored terminal chassis */}
    <rect
      x="22"
      y="28"
      width="84"
      height="72"
      rx="10"
      fill="url(#os-admin-screen)"
      stroke="url(#os-admin-metal)"
      strokeWidth="3.5"
    />
    {/* Header bar */}
    <path
      d="M24 44 H104"
      stroke="#334155"
      strokeWidth="2"
    />
    <circle cx="34" cy="36" r="2.6" fill="#34D399" />
    <circle cx="43" cy="36" r="2.6" fill="#FBBF24" opacity="0.8" />
    <circle cx="52" cy="36" r="2.6" fill="#64748B" />

    {/* Prompt chevron & cursor */}
    <g filter="url(#os-admin-glow)">
      <path
        d="M36 58 L50 69 L36 80"
        fill="none"
        stroke="#6EE7B7"
        strokeWidth="4.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect x="57" y="76" width="20" height="4.5" rx="2.2" fill="#34D399" />
    </g>
    <rect x="57" y="59" width="32" height="3.2" rx="1.6" fill="#10B981" opacity="0.45" />
  </svg>
);

const ShipStatusEmblemSvg: React.FC<{ className?: string }> = ({
  className,
}) => (
  <svg viewBox="0 0 128 128" className={className} aria-hidden="true">
    <defs>
      <radialGradient id="os-ship-bg" cx="50%" cy="48%" r="48%">
        <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.26" />
        <stop offset="100%" stopColor="#07101E" stopOpacity="0" />
      </radialGradient>
      <linearGradient id="os-ship-hull" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#E2E8F0" />
        <stop offset="50%" stopColor="#64748B" />
        <stop offset="100%" stopColor="#1E293B" />
      </linearGradient>
      <filter id="os-ship-glow" x="-30%" y="-30%" width="160%" height="160%">
        <feGaussianBlur stdDeviation="2.6" result="blur" />
        <feMerge>
          <feMergeNode in="blur" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
    </defs>
    <rect width="128" height="128" fill="#07101E" />
    <circle cx="64" cy="64" r="56" fill="url(#os-ship-bg)" />

    {/* Outer HUD status ring */}
    <circle
      cx="64"
      cy="64"
      r="42"
      fill="none"
      stroke="#38BDF8"
      strokeOpacity="0.22"
      strokeWidth="2"
      strokeDasharray="6 6"
    />

    {/* Stylized top-down starship silhouette */}
    <path
      d="M64 24 L76 52 L96 74 L92 84 L74 76 L70 92 L64 86 L58 92 L54 76 L36 84 L32 74 L52 52 Z"
      fill="url(#os-ship-hull)"
      stroke="#94A3B8"
      strokeWidth="2"
      strokeLinejoin="round"
    />

    {/* Cockpit canopy & engine thruster glow */}
    <g filter="url(#os-ship-glow)">
      <ellipse cx="64" cy="52" rx="4.5" ry="9" fill="#38BDF8" />
      <rect x="57" y="92" width="14" height="5" rx="2.5" fill="#22D3EE" />
    </g>
  </svg>
);

export const ShipOsAppIcon: React.FC<ShipOsAppIconProps> = ({
  appId,
  className = 'w-full h-full object-cover',
}) => {
  const webpSrc = WEBP_APP_ICONS[appId];
  if (webpSrc) {
    return (
      <img
        src={webpSrc}
        alt=""
        aria-hidden="true"
        decoding="async"
        draggable={false}
        className={className}
      />
    );
  }

  switch (appId) {
    case 'SHIP_STATUS':
      return <ShipStatusEmblemSvg className={className} />;
    case 'OPTIONS':
      return <OptionsEmblemSvg className={className} />;
    case 'SCANNER':
      return <ScannerEmblemSvg className={className} />;
    case 'LOGBOOK':
      return <LogbookEmblemSvg className={className} />;
    case 'CARGO':
      return <CargoEmblemSvg className={className} />;
    case 'COMMS':
      return <CommsEmblemSvg className={className} />;
    case 'COMMANDER':
      return <CommanderEmblemSvg className={className} />;
    case 'ADMIN':
      return <AdminEmblemSvg className={className} />;
  }
};
