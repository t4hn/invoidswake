import React, { RefObject, useEffect, useRef } from 'react';
import {
  Compass,
  Cpu,
  Crosshair,
  Fuel,
  Gauge,
  LayoutGrid,
  Radar,
  Zap,
} from 'lucide-react';
import {
  CRUISE_FUEL_CELL_GAIN,
  LOW_CRUISE_FUEL_RATIO,
  RAW_HELIUM_FUEL_GAIN,
  RAW_HYDROGEN_FUEL_GAIN,
  RefuelItemId,
} from '../simulation/fuel';
import { InRangeScanSummary } from '../simulation/scanner';
import { OVERCHARGE_ACCENT_COLOR } from '../simulation/weapons';
import { CruiseCapReason, WeaponAmmoMode } from '../types/universe';
import { JoystickSide } from './AppDrawer';

export interface TouchControlsProps {
  enabled: boolean;
  joystickSide: JoystickSide;
  radarEnabled?: boolean;
  isDocked: boolean;
  cruiseActive: boolean;
  cruiseToggled: boolean;
  cruiseCapReason?: CruiseCapReason;
  cruiseFuel: number;
  maxCruiseFuel: number;
  hydrogenInCargo: number;
  heliumInCargo?: number;
  fuelCellsInCargo: number;
  passiveMiningEnabled: boolean;
  speedReadoutRef: RefObject<HTMLSpanElement | null>;
  miningBeamActive: boolean;
  weaponFiring: boolean;
  weaponHeat: number;
  weaponOverheated: boolean;
  weaponAmmoMode: WeaponAmmoMode;
  weaponAmmoInCargo: number;
  weaponAccentColor: string;
  weaponShortLabel: string;
  scanSummary: InRangeScanSummary;
  onJoystickVector: (x: number, y: number) => void;
  onKeyboardVector: (x: number, y: number) => void;
  onShiftBoostChange: (held: boolean) => void;
  onMiningBeamChange: (held: boolean) => void;
  onWeaponFireChange: (held: boolean) => void;
  onToggleWeaponAmmoMode: () => void;
  onToggleCruise: () => void;
  onQuickRefuel?: (itemId: RefuelItemId) => void;
  onTogglePassiveMining: () => void;
  onTriggerScan: () => void;
  onOpenDrawer: () => void;
  onToggleMap: () => void;
  onCanvasTap?: (clientX: number, clientY: number) => void;
}

const JOYSTICK_MAX_RADIUS = 56;
const JOYSTICK_DEADZONE = 0.12;
const SWIPE_UP_THRESHOLD = 22;

const MiningBeamIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <path d="M4 20l4.5-4.5" />
    <path d="M6.5 13.5l4 4" />
    <path d="M9.5 14.5L19 5" />
    <path d="M15.5 3.5l1 2" />
    <path d="M20.5 8.5l-2-1" />
    <path d="M19.5 3.5l-1 1" />
    <circle cx="19" cy="5" r="1.4" fill="currentColor" stroke="none" />
  </svg>
);

export const TouchControls: React.FC<TouchControlsProps> = React.memo(({
  enabled,
  joystickSide,
  radarEnabled = true,
  isDocked,
  cruiseActive,
  cruiseToggled,
  cruiseCapReason = 'NONE',
  cruiseFuel,
  maxCruiseFuel,
  hydrogenInCargo,
  heliumInCargo = 0,
  fuelCellsInCargo,
  passiveMiningEnabled,
  speedReadoutRef,
  miningBeamActive,
  weaponFiring,
  weaponHeat,
  weaponOverheated,
  weaponAmmoMode,
  weaponAmmoInCargo,
  weaponAccentColor,
  weaponShortLabel,
  scanSummary,
  onJoystickVector,
  onKeyboardVector,
  onShiftBoostChange,
  onMiningBeamChange,
  onWeaponFireChange,
  onToggleWeaponAmmoMode,
  onToggleCruise,
  onQuickRefuel,
  onTogglePassiveMining,
  onTriggerScan,
  onOpenDrawer,
  onToggleMap,
  onCanvasTap,
}) => {
  const activePointerIdRef = useRef<number | null>(null);
  const originRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const zoneTapRef = useRef<{
    startX: number;
    startY: number;
    startTime: number;
    moved: boolean;
  }>({ startX: 0, startY: 0, startTime: 0, moved: false });
  const nonJoystickTapRef = useRef<{
    pointerId: number | null;
    startX: number;
    startY: number;
    startTime: number;
    moved: boolean;
  }>({ pointerId: null, startX: 0, startY: 0, startTime: 0, moved: false });
  const baseElRef = useRef<HTMLDivElement | null>(null);
  const knobElRef = useRef<HTMLDivElement | null>(null);
  const idleHintRef = useRef<HTMLDivElement | null>(null);
  const keysHeldRef = useRef<Set<string>>(new Set());

  // Independent hold-to-fire sources for the Mining Beam (button pointer, desktop mouse hold, KeyF)
  const beamButtonPointerIdRef = useRef<number | null>(null);
  const beamMouseZonePointerIdRef = useRef<number | null>(null);
  const beamKeyHeldRef = useRef<boolean>(false);
  const lastEmittedBeamHeldRef = useRef<boolean>(false);

  // Independent hold-to-fire sources for Primary Weapons (FIRE button pointer, KeyG)
  const weaponButtonPointerIdRef = useRef<number | null>(null);
  const weaponKeyHeldRef = useRef<boolean>(false);
  const lastEmittedWeaponHeldRef = useRef<boolean>(false);

  const enabledRef = useRef<boolean>(enabled);
  enabledRef.current = enabled;
  const isDockedRef = useRef<boolean>(isDocked);
  isDockedRef.current = isDocked;

  // Track tap / swipe-up gestures on the bottom-center App Drawer pill
  const drawerGestureRef = useRef<{
    pointerId: number | null;
    startY: number;
    triggered: boolean;
  }>({ pointerId: null, startY: 0, triggered: false });

  const callbacksRef = useRef({
    onJoystickVector,
    onKeyboardVector,
    onShiftBoostChange,
    onMiningBeamChange,
    onWeaponFireChange,
    onToggleWeaponAmmoMode,
    onToggleCruise,
    onTogglePassiveMining,
    onTriggerScan,
    onOpenDrawer,
    onToggleMap,
    onCanvasTap,
  });
  callbacksRef.current = {
    onJoystickVector,
    onKeyboardVector,
    onShiftBoostChange,
    onMiningBeamChange,
    onWeaponFireChange,
    onToggleWeaponAmmoMode,
    onToggleCruise,
    onTogglePassiveMining,
    onTriggerScan,
    onOpenDrawer,
    onToggleMap,
    onCanvasTap,
  };

  const syncMiningBeamHeld = (
    nextEnabled = enabledRef.current,
    nextDocked = isDockedRef.current,
  ) => {
    const anyHeld =
      beamButtonPointerIdRef.current !== null ||
      beamMouseZonePointerIdRef.current !== null ||
      beamKeyHeldRef.current;
    const effective = nextEnabled && !nextDocked && anyHeld;
    if (effective !== lastEmittedBeamHeldRef.current) {
      lastEmittedBeamHeldRef.current = effective;
      callbacksRef.current.onMiningBeamChange(effective);
    }
  };

  const resetMiningBeamInputs = () => {
    beamButtonPointerIdRef.current = null;
    beamMouseZonePointerIdRef.current = null;
    beamKeyHeldRef.current = false;
    if (lastEmittedBeamHeldRef.current) {
      lastEmittedBeamHeldRef.current = false;
      callbacksRef.current.onMiningBeamChange(false);
    }
  };

  const syncWeaponFireHeld = (
    nextEnabled = enabledRef.current,
    nextDocked = isDockedRef.current,
  ) => {
    const anyHeld =
      weaponButtonPointerIdRef.current !== null || weaponKeyHeldRef.current;
    const effective = nextEnabled && !nextDocked && anyHeld;
    if (effective !== lastEmittedWeaponHeldRef.current) {
      lastEmittedWeaponHeldRef.current = effective;
      callbacksRef.current.onWeaponFireChange(effective);
    }
  };

  const resetWeaponFireInputs = () => {
    weaponButtonPointerIdRef.current = null;
    weaponKeyHeldRef.current = false;
    if (lastEmittedWeaponHeldRef.current) {
      lastEmittedWeaponHeldRef.current = false;
      callbacksRef.current.onWeaponFireChange(false);
    }
  };

  const resetJoystickVisual = () => {
    activePointerIdRef.current = null;
    if (baseElRef.current) {
      baseElRef.current.style.opacity = '0';
      baseElRef.current.style.transform =
        'translate3d(-9999px, -9999px, 0) scale(0.92)';
    }
    if (knobElRef.current) {
      knobElRef.current.style.transform = 'translate3d(0px, 0px, 0)';
    }
    if (idleHintRef.current) {
      idleHintRef.current.style.opacity = '1';
    }
    callbacksRef.current.onJoystickVector(0, 0);
  };

  const recomputeKeyboardVector = () => {
    const keys = keysHeldRef.current;
    let kx = 0;
    let ky = 0;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) kx -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) kx += 1;
    if (keys.has('KeyW') || keys.has('ArrowUp')) ky -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) ky += 1;

    const mag = Math.hypot(kx, ky);
    if (mag > 1) {
      kx /= mag;
      ky /= mag;
    }
    callbacksRef.current.onKeyboardVector(kx, ky);
  };

  // Clear inputs whenever controls become disabled (e.g. drawer or map opened)
  useEffect(() => {
    if (!enabled) {
      resetJoystickVisual();
      resetMiningBeamInputs();
      resetWeaponFireInputs();
      keysHeldRef.current.clear();
      callbacksRef.current.onKeyboardVector(0, 0);
      callbacksRef.current.onShiftBoostChange(false);
    }
  }, [enabled]);

  // Disengage mining beam & weapons cleanly whenever the ship docks
  useEffect(() => {
    if (isDocked) {
      resetMiningBeamInputs();
      resetWeaponFireInputs();
    }
  }, [isDocked]);

  // Reset active joystick & beam hold cleanly if user flips handedness in Options
  useEffect(() => {
    resetJoystickVisual();
    resetMiningBeamInputs();
    resetWeaponFireInputs();
  }, [joystickSide]);

  // Desktop keyboard controls (WASD / Arrows + Shift boost + C cruise + F mining beam + E/Space scan + M map)
  useEffect(() => {
    const isTypingTarget = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable;
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;

      if (e.code === 'KeyM' && !e.repeat) {
        e.preventDefault();
        callbacksRef.current.onToggleMap();
        return;
      }

      if (!enabled) return;

      if (
        e.code === 'KeyW' ||
        e.code === 'KeyA' ||
        e.code === 'KeyS' ||
        e.code === 'KeyD' ||
        e.code === 'ArrowUp' ||
        e.code === 'ArrowDown' ||
        e.code === 'ArrowLeft' ||
        e.code === 'ArrowRight'
      ) {
        e.preventDefault();
        keysHeldRef.current.add(e.code);
        recomputeKeyboardVector();
      } else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        callbacksRef.current.onShiftBoostChange(true);
      } else if (e.code === 'KeyC' && !e.repeat) {
        e.preventDefault();
        callbacksRef.current.onToggleCruise();
      } else if (e.code === 'KeyF') {
        e.preventDefault();
        if (!beamKeyHeldRef.current) {
          beamKeyHeldRef.current = true;
          syncMiningBeamHeld();
        }
      } else if (e.code === 'KeyG') {
        e.preventDefault();
        if (!weaponKeyHeldRef.current) {
          weaponKeyHeldRef.current = true;
          syncWeaponFireHeld();
        }
      } else if (e.code === 'KeyR' && !e.repeat) {
        e.preventDefault();
        callbacksRef.current.onToggleWeaponAmmoMode();
      } else if ((e.code === 'KeyE' || e.code === 'Space') && !e.repeat) {
        e.preventDefault();
        callbacksRef.current.onTriggerScan();
      } else if (e.code === 'KeyP' && !e.repeat) {
        e.preventDefault();
        callbacksRef.current.onTogglePassiveMining();
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (keysHeldRef.current.delete(e.code)) {
        recomputeKeyboardVector();
      }
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        callbacksRef.current.onShiftBoostChange(false);
      }
      if (e.code === 'KeyF') {
        beamKeyHeldRef.current = false;
        syncMiningBeamHeld();
      }
      if (e.code === 'KeyG') {
        weaponKeyHeldRef.current = false;
        syncWeaponFireHeld();
      }
    };

    const handleBlur = () => {
      keysHeldRef.current.clear();
      callbacksRef.current.onKeyboardVector(0, 0);
      callbacksRef.current.onShiftBoostChange(false);
      resetJoystickVisual();
      resetMiningBeamInputs();
      resetWeaponFireInputs();
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, [enabled]);

  const handleZonePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!enabled) return;
    if (activePointerIdRef.current !== null) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    e.currentTarget.setPointerCapture(e.pointerId);
    activePointerIdRef.current = e.pointerId;
    originRef.current = { x: e.clientX, y: e.clientY };
    zoneTapRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      startTime: performance.now(),
      moved: false,
    };

    if (baseElRef.current) {
      baseElRef.current.style.opacity = '1';
      baseElRef.current.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0) scale(1)`;
    }
    if (knobElRef.current) {
      knobElRef.current.style.transform = 'translate3d(0px, 0px, 0)';
    }
    if (idleHintRef.current) {
      idleHintRef.current.style.opacity = '0';
    }
    callbacksRef.current.onJoystickVector(0, 0);
  };

  const handleZonePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!enabled || activePointerIdRef.current !== e.pointerId) return;

    const dx = e.clientX - originRef.current.x;
    const dy = e.clientY - originRef.current.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 10) {
      zoneTapRef.current.moved = true;
    }

    const clampedDist = Math.min(dist, JOYSTICK_MAX_RADIUS);
    const angle = dist > 0.001 ? Math.atan2(dy, dx) : 0;
    const kx = Math.cos(angle) * clampedDist;
    const ky = Math.sin(angle) * clampedDist;

    if (knobElRef.current) {
      knobElRef.current.style.transform = `translate3d(${kx}px, ${ky}px, 0)`;
    }

    const normalized = clampedDist / JOYSTICK_MAX_RADIUS;
    if (normalized <= JOYSTICK_DEADZONE) {
      callbacksRef.current.onJoystickVector(0, 0);
      return;
    }

    const scaled =
      (normalized - JOYSTICK_DEADZONE) / (1 - JOYSTICK_DEADZONE);
    callbacksRef.current.onJoystickVector(
      Math.cos(angle) * scaled,
      Math.sin(angle) * scaled,
    );
  };

  const handleZonePointerUpOrCancel = (
    e: React.PointerEvent<HTMLDivElement>,
  ) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const isTap =
      e.type === 'pointerup' &&
      !zoneTapRef.current.moved &&
      performance.now() - zoneTapRef.current.startTime < 300;
    const tapX = e.clientX;
    const tapY = e.clientY;
    resetJoystickVisual();
    if (isTap) {
      callbacksRef.current.onCanvasTap?.(tapX, tapY);
    }
  };

  // Non-joystick half: desktop mouse left-hold fires mining beam (when undocked), and quick taps inspect celestial bodies
  const handleBeamMouseZonePointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
  ) => {
    if (!enabled) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    if (nonJoystickTapRef.current.pointerId === null) {
      nonJoystickTapRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        startTime: performance.now(),
        moved: false,
      };
    }

    if (!isDocked && e.pointerType === 'mouse' && beamMouseZonePointerIdRef.current === null) {
      e.currentTarget.setPointerCapture(e.pointerId);
      beamMouseZonePointerIdRef.current = e.pointerId;
      syncMiningBeamHeld();
    } else if (!e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.setPointerCapture(e.pointerId);
    }
  };

  const handleBeamMouseZonePointerMove = (
    e: React.PointerEvent<HTMLDivElement>,
  ) => {
    const tap = nonJoystickTapRef.current;
    if (tap.pointerId !== e.pointerId || tap.moved) return;
    if (Math.hypot(e.clientX - tap.startX, e.clientY - tap.startY) > 10) {
      tap.moved = true;
    }
  };

  const handleBeamMouseZonePointerUpOrCancel = (
    e: React.PointerEvent<HTMLDivElement>,
  ) => {
    const tap = nonJoystickTapRef.current;
    const isTap =
      e.type === 'pointerup' &&
      tap.pointerId === e.pointerId &&
      !tap.moved &&
      performance.now() - tap.startTime < 300;
    if (tap.pointerId === e.pointerId) {
      tap.pointerId = null;
    }
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (beamMouseZonePointerIdRef.current === e.pointerId) {
      beamMouseZonePointerIdRef.current = null;
      syncMiningBeamHeld();
    }
    if (isTap) {
      callbacksRef.current.onCanvasTap?.(e.clientX, e.clientY);
    }
  };

  // Dedicated circular touch-and-hold Mining Beam button handlers
  const handleBeamButtonPointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
  ) => {
    e.stopPropagation();
    if (!enabled || isDocked) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    beamButtonPointerIdRef.current = e.pointerId;
    syncMiningBeamHeld();
  };

  const handleBeamButtonPointerUpOrCancel = (
    e: React.PointerEvent<HTMLButtonElement>,
  ) => {
    e.stopPropagation();
    if (beamButtonPointerIdRef.current !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    beamButtonPointerIdRef.current = null;
    syncMiningBeamHeld();
  };

  // Dedicated circular touch-and-hold Primary Weapons FIRE button handlers
  const handleWeaponButtonPointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
  ) => {
    e.stopPropagation();
    if (!enabled || isDocked) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    weaponButtonPointerIdRef.current = e.pointerId;
    syncWeaponFireHeld();
  };

  const handleWeaponButtonPointerUpOrCancel = (
    e: React.PointerEvent<HTMLButtonElement>,
  ) => {
    e.stopPropagation();
    if (weaponButtonPointerIdRef.current !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    weaponButtonPointerIdRef.current = null;
    syncWeaponFireHeld();
  };

  // App Drawer pill tap + swipe-up gesture handlers
  const handleDrawerPointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
  ) => {
    e.stopPropagation();
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drawerGestureRef.current = {
      pointerId: e.pointerId,
      startY: e.clientY,
      triggered: false,
    };
  };

  const handleDrawerPointerMove = (
    e: React.PointerEvent<HTMLButtonElement>,
  ) => {
    const g = drawerGestureRef.current;
    if (g.pointerId !== e.pointerId || g.triggered) return;
    if (g.startY - e.clientY >= SWIPE_UP_THRESHOLD) {
      g.triggered = true;
      callbacksRef.current.onOpenDrawer();
    }
  };

  const handleDrawerPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const g = drawerGestureRef.current;
    if (g.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (g.triggered) {
      // Swipe-up already opened the drawer; suppress any trailing synthetic click.
      e.preventDefault();
    }
    drawerGestureRef.current.pointerId = null;
  };

  const handleDrawerClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (drawerGestureRef.current.triggered) {
      drawerGestureRef.current.triggered = false;
      return;
    }
    callbacksRef.current.onOpenDrawer();
  };

  const handleDrawerPointerCancel = (
    e: React.PointerEvent<HTMLButtonElement>,
  ) => {
    if (drawerGestureRef.current.pointerId === e.pointerId) {
      drawerGestureRef.current.pointerId = null;
      drawerGestureRef.current.triggered = false;
    }
  };

  const isRightHanded = joystickSide === 'right';

  return (
    <div className="fixed inset-0 z-20 pointer-events-none select-none">
      {/* Non-joystick viewport half: desktop mouse left-hold beam fire + celestial body tap inspection */}
      <div
        role="presentation"
        aria-hidden="true"
        onPointerDown={handleBeamMouseZonePointerDown}
        onPointerMove={handleBeamMouseZonePointerMove}
        onPointerUp={handleBeamMouseZonePointerUpOrCancel}
        onPointerCancel={handleBeamMouseZonePointerUpOrCancel}
        onLostPointerCapture={handleBeamMouseZonePointerUpOrCancel}
        className={`fixed inset-y-0 w-1/2 ${
          isRightHanded ? 'left-0' : 'right-0'
        } ${enabled ? 'pointer-events-auto' : 'pointer-events-none'}`}
      />

      {/* Full-height dynamic virtual joystick half (Right by default, swappable in Options) */}
      <div
        role="presentation"
        aria-label="Virtual flight joystick area"
        onPointerDown={handleZonePointerDown}
        onPointerMove={handleZonePointerMove}
        onPointerUp={handleZonePointerUpOrCancel}
        onPointerCancel={handleZonePointerUpOrCancel}
        className={`fixed inset-y-0 w-1/2 touch-none ${
          isRightHanded ? 'right-0' : 'left-0'
        } ${enabled ? 'pointer-events-auto' : 'pointer-events-none'}`}
      />

      {/* Top-Right Compact Passive Drones, Cruise Toggle & Cruise Fuel HUD Cluster */}
      <div className="fixed top-[max(0.85rem,env(safe-area-inset-top,14px))] right-3.5 sm:right-5 pointer-events-auto flex flex-col items-end gap-1.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={onTogglePassiveMining}
            aria-pressed={passiveMiningEnabled}
            aria-label={
              passiveMiningEnabled
                ? 'Disable passive drone mining and proximity scooping (P)'
                : 'Enable passive drone mining and proximity scooping (P)'
            }
            title={
              passiveMiningEnabled
                ? 'Passive drones & scooping ON (P to toggle)'
                : 'Passive drones & scooping OFF (P to toggle)'
            }
            className={`min-h-[44px] px-2.5 sm:px-3 py-1.5 rounded-full border backdrop-blur-md transition-all duration-150 active:scale-[0.96] flex items-center gap-1.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 cursor-pointer ${
              passiveMiningEnabled
                ? 'border-amber-400/75 bg-[#241708]/88 text-amber-100 shadow-[0_0_16px_rgba(245,158,11,0.18)]'
                : 'border-slate-700/85 bg-ui-header/84 hover:bg-ui-control/92 text-slate-400'
            }`}
          >
            <Cpu
              className={`w-3.5 h-3.5 shrink-0 ${
                passiveMiningEnabled ? 'text-amber-300' : 'text-slate-500'
              }`}
            />
            <span className="font-mono text-[10.5px] sm:text-[11px] font-medium tracking-wide whitespace-nowrap">
              DRONES {passiveMiningEnabled ? 'ON' : 'OFF'}
            </span>
          </button>
          {(() => {
            const isSafeCapped = cruiseActive && cruiseCapReason !== 'NONE';
            const isFuelEmpty = cruiseFuel <= 0.05;
            const capLabel =
              cruiseCapReason === 'STAR_PROXIMITY'
                ? 'STAR'
                : cruiseCapReason === 'ASTEROID_BELT'
                  ? 'BELT'
                  : 'HULL';
            return (
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={onToggleCruise}
                aria-pressed={cruiseActive}
                aria-label={
                  isFuelEmpty
                    ? 'Cruise fuel depleted'
                    : cruiseActive
                      ? 'Disengage cruise mode'
                      : 'Engage cruise mode'
                }
                className={`min-h-[44px] px-3 sm:px-3.5 py-1.5 rounded-full border backdrop-blur-md transition-all duration-150 active:scale-[0.96] flex items-center gap-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 cursor-pointer ${
                  isFuelEmpty
                    ? 'border-rose-500/75 bg-rose-950/70 text-rose-100 shadow-[0_0_16px_rgba(244,63,94,0.18)]'
                    : isSafeCapped
                      ? 'border-amber-400/85 bg-amber-950/75 text-amber-50 shadow-[0_0_18px_rgba(251,191,36,0.2)]'
                      : cruiseActive
                        ? 'border-sky-400/90 bg-ui-accent-bg/90 text-sky-50 shadow-[0_0_20px_rgba(56,189,248,0.22)]'
                        : 'border-slate-700/85 bg-ui-header/84 hover:bg-ui-control/92 text-slate-200'
                }`}
              >
                <Gauge
                  className={`w-4 h-4 shrink-0 ${
                    isFuelEmpty
                      ? 'text-rose-300'
                      : isSafeCapped
                        ? 'text-amber-300'
                        : cruiseActive
                          ? 'text-sky-300'
                          : 'text-slate-400'
                  }`}
                />
                <div className="flex flex-col sm:flex-row sm:items-center sm:gap-1.5 text-left leading-tight font-mono tabular-nums whitespace-nowrap">
                  <span className="text-[10.5px] sm:text-[11px] font-medium tracking-wide">
                    {isFuelEmpty
                      ? 'CRUISE EMPTY'
                      : isSafeCapped
                        ? `SAFE · ${capLabel}`
                        : `CRUISE ${cruiseActive ? (cruiseToggled ? 'ON' : 'BOOST') : 'OFF'}`}
                  </span>
                  <span
                    aria-hidden="true"
                    className="hidden sm:inline text-slate-500 text-[11px]"
                  >
                    ·
                  </span>
                  <span
                    ref={speedReadoutRef}
                    className={`text-[10px] sm:text-[11px] ${
                      isFuelEmpty
                        ? 'text-rose-200/85'
                        : isSafeCapped
                          ? 'text-amber-200'
                          : cruiseActive
                            ? 'text-sky-200'
                            : 'text-slate-400'
                    }`}
                  >
                    0 u/s
                  </span>
                </div>
              </button>
            );
          })()}
        </div>

        {/* Fallback Top-Right Cruise Fuel Bar when Minimap Radar is hidden */}
        {!radarEnabled && (() => {
          const safeMax = Math.max(1, maxCruiseFuel);
          const ratio = Math.max(0, Math.min(1, cruiseFuel / safeMax));
          const pct = Math.round(ratio * 100);
          const isEmpty = cruiseFuel <= 0.05;
          const isLow = !isEmpty && ratio <= LOW_CRUISE_FUEL_RATIO;
          const showQuickRefuel =
            Boolean(onQuickRefuel) &&
            (isEmpty || isLow) &&
            cruiseFuel < safeMax - 0.05 &&
            (fuelCellsInCargo > 0 || heliumInCargo > 0 || hydrogenInCargo > 0);
          const quickItemId: RefuelItemId =
            fuelCellsInCargo > 0
              ? 'cruise_fuel_cell'
              : heliumInCargo > 0
                ? 'helium'
                : 'hydrogen';
          const quickLabel =
            quickItemId === 'cruise_fuel_cell'
              ? `REFUEL CELL (+${CRUISE_FUEL_CELL_GAIN}u)`
              : quickItemId === 'helium'
                ? `BURN He (+${RAW_HELIUM_FUEL_GAIN}u)`
                : `BURN H2 (+${RAW_HYDROGEN_FUEL_GAIN}u)`;

          return (
            <div className="flex items-center gap-1.5">
              {showQuickRefuel && onQuickRefuel && (
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => onQuickRefuel(quickItemId)}
                  aria-label={`Quick refuel using ${
                    quickItemId === 'cruise_fuel_cell'
                      ? 'Cruise Fuel Cell'
                      : quickItemId === 'helium'
                        ? 'Raw Helium'
                        : 'Raw Hydrogen'
                  }`}
                  className={`px-2.5 py-1 rounded-full border backdrop-blur-md font-mono text-[10px] font-semibold tracking-wide inline-flex items-center gap-1 transition-all active:scale-[0.96] cursor-pointer whitespace-nowrap shadow-md ${
                    quickItemId === 'cruise_fuel_cell'
                      ? 'border-cyan-400/80 bg-cyan-950/85 hover:bg-cyan-900/90 text-cyan-100'
                      : quickItemId === 'helium'
                        ? 'border-yellow-400/80 bg-yellow-950/85 hover:bg-yellow-900/90 text-yellow-100'
                        : 'border-amber-400/80 bg-amber-950/85 hover:bg-amber-900/90 text-amber-100'
                  }`}
                >
                  <Fuel className="w-3 h-3 shrink-0" />
                  <span>{quickLabel}</span>
                </button>
              )}

              <div
                aria-label={`Cruise fuel ${Math.round(cruiseFuel)} of ${safeMax} units`}
                className={`px-2.5 py-1 rounded-full border backdrop-blur-md flex items-center gap-2 font-mono text-[10px] tabular-nums whitespace-nowrap ${
                  isEmpty
                    ? 'border-rose-500/75 bg-rose-950/75 text-rose-200 animate-pulse'
                    : isLow
                      ? 'border-amber-400/70 bg-[#241606]/84 text-amber-200'
                      : 'border-slate-700/80 bg-ui-header/80 text-slate-300'
                }`}
              >
                <Fuel
                  className={`w-3 h-3 shrink-0 ${
                    isEmpty
                      ? 'text-rose-400'
                      : isLow
                        ? 'text-amber-300'
                        : 'text-amber-400'
                  }`}
                />
                <div className="w-16 sm:w-20 h-1.5 rounded-full bg-slate-900/90 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-150 ${
                      isEmpty
                        ? 'bg-rose-500'
                        : isLow
                          ? 'bg-amber-500'
                          : 'bg-gradient-to-r from-amber-400 to-yellow-300'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <span className="font-medium">
                  {Math.round(cruiseFuel)}/{safeMax}u
                </span>
              </div>
            </div>
          );
        })()}
      </div>

      {/* Subtle idle joystick anchor cue on whichever side is active */}
      <div
        ref={idleHintRef}
        className={`fixed bottom-[max(1.35rem,env(safe-area-inset-bottom,22px))] flex items-center gap-2 text-slate-400/70 transition-opacity duration-150 pointer-events-none ${
          isRightHanded
            ? 'right-4 sm:right-6 flex-row-reverse text-right'
            : 'left-4 sm:left-6 flex-row text-left'
        }`}
      >
        <div className="w-9 h-9 rounded-full border border-dashed border-slate-500/45 flex items-center justify-center bg-ui-base/55">
          <Compass className="w-4 h-4 text-slate-400/80" />
        </div>
        <div className="text-[10px] font-mono leading-tight tracking-wide hidden sm:block">
          <div className="text-slate-300/75">THRUST</div>
          <div className="text-slate-500">Touch · WASD</div>
        </div>
      </div>

      {/* Dynamic floating virtual joystick visual */}
      <div
        ref={baseElRef}
        className="fixed top-0 left-0 w-0 h-0 pointer-events-none opacity-0 transition-opacity duration-150 will-change-transform"
        style={{ transform: 'translate3d(-9999px, -9999px, 0) scale(0.92)' }}
      >
        <div
          className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full border border-sky-400/50 bg-ui-base/55 flex items-center justify-center"
          style={{
            width: `${JOYSTICK_MAX_RADIUS * 2}px`,
            height: `${JOYSTICK_MAX_RADIUS * 2}px`,
          }}
        >
          <div
            className="rounded-full border border-slate-400/25"
            style={{
              width: `${JOYSTICK_MAX_RADIUS * 2 * JOYSTICK_DEADZONE * 2.1}px`,
              height: `${JOYSTICK_MAX_RADIUS * 2 * JOYSTICK_DEADZONE * 2.1}px`,
            }}
          />
          <span className="absolute top-1.5 left-1/2 -translate-x-1/2 w-px h-2 bg-sky-400/40" />
          <span className="absolute bottom-1.5 left-1/2 -translate-x-1/2 w-px h-2 bg-sky-400/40" />
          <span className="absolute left-1.5 top-1/2 -translate-y-1/2 h-px w-2 bg-sky-400/40" />
          <span className="absolute right-1.5 top-1/2 -translate-y-1/2 h-px w-2 bg-sky-400/40" />
        </div>

        <div
          ref={knobElRef}
          className="absolute -translate-x-1/2 -translate-y-1/2 will-change-transform"
        >
          <div className="w-12 h-12 -ml-6 -mt-6 rounded-full border-2 border-sky-300/90 bg-sky-400/25 flex items-center justify-center shadow-[0_0_20px_rgba(56,189,248,0.28)]">
            <div className="w-2.5 h-2.5 rounded-full bg-sky-200" />
          </div>
        </div>
      </div>

      {/* Context-Aware In-Flight Sensor Pulse Pill (positioned cleanly above the Ammo toggle & Beam/Weapon cluster) */}
      {enabled &&
        (scanSummary.unscannedInRangeCount > 0 || scanSummary.isPulseActive) && (
          <div
            className={`fixed bottom-[max(8.75rem,calc(env(safe-area-inset-bottom,20px)+124px))] pointer-events-auto ${
              isRightHanded ? 'left-3.5 sm:left-6' : 'right-3.5 sm:right-6'
            }`}
          >
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={onTriggerScan}
              aria-label={
                scanSummary.isPulseActive
                  ? 'Sensor pulse scanning in progress'
                  : scanSummary.unscannedInRangeCount === 1 &&
                      scanSummary.closestUnscannedName
                    ? `Scan ${scanSummary.closestUnscannedName}`
                    : `Scan ${scanSummary.unscannedInRangeCount} targets in sensor range`
              }
              className={`min-h-[44px] max-w-[240px] sm:max-w-[290px] px-3 sm:px-3.5 py-1.5 rounded-full border backdrop-blur-md transition-all duration-150 active:scale-[0.96] flex items-center gap-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 cursor-pointer ${
                scanSummary.isPulseActive
                  ? 'border-cyan-300/90 bg-[#072636]/92 text-cyan-50 shadow-[0_0_22px_rgba(34,211,238,0.28)]'
                  : 'border-cyan-400/75 bg-[#061C2B]/88 hover:bg-[#0B2A3E]/95 text-cyan-50 shadow-[0_0_18px_rgba(34,211,238,0.18)]'
              }`}
            >
              <Radar
                className={`w-4 h-4 shrink-0 ${
                  scanSummary.isPulseActive
                    ? 'text-cyan-200 animate-spin'
                    : 'text-cyan-300'
                }`}
              />
              <div className="min-w-0 flex flex-col text-left leading-tight font-mono tabular-nums">
                <span className="text-[10.5px] sm:text-[11px] font-medium tracking-wide text-cyan-100 whitespace-nowrap">
                  {scanSummary.isPulseActive
                    ? 'PULSE ACTIVE'
                    : 'SCAN IN RANGE'}
                </span>
                <span className="text-[9.5px] sm:text-[10px] text-cyan-300/90 truncate">
                  {scanSummary.isPulseActive
                    ? 'Analyzing contacts…'
                    : scanSummary.unscannedInRangeCount === 1 &&
                        scanSummary.closestUnscannedName
                      ? scanSummary.closestUnscannedName
                      : `${scanSummary.unscannedInRangeCount} Targets · ${
                          scanSummary.closestUnscannedName ?? 'Signal'
                        }`}
                </span>
              </div>
            </button>
          </div>
        )}

      {/* Opposite-Thumb Circular Hold-to-Fire Mining Beam & Primary Weapons Controls (bottom-left by default, mirrors when joystick is on Left) */}
      {(() => {
        const isOvercharge = weaponAmmoMode === 'OVERCHARGE' && weaponAmmoInCargo > 0;
        return (
          <div
            className={`fixed bottom-[max(1.25rem,env(safe-area-inset-bottom,20px))] flex flex-col gap-2 pointer-events-none ${
              isRightHanded
                ? 'left-4 sm:left-6 items-start text-left'
                : 'right-4 sm:right-6 items-end text-right'
            }`}
          >
            {/* Ammo Mode Toggle Pill (Standard ∞ ↔ Overcharge Rounds) stacked above Beam/Weapon buttons */}
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={onToggleWeaponAmmoMode}
              aria-pressed={isOvercharge}
              aria-label={
                isOvercharge
                  ? `Overcharge Rounds armed (${weaponAmmoInCargo} left). Press R to switch to Standard fire.`
                  : weaponAmmoInCargo > 0
                    ? `Standard unlimited fire. ${weaponAmmoInCargo} Overcharge Rounds ready. Press R to arm.`
                    : 'Standard unlimited fire. Craft Overcharge Rounds at the Outpost Refinery.'
              }
              title={
                isOvercharge
                  ? `Overcharge Mode (+40% DMG, -35% heat) · ${weaponAmmoInCargo} rounds (R to toggle)`
                  : weaponAmmoInCargo > 0
                    ? `Standard Mode (∞) · ${weaponAmmoInCargo} Overcharge Rounds ready (R to arm)`
                    : 'Standard Mode (∞) · Craft Overcharge Rounds at Refinery (R)'
              }
              className={`pointer-events-auto min-h-[34px] px-3 py-1 rounded-full border backdrop-blur-md transition-all duration-150 active:scale-[0.95] inline-flex items-center gap-1.5 leading-none font-mono tabular-nums cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 ${
                isOvercharge
                  ? 'border-amber-400/85 bg-[#2C1406]/92 text-amber-100 shadow-[0_0_16px_rgba(251,146,60,0.28)]'
                  : weaponAmmoInCargo > 0
                    ? 'border-amber-400/45 bg-ui-header/86 hover:bg-[#22170D]/92 hover:border-amber-300/75 text-slate-200'
                    : 'border-slate-700/80 bg-ui-header/78 hover:bg-ui-control/88 text-slate-400'
              }`}
            >
              <Zap
                className={`w-3.5 h-3.5 shrink-0 ${
                  isOvercharge
                    ? 'text-amber-300'
                    : weaponAmmoInCargo > 0
                      ? 'text-amber-400/80'
                      : 'text-slate-500'
                }`}
              />
              <span className="text-[10px] font-semibold tracking-wider whitespace-nowrap">
                {isOvercharge ? 'OVC' : 'STD ∞'}
              </span>
              <span aria-hidden="true" className="text-slate-600 text-[10px]">
                ·
              </span>
              <span
                className={`text-[10px] whitespace-nowrap ${
                  isOvercharge
                    ? 'text-amber-200'
                    : weaponAmmoInCargo > 0
                      ? 'text-amber-300/85'
                      : 'text-slate-500'
                }`}
              >
                {weaponAmmoInCargo > 0 ? `${weaponAmmoInCargo} rds` : '0 rds'}
              </span>
            </button>

            <div
              className={`flex items-center gap-2.5 ${
                isRightHanded ? 'flex-row' : 'flex-row-reverse'
              }`}
            >
              <button
                type="button"
                onPointerDown={handleBeamButtonPointerDown}
                onPointerUp={handleBeamButtonPointerUpOrCancel}
                onPointerCancel={handleBeamButtonPointerUpOrCancel}
                onLostPointerCapture={handleBeamButtonPointerUpOrCancel}
                onContextMenu={(e) => e.preventDefault()}
                aria-pressed={miningBeamActive}
                aria-disabled={isDocked}
                aria-label={
                  isDocked
                    ? 'Mining beam unavailable while docked'
                    : 'Hold to fire mining beam'
                }
                className={`pointer-events-auto relative w-[62px] h-[62px] sm:w-[66px] sm:h-[66px] rounded-full border backdrop-blur-md touch-none select-none transition-all duration-150 flex flex-col items-center justify-center gap-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 ${
                  isDocked
                    ? 'border-slate-700/70 bg-ui-header/72 text-slate-500 cursor-not-allowed opacity-60'
                    : miningBeamActive
                      ? 'border-amber-300 bg-[#2C1406]/94 text-amber-50 scale-[0.95] shadow-[0_0_26px_rgba(251,146,60,0.48)] cursor-pointer'
                      : 'border-amber-400/55 bg-ui-header/86 hover:bg-[#171928]/92 hover:border-amber-300/80 text-amber-100 shadow-[0_0_16px_rgba(245,158,11,0.14)] cursor-pointer'
                }`}
              >
                {miningBeamActive && !isDocked && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute -inset-1 rounded-full border border-amber-300/65 animate-ping"
                  />
                )}
                <MiningBeamIcon
                  className={`w-5 h-5 shrink-0 transition-transform duration-150 ${
                    isDocked
                      ? 'text-slate-500'
                      : miningBeamActive
                        ? 'text-amber-200 scale-110'
                        : 'text-amber-300'
                  }`}
                />
                <span className="font-mono text-[9px] font-medium tracking-[0.14em] leading-none">
                  {miningBeamActive && !isDocked ? 'ACTIVE' : 'BEAM'}
                </span>
              </button>

              {/* Primary Weapons Hold-to-Fire Button with Capacitor Heat Ring */}
              <button
                type="button"
                onPointerDown={handleWeaponButtonPointerDown}
                onPointerUp={handleWeaponButtonPointerUpOrCancel}
                onPointerCancel={handleWeaponButtonPointerUpOrCancel}
                onLostPointerCapture={handleWeaponButtonPointerUpOrCancel}
                onContextMenu={(e) => e.preventDefault()}
                aria-pressed={weaponFiring}
                aria-disabled={isDocked}
                aria-label={
                  isDocked
                    ? 'Primary weapons unavailable while docked'
                    : weaponOverheated
                      ? `${weaponShortLabel} overheated — cooling down`
                      : isOvercharge
                        ? `Hold to fire Overcharge ${weaponShortLabel} (${weaponAmmoInCargo} rounds)`
                        : `Hold to fire ${weaponShortLabel}`
                }
                className={`pointer-events-auto relative w-[62px] h-[62px] sm:w-[66px] sm:h-[66px] rounded-full border backdrop-blur-md touch-none select-none transition-all duration-150 flex flex-col items-center justify-center gap-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-400 ${
                  isDocked
                    ? 'border-slate-700/70 bg-ui-header/72 text-slate-500 cursor-not-allowed opacity-60'
                    : weaponOverheated
                      ? 'border-rose-400/85 bg-[#2A0A12]/94 text-rose-200 cursor-pointer shadow-[0_0_20px_rgba(244,63,94,0.34)]'
                      : isOvercharge
                        ? weaponFiring
                          ? 'border-amber-300 bg-[#331606]/95 text-amber-50 scale-[0.95] shadow-[0_0_28px_rgba(251,146,60,0.55)] cursor-pointer'
                          : 'border-amber-400/75 bg-[#241307]/90 hover:bg-[#301909]/95 hover:border-amber-300 text-amber-100 shadow-[0_0_18px_rgba(251,146,60,0.22)] cursor-pointer'
                        : weaponFiring
                          ? 'border-rose-300 bg-[#290B16]/94 text-rose-50 scale-[0.95] shadow-[0_0_26px_rgba(251,113,133,0.48)] cursor-pointer'
                          : 'border-rose-400/55 bg-ui-header/86 hover:bg-[#1E1422]/92 hover:border-rose-300/80 text-rose-100 shadow-[0_0_16px_rgba(244,63,94,0.14)] cursor-pointer'
                }`}
              >
                {/* Thermal capacitor heat progress ring */}
                {!isDocked && weaponHeat > 0.01 && (
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 68 68"
                    className="pointer-events-none absolute -inset-0.5 w-[calc(100%+4px)] h-[calc(100%+4px)] -rotate-90"
                  >
                    <circle
                      cx="34"
                      cy="34"
                      r="31"
                      fill="none"
                      stroke={
                        weaponOverheated
                          ? '#FB7185'
                          : isOvercharge
                            ? OVERCHARGE_ACCENT_COLOR
                            : weaponAccentColor
                      }
                      strokeWidth="2.6"
                      strokeLinecap="round"
                      strokeDasharray={`${Math.round(2 * Math.PI * 31 * Math.min(1, weaponHeat))} ${Math.round(2 * Math.PI * 31)}`}
                      opacity={weaponOverheated ? 0.95 : 0.85}
                    />
                  </svg>
                )}
                <Crosshair
                  className={`w-5 h-5 shrink-0 transition-transform duration-150 ${
                    isDocked
                      ? 'text-slate-500'
                      : weaponOverheated
                        ? 'text-rose-400 animate-pulse'
                        : isOvercharge
                          ? weaponFiring
                            ? 'text-amber-200 scale-110'
                            : 'text-amber-300'
                          : weaponFiring
                            ? 'text-rose-200 scale-110'
                            : 'text-rose-300'
                  }`}
                />
                <span className="font-mono text-[8.5px] font-medium tracking-[0.12em] leading-none">
                  {weaponOverheated
                    ? 'COOL'
                    : weaponFiring && !isDocked
                      ? isOvercharge
                        ? 'OVC'
                        : 'FIRE'
                      : isOvercharge
                        ? 'OVC'
                        : 'WEAP'}
                </span>
              </button>

              <div className="text-[10px] font-mono leading-tight tracking-wide hidden sm:block text-slate-400/70">
                <div
                  className={
                    isDocked
                      ? 'text-slate-500'
                      : weaponOverheated
                        ? 'text-rose-300'
                        : weaponFiring
                          ? weaponAmmoMode === 'OVERCHARGE'
                            ? 'text-amber-200'
                            : 'text-rose-200'
                          : miningBeamActive
                            ? 'text-amber-200'
                            : 'text-slate-300/75'
                  }
                >
                  {weaponOverheated
                    ? 'WEAPONS COOLING'
                    : weaponFiring
                      ? weaponAmmoMode === 'OVERCHARGE'
                        ? `OVC · ${weaponShortLabel.toUpperCase()}`
                        : weaponShortLabel.toUpperCase()
                      : miningBeamActive
                        ? 'MINING BEAM'
                        : 'BEAM · WEAP'}
                </div>
                <div className="text-slate-500">
                  {isDocked ? 'Docked' : 'F Beam · G Fire · R Ammo'}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Minimal Bottom-Center Ship OS App Drawer Trigger (tap or swipe up) */}
      <div className="fixed bottom-[max(1.25rem,env(safe-area-inset-bottom,20px))] left-1/2 -translate-x-1/2 pointer-events-auto">
        <button
          type="button"
          onPointerDown={handleDrawerPointerDown}
          onPointerMove={handleDrawerPointerMove}
          onPointerUp={handleDrawerPointerUp}
          onPointerCancel={handleDrawerPointerCancel}
          onClick={handleDrawerClick}
          aria-label="Open Ship OS App Drawer"
          className="min-w-[48px] min-h-[48px] flex items-center justify-center rounded-lg bg-transparent text-slate-200/85 hover:text-white active:scale-90 active:opacity-70 transition-all duration-150 touch-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 cursor-pointer"
        >
          <LayoutGrid className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
});
