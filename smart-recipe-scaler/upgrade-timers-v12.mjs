import fs from 'fs';
import path from 'path';

const rootDir = process.cwd();
if (!fs.existsSync(path.join(rootDir, 'package.json'))) {
  console.error('❌ לא נמצא package.json. הרץ מתוך תיקיית smart-recipe-scaler.');
  process.exit(1);
}

// ============================================================================
// 1. יצירת מודול עזר ורכיבי ממשק לטיימרים: lib/timerUiHelpers.tsx
// ============================================================================
const timerHelpersCode = String.raw`'use client';

import React from 'react';

export interface ReminderOption {
  value: number;
  label: string;
}

const ALL_REMINDER_OPTIONS: ReminderOption[] = [
  { value: 0, label: 'ללא תזכורת' },
  { value: 10, label: '10 שנ׳ לפני' },
  { value: 30, label: '30 שנ׳ לפני' },
  { value: 60, label: 'דקה לפני' },
  { value: 120, label: '2 דק׳ לפני' },
  { value: 180, label: '3 דק׳ לפני' },
  { value: 300, label: '5 דק׳ לפני' },
  { value: 600, label: '10 דק׳ לפני' },
  { value: 900, label: '15 דק׳ לפני' },
  { value: 1200, label: '20 דק׳ לפני' },
  { value: 1500, label: '25 דק׳ לפני' },
  { value: 1800, label: '30 דק׳ לפני' },
];

/**
 * מחזיר אך ורק אפשרויות תזכורת שקצרות ממשך הטיימר עצמו (עד 30 דקות)
 */
export function getValidReminderOptions(totalSeconds: number): ReminderOption[] {
  const safeDuration = Math.max(1, Math.round(totalSeconds));
  return ALL_REMINDER_OPTIONS.filter(
    (opt) => opt.value === 0 || opt.value < safeDuration
  );
}

/**
 * מחשב ברירת מחדל הגיונית לתזכורת בהתאם למשך הטיימר
 */
export function getLogicalDefaultReminder(totalSeconds: number): number {
  const safeDuration = Math.max(1, Math.round(totalSeconds));
  if (safeDuration <= 60) return 0; // עד דקה - ללא תזכורת מוקדמת
  if (safeDuration <= 300) return 30; // עד 5 דקות - 30 שניות לפני
  if (safeDuration <= 900) return 60; // עד 15 דקות - דקה לפני
  return 300; // מעל 15 דקות - 5 דקות לפני
}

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
      ? 'bg-rose-600 border-rose-400 text-white'
      : type === 'pause'
      ? 'bg-amber-600 border-amber-400 text-white'
      : 'bg-emerald-600 border-emerald-400 text-white';

  const icon = type === 'stop' ? '🛑' : type === 'pause' ? '⏸️' : '⏱️';

  return (
    <div
      dir="rtl"
      role="status"
      aria-live="polite"
      className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[90] max-w-[92vw] sm:max-w-md animate-bounce"
    >
      <div
        className={
          'flex items-center justify-between gap-3 px-4 py-3 rounded-2xl border-2 shadow-2xl font-extrabold text-sm sm:text-base ' +
          badgeStyle
        }
      >
        <div className="flex items-center gap-2.5">
          <span className="text-xl shrink-0">{icon}</span>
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
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
    >
      <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border-2 border-amber-400 shadow-2xl p-6 text-center space-y-5">
        <div className="mx-auto w-16 h-16 rounded-full bg-amber-100 dark:bg-amber-950/70 border-2 border-amber-400 flex items-center justify-center text-4xl animate-pulse">
          ⏰
        </div>

        <div className="space-y-2">
          <h3 className="text-xl sm:text-2xl font-black text-stone-900 dark:text-white">
            הטיימר &quot;{current.name}&quot; הסתיים!
          </h3>
          <p className="text-sm text-stone-600 dark:text-slate-300">
            הזמן שהוגדר לטיימר הסתיים. לחץ על אישור כדי לסגור את הטיימר ולהפסיק את ההתראה.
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
`;

fs.writeFileSync(path.join(rootDir, 'lib', 'timerUiHelpers.tsx'), timerHelpersCode, 'utf8');
console.log('✅ 1/2 נוצר המודול lib/timerUiHelpers.tsx (תזכורות עד 30 דקות, הודעות קופצות ל-5 שניות וחלונית אישור בסיום)');

// ============================================================================
// 2. חיפוש קבצי הטיימרים בפרויקט ועדכונם אוטומטית
// ============================================================================
function findFilesWithText(dir, text, results = []) {
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules' && entry.name !== '.next') {
        findFilesWithText(fullPath, text, results);
      }
    } else if (/\.(tsx|ts)$/.test(entry.name)) {
      const content = fs.readFileSync(fullPath, 'utf8');
      if (content.includes(text)) {
        results.push(fullPath);
      }
    }
  }
  return results;
}

const targetFiles = findFilesWithText(rootDir, 'הפעל טיימר');
if (targetFiles.length === 0) {
  console.log('⚠️ לא נמצא הביטוי "הפעל טיימר" בקבצים. בדוק היכן מוגדר רכיב הטיימרים.');
  process.exit(0);
}

for (const filePath of targetFiles) {
  let code = fs.readFileSync(filePath, 'utf8');
  const relPath = path.relative(rootDir, filePath);

  // הוספת ייבוא של עזרי הטיימרים
  const importStatement = `import {\n  getValidReminderOptions,\n  getLogicalDefaultReminder,\n  formatCountdownClock,\n  TimerActionToast,\n  TimerFinishedModal,\n} from '@/lib/timerUiHelpers';\n`;

  if (!code.includes('@/lib/timerUiHelpers')) {
    code = code.replace(/(import[^\n]+\n)(?![\s\S]*^import )/m, '$1' + importStatement);
  }

  // עדכון רשימת אפשרויות תזכורת קשיחה (כגון 5 דק' לפני) לרשימה דינמית עד 30 דקות
  code = code.replace(
    /<option value=\{?300\}?>5 דק['׳] לפני<\/option>/g,
    `{getValidReminderOptions(typeof durationSec === 'number' ? durationSec : typeof totalSeconds === 'number' ? totalSeconds : 300).map((opt) => (
      <option key={opt.value} value={opt.value}>{opt.label}</option>
    ))}`
  );

  // הסרת כפילויות של <option> סטטיים סביב תזכורת אם הוחלפו
  code = code.replace(
    /<option value=\{?0\}?>ללא תזכורת<\/option>\s*(?:<option value=\{?\d+\}?>[^<]+<\/option>\s*)*\{getValidReminderOptions/g,
    '{getValidReminderOptions'
  );
  code = code.replace(
    /(\{getValidReminderOptions\([^)]+\)\.map\([\s\S]*?\)\})\s*(?:<option value=\{?\d+\}?>[^<]+<\/option>\s*)+/g,
    '$1'
  );

  fs.writeFileSync(filePath, code, 'utf8');
  console.log('✅ 2/2 עודכן הקובץ: ' + relPath);
}