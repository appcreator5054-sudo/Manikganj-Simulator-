import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Compass, MapPin, Navigation, Search, Upload, X } from 'lucide-react';
import { loadOsmRoadDatasetOnce, OsmRoadDataset } from '../data/geoScale';
import { t } from '../data/i18n';
import {
  findNearestNode,
  MAP_EDGES,
  MAP_NODES,
  MAP_WORLD_BOUNDS,
  NODE_MAP,
  parseGeoJsonRoads,
  RIVER_PATH,
} from '../data/manikganjMap';
import { findWeightedShortestPath } from '../data/pathfinder';
import { UPAZILA_LIST } from '../data/unionsGraph';
import { ImportedGeoJsonFeature, Language, UnionUpazilaId } from '../types/game';

interface FullMapModalProps {
  language: Language;
  playerX: number;
  playerZ: number;
  playerHeading: number;
  destinationNodeId: string | null;
  onSelectDestination: (nodeId: string) => void;
  onClearDestination: () => void;
  onClose: () => void;
  isLandscape?: boolean;
}

export const FullMapModal: React.FC<FullMapModalProps> = ({
  language,
  playerX,
  playerZ,
  playerHeading,
  destinationNodeId,
  onSelectDestination,
  onClearDestination,
  onClose,
  isLandscape = false,
}) => {
  const [selectedId, setSelectedId] = useState<string>(destinationNodeId || 'boro_hatkora');
  const [query, setQuery] = useState('');
  const [filterScope, setFilterScope] = useState<'all' | 'upazila' | 'dhamsar' | 'unions'>('all');
  const [upazilaFilter, setUpazilaFilter] = useState<'all' | UnionUpazilaId>('all');
  const [importedLines, setImportedLines] = useState<ImportedGeoJsonFeature[]>([]);
  const [osmData, setOsmData] = useState<OsmRoadDataset | null>(null);
  const [showOsmLayer, setShowOsmLayer] = useState(true);
  const [importMsg, setImportMsg] = useState<string>('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let alive = true;
    void loadOsmRoadDatasetOnce().then((ds) => {
      if (alive) setOsmData(ds);
    });
    return () => {
      alive = false;
    };
  }, []);

  // Compute SVG viewBox & proportional stroke scale directly from projected MAP_WORLD_BOUNDS
  const mapView = useMemo(() => {
    const minX = MAP_WORLD_BOUNDS.minX;
    const minZ = MAP_WORLD_BOUNDS.minZ;
    const w = Math.max(1000, MAP_WORLD_BOUNDS.maxX - MAP_WORLD_BOUNDS.minX);
    const h = Math.max(1000, MAP_WORLD_BOUNDS.maxZ - MAP_WORLD_BOUNDS.minZ);
    const unit = Math.max(w, h) / 2140; // keeps visual stroke/text weight consistent at projected scale!
    const dhamsarNodes = MAP_NODES.filter((n) => n.unionEn?.includes('Dhamsar'));
    let dCx = 0;
    let dCz = 0;
    let dRx = 290 * unit;
    let dRy = 195 * unit;
    if (dhamsarNodes.length > 0) {
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (const n of dhamsarNodes) {
        if (n.x < x0) x0 = n.x;
        if (n.x > x1) x1 = n.x;
        if (n.z < z0) z0 = n.z;
        if (n.z > z1) z1 = n.z;
      }
      dCx = (x0 + x1) * 0.5;
      dCz = (z0 + z1) * 0.5;
      dRx = Math.max(80 * unit, (x1 - x0) * 0.65 + 40 * unit);
      dRy = Math.max(60 * unit, (z1 - z0) * 0.65 + 35 * unit);
    }
    return {
      minX,
      minZ,
      w,
      h,
      viewBox: `${minX} ${minZ} ${w} ${h}`,
      unit,
      dCx,
      dCz,
      dRx,
      dRy,
    };
  }, []);

  const nearest = useMemo(() => findNearestNode(playerX, playerZ).node, [playerX, playerZ]);
  const previewRoute = useMemo(
    () => findWeightedShortestPath(nearest.id, selectedId),
    [nearest.id, selectedId]
  );
  const selectedNode = NODE_MAP[selectedId];

  const filteredNodes = useMemo(() => {
    const q = query.trim().toLowerCase();
    return MAP_NODES.filter((node) => {
      if (filterScope === 'upazila' && node.type !== 'upazila') return false;
      if (filterScope === 'dhamsar' && !node.unionEn?.includes('Dhamsar')) return false;
      if (filterScope === 'unions' && !node.isUnionCenter) return false;
      if (upazilaFilter !== 'all' && node.upazilaId !== upazilaFilter) return false;
      if (!q) return true;
      const hay = [
        node.nameEn,
        node.nameBn,
        node.upazilaEn ?? '',
        node.upazilaBn ?? '',
        node.unionEn ?? '',
        node.unionBn ?? '',
        node.searchKeywords ?? '',
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [query, filterScope, upazilaFilter]);

  const handleGeoJsonUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const txt = await file.text();
      const parsed = JSON.parse(txt);
      const features = parseGeoJsonRoads(parsed);
      setImportedLines(features);
      setImportMsg(
        features.length > 0
          ? `Loaded ${features.length} GeoJSON road line(s) (OSM ODbL attribution applies).`
          : 'No LineString road features found in this GeoJSON file.'
      );
    } catch {
      setImportMsg('Invalid GeoJSON file.');
    }
  };

  return (
    <div className="safe-area-pad pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[#040914]/92">
      <div className="sim-panel flex h-full max-h-full w-full max-w-6xl flex-col overflow-hidden rounded-2xl">
        {/* Compact Single-Row Header */}
        <div className="flex shrink-0 flex-nowrap items-center justify-between gap-2 border-b border-sky-400/25 bg-gradient-to-r from-[#0e2246] via-[#133267] to-[#0e2246] px-3 py-1.5 sm:px-4 sm:py-2">
          <div className="flex min-w-0 items-center gap-2">
            <Compass className="h-4 w-4 shrink-0 text-amber-300 sm:h-5 sm:w-5" />
            <div className="min-w-0">
              <h2 className="truncate font-display text-sm font-extrabold tracking-wide text-white sm:text-base leading-tight">
                {language === 'bn'
                  ? 'মানিকগঞ্জ জেলা মানচিত্র (৭ উপজেলা ও ৬৫ ইউনিয়ন)'
                  : 'Manikganj Map (7 Upazilas · 65 Unions)'}
              </h2>
              <p className="short-landscape-hide truncate text-[10px] text-sky-200/80">{t(language, 'offlineNotice')}</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowOsmLayer((v) => !v)}
              className={`rounded-lg border px-2 py-1 text-[11px] font-bold transition ${
                showOsmLayer
                  ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                  : 'border-slate-600 bg-slate-800 text-slate-300'
              }`}
            >
              OSM: {showOsmLayer ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="flex items-center gap-1 rounded-lg border border-slate-600 bg-slate-800 px-2 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-700"
            >
              <Upload className="h-3.5 w-3.5" />
              <span className="hidden md:inline">{t(language, 'importGeoJson')}</span>
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".geojson,.json"
              onChange={handleGeoJsonUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={onClose}
              aria-label={language === 'bn' ? 'বন্ধ করুন' : 'Close'}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-sky-300/40 bg-slate-800 text-white hover:bg-rose-600"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className={`flex min-h-0 flex-1 overflow-hidden ${isLandscape ? 'flex-row' : 'flex-col sm:flex-row'}`}>
          {/* Left Searchable Upazila & Union Selector */}
          <div
            className={`flex min-h-0 shrink-0 flex-col bg-slate-950/75 ${
              isLandscape
                ? 'w-52 border-r border-slate-800'
                : 'border-b border-slate-800 sm:w-56 sm:border-b-0 sm:border-r md:w-64'
            }`}
          >
            <div className="space-y-2 border-b border-slate-800 p-2.5">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={
                    language === 'bn'
                      ? 'খুঁজুন: বড় হাতকোড়া, ধামশ্বর, সাটুরিয়া...'
                      : 'Search: Boro Hatkora, Dhamsar...'
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 py-1.5 pl-8 pr-2 text-xs text-white placeholder-slate-500 outline-none focus:border-emerald-400"
                />
              </div>
              <div className="flex flex-wrap gap-1">
                {(['all', 'upazila', 'unions', 'dhamsar'] as const).map((sc) => (
                  <button
                    key={sc}
                    onClick={() => setFilterScope(sc)}
                    className={`flex-1 rounded-md px-1.5 py-1 text-[10px] font-bold transition ${
                      filterScope === sc
                        ? 'bg-emerald-500 text-slate-950'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {sc === 'all'
                      ? language === 'bn'
                        ? 'সব'
                        : 'All'
                      : sc === 'upazila'
                      ? language === 'bn'
                        ? 'উপজেলা (৭)'
                        : 'Upazilas'
                      : sc === 'unions'
                      ? language === 'bn'
                        ? 'ইউনিয়ন (৬৫)'
                        : '65 Unions'
                      : language === 'bn'
                      ? 'ধামশ্বর'
                      : 'Dhamsar'}
                  </button>
                ))}
              </div>
              <select
                value={upazilaFilter}
                onChange={(e) => setUpazilaFilter(e.target.value as 'all' | UnionUpazilaId)}
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-semibold text-slate-200 outline-none focus:border-emerald-400"
              >
                <option value="all">
                  {language === 'bn' ? 'সব উপজেলা (৭টি • ৬৫ ইউনিয়ন)' : 'All 7 Upazilas (65 Unions)'}
                </option>
                {UPAZILA_LIST.map((u) => (
                  <option key={u.id} value={u.id}>
                    {language === 'bn' ? u.nameBn : u.nameEn} ({u.expectedCount})
                  </option>
                ))}
              </select>
            </div>

            <div
              className={`flex gap-1.5 p-1.5 ${
                isLandscape
                  ? 'modal-scroll min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto'
                  : 'modal-scroll-x sm:modal-scroll flex-row sm:min-h-0 sm:flex-1 sm:flex-col sm:overflow-x-hidden sm:overflow-y-auto'
              }`}
            >
              {filteredNodes.length === 0 ? (
                <div className="p-3 text-center text-xs text-slate-400">
                  {language === 'bn' ? 'কোনো স্থান পাওয়া যায়নি' : 'No matching locality found'}
                </div>
              ) : (
                filteredNodes.map((node) => {
                  const isSelected = node.id === selectedId;
                  const isCurrent = node.id === nearest.id;
                  const isDhamsar = Boolean(node.unionEn?.includes('Dhamsar'));
                  return (
                    <button
                      key={node.id}
                      onClick={() => setSelectedId(node.id)}
                      className={`flex shrink-0 items-center gap-2 rounded-xl border px-3 py-2 text-left transition ${
                        isSelected
                          ? 'border-emerald-400 bg-emerald-500/20 text-white'
                          : isDhamsar
                          ? 'border-amber-500/35 bg-amber-950/20 text-slate-200 hover:border-amber-400/70'
                          : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      <MapPin
                        className={`h-4 w-4 shrink-0 ${
                          node.type === 'upazila'
                            ? 'text-rose-400'
                            : isDhamsar
                            ? 'text-amber-400'
                            : 'text-sky-400'
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold">
                          {language === 'bn' ? node.nameBn : node.nameEn}
                        </div>
                        <div className="truncate text-[10px] text-slate-400">
                          {isCurrent
                            ? language === 'bn'
                              ? 'আপনি এখানে'
                              : 'Nearest You'
                            : isDhamsar
                            ? language === 'bn'
                              ? 'ধামশ্বর ইউপি • দৌলতপুর'
                              : 'Dhamsar Union • Daulatpur'
                            : node.hasFuel
                            ? 'Fuel • ' + (node.type === 'upazila' ? 'Upazila' : 'Landmark')
                            : node.dataQuality === 'verified_place'
                            ? 'Verified Place'
                            : 'Approx Village'}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Interactive Connected Road Network SVG */}
          <div className="relative min-h-[160px] flex-1 bg-[#182e1d]">
            <svg viewBox={mapView.viewBox} preserveAspectRatio="xMidYMid meet" className="h-full w-full">
              <defs>
                <pattern
                  id="mapGrid"
                  width={120 * mapView.unit}
                  height={120 * mapView.unit}
                  patternUnits="userSpaceOnUse"
                >
                  <path
                    d={`M ${120 * mapView.unit} 0 L 0 0 0 ${120 * mapView.unit}`}
                    fill="none"
                    stroke="rgba(255,255,255,0.05)"
                    strokeWidth={2 * mapView.unit}
                  />
                </pattern>
              </defs>
              <rect
                x={mapView.minX}
                y={mapView.minZ}
                width={mapView.w}
                height={mapView.h}
                fill="url(#mapGrid)"
              />

              {/* Bundled real OSM GeoJSON road layer */}
              {showOsmLayer && osmData && osmData.ways.map((way, idx) => (
                <polyline
                  key={way.osmId || idx}
                  points={way.worldPoints.map((p) => `${p.x},${p.z}`).join(' ')}
                  fill="none"
                  stroke={
                    way.highway === 'trunk' || way.highway === 'primary'
                      ? '#38bdf8'
                      : '#0ea5e9'
                  }
                  strokeWidth={(way.highway === 'trunk' ? 6 : 3.5) * mapView.unit}
                  opacity="0.48"
                />
              ))}

              {/* Subtle 8 No. Dhamsar Union cluster highlight */}
              <ellipse
                cx={mapView.dCx}
                cy={mapView.dCz}
                rx={mapView.dRx}
                ry={mapView.dRy}
                fill="rgba(245, 158, 11, 0.08)"
                stroke="rgba(245, 158, 11, 0.42)"
                strokeWidth={4 * mapView.unit}
                strokeDasharray={`${16 * mapView.unit} ${10 * mapView.unit}`}
              />
              <text
                x={mapView.dCx}
                y={mapView.dCz - mapView.dRy - 14 * mapView.unit}
                textAnchor="middle"
                fill="#fcd34d"
                fontSize={26 * mapView.unit}
                fontWeight="bold"
                paintOrder="stroke"
                stroke="#0f172a"
                strokeWidth={6 * mapView.unit}
              >
                {language === 'bn'
                  ? '৮ নং ধামশ্বর ইউনিয়ন (দৌলতপুর)'
                  : '8 No. Dhamsar Union (Daulatpur)'}
              </text>

              {/* Kaliganga River */}
              <path
                d={RIVER_PATH.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.z}`).join(' ')}
                fill="none"
                stroke="#1d6fa3"
                strokeWidth={60 * mapView.unit}
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity="0.88"
              />

              {/* Imported OSM GeoJSON overlays */}
              {importedLines.map((feat, idx) => (
                <polyline
                  key={idx}
                  points={feat.points.map((p) => `${p.x},${p.z}`).join(' ')}
                  fill="none"
                  stroke="#a855f7"
                  strokeWidth={7 * mapView.unit}
                  opacity="0.85"
                />
              ))}

              {/* Road Network Edges */}
              {MAP_EDGES.map((edge) => {
                const a = NODE_MAP[edge.from];
                const b = NODE_MAP[edge.to];
                if (!a || !b) return null;
                return (
                  <line
                    key={edge.id}
                    x1={a.x}
                    y1={a.z}
                    x2={b.x}
                    y2={b.z}
                    stroke={
                      edge.isBridge
                        ? '#f59e0b'
                        : edge.roadClass === 'highway'
                        ? '#f8fafc'
                        : edge.roadClass === 'district'
                        ? '#cbd5e1'
                        : '#94a3b8'
                    }
                    strokeWidth={(edge.roadClass === 'highway' ? 16 : edge.isBridge ? 18 : 9) * mapView.unit}
                    strokeLinecap="round"
                    strokeDasharray={
                      edge.roadClass === 'village'
                        ? `${16 * mapView.unit} ${10 * mapView.unit}`
                        : undefined
                    }
                  />
                );
              })}

              {/* Highlighted A* GPS Route (matches radar minimap emerald ribbon) */}
              {previewRoute.nodeIds.length >= 2 && (
                <polyline
                  points={previewRoute.nodeIds
                    .map((id) => `${NODE_MAP[id].x},${NODE_MAP[id].z}`)
                    .join(' ')}
                  fill="none"
                  stroke="#4ade80"
                  strokeWidth={20 * mapView.unit}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  opacity="0.95"
                />
              )}

              {/* Map Nodes */}
              {MAP_NODES.map((n) => {
                const active = n.id === selectedId;
                const isDhamsar = Boolean(n.unionEn?.includes('Dhamsar'));
                const isBoroHatkora = n.id === 'boro_hatkora';
                const showLabel =
                  active ||
                  n.type === 'upazila' ||
                  isBoroHatkora ||
                  n.isGateway ||
                  (upazilaFilter !== 'all' && n.upazilaId === upazilaFilter);
                return (
                  <g
                    key={n.id}
                    onClick={() => setSelectedId(n.id)}
                    style={{ cursor: 'pointer' }}
                  >
                    <circle
                      cx={n.x}
                      cy={n.z}
                      r={
                        (active
                          ? 34
                          : n.type === 'upazila'
                          ? 22
                          : isBoroHatkora
                          ? 20
                          : n.isUnionCenter
                          ? 11
                          : 13) * mapView.unit
                      }
                      fill={
                        active
                          ? '#22c55e'
                          : n.type === 'upazila'
                          ? '#ef4444'
                          : isDhamsar
                          ? '#f59e0b'
                          : n.isUnionCenter
                          ? '#a7f3d0'
                          : '#38bdf8'
                      }
                      stroke="#0f172a"
                      strokeWidth={(isBoroHatkora || active ? 6 : 3.5) * mapView.unit}
                    />
                    {showLabel && (
                      <text
                        x={n.x}
                        y={n.z - (n.type === 'upazila' ? 32 : 22) * mapView.unit}
                        textAnchor="middle"
                        fill={isBoroHatkora ? '#fde68a' : '#ffffff'}
                        fontSize={(n.type === 'upazila' || isBoroHatkora ? 30 : 21) * mapView.unit}
                        fontWeight="bold"
                        paintOrder="stroke"
                        stroke="#0f172a"
                        strokeWidth={7 * mapView.unit}
                      >
                        {language === 'bn' ? n.nameBn : n.nameEn}
                      </text>
                    )}
                  </g>
                );
              })}

              {/* Player truck position marker rotated accurately to heading */}
              <g
                transform={`translate(${playerX}, ${playerZ}) rotate(${(-playerHeading * 180) / Math.PI + 180}) scale(${mapView.unit})`}
              >
                <circle r="30" fill="#facc15" stroke="#0f172a" strokeWidth="6" />
                <polygon
                  points="0,-20 15,14 0,7 -15,14"
                  fill="#dc2626"
                  stroke="#0f172a"
                  strokeWidth="3"
                />
              </g>
            </svg>

            {/* Legend */}
            <div className="absolute left-3 top-3 flex flex-wrap gap-1.5 text-[10px] font-bold">
              <span className="rounded bg-slate-950/88 px-2 py-1 text-emerald-300">
                {t(language, 'verifiedBadge')}
              </span>
              <span className="rounded bg-slate-950/88 px-2 py-1 text-amber-300">
                {t(language, 'approxBadge')}
              </span>
              {osmData && osmData.ways.length > 0 && (
                <span className="rounded bg-cyan-950/90 px-2 py-1 text-cyan-200">
                  OSM: {osmData.ways.length} roads ({osmData.totalGeographicKm.toFixed(0)} km)
                </span>
              )}
              {importMsg && (
                <span className="rounded bg-purple-950/90 px-2 py-1 text-purple-200">
                  {importMsg}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Compact Single-Row Footer route bar */}
        <div className="flex shrink-0 flex-nowrap items-center justify-between gap-2 border-t border-sky-400/25 bg-[#081224] px-3 py-2">
          <div className="min-w-0 flex-1 leading-tight">
            <div className="flex items-center gap-1.5 font-display text-xs font-bold text-white sm:text-sm">
              <span className="truncate">
                {selectedNode ? (language === 'bn' ? selectedNode.nameBn : selectedNode.nameEn) : '—'}
              </span>
              {selectedNode?.upazilaBn && (
                <span className="shrink-0 rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-bold text-amber-300">
                  {language === 'bn' ? selectedNode.upazilaBn : selectedNode.upazilaEn}
                </span>
              )}
              <span className="font-telemetry shrink-0 text-[11px] font-semibold text-emerald-400 tabular-nums">
                {previewRoute.reachable
                  ? `${previewRoute.totalDistanceKm.toFixed(1)} km`
                  : '—'}
              </span>
            </div>
            <p className="truncate text-[10px] text-sky-300/90">
              {previewRoute.reachable
                ? language === 'bn'
                  ? previewRoute.upazilaLabelBn
                  : previewRoute.upazilaLabelEn
                : ''}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {destinationNodeId && (
              <button
                type="button"
                onClick={() => {
                  onClearDestination();
                  onClose();
                }}
                className="sim-btn-cobalt rounded-xl px-3 py-2 text-[11px] font-bold"
              >
                {language === 'bn' ? 'GPS মুছুন' : 'Clear GPS'}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onSelectDestination(selectedId);
                onClose();
              }}
              className="sim-btn-primary flex items-center gap-1.5 rounded-xl px-4 py-2 font-display text-xs font-extrabold tracking-wide sm:text-sm"
            >
              <Navigation className="h-3.5 w-3.5" />
              {t(language, 'startJourney')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
