import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FastForward,
  Flag,
  Play,
  RotateCcw,
  Sparkles,
  Trophy,
  Zap,
} from 'lucide-react';
import {
  preloadVoidRacerSprites,
  VOID_RACE_CREST_SRC,
  VOID_RACER_SPRITE_SRCS,
} from '../../assets/leisureSprites';
import { renderVoidRaceTrack } from '../../canvas/voidRaceTrack';
import type { LeisureVoidRaceResponse } from '../../hooks/useLeisureActions';
import { spaceAudio } from '../../simulation/audio';
import { formatCredits } from '../../simulation/engine';
import {
  getOrderedVoidRaceRoster,
  sampleRacerAtTime,
  VOID_RACE_BET_TIERS,
  VOID_RACE_LAPS,
  VOID_RACE_SECOND_PLACE_RETURN_RATE,
  type VoidRaceBetTier,
} from '../../simulation/leisure';
import type {
  LeisureStationData,
  VoidRaceSimulationResult,
} from '../../types/universe';
import type { LeisureDeckPanelProps } from './SlotsDeckPanel';

export interface VoidRaceDeckPanelProps extends LeisureDeckPanelProps {
  onRunVoidRace: (
    station: LeisureStationData,
    racerId: string,
    betAmount: number,
  ) => LeisureVoidRaceResponse;
  onCreditDelta?: (delta: number) => void;
}

type RaceUiPhase = 'BETTING' | 'COUNTDOWN' | 'RACING' | 'PODIUM';

interface StatBarProps {
  label: string;
  value: number;
  accentHex: string;
}

const StatBar: React.FC<StatBarProps> = ({ label, value, accentHex }) => (
  <div className="space-y-0.5">
    <div className="flex items-center justify-between font-mono text-[9.5px]">
      <span className="text-slate-400 uppercase tracking-wider">{label}</span>
      <span className="text-slate-200 tabular-nums font-semibold">{value}</span>
    </div>
    <div className="h-1.5 w-full rounded-full bg-slate-900/95 overflow-hidden">
      <div
        className="h-full rounded-full transition-all duration-300"
        style={{
          width: `${Math.max(0, Math.min(100, value))}%`,
          backgroundColor: accentHex,
          boxShadow: `0 0 8px ${accentHex}88`,
        }}
      />
    </div>
  </div>
);

export const VoidRaceDeckPanel: React.FC<VoidRaceDeckPanelProps> = ({
  station,
  state,
  onRunVoidRace,
  onCreditDelta,
}) => {
  const roster = useMemo(
    () => getOrderedVoidRaceRoster(state.leisureState),
    [state.leisureState],
  );

  const [selectedRacerId, setSelectedRacerId] = useState<string>(
    () => roster[0]?.racerId ?? 'racer-viper',
  );
  const [selectedBet, setSelectedBet] = useState<VoidRaceBetTier>(100);
  const [phase, setPhase] = useState<RaceUiPhase>('BETTING');
  const [activeRace, setActiveRace] = useState<VoidRaceSimulationResult | null>(
    null,
  );
  const [playbackTime, setPlaybackTime] = useState<number>(0);
  const [countdownLabel, setCountdownLabel] = useState<string | null>(null);
  const [fastForward, setFastForward] = useState<boolean>(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const timersRef = useRef<number[]>([]);
  const fastForwardRef = useRef<boolean>(false);
  const lastCommentaryIdxRef = useRef<number>(-1);
  const finishHandledRef = useRef<boolean>(false);

  fastForwardRef.current = fastForward;

  useEffect(() => {
    preloadVoidRacerSprites();
  }, []);

  const stopAllPlayback = () => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  };

  useEffect(() => {
    return () => {
      stopAllPlayback();
    };
  }, []);

  // Draw the live holographic circuit whenever playbackTime / countdown updates
  useEffect(() => {
    if (!activeRace || (phase !== 'COUNTDOWN' && phase !== 'RACING' && phase !== 'PODIUM')) {
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(280, Math.floor(rect.width || 560));
    const cssH = Math.max(200, Math.floor(rect.height || 260));
    if (canvas.width !== Math.floor(cssW * dpr) || canvas.height !== Math.floor(cssH * dpr)) {
      canvas.width = Math.floor(cssW * dpr);
      canvas.height = Math.floor(cssH * dpr);
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.scale(dpr, dpr);
    renderVoidRaceTrack({
      ctx,
      width: cssW,
      height: cssH,
      race: activeRace,
      playbackTime,
      countdownLabel: phase === 'COUNTDOWN' ? countdownLabel : null,
    });
    ctx.restore();
  }, [activeRace, phase, playbackTime, countdownLabel]);

  const handleLaunchRace = () => {
    if (phase === 'COUNTDOWN' || phase === 'RACING') return;
    setErrorBanner(null);

    const res = onRunVoidRace(station, selectedRacerId, selectedBet);
    if (!res.ok || !res.result) {
      setErrorBanner(
        res.reason === 'INSUFFICIENT_CREDITS'
          ? `Insufficient credits for ${selectedBet} Cr wager.`
          : 'Unable to start Void Race.',
      );
      return;
    }

    const race = res.result;
    stopAllPlayback();
    finishHandledRef.current = false;
    lastCommentaryIdxRef.current = -1;
    setActiveRace(race);
    setPlaybackTime(0);
    setPhase('COUNTDOWN');
    setCountdownLabel('3');
    onCreditDelta?.(-race.betAmount);
    spaceAudio.playRaceCountdownBeep(false);

    // 3 - 2 - 1 - GO! launch sequence
    const t2 = window.setTimeout(() => {
      setCountdownLabel('2');
      spaceAudio.playRaceCountdownBeep(false);
    }, 420);
    const t1 = window.setTimeout(() => {
      setCountdownLabel('1');
      spaceAudio.playRaceCountdownBeep(false);
    }, 840);
    const tGo = window.setTimeout(() => {
      setCountdownLabel('GO!');
      spaceAudio.playRaceCountdownBeep(true);
      setPhase('RACING');

      let lastFrameMs = performance.now();
      let simTime = 0;

      const stepFrame = (nowMs: number) => {
        const rawDt = Math.min(0.08, Math.max(0, (nowMs - lastFrameMs) / 1000));
        lastFrameMs = nowMs;
        const speedMult = fastForwardRef.current ? 2.0 : 1.0;
        simTime = Math.min(race.totalDurationSeconds, simTime + rawDt * speedMult);
        setPlaybackTime(simTime);

        // Trigger Web Audio SFX for newly passed commentary cues
        for (
          let i = lastCommentaryIdxRef.current + 1;
          i < race.commentary.length;
          i++
        ) {
          const cue = race.commentary[i];
          if (cue.t <= simTime) {
            lastCommentaryIdxRef.current = i;
            if (cue.kind === 'SURGE' || cue.kind === 'OVERTAKE') {
              spaceAudio.playRaceThrusterSurge();
            } else if (cue.kind === 'LAP') {
              spaceAudio.playRaceLapChime();
            }
          } else {
            break;
          }
        }

        if (simTime >= race.totalDurationSeconds) {
          rafRef.current = null;
          if (!finishHandledRef.current) {
            finishHandledRef.current = true;
            setPhase('PODIUM');
            if (race.payoutCredits > 0) {
              onCreditDelta?.(race.payoutCredits);
              spaceAudio.playCasinoWin(
                race.wageredPlacement === 1 ? 'TRIPLE' : 'PAIR',
              );
            } else {
              spaceAudio.playRaceLapChime();
            }
          }
          return;
        }
        rafRef.current = window.requestAnimationFrame(stepFrame);
      };

      rafRef.current = window.requestAnimationFrame(stepFrame);
    }, 1260);

    timersRef.current.push(t2, t1, tGo);
  };

  const handleNextRace = () => {
    stopAllPlayback();
    spaceAudio.playUiTick();
    setPhase('BETTING');
    setActiveRace(null);
    setPlaybackTime(0);
    setCountdownLabel(null);
    setErrorBanner(null);
  };

  // Compute live leaderboard, current lap, and visible commentary while racing
  const liveLeaderboard = useMemo(() => {
    if (!activeRace) return [];
    if (phase === 'PODIUM') {
      return activeRace.standings.map((r) => ({
        racer: r,
        lapProgress: activeRace.totalLaps,
        isSurging: false,
      }));
    }
    return activeRace.racers
      .map((r) => {
        const s = sampleRacerAtTime(r, playbackTime);
        return {
          racer: r,
          lapProgress: s.lapProgress,
          isSurging: s.isSurging,
        };
      })
      .sort((a, b) => b.lapProgress - a.lapProgress);
  }, [activeRace, phase, playbackTime]);

  const currentLap = useMemo(() => {
    if (!liveLeaderboard.length) return 1;
    const leaderProg = liveLeaderboard[0].lapProgress;
    return Math.min(VOID_RACE_LAPS, Math.floor(leaderProg) + 1);
  }, [liveLeaderboard]);

  const latestCommentary = useMemo(() => {
    if (!activeRace) return null;
    let latest = activeRace.commentary[0] ?? null;
    for (const item of activeRace.commentary) {
      if (item.t <= playbackTime) {
        latest = item;
      } else {
        break;
      }
    }
    return latest;
  }, [activeRace, playbackTime]);

  const selectedRacer =
    roster.find((r) => r.racerId === selectedRacerId) ?? roster[0];
  const potentialWin = selectedRacer
    ? Math.round(selectedBet * selectedRacer.currentOdds)
    : 0;
  const potentialPlace = Math.round(
    selectedBet * VOID_RACE_SECOND_PLACE_RETURN_RATE,
  );
  const canAffordBet = state.credits >= selectedBet;

  return (
    <div className="space-y-4">
      {/* Void Race Championship Banner */}
      <div className="relative overflow-hidden rounded-xl border border-fuchsia-400/45 bg-gradient-to-r from-[#23092D]/95 via-[#130A26]/95 to-[#081F32]/95 px-4 py-3 shadow-[0_0_24px_rgba(232,121,249,0.18)]">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3">
            <img
              src={VOID_RACE_CREST_SRC}
              alt="Void Race Championship Crest"
              className="h-11 w-11 shrink-0 object-contain drop-shadow-[0_0_12px_rgba(34,211,238,0.45)]"
            />
            <div>
              <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-cyan-300">
                {station.name} Orbital Circuit · {VOID_RACE_LAPS} Laps
              </div>
              <h3 className="text-sm sm:text-base font-bold tracking-tight text-white">
                Void Race Championship Deck
              </h3>
              <p className="font-mono text-[10px] text-slate-300/80">
                1st Place pays full dynamic odds · 2nd Place returns 50% stake
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {(phase === 'COUNTDOWN' || phase === 'RACING') && (
              <button
                type="button"
                onClick={() => {
                  spaceAudio.playUiTick();
                  setFastForward((v) => !v);
                }}
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider transition-all cursor-pointer ${
                  fastForward
                    ? 'border-amber-300/85 bg-amber-500/20 text-amber-100 shadow-[0_0_12px_rgba(251,191,36,0.3)]'
                    : 'border-cyan-400/45 bg-slate-950/75 text-cyan-200 hover:border-cyan-300'
                }`}
              >
                <FastForward className="h-3.5 w-3.5" />
                <span>{fastForward ? '2× Fast' : '1× Live'}</span>
              </button>
            )}
            <div className="rounded-lg border border-fuchsia-400/35 bg-slate-950/75 px-2.5 py-1.5 text-right font-mono">
              <div className="text-[9px] uppercase tracking-widest text-fuchsia-300">
                Season Races
              </div>
              <div className="text-xs font-bold text-white tabular-nums">
                #{state.leisureState?.voidRaceCount ?? 0}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* PRE-RACE BETTING BOARD */}
      {phase === 'BETTING' && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {roster.map((racer) => {
              const isSelected = racer.racerId === selectedRacerId;
              const hullId = racer.hullId ?? 'VIPER';
              const accent = racer.accentHex ?? '#22D3EE';
              const racesRun = racer.racesRun ?? racer.races ?? 0;
              const podiums = racer.podiums ?? racer.wins;
              return (
                <button
                  key={racer.racerId}
                  type="button"
                  onClick={() => {
                    spaceAudio.playUiTick();
                    setSelectedRacerId(racer.racerId);
                    setErrorBanner(null);
                  }}
                  className={`text-left rounded-xl border p-3 transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-gradient-to-br from-[#1C0D30]/95 via-[#110C26]/95 to-[#091D2E]/95'
                      : 'border-slate-800/90 bg-[#080917]/90 hover:border-slate-600/80'
                  }`}
                  style={
                    isSelected
                      ? {
                          borderColor: `${accent}CC`,
                          boxShadow: `0 0 20px ${accent}2E`,
                        }
                      : undefined
                  }
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border bg-slate-950/90 p-1"
                        style={{ borderColor: `${accent}66` }}
                      >
                        <img
                          src={VOID_RACER_SPRITE_SRCS[hullId]}
                          alt={racer.name}
                          className="h-10 w-10 object-contain"
                          style={{
                            filter: `drop-shadow(0 0 6px ${accent}77)`,
                          }}
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-bold text-white truncate">
                            {racer.name}
                          </span>
                          {isSelected && (
                            <span
                              className="rounded px-1 py-0.2 font-mono text-[8.5px] font-bold uppercase tracking-wider text-slate-950"
                              style={{ backgroundColor: accent }}
                            >
                              Pick
                            </span>
                          )}
                        </div>
                        <div
                          className="font-mono text-[10.5px] truncate"
                          style={{ color: accent }}
                        >
                          &ldquo;{racer.callsign}&rdquo;
                        </div>
                        <div className="font-mono text-[9.5px] text-slate-400 mt-0.5 tabular-nums">
                          {racer.wins}W / {racesRun}R · {podiums} Podiums
                          {racer.bestLapSeconds
                            ? ` · Best ${racer.bestLapSeconds.toFixed(1)}s`
                            : ''}
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0 rounded-lg border border-amber-300/50 bg-amber-500/15 px-2 py-1 text-right">
                      <div className="font-mono text-[8.5px] uppercase tracking-wider text-amber-200/80">
                        Win Odds
                      </div>
                      <div className="font-mono text-sm font-bold text-amber-200 tabular-nums">
                        {racer.currentOdds.toFixed(1)}×
                      </div>
                    </div>
                  </div>

                  {/* 3 Performance Stat Bars */}
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    <StatBar
                      label="Speed"
                      value={racer.baseSpeed ?? 80}
                      accentHex={accent}
                    />
                    <StatBar
                      label="Handling"
                      value={racer.cornering ?? 80}
                      accentHex={accent}
                    />
                    <StatBar
                      label="Surge"
                      value={racer.boostStability ?? 80}
                      accentHex={accent}
                    />
                  </div>
                </button>
              );
            })}
          </div>

          {/* Wager Selector & Launch Button */}
          <div className="rounded-xl border border-pink-500/35 bg-[#090718]/95 p-3.5 space-y-3">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <div className="space-y-1.5">
                <div className="font-mono text-[10px] uppercase tracking-widest text-slate-400">
                  Race Wager ·{' '}
                  <span style={{ color: selectedRacer?.accentHex }}>
                    {selectedRacer?.name} ({selectedRacer?.currentOdds.toFixed(1)}×)
                  </span>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {VOID_RACE_BET_TIERS.map((tier) => {
                    const active = selectedBet === tier;
                    const affordable = state.credits >= tier;
                    return (
                      <button
                        key={tier}
                        type="button"
                        onClick={() => {
                          spaceAudio.playUiTick();
                          setSelectedBet(tier);
                          setErrorBanner(null);
                        }}
                        className={`px-3 py-1.5 rounded-lg border font-mono text-xs font-semibold transition-all cursor-pointer ${
                          active
                            ? 'border-amber-300/90 bg-gradient-to-r from-pink-500/25 to-amber-500/25 text-amber-100 shadow-[0_0_12px_rgba(251,191,36,0.28)]'
                            : affordable
                              ? 'border-slate-700/80 bg-slate-900/85 text-slate-300 hover:border-cyan-400/50 hover:text-white'
                              : 'border-slate-800/70 bg-slate-950/60 text-slate-600'
                        }`}
                      >
                        {tier} Cr
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                disabled={!canAffordBet}
                onClick={handleLaunchRace}
                className="flex items-center justify-center gap-2 rounded-xl border border-amber-300/85 bg-gradient-to-r from-pink-600 via-fuchsia-600 to-cyan-500 px-5 py-3 font-mono text-xs sm:text-sm font-bold uppercase tracking-wider text-white shadow-[0_0_24px_rgba(232,121,249,0.4)] hover:brightness-110 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>Place Bet &amp; Launch Race</span>
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 flex-wrap border-t border-slate-800/80 pt-2 font-mono text-[10.5px]">
              <span className="text-slate-400">
                1st Payout:{' '}
                <span className="text-amber-200 font-semibold">
                  {formatCredits(potentialWin)}
                </span>{' '}
                · 2nd Place Return:{' '}
                <span className="text-cyan-200 font-semibold">
                  {formatCredits(potentialPlace)}
                </span>
              </span>
              {errorBanner && (
                <span className="text-rose-300 font-semibold">{errorBanner}</span>
              )}
            </div>
          </div>
        </>
      )}

      {/* LIVE TELEMETRY RACE VIEW & PODIUM */}
      {activeRace && (phase === 'COUNTDOWN' || phase === 'RACING' || phase === 'PODIUM') && (
        <div className="space-y-3">
          {/* Holographic Orbital Circuit Canvas + Live HUD Bar */}
          <div className="relative overflow-hidden rounded-xl border border-cyan-400/45 bg-[#060713] shadow-[0_0_28px_rgba(34,211,238,0.16)]">
            <div className="flex items-center justify-between gap-2 border-b border-slate-800/90 bg-slate-950/90 px-3.5 py-2 font-mono text-[10.5px]">
              <div className="flex items-center gap-2">
                <Flag className="h-3.5 w-3.5 text-pink-400" />
                <span className="uppercase tracking-wider text-white font-semibold">
                  {phase === 'PODIUM'
                    ? 'RACE COMPLETE'
                    : `LAP ${currentLap} / ${activeRace.totalLaps}`}
                </span>
                <span className="text-slate-500">·</span>
                <span className="text-cyan-300 tabular-nums">
                  {playbackTime.toFixed(1)}s
                </span>
              </div>
              <div className="text-amber-200">
                Backed:{' '}
                <span className="font-bold">
                  {
                    activeRace.racers.find(
                      (r) => r.racerId === activeRace.wageredRacerId,
                    )?.name
                  }
                </span>{' '}
                ({activeRace.betAmount} Cr @ {activeRace.oddsAtBet.toFixed(1)}×)
              </div>
            </div>

            <canvas
              ref={canvasRef}
              className="block w-full h-[225px] sm:h-[260px]"
            />

            {/* Live Play-by-Play Commentary Ticker */}
            {latestCommentary && (
              <div className="flex items-center gap-2 border-t border-slate-800/90 bg-[#0B081B]/95 px-3.5 py-2">
                <Zap
                  className="h-3.5 w-3.5 shrink-0"
                  style={{ color: latestCommentary.accentHex }}
                />
                <span
                  className="font-mono text-[11px] font-medium truncate"
                  style={{ color: latestCommentary.accentHex }}
                >
                  {latestCommentary.text}
                </span>
              </div>
            )}
          </div>

          {/* Live Position Leaderboard (1st–4th) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {liveLeaderboard.map((entry, rankIdx) => {
              const { racer, lapProgress, isSurging } = entry;
              const isWagered = racer.racerId === activeRace.wageredRacerId;
              const pct = Math.min(
                100,
                Math.round((lapProgress / activeRace.totalLaps) * 100),
              );
              return (
                <div
                  key={racer.racerId}
                  className={`rounded-lg border px-2.5 py-2 transition-all ${
                    isWagered
                      ? 'border-amber-300/75 bg-amber-500/12'
                      : 'border-slate-800/90 bg-slate-950/80'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 font-mono text-[10px]">
                    <span
                      className={`font-bold ${
                        rankIdx === 0
                          ? 'text-amber-300'
                          : rankIdx === 1
                            ? 'text-cyan-300'
                            : 'text-slate-400'
                      }`}
                    >
                      #{rankIdx + 1}
                    </span>
                    {isSurging && phase === 'RACING' && (
                      <span className="text-[9px] text-amber-300 animate-pulse">
                        SURGE
                      </span>
                    )}
                    {phase === 'PODIUM' && (
                      <span className="text-[9.5px] text-slate-400 tabular-nums">
                        {racer.finishTimeSeconds.toFixed(2)}s
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex items-center gap-1.5 min-w-0">
                    <img
                      src={VOID_RACER_SPRITE_SRCS[racer.hullId]}
                      alt={racer.name}
                      className="h-6 w-6 shrink-0 object-contain"
                    />
                    <span className="text-xs font-semibold text-white truncate">
                      {racer.name}
                    </span>
                  </div>
                  <div className="mt-1.5 h-1 w-full rounded-full bg-slate-900 overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: racer.accentHex,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* PODIUM RESULTS BANNER */}
          {phase === 'PODIUM' && (
            <div
              className={`rounded-xl border p-4 space-y-3 ${
                activeRace.payoutCredits > 0
                  ? 'border-amber-300/85 bg-gradient-to-r from-amber-950/45 via-pink-950/35 to-cyan-950/45 casino-win-glow'
                  : 'border-slate-700/85 bg-slate-950/90'
              }`}
            >
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2.5">
                  <div
                    className={`flex h-9 w-9 items-center justify-center rounded-lg border ${
                      activeRace.wageredPlacement === 1
                        ? 'border-amber-300/75 bg-amber-500/20 text-amber-200'
                        : activeRace.wageredPlacement === 2
                          ? 'border-cyan-300/70 bg-cyan-500/15 text-cyan-200'
                          : 'border-slate-700 bg-slate-900 text-slate-400'
                    }`}
                  >
                    {activeRace.wageredPlacement <= 2 ? (
                      <Trophy className="h-4.5 w-4.5" />
                    ) : (
                      <Sparkles className="h-4.5 w-4.5" />
                    )}
                  </div>
                  <div>
                    <div className="font-mono text-xs sm:text-sm font-bold text-white">
                      {activeRace.wageredPlacement === 1
                        ? `VICTORY! +${formatCredits(activeRace.payoutCredits)} CREDITED`
                        : activeRace.wageredPlacement === 2
                          ? `2ND PLACE PODIUM · +${formatCredits(activeRace.payoutCredits)} RETURNED`
                          : `FINISHED P${activeRace.wageredPlacement} · NO PAYOUT`}
                    </div>
                    <div className="font-mono text-[10.5px] text-slate-300/85">
                      Winner: {activeRace.standings[0].name} (
                      {activeRace.standings[0].updatedWins}W /{' '}
                      {activeRace.standings[0].updatedRacesRun}R) · Career odds
                      recalculated
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleNextRace}
                  className="flex items-center gap-1.5 rounded-xl border border-cyan-300/75 bg-gradient-to-r from-cyan-600/85 to-fuchsia-600/85 px-4 py-2 font-mono text-xs font-bold uppercase tracking-wider text-white hover:brightness-110 transition-all cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Next Race</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
