'use client';

import React, { useState } from 'react';
import { formatSecondsClock } from '@/lib/recipeEngine';

export interface ActiveTimerItem {
  id: string;
  label: string;
  stepNumber: number;
  totalSeconds: number;
  remainingSeconds: number;
  isRunning: boolean;
  reminderMinutes: number;
  earlyAlertTriggered: boolean;
  finishedAlertTriggered: boolean;
}

interface ActiveTimersPanelProps {
  timers: ActiveTimerItem[];
  darkMode: boolean;
  onToggleTimer: (id: string) => void;
  onResetTimer: (id: string) => void;
  onRemoveTimer: (id: string) => void;
  onUpdateReminder: (id: string, reminderMinutes: number) => void;
  onAddCustomTimer: (label: string, totalSeconds: number, reminderMinutes: number) => void;
}

export function ActiveTimersPanel({
  timers,
  darkMode,
  onToggleTimer,
  onResetTimer,
  onRemoveTimer,
  onUpdateReminder,
  onAddCustomTimer,
}: ActiveTimersPanelProps) {
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [customLabel, setCustomLabel] = useState('');
  const [customMinutes, setCustomMinutes] = useState('10');
  const [customSeconds, setCustomSeconds] = useState('0');
  const [customReminder, setCustomReminder] = useState(1);

  const handleCreateCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const mins = Math.max(0, parseInt(customMinutes || '0', 10) || 0);
    const secs = Math.max(0, Math.min(59, parseInt(customSeconds || '0', 10) || 0));
    const total = mins * 60 + secs;
    if (total <= 0) return;

    const finalLabel =
      customLabel.trim() ||
      (mins > 0 && secs > 0
        ? mins + ' דק׳ ו-' + secs + ' שנ׳'
        : mins > 0
        ? mins + ' דקות'
        : secs + ' שניות');

    onAddCustomTimer(finalLabel, total, customReminder);
    setCustomLabel('');
    setShowCustomForm(false);
  };

  return (
    <div
      className={
        'rounded-2xl border p-3.5 shadow-sm transition-all ' +
        (darkMode
          ? 'bg-slate-900/95 border-amber-700/50 text-slate-100'
          : 'bg-gradient-to-l from-amber-50 to-orange-50/80 border-amber-300/80 text-stone-900')
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="w-7 h-7 rounded-xl bg-amber-500 text-white flex items-center justify-center text-sm shadow-sm">
            ⏱️
          </span>
          <div>
            <h2 className="text-xs sm:text-sm font-extrabold text-amber-800 dark:text-amber-300">
              מרכז טיימרים למצב בישול {timers.length > 0 ? '(' + timers.length + ' פעילים)' : ''}
            </h2>
            <p className="text-[11px] opacity-75">
              הפעל טיימר מתוך שלבי המתכון או צור טיימר אישי משלך
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowCustomForm((prev) => !prev)}
          className={
            'px-3 py-1.5 rounded-xl text-xs font-bold transition-all shadow-sm flex items-center gap-1.5 ' +
            (showCustomForm
              ? 'bg-stone-600 text-white'
              : 'bg-amber-500 hover:bg-amber-600 text-white')
          }
        >
          {showCustomForm ? '✕ סגור' : '➕ צור טיימר משלך'}
        </button>
      </div>

      {showCustomForm && (
        <form
          onSubmit={handleCreateCustom}
          className={
            'mt-3 p-3 rounded-xl border grid grid-cols-1 sm:grid-cols-12 gap-2 items-end ' +
            (darkMode ? 'bg-slate-800/90 border-slate-700' : 'bg-white border-amber-200')
          }
        >
          <div className="sm:col-span-4">
            <label className="text-[11px] font-bold block mb-1">שם הטיימר (אופציונלי)</label>
            <input
              type="text"
              value={customLabel}
              onChange={(e) => setCustomLabel(e.target.value)}
              placeholder="למשל: התפחת בצק / מנוחה לבשר"
              className={
                'w-full px-2.5 py-1.5 rounded-lg border text-xs ' +
                (darkMode ? 'bg-slate-900 border-slate-600 text-white' : 'bg-stone-50 border-stone-300')
              }
            />
          </div>

          <div className="sm:col-span-2">
            <label className="text-[11px] font-bold block mb-1">דקות</label>
            <input
              type="number"
              min="0"
              max="999"
              value={customMinutes}
              onChange={(e) => setCustomMinutes(e.target.value)}
              className={
                'w-full px-2.5 py-1.5 rounded-lg border text-xs text-center font-bold ' +
                (darkMode ? 'bg-slate-900 border-slate-600 text-white' : 'bg-stone-50 border-stone-300')
              }
            />
          </div>

          <div className="sm:col-span-2">
            <label className="text-[11px] font-bold block mb-1">שניות</label>
            <input
              type="number"
              min="0"
              max="59"
              value={customSeconds}
              onChange={(e) => setCustomSeconds(e.target.value)}
              className={
                'w-full px-2.5 py-1.5 rounded-lg border text-xs text-center font-bold ' +
                (darkMode ? 'bg-slate-900 border-slate-600 text-white' : 'bg-stone-50 border-stone-300')
              }
            />
          </div>

          <div className="sm:col-span-2">
            <label className="text-[11px] font-bold block mb-1">🔔 תזכורת</label>
            <select
              value={customReminder}
              onChange={(e) => setCustomReminder(Number(e.target.value))}
              className={
                'w-full px-2 py-1.5 rounded-lg border text-xs ' +
                (darkMode ? 'bg-slate-900 border-slate-600 text-white' : 'bg-stone-50 border-stone-300')
              }
            >
              <option value={0}>ללא</option>
              <option value={1}>1 דק׳ לפני</option>
              <option value={2}>2 דק׳ לפני</option>
              <option value={3}>3 דק׳ לפני</option>
              <option value={5}>5 דק׳ לפני</option>
            </select>
          </div>

          <div className="sm:col-span-2">
            <button
              type="submit"
              className="w-full py-1.5 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow-sm"
            >
              ▶ הפעל
            </button>
          </div>
        </form>
      )}

      {timers.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 mt-3">
          {timers.map((timer) => {
            const isFinished = timer.remainingSeconds === 0;
            const isWarning =
              !isFinished &&
              timer.reminderMinutes > 0 &&
              timer.remainingSeconds <= timer.reminderMinutes * 60;

            return (
              <div
                key={timer.id}
                className={
                  'rounded-xl border p-3 flex flex-col justify-between gap-2 transition-all shadow-sm ' +
                  (isFinished
                    ? 'bg-red-500/15 border-red-500 animate-pulse'
                    : isWarning
                    ? 'bg-amber-500/20 border-amber-500'
                    : darkMode
                    ? 'bg-slate-800 border-slate-700'
                    : 'bg-white border-amber-200')
                }
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold opacity-75 truncate">
                      {timer.stepNumber > 0 ? 'שלב ' + timer.stepNumber : 'טיימר אישי'} • {timer.label}
                    </div>
                    <div
                      dir="ltr"
                      className={
                        'text-2xl font-mono font-extrabold tracking-tight ' +
                        (isFinished ? 'text-red-500' : 'text-amber-600 dark:text-amber-400')
                      }
                    >
                      {formatSecondsClock(timer.remainingSeconds)}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onToggleTimer(timer.id)}
                      className="px-2.5 py-1 rounded-lg text-xs font-bold bg-amber-500 hover:bg-amber-600 text-white shadow-sm"
                    >
                      {timer.isRunning ? 'השהה' : isFinished ? 'סיום' : 'המשך'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onResetTimer(timer.id)}
                      title="איפוס"
                      className={
                        'px-2 py-1 rounded-lg text-xs border ' +
                        (darkMode ? 'border-slate-600 hover:bg-slate-700' : 'border-stone-300 hover:bg-stone-100')
                      }
                    >
                      ↺
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveTimer(timer.id)}
                      title="סגור טיימר"
                      className="px-1.5 py-1 rounded-lg text-xs text-red-500 hover:bg-red-500/10"
                    >
                      ✕
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between text-[11px] pt-1.5 border-t border-slate-500/15">
                  <span className="opacity-75">🔔 תזכורת לפני הסיום:</span>
                  <select
                    value={timer.reminderMinutes}
                    onChange={(e) => onUpdateReminder(timer.id, Number(e.target.value))}
                    className={
                      'px-2 py-0.5 rounded-md border text-[11px] font-medium ' +
                      (darkMode ? 'bg-slate-900 border-slate-600 text-white' : 'bg-stone-50 border-stone-300 text-stone-900')
                    }
                  >
                    <option value={0}>ללא תזכורת</option>
                    <option value={1}>1 דק׳ לפני</option>
                    <option value={2}>2 דק׳ לפני</option>
                    <option value={3}>3 דק׳ לפני</option>
                    <option value={5}>5 דק׳ לפני</option>
                  </select>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
