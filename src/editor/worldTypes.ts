import { TimeOfDay, WeatherType } from '../types/game';

export type WorldEntityType =
  | 'urban_building'
  | 'residential_house'
  | 'village_tin_house'
  | 'village_brick_house'
  | 'market_stall'
  | 'bus_stand'
  | 'hospital'
  | 'fuel_station'
  | 'road_sign'
  | 'mango_tree'
  | 'coconut_palm'
  | 'banana_cluster'
  | 'bamboo_cluster'
  | 'pond'
  | 'group';

export type WorldEntityCategory =
  | 'buildings'
  | 'vegetation'
  | 'markers'
  | 'lights'
  | 'props'
  | 'roads'
  | 'vehicles'
  | 'terrain'
  | 'audio';

export type SyncState =
  | 'draft'
  | 'saving'
  | 'local_saved'
  | 'cloud_saved'
  | 'publishing'
  | 'published'
  | 'offline_pending'
  | 'error';

export type EditorTransformMode = 'select' | 'translate' | 'rotate' | 'scale';

export type StudioMode = 'edit' | 'preview' | 'play';

export interface WorldEntityProps {
  floors?: number;
  width?: number;
  depth?: number;
  signBn?: string;
  signEn?: string;
  nodeId?: string;
}

export interface WorldEntity {
  id: string;
  name: string;
  type: WorldEntityType;
  category: WorldEntityCategory;
  position: [number, number, number];
  rotation: [number, number, number]; // Euler radians
  scale: [number, number, number];
  visible: boolean;
  locked: boolean;
  protected?: boolean;
  parentId: string | null;
  colorTint: string | null;
  props: WorldEntityProps;
  collider: { halfW: number; halfD: number } | null;
}

export interface DashboardConfig {
  showMinimap: boolean;
  showSpeedometer: boolean;
  showFuel: boolean;
  showGear: boolean;
  showDamage: boolean;
  showCameraBtn: boolean;
  showEnvBadge: boolean;
}

export interface EnvironmentOverride {
  timeOfDay: TimeOfDay;
  weather: WeatherType;
  trafficDensity: 'low' | 'medium' | 'high';
  fogScale: number; // 0.5 - 2.0
}

export interface WorldDocument {
  schemaVersion: 1;
  id: string;
  name: string;
  version: number;
  status: 'draft' | 'published';
  publishedVersion: number | null;
  updatedAtIso: string;
  updatedByUid: string | null;
  entities: Record<string, WorldEntity>;
  environment: EnvironmentOverride;
  dashboard: DashboardConfig;
  // Clean extension points for Phases C, D, E
  roadOverrides: unknown[];
  vehicleOverrides: Record<string, unknown>;
  audioAssignments: Record<string, unknown>;
  assetManifest: Array<{ id: string; name: string; kind: string; scope: string }>;
}

export interface WorldVersionRecord {
  versionId: string;
  worldId: string;
  version: number;
  label: string;
  status: 'draft' | 'published';
  createdAtIso: string;
  doc: WorldDocument;
}

export interface AssetCatalogItem {
  type: WorldEntityType;
  label: string;
  labelBn: string;
  category: WorldEntityCategory;
  defaultScale: [number, number, number];
  defaultProps: WorldEntityProps;
  defaultCollider: { halfW: number; halfD: number } | null;
}

export const WORLD_ASSET_CATALOG: AssetCatalogItem[] = [
  {
    type: 'urban_building',
    label: 'Town Building (2–6F)',
    labelBn: 'বহুতল ভবন',
    category: 'buildings',
    defaultScale: [1, 1, 1],
    defaultProps: { floors: 4, width: 13, depth: 10 },
    defaultCollider: { halfW: 6.5, halfD: 5.0 },
  },
  {
    type: 'residential_house',
    label: 'Residential House',
    labelBn: 'আবাসিক বাড়ি',
    category: 'buildings',
    defaultScale: [1, 1, 1],
    defaultProps: { floors: 2 },
    defaultCollider: { halfW: 4.5, halfD: 3.8 },
  },
  {
    type: 'village_tin_house',
    label: 'Village Tin-Roof House',
    labelBn: 'টিনের ঘর',
    category: 'buildings',
    defaultScale: [1, 1, 1],
    defaultProps: {},
    defaultCollider: { halfW: 4.6, halfD: 3.2 },
  },
  {
    type: 'village_brick_house',
    label: 'Village Brick House',
    labelBn: 'ইটের বাড়ি',
    category: 'buildings',
    defaultScale: [1, 1, 1],
    defaultProps: {},
    defaultCollider: { halfW: 4.6, halfD: 3.2 },
  },
  {
    type: 'market_stall',
    label: 'Market Shop / Tea Stall',
    labelBn: 'দোকান / চা-স্টল',
    category: 'buildings',
    defaultScale: [1, 1, 1],
    defaultProps: {},
    defaultCollider: { halfW: 3.0, halfD: 2.5 },
  },
  {
    type: 'bus_stand',
    label: 'Bus Stand Shelter',
    labelBn: 'বাস স্ট্যান্ড',
    category: 'props',
    defaultScale: [1, 1, 1],
    defaultProps: {},
    defaultCollider: { halfW: 4.5, halfD: 1.8 },
  },
  {
    type: 'road_sign',
    label: 'Bilingual Road Sign',
    labelBn: 'সড়ক সাইনবোর্ড',
    category: 'markers',
    defaultScale: [1, 1, 1],
    defaultProps: { signBn: 'মানিকগঞ্জ', signEn: 'Manikganj' },
    defaultCollider: null,
  },
  {
    type: 'mango_tree',
    label: 'Mango / Rain Tree',
    labelBn: 'আম গাছ',
    category: 'vegetation',
    defaultScale: [1, 1, 1],
    defaultProps: {},
    defaultCollider: { halfW: 0.7, halfD: 0.7 },
  },
  {
    type: 'coconut_palm',
    label: 'Coconut Palm',
    labelBn: 'নারকেল গাছ',
    category: 'vegetation',
    defaultScale: [1, 1, 1],
    defaultProps: {},
    defaultCollider: { halfW: 0.5, halfD: 0.5 },
  },
  {
    type: 'banana_cluster',
    label: 'Banana Plant Cluster',
    labelBn: 'কলা গাছের ঝোপ',
    category: 'vegetation',
    defaultScale: [1, 1, 1],
    defaultProps: {},
    defaultCollider: null,
  },
  {
    type: 'bamboo_cluster',
    label: 'Bamboo Grove',
    labelBn: 'বাঁশ বাগান',
    category: 'vegetation',
    defaultScale: [1, 1, 1],
    defaultProps: {},
    defaultCollider: { halfW: 1.2, halfD: 1.2 },
  },
  {
    type: 'pond',
    label: 'Village Pond (Pukur)',
    labelBn: 'পুকুর',
    category: 'terrain',
    defaultScale: [1, 1, 1],
    defaultProps: { width: 18, depth: 14 },
    defaultCollider: null,
  },
];

export const DEFAULT_DASHBOARD_CONFIG: DashboardConfig = {
  showMinimap: true,
  showSpeedometer: true,
  showFuel: true,
  showGear: true,
  showDamage: true,
  showCameraBtn: true,
  showEnvBadge: true,
};

export const DEFAULT_ENVIRONMENT_OVERRIDE: EnvironmentOverride = {
  timeOfDay: 'day',
  weather: 'clear',
  trafficDensity: 'medium',
  fogScale: 1.0,
};

export function createEntityId(prefix = 'ent'): string {
  const safePrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16) || 'ent';
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${safePrefix}_${crypto.randomUUID().slice(0, 10)}`;
  }
  return `${safePrefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Seeds the canonical WorldDocument with the real core Manikganj landmarks so admins
 * can immediately tap, inspect, move (when unlocked), hide, or build around them.
 */
export function createDefaultWorldDocument(): WorldDocument {
  const entities: Record<string, WorldEntity> = {
    landmark_sadar_hospital: {
      id: 'landmark_sadar_hospital',
      name: 'Manikganj Sadar Hospital',
      type: 'hospital',
      category: 'buildings',
      position: [-22, 0, -28],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      visible: true,
      locked: false,
      protected: true,
      parentId: null,
      colorTint: null,
      props: { nodeId: 'manikganj_sadar' },
      collider: { halfW: 19, halfD: 9 },
    },
    landmark_fuel_sadar: {
      id: 'landmark_fuel_sadar',
      name: 'Sadar Fuel Station',
      type: 'fuel_station',
      category: 'buildings',
      position: [24, 0, 26],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      visible: true,
      locked: true,
      protected: true,
      parentId: null,
      colorTint: null,
      props: { nodeId: 'manikganj_sadar' },
      collider: { halfW: 5, halfD: 2 },
    },
    prop_demo_building_1: {
      id: 'prop_demo_building_1',
      name: 'Sadar Plaza (Editable)',
      type: 'urban_building',
      category: 'buildings',
      position: [14, 0, -28],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      visible: true,
      locked: false,
      parentId: null,
      colorTint: null,
      props: { floors: 4, width: 14, depth: 10 },
      collider: { halfW: 7, halfD: 5 },
    },
    prop_demo_bus_stand: {
      id: 'prop_demo_bus_stand',
      name: 'Town Bus Stand',
      type: 'bus_stand',
      category: 'props',
      position: [-26, 0, 14],
      rotation: [0, Math.PI, 0],
      scale: [1, 1, 1],
      visible: true,
      locked: false,
      parentId: null,
      colorTint: null,
      props: {},
      collider: { halfW: 4.5, halfD: 1.8 },
    },
    prop_demo_sign_dhamsar: {
      id: 'prop_demo_sign_dhamsar',
      name: 'Dhamsar Direction Sign',
      type: 'road_sign',
      category: 'markers',
      position: [16, 0, -14],
      rotation: [0, -Math.PI / 2, 0],
      scale: [1, 1, 1],
      visible: true,
      locked: false,
      parentId: null,
      colorTint: null,
      props: { signBn: 'ধামসার / দৌলতপুর', signEn: 'Dhamsar / Daulatpur' },
      collider: null,
    },
  };

  return {
    schemaVersion: 1,
    id: 'default_manikganj',
    name: 'Manikganj District World',
    version: 1,
    status: 'draft',
    publishedVersion: null,
    updatedAtIso: new Date().toISOString(),
    updatedByUid: null,
    entities,
    environment: { ...DEFAULT_ENVIRONMENT_OVERRIDE },
    dashboard: { ...DEFAULT_DASHBOARD_CONFIG },
    roadOverrides: [],
    vehicleOverrides: {},
    audioAssignments: {},
    assetManifest: [],
  };
}

function clampFinite(v: unknown, fallback: number, min: number, max: number): number {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizeVec3(
  raw: unknown,
  fallback: [number, number, number],
  min: number,
  max: number
): [number, number, number] {
  if (!Array.isArray(raw) || raw.length !== 3) return [...fallback];
  return [
    clampFinite(raw[0], fallback[0], min, max),
    clampFinite(raw[1], fallback[1], min, max),
    clampFinite(raw[2], fallback[2], min, max),
  ];
}

const VALID_ENTITY_TYPES = new Set<WorldEntityType>([
  'urban_building',
  'residential_house',
  'village_tin_house',
  'village_brick_house',
  'market_stall',
  'bus_stand',
  'hospital',
  'fuel_station',
  'road_sign',
  'mango_tree',
  'coconut_palm',
  'banana_cluster',
  'bamboo_cluster',
  'pond',
  'group',
]);

const VALID_CATEGORIES = new Set<WorldEntityCategory>([
  'buildings',
  'vegetation',
  'markers',
  'lights',
  'props',
  'roads',
  'vehicles',
  'terrain',
  'audio',
]);

const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,80}$/;
const SAFE_HEX_RE = /^#[0-9a-fA-F]{6}$/;

/**
 * Strictly validates & sanitizes any loaded/imported WorldDocument JSON.
 * Blocks oversized payloads, malformed vectors, NaN/Infinity, prototype keys, and invalid types.
 */
export function validateAndSanitizeWorld(raw: unknown): {
  ok: boolean;
  doc?: WorldDocument;
  error?: string;
} {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'World data must be a JSON object.' };
  }
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' && SAFE_ID_RE.test(obj.id) ? obj.id : 'default_manikganj';
  const name =
    typeof obj.name === 'string' && obj.name.trim().length > 0
      ? obj.name.trim().slice(0, 64)
      : 'Manikganj District World';
  const version = Math.max(1, Math.min(999999, Math.round(clampFinite(obj.version, 1, 1, 999999))));
  const status = obj.status === 'published' ? 'published' : 'draft';
  const publishedVersion =
    typeof obj.publishedVersion === 'number' && Number.isFinite(obj.publishedVersion)
      ? Math.max(1, Math.round(obj.publishedVersion))
      : null;

  const rawEntities =
    obj.entities && typeof obj.entities === 'object' && !Array.isArray(obj.entities)
      ? (obj.entities as Record<string, unknown>)
      : {};

  const entities: Record<string, WorldEntity> = {};
  let count = 0;
  for (const [key, val] of Object.entries(rawEntities)) {
    if (count >= 450) break;
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    if (!SAFE_ID_RE.test(key) || !val || typeof val !== 'object' || Array.isArray(val)) continue;
    const e = val as Record<string, unknown>;
    const type = VALID_ENTITY_TYPES.has(e.type as WorldEntityType)
      ? (e.type as WorldEntityType)
      : 'market_stall';
    const category = VALID_CATEGORIES.has(e.category as WorldEntityCategory)
      ? (e.category as WorldEntityCategory)
      : 'props';
    const propsObj =
      e.props && typeof e.props === 'object' && !Array.isArray(e.props)
        ? (e.props as Record<string, unknown>)
        : {};
    const safeProps: WorldEntityProps = {};
    if (propsObj.floors !== undefined) {
      safeProps.floors = Math.round(clampFinite(propsObj.floors, 2, 1, 8));
    }
    if (propsObj.width !== undefined) {
      safeProps.width = clampFinite(propsObj.width, 12, 4, 48);
    }
    if (propsObj.depth !== undefined) {
      safeProps.depth = clampFinite(propsObj.depth, 10, 4, 40);
    }
    if (typeof propsObj.signBn === 'string') safeProps.signBn = propsObj.signBn.slice(0, 48);
    if (typeof propsObj.signEn === 'string') safeProps.signEn = propsObj.signEn.slice(0, 48);
    if (typeof propsObj.nodeId === 'string' && SAFE_ID_RE.test(propsObj.nodeId)) {
      safeProps.nodeId = propsObj.nodeId;
    }

    const colRaw =
      e.collider && typeof e.collider === 'object' && !Array.isArray(e.collider)
        ? (e.collider as Record<string, unknown>)
        : null;

    entities[key] = {
      id: key,
      name: typeof e.name === 'string' ? e.name.trim().slice(0, 64) || key : key,
      type,
      category,
      position: sanitizeVec3(e.position, [0, 0, 0], -950, 950),
      rotation: sanitizeVec3(e.rotation, [0, 0, 0], -Math.PI * 4, Math.PI * 4),
      scale: sanitizeVec3(e.scale, [1, 1, 1], 0.2, 6.0),
      visible: typeof e.visible === 'boolean' ? e.visible : true,
      locked: typeof e.locked === 'boolean' ? e.locked : false,
      protected: Boolean(e.protected),
      parentId:
        typeof e.parentId === 'string' && SAFE_ID_RE.test(e.parentId) ? e.parentId : null,
      colorTint:
        typeof e.colorTint === 'string' && SAFE_HEX_RE.test(e.colorTint) ? e.colorTint : null,
      props: safeProps,
      collider: colRaw
        ? {
            halfW: clampFinite(colRaw.halfW, 3, 0.2, 40),
            halfD: clampFinite(colRaw.halfD, 3, 0.2, 40),
          }
        : null,
    };
    count++;
  }

  const rawEnv =
    obj.environment && typeof obj.environment === 'object'
      ? (obj.environment as Record<string, unknown>)
      : {};
  const environment: EnvironmentOverride = {
    timeOfDay:
      rawEnv.timeOfDay === 'sunset' || rawEnv.timeOfDay === 'night' ? rawEnv.timeOfDay : 'day',
    weather:
      rawEnv.weather === 'cloudy' || rawEnv.weather === 'rain' ? rawEnv.weather : 'clear',
    trafficDensity:
      rawEnv.trafficDensity === 'low' || rawEnv.trafficDensity === 'high'
        ? rawEnv.trafficDensity
        : 'medium',
    fogScale: clampFinite(rawEnv.fogScale, 1.0, 0.4, 2.5),
  };

  const rawDash =
    obj.dashboard && typeof obj.dashboard === 'object'
      ? (obj.dashboard as Record<string, unknown>)
      : {};
  const dashboard: DashboardConfig = {
    showMinimap: rawDash.showMinimap !== false,
    showSpeedometer: rawDash.showSpeedometer !== false,
    showFuel: rawDash.showFuel !== false,
    showGear: rawDash.showGear !== false,
    showDamage: rawDash.showDamage !== false,
    showCameraBtn: rawDash.showCameraBtn !== false,
    showEnvBadge: rawDash.showEnvBadge !== false,
  };

  return {
    ok: true,
    doc: {
      schemaVersion: 1,
      id,
      name,
      version,
      status,
      publishedVersion,
      updatedAtIso:
        typeof obj.updatedAtIso === 'string' ? obj.updatedAtIso.slice(0, 48) : new Date().toISOString(),
      updatedByUid:
        typeof obj.updatedByUid === 'string' && SAFE_ID_RE.test(obj.updatedByUid)
          ? obj.updatedByUid
          : null,
      entities,
      environment,
      dashboard,
      roadOverrides: Array.isArray(obj.roadOverrides) ? obj.roadOverrides.slice(0, 200) : [],
      vehicleOverrides:
        obj.vehicleOverrides && typeof obj.vehicleOverrides === 'object'
          ? (obj.vehicleOverrides as Record<string, unknown>)
          : {},
      audioAssignments:
        obj.audioAssignments && typeof obj.audioAssignments === 'object'
          ? (obj.audioAssignments as Record<string, unknown>)
          : {},
      assetManifest: Array.isArray(obj.assetManifest) ? obj.assetManifest.slice(0, 200) : [],
    },
  };
}
