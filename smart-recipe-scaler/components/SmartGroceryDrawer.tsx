'use client';

import React, { useState, useMemo } from 'react';
import {
  SavedGroceryRecipe,
  SupermarketCategory,
  aggregateGroceryList,
  buildGroceryWhatsAppText,
} from '@/lib/groceryAndPrep';

interface SmartGroceryDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  darkMode: boolean;
  recipes: SavedGroceryRecipe[];
  onRemoveRecipe: (id: string) => void;
  onClearAllRecipes: () => void;
  currentRecipeTitle?: string;
  currentRecipeIngredientCount?: number;
  onAddCurrentRecipe?: () => void;
}

const CATEGORIES: SupermarketCategory[] = [
  'ירקות ופירות',
  'בשר, עוף ודגים',
  'קירור ומוצרי חלב',
  'תבלינים, שמנים ורטבים',
  'מוצרי יסוד ואפייה',
  'כללי ונוזלים',
];

const CATEGORY_EMOJI: Record<SupermarketCategory, string> = {
  'ירקות ופירות': '🥬',
  'בשר, עוף ודגים': '🍗',
  'קירור ומוצרי חלב': '🧀',
  'תבלינים, שמנים ורטבים': '🧂',
  'מוצרי יסוד ואפייה': '🌾',
  'כללי ונוזלים': '🧴',
};

export default function SmartGroceryDrawer({
  isOpen,
  onClose,
  darkMode,
  recipes,
  onRemoveRecipe,
  onClearAllRecipes,
  currentRecipeTitle,
  currentRecipeIngredientCount = 0,
  onAddCurrentRecipe,
}: SmartGroceryDrawerProps) {
  const [checkedKeys, setCheckedKeys] = useState<Record<string, boolean>>({});
  const [manualItems, setManualItems] = useState<string[]>([]);
  const [manualInput, setManualInput] = useState<string>('');
  const [copiedFeedback, setCopiedFeedback] = useState<boolean>(false);

  const { grouped, totalItems } = useMemo(
    () => aggregateGroceryList(recipes),
    [recipes]
  );

  if (!isOpen) return null;

  const toggleCheck = (key: string) => {
    setCheckedKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleAddManual = (e: React.FormEvent) => {
    e.preventDefault();
    const val = manualInput.trim();
    if (!val) return;
    if (!manualItems.includes(val)) {
      setManualItems((prev) => [...prev, val]);
    }
    setManualInput('');
  };

  const handleCopy = async () => {
    const text = buildGroceryWhatsAppText(recipes, grouped, checkedKeys, manualItems);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedFeedback(true);
      setTimeout(() => setCopiedFeedback(false), 2200);
    } catch {}
  };

  const handleSendWhatsApp = () => {
    const text = buildGroceryWhatsAppText(recipes, grouped, checkedKeys, manualItems);
    const url = 'https://wa.me/?text=' + encodeURIComponent(text);
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-[60] bg-black/60 flex items-end sm:items-center justify-center p-2 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))] sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={
          'w-full max-w-2xl max-h-[calc(100dvh-1rem)] sm:max-h-[92dvh] rounded-[1.75rem] border-2 shadow-2xl flex flex-col overflow-hidden ' +
          (darkMode
            ? 'bg-[#12291f] border-[#2a9d8f]/70 text-[#f5eedd] shadow-[inset_0_0_0_3px_#12291f,inset_0_0_0_4px_rgba(232,162,180,0.5)]'
            : 'bg-[#fdfaf1] border-[#14532d] text-[#173d2a] shadow-[inset_0_0_0_3px_#fdfaf1,inset_0_0_0_4px_#e8a2b4]')
        }
      >
        <div
          className={
            'p-4 border-b flex items-start justify-between gap-3 ' +
            (darkMode ? 'border-slate-800 bg-slate-900' : 'border-stone-200 bg-amber-50/60')
          }
        >
          <div className="min-w-0 flex-1">
            <h2 className="font-black text-base leading-snug flex flex-wrap items-center gap-x-2 gap-y-1.5">
              <span>🛒 רשימת קניות חכמה ומאוחדת</span>
              <span className="px-2.5 py-1 text-[11px] leading-none whitespace-nowrap shrink-0 rounded-full bg-[#f4a7b9] text-[#5b1f30] font-extrabold border border-[#e8a2b4]">
                {recipes.length} מתכונים
              </span>
            </h2>
            <p className={'text-xs ' + (darkMode ? 'text-slate-400' : 'text-stone-500')}>
              מצרכים זהים מאוחדים אוטומטית וממוינים לפי מחלקות בסופר
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className={
              'w-11 h-11 shrink-0 rounded-xl border flex items-center justify-center font-bold cursor-pointer ' +
              (darkMode ? 'hover:bg-slate-800 text-slate-300' : 'hover:bg-stone-200 text-stone-600')
            }
          >
            ✕
          </button>
        </div>

        <div className="p-4 overflow-y-auto space-y-4 flex-1">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold opacity-80">מתכונים מאוחדים ברשימה:</span>
              {recipes.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    onClearAllRecipes();
                    setManualItems([]);
                    setCheckedKeys({});
                  }}
                  className="text-xs text-red-500 hover:underline cursor-pointer"
                >
                  נקה רשימת קניות
                </button>
              )}
            </div>

            {onAddCurrentRecipe && currentRecipeIngredientCount > 0 && (
              <button
                type="button"
                onClick={onAddCurrentRecipe}
                className="w-full min-h-11 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-extrabold cursor-pointer"
              >
                🛒 הוסף את מצרכי המתכון לקניות{currentRecipeTitle ? ' — ' + currentRecipeTitle : ''} ({currentRecipeIngredientCount} מצרכים)
              </button>
            )}
            {recipes.length === 0 ? (
              <div
                className={
                  'p-4 rounded-xl border border-dashed text-center text-xs ' +
                  (darkMode ? 'border-slate-700 text-slate-400' : 'border-stone-300 text-stone-500')
                }
              >
                הרשימה עדיין ריקה. אפשר להוסיף את מצרכי המתכון שבעורך בכפתור שלמעלה, או להוסיף פריט ידני למטה.
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {recipes.map((r) => (
                  <div
                    key={r.id}
                    className={
                      'inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold border ' +
                      (darkMode
                        ? 'bg-slate-800 border-slate-700 text-amber-300'
                        : 'bg-amber-50 border-amber-200 text-amber-950')
                    }
                  >
                    <span>
                      {r.title} ({r.servings} מנות)
                    </span>
                    <button
                      type="button"
                      onClick={() => onRemoveRecipe(r.id)}
                      className="text-red-400 hover:text-red-500 font-bold cursor-pointer"
                      title="הסר מתכון מהרשימה"
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <form onSubmit={handleAddManual} className="flex gap-2">
            <input
              type="text"
              value={manualInput}
              onChange={(e) => setManualInput(e.target.value)}
              placeholder="הוסף פריט ידני, למשל: חלות, נייר אפייה"
              className={
                'flex-1 min-w-0 min-h-11 px-3 py-2 rounded-xl border text-[13px] focus:outline-none placeholder:text-[12px] ' +
                (darkMode
                  ? 'bg-slate-800 border-slate-700 text-white placeholder-slate-400'
                  : 'bg-stone-50 border-stone-300 text-stone-900 placeholder-stone-400')
              }
            />
            <button
              type="submit"
              className="shrink-0 min-h-11 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold cursor-pointer"
            >
              + הוסף
            </button>
          </form>

          {(totalItems > 0 || manualItems.length > 0) && (
            <div className="space-y-3">
              {CATEGORIES.map((cat) => {
                const items = grouped[cat] || [];
                if (items.length === 0) return null;

                return (
                  <div
                    key={cat}
                    className={
                      'p-3 rounded-xl border space-y-2 ' +
                      (darkMode
                        ? 'bg-slate-800/50 border-slate-700/80'
                        : 'bg-stone-50/80 border-stone-200')
                    }
                  >
                    <h3 className="text-xs font-bold flex items-center gap-1.5">
                      <span>{CATEGORY_EMOJI[cat]}</span>
                      <span>{cat}</span>
                      <span className="opacity-60 font-normal">({items.length})</span>
                    </h3>

                    <ul className="space-y-1.5">
                      {items.map((item) => {
                        const checked = Boolean(checkedKeys[item.key]);
                        return (
                          <li
                            key={item.key}
                            onClick={() => toggleCheck(item.key)}
                            className={
                              'flex items-center justify-between gap-2 p-2 rounded-lg text-xs cursor-pointer transition ' +
                              (checked
                                ? 'opacity-45 line-through'
                                : darkMode
                                ? 'bg-slate-900/70 hover:bg-slate-900'
                                : 'bg-white hover:bg-amber-50/50')
                            }
                          >
                            <div className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => {}}
                                className="accent-emerald-500 cursor-pointer"
                              />
                              <span className="font-semibold">{item.displayText}</span>
                            </div>
                            {item.sources.length > 1 && (
                              <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500 font-semibold">
                                אוחד מ-{item.sources.length} מתכונים
                              </span>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })}

              {manualItems.length > 0 && (
                <div
                  className={
                    'p-3 rounded-xl border space-y-2 ' +
                    (darkMode
                      ? 'bg-slate-800/50 border-slate-700/80'
                      : 'bg-stone-50/80 border-stone-200')
                  }
                >
                  <h3 className="text-xs font-bold">📝 תוספות ידניות</h3>
                  <ul className="space-y-1.5">
                    {manualItems.map((m) => {
                      const k = 'manual:' + m;
                      const checked = Boolean(checkedKeys[k]);
                      return (
                        <li
                          key={k}
                          onClick={() => toggleCheck(k)}
                          className={
                            'flex items-center gap-2 p-2 rounded-lg text-xs cursor-pointer ' +
                            (checked
                              ? 'opacity-45 line-through'
                              : darkMode
                              ? 'bg-slate-900/70'
                              : 'bg-white')
                          }
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => {}}
                            className="accent-emerald-500 cursor-pointer"
                          />
                          <span className="font-semibold">{m}</span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>

        <div
          className={
            'p-4 border-t flex flex-wrap items-center justify-between gap-2 ' +
            (darkMode ? 'border-slate-800 bg-slate-900' : 'border-stone-200 bg-stone-50')
          }
        >
          <button
            type="button"
            disabled={totalItems === 0 && manualItems.length === 0}
            onClick={handleCopy}
            className={
              'px-4 py-2 rounded-xl text-xs font-bold border disabled:opacity-40 cursor-pointer ' +
              (darkMode
                ? 'bg-slate-800 border-slate-700 hover:bg-slate-700 text-slate-200'
                : 'bg-white border-stone-300 hover:bg-stone-100 text-stone-800')
            }
          >
            {copiedFeedback ? '✓ הועתק ללוח!' : 'העתק רשימה מסודרת'}
          </button>

          <button
            type="button"
            disabled={totalItems === 0 && manualItems.length === 0}
            onClick={handleSendWhatsApp}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-bold cursor-pointer"
          >
            שלח רשימת קניות ל-WhatsApp
          </button>
        </div>
      </div>
    </div>
  );
}
