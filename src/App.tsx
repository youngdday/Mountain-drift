import { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import {
  Volume2,
  VolumeX,
  Camera,
  RotateCcw,
  Trophy,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  Lock,
  Play,
  SlidersHorizontal,
  Smartphone,
  Crosshair,
} from 'lucide-react';
import { TrollveiEngine } from './game/engine';
import type { AssistMode, CameraMode, HudSnapshot, MinimapPoint, RunResult, TransmissionMode } from './game/types';
import { formatRaceTime, formatScore } from './game/format';
import { useTiltSteering } from './hooks/useTiltSteering';
import { LeaderboardModal } from './components/LeaderboardModal';
import { FinishPanel } from './components/FinishPanel';
import {
  fetchLockedDriverProfile,
  getCachedLockedProfile,
  getOrCreateDriverId,
  type LockedDriverProfile,
} from './firebase';

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  speedKmh: 0,
  rpmRatio: 0.14,
  gear: 1,
  elapsedMs: 0,
  driftScore: 0,
  liveDriftPoints: 0,
  liveDriftAngleDeg: 0,
  combo: 1,
  maxCombo: 1,
  isDrifting: false,
  isDitchHooking: false,
  cleanRun: true,
  progress: 0,
  distanceMeters: 0,
  totalLengthMeters: 1480,
  countdownValue: 3,
  offTrack: false,
  guardrailFlash: 0,
  wrongWay: false,
  carNormX: 0.5,
  carNormZ: 0.9,
  carHeadingRad: 0,
  nextTurnDir: 'straight',
  nextTurnSeverity: 0,
};

const CAM_LABELS: Record<CameraMode, string> = {
  chase: 'Camera: Chase',
  low: 'Camera: Low',
  hood: 'Camera: Hood',
};

const STORAGE_BEST_TIME = 'mountain_drift_best_time_ms';
const STORAGE_BEST_DRIFT = 'mountain_drift_best_drift_score';
const STORAGE_TRANSMISSION = 'mountain_drift_transmission';
const STORAGE_ASSIST = 'mountain_drift_assist';

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<TrollveiEngine | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [minimapPts, setMinimapPts] = useState<MinimapPoint[]>([]);
  const [audioOn, setAudioOn] = useState(true);
  const [cameraMode, setCameraMode] = useState<CameraMode>('chase');
  const [dockOpen, setDockOpen] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [webglLost, setWebglLost] = useState(false);

  const [transmissionMode, setTransmissionMode] = useState<TransmissionMode>(() => {
    try {
      return localStorage.getItem(STORAGE_TRANSMISSION) === 'manual' ? 'manual' : 'auto';
    } catch {
      return 'auto';
    }
  });
  const [assistMode, setAssistMode] = useState<AssistMode>(() => {
    try {
      const v = localStorage.getItem(STORAGE_ASSIST);
      return v === 'half' || v === 'off' ? v : 'full';
    } catch {
      return 'full';
    }
  });

  const [driverId] = useState<string>(() => getOrCreateDriverId());
  const [lockedProfile, setLockedProfile] = useState<LockedDriverProfile | null>(() =>
    getCachedLockedProfile(),
  );
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [leaderboardTab, setLeaderboardTab] = useState<'time' | 'drift'>('time');
  const [highlightEntryId, setHighlightEntryId] = useState<string | null>(null);
  const [finishResult, setFinishResult] = useState<RunResult | null>(null);

  const [bestTimeMs, setBestTimeMs] = useState<number | null>(() => {
    try {
      const v = localStorage.getItem(STORAGE_BEST_TIME);
      return v ? Number(v) : null;
    } catch {
      return null;
    }
  });
  const [bestDriftScore, setBestDriftScore] = useState<number | null>(() => {
    try {
      const v = localStorage.getItem(STORAGE_BEST_DRIFT);
      return v ? Number(v) : null;
    } catch {
      return null;
    }
  });

  // Hydrate locked driver profile from Firestore once on startup
  useEffect(() => {
    let active = true;
    fetchLockedDriverProfile().then((profile) => {
      if (active && profile) setLockedProfile(profile);
    });
    return () => {
      active = false;
    };
  }, []);

  // Initialize Three.js WebGL Engine once in isolated mount div
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const engine = new TrollveiEngine(el, {
      onHudUpdate: (snapshot) => {
        setHud(snapshot);
      },
      onFinish: (result) => {
        setFinishResult(result);
        setBestTimeMs((prev) => {
          const next = prev === null ? result.timeMs : Math.min(prev, result.timeMs);
          try {
            localStorage.setItem(STORAGE_BEST_TIME, String(next));
          } catch {
            // noop
          }
          return next;
        });
        setBestDriftScore((prev) => {
          const next = prev === null ? result.driftScore : Math.max(prev, result.driftScore);
          try {
            localStorage.setItem(STORAGE_BEST_DRIFT, String(next));
          } catch {
            // noop
          }
          return next;
        });
      },
      onCameraChange: (mode) => {
        setCameraMode(mode);
      },
      onWebGLContextLost: () => {
        setWebglLost(true);
      },
    });

    engineRef.current = engine;
    engine.setTransmissionMode(transmissionMode);
    engine.setAssistMode(assistMode);
    setMinimapPts(engine.getMinimapPoints());

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleSelectTransmission = useCallback((mode: TransmissionMode) => {
    setTransmissionMode(mode);
    engineRef.current?.setTransmissionMode(mode);
    try {
      localStorage.setItem(STORAGE_TRANSMISSION, mode);
    } catch {
      // noop
    }
  }, []);

  const handleSelectAssist = useCallback((mode: AssistMode) => {
    setAssistMode(mode);
    engineRef.current?.setAssistMode(mode);
    try {
      localStorage.setItem(STORAGE_ASSIST, mode);
    } catch {
      // noop
    }
  }, []);

  const handleShiftUp = useCallback(() => {
    engineRef.current?.shiftUp();
  }, []);

  const handleShiftDown = useCallback(() => {
    engineRef.current?.shiftDown();
  }, []);

  const handleStart = useCallback(() => {
    setFinishResult(null);
    setLeaderboardOpen(false);
    setSettingsOpen(false);
    engineRef.current?.startRace();
  }, []);

  const handleRestart = useCallback(() => {
    setFinishResult(null);
    engineRef.current?.restartRace();
  }, []);

  const handleToggleAudio = useCallback(() => {
    if (!engineRef.current) return;
    setAudioOn(engineRef.current.toggleAudio());
  }, []);

  const handleCycleCamera = useCallback(() => {
    if (!engineRef.current) return;
    setCameraMode(engineRef.current.cycleCamera());
  }, []);

  const handleOpenLeaderboard = useCallback((tab: 'time' | 'drift' = 'time', highlightId: string | null = null) => {
    setLeaderboardTab(tab);
    setHighlightEntryId(highlightId);
    setLeaderboardOpen(true);
  }, []);

  const setTouch = useCallback(
    (key: 'left' | 'right' | 'throttle' | 'brake' | 'handbrake', pressed: boolean) => {
      engineRef.current?.setTouchInput({ [key]: pressed });
    },
    [],
  );

  const handleTiltSteer = useCallback((val: number | null) => {
    engineRef.current?.setTiltSteer(val);
  }, []);

  const tilt = useTiltSteering(handleTiltSteer);

  const minimapPolyline = useMemo(() => {
    if (minimapPts.length === 0) return '';
    return minimapPts.map((p) => `${(p.x * 100).toFixed(1)},${(p.z * 100).toFixed(1)}`).join(' ');
  }, [minimapPts]);

  // Segmented RPM LED bar (16 ticks)
  const rpmSegments = 16;
  const activeSegments = Math.round(hud.rpmRatio * rpmSegments);

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#0f161d] text-slate-100">
      {/* Isolated WebGL Canvas Mount */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* Guardrail scrape subtle red edge flash */}
      {hud.guardrailFlash > 0.02 && (
        <div
          className="pointer-events-none absolute inset-0 z-10 border-4 border-rose-500/80 transition-opacity duration-75"
          style={{ opacity: hud.guardrailFlash * 0.7 }}
        />
      )}

      {/* WebGL Context Lost fallback */}
      {webglLost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f161d]/95 p-6 text-center">
          <div>
            <h2 className="font-display text-2xl font-bold text-amber-400">
              Graphics context lost
            </h2>
            <p className="mt-2 text-sm text-slate-300">Please reload the page to continue.</p>
            <button
              onClick={() => window.location.reload()}
              className="mt-4 rounded-lg bg-amber-500 px-5 py-2 text-sm font-bold text-slate-950 cursor-pointer"
            >
              Reload
            </button>
          </div>
        </div>
      )}

      {/* ================= TITLE SCREEN (Unobstructed 3D Live Pass) ================= */}
      {hud.phase === 'title' && (
        <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-5 sm:p-8">
          {/* Subtle top-left title lockup & top-right minimal auth */}
          <div className="flex items-start justify-between gap-4">
            <div className="pointer-events-auto">
              <p className="text-xs font-medium tracking-wide text-amber-400">
                Mountain Pass · Wet Asphalt · Sunset
              </p>
              <h1 className="font-display text-5xl sm:text-7xl font-bold tracking-tight text-white drop-shadow-[0_4px_20px_rgba(0,0,0,0.65)] leading-none mt-1">
                MOUNTAIN DRIFT
              </h1>
              <p className="mt-2.5 text-sm sm:text-base text-slate-200 max-w-md drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)]">
                One sport wagon, {hud.totalLengthMeters} meters of wet sunset mountain hairpins, and a global leaderboard for time and drift score.
              </p>
            </div>

            <div className="pointer-events-auto flex items-center gap-2 shrink-0">
              {lockedProfile ? (
                <div
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#0f161d]/82 px-3 py-2 text-xs font-medium text-slate-200 whitespace-nowrap"
                  title="Locked driver name"
                >
                  <Lock className="w-3 h-3 text-amber-400 shrink-0" />
                  <span className="max-w-[140px] truncate">{lockedProfile.displayName}</span>
                </div>
              ) : null}
              <button
                onClick={handleToggleAudio}
                className="rounded-lg border border-white/15 bg-[#0f161d]/82 p-2 text-slate-200 hover:border-amber-400/50 hover:text-amber-300 transition cursor-pointer"
                aria-label={audioOn ? 'Mute audio' : 'Enable audio'}
              >
                {audioOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Bottom-left primary actions + driving setup selector */}
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="pointer-events-auto space-y-3">
              <div className="flex items-center gap-3">
                <button
                  onClick={handleStart}
                  className="inline-flex items-center gap-2.5 rounded-lg bg-amber-500 px-7 py-3.5 font-display text-lg font-bold tracking-wide text-slate-950 shadow-lg hover:bg-amber-400 active:scale-[0.98] transition cursor-pointer whitespace-nowrap"
                >
                  <Play className="w-5 h-5 fill-slate-950" />
                  Start
                </button>
                <button
                  onClick={() => handleOpenLeaderboard('time')}
                  className="inline-flex items-center gap-2 rounded-lg border border-white/20 bg-[#0f161d]/85 px-5 py-3.5 text-sm font-semibold text-slate-100 hover:border-amber-400/60 hover:text-amber-300 transition cursor-pointer whitespace-nowrap"
                >
                  <Trophy className="w-4 h-4 text-amber-400" />
                  Leaderboard
                </button>
              </div>

              {/* Compact Transmission & Assist Setup Panel */}
              <div className="rounded-lg border border-white/15 bg-[#0f161d]/86 px-3.5 py-2.5 flex flex-wrap items-center gap-x-5 gap-y-2 w-fit">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-medium text-slate-400">Gears</span>
                  <div className="inline-flex rounded-md border border-white/12 bg-slate-950/60 p-0.5">
                    {([
                      ['auto', 'Auto'],
                      ['manual', 'Manual'],
                    ] as const).map(([val, label]) => (
                      <button
                        key={val}
                        onClick={() => handleSelectTransmission(val)}
                        className={`px-2.5 py-1 text-xs font-semibold rounded transition cursor-pointer whitespace-nowrap ${
                          transmissionMode === val
                            ? 'bg-amber-500 text-slate-950'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-medium text-slate-400">Assist</span>
                  <div className="inline-flex rounded-md border border-white/12 bg-slate-950/60 p-0.5">
                    {([
                      ['full', 'Full'],
                      ['half', '50%'],
                      ['off', 'Off'],
                    ] as const).map(([val, label]) => (
                      <button
                        key={val}
                        onClick={() => handleSelectAssist(val)}
                        className={`px-2.5 py-1 text-xs font-semibold rounded transition cursor-pointer whitespace-nowrap ${
                          assistMode === val
                            ? 'bg-amber-500 text-slate-950'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {(bestTimeMs !== null || bestDriftScore !== null) && (
                <div className="flex items-center gap-3 text-xs text-slate-200 drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]">
                  {bestTimeMs !== null && (
                    <span>
                      Best Time <strong className="font-mono-tabular text-amber-300">{formatRaceTime(bestTimeMs)}</strong>
                    </span>
                  )}
                  {bestTimeMs !== null && bestDriftScore !== null && <span aria-hidden="true">·</span>}
                  {bestDriftScore !== null && (
                    <span>
                      Best Drift <strong className="font-mono-tabular text-amber-300">{formatScore(bestDriftScore)}</strong>
                    </span>
                  )}
                </div>
              )}
            </div>

            <div className="text-xs text-slate-300/90 drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)] whitespace-nowrap">
              W A S D · Space Handbrake{transmissionMode === 'manual' ? ' · Q/E Gears' : ''} · C Camera · R Restart
            </div>
          </div>
        </div>
      )}

      {/* ================= ACTIVE RACE / COUNTDOWN HUD ================= */}
      {(hud.phase === 'countdown' || hud.phase === 'racing') && (
        <div className="pointer-events-none fixed inset-0 z-20">
          {/* Top-Left: Timer & Drift Score */}
          <div className="absolute top-4 left-4 flex flex-col gap-2">
            <div className="rounded-lg border border-white/12 bg-[#0f161d]/84 px-4 py-2.5 min-w-[168px]">
              <div className="flex items-baseline justify-between gap-4">
                <span className="text-[11px] font-medium text-slate-400">Time</span>
                <span className="text-[11px] font-mono-tabular text-slate-400">
                  {hud.distanceMeters}/{hud.totalLengthMeters} m
                </span>
              </div>
              <div className="font-mono-tabular text-2xl font-bold text-slate-100 leading-tight mt-0.5">
                {formatRaceTime(hud.elapsedMs)}
              </div>
              <div className="mt-1.5 h-1 w-full rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-amber-400 transition-all duration-100"
                  style={{ width: `${Math.round(hud.progress * 100)}%` }}
                />
              </div>
            </div>

            <div className="rounded-lg border border-white/12 bg-[#0f161d]/84 px-4 py-2 flex items-baseline justify-between gap-4">
              <span className="text-[11px] font-medium text-slate-400">Drift</span>
              <span className="font-mono-tabular text-lg font-bold text-amber-400">
                {formatScore(hud.driftScore)}
              </span>
            </div>
          </div>

          {/* Top-Center: Countdown / Turn Cue / Live Drift Counter */}
          <div className="absolute top-4 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2">
            {hud.phase === 'countdown' && (
              <div className="mt-14 font-display text-7xl sm:text-8xl font-bold text-amber-400 drop-shadow-[0_6px_24px_rgba(0,0,0,0.85)]">
                {hud.countdownValue > 0 ? hud.countdownValue : 'GO!'}
              </div>
            )}

            {hud.phase === 'racing' && hud.nextTurnDir !== 'straight' && hud.nextTurnSeverity > 0.32 && (
              <div className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/45 bg-[#0f161d]/85 px-3 py-1.5 text-amber-400">
                {hud.nextTurnDir === 'left' ? (
                  <ChevronLeft className="w-5 h-5" />
                ) : (
                  <ChevronRight className="w-5 h-5" />
                )}
                <span className="font-display text-sm font-bold tracking-wide whitespace-nowrap">
                  {hud.nextTurnSeverity > 0.72
                    ? 'HAIRPIN'
                    : hud.nextTurnDir === 'left'
                      ? 'TURN LEFT'
                      : 'TURN RIGHT'}
                </span>
              </div>
            )}

            {hud.phase === 'racing' && hud.wrongWay && (
              <div className="rounded-lg border border-rose-500/70 bg-rose-950/88 px-3.5 py-1 text-xs font-bold text-rose-200">
                WRONG WAY!
              </div>
            )}

            {hud.phase === 'racing' && hud.liveDriftPoints > 25 && (
              <div className="flex flex-col items-center mt-1">
                <div className="flex items-baseline gap-2 drop-shadow-[0_3px_14px_rgba(0,0,0,0.95)]">
                  <span className="font-display text-3xl sm:text-4xl font-bold text-amber-400 font-mono-tabular">
                    +{formatScore(hud.liveDriftPoints)}
                  </span>
                  {hud.combo > 1 && (
                    <span className="font-display text-xl font-bold text-white">
                      ×{hud.combo}
                    </span>
                  )}
                </div>
                <div className="text-xs font-mono-tabular text-slate-200 drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
                  {hud.liveDriftAngleDeg}°
                  {hud.isDitchHooking && (
                    <span className="ml-2 font-display font-bold text-emerald-400">DITCH HOOK!</span>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Top-Right: Minimap & Quick Utility Buttons */}
          <div className="absolute top-4 right-4 flex flex-col items-end gap-2">
            <div className="pointer-events-auto flex items-center gap-1.5">
              <button
                onClick={() => setSettingsOpen((v) => !v)}
                className={`rounded-lg border p-2 transition cursor-pointer ${
                  settingsOpen
                    ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                    : 'border-white/12 bg-[#0f161d]/84 text-slate-200 hover:border-amber-400/50 hover:text-amber-300'
                }`}
                title="Car settings"
                aria-label="Car settings"
              >
                <SlidersHorizontal className="w-4 h-4" />
              </button>
              <button
                onClick={handleCycleCamera}
                className="rounded-lg border border-white/12 bg-[#0f161d]/84 px-2.5 py-2 text-xs font-medium inline-flex items-center gap-1.5 text-slate-200 hover:border-amber-400/50 hover:text-amber-300 transition cursor-pointer whitespace-nowrap"
                title={`${CAM_LABELS[cameraMode]} (C)`}
                aria-label="Switch camera"
              >
                <Camera className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline capitalize">{cameraMode}</span>
              </button>
              <button
                onClick={handleToggleAudio}
                className="rounded-lg border border-white/12 bg-[#0f161d]/84 p-2 text-slate-200 hover:border-amber-400/50 hover:text-amber-300 transition cursor-pointer"
                title={audioOn ? 'Mute audio (M)' : 'Enable audio (M)'}
                aria-label="Audio"
              >
                {audioOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>
              <button
                onClick={handleRestart}
                className="rounded-lg border border-white/12 bg-[#0f161d]/84 p-2 text-slate-200 hover:border-amber-400/50 hover:text-amber-300 transition cursor-pointer"
                title="Restart (R)"
                aria-label="Restart"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
              <button
                onClick={() => handleOpenLeaderboard('time')}
                className="rounded-lg border border-white/12 bg-[#0f161d]/84 p-2 text-amber-400 hover:border-amber-400/60 transition cursor-pointer"
                title="Leaderboard"
                aria-label="Open leaderboard"
              >
                <Trophy className="w-4 h-4" />
              </button>
            </div>

            {settingsOpen && (
              <div className="pointer-events-auto rounded-lg border border-white/15 bg-[#0f161d]/92 p-3 space-y-2.5 min-w-[208px]">
                <div className="space-y-1">
                  <span className="text-[11px] font-medium text-slate-400 block">Gears</span>
                  <div className="grid grid-cols-2 gap-1 rounded-md border border-white/12 bg-slate-950/60 p-0.5">
                    {([
                      ['auto', 'Auto'],
                      ['manual', 'Manual'],
                    ] as const).map(([val, label]) => (
                      <button
                        key={val}
                        onClick={() => handleSelectTransmission(val)}
                        className={`px-2 py-1 text-xs font-semibold rounded transition cursor-pointer ${
                          transmissionMode === val
                            ? 'bg-amber-500 text-slate-950'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1">
                  <span className="text-[11px] font-medium text-slate-400 block">Assist</span>
                  <div className="grid grid-cols-3 gap-1 rounded-md border border-white/12 bg-slate-950/60 p-0.5">
                    {([
                      ['full', 'Full'],
                      ['half', '50%'],
                      ['off', 'Off'],
                    ] as const).map(([val, label]) => (
                      <button
                        key={val}
                        onClick={() => handleSelectAssist(val)}
                        className={`px-2 py-1 text-xs font-semibold rounded transition cursor-pointer ${
                          assistMode === val
                            ? 'bg-amber-500 text-slate-950'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {tilt.supported && (
                  <div className="space-y-1 pt-1 border-t border-white/10">
                    <span className="text-[11px] font-medium text-slate-400 block">Phone Tilt</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => void tilt.toggle()}
                        className={`flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded border transition cursor-pointer ${
                          tilt.enabled
                            ? 'border-amber-400 bg-amber-500 text-slate-950'
                            : 'border-white/12 bg-slate-950/60 text-slate-200 hover:border-amber-400/50'
                        }`}
                      >
                        <Smartphone className="w-3.5 h-3.5" />
                        {tilt.enabled ? 'On' : 'Off'}
                      </button>
                      {tilt.enabled && (
                        <button
                          onClick={tilt.recenter}
                          className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded border border-white/15 bg-slate-950/60 text-slate-200 hover:border-amber-400/50 transition cursor-pointer"
                          title="Re-center neutral tilt"
                        >
                          <Crosshair className="w-3.5 h-3.5" />
                          Center
                        </button>
                      )}
                    </div>
                    {tilt.error && (
                      <p className="text-[11px] text-rose-300 leading-snug">{tilt.error}</p>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Clean SVG Track Minimap */}
            {minimapPolyline && (
              <div className="hidden sm:block rounded-lg border border-white/12 bg-[#0f161d]/80 p-2 w-28 h-28">
                <svg viewBox="0 0 100 100" className="w-full h-full overflow-visible">
                  <polyline
                    points={minimapPolyline}
                    fill="none"
                    stroke="rgba(148,163,184,0.45)"
                    strokeWidth="4.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <polyline
                    points={minimapPolyline}
                    fill="none"
                    stroke="rgba(241,245,249,0.75)"
                    strokeWidth="1.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <circle
                    cx={hud.carNormX * 100}
                    cy={hud.carNormZ * 100}
                    r="4.2"
                    fill="#f59e0b"
                    stroke="#0f161d"
                    strokeWidth="1.5"
                  />
                </svg>
              </div>
            )}
          </div>

          {/* Bottom-Right: Speedometer & Segmented RPM Bar */}
          <div className="absolute bottom-4 right-4 rounded-lg border border-white/12 bg-[#0f161d]/86 px-4 py-3 min-w-[178px]">
            <div className="flex items-end justify-between gap-3">
              <div className="flex items-baseline gap-1.5">
                <span className="font-mono-tabular text-4xl font-bold leading-none text-white">
                  {hud.speedKmh}
                </span>
                <span className="text-[11px] font-medium text-slate-400">km/h</span>
              </div>
              <div className="text-right">
                <span className="block text-[10px] text-slate-400 leading-none">
                  {transmissionMode === 'manual' ? 'Manual' : 'Auto'}
                </span>
                <span className="font-display text-2xl font-bold text-amber-400 leading-none">
                  {hud.gear}
                </span>
              </div>
            </div>
            {/* Segmented RPM LED bar */}
            <div className="mt-2.5 flex items-center gap-[3px]">
              {Array.from({ length: rpmSegments }).map((_, i) => {
                const lit = i < activeSegments;
                const color =
                  i >= 13
                    ? 'bg-rose-500'
                    : i >= 10
                      ? 'bg-amber-400'
                      : 'bg-emerald-400';
                return (
                  <div
                    key={i}
                    className={`h-2 flex-1 rounded-[1px] ${lit ? color : 'bg-slate-800'}`}
                  />
                );
              })}
            </div>
          </div>

          {/* Bottom-Center: Collapsible Minimal Control Hint Dock */}
          <div className="pointer-events-auto hidden md:flex flex-col items-center absolute bottom-4 left-1/2 -translate-x-1/2">
            <button
              onClick={() => setDockOpen((v) => !v)}
              className="rounded-t-md border border-b-0 border-white/12 bg-[#0f161d]/80 px-2.5 py-0.5 text-[11px] text-slate-400 hover:text-slate-200 transition cursor-pointer inline-flex items-center gap-1"
              aria-label={dockOpen ? 'Hide controls' : 'Show controls'}
            >
              {dockOpen ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
              {dockOpen ? 'Hide' : 'Controls'}
            </button>
            {dockOpen && (
              <div className="rounded-lg border border-white/12 bg-[#0f161d]/84 px-4 py-1.5 text-xs text-slate-300 flex items-center gap-3 whitespace-nowrap">
                <span><strong className="text-slate-100">W/S</strong> Gas/Brake</span>
                <span aria-hidden="true">·</span>
                <span><strong className="text-slate-100">A/D</strong> Steer</span>
                <span aria-hidden="true">·</span>
                <span><strong className="text-amber-400">Space</strong> Handbrake</span>
                {transmissionMode === 'manual' && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span><strong className="text-amber-400">Q/E</strong> Gears</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span><strong className="text-slate-100">C</strong> Camera</span>
                <span aria-hidden="true">·</span>
                <span><strong className="text-slate-100">R</strong> Restart</span>
              </div>
            )}
          </div>

          {/* Mobile Touch Controls */}
          <div className="pointer-events-auto flex md:hidden items-end justify-between w-full px-4 pb-4 absolute bottom-0 left-0">
            <div className="flex flex-col items-start gap-2">
              {tilt.error && (
                <span className="rounded border border-rose-500/40 bg-[#0f161d]/90 px-2 py-0.5 text-[11px] text-rose-300 max-w-[190px] leading-tight">
                  {tilt.error}
                </span>
              )}
              {tilt.supported && (
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => void tilt.toggle()}
                    className={`h-8 px-2.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
                      tilt.enabled
                        ? 'border-amber-400 bg-amber-500 text-slate-950'
                        : 'border-white/20 bg-[#0f161d]/84 text-slate-200'
                    }`}
                    aria-label={tilt.enabled ? 'Disable tilt steering' : 'Enable tilt steering'}
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    {tilt.enabled ? 'Tilt On' : 'Tilt'}
                  </button>
                  {tilt.enabled && (
                    <button
                      onClick={tilt.recenter}
                      className="h-8 px-2 rounded-lg border border-white/20 bg-[#0f161d]/84 text-[11px] font-semibold text-slate-200 inline-flex items-center gap-1 cursor-pointer active:bg-amber-500/30"
                      aria-label="Re-center steering"
                    >
                      <Crosshair className="w-3.5 h-3.5" />
                      Center
                    </button>
                  )}
                </div>
              )}

              {tilt.enabled ? (
                <div className="w-[120px] h-10 rounded-xl border border-amber-400/40 bg-[#0f161d]/82 px-2.5 flex flex-col justify-center gap-1">
                  <div className="relative h-2 w-full rounded-full bg-slate-800 overflow-hidden">
                    <div className="absolute left-1/2 top-0 bottom-0 w-px bg-white/40 -translate-x-1/2" />
                    <div
                      className="absolute top-0 bottom-0 w-2.5 rounded-full bg-amber-400 -translate-x-1/2 transition-transform duration-75"
                      style={{
                        left: `${50 - tilt.tiltValue * 44}%`,
                      }}
                    />
                  </div>
                  <div className="flex justify-between text-[9px] font-medium text-slate-400 leading-none">
                    <span>L</span>
                    <span>TILT</span>
                    <span>R</span>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    onPointerDown={() => setTouch('left', true)}
                    onPointerUp={() => setTouch('left', false)}
                    onPointerLeave={() => setTouch('left', false)}
                    onPointerCancel={() => setTouch('left', false)}
                    className="w-14 h-14 rounded-xl border border-white/20 bg-[#0f161d]/82 flex items-center justify-center text-white active:bg-amber-500/40"
                    aria-label="Steer left"
                  >
                    <ChevronLeft className="w-7 h-7" />
                  </button>
                  <button
                    onPointerDown={() => setTouch('right', true)}
                    onPointerUp={() => setTouch('right', false)}
                    onPointerLeave={() => setTouch('right', false)}
                    onPointerCancel={() => setTouch('right', false)}
                    className="w-14 h-14 rounded-xl border border-white/20 bg-[#0f161d]/82 flex items-center justify-center text-white active:bg-amber-500/40"
                    aria-label="Steer right"
                  >
                    <ChevronRight className="w-7 h-7" />
                  </button>
                </div>
              )}
            </div>

            <div className="flex flex-col items-end gap-2 mb-20">
              {transmissionMode === 'manual' && (
                <div className="flex items-center gap-1.5">
                  <button
                    onPointerDown={handleShiftDown}
                    className="h-9 px-3 rounded-lg border border-white/20 bg-[#0f161d]/88 text-xs font-bold text-slate-200 active:bg-amber-500/40"
                    aria-label="Shift down"
                  >
                    − Gear
                  </button>
                  <button
                    onPointerDown={handleShiftUp}
                    className="h-9 px-3 rounded-lg border border-amber-400/55 bg-[#0f161d]/88 text-xs font-bold text-amber-400 active:bg-amber-500/40"
                    aria-label="Shift up"
                  >
                    + Gear
                  </button>
                </div>
              )}
              <div className="flex items-center gap-2">
                <button
                  onPointerDown={() => setTouch('handbrake', true)}
                  onPointerUp={() => setTouch('handbrake', false)}
                  onPointerLeave={() => setTouch('handbrake', false)}
                  onPointerCancel={() => setTouch('handbrake', false)}
                  className="h-12 px-3 rounded-xl border border-amber-500/50 bg-[#0f161d]/85 text-xs font-bold text-amber-400 active:bg-amber-500/40"
                >
                  Drift
                </button>
                <button
                  onPointerDown={() => setTouch('brake', true)}
                  onPointerUp={() => setTouch('brake', false)}
                  onPointerLeave={() => setTouch('brake', false)}
                  onPointerCancel={() => setTouch('brake', false)}
                  className="h-12 px-3 rounded-xl border border-white/20 bg-[#0f161d]/85 text-xs font-bold text-slate-200 active:bg-rose-500/40"
                >
                  Brake
                </button>
                <button
                  onPointerDown={() => setTouch('throttle', true)}
                  onPointerUp={() => setTouch('throttle', false)}
                  onPointerLeave={() => setTouch('throttle', false)}
                  onPointerCancel={() => setTouch('throttle', false)}
                  className="h-14 px-5 rounded-xl border border-amber-400/70 bg-amber-500/90 text-sm font-bold text-slate-950 active:bg-amber-400"
                >
                  Gas
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= FINISH PANEL ================= */}
      {hud.phase === 'finished' && finishResult && !leaderboardOpen && (
        <FinishPanel
          result={finishResult}
          bestTimeMs={bestTimeMs}
          bestDriftScore={bestDriftScore}
          lockedProfile={lockedProfile}
          onProfileLocked={setLockedProfile}
          onRestart={handleRestart}
          onOpenLeaderboard={(tab, hid) => handleOpenLeaderboard(tab, hid ?? null)}
        />
      )}

      {/* ================= LEADERBOARD MODAL ================= */}
      <LeaderboardModal
        open={leaderboardOpen}
        onClose={() => setLeaderboardOpen(false)}
        driverId={driverId}
        initialTab={leaderboardTab}
        highlightEntryId={highlightEntryId}
      />
    </div>
  );
}
