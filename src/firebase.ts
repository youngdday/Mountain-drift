import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  query,
  orderBy,
  limit,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import type { LeaderboardEntry } from './game/types';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: getOrCreateDriverId(),
      email: null,
      emailVerified: null,
      isAnonymous: true,
      tenantId: null,
      providerInfo: [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Startup connectivity probe
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
testConnection();

export const LEADERBOARD_COLLECTION = 'leaderboard';
export const DRIVER_NAMES_COLLECTION = 'driverNames';
export const DRIVERS_COLLECTION = 'drivers';

const STORAGE_DRIVER_ID = 'mountain_drift_driver_id';
const STORAGE_LOCKED_NAME = 'mountain_drift_driver_name';
const STORAGE_LOCKED_KEY = 'mountain_drift_driver_name_key';

// Synchronized verbatim with firebase-blueprint.json & firestore.rules
export const DISPLAY_NAME_REGEX = /^[a-zA-Z0-9_\-]+( [a-zA-Z0-9_\-]+)*$/;
export const NAME_KEY_REGEX = /^[a-z0-9_\-]{2,24}$/;
export const VALID_ID_REGEX = /^[a-zA-Z0-9_\-]{8,128}$/;

export interface LockedDriverProfile {
  driverId: string;
  nameKey: string;
  displayName: string;
}

export class NameAlreadyTakenError extends Error {
  constructor(message = 'That name is already taken. Please choose another name.') {
    super(message);
    this.name = 'NameAlreadyTakenError';
  }
}

export function getOrCreateDriverId(): string {
  try {
    const existing = localStorage.getItem(STORAGE_DRIVER_ID);
    if (existing && VALID_ID_REGEX.test(existing)) {
      return existing;
    }
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `drv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
    localStorage.setItem(STORAGE_DRIVER_ID, generated);
    return generated;
  } catch {
    return `drv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
  }
}

export function getCachedLockedProfile(): LockedDriverProfile | null {
  try {
    const driverId = getOrCreateDriverId();
    const displayName = localStorage.getItem(STORAGE_LOCKED_NAME);
    const nameKey = localStorage.getItem(STORAGE_LOCKED_KEY);
    if (
      displayName &&
      nameKey &&
      DISPLAY_NAME_REGEX.test(displayName) &&
      NAME_KEY_REGEX.test(nameKey)
    ) {
      return { driverId, nameKey, displayName };
    }
    return null;
  } catch {
    return null;
  }
}

function cacheLockedProfile(profile: LockedDriverProfile): void {
  try {
    localStorage.setItem(STORAGE_DRIVER_ID, profile.driverId);
    localStorage.setItem(STORAGE_LOCKED_NAME, profile.displayName);
    localStorage.setItem(STORAGE_LOCKED_KEY, profile.nameKey);
  } catch {
    // noop
  }
}

export function sanitizeDriverName(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, 24);
}

export function normalizeDriverName(raw: string): {
  displayName: string;
  nameKey: string;
  error: string | null;
} {
  const displayName = sanitizeDriverName(raw);
  if (displayName.length < 2) {
    return { displayName, nameKey: '', error: 'Name must be at least 2 characters.' };
  }
  if (!DISPLAY_NAME_REGEX.test(displayName)) {
    return {
      displayName,
      nameKey: '',
      error: 'Use only English letters, numbers, spaces, _ or -.',
    };
  }
  const nameKey = displayName.toLowerCase().replace(/ /g, '_');
  if (!NAME_KEY_REGEX.test(nameKey)) {
    return {
      displayName,
      nameKey: '',
      error: 'Name must be 2–24 characters using letters, numbers, spaces, _ or -.',
    };
  }
  return { displayName, nameKey, error: null };
}

/**
 * Loads the driver's permanently locked profile from Firestore (if already claimed)
 * so the UI always mirrors server truth and prevents renaming.
 */
export async function fetchLockedDriverProfile(): Promise<LockedDriverProfile | null> {
  const cached = getCachedLockedProfile();
  const driverId = getOrCreateDriverId();
  try {
    const snap = await getDoc(doc(db, DRIVERS_COLLECTION, driverId));
    if (!snap.exists()) {
      return cached;
    }
    const data = snap.data();
    const profile: LockedDriverProfile = {
      driverId,
      nameKey: String(data.nameKey ?? ''),
      displayName: String(data.displayName ?? ''),
    };
    if (DISPLAY_NAME_REGEX.test(profile.displayName) && NAME_KEY_REGEX.test(profile.nameKey)) {
      cacheLockedProfile(profile);
      return profile;
    }
    return cached;
  } catch {
    return cached;
  }
}

export async function fetchLeaderboard(
  mode: 'time' | 'drift',
  maxRows = 50,
): Promise<LeaderboardEntry[]> {
  try {
    const safeLimit = Math.min(Math.max(1, Math.floor(maxRows)), 50);
    const q =
      mode === 'time'
        ? query(
            collection(db, LEADERBOARD_COLLECTION),
            orderBy('timeMs', 'asc'),
            limit(safeLimit),
          )
        : query(
            collection(db, LEADERBOARD_COLLECTION),
            orderBy('driftScore', 'desc'),
            limit(safeLimit),
          );

    const snapshot = await getDocs(q);
    return snapshot.docs.map((docSnap) => {
      const data = docSnap.data();
      const createdAtVal = data.createdAt;
      const createdAtMs =
        createdAtVal && typeof createdAtVal.toMillis === 'function'
          ? createdAtVal.toMillis()
          : Date.now();
      return {
        id: docSnap.id,
        uid: String(data.uid ?? ''),
        playerName: String(data.playerName ?? 'Driver'),
        timeMs: Number(data.timeMs ?? 0),
        driftScore: Number(data.driftScore ?? 0),
        maxCombo: Number(data.maxCombo ?? 1),
        cleanRun: Boolean(data.cleanRun),
        createdAtMs,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, LEADERBOARD_COLLECTION);
  }
}

/**
 * Submits a leaderboard run WITHOUT registration or sign-in.
 * - First submission permanently claims & locks `nameKey` globally AND binds it to `driverId`.
 * - Subsequent submissions MUST use the driver's permanently locked name (enforced by Firestore rules).
 */
export async function submitLeaderboardRun(params: {
  playerName: string;
  timeMs: number;
  driftScore: number;
  maxCombo: number;
  cleanRun: boolean;
}): Promise<{ entryId: string; profile: LockedDriverProfile }> {
  const driverId = getOrCreateDriverId();
  const clampedTimeMs = Math.round(Math.min(600000, Math.max(15000, params.timeMs)));
  const clampedDriftScore = Math.round(Math.min(500000, Math.max(0, params.driftScore)));
  const clampedMaxCombo = Math.round(Math.min(20, Math.max(1, params.maxCombo)));

  // Check authoritative server state first so a driver can never rename even if localStorage was edited
  let existingProfile: LockedDriverProfile | null = null;
  try {
    const profileSnap = await getDoc(doc(db, DRIVERS_COLLECTION, driverId));
    if (profileSnap.exists()) {
      const d = profileSnap.data();
      existingProfile = {
        driverId,
        nameKey: String(d.nameKey ?? ''),
        displayName: String(d.displayName ?? ''),
      };
      cacheLockedProfile(existingProfile);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `${DRIVERS_COLLECTION}/${driverId}`);
  }

  // Case 1: Returning driver — submit directly with their permanently locked name
  if (existingProfile) {
    const entryRef = doc(collection(db, LEADERBOARD_COLLECTION));
    try {
      await setDoc(entryRef, {
        uid: existingProfile.driverId,
        nameKey: existingProfile.nameKey,
        playerName: existingProfile.displayName,
        timeMs: clampedTimeMs,
        driftScore: clampedDriftScore,
        maxCombo: clampedMaxCombo,
        cleanRun: Boolean(params.cleanRun),
        createdAt: serverTimestamp(),
      });
      return { entryId: entryRef.id, profile: existingProfile };
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, LEADERBOARD_COLLECTION);
    }
  }

  // Case 2: First-time claim — validate, verify availability, and commit atomically
  const { displayName, nameKey, error: nameError } = normalizeDriverName(params.playerName);
  if (nameError) {
    throw new Error(nameError);
  }

  const nameRef = doc(db, DRIVER_NAMES_COLLECTION, nameKey);
  try {
    const nameSnap = await getDoc(nameRef);
    if (nameSnap.exists()) {
      throw new NameAlreadyTakenError();
    }
  } catch (error) {
    if (error instanceof NameAlreadyTakenError) throw error;
    handleFirestoreError(error, OperationType.GET, `${DRIVER_NAMES_COLLECTION}/${nameKey}`);
  }

  const driverRef = doc(db, DRIVERS_COLLECTION, driverId);
  const entryRef = doc(collection(db, LEADERBOARD_COLLECTION));
  const batch = writeBatch(db);
  batch.set(nameRef, {
    nameKey,
    displayName,
    driverId,
    createdAt: serverTimestamp(),
  });
  batch.set(driverRef, {
    driverId,
    nameKey,
    displayName,
    createdAt: serverTimestamp(),
  });
  batch.set(entryRef, {
    uid: driverId,
    nameKey,
    playerName: displayName,
    timeMs: clampedTimeMs,
    driftScore: clampedDriftScore,
    maxCombo: clampedMaxCombo,
    cleanRun: Boolean(params.cleanRun),
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    const locked: LockedDriverProfile = { driverId, nameKey, displayName };
    cacheLockedProfile(locked);
    return { entryId: entryRef.id, profile: locked };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes('permission-denied') || msg.includes('PERMISSION_DENIED') || msg.includes('already-exists')) {
      throw new NameAlreadyTakenError();
    }
    handleFirestoreError(error, OperationType.WRITE, LEADERBOARD_COLLECTION);
  }
}
