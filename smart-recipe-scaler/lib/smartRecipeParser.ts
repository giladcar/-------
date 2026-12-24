import {
  cleanRecipeLinePrefix,
  expandGroupHeadingLines,
  extractRecipeFromText,
  extractRecipeTitleFromText,
  isAuthorOrMetaLine,
  isDescriptiveNonIngredientLine,
  isNoQuantityIngredientLine,
  isServingsMetaLine,
  splitGroupHeadingIngredientLine,
  splitStepHeadingAndBody,
  stripTimerUiArtifacts,
} from './recipeEngine';

export interface SmartParsedRecipe {
  title: string;
  yieldText?: string;
  servings?: number;
  prepTimeText?: string;
  cookTimeText?: string;
  totalTimeText?: string;
  ingredients: string[];
  equipment: string[];
  steps: string[];
  notes: string[];
}

const SOCIAL_FLUFF_RE =
  /(?:שמרו\s+את\s+הפוסט|שמרו\s+למאוחר|שמרו\s+ושתפו|תייגו(?:\s+(?:חבר|חברה|חברים|מישהו))?|עקבו\s+אחרי|לינק[^\n]{0,24}בביו|הקישור[^\n]{0,24}בביו|קישור[^\n]{0,24}בביו|השאירו\s+תגובה|שתפו\s+בתגובות|כנסו\s+לתגובות|שתפו\s+גם\s+אותנו|אהבתם\?\s+שתפו|מתלבטים\s+אם\s+המתכון|בתיאבון!?|save\s+this(?:\s+post)?|link[^\n]{0,24}in\s+(?:my\s+)?bio|full\s+recipe\s+in\s+bio|follow\s+for\s+more|tag\s+a\s+friend)/i;

const NOTE_PATTERNS: RegExp[] = [
  /(?:מהכמות\s+הזאת|מהכמות\s+הזו|אמורות?\s+לצאת|אמור\s+לצאת|יוצאות?\s+בסביבות|יוצאים?\s+בסביבות|ניתן\s+להכפיל|אפשר\s+להכפיל|כמויות\s+לפי\s+הצורך|מתאים\s+ל(?:כ-?|בסביבות\s+)?\d+|מספיק\s+ל(?:כ-?|בסביבות\s+)?\d+)/i,
  /^(?:ה?שימוש\s+בכוס(?:ות)?\s+מידה|כוס(?:ות)?\s+מידה\s+(?:של\s+)?\d+|מידות\s+המתכון|המתכון\s+נמדד\s+בכוס)/i,
  /^(?:הערה|הערות|טיפ|טיפים|שימו לב|שים לב|שדרוג|המלצה|המלצות|בונוס|חשוב לדעת)\s*[:\-–]?/i,
  /(?:אני\s+שמתי|שמתי\s+במקום|השתמשתי\s+ב|אפשר\s+להחליף|ניתן\s+להחליף|במקום\s+[^,.]{2,25}\s+(?:אפשר|ניתן|שמתי))/i,
  /(?:אפשר\s+לעשות\s+את\s+זה|אפשר\s+להוסיף|ניתן\s+להוסיף|אפשר\s+גם|אפשר\s+בלי|אפשר\s+עם)/i,
  /(?:לא\s+צריכים?\s+להיות|אין\s+צורך\s+ב)/i,
  /(?:רק\s*לוודא|חשוב\s+לוודא|שימו\s+לב\s+ש|להיזהר\s+לא|שהוא\s+לא\s+מתייבש|שלא\s+יתייבש|שלא\s+יישרף)/i,
  /(?:מומלץ\s+להגיש|אפשר\s+להגיש|ניתן\s+להגיש|נשמר(?:ת|ים|ות)?\s+(?:במקרר|במקפיא|בקופסה)|מחזיק\s+מעמד)/i,
];

const STOP_CLAUSE_RE =
  /\s+(?:ולבשל|לבשל|ולערבב|לערבב|ולטגן|לטגן|ולאפות|לאפות|ולכסות|לכסות|ולהרתיח|להרתיח|ולצנן|לצנן|להגיש|מגישים|על\s+אש|למשך|עד\s+ש|כדי\s+ש|בתנור|בסיר|במחבת)\b.*$/i;

const UNIT_WORDS =
  '(?:כוסות|כוס|כפות|כף|כפיות|כפית|גרם|גרמים|ג׳|ג\'|קילו|ק"ג|קג|מ"ל|מל|ליטר|חבילות|חבילה|חב׳|שקיות|שקית|קופסאות|קופסת|קופסה|פחיות|פחית|יחידות|יחידה|יח׳|פרוסות|פרוסה|שיני|שיניים|שן|ענפי|ענף|צרור|קורט|קמצוץ|קמצוצים|חופן|גביעי|גביע|מיכל|מיכלי|קוביות|מקלות|cups?|tbsp|tablespoons?|tsp|teaspoons?|grams?|gr|g|kg|kilograms?|ml|milliliters?|liters?|l|oz|ounces?|lbs?|pounds?|pinch|pinches|cloves?|cans?|packages?|slices?|pieces?)';

const NUMBER_WORDS =
  '(?:-?\\d+(?:[.,]\\d+)?\\s+(?:וחצי|and\\s+a\\s+half)|(?:אחד|אחת|שניים|שתיים|שלושה|שלוש|ארבעה|ארבע|חמישה|חמש|שישה|שש|שבעה|שבע|שמונה|תשעה|תשע|עשרה|עשר)\\s+וחצי|(?:one|two|three|four|five|six|seven|eight|nine|ten)\\s+and\\s+a\\s+half|-?\\d+\\s*[½⅓⅔¼¾⅛]|-?\\d+(?:[.,/]\\d+)?|[½⅓⅔¼¾⅛]|אחד\\s+וחצי|אחת\\s+וחצי|חצי|רבע|שליש|שלושת\\s+רבעי|שלושה\\s+רבעים|שני\\s+שלישים|שני\\s+שליש|אחד|אחת|שניים|שתיים|שני|שתי|שלוש|שלושה|ארבע|ארבעה|חמש|חמישה|שש|שישה|שבע|שבעה|שמונה|תשע|תשעה|עשר|עשרה|half|quarter|third|one|two|three|four|five|six|seven|eight|nine|ten)';

const STANDALONE_EQUIPMENT_RE =
  /^(?:(?:תנור|קיסם|קיסמים|סכין|סכינים|רשת(?:\s+(?:צינון|קירור|אפייה))?|תבנית|תבניות|סיר|סירים|מחבת|מחבתות|קערה|קערות|קערת|מטרפה|מטרפות|לקקן|מרית|כף\s+עץ|מערוך|פומפייה|מסננת|קרש\s+חיתוך|מיקסר|בלנדר|מעבד\s+מזון|נייר\s+אפייה|נייר\s+סופג|רדיד\s+אלומיניום|baking\s+(?:pan|dish|sheet|tray)s?|frying\s+pan|skillet|bowl|whisk|spatula|rolling\s+pin)(?:\s+[א-ת0-9*xX×"'-]+){0,5}|\d{2}\s*[*xX×]\s*\d{2}(?:\s*ס"מ)?)$/i;

export function normalizeNumberSpacing(text: string): string {
  return text
    .replace(/([0-9½⅓⅔¼¾⅛])([א-ת])/g, '$1 $2')
    .replace(/([א-ת])([0-9])/g, '$1 $2')
    .replace(/([½⅓⅔¼¾⅛])([A-Za-z])/g, '$1 $2');
}

function normalizeDupKey(line: string): string {
  return line
    .replace(/^#{1,6}\s*/, '')
    .replace(/^[^\p{L}\p{N}]+/u, '')
    .replace(/^(?:מתכון\s+ל|הערה|הערות|טיפ|טיפים)\s*[:\-–]?\s*/i, '')
    .replace(/["'״׳.,:;!?()\[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function extractRecipeYield(rawText: string): string {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const labeled = rawText.match(
    /(?:^|\n)\s*(?:מספר\s+)?(?:מנות|סועדים|כמות|תפוקה)\s*:\s*((?:כ-?\s*)?\d+(?:\s*[-–]\s*\d+)?\s*(?:לביבות|קציצות|עוגיות|מאפינס|פנקייקים|לחמניות|בורקסים|כדורים|יחידות|מנות|סועדים)?)/i
  );
  if (labeled) {
    const val = labeled[1].replace(/\s+/g, ' ').trim();
    return /(?:לביבות|קציצות|עוגיות|מאפינס|פנקייקים|לחמניות|בורקסים|כדורים|יחידות|מנות|סועדים)$/.test(val)
      ? val
      : val.replace(/\s+/g, '') + ' מנות';
  }
  // "כ-25 לביבות כתיבה" / "כ־25 לביבות" — תפוקה, לא מצרך
  const approxYield = rawText.replace(/\u05BE/g, '-').match(
    /(?:^|[\n:])\s*(כ-\s*\d+(?:\s*[-–]\s*\d+)?\s+(?:לביבות|קציצות|עוגיות|מאפינס|פנקייקים|לחמניות|בורקסים|כדורים|יחידות|מנות|סועדים))/i
  );
  if (approxYield) return approxYield[1].replace(/\s+/g, ' ').trim();
  const labeledEn = rawText.match(/(?:^|\n)\s*(?:servings?|serves|yield)\s*:\s*(\d+(?:\s*[-–]\s*\d+)?\s*(?:servings?)?)/i);
  if (labeledEn) return labeledEn[1].replace(/\s+/g, ' ').trim();
  const servesEn = rawText.match(/\bserves\s+(\d+(?:\s*[-–]\s*\d+)?)\b/i);
  if (servesEn) return servesEn[1].replace(/\s+/g, '') + ' servings';

  const yieldPatterns: RegExp[] = [
    /(?:מהכמות\s+הזאת\s+(?:אמורות\s+לצאת|יוצאות|יוצאים)\s*)((?:כ-?|בסביבות\s+)?\d+(?:\s*[-–]\s*\d+)?\s+[א-ת"']{2,20})/i,
    /(?:כמות\s*:?\s*|מתאים\s+ל[-\s]?|מספיק\s+ל[-\s]?|ל[-\s]?)((?:כ-?|בסביבות\s+)?\d+(?:\s*[-–]\s*\d+)?\s+(?:מנות|מנה|סועדים|יחידות|לביבות|קציצות|עוגיות|מאפינס|פנקייקים|כדורים|פרוסות|לחמניות|בורקסים|כיסונים|קרפים|וופלים))/i,
    /(?:^|[\s:(-])((?:כ-?|בסביבות\s+)?\d+(?:\s*[-–]\s*\d+)?\s+(?:מנות|מנה|סועדים|לביבות|קציצות|עוגיות|מאפינס|פנקייקים|לחמניות|בורקסים))(?![א-ת])/i,
    /(?:^|[\s:(-])(תבנית\s+(?:אינגליש\s+קייק|עגולה|מלבנית|מרובעת)(?:\s+(?:אחת|24|26|28))?)(?![א-ת0-9])/i,
    /\b(\d+(?:\s*[-–]\s*\d+)?\s+(?:servings?|portions?|cookies?|muffins?|pancakes?))\b/i,
  ];

  for (const line of lines) {
    for (const re of yieldPatterns) {
      const m = line.match(re);
      if (m && m[1]) {
        const res = m[1].replace(/[.,;:!?]+$/, '').replace(/\s+/g, ' ').trim();
        if (res.length >= 4 && res.length <= 36) {
          return res;
        }
      }
    }
  }
  return '';
}

export function extractRecipeServings(rawText: string): number | undefined {
  const yieldText = extractRecipeYield(rawText);
  if (/^תבנית/.test(yieldText)) return undefined;
  const m = yieldText.match(/(\d+)/);
  if (!m) return undefined;
  const n = Number(m[1]);
  return Number.isFinite(n) && n > 0 && n <= 1000 ? n : undefined;
}

export function extractRecipeTimes(rawText: string): {
  prepTimeText?: string;
  cookTimeText?: string;
  totalTimeText?: string;
} {
  const find = (labels: string): string | undefined => {
    const re = new RegExp(
      '(?:^|\\n)\\s*(?:' + labels + ')\\s*:\\s*([^\\n]{2,40})',
      'i'
    );
    const m = rawText.match(re);
    if (!m) return undefined;
    const val = m[1].replace(/[.,;]+$/, '').replace(/\s+/g, ' ').trim();
    return /\d/.test(val) ? val : undefined;
  };
  const prepTimeText = find('זמן\\s+הכנה|prep(?:aration)?\\s+time');
  const cookTimeText = find('זמן\\s+(?:אפייה|אפיה|בישול|צלייה|טיגון)|cook(?:ing)?\\s+time|bake\\s+time');
  let totalTimeText = find('זמן\\s+(?:כולל|כללי|הכנה\\s+כולל)|סה"כ\\s+זמן|total\\s+time');
  if (!totalTimeText && prepTimeText && cookTimeText) {
    const mins = (t: string) => {
      const h = t.match(/(\d+(?:[.,]\d+)?)\s*(?:שעות|שעה|hours?|hrs?)/i);
      const mm = t.match(/(\d+(?:[.,]\d+)?)\s*(?:דקות|דקה|minutes?|mins?)/i);
      return (h ? Number(h[1].replace(',', '.')) * 60 : 0) + (mm ? Number(mm[1].replace(',', '.')) : 0);
    };
    const total = mins(prepTimeText) + mins(cookTimeText);
    if (total > 0) totalTimeText = Math.round(total) + ' דקות';
  }
  return { prepTimeText, cookTimeText, totalTimeText };
}

export function cleanOcrNoise(rawText: string): string {
  const lines = rawText
    .replace(/\u05BE/g, '-')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) =>
      line
        .replace(/(?:⏱️?\s*)?(?:הפעל|השהה|אפס|סגור)?\s*טיימר\s*(?:\([^)]*\))?\s*(?:טיימר\s*פועל\s*:?\s*(?:\d{1,2}:\d{2}|\d{2})?)?/gi, ' ')
        .replace(/טיימר\s*פועל\s*:?\s*(?:\d{1,2}:\d{2}|\d{2})?/gi, ' ')
        .replace(/\b\d{1,2}:\d{2}\b/g, ' ')
        .replace(/^00\s+(?=[א-ת])/g, '')
        .replace(/^(?:###\s*)?(?:טיימר\s*)?פועל\s*:?\s*(?:\d{1,2}:\d{2}|\d{2})?$/gi, '')
        .replace(/\b\d{1,3}%\b/g, ' ')
        .replace(/#[א-תa-zA-Z0-9_]+/g, ' ')
        .replace(/@[a-zA-Z0-9_.]+/g, ' ')
        .replace(/[|¦~_=^<>«»●▪▫■□◆◇★☆♦♣♠♥❤🙈😍😋🤤👌👍🙏🔥✨\\]/g, ' ')
        .replace(/([א-ת]{2,})7(?=\s|$|[.,])/g, '$1')
        .replace(/([א-ת])1([א-ת])/g, '$1י$2')
        .replace(/([א-ת])0([א-ת])/g, '$1ס$2')
        .replace(/\bרקלוודא\b/g, 'רק לוודא')
        .replace(/\bתפוא\b/g, 'תפו"א')
        .replace(/([א-ת])\.([א-ת])/g, '$1 $2')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter((line) => {
      if (!line) return false;
      if (SOCIAL_FLUFF_RE.test(line)) return false;
      if (/^0?\d{1,2}$/.test(line)) return true;
      const letters = (line.match(/[א-תa-zA-Z]/g) || []).length;
      const digits = (line.match(/\d/g) || []).length;
      if (letters < 2 && digits === 0) return false;
      return true;
    });

  return lines.join('\n');
}

function splitCombinedIngredientLines(items: string[]): string[] {
  items = expandGroupHeadingLines(items);
  const result: string[] = [];
  const startQtyRe = new RegExp(
    '^(?:' + NUMBER_WORDS + '|' + UNIT_WORDS + '|שני\\s+שליש|שלושה\\s+רבעים|שלושת\\s+רבעי|קמצוץ)(?:\\s|$)',
    'i'
  );

  for (const item of items) {
    if (item.includes(',')) {
      const hasTrailingOptional = /\(?\s*לא\s+חובה\s*\)?\s*$/i.test(item);
      const baseItem = hasTrailingOptional
        ? item.replace(/\s*\(?\s*לא\s+חובה\s*\)?\s*$/i, '').trim()
        : item;
      const parts = baseItem
        .split(/\s*,\s*/)
        .map((p) => p.trim())
        .filter(Boolean);
      if (parts.length >= 2 && parts.every((p) => startQtyRe.test(p) && p.length >= 4)) {
        result.push(...parts.map((p) => (hasTrailingOptional ? p + ' (לא חובה)' : p)));
        continue;
      }
    }
    result.push(item);
  }
  return result;
}

function isEquipmentSpecLine(line: string): boolean {
  const clean = cleanRecipeLinePrefix(line).replace(/^\d+[.)](?!\d)\s+/, '').trim();
  if (!clean || clean.length > 120) return false;
  if (STANDALONE_EQUIPMENT_RE.test(clean)) return true;

  const startsWithTool = new RegExp(
    '^(?:' +
      NUMBER_WORDS +
      '\\s+)?(?:תנור|קיסם|סכין|סכינים|רשת|תבנית|תבניות|סיר|סירים|מחבת|מחבתות|קערה|קערות|קערת|מטרפה|בלון\\s+הקצפה|לקקן|מערוך|פומפייה|מסננת|קרש\\s+חיתוך|מיקסר|בלנדר|מעבד\\s+מזון|נייר\\s+אפייה|נייר\\s+סופג|רדיד\\s+אלומיניום|מרית|כף\\s+עץ)(?![א-ת])',
    'i'
  ).test(clean);

  const hasActiveCookingVerb =
    /(?:להקציף|מקציפים|לערבב|מערבבים|לאפות|אופים|לטגן|מטגנים|לבשל|מבשלים|להרתיח|מרתיחים|לשפוך|שופכים|לצקת|יוצקים|להוסיף|מוסיפים|להניח\s+את|לשים\s+את|לחמם|מחממים|לחתוך|חותכים|לקצוץ|קוצצים)/i.test(
      clean
    );

  return startsWithTool && !hasActiveCookingVerb;
}

function isNoteText(text: string): boolean {
  const t = text.trim();
  if (t.length < 7) return false;
  if (SOCIAL_FLUFF_RE.test(t)) return false;
  const startsWithIngredientQty = new RegExp(
    '^(?:' + NUMBER_WORDS + '|' + UNIT_WORDS + '|שני\\s+שליש|שלושה\\s+רבעים|שלושת\\s+רבעי|קמצוץ|מלח|פלפל)\\b',
    'i'
  ).test(t);
  if (startsWithIngredientQty && /\(?\s*לא\s+חובה\s*\)?/i.test(t) && t.length <= 110) {
    return false;
  }
  return NOTE_PATTERNS.some((re) => re.test(t));
}

function looksLikeStructuredItemLine(line: string): boolean {
  const clean = cleanRecipeLinePrefix(line).trim();
  if (!clean) return false;
  if (/^0?\d{1,2}$/.test(clean)) return true;
  if (/^(?:\d+[.)](?!\d)\s+|[*•]\s*|-\s+)/.test(line)) return true;
  if (new RegExp('^' + NUMBER_WORDS + '(?:\\s|$|/|[*xX×]|' + UNIT_WORDS + ')', 'i').test(clean)) return true;
  if (new RegExp('^' + UNIT_WORDS + '(?:\\s|$)', 'i').test(clean)) return true;
  if (STANDALONE_EQUIPMENT_RE.test(clean)) return true;
  if (/^(?:ה?מצרכים|ה?מרכיבים|רכיבים|חומרים|כלים|ציוד|כלים וציוד|אופן ההכנה|אופן הכנה|שלבי ההכנה|שלבי הכנה|הוראות הכנה|הערות|טיפים|ingredients?|instructions?|directions?|steps?|method)\s*:?/i.test(clean)) return true;
  if (splitStepHeadingAndBody(clean).heading !== null) return true;
  return false;
}

const ACTION_START_RE =
  /^(?:להוסיף|מוסיפים|לערבב|מערבבים|לטגן|מטגנים|לבשל|מבשלים|לאפות|אופים|מחממים|לחמם|טורפים|לטרוף|מקפלים|לקפל|מקציפים|להקציף|יוצקים|לצקת|מעבירים|להעביר|מניחים|להניח|מכניסים|להכניס|ממיסים|להמיס|לשים|ללוש|מרדדים|לרדד|חותכים|לחתוך|קוצצים|לקצוץ|מגישים|להגיש|אפשר|ניתן|רק\s+לוודא|לא\s+צריך|לא\s+צריכים|הערה|טיפ|אני\s+שמתי|במקום|preheat|mix|stir|add|bake|boil|fry|whisk|chop|slice|cool|pour|knead|simmer|beat|fold|combine)(?=\s|[.,!?;:]|$)/i;

function mergeStoryLines(lines: string[]): string[] {
  const merged: string[] = [];
  let inStepsBlock = false;
  const stepHeaderRe = /^(?:אופן ההכנה|אופן הכנה|הכנה|שלבי ההכנה|שלבי הכנה|הוראות הכנה|הוראות|instructions?|directions?|steps?|method)\s*:?\s*$/i;
  const ingHeaderRe = /^(?:ה?מצרכים|ה?מרכיבים|רכיבים|חומרים|ingredients?)\s*:?\s*$/i;

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;

    if (ingHeaderRe.test(line)) {
      inStepsBlock = false;
      merged.push(line);
      continue;
    }
    if (stepHeaderRe.test(line)) {
      inStepsBlock = true;
      merged.push(line);
      continue;
    }

    if (merged.length === 0) {
      merged.push(line);
      continue;
    }

    if (inStepsBlock || ACTION_START_RE.test(line)) {
      inStepsBlock = true;
      merged.push(line);
      continue;
    }

    const prev = merged[merged.length - 1];
    const prevEndsPunct = /[.!?]$/.test(prev);
    const prevIsHeader = /:$/.test(prev) && prev.length <= 45;
    const prevIsStructured = looksLikeStructuredItemLine(prev);
    const currIsStructured = looksLikeStructuredItemLine(line);
    const currStartsAction = ACTION_START_RE.test(line);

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
      .split(/(?=\b(?:אפשר\s+להוסיף|אפשר\s+להחליף|אני\s+שמתי|במקום\s+[א-ת]+\s+אפשר|לא\s+צריכים?\s+להיות|רק\s+לוודא)\b)/)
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
      .replace(/^[•*▪▫,.;:]+\s*/, '')
      .replace(/^-\s+/, '')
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
    // מנות/זמן אינם מצרכים ("4 מנות" נשמר בשדה servings)
    if (/^\d+(?:\s*[-–]\s*\d+)?\s+(?:מנות|מנה|סועדים|servings?)\s*$/i.test(item)) return;
    if (/^(?:מנות|סועדים|servings?)\s*:/i.test(item)) return;
    if (/\b(?:דקות|דקה|שעה|שעות|מעלות|אש|סיר|תבנית|מחבת|תנור|לפי\s+הצורך|minutes?|hours?|degrees?)\b/i.test(item)) return;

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
      '\\s+[א-תa-zA-Z0-9/"\'-]+(?:\\s+[א-תa-zA-Z0-9/"\'-]+){0,3})',
    'gi'
  );

  const countNounRegex = new RegExp(
    '(?:^|[\\s,;(])(' +
      NUMBER_WORDS +
      '\\s*(?:[*xX×]\\s*)?(?!דקות|דקה|שעות|שעה|שניות|שנייה|מעלות|פעמים|חלקים|שלבים|מנות|מנה|סועדים|minutes?|hours?|seconds?|degrees?|servings?)[א-תa-zA-Z"\']{2,}(?:\\s+[א-תa-zA-Z"\']{2,}){0,2})',
    'gi'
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

  // \b לא עובד סביב עברית ב-JS, וכלים מופיעים עם תחיליות (בקערה, לתבנית, במחבת).
  // לכן גבול ידני: תחילת שורה/רווח/פיסוק + תחילית אפשרית, ולא אות עברית אחרי הכלי.
  const hebrewPatterns: Array<{ body: string; fallbackLabel?: string }> = [
    { body: 'תנור', fallbackLabel: 'תנור' },
    { body: 'קיסם', fallbackLabel: 'קיסם' },
    { body: 'סכין(?:\\s+(?:חדה|גדולה|לחם|שף))?' },
    { body: 'סכינים', fallbackLabel: 'סכין' },
    { body: 'רשת\\s+(?:צינון|קירור|אפייה)', fallbackLabel: 'רשת צינון' },
    { body: 'סיר\\s+(?:רחב\\s+ושטוח|רחב|גדול|בינוני|קטן|לחץ|סוטאז\'|סוטאז)' },
    { body: 'סיר', fallbackLabel: 'סיר' },
    { body: 'מחבת\\s+(?:רחבה|גדולה|פסים|נון-סטיק|עמוקה)' },
    { body: 'מחבת', fallbackLabel: 'מחבת' },
    { body: 'תבנית\\s+(?:אפייה|אינגליש\\s+קייק|עגולה|מלבנית|מרובעת|תנור|שקעים|קפיצית)(?:\\s*\\d+\\s*[*xX×]\\s*\\d+|\\s+\\d+)?' },
    { body: 'תבנית\\s*\\d+\\s*[*xX×]\\s*\\d+(?:\\s*ס"מ)?' },
    { body: 'תבנית', fallbackLabel: 'תבנית' },
    { body: 'קערת\\s+(?:ערבוב|מיקסר|הגשה)', fallbackLabel: 'קערה' },
    { body: 'קערה', fallbackLabel: 'קערה' },
    { body: 'נייר\\s+אפייה', fallbackLabel: 'נייר אפייה' },
    { body: 'נייר\\s+סופג', fallbackLabel: 'נייר סופג' },
    { body: 'רדיד\\s+אלומיניום', fallbackLabel: 'רדיד אלומיניום' },
    { body: 'ניילון\\s+נצמד', fallbackLabel: 'ניילון נצמד' },
    { body: 'מטרפה', fallbackLabel: 'מטרפה' },
    { body: 'לקקן', fallbackLabel: 'לקקן' },
    { body: 'מערוך', fallbackLabel: 'מערוך' },
    { body: 'פומפייה', fallbackLabel: 'פומפייה' },
    { body: 'מגרדת', fallbackLabel: 'מגרדת' },
    { body: 'מסננת', fallbackLabel: 'מסננת' },
    { body: 'קרש\\s+חיתוך', fallbackLabel: 'קרש חיתוך' },
    { body: 'מיקסר', fallbackLabel: 'מיקסר' },
    { body: 'בלנדר(?:\\s+מוט)?' },
    { body: 'מעבד\\s+מזון', fallbackLabel: 'מעבד מזון' },
  ];

  const addLabel = (label: string) => {
    const clean = label.replace(/\s+/g, ' ').trim();
    if (!clean || seen.has(clean)) return;
    const hasMoreSpecific = Array.from(seen).some((existing) => existing.startsWith(clean + ' '));
    if (hasMoreSpecific) return;
    seen.add(clean);
    found.push(clean);
  };

  for (const p of hebrewPatterns) {
    const regex = new RegExp('(?:^|[\\s,.;:()\\-])(?:[ובלמה]{1,2})?(' + p.body + ')(?![א-ת])', 'g');
    let m: RegExpExecArray | null;
    while ((m = regex.exec(text)) !== null) {
      addLabel(p.fallbackLabel || m[1] || m[0]);
    }
  }

  const englishPatterns: Array<{ regex: RegExp; label: string }> = [
    { regex: /\bbaking\s+(?:pan|dish|sheet|tray)s?\b/gi, label: 'תבנית אפייה' },
    { regex: /\bparchment\s+paper\b/gi, label: 'נייר אפייה' },
    { regex: /\brolling\s+pin\b/gi, label: 'מערוך' },
    { regex: /\bfood\s+processor\b/gi, label: 'מעבד מזון' },
    { regex: /\bbowls?\b/gi, label: 'קערה' },
    { regex: /\bwhisks?\b/gi, label: 'מטרפה' },
    { regex: /\bspatulas?\b/gi, label: 'לקקן' },
    { regex: /\bskillets?\b/gi, label: 'מחבת' },
    { regex: /\bfrying\s+pans?\b/gi, label: 'מחבת' },
    { regex: /\bpans?\b/gi, label: 'תבנית' },
    { regex: /\bpots?\b/gi, label: 'סיר' },
    { regex: /\bmixers?\b/gi, label: 'מיקסר' },
    { regex: /\bblenders?\b/gi, label: 'בלנדר' },
    { regex: /\bstrainers?\b/gi, label: 'מסננת' },
    { regex: /\bgraters?\b/gi, label: 'פומפייה' },
    { regex: /\boven\b/gi, label: 'תנור' },
    { regex: /\btoothpicks?\b/gi, label: 'קיסם' },
    { regex: /\bknives\b|\bknife\b/gi, label: 'סכין' },
    { regex: /\b(?:wire|cooling)\s+rack\b/gi, label: 'רשת צינון' },
    { regex: /\bpaper\s+towels?\b/gi, label: 'נייר סופג' },
  ];
  if (/(?:^|[\s,.;:])(?:על|ל|מ)רשת(?![א-ת])/.test(text)) addLabel('רשת');

  for (const p of englishPatterns) {
    if (p.regex.test(text)) addLabel(p.label);
  }

  return found;
}

function splitStepParagraphIntoActions(paragraph: string): string[] {
  const text = paragraph.trim();
  if (!text || text.startsWith('### ')) return text ? [text] : [];

  const sentences: string[] = [];
  let current = '';
  let parenDepth = 0;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '(' || ch === '[') parenDepth++;
    else if ((ch === ')' || ch === ']') && parenDepth > 0) parenDepth--;

    current += ch;

    if (parenDepth === 0 && (ch === '.' || ch === '!')) {
      const prevChar = i > 0 ? text[i - 1] : '';
      const nextChar = i + 1 < text.length ? text[i + 1] : '';
      const afterSpace = text.slice(i + 1).trimStart();

      const isDecimal = /\d/.test(prevChar) && /\d/.test(nextChar);
      const isShortAbbrev = /(?:^|\s)[א-ת]{1,2}\.$/.test(current.trim());

      if (!isDecimal && !isShortAbbrev && /\s/.test(nextChar) && afterSpace.length >= 8) {
        const trimmedSentence = current.trim();
        if (trimmedSentence) {
          sentences.push(trimmedSentence);
          current = '';
        }
      }
    }
  }

  if (current.trim()) {
    sentences.push(current.trim());
  }

  const merged: string[] = [];
  for (const s of sentences) {
    if (merged.length > 0 && s.length < 12) {
      merged[merged.length - 1] = merged[merged.length - 1] + ' ' + s;
    } else {
      merged.push(s);
    }
  }

  return merged.length > 0 ? merged : [text];
}

export function parseRecipeAndNotes(rawInput: string): SmartParsedRecipe {
  const cleaned = cleanOcrNoise(rawInput);
  const title = extractRecipeTitleFromText(cleaned);

  const rawLines = cleaned
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => Boolean(l) && !SOCIAL_FLUFF_RE.test(l));

  const explicitEquipment: string[] = [];
  const explicitNotes: string[] = [];
  const remainingLines: string[] = [];

  let activeCustomSection: 'none' | 'equipment' | 'notes' = 'none';
  const mainSectionHeaderRe = /^(?:ה?מצרכים(?:\s+(?:להכנת|ל|עבור)\s+.{1,50})?|ה?מרכיבים(?:\s+(?:להכנת|ל)\s+.{1,50})?|רכיבים|חומרים|אופן ההכנה|אופן הכנה|הכנה|שלבי ההכנה|שלבי הכנה|הוראות הכנה|איך\s+מכינים(?:\s+.{1,50})?|ingredients?|instructions?|directions?|steps?|method)\s*:?\s*\??\s*$/i;
  const equipHeaderRe = /^[^\p{L}#]*(?:#{1,6}\s*)?(?:כלים|ציוד|אביזרים)(?:\s+ו?ציוד)?(?:\s+נדרש(?:ים)?)?\s*:?\s*$/iu;
  // כותרת מקטע הערות בכל הניסוחים: "הערות וטיפים", "💡 הערות", "### Notes & Tips"
  const notesHeaderRe =
    /^[^\p{L}#]*(?:#{1,6}\s*)?(?:הערות\s*(?:ו|&|and)?\s*טיפים|טיפים\s*(?:ו|&|and)?\s*הערות|הערות(?:\s+(?:חשובות|נוספות|של\s+השף|למתכון))?|טיפים|הערה|טיפ|המלצות|שימו\s+לב|חשוב\s+לדעת|הערת\s+שף|notes?\s*(?:&|and)?\s*tips?|tips?\s*(?:&|and)?\s*notes?|notes?|tips?)\s*:?\s*$/iu;
  const inlineNotesRe =
    /^[^\p{L}#]*(?:#{1,6}\s*)?(הערות\s*(?:ו|&|and)?\s*טיפים|טיפים\s*(?:ו|&|and)?\s*הערות|הערות(?:\s+(?:חשובות|נוספות|של\s+השף|למתכון))?|טיפים|המלצות|שימו\s+לב|חשוב\s+לדעת|הערת\s+שף|notes?\s*(?:&|and)?\s*tips?|tips?\s*(?:&|and)?\s*notes?|notes|tips)\s*[:\-–]\s*(.+)$/iu;

  for (const line of rawLines) {
    const cleanNoBullet = cleanRecipeLinePrefix(line).trim();
    if (SOCIAL_FLUFF_RE.test(cleanNoBullet)) continue;

    if (equipHeaderRe.test(cleanNoBullet)) {
      activeCustomSection = 'equipment';
      continue;
    }
    const inlineEquip = cleanNoBullet.match(
      /^[^\p{L}#]*(?:#{1,6}\s*)?(?:כלים|ציוד|אביזרים)(?:\s+ו?ציוד)?(?:\s+נדרש(?:ים)?)?\s*[:\-–—]\s*(.+)$/iu
    );
    if (inlineEquip) {
      for (const tool of inlineEquip[1]
        .split(/[,،;•·]|\s+ו(?=[א-ת])/)
        .map((t) => t.trim().replace(/^[•\-*]\s*/, '').replace(/\.$/, '').trim())
        .filter(Boolean)) {
        if (!explicitEquipment.includes(tool)) explicitEquipment.push(tool);
      }
      continue;
    }
    if (notesHeaderRe.test(cleanNoBullet)) {
      activeCustomSection = 'notes';
      continue;
    }
    const inlineNotes = cleanNoBullet.match(inlineNotesRe);
    if (inlineNotes) {
      const noteText = inlineNotes[2].trim();
      if (noteText && !explicitNotes.includes(noteText)) explicitNotes.push(noteText);
      // כותרת מקטע ברבים: גם השורות הבאות הן הערות, לא שלבים
      activeCustomSection = 'notes';
      continue;
    }
    if (mainSectionHeaderRe.test(cleanNoBullet)) {
      activeCustomSection = 'none';
      remainingLines.push(line);
      continue;
    }

    if (activeCustomSection === 'equipment') {
      if (cleanNoBullet && !explicitEquipment.includes(cleanNoBullet)) {
        explicitEquipment.push(cleanNoBullet);
      }
      continue;
    }
    if (activeCustomSection === 'notes') {
      if (cleanNoBullet && !explicitNotes.includes(cleanNoBullet)) {
        explicitNotes.push(cleanNoBullet);
      }
      continue;
    }

    remainingLines.push(line);
  }

  const mergedLines = mergeStoryLines(expandGroupHeadingLines(remainingLines));
  const allSentences = splitIntoSentences(mergedLines);

  const notes: string[] = [...explicitNotes];
  const recipeSentences: string[] = [];

  for (const sentence of allSentences) {
    if (SOCIAL_FLUFF_RE.test(sentence)) continue;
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

  const standaloneTools: string[] = [...explicitEquipment];
  ingredients = ingredients.filter((ing) => {
    if (ing.startsWith('### ')) return true;
    const cleanIng = cleanRecipeLinePrefix(ing).replace(/^[^\p{L}\p{N}]+/u, '').trim();
    if (STANDALONE_EQUIPMENT_RE.test(cleanIng) || isEquipmentSpecLine(cleanIng)) {
      const formattedTool = /^\d{2}\s*[*xX×]\s*\d{2}/.test(cleanIng) ? 'תבנית ' + cleanIng : cleanIng;
      if (!standaloneTools.includes(formattedTool)) standaloneTools.push(formattedTool);
      return false;
    }
    return true;
  });

  if (steps.length === 0 && recipeSentences.length > 0) {
    for (const s of recipeSentences) {
      const cleanS = cleanRecipeLinePrefix(s.replace(/^\d+[.)](?!\d)\s+/, '')).trim();
      const groupSplitFallback = splitGroupHeadingIngredientLine(cleanS);
      if (groupSplitFallback) {
        ingredients.push(...groupSplitFallback);
        continue;
      }
      if (
        cleanS.length < 4 ||
        ingredients.includes(cleanS) ||
        cleanS === title ||
        /^-\s*\d+/.test(cleanS)
      ) {
        continue;
      }
      const split = splitStepHeadingAndBody(cleanS);
      if (split.heading) steps.push('### ' + split.heading);
      if (split.body) steps.push(split.body);
    }
  }

  const cleanedSteps: string[] = [];
  let inNotesSection = false;
  for (const rawStepLine of steps) {
    const cleanStepParagraph = cleanRecipeLinePrefix(
      rawStepLine.replace(/^\d+[.)](?!\d)\s+/, '')
    ).trim();
    if (!cleanStepParagraph || SOCIAL_FLUFF_RE.test(cleanStepParagraph)) continue;

    // כותרת הערות/טיפים בתוך השלבים (ייבוא/AI): מכאן והלאה הכול הערות,
    // בלי כותרת שלב כפולה ובלי להפוך את תוכן ההערות לשלבים
    if (notesHeaderRe.test(cleanStepParagraph)) {
      inNotesSection = true;
      continue;
    }
    const inlineStepNotes = cleanStepParagraph.match(inlineNotesRe);
    if (inlineStepNotes) {
      const noteText = inlineStepNotes[2].trim();
      if (noteText && !notes.includes(noteText)) notes.push(noteText);
      inNotesSection = true;
      continue;
    }
    if (inNotesSection) {
      const noteText = cleanStepParagraph.replace(/^#{1,6}\s*/, '').trim();
      if (noteText && !notes.includes(noteText)) notes.push(noteText);
      continue;
    }

    const groupSplitStep = splitGroupHeadingIngredientLine(cleanStepParagraph);
    if (groupSplitStep) {
      ingredients.push(...groupSplitStep);
      continue;
    }

    if (/^#{1,6}\s*/.test(cleanStepParagraph) ||
        /^(?:אופן\s+ההכנה|אופן\s+הכנה|instructions?|directions?|steps?|method)\s*:/i.test(cleanStepParagraph)) {
      const normalized = expandGroupHeadingLines([cleanStepParagraph]);
      cleanedSteps.push(...normalized);
      continue;
    }

    // מצרך בלי כמות שנפל לשלבים נשאר מצרך
    if (ingredients.length > 0 && isNoQuantityIngredientLine(cleanStepParagraph)) {
      if (!ingredients.includes(cleanStepParagraph)) ingredients.push(cleanStepParagraph);
      continue;
    }

    const actionSentences = splitStepParagraphIntoActions(cleanStepParagraph);
    for (const cleanStep of actionSentences) {
      if (SOCIAL_FLUFF_RE.test(cleanStep)) continue;
      if (isNoteText(cleanStep)) {
        const cleanNote = cleanStep
          .replace(/^(?:הערה|הערות|טיפ|טיפים|שימו לב|שים לב|שדרוג|המלצה)\s*[:\-–]\s*/i, '')
          .trim();
        if (cleanNote && !notes.includes(cleanNote)) {
          notes.push(cleanNote);
        }
        continue;
      }

      if (isEquipmentSpecLine(cleanStep)) {
        const toolsInLine = extractEquipmentFromText(cleanStep);
        if (toolsInLine.length > 0) {
          for (const t of toolsInLine) {
            if (!standaloneTools.some((existing) => existing === t || existing.startsWith(t + ' '))) {
              standaloneTools.push(t);
            }
          }
        } else if (!standaloneTools.includes(cleanStep)) {
          standaloneTools.push(cleanStep);
        }
        continue;
      }

      const cleanTimerStep = cleanRecipeLinePrefix(stripTimerUiArtifacts(cleanStep));
      if (cleanTimerStep) cleanedSteps.push(cleanTimerStep);
    }
  }

  steps = cleanedSteps.filter((line, idx, arr) => {
    if (!line.startsWith('### ')) return true;
    const next = arr[idx + 1];
    return Boolean(next && !next.startsWith('### '));
  });

  const detectedEquip = extractEquipmentFromText(
    recipeSentences.join('\n') + '\n' + steps.join('\n') + '\n' + notes.join('\n')
  );
  const equipment = standaloneTools.filter(
    (t) => !/^(?:###\s*)?(?:לציפוי|להגשה|למילוי|לבצק|לרוטב|למלית|לקישוט|לקרם)\s*:?$/.test(t.trim())
  );
  for (const eq of detectedEquip) {
    if (!equipment.some((existing) => existing === eq || existing.startsWith(eq + ' '))) {
      equipment.push(eq);
    }
  }

  ingredients = splitCombinedIngredientLines(ingredients).filter((item, idx, arr) => {
    if (!item.startsWith('### ')) return true;
    const next = arr[idx + 1];
    return Boolean(next && !next.startsWith('### '));
  });

  const normMainTitle = title.replace(/^["'״׳]+|["'״׳]+$/g, '').trim();
  if (normMainTitle) {
    steps = steps.filter((line) => {
      if (!line.startsWith('### ')) return true;
      const hText = line.replace(/^###\s+/, '').trim();
      return hText !== normMainTitle;
    });
  }

  // סינון־סוף אחד אחרי כל הדחיפות: כותרת/כלים/הערות לא מופיעים גם כמצרך או שלב,
  // ומונה המצרכים תואם את מה שנראה. תוכן לא נמחק — הוא נשאר במקומו הנכון.
  const titleKey = normalizeDupKey(title);
  const noteKeys = new Set(notes.map(normalizeDupKey).filter(Boolean));
  const sectionLabelRe = /^(?:ה?מצרכים|ה?מרכיבים|רכיבים|חומרים|אופן ההכנה|אופן הכנה|הכנה|שלבי ההכנה|הוראות הכנה|ingredients?|instructions?|directions?|steps?|method)\s*:?$/i;
  const seenIngredientKeys = new Set<string>();
  let currentGroupKey = '';
  ingredients = ingredients.filter((ing) => {
    if (sectionLabelRe.test(ing.replace(/^###\s*/, '').trim())) return false;
    // משפט פעולה בלי כמות שנפל למצרכים חוזר לשלבים, לא נספר כמצרך
    const ingClean = cleanRecipeLinePrefix(ing).trim();
    if (!ing.startsWith('### ') && ACTION_START_RE.test(ingClean) && !/^\d/.test(ingClean)) {
      if (!steps.some((st) => normalizeDupKey(st) === normalizeDupKey(ingClean))) steps.push(ingClean);
      return false;
    }
    const key = normalizeDupKey(ing);
    if (!key) return false;
    if (!ing.startsWith('### ') && (isAuthorOrMetaLine(ing) || isServingsMetaLine(ing) || isDescriptiveNonIngredientLine(ing))) return false;
    if (ing.startsWith('### ') && isServingsMetaLine(ing)) return false;
    if (ing.startsWith('### ')) {
      if (key === titleKey) return false;
      if (equipHeaderRe.test(ing.replace(/^###\s*/, ''))) return false;
      currentGroupKey = key;
      return true;
    }
    if (key === titleKey) return false;
    if (noteKeys.has(key)) return false;
    const cleanIng = cleanRecipeLinePrefix(ing).replace(/^[^\p{L}\p{N}]+/u, '').trim();
    if (STANDALONE_EQUIPMENT_RE.test(cleanIng) || isEquipmentSpecLine(cleanIng)) {
      if (!equipment.includes(cleanIng)) equipment.push(cleanIng);
      return false;
    }
    const scopedKey = currentGroupKey + '|' + key;
    if (seenIngredientKeys.has(scopedKey)) return false;
    seenIngredientKeys.add(scopedKey);
    return true;
  });
  const seenStepKeys = new Set<string>();
  steps = steps.filter((st) => {
    if (sectionLabelRe.test(st.replace(/^###\s*/, '').trim())) return false;
    if (!st.startsWith('### ') && (isAuthorOrMetaLine(st) || isServingsMetaLine(st))) return false;
    if (st.startsWith('### ') && isServingsMetaLine(st)) return false;
    const key = normalizeDupKey(st);
    if (!key) return false;
    if (key === titleKey) return false;
    if (!st.startsWith('### ') && noteKeys.has(key)) return false;
    if (st.startsWith('### ') && equipHeaderRe.test(st.replace(/^###\s*/, ''))) return false;
    if (seenStepKeys.has(key)) return false;
    seenStepKeys.add(key);
    return true;
  });
  // כותרת קבוצה בלי תוכן אחריה לא נשארת
  ingredients = ingredients.filter((item, idx, arr) => {
    if (!item.startsWith('### ')) return true;
    const next = arr[idx + 1];
    return Boolean(next && !next.startsWith('### '));
  });
  steps = steps.filter((item, idx, arr) => {
    if (!item.startsWith('### ')) return true;
    const next = arr[idx + 1];
    return Boolean(next && !next.startsWith('### '));
  });

  // כותרת הערות בלבד אינה הערה, ולא תופיע כמקטע ריק כפול
  const finalNotes = Array.from(
    new Map(
      notes
        .filter((n) => !notesHeaderRe.test(n.trim()))
        .map((n) => [normalizeDupKey(n), normalizeNumberSpacing(n)] as const)
    ).values()
  );

  const yieldText = extractRecipeYield(rawInput) || extractRecipeYield(cleaned);
  const servings = extractRecipeServings(rawInput) ?? extractRecipeServings(cleaned);
  const times = extractRecipeTimes(rawInput);
  const cleanedTimes = extractRecipeTimes(cleaned);

  return {
    title,
    yieldText,
    servings,
    prepTimeText: times.prepTimeText ?? cleanedTimes.prepTimeText,
    cookTimeText: times.cookTimeText ?? cleanedTimes.cookTimeText,
    totalTimeText: times.totalTimeText ?? cleanedTimes.totalTimeText,
    ingredients: ingredients.map(normalizeNumberSpacing),
    equipment: equipment.map(normalizeNumberSpacing),
    steps: steps.map(normalizeNumberSpacing),
    notes: finalNotes,
  };
}