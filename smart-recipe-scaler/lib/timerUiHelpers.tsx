'use client';

import React from 'react';

export interface ReminderOption {
  value: number; // בדקות (כולל 0.25 = 15 שניות, 0.5 = 30 שניות)
  label: string;
}

const ALL_REMINDER_OPTIONS: ReminderOption[] = [
  { value: 0, label: 'ללא תזכורת' },
  { value: 0.25, label: '15 שנ׳ לפני' },
  { value: 0.5, label: '30 שנ׳ לפני' },
  { value: 1, label: '1 דק׳ לפני' },
  { value: 2, label: '2 דק׳ לפני' },
  { value: 3, label: '3 דק׳ לפני' },
  { value: 5, label: '5 דק׳ לפני' },
  { value: 10, label: '10 דק׳ לפני' },
  { value: 15, label: '15 דק׳ לפני' },
  { value: 20, label: '20 דק׳ לפני' },
  { value: 25, label: '25 דק׳ לפני' },
  { value: 30, label: '30 דק׳ לפני' },
];

/**
 * מחזיר רק אפשרויות תזכורת שקצרות ממשך הטיימר עצמו (עד 30 דקות)
 */
export function getReminderOptionsForSeconds(totalSeconds: number): ReminderOption[] {
  const safeSec = Math.max(1, Math.round(totalSeconds));
  return ALL_REMINDER_OPTIONS.filter(
    (opt) => opt.value === 0 || Math.round(opt.value * 60) < safeSec
  );
}

/**
 * מחשב ברירת מחדל הגיונית לתזכורת (בדקות) לפי אורך הטיימר
 */
export function getLogicalDefaultReminderMinutes(totalSeconds: number): number {
  const safeSec = Math.max(1, Math.round(totalSeconds));
  if (safeSec <= 45) return 0; // עד 45 שניות - ללא תזכורת מוקדמת
  if (safeSec <= 120) return 0.25; // עד 2 דקות - 15 שניות לפני
  if (safeSec <= 300) return 0.5; // עד 5 דקות - 30 שניות לפני
  if (safeSec <= 900) return 1; // עד 15 דקות - דקה לפני
  return 5; // מעל 15 דקות - 5 דקות לפני
}

export function formatReminderLabel(minutes: number): string {
  const secs = Math.round(minutes * 60);
  if (secs <= 0) return 'ללא';
  if (secs < 60) return secs + ' שניות';
  if (minutes === 1) return 'דקה אחת';
  return minutes + ' דקות';
}

export const formatSecondsClock = formatCountdownClock;

export function formatCountdownClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return (
      String(hrs).padStart(2, '0') +
      ':' +
      String(mins).padStart(2, '0') +
      ':' +
      String(secs).padStart(2, '0')
    );
  }
  return String(mins).padStart(2, '0') + ':' + String(secs).padStart(2, '0');
}

export interface TimerActionToastProps {
  message: string | null;
  type?: 'start' | 'pause' | 'stop';
  onClose: () => void;
}

export function TimerActionToast({ message, type = 'start', onClose }: TimerActionToastProps) {
  if (!message) return null;

  const badgeStyle =
    type === 'stop'
      ? 'bg-rose-600 border-rose-300 text-white'
      : type === 'pause'
      ? 'bg-amber-600 border-amber-300 text-white'
      : 'bg-emerald-600 border-emerald-300 text-white';

  const icon = type === 'stop' ? '🛑' : type === 'pause' ? '⏸️' : '⏱️';

  return (
    <div
      dir="rtl"
      role="status"
      aria-live="polite"
      className="layer-toast fixed bottom-5 left-1/2 -translate-x-1/2 max-w-[92vw] sm:max-w-lg transition-all"
    >
      <div
        className={
          'flex items-center justify-between gap-3 px-4 py-3 rounded-2xl border-2 shadow-2xl font-extrabold text-xs sm:text-sm ' +
          badgeStyle
        }
      >
        <div className="flex items-center gap-2.5">
          <span className="text-lg shrink-0">{icon}</span>
          <span>{message}</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="סגור הודעה"
          className="px-2 py-0.5 rounded-lg bg-black/20 hover:bg-black/30 text-xs font-bold cursor-pointer"
        >
          ✕
        </button>
      </div>
    </div>
  );
}

export interface FinishedTimerItem {
  id: string;
  name: string;
}

export interface TimerFinishedModalProps {
  finishedTimers: FinishedTimerItem[];
  onConfirmAndCloseTimer: (timerId: string) => void;
}

export function TimerFinishedModal({
  finishedTimers,
  onConfirmAndCloseTimer,
}: TimerFinishedModalProps) {
  if (!finishedTimers || finishedTimers.length === 0) return null;
  const current = finishedTimers[0];

  return (
    <div
      dir="rtl"
      role="dialog"
      aria-modal="true"
      className="layer-timer-finished fixed inset-0 flex items-center justify-center bg-black/70 p-3"
    >
      <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border-2 border-amber-400 shadow-2xl p-6 text-center space-y-5">
        <div className="mx-auto w-16 h-16 rounded-full bg-amber-100 dark:bg-amber-950/70 border-2 border-amber-400 flex items-center justify-center text-4xl animate-bounce">
          ⏰
        </div>

        <div className="space-y-2">
          <h3 className="text-xl sm:text-2xl font-black text-stone-900 dark:text-white">
            הטיימר &quot;{current.name}&quot; הסתיים!
          </h3>
          <p className="text-sm text-stone-600 dark:text-slate-300">
            הזמן שהוגדר לטיימר הסתיים. לחץ על אישור כדי לסגור את הטיימר.
          </p>
          {finishedTimers.length > 1 && (
            <p className="text-xs font-bold text-amber-600 dark:text-amber-400">
              (ממתינים לאישור עוד {finishedTimers.length - 1} טיימרים שהסתיימו)
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() => onConfirmAndCloseTimer(current.id)}
          className="w-full py-3.5 px-5 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-base sm:text-lg shadow-lg transition-all cursor-pointer"
        >
          ✓ אישור וסגירת טיימר
        </button>
      </div>
    </div>
  );
}
