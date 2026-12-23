import {
  extractRecipeFromText,
  extractRecipeTitleFromText,
  splitStepHeadingAndBody,
  stripTimerUiArtifacts,
} from './recipeEngine';

export interface SmartParsedRecipe {
  title: string;
  yieldText?: string;
  ingredients: string[];
  equipment: string[];
  steps: string[];
  notes: string[];
}

const SOCIAL_FLUFF_RE =
  /(?:שמרו\s+את\s+הפוסט|שמרו\s+למאוחר|שמרו\s+ושתפו|תייגו(?:\s+(?:חבר|חברה|חברים|מישהו))?|עקבו\s+אחרי|לינק[^\n]{0,24}בביו|הקישור[^\n]{0,24}בביו|קישור[^\n]{0,24}בביו|השאירו\s+תגובה|שתפו\s+בתגובות|בתיאבון!?|save\s+this(?:\s+post)?|link[^\n]{0,24}in\s+(?:my\s+)?bio|full\s+recipe\s+in\s+bio|follow\s+for\s+more|tag\s+a\s+friend)/i;

const NOTE_PATTERNS: RegExp[] = [
  /(?:מהכמות\s+הזאת|מהכמות\s+הזו|אמורות?\s+לצאת|אמור\s+לצאת|יוצאות?\s+בסביבות|יוצאים?\s+בסביבות|ניתן\s+להכפיל|אפשר\s+להכפיל|כמויות\s+לפי\s+הצורך|מתאים\s+ל(?:כ-?|בסביבות\s+)?\d+|מספיק\s+ל(?:כ-?|בסביבות\s+)?\d+)/i,
  /^(?:ה?שימוש\s+בכוס(?:ות)?\s+מידה|כוס(?:ות)?\s+מידה\s+(?:של\s+)?\d+|מידות\s+המתכון|המתכון\s+נמדד\s+בכוס)/i,
  /^(?:הערה|הערות|טיפ|טיפים|שימו לב|שים לב|שדרוג|המלצה|המלצות|בונוס|חשוב לדעת)\s*[:\-–]?/i,
  /(?:אני\s+שמתי|שמתי\s+במקום|השתמשתי\s+ב|אפשר\s+להחליף|ניתן\s+להחליף|במקום\s+[^,.]{2,25}\s+(?:אפשר|ניתן|שמתי))/i,
  /(?:אפשר\s+לעשות\s+את\s+זה|אפשר\s+להוסיף|ניתן\s+להוסיף|אפשר\s+גם|אפשר\s+בלי|אפשר\s+עם)/i,
  /(?:לא\s+צריכים?\s+להיות|אין\s+צורך\s+ב)/i,
  /(?:רק\s*לוודא|חשוב\s+לוודא|שימו\s+לב\s+ש|להיזהר\s+לא|שהוא\s+לא\s+מתייבש|שלא\s+יתייבש|שלא\s+יישרף)/i,
];

const STOP_CLAUSE_RE =
  /\s+(?:ולבשל|לבשל|ולערבב|לערבב|ולטגן|לטגן|ולאפות|לאפות|ולכסות|לכסות|ולהרתיח|להרתיח|ולצנן|לצנן|להגיש|מגישים|על\s+אש|למשך|עד\s+ש|כדי\s+ש|בתנור|בסיר|במחבת)\b.*$/i;

const UNIT_WORDS =
  '(?:כוסות|כוס|כפות|כף|כפיות|כפית|גרם|גרמים|ג׳|ג\'|קילו|ק"ג|קג|מ"ל|מל|ליטר|חבילות|חבילה|חב׳|שקיות|שקית|קופסאות|קופסת|קופסה|פחיות|פחית|יחידות|יחידה|יח׳|פרוסות|פרוסה|שיני|שיניים|שן|ענפי|ענף|צרור|קורט|קמצוץ|חופן|גביעי|גביע|מיכל|מיכלי|קוביות|מקלות|cups?|tbsp|tablespoons?|tsp|teaspoons?|grams?|gr|g|kg|kilograms?|ml|milliliters?|liters?|l|oz|ounces?|lbs?|pounds?|pinch|pinches|cloves?|cans?|packages?|slices?|pieces?)';

const NUMBER_WORDS =
  '(?:-?\\d+(?:[.,/]\\d+)?|[½⅓⅔¼¾⅛]|אחד\\s+וחצי|אחת\\s+וחצי|one\\s+and\\s+a\\s+half|two\\s+and\\s+a\\s+half|חצי|רבע|שליש|שלושת\\s+רבעי|שלושה\\s+רבעים|שני\\s+שלישים|שני\\s+שליש|אחד|אחת|שניים|שתיים|שני|שתי|שלוש|שלושה|ארבע|ארבעה|חמש|חמישה|שש|שישה|שבע|שבעה|שמונה|תשע|תשעה|עשר|עשרה|half|quarter|third|one|two|three|four|five|six|seven|eight|nine|ten)';

const STANDALONE_EQUIPMENT_RE =
  /^(?:(?:תבנית|סיר|מחבת|קערה|קערת|מטרפה|לקקן|מערוך|פומפייה|מסננת|קרש\s+חיתוך|מיקסר|בלנדר|מעבד\s+מזון|נייר\s+אפייה|רדיד\s+אלומיניום)(?:\s+[א-ת0-9*xX×"'-]+){0,5}|\d{2}\s*[*xX×]\s*\d{2}(?:\s*ס"מ)?)$/i;

export function extractRecipeYield(rawText: string): string {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const yieldPatterns: RegExp[] = [
    /(?:מהכמות\s+הזאת\s+(?:אמורות\s+לצאת|יוצאות|יוצאים)\s*)((?:כ-?|בסביבות\s+)?\d+(?:\s*[-–]\s*\d+)?\s+[א-ת"']{2,20})/i,
    /(?:כמות\s*:?\s*|מתאים\s+ל[-\s]?|מספיק\s+ל[-\s]?|ל[-\s]?)((?:כ-?|בסביבות\s+)?\d+(?:\s*[-–]\s*\d+)?\s+(?:מנות|מנה|סועדים|יחידות|לביבות|קציצות|עוגיות|מאפינס|פנקייקים|כדורים|פרוסות|לחמניות|בורקסים|כיסונים|קרפים|וופלים))/i,
    /\b((?:כ-?|בסביבות\s+)?\d+(?:\s*[-–]\s*\d+)?\s+(?:מנות|מנה|סועדים|לביבות|קציצות|עוגיות|מאפינס|פנקייקים|לחמניות|בורקסים))\b/i,
    /\b(תבנית\s+(?:אינגליש\s+קייק|עגולה|מלבנית|מרובעת)(?:\s+(?:אחת|24|26|28))?)\b/i,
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

export function cleanOcrNoise(rawText: string): string {
  const lines = rawText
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
  const clean = line.replace(/^[•*–—]+\s*/, '').replace(/^-\s+/, '').replace(/^\d+[.)](?!\d)\s+/, '').trim();
  if (!clean || clean.length > 120) return false;
  if (STANDALONE_EQUIPMENT_RE.test(clean)) return true;

  const startsWithTool = new RegExp(
    '^(?:' +
      NUMBER_WORDS +
      '\\s+)?(?:תבנית|תבניות|סיר|סירים|מחבת|מחבתות|קערה|קערות|קערת|מטרפה|בלון\\s+הקצפה|לקקן|מערוך|פומפייה|מסננת|קרש\\s+חיתוך|מיקסר|בלנדר|מעבד\\s+מזון|נייר\\s+אפייה|רדיד\\s+אלומיניום)\\b',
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
  const clean = line.replace(/^[•*–—]+\s*/, '').replace(/^-\s+/, '').trim();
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
      '\\s*(?:[*xX×]\\s*)?(?!דקות|דקה|שעות|שעה|שניות|שנייה|מעלות|פעמים|חלקים|שלבים|minutes?|hours?|seconds?|degrees?)[א-תa-zA-Z"\']{2,}(?:\\s+[א-תa-zA-Z"\']{2,}){0,2})',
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
    const regex = new RegExp('(?:^|[\\s,.;:()\\-])(?:[בלמהו])?(' + p.body + ')(?![א-ת])', 'g');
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
  ];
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
  const mainSectionHeaderRe = /^(?:ה?מצרכים|ה?מרכיבים|רכיבים|חומרים|אופן ההכנה|אופן הכנה|הכנה|שלבי ההכנה|שלבי הכנה|הוראות הכנה|ingredients?|instructions?|directions?|steps?|method)\s*:?\s*$/i;
  const equipHeaderRe = /^(?:כלים|ציוד|כלים וציוד|equipment|tools)\s*:?\s*$/i;
  const notesHeaderRe = /^(?:הערות|טיפים|המלצות|notes?|tips?)\s*:?\s*$/i;

  for (const line of rawLines) {
    const cleanNoBullet = line.replace(/^[•*–—]+\s*/, '').replace(/^-\s+/, '').trim();
    if (SOCIAL_FLUFF_RE.test(cleanNoBullet)) continue;

    if (equipHeaderRe.test(cleanNoBullet)) {
      activeCustomSection = 'equipment';
      continue;
    }
    if (notesHeaderRe.test(cleanNoBullet)) {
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

  const mergedLines = mergeStoryLines(remainingLines);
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
    const cleanIng = ing.replace(/^[•*–—]+\s*/, '').replace(/^-\s+/, '').trim();
    if (STANDALONE_EQUIPMENT_RE.test(cleanIng) || isEquipmentSpecLine(cleanIng)) {
      const formattedTool = /^\d{2}\s*[*xX×]\s*\d{2}/.test(cleanIng) ? 'תבנית ' + cleanIng : cleanIng;
      if (!standaloneTools.includes(formattedTool)) standaloneTools.push(formattedTool);
      return false;
    }
    return true;
  });

  if (steps.length === 0 && recipeSentences.length > 0) {
    for (const s of recipeSentences) {
      const cleanS = s.replace(/^\d+[.)](?!\d)\s+/, '').trim();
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
  for (const rawStepLine of steps) {
    const cleanStepParagraph = rawStepLine.replace(/^\d+[.)](?!\d)\s+/, '').trim();
    if (!cleanStepParagraph || SOCIAL_FLUFF_RE.test(cleanStepParagraph)) continue;

    if (cleanStepParagraph.startsWith('### ')) {
      cleanedSteps.push(cleanStepParagraph);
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

      const cleanTimerStep = stripTimerUiArtifacts(cleanStep);
      if (cleanTimerStep) cleanedSteps.push(cleanTimerStep);
    }
  }

  steps = cleanedSteps.filter((line, idx, arr) => {
    if (!line.startsWith('### ')) return true;
    const next = arr[idx + 1];
    return Boolean(next && !next.startsWith('### '));
  });

  const detectedEquip = extractEquipmentFromText(recipeSentences.join('\n'));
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

  const yieldText = extractRecipeYield(rawInput);

  return {
    title,
    yieldText,
    ingredients,
    equipment,
    steps,
    notes,
  };
}