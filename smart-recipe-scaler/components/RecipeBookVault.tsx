'use client';

import React, { useState, useMemo , useEffect } from 'react';
import {
  DEFAULT_CATEGORIES,
  SavedRecipeItem,
  BookExportScope,
  FIXED_PAGE_CAPACITY_LINES,
  buildFixedSizeBookPages,
} from '@/lib/recipeBook';
import { parseAndScaleLine, MeasureSystem } from '@/lib/recipeEngine';
import { downloadStructuredRecipeBookPdf } from '@/lib/pdfBookExporter';

interface RecipeBookVaultProps {
  savedRecipes: SavedRecipeItem[];
  onSaveCurrentRecipe: (meta: {
    title: string;
    category: string;
    subCategory: string;
    favorite: boolean;
  }) => void;
  onUpdateRecipe: (updated: SavedRecipeItem) => void;
  onLoadRecipeToScaler: (item: SavedRecipeItem) => void;
  onToggleFavorite: (id: string) => void;
  onDeleteRecipe: (id: string) => void;
  onUpdateRecipeCategory: (id: string, category: string, subCategory: string) => void;
  measureSystem: MeasureSystem;
  onReplaceAllRecipes?: (nextRecipes: SavedRecipeItem[]) => void;
  darkMode: boolean;
}

export default function RecipeBookVault({
  savedRecipes,
  onSaveCurrentRecipe,
  onUpdateRecipe,
  onLoadRecipeToScaler,
  onToggleFavorite,
  onDeleteRecipe,
  onUpdateRecipeCategory,
  onReplaceAllRecipes,
  measureSystem,
  darkMode,
}: RecipeBookVaultProps) {
  const [newTitle, setNewTitle] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<string>('קינוחים');
  const [customCategory, setCustomCategory] = useState<string>('');
  const [selectedSubCategory, setSelectedSubCategory] = useState<string>('עוגות');
  const [customSubCategory, setCustomSubCategory] = useState<string>('');
  const [newFavorite, setNewFavorite] = useState<boolean>(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState<string>('');
  const [editCategory, setEditCategory] = useState<string>('');
  const [editSubCategory, setEditSubCategory] = useState<string>('');
  const [editOriginalServings, setEditOriginalServings] = useState<number>(4);
  const [editTargetServings, setEditTargetServings] = useState<number>(4);
  const [editIngredients, setEditIngredients] = useState<string>('');
  const [editSteps, setEditSteps] = useState<string>('');

  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [exportScope, setExportScope] = useState<BookExportScope>('all');
  const [bookTitle, setBookTitle] = useState<string>('ספר המתכונים המשפחתי שלי');
  // מסך הספר נפתח במהדורת הספר בלבד; חלק הניהול/עריכה מוסתר עד לחיצה על הכפתור
  const [isEditingRecipes, setIsEditingRecipes] = useState<boolean>(false);
  const [copiedBook, setCopiedBook] = useState<boolean>(false);

  // מצב פעולות מרובות (Bulk Actions), חלון אישור והודעת שחזור (Undo)
  const [bulkConfirmAction, setBulkConfirmAction] = useState<'delete' | 'favorite' | null>(null);
  const [bulkToast, setBulkToast] = useState<{
    message: string;
    type: 'info' | 'delete' | 'favorite';
    canUndo?: boolean;
  } | null>(null);
  const [lastDeletedBackup, setLastDeletedBackup] = useState<{
    recipes: SavedRecipeItem[];
    selectedMap: Record<string, boolean>;
  } | null>(null);
  const bulkToastTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const showBulkToast = (
    message: string,
    type: 'info' | 'delete' | 'favorite',
    canUndo = false,
    durationMs = 4500
  ) => {
    setBulkToast({ message, type, canUndo });
    if (bulkToastTimerRef.current) {
      clearTimeout(bulkToastTimerRef.current);
    }
    bulkToastTimerRef.current = setTimeout(() => {
      setBulkToast(null);
    }, durationMs);
  };

  const selectedCount = useMemo(
    () => savedRecipes.filter((r) => !!selectedIds[r.id]).length,
    [savedRecipes, selectedIds]
  );

  const allSelected = savedRecipes.length > 0 && selectedCount === savedRecipes.length;

  const handleToggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds({});
      return;
    }
    const nextMap: Record<string, boolean> = {};
    for (const rec of savedRecipes) {
      nextMap[rec.id] = true;
    }
    setSelectedIds(nextMap);
  };

  const handleConfirmBulkAction = () => {
    const action = bulkConfirmAction;
    setBulkConfirmAction(null);
    if (!action) return;

    if (action === 'favorite') {
      const nextRecipes = savedRecipes.map((rec) =>
        selectedIds[rec.id] ? { ...rec, favorite: true } : rec
      );
      if (onReplaceAllRecipes) {
        onReplaceAllRecipes(nextRecipes);
      } else {
        for (const rec of nextRecipes) {
          if (selectedIds[rec.id]) onUpdateRecipe(rec);
        }
      }
      showBulkToast(
        'כל ' + selectedCount + ' המתכונים המסומנים סומנו בכוכב ⭐',
        'favorite',
        false,
        4500
      );
      return;
    }

    if (action === 'delete') {
      const snapshotRecipes = [...savedRecipes];
      const snapshotSelected: Record<string, boolean> = { ...selectedIds };
      setLastDeletedBackup({
        recipes: snapshotRecipes,
        selectedMap: snapshotSelected,
      });

      const remaining = savedRecipes.filter((rec) => !selectedIds[rec.id]);
      if (onReplaceAllRecipes) {
        onReplaceAllRecipes(remaining);
      } else {
        for (const rec of savedRecipes) {
          if (selectedIds[rec.id]) onDeleteRecipe(rec.id);
        }
      }
      setSelectedIds({});
      showBulkToast('כל המסומנים נמחקו -- ', 'delete', true, 10000);
    }
  };

  const handleCancelBulkAction = () => {
    setBulkConfirmAction(null);
    showBulkToast('ביטלת את האפשרות', 'info', false, 3500);
  };

  const handleUndoBulkDelete = () => {
    if (!lastDeletedBackup) return;
    if (onReplaceAllRecipes) {
      onReplaceAllRecipes(lastDeletedBackup.recipes);
    }
    setSelectedIds(lastDeletedBackup.selectedMap);
    setLastDeletedBackup(null);
    showBulkToast('המחיקה בוטלה — כל המתכונים הוחזרו ועדיין מסומנים ✅', 'info', false, 4500);
  };

  // מצב העברה מרובה לקטגוריה ותת-קטגוריה (Bulk Move)
  const [isBulkMoveOpen, setIsBulkMoveOpen] = useState<boolean>(false);
  const [moveTargetCategory, setMoveTargetCategory] = useState<string>('קינוחים');
  const [moveCustomCategory, setMoveCustomCategory] = useState<string>('');
  const [moveTargetSubCategory, setMoveTargetSubCategory] = useState<string>('עוגות');
  const [moveCustomSubCategory, setMoveCustomSubCategory] = useState<string>('');

  const moveSubCategoriesList = useMemo(() => {
    const activeCat = moveCustomCategory.trim() || moveTargetCategory;
    const base = DEFAULT_CATEGORIES[activeCat] || ['כללי'];
    const set = new Set<string>(base);
    savedRecipes.forEach((r) => {
      if (r.category === activeCat && r.subCategory) {
        set.add(r.subCategory);
      }
    });
    return Array.from(set);
  }, [moveTargetCategory, moveCustomCategory, savedRecipes]);

  const openBulkMoveModal = () => {
    const defaultCat = availableCategories[0] || 'כללי';
    const defaultSub = (DEFAULT_CATEGORIES[defaultCat] && DEFAULT_CATEGORIES[defaultCat][0]) || 'כללי';
    setMoveTargetCategory(defaultCat);
    setMoveCustomCategory('');
    setMoveTargetSubCategory(defaultSub);
    setMoveCustomSubCategory('');
    setIsBulkMoveOpen(true);
  };

  const handleConfirmBulkMove = (e: React.FormEvent) => {
    e.preventDefault();
    const finalCat = (moveCustomCategory.trim() || moveTargetCategory || 'כללי').trim();
    const finalSubCat = (moveCustomSubCategory.trim() || moveTargetSubCategory || 'כללי').trim();

    const nextRecipes = savedRecipes.map((rec) =>
      selectedIds[rec.id]
        ? { ...rec, category: finalCat, subCategory: finalSubCat }
        : rec
    );

    if (onReplaceAllRecipes) {
      onReplaceAllRecipes(nextRecipes);
    } else {
      for (const rec of savedRecipes) {
        if (selectedIds[rec.id]) {
          onUpdateRecipeCategory(rec.id, finalCat, finalSubCat);
        }
      }
    }

    setIsBulkMoveOpen(false);
    showBulkToast(
      'כל ' +
        selectedCount +
        ' המתכונים המסומנים הועברו לקטגוריה (' +
        finalCat +
        ' - ' +
        finalSubCat +
        ') 📁',
      'info',
      false,
      4500
    );
  };

  // הגדרות קטגוריית "מסומנים בכוכב" (ניתן להדלקה/כיבוי + שליטה לכל כוכב בנפרד)
  const [showStarredCategory, setShowStarredCategory] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    const saved = window.localStorage.getItem('vault_show_starred_cat');
    return saved === null ? true : saved === 'true';
  });

  const [keepStarredInRegularDefault, setKeepStarredInRegularDefault] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    const saved = window.localStorage.getItem('vault_keep_starred_regular');
    return saved === null ? true : saved === 'true';
  });

  const [perStarKeepInRegular, setPerStarKeepInRegular] = useState<Record<string, boolean>>(() => {
    if (typeof window === 'undefined') return {};
    try {
      const raw = window.localStorage.getItem('vault_per_star_keep_regular');
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  const toggleShowStarredCategory = () => {
    setShowStarredCategory((prev) => {
      const next = !prev;
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('vault_show_starred_cat', String(next));
      }
      return next;
    });
  };

  const toggleKeepStarredInRegularDefault = () => {
    setKeepStarredInRegularDefault((prev) => {
      const next = !prev;
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('vault_keep_starred_regular', String(next));
        window.localStorage.removeItem('vault_per_star_keep_regular');
      }
      setPerStarKeepInRegular({});
      return next;
    });
  };

  const isRecipeShownInRegular = (rec: SavedRecipeItem): boolean => {
    if (!rec.favorite) return true;
    if (!showStarredCategory) return true;
    if (Object.prototype.hasOwnProperty.call(perStarKeepInRegular, rec.id)) {
      return Boolean(perStarKeepInRegular[rec.id]);
    }
    return keepStarredInRegularDefault;
  };

  const togglePerRecipeInRegular = (recipeId: string) => {
    setPerStarKeepInRegular((prev) => {
      const currentVal = Object.prototype.hasOwnProperty.call(prev, recipeId)
        ? Boolean(prev[recipeId])
        : keepStarredInRegularDefault;
      const nextMap = { ...prev, [recipeId]: !currentVal };
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('vault_per_star_keep_regular', JSON.stringify(nextMap));
      }
      return nextMap;
    });
  };

  const starredRecipes = useMemo(
    () => savedRecipes.filter((r) => r.favorite),
    [savedRecipes]
  );

  const regularVisibleRecipes = useMemo(
    () => savedRecipes.filter((rec) => isRecipeShownInRegular(rec)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [savedRecipes, showStarredCategory, keepStarredInRegularDefault, perStarKeepInRegular]
  );

  const [generatedDateLabel, setGeneratedDateLabel] = useState<string>('');
  useEffect(() => {
    setGeneratedDateLabel(
      new Date().toLocaleDateString('he-IL', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    );
  }, []);

  const availableCategories = useMemo(() => {
    const set = new Set<string>(Object.keys(DEFAULT_CATEGORIES));
    savedRecipes.forEach((r) => {
      if (r.category) set.add(r.category);
    });
    return Array.from(set);
  }, [savedRecipes]);

  const availableSubCategories = useMemo(() => {
    const base = DEFAULT_CATEGORIES[selectedCategory] || ['כללי'];
    const set = new Set<string>(base);
    savedRecipes.forEach((r) => {
      if (r.category === selectedCategory && r.subCategory) {
        set.add(r.subCategory);
      }
    });
    return Array.from(set);
  }, [selectedCategory, savedRecipes]);

  const resolvedCategory = customCategory.trim() || selectedCategory || 'כללי';
  const resolvedSubCategory = customSubCategory.trim() || selectedSubCategory || 'כללי';

  const handleSaveClick = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveCurrentRecipe({
      title: newTitle.trim() || 'מתכון ללא שם',
      category: resolvedCategory,
      subCategory: resolvedSubCategory,
      favorite: newFavorite,
    });
    setNewTitle('');
    setCustomCategory('');
    setCustomSubCategory('');
    setNewFavorite(false);
  };

  const startEditingRecipe = (rec: SavedRecipeItem) => {
    setEditingId(rec.id);
    setEditTitle(rec.title);
    setEditCategory(rec.category);
    setEditSubCategory(rec.subCategory);
    setEditOriginalServings(rec.originalServings);
    setEditTargetServings(rec.targetServings);
    setEditIngredients(rec.rawIngredients);
    setEditSteps(rec.rawSteps);
  };

  const saveEditedRecipe = (original: SavedRecipeItem) => {
    onUpdateRecipe({
      ...original,
      title: editTitle.trim() || original.title,
      category: editCategory.trim() || 'כללי',
      subCategory: editSubCategory.trim() || 'כללי',
      originalServings: Math.max(1, editOriginalServings || 1),
      targetServings: Math.max(1, editTargetServings || 1),
      rawIngredients: editIngredients,
      rawSteps: editSteps,
    });
    setEditingId(null);
  };

  const toggleSelectId = (id: string) => {
    setSelectedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const recipesForBook = useMemo(() => {
    if (exportScope === 'favorites') {
      return savedRecipes.filter((r) => r.favorite);
    }
    if (exportScope === 'selected') {
      return savedRecipes.filter((r) => !!selectedIds[r.id]);
    }
    return savedRecipes;
  }, [savedRecipes, exportScope, selectedIds]);

  const { sheets, toc } = useMemo(
    () => buildFixedSizeBookPages(recipesForBook),
    [recipesForBook]
  );

  const scrollToSection = (elementId: string) => {
    if (typeof document === 'undefined') return;
    const el = document.getElementById(elementId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const buildBookPlainText = () => {
    if (sheets.length === 0) return 'אין מתכונים תואמים להצגה בספר המתכונים.';
    const lines: string[] = [
      '📖 ' + (bookTitle.trim() || 'ספר המתכונים שלי'),
      'עמוד 1 — כריכה ותוכן עניינים | גודל עמוד קבוע: ' +
        FIXED_PAGE_CAPACITY_LINES +
        ' שורות | תאריך: ' +
        generatedDateLabel,
      '====================================',
    ];

    for (const sheet of sheets) {
      lines.push(
        '\n--- עמוד ' + sheet.pageNumber + ' (' + sheet.usedLines + '/' + sheet.capacity + ') ---'
      );
      for (const blk of sheet.blocks) {
        if (blk.kind === 'category-banner') {
          lines.push('📁 ' + blk.title + ' [עמוד ' + blk.pageNumber + ']');
        } else if (blk.kind === 'subcategory-banner') {
          lines.push(
            '  📂 ' + blk.category + ' ← ' + blk.title + ' [עמוד ' + blk.pageNumber + ']'
          );
        } else if (blk.kind === 'recipe-part' && blk.recipe) {
          lines.push(
            '    • ' +
              blk.recipe.title +
              (blk.isContinuation ? ' (המשך)' : '') +
              ' [עמוד ' +
              blk.pageNumber +
              ']'
          );
          (blk.ingredients || []).forEach((ing) => lines.push('        * ' + ing));
          (blk.steps || []).forEach((st, i) => lines.push('        ' + (i + 1) + '. ' + st));
        }
      }
    }

    return lines.join('\n');
  };

  const handleCopyBookText = () => {
    navigator.clipboard.writeText(buildBookPlainText());
    setCopiedBook(true);
    setTimeout(() => setCopiedBook(false), 2000);
  };

  const surfaceClass = darkMode
    ? 'bg-slate-900 text-slate-100 border-slate-800'
    : 'bg-white text-stone-900 border-stone-200';
  const mutedClass = darkMode ? 'text-slate-400' : 'text-stone-500';
  const inputClass = darkMode
    ? 'bg-slate-800 text-slate-100 border-slate-700 focus:border-amber-400'
    : 'bg-white text-stone-900 border-stone-300 focus:border-amber-500';

  return (
    <div className="space-y-5">
      <div className="flex">
        <button
          type="button"
          onClick={() => setIsEditingRecipes((prev) => !prev)}
          className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-extrabold text-xs shadow-xs cursor-pointer transition-all"
        >
          {isEditingRecipes ? '📚 לספר המתכונים' : '🍳 לעריכת המתכונים'}
        </button>
      </div>

      {isEditingRecipes && (
      <section className={'p-4 sm:p-6 rounded-3xl shadow-sm border space-y-4 ' + surfaceClass}>
        {/* כותרת וסרגל ייצוא ספר מתכונים מותאם לנייד וטאבלט */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
          <div>
            <h2 className="font-black text-base sm:text-lg flex flex-wrap items-center gap-2">
              <span>📚 מתכונים שמורים ({savedRecipes.length})</span>
              <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-600">
                ⭐ {savedRecipes.filter((r) => r.favorite).length} מועדפים
              </span>
            </h2>
            <p className={mutedClass + ' text-xs mt-1'}>
              בחר מתכונים לייצוא, סמן ⭐ למועדפים, או לחץ &ldquo;השתמש במתכון&rdquo; להתאמת כמויות
            </p>
          </div>

          <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2">
            <input
              type="text"
              value={bookTitle}
              onChange={(e) => setBookTitle(e.target.value)}
              placeholder="כותרת לספר המתכונים..."
              className={'w-full sm:w-44 px-3 py-2.5 border rounded-xl text-xs ' + inputClass}
              title="כותרת ספר המתכונים"
            />

            <div className="grid grid-cols-2 sm:flex items-center gap-2">
              <select
                value={exportScope}
                onChange={(e) => setExportScope(e.target.value as BookExportScope)}
                className={'w-full sm:w-auto px-3 py-2.5 border rounded-xl text-xs font-semibold ' + inputClass}
              >
                <option value="all">ייצוא: הכל</option>
                <option value="selected">ייצוא: נבחרים</option>
                <option value="favorites">ייצוא: מועדפים</option>
              </select>

            </div>
          </div>
        </div>

        {/* סרגל פעולות מרובות — רשת 2x2 מסודרת בנייד, שורה אחת בטאבלט/מחשב */}
        {savedRecipes.length > 0 && (
          <div
            dir="rtl"
            className={
              'p-3 rounded-2xl border space-y-2.5 ' +
              (darkMode
                ? 'bg-slate-800/70 border-slate-700'
                : 'bg-amber-50/60 border-amber-200/80')
            }
          >
            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleToggleSelectAll}
                className={
                  'px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer text-center ' +
                  (allSelected
                    ? 'bg-gradient-to-r from-amber-500 to-orange-500 border-amber-500 text-white shadow-xs'
                    : darkMode
                    ? 'bg-slate-900 border-slate-600 text-slate-200 hover:bg-slate-700'
                    : 'bg-white border-stone-300 text-stone-800 hover:bg-stone-100')
                }
              >
                {allSelected ? '☑ בטל הכל' : '☐ בחר הכל'}
              </button>

              <button
                type="button"
                disabled={selectedCount === 0}
                onClick={() => setBulkConfirmAction('favorite')}
                className={
                  'px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer text-center disabled:opacity-40 disabled:cursor-not-allowed ' +
                  (darkMode
                    ? 'bg-amber-950/70 border-amber-600/60 text-amber-300 hover:bg-amber-900/70'
                    : 'bg-gradient-to-r from-amber-500 to-orange-500 border-amber-500 text-white shadow-xs hover:bg-amber-200/80')
                }
              >
                ⭐ סמן בכוכב
              </button>

              <button
                type="button"
                disabled={selectedCount === 0}
                onClick={openBulkMoveModal}
                className={
                  'px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer text-center disabled:opacity-40 disabled:cursor-not-allowed ' +
                  (darkMode
                    ? 'bg-indigo-950/70 border-indigo-600/70 text-indigo-300 hover:bg-indigo-900/70'
                    : 'bg-indigo-50 border-indigo-300 text-indigo-900 hover:bg-indigo-100')
                }
              >
                📁 העבר קטגוריה
              </button>

              <button
                type="button"
                disabled={selectedCount === 0}
                onClick={() => setBulkConfirmAction('delete')}
                className={
                  'px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer text-center disabled:opacity-40 disabled:cursor-not-allowed ' +
                  (darkMode
                    ? 'bg-red-950/70 border-red-700/70 text-red-300 hover:bg-red-900/70'
                    : 'bg-red-50 border-red-300 text-red-800 hover:bg-red-100')
                }
              >
                🗑️ מחק מסומנים
              </button>
            </div>

            <div className="flex items-center justify-between text-[11px] font-semibold px-0.5">
              <span className={mutedClass}>
                מסומנים: <strong className={darkMode ? 'text-amber-300' : 'text-amber-700'}>{selectedCount}</strong> מתוך {savedRecipes.length}
              </span>
              {selectedCount > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedIds({})}
                  className="text-orange-600 hover:underline font-bold cursor-pointer"
                >
                  נקה בחירה
                </button>
              )}
            </div>
          </div>
        )}

        {/* חלון אישור: האם אתה בטוח? */}
        {bulkConfirmAction && (
          <div
            dir="rtl"
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <div
              className={
                'w-full max-w-md p-6 rounded-3xl border shadow-2xl space-y-4 ' +
                (darkMode
                  ? 'bg-slate-900 border-slate-700 text-slate-100'
                  : 'bg-white border-stone-200 text-stone-900')
              }
            >
              <h3 className="text-lg font-black">האם אתה בטוח?</h3>
              <p className={mutedClass + ' text-sm'}>
                {bulkConfirmAction === 'delete'
                  ? 'פעולה זו תמחק ' + selectedCount + ' מתכונים מסומנים מספר המתכונים.'
                  : 'פעולה זו תהפוך את כל ' + selectedCount + ' המתכונים המסומנים למועדפים (כוכב ⭐).'}
              </p>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={handleCancelBulkAction}
                  className={
                    'px-4 py-2.5 rounded-xl text-xs font-bold border cursor-pointer ' +
                    (darkMode
                      ? 'bg-slate-800 border-slate-600 text-slate-200 hover:bg-slate-700'
                      : 'bg-stone-100 border-stone-300 text-stone-800 hover:bg-stone-200')
                  }
                >
                  לא
                </button>
                <button
                  type="button"
                  onClick={handleConfirmBulkAction}
                  className={
                    'px-4 py-2.5 rounded-xl text-xs font-extrabold text-white cursor-pointer ' +
                    (bulkConfirmAction === 'delete'
                      ? 'bg-red-600 hover:bg-red-500'
                      : 'bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600')
                  }
                >
                  כן
                </button>
              </div>
            </div>
          </div>
        )}

        {/* הודעה קופצת לפעולות מרובות + כפתור לביטול לחץ כאן */}
        {bulkToast && (
          <div
            dir="rtl"
            role="status"
            aria-live="polite"
            className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 w-[92%] max-w-xl px-4 py-3.5 rounded-2xl shadow-2xl border flex items-center justify-between gap-3"
            style={{
              backgroundColor:
                bulkToast.type === 'delete'
                  ? darkMode
                    ? '#7f1d1d'
                    : '#fef2f2'
                  : bulkToast.type === 'favorite'
                  ? darkMode
                    ? '#78350f'
                    : '#fffbeb'
                  : darkMode
                  ? '#1e293b'
                  : '#f8fafc',
              borderColor:
                bulkToast.type === 'delete'
                  ? '#f87171'
                  : bulkToast.type === 'favorite'
                  ? '#f59e0b'
                  : '#94a3b8',
              color:
                bulkToast.type === 'delete'
                  ? darkMode
                    ? '#fef2f2'
                    : '#991b1b'
                  : bulkToast.type === 'favorite'
                  ? darkMode
                    ? '#fef3c7'
                    : '#92400e'
                  : darkMode
                  ? '#f1f5f9'
                  : '#1e293b',
            }}
          >
            <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm font-extrabold">
              <span>{bulkToast.message}</span>
              {bulkToast.canUndo && (
                <button
                  type="button"
                  onClick={handleUndoBulkDelete}
                  className="px-3 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-stone-950 text-xs font-black shadow-xs cursor-pointer transition"
                >
                  לביטול לחץ כאן
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setBulkToast(null)}
              aria-label="סגור הודעה"
              className="text-xs font-black opacity-70 hover:opacity-100 px-1.5 py-0.5 rounded-lg cursor-pointer shrink-0"
            >
              ✕
            </button>
          </div>
        )}

        {/* הגדרות הצגת קטגוריית כוכבים */}
        {savedRecipes.length > 0 && (
          <div
            dir="rtl"
            className={
              'p-3 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 ' +
              (darkMode
                ? 'bg-slate-900/80 border-slate-700'
                : 'bg-stone-50/90 border-stone-200/80')
            }
          >
            <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={toggleShowStarredCategory}
                className={
                  'px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer text-right sm:text-center ' +
                  (showStarredCategory
                    ? darkMode
                      ? 'bg-amber-500/20 border-amber-400 text-amber-200 shadow-xs'
                      : 'bg-gradient-to-r from-amber-500 to-orange-500 border-amber-500 text-white shadow-xs'
                    : darkMode
                    ? 'bg-slate-800/70 border-slate-700 text-slate-400 hover:bg-slate-800'
                    : 'bg-stone-100 border-stone-300 text-stone-500 hover:bg-stone-200/70')
                }
              >
                ⭐ קטגוריית &quot;מסומנים בכוכב&quot;: {showStarredCategory ? 'דלוק' : 'כבוי'}
              </button>

              {showStarredCategory && (
                <button
                  type="button"
                  onClick={toggleKeepStarredInRegularDefault}
                  className={
                    'px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer text-right sm:text-center ' +
                    (keepStarredInRegularDefault
                      ? darkMode
                        ? 'bg-sky-500/20 border-sky-400 text-sky-200 shadow-xs'
                        : 'bg-sky-600 border-sky-600 text-white shadow-xs'
                      : darkMode
                      ? 'bg-slate-800/70 border-slate-700 text-slate-400 hover:bg-slate-800'
                      : 'bg-stone-100 border-stone-300 text-stone-500 hover:bg-stone-200/70')
                  }
                >
                  📌 הצג גם בקטגוריה רגילה: {keepStarredInRegularDefault ? 'דלוק' : 'כבוי'}
                </button>
              )}
            </div>
          </div>
        )}

        {/* חלון העברת כל המסומנים לקטגוריה ותת-קטגוריה */}
        {isBulkMoveOpen && (
          <div
            dir="rtl"
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <form
              onSubmit={handleConfirmBulkMove}
              className={
                'w-full max-w-md p-6 rounded-3xl border shadow-2xl space-y-4 ' +
                (darkMode
                  ? 'bg-slate-900 border-slate-700 text-slate-100'
                  : 'bg-white border-stone-200 text-stone-900')
              }
            >
              <div>
                <h3 className="text-lg font-black">
                  📁 העברת {selectedCount} מתכונים מסומנים לקטגוריה
                </h3>
                <p className={mutedClass + ' text-xs mt-1'}>
                  בחר קטגוריה ותת-קטגוריה קיימות או הקלד שמות חדשים
                </p>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-bold mb-1">קטגוריה ראשית</label>
                  <select
                    value={moveTargetCategory}
                    onChange={(e) => {
                      const nextCat = e.target.value;
                      setMoveTargetCategory(nextCat);
                      const firstSub =
                        (DEFAULT_CATEGORIES[nextCat] && DEFAULT_CATEGORIES[nextCat][0]) || 'כללי';
                      setMoveTargetSubCategory(firstSub);
                    }}
                    className={'w-full px-3 py-2 rounded-xl border text-xs font-semibold ' + inputClass}
                  >
                    {availableCategories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={moveCustomCategory}
                    onChange={(e) => setMoveCustomCategory(e.target.value)}
                    placeholder="או הקלד קטגוריה חדשה..."
                    className={'w-full mt-1.5 px-3 py-1.5 rounded-xl border text-xs ' + inputClass}
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold mb-1">תת-קטגוריה</label>
                  <select
                    value={moveTargetSubCategory}
                    onChange={(e) => setMoveTargetSubCategory(e.target.value)}
                    className={'w-full px-3 py-2 rounded-xl border text-xs font-semibold ' + inputClass}
                  >
                    {moveSubCategoriesList.map((sub) => (
                      <option key={sub} value={sub}>
                        {sub}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={moveCustomSubCategory}
                    onChange={(e) => setMoveCustomSubCategory(e.target.value)}
                    placeholder="או הקלד תת-קטגוריה חדשה..."
                    className={'w-full mt-1.5 px-3 py-1.5 rounded-xl border text-xs ' + inputClass}
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsBulkMoveOpen(false);
                    showBulkToast('ביטלת את האפשרות', 'info', false, 3500);
                  }}
                  className={
                    'px-4 py-2 rounded-xl text-xs font-bold border cursor-pointer ' +
                    (darkMode
                      ? 'bg-slate-800 border-slate-600 text-slate-200 hover:bg-slate-700'
                      : 'bg-stone-100 border-stone-300 text-stone-800 hover:bg-stone-200')
                  }
                >
                  ביטול
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl text-xs font-extrabold bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer"
                >
                  העבר עכשיו
                </button>
              </div>
            </form>
          </div>
        )}

        {savedRecipes.length === 0 ? (
          <div className={mutedClass + ' text-sm py-10 text-center border rounded-2xl'}>
            עדיין לא נשמרו מתכונים. שמור מתכון ממסך הבישול כדי להתחיל.
          </div>
        ) : (
          <div className="space-y-5">
            {/* קטגוריית מסומנים בכוכב */}
            {showStarredCategory && starredRecipes.length > 0 && (
              <div
                dir="rtl"
                className={
                  'p-3.5 sm:p-4 rounded-2xl border space-y-3 ' +
                  (darkMode
                    ? 'bg-amber-950/20 border-amber-500/35'
                    : 'bg-amber-50/70 border-amber-300/75')
                }
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-black text-sm sm:text-base flex items-center gap-1.5 text-amber-600">
                    <span>⭐ מסומנים בכוכב ({starredRecipes.length})</span>
                  </h3>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {starredRecipes.map((rec) => {
                    const isSelected = !!selectedIds[rec.id];
                    const isEditing = editingId === rec.id;

                    return (
                      <div
                        key={rec.id}
                        className={
                          'p-4 rounded-2xl border flex flex-col justify-between gap-3 transition-all ' +
                          (darkMode
                            ? 'bg-slate-900/90 border-slate-700/90'
                            : 'bg-white border-stone-200/90 shadow-xs')
                        }
                      >
                        {isEditing ? (
                          <div className="space-y-2.5">
                            <input
                              type="text"
                              value={editTitle}
                              onChange={(e) => setEditTitle(e.target.value)}
                              placeholder="שם המתכון"
                              className={'w-full px-3 py-2 border rounded-xl text-sm font-bold ' + inputClass}
                            />
                            <div className="grid grid-cols-2 gap-2">
                              <input
                                type="text"
                                value={editCategory}
                                onChange={(e) => setEditCategory(e.target.value)}
                                placeholder="קטגוריה"
                                className={'w-full px-2.5 py-2 border rounded-xl text-xs ' + inputClass}
                              />
                              <input
                                type="text"
                                value={editSubCategory}
                                onChange={(e) => setEditSubCategory(e.target.value)}
                                placeholder="תת-קטגוריה"
                                className={'w-full px-2.5 py-2 border rounded-xl text-xs ' + inputClass}
                              />
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <label className={mutedClass + ' text-[11px]'}>מנות במקור:</label>
                                <input
                                  type="number"
                                  min={1}
                                  value={editOriginalServings}
                                  onChange={(e) => setEditOriginalServings(Number(e.target.value))}
                                  className={'w-full px-2 py-1.5 border rounded-xl text-xs text-center ' + inputClass}
                                />
                              </div>
                              <div>
                                <label className={mutedClass + ' text-[11px]'}>מנות רצוי:</label>
                                <input
                                  type="number"
                                  min={1}
                                  value={editTargetServings}
                                  onChange={(e) => setEditTargetServings(Number(e.target.value))}
                                  className={'w-full px-2 py-1.5 border rounded-xl text-xs text-center ' + inputClass}
                                />
                              </div>
                            </div>
                            <div>
                              <label className={mutedClass + ' text-[11px]'}>מצרכים:</label>
                              <textarea
                                rows={4}
                                value={editIngredients}
                                onChange={(e) => setEditIngredients(e.target.value)}
                                className={'w-full p-2.5 border rounded-xl text-xs ' + inputClass}
                              />
                            </div>
                            <div>
                              <label className={mutedClass + ' text-[11px]'}>שלבי הכנה:</label>
                              <textarea
                                rows={3}
                                value={editSteps}
                                onChange={(e) => setEditSteps(e.target.value)}
                                className={'w-full p-2.5 border rounded-xl text-xs ' + inputClass}
                              />
                            </div>
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setEditingId(null)}
                                className={
                                  'px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ' +
                                  (darkMode ? 'bg-slate-700 text-slate-200' : 'bg-stone-200 text-stone-700')
                                }
                              >
                                ביטול
                              </button>
                              <button
                                type="button"
                                onClick={() => saveEditedRecipe(rec)}
                                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs cursor-pointer"
                              >
                                שמור שינויים
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="flex items-start justify-between gap-2.5">
                              <div className="flex items-start gap-2.5 min-w-0">
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  onChange={() => toggleSelectId(rec.id)}
                                  className="mt-1.5 w-4 h-4 rounded accent-amber-500 cursor-pointer shrink-0"
                                  title="בחר לספר המתכונים"
                                />
                                <div className="min-w-0">
                                  <div className="font-black text-sm sm:text-base leading-snug break-words">
                                    {rec.title}
                                  </div>
                                  <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                                    <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-600 font-bold">
                                      {rec.category}
                                    </span>
                                    <span
                                      className={
                                        'text-[11px] px-2.5 py-0.5 rounded-full font-semibold ' +
                                        (darkMode
                                          ? 'bg-slate-800 text-slate-300'
                                          : 'bg-stone-100 text-stone-700')
                                      }
                                    >
                                      {rec.subCategory}
                                    </span>
                                    <span className={mutedClass + ' text-[11px] font-semibold'}>
                                      • {rec.targetServings} מנות
                                    </span>
                                    {rec.favorite && showStarredCategory && (
                                      <button
                                        type="button"
                                        onClick={() => togglePerRecipeInRegular(rec.id)}
                                        className={
                                          'text-[11px] px-2 py-0.5 rounded-full font-bold border transition cursor-pointer ' +
                                          (isRecipeShownInRegular(rec)
                                            ? darkMode
                                              ? 'bg-sky-500/25 border-sky-400 text-sky-200 shadow-2xs'
                                              : 'bg-sky-600 border-sky-600 text-white shadow-2xs'
                                            : darkMode
                                            ? 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                                            : 'bg-stone-100 border-stone-300 text-stone-600 hover:bg-stone-200/70')
                                        }
                                      >
                                        {isRecipeShownInRegular(rec) ? '📌 גם ברגילה' : '⭐ רק בכוכבים'}
                                      </button>
                                    )}
                                  </div>
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={() => onToggleFavorite(rec.id)}
                                className="w-9 h-9 rounded-xl flex items-center justify-center text-lg hover:bg-amber-500/10 cursor-pointer shrink-0"
                                title={rec.favorite ? 'הסר ממועדפים' : 'הוסף למועדפים'}
                              >
                                {rec.favorite ? '⭐' : '☆'}
                              </button>
                            </div>

                            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-stone-500/15">
                              <input
                                type="text"
                                defaultValue={rec.category}
                                onBlur={(e) =>
                                  onUpdateRecipeCategory(
                                    rec.id,
                                    e.target.value.trim() || rec.category,
                                    rec.subCategory
                                  )
                                }
                                className={'w-full px-2.5 py-1.5 border rounded-xl text-[11px] ' + inputClass}
                                title="שנה קטגוריה"
                              />
                              <input
                                type="text"
                                defaultValue={rec.subCategory}
                                onBlur={(e) =>
                                  onUpdateRecipeCategory(
                                    rec.id,
                                    rec.category,
                                    e.target.value.trim() || rec.subCategory
                                  )
                                }
                                className={'w-full px-2.5 py-1.5 border rounded-xl text-[11px] ' + inputClass}
                                title="שנה תת-קטגוריה"
                              />
                            </div>

                            <div className="grid grid-cols-12 gap-2">
                              <button
                                type="button"
                                onClick={() => onLoadRecipeToScaler(rec)}
                                className="col-span-6 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white font-extrabold text-xs shadow-xs cursor-pointer transition-all"
                              >
                                🍳 השתמש במתכון
                              </button>
                              <button
                                type="button"
                                onClick={() => startEditingRecipe(rec)}
                                className={
                                  'col-span-3 py-2 rounded-xl text-xs font-bold border cursor-pointer ' +
                                  (darkMode
                                    ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                                    : 'bg-stone-50 border-stone-300 text-stone-700 hover:bg-stone-100')
                                }
                              >
                                עריכה
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (
                                    typeof window === 'undefined' ||
                                    window.confirm(
                                      'האם אתה בטוח שאתה רוצה למחוק את "' + rec.title + '"?'
                                    )
                                  ) {
                                    onDeleteRecipe(rec.id);
                                  }
                                }}
                                className="col-span-3 py-2 rounded-xl bg-red-600/12 hover:bg-red-600 text-red-600 hover:text-white font-bold text-xs transition-colors cursor-pointer"
                              >
                                מחק
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* רשימת המתכונים בקטגוריות הרגילות */}
            {regularVisibleRecipes.length === 0 ? (
              <div className={mutedClass + ' text-xs py-6 text-center border rounded-2xl'}>
                כל המתכונים שלך מסומנים בכוכב ומוצגים למעלה בקטגוריית &quot;מסומנים בכוכב&quot; ⭐
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {regularVisibleRecipes.map((rec) => {
                  const isSelected = !!selectedIds[rec.id];
                  const isEditing = editingId === rec.id;

                  return (
                    <div
                      key={rec.id}
                      className={
                        'p-4 rounded-2xl border flex flex-col justify-between gap-3 transition-all ' +
                        (darkMode
                          ? 'bg-slate-900/90 border-slate-700/90'
                          : 'bg-white border-stone-200/90 shadow-xs')
                      }
                    >
                      {isEditing ? (
                        <div className="space-y-2.5">
                          <input
                            type="text"
                            value={editTitle}
                            onChange={(e) => setEditTitle(e.target.value)}
                            placeholder="שם המתכון"
                            className={'w-full px-3 py-2 border rounded-xl text-sm font-bold ' + inputClass}
                          />
                          <div className="grid grid-cols-2 gap-2">
                            <input
                              type="text"
                              value={editCategory}
                              onChange={(e) => setEditCategory(e.target.value)}
                              placeholder="קטגוריה"
                              className={'w-full px-2.5 py-2 border rounded-xl text-xs ' + inputClass}
                            />
                            <input
                              type="text"
                              value={editSubCategory}
                              onChange={(e) => setEditSubCategory(e.target.value)}
                              placeholder="תת-קטגוריה"
                              className={'w-full px-2.5 py-2 border rounded-xl text-xs ' + inputClass}
                            />
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className={mutedClass + ' text-[11px]'}>מנות במקור:</label>
                              <input
                                type="number"
                                min={1}
                                value={editOriginalServings}
                                onChange={(e) => setEditOriginalServings(Number(e.target.value))}
                                className={'w-full px-2 py-1.5 border rounded-xl text-xs text-center ' + inputClass}
                              />
                            </div>
                            <div>
                              <label className={mutedClass + ' text-[11px]'}>מנות רצוי:</label>
                              <input
                                type="number"
                                min={1}
                                value={editTargetServings}
                                onChange={(e) => setEditTargetServings(Number(e.target.value))}
                                className={'w-full px-2 py-1.5 border rounded-xl text-xs text-center ' + inputClass}
                              />
                            </div>
                          </div>
                          <div>
                            <label className={mutedClass + ' text-[11px]'}>מצרכים:</label>
                            <textarea
                              rows={4}
                              value={editIngredients}
                              onChange={(e) => setEditIngredients(e.target.value)}
                              className={'w-full p-2.5 border rounded-xl text-xs ' + inputClass}
                            />
                          </div>
                          <div>
                            <label className={mutedClass + ' text-[11px]'}>שלבי הכנה:</label>
                            <textarea
                              rows={3}
                              value={editSteps}
                              onChange={(e) => setEditSteps(e.target.value)}
                              className={'w-full p-2.5 border rounded-xl text-xs ' + inputClass}
                            />
                          </div>
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className={
                                'px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ' +
                                (darkMode ? 'bg-slate-700 text-slate-200' : 'bg-stone-200 text-stone-700')
                              }
                            >
                              ביטול
                            </button>
                            <button
                              type="button"
                              onClick={() => saveEditedRecipe(rec)}
                              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs cursor-pointer"
                            >
                              שמור שינויים
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-start justify-between gap-2.5">
                            <div className="flex items-start gap-2.5 min-w-0">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => toggleSelectId(rec.id)}
                                className="mt-1.5 w-4 h-4 rounded accent-amber-500 cursor-pointer shrink-0"
                                title="בחר לספר המתכונים"
                              />
                              <div className="min-w-0">
                                <div className="font-black text-sm sm:text-base leading-snug break-words">
                                  {rec.title}
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                                  <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-600 font-bold">
                                    {rec.category}
                                  </span>
                                  <span
                                    className={
                                      'text-[11px] px-2.5 py-0.5 rounded-full font-semibold ' +
                                      (darkMode
                                        ? 'bg-slate-800 text-slate-300'
                                        : 'bg-stone-100 text-stone-700')
                                    }
                                  >
                                    {rec.subCategory}
                                  </span>
                                  <span className={mutedClass + ' text-[11px] font-semibold'}>
                                    • {rec.targetServings} מנות
                                  </span>
                                  {rec.favorite && showStarredCategory && (
                                    <button
                                      type="button"
                                      onClick={() => togglePerRecipeInRegular(rec.id)}
                                      className={
                                        'text-[11px] px-2 py-0.5 rounded-full font-bold border transition cursor-pointer ' +
                                        (isRecipeShownInRegular(rec)
                                          ? darkMode
                                            ? 'bg-sky-500/25 border-sky-400 text-sky-200 shadow-2xs'
                                            : 'bg-sky-600 border-sky-600 text-white shadow-2xs'
                                          : darkMode
                                          ? 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                                          : 'bg-stone-100 border-stone-300 text-stone-600 hover:bg-stone-200/70')
                                      }
                                    >
                                      {isRecipeShownInRegular(rec) ? '📌 גם ברגילה' : '⭐ רק בכוכבים'}
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => onToggleFavorite(rec.id)}
                              className="w-9 h-9 rounded-xl flex items-center justify-center text-lg hover:bg-amber-500/10 cursor-pointer shrink-0"
                              title={rec.favorite ? 'הסר ממועדפים' : 'הוסף למועדפים'}
                            >
                              {rec.favorite ? '⭐' : '☆'}
                            </button>
                          </div>

                          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-stone-500/15">
                            <input
                              type="text"
                              defaultValue={rec.category}
                              onBlur={(e) =>
                                onUpdateRecipeCategory(
                                  rec.id,
                                  e.target.value.trim() || rec.category,
                                  rec.subCategory
                                )
                              }
                              className={'w-full px-2.5 py-1.5 border rounded-xl text-[11px] ' + inputClass}
                              title="שנה קטגוריה"
                            />
                            <input
                              type="text"
                              defaultValue={rec.subCategory}
                              onBlur={(e) =>
                                onUpdateRecipeCategory(
                                  rec.id,
                                  rec.category,
                                  e.target.value.trim() || rec.subCategory
                                )
                              }
                              className={'w-full px-2.5 py-1.5 border rounded-xl text-[11px] ' + inputClass}
                              title="שנה תת-קטגוריה"
                            />
                          </div>

                          <div className="grid grid-cols-12 gap-2">
                            <button
                              type="button"
                              onClick={() => onLoadRecipeToScaler(rec)}
                              className="col-span-6 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white font-extrabold text-xs shadow-xs cursor-pointer transition-all"
                            >
                              🍳 השתמש במתכון
                            </button>
                            <button
                              type="button"
                              onClick={() => startEditingRecipe(rec)}
                              className={
                                'col-span-3 py-2 rounded-xl text-xs font-bold border cursor-pointer ' +
                                (darkMode
                                  ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                                  : 'bg-stone-50 border-stone-300 text-stone-700 hover:bg-stone-100')
                              }
                            >
                              עריכה
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (
                                  typeof window === 'undefined' ||
                                  window.confirm(
                                    'האם אתה בטוח שאתה רוצה למחוק את "' + rec.title + '"?'
                                  )
                                ) {
                                  onDeleteRecipe(rec.id);
                                }
                              }}
                              className="col-span-3 py-2 rounded-xl bg-red-600/12 hover:bg-red-600 text-red-600 hover:text-white font-bold text-xs transition-colors cursor-pointer"
                            >
                              מחק
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>
      )}

      {!isEditingRecipes && (
        <section className={'p-4 sm:p-6 rounded-3xl shadow-md border space-y-6 ' + surfaceClass}>
          <div
            style={{ pageBreakAfter: 'always', breakAfter: 'page' }}
            className={
              'p-4 sm:p-6 rounded-2xl border space-y-4 ' +
              (darkMode
                ? 'bg-gradient-to-b from-amber-500/15 to-slate-900 border-amber-500/30'
                : 'bg-gradient-to-b from-amber-50 to-white border-amber-200')
            }
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-amber-600">
              <span>
                מהדורת ספר מתכונים • גודל עמוד קבוע ({FIXED_PAGE_CAPACITY_LINES} שורות לעמוד)
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-amber-500/15">עמוד 1</span>
            </div>

            <div className="text-center space-y-1.5 py-2">
              <h2 className="text-xl sm:text-3xl font-black">
                {bookTitle.trim() || 'ספר המתכונים שלי'}
              </h2>
              <p className={mutedClass + ' text-xs'}>
                תאריך הפקה: {generatedDateLabel} • {recipesForBook.length} מתכונים • {sheets.length}{' '}
                עמודי תוכן • מידות:{' '}
                {measureSystem === 'us' ? 'אמריקאיות (cup / tbsp / oz)' : 'מטריות / ישראליות'}
              </p>
            </div>

            {toc.length > 0 && (
              <div
                className={
                  'p-4 rounded-xl border space-y-3 ' +
                  (darkMode ? 'bg-slate-900/80 border-slate-700' : 'bg-white border-amber-200/80')
                }
              >
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-base">תוכן עניינים</h3>
                  <span className={mutedClass + ' text-xs'}>עמוד 1</span>
                </div>

                <div className="space-y-3">
                  {toc.map((cat) => (
                    <div
                      key={cat.category}
                      className="space-y-1.5 border-b border-stone-500/15 pb-2.5 last:border-b-0 last:pb-0"
                    >
                      <div className="flex items-center justify-between">
                        <button
                          type="button"
                          onClick={() => scrollToSection(cat.categoryDomId)}
                          className="font-bold text-sm text-amber-600 hover:underline cursor-pointer text-right"
                        >
                          {cat.category}
                        </button>
                        <span className="text-xs font-bold text-amber-600">
                          עמוד {cat.categoryPage}
                        </span>
                      </div>

                      <ul className="space-y-1.5 pr-3 text-xs">
                        {cat.subCategories.map((sub) => (
                          <li key={sub.subCategory} className="space-y-1">
                            <div className="flex items-center justify-between">
                              <button
                                type="button"
                                onClick={() => scrollToSection(sub.subDomId)}
                                className="font-semibold hover:underline cursor-pointer text-right"
                              >
                                {sub.subCategory} ({sub.recipes.length})
                              </button>
                              <span className={mutedClass + ' font-medium'}>
                                עמוד {sub.subPage}
                              </span>
                            </div>

                            <ul className="pr-4 space-y-0.5">
                              {sub.recipes.map((r) => (
                                <li
                                  key={r.id}
                                  className="flex items-center justify-between text-[11px]"
                                >
                                  <button
                                    type="button"
                                    onClick={() => scrollToSection(r.domId)}
                                    className={
                                      mutedClass + ' hover:underline cursor-pointer text-right'
                                    }
                                  >
                                    {r.favorite ? '⭐ ' : ''}
                                    {r.title}
                                  </button>
                                  <span className={mutedClass}>עמוד {r.pageNumber}</span>
                                </li>
                              ))}
                            </ul>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-500/20 pb-4">
            <span className={mutedClass + ' text-xs'}>
              גודל עמוד קבוע ({FIXED_PAGE_CAPACITY_LINES} שורות) • גלישה אוטומטית לעמוד הבא וכלל שבר בין מתכונים
            </span>

            <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={handleCopyBookText}
                className="px-3.5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white font-extrabold text-xs cursor-pointer"
              >
                {copiedBook ? 'הספר הועתק!' : 'העתק טקסט ספר'}
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadStructuredRecipeBookPdf({
                    bookTitle: bookTitle.trim() || 'ספר המתכונים שלי',
                    dateLabel: generatedDateLabel,
                    scopeLabel:
                      exportScope === 'all'
                        ? 'הכל'
                        : exportScope === 'favorites'
                        ? 'רק מועדפים'
                        : 'רק נבחרים',
                    measureSystem,
                    sheets,
                    toc,
                  })
                }
                className={
                  'px-3.5 py-2.5 rounded-xl text-xs font-bold border cursor-pointer ' +
                  (darkMode
                    ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                    : 'bg-stone-100 border-stone-200 text-stone-800 hover:bg-stone-200')
                }
              >
                הורד PDF מסודר
              </button>
            </div>
          </div>

          {sheets.length === 0 ? (
            <div className={mutedClass + ' text-sm py-6 text-center'}>
              אין מתכונים להצגה עבור הבחירה הנוכחית.
            </div>
          ) : (
            <div className="space-y-6">
              {sheets.map((sheet) => {
                const isBannerSheet =
                  sheet.blocks.length === 1 &&
                  (sheet.blocks[0].kind === 'category-banner' ||
                    sheet.blocks[0].kind === 'subcategory-banner');
                const recipeBlocks = sheet.blocks.filter((b) => b.kind === 'recipe-part');

                return (
                  <div
                    key={sheet.pageNumber}
                    style={{
                      width: '100%',
                      maxWidth: '720px',
                      aspectRatio: '210 / 297',
                      pageBreakAfter: 'always',
                      breakAfter: 'page',
                    }}
                    className={
                      'mx-auto p-4 sm:p-6 rounded-2xl border flex flex-col justify-between overflow-hidden ' +
                      (darkMode
                        ? 'bg-slate-800/40 border-slate-700'
                        : 'bg-stone-50/70 border-stone-300')
                    }
                  >
                    <div className="flex items-center justify-between border-b border-stone-500/20 pb-2 text-xs shrink-0">
                      <span className="font-bold text-amber-600">עמוד {sheet.pageNumber}</span>
                      <span className={mutedClass + ' font-mono text-[11px]'}>
                        דף PDF (A4) • {sheet.usedLines}/{sheet.capacity} שורות ({sheet.fillFraction})
                      </span>
                    </div>

                    {isBannerSheet ? (
                      <div
                        id={sheet.blocks[0].domId}
                        className="flex-1 flex flex-col items-center justify-center text-center px-4 sm:px-6 space-y-4"
                      >
                        <div className="text-xs uppercase tracking-widest font-bold text-amber-600">
                          {sheet.blocks[0].kind === 'category-banner'
                            ? 'קטגוריה ראשית • עמוד ' + sheet.blocks[0].pageNumber
                            : sheet.blocks[0].category + ' • עמוד ' + sheet.blocks[0].pageNumber}
                        </div>
                        <h3
                          className={
                            sheet.blocks[0].kind === 'category-banner'
                              ? 'text-3xl sm:text-5xl font-extrabold text-amber-600'
                              : 'text-2xl sm:text-4xl font-bold'
                          }
                        >
                          {sheet.blocks[0].title}
                        </h3>
                        <p className={mutedClass + ' text-sm'}>
                          {sheet.blocks[0].recipeCount || 0} מתכונים בחלק זה
                        </p>
                      </div>
                    ) : (
                      <div
                        className={
                          'flex-1 my-3 overflow-hidden ' +
                          (recipeBlocks.length > 1
                            ? 'grid grid-cols-1 sm:grid-cols-2 gap-3 content-start'
                            : 'space-y-3')
                        }
                      >
                        {sheet.blocks.map((blk, bIdx) => {
                          if (blk.kind === 'recipe-part' && blk.recipe) {
                            const rec = blk.recipe;
                            const factor =
                              rec.originalServings > 0
                                ? rec.targetServings / rec.originalServings
                                : 1;
                            const ings = (blk.ingredients || []).map(
                              (l) =>
                                parseAndScaleLine(
                                  l,
                                  factor,
                                  rec.dietMode,
                                  rec.convertToGrams,
                                  measureSystem
                                ).displayText
                            );
                            const steps = blk.steps || [];

                            return (
                              <article
                                key={blk.domId + '-' + bIdx}
                                id={blk.domId}
                                className={
                                  'p-3.5 rounded-xl border space-y-1.5 ' +
                                  (darkMode
                                    ? 'bg-slate-900 border-slate-800'
                                    : 'bg-white border-stone-200')
                                }
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <h5 className="font-bold text-sm">
                                    {rec.favorite ? '⭐ ' : ''}
                                    {rec.title}
                                    {blk.isContinuation ? ' (המשך)' : ''}
                                  </h5>
                                  <span className={mutedClass + ' text-[11px] shrink-0'}>
                                    {rec.targetServings} מנות • עמוד {blk.pageNumber}
                                  </span>
                                </div>

                                {ings.length > 0 && (
                                  <ul className="list-disc list-inside text-[11px] space-y-0.5">
                                    {ings.map((line, i) => (
                                      <li key={i}>{line}</li>
                                    ))}
                                  </ul>
                                )}

                                {steps.length > 0 && (
                                  <ol className="list-decimal list-inside text-[11px] space-y-0.5">
                                    {steps.map((st, i) => (
                                      <li key={i}>{st}</li>
                                    ))}
                                  </ol>
                                )}
                              </article>
                            );
                          }
                          return null;
                        })}
                      </div>
                    )}

                    <div
                      className={
                        mutedClass +
                        ' pt-2 border-t border-stone-500/15 text-[11px] flex justify-between shrink-0'
                      }
                    >
                      <span>{bookTitle.trim() || 'ספר המתכונים שלי'}</span>
                      <span className="font-bold">עמוד {sheet.pageNumber}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
