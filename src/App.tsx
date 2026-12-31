/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import {
  Camera,
  Cloud,
  Compass,
  Fuel,
  Info,
  Map as MapIcon,
  MapPin,
  Maximize2,
  Package,
  Pause,
  Play,
  RotateCcw,
  Settings as SettingsIcon,
  Trophy,
  Wrench,
  X,
} from 'lucide-react';
import { CloudModal } from './components/CloudModal';
import { DebugHud } from './components/DebugHud';
import { FullMapModal } from './components/FullMapModal';
import { GaragePanel } from './components/GaragePanel';
import { Minimap } from './components/Minimap';
import { MissionsModal } from './components/MissionsModal';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { SettingsModal } from './components/SettingsModal';
import { TouchControls } from './components/TouchControls';
import { WindshieldRainOverlay } from './components/WindshieldRainOverlay';
import { isTruckCompatibleWithMission } from './data/cargoConfig';
import { GAME_SCALE_RATIO } from './data/geoScale';
import { generateJobBoard } from './data/jobs';
import { t } from './data/i18n';
import { findNearestNode, NODE_MAP } from './data/manikganjMap';
import { MISSIONS } from './data/missions';
import { VEHICLES } from './data/vehicles';
import { auth, googleProvider } from './firebase/config';
import {
  loadLocalSave,
  loadProfileFromCloud,
  saveProfileToCloud,
  writeLocalSave,
} from './firebase/storage';
import { ManikganjEngine } from './game/engine';
import { useRotatedScroll } from './hooks/useRotatedScroll';
import { useTiltSteering } from './hooks/useTiltSteering';
import {
  GameSettings,
  GearValue,
  HudSnapshot,
  MissionDef,
  MissionResultSummary,
  PlayerSaveData,
  PlayerUpgrades,
  ScreenMode,
} from './types/game';

const INITIAL_HUD: HudSnapshot = {
  speedKmh: 0,
  rpmRatio: 0,
  gear: '1',
  fuelPercent: 95,
  damagePercent: 0,
  engineRunning: true,
  overloaded: false,
  cargoWeightTon: 0,
  maxCargoTon: VEHICLES[0].cargoCapacityTon,
  headlightsOn: false,
  leftIndicatorOn: false,
  rightIndicatorOn: false,
  handbrakeOn: false,
  isReversing: false,
  playerX: NODE_MAP.manikganj_sadar?.x ?? 0,
  playerZ: NODE_MAP.manikganj_sadar?.z ?? 0,
  playerHeading: Math.PI / 2,
  nearestPlaceNameEn: 'Manikganj Sadar',
  nearestPlaceNameBn: 'মানিকগঞ্জ সদর',
  currentUpazilaEn: 'Manikganj Sadar',
  currentUpazilaBn: 'মানিকগঞ্জ সদর',
  currentEnvType: 'urban',
  nearFuelStation: false,
  nearRepairBay: false,
  activeRouteNodeIds: [],
  destinationNodeId: null,
  remainingDistanceM: 0,
  routeDistanceKm: 0,
  traveledDistanceKm: 0,
  remainingDistanceKm: 0,
  nextTurnDistanceKm: null,
  etaSec: null,
  simMultiplier: GAME_SCALE_RATIO,
  nextNodeNameEn: null,
  nextNodeNameBn: null,
  upazilaRouteLabelEn: '',
  upazilaRouteLabelBn: '',
  activeMission: null,
  cameraMode: 'close',
  fps: 60,
  steeringAngle: 0,
  isBraking: false,
  isAccelerating: false,
  loadedChunks: 0,
  totalChunks: 0,
  perfWarning: false,
  activeTrafficCount: 0,
};

const UPGRADE_COSTS = [0, 12000, 26000, 48000];

export default function App() {
  const appRootRef = useRef<HTMLDivElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ManikganjEngine | null>(null);
  const saveRef = useRef<PlayerSaveData>(loadLocalSave());

  const [save, setSave] = useState<PlayerSaveData>(() => saveRef.current);
  const [screen, setScreen] = useState<ScreenMode>('menu');
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [showDebugHud, setShowDebugHud] = useState(false);
  const [missionResult, setMissionResult] = useState<MissionResultSummary | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [cloudStatus, setCloudStatus] = useState('');
  const [truckNotice, setTruckNotice] = useState<{ text: string; tone: 'info' | 'warn' } | null>(null);
  const [previewVehicleId, setPreviewVehicleId] = useState<string>(() => saveRef.current.selectedVehicleId);
  const [garageBuyError, setGarageBuyError] = useState('');
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() =>
    typeof document !== 'undefined' ? Boolean(document.fullscreenElement) : false
  );
  const [viewport, setViewport] = useState(() => ({
    isPortrait: typeof window !== 'undefined' ? window.innerHeight > window.innerWidth : false,
    isShortLandscape:
      typeof window !== 'undefined'
        ? window.innerWidth > window.innerHeight && window.innerHeight <= 520
        : false,
  }));

  const lang = save.settings.language;

  useEffect(() => {
    if (!truckNotice) return;
    const id = window.setTimeout(() => setTruckNotice(null), 5000);
    return () => window.clearTimeout(id);
  }, [truckNotice]);

  useEffect(() => {
    const checkViewport = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      setViewport({
        isPortrait: h > w,
        isShortLandscape: w > h && h <= 520,
      });
    };
    window.addEventListener('resize', checkViewport);
    window.addEventListener('orientationchange', checkViewport);
    return () => {
      window.removeEventListener('resize', checkViewport);
      window.removeEventListener('orientationchange', checkViewport);
    };
  }, []);

  const tryLockOrientation = useCallback((pref: GameSettings['orientation']) => {
    try {
      const orient = window.screen.orientation as ScreenOrientation & {
        lock?: (type: 'landscape' | 'portrait' | 'any') => Promise<void>;
        unlock?: () => void;
      };
      if (!orient) return;
      if (pref === 'auto') {
        orient.unlock?.();
      } else {
        void orient.lock?.(pref)?.catch(() => {});
      }
    } catch {
      // Orientation lock requires fullscreen on many mobile browsers
    }
  }, []);

  const toggleFullscreen = useCallback(() => {
    try {
      if (!document.fullscreenElement) {
        void document.documentElement
          .requestFullscreen?.()
          .then(() => tryLockOrientation(saveRef.current.settings.orientation))
          .catch(() => {});
      } else {
        void document.exitFullscreen?.().catch(() => {});
      }
    } catch {
      // Ignore fullscreen denial on restricted browsers
    }
  }, [tryLockOrientation]);

  // Track fullscreen state and attempt automatic fullscreen on mount + earliest user gesture
  useEffect(() => {
    const syncFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', syncFs);

    const requestOnce = () => {
      if (!document.fullscreenElement) {
        try {
          void document.documentElement
            .requestFullscreen?.()
            .then(() => tryLockOrientation(saveRef.current.settings.orientation))
            .catch(() => {});
        } catch {
          // Browser blocked automatic fullscreen until explicit gesture
        }
      }
      window.removeEventListener('pointerdown', requestOnce);
      window.removeEventListener('keydown', requestOnce);
    };

    // Earliest safe attempt on load (may be silently blocked by browser gesture policy)
    if (!document.fullscreenElement) {
      try {
        void document.documentElement
          .requestFullscreen?.()
          .then(() => tryLockOrientation(saveRef.current.settings.orientation))
          .catch(() => {});
      } catch {
        // Fallback handled on first user gesture or compact button
      }
    }
    window.addEventListener('pointerdown', requestOnce, { passive: true });
    window.addEventListener('keydown', requestOnce, { passive: true });

    return () => {
      document.removeEventListener('fullscreenchange', syncFs);
      window.removeEventListener('pointerdown', requestOnce);
      window.removeEventListener('keydown', requestOnce);
    };
  }, [tryLockOrientation]);

  const commitSave = useCallback((updater: (prev: PlayerSaveData) => PlayerSaveData) => {
    setSave((prev) => {
      const next = { ...updater(prev), updatedAtIso: new Date().toISOString() };
      saveRef.current = next;
      writeLocalSave(next);
      return next;
    });
  }, []);

  // Auth listener for cloud saves & leaderboard
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
    });
    return unsub;
  }, []);

  // STRICT GLOBAL AUDIO SILENCE on backgrounding, tab hide, unload, or back navigation
  useEffect(() => {
    const silence = () => {
      engineRef.current?.audio.suspendAll();
    };
    const onVis = () => {
      if (document.visibilityState === 'hidden') {
        silence();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', silence);
    window.addEventListener('beforeunload', silence);
    window.addEventListener('popstate', silence);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', silence);
      window.removeEventListener('beforeunload', silence);
      window.removeEventListener('popstate', silence);
    };
  }, []);

  // Initialize isolated Three.js engine once
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const s = saveRef.current;
    const engine = new ManikganjEngine(
      el,
      s.settings,
      {
        vehicleId: s.selectedVehicleId,
        cabColor: s.cabColor,
        cargoColor: s.cargoColor,
        fuelPercent: s.fuelPercent,
        damagePercent: s.damagePercent,
        engineUpgrade: s.upgrades.engine,
        brakeUpgrade: s.upgrades.brakes,
        fuelUpgrade: s.upgrades.fuelTank,
        lastSafePos: s.lastSafePos,
      },
      {
        onHudUpdate: (snap) => setHud(snap),
        onFuelChange: (f) => commitSave((p) => ({ ...p, fuelPercent: f })),
        onDamageChange: (d) => commitSave((p) => ({ ...p, damagePercent: d })),
        onMissionComplete: (summary) => {
          setMissionResult(summary);
          setScreen('mission_complete');
          commitSave((p) => {
            const done = p.completedMissionIds.includes(summary.mission.id)
              ? p.completedMissionIds
              : [...p.completedMissionIds, summary.mission.id];
            const jobKey = summary.mission.templateId
              ? `${summary.mission.templateId}:${summary.mission.fromNodeId}:${summary.mission.toNodeId}`
              : summary.mission.id;
            const recentKeys = [jobKey, ...(p.recentJobKeys ?? [])].slice(0, 18);
            const next: PlayerSaveData = {
              ...p,
              moneyBdt: p.moneyBdt + summary.totalEarnedBdt,
              completedMissionIds: done,
              recentJobKeys: recentKeys,
              jobBoardSeed: (p.jobBoardSeed ?? 1) + 1,
              totalDeliveries: p.totalDeliveries + 1,
              totalDistanceKm: p.totalDistanceKm + summary.distanceKm,
            };
            if (auth.currentUser) {
              void saveProfileToCloud(next).catch(() => {});
            }
            return next;
          });
        },
      }
    );
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [commitSave]);

  // Keep engine screenMode synced
  useEffect(() => {
    engineRef.current?.setScreenMode(screen);
  }, [screen]);

  // Keyboard controls (strictly isolated from touch input state!)
  useEffect(() => {
    const held = new Set<string>();
    const syncKeys = () => {
      const eng = engineRef.current;
      if (!eng) return;
      let steer = 0;
      if (held.has('ArrowLeft') || held.has('KeyA')) steer -= 1;
      if (held.has('ArrowRight') || held.has('KeyD')) steer += 1;
      eng.setKeyboardInputs({
        steer,
        throttle: held.has('ArrowUp') || held.has('KeyW'),
        brake: held.has('ArrowDown') || held.has('KeyS'),
        reverse: held.has('KeyR'),
        handbrake: held.has('Space'),
        horn: held.has('KeyH'),
      });
    };
    const onDown = (e: KeyboardEvent) => {
      if (screen !== 'playing') {
        if (e.code === 'Escape' && screen === 'paused') setScreen('playing');
        return;
      }
      // Unlock Web Audio synchronously on first key gesture
      engineRef.current?.audio.unlock();
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      if (e.code === 'KeyL' && !e.repeat) engineRef.current?.toggleHeadlights();
      if ((e.code === 'F3' || e.code === 'Backquote') && !e.repeat) {
        e.preventDefault();
        setShowDebugHud((v) => !v);
      }
      if (e.code === 'KeyC' && !e.repeat) {
        const nextCam = engineRef.current?.cycleCamera();
        if (nextCam) {
          commitSave((p) => ({ ...p, settings: { ...p.settings, cameraMode: nextCam } }));
        }
      }
      if (e.code === 'Escape' && !e.repeat) setScreen('paused');
      held.add(e.code);
      syncKeys();
    };
    const onUp = (e: KeyboardEvent) => {
      held.delete(e.code);
      syncKeys();
    };
    const onBlur = () => {
      held.clear();
      syncKeys();
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [screen, commitSave]);

  // Stable memoized callbacks for TouchControls (NEVER change identity across HUD renders!)
  const tiltStatusRef = useRef<{ status: string; enabled: boolean; permission: string }>({
    status: 'idle',
    enabled: false,
    permission: 'idle',
  });
  const tiltReinitRef = useRef<() => void>(() => {});
  const handleAudioUnlock = useCallback(() => {
    engineRef.current?.audio.unlock();
    const ts = tiltStatusRef.current;
    if (ts.enabled && ts.permission === 'granted' && ts.status === 'no_events') {
      tiltReinitRef.current();
    }
  }, []);
  const handleSteerChange = useCallback((steer: number) => {
    engineRef.current?.setTouchInputs({ steer });
  }, []);
  const handleThrottle = useCallback((throttle: boolean) => {
    engineRef.current?.setTouchInputs({ throttle });
  }, []);
  const handleBrake = useCallback((brake: boolean) => {
    engineRef.current?.setTouchInputs({ brake });
  }, []);
  const handleReverse = useCallback((reverse: boolean) => {
    engineRef.current?.setTouchInputs({ reverse });
  }, []);
  const handleHorn = useCallback((horn: boolean) => {
    engineRef.current?.setTouchInputs({ horn });
  }, []);
  const handleToggleHeadlights = useCallback(() => {
    engineRef.current?.toggleHeadlights();
  }, []);
  const handleToggleHandbrake = useCallback(() => {
    engineRef.current?.toggleHandbrake();
  }, []);
  const handleToggleEngine = useCallback(() => {
    engineRef.current?.toggleEngine();
  }, []);
  const handleToggleWipers = useCallback(() => {
    engineRef.current?.toggleWipers();
  }, []);
  const handleToggleHazards = useCallback(() => {
    engineRef.current?.toggleHazards();
  }, []);
  const handleToggleLeftIndicator = useCallback(() => {
    engineRef.current?.toggleLeftIndicator();
  }, []);
  const handleToggleRightIndicator = useCallback(() => {
    engineRef.current?.toggleRightIndicator();
  }, []);
  const handleShiftGear = useCallback((g: GearValue) => {
    engineRef.current?.shiftGear(g);
  }, []);
  const handleGarageOrbitDrag = useCallback((dxNorm: number, dyNorm: number) => {
    engineRef.current?.setGarageOrbitDelta(dxNorm, dyNorm);
  }, []);
  const handleGarageResetOrbit = useCallback(() => {
    engineRef.current?.resetGarageOrbit();
  }, []);

  // Actions
  const handleSettingsChange = (next: GameSettings) => {
    const prevOrient = saveRef.current.settings.orientation;
    const normalized: GameSettings = {
      ...next,
      tiltSteeringEnabled: next.controlStyle === 'tilt',
    };
    commitSave((p) => ({ ...p, settings: normalized }));
    engineRef.current?.setSettings(normalized);
    if (prevOrient !== normalized.orientation) {
      tryLockOrientation(normalized.orientation);
    }
  };

  const handleCycleCamera = () => {
    const nextCam = engineRef.current?.cycleCamera();
    if (nextCam) {
      commitSave((p) => ({ ...p, settings: { ...p.settings, cameraMode: nextCam } }));
    }
  };

  const handleStartMission = (m: MissionDef) => {
    engineRef.current?.audio.unlock();
    const curSave = saveRef.current;
    const owned = curSave.ownedVehicles ?? [];
    const currentVehicle = VEHICLES.find((v) => v.id === curSave.selectedVehicleId);
    if (!currentVehicle || !owned.includes(currentVehicle.id)) {
      setTruckNotice({
        text:
          lang === 'bn'
            ? 'গ্যারেজ থেকে আপনার মালিকানাধীন একটি ট্রাক নির্বাচন করুন।'
            : 'Please select an owned truck from the Garage before accepting a job.',
        tone: 'warn',
      });
      return;
    }

    // Strict NO-AUTO-SWITCH rule: validate compatibility against player's current owned truck only!
    const compat = isTruckCompatibleWithMission(currentVehicle, m, owned);
    if (!compat.ok) {
      setTruckNotice({
        text:
          lang === 'bn'
            ? `এই ট্রাকে জবটি নেওয়া যাবে না: ${compat.reasonBn}`
            : `Cannot accept with ${currentVehicle.nameEn}: ${compat.reasonEn}`,
        tone: 'warn',
      });
      return;
    }

    setTruckNotice({
      text:
        lang === 'bn'
          ? `${currentVehicle.nameBn} নিয়ে জব শুরু হয়েছে`
          : `Started job with your ${currentVehicle.nameEn}`,
      tone: 'info',
    });

    if (m.recommendedTime && save.settings.timeOfDay !== m.recommendedTime) {
      const ns = { ...save.settings, timeOfDay: m.recommendedTime };
      handleSettingsChange(ns);
    }
    engineRef.current?.startMission(m);
    setScreen('playing');
  };

  const handlePlayQuick = () => {
    engineRef.current?.audio.unlock();
    // Never force Singair as a permanent destination when starting free roam!
    setScreen('playing');
  };

  const handleFreeDrive = () => {
    engineRef.current?.audio.unlock();
    engineRef.current?.cancelMission();
    setScreen('playing');
  };

  const handleOpenGarage = () => {
    setGarageBuyError('');
    setPreviewVehicleId(saveRef.current.selectedVehicleId);
    engineRef.current?.resetGarageOrbit();
    setScreen('garage');
  };

  const handleCloseGarage = () => {
    const equippedId = saveRef.current.selectedVehicleId;
    if (previewVehicleId !== equippedId) {
      const equipped = VEHICLES.find((x) => x.id === equippedId) ?? VEHICLES[0];
      engineRef.current?.switchVehicle(
        equipped,
        saveRef.current.cabColor,
        saveRef.current.cargoColor
      );
      setPreviewVehicleId(equippedId);
    }
    setGarageBuyError('');
    setScreen('menu');
  };

  const handlePreviewVehicle = (id: string) => {
    const v = VEHICLES.find((x) => x.id === id);
    if (!v) return;
    setGarageBuyError('');
    setPreviewVehicleId(id);
    const useSavedPaint = id === saveRef.current.selectedVehicleId;
    engineRef.current?.switchVehicle(
      v,
      useSavedPaint ? saveRef.current.cabColor : v.defaultCabColor,
      useSavedPaint ? saveRef.current.cargoColor : v.defaultCargoColor
    );
    engineRef.current?.resetGarageOrbit();
  };

  const handleSelectOwnedVehicle = (id: string) => {
    const v = VEHICLES.find((x) => x.id === id);
    const isDefaultOrOwned = Boolean(
      v && (v.isDefault || v.price <= 0 || saveRef.current.ownedVehicles.includes(id))
    );
    if (!v || !isDefaultOrOwned) return;
    if (hud.activeMission) {
      const compat = isTruckCompatibleWithMission(v, hud.activeMission.mission);
      if (!compat.ok) {
        setGarageBuyError(
          lang === 'bn'
            ? `সক্রিয় জবে পরিবর্তন সম্ভব নয়: ${compat.reasonBn}`
            : `Incompatible with active job: ${compat.reasonEn}`
        );
        return;
      }
    }
    setGarageBuyError('');
    commitSave((p) => ({
      ...p,
      ownedVehicles: p.ownedVehicles.includes(id) ? p.ownedVehicles : [...p.ownedVehicles, id],
      selectedVehicleId: id,
      cabColor: v.defaultCabColor,
      cargoColor: v.defaultCargoColor,
    }));
    setPreviewVehicleId(id);
    engineRef.current?.switchVehicle(v, v.defaultCabColor, v.defaultCargoColor);
  };

  const handleBuyVehicle = (id: string) => {
    const v = VEHICLES.find((x) => x.id === id);
    if (!v) return;
    // Strict default-truck, duplicate-buy & negative-balance protection
    if (v.isDefault || v.price <= 0 || saveRef.current.ownedVehicles.includes(id)) {
      handleSelectOwnedVehicle(id);
      return;
    }
    if (saveRef.current.moneyBdt < v.price) {
      setGarageBuyError(
        lang === 'bn'
          ? `পর্যাপ্ত টাকা নেই — প্রয়োজন ৳${v.price.toLocaleString()}`
          : `Not enough funds — need ৳${v.price.toLocaleString()}`
      );
      return;
    }
    setGarageBuyError('');
    commitSave((p) => {
      if (v.isDefault || v.price <= 0 || p.ownedVehicles.includes(id) || p.moneyBdt < v.price) return p;
      return {
        ...p,
        moneyBdt: p.moneyBdt - v.price,
        ownedVehicles: [...p.ownedVehicles, id],
        selectedVehicleId: id,
        cabColor: v.defaultCabColor,
        cargoColor: v.defaultCargoColor,
      };
    });
    setPreviewVehicleId(id);
    engineRef.current?.switchVehicle(v, v.defaultCabColor, v.defaultCargoColor);
  };

  const handleUpgrade = (key: keyof PlayerUpgrades) => {
    const lvl = save.upgrades[key];
    if (lvl >= 3) return;
    const cost = UPGRADE_COSTS[lvl + 1];
    if (save.moneyBdt < cost) return;
    const nextUp = { ...save.upgrades, [key]: lvl + 1 };
    commitSave((p) => ({ ...p, moneyBdt: p.moneyBdt - cost, upgrades: nextUp }));
    engineRef.current?.setUpgrades(nextUp.engine, nextUp.brakes, nextUp.fuelTank);
  };

  const handleRefuel = () => {
    if (save.moneyBdt < 400) return;
    commitSave((p) => ({ ...p, moneyBdt: p.moneyBdt - 400, fuelPercent: 100 }));
    engineRef.current?.refuelFull();
  };

  const handleRepair = () => {
    const cost = Math.max(500, Math.round(hud.damagePercent * 45));
    if (save.moneyBdt < cost) return;
    commitSave((p) => ({ ...p, moneyBdt: p.moneyBdt - cost, damagePercent: 0 }));
    engineRef.current?.repairFull();
  };

  const handleSignIn = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
      setCloudStatus('Signed in with Google!');
    } catch {
      setCloudStatus('Sign-in canceled or unavailable.');
    }
  };

  const handleSaveCloud = async () => {
    if (!auth.currentUser) return;
    const pos = engineRef.current?.getPositionSnapshot() ?? save.lastSafePos;
    const snap: PlayerSaveData = {
      ...save,
      fuelPercent: hud.fuelPercent,
      damagePercent: hud.damagePercent,
      lastSafePos: pos,
    };
    commitSave(() => snap);
    try {
      await saveProfileToCloud(snap);
      setCloudStatus('Saved progress & leaderboard to cloud!');
    } catch {
      setCloudStatus('Cloud save failed — check connection.');
    }
  };

  const handleLoadCloud = async () => {
    try {
      const loaded = await loadProfileFromCloud();
      if (!loaded) {
        setCloudStatus('No cloud save found yet.');
        return;
      }
      commitSave(() => loaded);
      engineRef.current?.setSettings(loaded.settings);
      const safeSelectedId =
        loaded.ownedVehicles.includes(loaded.selectedVehicleId) &&
        VEHICLES.some((x) => x.id === loaded.selectedVehicleId)
          ? loaded.selectedVehicleId
          : loaded.ownedVehicles[0] ?? VEHICLES[0].id;
      const v = VEHICLES.find((x) => x.id === safeSelectedId) ?? VEHICLES[0];
      engineRef.current?.switchVehicle(v, loaded.cabColor, loaded.cargoColor);
      engineRef.current?.setUpgrades(
        loaded.upgrades.engine,
        loaded.upgrades.brakes,
        loaded.upgrades.fuelTank
      );
      setCloudStatus('Cloud save restored!');
    } catch {
      setCloudStatus('Unable to load cloud save.');
    }
  };

  const activeDestNode = hud.destinationNodeId ? NODE_MAP[hud.destinationNodeId] : null;
  const activeVehicle =
    VEHICLES.find((v) => v.id === save.selectedVehicleId) ?? VEHICLES[0];
  const { isPortrait, isShortLandscape } = viewport;
  // Mandatory full-app landscape across EVERY screen (menu, garage, jobs, map, settings, pause, driving)
  const useVirtualLandscape =
    save.settings.orientation === 'landscape' && isPortrait;
  useRotatedScroll(appRootRef, useVirtualLandscape);
  const effectiveShortLandscape = isShortLandscape || useVirtualLandscape;
  const isCockpitView = hud.cameraMode === 'cabin' || hud.cameraMode === 'close_cabin';
  const rpmPct = Math.round(Math.max(0.06, Math.min(1, hud.rpmRatio)) * 100);

  const handleTiltSteer = useCallback((val: number) => {
    engineRef.current?.setTiltSteer(val);
  }, []);
  const tilt = useTiltSteering({
    enabled: save.settings.controlStyle === 'tilt',
    active: screen === 'playing',
    sensitivity: save.settings.tiltSensitivity ?? 1.0,
    deadZone: save.settings.tiltDeadZone ?? 0.06,
    invert: Boolean(save.settings.tiltInvert),
    offsetDeg: save.settings.tiltOffsetDeg ?? 0,
    useVirtualLandscape,
    onSteer: handleTiltSteer,
  });
  tiltStatusRef.current = {
    status: tilt.sensorStatus,
    enabled: save.settings.controlStyle === 'tilt',
    permission: tilt.permissionState,
  };
  tiltReinitRef.current = tilt.reinit;

  // Dedicated single-pointer camera look drag tracking (never interferes with steering/pedals!)
  const lookPointerRef = useRef<{ id: number; lastX: number; lastY: number } | null>(null);
  const handleLookDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerRef.current !== null) return;
    lookPointerRef.current = { id: e.pointerId, lastX: e.clientX, lastY: e.clientY };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // noop
    }
    engineRef.current?.setLookDragging(true);
  };
  const handleLookMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const p = lookPointerRef.current;
    if (!p || p.id !== e.pointerId) return;
    const rawDx = e.clientX - p.lastX;
    const rawDy = e.clientY - p.lastY;
    p.lastX = e.clientX;
    p.lastY = e.clientY;
    // Rotate deltas into app frame when CSS virtual landscape is active
    const dx = useVirtualLandscape ? rawDy : rawDx;
    const dy = useVirtualLandscape ? -rawDx : rawDy;
    const denom = Math.max(260, Math.min(window.innerWidth, window.innerHeight));
    const sens = save.settings.steeringSensitivity || 1.0;
    engineRef.current?.applyLookDelta((dx / denom) * sens, (dy / denom) * sens);
  };
  const handleLookUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const p = lookPointerRef.current;
    if (!p || p.id !== e.pointerId) return;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // noop
    }
    lookPointerRef.current = null;
    engineRef.current?.setLookDragging(false);
  };

  // Trigger Three.js canvas resize whenever virtual landscape mode toggles
  useEffect(() => {
    const id = window.setTimeout(() => {
      window.dispatchEvent(new Event('resize'));
    }, 60);
    return () => window.clearTimeout(id);
  }, [useVirtualLandscape]);

  return (
    <div
      ref={appRootRef}
      style={
        useVirtualLandscape
          ? {
              position: 'fixed',
              width: '100dvh',
              height: '100dvw',
              top: '50%',
              left: '50%',
              transform: 'translate(-50%, -50%) rotate(90deg)',
              transformOrigin: 'center center',
            }
          : undefined
      }
      className={`${
        useVirtualLandscape ? '' : 'relative h-dvh w-screen'
      } overflow-hidden bg-slate-950 text-white select-none`}
    >
      {/* Isolated WebGL 3D Canvas Container */}
      <div ref={mountRef} className="absolute inset-0 z-0 h-full w-full" />

      <OfflineIndicator />

      {truckNotice && (
        <div
          role="status"
          className={`pointer-events-auto fixed top-3 left-1/2 z-50 flex max-w-[92vw] -translate-x-1/2 items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold shadow-lg ${
            truckNotice.tone === 'warn'
              ? 'border-amber-400/70 bg-amber-950/95 text-amber-100'
              : 'border-sky-400/70 bg-slate-900/95 text-slate-100'
          }`}
        >
          <span>{truckNotice.text}</span>
          <button
            type="button"
            aria-label="Dismiss"
            onClick={() => setTruckNotice(null)}
            className="rounded p-0.5 text-slate-300 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* ================= MAIN MENU (right-aligned stack keeps live 3D truck unobstructed on left!) ================= */}
      {screen === 'menu' && (
        <div
          className={`pointer-events-none fixed inset-0 z-20 flex flex-col justify-between ${
            effectiveShortLandscape ? 'p-2.5' : 'p-4 sm:p-7'
          }`}
        >
          {/* Top corner utility bar */}
          <div className="pointer-events-auto flex w-full items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                onClick={() =>
                  handleSettingsChange({
                    ...save.settings,
                    language: lang === 'en' ? 'bn' : 'en',
                  })
                }
                className="sim-btn-cobalt rounded-xl px-3 py-1.5 text-xs font-extrabold text-amber-300"
              >
                {lang === 'en' ? 'বাংলা' : 'EN'}
              </button>
              <PWAInstallButton compact />
              {!isFullscreen && (
                <button
                  type="button"
                  onClick={toggleFullscreen}
                  aria-label="Enter Fullscreen"
                  title={t(lang, 'tapFullscreen')}
                  className="sim-btn-cobalt flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-bold text-sky-200"
                >
                  <Maximize2 className="h-3.5 w-3.5 text-sky-300" />
                  <span className="hidden sm:inline">{t(lang, 'tapFullscreen')}</span>
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <div className="sim-hud-card font-telemetry rounded-xl px-3 py-1.5 text-xs font-extrabold text-amber-300 tabular-nums">
                ৳ {save.moneyBdt.toLocaleString()}
              </div>
              <button
                onClick={() => setScreen('cloud')}
                className="sim-btn-cobalt flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold"
              >
                <Trophy className="h-3.5 w-3.5 text-amber-300" />
                <span className="hidden sm:inline">
                  {user ? user.displayName?.split(' ')[0] : t(lang, 'saveCloud')}
                </span>
              </button>
            </div>
          </div>

          {/* Right-aligned Title Emblem + Glossy Button Stack */}
          <div
            className={`pointer-events-auto flex w-full flex-1 items-center ${
              effectiveShortLandscape
                ? 'justify-end gap-4'
                : 'justify-center sm:justify-end'
            }`}
          >
            <div
              className={`flex items-center ${
                effectiveShortLandscape
                  ? 'flex-row items-center gap-4'
                  : 'w-full max-w-[320px] flex-col gap-3 sm:mr-2'
              }`}
            >
              <div className={effectiveShortLandscape ? 'w-52 shrink-0 text-center' : 'w-full text-center'}>
                <svg
                  viewBox="0 0 420 112"
                  className="mx-auto w-full drop-shadow-[0_10px_20px_rgba(0,0,0,0.85)]"
                >
                  <text
                    x="134"
                    y="48"
                    textAnchor="middle"
                    fill="#ffffff"
                    fontSize="43"
                    fontWeight="900"
                    fontStyle="italic"
                    fontFamily="Barlow Condensed, sans-serif"
                    stroke="#071022"
                    strokeWidth="7"
                    paintOrder="stroke"
                  >
                    Manikganj
                  </text>
                  <text
                    x="306"
                    y="48"
                    textAnchor="middle"
                    fill="#facc15"
                    fontSize="43"
                    fontWeight="900"
                    fontStyle="italic"
                    fontFamily="Barlow Condensed, sans-serif"
                    stroke="#071022"
                    strokeWidth="7"
                    paintOrder="stroke"
                  >
                    Simulator
                  </text>
                  <polygon
                    points="62,62 368,62 356,92 50,92"
                    fill="#dc2626"
                    stroke="#ffffff"
                    strokeWidth="2"
                  />
                  <text
                    x="209"
                    y="83"
                    textAnchor="middle"
                    fill="#ffffff"
                    fontSize="17"
                    fontWeight="800"
                    fontStyle="italic"
                    fontFamily="Barlow Condensed, sans-serif"
                    letterSpacing="0.8"
                  >
                    Bangladesh Truck Simulator
                  </text>
                </svg>
                {!isShortLandscape && (
                  <p className="mt-0.5 font-display text-sm font-bold italic tracking-wide text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]">
                    Drive · Deliver · Explore
                  </p>
                )}
              </div>

              <div className="sim-panel modal-scroll max-h-[82dvh] w-full max-w-[272px] space-y-2 rounded-2xl p-3">
                <button
                  onClick={handlePlayQuick}
                  className="sim-btn-primary flex w-full items-center justify-center gap-2 rounded-xl py-2.5 font-display text-lg font-extrabold tracking-wide"
                >
                  <Play className="h-5 w-5 fill-current" />
                  {t(lang, 'playGame')}
                </button>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    onClick={() => setScreen('missions')}
                    className="sim-btn-cobalt flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold"
                  >
                    <Package className="h-3.5 w-3.5 text-amber-300" />
                    {t(lang, 'missions')}
                  </button>
                  <button
                    onClick={handleOpenGarage}
                    className="sim-btn-cobalt flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold"
                  >
                    <Wrench className="h-3.5 w-3.5 text-sky-300" />
                    {t(lang, 'garage')}
                  </button>
                  <button
                    onClick={() => setScreen('map')}
                    className="sim-btn-cobalt flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold"
                  >
                    <MapIcon className="h-3.5 w-3.5 text-emerald-300" />
                    {t(lang, 'map')}
                  </button>
                  <button
                    onClick={handleFreeDrive}
                    className="sim-btn-cobalt flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold"
                  >
                    <Compass className="h-3.5 w-3.5 text-cyan-300" />
                    {t(lang, 'freeDrive')}
                  </button>
                  <button
                    onClick={() => setScreen('settings')}
                    className="sim-btn-cobalt flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold"
                  >
                    <SettingsIcon className="h-3.5 w-3.5 text-slate-200" />
                    {t(lang, 'settings')}
                  </button>
                  <button
                    onClick={() => setScreen('cloud')}
                    className="sim-btn-cobalt flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold"
                  >
                    <Cloud className="h-3.5 w-3.5 text-sky-300" />
                    {t(lang, 'saveCloud')}
                  </button>
                </div>
                <button
                  onClick={() => setScreen('about')}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg py-1 text-[11px] font-semibold text-sky-200/80 hover:text-white"
                >
                  <Info className="h-3.5 w-3.5" />
                  {t(lang, 'about')} · 7 Upazilas · 65 Unions
                </button>
              </div>
            </div>
          </div>

          {/* Bottom Location Pin Caption + Creator Credit + Desktop Key Hint */}
          <div className="flex w-full flex-wrap items-end justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 rounded-full border border-white/15 bg-[#081224]/88 px-3 py-1 text-[11px] font-bold text-white shadow-lg">
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-rose-400" />
                <span>Manikganj District, Bangladesh</span>
              </span>
              <span className="h-3 w-px bg-white/25" aria-hidden="true" />
              <span className="text-amber-300">Created by Akash Sheikh</span>
            </div>
            {!isShortLandscape && (
              <div className="hidden rounded-lg bg-[#081224]/75 px-2.5 py-1 text-[10px] font-medium text-slate-200 md:block">
                WASD / Arrows Drive · R Reverse · H Horn · L Lights · C Camera · Space Handbrake · Esc Pause
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================= PLAYING HUD ================= */}
      {screen === 'playing' && (
        <>
          {/* Cockpit Windshield Rain Droplets & Active Wiper Sweep Overlay */}
          <WindshieldRainOverlay
            active={isCockpitView && save.settings.weather === 'rain'}
            wipersOn={Boolean(hud.wipersOn)}
            wiperPhase={hud.wiperPhase ?? 0}
            speedKmh={hud.speedKmh}
          />

          {/* Multi-touch-safe Camera Look Drag Zone (sits behind controls; auto-centers on release) */}
          <div
            aria-hidden="true"
            onPointerDown={handleLookDown}
            onPointerMove={handleLookMove}
            onPointerUp={handleLookUp}
            onPointerCancel={handleLookUp}
            onLostPointerCapture={handleLookUp}
            className="absolute inset-0 z-[5] touch-none"
          />

          {/* TOP HUD BAR: Single flex row guarantees Left & Right columns NEVER overlap at any viewport size */}
          <div
            className={`safe-area-pad pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-2 ${
              effectiveShortLandscape ? 'px-2 pt-1.5' : 'px-2.5 pt-2.5 sm:px-4 sm:pt-3'
            }`}
          >
            {/* LEFT COLUMN: Action buttons + Compact Location / Active Job / Real-Scale Route Card */}
            <div className="flex min-w-0 max-w-[56%] flex-col items-start gap-1.5">
              <div className="pointer-events-auto flex items-center gap-1.5">
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setScreen('paused');
                  }}
                  onClick={(e) => {
                    if (e.detail === 0) setScreen('paused');
                  }}
                  aria-label="Pause"
                  className={`game-control flex shrink-0 touch-none items-center justify-center rounded-full border-2 border-slate-200/80 bg-slate-950/88 text-white shadow-xl hover:bg-slate-800 ${
                    effectiveShortLandscape ? 'h-8 w-8' : 'h-9 w-9 sm:h-10 sm:w-10'
                  }`}
                >
                  <Pause className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    engineRef.current?.audio.unlock();
                    handleCycleCamera();
                  }}
                  onClick={(e) => {
                    if (e.detail === 0) handleCycleCamera();
                  }}
                  aria-label="Switch Camera"
                  className={`game-control flex shrink-0 touch-none items-center gap-1 rounded-full border-2 border-slate-200/80 bg-slate-950/88 font-extrabold text-white shadow-xl hover:bg-slate-800 ${
                    effectiveShortLandscape
                      ? 'h-8 px-2 text-[10px]'
                      : 'h-9 px-2.5 text-[10px] sm:h-10 sm:px-3 sm:text-[11px]'
                  }`}
                >
                  <Camera className="h-3.5 w-3.5 text-amber-400" />
                  <span>
                    {hud.cameraMode === 'cabin'
                      ? t(lang, 'camCabin')
                      : hud.cameraMode === 'close_cabin'
                      ? t(lang, 'camCloseCabin')
                      : hud.cameraMode === 'distant'
                      ? t(lang, 'camDistant')
                      : hud.cameraMode === 'rear'
                      ? t(lang, 'camRear')
                      : hud.cameraMode === 'side'
                      ? t(lang, 'camSide')
                      : t(lang, 'camClose')}
                  </span>
                </button>
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    toggleFullscreen();
                  }}
                  onClick={(e) => {
                    if (e.detail === 0) toggleFullscreen();
                  }}
                  aria-label="Fullscreen and Landscape"
                  title="Fullscreen / Landscape"
                  className={`game-control flex shrink-0 touch-none items-center justify-center rounded-full border border-slate-400/70 bg-slate-950/88 text-slate-200 shadow-lg hover:bg-slate-800 ${
                    effectiveShortLandscape ? 'h-8 w-8' : 'h-9 w-9 sm:h-10 sm:w-10'
                  }`}
                >
                  <Maximize2 className="h-3.5 w-3.5 text-sky-400" />
                </button>
              </div>

              {/* Compact corner Job / Location card — never blocks the center highway */}
              <div className={`sim-hud-card min-w-0 rounded-xl px-2 py-1 text-[9.5px] sm:text-[10px] ${
                effectiveShortLandscape ? 'max-w-[186px]' : 'max-w-[208px]'
              }`}>
                <div className="flex items-center justify-between gap-1 font-display text-[11px] font-bold text-emerald-300 leading-tight">
                  <span className="truncate">
                    {lang === 'bn' ? hud.nearestPlaceNameBn : hud.nearestPlaceNameEn}
                  </span>
                  <span className="shrink-0 rounded bg-[#0c2142] px-1 py-0 text-[8px] font-semibold capitalize text-sky-200">
                    {hud.currentEnvType}
                  </span>
                </div>

                {hud.activeMission && (
                  <div className="mt-0.5 space-y-0.5 text-amber-200 leading-tight">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="truncate font-bold">
                        {hud.activeMission.jobState === 'LOADING_CARGO' ||
                        hud.activeMission.phase === 'loading'
                          ? `${lang === 'bn' ? 'লোড হচ্ছে...' : 'Loading Cargo...'} ${Math.round((hud.activeMission.loadingProgress ?? 0) * 100)}%`
                          : hud.activeMission.jobState === 'UNLOADING' ||
                            hud.activeMission.phase === 'unloading'
                          ? `${lang === 'bn' ? 'আনলোড হচ্ছে...' : 'Unloading...'} ${Math.round((hud.activeMission.unloadingProgress ?? 0) * 100)}%`
                          : hud.activeMission.jobState === 'POSITIONING_FOR_LOADING'
                          ? lang === 'bn'
                            ? 'থামান (≤৫ km/h)'
                            : 'Stop in Bay to Load'
                          : hud.activeMission.jobState === 'AT_LOADING_GARAGE'
                          ? lang === 'bn'
                            ? 'লোডিং জোনে যান'
                            : 'Drive to Loading Zone'
                          : hud.activeMission.jobState === 'LEAVING_GARAGE'
                          ? lang === 'bn'
                            ? 'গেট দিয়ে বের হন'
                            : 'Exit Garage Gate'
                          : hud.activeMission.phase === 'pickup'
                          ? hud.activeMission.remainingDistanceM <= 25
                            ? lang === 'bn'
                              ? 'থামান (≤৫ km/h)'
                              : 'Stop in Bay to Load'
                            : `${t(lang, 'pickupPhase')}: ${
                                lang === 'bn'
                                  ? NODE_MAP[hud.activeMission.mission.fromNodeId]?.nameBn
                                  : NODE_MAP[hud.activeMission.mission.fromNodeId]?.nameEn
                              }`
                          : hud.remainingDistanceM <= 30
                          ? lang === 'bn'
                            ? 'থামান (≤৫ km/h)'
                            : 'Stop to unload'
                          : lang === 'bn'
                          ? hud.activeMission.mission.titleBn
                          : hud.activeMission.mission.titleEn}
                      </span>
                      <span className="font-telemetry shrink-0 text-[9px] font-extrabold text-amber-300 tabular-nums">
                        ৳{hud.activeMission.mission.rewardBdt.toLocaleString()}
                      </span>
                    </div>
                    <div className="truncate text-[8.5px] font-semibold text-slate-300">
                      {lang === 'bn' ? hud.activeMission.mission.cargoBn : hud.activeMission.mission.cargoEn} · {hud.activeMission.mission.cargoWeightTon}t
                    </div>
                    {(hud.activeMission.phase === 'pickup' ||
                      hud.activeMission.jobState === 'AT_LOADING_GARAGE' ||
                      hud.activeMission.jobState === 'POSITIONING_FOR_LOADING') && (
                      <div className="font-mono text-[8.5px] font-bold text-amber-300 tabular-nums">
                        {lang === 'bn' ? 'বে দূরত্ব:' : 'Bay:'}{' '}
                        {Math.max(0, Math.round(hud.activeMission.remainingDistanceM))} m
                      </div>
                    )}
                    {(hud.activeMission.phase === 'loading' ||
                      hud.activeMission.phase === 'unloading') && (
                      <div className="h-1 w-full overflow-hidden rounded-full bg-slate-800">
                        <div
                          className="h-full bg-amber-400 transition-all duration-100"
                          style={{
                            width: `${Math.round(
                              ((hud.activeMission.phase === 'loading'
                                ? hud.activeMission.loadingProgress
                                : hud.activeMission.unloadingProgress) ?? 0) * 100
                            )}%`,
                          }}
                        />
                      </div>
                    )}
                  </div>
                )}

                {activeDestNode &&
                  !(
                    hud.activeMission &&
                    (hud.activeMission.phase === 'pickup' ||
                      hud.activeMission.phase === 'loading')
                  ) && (
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0 font-mono text-[9px] text-sky-300 tabular-nums">
                    <span className="truncate font-bold">
                      → {lang === 'bn' ? activeDestNode.nameBn : activeDestNode.nameEn}
                    </span>
                    <span>{hud.remainingDistanceKm.toFixed(1)} km</span>
                    {hud.etaSec !== null && (
                      <span className="text-amber-300">
                        {hud.etaSec >= 60
                          ? `${Math.floor(hud.etaSec / 60)}m${String(Math.round(hud.etaSec % 60)).padStart(2, '0')}s`
                          : `${Math.max(1, Math.round(hud.etaSec))}s`}
                      </span>
                    )}
                  </div>
                )}

                {!activeDestNode && !hud.activeMission && (
                  <div className="text-[8.5px] text-slate-400">{t(lang, 'freeRoam')}</div>
                )}

                {hud.overloaded && (
                  <div className="text-[8.5px] font-extrabold text-rose-400">
                    {t(lang, 'overloaded')}
                  </div>
                )}
                {!hud.engineRunning && (
                  <div className="text-[8.5px] font-extrabold text-rose-400">
                    {t(lang, 'engineOff')}
                  </div>
                )}
                {hud.perfWarning && (
                  <div className="mt-0.5 rounded bg-amber-950/85 px-1 py-0.5 text-[8px] font-bold text-amber-300">
                    {t(lang, 'perfWarning')}
                  </div>
                )}
              </div>
            </div>

            {/* RIGHT COLUMN: Compact Minimap visible in ALL views incl. Cabin/Cockpit! */}
            <div className="flex shrink-0 flex-col items-end gap-1.5">
              <Minimap
                playerX={hud.playerX}
                playerZ={hud.playerZ}
                playerHeading={hud.playerHeading}
                activeRouteNodeIds={hud.activeRouteNodeIds}
                destinationNodeId={hud.destinationNodeId}
                compact={effectiveShortLandscape || isCockpitView}
                onClick={() => setScreen('map')}
              />
              {!isCockpitView && (() => {
                const speedFrac = Math.min(1, Math.max(0, hud.speedKmh / 140));
                const needleDeg = -115 + speedFrac * 230;
                const arcLen = 148;
                const arcDash = arcLen * speedFrac;
                return (
                  <div
                    className={`sim-hud-card rounded-2xl ${
                      effectiveShortLandscape
                        ? 'w-[100px] px-1.5 py-1'
                        : 'w-[116px] px-2 py-1.5 sm:w-[134px]'
                    }`}
                  >
                    <div className="relative mx-auto flex items-center justify-center">
                      <svg viewBox="0 0 120 76" className={effectiveShortLandscape ? 'h-11 w-20' : 'h-14 w-24 sm:h-16 sm:w-28'}>
                        <path
                          d="M 16 66 A 46 46 0 1 1 104 66"
                          fill="none"
                          stroke="#1e293b"
                          strokeWidth="9"
                          strokeLinecap="round"
                        />
                        <path
                          d="M 16 66 A 46 46 0 1 1 104 66"
                          fill="none"
                          stroke={speedFrac > 0.78 ? '#ef4444' : speedFrac > 0.5 ? '#facc15' : '#38bdf8'}
                          strokeWidth="7"
                          strokeLinecap="round"
                          strokeDasharray={`${arcDash} ${arcLen + 40}`}
                        />
                        <g transform={`translate(60, 60) rotate(${needleDeg})`}>
                          <line x1="0" y1="0" x2="0" y2="-38" stroke="#ef4444" strokeWidth="2.8" strokeLinecap="round" />
                          <circle cx="0" cy="0" r="4.5" fill="#f8fafc" stroke="#0f172a" strokeWidth="1.5" />
                        </g>
                        <text
                          x="60"
                          y="54"
                          textAnchor="middle"
                          fill="#ffffff"
                          fontSize="24"
                          fontWeight="900"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {hud.speedKmh}
                        </text>
                        <text
                          x="60"
                          y="67"
                          textAnchor="middle"
                          fill="#94a3b8"
                          fontSize="8.5"
                          fontWeight="700"
                          fontFamily="Plus Jakarta Sans, sans-serif"
                        >
                          KM/H
                        </text>
                      </svg>
                    </div>
                    <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-900">
                      <div
                        className={`h-full transition-all duration-75 ${
                          rpmPct > 84
                            ? 'bg-rose-500'
                            : rpmPct > 60
                            ? 'bg-amber-400'
                            : 'bg-emerald-400'
                        }`}
                        style={{ width: `${rpmPct}%` }}
                      />
                    </div>
                    <div className="font-telemetry mt-1 flex items-center justify-between text-[9px] font-extrabold tabular-nums sm:text-[10px]">
                      <span className="rounded bg-[#0d244a] px-1.5 py-[1px] text-amber-300">
                        G:{hud.gear}
                      </span>
                      <span className={hud.damagePercent > 60 ? 'text-rose-400' : 'text-slate-300'}>
                        D:{hud.damagePercent}%
                      </span>
                      <span className="flex items-center gap-0.5">
                        <Fuel
                          className={`h-2.5 w-2.5 ${
                            hud.fuelPercent < 20 ? 'text-rose-400' : 'text-amber-400'
                          }`}
                        />
                        <span className={hud.fuelPercent < 20 ? 'text-rose-400' : 'text-amber-300'}>
                          {hud.fuelPercent}%
                        </span>
                      </span>
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>

          {/* Contextual Fuel Station / Repair Prompt */}
          {(hud.nearFuelStation || hud.nearRepairBay) && (
            <div className="pointer-events-auto absolute left-1/2 top-16 z-20 flex -translate-x-1/2 items-center gap-2 rounded-2xl border border-amber-400/70 bg-slate-950/92 px-3 py-1.5 shadow-2xl sm:top-3">
              {hud.nearFuelStation && hud.fuelPercent < 99 && (
                <button
                  onClick={handleRefuel}
                  className="flex items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-amber-400"
                >
                  <Fuel className="h-3.5 w-3.5" />
                  {t(lang, 'refuelBtn')}
                </button>
              )}
              {hud.nearRepairBay && hud.damagePercent > 0 && (
                <button
                  onClick={handleRepair}
                  className="flex items-center gap-1.5 rounded-xl bg-sky-500 px-3 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-sky-400"
                >
                  <Wrench className="h-3.5 w-3.5" />
                  {t(lang, 'repairBtn')}
                </button>
              )}
            </div>
          )}

          {/* Out-of-fuel rescue prompt */}
          {hud.fuelPercent <= 0 && (
            <div className="pointer-events-auto absolute left-1/2 top-20 z-20 -translate-x-1/2 rounded-xl border border-rose-500 bg-slate-950/95 px-4 py-3 text-center shadow-2xl">
              <div className="text-xs font-extrabold text-rose-400">Out of Diesel!</div>
              <button
                onClick={() => engineRef.current?.refuelFull()}
                className="mt-2 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-extrabold text-slate-950"
              >
                Emergency Tow & Refuel
              </button>
            </div>
          )}

          {/* Compact non-blocking tilt error chip — ONLY shown on real sensor/permission error (never on normal startup!) */}
          {save.settings.controlStyle === 'tilt' &&
            ((tilt.sensorStatus === 'permission_required' && tilt.permissionAttempted) ||
              (tilt.sensorStatus === 'no_events' && screen === 'playing') ||
              tilt.sensorStatus === 'denied' ||
              tilt.sensorStatus === 'unsupported' ||
              tilt.sensorStatus === 'insecure') && (
              <div className="pointer-events-auto absolute left-1/2 top-2.5 z-20 flex -translate-x-1/2 items-center gap-2 rounded-xl border border-amber-400/70 bg-slate-950/92 px-2.5 py-1 text-[10px] font-bold text-amber-200 shadow-lg">
                <span>
                  {tilt.sensorStatus === 'permission_required'
                    ? lang === 'bn'
                      ? 'মোশন অনুমতি প্রয়োজন'
                      : 'Motion permission required'
                    : tilt.sensorStatus === 'no_events'
                    ? lang === 'bn'
                      ? 'মোশন সেন্সর সাড়া দিচ্ছে না'
                      : 'Motion sensor not responding'
                    : tilt.sensorStatus === 'insecure'
                    ? lang === 'bn'
                      ? 'টিল্টের জন্য HTTPS প্রয়োজন'
                      : 'Tilt requires HTTPS'
                    : tilt.sensorStatus === 'unsupported'
                    ? lang === 'bn'
                      ? 'টিল্ট সেন্সর সমর্থিত নয়'
                      : 'Tilt sensor unavailable'
                    : lang === 'bn'
                    ? 'মোশন পারমিশন বন্ধ আছে'
                    : 'Motion permission denied'}
                </span>
                {(tilt.sensorStatus === 'permission_required' ||
                  tilt.sensorStatus === 'no_events' ||
                  tilt.sensorStatus === 'denied') && (
                  <button
                    type="button"
                    onClick={() => {
                      if (tilt.sensorStatus === 'permission_required' || tilt.sensorStatus === 'denied') {
                        void tilt.requestPermission();
                      } else {
                        tilt.reinit();
                      }
                    }}
                    className="rounded-lg bg-amber-500 px-2 py-0.5 text-[10px] font-extrabold text-slate-950 hover:bg-amber-400 active:scale-95"
                  >
                    {lang === 'bn' ? 'পুনরায় চেষ্টা' : 'Retry'}
                  </button>
                )}
              </div>
            )}

          {/* Multi-touch controls with memoized callbacks & virtual landscape pointer mapping */}
          <TouchControls
            controlStyle={save.settings.controlStyle}
            buttonSize={save.settings.buttonSize}
            steeringSensitivity={save.settings.steeringSensitivity}
            gear={hud.gear}
            headlightsOn={hud.headlightsOn}
            handbrakeOn={hud.handbrakeOn}
            engineRunning={hud.engineRunning}
            wipersOn={Boolean(hud.wipersOn)}
            hazardOn={Boolean(hud.hazardOn)}
            leftIndicatorOn={Boolean(hud.leftIndicatorOn)}
            rightIndicatorOn={Boolean(hud.rightIndicatorOn)}
            isRaining={save.settings.weather === 'rain'}
            steeringAngle={hud.steeringAngle}
            isCompactPortrait={isPortrait && !useVirtualLandscape}
            isShortLandscape={effectiveShortLandscape}
            isRotatedLandscape={useVirtualLandscape}
            onUserGesture={handleAudioUnlock}
            onSteerChange={handleSteerChange}
            onThrottle={handleThrottle}
            onBrake={handleBrake}
            onReverse={handleReverse}
            onHorn={handleHorn}
            onToggleHeadlights={handleToggleHeadlights}
            onToggleHandbrake={handleToggleHandbrake}
            onToggleEngine={handleToggleEngine}
            onToggleWipers={handleToggleWipers}
            onToggleHazards={handleToggleHazards}
            onToggleLeftIndicator={handleToggleLeftIndicator}
            onToggleRightIndicator={handleToggleRightIndicator}
            onShiftGear={handleShiftGear}
          />

          {/* Toggleable Developer Debug Telemetry Overlay (hidden by default; F3 / `) */}
          {showDebugHud && (
            <DebugHud hud={hud} onClose={() => setShowDebugHud(false)} />
          )}
        </>
      )}

      {/* ================= PAUSE MODAL ================= */}
      {screen === 'paused' && (
        <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[#040914]/82 p-2 sm:p-4">
          <div className="sim-panel flex max-h-[92dvh] w-full max-w-xs flex-col overflow-hidden rounded-2xl text-center">
            <div className="shrink-0 border-b border-sky-400/20 px-4 py-2.5">
              <h2 className="font-display text-xl font-extrabold tracking-wide text-amber-300 sm:text-2xl">
                {t(lang, 'pause')}
              </h2>
            </div>
            <div className="modal-scroll min-h-0 flex-1 space-y-2 p-4">
              <button
                onClick={() => {
                  engineRef.current?.audio.unlock();
                  setScreen('playing');
                }}
                className="sim-btn-primary flex w-full items-center justify-center gap-2 rounded-xl py-2.5 font-display text-base font-extrabold"
              >
                <Play className="h-4 w-4 fill-current" />
                {t(lang, 'resume')}
              </button>
              <button
                onClick={() => {
                  engineRef.current?.resetToNearestRoad();
                  setScreen('playing');
                }}
                className="sim-btn-cobalt flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-bold"
              >
                <RotateCcw className="h-4 w-4" />
                {t(lang, 'restart')}
              </button>
              <button
                onClick={() => setScreen('map')}
                className="sim-btn-cobalt w-full rounded-xl py-2.5 text-sm font-bold"
              >
                {t(lang, 'map')}
              </button>
              <button
                onClick={handleOpenGarage}
                className="sim-btn-cobalt w-full rounded-xl py-2.5 text-sm font-bold"
              >
                {t(lang, 'garage')}
              </button>
              <button
                onClick={() => setScreen('settings')}
                className="sim-btn-cobalt w-full rounded-xl py-2.5 text-sm font-bold"
              >
                {t(lang, 'settings')}
              </button>
              <button
                onClick={() => setScreen('menu')}
                className="w-full rounded-xl border border-slate-600/70 bg-[#081224] py-2.5 text-xs font-bold text-slate-300 hover:text-white"
              >
                {t(lang, 'backToMenu')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= MISSION COMPLETE ================= */}
      {screen === 'mission_complete' && missionResult && (
        <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[#040914]/86 p-2 sm:p-4">
          <div className="sim-panel flex max-h-[92dvh] w-full max-w-sm flex-col overflow-hidden rounded-2xl text-center">
            <div className="modal-scroll min-h-0 flex-1 p-5 sm:p-6">
              <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full border border-emerald-400/50 bg-emerald-500/20 text-emerald-300">
                <Trophy className="h-7 w-7" />
              </div>
              <h2 className="font-display text-2xl font-extrabold text-white">
                {t(lang, 'missionComplete')}
              </h2>
              <p className="mt-1 text-xs font-semibold text-amber-300">
                {lang === 'bn' ? missionResult.mission.titleBn : missionResult.mission.titleEn}
              </p>
              <div className="font-telemetry mt-4 space-y-1.5 rounded-xl border border-slate-700/70 bg-[#081224] p-3 text-xs tabular-nums">
                <div className="flex justify-between text-slate-300">
                  <span>{t(lang, 'reward')}</span>
                  <span>৳ {missionResult.rewardBdt.toLocaleString()}</span>
                </div>
                <div className="flex justify-between text-emerald-400">
                  <span>{t(lang, 'bonus')}</span>
                  <span>+৳ {missionResult.bonusBdt.toLocaleString()}</span>
                </div>
                {missionResult.damagePenaltyBdt > 0 && (
                  <div className="flex justify-between text-rose-400">
                    <span>{t(lang, 'penalty')}</span>
                    <span>-৳ {missionResult.damagePenaltyBdt.toLocaleString()}</span>
                  </div>
                )}
                <div className="flex justify-between border-t border-slate-700 pt-1.5 text-sm font-black text-amber-300">
                  <span>{t(lang, 'totalEarned')}</span>
                  <span>৳ {missionResult.totalEarnedBdt.toLocaleString()}</span>
                </div>
              </div>
            </div>
            <div className="shrink-0 flex gap-2 border-t border-sky-400/20 bg-[#071020] p-3.5 sm:p-4">
              <button
                onClick={() => setScreen('missions')}
                className="sim-btn-cobalt flex-1 rounded-xl py-2.5 text-xs font-extrabold"
              >
                {t(lang, 'nextMission')}
              </button>
              <button
                onClick={() => {
                  const near = findNearestNode(hud.playerX, hud.playerZ).node.id;
                  const nextBoard = generateJobBoard(
                    near,
                    save.recentJobKeys ?? [],
                    (save.jobBoardSeed ?? 1) + 1,
                    6,
                    save.settings.distanceScale ?? 'playable'
                  );
                  handleStartMission(nextBoard[0] ?? MISSIONS[0]);
                }}
                className="sim-btn-primary flex-1 rounded-xl py-2.5 text-xs font-extrabold"
              >
                {lang === 'bn' ? 'পরবর্তী জব →' : 'Drive Next →'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= SUB-SCREENS ================= */}
      {screen === 'garage' && (
        <GaragePanel
          language={lang}
          moneyBdt={save.moneyBdt}
          ownedVehicles={save.ownedVehicles}
          selectedVehicleId={save.selectedVehicleId}
          previewVehicleId={previewVehicleId}
          cabColor={save.cabColor}
          cargoColor={save.cargoColor}
          upgrades={save.upgrades}
          damagePercent={hud.damagePercent}
          buyError={garageBuyError}
          isRotatedLandscape={useVirtualLandscape}
          onPreviewVehicle={handlePreviewVehicle}
          onSelectVehicle={handleSelectOwnedVehicle}
          onBuyVehicle={handleBuyVehicle}
          onOrbitDrag={handleGarageOrbitDrag}
          onResetOrbit={handleGarageResetOrbit}
          onChangeCabColor={(hex) => {
            if (previewVehicleId === save.selectedVehicleId) {
              commitSave((p) => ({ ...p, cabColor: hex }));
            }
            engineRef.current?.applyPaint(hex, save.cargoColor);
          }}
          onChangeCargoColor={(hex) => {
            if (previewVehicleId === save.selectedVehicleId) {
              commitSave((p) => ({ ...p, cargoColor: hex }));
            }
            engineRef.current?.applyPaint(save.cabColor, hex);
          }}
          onUpgrade={handleUpgrade}
          onRepair={handleRepair}
          onClose={handleCloseGarage}
        />
      )}

      {screen === 'map' && (
        <FullMapModal
          language={lang}
          playerX={hud.playerX}
          playerZ={hud.playerZ}
          playerHeading={hud.playerHeading}
          destinationNodeId={hud.destinationNodeId}
          onSelectDestination={(id) => {
            engineRef.current?.setDestination(id);
            setScreen('playing');
          }}
          onClearDestination={() => engineRef.current?.setDestination(null)}
          onClose={() => setScreen(hud.activeMission ? 'playing' : 'menu')}
          isLandscape={effectiveShortLandscape || useVirtualLandscape}
        />
      )}

      {screen === 'missions' && (
        <MissionsModal
          language={lang}
          completedIds={save.completedMissionIds}
          recentJobKeys={save.recentJobKeys ?? []}
          jobBoardSeed={save.jobBoardSeed ?? 1}
          playerX={hud.playerX}
          playerZ={hud.playerZ}
          startUnionId={save.settings.startUnionId}
          distanceScale={save.settings.distanceScale ?? 'playable'}
          activeVehicle={activeVehicle}
          ownedVehicles={save.ownedVehicles}
          moneyBdt={save.moneyBdt}
          hasActiveMission={Boolean(hud.activeMission)}
          isLandscape={effectiveShortLandscape || useVirtualLandscape}
          onRefreshBoard={() =>
            commitSave((p) => ({ ...p, jobBoardSeed: (p.jobBoardSeed ?? 1) + 1 }))
          }
          onStartMission={handleStartMission}
          onOpenGarage={handleOpenGarage}
          onClose={() => setScreen('menu')}
        />
      )}

      {screen === 'settings' && (
        <SettingsModal
          settings={save.settings}
          showDebugHud={showDebugHud}
          isLandscape={effectiveShortLandscape || useVirtualLandscape}
          tiltPermissionState={tilt.permissionState}
          tiltSupported={tilt.supported}
          tiltRequiresPermission={tilt.requiresPermission}
          onRequestTiltPermission={tilt.requestPermission}
          onCalibrateTilt={tilt.getRawAngleDeg}
          onToggleDebugHud={() => setShowDebugHud((v) => !v)}
          onChange={handleSettingsChange}
          onSpawnAtUnion={(nodeId) => {
            engineRef.current?.spawnAtNode(nodeId);
            setScreen('playing');
          }}
          onToggleFullscreen={toggleFullscreen}
          onClose={() => setScreen('menu')}
        />
      )}

      {screen === 'cloud' && (
        <CloudModal
          language={lang}
          user={user}
          statusMsg={cloudStatus}
          onSignIn={() => void handleSignIn()}
          onSignOut={() => void signOut(auth)}
          onSaveCloud={() => void handleSaveCloud()}
          onLoadCloud={() => void handleLoadCloud()}
          onClose={() => setScreen('menu')}
        />
      )}

      {screen === 'about' && (
        <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[#040914]/90 p-3 sm:p-4">
          <div className="sim-panel flex max-h-[92dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl">
            <div className="flex shrink-0 items-center justify-between border-b border-sky-400/25 bg-gradient-to-r from-[#0e2246] via-[#133267] to-[#0e2246] px-5 py-3">
              <h2 className="font-display text-lg font-extrabold text-amber-300">
                About ManikganjSimulator
              </h2>
              <button
                type="button"
                onClick={() => setScreen('menu')}
                aria-label="Close"
                className="rounded-lg bg-[#0b1b36] p-1.5 text-slate-300 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="modal-scroll min-h-0 flex-1 space-y-3 p-5">
              <p className="text-xs leading-relaxed text-slate-300">
                A real-time 3D WebGL truck driving simulator inspired by Manikganj District,
                Bangladesh — covering all seven upazilas (Manikganj Sadar, Singair, Saturia,
                Shibalaya, Ghior, Harirampur, and Daulatpur) with connected roads, rural and town
                environments, cargo loading/unloading depots, and authentic multi-truck diesel audio.
              </p>
              <div className="space-y-1.5 rounded-xl border border-slate-700/70 bg-[#081224] p-3 text-[11px] text-slate-400">
                <div>
                  <strong className="text-emerald-300">Map Accuracy:</strong> Built-in roads use an
                  offline stylized local 3D coordinate system aligned to bridges and intersections.
                  Use <em>Import OSM GeoJSON</em> inside the Map view to overlay verified
                  OpenStreetMap roads (ODbL attribution applies).
                </div>
                <div>
                  <strong className="text-sky-300">Live Cockpit & Audio:</strong> Cabin mode
                  includes live dynamic gauges, GPS screen, windshield wipers & rain droplets, and
                  secondary-camera rear-view & side mirrors. Heavy diesel synthesis & dual-tone horn
                  silence automatically on exit/background.
                </div>
                <div>
                  <strong className="text-amber-300">Landscape & PWA Install:</strong> Tap the
                  fullscreen icon on Android Chrome to enter hardware landscape, or use in-game
                  virtual Landscape fallback when browser rotation locking is blocked. Installable
                  as an offline-ready Android PWA.
                </div>
              </div>
              <div className="rounded-xl border border-amber-400/30 bg-amber-950/25 px-3 py-2 text-center text-xs font-bold text-amber-300">
                Created by Akash Sheikh
              </div>
            </div>
            <div className="shrink-0 border-t border-sky-400/20 bg-[#071020] px-5 py-3">
              <button
                type="button"
                onClick={() => setScreen('menu')}
                className="sim-btn-primary w-full rounded-xl py-2.5 font-display text-sm font-extrabold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
