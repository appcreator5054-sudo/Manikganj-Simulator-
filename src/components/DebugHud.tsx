import React from 'react';
import { X } from 'lucide-react';
import { HudSnapshot } from '../types/game';
import { GAME_SCALE_RATIO, SCALED_UNITS_PER_KM } from '../data/geoScale';

interface DebugHudProps {
  hud: HudSnapshot;
  onClose: () => void;
}

/**
 * Compact monospace Developer Debug Telemetry Overlay.
 * Hidden by default during normal gameplay; toggle with F3, backtick (`), or Settings -> Gameplay.
 */
export const DebugHud: React.FC<DebugHudProps> = ({ hud, onClose }) => {
  const d = hud.debug;
  const m = hud.activeMission;
  const row = (label: string, value: React.ReactNode, accent?: string) => (
    <div className="flex items-center justify-between gap-3 border-b border-slate-800/70 py-0.5 last:border-b-0">
      <span className="text-slate-400">{label}</span>
      <span className={`truncate text-right font-semibold ${accent ?? 'text-slate-100'}`}>
        {value}
      </span>
    </div>
  );

  return (
    <div className="pointer-events-auto fixed bottom-3 left-3 z-30 w-[310px] max-w-[92vw] rounded-xl border border-sky-400/45 bg-[#040914]/92 p-2.5 font-mono text-[10px] leading-tight text-slate-200 shadow-2xl">
      <div className="mb-1.5 flex items-center justify-between border-b border-sky-400/30 pb-1">
        <span className="font-bold tracking-wide text-sky-300">
          DEBUG TELEMETRY · {GAME_SCALE_RATIO}× ({SCALED_UNITS_PER_KM} u/km)
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close debug overlay"
          className="rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="modal-scroll max-h-[46vh] space-y-0.5 pr-0.5 tabular-nums">
        {row('Active Job ID', m?.mission.id ?? '—', 'text-amber-300')}
        {row('Job State', d?.jobState ?? 'FREE_DRIVE', 'text-emerald-300')}
        {row('Pickup Fac.', m?.pickupFacilityId ?? m?.mission.pickupFacilityId ?? '—')}
        {row('Dest. Fac.', m?.deliveryFacilityId ?? m?.mission.deliveryFacilityId ?? '—')}
        {row(
          'Nodes (S→C→N)',
          `${d?.startNodeId ?? '—'} → ${d?.currentNodeId ?? '—'} → ${d?.nextNodeId ?? '—'}`
        )}
        {row('Route Geo Dist', `${(d?.routeGeoKm ?? hud.routeDistanceKm).toFixed(2)} km`, 'text-sky-300')}
        {row('Route Scaled 3D', `${(d?.routeScaledUnits ?? 0).toFixed(1)} u`)}
        {row('Forward Odometer', `${(d?.forwardOdometerUnits ?? 0).toFixed(1)} u`, 'text-amber-200')}
        {row('Remaining 3D / Geo', `${(d?.remainingScaledUnits ?? hud.remainingDistanceM).toFixed(1)} u / ${(d?.remainingGeoKm ?? hud.remainingDistanceKm).toFixed(2)} km`, 'text-emerald-300')}
        {row('Progress', `${(d?.progressPercent ?? 0).toFixed(1)}%`)}
        {row(
          'Speed',
          `${hud.speedKmh} km/h (${(d?.speedMs ?? 0).toFixed(2)} m/s)`,
          hud.speedKmh <= 5 ? 'text-emerald-300' : 'text-white'
        )}
        {row(
          'Dist to Dock',
          d?.distanceToDockUnits != null ? `${d.distanceToDockUnits.toFixed(1)} u` : '—',
          d?.distanceToDockUnits != null && d.distanceToDockUnits <= 25
            ? 'text-emerald-400'
            : 'text-slate-200'
        )}
        {row(
          'Closed Loop',
          d?.isClosedLoop ? 'true (ERR)' : 'false',
          d?.isClosedLoop ? 'text-rose-400' : 'text-emerald-400'
        )}
        {row(
          'Reachable',
          d?.isDestinationReachable === false ? 'false' : 'true',
          d?.isDestinationReachable === false ? 'text-rose-400' : 'text-emerald-400'
        )}
        {row(
          'Current Road',
          `${d?.currentRoadEdgeId ?? '—'} [${d?.currentRoadSource ?? 'unknown'}]`,
          d?.currentRoadSource === 'osm' ? 'text-cyan-300' : 'text-amber-200'
        )}
        {row(
          'World Pos (X, Z)',
          `${hud.playerX.toFixed(1)}, ${hud.playerZ.toFixed(1)}`
        )}
        {row(
          'Lat / Lon',
          `${(d?.playerLat ?? 0).toFixed(5)}, ${(d?.playerLon ?? 0).toFixed(5)}`
        )}
        {row(
          'Load / Unload Ready',
          `${d?.canLoadCargo ? 'LOAD:YES' : 'LOAD:NO'} · ${d?.canUnloadCargo ? 'UNLOAD:YES' : 'UNLOAD:NO'}`,
          d?.canLoadCargo || d?.canUnloadCargo ? 'text-emerald-400' : 'text-slate-300'
        )}
        {row('Off-Route Dist', `${(d?.offRouteDistanceUnits ?? 0).toFixed(1)} u`)}
        {row('Job Elapsed', `${(d?.elapsedJobSec ?? 0).toFixed(1)} s`)}
        {row(
          'OSM Dataset',
          d && d.osmWaysLoaded > 0
            ? `${d.osmWaysLoaded} ways · ${d.osmTotalGeoKm.toFixed(1)} km · ${d.osmComponents} comp`
            : 'loading…',
          'text-cyan-300'
        )}
        {row('FPS / Chunks', `${hud.fps} fps · ${hud.loadedChunks}/${hud.totalChunks}`)}
        {d?.routeError && row('Route Error', d.routeError, 'text-rose-400')}
      </div>
    </div>
  );
};
