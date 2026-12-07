'use client';

import React, { useState, useMemo, useEffect } from 'react';
import {
  DietMode,
  TempUnit,
  MeasureSystem,
  parseAndScaleLine,
  extractTimersFromStep,
  formatStepTemperatures,
  getAirFryerHint,
  splitStepHeadingAndBody,
  cleanDetectedRecipeTitle,
} from '@/lib/recipeEngine';
import { parseRecipeAndNotes } from '@/lib/smartRecipeParser';
import { ConversionUnit, convertIngredientLine } from '@/lib/unitConverter';
import { ActiveTimersPanel, ActiveTimerItem } from '@/components/ActiveTimersPanel';
import { GlobalUnitBar, IngredientUnitSelect } from '@/components/UnitConversionControls';
import RecipeScreenshotsImporter, { StructuredImageResult } from '@/components/RecipeScreenshotsImporter';
import SmartGroceryDrawer from '@/components/SmartGroceryDrawer';
import PrepChecklistCard from '@/components/PrepChecklistCard';
import RecipeBookVault from '@/components/RecipeBookVault';
import SyncBackupBar from '@/components/SyncBackupBar';
import CloudSyncManager from '@/components/CloudSyncManager';
import {
  DEFAULT_CATEGORIES,
  SavedRecipeItem,
  loadSavedRecipes,
  persistSavedRecipes,
} from '@/lib/recipeBook';
import { SavedGroceryRecipe } from '@/lib/groceryAndPrep';

const DEFAULT_INGREDIENTS = [
  '2 כוסות קמח לבן',
  '1 כוס סוכר',
  '100 גרם חמאה מומסת',
  '2 ביצים',
  '0.5 כוס חלב',
  '1 כפית אבקת אפייה',
].join('\n');

const DEFAULT_STEPS = [
  'מחממים תנור ל-180 מעלות ומשמנים תבנית אפייה.',
  'טורפים בקערה ביצים וסוכר למשך 3 דקות עד לקבלת תערובת תפוחה.',
  'מוסיפים חמאה וחלב ומערבבים היטב.',
  'מקפלים פנימה קמח ואבקת אפייה עד לאיחוד.',
  'אופים בתנור 25-30 דקות עד שקיסם יוצא יבש.',
].join('\n');

const GROCERY_STORAGE_KEY = 'smart_recipe_grocery_recipes_v1';

export default function Home() {
  const [darkMode, setDarkMode] = useState(false);
  const [cookingMode, setCookingMode] = useState(false);

  // חילוץ מתקפל (URL / תמונה / טקסט) - לחיצה פותחת אחד וסוגרת אחרים
  const [activeExtractor, setActiveExtractor] = useState<'none' | 'url' | 'image' | 'text'>('none');
  const [recipeUrl, setRecipeUrl] = useState('');
  const [isExtractingUrl, setIsExtractingUrl] = useState(false);
  const [isStructuringText, setIsStructuringText] = useState(false);
  const [rawPasteText, setRawPasteText] = useState('');
  const [extractFeedback, setExtractFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // תוכן המתכון
  const [recipeName, setRecipeName] = useState('');
  const [rawIngredients, setRawIngredients] = useState(DEFAULT_INGREDIENTS);
  const [rawEquipment, setRawEquipment] = useState('קערה\nתבנית אפייה');
  const [rawSteps, setRawSteps] = useState(DEFAULT_STEPS);
  const [rawNotes, setRawNotes] = useState('');

  // סימון שורות וכלים
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({});
  const [checkedEquipment, setCheckedEquipment] = useState<Record<string, boolean>>({});

  // הגדרות כמויות והמרה
  const [originalServings, setOriginalServings] = useState<number>(4);
  const [targetServings, setTargetServings] = useState<number>(4);
  const [scaleFactor, setScaleFactor] = useState<number>(1);
  const [customScale, setCustomScale] = useState<string>('1');
  const [dietMode, setDietMode] = useState<DietMode>('none');
  const [measureSystem, setMeasureSystem] = useState<MeasureSystem>('metric');
  const [convertToGrams, setConvertToGrams] = useState<boolean>(false);
  const [tempUnit, setTempUnit] = useState<TempUnit>('C');
  const [showAirFryer, setShowAirFryer] = useState<boolean>(false);

  // המרת יחידות גלובלית ולכל שורה
  const [globalUnit, setGlobalUnit] = useState<ConversionUnit>('original');
  const [lineUnits, setLineUnits] = useState<Record<number, ConversionUnit>>({});

  // טיימרים אישיים (מוצגים רק במצב בישול)
  const [activeTimers, setActiveTimers] = useState<ActiveTimerItem[]>([]);
  const [stepReminderPrefs, setStepReminderPrefs] = useState<Record<string, number>>({});
  const [timerToast, setTimerToast] = useState<string | null>(null);

  // פאנלים וכלים מתקפלים
  const [isGroceryOpen, setIsGroceryOpen] = useState(false);
  const [openToolTab, setOpenToolTab] = useState<'none' | 'vault' | 'prep' | 'sync'>('none');
  const [copySuccess, setCopySuccess] = useState(false);

  // ספריית מתכונים ושמירה עם חסימה והתראה בשדות חסרים
  const [savedRecipes, setSavedRecipes] = useState<SavedRecipeItem[]>([]);
  const [mainCategory, setMainCategory] = useState('');
  const [customCategory, setCustomCategory] = useState('');
  const [subCategory, setSubCategory] = useState('');
  const [customSubCategory, setCustomSubCategory] = useState('');
  const [isFavoriteSave, setIsFavoriteSave] = useState(false);
  const [saveValidationError, setSaveValidationError] = useState<string | null>(null);
  const [missingSaveFields, setMissingSaveFields] = useState<{
    name?: boolean;
    category?: boolean;
    subCategory?: boolean;
  }>({});

  // רשימת קניות חכמה
  const [groceryRecipes, setGroceryRecipes] = useState<SavedGroceryRecipe[]>([]);

  useEffect(() => {
    setSavedRecipes(loadSavedRecipes());
    if (typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem(GROCERY_STORAGE_KEY);
        if (raw) setGroceryRecipes(JSON.parse(raw));
      } catch {
        // התעלם
      }
    }
  }, []);

  const persistGroceryRecipes = (items: SavedGroceryRecipe[]) => {
    setGroceryRecipes(items);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(GROCERY_STORAGE_KEY, JSON.stringify(items));
      } catch {
        // התעלם
      }
    }
  };

  // נעילת מסך פעילה במצב בישול
  useEffect(() => {
    let wakeLock: { release: () => Promise<void> } | null = null;

    const requestWakeLock = async () => {
      if (cookingMode && typeof navigator !== 'undefined' && 'wakeLock' in navigator) {
        try {
          const nav = navigator as Navigator & {
            wakeLock: { request: (type: string) => Promise<{ release: () => Promise<void> }> };
          };
          wakeLock = await nav.wakeLock.request('screen');
        } catch {
          // הדפדפן חסם
        }
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && cookingMode) {
        requestWakeLock();
      }
    };

    requestWakeLock();
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      if (wakeLock) {
        wakeLock.release().catch(() => {});
      }
    };
  }, [cookingMode]);

  // מנוע צפצוף התראה לטיימרים
  const playBeep = (triple = false) => {
    if (typeof window === 'undefined') return;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const count = triple ? 3 : 1;
      for (let i = 0; i < count; i++) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = triple ? 880 : 660;
        gain.gain.value = 0.25;
        osc.connect(gain);
        gain.connect(ctx.destination);
        const start = ctx.currentTime + i * 0.28;
        osc.start(start);
        osc.stop(start + 0.18);
      }
    } catch {
      // התעלם אם אודיו חסום
    }
  };

  // ספירה לאחור של טיימרים + תזכורת נפרדת לכל טיימר
  useEffect(() => {
    if (activeTimers.length === 0) return;

    const interval = setInterval(() => {
      setActiveTimers((prev) =>
        prev.map((t) => {
          if (!t.isRunning || t.remainingSeconds <= 0) return t;
          const nextRemaining = t.remainingSeconds - 1;
          const reminderSec = t.reminderMinutes * 60;

          let earlyTriggered = t.earlyAlertTriggered;
          let finishedTriggered = t.finishedAlertTriggered;

          if (reminderSec > 0 && nextRemaining === reminderSec && !earlyTriggered) {
            earlyTriggered = true;
            playBeep(false);
            setTimerToast('🔔 תזכורת (שלב ' + t.stepNumber + '): נותרו עוד ' + t.reminderMinutes + ' דק׳ לטיימר "' + t.label + '"!');
          }

          if (nextRemaining === 0 && !finishedTriggered) {
            finishedTriggered = true;
            playBeep(true);
            setTimerToast('⏰ הסתיים הטיימר (שלב ' + t.stepNumber + '): "' + t.label + '"!');
          }

          return {
            ...t,
            remainingSeconds: nextRemaining,
            isRunning: nextRemaining > 0,
            earlyAlertTriggered: earlyTriggered,
            finishedAlertTriggered: finishedTriggered,
          };
        })
      );
    }, 1000);

    return () => clearInterval(interval);
  }, [activeTimers.length]);

  const applyExtractedData = (
    ingredients: string[],
    steps: string[],
    label: string,
    notes: string[] = [],
    equipment: string[] = [],
    detectedTitle: string = ''
  ) => {
    if (ingredients.length > 0) {
      setRawIngredients(ingredients.join('\n'));
    }
    if (steps.length > 0) {
      setRawSteps(steps.join('\n'));
    }
    setRawEquipment(equipment.length > 0 ? equipment.join('\n') : '');
    setCheckedEquipment({});
    setRawNotes(notes.length > 0 ? notes.join('\n') : '');
    setCheckedItems({});
    setLineUnits({});
    setGlobalUnit('original');

    if (detectedTitle && detectedTitle.trim()) {
      setRecipeName(cleanDetectedRecipeTitle(detectedTitle));
    }

    setExtractFeedback({
      type: 'success',
      message:
        'חולצו בהצלחה ' +
        ingredients.length +
        ' מצרכים' +
        (equipment.length > 0 ? ', ' + equipment.length + ' כלים' : '') +
        ' ו-' +
        steps.filter((s) => !s.startsWith('### ')).length +
        ' שלבי הכנה (' +
        label +
        ').',
    });
  };

  // 1. חילוץ מקישור (URL)
  const handleExtractUrl = async () => {
    if (!recipeUrl.trim()) {
      setExtractFeedback({ type: 'error', message: 'נא להזין כתובת URL תקינה של מתכון.' });
      return;
    }
    setIsExtractingUrl(true);
    setExtractFeedback(null);
    try {
      const res = await fetch('/api/extract-recipe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: recipeUrl.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setExtractFeedback({ type: 'error', message: data?.error || 'שגיאה בחילוץ מהקישור.' });
      } else {
        const smartFallback = parseRecipeAndNotes(
          (data.title ? data.title + '\n' : '') +
            (data.ingredients || []).join('\n') +
            '\n' +
            (data.steps || []).join('\n')
        );
        applyExtractedData(
          data.ingredients || smartFallback.ingredients,
          data.steps || smartFallback.steps,
          'מקישור',
          smartFallback.notes,
          smartFallback.equipment,
          data.title || smartFallback.title
        );
      }
    } catch {
      setExtractFeedback({ type: 'error', message: 'שגיאת תקשורת בחילוץ הקישור.' });
    } finally {
      setIsExtractingUrl(false);
    }
  };

  // 2. חילוץ מתמונה / צילומי מסך (OCR)
  const handleExtractedFromScreenshotsStructured = (result: StructuredImageResult) => {
    const combinedRaw = [
      ...result.ingredients,
      ...(result.equipment || []),
      ...result.steps,
      ...result.notes,
    ].join('\n');
    const localTitle = parseRecipeAndNotes(combinedRaw).title;
    applyExtractedData(
      result.ingredients,
      result.steps,
      result.imageCount + ' תמונות',
      result.notes,
      result.equipment || [],
      localTitle
    );
  };

  const handleExtractedFromScreenshotsText = (combinedText: string, imageCount: number) => {
    const parsed = parseRecipeAndNotes(combinedText);
    applyExtractedData(
      parsed.ingredients,
      parsed.steps,
      imageCount + ' תמונות',
      parsed.notes,
      parsed.equipment,
      parsed.title
    );
  };

  // 3. חילוץ מטקסט חופשי / בלוג
  const handleExtractFromFreeText = async () => {
    if (!rawPasteText.trim()) {
      setExtractFeedback({ type: 'error', message: 'הדבק טקסט מתכון לפני הלחיצה על החילוץ.' });
      return;
    }
    setIsStructuringText(true);
    setExtractFeedback(null);

    const localParsed = parseRecipeAndNotes(rawPasteText);

    try {
      const res = await fetch('/api/structure-recipe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: rawPasteText }),
      });
      if (res.ok) {
        const data = await res.json();
        applyExtractedData(
          data.ingredients?.length ? data.ingredients : localParsed.ingredients,
          data.steps?.length ? data.steps : localParsed.steps,
          'טקסט חופשי',
          data.notes?.length ? data.notes : localParsed.notes,
          data.equipment?.length ? data.equipment : localParsed.equipment,
          data.title || localParsed.title
        );
      } else {
        applyExtractedData(
          localParsed.ingredients,
          localParsed.steps,
          'ניתוח מקומי',
          localParsed.notes,
          localParsed.equipment,
          localParsed.title
        );
      }
    } catch {
      applyExtractedData(
        localParsed.ingredients,
        localParsed.steps,
        'ניתוח מקומי',
        localParsed.notes,
        localParsed.equipment,
        localParsed.title
      );
    } finally {
      setIsStructuringText(false);
    }
  };

  // עיבוד מצרכים מותאמים + המרת יחידות
  const parsedIngredients = useMemo(() => {
    return rawIngredients
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line, idx) => {
        const scaled = parseAndScaleLine(line, scaleFactor, dietMode, convertToGrams, measureSystem);
        const targetUnit: ConversionUnit = lineUnits[idx] || globalUnit;
        let finalDisplay = scaled.displayText;

        if (targetUnit !== 'original') {
          const convRes = convertIngredientLine(scaled.displayText, targetUnit) as unknown;
          if (typeof convRes === 'string') {
            finalDisplay = convRes;
          } else if (convRes && typeof convRes === 'object') {
            const obj = convRes as Record<string, unknown>;
            const candidate = obj.convertedText || obj.text || obj.convertedText || obj.converted || obj.displayText;
            if (typeof candidate === 'string' && candidate.trim()) {
              finalDisplay = candidate;
            }
          }
        }

        return {
          ...scaled,
          effectiveUnit: targetUnit,
          finalDisplayText: finalDisplay,
        };
      });
  }, [rawIngredients, scaleFactor, dietMode, convertToGrams, measureSystem, globalUnit, lineUnits]);

  const equipmentList = useMemo(() => {
    return rawEquipment
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
  }, [rawEquipment]);

  const notesList = useMemo(() => {
    return rawNotes
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
  }, [rawNotes]);

  // עיבוד שלבי הכנה כולל כותרות משנה (### ...) וטיימרים
  const processedSteps = useMemo(() => {
    const rawLines = rawSteps
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    const items: Array<
      | { kind: 'heading'; id: string; title: string }
      | {
          kind: 'step';
          id: string;
          stepNumber: number;
          text: string;
          timers: ReturnType<typeof extractTimersFromStep>;
          airFryer: ReturnType<typeof getAirFryerHint>;
        }
    > = [];

    let stepCounter = 0;

    rawLines.forEach((rawLine, idx) => {
      const split = splitStepHeadingAndBody(rawLine);
      if (split.heading) {
        items.push({
          kind: 'heading',
          id: 'heading-' + idx,
          title: split.heading,
        });
      }
      if (split.body) {
        stepCounter += 1;
        const formattedText = formatStepTemperatures(split.body, tempUnit);
        const timers = extractTimersFromStep(formattedText, stepCounter);
        const airFryer = showAirFryer ? getAirFryerHint(formattedText, timers) : null;
        items.push({
          kind: 'step',
          id: 'step-' + idx,
          stepNumber: stepCounter,
          text: formattedText,
          timers,
          airFryer,
        });
      }
    });

    return items;
  }, [rawSteps, tempUnit, showAirFryer]);

  // הפעלת טיימר בודד (במצב בישול בלבד)
  const handleStartTimer = (timerId: string, label: string, seconds: number, stepNumber: number) => {
    const reminderMin = stepReminderPrefs[timerId] ?? 1;
    setActiveTimers((prev) => {
      const exists = prev.find((t) => t.id === timerId);
      if (exists) {
        return prev.map((t) =>
          t.id === timerId
            ? {
                ...t,
                remainingSeconds: seconds,
                totalSeconds: seconds,
                isRunning: true,
                reminderMinutes: reminderMin,
                earlyAlertTriggered: false,
                finishedAlertTriggered: false,
              }
            : t
        );
      }
      return [
        ...prev,
        {
          id: timerId,
          label,
          stepNumber,
          totalSeconds: seconds,
          remainingSeconds: seconds,
          isRunning: true,
          reminderMinutes: reminderMin,
          earlyAlertTriggered: false,
          finishedAlertTriggered: false,
        },
      ];
    });
  };

  // שיתוף והעתקה
  const buildFormattedRecipeText = () => {
    const header = recipeName.trim() ? '🍽️ ' + recipeName.trim() + ' (x' + scaleFactor + ')\n\n' : '';
    const ings = parsedIngredients.map((i) => '• ' + i.finalDisplayText).join('\n');
    const equip = equipmentList.length > 0 ? '\n\n🧰 כלים וציוד:\n' + equipmentList.map((e) => '• ' + e).join('\n') : '';
    const stepsTxt = processedSteps
      .map((item) => (item.kind === 'heading' ? '\n📌 ' + item.title + ':' : item.stepNumber + '. ' + item.text))
      .join('\n');
    const notesTxt = notesList.length > 0 ? '\n\n💡 הערות:\n' + notesList.map((n) => '• ' + n).join('\n') : '';
    return header + '🛒 מצרכים:\n' + ings + equip + '\n\n👨‍🍳 אופן ההכנה:\n' + stepsTxt + notesTxt;
  };

  const handleCopyRecipe = async () => {
    try {
      await navigator.clipboard.writeText(buildFormattedRecipeText());
      setCopySuccess(true);
      setTimeout(() => setCopySuccess(false), 2000);
    } catch {
      // התעלם
    }
  };

  const handleShareWhatsApp = () => {
    const text = encodeURIComponent(buildFormattedRecipeText());
    window.open('https://wa.me/?text=' + text, '_blank', 'noopener,noreferrer');
  };

  // שמירה לספרייה עם חסימה והתראה אם אחד מהשדות לא מולא (שם, קטגוריה ראשית, תת-קטגוריה)
  const saveRecipeValidated = (meta: {
    title: string;
    category: string;
    subCategory: string;
    favorite: boolean;
  }): boolean => {
    const finalName = meta.title.trim();
    const finalCategory = meta.category.trim();
    const finalSubCategory = meta.subCategory.trim();

    const missing: { name?: boolean; category?: boolean; subCategory?: boolean } = {};
    const missingLabels: string[] = [];

    if (!finalName) {
      missing.name = true;
      missingLabels.push('שם המתכון');
    }
    if (!finalCategory) {
      missing.category = true;
      missingLabels.push('קטגוריה ראשית');
    }
    if (!finalSubCategory) {
      missing.subCategory = true;
      missingLabels.push('תת-קטגוריה');
    }

    if (missingLabels.length > 0) {
      setMissingSaveFields(missing);
      const errMsg = 'לא ניתן לשמור את המתכון! חובה למלא: ' + missingLabels.join(', ') + '.';
      setSaveValidationError(errMsg);
      if (typeof window !== 'undefined') {
        window.alert(errMsg);
      }
      return false;
    }

    setMissingSaveFields({});
    setSaveValidationError(null);

    const newItem: SavedRecipeItem = {
      id: 'rec-' + Date.now(),
      title: finalName,
      category: finalCategory,
      subCategory: finalSubCategory,
      favorite: meta.favorite,
      rawIngredients,
      rawSteps,
      originalServings,
      targetServings,
      dietMode,
      convertToGrams,
      createdAt: new Date().toISOString(),
    };

    const nextList = [newItem, ...savedRecipes];
    setSavedRecipes(nextList);
    persistSavedRecipes(nextList);
    setExtractFeedback({ type: 'success', message: 'המתכון "' + finalName + '" נשמר בהצלחה בספרייה!' });
    return true;
  };

  const handleQuickSaveSubmit = () => {
    const finalCategory = (customCategory.trim() || mainCategory).trim();
    const finalSubCategory = (customSubCategory.trim() || subCategory).trim();
    const ok = saveRecipeValidated({
      title: recipeName,
      category: finalCategory,
      subCategory: finalSubCategory,
      favorite: isFavoriteSave,
    });
    if (ok) {
      setCustomCategory('');
      setCustomSubCategory('');
    }
  };

  const handleLoadRecipeFromVault = (item: SavedRecipeItem) => {
    setRecipeName(item.title);
    setMainCategory(item.category);
    setSubCategory(item.subCategory);
    setIsFavoriteSave(item.favorite);
    setRawIngredients(item.rawIngredients);
    setRawSteps(item.rawSteps);
    setOriginalServings(item.originalServings || 4);
    setTargetServings(item.targetServings || 4);
    const ratio =
      item.originalServings && item.targetServings
        ? Number((item.targetServings / item.originalServings).toFixed(2))
        : 1;
    setScaleFactor(ratio > 0 ? ratio : 1);
    setCustomScale(String(ratio > 0 ? ratio : 1));
    setDietMode(item.dietMode || 'none');
    setConvertToGrams(!!item.convertToGrams);
    setCheckedItems({});
    setCheckedEquipment({});
    setSaveValidationError(null);
    setMissingSaveFields({});
  };

  // הוספת המתכון הנוכחי לרשימת הקניות
  const handleAddCurrentToGrocery = () => {
    const title = recipeName.trim() || 'מתכון מותאם (x' + scaleFactor + ')';
    const newEntry: SavedGroceryRecipe = {
      id: 'groc-' + Date.now(), servings: targetServings, addedAt: Date.now(),
      title,
      ingredients: parsedIngredients.map((i) => i.finalDisplayText),
    };
    persistGroceryRecipes([newEntry, ...groceryRecipes]);
    setIsGroceryOpen(true);
  };

  const availableCategories = useMemo(() => {
    const set = new Set([...Object.keys(DEFAULT_CATEGORIES), ...savedRecipes.map((r) => r.category)]);
    return Array.from(set);
  }, [savedRecipes]);

  const availableSubCategories = useMemo(() => {
    const base = mainCategory && DEFAULT_CATEGORIES[mainCategory] ? DEFAULT_CATEGORIES[mainCategory] : [];
    const fromSaved = savedRecipes
      .filter((r) => !mainCategory || r.category === mainCategory)
      .map((r) => r.subCategory);
    return Array.from(new Set([...base, ...fromSaved]));
  }, [mainCategory, savedRecipes]);

  const surfaceClass = darkMode
    ? 'bg-slate-900 border-slate-800 text-slate-100'
    : 'bg-white border-slate-200 text-slate-900';

  const inputClass = darkMode
    ? 'bg-slate-800 border-slate-700 text-slate-100 placeholder-slate-400'
    : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400';

  const toggleExtractor = (mode: 'url' | 'image' | 'text') => {
    setExtractFeedback(null);
    setActiveExtractor((prev) => (prev === mode ? 'none' : mode));
  };

  const getHeadingBadgeIcon = (headingTitle: string) => {
    if (/תנור|אפוי|אפייה|oven|bake/i.test(headingTitle)) return '♨️';
    if (/טיגון|מטוגנ|מחבת|fry|pan/i.test(headingTitle)) return '🍳';
    if (/רוטב|מילוי|ציפוי|בצק|קרם/i.test(headingTitle)) return '🥣';
    return '📌';
  };

  const hasUnitOverrides = Object.values(lineUnits).some((u) => u !== 'original');

  return (
    <main
      dir="rtl"
      className={
        'min-h-screen overflow-x-hidden p-2.5 sm:p-4 md:p-6 font-sans transition-colors ' +
        (darkMode ? 'bg-slate-950 text-slate-100' : 'bg-slate-100 text-slate-900')
      }
    >
      <div className="max-w-7xl mx-auto space-y-3 min-w-0">
        {/* סרגל כותרת קומפקטי */}
        <header className={'flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl border shadow-sm ' + surfaceClass}>
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xl">👨‍🍳</span>
            <h1 className="text-base sm:text-lg font-extrabold tracking-tight truncate">
              ממיר ומנהל מתכונים חכם
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCookingMode((prev) => !prev)}
              className={
                'px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ' +
                (cookingMode
                  ? 'bg-amber-500 text-white shadow-sm'
                  : darkMode
                  ? 'bg-slate-800 hover:bg-slate-700 text-amber-400 border border-slate-700'
                  : 'bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-300')
              }
            >
              🔥 {cookingMode ? 'מצב בישול פעיל (טיימרים זמינים)' : 'הפעל מצב בישול'}
            </button>

            <button
              type="button"
              onClick={() => setIsGroceryOpen(true)}
              className={
                'px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ' +
                (darkMode ? 'bg-slate-800 border-slate-700 hover:bg-slate-700' : 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100')
              }
            >
              🛒 קניות ({groceryRecipes.length})
            </button>

            <button
              type="button"
              onClick={() => setDarkMode((prev) => !prev)}
              className={
                'px-2.5 py-1.5 rounded-lg text-xs font-semibold border ' +
                (darkMode ? 'bg-slate-800 border-slate-700 text-amber-300' : 'bg-slate-100 border-slate-300 text-slate-700')
              }
            >
              {darkMode ? '☀️ בהיר' : '🌙 כהה'}
            </button>
          </div>
        </header>

        {/* פאנל טיימרים פעילים - מוצג אך ורק במצב בישול */}
        {cookingMode && (
          <ActiveTimersPanel
            timers={activeTimers}
            darkMode={darkMode}
            onToggleTimer={(id) =>
              setActiveTimers((prev) =>
                prev.map((t) => (t.id === id ? { ...t, isRunning: !t.isRunning } : t))
              )
            }
            onResetTimer={(id) =>
              setActiveTimers((prev) =>
                prev.map((t) =>
                  t.id === id
                    ? {
                        ...t,
                        remainingSeconds: t.totalSeconds,
                        isRunning: false,
                        earlyAlertTriggered: false,
                        finishedAlertTriggered: false,
                      }
                    : t
                )
              )
            }
            onRemoveTimer={(id) => setActiveTimers((prev) => prev.filter((t) => t.id !== id))}
            onUpdateReminder={(id, reminderMinutes) =>
              setActiveTimers((prev) =>
                prev.map((t) =>
                  t.id === id ? { ...t, reminderMinutes, earlyAlertTriggered: false } : t
                )
              )
            }
          />
        )}

        {/* התראת טיימר צפה במצב בישול */}
        {cookingMode && timerToast && (
          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-500 text-white text-xs font-bold shadow">
            <span>{timerToast}</span>
            <button type="button" onClick={() => setTimerToast(null)} className="px-2 py-0.5 bg-black/20 rounded">
              סגור
            </button>
          </div>
        )}

        {/* סרגל חילוץ מתקפל (לחיצה פותחת אחד וסוגרת את האחרים) + כלי ניהול */}
        {!cookingMode && (
          <section className={'p-3 rounded-xl border shadow-sm space-y-2.5 ' + surfaceClass}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => toggleExtractor('url')}
                  className={
                    'px-3 py-1.5 rounded-lg text-xs font-bold transition-colors border ' +
                    (activeExtractor === 'url'
                      ? 'bg-orange-500 text-white border-orange-500'
                      : darkMode
                      ? 'bg-slate-800 border-slate-700 hover:bg-slate-700'
                      : 'bg-slate-50 border-slate-300 hover:bg-slate-100')
                  }
                >
                  🔗 חלץ מקישור (URL)
                </button>

                <button
                  type="button"
                  onClick={() => toggleExtractor('image')}
                  className={
                    'px-3 py-1.5 rounded-lg text-xs font-bold transition-colors border ' +
                    (activeExtractor === 'image'
                      ? 'bg-orange-500 text-white border-orange-500'
                      : darkMode
                      ? 'bg-slate-800 border-slate-700 hover:bg-slate-700'
                      : 'bg-slate-50 border-slate-300 hover:bg-slate-100')
                  }
                >
                  📷 חלץ מתמונה (OCR)
                </button>

                <button
                  type="button"
                  onClick={() => toggleExtractor('text')}
                  className={
                    'px-3 py-1.5 rounded-lg text-xs font-bold transition-colors border ' +
                    (activeExtractor === 'text'
                      ? 'bg-orange-500 text-white border-orange-500'
                      : darkMode
                      ? 'bg-slate-800 border-slate-700 hover:bg-slate-700'
                      : 'bg-slate-50 border-slate-300 hover:bg-slate-100')
                  }
                >
                  📝 הדבק טקסט / בלוג
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setOpenToolTab((p) => (p === 'vault' ? 'none' : 'vault'))}
                  className={
                    'px-2.5 py-1.5 rounded-lg text-xs font-semibold border ' +
                    (openToolTab === 'vault'
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : darkMode
                      ? 'bg-slate-800 border-slate-700'
                      : 'bg-white border-slate-300')
                  }
                >
                  📚 ספר מתכונים ({savedRecipes.length})
                </button>

                <button
                  type="button"
                  onClick={() => setOpenToolTab((p) => (p === 'prep' ? 'none' : 'prep'))}
                  className={
                    'px-2.5 py-1.5 rounded-lg text-xs font-semibold border ' +
                    (openToolTab === 'prep'
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : darkMode
                      ? 'bg-slate-800 border-slate-700'
                      : 'bg-white border-slate-300')
                  }
                >
                  🥣 הכנות מראש
                </button>

                <button
                  type="button"
                  onClick={() => setOpenToolTab((p) => (p === 'sync' ? 'none' : 'sync'))}
                  className={
                    'px-2.5 py-1.5 rounded-lg text-xs font-semibold border ' +
                    (openToolTab === 'sync'
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : darkMode
                      ? 'bg-slate-800 border-slate-700'
                      : 'bg-white border-slate-300')
                  }
                >
                  ☁️ סנכרון וגיבוי
                </button>
              </div>
            </div>

            {activeExtractor === 'url' && (
              <div className="flex flex-col sm:flex-row gap-2 pt-1">
                <input
                  type="url"
                  dir="ltr"
                  value={recipeUrl}
                  onChange={(e) => setRecipeUrl(e.target.value)}
                  placeholder="https://example.com/recipe..."
                  className={'flex-1 px-3 py-1.5 rounded-lg border text-xs ' + inputClass}
                />
                <button
                  type="button"
                  onClick={handleExtractUrl}
                  disabled={isExtractingUrl}
                  className="px-4 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold disabled:opacity-50"
                >
                  {isExtractingUrl ? 'מחלץ...' : 'חלץ מתכון מהקישור'}
                </button>
              </div>
            )}

            {activeExtractor === 'image' && (
              <div className="pt-1">
                <RecipeScreenshotsImporter
                  darkMode={darkMode}
                  onExtractedStructured={handleExtractedFromScreenshotsStructured}
                  onExtractedCombinedText={handleExtractedFromScreenshotsText}
                />
              </div>
            )}

            {activeExtractor === 'text' && (
              <div className="space-y-2 pt-1">
                <textarea
                  rows={3}
                  value={rawPasteText}
                  onChange={(e) => setRawPasteText(e.target.value)}
                  placeholder="הדבק כאן טקסט מתכון..."
                  className={'w-full p-2.5 rounded-lg border text-xs ' + inputClass}
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleExtractFromFreeText}
                    disabled={isStructuringText}
                    className="px-4 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold disabled:opacity-50"
                  >
                    {isStructuringText ? 'מנתח...' : 'חלץ מצרכים ושלבים'}
                  </button>
                </div>
              </div>
            )}

            {extractFeedback && (
              <div
                className={
                  'px-3 py-1.5 rounded-lg text-xs font-medium ' +
                  (extractFeedback.type === 'success'
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                    : 'bg-red-500/15 text-red-700 dark:text-red-300 border border-red-500/30')
                }
              >
                {extractFeedback.message}
              </div>
            )}
          </section>
        )}

        {/* פאנלים מתקפלים: הכנות מראש / סנכרון / ספר מתכונים */}
        {!cookingMode && openToolTab === 'prep' && (
          <PrepChecklistCard
            steps={processedSteps.filter((s) => s.kind === 'step').map((s) => s.text)}
            ingredients={parsedIngredients.map((i) => i.finalDisplayText)}
            darkMode={darkMode}
          />
        )}

        {!cookingMode && openToolTab === 'sync' && (
          <div className="space-y-2.5">
            <SyncBackupBar darkMode={darkMode} />
            <CloudSyncManager darkMode={darkMode} />
          </div>
        )}

        {!cookingMode && openToolTab === 'vault' && (
          <RecipeBookVault
            savedRecipes={savedRecipes}
            onSaveCurrentRecipe={(meta) => {
              saveRecipeValidated(meta);
            }}
            onUpdateRecipe={(updated) => {
              const next = savedRecipes.map((r) => (r.id === updated.id ? updated : r));
              setSavedRecipes(next);
              persistSavedRecipes(next);
            }}
            onLoadRecipeToScaler={handleLoadRecipeFromVault}
            onToggleFavorite={(id) => {
              const next = savedRecipes.map((r) => (r.id === id ? { ...r, favorite: !r.favorite } : r));
              setSavedRecipes(next);
              persistSavedRecipes(next);
            }}
            onDeleteRecipe={(id) => {
              const next = savedRecipes.filter((r) => r.id !== id);
              setSavedRecipes(next);
              persistSavedRecipes(next);
            }}
            onUpdateRecipeCategory={(id, category, subCategory) => {
              const next = savedRecipes.map((r) =>
                r.id === id ? { ...r, category, subCategory } : r
              );
              setSavedRecipes(next);
              persistSavedRecipes(next);
            }}
            measureSystem={measureSystem}
            darkMode={darkMode}
          />
        )}

        {/* סרגל בקרה קומפקטי: מכפיל, תזונה, מידות וטמפרטורה (ללא תזכורת שלבים גלובלית) */}
        <section className={'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 p-3 rounded-xl border shadow-sm min-w-0 ' + surfaceClass}>
          <div className="space-y-1">
            <label className="text-xs font-bold block">⚖️ מכפיל כמויות</label>
            <div className="flex items-center gap-1">
              {[0.5, 1, 1.5, 2, 3].map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => {
                    setScaleFactor(val);
                    setCustomScale(String(val));
                  }}
                  className={
                    'px-2 py-1 rounded text-xs font-bold border ' +
                    (scaleFactor === val
                      ? 'bg-orange-500 text-white border-orange-500'
                      : darkMode
                      ? 'bg-slate-800 border-slate-700'
                      : 'bg-slate-50 border-slate-300')
                  }
                >
                  x{val}
                </button>
              ))}
              <input
                type="number"
                step="0.25"
                min="0.1"
                value={customScale}
                onChange={(e) => {
                  setCustomScale(e.target.value);
                  const n = parseFloat(e.target.value);
                  if (!isNaN(n) && n > 0) setScaleFactor(n);
                }}
                className={'w-14 px-1.5 py-1 rounded border text-xs text-center ' + inputClass}
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-bold block">🌱 התאמה תזונתית</label>
            <select
              value={dietMode}
              onChange={(e) => setDietMode(e.target.value as DietMode)}
              className={'w-full px-2.5 py-1 rounded-lg border text-xs ' + inputClass}
            >
              <option value="none">רגיל (ללא שינוי)</option>
              <option value="vegan">טבעוני (Vegan)</option>
              <option value="gluten-free">ללא גלוטן (Gluten-Free)</option>
              <option value="dairy-free">ללא חלב (Dairy-Free)</option>
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-bold block">📏 מידות ומשקל</label>
            <div className="flex items-center gap-1.5">
              <select
                value={measureSystem}
                onChange={(e) => setMeasureSystem(e.target.value as MeasureSystem)}
                className={'flex-1 px-2 py-1 rounded-lg border text-xs ' + inputClass}
              >
                <option value="metric">מטרי (גרם/מ״ל/כוס)</option>
                <option value="us">ארה״ב (US - oz/cups)</option>
              </select>
              <button
                type="button"
                onClick={() => setConvertToGrams((p) => !p)}
                className={
                  'px-2 py-1 rounded-lg border text-[11px] font-bold whitespace-nowrap ' +
                  (convertToGrams ? 'bg-orange-500 text-white border-orange-500' : inputClass)
                }
              >
                כוסות→גרם
              </button>
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-bold block">🌡️ תנור ואייר-פריי</label>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setTempUnit((p) => (p === 'C' ? 'F' : 'C'))}
                className={'px-2.5 py-1 rounded-lg border text-xs font-bold ' + inputClass}
              >
                {tempUnit === 'C' ? '°C צלזיוס' : '°F פרנהייט'}
              </button>
              <button
                type="button"
                onClick={() => setShowAirFryer((p) => !p)}
                className={
                  'flex-1 px-2 py-1 rounded-lg border text-[11px] font-bold ' +
                  (showAirFryer ? 'bg-emerald-600 text-white border-emerald-600' : inputClass)
                }
              >
                💨 {showAirFryer ? 'אייר-פריי פעיל' : 'הצג אייר-פריי'}
              </button>
            </div>
          </div>
        </section>

        {/* אזור עבודה ראשי */}
        <div className={'grid grid-cols-1 gap-3 min-w-0 ' + (cookingMode ? '' : 'lg:grid-cols-2')}>
          {/* עמודת קלט ועריכה (מוסתרת במצב בישול) */}
          {!cookingMode && (
            <section className={'space-y-2.5 p-3 rounded-xl border shadow-sm min-w-0 overflow-hidden ' + surfaceClass}>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold">✏️ עריכת מתכון מקורי</h2>
                <input
                  type="text"
                  value={recipeName}
                  onChange={(e) => setRecipeName(e.target.value)}
                  placeholder="שם המתכון (מזוהה אוטומטית)..."
                  className={'w-48 sm:w-64 px-2.5 py-1 rounded-lg border text-xs font-semibold ' + inputClass}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="sm:col-span-2">
                  <label className="text-[11px] font-bold opacity-80 block mb-1">מצרכים (שורה לכל מצרך)</label>
                  <textarea
                    rows={6}
                    value={rawIngredients}
                    onChange={(e) => setRawIngredients(e.target.value)}
                    className={'w-full p-2 rounded-lg border text-xs leading-relaxed ' + inputClass}
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold opacity-80 block mb-1">כלים וציוד</label>
                  <textarea
                    rows={6}
                    value={rawEquipment}
                    onChange={(e) => setRawEquipment(e.target.value)}
                    placeholder="קערה, תבנית 20*24..."
                    className={'w-full p-2 rounded-lg border text-xs leading-relaxed ' + inputClass}
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-bold opacity-80 block mb-1">
                  שלבי הכנה (שורה שמתחילה ב-### תהפוך לכותרת חלק)
                </label>
                <textarea
                  rows={6}
                  value={rawSteps}
                  onChange={(e) => setRawSteps(e.target.value)}
                  className={'w-full p-2 rounded-lg border text-xs leading-relaxed ' + inputClass}
                />
              </div>

              {rawNotes.trim().length > 0 && (
                <div>
                  <label className="text-[11px] font-bold opacity-80 block mb-1">הערות וטיפים</label>
                  <textarea
                    rows={2}
                    value={rawNotes}
                    onChange={(e) => setRawNotes(e.target.value)}
                    className={'w-full p-2 rounded-lg border text-xs ' + inputClass}
                  />
                </div>
              )}
            </section>
          )}

          {/* עמודת מתכון מותאם ומוכן לעבודה */}
          <section className={'space-y-3 p-3 rounded-xl border shadow-sm min-w-0 overflow-hidden ' + surfaceClass}>
            {/* כותרת מתכון הניתנת לעריכה + פעולות */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-500/15">
              <div className="flex items-center gap-2 flex-1 min-w-[180px]">
                <span className="text-sm font-extrabold text-orange-500">✨</span>
                <input
                  type="text"
                  value={recipeName}
                  onChange={(e) => setRecipeName(e.target.value)}
                  placeholder="שם המתכון (ניתן לעריכה)..."
                  className={
                    'flex-1 min-w-0 px-2 py-1 rounded-md border text-sm font-bold ' +
                    (darkMode
                      ? 'bg-slate-800/80 border-slate-700 text-white'
                      : 'bg-orange-50/60 border-orange-200 text-slate-900')
                  }
                />
              </div>

              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={handleAddCurrentToGrocery}
                  className="px-2 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold"
                >
                  + לקניות
                </button>
                <button
                  type="button"
                  onClick={handleShareWhatsApp}
                  className="px-2 py-1 rounded-md bg-green-600 hover:bg-green-700 text-white text-[11px] font-bold"
                >
                  וואטסאפ
                </button>
                <button
                  type="button"
                  onClick={handleCopyRecipe}
                  className={'px-2 py-1 rounded-md border text-[11px] font-bold ' + inputClass}
                >
                  {copySuccess ? '✓ הועתק' : 'העתק'}
                </button>
              </div>
            </div>

            {/* סרגל המרת יחידות גלובלי */}
            <GlobalUnitBar
              globalUnit={globalUnit}
              onChangeGlobalUnit={(u) => {
                setGlobalUnit(u);
                if (u === 'original') setLineUnits({});
              }}
              hasOverrides={hasUnitOverrides}
              onResetAll={() => {
                setGlobalUnit('original');
                setLineUnits({});
              }}
              darkMode={darkMode}
            />

            {/* 1. מצרכים מותאמים */}
            <div className="space-y-1.5">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-orange-600 dark:text-orange-400">
                1. מצרכים מותאמים (x{scaleFactor})
              </h3>
              <ul className="space-y-1">
                {parsedIngredients.map((item, idx) => {
                  const key = 'ing-' + idx;
                  const isChecked = !!checkedItems[key];
                  const hasMeasure = item.scaledAmount !== null;
                  const effectiveUnit = item.effectiveUnit;

                  return (
                    <li
                      key={key}
                      className={
                        'flex items-center justify-between gap-2 p-2 rounded-lg border transition-colors ' +
                        (isChecked
                          ? 'opacity-50 ' + (darkMode ? 'bg-slate-800/40 border-slate-800' : 'bg-slate-50 border-slate-200')
                          : darkMode
                          ? 'bg-slate-800/70 border-slate-700'
                          : 'bg-slate-50/80 border-slate-200')
                      }
                    >
                      <div
                        onClick={() => setCheckedItems((p) => ({ ...p, [key]: !p[key] }))}
                        className="flex items-start gap-2 cursor-pointer min-w-0 flex-1"
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => {}}
                          className="mt-1 accent-orange-500 shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <div
                            className={
                              (cookingMode ? 'text-base ' : 'text-xs sm:text-sm ') +
                              'font-medium break-words ' +
                              (isChecked ? 'line-through' : '')
                            }
                          >
                            {item.finalDisplayText}
                          </div>
                          {item.substitutionNote && (
                            <div className="text-[11px] text-emerald-600 dark:text-emerald-400">
                              💡 {item.substitutionNote}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="shrink-0">
                        {hasMeasure && (
                          <IngredientUnitSelect
                            
                            value={effectiveUnit}
                            isOverridden={Boolean(lineUnits[idx] && lineUnits[idx] !== 'original')} onChange={(u: ConversionUnit) =>
                              setLineUnits((prev) => ({ ...prev, [idx]: u }))
                            }
                            darkMode={darkMode}
                          />
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>

            {/* כלים וציוד */}
            {equipmentList.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <h3 className="text-xs font-extrabold text-slate-500 dark:text-slate-400">🧰 כלים וציוד</h3>
                <div className="flex flex-wrap gap-1.5">
                  {equipmentList.map((eq, idx) => {
                    const key = 'eq-' + idx;
                    const done = !!checkedEquipment[key];
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setCheckedEquipment((p) => ({ ...p, [key]: !p[key] }))}
                        className={
                          'px-2.5 py-1 rounded-full text-xs border transition-all ' +
                          (done
                            ? 'line-through opacity-50 ' + inputClass
                            : darkMode
                            ? 'bg-slate-800 border-slate-700 text-slate-200'
                            : 'bg-amber-50/70 border-amber-200 text-slate-800')
                        }
                      >
                        {done ? '✓ ' : ''}
                        {eq}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 2. שלבי הכנה כולל כותרות משנה (בתנור / בטיגון / שיטות הכנה) וטיימרים רק במצב בישול */}
            <div className="space-y-1.5 pt-1">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-orange-600 dark:text-orange-400">
                2. שלבי הכנה
              </h3>
              <div className="space-y-2">
                {processedSteps.map((entry) => {
                  if (entry.kind === 'heading') {
                    return (
                      <div
                        key={entry.id}
                        className={
                          'px-3 py-1.5 rounded-lg border-r-4 border-orange-500 font-extrabold text-xs sm:text-sm flex items-center gap-1.5 mt-2 ' +
                          (darkMode ? 'bg-slate-800 text-orange-300' : 'bg-orange-50 text-orange-900')
                        }
                      >
                        <span>{getHeadingBadgeIcon(entry.title)}</span>
                        <span>{entry.title}</span>
                      </div>
                    );
                  }

                  const stepKey = entry.id;
                  const isChecked = !!checkedItems[stepKey];

                  return (
                    <div
                      key={entry.id}
                      className={
                        'p-2.5 rounded-lg border transition-colors ' +
                        (isChecked
                          ? 'opacity-50 ' + (darkMode ? 'bg-slate-800/40 border-slate-800' : 'bg-slate-50 border-slate-200')
                          : darkMode
                          ? 'bg-slate-800/70 border-slate-700'
                          : 'bg-white border-slate-200')
                      }
                    >
                      <div
                        onClick={() => setCheckedItems((p) => ({ ...p, [stepKey]: !p[stepKey] }))}
                        className="flex items-start gap-2.5 cursor-pointer"
                      >
                        <span className="w-5 h-5 rounded-full bg-orange-500 text-white text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                          {entry.stepNumber}
                        </span>
                        <p
                          className={
                            (cookingMode ? 'text-base ' : 'text-xs sm:text-sm ') +
                            'leading-relaxed break-words min-w-0 flex-1 ' +
                            (isChecked ? 'line-through' : '')
                          }
                        >
                          {entry.text}
                        </p>
                      </div>

                      {entry.airFryer && (
                        <div className="mt-1.5 mr-7 px-2.5 py-1 rounded-md bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-[11px] font-medium">
                          💨 {entry.airFryer.summary}
                        </div>
                      )}

                      {/* טיימרים + תזכורת נפרדת לכל טיימר - מוצגים אך ורק במצב בישול! */}
                      {cookingMode && entry.timers.length > 0 && (
                        <div className="mt-2 mr-7 flex flex-wrap items-center gap-2">
                          {entry.timers.map((tm) => {
                            const selectedReminder = stepReminderPrefs[tm.id] ?? 1;
                            return (
                              <div
                                key={tm.id}
                                className={
                                  'inline-flex flex-wrap items-center gap-1.5 px-2 py-1 rounded-lg border text-xs ' +
                                  (darkMode
                                    ? 'bg-amber-950/40 border-amber-700/60 text-amber-200'
                                    : 'bg-amber-50 border-amber-300 text-amber-900')
                                }
                              >
                                <button
                                  type="button"
                                  onClick={() => handleStartTimer(tm.id, tm.label, tm.seconds, entry.stepNumber)}
                                  className="font-bold hover:underline flex items-center gap-1"
                                >
                                  ⏱️ הפעל טיימר: {tm.label}
                                </button>
                                <span className="opacity-40">|</span>
                                <label className="flex items-center gap-1 text-[11px]">
                                  <span>🔔 תזכורת:</span>
                                  <select
                                    value={selectedReminder}
                                    onChange={(e) =>
                                      setStepReminderPrefs((prev) => ({
                                        ...prev,
                                        [tm.id]: Number(e.target.value),
                                      }))
                                    }
                                    className={
                                      'px-1 py-0.5 rounded border text-[11px] ' +
                                      (darkMode ? 'bg-slate-900 border-slate-600' : 'bg-white border-amber-300')
                                    }
                                  >
                                    <option value={0}>ללא</option>
                                    <option value={1}>1 דק׳ לפני</option>
                                    <option value={2}>2 דק׳ לפני</option>
                                    <option value={3}>3 דק׳ לפני</option>
                                    <option value={5}>5 דק׳ לפני</option>
                                  </select>
                                </label>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* הערות וטיפים */}
            {notesList.length > 0 && (
              <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 space-y-1">
                <div className="text-xs font-bold text-amber-700 dark:text-amber-300">💡 הערות וטיפים</div>
                <ul className="list-disc list-inside text-xs space-y-0.5 opacity-90">
                  {notesList.map((n, i) => (
                    <li key={i}>{n}</li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        </div>

        {/* שמירת מתכון לספרייה עם חסימה והתראה בשדות חסרים */}
        {!cookingMode && (
          <section className={'p-3 rounded-xl border shadow-sm space-y-2.5 ' + surfaceClass}>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold">💾 שמור את המתכון הנוכחי לספרייה</h2>
              <span className="text-[11px] opacity-70">* חובה למלא שם, קטגוריה ראשית ותת-קטגוריה</span>
            </div>

            {saveValidationError && (
              <div className="px-3 py-2 rounded-lg bg-red-500/15 border border-red-500 text-red-600 dark:text-red-300 text-xs font-bold">
                ⚠️ {saveValidationError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 items-start">
              <div>
                <label className="text-[11px] font-bold block mb-1">שם המתכון *</label>
                <input
                  type="text"
                  value={recipeName}
                  onChange={(e) => {
                    setRecipeName(e.target.value);
                    if (missingSaveFields.name) setMissingSaveFields((p) => ({ ...p, name: false }));
                  }}
                  placeholder="למשל: עוגת שוקולד בחושה"
                  className={
                    'w-full px-2.5 py-1.5 rounded-lg border text-xs ' +
                    inputClass +
                    (missingSaveFields.name ? ' border-red-500 ring-1 ring-red-500' : '')
                  }
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold block">קטגוריה ראשית *</label>
                <select
                  value={mainCategory}
                  onChange={(e) => {
                    setMainCategory(e.target.value);
                    setSubCategory('');
                    if (missingSaveFields.category) setMissingSaveFields((p) => ({ ...p, category: false }));
                  }}
                  className={
                    'w-full px-2.5 py-1.5 rounded-lg border text-xs ' +
                    inputClass +
                    (missingSaveFields.category ? ' border-red-500 ring-1 ring-red-500' : '')
                  }
                >
                  <option value="">-- בחר קטגוריה ראשית --</option>
                  {availableCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={customCategory}
                  onChange={(e) => {
                    setCustomCategory(e.target.value);
                    if (missingSaveFields.category) setMissingSaveFields((p) => ({ ...p, category: false }));
                  }}
                  placeholder="או כתוב קטגוריה חדשה..."
                  className={'w-full px-2.5 py-1 rounded-lg border text-[11px] ' + inputClass}
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold block">תת-קטגוריה (סוג) *</label>
                <select
                  value={subCategory}
                  onChange={(e) => {
                    setSubCategory(e.target.value);
                    if (missingSaveFields.subCategory) setMissingSaveFields((p) => ({ ...p, subCategory: false }));
                  }}
                  className={
                    'w-full px-2.5 py-1.5 rounded-lg border text-xs ' +
                    inputClass +
                    (missingSaveFields.subCategory ? ' border-red-500 ring-1 ring-red-500' : '')
                  }
                >
                  <option value="">-- בחר תת-קטגוריה --</option>
                  {availableSubCategories.map((sub) => (
                    <option key={sub} value={sub}>
                      {sub}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={customSubCategory}
                  onChange={(e) => {
                    setCustomSubCategory(e.target.value);
                    if (missingSaveFields.subCategory) setMissingSaveFields((p) => ({ ...p, subCategory: false }));
                  }}
                  placeholder="או תת-קטגוריה חדשה..."
                  className={'w-full px-2.5 py-1 rounded-lg border text-[11px] ' + inputClass}
                />
              </div>

              <div className="flex flex-col justify-between gap-2 pt-4">
                <label className="flex items-center gap-1.5 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isFavoriteSave}
                    onChange={(e) => setIsFavoriteSave(e.target.checked)}
                    className="accent-amber-500"
                  />
                  <span>סמן כמתכון מועדף ⭐</span>
                </label>

                <button
                  type="button"
                  onClick={handleQuickSaveSubmit}
                  className="w-full py-2 px-4 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-xs font-extrabold shadow-sm transition-colors"
                >
                  שמור מתכון
                </button>
              </div>
            </div>
          </section>
        )}
      </div>

      {/* מגירת רשימת קניות חכמה */}
      <SmartGroceryDrawer
        isOpen={isGroceryOpen}
        onClose={() => setIsGroceryOpen(false)}
        darkMode={darkMode}
        recipes={groceryRecipes}
        onRemoveRecipe={(id) => persistGroceryRecipes(groceryRecipes.filter((r) => r.id !== id))}
        onClearAllRecipes={() => persistGroceryRecipes([])}
      />
    </main>
  );
}
