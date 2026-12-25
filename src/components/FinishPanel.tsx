import { useState } from 'react';
import { RotateCcw, Trophy, Check, Lock, Coins, Wrench, Share2, Sparkles, Home } from 'lucide-react';
import {
  NameAlreadyTakenError,
  normalizeDriverName,
  submitLeaderboardRun,
  type LockedDriverProfile,
} from '../firebase';
import type { ChallengeDef } from '../game/catalog';
import type { RunResult } from '../game/types';
import { formatRaceTime, formatScore } from '../game/format';

interface FinishPanelProps {
  result: RunResult;
  bestTimeMs: number | null;
  bestDriftScore: number | null;
  earnedCredits: number;
  challengeCredits: number;
  newlyCompleted: ChallengeDef[];
  doubleClaimed: boolean;
  crazyGamesReady: boolean;
  onClaimDoubleCredits: () => void;
  onOpenGarage: () => void;
  lockedProfile: LockedDriverProfile | null;
  onProfileLocked: (profile: LockedDriverProfile) => void;
  onRestart: () => void;
  onMenu: () => void;
  onOpenLeaderboard: (tab: 'time' | 'drift', highlightId?: string | null) => void;
}

const GRADE_STYLE: Record<RunResult['grade'], string> = {
  S: 'text-amber-400',
  A: 'text-emerald-400',
  B: 'text-sky-400',
  C: 'text-slate-300',
};

export function FinishPanel({
  result,
  bestTimeMs,
  bestDriftScore,
  earnedCredits,
  challengeCredits,
  newlyCompleted,
  doubleClaimed,
  crazyGamesReady,
  onClaimDoubleCredits,
  onOpenGarage,
  lockedProfile,
  onProfileLocked,
  onRestart,
  onMenu,
  onOpenLeaderboard,
}: FinishPanelProps) {
  const [driverName, setDriverName] = useState(lockedProfile?.displayName ?? '');
  const [saving, setSaving] = useState(false);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const handleSave = async () => {
    setErrorMsg(null);

    if (!lockedProfile) {
      const check = normalizeDriverName(driverName);
      if (check.error) {
        setErrorMsg(check.error);
        return;
      }
    }

    setSaving(true);
    try {
      const { entryId, profile } = await submitLeaderboardRun({
        playerName: lockedProfile ? lockedProfile.displayName : driverName,
        timeMs: result.timeMs,
        driftScore: result.driftScore,
        maxCombo: result.maxCombo,
        cleanRun: result.cleanRun,
      });
      onProfileLocked(profile);
      setDriverName(profile.displayName);
      setSavedId(entryId);
    } catch (err) {
      if (err instanceof NameAlreadyTakenError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg(
          err instanceof Error && err.message.length < 100
            ? err.message
            : 'Failed to save run to leaderboard. Please try again.',
        );
      }
    } finally {
      setSaving(false);
    }
  };

  const handleShare = async () => {
    const label = result.direction === 'uphill' ? 'Uphill' : 'Downhill';
    const text = `Mountain Drift (${label} · ${result.weatherMode}) — Time: ${formatRaceTime(result.timeMs)} | Drift: ${formatScore(result.driftScore)} | Grade ${result.grade}!`;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      // noop
    }
  };

  const isNewTimeBest = bestTimeMs !== null && result.timeMs <= bestTimeMs;
  const isNewDriftBest = bestDriftScore !== null && result.driftScore >= bestDriftScore;
  const totalShownCredits = (doubleClaimed ? earnedCredits * 2 : earnedCredits) + challengeCredits;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 p-4">
      <div className="w-full max-w-md rounded-xl border border-slate-700/80 bg-[#121a23]/96 p-5 sm:p-6 shadow-2xl max-h-[92vh] overflow-y-auto">
        {/* Title & Grade */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-3.5">
          <div>
            <p className="text-xs font-medium text-amber-400 capitalize">
              Stage Complete · {result.direction} · {result.weatherMode}
            </p>
            <h2 className="font-display text-3xl font-bold tracking-tight text-slate-100 mt-0.5">
              FINISH
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              {result.cleanRun ? 'Clean run (+300 bonus)' : 'Guardrail contact recorded'}
              {result.zoneBonusCount > 0 ? ` · ${result.zoneBonusCount} drift zone bonus` : ''}
            </p>
          </div>
          <div className="text-right">
            <span className="text-xs text-slate-400 block">Grade</span>
            <span className={`font-display text-5xl font-bold leading-none ${GRADE_STYLE[result.grade]}`}>
              {result.grade}
            </span>
          </div>
        </div>

        {/* Core metrics */}
        <div className="grid grid-cols-2 gap-4 py-3.5 border-b border-slate-800">
          <div>
            <span className="text-xs text-slate-400 block">Time</span>
            <span className="font-mono-tabular text-2xl font-bold text-slate-100">
              {formatRaceTime(result.timeMs)}
            </span>
            {isNewTimeBest && (
              <span className="block text-[11px] text-amber-400 mt-0.5">Personal Best · Ghost Saved</span>
            )}
          </div>
          <div className="text-right">
            <span className="text-xs text-slate-400 block">Drift Score</span>
            <span className="font-mono-tabular text-2xl font-bold text-amber-400">
              {formatScore(result.driftScore)}
            </span>
            {isNewDriftBest && (
              <span className="block text-[11px] text-amber-400 mt-0.5">Personal Best</span>
            )}
          </div>
        </div>

        {/* Rewards & newly completed challenges */}
        <div className="py-3 border-b border-slate-800 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300">
              <Coins className="w-4 h-4 text-amber-400" />
              Credits Earned
            </span>
            <span className="font-mono-tabular text-sm font-bold text-amber-300">
              +{totalShownCredits} CR
            </span>
          </div>

          {newlyCompleted.length > 0 && (
            <div className="space-y-1">
              {newlyCompleted.map((ch) => (
                <div
                  key={ch.id}
                  className="flex items-center justify-between rounded-md border border-emerald-500/35 bg-emerald-950/35 px-2.5 py-1.5 text-xs"
                >
                  <span className="inline-flex items-center gap-1.5 text-emerald-300 font-medium">
                    <Check className="w-3.5 h-3.5" />
                    {ch.title}
                  </span>
                  <span className="font-mono-tabular font-bold text-emerald-400">+{ch.reward} CR</span>
                </div>
              ))}
            </div>
          )}

          {crazyGamesReady && !doubleClaimed && (
            <button
              onClick={onClaimDoubleCredits}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-amber-400/50 bg-amber-500/15 py-2 text-xs font-bold text-amber-300 hover:bg-amber-500/25 transition cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Watch Ad · 2× Run Credits (+{earnedCredits} CR)
            </button>
          )}
        </div>

        <div className="flex items-center justify-between text-xs text-slate-400 py-2.5 border-b border-slate-800/80">
          <span>
            Max Combo <strong className="text-slate-200 font-mono-tabular">×{result.maxCombo}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Top Speed <strong className="text-slate-200 font-mono-tabular">{result.topSpeedKmh} km/h</strong>
          </span>
          <span aria-hidden="true">·</span>
          <button
            onClick={handleShare}
            className="inline-flex items-center gap-1 text-slate-300 hover:text-amber-300 transition cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Share2 className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Share'}
          </button>
        </div>

        {/* Submit to global leaderboard (no registration required, permanent locked name) */}
        <div className="mt-3.5">
          {savedId ? (
            <div className="flex items-center justify-between rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-3.5 py-2.5 text-sm text-emerald-300">
              <span className="inline-flex items-center gap-2 font-medium">
                <Check className="w-4 h-4" />
                Saved to leaderboard!
              </span>
              <button
                onClick={() => onOpenLeaderboard('drift', savedId)}
                className="text-xs font-semibold underline hover:text-emerald-200 cursor-pointer whitespace-nowrap"
              >
                View
              </button>
            </div>
          ) : lockedProfile ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-300">Driver Name</span>
                <span className="inline-flex items-center gap-1 text-[11px] text-amber-400">
                  <Lock className="w-3 h-3" />
                  Locked permanently
                </span>
              </div>
              <div className="flex gap-2">
                <div className="flex-1 min-w-0 flex items-center gap-2 rounded-lg border border-slate-700/80 bg-[#0b1118] px-3 py-2 text-sm font-semibold text-slate-100">
                  <span className="truncate">{lockedProfile.displayName}</span>
                </div>
                <button
                  onClick={handleSave}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 transition disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {saving ? 'Saving…' : 'Save Score'}
                </button>
              </div>
              {errorMsg && <p className="text-xs text-rose-400">{errorMsg}</p>}
            </div>
          ) : (
            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-300" htmlFor="driver-name">
                Claim Driver Name (No Sign-In Needed)
              </label>
              <div className="flex gap-2">
                <input
                  id="driver-name"
                  type="text"
                  maxLength={24}
                  value={driverName}
                  onChange={(e) => {
                    setDriverName(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !saving) handleSave();
                  }}
                  placeholder="e.g. AlexDrift"
                  className="flex-1 min-w-0 rounded-lg border border-slate-700 bg-[#0b1118] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
                />
                <button
                  onClick={handleSave}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 transition disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {saving ? 'Saving…' : 'Claim & Save'}
                </button>
              </div>
              <p className="text-[11px] text-slate-400">
                Permanent: once claimed, your name cannot be changed and nobody else can take it.
              </p>
              {errorMsg && <p className="text-xs text-rose-400">{errorMsg}</p>}
            </div>
          )}
        </div>

        {/* Bottom action buttons */}
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button
            onClick={onRestart}
            className="col-span-2 inline-flex items-center justify-center gap-2 rounded-lg bg-slate-100 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-white transition cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4" />
            Drive Again
          </button>
          <button
            onClick={onMenu}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs font-semibold text-slate-100 hover:border-amber-500/60 hover:text-amber-300 transition cursor-pointer whitespace-nowrap"
          >
            <Home className="w-3.5 h-3.5 text-amber-400" />
            Menu
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={onOpenGarage}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-2 text-xs font-semibold text-slate-100 hover:border-amber-500/60 hover:text-amber-300 transition cursor-pointer whitespace-nowrap"
            >
              <Wrench className="w-3.5 h-3.5 text-amber-400" />
              Garage
            </button>
            <button
              onClick={() => onOpenLeaderboard('time', savedId)}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-2 text-xs font-semibold text-slate-100 hover:border-amber-500/60 hover:text-amber-300 transition cursor-pointer whitespace-nowrap"
            >
              <Trophy className="w-3.5 h-3.5 text-amber-400" />
              Ranks
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
