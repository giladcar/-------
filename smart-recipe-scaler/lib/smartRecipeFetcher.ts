import { lookup } from 'node:dns/promises';
import {
  extractEquipmentFromText,
  extractRecipeServings,
  extractRecipeTimes,
  parseRecipeAndNotes,
} from './smartRecipeParser';
import {
  cleanDetectedRecipeTitle,
  cleanRecipeLinePrefix,
  expandGroupHeadingLines,
  splitGroupHeadingIngredientLine,
} from './recipeEngine';

export interface ExtractedRecipePayload {
  title: string;
  ingredients: string[];
  steps: string[];
  equipment: string[];
  notes: string[];
  sourceMethod?: string;
  yieldText?: string;
  servings?: number;
  prepTimeText?: string;
  cookTimeText?: string;
  totalTimeText?: string;
  imageUrl?: string;
  sourceUrl?: string;
}

export type RecipeFetchErrorKind = 'invalid' | 'not_found' | 'blocked' | 'network';
export class RecipeFetchError extends Error {
  kind: RecipeFetchErrorKind;
  constructor(kind: RecipeFetchErrorKind, message: string) {
    super(message);
    this.kind = kind;
  }
}

function isPrivateOrReservedIp(ip: string): boolean {
  const clean = ip.toLowerCase().replace(/^\[|\]$/g, '');
  if (clean.includes(':')) {
    if (clean === '::1' || clean === '::') return true;
    if (/^fe[89ab]/.test(clean) || /^f[cd]/.test(clean) || clean.startsWith('ff')) return true;
    if (clean.startsWith('2001:db8')) return true;
    const mapped = clean.match(/::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateOrReservedIp(mapped[1]);
    return false;
  }
  const parts = clean.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = parts;
  return (
    a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 0 || b === 2 || b === 88 || b === 168)) ||
    (a === 198 && (b === 18 || b === 19 || b === 51)) ||
    (a === 203 && b === 0)
  );
}

export function assertPublicHttpUrl(raw: string): URL {
  let url: URL;
  try { url = new URL(raw.replace(/\s+/g, '')); } catch {
    throw new RecipeFetchError('invalid', 'כתובת הקישור אינה תקינה. ודא שהיא מתחילה ב-http:// או https://');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new RecipeFetchError('invalid', 'הקישור חייב להתחיל ב-http:// או https://');
  }
  if (url.username || url.password) {
    throw new RecipeFetchError('invalid', 'קישור עם שם משתמש או סיסמה אינו נתמך.');
  }
  if (url.port && url.port !== '80' && url.port !== '443') {
    throw new RecipeFetchError('invalid', 'הקישור משתמש בפורט לא סטנדרטי ואינו נתמך.');
  }
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') ||
      host.endsWith('.internal') || host === 'metadata.google.internal' || host === 'metadata') {
    throw new RecipeFetchError('invalid', 'הקישור מצביע לכתובת פנימית ואינו נתמך.');
  }
  if (/^\d+$/.test(host) || /^0x[0-9a-f]+$/i.test(host)) {
    throw new RecipeFetchError('invalid', 'כתובת IP מקודדת אינה נתמכת.');
  }
  const isIp = /^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(':');
  if (isIp && isPrivateOrReservedIp(host)) {
    throw new RecipeFetchError('invalid', 'הקישור מצביע לכתובת פרטית ואינו נתמך.');
  }
  if (!isIp && !host.includes('.')) {
    throw new RecipeFetchError('invalid', 'שם האתר בקישור אינו תקין.');
  }
  return url;
}

async function assertHostResolvesPublic(url: URL): Promise<void> {
  const host = url.hostname.toLowerCase();
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(':')) return;
  let records: Array<{ address: string }>;
  try {
    records = await lookup(host, { all: true });
  } catch {
    throw new RecipeFetchError('network', 'לא הצלחנו להגיע לאתר. בדוק את הקישור ונסה שוב.');
  }
  if (!records.length || records.some((r) => isPrivateOrReservedIp(r.address))) {
    throw new RecipeFetchError('invalid', 'הקישור מצביע לכתובת פרטית ואינו נתמך.');
  }
}

interface SafeFetchResult { ok: boolean; status: number; text: string; finalUrl: string }

async function safeFetchText(
  rawUrl: string,
  headers: Record<string, string>,
  timeoutMs = 10000,
  maxBytes = 3_000_000
): Promise<SafeFetchResult> {
  let current = assertPublicHttpUrl(rawUrl);
  for (let hop = 0; hop <= 5; hop++) {
    await assertHostResolvesPublic(current);
    const res = await fetch(current.toString(), {
      headers,
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location || hop === 5) throw new RecipeFetchError('network', 'האתר הפנה יותר מדי פעמים.');
      current = assertPublicHttpUrl(new URL(location, current).toString());
      continue;
    }
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (contentType && !/(text\/|application\/(json|xml|xhtml\+xml|ld\+json)|\+xml)/.test(contentType)) {
      throw new RecipeFetchError('not_found', 'הקישור אינו מצביע לדף מתכון.');
    }
    const declared = Number(res.headers.get('content-length') || 0);
    if (declared > maxBytes) throw new RecipeFetchError('not_found', 'הדף גדול מדי לייבוא.');
    let text = '';
    if (res.body) {
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let total = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel().catch(() => {});
          throw new RecipeFetchError('not_found', 'הדף גדול מדי לייבוא.');
        }
        text += decoder.decode(value, { stream: true });
      }
      text += decoder.decode();
    }
    return { ok: res.ok, status: res.status, text, finalUrl: current.toString() };
  }
  throw new RecipeFetchError('network', 'האתר הפנה יותר מדי פעמים.');
}

const CHROME_HEADERS: Record<string, string> = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept:
    'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
  'Accept-Language': 'he-IL,he;q=0.9,en-US;q=0.8,en;q=0.7',
  Referer: 'https://www.google.co.il/',
  'Cache-Control': 'no-cache',
};

function firstFulfilled<T>(promises: Array<Promise<T>>): Promise<T> {
  return new Promise((resolve, reject) => {
    if (promises.length === 0) {
      reject(new Error('No promises provided'));
      return;
    }
    let rejectedCount = 0;
    const errors: unknown[] = [];
    promises.forEach((p, idx) => {
      Promise.resolve(p).then(
        (val) => resolve(val),
        (err) => {
          errors[idx] = err;
          rejectedCount += 1;
          if (rejectedCount === promises.length) {
            reject(errors[0] || new Error('All strategies failed'));
          }
        }
      );
    });
  });
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isBlockedPage(content: string): boolean {
  const lower = content.toLowerCase();
  if (lower.includes('warning: target url returned error')) return true;
  if (lower.includes('just a moment...') && lower.includes('cloudflare')) return true;
  if (lower.includes('attention required! | cloudflare')) return true;
  if (lower.includes('enable javascript and cookies to continue')) return true;
  if (lower.includes('cf-browser-verification') || lower.includes('challenge-platform')) return true;
  if (content.length < 600 && (lower.includes('403 forbidden') || lower.includes('access denied'))) {
    return true;
  }
  return false;
}

/** URL מקור כיחידה אחת: בלי רווחים/שבירות בתוך %D7 וכו'. */
export function cleanSourceUrl(raw: string | undefined | null): string {
  if (!raw) return '';
  const joined = String(raw).replace(/\s+/g, '').replace(/[),.;]+$/, '');
  try {
    const url = new URL(joined);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
    return url.toString();
  } catch {
    return '';
  }
}

function repairUrlsInText(text: string): string {
  let out = text;
  // רווח שנשבר בתוך אחוז-קידוד: ".../%D7 %A9..." -> ".../%D7%A9..."
  for (let i = 0; i < 8; i++) {
    const next = out.replace(/(https?:\/\/\S*?)\s+(%[0-9A-Fa-f]{2}\S*)/g, '$1$2');
    if (next === out) break;
    out = next;
  }
  return out;
}

function sanitizeExtractedPayload(payload: ExtractedRecipePayload): ExtractedRecipePayload | null {
  const isNoiseLine = (line: string) => {
    const trimmed = line.trim();
    if (!trimmed) return true;
    if (/^https?:\/\//i.test(trimmed)) return true;
    if (/^www\.[a-z0-9.-]+$/i.test(trimmed)) return true;
    if (/^(URL Source|Published Time|Markdown Content|Warning|Target URL|Title)\s*:/i.test(trimmed)) return true;
    if (/^###\s*(Source|Warning|URL Source)$/i.test(trimmed)) return true;
    return false;
  };

  const cleanIngredients = expandGroupHeadingLines(
    payload.ingredients.map((i) => cleanRecipeLinePrefix(i)).filter((i) => !isNoiseLine(i) && i.length >= 2)
  );

  const cleanSteps = expandGroupHeadingLines(
    payload.steps.map((s) => cleanRecipeLinePrefix(s)).filter((s) => !isNoiseLine(s) && s.length >= 3)
  );

  const groupHeaderRe =
    /^(?:###\s*)?(לציפוי|להגשה|למילוי|לבצק|לרוטב|למלית|לקישוט|לקרם|לבסיס|לתחתית|לגנאש|לסירופ|לזיגוג|ציפוי|רוטב|בצק|מילוי|קרם|גנאש|בסיס|for\s+the\s+[a-z][a-z\s-]*|frosting|glaze|topping|filling|sauce|dough|base|ganache)\s*:?$/i;
  const cleanEquipment = payload.equipment
    .map((e) => e.trim())
    .filter((e) => !isNoiseLine(e) && !groupHeaderRe.test(e));

  const cleanNotes = payload.notes
    .map((n) => repairUrlsInText(n.trim()))
    .filter((n) => !isNoiseLine(n));

  let cleanTitle = cleanDetectedRecipeTitle(payload.title || '');
  if (/^(https?:\/\/|www\.)/i.test(cleanTitle)) cleanTitle = '';
  const firstIngredient = cleanIngredients.find((i) => !i.startsWith('###')) || '';
  if (cleanTitle && (cleanTitle === firstIngredient ||
      /^(?:-?\d|[½⅓⅔¼¾⅛]|חצי|רבע|שליש|half|quarter)\b/i.test(cleanTitle) ||
      /^(?:\d+(?:[.,]\d+)?\s*)?(?:גרם|ק"ג|מ"ל|כוסות?|כפות?|כפיות?|g|kg|ml|l|cups?|tbsp|tsp)\s+/i.test(cleanTitle))) {
    cleanTitle = '';
  }

  const hasRealContent =
    cleanIngredients.length >= 2 || (cleanIngredients.length >= 1 && cleanSteps.length >= 2);

  if (!hasRealContent) {
    return null;
  }

  const groupedIngredients = cleanIngredients.map((line) =>
    /^(?:לציפוי|להגשה|למילוי|למלית|לבצק|לרוטב|לקרם|לקישוט|לבסיס|לתחתית|לגנאש|ציפוי|רוטב|בצק|מילוי|קרם|גנאש|בסיס|for the [a-z ]{2,30}|frosting|glaze|topping|filling|sauce|dough|base|ganache)\s*:?$/i.test(line)
      ? '### ' + line.replace(/:\s*$/, '')
      : line
  );

  // קבוצת מצרכים שהגיעה בתוך ההוראות (למשל HowToSection "לציפוי") שייכת למצרכים,
  // כדי שתוכפל כמו שאר המצרכים ולא תופיע כשלב הכנה.
  const actionStepRe =
    /(?:מחממים|מערבבים|מוסיפים|אופים|מבשלים|מטגנים|מקציפים|חותכים|קוצצים|מקררים|מכניסים|יוצקים|לשים|מרדדים|מתבלים|מגישים|טורפים|מקפלים|משמנים|מניחים|מורחים|מסדרים|ממיסים|מעבירים|מרתיחים|מכסים|מסננים|שוטפים|יוצרים|מרפדים|מרססים|מברישים|הופכים|מפזרים|preheat|mix|stir|add|bake|boil|fry|whisk|chop|slice|cool|pour|knead|simmer|beat|fold|roast|cook|serve|heat|melt|spread|sprinkle)(?=\s|[.,!?;:]|$)/i;
  const keptSteps: string[] = [];
  const movedGroupItems: string[] = [];
  let inIngredientGroup = false;
  for (const step of cleanSteps) {
    const groupSplit = splitGroupHeadingIngredientLine(step);
    if (groupSplit) {
      inIngredientGroup = true;
      for (const item of groupSplit) {
        if (!groupedIngredients.includes(item) && !movedGroupItems.includes(item)) {
          movedGroupItems.push(item);
        }
      }
      continue;
    }
    const groupMatch = step.match(groupHeaderRe);
    if (groupMatch) {
      inIngredientGroup = true;
      const heading = '### ' + groupMatch[1];
      if (!groupedIngredients.includes(heading) && !movedGroupItems.includes(heading)) {
        movedGroupItems.push(heading);
      }
      continue;
    }
    const looksLikeIngredient =
      inIngredientGroup &&
      step.length <= 95 &&
      !actionStepRe.test(step) &&
      !/\d+\s*(?:דקות|שעות|מעלות|minutes?|hours?|degrees?)/i.test(step);
    if (looksLikeIngredient) {
      if (!groupedIngredients.includes(step) && !movedGroupItems.includes(step)) {
        movedGroupItems.push(step);
      }
    } else {
      inIngredientGroup = false;
      keptSteps.push(step);
    }
  }
  const finalIngredients = [...groupedIngredients, ...movedGroupItems].filter((item, idx, arr) => {
    if (!item.startsWith('### ')) return true;
    const next = arr[idx + 1];
    return Boolean(next && !next.startsWith('### '));
  });

  // כלים שהופיעו במפורש בשלבים (תנור/קיסם/סיר לגנאש...) ולא הגיעו מהמקור
  const finalEquipment = [...cleanEquipment];
  for (const eq of extractEquipmentFromText(keptSteps.join('\n') + '\n' + cleanNotes.join('\n'))) {
    if (!finalEquipment.some((existing) => existing === eq || existing.startsWith(eq + ' '))) {
      finalEquipment.push(eq);
    }
  }

  // מנות/זמן בשדות מובנים, לא רק בהערות
  const metaText = [payload.yieldText || '', ...cleanNotes, ...keptSteps].join('\n');
  const yieldText = (payload.yieldText || '').trim() || undefined;
  const servings =
    payload.servings ??
    (yieldText ? extractRecipeServings(yieldText) : undefined) ??
    extractRecipeServings(metaText);
  const times = extractRecipeTimes(metaText);

  return {
    title: cleanTitle,
    ingredients: finalIngredients,
    steps: expandGroupHeadingLines(keptSteps),
    equipment: finalEquipment,
    notes: cleanNotes,
    sourceMethod: payload.sourceMethod,
    yieldText,
    servings,
    prepTimeText: payload.prepTimeText || times.prepTimeText,
    cookTimeText: payload.cookTimeText || times.cookTimeText,
    totalTimeText: payload.totalTimeText || times.totalTimeText,
    imageUrl: cleanSourceUrl(payload.imageUrl) || undefined,
    sourceUrl: cleanSourceUrl(payload.sourceUrl) || undefined,
  };
}

function findRecipeNodeInJsonLd(data: unknown): Record<string, unknown> | null {
  if (!data || typeof data !== 'object') return null;

  if (Array.isArray(data)) {
    for (const item of data) {
      const found = findRecipeNodeInJsonLd(item);
      if (found) return found;
    }
    return null;
  }

  const obj = data as Record<string, unknown>;
  const rawType = obj['@type'];
  const types = Array.isArray(rawType) ? rawType.map(String) : rawType ? [String(rawType)] : [];

  if (types.some((t) => t.toLowerCase() === 'recipe' || t.toLowerCase().endsWith('/recipe'))) {
    return obj;
  }

  if (Array.isArray(obj['@graph'])) {
    return findRecipeNodeInJsonLd(obj['@graph']);
  }

  return null;
}

function extractInstructionsFromJsonLd(rawInstructions: unknown): string[] {
  const steps: string[] = [];

  const walk = (node: unknown) => {
    if (!node) return;
    if (typeof node === 'string') {
      const cleaned = decodeHtmlEntities(node);
      if (cleaned) {
        cleaned
          .split(/\r?\n+/)
          .map((s) => s.trim())
          .filter(Boolean)
          .forEach((s) => steps.push(s));
      }
      return;
    }

    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }

    if (typeof node === 'object') {
      const obj = node as Record<string, unknown>;
      const typeStr = String(obj['@type'] || '').toLowerCase();

      if (typeStr === 'howtosection') {
        const sectionName = typeof obj.name === 'string' ? decodeHtmlEntities(obj.name) : '';
        if (sectionName) steps.push('### ' + sectionName);
        if (obj.itemListElement) walk(obj.itemListElement);
        return;
      }

      if (typeof obj.text === 'string') {
        const cleaned = decodeHtmlEntities(obj.text);
        if (cleaned) steps.push(cleaned);
      } else if (typeof obj.name === 'string' && !obj.itemListElement) {
        const cleaned = decodeHtmlEntities(obj.name);
        if (cleaned) steps.push(cleaned);
      }

      if (obj.itemListElement) {
        walk(obj.itemListElement);
      }
    }
  };

  walk(rawInstructions);
  return steps;
}

function collectRegexMatches(html: string, regex: RegExp): string[] {
  const results: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(html)) !== null) {
    const cleaned = decodeHtmlEntities(match[1] || '');
    if (cleaned) results.push(cleaned);
  }
  return results;
}

function isolateMainRecipeHtml(html: string): string {
  const withoutChrome = html
    .replace(/<script[\s\S]*?<\/script>/gi, '\n')
    .replace(/<style[\s\S]*?<\/style>/gi, '\n')
    .replace(/<nav[\s\S]*?<\/nav>/gi, '\n')
    .replace(/<header[\s\S]*?<\/header>/gi, '\n')
    .replace(/<footer[\s\S]*?<\/footer>/gi, '\n')
    .replace(/<aside[\s\S]*?<\/aside>/gi, '\n')
    .replace(/<button[\s\S]*?<\/button>/gi, '\n');

  const articleMatch = withoutChrome.match(/<article[^>]*>([\s\S]*?)<\/article>/i);
  if (articleMatch && articleMatch[1].length > 300) {
    return articleMatch[1];
  }

  const mainMatch = withoutChrome.match(/<main[^>]*>([\s\S]*?)<\/main>/i);
  if (mainMatch && mainMatch[1].length > 300) {
    return mainMatch[1];
  }

  return withoutChrome;
}

function htmlToCleanText(html: string): string {
  const focusedHtml = isolateMainRecipeHtml(html)
    .replace(/<h[2-4][^>]*>([\s\S]*?)<\/h[2-4]>/gi, (_, inner) => {
      const txt = decodeHtmlEntities(inner);
      if (!txt || txt.length < 3 || txt.length > 85) return '\n';
      if (/^(?:ה?מצרכים|ה?מרכיבים|רכיבים|חומרים|אופן ההכנה|שלבי הכנה|הוראות הכנה|הערות|טיפים|תגובות|השאירו תגובה|מתכונים נוספים)\s*:?$/i.test(txt)) {
        return '\n' + txt + '\n';
      }
      return '\n### ' + txt + '\n';
    });
  return focusedHtml
    .replace(/<\/(p|div|li|h1|h2|h3|h4|br|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .split('\n')
    .map((l) => decodeHtmlEntities(l))
    .filter((l) => l.length >= 2)
    .join('\n');
}

async function extractWithGeminiIfConfigured(
  plainText: string,
  methodLabel: string
): Promise<ExtractedRecipePayload | null> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || plainText.length < 80) return null;

  try {
    const trimmedText = plainText.slice(0, 22000);
    const prompt =
      'Extract the cooking/baking recipe from the text below. Return ONLY valid JSON with keys: ' +
      '"title" (string), "ingredients" (array of strings with exact quantities), "equipment" (array of strings for tools/pans/appliances), ' +
      '"steps" (array of strings, prefix subheadings with "### "), "notes" (array of strings), "yieldText" (string, servings/yield if stated), "prepTimeText", "cookTimeText", "totalTimeText" (strings if stated). ' +
      'Rules: copy the exact title from the text (never an ingredient line); preserve every quantity exactly including decimals like 2.5, comma decimals, fractions and ranges like 2-3; keep ingredient group headings (for example לציפוי / להגשה) as "### heading" inside ingredients and keep following items as ingredients; if a heading and the first ingredient share one line (לציפוי: 100 גרם שוקולד / For the frosting: 100g butter), split them into "### heading" plus a separate ingredient line; keep ingredients without a quantity (שמנת חמוצה) as ingredient lines, never invent a quantity; keep each step separate, do not merge steps; equipment ONLY if explicitly mentioned in the text, never invent tools; ignore hashtags, mentions, link-in-bio and social fluff. ' +
      'Keep original language (Hebrew/English). Ignore ads, comments, and navigation.\n\n' +
      trimmedText;

    const res = await fetch(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        signal: AbortSignal.timeout(45000),
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.1,
          },
        }),
      }
    );

    if (!res.ok) return null;
    const data = await res.json();
    const rawJsonText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawJsonText) return null;

    const parsed = JSON.parse(rawJsonText);
    return sanitizeExtractedPayload({
      title: typeof parsed.title === 'string' ? cleanDetectedRecipeTitle(parsed.title) : '',
      ingredients: Array.isArray(parsed.ingredients) ? parsed.ingredients.map(String) : [],
      steps: Array.isArray(parsed.steps) ? parsed.steps.map(String) : [],
      equipment: Array.isArray(parsed.equipment) ? parsed.equipment.map(String).filter((e: string) => { const noun = e.trim().split(/\s+/)[0]; return noun.length >= 3 && plainText.includes(noun); }) : [],
      notes: Array.isArray(parsed.notes) ? parsed.notes.map(String) : [],
      yieldText: typeof parsed.yieldText === 'string' ? parsed.yieldText : undefined,
      prepTimeText: typeof parsed.prepTimeText === 'string' ? parsed.prepTimeText : undefined,
      cookTimeText: typeof parsed.cookTimeText === 'string' ? parsed.cookTimeText : undefined,
      totalTimeText: typeof parsed.totalTimeText === 'string' ? parsed.totalTimeText : undefined,
      sourceMethod: methodLabel + ' + AI',
    });
  } catch {
    return null;
  }
}

export async function parsePlainTextForRecipe(
  rawText: string,
  methodLabel: string,
  presetTitle = ''
): Promise<ExtractedRecipePayload | null> {
  if (!rawText || isBlockedPage(rawText)) return null;

  const cleanedLines = rawText
    .split('\n')
    .filter(
      (line) =>
        !/^(Title|URL Source|Published Time|Markdown Content|Warning)\s*:/i.test(line.trim())
    )
    .join('\n')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');

  const smart = parseRecipeAndNotes((presetTitle ? presetTitle + '\n' : '') + cleanedLines);
  const candidate = sanitizeExtractedPayload({
    title: cleanDetectedRecipeTitle(presetTitle) || smart.title,
    ingredients: smart.ingredients,
    steps: smart.steps,
    equipment: smart.equipment,
    notes: smart.notes,
    sourceMethod: methodLabel,
    yieldText: smart.yieldText,
    servings: smart.servings,
    prepTimeText: smart.prepTimeText,
    cookTimeText: smart.cookTimeText,
    totalTimeText: smart.totalTimeText,
  });
  if (candidate) return candidate;

  return extractWithGeminiIfConfigured(cleanedLines, methodLabel);
}

export async function parseHtmlForRecipe(
  html: string,
  methodLabel: string,
  presetTitle = ''
): Promise<ExtractedRecipePayload | null> {
  if (!html || isBlockedPage(html)) return null;

  // 1. Schema.org JSON-LD
  const ldRegex = /<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi;
  let ldMatch: RegExpExecArray | null;
  while ((ldMatch = ldRegex.exec(html)) !== null) {
    try {
      const rawBlock = ldMatch[1].trim();
      const parsedJson = JSON.parse(rawBlock);
      const recipeNode = findRecipeNodeInJsonLd(parsedJson);
      if (recipeNode) {
        const rawTitle = typeof recipeNode.name === 'string' ? decodeHtmlEntities(recipeNode.name) : presetTitle;
        const title = cleanDetectedRecipeTitle(rawTitle);

        const rawIngs = Array.isArray(recipeNode.recipeIngredient)
          ? recipeNode.recipeIngredient
          : Array.isArray(recipeNode.ingredients)
          ? recipeNode.ingredients
          : [];
        const ingredients = rawIngs
          .map((i) => (typeof i === 'string' ? decodeHtmlEntities(i) : ''))
          .filter(Boolean);

        const steps = extractInstructionsFromJsonLd(recipeNode.recipeInstructions);
        const yieldRaw = recipeNode.recipeYield;
        const yieldText = Array.isArray(yieldRaw)
          ? String(yieldRaw.find((y) => /\d/.test(String(y))) ?? yieldRaw[0] ?? '')
          : yieldRaw
          ? String(yieldRaw)
          : '';
        const durationText = (v: unknown) => {
          if (typeof v !== 'string') return '';
          const m = v.match(/^P(?:\d+D)?T(?:(\d+)H)?(?:(\d+)M)?/i);
          if (!m) return v;
          const mins = Number(m[1] || 0) * 60 + Number(m[2] || 0);
          return mins > 0 ? mins + ' דקות' : '';
        };
        const imageRaw = recipeNode.image;
        const imageUrl = typeof imageRaw === 'string' ? imageRaw
          : Array.isArray(imageRaw) ? String((imageRaw[0] as Record<string, unknown>)?.url || imageRaw[0] || '')
          : String((imageRaw as Record<string, unknown>)?.url || '');

        if (ingredients.length > 0 || steps.length > 0) {
          const smartExtras = parseRecipeAndNotes(ingredients.join('\n') + '\n' + steps.join('\n'));
          const candidate = sanitizeExtractedPayload({
            title: title || smartExtras.title,
            ingredients: ingredients.length > 0 ? ingredients : smartExtras.ingredients,
            steps: steps.length > 0 ? steps : smartExtras.steps,
            equipment: smartExtras.equipment,
            notes: smartExtras.notes,
            sourceMethod: methodLabel + ' • JSON-LD',
            yieldText: yieldText || smartExtras.yieldText,
            servings: smartExtras.servings,
            prepTimeText: durationText(recipeNode.prepTime) || smartExtras.prepTimeText,
            cookTimeText: durationText(recipeNode.cookTime) || smartExtras.cookTimeText,
            totalTimeText:
              durationText(recipeNode.totalTime) ||
              (() => {
                const prep = durationText(recipeNode.prepTime).match(/(\d+)/);
                const cook = durationText(recipeNode.cookTime).match(/(\d+)/);
                return prep && cook
                  ? Number(prep[1]) + Number(cook[1]) + ' דקות'
                  : smartExtras.totalTimeText || '';
              })(),
            imageUrl: /^https?:\/\//i.test(imageUrl) ? imageUrl : '',
          });
          if (candidate) return candidate;
        }
      }
    } catch {
      // המשך לבלוק הבא
    }
  }

  // 2. HTML Microdata
  const microIngs = collectRegexMatches(
    html,
    /<[^>]*itemprop=["'](?:recipeIngredient|ingredients)["'][^>]*>([\s\S]*?)<\/(?:li|p|span|div|dd)>/gi
  );
  const microSteps = collectRegexMatches(
    html,
    /<[^>]*itemprop=["']recipeInstructions["'][^>]*>([\s\S]*?)<\/(?:li|p|div|ol)>/gi
  );

  if (microIngs.length >= 2) {
    const titleMatch = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
    const title = cleanDetectedRecipeTitle(
      presetTitle || (titleMatch ? decodeHtmlEntities(titleMatch[1]) : '')
    );
    const smartExtras = parseRecipeAndNotes(microIngs.join('\n') + '\n' + microSteps.join('\n'));
    const candidate = sanitizeExtractedPayload({
      title: title || smartExtras.title,
      ingredients: microIngs,
      steps: microSteps.length > 0 ? microSteps : smartExtras.steps,
      equipment: smartExtras.equipment,
      notes: smartExtras.notes,
      sourceMethod: methodLabel + ' • Microdata',
      yieldText: smartExtras.yieldText,
      servings: smartExtras.servings,
      prepTimeText: smartExtras.prepTimeText,
      cookTimeText: smartExtras.cookTimeText,
      totalTimeText: smartExtras.totalTimeText,
    });
    if (candidate) return candidate;
  }

  // 3. WordPress Recipe Maker / Tasty Recipes / MV Create
  const wprmIngs = collectRegexMatches(
    html,
    /<li[^>]*class=["'][^"']*(?:wprm-recipe-ingredient|tasty-recipes-ingredients|mv-create-ingredients)[^"']*["'][^>]*>([\s\S]*?)<\/li>/gi
  );
  const wprmSteps = collectRegexMatches(
    html,
    /<li[^>]*class=["'][^"']*(?:wprm-recipe-instruction|tasty-recipes-instructions|mv-create-instructions)[^"']*["'][^>]*>([\s\S]*?)<\/li>/gi
  );

  if (wprmIngs.length >= 2) {
    const titleMatch = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
    const title = cleanDetectedRecipeTitle(
      presetTitle || (titleMatch ? decodeHtmlEntities(titleMatch[1]) : '')
    );
    const smartExtras = parseRecipeAndNotes(wprmIngs.join('\n') + '\n' + wprmSteps.join('\n'));
    const candidate = sanitizeExtractedPayload({
      title: title || smartExtras.title,
      ingredients: wprmIngs,
      steps: wprmSteps.length > 0 ? wprmSteps : smartExtras.steps,
      equipment: smartExtras.equipment,
      notes: smartExtras.notes,
      sourceMethod: methodLabel + ' • Recipe Card',
      yieldText: smartExtras.yieldText,
      servings: smartExtras.servings,
      prepTimeText: smartExtras.prepTimeText,
      cookTimeText: smartExtras.cookTimeText,
      totalTimeText: smartExtras.totalTimeText,
    });
    if (candidate) return candidate;
  }

  // 4. בידוד תוכן המתכון + ניתוח חכם / AI
  const h1Match = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const detectedH1 = h1Match ? cleanDetectedRecipeTitle(decodeHtmlEntities(h1Match[1])) : '';
  const effectiveTitle = cleanDetectedRecipeTitle(presetTitle) || detectedH1;

  const cleanText = htmlToCleanText(html);
  const smart = parseRecipeAndNotes((effectiveTitle ? effectiveTitle + '\n' : '') + cleanText);
  const localCandidate = sanitizeExtractedPayload({
    title: effectiveTitle || smart.title,
    ingredients: smart.ingredients,
    steps: smart.steps,
    equipment: smart.equipment,
    notes: smart.notes,
    sourceMethod: methodLabel + ' • Smart Parser',
    yieldText: smart.yieldText,
    servings: smart.servings,
    prepTimeText: smart.prepTimeText,
    cookTimeText: smart.cookTimeText,
    totalTimeText: smart.totalTimeText,
  });
  if (localCandidate) return localCandidate;

  const aiCandidate = await extractWithGeminiIfConfigured(cleanText, methodLabel);
  if (aiCandidate) return aiCandidate;

  return null;
}

async function tryWordPressRestApi(parsedUrl: URL): Promise<ExtractedRecipePayload> {
  const segments = parsedUrl.pathname.split('/').filter(Boolean);
  const rawSlug = segments[segments.length - 1];
  if (!rawSlug) throw new Error('No slug in URL');

  const decodedSlug = decodeURIComponent(rawSlug);
  const searchWords = decodedSlug.replace(/[-_]+/g, ' ').trim();
  const origin = parsedUrl.origin;

  const wpEndpoints = [
    origin + '/wp-json/wp/v2/posts?slug=' + encodeURIComponent(decodedSlug),
    origin + '/wp-json/wp/v2/posts?slug=' + rawSlug.toLowerCase(),
    origin + '/wp-json/wp/v2/recipe?slug=' + encodeURIComponent(decodedSlug),
    origin + '/wp-json/wp/v2/recipes?slug=' + encodeURIComponent(decodedSlug),
    origin + '/wp-json/wp/v2/wprm_recipe?slug=' + encodeURIComponent(decodedSlug),
    origin + '/wp-json/wp/v2/pages?slug=' + encodeURIComponent(decodedSlug),
    origin + '/wp-json/wp/v2/posts?search=' + encodeURIComponent(searchWords) + '&per_page=3',
  ];

  const wpTasks = wpEndpoints.map(async (endpoint) => {
    const res = await safeFetchText(
      endpoint,
      {
        Accept: 'application/json',
        'User-Agent': CHROME_HEADERS['User-Agent'],
        Referer: origin + '/',
      },
      8500
    );
    if (!res.ok) throw new Error('WP endpoint not ok');
    const data = JSON.parse(res.text);
    if (!Array.isArray(data) || data.length === 0) throw new Error('Empty WP response');

    for (const post of data) {
      const renderedHtml = post?.content?.rendered;
      const renderedTitle = post?.title?.rendered ? decodeHtmlEntities(post.title.rendered) : '';
      if (typeof renderedHtml === 'string' && renderedHtml.length > 50) {
        const extracted = await parseHtmlForRecipe(renderedHtml, 'WordPress API', renderedTitle);
        if (extracted) return extracted;
      }
    }
    throw new Error('No recipe in WP posts');
  });

  wpTasks.push(
    (async () => {
      const res = await safeFetchText(
        origin + '/wp-json/oembed/1.0/embed?url=' + encodeURIComponent(parsedUrl.toString()),
        { Accept: 'application/json', 'User-Agent': CHROME_HEADERS['User-Agent'] },
        8500
      );
      if (!res.ok) throw new Error('oEmbed failed');
      const data = JSON.parse(res.text);
      if (typeof data?.html === 'string' && data.html.length > 100) {
        const extracted = await parseHtmlForRecipe(data.html, 'WordPress oEmbed', data.title || '');
        if (extracted) return extracted;
      }
      throw new Error('No recipe in oEmbed');
    })()
  );

  return firstFulfilled(wpTasks);
}

interface DirectOutcome {
  payload: ExtractedRecipePayload | null;
  status: number;
  blocked: boolean;
  networkError: boolean;
}

async function tryDirectMain(normalizedUrl: string): Promise<DirectOutcome> {
  try {
    const res = await safeFetchText(normalizedUrl, CHROME_HEADERS, 9000);
    if (!res.ok) {
      return { payload: null, status: res.status, blocked: [401, 403, 407, 429, 503].includes(res.status), networkError: false };
    }
    if (isBlockedPage(res.text)) {
      return { payload: null, status: res.status, blocked: true, networkError: false };
    }
    const extracted = await parseHtmlForRecipe(res.text, 'Direct Fetch');
    if (extracted) extracted.sourceUrl = cleanSourceUrl(res.finalUrl) || extracted.sourceUrl;
    return { payload: extracted, status: res.status, blocked: false, networkError: false };
  } catch (err) {
    if (err instanceof RecipeFetchError && (err.kind === 'invalid' || err.kind === 'not_found')) throw err;
    return { payload: null, status: 0, blocked: false, networkError: true };
  }
}

async function tryDirectHtmlVariants(normalizedUrl: string): Promise<ExtractedRecipePayload> {
  const cleanBase = normalizedUrl.replace(/\/$/, '');
  const candidates = [
    cleanBase + '/feed/',
    normalizedUrl + (normalizedUrl.includes('?') ? '&print=1' : '?print=1'),
    cleanBase + '/amp/',
  ];
  const tasks = candidates.map(async (targetUrl) => {
    const res = await safeFetchText(targetUrl, CHROME_HEADERS, 8500);
    if (!res.ok) throw new Error('Direct HTTP ' + res.status);
    const bodyText = res.text;
    if (targetUrl.endsWith('/feed/')) {
      const cdataMatch = bodyText.match(/<content:encoded><!\[CDATA\[([\s\S]*?)\]\]><\/content:encoded>/i);
      const titleMatch = bodyText.match(/<item>[\s\S]*?<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i);
      if (cdataMatch && cdataMatch[1]) {
        const extracted = await parseHtmlForRecipe(cdataMatch[1], 'RSS Feed', titleMatch ? decodeHtmlEntities(titleMatch[1]) : '');
        if (extracted) return extracted;
      }
      throw new Error('No recipe in RSS');
    }
    const extracted = await parseHtmlForRecipe(bodyText, 'Print/AMP');
    if (!extracted) throw new Error('No recipe in direct HTML');
    return extracted;
  });
  return firstFulfilled(tasks);
}
async function tryWaybackMachine(normalizedUrl: string): Promise<ExtractedRecipePayload> {
  const availRes = await safeFetchText(
    'https://archive.org/wayback/available?url=' + encodeURIComponent(normalizedUrl),
    { Accept: 'application/json' },
    9000
  );
  if (!availRes.ok) throw new Error('Wayback API unavailable');
  const availJson = JSON.parse(availRes.text);
  const closestUrl: string | undefined = availJson?.archived_snapshots?.closest?.url;
  if (!closestUrl) throw new Error('No Wayback snapshot');

  const rawSnapshotUrl = closestUrl
    .replace(/^http:/i, 'https:')
    .replace(/\/web\/(\d+)\//, '/web/$1id_/');

  const snapRes = await safeFetchText(rawSnapshotUrl, { Accept: 'text/html' }, 11000);
  if (!snapRes.ok) throw new Error('Wayback snapshot fetch failed');
  const html = snapRes.text;
  const extracted = await parseHtmlForRecipe(html, 'Web Archive');
  if (!extracted) throw new Error('No recipe in Wayback snapshot');
  return extracted;
}

async function tryProxyAndCloudReaders(normalizedUrl: string): Promise<ExtractedRecipePayload> {
  const tasks: Array<Promise<ExtractedRecipePayload>> = [
    (async () => {
      const res = await safeFetchText(
        'https://api.allorigins.win/get?url=' + encodeURIComponent(normalizedUrl),
        { Accept: 'application/json' },
        10000
      );
      if (!res.ok) throw new Error('AllOrigins failed');
      const json = JSON.parse(res.text);
      const html = typeof json?.contents === 'string' ? json.contents : '';
      const extracted = await parseHtmlForRecipe(html, 'Cloud Proxy 1');
      if (!extracted) throw new Error('No recipe in AllOrigins');
      return extracted;
    })(),

    (async () => {
      const res = await safeFetchText(
        'https://api.codetabs.com/v1/proxy?quest=' + encodeURIComponent(normalizedUrl),
        { Accept: 'text/html' },
        10000
      );
      if (!res.ok) throw new Error('CodeTabs failed');
      const html = res.text;
      const extracted = await parseHtmlForRecipe(html, 'Cloud Proxy 2');
      if (!extracted) throw new Error('No recipe in CodeTabs');
      return extracted;
    })(),

    (async () => {
      const res = await safeFetchText(
        'https://s.jina.ai/' + encodeURIComponent(normalizedUrl),
        { Accept: 'text/plain' },
        12000
      );
      if (!res.ok) throw new Error('Jina Search failed');
      const txt = res.text;
      const extracted = await parsePlainTextForRecipe(txt, 'Search Index Cache');
      if (!extracted) throw new Error('No recipe in Jina Search');
      return extracted;
    })(),

    (async () => {
      const res = await safeFetchText(
        'https://r.jina.ai/' + normalizedUrl,
        {
          Accept: 'text/plain, text/markdown;q=0.9',
          'X-Return-Format': 'markdown',
          'X-Timeout': '12',
        },
        13000
      );
      if (!res.ok) throw new Error('Jina Reader failed');
      const markdownText = res.text;
      const extracted = await parsePlainTextForRecipe(markdownText, 'Cloud Reader');
      if (!extracted) throw new Error('No recipe in Jina Reader');
      return extracted;
    })(),
  ];

  return firstFulfilled(tasks);
}

export async function fetchRecipeFromUrlSmart(rawUrl: string): Promise<ExtractedRecipePayload> {
  const parsedUrl = assertPublicHttpUrl(rawUrl);
  const normalizedUrl = parsedUrl.toString();
  await assertHostResolvesPublic(parsedUrl);

  const [direct, wp] = await Promise.all([
    tryDirectMain(normalizedUrl),
    tryWordPressRestApi(parsedUrl).then(
      (payload) => payload,
      () => null
    ),
  ]);
  const first = direct.payload || wp;
  if (first) {
    first.sourceUrl = cleanSourceUrl(first.sourceUrl) || cleanSourceUrl(normalizedUrl);
    return first;
  }
  // הדף נטען בהצלחה אבל אין בו מתכון: זו לא חומת אש
  if (direct.status >= 200 && direct.status < 300 && !direct.blocked) {
    throw new RecipeFetchError(
      'not_found',
      'לא נמצא מתכון בעמוד הזה. ודא שהקישור מוביל לדף מתכון, או הדבק את הטקסט בלשונית "הדבק טקסט / בלוג".'
    );
  }
  if (direct.status === 404 || direct.status === 410) {
    throw new RecipeFetchError('not_found', 'הדף בקישור לא נמצא (404). בדוק שהקישור נכון.');
  }
  try {
    const fallback = await firstFulfilled([
      tryDirectHtmlVariants(normalizedUrl),
      tryWaybackMachine(normalizedUrl),
      tryProxyAndCloudReaders(normalizedUrl),
    ]);
    fallback.sourceUrl = cleanSourceUrl(fallback.sourceUrl) || cleanSourceUrl(normalizedUrl);
    return fallback;
  } catch {
    if (direct.blocked) {
      throw new RecipeFetchError(
        'blocked',
        'האתר חוסם גישה אוטומטית. ניתן להעתיק את המתכון מהדף ולהדביק בלשונית "הדבק טקסט / בלוג".'
      );
    }
    throw new RecipeFetchError(
      'network',
      'לא הצלחנו להגיע לאתר. בדוק את הקישור והחיבור ונסה שוב, או הדבק את הטקסט בלשונית "הדבק טקסט / בלוג".'
    );
  }
}
