import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_TRUCK_AVG_KMH,
  DOCKING_TOLERANCE_UNITS,
  estimateTravelTimeSec,
  GAME_SCALE_RATIO,
  geographicKmToWorldUnits,
  MAX_DOCKING_SPEED_KMH,
  MAX_DOCKING_SPEED_MS,
  parseAndProjectOsmGeoJson,
  SCALED_UNITS_PER_KM,
  speedKmhToUnitsPerSec,
  UNITS_PER_KM,
  worldUnitsToGeographicKm,
} from '../src/data/geoScale';
import {
  ADJACENCY,
  distanceToNearestRoad,
  getEdgeDistanceKm,
  getRiverDistanceAt,
  isOnAnyBridge,
  MAP_EDGES,
  MAP_NODES,
  MAP_WORLD_BOUNDS,
  NODE_MAP,
} from '../src/data/manikganjMap';
import {
  computeRouteProgress,
  findWeightedShortestPath,
  getSpawnPoseForNode,
} from '../src/data/pathfinder';
import { MANIKGANJ_65_UNIONS } from '../src/data/unionsGraph';
import {
  distanceToFacilityDock,
  isInsideFacilityYard,
  LOGISTICS_FACILITIES,
} from '../src/data/facilities';
import {
  doesMissionRequireCover,
  isTruckCompatibleWithMission,
  selectBestTruckForCargo,
} from '../src/data/cargoConfig';
import { generateJobBoard } from '../src/data/jobs';
import { VEHICLES } from '../src/data/vehicles';
import { generateJunctionRoadSigns } from '../src/game/roadSignSystem';

// ---------------------------------------------------------------------------
// 1. Scale & Speed Single Source of Truth (Tests 1-3)
// ---------------------------------------------------------------------------
assert.equal(UNITS_PER_KM, 1000);
assert.equal(GAME_SCALE_RATIO, 0.4);
assert.equal(SCALED_UNITS_PER_KM, 400);
assert.equal(DEFAULT_TRUCK_AVG_KMH, 45);
assert.equal(MAX_DOCKING_SPEED_KMH, 5);
assert.ok(Math.abs(MAX_DOCKING_SPEED_MS - 5 / 3.6) < 1e-9);
assert.equal(DOCKING_TOLERANCE_UNITS, 25);

assert.equal(geographicKmToWorldUnits(5), 2000);
assert.equal(geographicKmToWorldUnits(10), 4000);
assert.ok(Math.abs(worldUnitsToGeographicKm(2000) - 5) < 1e-9);
assert.ok(Math.abs(worldUnitsToGeographicKm(4000) - 10) < 1e-9);
assert.equal(speedKmhToUnitsPerSec(45), 12.5);
assert.ok(Math.abs(estimateTravelTimeSec(5, 45) - 160) < 1e-6);
assert.ok(Math.abs(estimateTravelTimeSec(10, 45) - 320) < 1e-6);

// ---------------------------------------------------------------------------
// 2. Real OSM GeoJSON Validation & Projection (Tests 4-6)
// ---------------------------------------------------------------------------
const geojsonPath = path.resolve('public/assets/aistudio/manikganj_118d712b.json');
assert.ok(fs.existsSync(geojsonPath), `Missing GeoJSON at ${geojsonPath}`);
const rawGeoJson = JSON.parse(fs.readFileSync(geojsonPath, 'utf8'));
const osm = parseAndProjectOsmGeoJson(rawGeoJson, 'manikganj_118d712b.json');

assert.equal(osm.ways.length, 987, `Expected 987 OSM ways, got ${osm.ways.length}`);
assert.equal(osm.skippedFeatures, 0, `Unexpected skipped features: ${osm.skippedFeatures}`);
assert.equal(osm.hasBuildings, false);
assert.equal(osm.hasWaterways, false);
assert.equal(osm.hasAdminPolygons, false);
assert.equal(osm.hasLogisticsFacilities, false);

for (const w of osm.ways) {
  assert.ok(w.dataSource === 'osm');
  assert.ok(Number.isFinite(w.geographicLengthKm) && w.geographicLengthKm > 0);
  assert.ok(Number.isFinite(w.scaledLengthUnits) && w.scaledLengthUnits > 0);
  assert.ok(
    Math.abs(w.scaledLengthUnits - w.geographicLengthKm * 400) < 1e-3,
    `OSM way ${w.osmId} double-scaling detected: scaled=${w.scaledLengthUnits}, geo=${w.geographicLengthKm}`
  );
  for (const pt of w.worldPoints) {
    assert.ok(Number.isFinite(pt.x) && Number.isFinite(pt.z), `NaN coord in OSM way ${w.osmId}`);
  }
}

// ---------------------------------------------------------------------------
// 3. Connected Graph, 65 Unions & Dijkstra Routing (Tests 7-10)
// ---------------------------------------------------------------------------
assert.equal(MANIKGANJ_65_UNIONS.length, 65);
const bayra = MANIKGANJ_65_UNIONS.find((u) => u.nameBn === 'বায়রা');
const boyra = MANIKGANJ_65_UNIONS.find((u) => u.nameBn === 'বয়রা');
assert.ok(bayra && boyra && bayra.id !== boyra.id);

for (const e of MAP_EDGES) {
  assert.ok(NODE_MAP[e.from], `Missing from node ${e.from} for edge ${e.id}`);
  assert.ok(NODE_MAP[e.to], `Missing to node ${e.to} for edge ${e.id}`);
  assert.ok(
    e.dataSource === 'osm' || e.dataSource === 'generated_connector',
    `Edge ${e.id} missing valid dataSource tag: ${String(e.dataSource)}`
  );
  const km = getEdgeDistanceKm(e);
  const expectedUnits = km * SCALED_UNITS_PER_KM;
  assert.ok(Number.isFinite(km) && km > 0, `Edge ${e.id} invalid km: ${km}`);
  assert.ok(
    Number.isFinite(e.scaledLengthUnits) && e.scaledLengthUnits! > 0,
    `Edge ${e.id} invalid scaledLengthUnits: ${e.scaledLengthUnits}`
  );
  assert.ok(
    Math.abs(e.scaledLengthUnits! - expectedUnits) < 1.0,
    `Edge ${e.id} scaled/geo mismatch: scaled=${e.scaledLengthUnits}, expected=${expectedUnits}`
  );
}

for (const n of MAP_NODES) {
  assert.ok(
    n.x >= MAP_WORLD_BOUNDS.minX &&
      n.x <= MAP_WORLD_BOUNDS.maxX &&
      n.z >= MAP_WORLD_BOUNDS.minZ &&
      n.z <= MAP_WORLD_BOUNDS.maxZ,
    `Node ${n.id} outside MAP_WORLD_BOUNDS`
  );
  const route = findWeightedShortestPath('manikganj_sadar', n.id);
  assert.equal(route.reachable, true, `Unreachable node ${n.id}`);
  assert.equal(route.isClosedLoop, false, `Route to ${n.id} must not be closed loop`);
  assert.equal(new Set(route.nodeIds).size, route.nodeIds.length, `Cycle in route to ${n.id}`);
  const pose = getSpawnPoseForNode(n.id);
  assert.ok(Number.isFinite(pose.x) && Number.isFinite(pose.z) && Number.isFinite(pose.heading));
}

const unreachable = findWeightedShortestPath('manikganj_sadar', 'nonexistent_node');
assert.equal(unreachable.reachable, false);
assert.equal(unreachable.isClosedLoop, false);
assert.ok(typeof unreachable.error === 'string' && unreachable.error.length > 0);

// Test monotonic route progress helper consistency
const sampleRoute = findWeightedShortestPath('manikganj_sadar', 'singair');
assert.equal(sampleRoute.reachable, true);
const midNodeA = NODE_MAP[sampleRoute.nodeIds[0]];
const midNodeB = NODE_MAP[sampleRoute.nodeIds[1]];
const midPt = { x: (midNodeA.x + midNodeB.x) * 0.5, z: (midNodeA.z + midNodeB.z) * 0.5 };
const prog = computeRouteProgress(midPt.x, midPt.z, sampleRoute.nodeIds, sampleRoute.edgeIds);
assert.ok(prog.remainingKm > 0 && prog.remainingKm < sampleRoute.totalDistanceKm);
assert.ok(prog.remainingWorldM > 0 && prog.remainingWorldM < sampleRoute.totalWorldM);
assert.ok(prog.offRouteDistanceM < 1e-2);

// ---------------------------------------------------------------------------
// 4. Logistics Facilities Off Public Asphalt & Bounded Docking (Tests 11-12)
// ---------------------------------------------------------------------------
const nonBridgeNodes = MAP_NODES.filter((n) => n.type !== 'bridge');
assert.equal(
  LOGISTICS_FACILITIES.length,
  nonBridgeNodes.length,
  `Expected ${nonBridgeNodes.length} facilities, got ${LOGISTICS_FACILITIES.length}`
);

const facilityRoadViolations: Array<{ id: string; dist: number; required: number }> = [];
const facilityBridgeViolations: string[] = [];
const facilityRiverViolations: Array<{ id: string; riverDist: number }> = [];
for (const fac of LOGISTICS_FACILITIES) {
  assert.equal(fac.isGameplayFacility, true);
  assert.ok(fac.dockRadius > 0 && fac.dockRadius <= DOCKING_TOLERANCE_UNITS, `dockRadius too large: ${fac.id} ${fac.dockRadius}`);
  assert.equal(isInsideFacilityYard(fac.bayX, fac.bayZ, fac), true, `Bay outside yard for ${fac.id}`);
  assert.equal(distanceToFacilityDock(fac.bayX, fac.bayZ, fac), 0);

  const rd = distanceToNearestRoad(fac.x, fac.z);
  const minCenterClearance = rd.edge.width * 0.5 + 8;
  if (rd.distance < minCenterClearance) {
    facilityRoadViolations.push({ id: fac.id, dist: Number(rd.distance.toFixed(1)), required: Number(minCenterClearance.toFixed(1)) });
  }
  if (isOnAnyBridge(fac.x, fac.z)) {
    facilityBridgeViolations.push(fac.id);
  }
  const rDist = getRiverDistanceAt(fac.x, fac.z);
  if (rDist < 18) {
    facilityRiverViolations.push({ id: fac.id, riverDist: Number(rDist.toFixed(1)) });
  }
}

// ---------------------------------------------------------------------------
// 5. Job Board Integrity & Refresh Safety (Tests 13-15)
// ---------------------------------------------------------------------------
const boardA = generateJobBoard('manikganj_sadar', [], 101, 16);
const boardB = generateJobBoard('manikganj_sadar', boardA.map((j) => `${j.templateId}:${j.fromNodeId}:${j.toNodeId}`), 102, 16);
assert.ok(boardA.length >= 12, `Expected >= 12 jobs in boardA, got ${boardA.length}`);
assert.ok(boardB.length >= 12, `Expected >= 12 jobs in boardB, got ${boardB.length}`);
assert.notEqual(
  boardA.map((j) => j.id).join(','),
  boardB.map((j) => j.id).join(','),
  'Refresh seed should produce distinct job IDs'
);

const tiersA = new Set(boardA.map((j) => j.tier));
assert.ok(tiersA.has('local') && tiersA.has('regional') && tiersA.has('long_haul'));

for (const job of boardA) {
  assert.ok(job.pickupFacilityId && job.deliveryFacilityId, `Job ${job.id} missing facility IDs`);
  assert.ok(Number.isFinite(job.distanceKm) && job.distanceKm! > 0);
  assert.ok(Number.isFinite(job.scaledDistanceUnits) && job.scaledDistanceUnits! > 0);
  assert.ok(
    Math.abs(job.scaledDistanceUnits! - job.distanceKm! * SCALED_UNITS_PER_KM) < 1.5,
    `Job ${job.id} scaledDistanceUnits mismatch`
  );
  const avgKmh = job.difficulty === 'express' ? 50 : DEFAULT_TRUCK_AVG_KMH;
  const expectedTime = Math.round(estimateTravelTimeSec(job.distanceKm!, avgKmh, 25));
  assert.equal(job.estimatedTimeSec, expectedTime, `Job ${job.id} ETA mismatch`);
}

// ---------------------------------------------------------------------------
// 6. Deterministic Road-Graph Directional Signs (Tests 16-18)
// ---------------------------------------------------------------------------
const signs = generateJunctionRoadSigns(48);
assert.ok(signs.length > 0, 'Expected at least 1 generated junction road sign');

const signViolations: string[] = [];
const bfsReachableFrom = (start: string, exclude: string): Set<string> => {
  const seen = new Set<string>([exclude, start]);
  const q = [start];
  while (q.length > 0) {
    const cur = q.shift()!;
    for (const nb of ADJACENCY[cur] ?? []) {
      if (!seen.has(nb.neighborId)) {
        seen.add(nb.neighborId);
        q.push(nb.neighborId);
      }
    }
  }
  seen.delete(exclude);
  seen.delete(start);
  return seen;
};

for (const s of signs) {
  assert.ok(s.lines.length >= 1 && s.lines.length <= 3, `Sign ${s.id} invalid line count`);
  const rd = distanceToNearestRoad(s.x, s.z);
  if (rd.distance < rd.edge.width * 0.5 + 1.5) {
    signViolations.push(`${s.id}: too close to road (${rd.distance.toFixed(1)} < ${(rd.edge.width * 0.5 + 1.5).toFixed(1)})`);
  }
  if (isOnAnyBridge(s.x, s.z)) {
    signViolations.push(`${s.id}: on bridge`);
  }
  if (getRiverDistanceAt(s.x, s.z) < 10) {
    signViolations.push(`${s.id}: in/near river`);
  }
  const appEdge = MAP_EDGES.find((e) => e.id === s.approachEdgeId);
  assert.ok(appEdge, `Sign ${s.id} missing approachEdge`);
  const fromId = appEdge.from === s.junctionNodeId ? appEdge.to : appEdge.from;
  const reachable = bfsReachableFrom(s.junctionNodeId, fromId);
  for (const line of s.lines) {
    assert.ok(line.arrow === '↑' || line.arrow === '←' || line.arrow === '→');
    assert.notEqual(line.targetNodeId, s.junctionNodeId, `Sign ${s.id} points to itself`);
    assert.ok(
      reachable.has(line.targetNodeId),
      `Sign ${s.id} points to unreachable target ${line.targetNodeId}`
    );
  }
}

// ---------------------------------------------------------------------------
// 7. Realistic Commercial Truck Physics (>100 km/h Verified!) & Cargo Rules
// ---------------------------------------------------------------------------
const simGearTorque: Record<number, number> = { 0: 1.42, 1: 1.18, 2: 0.98, 3: 0.86, 4: 0.78 };
const simGearCaps = [38, 68, 102, 130, 160];
const speedResults: Array<{ id: string; maxSpeedKmh: number; simTopKmh: number; secTo100: number }> = [];

for (const v of VEHICLES) {
  assert.ok(v.maxSpeedKmh > 100, `Expected maxSpeedKmh > 100 for ${v.id}, got ${v.maxSpeedKmh}`);
  assert.ok(v.acceleration >= 1.2 && v.acceleration <= 2.4, `Unrealistic accel for ${v.id}: ${v.acceleration}`);
  assert.ok(v.braking >= 4.0 && v.braking <= 7.0, `Unrealistic braking for ${v.id}: ${v.braking}`);
  assert.ok((v.massKg ?? 0) >= 4000, `Missing/low massKg for ${v.id}: ${String(v.massKg)}`);
  assert.ok((v.engineBraking ?? 0) > 0, `Missing engineBraking for ${v.id}`);
  assert.ok((v.dragCoeff ?? 0) > 0, `Missing dragCoeff for ${v.id}`);
  assert.ok(v.cameraOffsets?.cabinEye && v.cameraOffsets?.closeCabinEye, `Missing cameraOffsets for ${v.id}`);

  // Simulate flat-road full-throttle run for 50s at 60Hz (same physics formula as engine.ts!)
  const dt = 1 / 60;
  let speedMs = 0;
  let secTo100 = -1;
  const ratios = v.gearRatios ?? [0.22, 0.41, 0.63, 0.84, 1.0];
  const dragC = v.dragCoeff ?? 0.00054;
  for (let step = 0; step < 50 * 60; step++) {
    const kmh = speedMs * 3.6;
    const gearIdx =
      kmh < v.maxSpeedKmh * ratios[0] * 0.92
        ? 0
        : kmh < v.maxSpeedKmh * ratios[1] * 0.94
        ? 1
        : kmh < v.maxSpeedKmh * ratios[2] * 0.95
        ? 2
        : kmh < v.maxSpeedKmh * ratios[3] * 0.96
        ? 3
        : 4;
    const gearCapMs = Math.min(simGearCaps[gearIdx], v.maxSpeedKmh * Math.min(1.0, ratios[gearIdx] * 1.08)) / 3.6;
    const dragNow = 0.16 + speedMs * speedMs * dragC;
    const effAccel = v.acceleration * simGearTorque[gearIdx] - dragNow;
    if (speedMs < gearCapMs) {
      speedMs = Math.min(gearCapMs, Math.max(0, speedMs + effAccel * dt));
    }
    speedMs = Math.min(v.maxSpeedKmh / 3.6, speedMs);
    if (secTo100 < 0 && speedMs * 3.6 >= 100) {
      secTo100 = Number(((step + 1) * dt).toFixed(2));
    }
  }
  const simTopKmh = Number((speedMs * 3.6).toFixed(1));
  assert.ok(simTopKmh > 100, `Physics stalled below 100 km/h for ${v.id}: reached ${simTopKmh} km/h`);
  assert.ok(secTo100 > 8 && secTo100 < 45, `Unrealistic 0-100 time for ${v.id}: ${secTo100}s`);
  speedResults.push({ id: v.id, maxSpeedKmh: v.maxSpeedKmh, simTopKmh, secTo100 });
}

const sampleVisibleCats = ['agriculture', 'market', 'timber', 'fuel', 'machinery', 'backhaul'] as const;
for (const cat of sampleVisibleCats) {
  const m = {
    ...boardA[0],
    id: `test_${cat}`,
    templateId: `test_${cat}`,
    cargoEn: cat,
    category: cat,
    cargoWeightTon: 4,
    requiredTruckType: undefined,
  };
  assert.equal(doesMissionRequireCover(m), false, `Expected visible/uncovered cargo for ${cat}`);
  const sel = selectBestTruckForCargo(m, 'manikganj_express', ['manikganj_express']);
  assert.ok(sel.vehicle && isTruckCompatibleWithMission(sel.vehicle, m).ok, `Failed auto-select for ${cat}`);
}

const sampleCoveredCats = ['cold_chain', 'medical', 'textile', 'household', 'courier'] as const;
for (const cat of sampleCoveredCats) {
  const m = {
    ...boardA[0],
    id: `test_${cat}`,
    templateId: `test_${cat}`,
    cargoEn: cat,
    category: cat,
    cargoWeightTon: 4,
    requiredTruckType: undefined,
  };
  assert.equal(doesMissionRequireCover(m), true, `Expected covered cargo for ${cat}`);
  const sel = selectBestTruckForCargo(m, 'manikganj_express', ['manikganj_express']);
  assert.ok(
    sel.vehicle && sel.vehicle.type !== 'open_bed' && sel.vehicle.type !== 'flatbed',
    `Expected covered/box truck for ${cat}, got ${sel.vehicle?.type}`
  );
}

const cementJob = {
  ...boardA[0],
  id: 'test_cement',
  templateId: 'cement_bags',
  cargoEn: 'Cement Bags',
  category: 'construction' as const,
  cargoWeightTon: 8,
  requiredTruckType: undefined,
};
assert.equal(doesMissionRequireCover(cementJob), true, 'Cement bags must require tarpaulin cover');

const brickJob = {
  ...boardA[0],
  id: 'test_bricks',
  templateId: 'bricks',
  cargoEn: 'Bricks',
  category: 'construction' as const,
  cargoWeightTon: 6,
  requiredTruckType: undefined,
};
assert.equal(doesMissionRequireCover(brickJob), false, 'Bricks must remain uncovered/visible');

console.log('UPGRADE VALIDATION SUMMARY');
console.log(
  JSON.stringify(
    {
      scale: {
        UNITS_PER_KM,
        GAME_SCALE_RATIO,
        SCALED_UNITS_PER_KM,
        fiveKmUnits: geographicKmToWorldUnits(5),
        fiveKmSecAt45: estimateTravelTimeSec(5, 45),
        tenKmUnits: geographicKmToWorldUnits(10),
        tenKmSecAt45: estimateTravelTimeSec(10, 45),
      },
      osm: {
        ways: osm.ways.length,
        nodes: osm.nodes.length,
        edges: osm.edges.length,
        totalGeographicKm: osm.totalGeographicKm,
        totalScaledUnits: osm.totalScaledUnits,
        componentCount: osm.componentCount,
        largestComponentNodes: osm.largestComponentNodes,
        stats: osm.stats,
      },
      graph: {
        nodes: MAP_NODES.length,
        edges: MAP_EDGES.length,
        osmTaggedEdges: MAP_EDGES.filter((e) => e.dataSource === 'osm').length,
        connectorEdges: MAP_EDGES.filter((e) => e.dataSource === 'generated_connector').length,
        boundsWorld: MAP_WORLD_BOUNDS,
      },
      facilities: {
        total: LOGISTICS_FACILITIES.length,
        roadViolations: facilityRoadViolations,
        bridgeViolations: facilityBridgeViolations,
        riverViolations: facilityRiverViolations,
      },
      jobs: {
        boardACount: boardA.length,
        tiersA: [...tiersA],
        sampleJob: {
          id: boardA[0].id,
          from: boardA[0].fromNodeId,
          to: boardA[0].toNodeId,
          geoKm: boardA[0].distanceKm,
          scaledUnits: boardA[0].scaledDistanceUnits,
          etaSec: boardA[0].estimatedTimeSec,
          pickupFacility: boardA[0].pickupFacilityId,
          deliveryFacility: boardA[0].deliveryFacilityId,
        },
      },
      signs: {
        total: signs.length,
        violations: signViolations,
      },
      vehiclesAndCargo: {
        vehicleCount: VEHICLES.length,
        accelRange: [
          Math.min(...VEHICLES.map((v) => v.acceleration)),
          Math.max(...VEHICLES.map((v) => v.acceleration)),
        ],
        brakeRange: [
          Math.min(...VEHICLES.map((v) => v.braking)),
          Math.max(...VEHICLES.map((v) => v.braking)),
        ],
        cargoRulesChecked: sampleVisibleCats.length + sampleCoveredCats.length + 2,
        speedResults,
      },
    },
    null,
    2
  )
);

if (
  facilityRoadViolations.length > 0 ||
  facilityBridgeViolations.length > 0 ||
  facilityRiverViolations.length > 0 ||
  signViolations.length > 0
) {
  process.exitCode = 1;
}
