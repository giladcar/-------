'use client';

import React, { useState, useMemo, useEffect } from 'react';
import {
  SavedGroceryRecipe,
  SupermarketCategory,
  GROCERY_CATEGORY_ORDER,
  aggregateGroceryList,
  buildGroceryWhatsAppText,
} from '@/lib/groceryAndPrep';

interface SmartGroceryDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  darkMode: boolean;
  recipes: SavedGroceryRecipe[];
  onRemoveRecipe: (id: string) => void;
  onClearAllRecipes: (onConfirmed?: () => void) => void;
  currentRecipeTitle?: string;
  currentRecipeIngredientCount?: number;
  onAddCurrentRecipe?: () => void;
}

const CATEGORIES: SupermarketCategory[] = GROCERY_CATEGORY_ORDER;

const CATEGORY_EMOJI: Record<SupermarketCategory, string> = {
  'ירקות ופירות': '🥬',
  'לחם ומאפים': '🍞',
  'בשר, עוף ודגים': '🍗',
  'קירור ומוצרי חלב': '🧀',
  'קפואים': '🧊',
  'מוצרי יסוד ואפייה': '🌾',
  'תבלינים': '🧂',
  'מזווה ורטבים': '🫙',
  'שימורים': '🥫',
  'חד־פעמי וניקיון': '🧻',
  'כללי': '🧴',
};

const GROCERY_UI_STORAGE_KEY = 'smart_recipe_grocery_ui_v1';

interface GroceryUiState {
  checkedKeys: Record<string, boolean>;
  manualItems: string[];
  hiddenKeys: Record<string, boolean>;
  overrides: Record<string, string>;
  hideChecked: boolean;
}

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
  const [hiddenKeys, setHiddenKeys] = useState<Record<string, boolean>>({});
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  const [hideChecked, setHideChecked] = useState<boolean>(false);
  const [manualInput, setManualInput] = useState<string>('');
  const [searchInput, setSearchInput] = useState<string>('');
  const [editingKey, setEditingKey] = useState<string>('');
  const [editingValue, setEditingValue] = useState<string>('');
  const [copiedFeedback, setCopiedFeedback] = useState<boolean>(false);
  const [uiLoaded, setUiLoaded] = useState<boolean>(false);

  // סימוני "נקנה", פריטים ידניים ועריכות נשמרים גם אחרי סגירה ורענון
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(GROCERY_UI_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<GroceryUiState>;
        if (parsed.checkedKeys) setCheckedKeys(parsed.checkedKeys);
        if (Array.isArray(parsed.manualItems)) setManualItems(parsed.manualItems.filter((m) => typeof m === 'string'));
        if (parsed.hiddenKeys) setHiddenKeys(parsed.hiddenKeys);
        if (parsed.overrides) setOverrides(parsed.overrides);
        if (typeof parsed.hideChecked === 'boolean') setHideChecked(parsed.hideChecked);
      }
    } catch {}
    setUiLoaded(true);
  }, []);

  useEffect(() => {
    if (!uiLoaded) return;
    try {
      const state: GroceryUiState = { checkedKeys, manualItems, hiddenKeys, overrides, hideChecked };
      window.localStorage.setItem(GROCERY_UI_STORAGE_KEY, JSON.stringify(state));
    } catch {}
  }, [uiLoaded, checkedKeys, manualItems, hiddenKeys, overrides, hideChecked]);

  const { grouped, totalItems } = useMemo(
    () => aggregateGroceryList(recipes, manualItems),
    [recipes, manualItems]
  );

  const allItems = useMemo(
    () => CATEGORIES.flatMap((cat) => grouped[cat] || []),
    [grouped]
  );
  const visibleItems = allItems.filter((item) => !hiddenKeys[item.key]);
  const remainingCount = visibleItems.filter((item) => !checkedKeys[item.key]).length;
  const checkedCount = visibleItems.filter((item) => checkedKeys[item.key]).length;
  const searchTerm = searchInput.trim().toLowerCase();

  const itemMatchesSearch = (item: (typeof allItems)[number]) => {
    if (!searchTerm) return true;
    const haystack = (
      item.displayText + ' ' + item.name + ' ' + item.category + ' ' + item.sources.join(' ')
    ).toLowerCase();
    return searchTerm.split(/\s+/).every((word) => haystack.includes(word));
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      // אם חלונית אישור פתוחה מעל הקניות, Escape סוגר רק אותה
      if (e.key === 'Escape' && !document.querySelector('.layer-confirm')) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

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

  const handleClearChecked = () => {
    const toHide = visibleItems.filter((item) => checkedKeys[item.key]).map((item) => item.key);
    if (toHide.length === 0) return;
    setHiddenKeys((prev) => {
      const next = { ...prev };
      for (const key of toHide) next[key] = true;
      return next;
    });
    setCheckedKeys((prev) => {
      const next = { ...prev };
      for (const key of toHide) delete next[key];
      return next;
    });
  };

  const handleDeleteItem = (key: string) => {
    setHiddenKeys((prev) => ({ ...prev, [key]: true }));
    if (editingKey === key) setEditingKey('');
  };

  const startEditItem = (key: string, currentText: string) => {
    setEditingKey(key);
    setEditingValue(overrides[key] || currentText);
  };

  const saveEditItem = () => {
    const val = editingValue.trim();
    if (editingKey && val) {
      setOverrides((prev) => ({ ...prev, [editingKey]: val }));
    }
    setEditingKey('');
  };

  const handleCopy = async () => {
    const text = buildGroceryWhatsAppText(recipes, grouped, checkedKeys, [], { hiddenKeys, overrides });
    try {
      await navigator.clipboard.writeText(text);
      setCopiedFeedback(true);
      setTimeout(() => setCopiedFeedback(false), 2200);
    } catch {}
  };

  const handleSendWhatsApp = () => {
    const text = buildGroceryWhatsAppText(recipes, grouped, checkedKeys, [], { hiddenKeys, overrides });
    const url = 'https://wa.me/?text=' + encodeURIComponent(text);
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const inputClass =
    'flex-1 min-w-0 min-h-11 px-3 py-2 rounded-xl border text-[13px] focus:outline-none placeholder:text-[12px] ' +
    (darkMode
      ? 'bg-slate-800 border-slate-700 text-white placeholder-slate-400'
      : 'bg-stone-50 border-stone-300 text-stone-900 placeholder-stone-400');

  let anyVisibleInSearch = false;

  return (
    <div
      dir="rtl"
      className="layer-grocery fixed inset-0 bg-black/65 flex items-end sm:items-center justify-center p-2 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))] sm:p-4"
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
              {visibleItems.length > 0 && (
                <span className="px-2.5 py-1 text-[11px] leading-none whitespace-nowrap shrink-0 rounded-full bg-[#7fc8bc]/40 font-extrabold border border-[#2a9d8f]/50">
                  נשארו {remainingCount} מתוך {visibleItems.length}
                </span>
              )}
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

        <div className="p-3 sm:p-4 overflow-y-auto modal-scroll space-y-3 sm:space-y-4 flex-1">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold opacity-80">מתכונים מאוחדים ברשימה:</span>
              {recipes.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    onClearAllRecipes(() => {
                      setManualItems([]);
                      setCheckedKeys({});
                      setHiddenKeys({});
                      setOverrides({});
                    });
                  }}
                  className="min-h-11 px-2 text-xs font-extrabold text-red-700 dark:text-rose-200 hover:underline cursor-pointer"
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
                <span className="block">🛒 הוסף את מצרכי המתכון לקניות ({currentRecipeIngredientCount} מצרכים)</span>
                {currentRecipeTitle ? <span className="block text-xs font-bold opacity-90 break-words">{currentRecipeTitle}</span> : null}
              </button>
            )}
            {recipes.length === 0 && manualItems.length === 0 ? (
              <div
                className={
                  'p-3 rounded-xl border border-dashed text-center text-xs leading-relaxed ' +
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
                      className="min-w-11 min-h-11 -my-2 rounded-lg text-red-600 dark:text-rose-300 hover:text-red-500 font-black cursor-pointer"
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
              className={inputClass}
            />
            <button
              type="submit"
              className="shrink-0 min-h-11 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold cursor-pointer"
            >
              + הוסף
            </button>
          </form>

          {(
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder={totalItems > 0 ? "🔎 חיפוש ברשימה" : "🔎 חיפוש יופיע כשיהיו פריטים"}
                className={inputClass}
              />
              {totalItems > 0 && (
              <button
                type="button"
                onClick={() => setHideChecked((v) => !v)}
                className={
                  'shrink-0 min-h-11 px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer ' +
                  (hideChecked
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : darkMode
                    ? 'bg-slate-800 border-slate-700 text-slate-200'
                    : 'bg-white border-stone-300 text-stone-800')
                }
              >
                {hideChecked ? 'מציג גם מסומנים' : 'הסתר מסומנים'}
              </button>
              )}
              {checkedCount > 0 && (
                <button
                  type="button"
                  onClick={handleClearChecked}
                  className="shrink-0 min-h-11 px-3 py-2 rounded-xl border border-red-300 text-red-500 text-xs font-bold cursor-pointer"
                >
                  נקה מסומנים ({checkedCount})
                </button>
              )}
            </div>
          )}

          {totalItems > 0 && (
            <div className="space-y-3">
              {CATEGORIES.map((cat) => {
                const items = (grouped[cat] || []).filter(
                  (item) =>
                    !hiddenKeys[item.key] &&
                    !(hideChecked && checkedKeys[item.key]) &&
                    itemMatchesSearch(item)
                );
                if (items.length === 0) return null;
                anyVisibleInSearch = true;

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
                        const displayText = overrides[item.key]?.trim() || item.displayText;
                        const recipeSources = item.sources.filter((s) => s !== 'הוספה ידנית');
                        return (
                          <li
                            key={item.key}
                            onClick={() => toggleCheck(item.key)}
                            className={
                              'flex items-start justify-between gap-2 p-2 rounded-lg text-xs cursor-pointer transition ' +
                              (checked
                                ? 'opacity-45 line-through'
                                : darkMode
                                ? 'bg-slate-900/70 hover:bg-slate-900'
                                : 'bg-white hover:bg-amber-50/50')
                            }
                          >
                            <div className="flex items-start gap-2 min-w-0 flex-1">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => {}}
                                className="accent-emerald-500 cursor-pointer mt-0.5 shrink-0 w-5 h-5"
                              />
                              <div className="min-w-0">
                                {editingKey === item.key ? (
                                  <span
                                    className="flex items-center gap-1.5"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <input
                                      type="text"
                                      value={editingValue}
                                      onChange={(e) => setEditingValue(e.target.value)}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') saveEditItem();
                                        if (e.key === 'Escape') setEditingKey('');
                                      }}
                                      className={
                                        'min-w-0 flex-1 px-2 py-1.5 rounded-lg border text-xs ' +
                                        (darkMode
                                          ? 'bg-slate-800 border-slate-600 text-white'
                                          : 'bg-white border-stone-300 text-stone-900')
                                      }
                                      autoFocus
                                    />
                                    <button
                                      type="button"
                                      onClick={saveEditItem}
                                      className="shrink-0 px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-bold cursor-pointer"
                                    >
                                      שמור
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingKey('')}
                                      className="shrink-0 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer"
                                    >
                                      ביטול
                                    </button>
                                  </span>
                                ) : (
                                  <span className="font-semibold break-words">{displayText}</span>
                                )}
                                <span className="flex flex-wrap gap-1 mt-1">
                                  {item.pantryStaple && (
                                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-600 font-semibold">
                                      בדרך כלל יש בבית
                                    </span>
                                  )}
                                  {item.prepNotes.length > 0 && (
                                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-500/15 opacity-80 font-semibold">
                                      {item.prepNotes.join(', ')}
                                    </span>
                                  )}
                                  {recipeSources.length > 1 && (
                                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 font-semibold">
                                      אוחד מ-{recipeSources.length} מתכונים
                                    </span>
                                  )}
                                  {recipeSources.length === 1 && recipes.length > 1 && (
                                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-500/15 opacity-80 font-semibold">
                                      מ-{recipeSources[0]}
                                    </span>
                                  )}
                                  {item.isManual && (
                                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-pink-500/15 text-pink-600 font-semibold">
                                      הוספה ידנית
                                    </span>
                                  )}
                                </span>
                              </div>
                            </div>
                            <span className="flex shrink-0 gap-1" onClick={(e) => e.stopPropagation()}>
                              <button
                                type="button"
                                onClick={() => startEditItem(item.key, item.displayText)}
                                className="w-11 h-11 rounded-lg border text-[11px] cursor-pointer"
                                title="עריכת כמות"
                                aria-label={'עריכת ' + item.name}
                              >
                                ✏️
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteItem(item.key)}
                                className="w-11 h-11 rounded-lg border border-red-300 text-red-600 dark:text-rose-300 text-[11px] font-bold cursor-pointer"
                                title="מחיקת פריט מהרשימה"
                                aria-label={'מחיקת ' + item.name}
                              >
                                ✕
                              </button>
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })}
              {searchTerm && !anyVisibleInSearch && (
                <div
                  className={
                    'p-4 rounded-xl border border-dashed text-center text-xs ' +
                    (darkMode ? 'border-slate-700 text-slate-400' : 'border-stone-300 text-stone-500')
                  }
                >
                  לא נמצא פריט שמתאים לחיפוש.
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
            disabled={remainingCount === 0}
            onClick={handleCopy}
            className={
              'min-h-11 px-4 py-2 rounded-xl text-xs font-bold border cursor-pointer ' +
              (darkMode
                ? 'bg-slate-800 border-slate-500 hover:bg-slate-700 text-slate-100'
                : 'bg-white border-stone-300 hover:bg-stone-100 text-stone-800')
            }
          >
            {copiedFeedback ? '✓ הועתק ללוח!' : 'העתק רשימה מסודרת'}
          </button>

          <button
            type="button"
            disabled={remainingCount === 0}
            onClick={handleSendWhatsApp}
            className="min-h-11 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold cursor-pointer"
          >
            שלח רשימת קניות ל-WhatsApp
          </button>
        </div>
      </div>
    </div>
  );
}
