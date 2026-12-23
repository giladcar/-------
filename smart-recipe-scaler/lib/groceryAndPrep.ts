export type SupermarketCategory =
  | 'ירקות ופירות'
  | 'בשר, עוף ודגים'
  | 'קירור ומוצרי חלב'
  | 'תבלינים, שמנים ורטבים'
  | 'מוצרי יסוד ואפייה'
  | 'כללי ונוזלים';

export interface SavedGroceryRecipe {
  id: string;
  title: string;
  servings: number;
  ingredients: string[];
  addedAt: number;
}

export interface AggregatedGroceryItem {
  key: string;
  name: string;
  category: SupermarketCategory;
  displayText: string;
  sources: string[];
}

export interface PrepTaskItem {
  id: string;
  category: 'חימום מוקדם' | 'חיתוך וקיצוץ' | 'שטיפה, השריה וסינון' | 'הכנות מקדימות נוספות';
  text: string;
}

const CATEGORY_ORDER: SupermarketCategory[] = [
  'ירקות ופירות',
  'בשר, עוף ודגים',
  'קירור ומוצרי חלב',
  'תבלינים, שמנים ורטבים',
  'מוצרי יסוד ואפייה',
  'כללי ונוזלים',
];

const CANONICAL_NAMES: Record<string, { key: string; plural: string; singular: string }> = {
  בצל: { key: 'בצל', singular: 'בצל', plural: 'בצלים' },
  בצלים: { key: 'בצל', singular: 'בצל', plural: 'בצלים' },
  עגבניה: { key: 'עגבניה', singular: 'עגבנייה', plural: 'עגבניות' },
  עגבנייה: { key: 'עגבניה', singular: 'עגבנייה', plural: 'עגבניות' },
  עגבניות: { key: 'עגבניה', singular: 'עגבנייה', plural: 'עגבניות' },
  מלפפון: { key: 'מלפפון', singular: 'מלפפון', plural: 'מלפפונים' },
  מלפפונים: { key: 'מלפפון', singular: 'מלפפון', plural: 'מלפפונים' },
  'תפוח אדמה': { key: 'תפוחי אדמה', singular: 'תפוח אדמה', plural: 'תפוחי אדמה' },
  'תפוחי אדמה': { key: 'תפוחי אדמה', singular: 'תפוח אדמה', plural: 'תפוחי אדמה' },
  'תפו"א': { key: 'תפוחי אדמה', singular: 'תפוח אדמה', plural: 'תפוחי אדמה' },
  בטטה: { key: 'בטטה', singular: 'בטטה', plural: 'בטטות' },
  בטטות: { key: 'בטטה', singular: 'בטטה', plural: 'בטטות' },
  גזר: { key: 'גזר', singular: 'גזר', plural: 'גזרים' },
  גזרים: { key: 'גזר', singular: 'גזר', plural: 'גזרים' },
  קישוא: { key: 'קישוא', singular: 'קישוא', plural: 'קישואים' },
  קישואים: { key: 'קישוא', singular: 'קישוא', plural: 'קישואים' },
  לימון: { key: 'לימון', singular: 'לימון', plural: 'לימונים' },
  לימונים: { key: 'לימון', singular: 'לימון', plural: 'לימונים' },
  ביצה: { key: 'ביצה', singular: 'ביצה', plural: 'ביצים' },
  ביצים: { key: 'ביצה', singular: 'ביצה', plural: 'ביצים' },
  שום: { key: 'שום', singular: 'שן שום', plural: 'שיני שום' },
  'שן שום': { key: 'שום', singular: 'שן שום', plural: 'שיני שום' },
  'שיני שום': { key: 'שום', singular: 'שן שום', plural: 'שיני שום' },
};

const UNIT_CANONICAL: Record<string, string> = {
  כף: 'כפות',
  כפות: 'כפות',
  כפית: 'כפיות',
  כפיות: 'כפיות',
  כוס: 'כוסות',
  כוסות: 'כוסות',
  גרם: 'גרם',
  'ג׳': 'גרם',
  "ג'": 'גרם',
  קילו: 'קילו',
  'ק"ג': 'קילו',
  קג: 'קילו',
  'מ"ל': 'מ"ל',
  מל: 'מ"ל',
  ליטר: 'ליטר',
  יחידה: 'יחידות',
  יחידות: 'יחידות',
  'יח׳': 'יחידות',
  חבילה: 'חבילות',
  חבילות: 'חבילות',
  'חב׳': 'חבילות',
  שקית: 'שקיות',
  שקיות: 'שקיות',
  קופסה: 'קופסאות',
  קופסת: 'קופסאות',
  קופסאות: 'קופסאות',
  פחית: 'פחיות',
  פחיות: 'פחיות',
  צרור: 'צרור',
  צרורות: 'צרור',
  קורט: 'קורט',
  קמצוץ: 'קמצוץ',
  קמצוצים: 'קמצוץ',
  פרוסה: 'פרוסות',
  פרוסות: 'פרוסות',
  שן: 'שיני',
  שיני: 'שיני',
  שיניים: 'שיני',
  cup: 'כוסות', cups: 'כוסות', tbsp: 'כפות', tablespoon: 'כפות', tablespoons: 'כפות',
  tsp: 'כפיות', teaspoon: 'כפיות', teaspoons: 'כפיות', g: 'גרם', gram: 'גרם', grams: 'גרם',
  kg: 'קילו', ml: 'מ"ל', l: 'ליטר', liter: 'ליטר', liters: 'ליטר', pinch: 'קורט',
};

const UNICODE_FRACTIONS: Record<string, number> = {
  '½': 0.5,
  '⅓': 1 / 3,
  '⅔': 2 / 3,
  '¼': 0.25,
  '¾': 0.75,
  '⅛': 0.125,
};

function parseQuantityToken(raw: string): { amount: number | null; rest: string } {
  const s = raw.trim();

  const mixedUnicode = s.match(/^(\d+)\s*([½⅓⅔¼¾⅛])\s+(.*)$/);
  if (mixedUnicode) {
    const val = Number(mixedUnicode[1]) + (UNICODE_FRACTIONS[mixedUnicode[2]] || 0);
    return { amount: val, rest: mixedUnicode[3].trim() };
  }

  const singleUnicode = s.match(/^([½⅓⅔¼¾⅛])\s+(.*)$/);
  if (singleUnicode) {
    return { amount: UNICODE_FRACTIONS[singleUnicode[1]] || null, rest: singleUnicode[2].trim() };
  }

  const mixedFrac = s.match(/^(\d+)\s+(\d+)\/(\d+)\s+(.*)$/);
  if (mixedFrac && Number(mixedFrac[3]) !== 0) {
    const val = Number(mixedFrac[1]) + Number(mixedFrac[2]) / Number(mixedFrac[3]);
    return { amount: val, rest: mixedFrac[4].trim() };
  }

  const simpleFrac = s.match(/^(\d+)\/(\d+)\s+(.*)$/);
  if (simpleFrac && Number(simpleFrac[2]) !== 0) {
    return { amount: Number(simpleFrac[1]) / Number(simpleFrac[2]), rest: simpleFrac[3].trim() };
  }

  const rangeMatch = s.match(/^(\d+(?:[.,]\d+)?)\s*[-–]\s*(\d+(?:[.,]\d+)?)\s*(.*)$/);
  if (rangeMatch && rangeMatch[3]) {
    // לקניות לוקחים את הקצה העליון כדי שלא יחסר
    return { amount: Math.max(Number(rangeMatch[1].replace(',', '.')), Number(rangeMatch[2].replace(',', '.'))), rest: rangeMatch[3].trim() };
  }
  const attached = s.match(/^(-?\d+(?:[.,]\d+)?)(g|kg|ml|l|oz)\s+(.*)$/i);
  if (attached) {
    return { amount: Number(attached[1].replace(',', '.')), rest: attached[2] + ' ' + attached[3].trim() };
  }
  const numMatch = s.match(/^(-?\d+(?:[.,]\d+)?)\s+(.*)$/);
  if (numMatch) {
    const v = Number(numMatch[1].replace(',', '.'));
    return { amount: v > 0 ? v : null, rest: numMatch[2].trim() };
  }
  const wordAmounts: Array<[RegExp, number]> = [
    [/^(?:אחד\s+וחצי|אחת\s+וחצי|one\s+and\s+a\s+half)\s+/i, 1.5],
    [/^(?:שלושת\s+רבעי|שלושה\s+רבעים)\s+/, 0.75],
    [/^(?:חצי|half)\s+/i, 0.5],
    [/^(?:רבע|quarter)\s+/i, 0.25],
    [/^(?:שליש|third)\s+/i, 1 / 3],
    [/^(?:אחד|אחת|one)\s+/i, 1],
    [/^(?:שניים|שתיים|שני|שתי|two)\s+/i, 2],
    [/^(?:שלושה|שלוש|three)\s+/i, 3],
  ];
  for (const [re, v] of wordAmounts) {
    if (re.test(s)) return { amount: v, rest: s.replace(re, '').trim() };
  }
  const implicitUnit = s.match(/^(כוסות|כוס|כפות|כף|כפיות|כפית|cups?|tbsp|tsp)\s+(.*)$/i);
  if (implicitUnit) return { amount: 1, rest: s };

  return { amount: null, rest: s };
}

function formatAmountHebrew(num: number): string {
  if (num >= 1000) return Number(num.toFixed(3)).toLocaleString('en-US', { maximumFractionDigits: 3 });
  const rounded = Math.round(num * 100) / 100;
  const whole = Math.floor(rounded);
  const frac = Math.round((rounded - whole) * 100);

  let fracStr = '';
  if (Math.abs(frac - 50) <= 2) fracStr = '½';
  else if (Math.abs(frac - 25) <= 2) fracStr = '¼';
  else if (Math.abs(frac - 75) <= 2) fracStr = '¾';
  else if (Math.abs(frac - 33) <= 2) fracStr = '⅓';
  else if (Math.abs(frac - 67) <= 2) fracStr = '⅔';

  if (fracStr) {
    return whole > 0 ? whole + fracStr : fracStr;
  }
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1).replace(/\.0$/, '');
}

export function classifySupermarketCategory(ingredientName: string): SupermarketCategory {
  const n = ingredientName.toLowerCase();

  if (
    /(?:בצל|שום|עגבני|מלפפון|תפוח\s*אדמה|תפוחי\s*אדמה|תפו"א|בטטה|בטטות|גזר|קישוא|חציל|כרובית|ברוקולי|פטרוזיליה|כוסברה|שמיר|נענע|בזיליקום|לימון|תפוז|תפוח|בננה|אבוקדו|פטריות|סלרי|כרוב|חסה|גמבה|פלפל\s+(?:אדום|ירוק|צהוב|חריף)|ירק|עלי\s+בייבי|תרד|מנגולד|דלעת)/.test(
      n
    )
  ) {
    return 'ירקות ופירות';
  }

  if (
    /(?:פרגיות|עוף|חזה\s+עוף|כרעיים|שוקיים|כנפיים|בשר|בקר|טחון|אנטריקוט|סלמון|דג|דגים|אמנון|בורי|לברק|הודו|נקניק|חזה\s+הודו)/.test(
      n
    )
  ) {
    return 'בשר, עוף ודגים';
  }

  if (
    /(?:חלב|שמנת|חמאה|גבינה|גבינת|קוטג|יוגורט|לבן|מוצרלה|פרמזן|צהובה|ביצה|ביצים|טופו|ריקוטה|מסקרפונה)/.test(
      n
    )
  ) {
    return 'קירור ומוצרי חלב';
  }

  if (
    /(?:מלח|פלפל|פפריקה|כמון|כורכום|תבלין|קינמון|אורגנו|טימין|רוזמרין|שמן|סילאן|דבש|סויה|טריאקי|חומץ|חרדל|קטשופ|מיונז|רסק\s+עגבניות|טחינה|אבקת\s+שום|צ'ילי|הל|ציפורן|אגוז\s+מוסקט)/.test(
      n
    )
  ) {
    return 'תבלינים, שמנים ורטבים';
  }

  if (
    /(?:קמח|סוכר|אבקת\s+אפייה|סודה\s+לשתייה|שמרים|אורז|פסטה|אטריות|פתיתים|קוסקוס|עדשים|חומוס|שעועית|שיבולת\s+שועל|פירורי\s+לחם|שוקולד|קקאו|וניל|אגוז|שקדים|צימוקים|טונה|שימורים|תירס|זיתים|חלה|לחם|טורטיה)/.test(
      n
    )
  ) {
    return 'מוצרי יסוד ואפייה';
  }

  return 'כללי ונוזלים';
}

function normalizeIngredientIdentity(rawName: string): {
  key: string;
  singular: string;
  plural: string;
} {
  const cleaned = rawName
    .replace(/\([^)]*\)/g, ' ')
    .replace(
      /\b(?:גדולים|גדולות|גדול|גדולה|בינוניים|בינוניות|בינוני|קטנים|קטנות|קטן|פרוסים|פרוסות|פרוס|קצוצים|קצוצות|קצוץ|חתוכים|חתוכות|חתוך|למקלות|לקוביות|מגורדים|מגורד|כתושים|כתוש|מקולפים|מקולף|שטופים|שטוף|טריים|טרי|יבשים|יבש)\b/g,
      ' '
    )
    .replace(/[,.;:]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  const lower = cleaned.toLowerCase();
  if (CANONICAL_NAMES[lower]) {
    return CANONICAL_NAMES[lower];
  }
  if (/^(?:תפוחי\s+אדמה|תפוח\s+אדמה|תפו"א)(?:\s|$)/.test(lower)) {
    return CANONICAL_NAMES['תפוחי אדמה'];
  }

  return {
    key: lower,
    singular: cleaned,
    plural: cleaned,
  };
}

export function aggregateGroceryList(recipes: SavedGroceryRecipe[]): {
  grouped: Record<SupermarketCategory, AggregatedGroceryItem[]>;
  totalItems: number;
} {
  interface Bucket {
    key: string;
    singular: string;
    plural: string;
    category: SupermarketCategory;
    unitTotals: Map<string, number>;
    unquantifiedTexts: Set<string>;
    sources: Set<string>;
  }

  const buckets = new Map<string, Bucket>();

  const stepVerbGuard =
    /(?:מחממים|טורפים|מקפלים|מערבבים|אופים|מבשלים|מטגנים|מקציפים|מקררים|מכניסים|יוצקים|מרדדים|מתבלים|מגישים|משמנים|מעלות|דקות)(?=\s|[.,!?;:]|$)/;

  for (const recipe of recipes) {
    for (const rawLine of recipe.ingredients) {
      const lineWithoutHint = rawLine
        .replace(/\(~[^)]+\)/g, '')
        .replace(/⚠️.*$/, '')
        .replace(/^(?:[•*▪▫]+\s*|[-–—]+\s*(?=[א-תA-Za-z]))/, '')
        // "לציפוי: 100 גרם שוקולד" נספר כמצרך רגיל בלי הכותרת
        .replace(/^(?:###\s*)?(?:לציפוי|להגשה|לרוטב|לבצק|למילוי|למלית|לקרם|לקישוט|לבסיס|לתחתית|לגנאש|for\s+the\s+[a-z][a-z\s-]*)\s*:\s*/i, '')
        .trim();
      if (!lineWithoutHint || lineWithoutHint.startsWith('###')) continue;
      if (/^(?:לציפוי|להגשה|לרוטב|לבצק|למילוי|למלית|לקרם|לקישוט|לבסיס|לתחתית|לגנאש)\s*:?$/.test(lineWithoutHint)) continue;
      if (lineWithoutHint.length > 65 || stepVerbGuard.test(lineWithoutHint)) continue;

      const { amount, rest } = parseQuantityToken(lineWithoutHint);
      let unit = '';
      let itemPart = rest;

      if (amount !== null) {
        const words = rest.split(/\s+/);
        const firstWord = (words[0] || '').replace(/[,.:]+$/, '');
        if (words.length > 1 && UNIT_CANONICAL[firstWord]) {
          unit = UNIT_CANONICAL[firstWord];
          itemPart = words.slice(1).join(' ');
        }
      }

      const identity = normalizeIngredientIdentity(itemPart || lineWithoutHint);
      if (!identity.key) continue;

      const category = classifySupermarketCategory(identity.singular);
      let bucket = buckets.get(identity.key);
      if (!bucket) {
        bucket = {
          key: identity.key,
          singular: identity.singular,
          plural: identity.plural,
          category,
          unitTotals: new Map<string, number>(),
          unquantifiedTexts: new Set<string>(),
          sources: new Set<string>(),
        };
        buckets.set(identity.key, bucket);
      }

      bucket.sources.add(recipe.title);

      if (amount !== null) {
        let normUnit = unit || '__count__';
        let normAmount = amount;
        if (normUnit === 'קילו') {
          normUnit = 'גרם';
          normAmount = amount * 1000;
        } else if (normUnit === 'ליטר') {
          normUnit = 'מ"ל';
          normAmount = amount * 1000;
        }

        bucket.unitTotals.set(normUnit, (bucket.unitTotals.get(normUnit) || 0) + normAmount);
      } else {
        bucket.unquantifiedTexts.add(identity.singular);
      }
    }
  }

  const grouped: Record<SupermarketCategory, AggregatedGroceryItem[]> = {
    'ירקות ופירות': [],
    'בשר, עוף ודגים': [],
    'קירור ומוצרי חלב': [],
    'תבלינים, שמנים ורטבים': [],
    'מוצרי יסוד ואפייה': [],
    'כללי ונוזלים': [],
  };

  let totalItems = 0;

  for (const bucket of buckets.values()) {
    const parts: string[] = [];

    for (const [unitKey, totalVal] of bucket.unitTotals.entries()) {
      if (unitKey === '__count__') {
        const nameLabel = totalVal > 1 ? bucket.plural : bucket.singular;
        parts.push(formatAmountHebrew(totalVal) + ' ' + nameLabel);
      } else if (unitKey === 'גרם' && totalVal >= 1000) {
        parts.push(formatAmountHebrew(totalVal / 1000) + ' קילו ' + bucket.singular);
      } else if (unitKey === 'מ"ל' && totalVal >= 1000) {
        parts.push(formatAmountHebrew(totalVal / 1000) + ' ליטר ' + bucket.singular);
      } else {
        const displayUnit =
          totalVal <= 1 && unitKey === 'כפות'
            ? 'כף'
            : totalVal <= 1 && unitKey === 'כפיות'
            ? 'כפית'
            : totalVal <= 1 && unitKey === 'כוסות'
            ? 'כוס'
            : totalVal <= 1 && unitKey === 'יחידות'
            ? 'יחידה'
            : totalVal <= 1 && unitKey === 'חבילות'
            ? 'חבילה'
            : totalVal <= 1 && unitKey === 'קופסאות'
            ? 'קופסה'
            : unitKey;
        parts.push(formatAmountHebrew(totalVal) + ' ' + displayUnit + ' ' + bucket.singular);
      }
    }

    if (parts.length === 0) {
      parts.push(...Array.from(bucket.unquantifiedTexts));
    }

    grouped[bucket.category].push({
      key: bucket.key,
      name: bucket.singular,
      category: bucket.category,
      displayText: parts.join(' + '),
      sources: Array.from(bucket.sources),
    });
    totalItems += 1;
  }

  for (const cat of CATEGORY_ORDER) {
    grouped[cat].sort((a, b) => a.name.localeCompare(b.name, 'he'));
  }

  return { grouped, totalItems };
}

export function buildGroceryWhatsAppText(
  recipes: SavedGroceryRecipe[],
  grouped: Record<SupermarketCategory, AggregatedGroceryItem[]>,
  checkedKeys: Record<string, boolean>,
  manualItems: string[]
): string {
  const recipeNames = recipes.map((r) => r.title + ' (' + r.servings + ' מנות)').join(', ');
  const lines: string[] = ['🛒 *רשימת קניות מאוחדת*'];
  if (recipeNames) {
    lines.push('📋 *מתכונים:* ' + recipeNames);
  }
  lines.push('');

  for (const cat of CATEGORY_ORDER) {
    const items = (grouped[cat] || []).filter((item) => !checkedKeys[item.key]);
    if (items.length === 0) continue;
    lines.push('*' + cat + ':*');
    for (const item of items) {
      lines.push('☐ ' + item.displayText);
    }
    lines.push('');
  }

  const activeManual = manualItems.filter((m) => !checkedKeys['manual:' + m]);
  if (activeManual.length > 0) {
    lines.push('*תוספות ידניות:*');
    for (const m of activeManual) {
      lines.push('☐ ' + m);
    }
    lines.push('');
  }

  return lines.join('\n').trim();
}

export function extractPrepChecklist(steps: string[], ingredients: string[]): PrepTaskItem[] {
  const tasks: PrepTaskItem[] = [];
  const seen = new Set<string>();

  const ACTIVE_COOKING_CLAUSE_RE =
    /(?:להקציף|מקציפים|לערבב|מערבבים|לאפות|אופים|לטגן|מטגנים|לבשל|מבשלים|להרתיח\s+(?:ה?רוטב|ה?תערובת|ה?מרק)|מרתיחים|לשפוך|שופכים|לצקת|יוצקים|לקפל|מקפלים|ללוש|לשים|לרדד|מרדדים|להוסיף|מוסיפים|להפוך|הופכים|להגיש|מגישים|\d+\s*(?:[-–]\s*\d+\s*)?(?:דקות|דקה|שעות|שעה)|עד\s+להזהבה|עד\s+ש|אש\s+(?:נמוכה|בינונית|גבוהה))/i;

  const addTask = (category: PrepTaskItem['category'], rawText: string) => {
    const clean = rawText
      .replace(/^(?:יש\s+)?/, '')
      .replace(/[,.;:]+$/, '')
      .trim();
    if (clean.length < 5) return;
    if (ACTIVE_COOKING_CLAUSE_RE.test(clean)) return;

    const normKey = clean.toLowerCase();
    if (!seen.has(normKey)) {
      seen.add(normKey);
      tasks.push({
        id: 'prep-' + tasks.length + '-' + normKey.slice(0, 12),
        category,
        text: clean,
      });
    }
  };

  for (const step of steps) {
    if (step.trim().startsWith('### ')) continue;

    const clauses = step
      .split(/[,.;]|\b(?:ואז|ולאחר\s+מכן|במקביל)\b/)
      .map((c) => c.trim())
      .filter(Boolean);

    for (const clause of clauses) {
      if (ACTIVE_COOKING_CLAUSE_RE.test(clause)) continue;

      // חימום מוקדם מיועד אך ורק לתנור, גריל או פלנצ'ה (לא חימום מחבת/סיר עם שמן לטיגון)
      if (/(?:לחמם|מחממים|להדליק)\s+(?:מראש\s+)?(?:את\s+)?(?:ה?תנור|ה?גריל|ה?פלנצ'ה)/i.test(clause)) {
        addTask('חימום מוקדם', clause);
        continue;
      }

      if (
        /(?:לקצוץ|קוצצים|לפרוס|פורסים|לחתוך|חותכים|לגרד|מגרדים|לכתוש|כותשים|לקלף|מקלפים|לגלען|לפלט)/i.test(
          clause
        )
      ) {
        addTask('חיתוך וקיצוץ', clause);
        continue;
      }

      if (/(?:לשטוף|שוטפים|לסנן|מסננים|להשרות|משרים|להפשיר|מפשירים|להרתיח\s+מים)/i.test(clause)) {
        addTask('שטיפה, השריה וסינון', clause);
        continue;
      }

      if (
        /(?:לרפד\s+תבנית|לשמן\s+תבנית|להפריד\s+ביצים|להמיס\s+(?:חמאה|שוקולד))/i.test(
          clause
        )
      ) {
        addTask('הכנות מקדימות נוספות', clause);
      }
    }
  }

  for (const ing of ingredients) {
    const cleanIng = ing.replace(/\(~[^)]+\)/g, '').trim();
    if (/(?:קצוץ|קצוצים|קצוצות)/.test(cleanIng)) {
      addTask('חיתוך וקיצוץ', 'לקצוץ: ' + cleanIng);
    } else if (/(?:פרוס|פרוסים|פרוסות)/.test(cleanIng)) {
      addTask('חיתוך וקיצוץ', 'לפרוס: ' + cleanIng);
    } else if (/(?:חתוך|חתוכים|חתוכות|למקלות|לקוביות)/.test(cleanIng)) {
      addTask('חיתוך וקיצוץ', 'לחתוך: ' + cleanIng);
    } else if (/(?:מגורד|מגורדים|מגורדות)/.test(cleanIng)) {
      addTask('חיתוך וקיצוץ', 'לגרד: ' + cleanIng);
    } else if (/(?:כתוש|כתושים|כתושות)/.test(cleanIng)) {
      addTask('חיתוך וקיצוץ', 'לכתוש: ' + cleanIng);
    } else if (/(?:מסונן|מסוננים|מסוננות|מושרה|מושרים)/.test(cleanIng)) {
      addTask('שטיפה, השריה וסינון', 'להכין מראש: ' + cleanIng);
    }
  }

  return tasks;
}
