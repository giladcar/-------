export type DietMode = 'none' | 'vegan' | 'gluten-free' | 'dairy-free';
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
  isOptional?: boolean;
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
  title?: string;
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
  const hebrewWordFractions: Record<string, number> = {
    'חצי': 0.5,
    'רבע': 0.25,
    'שליש': 0.333,
    'שני שליש': 0.667,
    'שני שלישים': 0.667,
    'שלושה רבעים': 0.75,
  };
  if (hebrewWordFractions[cleaned] !== undefined) {
    return hebrewWordFractions[cleaned];
  }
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

export function normalizeMultiplicationInIngredientLine(line: string): string {
  const s = line.trim().replace(/^[-*•]\s*/, '');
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
    if (a !== null && b !== null) {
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

export function parseAndScaleLine(
  line: string,
  scaleFactor: number,
  dietMode: DietMode,
  convertToGrams: boolean,
  measureSystem: MeasureSystem = 'metric'
): ParsedIngredient {
  const optionalRegex = /\s*\(?\s*לא\s+חובה\s*\)?\s*/gi;
  const isOptional = optionalRegex.test(line);
  const lineWithoutOptional = line.replace(optionalRegex, ' ').replace(/\s+/g, ' ').trim();
  const trimmed = normalizeMultiplicationInIngredientLine(lineWithoutOptional);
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
    '^(שלושה רבעים|שני שלישים|שני שליש|חצי|רבע|שליש|\\d+\\s+\\d+\\/\\d+|\\d+\\/\\d+|\\d+(?:[.,]\\d+)?|[½⅓⅔¼¾⅛])\\s*(' +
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
      isOptional,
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
    isOptional,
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
    .replace(/\s*[|\-–—•]\s*[^|\-–—•]{2,40}$/, '')
    .replace(/^(?:איך\s+מכינים|מתכון\s+ל|מתכון\s+של|המתכון\s+ל)\s*/i, '')
    .replace(/[?!.]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (t.length > 65) {
    t = t.slice(0, 65).trim();
  }
  return t;
}

export function extractRecipeTitleFromText(rawText: string): string {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.replace(/^[#•*\-–—\d.)]+\s*/, '').trim())
    .filter((l) => l.length >= 3);

  const ignoreHeaders = /^(?:ה?מצרכים|ה?מרכיבים|רכיבים|חומרים|אופן ההכנה|הכנה|שלבי הכנה|הוראות|ingredients?|instructions?|directions?|steps?)\s*:?$/i;
  const actionStart = /^(?:מחממים|מערבבים|מוסיפים|אופים|מבשלים|מטגנים|מקציפים|חותכים|קוצצים|טורפים|לשים|מניחים|יוצקים)\b/;

  for (const line of lines.slice(0, 5)) {
    if (ignoreHeaders.test(line)) break;
    if (/\d/.test(line) && /(?:כוס|כף|כפית|גרם|ק"ג|מ"ל|ביצים|דקות|מעלות)/.test(line)) continue;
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
    .replace(/(?:⏱️?\s*)?(?:הפעל|השהה|אפס|סגור)\s*טיימר(?:\s*\([^)]*\))?(?:\s*\|?\s*טיימר\s*פועל\s*:?\s*(?:\d{1,2}:\d{2}|\d{2})?)?/gi, ' ')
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
  const trimmed = stripTimerUiArtifacts(line);
  if (!trimmed) return { heading: null, body: '' };

  if (trimmed.startsWith('### ')) {
    const cleanExisting = trimmed
      .replace(/^###\s+/, '')
      .replace(/^\(\d+\)\s*/, '')
      .replace(/^\d+[.)]\s*/, '')
      .trim();
    return { heading: cleanExisting, body: '' };
  }

  const hasParenNumberPrefix = /^\(\d+\)\s*/.test(trimmed);
  const withoutStepNum = trimmed
    .replace(/^\(\d+\)\s*/, '')
    .replace(/^\d+[.)]\s*/, '')
    .trim();

  if (
    withoutStepNum.endsWith(':') &&
    withoutStepNum.length >= 3 &&
    withoutStepNum.length <= 65 &&
    !/\d+\s*(?:דקות|מעלות|כוס|כף|גרם)/.test(withoutStepNum)
  ) {
    const cleanH = withoutStepNum.slice(0, -1).trim();
    if (!/^(?:אופן ההכנה|שלבי הכנה|הוראות הכנה|מצרכים|מרכיבים)$/i.test(cleanH)) {
      return { heading: cleanH, body: '' };
    }
  }

  // זיהוי כותרות משנה של תתי-מתכונים או שיטות הכנה (כגון "(1) מתכון ללביבות תפוחי אדמה...")
  const hasActiveCookingAction =
    /(?:מחממים|מערבבים|מוסיפים|אופים|מבשלים|מטגנים|מקציפים|חותכים|קוצצים|מקררים|מכניסים|יוצקים|לשים|מרדדים|מתבלים|מגישים|טורפים|מקפלים|משמנים|מניחים|מורחים|מסדרים|ממיסים|מעבירים|מרתיחים|מכסים|מסננים|שוטפים|יוצרים|מרפדים|מרססים|מברישים|הופכים)/i.test(
      withoutStepNum
    );
  const startsWithAmount =
    /^(?:\d+|[½⅓⅔¼¾⅛]|חצי|רבע|שליש|שני|שתי)\s*(?:כוס|כוסות|כף|כפות|כפית|כפיות|גרם|קילו|מ"ל|יחידות|ביצים|תפוחי)/i.test(
      withoutStepNum
    );
  const looksLikeSubRecipeTitle =
    /^(?:מתכון\s+(?:ל|ראשון|שני|שלישי|\d+)|גרסה\s+|אפשרות\s+|חלק\s+|שיטה\s+|לביבות\s+|קציצות\s+|עוגת\s+|עוגיות\s+|מאפינס\s+|פנקייק|רוטב\s+|מילוי\s+|ציפוי\s+|בצק\s+)/i.test(
      withoutStepNum
    ) ||
    (!withoutStepNum.endsWith('.') &&
      withoutStepNum.length >= 10 &&
      withoutStepNum.length <= 75 &&
      /(?:טבעוני|ללא\s+גלוטן|ללא\s+סוכר|אפוי|מטוגנ|קלאסי|גרסת|בגרסה)/i.test(withoutStepNum));

  if (
    !hasActiveCookingAction &&
    !startsWithAmount &&
    withoutStepNum.length >= 5 &&
    withoutStepNum.length <= 80 &&
    (hasParenNumberPrefix || looksLikeSubRecipeTitle)
  ) {
    return { heading: withoutStepNum, body: '' };
  }

  const colonIdx = withoutStepNum.indexOf(':');
  if (colonIdx >= 3 && colonIdx <= 48) {
    const candidateHeading = withoutStepNum.slice(0, colonIdx).trim();
    const restBody = withoutStepNum.slice(colonIdx + 1).trim();
    const isNotNoteOrStepLabel =
      !/^(?:הערה|טיפ|שימו לב|שים לב|שלב\s*\d+|אופן ההכנה|הוראות)$/i.test(candidateHeading) &&
      !/\d+\s*(?:כוס|כף|כפית|גרם|דקות|מעלות)/.test(candidateHeading);

    if (isNotNoteOrStepLabel && restBody.length >= 8) {
      return { heading: candidateHeading, body: restBody };
    }
  }

  return { heading: null, body: withoutStepNum };
}

export function extractRecipeFromText(rawText: string): { ingredients: string[]; steps: string[] } {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.replace(/^[•*\-–—▪▫]+\s*/, '').trim())
    .filter((l) => l.length > 1);

  const ingredientHeaders = /^(?:ה?מצרכים|ה?מרכיבים|רכיבים|חומרים|ingredients?)\s*:?\s*$/i;
  const stepHeaders = /^(?:אופן ההכנה|הכנה|שלבי הכנה|הוראות הכנה|הוראות|instructions?|directions?|steps?|method)\s*:?\s*$/i;
  const fluffPatterns =
    /(השאירו תגובה|שתפו בתגובות|בתיאבון|שמור מתכון|הדפס מתכון|לחצו כאן|subscribe|cookie|privacy|all rights reserved)/i;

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
    'שני',
    'שתי',
    'קמצוץ',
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
    /(?:^|\s)(?:מחממים|מערבבים|מוסיפים|אופים|מבשלים|מטגנים|מקציפים|חותכים|קוצצים|מקררים|מכניסים|יוצקים|לשים|מרדדים|מתבלים|מגישים|טורפים|מקפלים|משמנים|מניחים|מורחים|מסדרים|ממיסים|מעבירים|מרתיחים|מכסים|מסננים|שוטפים|יוצרים|מרפדים|מרססים|מברישים|הופכים|preheat|mix|stir|add|bake|boil|fry|whisk|chop|slice|cool|pour|knead|simmer)(?=\s|[.,!?;:]|$)/i;

  const isIngredientCandidate = (txt: string): boolean => {
    const clean = txt.replace(/^###\s+/, '').trim();
    if (!clean || clean.length > 95) return false;
    const withoutParens = clean.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
    if (!startsWithAmountOrUnit.test(withoutParens)) return false;
    return !actionVerbRegex.test(withoutParens);
  };

  const pushStepWithHeadingCheck = (stepCandidate: string) => {
    const cleanedCandidate = stripTimerUiArtifacts(stepCandidate);
    if (!cleanedCandidate) return;
    const split = splitStepHeadingAndBody(cleanedCandidate);
    if (split.heading) {
      const cleanH = stripTimerUiArtifacts(split.heading);
      if (cleanH) steps.push('### ' + cleanH);
    }
    if (split.body) {
      const cleanB = stripTimerUiArtifacts(split.body);
      if (cleanB) steps.push(cleanB);
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const rawLine = stripTimerUiArtifacts(lines[i]);
    if (!rawLine || fluffPatterns.test(rawLine)) continue;

    if (/^0?\d{1,2}$/.test(rawLine)) {
      section = 'steps';
      continue;
    }

    const inlineStepHeader = rawLine.match(
      /^(?:אופן ההכנה|שלבי הכנה|הוראות הכנה|instructions?|directions?|steps?|method)\s*:\s*(.+)$/i
    );
    if (inlineStepHeader) {
      section = 'steps';
      const restStep = inlineStepHeader[1].replace(/^\d+[.)]\s*/, '').trim();
      if (restStep.length > 2) pushStepWithHeadingCheck(restStep);
      continue;
    }

    const cleanNoNum = rawLine.replace(/^\(\d+\)\s*/, '').replace(/^\d+[.)]\s*/, '').trim();
    if (!cleanNoNum) continue;

    if (ingredientHeaders.test(cleanNoNum)) {
      section = 'ingredients';
      continue;
    }
    if (stepHeaders.test(cleanNoNum)) {
      section = 'steps';
      continue;
    }

    const nextLineClean = i + 1 < lines.length
      ? stripTimerUiArtifacts(lines[i + 1]).replace(/^\(\d+\)\s*/, '').replace(/^\d+[.)]\s*/, '').trim()
      : '';
    const nextIsIngredient = nextLineClean ? isIngredientCandidate(nextLineClean) : false;

    const subHeaderCheck = splitStepHeadingAndBody(cleanNoNum);
    if (subHeaderCheck.heading && !subHeaderCheck.body) {
      const cleanH = stripTimerUiArtifacts(subHeaderCheck.heading);
      if (!cleanH) continue;
      if (nextIsIngredient || section === 'ingredients') {
        section = 'ingredients';
        ingredients.push('### ' + cleanH);
      } else {
        section = 'steps';
        steps.push('### ' + cleanH);
      }
      continue;
    }

    const coreNoParens = cleanNoNum.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
    const isNumberedStep =
      /^\d+[.)]\s+/.test(rawLine) &&
      !isIngredientCandidate(cleanNoNum) &&
      (actionVerbRegex.test(coreNoParens) || coreNoParens.length > 26);
    const hasCookingDetails =
      !isIngredientCandidate(cleanNoNum) &&
      actionVerbRegex.test(coreNoParens) &&
      (coreNoParens.length >= 22 ||
        /(?:מעלות|דקות|דקה|תנור|קערה|תבנית|סיר|מחבת|בלילה|תערובת|בצק|קציצות|לביבות)/.test(coreNoParens));

    if (section === 'ingredients') {
      if (isNumberedStep || hasCookingDetails || subHeaderCheck.heading) {
        section = 'steps';
        pushStepWithHeadingCheck(cleanNoNum);
      } else {
        ingredients.push(cleanNoNum);
      }
      continue;
    }

    if (section === 'steps') {
      if (isIngredientCandidate(cleanNoNum) && !/^\d+[.)]\s+/.test(rawLine)) {
        ingredients.push(cleanNoNum);
      } else {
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
      (coreNoParens.length >= 22 && actionVerbRegex.test(coreNoParens))
    ) {
      pushStepWithHeadingCheck(cleanNoNum);
    }
  }

  const cleanedIngredients = ingredients.filter((item, idx, arr) => {
    if (!item.startsWith('### ')) return true;
    const next = arr[idx + 1];
    return Boolean(next && !next.startsWith('### '));
  });

  return { ingredients: cleanedIngredients, steps };
}
