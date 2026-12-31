import {
  ADJACENCY,
  getEdgeDistanceKm,
  getEdgeLength,
  MAP_EDGES,
  MAP_NODES,
  NODE_MAP,
} from './manikganjMap';
import { worldUnitsToGeographicKm } from './geoScale';
import { MapEdge, MapNode } from '../types/game';

export interface RouteResult {
  reachable: boolean;
  isClosedLoop: boolean;
  error?: string;
  nodeIds: string[];
  edgeIds: string[];
  /** True geographic road-network distance in km (derived from projected metric coordinates) */
  totalDistanceKm: number;
  /** World 3D distance in scaled units (= totalDistanceKm * UNITS_PER_KM * GAME_SCALE_RATIO) */
  totalWorldM: number;
  /** Ordered deduplicated Bengali upazila transitions along the route */
  upazilaSequenceBn: string[];
  /** Ordered deduplicated English upazila transitions along the route */
  upazilaSequenceEn: string[];
  /** Formatted transition string e.g. "সিংগাইর → মানিকগঞ্জ সদর → ঘিওর" */
  upazilaLabelBn: string;
  upazilaLabelEn: string;
}

export interface RouteProgress {
  remainingKm: number;
  remainingWorldM: number;
  nextNodeId: string | null;
  nextTurnDistanceKm: number;
  currentEdgeIdx: number;
  offRouteDistanceM: number;
}

const EMPTY_ROUTE: RouteResult = {
  reachable: false,
  isClosedLoop: false,
  error: 'Destination is unreachable on the road network.',
  nodeIds: [],
  edgeIds: [],
  totalDistanceKm: 0,
  totalWorldM: 0,
  upazilaSequenceBn: [],
  upazilaSequenceEn: [],
  upazilaLabelBn: '',
  upazilaLabelEn: '',
};

function pushUniqueSequential(arr: string[], value: string | undefined) {
  if (!value) return;
  if (arr[arr.length - 1] !== value) {
    arr.push(value);
  }
}

/**
 * Weighted Dijkstra shortest-path router over road-network `distanceKm`.
 * Always produces an open, cycle-free sequence (`isClosedLoop: false`).
 * Never falls back to Euclidean straight-line distance or teleportation.
 */
export function findWeightedShortestPath(fromId: string, toId: string): RouteResult {
  if (!fromId || !toId || !NODE_MAP[fromId] || !NODE_MAP[toId]) {
    return {
      ...EMPTY_ROUTE,
      error: `Invalid route endpoint: ${fromId || '?'} -> ${toId || '?'}`,
    };
  }
  if (fromId === toId) {
    const n = NODE_MAP[fromId];
    const upBn = n.upazilaBn ?? n.nameBn;
    const upEn = n.upazilaEn ?? n.nameEn;
    return {
      reachable: true,
      isClosedLoop: false,
      nodeIds: [fromId],
      edgeIds: [],
      totalDistanceKm: 0,
      totalWorldM: 0,
      upazilaSequenceBn: [upBn],
      upazilaSequenceEn: [upEn],
      upazilaLabelBn: upBn,
      upazilaLabelEn: upEn,
    };
  }

  const distKm = new Map<string, number>([[fromId, 0]]);
  const cameFrom = new Map<string, { prevId: string; edge: MapEdge; worldLen: number }>();
  const visited = new Set<string>();
  const frontier = new Set<string>([fromId]);

  let guard = 0;
  const maxIter = Math.max(128, MAP_NODES.length * 4);

  while (frontier.size > 0 && guard++ < maxIter) {
    let current = '';
    let bestD = Infinity;
    for (const id of frontier) {
      const d = distKm.get(id) ?? Infinity;
      if (d < bestD) {
        bestD = d;
        current = id;
      }
    }
    if (!current) break;
    frontier.delete(current);
    if (visited.has(current)) continue;
    visited.add(current);

    if (current === toId) {
      const nodeIds: string[] = [current];
      const edgeIds: string[] = [];
      let totalWorldM = 0;
      let cursor = current;
      const seenNodes = new Set<string>([current]);
      while (cameFrom.has(cursor)) {
        const step = cameFrom.get(cursor)!;
        if (seenNodes.has(step.prevId)) break; // safety guard against cycles
        seenNodes.add(step.prevId);
        edgeIds.unshift(step.edge.id);
        nodeIds.unshift(step.prevId);
        totalWorldM += step.worldLen;
        cursor = step.prevId;
      }
      const upazilaSequenceBn: string[] = [];
      const upazilaSequenceEn: string[] = [];
      for (const nid of nodeIds) {
        const node = NODE_MAP[nid];
        if (!node) continue;
        pushUniqueSequential(upazilaSequenceBn, node.upazilaBn);
        pushUniqueSequential(upazilaSequenceEn, node.upazilaEn);
      }
      return {
        reachable: true,
        isClosedLoop: false,
        nodeIds,
        edgeIds,
        totalDistanceKm: Number(worldUnitsToGeographicKm(totalWorldM).toFixed(3)),
        totalWorldM: Number(totalWorldM.toFixed(1)),
        upazilaSequenceBn,
        upazilaSequenceEn,
        upazilaLabelBn: upazilaSequenceBn.join(' → '),
        upazilaLabelEn: upazilaSequenceEn.join(' → '),
      };
    }

    const neighbors = ADJACENCY[current] ?? [];
    for (const nb of neighbors) {
      if (visited.has(nb.neighborId)) continue;
      const wKm = getEdgeDistanceKm(nb.edge);
      if (!Number.isFinite(wKm) || wKm <= 0) continue;
      const candKm = bestD + wKm;
      if (candKm < (distKm.get(nb.neighborId) ?? Infinity)) {
        distKm.set(nb.neighborId, candKm);
        cameFrom.set(nb.neighborId, {
          prevId: current,
          edge: nb.edge,
          worldLen: getEdgeLength(nb.edge),
        });
        frontier.add(nb.neighborId);
      }
    }
  }

  return EMPTY_ROUTE;
}

const EDGE_BY_ID: Record<string, MapEdge> = Object.fromEntries(
  MAP_EDGES.map((e) => [e.id, e])
);

function findEdgeBetween(aId: string, bId: string): MapEdge | undefined {
  const nbs = ADJACENCY[aId];
  if (!nbs) return undefined;
  for (const nb of nbs) {
    if (nb.neighborId === bId) return nb.edge;
  }
  return undefined;
}

/**
 * Computes true road-weighted remaining distance (km & world m), next turn distance,
 * active segment index, and lateral off-route distance from player position.
 */
export function computeRouteProgress(
  x: number,
  z: number,
  routeNodeIds: string[],
  routeEdgeIds?: string[]
): RouteProgress {
  if (routeNodeIds.length === 0) {
    return {
      remainingKm: 0,
      remainingWorldM: 0,
      nextNodeId: null,
      nextTurnDistanceKm: 0,
      currentEdgeIdx: -1,
      offRouteDistanceM: 0,
    };
  }
  if (routeNodeIds.length === 1) {
    const n = NODE_MAP[routeNodeIds[0]];
    const dM = n ? Math.hypot(n.x - x, n.z - z) : 0;
    const dKm = Number(worldUnitsToGeographicKm(dM).toFixed(3));
    return {
      remainingKm: dKm,
      remainingWorldM: dM,
      nextNodeId: routeNodeIds[0],
      nextTurnDistanceKm: dKm,
      currentEdgeIdx: 0,
      offRouteDistanceM: dM,
    };
  }

  let bestSeg = 0;
  let bestT = 0;
  let bestDist = Infinity;

  for (let i = 0; i < routeNodeIds.length - 1; i++) {
    const a = NODE_MAP[routeNodeIds[i]];
    const b = NODE_MAP[routeNodeIds[i + 1]];
    if (!a || !b) continue;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const lenSq = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / lenSq));
    const d = Math.hypot(x - (a.x + t * dx), z - (a.z + t * dz));
    if (d < bestDist) {
      bestDist = d;
      bestSeg = i;
      bestT = t;
    }
  }

  const segA = NODE_MAP[routeNodeIds[bestSeg]];
  const segB = NODE_MAP[routeNodeIds[bestSeg + 1]];
  if (!segA || !segB) {
    return {
      remainingKm: 0,
      remainingWorldM: 0,
      nextNodeId: null,
      nextTurnDistanceKm: 0,
      currentEdgeIdx: -1,
      offRouteDistanceM: Infinity,
    };
  }

  const segEdge =
    (routeEdgeIds?.[bestSeg] ? EDGE_BY_ID[routeEdgeIds[bestSeg]] : undefined) ??
    findEdgeBetween(segA.id, segB.id);
  const segWorldLen = Math.hypot(segB.x - segA.x, segB.z - segA.z);
  const segKm = segEdge ? getEdgeDistanceKm(segEdge) : worldUnitsToGeographicKm(segWorldLen);

  const nextTurnWorldM = segWorldLen * (1 - bestT);
  const nextTurnKm = segKm * (1 - bestT);
  let remainingWorldM = nextTurnWorldM;
  let remainingKm = nextTurnKm;

  for (let i = bestSeg + 1; i < routeNodeIds.length - 1; i++) {
    const a = NODE_MAP[routeNodeIds[i]];
    const b = NODE_MAP[routeNodeIds[i + 1]];
    if (!a || !b) continue;
    const edge =
      (routeEdgeIds?.[i] ? EDGE_BY_ID[routeEdgeIds[i]] : undefined) ??
      findEdgeBetween(a.id, b.id);
    const eLen = Math.hypot(b.x - a.x, b.z - a.z);
    remainingWorldM += eLen;
    remainingKm += edge ? getEdgeDistanceKm(edge) : worldUnitsToGeographicKm(eLen);
  }

  return {
    remainingKm: Math.max(0, Number(remainingKm.toFixed(3))),
    remainingWorldM: Math.max(0, remainingWorldM),
    nextNodeId: routeNodeIds[bestSeg + 1],
    nextTurnDistanceKm: Math.max(0, Number(nextTurnKm.toFixed(3))),
    currentEdgeIdx: bestSeg,
    offRouteDistanceM: bestDist,
  };
}

/**
 * Returns a safe road-aligned spawn pose `{ x, z, heading }` for any node/union ID,
 * shifted into the left-hand Bangladeshi driving lane along its first connected road edge.
 */
export function getSpawnPoseForNode(nodeId: string): {
  x: number;
  z: number;
  heading: number;
  node: MapNode;
} {
  const node = NODE_MAP[nodeId] ?? NODE_MAP.manikganj_sadar;
  const nbs = ADJACENCY[node.id] ?? [];
  if (nbs.length === 0) {
    return { x: node.x, z: node.z, heading: Math.PI / 2, node };
  }
  const first = nbs[0];
  const target = NODE_MAP[first.neighborId];
  if (!target) {
    return { x: node.x, z: node.z, heading: Math.PI / 2, node };
  }
  const dx = target.x - node.x;
  const dz = target.z - node.z;
  const len = Math.hypot(dx, dz) || 1;
  const fwdX = dx / len;
  const fwdZ = dz / len;
  // Left-hand traffic offset
  const leftX = fwdZ;
  const leftZ = -fwdX;
  const along = Math.min(18, len * 0.22);
  const laneOff = Math.max(2.2, first.edge.width * 0.2);
  return {
    x: node.x + fwdX * along + leftX * laneOff,
    z: node.z + fwdZ * along + leftZ * laneOff,
    heading: Math.atan2(fwdX, fwdZ),
    node,
  };
}
