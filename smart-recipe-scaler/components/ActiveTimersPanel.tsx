'use client';
import { formatSecondsClock } from '@/lib/timerUiHelpers';

import React, { useState, useEffect } from 'react';
import {
  getReminderOptionsForSeconds,
  getLogicalDefaultReminderMinutes,
} from '@/lib/timerUiHelpers';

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

  // חלון אישור לפני סגירה או איפוס של טיימר
  const [pendingTimerAction, setPendingTimerAction] = useState<{
    type: 'remove' | 'reset';
    timer: ActiveTimerItem;
  } | null>(null);
  useEffect(() => {
    if (!pendingTimerAction) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopImmediatePropagation(); setPendingTimerAction(null); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [pendingTimerAction]);

    const customTotalSeconds =
    Math.max(0, parseInt(customMinutes || '0', 10) || 0) * 60 +
    Math.max(0, Math.min(59, parseInt(customSeconds || '0', 10) || 0));
  const validCustomReminderOptions = getReminderOptionsForSeconds(customTotalSeconds || 600);
  const effectiveCustomReminder = validCustomReminderOptions.some((o) => o.value === customReminder)
    ? customReminder
    : getLogicalDefaultReminderMinutes(customTotalSeconds || 600);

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

    onAddCustomTimer(finalLabel, total, effectiveCustomReminder);
    setCustomLabel('');
    setShowCustomForm(false);
  };

  const confirmTimerAction = () => {
    if (!pendingTimerAction) return;
    if (pendingTimerAction.type === 'remove') {
      onRemoveTimer(pendingTimerAction.timer.id);
    } else {
      onResetTimer(pendingTimerAction.timer.id);
    }
    setPendingTimerAction(null);
  };

  return (
    <div
      className={
        'rounded-2xl border p-4 shadow-md transition-all ' +
        (darkMode
          ? 'bg-slate-900 border-amber-500/40 text-slate-100'
          : 'bg-gradient-to-l from-[#fdfaf1] via-[#f6e8ec] to-[#e2f2ef] border-[#e8a2b4] text-[#173d2a]')
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#14532d] to-[#2a9d8f] text-white flex items-center justify-center text-sm shadow-sm">
            ⏱️
          </span>
          <div>
            <h2 className={'text-xs sm:text-sm font-extrabold ' + (darkMode ? 'text-amber-300' : 'text-amber-900')}>
              מרכז טיימרים למצב בישול {timers.length > 0 ? '(' + timers.length + ' פעילים)' : ''}
            </h2>
            <p className={'text-[11px] ' + (darkMode ? 'text-slate-400' : 'text-stone-600')}>
              הפעל טיימר מתוך שלבי המתכון או צור טיימר אישי משלך
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowCustomForm((prev) => !prev)}
          className={
            'px-3.5 py-1.5 rounded-xl text-xs font-extrabold transition-all shadow-sm flex items-center gap-1.5 cursor-pointer ' +
            (showCustomForm
              ? 'bg-stone-700 text-white'
              : 'bg-gradient-to-r from-[#14532d] to-[#2a9d8f] hover:from-[#14532d] hover:to-[#2a9d8f] text-white')
          }
        >
          {showCustomForm ? '✕ סגור' : '➕ צור טיימר משלך'}
        </button>
      </div>

      {showCustomForm && (
        <form
          onSubmit={handleCreateCustom}
          className={
            'mt-3 p-3.5 rounded-xl border grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end ' +
            (darkMode ? 'bg-slate-800 border-slate-700 text-slate-100' : 'bg-white border-amber-200 text-stone-900')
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
                'w-full px-3 py-1.5 rounded-lg border text-xs ' +
                (darkMode ? 'bg-slate-900 border-slate-600 text-white' : 'bg-stone-50 border-stone-300 text-stone-900')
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
                (darkMode ? 'bg-slate-900 border-slate-600 text-white' : 'bg-stone-50 border-stone-300 text-stone-900')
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
                (darkMode ? 'bg-slate-900 border-slate-600 text-white' : 'bg-stone-50 border-stone-300 text-stone-900')
              }
            />
          </div>

          <div className="sm:col-span-2">
            <label className="text-[11px] font-bold block mb-1">🔔 תזכורת</label>
            <select
              value={effectiveCustomReminder}
              onChange={(e) => setCustomReminder(Number(e.target.value))}
              className={
                'w-full px-2 py-1.5 rounded-lg border text-xs ' +
                (darkMode ? 'bg-slate-900 border-slate-600 text-white' : 'bg-stone-50 border-stone-300 text-stone-900')
              }
            >
              {validCustomReminderOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <button
              type="submit"
              className="w-full py-1.5 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow-sm cursor-pointer"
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
                    ? 'bg-slate-800 border-slate-700 text-slate-100'
                    : 'bg-white border-amber-200 text-stone-900')
                }
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className={'text-[11px] font-bold truncate ' + (darkMode ? 'text-slate-300' : 'text-stone-600')}>
                      {timer.stepNumber > 0 ? 'שלב ' + timer.stepNumber : 'טיימר אישי'} • {timer.label}
                    </div>
                    <div
                      dir="ltr"
                      className={
                        'text-2xl font-mono font-black tracking-tight ' +
                        (isFinished ? 'text-red-500' : darkMode ? 'text-amber-400' : 'text-amber-600')
                      }
                    >
                      {formatSecondsClock(timer.remainingSeconds)}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onToggleTimer(timer.id)}
                      className="px-2.5 py-1 rounded-lg text-xs font-bold bg-amber-500 hover:bg-amber-600 text-white shadow-sm cursor-pointer"
                    >
                      {timer.isRunning ? 'השהה' : isFinished ? 'סיום' : 'המשך'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (timer.remainingSeconds < timer.totalSeconds && timer.remainingSeconds > 0) {
                          setPendingTimerAction({ type: 'reset', timer });
                        } else {
                          onResetTimer(timer.id);
                        }
                      }}
                      title="איפוס טיימר"
                      className={
                        'px-2 py-1 rounded-lg text-xs border cursor-pointer ' +
                        (darkMode ? 'border-slate-600 hover:bg-slate-700 text-slate-200' : 'border-stone-300 hover:bg-stone-100 text-stone-700')
                      }
                    >
                      ↺
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingTimerAction({ type: 'remove', timer })}
                      title="סגור טיימר"
                      className="px-2 py-1 rounded-lg text-xs font-bold text-red-500 hover:bg-red-500/15 cursor-pointer"
                    >
                      ✕
                    </button>
                  </div>
                </div>

                <div
                  className={
                    'flex items-center justify-between text-[11px] pt-1.5 border-t ' +
                    (darkMode ? 'border-slate-700 text-slate-300' : 'border-stone-200 text-stone-700')
                  }
                >
                  <span className="font-medium">🔔 תזכורת לפני הסיום:</span>
                  <select
                    value={timer.reminderMinutes}
                    onChange={(e) => onUpdateReminder(timer.id, Number(e.target.value))}
                    className={
                      'px-2 py-0.5 rounded-md border text-[11px] font-semibold ' +
                      (darkMode ? 'bg-slate-900 border-slate-600 text-white' : 'bg-stone-50 border-stone-300 text-stone-900')
                    }
                  >
                    {getReminderOptionsForSeconds(timer.totalSeconds).map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* חלון אישור לסגירה / איפוס טיימר */}
      {pendingTimerAction && (
        <div
          dir="rtl"
          className="layer-confirm fixed inset-0 flex items-center justify-center bg-black/70 p-3"
          onClick={() => setPendingTimerAction(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={
              'w-full max-w-sm max-h-[calc(100dvh-1.5rem)] overflow-y-auto modal-scroll rounded-2xl border-2 p-5 shadow-2xl space-y-4 ' +
              (darkMode ? 'bg-slate-900 border-slate-700 text-slate-100' : 'bg-white border-stone-200 text-stone-900')
            }
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-500/15 text-red-600 flex items-center justify-center text-xl shrink-0">
                {pendingTimerAction.type === 'remove' ? '⏱️' : '↺'}
              </div>
              <div>
                <h3 className="text-sm font-black">
                  {pendingTimerAction.type === 'remove' ? 'סגירת טיימר פעיל' : 'איפוס טיימר'}
                </h3>
                <p className={'text-xs mt-0.5 ' + (darkMode ? 'text-slate-400' : 'text-stone-600')}>
                  {pendingTimerAction.type === 'remove'
                    ? 'האם אתה בטוח שברצונך לסגור ולמחוק את הטיימר "' +
                      pendingTimerAction.timer.label +
                      '" (נותרו ' +
                      formatSecondsClock(pendingTimerAction.timer.remainingSeconds) +
                      ')?'
                    : 'האם לאפס את הטיימר "' + pendingTimerAction.timer.label + '" בחזרה לזמן ההתחלתי?'}
                </p>
              </div>
            </div>

            <div className="flex items-stretch gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setPendingTimerAction(null)}
                className={
                  'flex-1 min-h-12 px-4 py-3 rounded-xl text-base font-extrabold border cursor-pointer ' +
                  (darkMode ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700' : 'bg-stone-100 border-stone-300 text-stone-700 hover:bg-stone-200')
                }
              >
                ביטול
              </button>
              <button
                type="button"
                onClick={confirmTimerAction}
                className="flex-1 min-h-12 px-4 py-3 rounded-xl text-base font-extrabold bg-red-600 hover:bg-red-700 text-white shadow-sm cursor-pointer"
              >
                {pendingTimerAction.type === 'remove' ? 'כן, סגור טיימר' : 'כן, אפס טיימר'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
