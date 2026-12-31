import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Fuel,
  Play,
  RefreshCw,
  Truck,
  Wrench,
  X,
} from 'lucide-react';
import { isTruckCompatibleWithMission } from '../data/cargoConfig';
import { getFacilityForNode } from '../data/facilities';
import { estimateTravelTimeSec, GAME_SCALE_RATIO, SCALED_UNITS_PER_KM, UNITS_PER_KM } from '../data/geoScale';
import { generateJobBoard } from '../data/jobs';
import { t } from '../data/i18n';
import { findNearestNode, NODE_MAP } from '../data/manikganjMap';
import { findWeightedShortestPath } from '../data/pathfinder';
import { MISSIONS } from '../data/missions';
import { getVehicleCategoryMeta } from '../data/vehicles';
import {
  CargoCategory,
  DistanceScaleMode,
  JobTier,
  Language,
  MissionDef,
  VehicleConfig,
} from '../types/game';
import { TruckThumbnail } from './TruckThumbnail';

interface MissionsModalProps {
  language: Language;
  completedIds: string[];
  recentJobKeys?: string[];
  jobBoardSeed?: number;
  playerX: number;
  playerZ: number;
  startUnionId?: string;
  distanceScale?: DistanceScaleMode;
  activeVehicle: VehicleConfig;
  ownedVehicles?: string[];
  moneyBdt?: number;
  hasActiveMission?: boolean;
  isLandscape?: boolean;
  onRefreshBoard: () => void;
  onStartMission: (m: MissionDef) => void;
  onOpenGarage?: () => void;
  onClose: () => void;
}

const CATEGORY_TABS: Array<{ id: 'all' | 'dhamsar' | CargoCategory; labelEn: string; labelBn: string }> = [
  { id: 'all', labelEn: 'All Jobs', labelBn: 'সব কাজ' },
  { id: 'dhamsar', labelEn: 'Dhamsar & Hatkora', labelBn: 'ধামশ্বর ও হাতকোড়া' },
  { id: 'agriculture', labelEn: 'Agriculture', labelBn: 'কৃষি' },
  { id: 'market', labelEn: 'Market', labelBn: 'বাজার' },
  { id: 'construction', labelEn: 'Construction', labelBn: 'নির্মাণ' },
  { id: 'cold_chain', labelEn: 'Cold Chain', labelBn: 'মাছ/দুধ' },
  { id: 'medical', labelEn: 'Medical', labelBn: 'মেডিকেল' },
  { id: 'fuel', labelEn: 'Fuel', labelBn: 'জ্বালানি' },
  { id: 'courier', labelEn: 'Express', labelBn: 'এক্সপ্রেস' },
];

const CARGO_VISUALS: Record<
  CargoCategory,
  { bgFrom: string; bgTo: string; accent: string; iconLabel: string; svg: React.ReactNode }
> = {
  agriculture: {
    bgFrom: '#4d7c0f',
    bgTo: '#1a2e05',
    accent: '#fde047',
    iconLabel: 'Grain & Harvest',
    svg: (
      <g>
        <rect x="20" y="34" width="38" height="22" rx="6" fill="#d6b47c" stroke="#855f32" strokeWidth="2" />
        <rect x="54" y="38" width="40" height="20" rx="6" fill="#e5c893" stroke="#855f32" strokeWidth="2" />
        <rect x="36" y="20" width="38" height="20" rx="6" fill="#ecd5a4" stroke="#855f32" strokeWidth="2" />
        <path d="M40 30 h30 M26 45 h26 M60 48 h28" stroke="#a17943" strokeWidth="2" strokeDasharray="3 3" />
      </g>
    ),
  },
  construction: {
    bgFrom: '#475569',
    bgTo: '#0f172a',
    accent: '#fb923c',
    iconLabel: 'Steel & Cement',
    svg: (
      <g>
        <rect x="18" y="38" width="44" height="18" rx="2" fill="#94a3b8" stroke="#334155" strokeWidth="2" />
        <rect x="24" y="24" width="44" height="16" rx="2" fill="#cbd5e1" stroke="#334155" strokeWidth="2" />
        <rect x="66" y="30" width="28" height="26" rx="2" fill="#c2410c" stroke="#7c2d12" strokeWidth="2" />
        <line x1="66" y1="43" x2="94" y2="43" stroke="#7c2d12" strokeWidth="2" />
      </g>
    ),
  },
  market: {
    bgFrom: '#b45309',
    bgTo: '#451a03',
    accent: '#4ade80',
    iconLabel: 'Market Produce',
    svg: (
      <g>
        <rect x="20" y="34" width="76" height="24" rx="4" fill="#78350f" stroke="#451a03" strokeWidth="2" />
        <circle cx="38" cy="30" r="10" fill="#22c55e" />
        <circle cx="56" cy="27" r="11" fill="#ef4444" />
        <circle cx="75" cy="31" r="9.5" fill="#facc15" />
        <circle cx="48" cy="34" r="8" fill="#fb923c" />
      </g>
    ),
  },
  cold_chain: {
    bgFrom: '#0369a1',
    bgTo: '#082f49',
    accent: '#7dd3fc',
    iconLabel: 'Cold Chain',
    svg: (
      <g>
        <rect x="20" y="26" width="76" height="32" rx="5" fill="#e0f2fe" stroke="#0284c7" strokeWidth="2.5" />
        <ellipse cx="52" cy="42" rx="18" ry="8" fill="#38bdf8" />
        <polygon points="69,42 82,34 82,50" fill="#0284c7" />
        <circle cx="42" cy="40" r="2" fill="#0f172a" />
      </g>
    ),
  },
  medical: {
    bgFrom: '#0f766e',
    bgTo: '#042f2e',
    accent: '#fda4af',
    iconLabel: 'Medical Supply',
    svg: (
      <g>
        <rect x="26" y="22" width="64" height="38" rx="6" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="2" />
        <rect x="52" y="29" width="12" height="24" rx="2" fill="#ef4444" />
        <rect x="46" y="35" width="24" height="12" rx="2" fill="#ef4444" />
      </g>
    ),
  },
  fuel: {
    bgFrom: '#b91c1c',
    bgTo: '#450a0a',
    accent: '#fde047',
    iconLabel: 'Fuel Drums',
    svg: (
      <g>
        <rect x="26" y="18" width="28" height="42" rx="4" fill="#ef4444" stroke="#7f1d1d" strokeWidth="2" />
        <rect x="60" y="22" width="28" height="38" rx="4" fill="#f59e0b" stroke="#78350f" strokeWidth="2" />
        <line x1="26" y1="32" x2="54" y2="32" stroke="#fca5a5" strokeWidth="2" />
        <line x1="60" y1="36" x2="88" y2="36" stroke="#fde68a" strokeWidth="2" />
      </g>
    ),
  },
  courier: {
    bgFrom: '#1d4ed8',
    bgTo: '#172554',
    accent: '#fbbf24',
    iconLabel: 'Express Freight',
    svg: (
      <g>
        <rect x="22" y="22" width="44" height="36" rx="3" fill="#d97706" stroke="#78350f" strokeWidth="2" />
        <rect x="52" y="30" width="40" height="28" rx="3" fill="#f59e0b" stroke="#78350f" strokeWidth="2" />
        <rect x="40" y="22" width="8" height="36" fill="#fef3c7" opacity="0.7" />
        <rect x="68" y="30" width="8" height="28" fill="#fef3c7" opacity="0.7" />
      </g>
    ),
  },
  backhaul: {
    bgFrom: '#334155',
    bgTo: '#0f172a',
    accent: '#38bdf8',
    iconLabel: 'Return Backhaul',
    svg: (
      <g>
        <rect x="22" y="28" width="34" height="28" rx="3" fill="#64748b" stroke="#1e293b" strokeWidth="2" />
        <rect x="60" y="24" width="34" height="32" rx="3" fill="#475569" stroke="#1e293b" strokeWidth="2" />
        <path d="M36 20 h40 l-6 -6 M76 20 l-6 6" fill="none" stroke="#38bdf8" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    ),
  },
  household: {
    bgFrom: '#7c2d12',
    bgTo: '#291206',
    accent: '#fde68a',
    iconLabel: 'Household Goods',
    svg: (
      <g>
        <rect x="24" y="26" width="38" height="32" rx="3" fill="#b45309" stroke="#451a03" strokeWidth="2" />
        <rect x="64" y="20" width="28" height="38" rx="3" fill="#d97706" stroke="#451a03" strokeWidth="2" />
        <circle cx="78" cy="39" r="3" fill="#fde68a" />
      </g>
    ),
  },
  machinery: {
    bgFrom: '#3f3f46',
    bgTo: '#18181b',
    accent: '#facc15',
    iconLabel: 'Heavy Machinery',
    svg: (
      <g>
        <rect x="22" y="34" width="72" height="22" rx="3" fill="#52525b" stroke="#facc15" strokeWidth="2" />
        <circle cx="46" cy="34" r="14" fill="#27272a" stroke="#facc15" strokeWidth="3" />
        <circle cx="46" cy="34" r="5" fill="#facc15" />
        <rect x="66" y="20" width="20" height="14" rx="2" fill="#eab308" stroke="#18181b" strokeWidth="2" />
      </g>
    ),
  },
  textile: {
    bgFrom: '#6d28d9',
    bgTo: '#2e1065',
    accent: '#f9a8d4',
    iconLabel: 'Garments & Textile',
    svg: (
      <g>
        <ellipse cx="42" cy="40" rx="14" ry="18" fill="#c084fc" stroke="#4c1d95" strokeWidth="2" />
        <ellipse cx="58" cy="38" rx="14" ry="18" fill="#f472b6" stroke="#831843" strokeWidth="2" />
        <ellipse cx="74" cy="42" rx="14" ry="16" fill="#a78bfa" stroke="#4c1d95" strokeWidth="2" />
      </g>
    ),
  },
  timber: {
    bgFrom: '#5c4033',
    bgTo: '#261710',
    accent: '#d6a46c',
    iconLabel: 'Timber & Logs',
    svg: (
      <g>
        <rect x="20" y="38" width="76" height="16" rx="7" fill="#7c4d2e" stroke="#3b2314" strokeWidth="2" />
        <rect x="24" y="26" width="68" height="15" rx="7" fill="#9a633d" stroke="#3b2314" strokeWidth="2" />
        <circle cx="88" cy="46" r="7" fill="#d6a46c" stroke="#3b2314" strokeWidth="1.8" />
        <circle cx="84" cy="33" r="6.5" fill="#d6a46c" stroke="#3b2314" strokeWidth="1.8" />
      </g>
    ),
  },
};

export const MissionsModal: React.FC<MissionsModalProps> = ({
  language,
  completedIds,
  recentJobKeys = [],
  jobBoardSeed = 1,
  playerX,
  playerZ,
  startUnionId,
  distanceScale = 'playable',
  activeVehicle,
  ownedVehicles,
  moneyBdt,
  hasActiveMission = false,
  isLandscape = false,
  onRefreshBoard,
  onStartMission,
  onOpenGarage,
  onClose,
}) => {
  const [tab, setTab] = useState<'all' | 'dhamsar' | CargoCategory>('all');
  const [tierFilter, setTierFilter] = useState<'all' | JobTier>('all');
  const [boardMode, setBoardMode] = useState<'infinite' | 'classic'>('infinite');
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);

  const originNodeId = useMemo(() => {
    if (startUnionId && startUnionId !== 'random' && NODE_MAP[startUnionId]) {
      return startUnionId;
    }
    return findNearestNode(playerX, playerZ).node.id;
  }, [startUnionId, playerX, playerZ]);

  const proceduralJobs = useMemo(
    () => generateJobBoard(originNodeId, recentJobKeys, jobBoardSeed, 18, distanceScale),
    [originNodeId, recentJobKeys, jobBoardSeed, distanceScale]
  );

  const visibleJobs = useMemo(() => {
    const source = boardMode === 'infinite' ? proceduralJobs : MISSIONS;
    return source.filter((m) => {
      if (tierFilter !== 'all' && m.tier && m.tier !== tierFilter) return false;
      if (tierFilter !== 'all' && !m.tier) {
        const km =
          m.distanceKm ?? findWeightedShortestPath(m.fromNodeId, m.toNodeId).totalDistanceKm;
        const derived: JobTier = km <= 13 ? 'local' : km <= 26 ? 'regional' : 'long_haul';
        if (derived !== tierFilter) return false;
      }
      if (tab === 'all') return true;
      if (tab === 'dhamsar') {
        const f = NODE_MAP[m.fromNodeId];
        const to = NODE_MAP[m.toNodeId];
        return Boolean(f?.unionEn?.includes('Dhamsar') || to?.unionEn?.includes('Dhamsar'));
      }
      return m.category === tab;
    });
  }, [boardMode, proceduralJobs, tab, tierFilter]);

  const selectedJob =
    visibleJobs.find((j) => j.id === selectedJobId) ?? visibleJobs[0] ?? null;

  const getMeta = (m: MissionDef) => {
    const from = NODE_MAP[m.fromNodeId];
    const to = NODE_MAP[m.toNodeId];
    const pickupFac = getFacilityForNode(m.fromNodeId);
    const deliveryFac = getFacilityForNode(m.toNodeId);
    const computed =
      m.distanceKm == null || !m.upazilaRouteBn
        ? findWeightedShortestPath(m.fromNodeId, m.toNodeId)
        : null;
    const distKm = m.distanceKm ?? Number((computed?.totalDistanceKm ?? 0).toFixed(2));
    const scaledUnits = m.scaledDistanceUnits ?? distKm * SCALED_UNITS_PER_KM;
    const scaledKm = m.scaledDistanceKm ?? Number((scaledUnits / UNITS_PER_KM).toFixed(2));
    const upazilaRoute =
      language === 'bn'
        ? m.upazilaRouteBn ?? computed?.upazilaLabelBn ?? ''
        : m.upazilaRouteEn ?? computed?.upazilaLabelEn ?? '';
    const tier: JobTier =
      m.tier ?? (distKm <= 13 ? 'local' : distKm <= 26 ? 'regional' : 'long_haul');
    const estFuel = m.estimatedFuelCostBdt ?? Math.round(distKm * 240);
    const estSec = m.estimatedTimeSec ?? Math.round(estimateTravelTimeSec(distKm, 45, 25));
    const estMinLabel =
      estSec >= 60
        ? `${Math.floor(estSec / 60)}m ${String(Math.round(estSec % 60)).padStart(2, '0')}s`
        : `${Math.max(1, Math.round(estSec))}s`;
    const overloaded = m.cargoWeightTon > activeVehicle.cargoCapacityTon;
    const compat = isTruckCompatibleWithMission(activeVehicle, m, ownedVehicles);
    const done = completedIds.includes(m.id);
    const visual = CARGO_VISUALS[m.category] ?? CARGO_VISUALS.courier;
    return {
      from,
      to,
      pickupFac,
      deliveryFac,
      distKm,
      scaledKm,
      upazilaRoute,
      tier,
      estFuel,
      estMinLabel,
      overloaded,
      compat,
      done,
      visual,
    };
  };

  return (
    <div className="safe-area-pad pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[#040914]/92">
      <div className="sim-panel flex h-full max-h-full w-full max-w-6xl flex-col overflow-hidden rounded-2xl">
        {/* Compact Single-Row Metallic Job Board Header */}
        <div className="flex shrink-0 flex-nowrap items-center justify-between gap-2 border-b border-sky-400/25 bg-gradient-to-r from-[#0e2246] via-[#133267] to-[#0e2246] px-2.5 py-1.5 sm:px-3.5 sm:py-2">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="sim-btn-cobalt flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{language === 'bn' ? 'পেছনে' : 'Back'}</span>
            </button>
            <TruckThumbnail vehicle={activeVehicle} className="hidden h-7 w-14 shrink-0 sm:block" />
            <div className="min-w-0">
              <h2 className="truncate font-display text-sm font-extrabold tracking-wide text-white sm:text-base leading-tight">
                {language === 'bn' ? 'কার্গো জব বোর্ড' : 'Job Board'}
              </h2>
              <p className="truncate text-[9.5px] font-medium text-sky-200/85 leading-tight">
                {language === 'bn' ? activeVehicle.nameBn : activeVehicle.nameEn} ·{' '}
                {language === 'bn'
                  ? getVehicleCategoryMeta(activeVehicle).labelBn
                  : getVehicleCategoryMeta(activeVehicle).labelEn}{' '}
                · {activeVehicle.cargoCapacityTon}t
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {typeof moneyBdt === 'number' && (
              <div className="font-telemetry hidden items-center gap-1 rounded-lg border border-amber-400/40 bg-[#071122] px-2 py-1 text-[11px] font-extrabold text-amber-300 tabular-nums sm:flex">
                ৳ {moneyBdt.toLocaleString()}
              </div>
            )}
            <button
              type="button"
              onClick={() => setBoardMode('infinite')}
              className={`rounded-lg px-2 py-1 text-[11px] font-bold transition ${
                boardMode === 'infinite'
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-[#0b1b36] text-slate-300 hover:text-white'
              }`}
            >
              {language === 'bn' ? 'লাইভ' : 'Live'}
            </button>
            <button
              type="button"
              onClick={() => setBoardMode('classic')}
              className={`rounded-lg px-2 py-1 text-[11px] font-bold transition ${
                boardMode === 'classic'
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-[#0b1b36] text-slate-300 hover:text-white'
              }`}
            >
              {language === 'bn' ? 'ক্লাসিক' : 'Classic'}
            </button>
            {boardMode === 'infinite' && (
              <button
                type="button"
                onClick={onRefreshBoard}
                title={language === 'bn' ? 'নতুন জব তালিকা (চলমান জব অক্ষুণ্ণ থাকবে)' : 'Refresh available offers (keeps active job safe)'}
                className="sim-btn-cobalt flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span className="hidden md:inline">{language === 'bn' ? 'রিফ্রেশ' : 'Refresh'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={language === 'bn' ? 'বন্ধ করুন' : 'Close'}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-sky-400/30 bg-[#0b1b36] text-slate-200 hover:bg-rose-700 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Tier & Category Filter Strip */}
        <div className="modal-scroll-x flex shrink-0 items-center gap-1 border-b border-slate-700/60 bg-[#081224] px-2 py-1">
          {(
            [
              ['all', 'tierAll'],
              ['local', 'tierLocal'],
              ['regional', 'tierRegional'],
              ['long_haul', 'tierLongHaul'],
            ] as Array<['all' | JobTier, 'tierAll' | 'tierLocal' | 'tierRegional' | 'tierLongHaul']>
          ).map(([id, key]) => (
            <button
              key={id}
              onClick={() => setTierFilter(id)}
              className={`shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-extrabold transition ${
                tierFilter === id
                  ? 'border-amber-300 bg-amber-400 text-slate-950'
                  : 'border-slate-700 bg-[#0d1c36] text-amber-200/90 hover:border-amber-400/60'
              }`}
            >
              {t(language, key)}
            </button>
          ))}
          <span className="mx-1 h-4 w-px shrink-0 bg-slate-700" />
          {CATEGORY_TABS.map((c) => (
            <button
              key={c.id}
              onClick={() => setTab(c.id)}
              className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                tab === c.id
                  ? 'bg-gradient-to-b from-emerald-400 to-emerald-600 text-slate-950'
                  : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {language === 'bn' ? c.labelBn : c.labelEn}
            </button>
          ))}
        </div>

        {hasActiveMission && (
          <div className="border-b border-amber-500/30 bg-amber-950/40 px-4 py-1.5 text-[11px] font-semibold text-amber-200">
            {language === 'bn'
              ? 'একটি জব চলমান রয়েছে — রিফ্রেশ করলে শুধুমাত্র নতুন অফার আপডেট হবে।'
              : 'Active job in progress — refreshing only updates available offers.'}
          </div>
        )}

        {/* Split-View: Compact Multi-Card Grid (Left) + Job Details Preview (Right) */}
        <div className={`flex min-h-0 flex-1 overflow-hidden ${isLandscape ? 'flex-row' : 'flex-col sm:flex-row'}`}>
          {/* Left Job List — 2-column compact cards in landscape so 4–6 jobs show at once! */}
          <div className="modal-scroll min-h-0 flex-1 overflow-y-auto p-2">
            {visibleJobs.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-3 py-10 text-sm text-slate-400">
                <p>
                  {language === 'bn'
                    ? 'এই ক্যাটাগরিতে এখন কোনো কাজ নেই।'
                    : 'No contracts match this filter right now.'}
                </p>
                <button
                  type="button"
                  onClick={onRefreshBoard}
                  className="sim-btn-primary rounded-xl px-4 py-2 text-xs font-extrabold"
                >
                  {language === 'bn' ? 'নতুন কাজ তৈরি করুন' : 'Generate Fresh Jobs'}
                </button>
              </div>
            ) : (
              <div className={`grid gap-1.5 ${isLandscape ? 'grid-cols-2' : 'grid-cols-1 lg:grid-cols-2'}`}>
                {visibleJobs.map((m) => {
                  const { from, to, distKm, scaledKm, tier, estMinLabel, done, visual, compat } = getMeta(m);
                  const active = selectedJob?.id === m.id;
                  const tierColor =
                    tier === 'long_haul'
                      ? 'bg-rose-500/20 text-rose-300 border-rose-400/40'
                      : tier === 'regional'
                      ? 'bg-sky-500/20 text-sky-300 border-sky-400/40'
                      : 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40';
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setSelectedJobId(m.id)}
                      className={`flex w-full items-center gap-2 rounded-xl border p-1.5 text-left transition ${
                        active
                          ? 'border-amber-300 bg-gradient-to-r from-[#facc15]/24 via-[#f59e0b]/15 to-[#0f2344] shadow-[0_0_12px_rgba(250,204,21,0.2)]'
                          : done
                          ? 'border-emerald-500/40 bg-emerald-950/20 hover:border-emerald-400'
                          : 'border-slate-700/80 bg-[#0b172b] hover:border-sky-400/70'
                      }`}
                    >
                      {/* Compact Cargo Badge */}
                      <div
                        className="h-10 w-12 shrink-0 overflow-hidden rounded-lg border border-white/15"
                        style={{
                          background: `linear-gradient(135deg, ${visual.bgFrom}, ${visual.bgTo})`,
                        }}
                      >
                        <svg viewBox="0 0 116 74" className="h-full w-full">
                          {visual.svg}
                        </svg>
                      </div>

                      <div className="min-w-0 flex-1 leading-tight">
                        <div className="flex items-center gap-1">
                          <span className="truncate font-display text-xs font-extrabold text-white">
                            {language === 'bn' ? m.titleBn : m.titleEn}
                          </span>
                          <span className={`shrink-0 rounded border px-1 py-0 text-[8px] font-extrabold uppercase ${tierColor}`}>
                            {t(language, tier === 'long_haul' ? 'tierLongHaul' : tier === 'regional' ? 'tierRegional' : 'tierLocal')}
                          </span>
                          {done && <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-400" />}
                        </div>
                        <div className="mt-0.5 truncate text-[10px] font-semibold text-slate-300">
                          {language === 'bn' ? from?.nameBn : from?.nameEn} →{' '}
                          {language === 'bn' ? to?.nameBn : to?.nameEn}
                        </div>
                        <div className="mt-0.5 flex items-center justify-between gap-1 text-[9.5px] tabular-nums">
                          <span className="truncate text-slate-400">
                            {language === 'bn' ? m.cargoBn : m.cargoEn} · {m.cargoWeightTon}t
                          </span>
                          <span className="font-telemetry shrink-0 font-extrabold text-amber-300">
                            ৳{m.rewardBdt.toLocaleString()}
                          </span>
                        </div>
                        <div className="font-telemetry flex items-center justify-between gap-1 text-[8.5px] tabular-nums">
                          <div className="flex items-center gap-1.5 text-sky-300/90">
                            <span>{distKm.toFixed(1)} km</span>
                            <span className="text-slate-500">·</span>
                            <span>{scaledKm.toFixed(1)} sc</span>
                            <span className="text-slate-500">·</span>
                            <span>{estMinLabel}</span>
                          </div>
                          <span
                            className={`shrink-0 rounded px-1 py-0.2 text-[8px] font-extrabold ${
                              compat.ok
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-rose-500/20 text-rose-300'
                            }`}
                          >
                            {compat.ok
                              ? language === 'bn'
                                ? 'উপযোগী'
                                : 'Match'
                              : language === 'bn'
                              ? 'অনুপযোগী'
                              : 'Mismatch'}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Job Details Pane */}
          {selectedJob && (() => {
            const {
              from,
              to,
              pickupFac,
              deliveryFac,
              distKm,
              scaledKm,
              upazilaRoute,
              tier,
              estFuel,
              estMinLabel,
              overloaded,
              compat,
              visual,
            } = getMeta(selectedJob);
            return (
              <div
                className={`modal-scroll flex min-h-0 shrink-0 flex-col overflow-y-auto bg-[#091529] p-2 ${
                  isLandscape
                    ? 'w-[242px] border-l border-sky-400/25'
                    : 'max-h-[42%] w-full border-t border-sky-400/25 sm:max-h-none sm:w-[260px] sm:border-l sm:border-t-0 md:w-[295px]'
                }`}
              >
                <div className="space-y-1.5 pb-1">
                  {/* Stylized Domain Cargo Banner (hidden on very short landscape to save vertical space) */}
                  <div
                    className="short-landscape-hide relative h-16 overflow-hidden rounded-xl border border-sky-300/30 shadow-inner sm:h-20"
                    style={{
                      background: `linear-gradient(135deg, ${visual.bgFrom}, ${visual.bgTo})`,
                    }}
                  >
                    <svg viewBox="0 0 116 74" className="h-full w-full">
                      {visual.svg}
                    </svg>
                    <div className="absolute bottom-2 left-2 rounded bg-slate-950/80 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                      {visual.iconLabel}
                    </div>
                    <div className="absolute left-2 top-2 rounded bg-slate-950/80 px-2 py-0.5 text-[9.5px] font-extrabold uppercase text-sky-300">
                      {t(language, tier === 'long_haul' ? 'tierLongHaul' : tier === 'regional' ? 'tierRegional' : 'tierLocal')}
                    </div>
                    <div className="absolute right-2 top-2 rounded bg-slate-950/80 px-2 py-0.5 font-telemetry text-[10px] font-bold text-white tabular-nums">
                      {selectedJob.cargoWeightTon}t
                    </div>
                  </div>

                  <div>
                    <h3 className="font-display text-lg font-extrabold leading-tight text-white">
                      {language === 'bn' ? selectedJob.titleBn : selectedJob.titleEn}
                    </h3>
                    <p className="mt-0.5 text-xs font-semibold text-amber-300">
                      {language === 'bn' ? selectedJob.cargoBn : selectedJob.cargoEn}
                    </p>
                    <p className="mt-0.5 font-mono text-[10px] text-slate-400">
                      ID: {selectedJob.id} · {selectedJob.difficulty ?? 'standard'}
                    </p>
                    {upazilaRoute && (
                      <p className="mt-1 text-[10.5px] font-semibold text-sky-300">
                        {upazilaRoute}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5 rounded-xl border border-slate-700/70 bg-[#070f1e] p-3 text-xs">
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-400">{language === 'bn' ? 'পিকআপ' : 'Pickup'}</span>
                      <span className="truncate text-right font-bold text-white">
                        {language === 'bn' ? (pickupFac?.nameBn ?? from?.nameBn) : (pickupFac?.nameEn ?? from?.nameEn)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-400">{language === 'bn' ? 'গন্তব্য' : 'Delivery'}</span>
                      <span className="truncate text-right font-bold text-emerald-300">
                        {language === 'bn' ? (deliveryFac?.nameBn ?? to?.nameBn) : (deliveryFac?.nameEn ?? to?.nameEn)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-400">{language === 'bn' ? 'ভৌগোলিক দূরত্ব' : 'Geo Distance'}</span>
                      <span className="font-telemetry font-bold text-sky-300 tabular-nums">
                        {distKm.toFixed(2)} km
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-400">{language === 'bn' ? `গেমপ্লে (${GAME_SCALE_RATIO}×)` : `Scaled (${GAME_SCALE_RATIO}×)`}</span>
                      <span className="font-telemetry font-bold text-cyan-300 tabular-nums">
                        {scaledKm.toFixed(2)} km
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="flex items-center gap-1 text-slate-400">
                        <Fuel className="h-3 w-3 text-amber-400" />
                        {language === 'bn' ? 'জ্বালানি' : 'Est. Fuel'}
                      </span>
                      <span className="font-telemetry font-bold text-amber-200 tabular-nums">
                        ~৳{estFuel}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="flex items-center gap-1 text-slate-400">
                        <Clock className="h-3 w-3 text-sky-400" />
                        {language === 'bn' ? 'সময়' : 'Est. Duration'}
                      </span>
                      <span className="font-telemetry font-bold text-slate-100 tabular-nums">
                        ~{estMinLabel}
                      </span>
                    </div>
                    <div className="my-1 flex justify-between gap-2 border-t border-slate-800 pt-1.5">
                      <span className="font-bold text-slate-300">{language === 'bn' ? 'পেমেন্ট' : 'Payment'}</span>
                      <span className="font-telemetry text-sm font-extrabold text-amber-300 tabular-nums">
                        ৳ {selectedJob.rewardBdt.toLocaleString()}
                      </span>
                    </div>
                    {selectedJob.timeBonusBdt ? (
                      <div className="flex justify-between gap-2 text-[11px]">
                        <span className="text-slate-400">{language === 'bn' ? 'বোনাস' : 'Time Bonus'}</span>
                        <span className="font-telemetry font-bold text-emerald-400 tabular-nums">
                          +৳ {selectedJob.timeBonusBdt.toLocaleString()}
                        </span>
                      </div>
                    ) : null}
                  </div>

                  {!compat.ok ? (
                    <div className="space-y-1.5 rounded-lg border border-rose-500/50 bg-rose-950/75 p-2 text-[11px] font-bold text-rose-200">
                      <div className="flex items-start gap-1.5">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
                        <span>{language === 'bn' ? compat.reasonBn : compat.reasonEn}</span>
                      </div>
                      {onOpenGarage && (
                        <button
                          type="button"
                          onClick={onOpenGarage}
                          className="sim-btn-cobalt flex w-full items-center justify-center gap-1 rounded-lg py-1.5 text-[10.5px] font-extrabold text-amber-300"
                        >
                          <Wrench className="h-3.5 w-3.5" />
                          {language === 'bn' ? 'গ্যারেজে ট্রাক বদলান / কিনুন' : 'Go to Garage'}
                        </button>
                      )}
                    </div>
                  ) : overloaded ? (
                    <div className="flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-950/70 px-2.5 py-1.5 text-[11px] font-bold text-rose-200">
                      <AlertTriangle className="h-4 w-4 shrink-0" />
                      <span>
                        {language === 'bn'
                          ? `ওভারলোড! (${activeVehicle.cargoCapacityTon}t সীমা)`
                          : `Overload — exceeds ${activeVehicle.cargoCapacityTon}t cap`}
                      </span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-950/55 px-2.5 py-1.5 text-[10.5px] font-bold text-emerald-200">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                      <span>
                        {language === 'bn'
                          ? `আপনার ${activeVehicle.nameBn}-এর জন্য উপযোগী`
                          : `Ready for your ${activeVehicle.nameEn}`}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            );
          })()}
        </div>

        {/* Sticky Always-Visible Accept Job Footer Bar (1-tap reachable on every phone & landscape screen!) */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-t border-sky-400/25 bg-[#071020] px-3 py-2 sm:px-4 sm:py-2.5">
          {selectedJob ? (() => {
            const selCompat = isTruckCompatibleWithMission(activeVehicle, selectedJob, ownedVehicles);
            return (
              <>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-display text-xs font-extrabold text-white sm:text-sm">
                    {language === 'bn' ? selectedJob.titleBn : selectedJob.titleEn}
                  </div>
                  <div className="font-telemetry flex flex-wrap items-center gap-x-2 text-[10px] font-bold text-amber-300 tabular-nums sm:text-xs">
                    <span>৳ {selectedJob.rewardBdt.toLocaleString()}</span>
                    <span className="text-sky-300">{selectedJob.cargoWeightTon}t</span>
                    <span className={selCompat.ok ? 'text-emerald-300' : 'text-rose-300'}>
                      {selCompat.ok
                        ? language === 'bn'
                          ? '· আপনার ট্রাক উপযোগী'
                          : '· Compatible'
                        : language === 'bn'
                        ? '· ট্রাক বদলাতে হবে'
                        : '· Incompatible Truck'}
                    </span>
                  </div>
                </div>
                {selCompat.ok ? (
                  <button
                    type="button"
                    onClick={() => onStartMission(selectedJob)}
                    className="sim-btn-primary flex shrink-0 items-center justify-center gap-2 rounded-xl px-5 py-2.5 font-display text-sm font-extrabold tracking-wide shadow-lg sm:px-7"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    {language === 'bn' ? 'কাজটি গ্রহণ করুন' : 'Accept Job'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onOpenGarage?.()}
                    className="sim-btn-cobalt flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-amber-400/60 px-4 py-2.5 font-display text-xs font-extrabold text-amber-300 sm:px-6 sm:text-sm"
                  >
                    <Wrench className="h-4 w-4" />
                    {language === 'bn' ? 'গ্যারেজে যান' : 'Go to Garage'}
                  </button>
                )}
              </>
            );
          })() : (
            <div className="flex w-full items-center justify-center gap-6 text-[11px] font-semibold text-amber-300/90">
              <span className="flex items-center gap-1.5">
                <Truck className="h-3.5 w-3.5" />
                {language === 'bn' ? 'একটি জব নির্বাচন করুন' : 'Select a contract above'}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
