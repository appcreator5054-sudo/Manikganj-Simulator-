import React, { useState } from 'react';
import {
  Check,
  Gamepad2,
  Globe,
  Maximize2,
  Monitor,
  Settings as SettingsIcon,
  Sliders,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { t } from '../data/i18n';
import { MANIKGANJ_65_UNIONS, UPAZILA_LIST } from '../data/unionsGraph';
import {
  ButtonSize,
  CameraMode,
  ControlStyle,
  DistanceScaleMode,
  GameSettings,
  GraphicsQuality,
  Language,
  OrientationPref,
  SimTimeMode,
  TimeOfDay,
  TrafficDensity,
  WeatherType,
} from '../types/game';
import { TiltPermissionState } from '../hooks/useTiltSteering';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsModalProps {
  settings: GameSettings;
  showDebugHud?: boolean;
  onToggleDebugHud?: () => void;
  onChange: (next: GameSettings) => void;
  onSpawnAtUnion?: (nodeId: string) => void;
  onToggleFullscreen: () => void;
  onClose: () => void;
  isLandscape?: boolean;
  tiltPermissionState?: TiltPermissionState;
  tiltSupported?: boolean;
  tiltRequiresPermission?: boolean;
  onRequestTiltPermission?: () => Promise<TiltPermissionState>;
  onCalibrateTilt?: () => number;
}

type TabId = 'graphics' | 'controls' | 'audio' | 'gameplay' | 'language';

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  showDebugHud = false,
  onToggleDebugHud,
  onChange,
  onSpawnAtUnion,
  onToggleFullscreen,
  onClose,
  isLandscape = false,
  tiltPermissionState = 'idle',
  tiltSupported = true,
  tiltRequiresPermission = false,
  onRequestTiltPermission,
  onCalibrateTilt,
}) => {
  const [activeTab, setActiveTab] = useState<TabId>('graphics');
  const [savedNotice, setSavedNotice] = useState(false);
  const [tiltNotice, setTiltNotice] = useState('');
  const lang = settings.language;
  const set = <K extends keyof GameSettings>(key: K, val: GameSettings[K]) => {
    onChange({ ...settings, [key]: val });
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 1600);
  };
  const handleSelectControlStyle = async (style: ControlStyle) => {
    if (style !== 'tilt') {
      setTiltNotice('');
      onChange({ ...settings, controlStyle: style, tiltSteeringEnabled: false });
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 1600);
      return;
    }
    if (onRequestTiltPermission) {
      const state = await onRequestTiltPermission();
      if (state !== 'granted') {
        setTiltNotice(
          state === 'insecure'
            ? t(lang, 'tiltNoteInsecure')
            : state === 'unsupported'
            ? t(lang, 'tiltNoteUnsupported')
            : t(lang, 'tiltNoteDenied')
        );
        return;
      }
    }
    setTiltNotice('');
    onChange({ ...settings, controlStyle: 'tilt', tiltSteeringEnabled: true });
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 1600);
  };
  const handleCalibrateTilt = () => {
    const raw = onCalibrateTilt ? onCalibrateTilt() : 0;
    const rounded = Math.round(raw * 10) / 10;
    set('tiltOffsetDeg', rounded);
    setTiltNotice(`${t(lang, 'tiltCalibrated')} (${rounded}°)`);
    window.setTimeout(() => setTiltNotice(''), 2000);
  };

  const pill = (active: boolean) =>
    `rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
      active
        ? 'border-sky-300 bg-gradient-to-b from-sky-400 to-blue-600 text-white shadow-[0_0_12px_rgba(56,189,248,0.35)]'
        : 'border-slate-700 bg-[#0b1930] text-slate-300 hover:border-sky-400/50 hover:text-white'
    }`;

  const tabs: Array<{ id: TabId; labelEn: string; labelBn: string; icon: React.ReactNode }> = [
    { id: 'graphics', labelEn: 'Graphics', labelBn: 'গ্রাফিক্স', icon: <Monitor className="h-4 w-4" /> },
    { id: 'controls', labelEn: 'Controls', labelBn: 'কন্ট্রোল', icon: <Gamepad2 className="h-4 w-4" /> },
    { id: 'audio', labelEn: 'Audio', labelBn: 'অডিও', icon: <Volume2 className="h-4 w-4" /> },
    { id: 'gameplay', labelEn: 'Gameplay', labelBn: 'গেমপ্লে', icon: <Sliders className="h-4 w-4" /> },
    { id: 'language', labelEn: 'Language', labelBn: 'ভাষা', icon: <Globe className="h-4 w-4" /> },
  ];

  return (
    <div className="safe-area-pad pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[#040914]/92">
      <div className="sim-panel flex h-full max-h-full w-full max-w-4xl flex-col overflow-hidden rounded-2xl">
        {/* Strict Single-Row Header — Close/X button ALWAYS visible in fullscreen landscape! */}
        <div className="flex shrink-0 flex-nowrap items-center justify-between gap-2 border-b border-sky-400/25 bg-gradient-to-r from-[#0e2246] via-[#133267] to-[#0e2246] px-3 py-2 sm:px-4 sm:py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <SettingsIcon className="h-4 w-4 shrink-0 text-amber-300 sm:h-5 sm:w-5" />
            <h2 className="truncate font-display text-base font-extrabold tracking-wide text-white sm:text-lg">
              {t(lang, 'settings')}
            </h2>
            {savedNotice && (
              <span className="flex shrink-0 items-center gap-1 rounded-full border border-emerald-400/50 bg-emerald-950/85 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                <Check className="h-3 w-3" />
                {t(lang, 'savedToast')}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={lang === 'bn' ? 'বন্ধ করুন' : 'Close'}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-sky-300/40 bg-[#0b1b36] text-white shadow hover:bg-rose-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Two-Column Body: min-h-0 on BOTH flex wrappers fixes Android & rotated virtual landscape clipping */}
        <div className={`flex min-h-0 flex-1 overflow-hidden ${isLandscape ? 'flex-row' : 'flex-col sm:flex-row'}`}>
          {/* Category Tabs */}
          <div
            className={`flex shrink-0 gap-1 bg-[#081224] p-2 ${
              isLandscape
                ? 'modal-scroll w-36 flex-col overflow-x-hidden overflow-y-auto border-r border-slate-700/60'
                : 'modal-scroll-x sm:modal-scroll border-b border-slate-700/60 sm:w-44 sm:flex-col sm:overflow-x-hidden sm:overflow-y-auto sm:border-b-0 sm:border-r sm:p-2.5'
            }`}
          >
            {tabs.map((tab) => (
              <button
                type="button"
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex shrink-0 items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-xs font-bold transition ${
                  activeTab === tab.id
                    ? 'border-sky-300 bg-gradient-to-r from-blue-600 to-sky-500 text-white shadow-md'
                    : 'border-transparent bg-transparent text-slate-300 hover:bg-[#0f203d] hover:text-white'
                }`}
              >
                {tab.icon}
                <span className="truncate">{lang === 'bn' ? tab.labelBn : tab.labelEn}</span>
              </button>
            ))}
          </div>

          {/* Right Options Area — constrained flex child with smooth touch scrolling */}
          <div className="modal-scroll min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-3 pb-6 sm:p-4 sm:pb-8">
            {activeTab === 'graphics' && (
              <>
                <div className="border-b border-slate-700/60 pb-2">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-sky-300">
                    {lang === 'bn' ? 'গ্রাফিক্স ও পারফরম্যান্স' : 'Graphics & Performance'}
                  </h3>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    {lang === 'bn'
                      ? 'আপনার ডিভাইস অনুযায়ী মান, আবহাওয়া ও ট্রাফিক ঘনত্ব নির্বাচন করুন।'
                      : 'Adjust visual quality, weather, lighting mood, and road traffic density.'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-200">{t(lang, 'graphics')}</span>
                  <div className="flex flex-wrap gap-1.5">
                    {(['low', 'medium', 'high', 'ultra'] as GraphicsQuality[]).map((g) => (
                      <button
                        type="button"
                        key={g}
                        onClick={() => set('graphics', g)}
                        className={pill(settings.graphics === g)}
                      >
                        {t(lang, g)}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-200">{t(lang, 'timeOfDay')}</span>
                  <div className="flex flex-wrap gap-1.5">
                    {(['day', 'sunset', 'night'] as TimeOfDay[]).map((tod) => (
                      <button
                        type="button"
                        key={tod}
                        onClick={() => set('timeOfDay', tod)}
                        className={pill(settings.timeOfDay === tod)}
                      >
                        {t(lang, tod)}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-200">{t(lang, 'weather')}</span>
                  <div className="flex flex-wrap gap-1.5">
                    {(['clear', 'cloudy', 'rain'] as WeatherType[]).map((w) => (
                      <button
                        type="button"
                        key={w}
                        onClick={() => set('weather', w)}
                        className={pill(settings.weather === w)}
                      >
                        {t(lang, w)}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-200">{t(lang, 'trafficDensity')}</span>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        ['low', 'trafficLow', '5'],
                        ['medium', 'trafficMedium', '12'],
                        ['high', 'trafficHigh', '22'],
                      ] as Array<[TrafficDensity, 'trafficLow' | 'trafficMedium' | 'trafficHigh', string]>
                    ).map(([d, lbl, countHint]) => (
                      <button
                        type="button"
                        key={d}
                        onClick={() => set('trafficDensity', d)}
                        className={pill((settings.trafficDensity ?? 'medium') === d)}
                      >
                        {t(lang, lbl)} ({countHint})
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-700/60 pt-3">
                  <span className="text-xs font-bold text-slate-200">{t(lang, 'orientation')}</span>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        ['auto', 'orientAuto'],
                        ['landscape', 'orientLandscape'],
                        ['portrait', 'orientPortrait'],
                      ] as Array<[OrientationPref, 'orientAuto' | 'orientLandscape' | 'orientPortrait']>
                    ).map(([o, lbl]) => (
                      <button
                        type="button"
                        key={o}
                        onClick={() => set('orientation', o)}
                        className={pill(settings.orientation === o)}
                      >
                        {t(lang, lbl)}
                      </button>
                    ))}
                  </div>
                </div>
                <p className="text-[11px] leading-snug text-slate-400">
                  {t(lang, 'landscapeFallbackNote')}
                </p>
              </>
            )}

            {activeTab === 'controls' && (
              <>
                <div className="border-b border-slate-700/60 pb-2">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-sky-300">
                    {lang === 'bn' ? 'কন্ট্রোল ও ক্যামেরা' : 'Controls, Sensitivity & Camera'}
                  </h3>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    {lang === 'bn'
                      ? 'স্টিয়ারিং পদ্ধতি, বাটনের আকার ও ক্যামেরার দূরত্ব সাজিয়ে নিন।'
                      : 'Configure steering style, button size, sensitivity, and camera view.'}
                  </p>
                </div>
                <div className="space-y-2.5 rounded-xl border border-sky-500/30 bg-[#081224] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-100">{t(lang, 'controls')}</span>
                    <div className="flex flex-wrap gap-1.5">
                      {(['wheel', 'buttons', 'joystick', 'tilt'] as ControlStyle[]).map((c) => (
                        <button
                          type="button"
                          key={c}
                          onClick={() => void handleSelectControlStyle(c)}
                          className={pill(settings.controlStyle === c)}
                        >
                          {t(lang, c)}
                        </button>
                      ))}
                    </div>
                  </div>

                  {!tiltSupported && (
                    <p className="text-[11px] font-medium text-amber-300">
                      {tiltPermissionState === 'insecure'
                        ? t(lang, 'tiltNoteInsecure')
                        : t(lang, 'tiltNoteUnsupported')}
                    </p>
                  )}
                  {tiltSupported && tiltRequiresPermission && tiltPermissionState === 'idle' && (
                    <p className="text-[11px] text-sky-300">{t(lang, 'tiltNoteIosPrompt')}</p>
                  )}
                  {tiltPermissionState === 'denied' && (
                    <p className="text-[11px] font-medium text-rose-300">
                      {t(lang, 'tiltNoteDenied')}
                    </p>
                  )}
                  {tiltNotice && (
                    <p className="text-[11px] font-semibold text-emerald-300">{tiltNotice}</p>
                  )}

                  {settings.controlStyle !== 'tilt' && (
                    <label className="block space-y-1.5 border-t border-slate-700/70 pt-2">
                      <div className="flex justify-between text-xs font-semibold text-slate-200">
                        <span>{t(lang, 'steeringSens')}</span>
                        <span className="font-telemetry text-amber-300 tabular-nums">
                          {settings.steeringSensitivity.toFixed(1)}×
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.6}
                        max={1.5}
                        step={0.1}
                        value={settings.steeringSensitivity}
                        onChange={(e) => set('steeringSensitivity', Number(e.target.value))}
                        className="w-full accent-sky-400"
                      />
                    </label>
                  )}

                  {settings.controlStyle === 'tilt' && (
                    <div className="space-y-2 border-t border-slate-700/70 pt-2">
                      <div className="grid gap-2 sm:grid-cols-2">
                        <label className="block space-y-1">
                          <div className="flex justify-between text-[11px] text-slate-300">
                            <span>{t(lang, 'tiltSensitivity')}</span>
                            <span className="font-telemetry text-amber-300 tabular-nums">
                              {(settings.tiltSensitivity ?? 1.0).toFixed(1)}×
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0.5}
                            max={2.0}
                            step={0.1}
                            value={settings.tiltSensitivity ?? 1.0}
                            onChange={(e) => set('tiltSensitivity', Number(e.target.value))}
                            className="w-full accent-sky-400"
                          />
                        </label>
                        <label className="block space-y-1">
                          <div className="flex justify-between text-[11px] text-slate-300">
                            <span>{t(lang, 'tiltDeadZone')}</span>
                            <span className="font-telemetry text-amber-300 tabular-nums">
                              {Math.round((settings.tiltDeadZone ?? 0.06) * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={0.25}
                            step={0.01}
                            value={settings.tiltDeadZone ?? 0.06}
                            onChange={(e) => set('tiltDeadZone', Number(e.target.value))}
                            className="w-full accent-amber-400"
                          />
                        </label>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={() => set('tiltInvert', !settings.tiltInvert)}
                          className={pill(Boolean(settings.tiltInvert))}
                        >
                          {t(lang, 'tiltInvert')}: {settings.tiltInvert ? t(lang, 'tiltOn') : t(lang, 'tiltOff')}
                        </button>
                        <button
                          type="button"
                          onClick={handleCalibrateTilt}
                          className="rounded-lg border border-emerald-400/50 bg-emerald-950/70 px-3 py-1.5 text-xs font-bold text-emerald-200 transition hover:bg-emerald-900"
                        >
                          {t(lang, 'tiltCalibrate')}
                        </button>
                      </div>
                      <p className="text-[10.5px] leading-snug text-slate-400">
                        {t(lang, 'tiltNoteActive')}
                      </p>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-200">{t(lang, 'buttonSize')}</span>
                  <div className="flex flex-wrap gap-1.5">
                    {(['small', 'medium', 'large'] as ButtonSize[]).map((sz) => (
                      <button
                        type="button"
                        key={sz}
                        onClick={() => set('buttonSize', sz)}
                        className={pill(settings.buttonSize === sz)}
                      >
                        {t(lang, sz)}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-200">{t(lang, 'cameraMode')}</span>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        ['cabin', 'camCabin'],
                        ['close_cabin', 'camCloseCabin'],
                        ['close', 'camClose'],
                        ['distant', 'camDistant'],
                        ['rear', 'camRear'],
                        ['side', 'camSide'],
                      ] as Array<
                        [
                          CameraMode,
                          'camCabin' | 'camCloseCabin' | 'camClose' | 'camDistant' | 'camRear' | 'camSide',
                        ]
                      >
                    ).map(([m, lbl]) => (
                      <button
                        type="button"
                        key={m}
                        onClick={() => set('cameraMode', m)}
                        className={pill(settings.cameraMode === m)}
                      >
                        {t(lang, lbl)}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block space-y-1 rounded-xl border border-slate-700/70 bg-[#081224] p-3">
                    <div className="flex justify-between text-xs text-slate-300">
                      <span>{t(lang, 'cameraDist')}</span>
                      <span className="font-telemetry tabular-nums">{settings.cameraDistance.toFixed(1)}m</span>
                    </div>
                    <input
                      type="range"
                      min={9}
                      max={20}
                      step={0.5}
                      value={settings.cameraDistance}
                      onChange={(e) => set('cameraDistance', Number(e.target.value))}
                      className="w-full accent-amber-400"
                    />
                  </label>
                  <label className="block space-y-1 rounded-xl border border-slate-700/70 bg-[#081224] p-3">
                    <div className="flex justify-between text-xs text-slate-300">
                      <span>{t(lang, 'cameraHeight')}</span>
                      <span className="font-telemetry tabular-nums">{settings.cameraHeight.toFixed(1)}m</span>
                    </div>
                    <input
                      type="range"
                      min={3.8}
                      max={10.5}
                      step={0.2}
                      value={settings.cameraHeight}
                      onChange={(e) => set('cameraHeight', Number(e.target.value))}
                      className="w-full accent-amber-400"
                    />
                  </label>
                </div>
                <label className="block space-y-1 rounded-xl border border-slate-700/70 bg-[#081224] p-3">
                  <div className="flex justify-between text-xs text-slate-300">
                    <span>{t(lang, 'cameraSmoothing')}</span>
                    <span className="font-telemetry tabular-nums">
                      {Math.round((settings.cameraSmoothing ?? 0.7) * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.2}
                    max={1.0}
                    step={0.05}
                    value={settings.cameraSmoothing ?? 0.7}
                    onChange={(e) => set('cameraSmoothing', Number(e.target.value))}
                    className="w-full accent-sky-400"
                  />
                </label>
              </>
            )}

            {activeTab === 'audio' && (
              <div className="space-y-3">
                <div className="border-b border-slate-700/60 pb-2">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-sky-300">
                    {lang === 'bn' ? 'অডিও ও শব্দ' : 'Audio & Sound'}
                  </h3>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    {lang === 'bn'
                      ? 'ইঞ্জিন, হর্ন ও পরিবেশের শব্দের মাত্রা আলাদাভাবে নিয়ন্ত্রণ করুন।'
                      : 'Balance master, diesel engine, air horn, and ambient road volume.'}
                  </p>
                </div>
                <div className="flex items-center justify-between rounded-xl border border-slate-700/70 bg-[#081224] p-3">
                  <span className="text-xs font-bold text-slate-200">{t(lang, 'audio')}</span>
                  <button
                    type="button"
                    onClick={() => set('muted', !settings.muted)}
                    className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold ${
                      settings.muted
                        ? 'bg-rose-600 text-white'
                        : 'bg-emerald-600 text-white'
                    }`}
                  >
                    {settings.muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                    {settings.muted ? 'Muted' : 'Sound On'}
                  </button>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {(
                    [
                      ['masterVolume', 'masterVol'],
                      ['engineVolume', 'engineVol'],
                      ['hornVolume', 'hornVol'],
                      ['ambientVolume', 'ambientVol'],
                    ] as const
                  ).map(([k, lbl]) => (
                    <label
                      key={k}
                      className="block space-y-1.5 rounded-xl border border-slate-700/70 bg-[#081224] p-3"
                    >
                      <div className="flex justify-between text-xs text-slate-300">
                        <span>{t(lang, lbl)}</span>
                        <span className="font-telemetry text-amber-300 tabular-nums">
                          {Math.round(settings[k] * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={settings[k]}
                        onChange={(e) => set(k, Number(e.target.value))}
                        className="w-full accent-emerald-400"
                      />
                    </label>
                  ))}
                </div>
              </div>
            )}

            {activeTab === 'gameplay' && (
              <div className="space-y-4">
                <div className="border-b border-slate-700/60 pb-2">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-sky-300">
                    {lang === 'bn' ? 'গেমপ্লে ও ড্রাইভিং সহায়তা' : 'Gameplay & Driving Assistance'}
                  </h3>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    {lang === 'bn'
                      ? 'গিয়ার, শুরুর ইউনিয়ন, ফুলস্ক্রিন ও ডিবাগ টেলিমেট্রি পরিচালনা করুন।'
                      : 'Transmission mode, starting union, fullscreen, and optional debug overlay.'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-200">Transmission</span>
                  <button
                    type="button"
                    onClick={() => set('autoGear', !settings.autoGear)}
                    className={pill(settings.autoGear)}
                  >
                    Auto Gear: {settings.autoGear ? 'ON' : 'OFF'}
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-200">{t(lang, 'simMode')}</span>
                  <div className="flex gap-1.5">
                    {(
                      [
                        ['quick', 'quickMode'],
                        ['realistic', 'realMode'],
                      ] as Array<[SimTimeMode, 'quickMode' | 'realMode']>
                    ).map(([sm, lbl]) => (
                      <button
                        type="button"
                        key={sm}
                        onClick={() => set('simMode', sm)}
                        className={pill((settings.simMode ?? 'quick') === sm)}
                      >
                        {t(lang, lbl)}
                      </button>
                    ))}
                  </div>
                </div>
                <p className="text-[11px] text-slate-400">{t(lang, 'simModeNote')}</p>

                <div className="space-y-2 border-t border-slate-700/60 pt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-200">{t(lang, 'distanceScale')}</span>
                    <div className="flex gap-1.5">
                      {(
                        [
                          ['playable', 'scalePlayable'],
                          ['realistic', 'scaleRealistic'],
                        ] as Array<[DistanceScaleMode, 'scalePlayable' | 'scaleRealistic']>
                      ).map(([mode, lbl]) => (
                        <button
                          type="button"
                          key={mode}
                          onClick={() => set('distanceScale', mode)}
                          className={pill((settings.distanceScale ?? 'playable') === mode)}
                        >
                          {t(lang, lbl)}
                        </button>
                      ))}
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-400">{t(lang, 'scaleNote')}</p>
                </div>

                <div className="space-y-2 border-t border-slate-700/60 pt-3">
                  <label className="block space-y-1.5">
                    <span className="text-xs font-bold text-slate-200">{t(lang, 'startUnion')}</span>
                    <div className="flex gap-2">
                      <select
                        value={settings.startUnionId ?? 'random'}
                        onChange={(e) => set('startUnionId', e.target.value)}
                        className="flex-1 rounded-lg border border-slate-600 bg-[#081224] px-2.5 py-2 text-xs font-semibold text-white outline-none focus:border-sky-400"
                      >
                        <option value="random">{t(lang, 'randomUnion')}</option>
                        {UPAZILA_LIST.map((up) => (
                          <optgroup
                            key={up.id}
                            label={`${lang === 'bn' ? up.nameBn : up.nameEn} (${up.expectedCount})`}
                          >
                            {MANIKGANJ_65_UNIONS.filter((u) => u.upazila === up.id).map((u) => {
                              const nodeId = u.reuseNodeId ?? u.id;
                              return (
                                <option key={u.id} value={nodeId}>
                                  {lang === 'bn' ? u.nameBn : `${u.nameEn} (${u.nameBn})`}
                                </option>
                              );
                            })}
                          </optgroup>
                        ))}
                      </select>
                      {onSpawnAtUnion && (
                        <button
                          type="button"
                          onClick={() => {
                            const selected = settings.startUnionId ?? 'random';
                            const target =
                              selected === 'random'
                                ? (() => {
                                    const pick =
                                      MANIKGANJ_65_UNIONS[
                                        Math.floor(Math.random() * MANIKGANJ_65_UNIONS.length)
                                      ];
                                    return pick.reuseNodeId ?? pick.id;
                                  })()
                                : selected;
                            onSpawnAtUnion(target);
                          }}
                          className="sim-btn-primary shrink-0 rounded-lg px-3 py-2 text-xs font-extrabold"
                        >
                          {t(lang, 'spawnNow')}
                        </button>
                      )}
                    </div>
                  </label>
                  <p className="text-[11px] text-slate-400">{t(lang, 'startUnionNote')}</p>
                </div>

                <div className="flex flex-wrap gap-2 border-t border-slate-700/60 pt-3">
                  <button
                    type="button"
                    onClick={onToggleFullscreen}
                    className="sim-btn-cobalt flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold"
                  >
                    <Maximize2 className="h-3.5 w-3.5" />
                    {t(lang, 'fullscreen')}
                  </button>
                  {onToggleDebugHud && (
                    <button
                      type="button"
                      onClick={onToggleDebugHud}
                      className={pill(showDebugHud)}
                    >
                      Debug Telemetry (F3): {showDebugHud ? 'ON' : 'OFF'}
                    </button>
                  )}
                  <PWAInstallButton />
                </div>

                <div className="rounded-xl border border-slate-700/60 bg-[#081224] p-3 text-[11px] text-slate-400">
                  <strong className="text-slate-200">Custom 3D Truck Models (GLB):</strong> Default
                  truck loads from{' '}
                  <code className="text-amber-300">/public/assets/trucks/truck-01/truck 3d.glb</code>{' '}
                  with automatic procedural fallback if unavailable.
                </div>
              </div>
            )}

            {activeTab === 'language' && (
              <div className="space-y-4">
                <div className="text-xs font-bold text-slate-200">{t(lang, 'language')}</div>
                <div className="grid grid-cols-2 gap-3">
                  {(['en', 'bn'] as Language[]).map((l) => (
                    <button
                      type="button"
                      key={l}
                      onClick={() => set('language', l)}
                      className={`rounded-xl border-2 p-4 text-center font-display text-base font-extrabold transition ${
                        settings.language === l
                          ? 'border-amber-300 bg-gradient-to-b from-blue-600/60 to-[#0e2246] text-white'
                          : 'border-slate-700 bg-[#081224] text-slate-300 hover:border-sky-400/60'
                      }`}
                    >
                      {l === 'en' ? 'English' : 'বাংলা (Bengali)'}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer Apply Bar */}
        <div className="flex shrink-0 items-center justify-between border-t border-sky-400/20 bg-[#071020] px-4 py-2 sm:py-2.5">
          <span className="text-[11px] font-medium text-slate-400">
            {savedNotice ? t(lang, 'savedToast') : ''}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="sim-btn-primary flex items-center gap-1.5 rounded-xl px-5 py-2 font-display text-sm font-extrabold"
          >
            <Check className="h-4 w-4" />
            {t(lang, 'applyClose')}
          </button>
        </div>
      </div>
    </div>
  );
};
