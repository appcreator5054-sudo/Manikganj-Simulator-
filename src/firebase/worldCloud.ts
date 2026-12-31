import { User } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { validateAndSanitizeWorld, WorldDocument } from '../editor/worldTypes';
import { auth, db, handleFirestoreError, OperationType } from './config';

/**
 * Primary project owner email (also enforced authoritatively in firestore.rules!).
 * Client checks are purely for UI gating; Firestore rules block all unauthorized writes.
 */
export const PRIMARY_ADMIN_EMAIL = 'akashsheikh0004@gmail.com';

export async function checkIsAdmin(user: User | null): Promise<boolean> {
  if (!user || !user.emailVerified) return false;
  if (user.email?.toLowerCase() === PRIMARY_ADMIN_EMAIL.toLowerCase()) return true;
  try {
    const snap = await getDoc(doc(db, 'adminRoles', user.uid));
    return snap.exists() && snap.data()?.role === 'admin';
  } catch {
    return false;
  }
}

/** Saves an admin draft to Firestore (`worlds/draft_main`). Requires verified Admin auth. */
export async function saveWorldDraftToCloud(world: WorldDocument): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required to save drafts to cloud.');
  const docId = 'draft_main';
  const payloadJson = JSON.stringify(world);
  if (payloadJson.length > 890000) {
    throw new Error('World exceeds Firestore 900 KB document limit. Export JSON or reduce objects.');
  }
  try {
    await setDoc(doc(db, 'worlds', docId), {
      worldId: docId,
      name: world.name.slice(0, 80) || 'Manikganj World',
      version: Math.max(1, Math.round(world.version)),
      status: 'draft',
      payloadJson,
      updatedByUid: user.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `worlds/${docId}`);
  }
}

/** Publishes the current validated world to `worlds/published` for all live players. */
export async function publishWorldToCloud(world: WorldDocument): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required to publish updates.');
  const docId = 'published';
  const publishedDoc: WorldDocument = {
    ...world,
    status: 'published',
    publishedVersion: world.version,
    updatedAtIso: new Date().toISOString(),
    updatedByUid: user.uid,
  };
  const payloadJson = JSON.stringify(publishedDoc);
  if (payloadJson.length > 890000) {
    throw new Error('World exceeds Firestore 900 KB document limit.');
  }
  try {
    await setDoc(doc(db, 'worlds', docId), {
      worldId: docId,
      name: publishedDoc.name.slice(0, 80) || 'Manikganj World',
      version: Math.max(1, Math.round(publishedDoc.version)),
      status: 'published',
      payloadJson,
      updatedByUid: user.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `worlds/${docId}`);
  }
}

/** Fetches the latest published world (publicly readable by all players). */
export async function fetchPublishedWorldFromCloud(): Promise<WorldDocument | null> {
  try {
    const snap = await getDoc(doc(db, 'worlds', 'published'));
    if (!snap.exists()) return null;
    const rawJson = snap.data()?.payloadJson;
    if (typeof rawJson !== 'string') return null;
    const parsed = JSON.parse(rawJson);
    const checked = validateAndSanitizeWorld(parsed);
    return checked.ok && checked.doc ? checked.doc : null;
  } catch {
    return null;
  }
}

/** Fetches the admin's cloud draft (`worlds/draft_main`). */
export async function fetchDraftWorldFromCloud(): Promise<WorldDocument | null> {
  const user = auth.currentUser;
  if (!user) return null;
  try {
    const snap = await getDoc(doc(db, 'worlds', 'draft_main'));
    if (!snap.exists()) return null;
    const rawJson = snap.data()?.payloadJson;
    if (typeof rawJson !== 'string') return null;
    const parsed = JSON.parse(rawJson);
    const checked = validateAndSanitizeWorld(parsed);
    return checked.ok && checked.doc ? checked.doc : null;
  } catch {
    return null;
  }
}
