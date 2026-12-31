import {
  ADJACENCY,
  distanceToNearestRoad,
  getRiverDistanceAt,
  isOnAnyBridge,
  MAP_NODES,
  NODE_MAP,
} from '../data/manikganjMap';
import { worldUnitsToGeographicKm } from '../data/geoScale';

/**
 * Deterministic Road-Graph-Driven Directional Sign Generator.
 *
 * Places green Bangladeshi highway/district directional signs strictly OUTSIDE
 * public road asphalt before major junctions (`degree >= 3`).
 * For every sign, each destination listed is mathematically verified via BFS on
 * the graph excluding the incoming edge, guaranteeing:
 *  - Only reachable destinations along each real branch appear.
 *  - Left/Straight/Right arrows match true geometric turn angles relative to approach heading.
 *  - Zero duplicate or hardcoded wrong-way signs.
 */

export interface SignLineSpec {
  bn: string;
  en: string;
  arrow: '↑' | '←' | '→';
  targetNodeId: string;
  distanceKm: number;
}

export interface GeneratedSignPlacement {
  id: string;
  junctionNodeId: string;
  approachEdgeId: string;
  x: number;
  z: number;
  rotY: number;
  lines: SignLineSpec[];
}

/**
 * Finds the highest-priority reachable destination along a specific outgoing branch
 * (avoiding immediately doubling back to `excludeNodeId`).
 */
function findPrimaryBranchTarget(
  startNodeId: string,
  firstStepNodeId: string,
  excludeNodeId: string
): { nodeId: string; distanceKm: number } | null {
  const visited = new Set<string>([excludeNodeId, startNodeId, firstStepNodeId]);
  const q: Array<{ id: string; distUnits: number }> = [
    {
      id: firstStepNodeId,
      distUnits: (() => {
        const a = NODE_MAP[startNodeId];
        const b = NODE_MAP[firstStepNodeId];
        return a && b ? Math.hypot(b.x - a.x, b.z - a.z) : 0;
      })(),
    },
  ];

  // Prefer immediate upazila hub if directly connected, else nearest upazila/gateway reachable
  const immediate = NODE_MAP[firstStepNodeId];
  if (immediate && (immediate.type === 'upazila' || immediate.id === 'boro_hatkora' || immediate.id === 'dhamsar')) {
    return { nodeId: immediate.id, distanceKm: worldUnitsToGeographicKm(q[0].distUnits) };
  }

  let bestFallback: { nodeId: string; distUnits: number } = {
    nodeId: firstStepNodeId,
    distUnits: q[0].distUnits,
  };

  let guard = 0;
  while (q.length > 0 && guard++ < 40) {
    const cur = q.shift()!;
    const n = NODE_MAP[cur.id];
    if (n && (n.type === 'upazila' || n.id === 'dhaka_gate' || n.id === 'dhamsar' || n.id === 'boro_hatkora')) {
      return { nodeId: n.id, distanceKm: worldUnitsToGeographicKm(cur.distUnits) };
    }
    const nbs = ADJACENCY[cur.id] ?? [];
    for (const nb of nbs) {
      if (visited.has(nb.neighborId)) continue;
      visited.add(nb.neighborId);
      const nextDist = cur.distUnits + nb.length;
      if (!NODE_MAP[bestFallback.nodeId]?.isGateway && NODE_MAP[nb.neighborId]?.isGateway) {
        bestFallback = { nodeId: nb.neighborId, distUnits: nextDist };
      }
      q.push({ id: nb.neighborId, distUnits: nextDist });
    }
  }

  return {
    nodeId: bestFallback.nodeId,
    distanceKm: worldUnitsToGeographicKm(bestFallback.distUnits),
  };
}

function angleToArrow(turnRad: number): '↑' | '←' | '→' {
  // Right-handed +X=East, +Z=South: positive sin(delta) turns left when driving along fwd
  if (Math.abs(turnRad) < Math.PI * 0.24) return '↑';
  return turnRad > 0 ? '←' : '→';
}

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Generates deterministic, graph-verified directional sign placements across major
 * Manikganj intersections (`degree >= 3`).
 */
export function generateJunctionRoadSigns(maxSigns = 48): GeneratedSignPlacement[] {
  const signs: GeneratedSignPlacement[] = [];

  for (const jNode of MAP_NODES) {
    if (jNode.type === 'bridge') continue;
    const nbs = ADJACENCY[jNode.id] ?? [];
    if (nbs.length < 3) continue;

    // Limit to top 2 highway/district approach legs per major junction for clean visuals
    const approaches = [...nbs]
      .sort((a, b) => {
        const rank = (c: string) => (c === 'highway' ? 0 : c === 'district' ? 1 : 2);
        return rank(a.edge.roadClass) - rank(b.edge.roadClass);
      })
      .slice(0, jNode.type === 'upazila' ? 2 : 1);

    for (const app of approaches) {
      if (signs.length >= maxSigns) break;
      const fromNode = NODE_MAP[app.neighborId];
      if (!fromNode || app.edge.isBridge) continue;

      const dx = jNode.x - fromNode.x;
      const dz = jNode.z - fromNode.z;
      const len = Math.hypot(dx, dz);
      if (len < 60) continue;

      const fwdX = dx / len;
      const fwdZ = dz / len;
      const appHeading = Math.atan2(fwdX, fwdZ);
      // Place sign on LEFT roadside (Bangladesh left-hand traffic!) ~36 units before junction
      const leftX = fwdZ;
      const leftZ = -fwdX;
      const pullback = Math.min(48, Math.max(24, len * 0.14));
      const lateral = app.edge.width * 0.5 + 4.4;
      const sx = jNode.x - fwdX * pullback + leftX * lateral;
      const sz = jNode.z - fwdZ * pullback + leftZ * lateral;

      if (isOnAnyBridge(sx, sz) || getRiverDistanceAt(sx, sz) < 12) continue;
      const nearCheck = distanceToNearestRoad(sx, sz);
      if (nearCheck.distance < nearCheck.edge.width * 0.5 + 2.0) continue;

      // Compute verified outgoing branch destinations (never back along approach edge!)
      const candidates: Array<{ line: SignLineSpec; priority: number }> = [];
      const seenTargets = new Set<string>();
      for (const out of nbs) {
        if (out.neighborId === fromNode.id) continue;
        const outNode = NODE_MAP[out.neighborId];
        if (!outNode) continue;
        const odx = outNode.x - jNode.x;
        const odz = outNode.z - jNode.z;
        const outHeading = Math.atan2(odx, odz);
        const turnRad = normalizeAngle(outHeading - appHeading);
        const arrow = angleToArrow(turnRad);
        const target = findPrimaryBranchTarget(jNode.id, out.neighborId, fromNode.id);
        if (!target || seenTargets.has(target.nodeId)) continue;
        const tNode = NODE_MAP[target.nodeId];
        if (!tNode) continue;
        seenTargets.add(target.nodeId);
        candidates.push({
          line: {
            bn: `${tNode.nameBn} ${target.distanceKm.toFixed(1)} কি.মি.`,
            en: `${tNode.nameEn} ${target.distanceKm.toFixed(1)} km`,
            arrow,
            targetNodeId: tNode.id,
            distanceKm: Number(target.distanceKm.toFixed(2)),
          },
          priority: tNode.type === 'upazila' ? 0 : tNode.isGateway ? 1 : 2,
        });
      }

      if (candidates.length === 0) continue;
      const lines = candidates
        .sort((a, b) => a.priority - b.priority || a.line.distanceKm - b.line.distanceKm)
        .slice(0, 3)
        .map((c) => c.line);

      // Rotate sign face to confront approaching traffic (-fwd direction)
      const rotY = Math.atan2(-fwdX, -fwdZ);
      signs.push({
        id: `sign_${jNode.id}_${app.edge.id}`,
        junctionNodeId: jNode.id,
        approachEdgeId: app.edge.id,
        x: Number(sx.toFixed(1)),
        z: Number(sz.toFixed(1)),
        rotY,
        lines,
      });
    }
  }

  return signs;
}
