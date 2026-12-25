import type { CarId, GhostFrame, TrackDirection, WeatherMode } from './types';

export interface PlayerSaveState {
  credits: number;
  unlockedCars: CarId[];
  unlockedPaints: string[];
  unlockedRims: string[];
  unlockedCalipers: string[];
  selectedCar: CarId;
  selectedPaint: string;
  selectedRim: string;
  selectedCaliper: string;
  weatherMode: WeatherMode;
  direction: TrackDirection;
  ghostEnabled: boolean;
  completedChallenges: string[];
  bestTimes: Partial<Record<TrackDirection, number>>;
  bestDrifts: Partial<Record<TrackDirection, number>>;
  bestSplits: Partial<Record<TrackDirection, number[]>>;
}

const SAVE_KEY = 'mountain_drift_save_v1';
const GHOST_PREFIX = 'mountain_drift_ghost_v1_';
const LEGACY_BEST_TIME = 'mountain_drift_best_time_ms';
const LEGACY_BEST_DRIFT = 'mountain_drift_best_drift_score';

export function getDefaultSaveState(): PlayerSaveState {
  let legacyTime: number | null = null;
  let legacyDrift: number | null = null;
  try {
    const t = localStorage.getItem(LEGACY_BEST_TIME);
    const d = localStorage.getItem(LEGACY_BEST_DRIFT);
    if (t) legacyTime = Number(t);
    if (d) legacyDrift = Number(d);
  } catch {
    // noop
  }
  return {
    credits: 300, // friendly starter credits so players can immediately customize
    unlockedCars: ['rs6'],
    unlockedPaints: ['nardo', 'glacier'],
    unlockedRims: ['silver'],
    unlockedCalipers: ['red'],
    selectedCar: 'rs6',
    selectedPaint: 'nardo',
    selectedRim: 'silver',
    selectedCaliper: 'red',
    weatherMode: 'sunset',
    direction: 'downhill',
    ghostEnabled: true,
    completedChallenges: [],
    bestTimes: legacyTime ? { downhill: legacyTime } : {},
    bestDrifts: legacyDrift ? { downhill: legacyDrift } : {},
    bestSplits: {},
  };
}

export function loadSaveState(): PlayerSaveState {
  const fallback = getDefaultSaveState();
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PlayerSaveState>;
    return {
      ...fallback,
      ...parsed,
      unlockedCars: Array.isArray(parsed.unlockedCars) && parsed.unlockedCars.length > 0 ? parsed.unlockedCars : fallback.unlockedCars,
      unlockedPaints: Array.isArray(parsed.unlockedPaints) && parsed.unlockedPaints.length > 0 ? parsed.unlockedPaints : fallback.unlockedPaints,
      unlockedRims: Array.isArray(parsed.unlockedRims) && parsed.unlockedRims.length > 0 ? parsed.unlockedRims : fallback.unlockedRims,
      unlockedCalipers: Array.isArray(parsed.unlockedCalipers) && parsed.unlockedCalipers.length > 0 ? parsed.unlockedCalipers : fallback.unlockedCalipers,
      completedChallenges: Array.isArray(parsed.completedChallenges) ? parsed.completedChallenges : [],
      bestTimes: parsed.bestTimes && typeof parsed.bestTimes === 'object' ? parsed.bestTimes : fallback.bestTimes,
      bestDrifts: parsed.bestDrifts && typeof parsed.bestDrifts === 'object' ? parsed.bestDrifts : fallback.bestDrifts,
      bestSplits: parsed.bestSplits && typeof parsed.bestSplits === 'object' ? parsed.bestSplits : {},
    };
  } catch {
    return fallback;
  }
}

export function persistSaveState(state: PlayerSaveState): void {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
    if (typeof state.bestTimes.downhill === 'number') {
      localStorage.setItem(LEGACY_BEST_TIME, String(state.bestTimes.downhill));
    }
    if (typeof state.bestDrifts.downhill === 'number') {
      localStorage.setItem(LEGACY_BEST_DRIFT, String(state.bestDrifts.downhill));
    }
  } catch {
    // storage full or unavailable
  }
}

export function loadGhostRecording(direction: TrackDirection): GhostFrame[] | null {
  try {
    const raw = localStorage.getItem(`${GHOST_PREFIX}${direction}`);
    if (!raw) return null;
    const arr = JSON.parse(raw) as number[][];
    if (!Array.isArray(arr) || arr.length < 4) return null;
    return arr.map((f) => ({
      t: f[0],
      x: f[1],
      y: f[2],
      z: f[3],
      yaw: f[4],
      roll: f[5] ?? 0,
      pitch: f[6] ?? 0,
      steer: f[7] ?? 0,
    }));
  } catch {
    return null;
  }
}

export function saveGhostRecording(direction: TrackDirection, frames: GhostFrame[]): void {
  if (frames.length < 4) return;
  try {
    // Compact rounded tuple format keeps a full 60s run under ~18 KB
    const compact = frames.map((f) => [
      Math.round(f.t),
      Math.round(f.x * 100) / 100,
      Math.round(f.y * 100) / 100,
      Math.round(f.z * 100) / 100,
      Math.round(f.yaw * 1000) / 1000,
      Math.round(f.roll * 1000) / 1000,
      Math.round(f.pitch * 1000) / 1000,
      Math.round(f.steer * 100) / 100,
    ]);
    localStorage.setItem(`${GHOST_PREFIX}${direction}`, JSON.stringify(compact));
  } catch {
    // quota safe
  }
}
