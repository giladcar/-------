'use client';

import React from 'react';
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
}

export function ActiveTimersPanel({
  timers,
  darkMode,
  onToggleTimer,
  onResetTimer,
  onRemoveTimer,
  onUpdateReminder,
}: ActiveTimersPanelProps) {
  if (timers.length === 0) return null;

  return (
    <div
      className={
        'rounded-xl border p-3 shadow-sm ' +
        (darkMode ? 'bg-slate-800/90 border-amber-700/60' : 'bg-amber-50/90 border-amber-300')
      }
    >
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-bold flex items-center gap-1.5 text-amber-600 dark:text-amber-400">
          ⏱️ טיימרים פעילים במצב בישול ({timers.length})
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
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
                'rounded-lg border p-2.5 flex flex-col justify-between gap-2 transition-all ' +
                (isFinished
                  ? 'bg-red-500/15 border-red-500 animate-pulse'
                  : isWarning
                  ? 'bg-amber-500/20 border-amber-500'
                  : darkMode
                  ? 'bg-slate-900 border-slate-700'
                  : 'bg-white border-amber-200')
              }
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] opacity-75 truncate">
                    שלב {timer.stepNumber} • {timer.label}
                  </div>
                  <div
                    dir="ltr"
                    className={
                      'text-xl font-mono font-extrabold tracking-tight ' +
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
                    className="px-2 py-1 rounded-md text-xs font-bold bg-amber-500 hover:bg-amber-600 text-white"
                  >
                    {timer.isRunning ? 'השהה' : isFinished ? 'סיום' : 'המשך'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onResetTimer(timer.id)}
                    title="איפוס"
                    className={
                      'px-2 py-1 rounded-md text-xs border ' +
                      (darkMode ? 'border-slate-600 hover:bg-slate-800' : 'border-slate-300 hover:bg-slate-100')
                    }
                  >
                    ↺
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveTimer(timer.id)}
                    title="סגור טיימר"
                    className="px-1.5 py-1 rounded-md text-xs text-red-500 hover:bg-red-500/10"
                  >
                    ✕
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px] pt-1 border-t border-slate-500/15">
                <span className="opacity-75">🔔 תזכורת לפני הסיום:</span>
                <select
                  value={timer.reminderMinutes}
                  onChange={(e) => onUpdateReminder(timer.id, Number(e.target.value))}
                  className={
                    'px-1.5 py-0.5 rounded border text-[11px] font-medium ' +
                    (darkMode ? 'bg-slate-800 border-slate-600 text-white' : 'bg-slate-50 border-slate-300 text-slate-900')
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
    </div>
  );
}
