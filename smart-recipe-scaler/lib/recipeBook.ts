import { DietMode } from '@/lib/recipeEngine';

export interface SavedRecipeItem {
  id: string;
  title: string;
  category: string;
  subCategory: string;
  favorite: boolean;
  rawIngredients: string;
  rawSteps: string;
  originalServings: number;
  targetServings: number;
  dietMode: DietMode;
  convertToGrams: boolean;
  createdAt: string;
  equipment?: string[];
  notes?: string[];
}

export type BookExportScope = 'all' | 'selected' | 'favorites';

// גודל דף קבוע ביחס דף PDF (A4) ובמכסת שורות קבועה
export const FIXED_PAGE_CAPACITY_LINES = 76;

export interface BookPageBlock {
  kind: 'category-banner' | 'subcategory-banner' | 'recipe-part';
  title: string;
  pageNumber: number;
  domId: string;
  category: string;
  subCategory: string;
  recipeCount?: number;
  recipe?: SavedRecipeItem;
  ingredients?: string[];
  steps?: string[];
  isContinuation?: boolean;
}

export interface BookPageSheet {
  pageNumber: number;
  capacity: number;
  usedLines: number;
  fillFraction: number;
  blocks: BookPageBlock[];
}

export interface TocEntry {
  category: string;
  categoryPage: number;
  categoryDomId: string;
  subCategories: Array<{
    subCategory: string;
    subPage: number;
    subDomId: string;
    recipes: Array<{
      id: string;
      title: string;
      favorite: boolean;
      pageNumber: number;
      domId: string;
    }>;
  }>;
}

const STORAGE_KEY = 'smart_recipe_scaler_book_v1';

export const DEFAULT_CATEGORIES: Record<string, string[]> = {
  'קינוחים': ['עוגות', 'עוגיות', 'מאפים מתוקים', 'גלידות ומוסים'],
  'עיקריות': ['בשרי', 'עוף', 'דגים', 'צמחוני/טבעוני', 'פסטות ואורז'],
  'תוספות וסלטים': ['סלטים', 'ירקות בתנור', 'פחמימות'],
  'ארוחות בוקר ומאפים': ['לחמים וחלות', 'פשטידות', 'חביתות וממרחים'],
};

export function normalizeSavedRecipes(value: unknown): SavedRecipeItem[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: SavedRecipeItem[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') continue;
    const r = raw as Record<string, unknown>;
    const id = typeof r.id === 'string' && r.id.trim() ? r.id : '';
    const title = typeof r.title === 'string' ? r.title.trim() : '';
    if (!id || !title || seen.has(id)) continue;
    seen.add(id);
    const servings = (v: unknown) => {
      const n = typeof v === 'number' ? v : Number(v);
      return Number.isFinite(n) && n > 0 ? Math.min(1000, n) : 4;
    };
    out.push({
      id,
      title,
      category: typeof r.category === 'string' && r.category.trim() ? r.category : 'כללי',
      subCategory: typeof r.subCategory === 'string' && r.subCategory.trim() ? r.subCategory : 'כללי',
      favorite: r.favorite === true,
      rawIngredients: typeof r.rawIngredients === 'string' ? r.rawIngredients : '',
      rawSteps: typeof r.rawSteps === 'string' ? r.rawSteps : '',
      originalServings: servings(r.originalServings),
      targetServings: servings(r.targetServings),
      dietMode: (['none', 'vegan', 'gluten-free'].includes(String(r.dietMode))
        ? r.dietMode
        : 'none') as SavedRecipeItem['dietMode'],
      convertToGrams: r.convertToGrams === true,
      createdAt: typeof r.createdAt === 'string' ? r.createdAt : new Date(0).toISOString(),
      equipment: Array.isArray(r.equipment)
        ? r.equipment.filter((e): e is string => typeof e === 'string' && e.trim().length > 0).slice(0, 40)
        : undefined,
      notes: Array.isArray(r.notes)
        ? r.notes.filter((n): n is string => typeof n === 'string' && n.trim().length > 0).slice(0, 60)
        : undefined,
    });
  }
  return out;
}

export function loadSavedRecipes(): SavedRecipeItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    return normalizeSavedRecipes(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function persistSavedRecipes(items: SavedRecipeItem[]): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const clean = normalizeSavedRecipes(items);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
    window.dispatchEvent(
      new CustomEvent('smart-recipe-book-local-write', {
        detail: { recipes: clean },
      })
    );
    return true;
  } catch {
    return false;
  }
}

function normalizeRecipeIdentityText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u200e\u200f]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** זהה לגמרי: כותרת מנורמלת + מצרכים ושלבים זהים אחרי נרמול.
 *  מתכונים שונים עם אותו שם אינם זהים. */
export function isSameSavedRecipe(a: SavedRecipeItem, b: SavedRecipeItem): boolean {
  return (
    normalizeRecipeIdentityText(a.title) === normalizeRecipeIdentityText(b.title) &&
    normalizeRecipeIdentityText(a.rawIngredients) === normalizeRecipeIdentityText(b.rawIngredients) &&
    normalizeRecipeIdentityText(a.rawSteps) === normalizeRecipeIdentityText(b.rawSteps) &&
    normalizeRecipeIdentityText(a.rawIngredients).length > 0
  );
}

export function findDuplicateSavedRecipe(
  items: SavedRecipeItem[],
  candidate: SavedRecipeItem
): SavedRecipeItem | undefined {
  return items.find((item) => item.id !== candidate.id && isSameSavedRecipe(item, candidate));
}

/**
 * מניעת כפילות בתצוגה בלבד: לא מוחק מהאחסון ולא משנה את הרשימה המקורית.
 * שומר את המופע הראשון (או מועדף אם רק הוא מסומן כמועדף).
 */
export function dedupeSavedRecipesForDisplay(items: SavedRecipeItem[]): SavedRecipeItem[] {
  const out: SavedRecipeItem[] = [];
  for (const item of items) {
    const idx = out.findIndex((existing) => isSameSavedRecipe(existing, item));
    if (idx === -1) {
      out.push(item);
    } else if (item.favorite && !out[idx].favorite) {
      out[idx] = item;
    }
  }
  return out;
}

export function groupRecipesByCategory(items: SavedRecipeItem[]): Array<{
  category: string;
  subGroups: Array<{ subCategory: string; recipes: SavedRecipeItem[] }>;
}> {
  const catMap = new Map<string, Map<string, SavedRecipeItem[]>>();

  for (const r of dedupeSavedRecipesForDisplay(items)) {
    const cat = (r.category || 'כללי').trim() || 'כללי';
    const sub = (r.subCategory || 'כללי').trim() || 'כללי';

    if (!catMap.has(cat)) {
      catMap.set(cat, new Map<string, SavedRecipeItem[]>());
    }
    const subMap = catMap.get(cat)!;
    if (!subMap.has(sub)) {
      subMap.set(sub, []);
    }
    subMap.get(sub)!.push(r);
  }

  return Array.from(catMap.entries())
    .sort(([a], [b]) => a.localeCompare(b, 'he'))
    .map(([category, subMap]) => ({
      category,
      subGroups: Array.from(subMap.entries())
        .sort(([a], [b]) => a.localeCompare(b, 'he'))
        .map(([subCategory, recipes]) => ({
          subCategory,
          recipes,
        })),
    }));
}

function estimateLinesForLinesArray(lines: string[], charsPerLine = 42): number {
  let total = 0;
  for (const line of lines) {
    const clean = line.trim();
    if (!clean) continue;
    total += Math.max(1, Math.ceil(clean.length / charsPerLine));
  }
  return total;
}

export function buildFixedSizeBookPages(items: SavedRecipeItem[]): {
  sheets: BookPageSheet[];
  toc: TocEntry[];
} {
  const groups = groupRecipesByCategory(items);
  const cap = FIXED_PAGE_CAPACITY_LINES;

  const sheets: BookPageSheet[] = [];
  let pageNum = 2; // עמוד 1 הוא הכריכה ותוכן העניינים

  const createSheet = (pNum: number): BookPageSheet => ({
    pageNumber: pNum,
    capacity: cap,
    usedLines: 0,
    fillFraction: 0,
    blocks: [],
  });

  let currentSheet = createSheet(pageNum);

  const finalizeAndPushSheet = (sheet: BookPageSheet) => {
    sheet.fillFraction = Number((sheet.usedLines / cap).toFixed(2));
    sheets.push(sheet);
  };

  const advanceToNextSheet = () => {
    if (currentSheet.blocks.length > 0) {
      finalizeAndPushSheet(currentSheet);
      pageNum += 1;
      currentSheet = createSheet(pageNum);
    }
  };

  const toc: TocEntry[] = [];

  groups.forEach((catGroup, cIdx) => {
    const catDomId = 'book-cat-' + cIdx;

    // כותרת קטגוריה ראשית מופיעה ככותרת גדולה על דף משלה
    if (currentSheet.blocks.length > 0) {
      advanceToNextSheet();
    }
    const catPage = currentSheet.pageNumber;
    const totalCatRecipes = catGroup.subGroups.reduce((acc, sg) => acc + sg.recipes.length, 0);

    currentSheet.blocks.push({
      kind: 'category-banner',
      title: catGroup.category,
      pageNumber: catPage,
      domId: catDomId,
      category: catGroup.category,
      subCategory: '',
      recipeCount: totalCatRecipes,
    });
    currentSheet.usedLines = cap;
    advanceToNextSheet();

    const tocSubList: TocEntry['subCategories'] = [];

    catGroup.subGroups.forEach((subGroup, sIdx) => {
      const subDomId = 'book-sub-' + cIdx + '-' + sIdx;

      // כותרת תת-קטגוריה מופיעה ככותרת בולטת על דף משלה
      if (currentSheet.blocks.length > 0) {
        advanceToNextSheet();
      }
      const subPage = currentSheet.pageNumber;
      currentSheet.blocks.push({
        kind: 'subcategory-banner',
        title: subGroup.subCategory,
        pageNumber: subPage,
        domId: subDomId,
        category: catGroup.category,
        subCategory: subGroup.subCategory,
        recipeCount: subGroup.recipes.length,
      });
      currentSheet.usedLines = cap;
      advanceToNextSheet();

      const tocRecipeList: TocEntry['subCategories'][number]['recipes'] = [];

      subGroup.recipes.forEach((rec, rIdx) => {
        // כלל השבר: אם העמוד הנוכחי כבר מכיל תוכן ומסתיים עם שבר (לא עמוד שלם מלא בדיוק),
        // המתכון הבא עובר לעמוד הבא
        const currentFraction = currentSheet.usedLines / cap;
        const isFractionalRemainder =
          currentSheet.usedLines > 0 &&
          currentFraction > 0 &&
          currentFraction < 1 &&
          currentFraction % 1 !== 0;

        if (isFractionalRemainder) {
          advanceToNextSheet();
        }

        const recDomId = 'book-rec-' + cIdx + '-' + sIdx + '-' + rIdx;
        const recStartPage = currentSheet.pageNumber;

        const allIngs = rec.rawIngredients
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean);
        const allSteps = rec.rawSteps
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean);

        let ingCursor = 0;
        let stepCursor = 0;
        let partIndex = 0;

        while (partIndex === 0 || ingCursor < allIngs.length || stepCursor < allSteps.length) {
          if (currentSheet.usedLines >= cap) {
            advanceToNextSheet();
          }

          const headerCost = 3;
          if (cap - currentSheet.usedLines <= headerCost && currentSheet.blocks.length > 0) {
            advanceToNextSheet();
          }

          let budget = Math.max(1, cap - currentSheet.usedLines - headerCost);
          const partIngs: string[] = [];
          const partSteps: string[] = [];

          while (ingCursor < allIngs.length) {
            const lineCost = Math.max(1, Math.ceil(allIngs[ingCursor].length / 42));
            if (partIngs.length > 0 && budget < lineCost) break;
            if (budget < lineCost && partIngs.length === 0 && partSteps.length > 0) break;
            partIngs.push(allIngs[ingCursor]);
            budget = Math.max(0, budget - lineCost);
            ingCursor += 1;
          }

          while (stepCursor < allSteps.length) {
            const lineCost = Math.max(1, Math.ceil(allSteps[stepCursor].length / 42));
            if (partSteps.length > 0 && budget < lineCost) break;
            if (budget < lineCost && (partIngs.length > 0 || partSteps.length > 0)) break;
            partSteps.push(allSteps[stepCursor]);
            budget = Math.max(0, budget - lineCost);
            stepCursor += 1;
          }

          const actualUsed =
            headerCost +
            estimateLinesForLinesArray(partIngs) +
            estimateLinesForLinesArray(partSteps);

          currentSheet.blocks.push({
            kind: 'recipe-part',
            title: rec.title,
            pageNumber: currentSheet.pageNumber,
            domId: partIndex === 0 ? recDomId : recDomId + '-p' + partIndex,
            category: catGroup.category,
            subCategory: subGroup.subCategory,
            recipe: rec,
            ingredients: partIngs,
            steps: partSteps,
            isContinuation: partIndex > 0,
          });

          currentSheet.usedLines = Math.min(cap, currentSheet.usedLines + Math.max(1, actualUsed));
          partIndex += 1;

          if (ingCursor < allIngs.length || stepCursor < allSteps.length) {
            advanceToNextSheet();
          }
        }

        tocRecipeList.push({
          id: rec.id,
          title: rec.title,
          favorite: rec.favorite,
          pageNumber: recStartPage,
          domId: recDomId,
        });

        // אחרי סיום מתכון, אם העמוד יצא עם שבר (למשל 0.7 או 1.4), המתכון הבא יעבור לעמוד הבא
        const afterRecipeFraction = currentSheet.usedLines / cap;
        if (currentSheet.usedLines > 0 && afterRecipeFraction % 1 !== 0) {
          advanceToNextSheet();
        }
      });

      tocSubList.push({
        subCategory: subGroup.subCategory,
        subPage,
        subDomId,
        recipes: tocRecipeList,
      });
    });

    toc.push({
      category: catGroup.category,
      categoryPage: catPage,
      categoryDomId: catDomId,
      subCategories: tocSubList,
    });
  });

  if (currentSheet.blocks.length > 0) {
    finalizeAndPushSheet(currentSheet);
  }

  return { sheets, toc };
}
