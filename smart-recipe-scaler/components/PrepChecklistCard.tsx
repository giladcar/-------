'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { extractPrepChecklist, PrepTaskItem } from '@/lib/groceryAndPrep';

interface PrepChecklistCardProps {
  steps: string[];
  ingredients: string[];
  darkMode: boolean;
}

const CATEGORY_ICONS: Record<PrepTaskItem['category'], string> = {
  'חימום מוקדם': '🔥',
  'חיתוך וקיצוץ': '🔪',
  'שטיפה, השריה וסינון': '💧',
  'הכנות מקדימות נוספות': '🥣',
};

const ACTIVE_COOKING_STEP_RE =
  /(?:להקציף|מקציפים|לערבב|מערבבים|לאפות|אופים|לטגן|מטגנים|לבשל|מבשלים|להרתיח|מרתיחים|לשפוך|שופכים|לצקת|יוצקים|לקפל|מקפלים|ללוש|לשים|לרדד|מרדדים|בקערת\s+מיקסר|בלון\s+הקצפה|מהירות\s+גבוהה|עד\s+שהתערובת|כוס\s+מידה|מחממים\s+(?:מחבת|סיר)|\d+\s*(?:[-–]\s*\d+\s*)?דקות|עד\s+להזהבה|אש\s+(?:נמוכה|בינונית|גבוהה))/i;

export default function PrepChecklistCard({
  steps,
  ingredients,
  darkMode,
}: PrepChecklistCardProps) {
  const prepTasks = useMemo(
    () => extractPrepChecklist(steps, ingredients).filter((task) => !ACTIVE_COOKING_STEP_RE.test(task.text)),
    [steps, ingredients]
  );

  const [doneMap, setDoneMap] = useState<Record<string, boolean>>({});
  const [collapsed, setCollapsed] = useState<boolean>(false);

  useEffect(() => {
    setDoneMap({});
  }, [steps, ingredients]);

  if (prepTasks.length === 0) return null;

  const completedCount = prepTasks.filter((t) => doneMap[t.id]).length;
  const pct = Math.round((completedCount / prepTasks.length) * 100);

  const toggleTask = (id: string) => {
    setDoneMap((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div
      dir="rtl"
      className={
        'p-4 rounded-xl border space-y-3 transition ' +
        (darkMode
          ? 'bg-sky-950/25 border-sky-500/35 text-sky-100'
          : 'bg-sky-50/80 border-sky-200 text-sky-950')
      }
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="font-bold text-sm flex items-center gap-1.5">
            <span>🔪 אינדקס הכנות מקדימות <bdi dir="ltr">(Mise en Place)</bdi></span>
          </h3>
          <p className={'text-[11px] ' + (darkMode ? 'text-sky-300/80' : 'text-sky-700')}>
            הכן מראש לפני הדלקת הכיריים כדי לא להיתקע באמצע הבישול (<bdi>{completedCount}/{prepTasks.length}</bdi>)
          </p>
        </div>

        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className={
            'px-3 py-1 rounded-lg text-xs font-semibold border cursor-pointer shrink-0 whitespace-nowrap min-h-11 ' +
            (darkMode
              ? 'bg-slate-800 border-slate-700 text-sky-300 hover:bg-slate-700'
              : 'bg-white border-sky-200 text-sky-800 hover:bg-sky-100')
          }
        >
          {collapsed ? 'הצג (' + prepTasks.length + ')' : 'מזער'}
        </button>
      </div>

      <div className="w-full h-1.5 rounded-full bg-sky-500/20 overflow-hidden">
        <div
          className="h-full bg-sky-500 transition-all duration-200"
          style={{ width: pct + '%' }}
        />
      </div>

      {!collapsed && (
        <ul className="space-y-1.5">
          {prepTasks.map((task) => {
            const isDone = Boolean(doneMap[task.id]);
            return (
              <li
                key={task.id}
                onClick={() => toggleTask(task.id)}
                className={
                  'flex items-start gap-2.5 p-2 rounded-lg text-xs cursor-pointer transition select-none ' +
                  (isDone
                    ? darkMode
                      ? 'bg-slate-900/40 text-slate-400 line-through'
                      : 'bg-white/50 text-stone-400 line-through'
                    : darkMode
                    ? 'bg-slate-900/70 hover:bg-slate-900'
                    : 'bg-white hover:bg-sky-100/60')
                }
              >
                <input
                  type="checkbox"
                  checked={isDone}
                  onChange={() => {}}
                  className="mt-0.5 accent-sky-500 cursor-pointer"
                />
                <span className="shrink-0">{CATEGORY_ICONS[task.category]}</span>
                <div className="flex-1">
                  <span className="font-semibold opacity-75 ml-1.5">[{task.category}]</span>
                  <span>{task.text}</span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
