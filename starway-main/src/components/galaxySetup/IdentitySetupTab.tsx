import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Dices } from 'lucide-react';
import type {
  EmblemIconId,
  EmblemShapeId,
  PlayerIdentity,
  PlayerIdentityColorSwatch,
  PlayerOriginId,
  PlayerPolityType,
  ShipLiveryId,
} from '../../types/universe';
import {
  COMMANDER_CALLSIGN_MAX_LENGTH,
  COMMANDER_NAME_MAX_LENGTH,
  deriveShortCode,
  EMBLEM_ICONS,
  EMBLEM_SHAPES,
  EMPIRE_COLOR_SWATCHES,
  EMPIRE_NAME_MAX_LENGTH,
  FLAGSHIP_NAME_MAX_LENGTH,
  getPlayerOriginMeta,
  HOME_STATION_NAME_MAX_LENGTH,
  MOTTO_MAX_LENGTH,
  POLITY_TYPE_CATALOG,
  randomizeCommander,
  randomizeEmpireName,
  randomizeFlagshipName,
  randomizeHeraldry,
  randomizeHomeStationName,
  randomizeMotto,
  SHORT_CODE_MAX_LENGTH,
} from '../../simulation/identity';
import {
  getShipLiverySpec,
  getStarterShipLiveryIds,
} from '../../simulation/liveries';
import { getOriginLoadoutSpec } from '../../simulation/origins';
import { getShipSpec } from '../../simulation/ships';
import { EmpireEmblemBadge } from './EmpireEmblemBadge';
import { EmpirePreviewBanner } from './EmpirePreviewBanner';
import { OriginPicker } from './OriginPicker';

export interface IdentitySetupTabProps {
  identity: PlayerIdentity;
  seed: string;
  onChange: (next: PlayerIdentity) => void;
  onRandomizeAll: () => void;
  nextEntropy: () => number;
}

const STARTER_LIVERIES = getStarterShipLiveryIds().map((id) =>
  getShipLiverySpec(id),
);

export const IdentitySetupTab: React.FC<IdentitySetupTabProps> = ({
  identity,
  seed,
  onChange,
  onRandomizeAll,
  nextEntropy,
}) => {
  const [shortCodeTouched, setShortCodeTouched] = useState(false);
  const [showOptionalNames, setShowOptionalNames] = useState(
    Boolean(identity.homeStationName || identity.flagshipName),
  );
  const originLoadout = getOriginLoadoutSpec(identity.originId);
  const originHullSpec = getShipSpec(originLoadout.startingHull);

  const patchIdentity = (patch: Partial<PlayerIdentity>) => {
    onChange({
      ...identity,
      ...patch,
    });
  };

  const patchHeraldry = (patch: Partial<PlayerIdentity['heraldry']>) => {
    onChange({
      ...identity,
      heraldry: {
        ...identity.heraldry,
        ...patch,
      },
    });
  };

  const handleSelectOrigin = (originId: PlayerOriginId) => {
    const meta = getPlayerOriginMeta(originId);
    patchIdentity({
      originId,
      polityType: meta.defaultPolityType,
      starterLiveryId: meta.suggestedLiveryId,
    });
  };

  const handleEmpireNameChange = (value: string) => {
    patchIdentity({
      empireName: value,
      ...(shortCodeTouched ? {} : { shortCode: deriveShortCode(value) }),
    });
  };

  const handleRollEmpireName = () => {
    const rolled = randomizeEmpireName(nextEntropy(), identity.polityType);
    setShortCodeTouched(false);
    patchIdentity({
      empireName: rolled.empireName,
      shortCode: rolled.shortCode,
    });
  };

  const handleRollCommander = () => {
    const rolled = randomizeCommander(nextEntropy());
    patchIdentity({
      commanderName: rolled.commanderName,
      commanderCallsign: rolled.commanderCallsign,
    });
  };

  const handleRollMotto = () => {
    patchIdentity({
      motto: randomizeMotto(nextEntropy(), identity.originId),
    });
  };

  const handleRollHeraldry = () => {
    patchHeraldry(randomizeHeraldry(nextEntropy()));
  };

  const handleSelectColorSwatch = (swatch: PlayerIdentityColorSwatch) => {
    onChange({
      ...identity,
      heraldry: {
        ...identity.heraldry,
        primaryColor: swatch.primaryColor,
        accentColor: swatch.accentColor,
      },
    });
  };

  const handleSelectShape = (emblemShape: EmblemShapeId) => {
    patchHeraldry({ emblemShape });
  };

  const handleSelectIcon = (emblemIcon: EmblemIconId) => {
    patchHeraldry({ emblemIcon });
  };

  const handleSelectLivery = (starterLiveryId: ShipLiveryId) => {
    patchIdentity({ starterLiveryId });
  };

  return (
    <div className="space-y-5">
      {/* Live Preview + Randomize All */}
      <div className="space-y-2.5">
        <EmpirePreviewBanner identity={identity} seed={seed} />
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-slate-400">
            Customize your charter or roll a fresh identity
          </span>
          <button
            type="button"
            onClick={() => {
              setShortCodeTouched(false);
              onRandomizeAll();
            }}
            className="h-9 px-3 rounded-lg border border-slate-700/90 bg-ui-control hover:bg-ui-hover active:scale-[0.98] text-slate-100 font-display text-xs font-medium flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap shrink-0"
          >
            <Dices className="w-3.5 h-3.5 text-sky-300 shrink-0" />
            Randomize Identity
          </button>
        </div>
      </div>

      {/* Starting Origin & Archetype Picker */}
      <OriginPicker
        selectedOriginId={identity.originId}
        accentColor={identity.heraldry.primaryColor}
        onSelectOrigin={handleSelectOrigin}
      />

      {/* Charter Name, Short Code, Polity */}
      <div className="space-y-3 pt-4 border-t border-slate-800/80">
        <div className="grid grid-cols-[1fr_92px] gap-2.5">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="identity-empire-name"
                className="font-display text-xs font-medium text-slate-300"
              >
                Empire / Charter Name
              </label>
              <button
                type="button"
                onClick={handleRollEmpireName}
                aria-label="Randomize empire name"
                className="text-[11px] text-sky-300 hover:text-sky-200 flex items-center gap-1 cursor-pointer"
              >
                <Dices className="w-3 h-3" />
                Roll
              </button>
            </div>
            <input
              id="identity-empire-name"
              type="text"
              value={identity.empireName}
              maxLength={EMPIRE_NAME_MAX_LENGTH}
              onChange={(e) => handleEmpireNameChange(e.target.value)}
              placeholder="Starway Charter"
              className="w-full h-10 px-3 rounded-lg border border-slate-700/90 bg-ui-inset text-sm text-slate-100 focus:outline-none focus:border-sky-400"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="identity-short-code"
              className="block font-display text-xs font-medium text-slate-300"
            >
              Tag
            </label>
            <input
              id="identity-short-code"
              type="text"
              value={identity.shortCode}
              maxLength={SHORT_CODE_MAX_LENGTH}
              onChange={(e) => {
                setShortCodeTouched(true);
                patchIdentity({
                  shortCode: e.target.value
                    .toUpperCase()
                    .replace(/[^A-Z0-9]/g, '')
                    .slice(0, SHORT_CODE_MAX_LENGTH),
                });
              }}
              placeholder="STW"
              spellCheck={false}
              className="w-full h-10 px-2.5 rounded-lg border border-slate-700/90 bg-ui-inset font-mono text-sm text-center text-slate-100 uppercase tracking-wider focus:outline-none focus:border-sky-400"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="identity-polity-type"
            className="block font-display text-xs font-medium text-slate-300"
          >
            Polity / Charter Type
          </label>
          <select
            id="identity-polity-type"
            value={identity.polityType}
            onChange={(e) =>
              patchIdentity({
                polityType: e.target.value as PlayerPolityType,
              })
            }
            className="w-full h-10 px-3 rounded-lg border border-slate-700/90 bg-ui-inset text-sm text-slate-100 focus:outline-none focus:border-sky-400 cursor-pointer"
          >
            {POLITY_TYPE_CATALOG.map((spec) => (
              <option key={spec.id} value={spec.id} className="bg-slate-900">
                {spec.label} — {spec.summary}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Commander & Motto */}
      <div className="space-y-3 pt-4 border-t border-slate-800/80">
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_160px] gap-2.5">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="identity-commander-name"
                className="font-display text-xs font-medium text-slate-300"
              >
                Commander Name
              </label>
              <button
                type="button"
                onClick={handleRollCommander}
                aria-label="Randomize commander name and callsign"
                className="text-[11px] text-sky-300 hover:text-sky-200 flex items-center gap-1 cursor-pointer"
              >
                <Dices className="w-3 h-3" />
                Roll
              </button>
            </div>
            <input
              id="identity-commander-name"
              type="text"
              value={identity.commanderName}
              maxLength={COMMANDER_NAME_MAX_LENGTH}
              onChange={(e) => patchIdentity({ commanderName: e.target.value })}
              placeholder="Mara Vance"
              className="w-full h-10 px-3 rounded-lg border border-slate-700/90 bg-ui-inset text-sm text-slate-100 focus:outline-none focus:border-sky-400"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="identity-commander-callsign"
              className="block font-display text-xs font-medium text-slate-300"
            >
              Callsign
            </label>
            <input
              id="identity-commander-callsign"
              type="text"
              value={identity.commanderCallsign}
              maxLength={COMMANDER_CALLSIGN_MAX_LENGTH}
              onChange={(e) =>
                patchIdentity({
                  commanderCallsign: e.target.value.toUpperCase(),
                })
              }
              placeholder="WAYFINDER"
              spellCheck={false}
              className="w-full h-10 px-3 rounded-lg border border-slate-700/90 bg-ui-inset font-mono text-xs sm:text-sm text-slate-100 uppercase tracking-wider focus:outline-none focus:border-sky-400"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="identity-motto"
              className="font-display text-xs font-medium text-slate-300"
            >
              Charter Motto <span className="text-slate-500">(optional)</span>
            </label>
            <button
              type="button"
              onClick={handleRollMotto}
              aria-label="Randomize charter motto"
              className="text-[11px] text-sky-300 hover:text-sky-200 flex items-center gap-1 cursor-pointer"
            >
              <Dices className="w-3 h-3" />
              Roll
            </button>
          </div>
          <input
            id="identity-motto"
            type="text"
            value={identity.motto}
            maxLength={MOTTO_MAX_LENGTH}
            onChange={(e) => patchIdentity({ motto: e.target.value })}
            placeholder="Chart the dark, keep the wake."
            className="w-full h-10 px-3 rounded-lg border border-slate-700/90 bg-ui-inset text-sm text-slate-100 focus:outline-none focus:border-sky-400"
          />
        </div>
      </div>

      {/* Heraldry: Colors, Shape, Icon */}
      <div className="space-y-3.5 pt-4 border-t border-slate-800/80">
        <div className="flex items-center justify-between gap-2">
          <span className="font-display text-xs font-medium text-slate-300">
            Empire Heraldry
          </span>
          <button
            type="button"
            onClick={handleRollHeraldry}
            aria-label="Randomize heraldry"
            className="text-[11px] text-sky-300 hover:text-sky-200 flex items-center gap-1 cursor-pointer"
          >
            <Dices className="w-3 h-3" />
            Roll Colors & Emblem
          </button>
        </div>

        {/* Color Swatches */}
        <div className="space-y-1.5">
          <span className="text-[11px] text-slate-400">Primary Banner Color</span>
          <div className="grid grid-cols-5 sm:grid-cols-10 gap-2">
            {EMPIRE_COLOR_SWATCHES.map((swatch) => {
              const isSelected =
                identity.heraldry.primaryColor.toUpperCase() ===
                swatch.primaryColor.toUpperCase();
              return (
                <button
                  key={swatch.id}
                  type="button"
                  title={swatch.label}
                  aria-label={swatch.label}
                  aria-pressed={isSelected}
                  onClick={() => handleSelectColorSwatch(swatch)}
                  className={`h-8 rounded-lg border flex items-center justify-center transition-all cursor-pointer ${
                    isSelected
                      ? 'border-white scale-105 ring-2 ring-white/25'
                      : 'border-slate-700/90 hover:border-slate-400'
                  }`}
                  style={{
                    background: `linear-gradient(135deg, ${swatch.primaryColor} 60%, ${swatch.accentColor} 100%)`,
                  }}
                />
              );
            })}
          </div>
        </div>

        {/* Emblem Shape */}
        <div className="space-y-1.5">
          <span className="text-[11px] text-slate-400">Emblem Frame</span>
          <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
            {EMBLEM_SHAPES.map((shape) => {
              const isSelected = identity.heraldry.emblemShape === shape.id;
              return (
                <button
                  key={shape.id}
                  type="button"
                  title={shape.label}
                  aria-label={`Frame: ${shape.label}`}
                  aria-pressed={isSelected}
                  onClick={() => handleSelectShape(shape.id)}
                  className={`h-11 rounded-lg border flex items-center justify-center transition-all cursor-pointer ${
                    isSelected
                      ? 'border-sky-400/80 bg-sky-500/15'
                      : 'border-slate-800 bg-ui-card hover:bg-ui-hover'
                  }`}
                >
                  <EmpireEmblemBadge
                    heraldry={{
                      primaryColor: identity.heraldry.primaryColor,
                      accentColor: identity.heraldry.accentColor,
                      emblemShape: shape.id,
                      emblemIcon: identity.heraldry.emblemIcon,
                    }}
                    size="sm"
                  />
                </button>
              );
            })}
          </div>
        </div>

        {/* Emblem Icon */}
        <div className="space-y-1.5">
          <span className="text-[11px] text-slate-400">Center Sigil</span>
          <div className="grid grid-cols-6 gap-1.5">
            {EMBLEM_ICONS.map((icon) => {
              const isSelected = identity.heraldry.emblemIcon === icon.id;
              return (
                <button
                  key={icon.id}
                  type="button"
                  title={icon.label}
                  aria-label={`Sigil: ${icon.label}`}
                  aria-pressed={isSelected}
                  onClick={() => handleSelectIcon(icon.id)}
                  className={`h-11 rounded-lg border flex flex-col items-center justify-center transition-all cursor-pointer ${
                    isSelected
                      ? 'border-sky-400/80 bg-sky-500/15'
                      : 'border-slate-800 bg-ui-card hover:bg-ui-hover'
                  }`}
                >
                  <EmpireEmblemBadge
                    heraldry={{
                      primaryColor: identity.heraldry.primaryColor,
                      accentColor: identity.heraldry.accentColor,
                      emblemShape: identity.heraldry.emblemShape,
                      emblemIcon: icon.id,
                    }}
                    size="sm"
                  />
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Starter Ship Livery */}
      <div className="space-y-2 pt-4 border-t border-slate-800/80">
        <div className="flex items-baseline justify-between gap-2">
          <span className="font-display text-xs font-medium text-slate-300">
            Starter Ship Livery
          </span>
          <span className="font-mono text-[11px] text-slate-400">
            {getShipLiverySpec(identity.starterLiveryId).name}
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {STARTER_LIVERIES.map((livery) => {
            const isSelected = identity.starterLiveryId === livery.id;
            return (
              <button
                key={livery.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => handleSelectLivery(livery.id)}
                className={`px-2.5 py-2 rounded-lg border flex items-center gap-2 transition-all cursor-pointer text-left ${
                  isSelected
                    ? 'border-sky-400/80 bg-sky-500/16 text-sky-100'
                    : 'border-slate-800 bg-ui-card hover:bg-ui-hover text-slate-300'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="w-5 h-5 rounded-full border border-slate-600/80 shrink-0"
                  style={{
                    background: `linear-gradient(135deg, ${livery.swatchPrimary} 55%, ${livery.swatchAccent} 100%)`,
                  }}
                />
                <span className="text-[11px] font-medium truncate">
                  {livery.name}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Optional Home Station & Flagship Names */}
      <div className="pt-4 border-t border-slate-800/80">
        <button
          type="button"
          onClick={() => setShowOptionalNames((prev) => !prev)}
          aria-expanded={showOptionalNames}
          className="w-full flex items-center justify-between gap-2 text-left py-1 text-xs font-display font-medium text-slate-300 hover:text-slate-100 cursor-pointer"
        >
          <span>
            Optional Starting Names{' '}
            <span className="font-normal text-slate-500">
              (Station & Flagship)
            </span>
          </span>
          {showOptionalNames ? (
            <ChevronUp className="w-4 h-4 text-slate-400" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400" />
          )}
        </button>

        {showOptionalNames && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="identity-home-station"
                  className="text-[11px] font-medium text-slate-300"
                >
                  Home Outpost Name
                </label>
                <button
                  type="button"
                  onClick={() =>
                    patchIdentity({
                      homeStationName: randomizeHomeStationName(nextEntropy()),
                    })
                  }
                  aria-label="Randomize home outpost name"
                  className="text-[11px] text-sky-300 hover:text-sky-200 flex items-center gap-1 cursor-pointer"
                >
                  <Dices className="w-3 h-3" />
                  Roll
                </button>
              </div>
              <input
                id="identity-home-station"
                type="text"
                value={identity.homeStationName ?? ''}
                maxLength={HOME_STATION_NAME_MAX_LENGTH}
                onChange={(e) =>
                  patchIdentity({
                    homeStationName: e.target.value || undefined,
                  })
                }
                placeholder="Helios Anchorage"
                className="w-full h-10 px-3 rounded-lg border border-slate-700/90 bg-ui-inset text-sm text-slate-100 focus:outline-none focus:border-sky-400"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="identity-flagship-name"
                  className="text-[11px] font-medium text-slate-300"
                >
                  Flagship Name
                </label>
                <button
                  type="button"
                  onClick={() =>
                    patchIdentity({
                      flagshipName: randomizeFlagshipName(nextEntropy()),
                    })
                  }
                  aria-label="Randomize flagship name"
                  className="text-[11px] text-sky-300 hover:text-sky-200 flex items-center gap-1 cursor-pointer"
                >
                  <Dices className="w-3 h-3" />
                  Roll
                </button>
              </div>
              <input
                id="identity-flagship-name"
                type="text"
                value={identity.flagshipName ?? ''}
                maxLength={FLAGSHIP_NAME_MAX_LENGTH}
                onChange={(e) =>
                  patchIdentity({
                    flagshipName: e.target.value || undefined,
                  })
                }
                placeholder={originHullSpec.defaultName}
                className="w-full h-10 px-3 rounded-lg border border-slate-700/90 bg-ui-inset text-sm text-slate-100 focus:outline-none focus:border-sky-400"
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
