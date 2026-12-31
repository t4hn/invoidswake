import React, { useEffect, useState } from 'react';
import { ShipHullType, ShipLiveryId } from '../../types/universe';
import {
  getShipSprite,
  preloadShipSprite,
} from '../../assets/shipSprites';
import {
  DEFAULT_SHIP_LIVERY_ID,
  getShipLiverySpec,
} from '../../simulation/liveries';

/**
 * High-detail painted top-down ship hull preview (with live livery tinting) framed
 * over a crisp astrometric reticle, falling back to procedural vector geometry while loading.
 */
export const ShipHullPreviewSvg: React.FC<{
  hullType: ShipHullType;
  accentColor: string;
  secondaryAccent: string;
  liveryId?: ShipLiveryId;
  size?: 'lg' | 'sm';
}> = ({
  hullType,
  accentColor,
  secondaryAccent,
  liveryId = DEFAULT_SHIP_LIVERY_ID,
  size = 'sm',
}) => {
  const [spriteUrl, setSpriteUrl] = useState<string | null>(
    () => getShipSprite(hullType, liveryId)?.dataUrl ?? null,
  );

  useEffect(() => {
    const syncSprite = getShipSprite(hullType, liveryId);
    if (syncSprite?.dataUrl) {
      setSpriteUrl(syncSprite.dataUrl);
      return;
    }
    let active = true;
    void preloadShipSprite(hullType, liveryId).then((processed) => {
      if (active && processed?.dataUrl) {
        setSpriteUrl(processed.dataUrl);
      }
    });
    return () => {
      active = false;
    };
  }, [hullType, liveryId]);

  const livery = getShipLiverySpec(liveryId);
  const effectiveAccent = livery.trimColor ?? accentColor;

  const boxClass =
    size === 'lg'
      ? 'w-24 h-24 sm:w-28 sm:h-28'
      : 'w-16 h-16 sm:w-[72px] sm:h-[72px]';

  const isHeavyCruiser = hullType === 'HEAVY_CRUISER';

  if (spriteUrl) {
    return (
      <div
        className={`${boxClass} relative shrink-0 rounded-xl border bg-ui-inset flex items-center justify-center overflow-hidden ${
          isHeavyCruiser
            ? 'border-emerald-500/40 shadow-[inset_0_0_22px_rgba(34,197,94,0.14)]'
            : 'border-slate-700/85'
        }`}
        style={
          !isHeavyCruiser
            ? {
                boxShadow: `inset 0 0 18px ${effectiveAccent}1F`,
              }
            : undefined
        }
        aria-hidden="true"
      >
        <svg
          viewBox="-30 -30 60 60"
          className="absolute inset-0 w-full h-full pointer-events-none"
        >
          <line
            x1="-26"
            y1="0"
            x2="26"
            y2="0"
            stroke={isHeavyCruiser ? 'rgba(74,222,128,0.16)' : `${effectiveAccent}24`}
            strokeWidth="0.7"
          />
          <line
            x1="0"
            y1="-26"
            x2="0"
            y2="26"
            stroke={isHeavyCruiser ? 'rgba(74,222,128,0.16)' : `${effectiveAccent}24`}
            strokeWidth="0.7"
          />
          <circle
            cx="0"
            cy="0"
            r="22"
            fill="none"
            stroke={isHeavyCruiser ? 'rgba(34,197,94,0.22)' : `${effectiveAccent}30`}
            strokeWidth="0.75"
            strokeDasharray="2 3"
          />
        </svg>

        <img
          src={spriteUrl}
          alt=""
          className="relative z-10 max-h-[86%] max-w-[86%] w-auto h-auto object-contain select-none pointer-events-none"
          style={{
            filter: `drop-shadow(0 0 8px ${effectiveAccent}40)`,
          }}
        />
      </div>
    );
  }

  if (isHeavyCruiser) {
    return (
      <div
        className={`${boxClass} relative shrink-0 rounded-xl border border-emerald-500/40 bg-ui-inset flex items-center justify-center overflow-hidden shadow-[inset_0_0_22px_rgba(34,197,94,0.14)]`}
        aria-hidden="true"
      >
        <svg
          viewBox="-34 -34 68 68"
          className="relative z-10 w-full h-full"
        >
          <g transform="rotate(-90)">
            <polygon
              points="28,0 14,-6 6,-9 13,-14 1,-18 -14,-17 -24,-11 -20,-7 -25,-4 -28,0 -25,4 -20,7 -24,11 -14,17 1,18 13,14 6,9 14,6"
              fill="#1E242B"
              stroke="#22C55E"
              strokeWidth="1.2"
            />
            <polygon
              points="19,0 14,-2.2 10,0 14,2.2"
              fill="#4ADE80"
            />
          </g>
        </svg>
      </div>
    );
  }

  return (
    <div
      className={`${boxClass} shrink-0 rounded-xl border border-slate-800/90 bg-ui-inset flex items-center justify-center overflow-hidden`}
      aria-hidden="true"
    >
      <svg viewBox="-30 -30 60 60" className="w-full h-full">
        <line
          x1="-26"
          y1="0"
          x2="26"
          y2="0"
          stroke="rgba(148,163,184,0.12)"
          strokeWidth="0.7"
        />
        <line
          x1="0"
          y1="-26"
          x2="0"
          y2="26"
          stroke="rgba(148,163,184,0.12)"
          strokeWidth="0.7"
        />
        <circle
          cx="0"
          cy="0"
          r="21"
          fill="none"
          stroke="rgba(148,163,184,0.14)"
          strokeWidth="0.7"
          strokeDasharray="2 3"
        />

        <g transform="rotate(-90)">
          {hullType === 'VANGUARD_DART' && (
            <>
              <polygon
                points="-13,-8.2 -22,-6.2 -13,-4.2"
                fill="rgba(34,211,238,0.45)"
              />
              <polygon
                points="-13,4.2 -22,6.2 -13,8.2"
                fill="rgba(34,211,238,0.45)"
              />
              <polygon
                points="23,0 6.5,-5.2 12,-14.5 3.6,-16 -9.5,-9.8 -12.8,-8.2 -12.8,-3.2 -8,0 -12.8,3.2 -12.8,8.2 -9.5,9.8 3.6,16 12,14.5 6.5,5.2"
                fill="#E2E8F0"
                stroke="#0F172A"
                strokeWidth="1.1"
              />
              <polygon
                points="23,0 6.5,5.2 12,14.5 3.6,16 -9.5,9.8 -12.8,8.2 -12.8,3.2 -8,0"
                fill="#94A3B8"
              />
              <polyline
                points="5,-14.2 10.4,-13.2 4,-6.8"
                fill="none"
                stroke={accentColor}
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <polyline
                points="5,14.2 10.4,13.2 4,6.8"
                fill="none"
                stroke={accentColor}
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <rect x="-13" y="-7.6" width="3.4" height="3.5" fill="#334155" />
              <rect x="-13" y="4.1" width="3.4" height="3.5" fill="#334155" />
              <polygon
                points="14,0 3.8,-2.5 -2.2,0 3.8,2.5"
                fill="#06B6D4"
              />
            </>
          )}

          {hullType === 'HELIOS_SURVEYOR' && (
            <>
              <polygon
                points="-14.5,-10 -22.5,-7.5 -14.5,-5"
                fill="rgba(56,189,248,0.4)"
              />
              <polygon
                points="-14.5,5 -22.5,7.5 -14.5,10"
                fill="rgba(56,189,248,0.4)"
              />
              <polygon
                points="22,0 7.5,-5.6 0,-10.8 4.2,-12.8 -13.6,-12.8 -14.6,-4.8 -7.5,-4.2 -9.8,0 -7.5,4.2 -14.6,4.8 -13.6,12.8 4.2,12.8 0,10.8 7.5,5.6"
                fill="#E2E8F0"
                stroke="#0F172A"
                strokeWidth="1.1"
              />
              <polygon
                points="22,0 7.5,5.6 0,10.8 4.2,12.8 -13.6,12.8 -14.6,4.8 -7.5,4.2 -9.8,0"
                fill="#94A3B8"
              />
              <rect x="-14.6" y="-9.8" width="3.8" height="5" fill="#334155" />
              <rect x="-14.6" y="4.8" width="3.8" height="5" fill="#334155" />
              <line
                x1="1.4"
                y1="-10.5"
                x2="-8.8"
                y2="-10.5"
                stroke={accentColor}
                strokeWidth="1.5"
              />
              <line
                x1="1.4"
                y1="10.5"
                x2="-8.8"
                y2="10.5"
                stroke={accentColor}
                strokeWidth="1.5"
              />
              <circle
                cx="-2.4"
                cy="0"
                r="3.7"
                fill="#1E293B"
                stroke={secondaryAccent}
                strokeWidth="1.25"
              />
              <circle cx="-2.4" cy="0" r="1.25" fill="#FCD34D" />
              <polygon
                points="13.2,0 6,-3.2 3,0 6,3.2"
                fill="#0EA5E9"
              />
            </>
          )}

          {hullType === 'ATLAS_FREIGHTER' && (
            <>
              <polygon
                points="-19,-14.8 -24,-12.8 -19,-10.8"
                fill="rgba(249,115,22,0.42)"
              />
              <polygon
                points="-19.5,-7.2 -25.5,-4.8 -19.5,-2.4"
                fill="rgba(250,204,21,0.48)"
              />
              <polygon
                points="-19.5,2.4 -25.5,4.8 -19.5,7.2"
                fill="rgba(250,204,21,0.48)"
              />
              <polygon
                points="-19,10.8 -24,12.8 -19,14.8"
                fill="rgba(249,115,22,0.42)"
              />
              <polygon
                points="22.5,-4.8 22.5,-11.8 17,-15.5 10,-15.5 7.8,-17.8 -13.5,-17.8 -18,-15 -19,-9.5 -19.2,-7.8 -19.2,7.8 -19,9.5 -18,15 -13.5,17.8 7.8,17.8 10,15.5 17,15.5 22.5,11.8 22.5,4.8 17.6,4 17.6,-4"
                fill="#E2E8F0"
                stroke="#0F172A"
                strokeWidth="1.15"
              />
              <polygon
                points="17.6,0 17.6,4 22.5,4.8 22.5,11.8 17,15.5 10,15.5 7.8,17.8 -13.5,17.8 -18,15 -19,9.5 -19.2,7.8 -19.2,0"
                fill="#94A3B8"
              />
              <rect x="-13.5" y="-12.2" width="22.5" height="24.4" fill="#334155" />
              {/* 6 Modular Cargo Pods */}
              <rect x="-11.8" y="-10.8" width="5.8" height="9" fill="#CBD5E1" />
              <rect x="-4.5" y="-10.8" width="5.8" height="9" fill="#CBD5E1" />
              <rect x="2.8" y="-10.8" width="5.8" height="9" fill="#CBD5E1" />
              <rect x="-11.8" y="1.8" width="5.8" height="9" fill="#94A3B8" />
              <rect x="-4.5" y="1.8" width="5.8" height="9" fill="#94A3B8" />
              <rect x="2.8" y="1.8" width="5.8" height="9" fill="#94A3B8" />
              <rect x="-11.2" y="-9.9" width="4.6" height="2" fill={accentColor} />
              <rect x="-3.9" y="-9.9" width="4.6" height="2" fill={accentColor} />
              <rect x="3.4" y="-9.9" width="4.6" height="2" fill={accentColor} />
              <rect x="-11.2" y="7.9" width="4.6" height="2" fill={accentColor} />
              <rect x="-3.9" y="7.9" width="4.6" height="2" fill={accentColor} />
              <rect x="3.4" y="7.9" width="4.6" height="2" fill={accentColor} />
              <line
                x1="6"
                y1="-15.8"
                x2="-11.5"
                y2="-15.8"
                stroke={secondaryAccent}
                strokeWidth="1.6"
                strokeLinecap="round"
              />
              <line
                x1="6"
                y1="15.8"
                x2="-11.5"
                y2="15.8"
                stroke={secondaryAccent}
                strokeWidth="1.6"
                strokeLinecap="round"
              />
              <rect x="9.8" y="-4.8" width="7.6" height="9.6" fill="#1E293B" />
              <polygon
                points="16.8,-3.3 14,-4 12.8,-2.8 12.8,2.8 14,4 16.8,3.3"
                fill="#0EA5E9"
              />
              <circle cx="20.6" cy="-10.2" r="1.4" fill={secondaryAccent} />
              <circle cx="20.6" cy="10.2" r="1.4" fill={secondaryAccent} />
            </>
          )}

          {hullType === 'MERIDIAN_CORVETTE' && (
            <>
              <polygon
                points="24,-5 14,-8 0,-8 -6,-12 -14,-12 -18,-7 -24,-7 -24,7 -18,7 -14,12 -6,12 0,8 14,8 24,5 19,2 19,-2"
                fill="#E2E8F0"
                stroke="#0F172A"
                strokeWidth="1.1"
              />
              <rect x="-8" y="-4" width="8" height="8" fill={accentColor} />
            </>
          )}

          {hullType === 'TITAN_HAULER' && (
            <>
              <polygon
                points="26,-5 26,-9 18,-11 -16,-11 -20,-8 -26,-9 -26,9 -20,8 -16,11 18,11 26,9 26,5 19,3 19,-3"
                fill="#CBD5E1"
                stroke="#0F172A"
                strokeWidth="1.15"
              />
              <rect x="-12" y="-7" width="26" height="14" fill="#334155" />
              <rect x="-10" y="-5" width="22" height="3" fill={accentColor} />
              <rect x="-10" y="2" width="22" height="3" fill={accentColor} />
            </>
          )}

          {hullType === 'AEGIS_CARTOGRAPHER' && (
            <>
              <polygon
                points="-16.5,-13.5 -22.5,-11.2 -16.5,-8.9"
                fill="rgba(251,191,36,0.38)"
              />
              <polygon
                points="-17.5,-3.6 -25.5,0 -17.5,3.6"
                fill="rgba(56,189,248,0.44)"
              />
              <polygon
                points="-16.5,8.9 -22.5,11.2 -16.5,13.5"
                fill="rgba(251,191,36,0.38)"
              />
              <polygon
                points="21.5,0 14,-6 16.8,-8.8 9.2,-10.8 3.8,-21 -6,-21 -8.4,-13.5 -15.4,-14.8 -16.4,-8 -14.4,-5.1 -17.2,-4.1 -17.2,4.1 -14.4,5.1 -16.4,8 -15.4,14.8 -8.4,13.5 -6,21 3.8,21 9.2,10.8 16.8,8.8 14,6"
                fill="#E2E8F0"
                stroke="#0F172A"
                strokeWidth="1.1"
              />
              <polygon
                points="21.5,0 14,6 16.8,8.8 9.2,10.8 3.8,21 -6,21 -8.4,13.5 -15.4,14.8 -16.4,8 -14.4,5.1 -17.2,4.1 -17.2,0"
                fill="#94A3B8"
              />
              <line
                x1="2.2"
                y1="-17.6"
                x2="-5.4"
                y2="-17.6"
                stroke={accentColor}
                strokeWidth="1.8"
                strokeLinecap="round"
              />
              <line
                x1="2.2"
                y1="17.6"
                x2="-5.4"
                y2="17.6"
                stroke={accentColor}
                strokeWidth="1.8"
                strokeLinecap="round"
              />
              <circle
                cx="-3.5"
                cy="0"
                r="4.2"
                fill="#1E293B"
                stroke={secondaryAccent}
                strokeWidth="1.35"
              />
              <circle cx="-3.5" cy="0" r="1.4" fill="#6EE7B7" />
              <polygon
                points="14.2,0 6.5,-3.6 3.2,0 6.5,3.6"
                fill="#38BDF8"
              />
            </>
          )}
        </g>
      </svg>
    </div>
  );
};
