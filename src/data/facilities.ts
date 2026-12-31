import { DOCKING_TOLERANCE_UNITS } from './geoScale';
import {
  ADJACENCY,
  distanceToNearestRoad,
  findSafeRoadsideSpot,
  getRiverDistanceAt,
  isOnAnyBridge,
  MAP_NODES,
} from './manikganjMap';
import { CargoCategory } from '../types/game';

/**
 * Dedicated Logistics Pickup & Delivery Facilities (Gameplay-Only Assets).
 *
 * NOTE ON DATA SOURCE:
 * The attached OSM GeoJSON (`manikganj_118d712b.json`) contains ONLY road LineStrings —
 * zero building polygons, depot footprints, or logistics facilities. Every facility
 * defined here is a clearly labeled gameplay-only depot/warehouse attached OFF road
 * edges (never on public asphalt, roundabouts, bridges, or rivers) with:
 *   - Bounded perimeter dimensions (fence/wall)
 *   - Entrance gate coordinate + internal driveway axis
 *   - Dedicated loading/unloading bay & turning apron
 *   - Verified docking radius (target ~25 world units, fitted inside yard)
 */

export type FacilityKind =
  | 'truck_depot'
  | 'freight_warehouse'
  | 'agro_center'
  | 'materials_yard'
  | 'market_warehouse'
  | 'industrial_yard'
  | 'medical_depot'
  | 'fuel_terminal';

export interface LogisticsFacility {
  id: string;
  nodeId: string;
  kind: FacilityKind;
  nameEn: string;
  nameBn: string;
  /** Explicitly identifies generated gameplay facility (not from OSM) */
  isGameplayFacility: true;
  /** Yard center world X/Z (strictly off public road asphalt) */
  x: number;
  z: number;
  /** Orientation facing the entrance driveway & road (radians) */
  rotationY: number;
  /** Bounded perimeter dimensions (world units) */
  width: number;
  depth: number;
  /** Entrance gate position facing the attached road */
  gateX: number;
  gateZ: number;
  /** Exact parking / loading / unloading bay center */
  bayX: number;
  bayZ: number;
  /** Dedicated interior truck parking bay where jobs spawn inside the garage */
  parkX: number;
  parkZ: number;
  /** Truck facing heading inside the interior parking bay (toward loading bay & exit gate) */
  parkHeading: number;
  /** Warehouse loading dock platform position beside the loading bay */
  dockX: number;
  dockZ: number;
  /** Open front gate width (world units) */
  gateWidth: number;
  /** Docking tolerance radius inside bay (<= 25 world units) */
  dockRadius: number;
  /** Yard entry detection radius centered on gate/yard */
  entryRadius: number;
  /** Spawn pose inside yard facing out toward the gate */
  spawnHeading: number;
  categories: CargoCategory[];
}

const FACILITY_TEMPLATES: Record<
  FacilityKind,
  { labelEn: string; labelBn: string; width: number; depth: number; categories: CargoCategory[] }
> = {
  truck_depot: {
    labelEn: 'Truck Depot & Yard',
    labelBn: 'ট্রাক ডিপো ও ইয়ার্ড',
    width: 52,
    depth: 62,
    categories: ['courier', 'backhaul', 'household', 'textile', 'machinery'],
  },
  freight_warehouse: {
    labelEn: 'Freight Warehouse',
    labelBn: 'ফ্রেইট গুদাম',
    width: 50,
    depth: 60,
    categories: ['courier', 'textile', 'household', 'backhaul', 'market'],
  },
  agro_center: {
    labelEn: 'Agricultural Collection Center',
    labelBn: 'কৃষিপণ্য সংগ্রহ কেন্দ্র',
    width: 50,
    depth: 58,
    categories: ['agriculture', 'market', 'timber'],
  },
  materials_yard: {
    labelEn: 'Building Materials Yard',
    labelBn: 'নির্মাণ সামগ্রী ইয়ার্ড',
    width: 54,
    depth: 64,
    categories: ['construction', 'timber', 'machinery'],
  },
  market_warehouse: {
    labelEn: 'Market Distribution Warehouse',
    labelBn: 'বাজার বিতরণ গুদাম',
    width: 50,
    depth: 58,
    categories: ['market', 'cold_chain', 'agriculture', 'household'],
  },
  industrial_yard: {
    labelEn: 'Industrial Logistics Yard',
    labelBn: 'শিল্প লজিস্টিক ইয়ার্ড',
    width: 54,
    depth: 64,
    categories: ['machinery', 'construction', 'fuel', 'textile'],
  },
  medical_depot: {
    labelEn: 'Hospital Supply Depot',
    labelBn: 'হাসপাতাল সরবরাহ ডিপো',
    width: 50,
    depth: 58,
    categories: ['medical', 'cold_chain'],
  },
  fuel_terminal: {
    labelEn: 'Fuel & Oil Terminal',
    labelBn: 'জ্বালানি ও তেল টার্মিনাল',
    width: 52,
    depth: 60,
    categories: ['fuel', 'machinery'],
  },
};

function pickFacilityKind(nodeId: string, envType: string | undefined, idx: number): FacilityKind {
  if (nodeId === 'manikganj_sadar') return 'truck_depot';
  if (nodeId === 'dhaka_gate') return 'industrial_yard';
  if (nodeId === 'saturia') return 'agro_center';
  if (nodeId === 'singair') return 'market_warehouse';
  if (nodeId === 'shibalaya') return 'freight_warehouse';
  if (nodeId === 'ghior') return 'market_warehouse';
  if (nodeId === 'daulatpur') return 'materials_yard';
  if (nodeId === 'harirampur') return 'agro_center';
  if (nodeId === 'boro_hatkora' || nodeId === 'dhamsar') return 'market_warehouse';
  if (envType === 'urban') {
    const opts: FacilityKind[] = ['truck_depot', 'freight_warehouse', 'medical_depot'];
    return opts[idx % opts.length];
  }
  if (envType === 'market') {
    const opts: FacilityKind[] = ['market_warehouse', 'freight_warehouse', 'agro_center'];
    return opts[idx % opts.length];
  }
  if (envType === 'highway') {
    const opts: FacilityKind[] = ['industrial_yard', 'fuel_terminal', 'materials_yard'];
    return opts[idx % opts.length];
  }
  const ruralOpts: FacilityKind[] = ['agro_center', 'materials_yard', 'market_warehouse'];
  return ruralOpts[idx % ruralOpts.length];
}

function buildFacilities(): LogisticsFacility[] {
  const out: LogisticsFacility[] = [];
  let idx = 0;

  for (const node of MAP_NODES) {
    if (node.type === 'bridge') continue;
    const kind = pickFacilityKind(node.id, node.envType, idx++);
    const tpl = FACILITY_TEMPLATES[kind];

    // Pick a clean lateral offset off the node's primary outgoing road edge so the yard sits
    // completely OFF public asphalt with an unobstructed entrance driveway facing the road.
    const nbs = ADJACENCY[node.id] ?? [];
    let roadDirX = 1;
    let roadDirZ = 0;
    let roadHalfW = 6.5;
    if (nbs.length > 0) {
      const nbNode = MAP_NODES.find((m) => m.id === nbs[0].neighborId);
      if (nbNode) {
        const dx = nbNode.x - node.x;
        const dz = nbNode.z - node.z;
        const len = Math.hypot(dx, dz) || 1;
        roadDirX = dx / len;
        roadDirZ = dz / len;
        roadHalfW = nbs[0].edge.width * 0.5;
      }
    }
    // Perpendicular offset away from road centerline (left side for natural BD left-hand entry)
    const perpX = roadDirZ;
    const perpZ = -roadDirX;
    const along = Math.min(52, Math.max(26, roadHalfW * 3.5));
    const lateral = roadHalfW + tpl.depth * 0.5 + 12;

    let fx = node.x + roadDirX * along + perpX * lateral;
    let fz = node.z + roadDirZ * along + perpZ * lateral;

    const rdCheck = distanceToNearestRoad(fx, fz);
    if (
      rdCheck.distance < rdCheck.edge.width * 0.5 + 22 ||
      isOnAnyBridge(fx, fz) ||
      getRiverDistanceAt(fx, fz) < 28
    ) {
      const safe = findSafeRoadsideSpot(node.x, node.z, 26, Math.round(roadHalfW + 36));
      fx = safe.x;
      fz = safe.z;
    }

    // Orient entrance gate straight toward the nearest road point
    const nearestRd = distanceToNearestRoad(fx, fz);
    const roadA = MAP_NODES.find((m) => m.id === nearestRd.edge.from);
    const roadB = MAP_NODES.find((m) => m.id === nearestRd.edge.to);
    let toRoadX = -perpX;
    let toRoadZ = -perpZ;
    if (roadA && roadB) {
      const rx = roadA.x + (roadB.x - roadA.x) * nearestRd.t;
      const rz = roadA.z + (roadB.z - roadA.z) * nearestRd.t;
      const ddx = rx - fx;
      const ddz = rz - fz;
      const dlen = Math.hypot(ddx, ddz) || 1;
      toRoadX = ddx / dlen;
      toRoadZ = ddz / dlen;
    }

    const rotationY = Math.atan2(toRoadX, toRoadZ);
    const sinR = Math.sin(rotationY);
    const cosR = Math.cos(rotationY);
    // Helper: local (right, fwd) -> world (x, z) matching Three.js rotation.y = rotationY
    const localToWorld = (lx: number, lz: number) => ({
      x: fx + lx * cosR + lz * sinR,
      z: fz - lx * sinR + lz * cosR,
    });
    const gateWidth = 20;
    const gatePt = localToWorld(0, tpl.depth * 0.5 - 1.5);
    // Drive-through parallel loading layout inside the yard:
    //  - Warehouse shed sits along the left side (local x ≈ -19.5, z ≈ -2)
    //  - Yellow Cargo Loading Zone sits beside dock at local (-4.5, +2.5)
    //  - Truck Parking Bay sits behind loading zone at local (-4.5, -18.5) facing +Z
    //    so player drives forward into Loading Zone, loads cargo, and exits straight out the gate!
    const bayPt = localToWorld(-4.5, 2.5);
    const parkPt = localToWorld(-4.5, -18.5);
    const dockPt = localToWorld(-12.5, 2.5);

    out.push({
      id: `fac_${node.id}`,
      nodeId: node.id,
      kind,
      nameEn: `${node.nameEn} ${tpl.labelEn}`,
      nameBn: `${node.nameBn} ${tpl.labelBn}`,
      isGameplayFacility: true,
      x: Number(fx.toFixed(1)),
      z: Number(fz.toFixed(1)),
      rotationY,
      width: tpl.width,
      depth: tpl.depth,
      gateX: Number(gatePt.x.toFixed(1)),
      gateZ: Number(gatePt.z.toFixed(1)),
      bayX: Number(bayPt.x.toFixed(1)),
      bayZ: Number(bayPt.z.toFixed(1)),
      parkX: Number(parkPt.x.toFixed(1)),
      parkZ: Number(parkPt.z.toFixed(1)),
      parkHeading: rotationY,
      dockX: Number(dockPt.x.toFixed(1)),
      dockZ: Number(dockPt.z.toFixed(1)),
      gateWidth,
      // Keep docking radius tight enough that truck spawned 21m back MUST drive into the loading bay!
      dockRadius: Math.min(11.5, DOCKING_TOLERANCE_UNITS),
      entryRadius: Math.max(tpl.width, tpl.depth) * 0.65,
      spawnHeading: rotationY,
      categories: tpl.categories,
    });
  }

  return out;
}

export const LOGISTICS_FACILITIES: LogisticsFacility[] = buildFacilities();

export const FACILITY_BY_ID: Record<string, LogisticsFacility> = Object.fromEntries(
  LOGISTICS_FACILITIES.map((f) => [f.id, f])
);

export const FACILITY_BY_NODE_ID: Record<string, LogisticsFacility> = Object.fromEntries(
  LOGISTICS_FACILITIES.map((f) => [f.nodeId, f])
);

export function getFacilityForNode(nodeId: string): LogisticsFacility | undefined {
  return FACILITY_BY_NODE_ID[nodeId];
}

export function isInsideFacilityYard(x: number, z: number, fac: LogisticsFacility): boolean {
  const dx = x - fac.x;
  const dz = z - fac.z;
  const sinR = Math.sin(fac.rotationY);
  const cosR = Math.cos(fac.rotationY);
  // Transform into facility local frame: fwd=(sinR, cosR), right=(cosR, -sinR)
  const localRight = dx * cosR - dz * sinR;
  const localFwd = dx * sinR + dz * cosR;
  return (
    Math.abs(localRight) <= fac.width * 0.54 &&
    Math.abs(localFwd) <= fac.depth * 0.54
  );
}

export function isOnAnyFacilityApron(x: number, z: number): boolean {
  for (let i = 0; i < LOGISTICS_FACILITIES.length; i++) {
    const fac = LOGISTICS_FACILITIES[i];
    const dx = x - fac.x;
    const dz = z - fac.z;
    // Fast radial reject before oriented local-space test
    const maxR = Math.max(fac.width, fac.depth) * 0.6 + 34;
    if (dx * dx + dz * dz > maxR * maxR) continue;
    if (isInsideFacilityYard(x, z, fac)) return true;
    const sinR = Math.sin(fac.rotationY);
    const cosR = Math.cos(fac.rotationY);
    const localRight = dx * cosR - dz * sinR;
    const localFwd = dx * sinR + dz * cosR;
    if (
      Math.abs(localRight) <= fac.gateWidth * 0.72 &&
      localFwd >= fac.depth * 0.44 &&
      localFwd <= fac.depth * 0.5 + 34
    ) {
      return true;
    }
  }
  return false;
}

export function distanceToFacilityDock(x: number, z: number, fac: LogisticsFacility): number {
  return Math.hypot(x - fac.bayX, z - fac.bayZ);
}
