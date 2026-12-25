import type { CarId, CarTuningConfig, RunResult, TrackDirection, WeatherMode } from './types';

export interface CarPreset {
  id: CarId;
  name: string;
  tagline: string;
  cost: number;
  tuning: CarTuningConfig;
  stats: {
    power: number; // 1..10
    grip: number; // 1..10
    drift: number; // 1..10
  };
  defaultPaintId: string;
}

export interface PaintOption {
  id: string;
  name: string;
  swatch: string;
  hex: number;
  metalness: number;
  roughness: number;
  cost: number;
}

export interface RimOption {
  id: string;
  name: string;
  swatch: string;
  hex: number;
  innerHex: number;
  cost: number;
}

export interface CaliperOption {
  id: string;
  name: string;
  swatch: string;
  hex: number;
  cost: number;
}

export interface ChallengeDef {
  id: string;
  title: string;
  description: string;
  reward: number;
  check: (result: RunResult) => boolean;
}

export interface DriftZoneDef {
  id: string;
  name: string;
  startT: number; // downhill normalized t (0..1)
  endT: number;
  multiplier: number;
}

export const CAR_PRESETS: CarPreset[] = [
  {
    id: 'rs6',
    name: 'RS6 Avant',
    tagline: 'Balanced AWD all-rounder for clean hairpins.',
    cost: 0,
    tuning: {
      powerMult: 1.0,
      gripMult: 1.0,
      turnMult: 1.0,
      maxSpeedMs: 80,
      driftMult: 1.0,
    },
    stats: { power: 7, grip: 8, drift: 7 },
    defaultPaintId: 'nardo',
  },
  {
    id: 'drift-spec',
    name: 'RS6 Drift Spec',
    tagline: 'Loose tail, quick flicks, +15% drift multiplier.',
    cost: 1200,
    tuning: {
      powerMult: 1.06,
      gripMult: 0.82,
      turnMult: 1.16,
      maxSpeedMs: 82,
      driftMult: 1.15,
    },
    stats: { power: 8, grip: 6, drift: 10 },
    defaultPaintId: 'crimson',
  },
  {
    id: 'apex-gt',
    name: 'Apex GT Wagon',
    tagline: 'High top speed and razor corner bite for time trials.',
    cost: 2400,
    tuning: {
      powerMult: 1.15,
      gripMult: 1.14,
      turnMult: 1.08,
      maxSpeedMs: 88,
      driftMult: 1.05,
    },
    stats: { power: 10, grip: 10, drift: 8 },
    defaultPaintId: 'racing-blue',
  },
];

export const PAINT_OPTIONS: PaintOption[] = [
  { id: 'nardo', name: 'Nardo Grey', swatch: '#767d85', hex: 0x767d85, metalness: 0.54, roughness: 0.18, cost: 0 },
  { id: 'glacier', name: 'Glacier White', swatch: '#e2e8f0', hex: 0xe2e8f0, metalness: 0.35, roughness: 0.16, cost: 0 },
  { id: 'crimson', name: 'Tango Red', swatch: '#b91c1c', hex: 0xb91c1c, metalness: 0.58, roughness: 0.16, cost: 300 },
  { id: 'racing-blue', name: 'Ascari Blue', swatch: '#1d4ed8', hex: 0x1d4ed8, metalness: 0.62, roughness: 0.16, cost: 400 },
  { id: 'emerald', name: 'Sonoma Green', swatch: '#0f766e', hex: 0x0f766e, metalness: 0.58, roughness: 0.18, cost: 500 },
  { id: 'solar', name: 'Solar Gold', swatch: '#d97706', hex: 0xd97706, metalness: 0.6, roughness: 0.16, cost: 650 },
  { id: 'amethyst', name: 'Night Violet', swatch: '#6d28d9', hex: 0x6d28d9, metalness: 0.62, roughness: 0.17, cost: 800 },
  { id: 'obsidian', name: 'Mythos Black', swatch: '#181c22', hex: 0x181c22, metalness: 0.68, roughness: 0.14, cost: 900 },
];

export const RIM_OPTIONS: RimOption[] = [
  { id: 'silver', name: 'Machined Silver', swatch: '#c2c8d0', hex: 0xc2c8d0, innerHex: 0x262a31, cost: 0 },
  { id: 'bronze', name: 'Satin Bronze', swatch: '#9c7144', hex: 0x9c7144, innerHex: 0x3b2a19, cost: 350 },
  { id: 'black', name: 'Gloss Black', swatch: '#1f242c', hex: 0x1f242c, innerHex: 0x101317, cost: 350 },
  { id: 'gold', name: 'Forged Gold', swatch: '#d4a63f', hex: 0xd4a63f, innerHex: 0x453513, cost: 600 },
];

export const CALIPER_OPTIONS: CaliperOption[] = [
  { id: 'red', name: 'RS Red', swatch: '#d61f1f', hex: 0xd61f1f, cost: 0 },
  { id: 'lime', name: 'Acid Lime', swatch: '#84cc16', hex: 0x84cc16, cost: 200 },
  { id: 'gold', name: 'Ceramic Gold', swatch: '#eab308', hex: 0xeab308, cost: 250 },
  { id: 'ice', name: 'Ice Blue', swatch: '#38bdf8', hex: 0x38bdf8, cost: 250 },
];

export const WEATHER_OPTIONS: { id: WeatherMode; label: string }[] = [
  { id: 'sunset', label: 'Sunset' },
  { id: 'day', label: 'Day' },
  { id: 'night', label: 'Night' },
];

export const DIRECTION_OPTIONS: { id: TrackDirection; label: string }[] = [
  { id: 'downhill', label: 'Downhill' },
  { id: 'uphill', label: 'Uphill' },
];

export const CHECKPOINT_FRACTIONS = [0.33, 0.66];

export const DRIFT_ZONES: DriftZoneDef[] = [
  { id: 'zone-1', name: 'Hairpin 1', startT: 0.25, endT: 0.36, multiplier: 1.5 },
  { id: 'zone-2', name: 'Hairpin 2', startT: 0.48, endT: 0.56, multiplier: 1.5 },
  { id: 'zone-3', name: 'Switchback', startT: 0.72, endT: 0.83, multiplier: 1.5 },
];

export const CHALLENGES: ChallengeDef[] = [
  {
    id: 'clean_run',
    title: 'Clean Run',
    description: 'Finish a stage with zero guardrail contact.',
    reward: 400,
    check: (r) => r.cleanRun,
  },
  {
    id: 'combo_5',
    title: 'Chain Master',
    description: 'Reach a ×5 drift multiplier in a single run.',
    reward: 350,
    check: (r) => r.maxCombo >= 5,
  },
  {
    id: 'drift_5k',
    title: 'Slide King',
    description: 'Score 5,000+ drift points in one run.',
    reward: 500,
    check: (r) => r.driftScore >= 5000,
  },
  {
    id: 'speed_200',
    title: 'Autobahn',
    description: 'Hit 200+ km/h during a stage.',
    reward: 300,
    check: (r) => r.topSpeedKmh >= 200,
  },
  {
    id: 'night_clean',
    title: 'Midnight Runner',
    description: 'Finish cleanly in Night mode.',
    reward: 600,
    check: (r) => r.weatherMode === 'night' && r.cleanRun,
  },
  {
    id: 'uphill_win',
    title: 'Touge Climber',
    description: 'Complete the Uphill climb.',
    reward: 450,
    check: (r) => r.direction === 'uphill',
  },
];

export function computeRunCredits(result: RunResult): number {
  const gradeBonus = result.grade === 'S' ? 280 : result.grade === 'A' ? 200 : result.grade === 'B' ? 140 : 90;
  const driftBonus = Math.min(450, Math.round(result.driftScore * 0.05));
  const cleanBonus = result.cleanRun ? 100 : 0;
  const zoneBonus = Math.min(180, result.zoneBonusCount * 45);
  return gradeBonus + driftBonus + cleanBonus + zoneBonus;
}

export function getCarPreset(id: CarId): CarPreset {
  return CAR_PRESETS.find((c) => c.id === id) ?? CAR_PRESETS[0];
}

export function getPaintOption(id: string): PaintOption {
  return PAINT_OPTIONS.find((p) => p.id === id) ?? PAINT_OPTIONS[0];
}

export function getRimOption(id: string): RimOption {
  return RIM_OPTIONS.find((r) => r.id === id) ?? RIM_OPTIONS[0];
}

export function getCaliperOption(id: string): CaliperOption {
  return CALIPER_OPTIONS.find((c) => c.id === id) ?? CALIPER_OPTIONS[0];
}
