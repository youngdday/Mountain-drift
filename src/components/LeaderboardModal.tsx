import { useEffect, useState, useCallback } from 'react';
import { X, Trophy, Timer, Flame, RefreshCw } from 'lucide-react';
import { fetchLeaderboard } from '../firebase';
import type { LeaderboardEntry } from '../game/types';
import { formatRaceTime, formatScore } from '../game/format';

interface LeaderboardModalProps {
  open: boolean;
  onClose: () => void;
  driverId: string;
  initialTab?: 'time' | 'drift';
  highlightEntryId?: string | null;
}

export function LeaderboardModal({
  open,
  onClose,
  driverId,
  initialTab = 'time',
  highlightEntryId = null,
}: LeaderboardModalProps) {
  const [tab, setTab] = useState<'time' | 'drift'>(initialTab);
  const [rows, setRows] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab, open]);

  const loadRows = useCallback(async (mode: 'time' | 'drift') => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchLeaderboard(mode, 50);
      setRows(data);
    } catch {
      setErrorMsg('Leaderboard is temporarily unavailable. Please try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    loadRows(tab);
  }, [open, tab, loadRows]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/68 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Global Leaderboard"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[84vh] flex flex-col rounded-xl border border-slate-700/80 bg-[#121a23] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Trophy className="w-5 h-5 text-amber-400 shrink-0" />
            <h2 className="font-display text-xl font-bold tracking-wide text-slate-100 whitespace-nowrap">
              Global Leaderboard
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => loadRows(tab)}
              className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-slate-100 transition cursor-pointer"
              title="Refresh"
              aria-label="Refresh leaderboard"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              onClick={onClose}
              className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-slate-100 transition cursor-pointer"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Segmented mode tabs */}
        <div className="flex items-center justify-between gap-3 px-5 py-3 border-b border-slate-800/80 bg-[#0d141c]">
          <div className="inline-flex rounded-lg bg-slate-900 p-1 gap-1">
            <button
              onClick={() => setTab('time')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition whitespace-nowrap cursor-pointer ${
                tab === 'time'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Timer className="w-3.5 h-3.5" />
              Fastest
            </button>
            <button
              onClick={() => setTab('drift')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition whitespace-nowrap cursor-pointer ${
                tab === 'drift'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Flame className="w-3.5 h-3.5" />
              Drift Score
            </button>
          </div>

          <span className="text-[11px] text-slate-400 hidden sm:inline">
            Unique locked names · No sign-in required
          </span>
        </div>

        {/* Table body */}
        <div className="flex-1 overflow-y-auto leaderboard-scroll px-5 py-3">
          {errorMsg ? (
            <div className="py-12 text-center text-sm text-rose-400">{errorMsg}</div>
          ) : loading ? (
            <div className="py-14 text-center text-sm text-slate-400">
              Loading leaderboard…
            </div>
          ) : rows.length === 0 ? (
            <div className="py-14 text-center">
              <p className="font-display text-lg font-semibold text-slate-200">
                No runs recorded yet
              </p>
              <p className="mt-1 text-sm text-slate-400">
                Be the first driver to conquer Mountain Drift!
              </p>
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 text-xs font-medium text-slate-400">
                  <th className="py-2.5 pr-2 w-10">#</th>
                  <th className="py-2.5 px-2">Driver</th>
                  <th className="py-2.5 px-2 text-right">Time</th>
                  <th className="py-2.5 px-2 text-right">Drift</th>
                  <th className="py-2.5 pl-2 text-right hidden sm:table-cell">Combo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-sm">
                {rows.map((entry, idx) => {
                  const isMine = Boolean(driverId) && entry.uid === driverId;
                  const isHighlighted = highlightEntryId === entry.id;
                  const rankColor =
                    idx === 0
                      ? 'text-amber-400 font-bold'
                      : idx === 1
                        ? 'text-slate-200 font-semibold'
                        : idx === 2
                          ? 'text-orange-400 font-semibold'
                          : 'text-slate-400';

                  return (
                    <tr
                      key={entry.id}
                      className={`transition-colors ${
                        isHighlighted
                          ? 'bg-amber-500/15'
                          : isMine
                            ? 'bg-slate-800/45'
                            : 'hover:bg-slate-800/30'
                      }`}
                    >
                      <td className={`py-2.5 pr-2 font-mono-tabular ${rankColor}`}>
                        {idx + 1}
                      </td>
                      <td className="py-2.5 px-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-medium text-slate-100 truncate max-w-[160px] sm:max-w-[220px]">
                            {entry.playerName}
                          </span>
                          {entry.cleanRun && (
                            <span className="text-[11px] text-emerald-400 whitespace-nowrap shrink-0">
                              Clean
                            </span>
                          )}
                        </div>
                      </td>
                      <td
                        className={`py-2.5 px-2 text-right font-mono-tabular whitespace-nowrap ${
                          tab === 'time' ? 'text-amber-300 font-semibold' : 'text-slate-300'
                        }`}
                      >
                        {formatRaceTime(entry.timeMs)}
                      </td>
                      <td
                        className={`py-2.5 px-2 text-right font-mono-tabular whitespace-nowrap ${
                          tab === 'drift' ? 'text-amber-300 font-semibold' : 'text-slate-300'
                        }`}
                      >
                        {formatScore(entry.driftScore)}
                      </td>
                      <td className="py-2.5 pl-2 text-right font-mono-tabular text-slate-400 hidden sm:table-cell whitespace-nowrap">
                        ×{entry.maxCombo}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Footer info */}
        <div className="border-t border-slate-800/80 px-5 py-2.5 text-xs text-slate-400 flex items-center justify-between gap-2 bg-[#0d141c]">
          <span>Top 50 live entries</span>
          <span>Mountain Drift · 1.48 km</span>
        </div>
      </div>
    </div>
  );
}
