import { MutableRefObject, useCallback, useEffect, useRef } from 'react';
import { spaceAudio } from '../simulation/audio';
import { UniverseState } from '../types/universe';
import { GameScreen } from './cockpitSnapshot';

export interface FlightInputState {
  joyX: number;
  joyY: number;
  keyX: number;
  keyY: number;
  shiftBoostHeld: boolean;
  cruiseToggleQueued: boolean;
  miningBeamHeld: boolean;
  weaponFireHeld: boolean;
}

export interface UseFlightInputParams {
  universeRef: MutableRefObject<UniverseState>;
  screen: GameScreen;
  galaxyModalOpen: boolean;
  onLaunchGame: () => void;
}

/**
 * Owns mutable flight input state (touch joystick, keyboard vector, boost, cruise toggle,
 * mining beam) so high-frequency pointer/key events never trigger React re-renders,
 * plus the Title Screen Enter/Space launch shortcut.
 */
export function useFlightInput({
  universeRef,
  screen,
  galaxyModalOpen,
  onLaunchGame,
}: UseFlightInputParams) {
  const inputRef = useRef<FlightInputState>({
    joyX: 0,
    joyY: 0,
    keyX: 0,
    keyY: 0,
    shiftBoostHeld: false,
    cruiseToggleQueued: false,
    miningBeamHeld: false,
    weaponFireHeld: false,
  });

  const handleJoystickVector = useCallback((x: number, y: number) => {
    inputRef.current.joyX = x;
    inputRef.current.joyY = y;
    if (x !== 0 || y !== 0) {
      spaceAudio.unlock();
    }
  }, []);

  const handleKeyboardVector = useCallback((x: number, y: number) => {
    inputRef.current.keyX = x;
    inputRef.current.keyY = y;
    if (x !== 0 || y !== 0) {
      spaceAudio.unlock();
    }
  }, []);

  const handleShiftBoostChange = useCallback((held: boolean) => {
    inputRef.current.shiftBoostHeld = held;
    if (held) {
      spaceAudio.unlock();
    }
  }, []);

  const handleMiningBeamChange = useCallback((held: boolean) => {
    inputRef.current.miningBeamHeld = held;
    if (held) {
      spaceAudio.unlock();
    }
  }, []);

  const handleWeaponFireChange = useCallback((held: boolean) => {
    inputRef.current.weaponFireHeld = held;
    if (held) {
      spaceAudio.unlock();
    }
  }, []);

  const handleToggleCruise = useCallback(() => {
    inputRef.current.cruiseToggleQueued = true;
    const willEngage = !universeRef.current.ship.cruiseToggled;
    spaceAudio.playCruiseToggle(willEngage);
  }, [universeRef]);

  const resetTransientInput = useCallback(() => {
    inputRef.current.cruiseToggleQueued = false;
    inputRef.current.miningBeamHeld = false;
    inputRef.current.weaponFireHeld = false;
  }, []);

  // Enter / Space shortcut to start from Title Screen (paused while galaxy modal is open)
  useEffect(() => {
    if (screen !== 'TITLE_MENU' || galaxyModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        onLaunchGame();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [screen, galaxyModalOpen, onLaunchGame]);

  return {
    inputRef,
    handleJoystickVector,
    handleKeyboardVector,
    handleShiftBoostChange,
    handleMiningBeamChange,
    handleWeaponFireChange,
    handleToggleCruise,
    resetTransientInput,
  };
}
