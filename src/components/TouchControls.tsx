import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  CloudRain,
  Lightbulb,
  Power,
  Volume2,
} from 'lucide-react';
import { ButtonSize, ControlStyle, GearValue } from '../types/game';

interface TouchControlsProps {
  controlStyle: ControlStyle;
  buttonSize: ButtonSize;
  steeringSensitivity: number;
  gear: GearValue;
  headlightsOn: boolean;
  handbrakeOn: boolean;
  engineRunning?: boolean;
  wipersOn?: boolean;
  hazardOn?: boolean;
  leftIndicatorOn?: boolean;
  rightIndicatorOn?: boolean;
  isRaining?: boolean;
  steeringAngle: number;
  isCompactPortrait?: boolean;
  isShortLandscape?: boolean;
  isRotatedLandscape?: boolean;
  onUserGesture?: () => void;
  onSteerChange: (val: number) => void;
  onThrottle: (active: boolean) => void;
  onBrake: (active: boolean) => void;
  onReverse: (active: boolean) => void;
  onHorn: (active: boolean) => void;
  onToggleHeadlights: () => void;
  onToggleHandbrake: () => void;
  onToggleEngine?: () => void;
  onToggleWipers?: () => void;
  onToggleHazards?: () => void;
  onToggleLeftIndicator?: () => void;
  onToggleRightIndicator?: () => void;
  onShiftGear: (gear: GearValue) => void;
}

const GEARS: GearValue[] = ['R', 'N', '1', '2', '3', '4', '5'];

function suppressBrowserGestures(e: React.SyntheticEvent) {
  e.preventDefault();
}

export const TouchControls: React.FC<TouchControlsProps> = ({
  controlStyle,
  buttonSize,
  steeringSensitivity,
  gear,
  headlightsOn,
  handbrakeOn,
  engineRunning = true,
  wipersOn = false,
  hazardOn = false,
  leftIndicatorOn = false,
  rightIndicatorOn = false,
  isRaining = false,
  steeringAngle,
  isCompactPortrait = false,
  isShortLandscape = false,
  isRotatedLandscape = false,
  onUserGesture,
  onSteerChange,
  onThrottle,
  onBrake,
  onReverse,
  onHorn,
  onToggleHeadlights,
  onToggleHandbrake,
  onToggleEngine,
  onToggleWipers,
  onToggleHazards,
  onToggleLeftIndicator,
  onToggleRightIndicator,
  onShiftGear,
}) => {
  // Store callbacks in a ref so parent HUD re-renders (15Hz) NEVER trigger useEffect cleanup
  // and NEVER accidentally release held gas/brake/horn/steering pointers!
  const cbRef = useRef({
    onUserGesture,
    onSteerChange,
    onThrottle,
    onBrake,
    onReverse,
    onHorn,
  });
  cbRef.current = {
    onUserGesture,
    onSteerChange,
    onThrottle,
    onBrake,
    onReverse,
    onHorn,
  };

  // Multi-pointer tracking Sets so simultaneous steering + gas + brake + horn never conflict!
  const wheelRef = useRef<HTMLDivElement | null>(null);
  const wheelPointerId = useRef<number | null>(null);
  const joystickRef = useRef<HTMLDivElement | null>(null);
  const joystickPointerId = useRef<number | null>(null);

  const leftPointers = useRef<Set<number>>(new Set());
  const rightPointers = useRef<Set<number>>(new Set());
  const gasPointers = useRef<Set<number>>(new Set());
  const brakePointers = useRef<Set<number>>(new Set());
  const revPointers = useRef<Set<number>>(new Set());
  const hornPointers = useRef<Set<number>>(new Set());

  const [leftHeld, setLeftHeld] = useState(false);
  const [rightHeld, setRightHeld] = useState(false);
  const [gasHeld, setGasHeld] = useState(false);
  const [brakeHeld, setBrakeHeld] = useState(false);
  const [revHeld, setRevHeld] = useState(false);
  const [hornHeld, setHornHeld] = useState(false);
  const [wheelVisualDeg, setWheelVisualDeg] = useState(0);
  const [joyOffset, setJoyOffset] = useState<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });

  const emitSteer = useCallback((rawNorm: number) => {
    const clamped = Math.max(-1, Math.min(1, rawNorm));
    cbRef.current.onSteerChange(clamped);
  }, []);

  // Safety reset ONLY on real window blur, tab hidden, or component unmount
  const resetAllInputs = useCallback(() => {
    wheelPointerId.current = null;
    joystickPointerId.current = null;
    leftPointers.current.clear();
    rightPointers.current.clear();
    gasPointers.current.clear();
    brakePointers.current.clear();
    revPointers.current.clear();
    hornPointers.current.clear();
    setLeftHeld(false);
    setRightHeld(false);
    setGasHeld(false);
    setBrakeHeld(false);
    setRevHeld(false);
    setHornHeld(false);
    setWheelVisualDeg(0);
    setJoyOffset({ x: 0, y: 0, active: false });
    cbRef.current.onSteerChange(0);
    cbRef.current.onThrottle(false);
    cbRef.current.onBrake(false);
    cbRef.current.onReverse(false);
    cbRef.current.onHorn(false);
  }, []);

  useEffect(() => {
    const onBlur = () => resetAllInputs();
    const onVis = () => {
      if (document.visibilityState === 'hidden') resetAllInputs();
    };
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVis);
      resetAllInputs();
    };
  }, [resetAllInputs]);

  // Reset steering visual only when user actually changes steering style
  useEffect(() => {
    wheelPointerId.current = null;
    joystickPointerId.current = null;
    leftPointers.current.clear();
    rightPointers.current.clear();
    setLeftHeld(false);
    setRightHeld(false);
    setWheelVisualDeg(0);
    setJoyOffset({ x: 0, y: 0, active: false });
    cbRef.current.onSteerChange(0);
  }, [controlStyle]);

  const safeCapture = (el: HTMLElement, id: number) => {
    try {
      el.setPointerCapture(id);
    } catch {
      // Ignore synthetic/non-active pointer capture errors
    }
  };

  const safeRelease = (el: HTMLElement, id: number) => {
    try {
      if (el.hasPointerCapture(id)) el.releasePointerCapture(id);
    } catch {
      // noop
    }
  };

  // --- Style 1: Steering Wheel (supports CSS 90° virtual landscape!) ---
  const updateWheelFromClient = (clientX: number, clientY: number) => {
    const el = wheelRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    // In rotate(90deg) CSS container, visual right maps to screen +Y!
    const raw = isRotatedLandscape
      ? (clientY - cy) / (rect.height * 0.5)
      : (clientX - cx) / (rect.width * 0.5);
    const scaled = Math.max(-1, Math.min(1, raw * steeringSensitivity));
    setWheelVisualDeg(scaled * 110);
    emitSteer(scaled);
  };

  const handleWheelDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    cbRef.current.onUserGesture?.();
    if (wheelPointerId.current !== null) return;
    wheelPointerId.current = e.pointerId;
    safeCapture(e.currentTarget, e.pointerId);
    updateWheelFromClient(e.clientX, e.clientY);
  };
  const handleWheelMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (wheelPointerId.current !== e.pointerId) return;
    e.preventDefault();
    updateWheelFromClient(e.clientX, e.clientY);
  };
  const handleWheelUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (wheelPointerId.current !== e.pointerId) return;
    safeRelease(e.currentTarget, e.pointerId);
    wheelPointerId.current = null;
    setWheelVisualDeg(0);
    emitSteer(0);
  };

  // --- Style 3: Circular Rotating Touch Joystick (supports CSS 90° virtual landscape!) ---
  const updateJoystick = (clientX: number, clientY: number) => {
    const el = joystickRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = (isRotatedLandscape ? rect.height : rect.width) * 0.34;
    const screenDx = clientX - cx;
    const screenDy = clientY - cy;
    let dx = isRotatedLandscape ? screenDy : screenDx;
    let dy = isRotatedLandscape ? -screenDx : screenDy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR && dist > 0) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    const normX = Math.max(-1, Math.min(1, (dx / maxR) * steeringSensitivity));
    setJoyOffset({ x: dx, y: dy, active: true });
    emitSteer(normX);
  };

  const handleJoyDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    cbRef.current.onUserGesture?.();
    if (joystickPointerId.current !== null) return;
    joystickPointerId.current = e.pointerId;
    safeCapture(e.currentTarget, e.pointerId);
    updateJoystick(e.clientX, e.clientY);
  };
  const handleJoyMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joystickPointerId.current !== e.pointerId) return;
    e.preventDefault();
    updateJoystick(e.clientX, e.clientY);
  };
  const handleJoyUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joystickPointerId.current !== e.pointerId) return;
    safeRelease(e.currentTarget, e.pointerId);
    joystickPointerId.current = null;
    setJoyOffset({ x: 0, y: 0, active: false });
    emitSteer(0);
  };

  // Safe multi-touch instant toggle helper: fires directly on pointerdown so holding
  // Gas/Brake/Steering on another finger NEVER suppresses synthesized click events!
  const bindTapToggle = (action: () => void) => ({
    onContextMenu: suppressBrowserGestures,
    onDragStart: suppressBrowserGestures,
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.stopPropagation();
      cbRef.current.onUserGesture?.();
      action();
    },
    onClick: (e: React.MouseEvent<HTMLButtonElement>) => {
      // Allow keyboard activation (Enter/Space sends detail === 0), ignore duplicate mouse click after pointerdown
      if (e.detail === 0) {
        cbRef.current.onUserGesture?.();
        action();
      }
    },
  });

  // Safe multi-pointer hold helper for Gas, Brake, Reverse, Horn
  const bindHoldButton = (
    setRef: React.MutableRefObject<Set<number>>,
    setVisual: (active: boolean) => void,
    getCb: () => (active: boolean) => void
  ) => ({
    onContextMenu: suppressBrowserGestures,
    onDragStart: suppressBrowserGestures,
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.stopPropagation();
      cbRef.current.onUserGesture?.();
      safeCapture(e.currentTarget, e.pointerId);
      setRef.current.add(e.pointerId);
      setVisual(true);
      getCb()(true);
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.stopPropagation();
      safeRelease(e.currentTarget, e.pointerId);
      if (setRef.current.delete(e.pointerId)) {
        const stillHeld = setRef.current.size > 0;
        setVisual(stillHeld);
        if (!stillHeld) getCb()(false);
      }
    },
    onPointerCancel: (e: React.PointerEvent<HTMLButtonElement>) => {
      if (setRef.current.delete(e.pointerId)) {
        const stillHeld = setRef.current.size > 0;
        setVisual(stillHeld);
        if (!stillHeld) getCb()(false);
      }
    },
    onLostPointerCapture: (e: React.PointerEvent<HTMLButtonElement>) => {
      if (setRef.current.delete(e.pointerId)) {
        const stillHeld = setRef.current.size > 0;
        setVisual(stillHeld);
        if (!stillHeld) getCb()(false);
      }
    },
  });

  const syncArrowSteer = () => {
    const l = leftPointers.current.size > 0;
    const r = rightPointers.current.size > 0;
    setLeftHeld(l);
    setRightHeld(r);
    if (l && !r) emitSteer(-1 * Math.min(1, steeringSensitivity));
    else if (r && !l) emitSteer(1 * Math.min(1, steeringSensitivity));
    else emitSteer(0);
  };

  // Enlarged driving controls (wheel, arrows, pedals) + compact utility cluster above steering
  const sizeScale = buttonSize === 'small' ? 0.88 : buttonSize === 'large' ? 1.12 : 1.0;
  const baseWheel = isShortLandscape ? 124 : isCompactPortrait ? 124 : 152;
  const baseArrow = isShortLandscape ? 62 : isCompactPortrait ? 60 : 76;
  const baseGasH = isShortLandscape ? 88 : isCompactPortrait ? 86 : 114;
  const baseBrakeH = isShortLandscape ? 64 : isCompactPortrait ? 64 : 84;
  const baseRevH = isShortLandscape ? 48 : isCompactPortrait ? 48 : 62;
  const basePedalW = isShortLandscape ? 54 : isCompactPortrait ? 52 : 70;
  const utilPx = isShortLandscape ? 32 : isCompactPortrait ? 32 : 36;

  const wheelPx = Math.round(baseWheel * sizeScale);
  const joyPx = Math.round(baseWheel * sizeScale);
  const arrowPx = Math.round(baseArrow * sizeScale);
  const gasH = Math.round(baseGasH * sizeScale);
  const pedalW = Math.round(basePedalW * sizeScale);
  const brakeH = Math.round(baseBrakeH * sizeScale);
  const revH = Math.round(baseRevH * sizeScale);

  const displayDeg = wheelPointerId.current !== null ? wheelVisualDeg : -steeringAngle * 160;
  const joyAngleDeg = Math.atan2(joyOffset.y, joyOffset.x) * (180 / Math.PI);

  const isTiltMode = controlStyle === 'tilt';

  return (
    <div
      className="safe-area-pad pointer-events-none absolute inset-x-0 bottom-0 z-20 flex items-end justify-between gap-2 px-2 pb-2 sm:px-4 sm:pb-3"
      onContextMenu={suppressBrowserGestures}
    >
      {/* LEFT EDGE RAIL: Utility capsule + selected steering control (hidden completely in Tilt mode) */}
      <div className={`pointer-events-auto flex flex-col items-start gap-1.5 ${isTiltMode ? 'pb-0.5' : ''}`}>
        <div className="flex flex-col gap-1 rounded-xl border border-slate-400/35 bg-[#081224]/88 p-1 shadow-[0_6px_18px_rgba(2,6,23,0.72)]">
          {/* Top micro-row: Turn Indicators & Hazards */}
          <div className="flex items-center justify-between gap-1">
            {onToggleLeftIndicator && (
              <button
                type="button"
                {...bindTapToggle(onToggleLeftIndicator)}
                aria-label="Left Turn Indicator"
                title="Left Indicator"
                style={{ width: utilPx + 6, height: utilPx - 4 }}
                className={`game-control flex items-center justify-center rounded-lg border transition active:scale-95 ${
                  leftIndicatorOn
                    ? 'animate-pulse border-emerald-200 bg-emerald-500 text-slate-950'
                    : 'border-slate-600/70 bg-slate-900/90 text-emerald-300'
                }`}
              >
                <ArrowLeft className="pointer-events-none h-3.5 w-3.5" />
              </button>
            )}
            {onToggleHazards && (
              <button
                type="button"
                {...bindTapToggle(onToggleHazards)}
                aria-label="Hazard Lights"
                title="Hazards"
                style={{ width: utilPx + 6, height: utilPx - 4 }}
                className={`game-control flex items-center justify-center rounded-lg border transition active:scale-95 ${
                  hazardOn
                    ? 'animate-pulse border-amber-200 bg-amber-400 text-slate-950'
                    : 'border-slate-600/70 bg-slate-900/90 text-amber-300'
                }`}
              >
                <AlertTriangle className="pointer-events-none h-3.5 w-3.5" />
              </button>
            )}
            {onToggleRightIndicator && (
              <button
                type="button"
                {...bindTapToggle(onToggleRightIndicator)}
                aria-label="Right Turn Indicator"
                title="Right Indicator"
                style={{ width: utilPx + 6, height: utilPx - 4 }}
                className={`game-control flex items-center justify-center rounded-lg border transition active:scale-95 ${
                  rightIndicatorOn
                    ? 'animate-pulse border-emerald-200 bg-emerald-500 text-slate-950'
                    : 'border-slate-600/70 bg-slate-900/90 text-emerald-300'
                }`}
              >
                <ArrowRight className="pointer-events-none h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Bottom micro-row: Engine, Lights, Wipers, Horn */}
          <div className="flex items-center gap-1">
            {onToggleEngine && (
              <button
                type="button"
                {...bindTapToggle(onToggleEngine)}
                aria-label="Engine Start Stop"
                title="Engine"
                style={{ width: utilPx, height: utilPx }}
                className={`game-control flex items-center justify-center rounded-lg border transition active:scale-95 ${
                  engineRunning
                    ? 'border-emerald-300/90 bg-gradient-to-b from-emerald-500 to-emerald-700 text-white'
                    : 'border-rose-300/90 bg-gradient-to-b from-rose-600 to-rose-800 text-white'
                }`}
              >
                <Power className="pointer-events-none h-3.5 w-3.5 sm:h-4 sm:w-4" />
              </button>
            )}
            <button
              type="button"
              {...bindTapToggle(onToggleHeadlights)}
              aria-label="Headlights"
              title="Lights"
              style={{ width: utilPx, height: utilPx }}
              className={`game-control flex items-center justify-center rounded-lg border transition active:scale-95 ${
                headlightsOn
                  ? 'border-amber-200 bg-gradient-to-b from-amber-300 to-amber-500 text-slate-950'
                  : 'border-slate-600/70 bg-slate-900/90 text-slate-100'
              }`}
            >
              <Lightbulb className="pointer-events-none h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </button>
            {onToggleWipers && (
              <button
                type="button"
                {...bindTapToggle(onToggleWipers)}
                aria-label="Windshield Wipers"
                title="Wipers"
                style={{ width: utilPx, height: utilPx }}
                className={`game-control flex items-center justify-center rounded-lg border transition active:scale-95 ${
                  wipersOn
                    ? 'border-cyan-200 bg-gradient-to-b from-sky-400 to-cyan-600 text-slate-950'
                    : isRaining
                    ? 'animate-pulse border-sky-300 bg-sky-900/95 text-sky-200'
                    : 'border-slate-600/70 bg-slate-900/90 text-slate-100'
                }`}
              >
                <CloudRain className="pointer-events-none h-3.5 w-3.5 sm:h-4 sm:w-4" />
              </button>
            )}
            <button
              type="button"
              {...bindHoldButton(hornPointers, setHornHeld, () => cbRef.current.onHorn)}
              aria-label="Horn"
              title="Horn"
              style={{ width: utilPx, height: utilPx }}
              className={`game-control flex items-center justify-center rounded-lg border transition active:scale-95 ${
                hornHeld
                  ? 'scale-95 border-amber-200 bg-gradient-to-b from-amber-300 to-amber-500 text-slate-950'
                  : 'border-slate-600/70 bg-slate-900/90 text-amber-200'
              }`}
            >
              <Volume2 className="pointer-events-none h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </button>
          </div>
        </div>

        {/* Selected Steering Control (Wheel | Buttons | Joystick) — omitted in Tilt mode */}
        {!isTiltMode && (
        <div className="flex items-end gap-1.5">
        {controlStyle === 'wheel' && (
          <div
            ref={wheelRef}
            onContextMenu={suppressBrowserGestures}
            onDragStart={suppressBrowserGestures}
            onPointerDown={handleWheelDown}
            onPointerMove={handleWheelMove}
            onPointerUp={handleWheelUp}
            onPointerCancel={handleWheelUp}
            onLostPointerCapture={handleWheelUp}
            style={{
              width: wheelPx,
              height: wheelPx,
              transform: `rotate(${displayDeg}deg)`,
            }}
            className="game-control flex items-center justify-center rounded-full bg-slate-950/35 shadow-[0_10px_28px_rgba(2,6,23,0.72)]"
          >
            <svg viewBox="0 0 120 120" className="pointer-events-none h-full w-full drop-shadow-md">
              <defs>
                <radialGradient id="wheelHubGrad" cx="38%" cy="32%" r="70%">
                  <stop offset="0%" stopColor="#475569" />
                  <stop offset="65%" stopColor="#1e293b" />
                  <stop offset="100%" stopColor="#090d16" />
                </radialGradient>
                <linearGradient id="spokeGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#64748b" />
                  <stop offset="50%" stopColor="#334155" />
                  <stop offset="100%" stopColor="#0f172a" />
                </linearGradient>
              </defs>
              {/* Outer leather rim */}
              <circle cx="60" cy="60" r="49" fill="none" stroke="#090d16" strokeWidth="17" />
              <circle cx="60" cy="60" r="49" fill="none" stroke="#283548" strokeWidth="13" />
              <circle cx="60" cy="60" r="53" fill="none" stroke="rgba(226,232,240,0.22)" strokeWidth="1.4" />
              {/* Top center alignment stripe */}
              <rect x="57" y="4.5" width="6" height="12" rx="2" fill="#facc15" />
              {/* Metallic sculpted spokes */}
              <path d="M13 54 L46 52 L46 66 L13 62 Z" fill="url(#spokeGrad)" stroke="#0f172a" strokeWidth="1.2" />
              <path d="M107 54 L74 52 L74 66 L107 62 Z" fill="url(#spokeGrad)" stroke="#0f172a" strokeWidth="1.2" />
              <path d="M51 68 L69 68 L66 104 L54 104 Z" fill="url(#spokeGrad)" stroke="#0f172a" strokeWidth="1.2" />
              {/* Center horn pad */}
              <circle cx="60" cy="60" r="18" fill="url(#wheelHubGrad)" stroke="#94a3b8" strokeWidth="2" />
              <circle cx="60" cy="60" r="12" fill="none" stroke="#facc15" strokeWidth="1.6" />
              <text x="60" y="64" textAnchor="middle" fill="#facc15" fontSize="10" fontWeight="900" fontFamily="sans-serif">
                MS
              </text>
            </svg>
          </div>
        )}

        {controlStyle === 'buttons' && (
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onContextMenu={suppressBrowserGestures}
              onDragStart={suppressBrowserGestures}
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                cbRef.current.onUserGesture?.();
                safeCapture(e.currentTarget, e.pointerId);
                leftPointers.current.add(e.pointerId);
                syncArrowSteer();
              }}
              onPointerUp={(e) => {
                e.preventDefault();
                e.stopPropagation();
                safeRelease(e.currentTarget, e.pointerId);
                leftPointers.current.delete(e.pointerId);
                syncArrowSteer();
              }}
              onPointerCancel={(e) => {
                leftPointers.current.delete(e.pointerId);
                syncArrowSteer();
              }}
              onLostPointerCapture={(e) => {
                leftPointers.current.delete(e.pointerId);
                syncArrowSteer();
              }}
              style={{ width: arrowPx, height: arrowPx }}
              aria-label="Steer Left"
              className={`game-control flex items-center justify-center rounded-full border-2 border-slate-200/80 shadow-xl transition-transform ${
                leftHeld ? 'scale-95 bg-amber-500 text-slate-950' : 'bg-slate-950/80 text-white'
              }`}
            >
              <ChevronLeft className="pointer-events-none h-9 w-9 sm:h-11 sm:w-11" />
            </button>
            <button
              type="button"
              onContextMenu={suppressBrowserGestures}
              onDragStart={suppressBrowserGestures}
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                cbRef.current.onUserGesture?.();
                safeCapture(e.currentTarget, e.pointerId);
                rightPointers.current.add(e.pointerId);
                syncArrowSteer();
              }}
              onPointerUp={(e) => {
                e.preventDefault();
                e.stopPropagation();
                safeRelease(e.currentTarget, e.pointerId);
                rightPointers.current.delete(e.pointerId);
                syncArrowSteer();
              }}
              onPointerCancel={(e) => {
                rightPointers.current.delete(e.pointerId);
                syncArrowSteer();
              }}
              onLostPointerCapture={(e) => {
                rightPointers.current.delete(e.pointerId);
                syncArrowSteer();
              }}
              style={{ width: arrowPx, height: arrowPx }}
              aria-label="Steer Right"
              className={`game-control flex items-center justify-center rounded-full border-2 border-slate-200/80 shadow-xl transition-transform ${
                rightHeld ? 'scale-95 bg-amber-500 text-slate-950' : 'bg-slate-950/80 text-white'
              }`}
            >
              <ChevronRight className="pointer-events-none h-9 w-9 sm:h-11 sm:w-11" />
            </button>
          </div>
        )}

        {controlStyle === 'joystick' && (
          <div
            ref={joystickRef}
            onContextMenu={suppressBrowserGestures}
            onDragStart={suppressBrowserGestures}
            onPointerDown={handleJoyDown}
            onPointerMove={handleJoyMove}
            onPointerUp={handleJoyUp}
            onPointerCancel={handleJoyUp}
            onLostPointerCapture={handleJoyUp}
            style={{ width: joyPx, height: joyPx }}
            className="game-control relative flex items-center justify-center rounded-full border-4 border-slate-500/85 bg-slate-950/75 shadow-2xl"
          >
            <div
              className="pointer-events-none absolute inset-1.5 rounded-full border-2 border-dashed border-amber-400/50"
              style={{
                transform: joyOffset.active ? `rotate(${joyAngleDeg}deg)` : 'none',
              }}
            />
            <div className="pointer-events-none h-2.5 w-2.5 rounded-full bg-slate-400/70" />
            <div
              className={`pointer-events-none absolute flex h-11 w-11 items-center justify-center rounded-full border-2 shadow-lg transition-colors ${
                joyOffset.active
                  ? 'border-amber-200 bg-amber-500 text-slate-950'
                  : 'border-slate-300 bg-slate-800/90 text-amber-400'
              }`}
              style={{
                transform: `translate(${joyOffset.x}px, ${joyOffset.y}px)`,
              }}
            >
              <div className="h-3 w-3 rounded-full bg-current" />
            </div>
          </div>
        )}
        </div>
        )}
      </div>

      {/* BOTTOM-CENTER: Metallic Gear Selector (shown on wide screens with clear center room) */}
      {!isCompactPortrait && !isShortLandscape && (
        <div className="pointer-events-auto hidden items-center gap-1 rounded-xl border border-slate-400/50 bg-[#0d1726]/95 p-1 shadow-[0_6px_20px_rgba(2,6,23,0.72)] lg:flex">
          {GEARS.map((g) => (
            <button
              key={g}
              type="button"
              {...bindTapToggle(() => onShiftGear(g))}
              className={`game-control font-telemetry h-8 w-8 rounded-lg text-xs font-extrabold transition ${
                gear === g
                  ? g === 'R'
                    ? 'bg-gradient-to-b from-rose-500 to-rose-700 text-white shadow-inner'
                    : g === 'N'
                    ? 'bg-gradient-to-b from-sky-400 to-blue-600 text-white shadow-inner'
                    : 'bg-gradient-to-b from-emerald-400 to-emerald-600 text-slate-950 shadow-inner'
                  : 'bg-slate-800/95 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {g}
            </button>
          ))}
        </div>
      )}

      {/* RIGHT EDGE RAIL: Compact Handbrake above Reverse + Ribbed Metallic Pedals */}
      <div className="pointer-events-auto flex flex-col items-end gap-1.5">
        <div className="flex items-end gap-1.5 sm:gap-2.5">
          <div className="flex flex-col items-center gap-1.5">
            <button
              type="button"
              {...bindTapToggle(onToggleHandbrake)}
              aria-label="Handbrake"
              style={{ width: Math.round(pedalW * 0.78), height: Math.max(30, utilPx) }}
              className={`game-control font-telemetry flex items-center justify-center rounded-xl border-2 text-xs font-extrabold shadow-lg transition-colors ${
                handbrakeOn
                  ? 'border-rose-300 bg-gradient-to-b from-rose-500 to-rose-700 text-white'
                  : 'border-slate-300/70 bg-gradient-to-b from-slate-800 to-slate-950 text-slate-100'
              }`}
            >
              P
            </button>
            <button
              type="button"
              {...bindHoldButton(revPointers, setRevHeld, () => cbRef.current.onReverse)}
              aria-label="Reverse"
              style={{ width: Math.round(pedalW * 0.78), height: revH }}
              className={`game-control font-telemetry flex flex-col items-center justify-center rounded-xl border-2 text-xs font-extrabold shadow-lg transition-transform ${
                revHeld
                  ? 'scale-95 border-rose-200 bg-gradient-to-b from-rose-500 to-rose-700 text-white'
                  : 'border-rose-400/75 bg-gradient-to-b from-slate-800 to-slate-950 text-rose-300'
              }`}
            >
              <span className="pointer-events-none">R</span>
              <span className="pointer-events-none text-[8px] font-bold">REV</span>
            </button>
          </div>
          <button
            type="button"
            {...bindHoldButton(brakePointers, setBrakeHeld, () => cbRef.current.onBrake)}
            aria-label="Brake Pedal"
            style={{ width: pedalW, height: brakeH }}
            className={`game-control sim-pedal-surface flex flex-col items-center justify-center gap-1.5 rounded-xl border-2 transition-transform ${
              brakeHeld ? 'scale-95 border-rose-300 brightness-110' : 'border-slate-300/80'
            }`}
          >
            <div className={`pointer-events-none h-1.5 w-7 rounded-sm sm:w-9 ${brakeHeld ? 'bg-rose-400' : 'bg-slate-400'}`} />
            <div className="pointer-events-none h-1.5 w-7 rounded-sm bg-slate-400 sm:w-9" />
            <div className="pointer-events-none h-1.5 w-7 rounded-sm bg-slate-400 sm:w-9" />
            <span className="pointer-events-none font-display text-[11px] font-bold tracking-wider text-slate-100">
              Brake
            </span>
          </button>
          <button
            type="button"
            {...bindHoldButton(gasPointers, setGasHeld, () => cbRef.current.onThrottle)}
            aria-label="Accelerator Pedal"
            style={{ width: pedalW, height: gasH }}
            className={`game-control sim-pedal-surface flex flex-col items-center justify-center gap-2 rounded-xl border-2 transition-transform ${
              gasHeld ? 'scale-95 border-emerald-300 brightness-110' : 'border-slate-300/80'
            }`}
          >
            <div className={`pointer-events-none h-1.5 w-7 rounded-sm sm:w-9 ${gasHeld ? 'bg-emerald-300' : 'bg-emerald-400'}`} />
            <div className="pointer-events-none h-1.5 w-7 rounded-sm bg-slate-400 sm:w-9" />
            <div className="pointer-events-none h-1.5 w-7 rounded-sm bg-slate-400 sm:w-9" />
            <div className="pointer-events-none h-1.5 w-7 rounded-sm bg-slate-400 sm:w-9" />
            <span className="pointer-events-none font-display text-[11px] font-bold tracking-wider text-emerald-300">
              Gas
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
