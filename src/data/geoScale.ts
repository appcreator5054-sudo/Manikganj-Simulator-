/**
 * Single Source of Truth for World Scale, Metric Coordinate Projection, Speed Conversion,
 * and Validated OpenStreetMap GeoJSON Parsing for Manikganj District Truck Simulator.
 *
 * All road geometry, navigation routes, odometer tracking, ETA calculations,
 * job distances, pickup/delivery docking tolerances, and debug HUD readouts MUST derive
 * from the constants and conversion helpers exported here.
 */

// ---------------------------------------------------------------------------
// 1. Scale & Speed Constants (Single Source of Truth)
// ---------------------------------------------------------------------------

/** Meters per geographic kilometer */
export const UNITS_PER_KM = 1000;

/**
 * Unified gameplay compression ratio applied ONCE after projecting geographic
 * lon/lat coordinates into local metric meters:
 *   worldX = projectedMetersX * GAME_SCALE_RATIO
 *   worldZ = -projectedMetersY * GAME_SCALE_RATIO
 *   worldDistance = geographicDistanceKm * UNITS_PER_KM * GAME_SCALE_RATIO
 *
 * Verification:
 *   5 km geographic  = 5 * 1000 * 0.4 = 2,000 scaled world units (~160 s @ 45 km/h)
 *   10 km geographic = 10 * 1000 * 0.4 = 4,000 scaled world units (~320 s @ 45 km/h)
 */
export const GAME_SCALE_RATIO = 0.4;

/** Scaled 3D world units per geographic kilometer (1000 * 0.4 = 400). */
export const SCALED_UNITS_PER_KM = UNITS_PER_KM * GAME_SCALE_RATIO;

/** Default cruising reference speed for ETA estimates (km/h). */
export const DEFAULT_TRUCK_AVG_KMH = 45;

/** Maximum allowed vehicle speed (km/h) to start/perform loading or unloading. */
export const MAX_DOCKING_SPEED_KMH = 5;

/** Convert km/h to m/s (world units per second at 1:1 local physics velocity). */
export const MAX_DOCKING_SPEED_MS = MAX_DOCKING_SPEED_KMH / 3.6;

/** Target docking tolerance radius in scaled world units inside a facility bay. */
export const DOCKING_TOLERANCE_UNITS = 25;

// ---------------------------------------------------------------------------
// 2. Projection Origin (Manikganj Sadar District Center)
// ---------------------------------------------------------------------------

export const ORIGIN_LAT = 23.85;
export const ORIGIN_LON = 90.0111;

const DEG_TO_RAD = Math.PI / 180;
/** Meters per degree of longitude at ORIGIN_LAT (WGS-84 local tangent approximation). */
export const METERS_PER_DEG_LON = 111320 * Math.cos(ORIGIN_LAT * DEG_TO_RAD);
/** Meters per degree of latitude around 23.85° N. */
export const METERS_PER_DEG_LAT = 110760;

// ---------------------------------------------------------------------------
// 3. Authoritative Conversion Helpers
// ---------------------------------------------------------------------------

/** Converts geographic distance (km) to scaled 3D world units (applying GAME_SCALE_RATIO once). */
export function geographicKmToWorldUnits(geographicKm: number): number {
  if (!Number.isFinite(geographicKm) || geographicKm <= 0) return 0;
  return geographicKm * UNITS_PER_KM * GAME_SCALE_RATIO;
}

/** Converts scaled 3D world units back to geographic distance (km). */
export function worldUnitsToGeographicKm(worldUnits: number): number {
  if (!Number.isFinite(worldUnits) || worldUnits <= 0) return 0;
  return worldUnits / SCALED_UNITS_PER_KM;
}

/** Converts vehicle speed in km/h to world units per second (m/s). No hidden multipliers. */
export function speedKmhToUnitsPerSec(speedKmh: number): number {
  if (!Number.isFinite(speedKmh)) return 0;
  return speedKmh / 3.6;
}

/** Converts world units per second (m/s) to speed in km/h. */
export function unitsPerSecToSpeedKmh(unitsPerSec: number): number {
  if (!Number.isFinite(unitsPerSec)) return 0;
  return unitsPerSec * 3.6;
}

/**
 * Computes realistic travel time in seconds over a geographic distance (km)
 * scaled by GAME_SCALE_RATIO at the given speed (km/h).
 *   5 km geo @ 45 km/h  -> 2000 / (45/3.6) = 160 s
 *   10 km geo @ 45 km/h -> 4000 / (45/3.6) = 320 s
 */
export function estimateTravelTimeSec(
  geographicKm: number,
  avgSpeedKmh = DEFAULT_TRUCK_AVG_KMH,
  turnOrTrafficPaddingSec = 0
): number {
  const scaledUnits = geographicKmToWorldUnits(geographicKm);
  const speedMs = Math.max(1 / 3.6, speedKmhToUnitsPerSec(avgSpeedKmh));
  return scaledUnits / speedMs + Math.max(0, turnOrTrafficPaddingSec);
}

/** Great-circle geographic distance (km) between two WGS-84 coordinates (Haversine). */
export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371.0088;
  const dLat = (lat2 - lat1) * DEG_TO_RAD;
  const dLon = (lon2 - lon1) * DEG_TO_RAD;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * DEG_TO_RAD) * Math.cos(lat2 * DEG_TO_RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
}

/**
 * Projects WGS-84 (lat, lon) into local unscaled metric CRS coordinates (meters).
 * +X = East, +Y = North.
 */
export function latLngToProjectedMeters(lat: number, lon: number): { x: number; y: number } {
  return {
    x: (lon - ORIGIN_LON) * METERS_PER_DEG_LON,
    y: (lat - ORIGIN_LAT) * METERS_PER_DEG_LAT,
  };
}

/**
 * Projects WGS-84 (lat, lon) into Three.js 3D world coordinates (meters scaled ONCE by GAME_SCALE_RATIO).
 * +X = East, +Z = South (matching standard Three.js right-handed top-down orientation).
 */
export function latLngToWorld(lat: number, lon: number): { x: number; z: number } {
  const m = latLngToProjectedMeters(lat, lon);
  return {
    x: m.x * GAME_SCALE_RATIO,
    z: -m.y * GAME_SCALE_RATIO,
  };
}

/** Inverse conversion from Three.js world (x, z) back to approximate WGS-84 (lat, lon). */
export function worldToLatLng(worldX: number, worldZ: number): { lat: number; lon: number } {
  const metersX = worldX / GAME_SCALE_RATIO;
  const metersY = -worldZ / GAME_SCALE_RATIO;
  return {
    lat: ORIGIN_LAT + metersY / METERS_PER_DEG_LAT,
    lon: ORIGIN_LON + metersX / METERS_PER_DEG_LON,
  };
}

// ---------------------------------------------------------------------------
// 4. OpenStreetMap GeoJSON Validation, Projection & Graph Builder
// ---------------------------------------------------------------------------

export interface OsmRoadWay {
  osmId: string;
  highway: string;
  name: string;
  nameBn?: string;
  ref?: string;
  oneway: boolean;
  reverseOneway: boolean;
  isBridge: boolean;
  isTunnel: boolean;
  layer: number;
  maxspeedKmh: number;
  surface?: string;
  lanes?: number;
  /** Unscaled metric vertices (m) relative to projection origin */
  projectedMeters: Array<{ x: number; y: number }>;
  /** Scaled 3D world vertices (m * GAME_SCALE_RATIO) — computed ONCE */
  worldPoints: Array<{ x: number; z: number }>;
  /** Raw geographic length summed along real polyline (km) */
  geographicLengthKm: number;
  /** Scaled world polyline length (units === geographicLengthKm * 400) */
  scaledLengthUnits: number;
  dataSource: 'osm';
}

export interface OsmGraphNode {
  id: string;
  x: number;
  z: number;
  lat: number;
  lon: number;
  degree: number;
  componentId: number;
}

export interface OsmGraphEdge {
  id: string;
  osmId: string;
  from: string;
  to: string;
  oneway: boolean;
  isBridge: boolean;
  isTunnel: boolean;
  layer: number;
  highway: string;
  name: string;
  nameBn?: string;
  ref?: string;
  maxspeedKmh: number;
  geographicLengthKm: number;
  scaledLengthUnits: number;
  points: Array<{ x: number; z: number }>;
  dataSource: 'osm';
}

export interface OsmRoadDataset {
  sourceName: string;
  ways: OsmRoadWay[];
  nodes: OsmGraphNode[];
  edges: OsmGraphEdge[];
  boundsWorld: { minX: number; maxX: number; minZ: number; maxZ: number };
  boundsGeo: { minLat: number; maxLat: number; minLon: number; maxLon: number };
  totalGeographicKm: number;
  totalScaledUnits: number;
  componentCount: number;
  largestComponentNodes: number;
  skippedFeatures: number;
  warnings: string[];
  hasBuildings: false;
  hasWaterways: false;
  hasAdminPolygons: false;
  hasLogisticsFacilities: false;
  stats: {
    bridgeWays: number;
    tunnelWays: number;
    onewayWays: number;
    namedWays: number;
    namedBnWays: number;
    maxspeedWays: number;
  };
}

function defaultSpeedForHighway(highway: string): number {
  switch (highway) {
    case 'motorway':
    case 'trunk':
      return 70;
    case 'primary':
    case 'trunk_link':
      return 60;
    case 'secondary':
    case 'primary_link':
      return 50;
    case 'tertiary':
      return 42;
    default:
      return 35;
  }
}

function parseMaxspeed(raw: unknown, highway: string): { speed: number; explicit: boolean } {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 5 && raw <= 140) {
    return { speed: raw, explicit: true };
  }
  if (typeof raw === 'string') {
    const m = raw.match(/(\d+(\.\d+)?)/);
    if (m) {
      const val = Number(m[1]);
      if (Number.isFinite(val) && val > 5 && val <= 140) {
        return { speed: val, explicit: true };
      }
    }
  }
  return { speed: defaultSpeedForHighway(highway), explicit: false };
}

function parseLayer(props: Record<string, unknown>): number {
  if (props.layer !== undefined && props.layer !== null) {
    const n = Number(props.layer);
    if (Number.isFinite(n)) return Math.round(n);
  }
  if (props.bridge === 'yes' || props.bridge === 'viaduct') return 1;
  if (props.tunnel === 'yes') return -1;
  return 0;
}

function isValidLonLat(pair: unknown): pair is [number, number] {
  if (!Array.isArray(pair) || pair.length < 2) return false;
  const lon = pair[0];
  const lat = pair[1];
  return (
    typeof lon === 'number' &&
    typeof lat === 'number' &&
    Number.isFinite(lon) &&
    Number.isFinite(lat) &&
    lon >= -180 &&
    lon <= 180 &&
    lat >= -90 &&
    lat <= 90
  );
}

/**
 * Parses, validates, projects (metric CRS -> GAME_SCALE_RATIO applied ONCE), and constructs
 * a connected road-network graph from an OpenStreetMap GeoJSON FeatureCollection.
 *
 * Bridges/tunnels respect `layer` tags on interior segments while still allowing real shared
 * endpoints (bridge approaches) to connect cleanly to ground-level roads.
 */
export function parseAndProjectOsmGeoJson(
  raw: unknown,
  sourceName = 'manikganj_118d712b.json',
  snapToleranceMeters = 1.5
): OsmRoadDataset {
  const warnings: string[] = [];
  const ways: OsmRoadWay[] = [];
  let skippedFeatures = 0;

  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  let bridgeWays = 0;
  let tunnelWays = 0;
  let onewayWays = 0;
  let namedWays = 0;
  let namedBnWays = 0;
  let maxspeedWays = 0;
  let totalGeographicKm = 0;
  let totalScaledUnits = 0;

  if (!raw || typeof raw !== 'object') {
    warnings.push('GeoJSON root is not an object.');
    return emptyDataset(sourceName, warnings);
  }
  const fc = raw as { type?: string; features?: unknown };
  if (fc.type !== 'FeatureCollection' || !Array.isArray(fc.features)) {
    warnings.push('GeoJSON must be a FeatureCollection with a features array.');
    return emptyDataset(sourceName, warnings);
  }

  for (let fi = 0; fi < fc.features.length; fi++) {
    const feat = fc.features[fi] as {
      id?: string | number;
      geometry?: { type?: string; coordinates?: unknown };
      properties?: Record<string, unknown>;
    };
    const geom = feat?.geometry;
    const props = feat?.properties ?? {};
    if (!geom || geom.type !== 'LineString' || !Array.isArray(geom.coordinates)) {
      skippedFeatures++;
      continue;
    }

    const highway = String(props.highway ?? '');
    if (!highway) {
      skippedFeatures++;
      continue;
    }

    const validCoords: Array<[number, number]> = [];
    for (const c of geom.coordinates) {
      if (isValidLonLat(c)) validCoords.push(c);
    }
    if (validCoords.length < 2) {
      skippedFeatures++;
      continue;
    }

    const osmId = String(feat.id ?? props['@id'] ?? `osm_way_${fi}`);
    const onewayVal = String(props.oneway ?? '').toLowerCase();
    const oneway = onewayVal === 'yes' || onewayVal === '1' || onewayVal === 'true';
    const reverseOneway = onewayVal === '-1';
    const isBridge = props.bridge === 'yes' || props.bridge === 'viaduct';
    const isTunnel = props.tunnel === 'yes';
    const layer = parseLayer(props);
    const msInfo = parseMaxspeed(props.maxspeed, highway);
    const nameBn = typeof props['name:bn'] === 'string' && props['name:bn'].trim()
      ? props['name:bn'].trim()
      : undefined;
    const name =
      (typeof props['name:en'] === 'string' && props['name:en'].trim()) ||
      (typeof props.name === 'string' && props.name.trim()) ||
      nameBn ||
      (typeof props.ref === 'string' && props.ref.trim()) ||
      highway;
    const ref = typeof props.ref === 'string' && props.ref.trim() ? props.ref.trim() : undefined;
    const surface = typeof props.surface === 'string' ? props.surface : undefined;
    const lanes = props.lanes !== undefined && Number.isFinite(Number(props.lanes))
      ? Number(props.lanes)
      : undefined;

    const projectedMeters: Array<{ x: number; y: number }> = [];
    const worldPoints: Array<{ x: number; z: number }> = [];
    let wayGeoKm = 0;

    for (let i = 0; i < validCoords.length; i++) {
      const [lon, lat] = validCoords[i];
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;

      const pm = latLngToProjectedMeters(lat, lon);
      const wp = { x: pm.x * GAME_SCALE_RATIO, z: -pm.y * GAME_SCALE_RATIO };
      projectedMeters.push(pm);
      worldPoints.push(wp);

      if (wp.x < minX) minX = wp.x;
      if (wp.x > maxX) maxX = wp.x;
      if (wp.z < minZ) minZ = wp.z;
      if (wp.z > maxZ) maxZ = wp.z;

      if (i > 0) {
        const [pLon, pLat] = validCoords[i - 1];
        wayGeoKm += haversineKm(pLat, pLon, lat, lon);
      }
    }

    if (wayGeoKm <= 0.0005) {
      skippedFeatures++;
      continue;
    }

    const scaledLengthUnits = geographicKmToWorldUnits(wayGeoKm);
    if (isBridge) bridgeWays++;
    if (isTunnel) tunnelWays++;
    if (oneway || reverseOneway) onewayWays++;
    if (props.name || props['name:en']) namedWays++;
    if (nameBn) namedBnWays++;
    if (msInfo.explicit) maxspeedWays++;
    totalGeographicKm += wayGeoKm;
    totalScaledUnits += scaledLengthUnits;

    ways.push({
      osmId,
      highway,
      name,
      nameBn,
      ref,
      oneway,
      reverseOneway,
      isBridge,
      isTunnel,
      layer,
      maxspeedKmh: msInfo.speed,
      surface,
      lanes,
      projectedMeters,
      worldPoints,
      geographicLengthKm: wayGeoKm,
      scaledLengthUnits,
      dataSource: 'osm',
    });
  }

  // Build simplified topological graph: split ways ONLY at real shared endpoints or degree >= 2 junctions
  const tol = Math.max(0.5, snapToleranceMeters);
  const keyFor = (pm: { x: number; y: number }): string =>
    `${Math.round(pm.x / tol) * tol},${Math.round(pm.y / tol) * tol}`;

  const vertexUsage = new Map<string, number>();
  const wayKeys: string[][] = [];
  for (const w of ways) {
    const keys = w.projectedMeters.map((pm) => keyFor(pm));
    wayKeys.push(keys);
    const seenInWay = new Set<string>();
    for (const k of keys) {
      if (!seenInWay.has(k)) {
        seenInWay.add(k);
        vertexUsage.set(k, (vertexUsage.get(k) ?? 0) + 1);
      }
    }
  }

  const nodesById = new Map<string, OsmGraphNode>();
  const ensureNode = (key: string, wp: { x: number; z: number }): string => {
    const id = `osm_n_${key.replace(/,/g, '_')}`;
    let existing = nodesById.get(id);
    if (!existing) {
      const geo = worldToLatLng(wp.x, wp.z);
      existing = {
        id,
        x: wp.x,
        z: wp.z,
        lat: geo.lat,
        lon: geo.lon,
        degree: 0,
        componentId: -1,
      };
      nodesById.set(id, existing);
    }
    return id;
  };

  const edges: OsmGraphEdge[] = [];
  const adjUndirected = new Map<string, string[]>();
  const pushAdj = (a: string, b: string) => {
    let la = adjUndirected.get(a);
    if (!la) { la = []; adjUndirected.set(a, la); }
    la.push(b);
    let lb = adjUndirected.get(b);
    if (!lb) { lb = []; adjUndirected.set(b, lb); }
    lb.push(a);
  };

  for (let wi = 0; wi < ways.length; wi++) {
    const w = ways[wi];
    const keys = wayKeys[wi];
    const orderedPoints = w.reverseOneway ? [...w.worldPoints].reverse() : w.worldPoints;
    const orderedKeys = w.reverseOneway ? [...keys].reverse() : keys;
    const orderedMeters = w.reverseOneway ? [...w.projectedMeters].reverse() : w.projectedMeters;

    let segStartIdx = 0;
    for (let i = 1; i < orderedPoints.length; i++) {
      const isLast = i === orderedPoints.length - 1;
      const isJunction = (vertexUsage.get(orderedKeys[i]) ?? 0) >= 2;
      if (!isLast && !isJunction) continue;

      const fromKey = orderedKeys[segStartIdx];
      const toKey = orderedKeys[i];
      if (fromKey !== toKey) {
        const fromId = ensureNode(fromKey, orderedPoints[segStartIdx]);
        const toId = ensureNode(toKey, orderedPoints[i]);
        const subPts = orderedPoints.slice(segStartIdx, i + 1);
        const subMeters = orderedMeters.slice(segStartIdx, i + 1);
        let segMeters = 0;
        for (let s = 1; s < subMeters.length; s++) {
          segMeters += Math.hypot(
            subMeters[s].x - subMeters[s - 1].x,
            subMeters[s].y - subMeters[s - 1].y
          );
        }
        const geoKm = segMeters / UNITS_PER_KM;
        if (geoKm > 0.0005) {
          edges.push({
            id: `${w.osmId}_s${segStartIdx}`,
            osmId: w.osmId,
            from: fromId,
            to: toId,
            oneway: w.oneway || w.reverseOneway,
            isBridge: w.isBridge,
            isTunnel: w.isTunnel,
            layer: w.layer,
            highway: w.highway,
            name: w.name,
            nameBn: w.nameBn,
            ref: w.ref,
            maxspeedKmh: w.maxspeedKmh,
            geographicLengthKm: geoKm,
            scaledLengthUnits: geographicKmToWorldUnits(geoKm),
            points: subPts,
            dataSource: 'osm',
          });
          nodesById.get(fromId)!.degree++;
          nodesById.get(toId)!.degree++;
          pushAdj(fromId, toId);
        }
      }
      segStartIdx = i;
    }
  }

  // BFS connected components
  let componentCount = 0;
  let largestComponentNodes = 0;
  for (const node of nodesById.values()) {
    if (node.componentId !== -1) continue;
    const cid = componentCount++;
    let sz = 0;
    const q = [node.id];
    node.componentId = cid;
    while (q.length > 0) {
      const cur = q.pop()!;
      sz++;
      const nbs = adjUndirected.get(cur) ?? [];
      for (const nb of nbs) {
        const nbNode = nodesById.get(nb);
        if (nbNode && nbNode.componentId === -1) {
          nbNode.componentId = cid;
          q.push(nb);
        }
      }
    }
    if (sz > largestComponentNodes) largestComponentNodes = sz;
  }

  return {
    sourceName,
    ways,
    nodes: Array.from(nodesById.values()),
    edges,
    boundsWorld: {
      minX: Number.isFinite(minX) ? minX : 0,
      maxX: Number.isFinite(maxX) ? maxX : 0,
      minZ: Number.isFinite(minZ) ? minZ : 0,
      maxZ: Number.isFinite(maxZ) ? maxZ : 0,
    },
    boundsGeo: {
      minLat: Number.isFinite(minLat) ? minLat : ORIGIN_LAT,
      maxLat: Number.isFinite(maxLat) ? maxLat : ORIGIN_LAT,
      minLon: Number.isFinite(minLon) ? minLon : ORIGIN_LON,
      maxLon: Number.isFinite(maxLon) ? maxLon : ORIGIN_LON,
    },
    totalGeographicKm: Number(totalGeographicKm.toFixed(2)),
    totalScaledUnits: Number(totalScaledUnits.toFixed(1)),
    componentCount,
    largestComponentNodes,
    skippedFeatures,
    warnings,
    hasBuildings: false,
    hasWaterways: false,
    hasAdminPolygons: false,
    hasLogisticsFacilities: false,
    stats: {
      bridgeWays,
      tunnelWays,
      onewayWays,
      namedWays,
      namedBnWays,
      maxspeedWays,
    },
  };
}

function emptyDataset(sourceName: string, warnings: string[]): OsmRoadDataset {
  return {
    sourceName,
    ways: [],
    nodes: [],
    edges: [],
    boundsWorld: { minX: 0, maxX: 0, minZ: 0, maxZ: 0 },
    boundsGeo: { minLat: ORIGIN_LAT, maxLat: ORIGIN_LAT, minLon: ORIGIN_LON, maxLon: ORIGIN_LON },
    totalGeographicKm: 0,
    totalScaledUnits: 0,
    componentCount: 0,
    largestComponentNodes: 0,
    skippedFeatures: 0,
    warnings,
    hasBuildings: false,
    hasWaterways: false,
    hasAdminPolygons: false,
    hasLogisticsFacilities: false,
    stats: {
      bridgeWays: 0,
      tunnelWays: 0,
      onewayWays: 0,
      namedWays: 0,
      namedBnWays: 0,
      maxspeedWays: 0,
    },
  };
}

// ---------------------------------------------------------------------------
// 5. Singleton Cache for Bundled OSM GeoJSON (never re-parsed per frame)
// ---------------------------------------------------------------------------

let cachedOsmPromise: Promise<OsmRoadDataset> | null = null;
let cachedOsmDataset: OsmRoadDataset | null = null;

export function getCachedOsmRoadDataset(): OsmRoadDataset | null {
  return cachedOsmDataset;
}

export function loadOsmRoadDatasetOnce(
  url = '/assets/aistudio/manikganj_118d712b.json'
): Promise<OsmRoadDataset> {
  if (cachedOsmDataset) return Promise.resolve(cachedOsmDataset);
  if (cachedOsmPromise) return cachedOsmPromise;
  cachedOsmPromise = fetch(url)
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status} loading OSM GeoJSON`);
      return res.json();
    })
    .then((json) => {
      const ds = parseAndProjectOsmGeoJson(json, url);
      cachedOsmDataset = ds;
      return ds;
    })
    .catch((err) => {
      const ds = emptyDataset(url, [`Failed to load OSM GeoJSON: ${String(err)}`]);
      cachedOsmDataset = ds;
      return ds;
    });
  return cachedOsmPromise;
}
