import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { VEHICLES } from '../data/vehicles';
import { GameSettings, LeaderboardEntry, PlayerSaveData } from '../types/game';
import { auth, db, handleFirestoreError, OperationType } from './config';

const STORAGE_KEY = 'manikganj_simulator_save_v1';

export const DEFAULT_SETTINGS: GameSettings = {
  language: 'en',
  graphics: 'medium',
  controlStyle: 'tilt',
  steeringSensitivity: 1.0,
  buttonSize: 'medium',
  cameraMode: 'close',
  orientation: 'landscape',
  timeOfDay: 'day',
  weather: 'clear',
  cameraDistance: 12.2,
  cameraHeight: 5.8,
  cameraSmoothing: 0.7,
  masterVolume: 0.78,
  engineVolume: 0.72,
  hornVolume: 0.85,
  ambientVolume: 0.45,
  sfxVolume: 0.8,
  muted: false,
  autoGear: true,
  trafficDensity: 'medium',
  simMode: 'quick',
  startUnionId: 'random',
  distanceScale: 'playable',
  tiltSteeringEnabled: true,
  tiltSensitivity: 1.0,
  tiltDeadZone: 0.06,
  tiltInvert: false,
  tiltOffsetDeg: 0,
};

export const DEFAULT_SAVE: PlayerSaveData = {
  moneyBdt: 125000,
  ownedVehicles: [VEHICLES[0].id],
  selectedVehicleId: VEHICLES[0].id,
  cabColor: VEHICLES[0].defaultCabColor,
  cargoColor: VEHICLES[0].defaultCargoColor,
  upgrades: { engine: 0, brakes: 0, fuelTank: 0 },
  completedMissionIds: [],
  recentJobKeys: [],
  completedJobTokens: [],
  jobBoardSeed: 1,
  totalDeliveries: 0,
  totalDistanceKm: 0,
  fuelPercent: 95,
  damagePercent: 0,
  lastSafePos: { x: -42, z: 2, heading: Math.PI / 2 },
  settings: DEFAULT_SETTINGS,
  updatedAtIso: new Date().toISOString(),
};

function normalizeSettings(raw?: Partial<GameSettings>): GameSettings {
  const merged: GameSettings = { ...DEFAULT_SETTINGS, ...(raw ?? {}) };
  if (raw && raw.controlStyle !== undefined) {
    if (raw.controlStyle === 'tilt') {
      merged.controlStyle = 'tilt';
      merged.tiltSteeringEnabled = true;
    } else {
      merged.tiltSteeringEnabled = false;
    }
  } else if (merged.controlStyle === 'tilt' || merged.tiltSteeringEnabled) {
    merged.controlStyle = 'tilt';
    merged.tiltSteeringEnabled = true;
  } else {
    merged.tiltSteeringEnabled = false;
  }
  return merged;
}

function sanitizeVehicleSelection(
  rawOwned: unknown,
  rawSelected: unknown
): { ownedVehicles: string[]; selectedVehicleId: string } {
  const validIds = new Set(VEHICLES.map((v) => v.id));
  const defaultIds = VEHICLES.filter((v) => v.isDefault || v.price <= 0).map((v) => v.id);
  const filtered = Array.isArray(rawOwned)
    ? rawOwned.filter((id): id is string => typeof id === 'string' && validIds.has(id))
    : [];
  const ownedVehicles = Array.from(new Set([...defaultIds, ...filtered]));
  if (ownedVehicles.length === 0) ownedVehicles.push(VEHICLES[0].id);
  const selectedVehicleId =
    typeof rawSelected === 'string' && ownedVehicles.includes(rawSelected)
      ? rawSelected
      : ownedVehicles[0];
  return { ownedVehicles, selectedVehicleId };
}

export function loadLocalSave(): PlayerSaveData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SAVE;
    const parsed = JSON.parse(raw) as Partial<PlayerSaveData>;
    const { ownedVehicles, selectedVehicleId } = sanitizeVehicleSelection(
      parsed.ownedVehicles,
      parsed.selectedVehicleId
    );
    return {
      ...DEFAULT_SAVE,
      ...parsed,
      upgrades: { ...DEFAULT_SAVE.upgrades, ...(parsed.upgrades ?? {}) },
      settings: normalizeSettings(parsed.settings),
      lastSafePos: { ...DEFAULT_SAVE.lastSafePos, ...(parsed.lastSafePos ?? {}) },
      ownedVehicles,
      selectedVehicleId,
      completedMissionIds: Array.isArray(parsed.completedMissionIds)
        ? parsed.completedMissionIds
        : [],
      recentJobKeys: Array.isArray(parsed.recentJobKeys) ? parsed.recentJobKeys : [],
      completedJobTokens: Array.isArray(parsed.completedJobTokens) ? parsed.completedJobTokens : [],
      jobBoardSeed: typeof parsed.jobBoardSeed === 'number' ? parsed.jobBoardSeed : 1,
    };
  } catch {
    return DEFAULT_SAVE;
  }
}

export function writeLocalSave(data: PlayerSaveData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

export async function saveProfileToCloud(data: PlayerSaveData): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const path = `users/${user.uid}/save/profile`;
  try {
    const payload = {
      userId: user.uid,
      moneyBdt: Math.max(0, Math.min(100000000, Math.round(data.moneyBdt))),
      selectedVehicleId: String(data.selectedVehicleId).slice(0, 64),
      cabColor: String(data.cabColor).slice(0, 16),
      cargoColor: String(data.cargoColor).slice(0, 16),
      totalDeliveries: Math.max(0, Math.min(100000, Math.round(data.totalDeliveries))),
      totalDistanceKm: Math.max(0, Math.min(1000000, Number(data.totalDistanceKm.toFixed(2)))),
      fuelPercent: Math.max(0, Math.min(100, Math.round(data.fuelPercent))),
      damagePercent: Math.max(0, Math.min(100, Math.round(data.damagePercent))),
      ownedVehicles: data.ownedVehicles.slice(0, 20),
      completedMissionIds: data.completedMissionIds.slice(0, 50),
      upgrades: data.upgrades,
      lastSafePos: data.lastSafePos,
      settings: data.settings,
      updatedAtIso: new Date().toISOString(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'users', user.uid, 'save', 'profile'), payload);

    // Also update public leaderboard entry (display name only — NO email!)
    const safeName = (user.displayName || 'Manikganj Driver').trim().slice(0, 48) || 'Manikganj Driver';
    await setDoc(doc(db, 'leaderboard', user.uid), {
      userId: user.uid,
      displayName: safeName,
      deliveries: payload.totalDeliveries,
      distanceKm: payload.totalDistanceKm,
      moneyBdt: payload.moneyBdt,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadProfileFromCloud(): Promise<PlayerSaveData | null> {
  const user = auth.currentUser;
  if (!user) return null;
  const path = `users/${user.uid}/save/profile`;
  try {
    const snap = await getDoc(doc(db, 'users', user.uid, 'save', 'profile'));
    if (!snap.exists()) return null;
    const d = snap.data() as Partial<PlayerSaveData>;
    const { ownedVehicles, selectedVehicleId } = sanitizeVehicleSelection(
      d.ownedVehicles,
      d.selectedVehicleId
    );
    return {
      ...DEFAULT_SAVE,
      ...d,
      upgrades: { ...DEFAULT_SAVE.upgrades, ...(d.upgrades ?? {}) },
      settings: normalizeSettings(d.settings),
      lastSafePos: { ...DEFAULT_SAVE.lastSafePos, ...(d.lastSafePos ?? {}) },
      ownedVehicles,
      selectedVehicleId,
      completedMissionIds: Array.isArray(d.completedMissionIds) ? d.completedMissionIds : [],
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function fetchLeaderboard(): Promise<LeaderboardEntry[]> {
  const path = 'leaderboard';
  try {
    const q = query(
      collection(db, path),
      orderBy('deliveries', 'desc'),
      limit(15)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        userId: String(data.userId ?? d.id),
        displayName: String(data.displayName ?? 'Driver'),
        deliveries: Number(data.deliveries ?? 0),
        distanceKm: Number(data.distanceKm ?? 0),
        moneyBdt: Number(data.moneyBdt ?? 0),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
