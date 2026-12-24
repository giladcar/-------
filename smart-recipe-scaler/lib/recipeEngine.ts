export type DietMode = 'none' | 'vegan' | 'gluten-free';
export type MeasureSystem = 'metric' | 'us';
export type TempUnit = 'C' | 'F';

export interface ParsedIngredient {
  originalLine: string;
  amount: number | null;
  rangeMaxAmount?: number | null;
  unit: string | null;
  ingredientName: string;
  scaledAmount: number | null;
  scaledRangeMaxAmount?: number | null;
  gramsEquivalent: number | null;
  substitutionNote: string | null;
  roundingNote?: string | null;
  warningNote?: string | null;
  isInvalidValue?: boolean;
  isOptional?: boolean;
  isApproximateGrams?: boolean;
  displayText: string;
}

export interface DetectedTimer {
  id: string;
  seconds: number;
  label: string;
}

export interface AirFryerHint {
  tempText: string;
  timeText: string;
  summary: string;
}

export const VOLUME_TO_ML: Record<string, number> = {
  'כוס': 240,
  'כוסות': 240,
  'cup': 240,
  'cups': 240,
  'כף': 15,
  'כפות': 15,
  'tbsp': 15,
  'tablespoon': 15,
  'tablespoons': 15,
  'כפית': 5,
  'כפיות': 5,
  'tsp': 5,
  'teaspoon': 5,
  'teaspoons': 5,
  'מ"ל': 1,
  'מל': 1,
  'ml': 1,
  'ליטר': 1000,
  'ליטרים': 1000,
  'l': 1000,
  'liter': 1000,
  'liters': 1000,
  'litre': 1000,
  'litres': 1000,
};

export const WEIGHT_TO_GRAMS: Record<string, number> = {
  'גרם': 1,
  'גרמים': 1,
  "ג'": 1,
  'g': 1,
  'gram': 1,
  'grams': 1,
  'ק"ג': 1000,
  'קג': 1000,
  'קילו': 1000,
  'קילוגרם': 1000,
  'kg': 1000,
  'kilogram': 1000,
  'kilograms': 1000,
  'oz': 28.3495,
  'ounce': 28.3495,
  'ounces': 28.3495,
  'lb': 453.592,
  'lbs': 453.592,
};

export const INGREDIENT_CUP_WEIGHTS: Array<{ keywords: string[]; gramsPerCup: number }> = [
  { keywords: ['קמח', 'flour'], gramsPerCup: 140 },
  { keywords: ['אבקת סוכר', 'powdered sugar', 'icing sugar'], gramsPerCup: 120 },
  { keywords: ['סוכר חום', 'brown sugar'], gramsPerCup: 200 },
  { keywords: ['סוכר', 'sugar'], gramsPerCup: 200 },
  { keywords: ['חמאה', 'butter', 'מרגרינה', 'שמן קוקוס'], gramsPerCup: 225 },
  { keywords: ['שמן', 'oil'], gramsPerCup: 220 },
  { keywords: ['דבש', 'honey', 'סילאן', 'מייפל', 'maple'], gramsPerCup: 340 },
  { keywords: ['קקאו', 'cocoa'], gramsPerCup: 110 },
  { keywords: ['שיבולת שועל', 'קוואקר', 'oats'], gramsPerCup: 90 },
  { keywords: ['אורז', 'rice'], gramsPerCup: 185 },
  { keywords: ['שקדים', 'אגוזים', 'nuts', 'almonds'], gramsPerCup: 140 },
  { keywords: ['שוקולד', 'chocolate'], gramsPerCup: 170 },
  { keywords: ['חלב', 'מים', 'שמנת', 'מיץ', 'milk', 'water', 'cream'], gramsPerCup: 240 },
  { keywords: ['טחינה', 'tahini', 'חמאת בוטנים', 'peanut butter'], gramsPerCup: 250 },
];

export const SUBSTITUTION_RULES: Array<{
  keywords: string[];
  modes: DietMode[];
  replacementName: string;
  ratioMultiplier: number;
  customUnit?: string;
  note: string;
}> = [
  {
    keywords: ['ביצה', 'ביצים', 'egg', 'eggs'],
    modes: ['vegan'],
    replacementName: 'רסק תפוחים לא ממותק (או כף זרעי פשתן טחונים + 3 כפות מים לכל ביצה)',
    ratioMultiplier: 0.25,
    customUnit: 'כוס',
    note: 'הומר לתחליף ביצה טבעוני (רבע כוס רסק תפוחים לכל ביצה)',
  },
  {
    keywords: ['חמאה', 'butter'],
    modes: ['vegan'],
    replacementName: 'שמן קוקוס מזוכך / שמן זית עדין / נטורינה',
    ratioMultiplier: 0.85,
    note: 'הומר לשומן צמחי (כ-85% ממשקל החמאה)',
  },
  {
    keywords: ['חלב', 'milk'],
    modes: ['vegan'],
    replacementName: 'משקה סויה / שיבולת שועל ללא תוספת סוכר',
    ratioMultiplier: 1,
    note: 'הומר לחלב צמחי ביחס 1:1',
  },
  {
    keywords: ['שמנת מתוקה', 'שמנת להקצפה', 'heavy cream'],
    modes: ['vegan'],
    replacementName: 'קרם קוקוס (מינימום 17% שומן) / שמנת צמחית להקצפה',
    ratioMultiplier: 1,
    note: 'הומר לשמנת צמחית ביחס 1:1',
  },
  {
    keywords: ['גבינה לבנה', 'יוגורט', 'שמנת חמוצה', 'yogurt'],
    modes: ['vegan'],
    replacementName: 'יוגורט סויה טבעי / גבינת סויה למריחה',
    ratioMultiplier: 1,
    note: 'הומר לתחליף סויה ביחס 1:1',
  },
  {
    keywords: ['דבש', 'honey'],
    modes: ['vegan'],
    replacementName: 'סילאן טבעי / סירופ מייפל טהור',
    ratioMultiplier: 1,
    note: 'הומר לממתיק צמחי ביחס 1:1',
  },
  {
    keywords: ['קמח לבן', 'קמח תופח', 'קמח', 'flour'],
    modes: ['gluten-free'],
    replacementName: 'קמח תמי / תערובת קמח ללא גלוטן',
    ratioMultiplier: 1,
    note: 'הומר לקמח ייעודי ללא גלוטן ביחס 1:1',
  },
  {
    keywords: ['פירורי לחם', 'breadcrumbs'],
    modes: ['gluten-free'],
    replacementName: 'פירורי לחם ללא גלוטן / שקדים טחונים',
    ratioMultiplier: 1,
    note: 'הומר לציפוי ללא גלוטן',
  },
  {
    keywords: ['רוטב סויה', 'soy sauce'],
    modes: ['gluten-free'],
    replacementName: 'רוטב טמארי (סויה ללא גלוטן)',
    ratioMultiplier: 1,
    note: 'סויה רגילה מכילה חיטה - הומר לטמארי',
  },
];

interface ParsedNumberResult {
  value: number | null;
  invalidReason?: string;
}

function parseFractionNumberDetailed(raw: string): ParsedNumberResult {
  const unicodeFractions: Record<string, number> = {
    '½': 0.5,
    '⅓': 0.3333,
    '⅔': 0.6667,
    '¼': 0.25,
    '¾': 0.75,
    '⅛': 0.125,
  };

  const cleaned = raw.trim();
  if (!cleaned) return { value: null };

  const hebrewWordFractions: Record<string, number> = {
    'חצי': 0.5,
    'רבע': 0.25,
    'שליש': 0.3333,
    'שני שליש': 0.6667,
    'שני שלישים': 0.6667,
    'שלושה רבעים': 0.75,
    'שלושת רבעי': 0.75,
    'אחד': 1,
    'אחת': 1,
    'שני': 2,
    'שתי': 2,
    'שניים': 2,
    'שתיים': 2,
    'שלוש': 3,
    'שלושה': 3,
    'ארבע': 4,
    'ארבעה': 4,
    'חמש': 5,
    'חמישה': 5,
    'שש': 6,
    'שישה': 6,
    'שבע': 7,
    'שבעה': 7,
    'שמונה': 8,
    'תשע': 9,
    'תשעה': 9,
    'עשר': 10,
    'עשרה': 10,
    'אחד וחצי': 1.5,
    'אחת וחצי': 1.5,
    'שניים וחצי': 2.5,
    'שתיים וחצי': 2.5,
    'half': 0.5,
    'quarter': 0.25,
    'third': 0.3333,
    'one': 1,
    'two': 2,
    'three': 3,
    'four': 4,
    'five': 5,
    'six': 6,
    'seven': 7,
    'eight': 8,
    'nine': 9,
    'ten': 10,
    'one and a half': 1.5,
    'two and a half': 2.5,
  };
  const wordValue = hebrewWordFractions[cleaned.toLowerCase()];
  if (wordValue !== undefined) {
    return { value: wordValue };
  }

  // "2 וחצי" / "שלוש וחצי" / "2 and a half" = מספר שלם + חצי
  const andHalf = cleaned.match(/^(.+?)\s+(?:וחצי|and\s+a\s+half)$/i);
  if (andHalf) {
    const base = parseFractionNumberDetailed(andHalf[1].trim());
    if (base.value !== null && Number.isFinite(base.value) && !base.invalidReason) {
      return { value: base.value + 0.5 };
    }
    if (base.invalidReason) return base;
  }

  for (const [char, val] of Object.entries(unicodeFractions)) {
    if (cleaned.includes(char)) {
      const prefix = cleaned.replace(char, '').trim();
      if (prefix) {
        const prefixNum = parseFloat(prefix.replace(',', '.'));
        if (!Number.isFinite(prefixNum)) return { value: null, invalidReason: 'ערך מספרי לא תקין' };
        if (prefixNum < 0) return { value: prefixNum - val, invalidReason: 'כמות שלילית אינה תקינה' };
        return { value: prefixNum + val };
      }
      return { value: val };
    }
  }

  const mixedMatch = cleaned.match(/^(-?\d+)\s+(\d+)\/(\d+)$/);
  if (mixedMatch) {
    const whole = parseInt(mixedMatch[1], 10);
    const num = parseInt(mixedMatch[2], 10);
    const den = parseInt(mixedMatch[3], 10);
    if (den === 0) {
      return { value: null, invalidReason: 'חלוקה באפס אינה חוקית (' + cleaned + ')' };
    }
    const res = whole < 0 ? whole - num / den : whole + num / den;
    if (res < 0) return { value: res, invalidReason: 'כמות שלילית אינה תקינה' };
    return { value: res };
  }

  const fracMatch = cleaned.match(/^(-?\d+)\/(\d+)$/);
  if (fracMatch) {
    const num = parseInt(fracMatch[1], 10);
    const den = parseInt(fracMatch[2], 10);
    if (den === 0) {
      return { value: null, invalidReason: 'חלוקה באפס אינה חוקית (' + cleaned + ')' };
    }
    const res = num / den;
    if (!Number.isFinite(res)) {
      return { value: null, invalidReason: 'ערך לא סופי (' + cleaned + ')' };
    }
    if (res < 0) return { value: res, invalidReason: 'כמות שלילית אינה תקינה' };
    return { value: res };
  }

  const normalizedDecimal = cleaned.replace(',', '.');
  if (!/^-?\d+(?:\.\d+)?$/.test(normalizedDecimal)) {
    return { value: null };
  }
  const num = parseFloat(normalizedDecimal);
  if (!Number.isFinite(num)) {
    return { value: null, invalidReason: 'ערך מספרי לא סופי' };
  }
  if (num < 0) {
    return { value: num, invalidReason: 'כמות שלילית (' + cleaned + ') אינה תקינה' };
  }
  if (num === 0) {
    return { value: 0, invalidReason: 'כמות אפס (0) — בדוק אם נדרש מצרך זה' };
  }
  return { value: num };
}

function parseFractionNumber(raw: string): number | null {
  const res = parseFractionNumberDetailed(raw);
  if (res.value === null || !Number.isFinite(res.value)) return null;
  return res.value;
}

export function formatNumberWithSeparators(num: number, decimals = 2): string {
  if (!Number.isFinite(num)) return '0';
  const rounded = Number(num.toFixed(decimals));
  if (Number.isInteger(rounded)) {
    return rounded.toLocaleString('en-US');
  }
  const [intPart, decPart] = rounded.toString().split('.');
  return Number(intPart).toLocaleString('en-US') + (decPart ? '.' + decPart : '');
}

export function formatCleanNumber(num: number): string {
  if (!Number.isFinite(num)) return '0';
  if (num === 0) return '0';

  const sign = num < 0 ? '-' : '';
  const absNum = Math.abs(num);
  // מספרים גדולים/מדויקים (למשל 999,999.999) נשארים עשרוניים עם מפרידים
  if (absNum >= 1000) {
    return sign + formatNumberWithSeparators(absNum, 3);
  }
  const whole = Math.floor(absNum);
  const remainder = absNum - whole;

  // שברים נפוצים תמיד כגליפים: ½ ¼ ¾ ⅓ ⅔ ⅛, וגם מעורב כמו 1½ / 2½
  const fractionMap: Array<{ val: number; label: string }> = [
    { val: 0.5, label: '½' },
    { val: 0.25, label: '¼' },
    { val: 0.75, label: '¾' },
    { val: 1 / 3, label: '⅓' },
    { val: 2 / 3, label: '⅔' },
    { val: 0.125, label: '⅛' },
  ];

  for (const frac of fractionMap) {
    if (Math.abs(remainder - frac.val) < 0.01) {
      return sign + (whole > 0 ? whole + frac.label : frac.label);
    }
  }

  return sign + formatNumberWithSeparators(absNum, 2);
}

/** מנקה תבליט/מקף מיותר בתחילת שורה ("-מערבבים", "– מערבבים", "• מערבבים"),
 *  בלי לגעת במינוס שלפני ספרה ("-5") ובטווחים ("2-3"). */
export function cleanRecipeLinePrefix(line: string): string {
  return line
    .trim()
    .replace(/^(?:[•*▪▫·]+\s*|[-–—]+\s+(?=[א-תA-Za-z0-9½⅓⅔¼¾⅛])|[-–—]+(?=[א-תA-Za-z]))/, '')
    .trim();
}

const GROUP_HEADING_KNOWN_RE =
  /^(?:לציפוי|לקצפת|לקצפת\s+השמנת|לשכבת\s+הקצפת|לשכבת\s+הציפוי|להגשה|לרוטב|לבצק|למילוי|למלית|לקרם|לקישוט|לבסיס|לתחתית|לשכבה(?:\s+\S+)?|לגנאש|לסירופ|לזיגוג|לטופינג|ציפוי|קצפת|רוטב|בצק|מילוי|מלית|קרם|גנאש|בסיס|תחתית|for\s+the\s+[a-z][a-z\s-]{1,28}|for\s+(?:frosting|glaze|topping|filling|sauce|serving|dough|base|ganache)|to\s+serve|frosting|glaze|topping|filling|sauce|dough|base|ganache|serving)$/i;

const SECTION_LABEL_RE =
  /^(?:אופן\s+ההכנה|אופן\s+הכנה|שלבי\s+ההכנה|שלבי\s+הכנה|הוראות\s+ההכנה|הוראות\s+הכנה|הוראות|הכנה|ה?מצרכים|ה?מרכיבים|רכיבים|חומרים|הערה|הערות|טיפ|טיפים|שימו\s+לב|שים\s+לב|שלב\s*\d+|instructions?|directions?|steps?|method|ingredients?|notes?|tips?|step\s*\d+)$/i;

const COOKING_VERB_RE =
  /(?:מחממים|מערבבים|מוסיפים|אופים|מבשלים|מטגנים|מקציפים|חותכים|קוצצים|מקררים|מכניסים|יוצקים|לשים|מרדדים|מתבלים|מגישים|טורפים|מקפלים|משמנים|מניחים|מורחים|מסדרים|ממיסים|מעבירים|מרתיחים|מכסים|מסננים|שוטפים|יוצרים|מרפדים|מרססים|מברישים|הופכים|מפזרים|preheat|mix|stir|add|bake|boil|fry|whisk|chop|slice|cool|pour|knead|simmer|beat|fold|roast|cook|serve|heat|melt|spread|sprinkle)(?=\s|[.,!?;:]|$)/i;

/** מנרמל כותרת קבוצה: מסיר ### כפול, נקודתיים בסוף ו"אופן ההכנה:" מיותר.
 *  מחזיר '' לכותרת ריקה/מיותרת ("אופן ההכנה: ###"), ו-null אם זו לא כותרת. */
export function normalizeGroupHeading(raw: string): string | null {
  let s = cleanRecipeLinePrefix(raw);
  const hadHashes = /^#{1,6}\s*/.test(s);
  s = s.replace(/^#{1,6}\s*/, '').trim();
  // "אופן ההכנה: ### Base" / "אופן ההכנה: ###" / "### אופן ההכנה: ###"
  s = s.replace(
    /^(?:אופן\s+ההכנה|אופן\s+הכנה|שלבי\s+ההכנה|הוראות\s+ההכנה|instructions?|directions?|steps?|method)\s*:\s*/i,
    ''
  ).trim();
  s = s.replace(/^#{1,6}\s*/, '').replace(/\s*#{1,6}$/, '').trim();
  if (!s || /^#{1,6}$/.test(s)) return '';
  s = s.replace(/^\d+[.)](?!\d)\s*/, '').replace(/\(\d+\)\s*$/, '').trim();
  s = s.replace(/:\s*$/, '').trim();
  if (!s || /^#{1,6}$/.test(s)) return '';
  if (SECTION_LABEL_RE.test(s)) return '';
  // כותרת קבוצה היא קצרה בלבד; משפט תיאור ארוך אינו כותרת
  if (s.length > 45 || s.split(/\s+/).length > 6) return null;
  if (/\d+\s*(?:דקות|שעות|מעלות|גרם|כוס|כף|minutes?|hours?|degrees?|grams?|cups?)/i.test(s)) return null;
  if (!hadHashes && !GROUP_HEADING_KNOWN_RE.test(s) && COOKING_VERB_RE.test(s)) return null;
  return s;
}

const INGREDIENT_START_RE =
  /^(?:-?\d+(?:[.,]\d+)?\s+(?:וחצי|and\s+a\s+half)|(?:אחד|אחת|שניים|שתיים|שלושה|שלוש|ארבעה|ארבע|חמישה|חמש|שישה|שש|שבעה|שבע|שמונה|תשעה|תשע|עשרה|עשר)\s+וחצי|-?\d+(?:[.,]\d+)?(?:\s*\/\s*\d+)?(?:\s*[-–—]\s*-?\d+(?:[.,]\d+)?)?|\d+\s*[½⅓⅔¼¾⅛]|[½⅓⅔¼¾⅛]|חצי|רבע|שליש|שלושת\s+רבעי|שלושה\s+רבעים|שני\s+שלישים|שני\s+שליש|אחד\s+וחצי|אחת\s+וחצי|אחד|אחת|שניים|שתיים|שני|שתי|שלושה|שלוש|ארבעה|ארבע|חמישה|חמש|שישה|שש|שבעה|שבע|שמונה|תשעה|תשע|עשרה|עשר|כוסות|כוס|כפות|כף|כפיות|כפית|גרם|גרמים|קילו|ק"ג|מ"ל|מל|ליטר|חבילות|חבילה|קופסאות|קופסה|פחיות|פחית|יחידות|קורט|קמצוץ|קמצוצים|צרור|גביע|מיכל|half|quarter|third|one|two|three|four|five|six|seven|eight|nine|ten|cups?|tbsp|tablespoons?|tsp|teaspoons?|grams?|kg|ml|liters?|pinch(?:es)?|cans?|packages?|slices?|cloves?)(?:\s|$|[*xX×]|\d|g\b|kg\b|ml\b)/i;

/** מצרך בלי כמות מפורשת שנשאר מצרך (לא שלב ולא נעלם), בלי להמציא מספר. */
export function isNoQuantityIngredientLine(line: string): boolean {
  const s = cleanRecipeLinePrefix(line).replace(/^#{1,6}\s*/, '').trim();
  if (!s || s.length > 45 || s.split(/\s+/).length > 5) return false;
  if (COOKING_VERB_RE.test(s) || /\d/.test(s)) return false;
  if (/(?:לפי\s+הטעם|לקישוט|להגשה|to\s+taste|for\s+garnish)\s*$/i.test(s)) {
    return s.split(/\s+/).length <= 5;
  }
  return /^(?:שמנת\s+(?:חמוצה|מתוקה|להקצפה)|שמנת|מלח(?:\s+ופלפל(?:\s+שחור)?)?|פלפל\s+שחור|שמן\s+זית|שמן|סוכר|אבקת\s+סוכר|קקאו|קינמון|פטרוזיליה(?:\s+קצוצה)?|כוסברה(?:\s+קצוצה)?|שמיר(?:\s+קצוץ)?|בזיליקום|אגוזים\s+קצוצים|שוקולד\s+(?:קצוץ|מגורד|מריר|חלב)|שקדים\s+פרוסים|פירורי\s+לחם|גבינה\s+מגורדת|פרמזן\s+מגורד|מיץ\s+לימון|גרידת\s+לימון|תמצית\s+וניל|אבקת\s+אפייה|סודה\s+לשתייה|sour\s+cream|heavy\s+cream|salt(?:\s+and\s+pepper)?|black\s+pepper|olive\s+oil|powdered\s+sugar|vanilla\s+extract|baking\s+powder)$/i.test(
    s
  );
}


/** שורת מחבר/תאריך/מטא של אתר — לא מצרך ולא שלב. למשל "חן במטבח", "מאת: ..." */
export function isAuthorOrMetaLine(line: string): boolean {
  const s = cleanRecipeLinePrefix(line).replace(/^#{1,6}\s*/, '').trim();
  if (!s) return true;
  if (/^(?:מאת|המתכון\s+של|מתכון\s+של|כותב(?:ת)?|מחבר(?:ת)?|author|by)\s*[:\-–]?\s+\S/i.test(s)) return true;
  if (/^[א-ת]{2,15}(?:\s+[א-ת]{2,15})?\s+במטבח$/.test(s)) return true;
  if (/^(?:פורסם|עודכן|נכתב|תאריך\s+פרסום|published|updated|posted)\b/i.test(s)) return true;
  if (/^\d{1,2}[./-]\d{1,2}[./-]\d{2,4}$/.test(s)) return true;
  if (/^(?:קטגוריה|קטגוריות|תגיות|זמן\s+קריאה|category|categories|tags?)\s*:?\s*$/i.test(s)) return true;
  if (/^(?:קטגוריה|קטגוריות|תגיות|category|categories|tags?)\s*:/i.test(s)) return true;
  if (/^(?:name|author|description|שם|מחבר(?:ת)?|תיאור)\s*:\s*\S/i.test(s)) return true;
  if (/^(?:שתפו|שיתוף|הדפסה|שמירת\s+מתכון|דירוג|הצביעו|share|print|rate\s+this)\b/i.test(s) && s.length <= 40) return true;
  return false;
}

/** כותרת/שורת מנות — מידע על כמות, לא מצרך. למשל "מנות", "כ-25 לביבות כתיבה" */
export function isServingsMetaLine(line: string): boolean {
  const s = cleanRecipeLinePrefix(line).replace(/^#{1,6}\s*/, '').trim();
  if (/^(?:מספר\s+)?(?:מנות|סועדים|כמות|תפוקה|servings?|yield)\s*:?\s*$/i.test(s)) return true;
  if (/^(?:מספר\s+)?(?:מנות|סועדים|כמות|תפוקה|servings?|yield)\s*:\s*.{1,60}$/i.test(s)) return true;
  if (/^(?:כ[-\u05BE]?\s*)?\d+(?:\s*[-–]\s*\d+)?\s+(?:לביבות|קציצות|עוגיות|מאפינס|פנקייקים|לחמניות|בורקסים|כדורים|יחידות|מנות|סועדים)\s+(?:כתיבה|יוצאות|יוצאים|מהכמות)/i.test(s)) return true;
  if (/^כ[-\u05BE]\s*\d+(?:\s*[-–]\s*\d+)?\s+(?:לביבות|קציצות|עוגיות|מאפינס|פנקייקים|לחמניות|בורקסים|כדורים|יחידות|מנות|סועדים)(?:\s|$)/i.test(s)) return true;
  return false;
}

const STORY_MARKER_RE =
  /(?:למרות|כולנו|אני\s+(?:ממליצה|ממליץ|אוהבת|אוהב|חושבת|חושב|בטוחה|בטוח)|ממליצה|ממליץ|תרצו|תפסיקו|האלה|האלו|בחג|לכל\s+השנה|קריספיות|נימוחות|מבחוץ|מבפנים|אצלי\s+בבית|אצלנו|בילדות|סבתא\s+שלי|אמא\s+שלי|הכי\s+טעים|אי\s+אפשר\s+להפסיק|this\s+recipe\s+is|my\s+(?:family|grandma|mom)|you\s+will\s+love|these\s+are\s+the\s+best)/i;

/**
 * משפט הקדמה/סיפור תיאורי בלי כמות — לא מצרך.
 * מצרך אמיתי בלי כמות הוא קצר ("שמן לטיגון", "מלח לפי הטעם") ולא משפט שלם עם נקודה.
 */
export function isDescriptiveNonIngredientLine(line: string): boolean {
  const s = cleanRecipeLinePrefix(line).replace(/^#{1,6}\s*/, '').trim();
  if (!s) return true;
  if (isAuthorOrMetaLine(s) || isServingsMetaLine(s)) return true;
  if (INGREDIENT_START_RE.test(s)) return false;
  if (isNoQuantityIngredientLine(s)) return false;
  const words = s.split(/\s+/).filter(Boolean);
  if (words.length < 5) return false;
  const endsSentence = /[.!?]$/.test(s);
  if (STORY_MARKER_RE.test(s) && (endsSentence || words.length >= 7)) return true;
  if (endsSentence && words.length >= 7 && !COOKING_VERB_RE.test(s)) return true;
  if (words.length >= 11 && !COOKING_VERB_RE.test(s)) return true;
  return false;
}

function looksLikeIngredientRemainder(rest: string, headingIsKnownGroup: boolean): boolean {
  const s = rest.trim();
  if (!s || s.length > 110) return false;
  if (INGREDIENT_START_RE.test(s)) return true;
  if (isNoQuantityIngredientLine(s)) return true;
  // אחרי כותרת קבוצה מוכרת, גם מצרך בלי כמות ("לציפוי: שמנת חמוצה")
  if (
    headingIsKnownGroup &&
    s.split(/\s+/).length <= 6 &&
    !COOKING_VERB_RE.test(s) &&
    !/\d+\s*(?:דקות|שעות|מעלות|minutes?|hours?|degrees?)/i.test(s) &&
    !/[.!?]$/.test(s)
  ) {
    return true;
  }
  return false;
}

/**
 * מפצל שורה שבה כותרת קבוצה ומצרך ראשון באותה שורה:
 * "לציפוי: 100 גרם שוקולד מריר" -> ["### לציפוי", "100 גרם שוקולד מריר"]
 * "For the frosting: 100g butter" -> ["### For the frosting", "100g butter"]
 * מחזיר null אם אין פיצול כזה.
 */
export function splitGroupHeadingIngredientLine(line: string): string[] | null {
  let s = cleanRecipeLinePrefix(line);
  if (!s) return null;
  // "אופן ההכנה: ###" ודומיו אינם מצרך
  const withoutSection = s.replace(
    /^(?:אופן\s+ההכנה|אופן\s+הכנה|שלבי\s+ההכנה|הוראות\s+ההכנה|instructions?|directions?|steps?|method)\s*:\s*/i,
    ''
  ).trim();
  if (withoutSection !== s) {
    if (!withoutSection || /^#{1,6}$/.test(withoutSection)) return null;
    s = withoutSection;
  }
  const hadHashes = /^#{1,6}\s*/.test(s);
  const body = s.replace(/^#{1,6}\s*/, '').trim();

  const colonIdx = body.indexOf(':');
  if (colonIdx >= 2 && colonIdx <= 40) {
    const rawHeading = body.slice(0, colonIdx).trim();
    const rest = body.slice(colonIdx + 1).trim();
    const heading = normalizeGroupHeading(rawHeading);
    // כותרת קבוצה רק קצרה (עד 5 מילים) — משפט תיאור ארוך לא מסווג ככותרת
    if (
      heading &&
      rawHeading.split(/\s+/).length <= 5 &&
      !SECTION_LABEL_RE.test(rawHeading) &&
      looksLikeIngredientRemainder(rest, GROUP_HEADING_KNOWN_RE.test(heading))
    ) {
      return ['### ' + heading, cleanRecipeLinePrefix(rest)];
    }
    return null;
  }

  // בלי נקודתיים: "לציפוי 100 גרם שוקולד" / "For the frosting 100g butter"
  const noColon = body.match(
    /^(לציפוי|לקצפת|להגשה|לרוטב|לבצק|למילוי|למלית|לקרם|לקישוט|לבסיס|לתחתית|לגנאש|לסירופ|לזיגוג|for\s+the\s+(?:frosting|glaze|topping|filling|sauce|serving|dough|base|ganache|whipped\s+cream))\s+(.+)$/i
  );
  // בלי נקודתיים מפצלים רק אם ההמשך באמת מתחיל כמצרך (כמות/יחידה/מצרך בלי כמות),
  // כדי שכותרת רב־מילית כמו "לבצק הארוך" לא תתפצל לכותרת "לבצק" ומצרך "הארוך".
  // וכשיש ### מפורש זו כותרת שלמה — לא מפצלים בכלל.
  if (!hadHashes && noColon && looksLikeIngredientRemainder(noColon[2], false)) {
    const heading = normalizeGroupHeading(noColon[1]);
    if (heading) return ['### ' + heading, cleanRecipeLinePrefix(noColon[2])];
  }
  return null;
}

/** מרחיב רשימת שורות: מפצל כותרת קבוצה+מצרך, מנרמל ### וזורק "אופן ההכנה: ###". */
export function expandGroupHeadingLines(lines: string[]): string[] {
  const out: string[] = [];
  for (const raw of lines) {
    const line = cleanRecipeLinePrefix(String(raw ?? ''));
    if (!line) continue;
    const split = splitGroupHeadingIngredientLine(line);
    if (split) {
      out.push(...split);
      continue;
    }
    if (/^#{1,6}\s*/.test(line) || /^(?:אופן\s+ההכנה|אופן\s+הכנה|instructions?|directions?|steps?|method)\s*:/i.test(line)) {
      const heading = normalizeGroupHeading(line);
      if (heading === '') continue;
      if (heading) {
        out.push('### ' + heading);
        continue;
      }
    }
    out.push(line);
  }
  return out;
}

function promoteLargeMetricUnits(
  amount: number,
  unit: string | null,
  measureSystem: MeasureSystem
): { amount: number; unit: string | null } {
  if (!unit || measureSystem !== 'metric' || !Number.isFinite(amount)) {
    return { amount, unit };
  }
  const u = unit.toLowerCase();
  if ((u === 'גרם' || u === 'גרמים' || u === "ג'") && amount >= 1000) {
    return { amount: amount / 1000, unit: 'ק"ג' };
  }
  if ((u === 'g' || u === 'gram' || u === 'grams') && amount >= 1000) {
    return { amount: amount / 1000, unit: 'kg' };
  }
  if ((u === 'מ"ל' || u === 'מל') && amount >= 1000) {
    return { amount: amount / 1000, unit: 'ליטר' };
  }
  if (u === 'ml' && amount >= 1000) {
    return { amount: amount / 1000, unit: 'liter' };
  }
  return { amount, unit };
}

function formatPluralUnit(amount: number, unit: string | null): string | null {
  if (!unit) return null;
  // קמצוץ נשאר קמצוץ בכל כמות (לא "קמצוצים")
  if (unit === 'קמצוץ' || unit === 'קמצוצים') return 'קמצוץ';
  // עד 1 (כולל ½ כוס) יחיד, מעל 1 ריבוי (1½ כוסות, 2 כפות)
  const plural = amount > 1.001;
  if (unit === 'כוס' || unit === 'כוסות') return plural ? 'כוסות' : 'כוס';
  if (unit === 'כף' || unit === 'כפות') return plural ? 'כפות' : 'כף';
  if (unit === 'כפית' || unit === 'כפיות') return plural ? 'כפיות' : 'כפית';
  if (unit === 'חבילה' || unit === 'חבילות') return plural ? 'חבילות' : 'חבילה';
  if (unit === 'קופסה' || unit === 'קופסאות') return plural ? 'קופסאות' : 'קופסה';
  if (unit === 'פחית' || unit === 'פחיות') return plural ? 'פחיות' : 'פחית';
  if (unit === 'גביע' || unit === 'גביעים') return plural ? 'גביעים' : 'גביע';
  if (unit === 'מיכל' || unit === 'מיכלים') return plural ? 'מיכלים' : 'מיכל';
  return unit;
}

function buildIndivisibleRoundingHint(scaledAmount: number, ingredientName: string): string | null {
  if (!Number.isFinite(scaledAmount) || scaledAmount <= 0) return null;
  if (Number.isInteger(Number(scaledAmount.toFixed(2)))) return null;
  const lower = ingredientName.toLowerCase();
  if (/(?:ביצה|ביצים|חלמון|חלמונים|חלבון|חלבונים|\begg\b|\beggs\b)/i.test(lower)) {
    const whole = Math.floor(scaledAmount);
    const frac = scaledAmount - whole;
    if (Math.abs(frac - 0.5) < 0.12) {
      return whole > 0
        ? `טיפ מעשי: השתמש ב-${whole} ביצים שלמות + חצי ביצה טרופה`
        : 'טיפ מעשי: לטרוף ביצה שלמה ולהשתמש בחצי ממנה';
    }
    return `טיפ מעשי: כ-${formatCleanNumber(scaledAmount)} ביצים (לטרוף ביצה למדידה מדויקת)`;
  }
  return null;
}

function formatUsMeasurement(
  scaledAmount: number,
  currentUnit: string | null,
  gramsEquivalent: number | null,
  ingredientName: string
): { text: string; extraHint: string } {
  if (!currentUnit) {
    return { text: formatCleanNumber(scaledAmount) + ' ' + ingredientName, extraHint: '' };
  }

  const u = currentUnit.toLowerCase();

  if (u === 'כוס' || u === 'כוסות' || u === 'cup' || u === 'cups') {
    const unitWord = Math.abs(scaledAmount - 1) < 0.05 ? 'cup' : 'cups';
    const gHint = gramsEquivalent !== null ? ' (~' + formatNumberWithSeparators(gramsEquivalent, 0) + 'g)' : '';
    return {
      text: formatCleanNumber(scaledAmount) + ' ' + unitWord + ' ' + ingredientName + gHint,
      extraHint: '',
    };
  }

  if (u === 'כף' || u === 'כפות' || u === 'tbsp' || u === 'tablespoon' || u === 'tablespoons') {
    const mlVal = scaledAmount * 15;
    const ozVal = mlVal / 29.5735;
    return {
      text: formatCleanNumber(scaledAmount) + ' tbsp ' + ingredientName,
      extraHint: ' (~' + Math.round(mlVal) + 'ml / ' + ozVal.toFixed(1) + 'oz)',
    };
  }

  if (u === 'כפית' || u === 'כפיות' || u === 'tsp' || u === 'teaspoon' || u === 'teaspoons') {
    const mlVal = scaledAmount * 5;
    return {
      text: formatCleanNumber(scaledAmount) + ' tsp ' + ingredientName,
      extraHint: ' (~' + Math.round(mlVal) + 'ml)',
    };
  }

  if (u === 'מ"ל' || u === 'מל' || u === 'ml') {
    const ozVal = scaledAmount / 29.5735;
    return {
      text: ozVal.toFixed(1) + ' oz ' + ingredientName,
      extraHint: ' (' + formatNumberWithSeparators(Math.round(scaledAmount), 0) + 'ml)',
    };
  }

  if (u === 'ליטר' || u === 'ליטרים' || u === 'l' || u === 'liter' || u === 'liters' || u === 'litre' || u === 'litres') {
    const ozVal = (scaledAmount * 1000) / 29.5735;
    return {
      text: ozVal.toFixed(1) + ' fl oz ' + ingredientName,
      extraHint: ' (' + formatNumberWithSeparators(Math.round(scaledAmount * 1000), 0) + 'ml)',
    };
  }

  if (u === 'גרם' || u === 'גרמים' || u === "ג'" || u === 'g' || u === 'gram' || u === 'grams') {
    const ozVal = scaledAmount / 28.3495;
    return {
      text: ozVal.toFixed(1) + ' oz ' + ingredientName,
      extraHint: ' (' + formatNumberWithSeparators(Math.round(scaledAmount), 0) + 'g)',
    };
  }

  if (u === 'ק"ג' || u === 'קג' || u === 'קילו' || u === 'קילוגרם' || u === 'kg' || u === 'kilogram' || u === 'kilograms') {
    const ozVal = (scaledAmount * 1000) / 28.3495;
    return {
      text: ozVal.toFixed(1) + ' oz ' + ingredientName,
      extraHint: ' (' + formatNumberWithSeparators(Math.round(scaledAmount * 1000), 0) + 'g)',
    };
  }

  return {
    text: formatCleanNumber(scaledAmount) + ' ' + currentUnit + ' ' + ingredientName,
    extraHint: '',
  };
}

export function normalizeMultiplicationInIngredientLine(line: string): string {
  // הסרת תבליטים בלבד — לעולם לא מוחקים סימן מינוס שלפני ספרה (כמו -5)
  const s = cleanRecipeLinePrefix(line);
  if (!s) return s;

  if (/^(?:תבנית\s*)?\d{2}\s*[*xX×]\s*\d{2}(?:\s*ס"מ)?$/i.test(s)) {
    return s;
  }

  const numToken = '(?:\\d+\\s+\\d+\\/\\d+|\\d+\\/\\d+|\\d+(?:[.,]\\d+)?|[½⅓⅔¼¾⅛])';

  const twoNumsRe = new RegExp('^(' + numToken + ')\\s*[*xX×]\\s*(' + numToken + ')\\s*(.+)$');
  const twoNumsMatch = s.match(twoNumsRe);
  if (twoNumsMatch) {
    const a = parseFractionNumber(twoNumsMatch[1]);
    const b = parseFractionNumber(twoNumsMatch[2]);
    if (a !== null && b !== null && a > 0 && b > 0) {
      return formatCleanNumber(a * b) + ' ' + twoNumsMatch[3].trim();
    }
  }

  const leadingMultRe = new RegExp('^(' + numToken + ')\\s*[*xX×]\\s*(.+)$');
  const leadingMultMatch = s.match(leadingMultRe);
  if (leadingMultMatch) {
    return leadingMultMatch[1].trim() + ' ' + leadingMultMatch[2].trim();
  }

  const trailingMultRe = new RegExp('^(.+?)\\s*[*xX×]\\s*(' + numToken + ')$');
  const trailingMultMatch = s.match(trailingMultRe);
  if (trailingMultMatch) {
    return trailingMultMatch[2].trim() + ' ' + trailingMultMatch[1].trim();
  }

  return s;
}

function scaleEmbeddedParentheticalWeights(text: string, factor: number): string {
  if (!Number.isFinite(factor) || Math.abs(factor - 1) < 0.001) return text;
  const unitPattern = "(?:גרם|גרמים|ג'|ק\"ג|קילו|מ\"ל|מל|g|grams?|kg|ml|l|liters?)";
  return text.replace(/\(([^)]*)\)/g, (full, inner: string) => {
    if (!new RegExp(unitPattern, 'i').test(inner)) return full;
    const scaledInner = inner.replace(
      /(\d+(?:[.,]\d+)?)(\s*(?:גרם|גרמים|ג'|ק"ג|קילו|מ"ל|מל|g|grams?|kg|ml|l|liters?))?(?=\s|[,;)+]|$)/gi,
      (numFull: string, numStr: string, unitSuffix?: string) => {
        const parsed = parseFloat(numStr.replace(',', '.'));
        if (!Number.isFinite(parsed) || parsed <= 0) return numFull;
        return formatCleanNumber(parsed * factor) + (unitSuffix || '');
      }
    );
    return '(' + scaledInner + ')';
  });
}

/**
 * מכפיל גם כמות שנייה באותה שורת מצרך, מחוץ לסוגריים:
 * "2 כוסות קמח ו-3 כפות דבש" x2 -> הכמות השנייה הופכת ל-6 כפות.
 * לא נוגע בזמנים/טמפרטורות (רק יחידות מצרך) ולא בסוגריים (מטופלים בנפרד).
 */
function scaleEmbeddedQuantities(text: string, factor: number): string {
  if (!Number.isFinite(factor) || Math.abs(factor - 1) < 0.001) return text;
  const numToken =
    '(?:\\d+\\s+\\d+/\\d+|\\d+/\\d+|\\d+(?:[.,]\\d+)?\\s+(?:וחצי|and\\s+a\\s+half)|\\d+\\s*[½⅓⅔¼¾⅛]|\\d+(?:[.,]\\d+)?|[½⅓⅔¼¾⅛]|חצי|רבע|שליש)';
  const unitToken =
    '(?:כוסות|כוס|כפות|כף|כפיות|כפית|גרם|גרמים|קילו|ק"ג|מ"ל|מל|ליטר|חבילות|חבילה|קופסאות|קופסה|פחיות|פחית|קמצוץ|קורט|cups?|tbsp|tablespoons?|tsp|teaspoons?|grams?|kg|ml|liters?)';
  const re = new RegExp(
    '(?<![\\d.,/])(' + numToken + ')\\s*(' + unitToken + ')(?=$|\\s|[^a-zA-Zא-ת])',
    'gi'
  );
  const scaleSegment = (segment: string): string =>
    segment
      .replace(re, (full: string, numStr: string, unitStr: string) => {
      const parsed = parseFractionNumberDetailed(numStr.trim());
      if (parsed.value === null || parsed.invalidReason || parsed.value <= 0) return full;
      const scaled = parsed.value * factor;
      const pluralUnit = formatPluralUnit(scaled, unitStr.toLowerCase()) || unitStr;
        return formatCleanNumber(scaled) + ' ' + pluralUnit;
      })
      // "וחצי כוס" שהוכפלה לא תהפוך ל"ו1 כוס" אלא ל"ו-1 כוס"
      .replace(/(^|[\s,])ו(?=\d)/g, '$1ו-');
  // רק מחוץ לסוגריים
  return text
    .split(/(\([^)]*\))/g)
    .map((seg) => (seg.startsWith('(') ? seg : scaleSegment(seg)))
    .join('');
}

export function parseAndScaleLine(
  line: string,
  scaleFactor: number,
  dietMode: DietMode,
  convertToGrams: boolean,
  measureSystem: MeasureSystem = 'metric'
): ParsedIngredient {
  const safeScale = Number.isFinite(scaleFactor) && scaleFactor > 0 ? scaleFactor : 1;
  const optionalRegex = /\s*\(?\s*לא\s+חובה\s*\)?\s*/gi;
  const isOptional = optionalRegex.test(line);
  const lineWithoutOptional = line.replace(optionalRegex, ' ').replace(/\s+/g, ' ').trim();
  // "לציפוי: 100 גרם שוקולד" — הכותרת מופרדת בייבוא; כאן מחשבים את המצרך עצמו
  const groupSplit = splitGroupHeadingIngredientLine(lineWithoutOptional);
  const trimmed = normalizeMultiplicationInIngredientLine(groupSplit ? groupSplit[1] : lineWithoutOptional);

  if (!trimmed) {
    return {
      originalLine: line,
      amount: null,
      unit: null,
      ingredientName: '',
      scaledAmount: null,
      gramsEquivalent: null,
      substitutionNote: null,
      displayText: '',
    };
  }

  const allUnits = [
    ...Object.keys(VOLUME_TO_ML),
    ...Object.keys(WEIGHT_TO_GRAMS),
    'יחידות',
    "יח'",
    'חבילה',
    'חבילות',
    'שיני',
    'עלים',
    'קופסה',
    'קופסאות',
    'צרור',
    'קורט',
    'קמצוץ',
    'קמצוצים',
    'גביע',
    'גביעים',
    'מיכל',
    'מיכלים',
    'פחית',
    'פחיות',
    'pinch',
    'clove',
    'cloves',
    'can',
    'cans',
    'package',
    'packages',
    'slice',
    'slices',
  ];
  const sortedUnits = [...allUnits].sort((a, b) => b.length - a.length);
  const unitsPattern = sortedUnits.map((u) => u.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');

  const singleNumToken =
    '(?:-?\\d+(?:[.,]\\d+)?\\s+(?:וחצי|and\\s+a\\s+half)|(?:אחד|אחת|שניים|שתיים|שלושה|שלוש|ארבעה|ארבע|חמישה|חמש|שישה|שש|שבעה|שבע|שמונה|תשעה|תשע|עשרה|עשר)\\s+וחצי|(?:one|two|three|four|five|six|seven|eight|nine|ten)\\s+and\\s+a\\s+half|אחד וחצי|אחת וחצי|שניים וחצי|שתיים וחצי|שלושת רבעי|שלושה רבעים|שני שלישים|שני שליש|חצי|רבע|שליש|אחד|אחת|שניים|שתיים|שני|שתי|שלושה|שלוש|ארבעה|ארבע|חמישה|חמש|שישה|שש|שבעה|שבע|שמונה|תשעה|תשע|עשרה|עשר|half|quarter|third|one|two|three|four|five|six|seven|eight|nine|ten|-?\\d+\\s*[½⅓⅔¼¾⅛]|-?\\d+\\s+\\d+\\/\\d+|-?\\d+\\/\\d+|-?\\d+(?:[.,]\\d+)?|[½⅓⅔¼¾⅛])';

  // 1. בדיקת טווח כמויות: למשל "2-3 ביצים" או "2-3 apples" או "100-150g flour"
  const rangeRegex = new RegExp(
    '^(' +
      singleNumToken +
      ')\\s*[-–—]\\s*(' +
      singleNumToken +
      ')\\s*(?:(' +
      unitsPattern +
      ')(?=$|\\s|[^a-zA-Zא-ת]))?(?:\\s+של)?\\s*(.+)$',
    'i'
  );
  const rangeMatch = trimmed.match(rangeRegex);
  if (rangeMatch && rangeMatch[4]?.trim()) {
    const minParsed = parseFractionNumberDetailed(rangeMatch[1]);
    const maxParsed = parseFractionNumberDetailed(rangeMatch[2]);
    const rawUnit = rangeMatch[3] ? rangeMatch[3].toLowerCase() : null;
    const ingName = scaleEmbeddedQuantities(
      scaleEmbeddedParentheticalWeights(rangeMatch[4].trim(), safeScale),
      safeScale
    );

    if (minParsed.invalidReason || maxParsed.invalidReason || minParsed.value === null || maxParsed.value === null) {
      const reason = minParsed.invalidReason || maxParsed.invalidReason || 'טווח כמויות לא תקין';
      return {
        originalLine: line,
        amount: minParsed.value,
        rangeMaxAmount: maxParsed.value,
        unit: rawUnit,
        ingredientName: ingName,
        scaledAmount: null,
        gramsEquivalent: null,
        substitutionNote: null,
        warningNote: reason,
        isInvalidValue: true,
        isOptional,
        displayText: trimmed + ' ⚠️ (' + reason + ')',
      };
    }

    const scaledMin = minParsed.value * safeScale;
    const scaledMax = maxParsed.value * safeScale;
    let rangeGrams: number | null = null;
    if (rawUnit && WEIGHT_TO_GRAMS[rawUnit]) {
      rangeGrams = Math.round(scaledMax * WEIGHT_TO_GRAMS[rawUnit]);
    } else if (rawUnit && VOLUME_TO_ML[rawUnit]) {
      const densityMatch = INGREDIENT_CUP_WEIGHTS.find((item) =>
        item.keywords.some((kw) => ingName.toLowerCase().includes(kw))
      );
      if (densityMatch) {
        rangeGrams = Math.round(((scaledMax * VOLUME_TO_ML[rawUnit]) / 240) * densityMatch.gramsPerCup);
      }
    }
    const formattedRange = formatCleanNumber(scaledMin) + '-' + formatCleanNumber(scaledMax);
    const rangeUnit = formatPluralUnit(scaledMax, rawUnit);
    const unitStr = rangeUnit ? ' ' + rangeUnit : '';
    const roundingHint = buildIndivisibleRoundingHint(scaledMax, ingName);

    return {
      originalLine: line,
      amount: minParsed.value,
      rangeMaxAmount: maxParsed.value,
      unit: rawUnit,
      ingredientName: ingName,
      scaledAmount: scaledMin,
      scaledRangeMaxAmount: scaledMax,
      gramsEquivalent: rangeGrams,
      substitutionNote: null,
      roundingNote: roundingHint,
      isOptional,
      displayText: formattedRange + unitStr + ' ' + ingName,
    };
  }

  // 2. בדיקת כמות + יחידה (כולל יחידות אנגלית צמודות כמו 200g או מופרדות כמו 1 kg / 1/2 cup)
  const regex = new RegExp(
    '^(' +
      singleNumToken +
      ')\\s*(?:(' +
      unitsPattern +
      ')(?=$|\\s|[^a-zA-Zא-ת]))?(?:\\s+של)?\\s*(.+)$',
    'i'
  );

  const match = trimmed.match(regex);

  if (!match) {
    // 3. כמות משתמעת 1 כאשר השורה מתחילה ביחידת מידה ללא ספרה (למשל "כוס סוכר", "כפית אבקת אפייה")
    const implicitUnitRe = new RegExp(
      '^(' + unitsPattern + ')(?:\\s+של)?\\s+(.+)$',
      'i'
    );
    const implicitMatch = trimmed.match(implicitUnitRe);
    if (implicitMatch && implicitMatch[2]?.trim()) {
      return parseAndScaleLine(
        '1 ' + implicitMatch[1] + ' ' + implicitMatch[2].trim() + (isOptional ? ' (לא חובה)' : ''),
        safeScale,
        dietMode,
        convertToGrams,
        measureSystem
      );
    }

    let subNote: string | null = null;
    let display = trimmed;
    if (dietMode !== 'none') {
      for (const rule of SUBSTITUTION_RULES) {
        if (rule.modes.includes(dietMode) && rule.keywords.some((kw) => trimmed.toLowerCase().includes(kw))) {
          subNote = rule.note;
          display = rule.replacementName + ' (במקום: ' + trimmed + ')';
          break;
        }
      }
    }

    return {
      originalLine: line,
      amount: null,
      unit: null,
      ingredientName: trimmed,
      scaledAmount: null,
      gramsEquivalent: null,
      substitutionNote: subNote,
      isOptional,
      displayText: display,
    };
  }

  const rawAmount = match[1];
  const rawUnit = match[2] ? match[2].toLowerCase() : null;
  let ingredientName = scaleEmbeddedQuantities(
    scaleEmbeddedParentheticalWeights(match[3].trim(), safeScale),
    safeScale
  )
    .replace(/\(\s*~\s*[\d,]+(?:\.\d+)?\s*(?:גרם|g)\s*(?:,\s*הערכה)?\s*\)/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  const detailedAmount = parseFractionNumberDetailed(rawAmount);
  if (detailedAmount.invalidReason || detailedAmount.value === null || !Number.isFinite(detailedAmount.value)) {
    const warnMsg = detailedAmount.invalidReason || 'ערך מספרי לא תקין';
    const unitStr = rawUnit ? ' ' + rawUnit : '';
    return {
      originalLine: line,
      amount: detailedAmount.value,
      unit: rawUnit,
      ingredientName,
      scaledAmount: null,
      gramsEquivalent: null,
      substitutionNote: null,
      warningNote: warnMsg,
      isInvalidValue: true,
      isOptional,
      displayText: rawAmount + unitStr + ' ' + ingredientName + ' ⚠️ (' + warnMsg + ')',
    };
  }

  const parsedAmount = detailedAmount.value;
  let scaledAmount: number | null = parsedAmount * safeScale;
  if (!Number.isFinite(scaledAmount)) {
    return {
      originalLine: line,
      amount: parsedAmount,
      unit: rawUnit,
      ingredientName,
      scaledAmount: null,
      gramsEquivalent: null,
      substitutionNote: null,
      warningNote: 'תוצאת החישוב חורגת מהטווח המותר',
      isInvalidValue: true,
      isOptional,
      displayText: trimmed + ' ⚠️ (ערך חריג)',
    };
  }

  let currentUnit = rawUnit;
  let substitutionNote: string | null = null;

  if (dietMode !== 'none' && scaledAmount !== null) {
    for (const rule of SUBSTITUTION_RULES) {
      if (
        rule.modes.includes(dietMode) &&
        rule.keywords.some((kw) => ingredientName.toLowerCase().includes(kw))
      ) {
        scaledAmount = scaledAmount * rule.ratioMultiplier;
        ingredientName = rule.replacementName;
        if (rule.customUnit) {
          currentUnit = rule.customUnit;
        }
        substitutionNote = rule.note;
        break;
      }
    }
  }

  let gramsEquivalent: number | null = null;
  if (scaledAmount !== null && currentUnit) {
    if (WEIGHT_TO_GRAMS[currentUnit]) {
      gramsEquivalent = Math.round(scaledAmount * WEIGHT_TO_GRAMS[currentUnit]);
    } else if (VOLUME_TO_ML[currentUnit]) {
      const totalMl = scaledAmount * VOLUME_TO_ML[currentUnit];
      const densityMatch = INGREDIENT_CUP_WEIGHTS.find((item) =>
        item.keywords.some((kw) => ingredientName.toLowerCase().includes(kw))
      );
      if (densityMatch) {
        gramsEquivalent = Math.round((totalMl / 240) * densityMatch.gramsPerCup);
      }
    }
  }

  const roundingNote = scaledAmount !== null ? buildIndivisibleRoundingHint(scaledAmount, ingredientName) : null;
  let isApproximateGrams = false;
  let displayText = '';

  if (scaledAmount !== null) {
    if (measureSystem === 'us') {
      const usRes = formatUsMeasurement(scaledAmount, currentUnit, gramsEquivalent, ingredientName);
      displayText = usRes.text + usRes.extraHint;
      isApproximateGrams = Boolean(gramsEquivalent !== null);
    } else if (convertToGrams && gramsEquivalent !== null && currentUnit && VOLUME_TO_ML[currentUnit]) {
      const promotedGrams = promoteLargeMetricUnits(gramsEquivalent, 'גרם', 'metric');
      displayText =
        '~' + formatCleanNumber(promotedGrams.amount) + ' ' + promotedGrams.unit + ' ' + ingredientName + ' (הערכה)';
      isApproximateGrams = true;
    } else {
      const promoted = promoteLargeMetricUnits(scaledAmount, currentUnit, measureSystem);
      const pluralizedUnit = formatPluralUnit(promoted.amount, promoted.unit);
      const formattedNum = formatCleanNumber(promoted.amount);
      const unitStr = pluralizedUnit ? ' ' + pluralizedUnit : '';
      const gramsHint =
        gramsEquivalent !== null && currentUnit && VOLUME_TO_ML[currentUnit]
          ? ' (~' + formatNumberWithSeparators(gramsEquivalent, 0) + ' גרם, הערכה)'
          : '';
      if (gramsHint) isApproximateGrams = true;
      displayText = formattedNum + unitStr + ' ' + ingredientName + gramsHint;
    }
  } else {
    displayText = trimmed;
  }

  return {
    originalLine: line,
    amount: parsedAmount,
    unit: currentUnit,
    ingredientName,
    scaledAmount,
    gramsEquivalent,
    substitutionNote,
    roundingNote,
    isOptional,
    isApproximateGrams,
    displayText,
  };
}

export function extractTimersFromStep(stepText: string, stepIndex: number): DetectedTimer[] {
  const results: DetectedTimer[] = [];
  const timeRegex =
    /(?:כ-|בערך\s+)?(\d+(?:[.,]\d+)?(?:\s*-\s*\d+(?:[.,]\d+)?)?|[½¼¾])\s*(שעות|שעה|דקות|דקה|שניות|שנייה|hours?|hour|minutes?|mins?|min|seconds?|secs?|sec)(?=\s|[.,!?;:]|$)/gi;

  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = timeRegex.exec(stepText)) !== null) {
    const rawNumPart = match[1].trim();
    const rawUnit = match[2].toLowerCase();

    const rangeParts = rawNumPart.split('-').map((p) => p.trim());
    const chosenNumStr = rangeParts[rangeParts.length - 1];
    const parsedVal = parseFractionNumber(chosenNumStr);

    if (!parsedVal || parsedVal <= 0) continue;

    let multiplier = 60;
    let unitLabel = 'דקות';

    if (rawUnit.startsWith('שע') || rawUnit.startsWith('hour')) {
      multiplier = 3600;
      unitLabel = parsedVal === 1 ? 'שעה' : 'שעות';
    } else if (rawUnit.startsWith('שנ') || rawUnit.startsWith('sec')) {
      multiplier = 1;
      unitLabel = parsedVal === 1 ? 'שנייה' : 'שניות';
    } else {
      multiplier = 60;
      unitLabel = parsedVal === 1 ? 'דקה' : 'דקות';
    }

    const totalSeconds = Math.max(1, Math.round(parsedVal * multiplier));
    const displayVal = formatCleanNumber(parsedVal);

    results.push({
      id: 'step-' + stepIndex + '-timer-' + idx,
      seconds: totalSeconds,
      label: displayVal + ' ' + unitLabel,
    });
    idx += 1;
  }

  return results;
}

export function formatStepTemperatures(stepText: string, unit: TempUnit): string {
  const cRegex = /(\d{2,3})(?:\s*(?:°\s*C|℃|מעלות(?:\s*צלזיוס)?))(?=[\s.,!?;:)]|$)/gi;
  const fRegex = /(\d{2,3})\s*(?:°\s*F|℉)(?=[\s.,!?;:)]|$)/gi;

  let result = stepText.replace(cRegex, (fullMatch, numStr) => {
    const cVal = Number(numStr);
    if (isNaN(cVal)) return fullMatch;
    if (unit === 'C') {
      return cVal + '°C';
    }
    const fVal = Math.round((cVal * 9) / 5 + 32);
    return fVal + '°F';
  });

  result = result.replace(fRegex, (fullMatch, numStr) => {
    const fVal = Number(numStr);
    if (isNaN(fVal)) return fullMatch;
    if (unit === 'F') {
      return fVal + '°F';
    }
    const cVal = Math.round(((fVal - 32) * 5) / 9);
    return cVal + '°C';
  });

  return result;
}

export function getAirFryerHint(stepText: string, detectedTimers: DetectedTimer[]): AirFryerHint | null {
  const bakeOrRoastRegex = /(אופים|לאפות|אפייה|צולים|לצלות|צלייה|תנור|bake|roast|oven)/i;
  if (!bakeOrRoastRegex.test(stepText)) return null;

  let baseCelsius: number | null = null;
  const cMatch = stepText.match(/(\d{2,3})(?:\s*(?:°\s*C|℃|מעלות(?:\s*צלזיוס)?))(?=[\s.,!?;:)]|$)/i);
  const fMatch = stepText.match(/(\d{2,3})\s*(?:°\s*F|℉)(?=[\s.,!?;:)]|$)/i);

  if (cMatch) {
    baseCelsius = Number(cMatch[1]);
  } else if (fMatch) {
    baseCelsius = Math.round(((Number(fMatch[1]) - 32) * 5) / 9);
  }

  const airTempC = baseCelsius !== null ? Math.max(120, baseCelsius - 20) : 165;
  const airTempF = Math.round((airTempC * 9) / 5 + 32);
  const tempText = airTempC + '°C / ' + airTempF + '°F';

  let timeText = 'קצר בכ-20% מזמן התנור';
  if (detectedTimers.length > 0) {
    const mainSec = detectedTimers[0].seconds;
    const adjustedMin = Math.max(1, Math.round((mainSec * 0.8) / 60));
    timeText = 'כ-' + adjustedMin + ' דק׳ (במקום ' + formatCleanNumber(mainSec / 60) + ' דק׳)';
  }

  return {
    tempText,
    timeText,
    summary: 'אייר-פריי משוער: ' + tempText + ' • ' + timeText,
  };
}

export function formatSecondsClock(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;

  const pad = (n: number) => n.toString().padStart(2, '0');
  if (hrs > 0) {
    return hrs + ':' + pad(mins) + ':' + pad(secs);
  }
  return pad(mins) + ':' + pad(secs);
}

export function cleanDetectedRecipeTitle(rawTitle: string): string {
  let t = rawTitle
    .replace(/[\u{1F000}-\u{1FAFF}\u2600-\u27BF\uFE0F]/gu, ' ')
    .replace(/\s*[|\-–—•]\s*[^|\-–—•]{2,40}$/, '')
    .replace(/^(?:איך\s+מכינים|מתכון\s+ל|מתכון\s+של|המתכון\s+ל)\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[!?.]+$/g, '')
    .trim();

  if (t.length > 65) {
    t = t.slice(0, 65).trim();
  }
  return t;
}

export function extractRecipeTitleFromText(rawText: string): string {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.replace(/^(?:[#•*▪▫]+|\d+[.)](?!\d))\s*/, '').trim())
    .filter((l) => l.length >= 3);

  const ignoreHeaders =
    /^(?:ה?מצרכים|ה?מרכיבים|רכיבים|חומרים|אופן ההכנה|אופן הכנה|הכנה|שלבי ההכנה|שלבי הכנה|הוראות הכנה|הוראות|ingredients?|instructions?|directions?|steps?)\s*:?$/i;
  const actionStart =
    /^(?:מחממים|מערבבים|מוסיפים|אופים|מבשלים|מטגנים|מקציפים|חותכים|קוצצים|טורפים|לשים|מניחים|יוצקים|preheat|mix|stir|add|bake|boil|fry|whisk|chop)(?=\s|[.,!?;:]|$)/i;

  for (const line of lines.slice(0, 5)) {
    if (ignoreHeaders.test(line)) break;
    if (/\d/.test(line) && /(?:כוס|כף|כפית|גרם|ק"ג|מ"ל|ביצים|דקות|מעלות|\bg\b|\bkg\b|\bml\b|\bcup|\btbsp|\btsp|\bminutes?\b|\bdegrees?\b)/i.test(line)) {
      continue;
    }
    if (actionStart.test(line)) continue;
    if (line.length >= 3 && line.length <= 65 && !line.endsWith('.')) {
      const cleaned = cleanDetectedRecipeTitle(line);
      if (cleaned.length >= 3) return cleaned;
    }
  }

  return '';
}

export function stripTimerUiArtifacts(text: string): string {
  const cleaned = text
    .replace(
      /(?:⏱️?\s*)?(?:הפעל|השהה|אפס|סגור)\s*טיימר(?:\s*\([^)]*\))?(?:\s*\|?\s*טיימר\s*פועל\s*:?\s*(?:\d{1,2}:\d{2}|\d{2})?)?/gi,
      ' '
    )
    .replace(/טיימר\s*פועל\s*:?\s*(?:\d{1,2}:\d{2}|\d{2})?/gi, ' ')
    .replace(/תזכורת\s*:\s*\d+\s*דק['׳’]?\s*לפני/gi, ' ')
    .replace(/^(?:###\s*)?(?:טיימר\s*)?פועל\s*:?\s*(?:\d{1,2}:\d{2}|\d{2})?$/gi, '')
    .replace(/^(?:\d{1,2}:\d{2}|00)\s+(?=[א-ת])/g, '')
    .replace(/\s+(?:\d{1,2}:\d{2}|00)\s*$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (/^(?:###\s*)?(?:פועל|טיימר|הפעל|00)$/i.test(cleaned)) {
    return '';
  }
  return cleaned;
}

export function splitStepHeadingAndBody(line: string): { heading: string | null; body: string } {
  const trimmed = cleanRecipeLinePrefix(stripTimerUiArtifacts(line));
  if (!trimmed) return { heading: null, body: '' };

  // "אופן ההכנה: ###" מיותר; "אופן ההכנה: ### Base" -> כותרת נקייה Base
  if (/^(?:אופן\s+ההכנה|אופן\s+הכנה|שלבי\s+ההכנה|הוראות\s+ההכנה|instructions?|directions?|steps?|method)\s*:\s*(?:#{1,6}\s*)?[^:]*$/i.test(trimmed) &&
      /#{1,6}/.test(trimmed)) {
    const heading = normalizeGroupHeading(trimmed);
    return heading ? { heading, body: '' } : { heading: null, body: '' };
  }

  if (/^#{1,6}\s*/.test(trimmed)) {
    const heading = normalizeGroupHeading(trimmed);
    if (heading === '') return { heading: null, body: '' };
    if (heading) return { heading, body: '' };
    // ### לפני משפט ארוך: לא כותרת, שומרים את הטקסט בלי הסמן
    return { heading: null, body: trimmed.replace(/^#{1,6}\s*/, '').trim() };
  }

  const hasParenNumberPrefix = /^\(\d+\)\s*/.test(trimmed);
  const withoutStepNum = trimmed
    .replace(/^\(\d+\)\s*/, '')
    .replace(/^\d+[.)](?!\d)\s*/, '')
    .trim();

  if (
    withoutStepNum.endsWith(':') &&
    withoutStepNum.length >= 3 &&
    withoutStepNum.length <= 42 &&
    withoutStepNum.split(/\s+/).length <= 6 &&
    !/\d+\s*(?:דקות|מעלות|כוס|כף|גרם|minutes?|degrees?|cups?|grams?)/i.test(withoutStepNum)
  ) {
    const cleanH = withoutStepNum.slice(0, -1).trim();
    if (!/^(?:אופן ההכנה|שלבי הכנה|הוראות הכנה|מצרכים|מרכיבים|ingredients?|instructions?|steps?)$/i.test(cleanH)) {
      return { heading: cleanH, body: '' };
    }
  }

  const hasActiveCookingAction =
    /(?:מחממים|מערבבים|מוסיפים|אופים|מבשלים|מטגנים|מקציפים|חותכים|קוצצים|מקררים|מכניסים|יוצקים|לשים|מרדדים|מתבלים|מגישים|טורפים|מקפלים|משמנים|מניחים|מורחים|מסדרים|ממיסים|מעבירים|מרתיחים|מכסים|מסננים|שוטפים|יוצרים|מרפדים|מרססים|מברישים|הופכים|preheat|mix|stir|add|bake|boil|fry|whisk|chop|slice|cool|pour|knead|simmer)/i.test(
      withoutStepNum
    );
  const startsWithAmount =
    /^(?:-?\d+|[½⅓⅔¼¾⅛]|חצי|רבע|שליש|שני|שתי)\s*(?:כוס|כוסות|כף|כפות|כפית|כפיות|גרם|קילו|מ"ל|יחידות|ביצים|תפוחי|\bg\b|\bkg\b|\bml\b|\bcup|\btbsp|\btsp)/i.test(
      withoutStepNum
    );
  const looksLikeSubRecipeTitle =
    /^(?:מתכון\s+(?:ל|ראשון|שני|שלישי|\d+)|גרסה\s+|אפשרות\s+|חלק\s+|שיטה\s+|לביבות\s+|קציצות\s+|עוגת\s+|עוגיות\s+|מאפינס\s+|פנקייק|רוטב\s+|מילוי\s+|ציפוי\s+|בצק\s+|להגשה(?:\s|:|$)|לציפוי(?:\s|:|$)|למילוי(?:\s|:|$)|for\s+the\s+)/i.test(
      withoutStepNum
    ) ||
    (!withoutStepNum.endsWith('.') &&
      withoutStepNum.length >= 10 &&
      withoutStepNum.length <= 45 &&
      withoutStepNum.split(/\s+/).length <= 6 &&
      /(?:טבעוני|ללא\s+גלוטן|ללא\s+סוכר|אפוי|מטוגנ|קלאסי|גרסת|בגרסה)/i.test(withoutStepNum));

  if (
    !hasActiveCookingAction &&
    !startsWithAmount &&
    withoutStepNum.length >= 5 &&
    withoutStepNum.length <= 48 &&
    withoutStepNum.split(/\s+/).length <= 7 &&
    (hasParenNumberPrefix || looksLikeSubRecipeTitle)
  ) {
    return { heading: withoutStepNum, body: '' };
  }

  const colonIdx = withoutStepNum.indexOf(':');
  if (colonIdx >= 3 && colonIdx <= 34) {
    const candidateHeading = withoutStepNum.slice(0, colonIdx).trim();
    const restBody = withoutStepNum.slice(colonIdx + 1).trim();
    const isNotNoteOrStepLabel =
      !/^(?:הערה|טיפ|שימו לב|שים לב|שלב\s*\d+|אופן ההכנה|הוראות|note|tip|step\s*\d+)$/i.test(candidateHeading) &&
      !/\d+\s*(?:כוס|כף|כפית|גרם|דקות|מעלות)/.test(candidateHeading);

    if (isNotNoteOrStepLabel && candidateHeading.split(/\s+/).length <= 5 && restBody.length >= 8) {
      return { heading: candidateHeading, body: restBody };
    }
  }

  return { heading: null, body: withoutStepNum };
}

export function extractRecipeFromText(rawText: string): { ingredients: string[]; steps: string[] } {
  const lines = rawText
    .split(/\r?\n/)
    // לעולם לא למחוק מינוס שלפני ספרה (כגון -5 גרם סוכר)
    .map((l) => cleanRecipeLinePrefix(l))
    .filter((l) => l.length > 0);

  const ingredientHeaders =
    /^(?:ה?מצרכים(?:\s+(?:להכנת|ל|עבור)\s+.{1,50})?|ה?מרכיבים(?:\s+(?:להכנת|ל)\s+.{1,50})?|רכיבים|חומרים|מה\s+צריך|ingredients?(?:\s+for\s+.{1,50})?)\s*:?\s*$/i;
  const stepHeaders =
    /^(?:אופן ההכנה|אופן הכנה|הכנה|שלבי הכנה|הוראות הכנה|הוראות|איך\s+מכינים(?:\s+.{1,50})?|אופן\s+ההכנה\s+של\s+.{1,50}|instructions?|directions?|steps?|method|how\s+to\s+make(?:\s+.{1,50})?)\s*:?\s*\??\s*$/i;
  const fluffPatterns =
    /(השאירו תגובה|שתפו בתגובות|כנסו לתגובות|שתפו גם אותנו|אהבתם\? שתפו|מתלבטים אם המתכון|שמרו את הפוסט|שמרו למאוחר|לינק[^\n]{0,20}בביו|קישור[^\n]{0,20}בביו|הקישור בביו|תייגו|עקבו אחרי|בתיאבון|שמור מתכון|הדפס מתכון|לחצו כאן|save this post|link in bio|follow for more|tag a friend|subscribe|cookie|privacy|all rights reserved|^#[^\s]+(?:\s+#[^\s]+)*(?:\s+@\S+)?$)/i;

  let section: 'unknown' | 'ingredients' | 'steps' = 'unknown';
  let inIngredientGroup = false;
  const ingredients: string[] = [];
  const steps: string[] = [];

  const unitWords = [
    ...Object.keys(VOLUME_TO_ML),
    ...Object.keys(WEIGHT_TO_GRAMS),
    'יחידות',
    "יח'",
    'חבילה',
    'חבילות',
    'שיני',
    'עלים',
    'קופסה',
    'קופסאות',
    'צרור',
    'קורט',
    'חצי',
    'רבע',
    'שליש',
    'שני',
    'שתי',
    'קמצוץ',
    'קמצוצים',
    'אחד וחצי',
    'אחת וחצי',
    'אחד',
    'אחת',
    'שניים',
    'שתיים',
    'שלושה',
    'שלוש',
    'ארבעה',
    'ארבע',
    'half',
    'quarter',
    'one',
    'two',
    'three',
    'four',
    'pinch',
    'cloves?',
    'cans?',
    'packages?',
    'slices?',
  ];

  // תמיכה גם במספרים עשרוניים עם נקודה ופסיק (2.5, 2,5), שברים (1/0, 1/2), שליליים (-5) ויחידות אנגלית צמודות (200g)
  const startsWithAmountOrUnit = new RegExp(
    '^(?:-?\\d+\\s*[½⅓⅔¼¾⅛]|-?\\d+(?:[.,]\\d+)?(?:/\\d+)?(?:\\s*[-–—]\\s*-?\\d+(?:[.,]\\d+)?)?|[½⅓⅔¼¾⅛]|' +
      unitWords.join('|') +
      ')(?:\\s|$|/|[*xX×]|g\\b|kg\\b|ml\\b|l\\b)',
    'i'
  );

  const actionVerbRegex =
    /(?:^|\s)(?:מחממים|מערבבים|מוסיפים|אופים|מבשלים|מטגנים|מקציפים|חותכים|קוצצים|מקררים|מכניסים|יוצקים|לשים|מרדדים|מתבלים|מגישים|טורפים|מקפלים|משמנים|מניחים|מורחים|מסדרים|ממיסים|מעבירים|מרתיחים|מכסים|מסננים|שוטפים|יוצרים|מרפדים|מרססים|מברישים|הופכים|preheat|mix|stir|add|bake|boil|fry|whisk|chop|slice|cool|pour|knead|simmer|beat|fold|roast|cook|serve|heat)(?=\s|[.,!?;:]|$)/i;

  const timeOrTempInstructionRegex =
    /\b(?:\d+\s*(?:minutes?|mins?|min|hours?|hrs?|seconds?|secs?|degrees?|°\s*[CF]|מעלות|דקות|שעות)|at\s+\d{2,3}|for\s+\d+\s*(?:min|hour))\b/i;

  const isIngredientCandidate = (txt: string): boolean => {
    const clean = txt.replace(/^###\s+/, '').trim();
    if (!clean || clean.length > 95) return false;
    const withoutParens = clean.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
    if (timeOrTempInstructionRegex.test(withoutParens)) return false;
    if (actionVerbRegex.test(withoutParens)) return false;
    if (startsWithAmountOrUnit.test(withoutParens)) return true;
    if (isNoQuantityIngredientLine(withoutParens)) return true;
    if (/\b(?:to taste|לפי הטעם)\b/i.test(withoutParens) && withoutParens.split(/\s+/).length <= 5) {
      return true;
    }
    return false;
  };

  const pushStepWithHeadingCheck = (stepCandidate: string) => {
    const cleanedCandidate = cleanRecipeLinePrefix(stripTimerUiArtifacts(stepCandidate));
    if (!cleanedCandidate) return;
    const split = splitStepHeadingAndBody(cleanedCandidate);
    if (split.heading) {
      const cleanH = stripTimerUiArtifacts(split.heading);
      if (cleanH) steps.push('### ' + cleanH);
    }
    if (split.body) {
      const cleanB = cleanRecipeLinePrefix(stripTimerUiArtifacts(split.body));
      if (cleanB) steps.push(cleanB);
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const rawLine = stripTimerUiArtifacts(lines[i]);
    if (!rawLine || fluffPatterns.test(rawLine)) continue;
    // הקדמה/סיפור, מחבר, תאריך וכותרת מנות אינם מצרכים ואינם שלבים
    if (isAuthorOrMetaLine(rawLine) || isServingsMetaLine(rawLine)) continue;
    if (section !== 'steps' && isDescriptiveNonIngredientLine(rawLine)) continue;
    if (section === 'steps' && steps.length === 0 && isDescriptiveNonIngredientLine(rawLine)) continue;

    if (/^0?\d{1,2}$/.test(rawLine)) {
      section = 'steps';
      continue;
    }

    // כותרת קבוצה + מצרך באותה שורה ("לציפוי: 100 גרם שוקולד") -> כותרת + מצרך רגיל
    const groupSplit = splitGroupHeadingIngredientLine(rawLine);
    if (groupSplit) {
      section = 'ingredients';
      inIngredientGroup = true;
      ingredients.push(groupSplit[0], groupSplit[1]);
      continue;
    }

    // שורת "כלים: ..." אינה שלב ואינה מצרך (הכלים מחולצים ב-parser)
    if (/^(?:כלים|ציוד|כלים וציוד|equipment|tools)\s*[:\-]\s*.+$/i.test(rawLine)) {
      continue;
    }

    // שורת מנות/זמן בלבד אינה מצרך ואינה שלב (נשמרת בשדות מובנים ב-parser)
    if (/^(?:(?:מספר\s+)?מנות|סועדים|servings?|serves|yield)\s*:\s*.{1,60}$/i.test(rawLine) ||
        /^(?:כ-?\s*)?\d+(?:\s*[-–]\s*\d+)?\s+(?:מנות|סועדים|servings?)\s*$/i.test(rawLine) ||
        /^(?:זמן\s+(?:הכנה|אפייה|אפיה|בישול|כולל|כללי)|prep(?:aration)?\s+time|cook(?:ing)?\s+time|total\s+time)\s*:\s*.+$/i.test(rawLine)) {
      continue;
    }

    const inlineStepHeader = rawLine.match(
      /^(?:אופן ההכנה|אופן הכנה|שלבי הכנה|הוראות הכנה|instructions?|directions?|steps?|method)\s*:\s*(.+)$/i
    );
    if (inlineStepHeader) {
      section = 'steps';
      const restStep = inlineStepHeader[1].replace(/^\d+[.)](?!\d)\s*/, '').trim();
      if (restStep.length > 2) pushStepWithHeadingCheck(restStep);
      continue;
    }

    // קריטי: (?!\d) מונע מחיקת "2." מתוך "2.5 כפות"!
    const cleanNoNum = rawLine
      .replace(/^\(\d+\)\s*/, '')
      .replace(/^\d+[.)](?!\d)\s*/, '')
      .trim();
    if (!cleanNoNum) continue;

    if (ingredientHeaders.test(cleanNoNum)) {
      section = 'ingredients';
      continue;
    }
    if (stepHeaders.test(cleanNoNum)) {
      section = 'steps';
      inIngredientGroup = false;
      continue;
    }

    const nextLineClean =
      i + 1 < lines.length
        ? stripTimerUiArtifacts(lines[i + 1])
            .replace(/^\(\d+\)\s*/, '')
            .replace(/^\d+[.)](?!\d)\s*/, '')
            .trim()
        : '';
    const nextIsIngredient = nextLineClean ? isIngredientCandidate(nextLineClean) : false;

    const subHeaderCheck = splitStepHeadingAndBody(cleanNoNum);
    if (subHeaderCheck.heading && !subHeaderCheck.body) {
      const cleanH = stripTimerUiArtifacts(subHeaderCheck.heading);
      if (!cleanH) continue;
      // כותרות קבוצת מצרכים כמו "לציפוי:" / "להגשה:" / "למילוי:" יישמרו תמיד כקבוצת מצרכים כשיש אחריהן מצרכים
      const isIngredientGroupHeader = /^(?:לציפוי|להגשה|למילוי|למלית|לרוטב|לבצק|לקרם|לקישוט|לבסיס|לתחתית|לגנאש|לסירופ|לזיגוג|ציפוי|רוטב|בצק|מילוי|קרם|גנאש|בסיס|for\s+the\s+[a-z][a-z\s-]*|frosting|glaze|topping|filling|sauce|dough|base|ganache)(?:\s|:|$)/i.test(
        cleanH
      );
      const nextIsCookingStep =
        nextLineClean.length > 0 &&
        !nextIsIngredient &&
        (actionVerbRegex.test(nextLineClean) || timeOrTempInstructionRegex.test(nextLineClean));
      if (
        !nextIsCookingStep &&
        (nextIsIngredient || isIngredientGroupHeader || section === 'ingredients')
      ) {
        section = 'ingredients';
        inIngredientGroup = isIngredientGroupHeader;
        ingredients.push('### ' + cleanH);
      } else {
        section = 'steps';
        inIngredientGroup = false;
        steps.push('### ' + cleanH);
      }
      continue;
    }

    const coreNoParens = cleanNoNum.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
    const isNumberedStep =
      /^\d+[.)](?!\d)\s+/.test(rawLine) &&
      !isIngredientCandidate(cleanNoNum) &&
      (actionVerbRegex.test(coreNoParens) || timeOrTempInstructionRegex.test(coreNoParens) || coreNoParens.length > 26);

    const hasCookingDetails =
      !isIngredientCandidate(cleanNoNum) &&
      (actionVerbRegex.test(coreNoParens) || timeOrTempInstructionRegex.test(coreNoParens)) &&
      (coreNoParens.length >= 16 ||
        /(?:מעלות|דקות|דקה|תנור|קערה|תבנית|סיר|מחבת|בלילה|תערובת|בצק|קציצות|לביבות|minutes?|degrees?|oven|bake|mix)/i.test(
          coreNoParens
        ));

    if (section === 'ingredients') {
      if (isNumberedStep || hasCookingDetails || subHeaderCheck.heading) {
        section = 'steps';
        inIngredientGroup = false;
        pushStepWithHeadingCheck(cleanNoNum);
      } else {
        ingredients.push(cleanNoNum);
      }
      continue;
    }

    if (section === 'steps') {
      const groupItem =
        inIngredientGroup &&
        !actionVerbRegex.test(coreNoParens) &&
        !timeOrTempInstructionRegex.test(coreNoParens) &&
        cleanNoNum.length <= 95;
      if ((isIngredientCandidate(cleanNoNum) || groupItem || (ingredients.length > 0 && isNoQuantityIngredientLine(cleanNoNum))) && !/^\d+[.)](?!\d)\s+/.test(rawLine)) {
        ingredients.push(cleanNoNum);
      } else {
        inIngredientGroup = false;
        pushStepWithHeadingCheck(cleanNoNum);
      }
      continue;
    }

    if (isIngredientCandidate(cleanNoNum)) {
      ingredients.push(cleanNoNum);
    } else if (
      isNumberedStep ||
      hasCookingDetails ||
      subHeaderCheck.heading ||
      (coreNoParens.length >= 16 && actionVerbRegex.test(coreNoParens))
    ) {
      pushStepWithHeadingCheck(cleanNoNum);
    }
  }

  const cleanedSteps = expandGroupHeadingLines(steps).filter((item, idx, arr) => {
    if (!item.startsWith('### ')) return true;
    const next = arr[idx + 1];
    return Boolean(next && !next.startsWith('### '));
  });

  const cleanedIngredients = expandGroupHeadingLines(ingredients).filter((item, idx, arr) => {
    if (!item.startsWith('### ')) return true;
    const next = arr[idx + 1];
    return Boolean(next && !next.startsWith('### '));
  });

  return { ingredients: cleanedIngredients, steps: cleanedSteps };
}