import {
  createDefaultWorldDocument,
  validateAndSanitizeWorld,
  WorldDocument,
  WorldVersionRecord,
} from './worldTypes';

const DB_NAME = 'manikganj_admin_studio_db';
const DB_VERSION = 1;
const STORE_WORLDS = 'worlds';
const STORE_VERSIONS = 'versions';
const STORE_ASSETS = 'assets';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_WORLDS)) {
        db.createObjectStore(STORE_WORLDS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_VERSIONS)) {
        db.createObjectStore(STORE_VERSIONS, { keyPath: 'versionId' });
      }
      if (!db.objectStoreNames.contains(STORE_ASSETS)) {
        db.createObjectStore(STORE_ASSETS, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

export async function saveWorldLocal(doc: WorldDocument): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_WORLDS, 'readwrite');
    tx.objectStore(STORE_WORLDS).put(doc);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Local save failed'));
  });
}

export async function loadWorldLocal(worldId = 'default_manikganj'): Promise<WorldDocument | null> {
  try {
    const db = await openDb();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_WORLDS, 'readonly');
      const req = tx.objectStore(STORE_WORLDS).get(worldId);
      req.onsuccess = () => {
        if (!req.result) {
          resolve(null);
          return;
        }
        const check = validateAndSanitizeWorld(req.result);
        resolve(check.ok && check.doc ? check.doc : null);
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function listWorldsLocal(): Promise<Array<{ id: string; name: string; version: number; updatedAtIso: string }>> {
  try {
    const db = await openDb();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_WORLDS, 'readonly');
      const req = tx.objectStore(STORE_WORLDS).getAll();
      req.onsuccess = () => {
        const list = (req.result ?? []) as WorldDocument[];
        resolve(
          list.map((w) => ({
            id: w.id,
            name: w.name,
            version: w.version,
            updatedAtIso: w.updatedAtIso,
          }))
        );
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function saveVersionSnapshotLocal(
  doc: WorldDocument,
  label: string,
  status: 'draft' | 'published' = 'draft'
): Promise<WorldVersionRecord> {
  const rec: WorldVersionRecord = {
    versionId: `${doc.id}_v${doc.version}_${Date.now().toString(36)}`,
    worldId: doc.id,
    version: doc.version,
    label: label.slice(0, 64),
    status,
    createdAtIso: new Date().toISOString(),
    doc: structuredClone(doc),
  };
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_VERSIONS, 'readwrite');
    tx.objectStore(STORE_VERSIONS).put(rec);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Snapshot save failed'));
  });
  return rec;
}

export async function listVersionSnapshotsLocal(worldId: string): Promise<WorldVersionRecord[]> {
  try {
    const db = await openDb();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_VERSIONS, 'readonly');
      const req = tx.objectStore(STORE_VERSIONS).getAll();
      req.onsuccess = () => {
        const rows = ((req.result ?? []) as WorldVersionRecord[])
          .filter((r) => r.worldId === worldId)
          .sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso))
          .slice(0, 25);
        resolve(rows);
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function loadOrSeedDefaultWorld(): Promise<WorldDocument> {
  const existing = await loadWorldLocal('default_manikganj');
  if (existing) return existing;
  const fresh = createDefaultWorldDocument();
  try {
    await saveWorldLocal(fresh);
  } catch {
    // Proceed in memory if IndexedDB blocked
  }
  return fresh;
}
