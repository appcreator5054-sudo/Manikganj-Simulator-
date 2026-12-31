import { useCallback, useEffect, useRef, useState } from 'react';

export type TiltPermissionState =
  | 'idle'
  | 'granted'
  | 'denied'
  | 'unsupported'
  | 'insecure';

export type TiltSensorStatus =
  | 'idle'
  | 'waiting'
  | 'active'
  | 'no_events'
  | 'permission_required'
  | 'denied'
  | 'unsupported'
  | 'insecure';

interface DeviceOrientationConstructorWithPermission {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const MAX_TILT_DEG = 30;
// Frame-rate-independent smoothing time constants (seconds)
// Returning toward neutral is snappier than turning in to prevent lingering steering drift.
const TAU_TURN_IN_SEC = 0.055;
const TAU_RETURN_SEC = 0.032;
const ABS_FALLBACK_DELAY_MS = 700;
// Allow generous warm-up window on Android Chrome before flagging no_events
const NO_EVENTS_WATCHDOG_MS = 4500;
// Re-attach only if the orientation stream has truly gone silent past this threshold
const STALE_STREAM_MS = 1800;

function getOrientationEventCtor(): DeviceOrientationConstructorWithPermission | null {
  if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) {
    return null;
  }
  return window.DeviceOrientationEvent as unknown as DeviceOrientationConstructorWithPermission;
}

function getScreenOrientationAngle(): number {
  if (typeof window === 'undefined') return 0;
  const apiAngle = window.screen?.orientation?.angle;
  if (typeof apiAngle === 'number' && Number.isFinite(apiAngle)) {
    return ((apiAngle % 360) + 360) % 360;
  }
  const legacyAngle = (window as unknown as { orientation?: number }).orientation;
  if (typeof legacyAngle === 'number' && Number.isFinite(legacyAngle)) {
    return ((legacyAngle % 360) + 360) % 360;
  }
  return 0;
}

function wrapSigned180(deg: number): number {
  let d = deg % 360;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return d;
}

/**
 * Computes gimbal-lock-free steering wheel roll angle (degrees) in the current visual screen frame
 * by reconstructing Earth gravity in device coordinates from W3C intrinsic Z-X'-Y'' Euler angles
 * (beta, gamma) and projecting onto the upright screen's horizontal axis.
 *
 * Sign convention:
 * - Level phone: 0 deg
 * - Clockwise turn (steer RIGHT): positive degrees (+)
 * - Counter-clockwise turn (steer LEFT): negative degrees (-)
 */
function computeScreenRollDeg(
  event: DeviceOrientationEvent,
  useVirtualLandscape: boolean
): number | null {
  const betaDeg = event.beta;
  const gammaDeg = event.gamma;
  if (typeof betaDeg !== 'number' || !Number.isFinite(betaDeg)) return null;
  if (typeof gammaDeg !== 'number' || !Number.isFinite(gammaDeg)) return null;

  const b = betaDeg * DEG_TO_RAD;
  const g = gammaDeg * DEG_TO_RAD;

  // Gravity unit vector in W3C device frame (+X right, +Y top/earpiece, +Z out of screen)
  // Derived from R^T * (0, 0, -1) where R = Rz(alpha) * Rx(beta) * Ry(gamma)
  const cosB = Math.cos(b);
  const gx = cosB * Math.sin(g);
  const gy = -Math.sin(b);

  const apiAngle = getScreenOrientationAngle();
  let effectiveAngle = apiAngle;
  if (useVirtualLandscape) {
    if (apiAngle === 0) effectiveAngle = 90;
    else if (apiAngle === 180) effectiveAngle = 270;
  }

  let screenRightG: number;
  if (effectiveAngle === 90) {
    screenRightG = -gy;
  } else if (effectiveAngle === 270) {
    screenRightG = gy;
  } else if (effectiveAngle === 180) {
    screenRightG = -gx;
  } else {
    screenRightG = gx;
  }

  const clampedG = Math.max(-1, Math.min(1, screenRightG));
  const deg = Math.asin(clampedG) * RAD_TO_DEG;
  return Number.isFinite(deg) ? deg : null;
}

function computeTargetSteer(
  rawDeg: number,
  params: { sensitivity: number; deadZone: number; invert: boolean; offsetDeg: number }
): number {
  const centeredDeg = wrapSigned180(rawDeg - params.offsetDeg);
  const normRaw = Math.max(-1.5, Math.min(1.5, centeredDeg / MAX_TILT_DEG));
  const dz = Math.max(0, Math.min(0.3, params.deadZone));
  let mag = Math.abs(normRaw);
  if (mag <= dz) {
    mag = 0;
  } else {
    mag = (mag - dz) / Math.max(0.05, 1 - dz);
  }
  const steer = Math.sign(normRaw) * mag * params.sensitivity * (params.invert ? -1 : 1);
  return Number.isFinite(steer) ? Math.max(-1, Math.min(1, steer)) : 0;
}

export interface UseTiltSteeringOptions {
  enabled: boolean;
  active: boolean; // true only while screen === 'playing' (gates live steering emission)
  listenWhileInactive?: boolean; // kept for API compatibility; listener stays warm while enabled
  sensitivity: number;
  deadZone: number;
  invert: boolean;
  offsetDeg: number;
  useVirtualLandscape: boolean;
  onSteer: (value: number) => void;
}

export interface UseTiltSteeringResult {
  supported: boolean;
  requiresPermission: boolean;
  permissionState: TiltPermissionState;
  permissionAttempted: boolean;
  sensorLive: boolean;
  sensorStatus: TiltSensorStatus;
  requestPermission: () => Promise<TiltPermissionState>;
  reinit: () => void;
  getRawAngleDeg: () => number;
}

export function useTiltSteering({
  enabled,
  active,
  sensitivity,
  deadZone,
  invert,
  offsetDeg,
  useVirtualLandscape,
  onSteer,
}: UseTiltSteeringOptions): UseTiltSteeringResult {
  const ctor = getOrientationEventCtor();
  const isSecure = typeof window !== 'undefined' ? window.isSecureContext !== false : true;
  const supported = Boolean(ctor) && isSecure;
  const requiresPermission = typeof ctor?.requestPermission === 'function';

  const [permissionState, setPermissionState] = useState<TiltPermissionState>(() => {
    if (!ctor) return 'unsupported';
    if (!isSecure) return 'insecure';
    return requiresPermission ? 'idle' : 'granted';
  });
  const [permissionAttempted, setPermissionAttempted] = useState(false);
  const [sensorLive, setSensorLive] = useState(false);
  const [sensorStatus, setSensorStatus] = useState<TiltSensorStatus>(() => {
    if (!ctor) return 'unsupported';
    if (!isSecure) return 'insecure';
    return requiresPermission ? 'waiting' : 'idle';
  });
  const [listenAttempt, setListenAttempt] = useState(0);

  const rawAngleRef = useRef(0);
  const smoothedRef = useRef(0);
  const lastEventTsRef = useRef(0);
  const lastValidWallTsRef = useRef(0);
  const hasEventRef = useRef(false);
  const requestInFlightRef = useRef(false);
  const mountProbeDoneRef = useRef(false);
  const onSteerRef = useRef(onSteer);
  const activeRef = useRef(active);
  const enabledRef = useRef(enabled);
  const paramsRef = useRef({ sensitivity, deadZone, invert, offsetDeg, useVirtualLandscape });

  onSteerRef.current = onSteer;
  activeRef.current = active;
  enabledRef.current = enabled;
  paramsRef.current = { sensitivity, deadZone, invert, offsetDeg, useVirtualLandscape };

  const requestPermissionInternal = useCallback(
    async (silentProbe: boolean): Promise<TiltPermissionState> => {
      const orientationCtor = getOrientationEventCtor();
      if (!orientationCtor) {
        setPermissionState('unsupported');
        setSensorStatus('unsupported');
        return 'unsupported';
      }
      if (typeof window !== 'undefined' && window.isSecureContext === false) {
        setPermissionState('insecure');
        setSensorStatus('insecure');
        return 'insecure';
      }
      if (typeof orientationCtor.requestPermission === 'function') {
        if (requestInFlightRef.current) return 'idle';
        requestInFlightRef.current = true;
        try {
          const res = await orientationCtor.requestPermission();
          const next: TiltPermissionState = res === 'granted' ? 'granted' : 'denied';
          setPermissionAttempted(true);
          setPermissionState(next);
          setSensorStatus(next === 'granted' ? 'waiting' : 'denied');
          if (next === 'granted') {
            setListenAttempt((n) => n + 1);
          }
          return next;
        } catch {
          // On a silent mount probe, many browsers reject simply because no user gesture occurred yet.
          // Stay quietly in 'idle' so the first real tap grants permission seamlessly.
          if (silentProbe) {
            setSensorStatus('waiting');
            return 'idle';
          }
          setPermissionAttempted(true);
          setPermissionState('denied');
          setSensorStatus('denied');
          return 'denied';
        } finally {
          requestInFlightRef.current = false;
        }
      }
      setPermissionAttempted(true);
      setPermissionState('granted');
      setSensorStatus('waiting');
      setListenAttempt((n) => n + 1);
      return 'granted';
    },
    []
  );

  const requestPermission = useCallback(
    () => requestPermissionInternal(false),
    [requestPermissionInternal]
  );

  // Automatically attempt permission on mount (works immediately on browsers that don't gate it)
  // AND attach a single one-shot global gesture listener when the browser requires a user tap.
  useEffect(() => {
    if (!enabled || !supported || !requiresPermission || permissionState !== 'idle') return;

    if (!mountProbeDoneRef.current) {
      mountProbeDoneRef.current = true;
      void requestPermissionInternal(true);
    }

    let fired = false;
    const onFirstGesture = () => {
      if (fired || requestInFlightRef.current) return;
      fired = true;
      cleanup();
      void requestPermissionInternal(false);
    };
    const cleanup = () => {
      window.removeEventListener('pointerdown', onFirstGesture, true);
      window.removeEventListener('touchend', onFirstGesture, true);
      window.removeEventListener('click', onFirstGesture, true);
    };

    window.addEventListener('pointerdown', onFirstGesture, { capture: true, passive: true });
    window.addEventListener('touchend', onFirstGesture, { capture: true, passive: true });
    window.addEventListener('click', onFirstGesture, { capture: true, passive: true });
    return cleanup;
  }, [enabled, supported, requiresPermission, permissionState, requestPermissionInternal]);

  const reinit = useCallback(() => {
    smoothedRef.current = 0;
    lastEventTsRef.current = 0;
    onSteerRef.current(0);
    if (!supported) return;
    if (permissionState === 'granted') {
      // Avoid unnecessary churn if sensor events are already arriving right now
      const ageMs = performance.now() - lastValidWallTsRef.current;
      if (hasEventRef.current && ageMs < STALE_STREAM_MS) {
        setSensorLive(true);
        setSensorStatus('active');
        return;
      }
      hasEventRef.current = false;
      setSensorLive(false);
      setSensorStatus('waiting');
      setListenAttempt((n) => n + 1);
    } else if (requiresPermission) {
      void requestPermission();
    }
  }, [permissionState, requestPermission, requiresPermission, supported]);

  const getRawAngleDeg = useCallback(() => rawAngleRef.current, []);

  // Gate steering emission smoothly on active transitions WITHOUT tearing down the sensor listener!
  useEffect(() => {
    if (!active || !enabled) {
      smoothedRef.current = 0;
      lastEventTsRef.current = 0;
      onSteerRef.current(0);
      return;
    }
    // Entering Free Roam / Job Start / Resume: immediately sync steering from the live cached angle
    if (hasEventRef.current) {
      const target = computeTargetSteer(rawAngleRef.current, paramsRef.current);
      smoothedRef.current = target * 0.4;
      lastEventTsRef.current = performance.now();
      onSteerRef.current(smoothedRef.current);
    }
  }, [active, enabled]);

  // Persistent, idempotent sensor lifecycle: stays attached across menu, playing, paused,
  // Free Roam, Job Start, vehicle swaps, garage, and settings as long as tilt mode is enabled!
  useEffect(() => {
    if (!enabled) {
      smoothedRef.current = 0;
      lastEventTsRef.current = 0;
      lastValidWallTsRef.current = 0;
      hasEventRef.current = false;
      setSensorLive(false);
      setSensorStatus(
        !ctor
          ? 'unsupported'
          : !isSecure
          ? 'insecure'
          : permissionState === 'denied'
          ? 'denied'
          : requiresPermission && permissionState === 'idle'
          ? 'permission_required'
          : 'idle'
      );
      onSteerRef.current(0);
      return;
    }

    if (!ctor) {
      setSensorLive(false);
      setSensorStatus('unsupported');
      return;
    }
    if (!isSecure) {
      setSensorLive(false);
      setSensorStatus('insecure');
      return;
    }
    if (permissionState === 'denied') {
      setSensorLive(false);
      setSensorStatus('denied');
      return;
    }
    if (permissionState !== 'granted') {
      setSensorLive(false);
      setSensorStatus(permissionAttempted ? 'permission_required' : 'waiting');
      return;
    }

    let disposed = false;
    let absAttached = false;
    let primaryAttached = false;
    let hasPrimaryEvent = false;
    let absFallbackTimer: number | null = null;
    let watchdogTimer: number | null = null;

    const clearTimers = () => {
      if (absFallbackTimer !== null) {
        window.clearTimeout(absFallbackTimer);
        absFallbackTimer = null;
      }
      if (watchdogTimer !== null) {
        window.clearTimeout(watchdogTimer);
        watchdogTimer = null;
      }
    };

    const detachAbsFallback = () => {
      if (!absAttached) return;
      window.removeEventListener(
        'deviceorientationabsolute' as keyof WindowEventMap,
        handleAbsOrientation as EventListener,
        true
      );
      absAttached = false;
    };

    const processEvent = (event: DeviceOrientationEvent, source: 'primary' | 'absolute') => {
      if (disposed || !enabledRef.current) return;
      const p = paramsRef.current;
      const rawDeg = computeScreenRollDeg(event, p.useVirtualLandscape);
      if (rawDeg === null) return;

      const now = performance.now();
      if (source === 'primary') {
        hasPrimaryEvent = true;
        if (absAttached) detachAbsFallback();
      } else if (hasPrimaryEvent) {
        return;
      }

      rawAngleRef.current = rawDeg;
      lastValidWallTsRef.current = now;
      if (!hasEventRef.current) {
        hasEventRef.current = true;
        clearTimers();
        setSensorLive(true);
        setSensorStatus('active');
      }

      // While not actively driving (menu/settings/paused/garage), keep reading live angle so
      // steering is already warm & calibrated the instant Free Roam or a Job starts!
      if (!activeRef.current) {
        if (smoothedRef.current !== 0) {
          smoothedRef.current = 0;
          onSteerRef.current(0);
        }
        return;
      }

      const targetSteer = computeTargetSteer(rawDeg, p);
      const dtSec =
        lastEventTsRef.current > 0
          ? Math.min(0.1, Math.max(0.004, (now - lastEventTsRef.current) / 1000))
          : 0.016;
      lastEventTsRef.current = now;

      const prev = smoothedRef.current;
      const isReturning = Math.abs(targetSteer) < Math.abs(prev);
      const alpha = 1 - Math.exp(-dtSec / (isReturning ? TAU_RETURN_SEC : TAU_TURN_IN_SEC));
      let next = prev + (targetSteer - prev) * alpha;

      // Crisp exact-zero neutral return when phone is leveled back inside dead zone
      if ((targetSteer === 0 && Math.abs(next) < 0.025) || Math.abs(next) < 0.004) {
        next = 0;
      }
      smoothedRef.current = next;
      onSteerRef.current(next);
    };

    const handleOrientation = (event: DeviceOrientationEvent) => processEvent(event, 'primary');
    const handleAbsOrientation = (event: DeviceOrientationEvent) => processEvent(event, 'absolute');

    const attachPrimary = () => {
      if (primaryAttached) {
        window.removeEventListener('deviceorientation', handleOrientation, true);
      }
      window.addEventListener('deviceorientation', handleOrientation, true);
      primaryAttached = true;
    };

    const attachAbsFallback = () => {
      if (absAttached || hasPrimaryEvent) return;
      if ('ondeviceorientationabsolute' in window) {
        absAttached = true;
        window.addEventListener(
          'deviceorientationabsolute' as keyof WindowEventMap,
          handleAbsOrientation as EventListener,
          true
        );
      }
    };

    const scheduleWatchdogs = () => {
      clearTimers();
      if (hasEventRef.current) return;
      absFallbackTimer = window.setTimeout(() => {
        if (disposed || hasPrimaryEvent) return;
        attachAbsFallback();
      }, ABS_FALLBACK_DELAY_MS);
      watchdogTimer = window.setTimeout(() => {
        if (disposed || hasEventRef.current) return;
        setSensorLive(false);
        setSensorStatus('no_events');
      }, NO_EVENTS_WATCHDOG_MS);
    };

    const handleHidden = () => {
      smoothedRef.current = 0;
      lastEventTsRef.current = 0;
      onSteerRef.current(0);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        handleHidden();
        return;
      }
      if (disposed) return;
      // Returning to foreground: re-attach ONLY if stream actually went silent/stale!
      const streamAge = performance.now() - lastValidWallTsRef.current;
      if (!hasEventRef.current || streamAge > STALE_STREAM_MS) {
        hasEventRef.current = false;
        attachPrimary();
        attachAbsFallback();
        setSensorStatus('waiting');
        scheduleWatchdogs();
      }
    };

    const handleResumeOrFocus = () => {
      if (disposed || document.visibilityState === 'hidden') return;
      const streamAge = performance.now() - lastValidWallTsRef.current;
      if (!hasEventRef.current || streamAge > STALE_STREAM_MS) {
        hasEventRef.current = false;
        attachPrimary();
        setSensorStatus('waiting');
        scheduleWatchdogs();
      }
    };

    const handleOrientationChange = () => {
      // Smoothly reset angle filter across screen rotation WITHOUT killing the live sensor stream!
      smoothedRef.current = 0;
      lastEventTsRef.current = 0;
      if (activeRef.current) onSteerRef.current(0);
    };

    hasEventRef.current = false;
    lastValidWallTsRef.current = 0;
    setSensorLive(false);
    setSensorStatus('waiting');
    attachPrimary();
    scheduleWatchdogs();

    window.addEventListener('blur', handleHidden);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pageshow', handleResumeOrFocus);
    window.addEventListener('focus', handleResumeOrFocus);
    document.addEventListener('fullscreenchange', handleResumeOrFocus);
    window.addEventListener('orientationchange', handleOrientationChange);

    return () => {
      disposed = true;
      clearTimers();
      if (primaryAttached) {
        window.removeEventListener('deviceorientation', handleOrientation, true);
        primaryAttached = false;
      }
      detachAbsFallback();
      window.removeEventListener('blur', handleHidden);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pageshow', handleResumeOrFocus);
      window.removeEventListener('focus', handleResumeOrFocus);
      document.removeEventListener('fullscreenchange', handleResumeOrFocus);
      window.removeEventListener('orientationchange', handleOrientationChange);
      smoothedRef.current = 0;
      lastEventTsRef.current = 0;
      hasEventRef.current = false;
      setSensorLive(false);
      onSteerRef.current(0);
    };
  }, [enabled, supported, permissionState, permissionAttempted, ctor, isSecure, requiresPermission, listenAttempt]);

  return {
    supported,
    requiresPermission,
    permissionState,
    permissionAttempted,
    sensorLive,
    sensorStatus,
    requestPermission,
    reinit,
    getRawAngleDeg,
  };
}
