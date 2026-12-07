import fs from 'fs';
import path from 'path';

const rootDir = process.cwd();
if (!fs.existsSync(path.join(rootDir, 'package.json'))) {
  console.error('❌ לא נמצא package.json. הרץ מתוך תיקיית smart-recipe-scaler.');
  process.exit(1);
}

// 1. עדכון lib/recipeEngine.ts: תמיכה מלאה בכפל (*, x, X, ×) + הפרדת מצרכים ושלבי הכנה
const recipeEngineCode = String.raw`export type DietMode = 'none' | 'vegan' | 'gluten-free' | 'dairy-free';
export type TempUnit = 'C' | 'F';
export type MeasureSystem = 'metric' | 'us';

export interface ParsedIngredient {
  originalLine: string;
  amount: number | null;
  unit: string | null;
  ingredientName: string;
  scaledAmount: number | null;
  gramsEquivalent: number | null;
  substitutionNote: string | null;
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

export interface ExtractedRecipeResult {
  ingredients: string[];
  steps: string[];
  sourceMethod: 'json-ld' | 'text-parser' | 'html-fallback';
}

const VOLUME_TO_ML: Record<string, number> = {
  'כוס': 240,
  'כוסות': 240,
  'cup': 240,
  'cups': 240,
  'כף': 15,
  'כפות': 15,
  'tbsp': 15,
  'כפית': 5,
  'כפיות': 5,
  'tsp': 5,
  'מ"ל': 1,
  'מל': 1,
  'ml': 1,
  'ליטר': 1000,
  'liter': 1000,
};

const WEIGHT_TO_GRAMS: Record<string, number> = {
  'גרם': 1,
  "ג'": 1,
  'g': 1,
  'gram': 1,
  'grams': 1,
  'ק"ג': 1000,
  'קילו': 1000,
  'kg': 1000,
};

const INGREDIENT_CUP_WEIGHTS: Array<{ keywords: string[]; gramsPerCup: number }> = [
  { keywords: ['קמח', 'flour'], gramsPerCup: 140 },
  { keywords: ['אבקת סוכר', 'powdered sugar'], gramsPerCup: 120 },
  { keywords: ['סוכר חום', 'brown sugar'], gramsPerCup: 220 },
  { keywords: ['סוכר', 'sugar'], gramsPerCup: 200 },
  { keywords: ['שמן', 'oil'], gramsPerCup: 218 },
  { keywords: ['חמאה', 'butter'], gramsPerCup: 227 },
  { keywords: ['מים', 'חלב', 'מיץ', 'water', 'milk'], gramsPerCup: 240 },
  { keywords: ['דבש', 'סילאן', 'מייפל', 'honey', 'maple'], gramsPerCup: 340 },
  { keywords: ['קקאו', 'cocoa'], gramsPerCup: 100 },
  { keywords: ['קורנפלור', 'cornstarch'], gramsPerCup: 128 },
  { keywords: ['שיבולת שועל', 'oats'], gramsPerCup: 90 },
  { keywords: ['אורז', 'rice'], gramsPerCup: 185 },
  { keywords: ['שקדים טחונים', 'קמח שקדים', 'almond flour'], gramsPerCup: 96 },
  { keywords: ['מלח', 'salt'], gramsPerCup: 288 },
  { keywords: ['אבקת אפייה', 'סודה לשתייה', 'baking powder'], gramsPerCup: 230 },
];

interface SubstitutionRule {
  keywords: string[];
  modes: DietMode[];
  replacementName: string;
  ratioMultiplier: number;
  customUnit?: string;
  note: string;
}

const SUBSTITUTION_RULES: SubstitutionRule[] = [
  {
    keywords: ['חמאה', 'butter'],
    modes: ['vegan', 'dairy-free'],
    replacementName: 'שמן קוקוס מזוכך / שמן זית עדין',
    ratioMultiplier: 0.85,
    note: 'הומר לשמן (85% מכמות החמאה למרקם זהה)',
  },
  {
    keywords: ['חלב', 'milk'],
    modes: ['vegan', 'dairy-free'],
    replacementName: 'חלב סויה / שיבולת שועל ללא סוכר',
    ratioMultiplier: 1,
    note: 'הומר לתחליף חלב צמחי ביחס 1:1',
  },
  {
    keywords: ['שמנת מתוקה', 'שמנת להקצפה', 'heavy cream'],
    modes: ['vegan', 'dairy-free'],
    replacementName: 'קרם קוקוס (לפחות 17% שומן) / שמנת צמחית',
    ratioMultiplier: 1,
    note: 'הומר לתחליף שמנת צמחי',
  },
  {
    keywords: ['ביצה', 'ביצים', 'egg', 'eggs'],
    modes: ['vegan'],
    replacementName: 'כפות זרעי פשתן טחונים + מים (יחס 1:3)',
    ratioMultiplier: 1,
    customUnit: 'יחידות תחליף פשתן',
    note: 'לכל ביצה: ערבבו 1 כף פשתן טחון + 3 כפות מים והמתינו 5 דקות',
  },
  {
    keywords: ['דבש', 'honey'],
    modes: ['vegan'],
    replacementName: 'סילאן טבעי / סירופ מייפל',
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

function parseFractionNumber(raw: string): number | null {
  const unicodeFractions: Record<string, number> = {
    '½': 0.5,
    '⅓': 0.333,
    '⅔': 0.667,
    '¼': 0.25,
    '¾': 0.75,
    '⅛': 0.125,
  };

  const cleaned = raw.trim();
  for (const [char, val] of Object.entries(unicodeFractions)) {
    if (cleaned.includes(char)) {
      const prefix = cleaned.replace(char, '').trim();
      return (prefix ? parseFloat(prefix) : 0) + val;
    }
  }

  const mixedMatch = cleaned.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (mixedMatch) {
    return parseInt(mixedMatch[1], 10) + parseInt(mixedMatch[2], 10) / parseInt(mixedMatch[3], 10);
  }

  const fracMatch = cleaned.match(/^(\d+)\/(\d+)$/);
  if (fracMatch) {
    return parseInt(fracMatch[1], 10) / parseInt(fracMatch[2], 10);
  }

  const num = parseFloat(cleaned.replace(',', '.'));
  return isNaN(num) ? null : num;
}

export function formatCleanNumber(num: number): string {
  const whole = Math.floor(num);
  const remainder = num - whole;

  const fractionMap: Array<{ val: number; label: string }> = [
    { val: 0.25, label: '¼' },
    { val: 0.33, label: '⅓' },
    { val: 0.5, label: '½' },
    { val: 0.66, label: '⅔' },
    { val: 0.75, label: '¾' },
  ];

  for (const frac of fractionMap) {
    if (Math.abs(remainder - frac.val) < 0.04) {
      return whole > 0 ? whole + ' ' + frac.label : frac.label;
    }
  }

  return Number.isInteger(num) ? num.toString() : num.toFixed(1).replace(/\.0$/, '');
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
    const gHint = gramsEquivalent !== null ? ' (~' + gramsEquivalent + 'g)' : '';
    return {
      text: formatCleanNumber(scaledAmount) + ' ' + unitWord + ' ' + ingredientName + gHint,
      extraHint: '',
    };
  }

  if (u === 'כף' || u === 'כפות' || u === 'tbsp') {
    const mlVal = scaledAmount * 15;
    const ozVal = mlVal / 29.5735;
    return {
      text: formatCleanNumber(scaledAmount) + ' tbsp ' + ingredientName,
      extraHint: ' (' + Math.round(mlVal) + 'ml / ' + ozVal.toFixed(1) + 'oz)',
    };
  }

  if (u === 'כפית' || u === 'כפיות' || u === 'tsp') {
    const mlVal = scaledAmount * 5;
    return {
      text: formatCleanNumber(scaledAmount) + ' tsp ' + ingredientName,
      extraHint: ' (' + Math.round(mlVal) + 'ml)',
    };
  }

  if (u === 'מ"ל' || u === 'מל' || u === 'ml') {
    const ozVal = scaledAmount / 29.5735;
    return {
      text: ozVal.toFixed(1) + ' oz ' + ingredientName,
      extraHint: ' (' + Math.round(scaledAmount) + 'ml)',
    };
  }

  if (u === 'ליטר' || u === 'liter') {
    const ozVal = (scaledAmount * 1000) / 29.5735;
    return {
      text: ozVal.toFixed(1) + ' fl oz ' + ingredientName,
      extraHint: ' (' + Math.round(scaledAmount * 1000) + 'ml)',
    };
  }

  if (u === 'גרם' || u === "ג'" || u === 'g' || u === 'gram' || u === 'grams') {
    const ozVal = scaledAmount / 28.3495;
    return {
      text: ozVal.toFixed(1) + ' oz ' + ingredientName,
      extraHint: ' (' + Math.round(scaledAmount) + 'g)',
    };
  }

  if (u === 'ק"ג' || u === 'קילו' || u === 'kg') {
    const ozVal = (scaledAmount * 1000) / 28.3495;
    return {
      text: ozVal.toFixed(1) + ' oz ' + ingredientName,
      extraHint: ' (' + Math.round(scaledAmount * 1000) + 'g)',
    };
  }

  return {
    text: formatCleanNumber(scaledAmount) + ' ' + currentUnit + ' ' + ingredientName,
    extraHint: '',
  };
}

// נרמול ביטויי כפל (*, x, X, ×) בשורת מצרך (למשל: "2 * כוסות קמח", "2x ביצים", "2X 100 גרם שוקולד", "ביצים X2")
export function normalizeMultiplicationInIngredientLine(line: string): string {
  let s = line.trim().replace(/^[-*•]\s*/, '');
  if (!s) return s;

  // אם זו מידת תבנית (למשל "תבנית 20*24" או "20x24" או "20X24"), לא ממירים לכמות מצרך
  if (/^(?:תבנית\s*)?\d{2}\s*[*xX×]\s*\d{2}(?:\s*ס"מ)?$/i.test(s)) {
    return s;
  }

  const numToken = '(?:\\d+\\s+\\d+\\/\\d+|\\d+\\/\\d+|\\d+(?:[.,]\\d+)?|[½⅓⅔¼¾⅛])';

  // 1. כפל בין שני מספרים: "2 * 100 גרם שוקולד" / "2x 100 גרם" / "2X100 גרם" -> "200 גרם שוקולד"
  const twoNumsRe = new RegExp('^(' + numToken + ')\\s*[*xX×]\\s*(' + numToken + ')\\s*(.+)$');
  const twoNumsMatch = s.match(twoNumsRe);
  if (twoNumsMatch) {
    const a = parseFractionNumber(twoNumsMatch[1]);
    const b = parseFractionNumber(twoNumsMatch[2]);
    if (a !== null && b !== null) {
      return formatCleanNumber(a * b) + ' ' + twoNumsMatch[3].trim();
    }
  }

  // 2. מספר ואחריו סימן כפל לפני יחידה או שם מצרך: "2 * כוסות קמח" / "2x ביצים" / "2Xכוס קמח" -> "2 כוסות קמח"
  const leadingMultRe = new RegExp('^(' + numToken + ')\\s*[*xX×]\\s*(.+)$');
  const leadingMultMatch = s.match(leadingMultRe);
  if (leadingMultMatch) {
    return leadingMultMatch[1].trim() + ' ' + leadingMultMatch[2].trim();
  }

  // 3. סימן כפל ומספר בסוף השורה: "ביצים * 2" / "ביצים x2" / "כוסות קמח X2" -> "2 ביצים"
  const trailingMultRe = new RegExp('^(.+?)\\s*[*xX×]\\s*(' + numToken + ')$');
  const trailingMultMatch = s.match(trailingMultRe);
  if (trailingMultMatch) {
    return trailingMultMatch[2].trim() + ' ' + trailingMultMatch[1].trim();
  }

  return s;
}

export function parseAndScaleLine(
  line: string,
  scaleFactor: number,
  dietMode: DietMode,
  convertToGrams: boolean,
  measureSystem: MeasureSystem = 'metric'
): ParsedIngredient {
  const trimmed = normalizeMultiplicationInIngredientLine(line);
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
  ];
  const unitsPattern = allUnits.sort((a, b) => b.length - a.length).join('|');

  const regex = new RegExp(
    '^(\\d+\\s+\\d+\\/\\d+|\\d+\\/\\d+|\\d+(?:[.,]\\d+)?|[½⅓⅔¼¾⅛])\\s*(' +
      unitsPattern +
      ')?(?:\\s+של)?\\s+(.+)$',
    'i'
  );

  const match = trimmed.match(regex);

  if (!match) {
    let subNote: string | null = null;
    let display = trimmed;
    if (dietMode !== 'none') {
      for (const rule of SUBSTITUTION_RULES) {
        if (rule.modes.includes(dietMode) && rule.keywords.some((kw) => trimmed.includes(kw))) {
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
      displayText: display,
    };
  }

  const rawAmount = match[1];
  const rawUnit = match[2] ? match[2].toLowerCase() : null;
  let ingredientName = match[3].trim();

  const parsedAmount = parseFractionNumber(rawAmount);
  let scaledAmount = parsedAmount !== null ? parsedAmount * scaleFactor : null;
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

  let displayText = '';
  if (scaledAmount !== null) {
    if (measureSystem === 'us') {
      const usRes = formatUsMeasurement(scaledAmount, currentUnit, gramsEquivalent, ingredientName);
      displayText = usRes.text + usRes.extraHint;
    } else if (convertToGrams && gramsEquivalent !== null && currentUnit && VOLUME_TO_ML[currentUnit]) {
      displayText = gramsEquivalent + ' גרם ' + ingredientName;
    } else {
      const formattedNum = formatCleanNumber(scaledAmount);
      const unitStr = currentUnit ? ' ' + currentUnit : '';
      const gramsHint =
        gramsEquivalent !== null && currentUnit && VOLUME_TO_ML[currentUnit]
          ? ' (~' + gramsEquivalent + ' גרם)'
          : '';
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

export function extractRecipeFromText(rawText: string): { ingredients: string[]; steps: string[] } {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.replace(/^[•*\-–—▪▫]+\s*/, '').trim())
    .filter((l) => l.length > 1);

  const ingredientHeaders = /^(?:ה?מצרכים|ה?מרכיבים|רכיבים|חומרים|ingredients?)\s*:?\s*$/i;
  const stepHeaders = /^(?:אופן ההכנה|הכנה|שלבי הכנה|הוראות הכנה|הוראות|instructions?|directions?|steps?|method)\s*:?\s*$/i;
  const fluffPatterns =
    /(השאירו תגובה|שתפו בתגובות|בתיאבון|שמור מתכון|הדפס מתכון|subscribe|cookie|privacy|all rights reserved)/i;

  let section: 'unknown' | 'ingredients' | 'steps' = 'unknown';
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
    'pinch',
    'cloves?',
    'cans?',
    'packages?',
  ];
  const startsWithAmountOrUnit = new RegExp(
    '^(?:\\d+|[½⅓⅔¼¾⅛]|' + unitWords.join('|') + ')(?:\\s|$|/|[*xX×])',
    'i'
  );
  const actionVerbRegex =
    /(?:^|\s)(?:מחממים|מערבבים|מוסיפים|אופים|מבשלים|מטגנים|מקציפים|חותכים|קוצצים|מקררים|מכניסים|יוצקים|לשים|מרדדים|מתבלים|מגישים|טורפים|מקפלים|משמנים|מניחים|מורחים|מסדרים|ממיסים|מעבירים|מרתיחים|מכסים|מסננים|שוטפים|preheat|mix|stir|add|bake|boil|fry|whisk|chop|slice|cool|pour|knead|simmer)(?=\s|[.,!?;:]|$)/i;

  for (const rawLine of lines) {
    if (fluffPatterns.test(rawLine)) continue;

    const inlineStepHeader = rawLine.match(
      /^(?:אופן ההכנה|שלבי הכנה|הוראות הכנה|instructions?|directions?|steps?|method)\s*:\s*(.+)$/i
    );
    if (inlineStepHeader) {
      section = 'steps';
      const restStep = inlineStepHeader[1].replace(/^\d+[.)]\s*/, '').trim();
      if (restStep.length > 2) steps.push(restStep);
      continue;
    }

    const cleanNoNum = rawLine.replace(/^\d+[.)]\s*/, '').trim();

    if (ingredientHeaders.test(cleanNoNum)) {
      section = 'ingredients';
      continue;
    }
    if (stepHeaders.test(cleanNoNum)) {
      section = 'steps';
      continue;
    }

    const isNumberedStep = /^\d+[.)]\s+/.test(rawLine) && (actionVerbRegex.test(cleanNoNum) || cleanNoNum.length > 22);
    const hasCookingDetails =
      actionVerbRegex.test(cleanNoNum) &&
      (cleanNoNum.length >= 25 || /(?:מעלות|דקות|דקה|תנור|קערה|תבנית|סיר|מחבת|בלילה|תערובת|בצק)/.test(cleanNoNum));

    if (section === 'ingredients') {
      if (isNumberedStep || hasCookingDetails) {
        section = 'steps';
        steps.push(cleanNoNum);
      } else {
        ingredients.push(cleanNoNum);
      }
      continue;
    }

    if (section === 'steps') {
      if (cleanNoNum.length <= 50 && startsWithAmountOrUnit.test(cleanNoNum) && !actionVerbRegex.test(cleanNoNum) && !/^\d+[.)]\s+/.test(rawLine)) {
        ingredients.push(cleanNoNum);
      } else {
        steps.push(cleanNoNum);
      }
      continue;
    }

    const looksLikeIngredient =
      cleanNoNum.length <= 65 &&
      startsWithAmountOrUnit.test(cleanNoNum) &&
      !actionVerbRegex.test(cleanNoNum);

    if (looksLikeIngredient) {
      ingredients.push(cleanNoNum);
    } else if (isNumberedStep || hasCookingDetails || (cleanNoNum.length >= 25 && actionVerbRegex.test(cleanNoNum))) {
      steps.push(cleanNoNum);
    }
  }

  return { ingredients, steps };
}
`;

fs.writeFileSync(path.join(rootDir, 'lib', 'recipeEngine.ts'), recipeEngineCode, 'utf8');
console.log('✅ עודכן lib/recipeEngine.ts (תמיכה מלאה ב-* / x / X / × והפרדת מצרכים ושלבים)');

// 2. עדכון lib/smartRecipeParser.ts: שמירה על x/X/×/* במידות תבנית ובכמויות + הפרדת תבניות לכלים
const smartParserCode = String.raw`import { extractRecipeFromText } from './recipeEngine';

export interface SmartParsedRecipe {
  ingredients: string[];
  equipment: string[];
  steps: string[];
  notes: string[];
}

const NOTE_PATTERNS: RegExp[] = [
  /^(?:הערה|הערות|טיפ|טיפים|שימו לב|שים לב|שדרוג|המלצה|המלצות|בונוס|חשוב לדעת)\s*[:\-–]?/i,
  /(?:אני\s+שמתי|שמתי\s+במקום|השתמשתי\s+ב|אפשר\s+להחליף|ניתן\s+להחליף|במקום\s+[^,.]{2,25}\s+(?:אפשר|ניתן|שמתי))/i,
  /(?:אפשר\s+לעשות\s+את\s+זה|אפשר\s+להוסיף|ניתן\s+להוסיף|אפשר\s+גם|אפשר\s+בלי|אפשר\s+עם)/i,
  /(?:לפי\s+הצורך|לא\s+צריכים?\s+להיות|אין\s+צורך\s+ב|לא\s+חובה)/i,
  /(?:רק\s*לוודא|חשוב\s+לוודא|שימו\s+לב\s+ש|להיזהר\s+לא|שהוא\s+לא\s+מתייבש|שלא\s+יתייבש|שלא\s+יישרף)/i,
];

const STOP_CLAUSE_RE =
  /\s+(?:ולבשל|לבשל|ולערבב|לערבב|ולטגן|לטגן|ולאפות|לאפות|ולכסות|לכסות|ולהרתיח|להרתיח|ולצנן|לצנן|להגיש|מגישים|על\s+אש|למשך|עד\s+ש|כדי\s+ש|בתנור|בסיר|במחבת)\b.*$/i;

const UNIT_WORDS =
  '(?:כוסות|כוס|כפות|כף|כפיות|כפית|גרם|ג׳|ג\'|קילו|ק"ג|קג|מ"ל|מל|ליטר|חבילות|חבילה|חב׳|שקיות|שקית|קופסאות|קופסת|קופסה|פחיות|פחית|יחידות|יחידה|יח׳|פרוסות|פרוסה|שיני|שיניים|שן|ענפי|ענף|צרור|קורט|חופן|גביעי|גביע|מיכל|מיכלי|קוביות|מקלות)';

const NUMBER_WORDS =
  '(?:\\d+(?:[.,/]\\d+)?|[½⅓⅔¼¾⅛]|חצי|רבע|שליש|שני|שתי|שלוש|שלושה|ארבע|ארבעה|חמש|חמישה|שש|שישה|שבע|שבעה|שמונה|תשע|תשעה|עשר|עשרה)';

const STANDALONE_EQUIPMENT_RE =
  /^(?:(?:תבנית|סיר|מחבת|קערה|קערת|מטרפה|לקקן|מערוך|פומפייה|מסננת|קרש\s+חיתוך|מיקסר|בלנדר|מעבד\s+מזון|נייר\s+אפייה|רדיד\s+אלומיניום)(?:\s+[א-ת0-9*xX×"'-]+){0,5}|\d{2}\s*[*xX×]\s*\d{2}(?:\s*ס"מ)?)$/i;

export function cleanOcrNoise(rawText: string): string {
  const lines = rawText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) =>
      line
        .replace(/\b\d{1,2}:\d{2}\b/g, ' ')
        .replace(/\b\d{1,3}%\b/g, ' ')
        .replace(/[|¦~_=^<>«»•●▪▫■□◆◇★☆♦♣♠♥❤🙈😍😋🤤👌👍🙏🔥✨\\]/g, ' ')
        .replace(/([א-ת]{2,})7(?=\s|$|[.,])/g, '$1')
        .replace(/([א-ת])1([א-ת])/g, '$1י$2')
        .replace(/([א-ת])0([א-ת])/g, '$1ס$2')
        .replace(/\bרקלוודא\b/g, 'רק לוודא')
        .replace(/\bתפוא\b/g, 'תפו"א')
        // שמירה על x ו-X המשמשים לכפל או למידות תבנית, וניקוי ג'יבריש לטיני אחר
        .replace(/(?:^|\s)(?![xX](?:\s|$))[a-zA-Z]{1,4}:?(?=\s|$)/g, ' ')
        .replace(/([א-ת])\.([א-ת])/g, '$1 $2')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter((line) => {
      if (!line) return false;
      const hebrewChars = (line.match(/[א-ת]/g) || []).length;
      const digits = (line.match(/\d/g) || []).length;
      if (hebrewChars < 2 && digits === 0) return false;
      if (/^מתכון\s+ל[א-ת\s"']{2,35}$/.test(line) && !/\d/.test(line)) return false;
      return true;
    });

  return lines.join('\n');
}

function isNoteText(text: string): boolean {
  const t = text.trim();
  if (t.length < 7) return false;
  return NOTE_PATTERNS.some((re) => re.test(t));
}

function looksLikeStructuredItemLine(line: string): boolean {
  const clean = line.replace(/^[•*\-–—]+\s*/, '').trim();
  if (!clean) return false;
  if (/^(?:\d+[.)]|[-*•])\s*/.test(line)) return true;
  if (new RegExp('^' + NUMBER_WORDS + '(?:\\s|$|/|[*xX×])', 'i').test(clean)) return true;
  if (new RegExp('^' + UNIT_WORDS + '(?:\\s|$)', 'i').test(clean)) return true;
  if (STANDALONE_EQUIPMENT_RE.test(clean)) return true;
  if (/^(?:ה?מצרכים|ה?מרכיבים|רכיבים|חומרים|אופן ההכנה|שלבי הכנה|הוראות הכנה)\s*:?/i.test(clean)) return true;
  return false;
}

function mergeStoryLines(lines: string[]): string[] {
  const merged: string[] = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;

    if (merged.length === 0) {
      merged.push(line);
      continue;
    }

    const prev = merged[merged.length - 1];
    const prevEndsPunct = /[.!?]$/.test(prev);
    const prevIsHeader = /:$/.test(prev) && prev.length <= 40;
    const prevIsStructured = looksLikeStructuredItemLine(prev);
    const currIsStructured = looksLikeStructuredItemLine(line);
    const currStartsAction =
      /^(?:להוסיף|מוסיפים|לערבב|מערבבים|לטגן|מטגנים|לבשל|מבשלים|לאפות|אופים|מחממים|טורפים|מקפלים|אפשר|ניתן|רק\s+לוודא|לא\s+צריך|לא\s+צריכים|הערה|טיפ|אני\s+שמתי|במקום)\b/.test(
        line
      );

    if (
      !prevEndsPunct &&
      !prevIsHeader &&
      !prevIsStructured &&
      !currIsStructured &&
      !currStartsAction &&
      !isNoteText(prev)
    ) {
      merged[merged.length - 1] = prev + ' ' + line;
    } else {
      merged.push(line);
    }
  }
  return merged;
}

function splitIntoSentences(lines: string[]): string[] {
  const out: string[] = [];
  for (const line of lines) {
    if (looksLikeStructuredItemLine(line)) {
      out.push(line);
      continue;
    }
    const parts = line
      .split(/(?<=[.!?])\s+|(?=\b(?:אפשר\s+להוסיף|אפשר\s+להחליף|אני\s+שמתי|במקום\s+[א-ת]+\s+אפשר|לא\s+צריכים?\s+להיות|רק\s+לוודא)\b)/)
      .map((s) => s.trim())
      .filter(Boolean);
    out.push(...parts);
  }
  return out;
}

function extractIngredientsFromProse(sentences: string[]): string[] {
  const found: string[] = [];
  const seen = new Set<string>();

  const addIngredient = (raw: string) => {
    let item = raw
      .replace(STOP_CLAUSE_RE, '')
      .replace(/^[•\-*▪▫,.;:]+\s*/, '')
      .replace(/[,.;:]+$/, '')
      .replace(/^(?:יש\s+)?(?:לטגן|להוסיף|לשים|לשפוך|לצקת|לסדר|להניח|לחתוך|לקצוץ|לגרד|לתבל\s+ב|עם)\s+/i, '')
      .replace(/^ו(?=(?:כף|כפות|כפית|כפיות|כוס|כוסות|קילו|גרם|חבילת|חבילה|שקית|קופסת|קופסה|מלח|פלפל|\d))/i, '')
      .replace(/\s+(?:חתוכים|חתוך|פרוסים|פרוס|קצוצים|קצוץ|מגורדים|מגורד|שטופים|שטוף|מקולפים|מקולף)\b.*$/i, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (/^קילו\s+/.test(item)) {
      item = '1 ' + item;
    } else if (/^(?:כף|כפית|כוס|חבילת|חבילה|שקית|קופסת|קופסה|קורט|צרור|גביע|מיכל|פחית)\s+/.test(item)) {
      item = '1 ' + item;
    }

    if (item.length < 3 || item.length > 60) return;
    if (/\b(?:דקות|דקה|שעה|שעות|מעלות|אש|סיר|תבנית|מחבת|תנור|לפי\s+הצורך)\b/.test(item)) return;

    const key = item.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      found.push(item);
    }
  };

  const unitRegex = new RegExp(
    '(?:^|[\\s,;(])((?:' +
      NUMBER_WORDS +
      '(?:\\s*[*xX×]\\s*' +
      NUMBER_WORDS +
      ')?\\s*(?:[*xX×]\\s*)?)?' +
      UNIT_WORDS +
      '\\s+[א-ת0-9/"\'-]+(?:\\s+[א-ת0-9/"\'-]+){0,3})',
    'g'
  );

  const countNounRegex = new RegExp(
    '(?:^|[\\s,;(])(' +
      NUMBER_WORDS +
      '\\s*(?:[*xX×]\\s*)?(?!דקות|דקה|שעות|שעה|שניות|שנייה|מעלות|פעמים|חלקים|שלבים)[א-ת"\']{2,}(?:\\s+[א-ת"\']{2,}){0,2})',
    'g'
  );

  for (const sentence of sentences) {
    if (isNoteText(sentence)) continue;

    const clauses = sentence
      .split(/,|\b(?:להוסיף|לטגן|לשים|לשפוך|לצקת|לתבל\s+ב)\b/)
      .map((c) => c.trim())
      .filter(Boolean);

    for (const clause of clauses) {
      let matched = false;

      let m1: RegExpExecArray | null;
      unitRegex.lastIndex = 0;
      while ((m1 = unitRegex.exec(clause)) !== null) {
        addIngredient(m1[1]);
        matched = true;
      }

      if (!matched) {
        let m2: RegExpExecArray | null;
        countNounRegex.lastIndex = 0;
        while ((m2 = countNounRegex.exec(clause)) !== null) {
          addIngredient(m2[1]);
          matched = true;
        }
      }

      const kiloMatch = clause.match(/(?:^|\s)ו?(קילו\s+[א-ת"']+(?:\s+[א-ת"']+){0,2})/);
      if (kiloMatch) addIngredient(kiloMatch[1]);

      if (/מלח\s+ופלפל/.test(clause)) {
        addIngredient('מלח ופלפל');
      }
    }
  }

  return found;
}

export function extractEquipmentFromText(text: string): string[] {
  const found: string[] = [];
  const seen = new Set<string>();

  const patterns: Array<{ regex: RegExp; fallbackLabel?: string }> = [
    { regex: /\b(סיר\s+(?:רחב\s+ושטוח|רחב|גדול|בינוני|קטן|לחץ|סוטאז'|סוטאז))\b/g },
    { regex: /\bסיר\b/g, fallbackLabel: 'סיר' },
    { regex: /\b(מחבת\s+(?:רחבה|גדולה|פסים|נון-סטיק|עמוקה))\b/g },
    { regex: /\bמחבת\b/g, fallbackLabel: 'מחבת' },
    { regex: /\b(תבנית\s+(?:אפייה|אינגליש\s+קייק|עגולה|מלבנית|מרובעת|תנור|שקעים|קפיצית)?(?:\s*\d+\s*[*xX×]\s*\d+|\s+\d+)?)/g },
    { regex: /\bתבנית\b/g, fallbackLabel: 'תבנית אפייה' },
    { regex: /\b(קערת\s+(?:ערבוב|מיקסר|הגשה))\b/g },
    { regex: /\bקערה\b/g, fallbackLabel: 'קערה' },
    { regex: /\bנייר\s+אפייה\b/g, fallbackLabel: 'נייר אפייה' },
    { regex: /\bרדיד\s+אלומיניום\b/g, fallbackLabel: 'רדיד אלומיניום' },
    { regex: /\bניילון\s+נצמד\b/g, fallbackLabel: 'ניילון נצמד' },
    { regex: /\bמטרפה\b/g, fallbackLabel: 'מטרפה' },
    { regex: /\bלקקן\b/g, fallbackLabel: 'לקקן' },
    { regex: /\bמערוך\b/g, fallbackLabel: 'מערוך' },
    { regex: /\bפומפייה\b/g, fallbackLabel: 'פומפייה' },
    { regex: /\bמסננת\b/g, fallbackLabel: 'מסננת' },
    { regex: /\bקרש\s+חיתוך\b/g, fallbackLabel: 'קרש חיתוך' },
    { regex: /\bמיקסר\b/g, fallbackLabel: 'מיקסר' },
    { regex: /\bבלנדר(?:\s+מוט)?\b/g },
    { regex: /\bמעבד\s+מזון\b/g, fallbackLabel: 'מעבד מזון' },
  ];

  for (const p of patterns) {
    let m: RegExpExecArray | null;
    p.regex.lastIndex = 0;
    while ((m = p.regex.exec(text)) !== null) {
      const label = (p.fallbackLabel || m[1] || m[0]).replace(/\s+/g, ' ').trim();
      if (!seen.has(label)) {
        const hasMoreSpecific = Array.from(seen).some((existing) => existing.startsWith(label + ' '));
        if (!hasMoreSpecific) {
          seen.add(label);
          found.push(label);
        }
      }
    }
  }

  return found;
}

export function parseRecipeAndNotes(rawInput: string): SmartParsedRecipe {
  const cleaned = cleanOcrNoise(rawInput);
  const rawLines = cleaned
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const mergedLines = mergeStoryLines(rawLines);
  const allSentences = splitIntoSentences(mergedLines);

  const notes: string[] = [];
  const recipeSentences: string[] = [];

  for (const sentence of allSentences) {
    if (isNoteText(sentence)) {
      const cleanNote = sentence
        .replace(/^(?:הערה|הערות|טיפ|טיפים|שימו לב|שים לב|שדרוג|המלצה)\s*[:\-–]\s*/i, '')
        .trim();
      if (cleanNote && !notes.includes(cleanNote)) {
        notes.push(cleanNote);
      }
    } else {
      recipeSentences.push(sentence);
    }
  }

  const baseParsed = extractRecipeFromText(recipeSentences.join('\n'));
  let ingredients = baseParsed.ingredients;
  let steps = baseParsed.steps;

  if (ingredients.length < 2) {
    const proseIngs = extractIngredientsFromProse(recipeSentences);
    if (proseIngs.length >= 2) {
      ingredients = proseIngs;
    }
  }

  const standaloneTools: string[] = [];
  ingredients = ingredients.filter((ing) => {
    const cleanIng = ing.replace(/^[•*\-–—]+\s*/, '').trim();
    if (STANDALONE_EQUIPMENT_RE.test(cleanIng)) {
      const formattedTool = /^\d{2}\s*[*xX×]\s*\d{2}/.test(cleanIng) ? 'תבנית ' + cleanIng : cleanIng;
      if (!standaloneTools.includes(formattedTool)) standaloneTools.push(formattedTool);
      return false;
    }
    return true;
  });

  if (steps.length === 0 && recipeSentences.length > 0) {
    steps = recipeSentences
      .map((s) => s.replace(/^\d+[.)]\s*/, '').trim())
      .filter((s) => s.length >= 4 && !ingredients.includes(s));
  }

  const detectedEquip = extractEquipmentFromText(recipeSentences.join('\n'));
  const equipment = [...standaloneTools];
  for (const eq of detectedEquip) {
    if (!equipment.some((existing) => existing === eq || existing.startsWith(eq + ' '))) {
      equipment.push(eq);
    }
  }

  return {
    ingredients,
    equipment,
    steps,
    notes,
  };
}
`;

fs.writeFileSync(path.join(rootDir, 'lib', 'smartRecipeParser.ts'), smartParserCode, 'utf8');
console.log('✅ עודכן lib/smartRecipeParser.ts (הפרדת תבניות 20*24 / 20x24 / 20X24 לכלים)');

// 3. עדכון lib/unitConverter.ts: תמיכה בסימני כפל (*, x, X, ×) בהמרת יחידות
const unitConvPath = path.join(rootDir, 'lib', 'unitConverter.ts');
if (fs.existsSync(unitConvPath)) {
  let unitConvCode = fs.readFileSync(unitConvPath, 'utf8');
  if (!unitConvCode.includes('normalizeMultiplicationInIngredientLine')) {
    unitConvCode =
      "import { normalizeMultiplicationInIngredientLine } from './recipeEngine';\n" +
      unitConvCode.replace(
        "  const cleanedLine = displayLine\n    .replace(/^[•\\-*]\\s*/, '')",
        "  const cleanedLine = normalizeMultiplicationInIngredientLine(displayLine)\n    .replace(/^[•\\-*]\\s*/, '')"
      );
    fs.writeFileSync(unitConvPath, unitConvCode, 'utf8');
    console.log('✅ עודכן lib/unitConverter.ts (תמיכה ב-* / x / X / × בהמרת יחידות)');
  }
}

// 4. עדכון lib/groceryAndPrep.ts: נרמול סימני כפל + חסימת שלבי הכנה ברשימת הקניות
const groceryPath = path.join(rootDir, 'lib', 'groceryAndPrep.ts');
if (fs.existsSync(groceryPath)) {
  let groceryCode = fs.readFileSync(groceryPath, 'utf8');
  if (!groceryCode.includes('normalizeMultiplicationInIngredientLine')) {
    groceryCode =
      "import { normalizeMultiplicationInIngredientLine } from './recipeEngine';\n" + groceryCode;
  }
  const targetMarker = '  for (const recipe of recipes) {\n    for (const rawLine of recipe.ingredients) {';
  const replacementBlock = String.raw`  const stepVerbGuard =
    /(?:מחממים|טורפים|מקפלים|מערבבים|אופים|מבשלים|מטגנים|מקציפים|מקררים|מכניסים|יוצקים|מרדדים|מתבלים|מגישים|משמנים|מעלות|דקות)\b/;

  for (const recipe of recipes) {
    for (const rawLine of recipe.ingredients) {
      const normalizedMult = normalizeMultiplicationInIngredientLine(rawLine);
      const lineWithoutHint = normalizedMult.replace(/\(~[^)]+\)/g, '').trim();
      if (!lineWithoutHint) continue;
      if (lineWithoutHint.length > 65 || stepVerbGuard.test(lineWithoutHint)) continue;`;

  if (groceryCode.includes(targetMarker)) {
    groceryCode = groceryCode.replace(
      /  for \(const recipe of recipes\) \{\s*for \(const rawLine of recipe\.ingredients\) \{\s*const lineWithoutHint = rawLine\.replace\(\/\(\~[^)]+\)\/g, ''\)\.trim\(\);\s*if \(!lineWithoutHint\) continue;/,
      replacementBlock
    );
    fs.writeFileSync(groceryPath, groceryCode, 'utf8');
    console.log('✅ עודכן lib/groceryAndPrep.ts (איחוד כמויות כפולות וחסימת שלבי הכנה)');
  }
}

// 5. עדכון app/api/structure-recipe/route.ts: תמיכה ב-*, x, X, × וגיבוי מודל Gemini
const structureRoutePath = path.join(rootDir, 'app', 'api', 'structure-recipe', 'route.ts');
if (fs.existsSync(structureRoutePath)) {
  let routeCode = fs.readFileSync(structureRoutePath, 'utf8');
  routeCode = routeCode.replace(
    "'- אל תכלול מספרי סידור (כמו \"1.\" או \"•\") בתחילת השורות.',",
    "'- אל תכלול מספרי סידור (כמו \"1.\" או \"•\") בתחילת השורות.',\n  '- אם מופיע סימן כפל (*, x, X, ×) בכמות מצרך (כגון \"2 * 100 גרם שוקולד\" או \"2x כוסות קמח\" או \"ביצים X2\"), חשב ונרמל את הכמות בצורה נקייה במצרכים.',\n  '- מידות תבנית (כגון \"תבנית 20*24\" או \"תבנית 20x24\" או \"20X24\") שייכות תמיד לרשימת הכלים והציוד (equipment) ולעולם לא למצרכים.',"
  );
  fs.writeFileSync(structureRoutePath, routeCode, 'utf8');
  console.log('✅ עודכן app/api/structure-recipe/route.ts');
}

// 6. עדכון app/layout.tsx ו-app/page.tsx: תיקון פריסה, מילוי כלים/הערות, ושיפור מצב בישול
const layoutPath = path.join(rootDir, 'app', 'layout.tsx');
if (fs.existsSync(layoutPath)) {
  let layoutCode = fs.readFileSync(layoutPath, 'utf8');
  if (layoutCode.includes('<body>')) {
    layoutCode = layoutCode.replace('<body>', '<body className="overflow-x-hidden">');
    fs.writeFileSync(layoutPath, layoutCode, 'utf8');
  }
}

const pagePath = path.join(rootDir, 'app', 'page.tsx');
if (fs.existsSync(pagePath)) {
  let pageCode = fs.readFileSync(pagePath, 'utf8');

  // מילוי כלים והערות בחילוץ
  pageCode = pageCode.replace(
    /const applyExtractedData = \([\s\S]*?setCheckedItems\(\{\}\);/, String.raw`const applyExtractedData = ( ingredients: string[], steps: string[], label: string, notes: string[] = [], equipment: string[] = [] ) => { if (ingredients.length > 0) { setRawIngredients(ingredients.join('\n')); } if (steps.length > 0) { setRawSteps(steps.join('\n')); } setRawEquipment(equipment.length > 0 ? equipment.join('\n') : ''); setCheckedEquipment({}); setRawNotes(notes.length > 0 ? notes.join('\n') : ''); setCheckedItems({});` );    // חידוש נעילת מסך בחזרה ללשונית במצב בישול pageCode = pageCode.replace( /useEffect\(\(\) => \{\s*let wakeLock: \{ release: \(\) => Promise<void> \} \| null = null;[\s\S]*?\}, [cookingMode]\);/,
    String.raw`useEffect(() => {
    let wakeLock: { release: () => Promise<void> } | null = null;

    const requestWakeLock = async () => {
      if (cookingMode && typeof navigator !== 'undefined' && 'wakeLock' in navigator) {
        try {
          const nav = navigator as Navigator & {
            wakeLock: { request: (type: string) => Promise<{ release: () => Promise<void> }> };
          };
          wakeLock = await nav.wakeLock.request('screen');
        } catch {
          // הדפדפן חסם או שהסוללה חלשה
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
  }, [cookingMode]);`
  );

  // שימוש במצרכים המומרים בעת הוספה לרשימת קניות
  pageCode = pageCode.replace(
    'ingredients: parsedIngredients.map((item) => item.displayText),',
    'ingredients: convertedIngredients.map((item) => item.convertedText),'
  );

  // תיקון גלישה אופקית והסרת סרגל גיבוי כפול
  pageCode = pageCode
    .replace(
      "'min-h-screen p-4 md:p-8 font-sans transition-colors ' +",
      "'min-h-screen overflow-x-hidden p-3 sm:p-4 md:p-8 font-sans transition-colors ' +"
    )
    .replace(
      "'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 p-6 rounded-2xl shadow-sm border ' +",
      "'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 p-4 sm:p-6 rounded-2xl shadow-sm border min-w-0 ' +"
    )
    .replace(
      "<div className={'grid grid-cols-1 gap-6 ' + (cookingMode ? '' : 'lg:grid-cols-2')}>",
      "<div className={'