import assert from 'node:assert/strict';
import {
  getEdgeDistanceKm,
  MAP_EDGES,
  MAP_NODES,
  NODE_MAP,
} from '../src/data/manikganjMap';
import {
  findWeightedShortestPath,
  getSpawnPoseForNode,
} from '../src/data/pathfinder';
import {
  classifyJobTier,
  generateJobBoard,
} from '../src/data/jobGenerator';
import {
  GAME_DISTANCE_SCALE,
  MANIKGANJ_65_UNIONS,
  scaleDistanceKm,
  UPAZILA_LIST,
} from '../src/data/unionsGraph';

const EXPECTED_COUNTS: Record<string, number> = {
  manikganj_sadar: 10,
  singair: 11,
  saturia: 9,
  harirampur: 13,
  shibalaya: 7,
  ghior: 7,
  daulatpur: 8,
};

// 1. Check total 65 unions & unique IDs
assert.equal(MANIKGANJ_65_UNIONS.length, 65, `Expected 65 unions, got ${MANIKGANJ_65_UNIONS.length}`);
const uniqueIds = new Set(MANIKGANJ_65_UNIONS.map((u) => u.id));
assert.equal(uniqueIds.size, 65, 'Duplicate union IDs detected');
const uniqueNamesBn = new Set(MANIKGANJ_65_UNIONS.map((u) => u.nameBn));
assert.equal(uniqueNamesBn.size, 65, 'Duplicate Bengali union names detected');

// 2. Verify বায়রা (Singair) and বয়রা (Harirampur) remain distinct
const bayraSingair = MANIKGANJ_65_UNIONS.find((u) => u.nameBn === 'বায়রা');
const boyraHarirampur = MANIKGANJ_65_UNIONS.find((u) => u.nameBn === 'বয়রা');
assert.ok(bayraSingair && bayraSingair.upazila === 'singair', 'বায়রা missing or not in Singair');
assert.ok(boyraHarirampur && boyraHarirampur.upazila === 'harirampur', 'বয়রা missing or not in Harirampur');
assert.notEqual(bayraSingair.id, boyraHarirampur.id, 'বায়রা and বয়রা must not be merged');

// 3. Verify per-upazila union counts
const counts: Record<string, number> = {};
for (const u of MANIKGANJ_65_UNIONS) {
  counts[u.upazila] = (counts[u.upazila] ?? 0) + 1;
}
for (const up of UPAZILA_LIST) {
  const actual = counts[up.id] ?? 0;
  assert.equal(
    actual,
    EXPECTED_COUNTS[up.id],
    `Upazila ${up.id}: expected ${EXPECTED_COUNTS[up.id]}, got ${actual}`
  );
  assert.equal(actual, up.expectedCount, `Upazila metadata mismatch for ${up.id}`);
}

// 4. Verify all edges have valid endpoints & positive finite distanceKm
const edgeMap = new Map(MAP_EDGES.map((e) => [e.id, e]));
for (const e of MAP_EDGES) {
  assert.ok(NODE_MAP[e.from], `Edge ${e.id} missing from node ${e.from}`);
  assert.ok(NODE_MAP[e.to], `Edge ${e.id} missing to node ${e.to}`);
  const km = getEdgeDistanceKm(e);
  assert.ok(Number.isFinite(km) && km > 0, `Edge ${e.id} invalid distanceKm: ${km}`);
}

// 5. Verify full reachability from manikganj_sadar (all nodes & all 65 unions)
let unreachableNodes: string[] = [];
for (const n of MAP_NODES) {
  const r = findWeightedShortestPath('manikganj_sadar', n.id);
  if (!r.reachable) unreachableNodes.push(n.id);
}
assert.equal(
  unreachableNodes.length,
  0,
  `Unreachable nodes from manikganj_sadar: ${unreachableNodes.join(', ')}`
);

for (const u of MANIKGANJ_65_UNIONS) {
  const nodeId = u.reuseNodeId ?? u.id;
  assert.ok(NODE_MAP[nodeId], `Union ${u.nameBn} mapped node ${nodeId} missing in NODE_MAP`);
  const pose = getSpawnPoseForNode(nodeId);
  assert.ok(
    Number.isFinite(pose.x) && Number.isFinite(pose.z) && Number.isFinite(pose.heading),
    `Invalid spawn pose for ${nodeId}`
  );
}

// 6. Pathfinder edge-case & exact-weight tests
const same = findWeightedShortestPath('manikganj_sadar', 'manikganj_sadar');
assert.equal(same.reachable, true);
assert.equal(same.totalDistanceKm, 0);
assert.equal(same.edgeIds.length, 0);

const bad = findWeightedShortestPath('manikganj_sadar', 'does_not_exist');
assert.equal(bad.reachable, false);
assert.equal(bad.nodeIds.length, 0);

const cross = findWeightedShortestPath('u_dhalla', 'u_charkatari');
assert.equal(cross.reachable, true);
assert.equal(new Set(cross.nodeIds).size, cross.nodeIds.length, 'Route contains a cycle');
const summedKm = cross.edgeIds.reduce((acc, eid) => acc + getEdgeDistanceKm(edgeMap.get(eid)!), 0);
assert.ok(
  Math.abs(cross.totalDistanceKm - summedKm) < 0.05,
  `Route km mismatch: route=${cross.totalDistanceKm}, sum=${summedKm}`
);
assert.ok(cross.upazilaSequenceBn.length >= 3, 'Cross-district route should traverse multiple upazilas');

// 7. Job generator & scale tests
const boardPlayable = generateJobBoard('u_jagir', [], 42, 16, 'playable');
const boardRealistic = generateJobBoard('u_jagir', [], 42, 16, 'realistic');
assert.ok(boardPlayable.length >= 12, `Expected >=12 jobs, got ${boardPlayable.length}`);
const tiers = new Set(boardPlayable.map((j) => j.tier));
assert.ok(tiers.has('local'), 'Job board missing local tier');
assert.ok(tiers.has('regional'), 'Job board missing regional tier');
assert.ok(tiers.has('long_haul'), 'Job board missing long_haul tier');

for (const job of boardPlayable) {
  const r = findWeightedShortestPath(job.fromNodeId, job.toNodeId);
  assert.equal(r.reachable, true, `Job route unreachable: ${job.fromNodeId} -> ${job.toNodeId}`);
  assert.ok(
    Math.abs((job.distanceKm ?? 0) - r.totalDistanceKm) < 0.05,
    `Job distanceKm does not match road graph for ${job.id}`
  );
  assert.ok(job.upazilaRouteBn && job.upazilaRouteEn, `Job ${job.id} missing upazila route label`);
}

assert.equal(classifyJobTier(8, 'singair', 'singair'), 'local');
assert.equal(classifyJobTier(19, 'singair', 'ghior'), 'regional');
assert.equal(classifyJobTier(34, 'singair', 'daulatpur'), 'long_haul');
assert.ok(Math.abs(scaleDistanceKm(10, 'playable') - 10 * GAME_DISTANCE_SCALE.playable) < 1e-6);
assert.ok(Math.abs(scaleDistanceKm(10, 'realistic') - 10) < 1e-6);
assert.equal(
  boardRealistic[0].estimatedTimeSec,
  boardPlayable[0].estimatedTimeSec,
  'Single-source GAME_SCALE_RATIO (0.4) must yield consistent ETA regardless of legacy distanceScale param'
);

console.log('VALIDATION PASSED');
console.log(JSON.stringify({
  totalMapNodes: MAP_NODES.length,
  totalMapEdges: MAP_EDGES.length,
  totalUnions: MANIKGANJ_65_UNIONS.length,
  countsByUpazila: counts,
  sampleCrossRoute: {
    from: 'u_dhalla',
    to: 'u_charkatari',
    distanceKm: Number(cross.totalDistanceKm.toFixed(2)),
    upazilaLabelBn: cross.upazilaLabelBn,
    upazilaLabelEn: cross.upazilaLabelEn,
    hops: cross.edgeIds.length,
  },
  sampleJobTiers: [...tiers],
  sampleBoardCount: boardPlayable.length,
}, null, 2));
