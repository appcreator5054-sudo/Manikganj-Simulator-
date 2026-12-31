import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Lock,
  MoveHorizontal,
  RotateCcw,
  ShoppingBag,
  Truck,
  Wrench,
  X,
} from 'lucide-react';
import { getTruckAudioProfile } from '../data/audioProfiles';
import { t } from '../data/i18n';
import {
  CAB_PAINT_SWATCHES,
  CARGO_PAINT_SWATCHES,
  getVehicleCategoryMeta,
  VEHICLES,
} from '../data/vehicles';
import { Language, PlayerUpgrades, VehicleConfig } from '../types/game';
import { TruckThumbnail } from './TruckThumbnail';

type GarageTab =
  | 'all'
  | 'owned'
  | 'small_open'
  | 'covered'
  | 'dump'
  | 'tanker'
  | 'container'
  | 'heavy_trailer';

interface GaragePanelProps {
  language: Language;
  moneyBdt: number;
  ownedVehicles: string[];
  selectedVehicleId: string;
  previewVehicleId: string;
  cabColor: string;
  cargoColor: string;
  upgrades: PlayerUpgrades;
  damagePercent: number;
  buyError?: string;
  isRotatedLandscape?: boolean;
  onPreviewVehicle: (vehicleId: string) => void;
  onSelectVehicle: (vehicleId: string) => void;
  onBuyVehicle: (vehicleId: string) => void;
  onOrbitDrag: (dxNorm: number, dyNorm: number) => void;
  onResetOrbit: () => void;
  onChangeCabColor: (hex: string) => void;
  onChangeCargoColor: (hex: string) => void;
  onUpgrade: (key: keyof PlayerUpgrades) => void;
  onRepair: () => void;
  onClose: () => void;
}

const UPGRADE_COST = [0, 12000, 26000, 48000];

export const GaragePanel: React.FC<GaragePanelProps> = ({
  language,
  moneyBdt,
  ownedVehicles,
  selectedVehicleId,
  previewVehicleId,
  cabColor,
  cargoColor,
  upgrades,
  damagePercent,
  buyError,
  isRotatedLandscape = false,
  onPreviewVehicle,
  onSelectVehicle,
  onBuyVehicle,
  onOrbitDrag,
  onResetOrbit,
  onChangeCabColor,
  onChangeCargoColor,
  onUpgrade,
  onRepair,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<GarageTab>('all');
  const [confirmBuyVehicle, setConfirmBuyVehicle] = useState<VehicleConfig | null>(null);

  const effectiveOwned = useMemo(() => {
    const s = new Set(ownedVehicles);
    for (const v of VEHICLES) {
      if (v.isDefault || v.price <= 0) s.add(v.id);
    }
    return Array.from(s);
  }, [ownedVehicles]);

  const filteredVehicles = useMemo(() => {
    if (activeTab === 'all') return VEHICLES;
    if (activeTab === 'owned') return VEHICLES.filter((v) => effectiveOwned.includes(v.id));
    return VEHICLES.filter((v) => getVehicleCategoryMeta(v).key === activeTab);
  }, [activeTab, effectiveOwned]);

  const vehicle = VEHICLES.find((v) => v.id === previewVehicleId) ?? VEHICLES[0];
  const catMeta = getVehicleCategoryMeta(vehicle);
  const isDefaultVehicle = Boolean(vehicle.isDefault || vehicle.price <= 0);
  const isOwned = isDefaultVehicle || effectiveOwned.includes(vehicle.id);
  const isEquipped = selectedVehicleId === vehicle.id;
  const canAfford = moneyBdt >= vehicle.price;

  const orbitPtrRef = useRef<{ id: number; lastX: number; lastY: number } | null>(null);

  const cycle = (dir: number) => {
    const list = filteredVehicles.length > 0 ? filteredVehicles : VEHICLES;
    const curIdx = list.findIndex((v) => v.id === previewVehicleId);
    const safeIdx = curIdx === -1 ? 0 : curIdx;
    const next = list[(safeIdx + dir + list.length) % list.length];
    onPreviewVehicle(next.id);
  };

  const handleTabChange = (tab: GarageTab) => {
    setActiveTab(tab);
    const nextList =
      tab === 'all'
        ? VEHICLES
        : tab === 'owned'
        ? VEHICLES.filter((v) => effectiveOwned.includes(v.id))
        : VEHICLES.filter((v) => getVehicleCategoryMeta(v).key === tab);
    if (nextList.length > 0 && !nextList.some((v) => v.id === previewVehicleId)) {
      onPreviewVehicle(nextList[0].id);
    }
  };

  const handleOrbitDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (orbitPtrRef.current !== null) return;
    orbitPtrRef.current = { id: e.pointerId, lastX: e.clientX, lastY: e.clientY };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // noop
    }
  };

  const handleOrbitMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const p = orbitPtrRef.current;
    if (!p || p.id !== e.pointerId) return;
    const rawDx = e.clientX - p.lastX;
    const rawDy = e.clientY - p.lastY;
    p.lastX = e.clientX;
    p.lastY = e.clientY;
    const dx = isRotatedLandscape ? rawDy : rawDx;
    const dy = isRotatedLandscape ? -rawDx : rawDy;
    const denom = Math.max(240, Math.min(window.innerWidth, window.innerHeight));
    onOrbitDrag(dx / denom, dy / denom);
  };

  const handleOrbitUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const p = orbitPtrRef.current;
    if (!p || p.id !== e.pointerId) return;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // noop
    }
    orbitPtrRef.current = null;
  };

  const renderBar = (label: string, value01: number, barColor: string) => {
    const pct = Math.max(6, Math.min(100, Math.round(value01 * 100)));
    return (
      <div className="space-y-0.5">
        <div className="flex justify-between text-[10.5px] font-semibold text-slate-200">
          <span>{label}</span>
          <span className="font-telemetry text-amber-300 tabular-nums">{pct}%</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full border border-slate-700/80 bg-slate-900">
          <div
            className={`h-full rounded-full transition-all duration-200 ${barColor}`}
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
    );
  };

  const tabs: Array<{ id: GarageTab; en: string; bn: string }> = [
    { id: 'all', en: `All (${VEHICLES.length})`, bn: `সব (${VEHICLES.length})` },
    { id: 'owned', en: `My Trucks (${effectiveOwned.length})`, bn: `আমার ট্রাক (${effectiveOwned.length})` },
    { id: 'small_open', en: 'Open / Small', bn: 'ছোট / খোলা' },
    { id: 'covered', en: 'Covered', bn: 'ঢাকা' },
    { id: 'dump', en: 'Dump', bn: 'ডাম্প' },
    { id: 'tanker', en: 'Tanker', bn: 'ট্যাংকার' },
    { id: 'container', en: 'Container', bn: 'কন্টেইনার' },
    { id: 'heavy_trailer', en: 'Heavy / Trailer', bn: 'ভারী / ট্রেইলার' },
  ];

  const repairCost = Math.max(500, Math.round(damagePercent * 45));

  return (
    <div className="safe-area-pad pointer-events-none fixed inset-0 z-30 flex flex-col justify-between">
      {/* Top Metallic Royal-Blue Header */}
      <div className="pointer-events-auto flex shrink-0 items-center justify-between gap-2">
        <button
          type="button"
          onClick={onClose}
          className="sim-btn-cobalt flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold sm:px-4 sm:py-2 sm:text-sm"
        >
          <ArrowLeft className="h-4 w-4 text-amber-300" />
          <span className="font-display tracking-wide">{t(language, 'garage')}</span>
        </button>

        <div className="hidden min-w-0 items-center gap-2 rounded-xl border border-sky-400/50 bg-[#0d1f3d]/95 px-3.5 py-1.5 shadow-lg sm:flex">
          <Truck className="h-4 w-4 shrink-0 text-amber-400" />
          <span className="truncate font-display text-sm font-bold tracking-wide text-white">
            {language === 'bn' ? vehicle.nameBn : vehicle.nameEn}
          </span>
          <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${catMeta.badgeColor}`}>
            {language === 'bn' ? catMeta.labelBn : catMeta.labelEn}
          </span>
          <span
            className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-extrabold uppercase ${
              isEquipped
                ? 'bg-emerald-500/25 text-emerald-300'
                : isOwned
                ? 'bg-sky-500/25 text-sky-300'
                : 'bg-amber-500/25 text-amber-300'
            }`}
          >
            {isEquipped
              ? t(language, 'selected')
              : isDefaultVehicle
              ? language === 'bn'
                ? 'ডিফল্ট'
                : 'Default'
              : isOwned
              ? t(language, 'owned')
              : language === 'bn'
              ? 'কেনা হয়নি'
              : 'Not Owned'}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={onResetOrbit}
            title="Reset camera angle"
            className="sim-btn-cobalt flex h-8 w-8 items-center justify-center rounded-xl sm:h-9 sm:w-9"
          >
            <RotateCcw className="h-3.5 w-3.5 text-sky-300" />
          </button>
          <div className="sim-hud-card font-telemetry flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-extrabold text-amber-300 tabular-nums sm:px-4 sm:py-2 sm:text-sm">
            <span>৳</span>
            <span>{moneyBdt.toLocaleString()}</span>
          </div>
        </div>
      </div>

      {/* Center Unobstructed 3D Drag-to-Orbit Showcase Zone */}
      <div
        onPointerDown={handleOrbitDown}
        onPointerMove={handleOrbitMove}
        onPointerUp={handleOrbitUp}
        onPointerCancel={handleOrbitUp}
        onLostPointerCapture={handleOrbitUp}
        className="pointer-events-auto relative flex min-h-[82px] flex-1 touch-none items-center justify-between px-1 sm:px-3"
      >
        {filteredVehicles.length > 1 ? (
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => cycle(-1)}
            aria-label="Previous Truck"
            className="sim-btn-cobalt flex h-10 w-10 items-center justify-center rounded-full sm:h-12 sm:w-12"
          >
            <ChevronLeft className="h-5 w-5 text-amber-300 sm:h-6 sm:w-6" />
          </button>
        ) : (
          <span className="h-10 w-10 sm:h-12 sm:w-12" aria-hidden="true" />
        )}

        <div className="pointer-events-none absolute bottom-1.5 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-white/15 bg-[#081224]/75 px-2.5 py-0.5 text-[10px] font-semibold text-slate-200">
          <MoveHorizontal className="h-3 w-3 text-amber-300" />
          <span>{t(language, 'dragToRotate')}</span>
        </div>

        {filteredVehicles.length > 1 ? (
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => cycle(1)}
            aria-label="Next Truck"
            className="sim-btn-cobalt flex h-10 w-10 items-center justify-center rounded-full sm:h-12 sm:w-12"
          >
            <ChevronRight className="h-5 w-5 text-amber-300 sm:h-6 sm:w-6" />
          </button>
        ) : (
          <span className="h-10 w-10 sm:h-12 sm:w-12" aria-hidden="true" />
        )}
      </div>

      {/* Commercial Dealership Dock */}
      <div className="pointer-events-auto sim-panel mx-auto flex max-h-[55dvh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl">
        {/* Category Filter Tabs (only shown when multiple truck categories exist) */}
        {VEHICLES.length > 1 && (
          <div className="modal-scroll-x flex shrink-0 gap-1 border-b border-slate-700/60 bg-[#071020] px-2 py-1.5 sm:px-3">
            {tabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleTabChange(tab.id)}
                  className={`shrink-0 rounded-lg border px-2.5 py-1 text-[10.5px] font-bold transition ${
                    active
                      ? tab.id === 'owned'
                        ? 'border-emerald-400 bg-emerald-500/25 text-emerald-200'
                        : 'border-amber-300 bg-amber-500/20 text-amber-200'
                      : 'border-slate-700/70 bg-[#0b1629] text-slate-300 hover:border-sky-400/50'
                  }`}
                >
                  {language === 'bn' ? tab.bn : tab.en}
                </button>
              );
            })}
          </div>
        )}

        {/* Horizontal Truck Carousel Strip with Matching Thumbnails */}
        <div className="modal-scroll-x flex shrink-0 gap-1.5 border-b border-slate-700/60 bg-[#081224]/90 px-2 py-1.5 sm:px-3">
          {filteredVehicles.map((v) => {
            const active = v.id === vehicle.id;
            const isDef = Boolean(v.isDefault || v.price <= 0);
            const owned = isDef || effectiveOwned.includes(v.id);
            const equipped = v.id === selectedVehicleId;
            const meta = getVehicleCategoryMeta(v);
            return (
              <button
                type="button"
                key={v.id}
                onClick={() => onPreviewVehicle(v.id)}
                className={`flex min-w-[146px] shrink-0 flex-col gap-0.5 rounded-xl border px-2 py-1 text-left transition ${
                  active
                    ? 'border-amber-300 bg-gradient-to-b from-amber-500/25 to-[#0f2447] shadow-[0_0_12px_rgba(251,191,36,0.26)]'
                    : equipped
                    ? 'border-emerald-500/70 bg-[#0c1d32] hover:border-emerald-400'
                    : 'border-slate-700/80 bg-[#0b1629] hover:border-sky-400/60'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-1">
                  <TruckThumbnail vehicle={v} className="h-8 w-[64px] shrink-0" />
                  <div className="flex flex-col items-end gap-0.5">
                    <span className={`rounded px-1 py-0.5 text-[8.5px] font-bold leading-none ${meta.badgeColor}`}>
                      {language === 'bn' ? meta.labelBn : meta.labelEn}
                    </span>
                    {owned ? (
                      <span
                        className={`flex items-center gap-0.5 text-[9px] font-extrabold ${
                          equipped ? 'text-emerald-400' : 'text-sky-300'
                        }`}
                      >
                        <Check className="h-2.5 w-2.5" />
                        {equipped
                          ? language === 'bn'
                            ? 'নির্বাচিত'
                            : 'Active'
                          : isDef
                          ? language === 'bn'
                            ? 'ডিফল্ট'
                            : 'Default'
                          : language === 'bn'
                          ? 'মালিকানাধীন'
                          : 'Owned'}
                      </span>
                    ) : (
                      <span className="font-telemetry flex items-center gap-0.5 text-[9px] font-bold text-amber-300 tabular-nums">
                        <Lock className="h-2.5 w-2.5" />৳{(v.price / 1000).toFixed(0)}k
                      </span>
                    )}
                  </div>
                </div>
                <div className="w-full truncate font-display text-[10.5px] font-bold text-white">
                  {language === 'bn' ? v.nameBn : v.nameEn}
                </div>
                <div className="font-telemetry text-[9px] font-semibold text-slate-300 tabular-nums">
                  {v.cargoCapacityTon}t · {v.maxSpeedKmh} km/h · {v.axleCount ?? 2}-axle
                </div>
              </button>
            );
          })}
        </div>

        {/* Scrollable Details Body */}
        <div className="modal-scroll min-h-0 flex-1 p-2 sm:p-2.5">
          {buyError && (
            <div className="mb-2 rounded-lg border border-rose-500/50 bg-rose-950/80 px-2.5 py-1 text-xs font-bold text-rose-200">
              {buyError}
            </div>
          )}

          <div className={`grid gap-2 ${isRotatedLandscape ? 'grid-cols-3' : 'sm:grid-cols-2 md:grid-cols-3'}`}>
            {/* Vehicle Title, Specs & Progressive Bars */}
            <div className="space-y-2 rounded-xl border border-slate-700/70 bg-[#0a1324] p-2.5 sm:p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h3 className="truncate font-display text-sm font-extrabold text-white sm:text-base">
                      {language === 'bn' ? vehicle.nameBn : vehicle.nameEn}
                    </h3>
                  </div>
                  <p className="truncate text-[10px] font-medium text-sky-300/90">
                    {language === 'bn' ? catMeta.labelBn : catMeta.labelEn} ·{' '}
                    {vehicle.brand ? `${vehicle.brand} ` : ''}
                    {vehicle.modelBadge ? `${vehicle.modelBadge} · ` : ''}
                    {getTruckAudioProfile(vehicle.id).labelEn}
                  </p>
                </div>
                {isOwned ? (
                  <span className="flex shrink-0 items-center gap-1 rounded-lg bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                    <Check className="h-3 w-3" />
                    {isEquipped
                      ? t(language, 'selected')
                      : isDefaultVehicle
                      ? language === 'bn'
                        ? 'ডিফল্ট'
                        : 'Default'
                      : t(language, 'owned')}
                  </span>
                ) : (
                  <span className="font-telemetry shrink-0 rounded-lg bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-300 tabular-nums">
                    ৳{vehicle.price.toLocaleString()}
                  </span>
                )}
              </div>

              <div className="font-telemetry grid grid-cols-3 gap-1 rounded-lg border border-slate-800 bg-[#070f1d] p-1.5 text-center text-[10px] tabular-nums">
                <div>
                  <div className="text-[9px] text-slate-400">HP</div>
                  <div className="font-bold text-white">
                    {vehicle.enginePowerHp ?? Math.round(vehicle.maxSpeedKmh * 2.2)}
                  </div>
                </div>
                <div>
                  <div className="text-[9px] text-slate-400">Torque</div>
                  <div className="font-bold text-sky-300">
                    {vehicle.torqueNm ?? Math.round((vehicle.enginePowerHp ?? vehicle.maxSpeedKmh * 2.2) * 3.8)} Nm
                  </div>
                </div>
                <div>
                  <div className="text-[9px] text-slate-400">Top Spd</div>
                  <div className="font-bold text-amber-300">{vehicle.maxSpeedKmh} km/h</div>
                </div>
                <div>
                  <div className="text-[9px] text-slate-400">Cargo</div>
                  <div className="font-bold text-emerald-300">{vehicle.cargoCapacityTon}t</div>
                </div>
                <div>
                  <div className="text-[9px] text-slate-400">Axles</div>
                  <div className="font-bold text-slate-200">{vehicle.axleCount ?? 2}</div>
                </div>
                <div>
                  <div className="text-[9px] text-slate-400">Tank</div>
                  <div className="font-bold text-slate-200">{vehicle.fuelCapacityL}L</div>
                </div>
              </div>

              {renderBar(
                t(language, 'enginePower'),
                ((vehicle.enginePowerHp ?? vehicle.maxSpeedKmh * 2.2) + upgrades.engine * 28) / 690,
                'bg-gradient-to-r from-sky-500 to-cyan-300'
              )}
              {renderBar(
                t(language, 'brakeControl'),
                (vehicle.braking + upgrades.brakes * 0.6) / 10,
                'bg-gradient-to-r from-emerald-500 to-lime-300'
              )}
              {renderBar(
                t(language, 'fuelCapacity'),
                (vehicle.fuelCapacityL + upgrades.fuelTank * 30) / 560,
                'bg-gradient-to-r from-amber-500 to-yellow-300'
              )}
            </div>

            {/* Paint Swatches */}
            <div className="flex flex-col justify-between gap-2.5 rounded-xl border border-slate-700/70 bg-[#0a1324] p-2.5 sm:p-3">
              <div>
                <div className="mb-1.5 text-[11px] font-bold text-slate-200">
                  {t(language, 'cabPaint')}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {CAB_PAINT_SWATCHES.map((s) => (
                    <button
                      type="button"
                      key={s.id}
                      onClick={() => onChangeCabColor(s.hex)}
                      title={s.name}
                      className={`h-6 w-6 rounded-full border-2 shadow-inner transition sm:h-7 sm:w-7 ${
                        cabColor.toLowerCase() === s.hex.toLowerCase()
                          ? 'scale-110 border-amber-300 ring-2 ring-amber-400/40'
                          : 'border-slate-600'
                      }`}
                      style={{ backgroundColor: s.hex }}
                    />
                  ))}
                </div>
              </div>
              <div>
                <div className="mb-1.5 text-[11px] font-bold text-slate-200">
                  {t(language, 'cargoPaint')}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {CARGO_PAINT_SWATCHES.map((s) => (
                    <button
                      type="button"
                      key={s.id}
                      onClick={() => onChangeCargoColor(s.hex)}
                      title={s.name}
                      className={`h-6 w-6 rounded-full border-2 shadow-inner transition sm:h-7 sm:w-7 ${
                        cargoColor.toLowerCase() === s.hex.toLowerCase()
                          ? 'scale-110 border-amber-300 ring-2 ring-amber-400/40'
                          : 'border-slate-600'
                      }`}
                      style={{ backgroundColor: s.hex }}
                    />
                  ))}
                </div>
              </div>
              {vehicle.plateText && (
                <div className="font-telemetry flex items-center justify-between rounded-lg border border-emerald-700/60 bg-emerald-950/60 px-2.5 py-1 text-[10px] font-bold text-emerald-200">
                  <span>{language === 'bn' ? catMeta.labelBn : catMeta.labelEn}</span>
                  <span>{vehicle.plateText}</span>
                </div>
              )}
            </div>

            {/* Upgrades, Repair & Explicit Select / Buy CTA */}
            <div className="flex flex-col justify-between gap-2.5">
              <div className="grid grid-cols-3 gap-1.5">
                {(['engine', 'brakes', 'fuelTank'] as Array<keyof PlayerUpgrades>).map((key) => {
                  const lvl = upgrades[key];
                  const cost = UPGRADE_COST[lvl + 1] ?? 0;
                  const label = key === 'engine' ? 'Engine' : key === 'brakes' ? 'Brakes' : 'Tank';
                  return (
                    <button
                      type="button"
                      key={key}
                      disabled={lvl >= 3 || moneyBdt < cost}
                      onClick={() => onUpgrade(key)}
                      className="rounded-xl border border-sky-500/35 bg-[#0c1c36] p-2 text-center transition hover:border-amber-300 disabled:opacity-45"
                    >
                      <div className="text-[11px] font-bold text-white">{label}</div>
                      <div className="font-telemetry text-[10px] font-bold text-amber-300">
                        Lv {lvl}/3
                      </div>
                      <div className="font-telemetry mt-0.5 text-[10px] font-semibold text-sky-300 tabular-nums">
                        {lvl >= 3 ? 'MAX' : `৳${(cost / 1000).toFixed(0)}k`}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-col gap-2">
                {damagePercent > 0 && (
                  <button
                    type="button"
                    disabled={moneyBdt < repairCost}
                    onClick={onRepair}
                    className="sim-btn-cobalt flex w-full items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-extrabold disabled:opacity-45"
                  >
                    <Wrench className="h-3.5 w-3.5" />
                    {t(language, 'repairBtn')} ({Math.round(damagePercent)}% · ৳{repairCost.toLocaleString()})
                  </button>
                )}

                {isOwned ? (
                  isEquipped ? (
                    <button
                      type="button"
                      onClick={onClose}
                      className="sim-btn-cobalt flex w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-400/70 py-2.5 font-display text-sm font-extrabold tracking-wide text-emerald-300"
                    >
                      <Check className="h-4 w-4" />
                      {t(language, 'selected')} — {language === 'bn' ? 'ফিরে যান' : 'Done'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onSelectVehicle(vehicle.id)}
                      className="sim-btn-primary w-full rounded-xl py-2.5 font-display text-sm font-extrabold tracking-wide"
                    >
                      {language === 'bn' ? 'এই ট্রাক নির্বাচন করুন' : 'Select Truck'}
                    </button>
                  )
                ) : (
                  <button
                    type="button"
                    disabled={!canAfford}
                    onClick={() => setConfirmBuyVehicle(vehicle)}
                    className={`flex w-full items-center justify-center gap-1.5 rounded-xl py-2.5 font-display text-sm font-extrabold tracking-wide tabular-nums transition ${
                      canAfford
                        ? 'sim-btn-primary'
                        : 'cursor-not-allowed border border-slate-700 bg-slate-800/90 text-slate-400'
                    }`}
                  >
                    <ShoppingBag className="h-4 w-4" />
                    {canAfford
                      ? language === 'bn'
                        ? `ট্রাক কিনুন · ৳${vehicle.price.toLocaleString()}`
                        : `Buy Truck · ৳${vehicle.price.toLocaleString()}`
                      : `${t(language, 'insufficientFunds')} (৳${vehicle.price.toLocaleString()})`}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Purchase Confirmation Modal */}
      {confirmBuyVehicle && (
        <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-amber-400/50 bg-[#0b1629] p-4 shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h4 className="font-display text-base font-extrabold text-white">
                  {language === 'bn' ? 'ট্রাক ক্রয় নিশ্চিত করুন' : 'Confirm Truck Purchase'}
                </h4>
                <p className="text-[11px] text-sky-300">
                  {language === 'bn'
                    ? getVehicleCategoryMeta(confirmBuyVehicle).labelBn
                    : getVehicleCategoryMeta(confirmBuyVehicle).labelEn}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfirmBuyVehicle(null)}
                className="rounded-lg border border-slate-700 p-1 text-slate-300 hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="my-3 flex flex-col items-center rounded-xl border border-slate-700/80 bg-[#071020] p-3">
              <TruckThumbnail vehicle={confirmBuyVehicle} className="h-16 w-36" />
              <div className="mt-1 font-display text-sm font-bold text-white">
                {language === 'bn' ? confirmBuyVehicle.nameBn : confirmBuyVehicle.nameEn}
              </div>
              <div className="font-telemetry text-[10px] text-slate-300">
                {confirmBuyVehicle.cargoCapacityTon}t · {confirmBuyVehicle.enginePowerHp ?? 220} HP ·{' '}
                {confirmBuyVehicle.axleCount ?? 2}-axle
              </div>
            </div>

            <div className="font-telemetry space-y-1 rounded-xl border border-slate-800 bg-[#070f1d] p-2.5 text-xs tabular-nums">
              <div className="flex justify-between text-slate-300">
                <span>{language === 'bn' ? 'বর্তমান ব্যালেন্স' : 'Current Balance'}</span>
                <span>৳{moneyBdt.toLocaleString()}</span>
              </div>
              <div className="flex justify-between font-bold text-amber-300">
                <span>{language === 'bn' ? 'ট্রাকের মূল্য' : 'Truck Price'}</span>
                <span>-৳{confirmBuyVehicle.price.toLocaleString()}</span>
              </div>
              <div className="flex justify-between border-t border-slate-700 pt-1 font-extrabold text-emerald-300">
                <span>{language === 'bn' ? 'কেনার পর বাকি' : 'Remaining'}</span>
                <span>৳{(moneyBdt - confirmBuyVehicle.price).toLocaleString()}</span>
              </div>
            </div>

            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmBuyVehicle(null)}
                className="sim-btn-cobalt flex-1 rounded-xl py-2 text-xs font-bold"
              >
                {language === 'bn' ? 'বাতিল' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={moneyBdt < confirmBuyVehicle.price}
                onClick={() => {
                  const id = confirmBuyVehicle.id;
                  setConfirmBuyVehicle(null);
                  onBuyVehicle(id);
                }}
                className="sim-btn-primary flex-1 rounded-xl py-2 text-xs font-extrabold disabled:opacity-45"
              >
                {language === 'bn' ? 'ক্রয় নিশ্চিত করুন' : 'Confirm Buy'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
