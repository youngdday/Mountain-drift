import { useState } from 'react';
import { X, Check, Lock, Coins, Sparkles, Trophy, Play } from 'lucide-react';
import {
  CALIPER_OPTIONS,
  CAR_PRESETS,
  CHALLENGES,
  PAINT_OPTIONS,
  RIM_OPTIONS,
} from '../game/catalog';
import type { PlayerSaveState } from '../game/storage';
import type { CarId } from '../game/types';

type GarageTab = 'cars' | 'paint' | 'rims' | 'calipers' | 'challenges';

interface GarageModalProps {
  open: boolean;
  onClose: () => void;
  save: PlayerSaveState;
  onSelectOrBuyCar: (id: CarId) => void;
  onSelectOrBuyPaint: (id: string) => void;
  onSelectOrBuyRim: (id: string) => void;
  onSelectOrBuyCaliper: (id: string) => void;
  crazyGamesReady: boolean;
  onWatchAdForCredits: () => void;
}

export function GarageModal({
  open,
  onClose,
  save,
  onSelectOrBuyCar,
  onSelectOrBuyPaint,
  onSelectOrBuyRim,
  onSelectOrBuyCaliper,
  crazyGamesReady,
  onWatchAdForCredits,
}: GarageModalProps) {
  const [tab, setTab] = useState<GarageTab>('cars');

  if (!open) return null;

  const tabs: { id: GarageTab; label: string }[] = [
    { id: 'cars', label: 'Cars' },
    { id: 'paint', label: 'Paint' },
    { id: 'rims', label: 'Rims' },
    { id: 'calipers', label: 'Calipers' },
    { id: 'challenges', label: `Goals (${save.completedChallenges.length}/${CHALLENGES.length})` },
  ];

  const renderStatBar = (label: string, val: number) => (
    <div className="flex items-center gap-2 text-[11px]">
      <span className="w-10 text-slate-400">{label}</span>
      <div className="flex-1 h-1.5 rounded-full bg-slate-800 overflow-hidden">
        <div
          className="h-full bg-amber-400 rounded-full transition-all"
          style={{ width: `${Math.min(100, val * 10)}%` }}
        />
      </div>
      <span className="w-5 text-right font-mono-tabular text-slate-300">{val}</span>
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/62 p-4">
      <div className="w-full max-w-2xl rounded-xl border border-slate-700/80 bg-[#121a23]/97 shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-800">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-tight text-slate-100 leading-none">
              GARAGE
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Customize your build and unlock tunes with earned credits.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/12 px-3 py-1.5 text-sm font-mono-tabular font-bold text-amber-300">
              <Coins className="w-4 h-4 text-amber-400" />
              {save.credits.toLocaleString()} CR
            </div>
            <button
              onClick={onClose}
              className="rounded-lg border border-slate-700 p-1.5 text-slate-300 hover:border-amber-400/50 hover:text-white transition cursor-pointer"
              aria-label="Close garage"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1 px-5 pt-3 pb-2 border-b border-slate-800/80 overflow-x-auto">
          {tabs.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition whitespace-nowrap cursor-pointer ${
                tab === t.id
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-3 flex-1">
          {tab === 'cars' && (
            <div className="grid sm:grid-cols-3 gap-3">
              {CAR_PRESETS.map((car) => {
                const unlocked = save.unlockedCars.includes(car.id);
                const equipped = save.selectedCar === car.id;
                const canAfford = save.credits >= car.cost;
                return (
                  <div
                    key={car.id}
                    className={`rounded-xl border p-4 flex flex-col justify-between gap-3 transition ${
                      equipped
                        ? 'border-amber-400 bg-amber-500/10'
                        : 'border-slate-700/80 bg-[#0d141c]'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-display text-base font-bold text-slate-100 leading-tight">
                          {car.name}
                        </h3>
                        {equipped && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-400">
                            <Check className="w-3 h-3" /> Active
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-400 mt-1">{car.tagline}</p>
                      <div className="space-y-1.5 mt-3">
                        {renderStatBar('Power', car.stats.power)}
                        {renderStatBar('Grip', car.stats.grip)}
                        {renderStatBar('Drift', car.stats.drift)}
                      </div>
                    </div>
                    <button
                      onClick={() => onSelectOrBuyCar(car.id)}
                      disabled={!unlocked && !canAfford}
                      className={`w-full rounded-lg py-2 text-xs font-bold transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                        equipped
                          ? 'bg-slate-800 text-amber-300 border border-amber-400/40'
                          : unlocked
                            ? 'bg-slate-100 text-slate-950 hover:bg-white'
                            : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                      }`}
                    >
                      {equipped
                        ? 'Equipped'
                        : unlocked
                          ? 'Equip'
                          : `Unlock · ${car.cost.toLocaleString()} CR`}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'paint' && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {PAINT_OPTIONS.map((opt) => {
                const unlocked = save.unlockedPaints.includes(opt.id);
                const equipped = save.selectedPaint === opt.id;
                const canAfford = save.credits >= opt.cost;
                return (
                  <button
                    key={opt.id}
                    onClick={() => onSelectOrBuyPaint(opt.id)}
                    disabled={!unlocked && !canAfford}
                    className={`rounded-xl border p-3 text-left transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                      equipped
                        ? 'border-amber-400 bg-amber-500/12'
                        : 'border-slate-700/80 bg-[#0d141c] hover:border-slate-500'
                    }`}
                  >
                    <div
                      className="h-12 w-full rounded-lg border border-white/15 shadow-inner mb-2.5"
                      style={{ backgroundColor: opt.swatch }}
                    />
                    <div className="text-xs font-semibold text-slate-100 truncate">{opt.name}</div>
                    <div className="mt-1 text-[11px] font-mono-tabular flex items-center gap-1">
                      {equipped ? (
                        <span className="text-amber-400 inline-flex items-center gap-1">
                          <Check className="w-3 h-3" /> Active
                        </span>
                      ) : unlocked ? (
                        <span className="text-emerald-400">Owned</span>
                      ) : (
                        <span className={canAfford ? 'text-amber-300' : 'text-slate-500'}>
                          <Lock className="w-3 h-3 inline mr-0.5" />
                          {opt.cost} CR
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {tab === 'rims' && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {RIM_OPTIONS.map((opt) => {
                const unlocked = save.unlockedRims.includes(opt.id);
                const equipped = save.selectedRim === opt.id;
                const canAfford = save.credits >= opt.cost;
                return (
                  <button
                    key={opt.id}
                    onClick={() => onSelectOrBuyRim(opt.id)}
                    disabled={!unlocked && !canAfford}
                    className={`rounded-xl border p-3 text-left transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                      equipped
                        ? 'border-amber-400 bg-amber-500/12'
                        : 'border-slate-700/80 bg-[#0d141c] hover:border-slate-500'
                    }`}
                  >
                    <div className="flex items-center justify-center h-12 mb-2.5">
                      <div
                        className="w-11 h-11 rounded-full border-4 shadow-md"
                        style={{
                          borderColor: opt.swatch,
                          backgroundColor: '#0b0e13',
                        }}
                      />
                    </div>
                    <div className="text-xs font-semibold text-slate-100 truncate">{opt.name}</div>
                    <div className="mt-1 text-[11px] font-mono-tabular">
                      {equipped ? (
                        <span className="text-amber-400 inline-flex items-center gap-1">
                          <Check className="w-3 h-3" /> Active
                        </span>
                      ) : unlocked ? (
                        <span className="text-emerald-400">Owned</span>
                      ) : (
                        <span className={canAfford ? 'text-amber-300' : 'text-slate-500'}>
                          <Lock className="w-3 h-3 inline mr-0.5" />
                          {opt.cost} CR
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {tab === 'calipers' && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {CALIPER_OPTIONS.map((opt) => {
                const unlocked = save.unlockedCalipers.includes(opt.id);
                const equipped = save.selectedCaliper === opt.id;
                const canAfford = save.credits >= opt.cost;
                return (
                  <button
                    key={opt.id}
                    onClick={() => onSelectOrBuyCaliper(opt.id)}
                    disabled={!unlocked && !canAfford}
                    className={`rounded-xl border p-3 text-left transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                      equipped
                        ? 'border-amber-400 bg-amber-500/12'
                        : 'border-slate-700/80 bg-[#0d141c] hover:border-slate-500'
                    }`}
                  >
                    <div className="flex items-center justify-center h-12 mb-2.5">
                      <div
                        className="w-9 h-9 rounded-md border border-white/20 shadow"
                        style={{ backgroundColor: opt.swatch }}
                      />
                    </div>
                    <div className="text-xs font-semibold text-slate-100 truncate">{opt.name}</div>
                    <div className="mt-1 text-[11px] font-mono-tabular">
                      {equipped ? (
                        <span className="text-amber-400 inline-flex items-center gap-1">
                          <Check className="w-3 h-3" /> Active
                        </span>
                      ) : unlocked ? (
                        <span className="text-emerald-400">Owned</span>
                      ) : (
                        <span className={canAfford ? 'text-amber-300' : 'text-slate-500'}>
                          <Lock className="w-3 h-3 inline mr-0.5" />
                          {opt.cost} CR
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {tab === 'challenges' && (
            <div className="grid sm:grid-cols-2 gap-2.5">
              {CHALLENGES.map((ch) => {
                const done = save.completedChallenges.includes(ch.id);
                return (
                  <div
                    key={ch.id}
                    className={`rounded-xl border p-3.5 flex items-start justify-between gap-3 ${
                      done
                        ? 'border-emerald-500/45 bg-emerald-950/28'
                        : 'border-slate-700/80 bg-[#0d141c]'
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-1.5">
                        {done ? (
                          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                        ) : (
                          <Trophy className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                        )}
                        <h3 className="text-sm font-semibold text-slate-100">{ch.title}</h3>
                      </div>
                      <p className="text-xs text-slate-400 mt-1">{ch.description}</p>
                    </div>
                    <span
                      className={`shrink-0 font-mono-tabular text-xs font-bold ${
                        done ? 'text-emerald-400' : 'text-amber-400'
                      }`}
                    >
                      {done ? 'DONE' : `+${ch.reward} CR`}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-t border-slate-800 bg-[#0d141c]">
          {crazyGamesReady ? (
            <button
              onClick={onWatchAdForCredits}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/50 bg-amber-500/15 px-3.5 py-2 text-xs font-bold text-amber-300 hover:bg-amber-500/25 transition cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Watch Ad · +300 CR
            </button>
          ) : (
            <span className="text-xs text-slate-400">
              Complete stages &amp; hairpin drift zones to earn more credits.
            </span>
          )}
          <button
            onClick={onClose}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 transition cursor-pointer whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5 fill-slate-950" />
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
