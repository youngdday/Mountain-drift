export type GamePhase = 'title' | 'countdown' | 'racing' | 'finished';

export type CameraMode = 'chase' | 'low' | 'hood';

export type TransmissionMode = 'auto' | 'manual';

export type AssistMode = 'full' | 'half' | 'off';

export type WeatherMode = 'sunset' | 'day' | 'night';

export type TrackDirection = 'downhill' | 'uphill';

export type CarId = 'rs6' | 'drift-spec' | 'apex-gt';

export interface CarStyleConfig {
  paintHex: number;
  paintMetalness: number;
  paintRoughness: number;
  rimHex: number;
  innerRimHex: number;
  caliperHex: number;
}

export interface CarTuningConfig {
  powerMult: number;
  gripMult: number;
  turnMult: number;
  maxSpeedMs: number;
  driftMult: number;
}

export interface GhostFrame {
  t: number; // ms since race start
  x: number;
  y: number;
  z: number;
  yaw: number;
  roll: number;
  pitch: number;
  steer: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  speedKmh: number;
  rpmRatio: number; // 0..1
  gear: number; // -1 = R, 0 = N, 1..5
  elapsedMs: number;
  driftScore: number;
  liveDriftPoints: number;
  liveDriftAngleDeg: number;
  combo: number;
  maxCombo: number;
  isDrifting: boolean;
  isDitchHooking: boolean;
  isInDriftZone: boolean;
  driftZoneName: string | null;
  cleanRun: boolean;
  progress: number; // 0..1
  distanceMeters: number;
  totalLengthMeters: number;
  countdownValue: number; // 3, 2, 1, 0 (GO)
  offTrack: boolean;
  guardrailFlash: number; // 0..1
  wrongWay: boolean;
  carNormX: number; // for minimap 0..1
  carNormZ: number; // for minimap 0..1
  carHeadingRad: number;
  nextTurnDir: 'left' | 'right' | 'straight';
  nextTurnSeverity: number; // 0..1
  splitFlashText: string | null;
  splitDeltaMs: number | null; // negative = ahead of PB, positive = behind
  splitFlashTimer: number; // 0..1
  ghostActive: boolean;
  weatherMode: WeatherMode;
  direction: TrackDirection;
}

export interface RunResult {
  timeMs: number;
  driftScore: number;
  maxCombo: number;
  cleanRun: boolean;
  topSpeedKmh: number;
  grade: 'S' | 'A' | 'B' | 'C';
  direction: TrackDirection;
  weatherMode: WeatherMode;
  splitsMs: number[];
  zoneBonusCount: number;
}

export interface LeaderboardEntry {
  id: string;
  uid: string;
  playerName: string;
  timeMs: number;
  driftScore: number;
  maxCombo: number;
  cleanRun: boolean;
  createdAtMs: number;
}

export interface MinimapPoint {
  x: number;
  z: number;
}

export interface TouchInputState {
  left: boolean;
  right: boolean;
  throttle: boolean;
  brake: boolean;
  handbrake: boolean;
}
