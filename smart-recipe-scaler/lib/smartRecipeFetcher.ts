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
  isAuthorOrMetaLine,
  isDescriptiveNonIngredientLine,
  isServingsMetaLine,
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

  // הקדמה/סיפור, מחבר, תאריך ומנות לא נכנסים למצרכים או לשלבים, מכל מקור חילוץ
  const isJunkLine = (line: string) =>
    !line.startsWith('###') &&
    (isAuthorOrMetaLine(line) || isServingsMetaLine(line) || isDescriptiveNonIngredientLine(line));

  const dedupeScoped = (lines: string[]): string[] => {
    const seen = new Set<string>();
    let group = '';
    return lines.filter((line) => {
      const key = line.replace(/^###\s*/, '').replace(/[\s.,:;!?]+/g, ' ').trim().toLowerCase();
      if (!key) return false;
      if (line.startsWith('###')) {
        group = key;
        return true;
      }
      const scoped = group + '|' + key;
      if (seen.has(scoped)) return false;
      seen.add(scoped);
      return true;
    });
  };

  const cleanIngredients = dedupeScoped(
    expandGroupHeadingLines(
      payload.ingredients
        .map((i) => cleanRecipeLinePrefix(i))
        .filter((i) => !isNoiseLine(i) && i.length >= 2 && !isJunkLine(i))
    )
  );

  const cleanSteps = dedupeScoped(
    expandGroupHeadingLines(
      payload.steps
        .map((s) => cleanRecipeLinePrefix(s))
        .filter((s) => !isNoiseLine(s) && s.length >= 3 && !isJunkLine(s))
    )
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
  const metaText = [
    payload.yieldText || '',
    ...payload.ingredients,
    ...payload.steps,
    ...cleanNotes,
    ...keptSteps,
  ].join('\n');
  const yieldText =
    (payload.yieldText || '').trim() ||
    (() => {
      const m = metaText
        .replace(/\u05BE/g, '-')
        .match(/(?:מנות|סועדים|כמות|תפוקה)\s*:\s*((?:כ-?\s*)?\d+(?:\s*[-–]\s*\d+)?\s*(?:לביבות|קציצות|עוגיות|יחידות|מנות|סועדים)?)|(?:^|[\n:])\s*(כ-\s*\d+(?:\s*[-–]\s*\d+)?\s+(?:לביבות|קציצות|עוגיות|יחידות|מנות|סועדים))/i);
      return m ? (m[1] || m[2] || '').replace(/\s+/g, ' ').trim() : undefined;
    })();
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

/** שם מקור בשפה פשוטה, בלי ז'רגון טכני */
export function friendlySourceMethod(raw: string | undefined): string {
  const m = (raw || '').toLowerCase();
  if (raw === 'מהאתר עצמו' || raw === 'מכרטיס המתכון באתר' || raw === 'מהדף' || raw === 'בעזרת AI' || raw === 'דרך מסלול גיבוי') return raw;
  if (m.includes('proxy') || m.includes('archive') || m.includes('reader') || m.includes('gateway') || m.includes('cache') || m.includes('wayback') || m.includes('jina')) return 'דרך מסלול גיבוי';
  if (m.includes('ai') || m.includes('gemini')) return 'בעזרת AI';
  if (m.includes('recipe card') || m.includes('wprm') || m.includes('tasty')) return 'מכרטיס המתכון באתר';
  if (m.includes('json-ld') || m.includes('microdata') || m.includes('wordpress') || m.includes('wp')) return 'מהאתר עצמו';
  if (m.includes('rss') || m.includes('feed') || m.includes('print') || m.includes('amp')) return 'מהאתר עצמו';
  return 'מהדף';
}

/**
 * ציון ביטחון למועמד חילוץ: מצרכים ושלבים אמיתיים, כותרת, מנות/זמן/תמונה,
 * ובונוס למקור מובנה. כך בוחרים את המועמד הטוב ביותר, לא את הראשון.
 */
export function scoreExtractedRecipe(payload: ExtractedRecipePayload): number {
  const ings = payload.ingredients.filter((i) => !i.startsWith('###'));
  const steps = payload.steps.filter((st) => !st.startsWith('###'));
  let score = 0;
  score += Math.min(ings.length, 20) * 3;
  score += Math.min(steps.length, 15) * 3;
  const quantified = ings.filter((i) => /\d|[½⅓⅔¼¾⅛]|חצי|רבע|כוס|כף|כפית/.test(i)).length;
  score += ings.length > 0 ? Math.round((quantified / ings.length) * 15) : 0;
  if (payload.title && payload.title.length >= 3) score += 10;
  if (payload.servings || payload.yieldText) score += 5;
  if (payload.totalTimeText || payload.prepTimeText || payload.cookTimeText) score += 4;
  if (payload.imageUrl) score += 3;
  if (payload.equipment.length > 0) score += 3;
  const method = (payload.sourceMethod || '').toLowerCase();
  if (method.includes('json-ld') || payload.sourceMethod === 'מהאתר עצמו') score += 30;
  else if (method.includes('recipe card') || payload.sourceMethod === 'מכרטיס המתכון באתר') score += 28;
  else if (method.includes('microdata')) score += 24;
  else if (method.includes('wordpress') || method.includes('wp')) score += 8;
  else if (method.includes('ai')) score += 2;
  // עונש על שורות חשודות שנשארו
  for (const line of [...ings, ...steps]) {
    if (isDescriptiveNonIngredientLine(line) || isAuthorOrMetaLine(line)) score -= 12;
  }
  if (ings.length < 2) score -= 30;
  if (steps.length === 0) score -= 15;
  return score;
}

function pickBestCandidate(
  candidates: Array<ExtractedRecipePayload | null>
): ExtractedRecipePayload | null {
  let best: ExtractedRecipePayload | null = null;
  let bestScore = -Infinity;
  for (const candidate of candidates) {
    if (!candidate) continue;
    const score = scoreExtractedRecipe(candidate);
    if (score > bestScore) {
      bestScore = score;
      best = candidate;
    }
  }
  if (best) best.sourceMethod = friendlySourceMethod(best.sourceMethod);
  return best;
}

function findAllRecipeNodesInJsonLd(data: unknown, depth = 0): Array<Record<string, unknown>> {
  if (!data || typeof data !== 'object' || depth > 8) return [];
  if (Array.isArray(data)) {
    return data.flatMap((item) => findAllRecipeNodesInJsonLd(item, depth + 1));
  }
  const obj = data as Record<string, unknown>;
  const rawType = obj['@type'];
  const types = Array.isArray(rawType) ? rawType.map(String) : rawType ? [String(rawType)] : [];
  const found: Array<Record<string, unknown>> = [];
  if (types.some((t) => t.toLowerCase() === 'recipe' || t.toLowerCase().endsWith('/recipe'))) {
    found.push(obj);
  }
  for (const value of Object.values(obj)) {
    if (value && typeof value === 'object') {
      found.push(...findAllRecipeNodesInJsonLd(value, depth + 1));
    }
  }
  return found;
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

const NOISE_BLOCK_RE =
  /<(?:div|section|aside|ul|ol|form)[^>]*(?:class|id)=["'][^"']*(?:comment|related|sidebar|newsletter|share|social|author-bio|author-box|popup|modal|cookie|advert|promo|subscribe|follow|breadcrumb|pagination|widget)[^"']*["'][^>]*>[\s\S]*?<\/(?:div|section|aside|ul|ol|form)>/gi;

function stripNoiseBlocks(html: string): string {
  let out = html
    .replace(/<script[\s\S]*?<\/script>/gi, '\n')
    .replace(/<style[\s\S]*?<\/style>/gi, '\n')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, '\n')
    .replace(/<nav[\s\S]*?<\/nav>/gi, '\n')
    .replace(/<header[\s\S]*?<\/header>/gi, '\n')
    .replace(/<footer[\s\S]*?<\/footer>/gi, '\n')
    .replace(/<aside[\s\S]*?<\/aside>/gi, '\n')
    .replace(/<button[\s\S]*?<\/button>/gi, '\n')
    .replace(/<form[\s\S]*?<\/form>/gi, '\n');
  for (let i = 0; i < 3; i++) {
    const next = out.replace(NOISE_BLOCK_RE, '\n');
    if (next === out) break;
    out = next;
  }
  return out;
}

function isolateMainRecipeHtml(html: string): string {
  const withoutChrome = stripNoiseBlocks(html);

  const preferredClass =
    /<(?:div|section|article)[^>]*class=["'][^"']*(?:wprm-recipe-container|tasty-recipes|mv-create-card|recipe-card|entry-content|post-content|article-content|recipe-content)[^"']*["'][^>]*>([\s\S]*)/i;
  const preferred = withoutChrome.match(preferredClass);
  if (preferred && preferred[1].length > 300) {
    return preferred[1];
  }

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

function extractOpenGraph(html: string): { title: string; imageUrl: string } {
  const meta = (property: string): string => {
    const re = new RegExp(
      '<meta[^>]*(?:property|name)=["\']' + property + '["\'][^>]*content=["\']([^"\']*)["\']' +
        '|<meta[^>]*content=["\']([^"\']*)["\'][^>]*(?:property|name)=["\']' + property + '["\']',
      'i'
    );
    const m = html.match(re);
    return m ? decodeHtmlEntities(m[1] || m[2] || '') : '';
  };
  return { title: cleanDetectedRecipeTitle(meta('og:title')), imageUrl: meta('og:image') };
}

function extractDocumentTitle(html: string, ogTitle: string): string {
  if (ogTitle) return ogTitle;
  const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  if (h1) {
    const t = cleanDetectedRecipeTitle(decodeHtmlEntities(h1[1]));
    if (t) return t;
  }
  const titleTag = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (titleTag) {
    const raw = decodeHtmlEntities(titleTag[1]);
    const firstPart = raw.split(/\s*[|\-–—]\s*/)[0];
    return cleanDetectedRecipeTitle(firstPart.length >= 3 ? firstPart : raw);
  }
  return '';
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
      'Ignore the story/introduction, author name, date, ads, comments, related recipes and navigation — a long descriptive sentence without a quantity is never an ingredient. Servings/yield lines (מנות: כ-25 לביבות) go to yieldText, never to ingredients. Do not duplicate ingredients or steps. Keep original language (Hebrew/English).\n\n' +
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

  // Gemini קיים רק כגיבוי כשאין מועמד טוב — לא כברירת מחדל ולא בעלות חדשה
  if (!candidate || scoreExtractedRecipe(candidate) < 55) {
    const aiCandidate = await extractWithGeminiIfConfigured(cleanedLines, methodLabel);
    const best = pickBestCandidate([candidate, aiCandidate]);
    if (best) return best;
  }
  return pickBestCandidate([candidate]);
}

function durationToHebrew(v: unknown): string {
  if (typeof v !== 'string') return '';
  const m = v.match(/^P(?:(\d+)D)?T(?:(\d+)H)?(?:(\d+)M)?/i);
  if (!m) return /\d/.test(v) ? v : '';
  const mins = Number(m[1] || 0) * 24 * 60 + Number(m[2] || 0) * 60 + Number(m[3] || 0);
  return mins > 0 ? mins + ' דקות' : '';
}

function candidateFromJsonLdNode(
  recipeNode: Record<string, unknown>,
  presetTitle: string,
  og: { title: string; imageUrl: string }
): ExtractedRecipePayload | null {
  const rawTitle = typeof recipeNode.name === 'string' ? decodeHtmlEntities(recipeNode.name) : '';
  const title = cleanDetectedRecipeTitle(rawTitle) || cleanDetectedRecipeTitle(presetTitle) || og.title;

  const rawIngs = Array.isArray(recipeNode.recipeIngredient)
    ? recipeNode.recipeIngredient
    : Array.isArray(recipeNode.ingredients)
    ? recipeNode.ingredients
    : typeof recipeNode.recipeIngredient === 'string'
    ? [recipeNode.recipeIngredient]
    : [];
  const ingredients = rawIngs
    .map((i) => {
      if (typeof i === 'string') return decodeHtmlEntities(i);
      if (i && typeof i === 'object') {
        const obj = i as Record<string, unknown>;
        const text = obj.text || obj.name || obj.ingredient;
        return typeof text === 'string' ? decodeHtmlEntities(text) : '';
      }
      return '';
    })
    .filter(Boolean);

  const steps = extractInstructionsFromJsonLd(recipeNode.recipeInstructions);
  const yieldRaw = recipeNode.recipeYield;
  const yieldText = Array.isArray(yieldRaw)
    ? String(yieldRaw.find((y) => /\d/.test(String(y))) ?? yieldRaw[0] ?? '')
    : yieldRaw
    ? String(yieldRaw)
    : '';
  const imageRaw = recipeNode.image;
  const imageUrl =
    typeof imageRaw === 'string'
      ? imageRaw
      : Array.isArray(imageRaw)
      ? String((imageRaw[0] as Record<string, unknown>)?.url || imageRaw[0] || '')
      : String((imageRaw as Record<string, unknown>)?.url || '');

  if (ingredients.length === 0 && steps.length === 0) return null;
  const smartExtras = parseRecipeAndNotes(ingredients.join('\n') + '\n' + steps.join('\n'));
  const prep = durationToHebrew(recipeNode.prepTime);
  const cook = durationToHebrew(recipeNode.cookTime);
  const total =
    durationToHebrew(recipeNode.totalTime) ||
    (() => {
      const p = prep.match(/(\d+)/);
      const c = cook.match(/(\d+)/);
      return p && c ? Number(p[1]) + Number(c[1]) + ' דקות' : smartExtras.totalTimeText || '';
    })();

  return sanitizeExtractedPayload({
    title: title || smartExtras.title,
    ingredients: ingredients.length > 0 ? ingredients : smartExtras.ingredients,
    steps: steps.length > 0 ? steps : smartExtras.steps,
    equipment: smartExtras.equipment,
    notes: smartExtras.notes,
    sourceMethod: 'JSON-LD',
    yieldText: yieldText || smartExtras.yieldText,
    servings: smartExtras.servings,
    prepTimeText: prep || smartExtras.prepTimeText,
    cookTimeText: cook || smartExtras.cookTimeText,
    totalTimeText: total,
    imageUrl: /^https?:\/\//i.test(imageUrl) ? imageUrl : og.imageUrl,
  });
}

function candidateFromMicrodata(
  html: string,
  presetTitle: string,
  og: { title: string; imageUrl: string }
): ExtractedRecipePayload | null {
  const microIngs = collectRegexMatches(
    html,
    /<[^>]*itemprop=["'](?:recipeIngredient|ingredients)["'][^>]*>([\s\S]*?)<\/(?:li|p|span|div|dd|td)>/gi
  );
  if (microIngs.length < 2) return null;

  // הוראות: כל li עם itemprop, או li בתוך ol/ul עם itemprop
  let microSteps = collectRegexMatches(
    html,
    /<li[^>]*itemprop=["']recipeInstructions["'][^>]*>([\s\S]*?)<\/li>/gi
  );
  if (microSteps.length === 0) {
    const containers = collectRegexMatches(
      html,
      /<(?:ol|ul|div)[^>]*itemprop=["']recipeInstructions["'][^>]*>([\s\S]*?)<\/(?:ol|ul|div)>/gi
    );
    for (const container of containers) {
      const items = collectRegexMatches(
        '<li>' + container.replace(/<\/?li[^>]*>/gi, (tag) => tag) + '</li>',
        /<li[^>]*>([\s\S]*?)<\/li>/gi
      );
      microSteps.push(...items);
    }
    if (microSteps.length === 0 && containers.length > 0) {
      microSteps = containers.flatMap((c) => c.split(/\n+/).map((x) => x.trim()).filter(Boolean));
    }
  }

  const itemPropText = (prop: string): string => {
    const m = html.match(
      new RegExp('<[^>]*itemprop=["\']' + prop + '["\'][^>]*(?:content=["\']([^"\']*)["\'])?[^>]*>([\\s\\S]*?)</[^>]+>', 'i')
    );
    return m ? decodeHtmlEntities(m[1] || m[2] || '') : '';
  };
  const itemPropAttr = (prop: string, attr: string): string => {
    const m = html.match(
      new RegExp('<[^>]*itemprop=["\']' + prop + '["\'][^>]*' + attr + '=["\']([^"\']*)["\']', 'i')
    );
    return m ? decodeHtmlEntities(m[1]) : '';
  };

  const title =
    cleanDetectedRecipeTitle(presetTitle) ||
    cleanDetectedRecipeTitle(itemPropText('name')) ||
    og.title ||
    extractDocumentTitle(html, og.title);
  const smartExtras = parseRecipeAndNotes(microIngs.join('\n') + '\n' + microSteps.join('\n'));
  return sanitizeExtractedPayload({
    title: title || smartExtras.title,
    ingredients: microIngs,
    steps: microSteps.length > 0 ? microSteps : smartExtras.steps,
    equipment: smartExtras.equipment,
    notes: smartExtras.notes,
    sourceMethod: 'Microdata',
    yieldText: itemPropText('recipeYield') || smartExtras.yieldText,
    servings: smartExtras.servings,
    prepTimeText: durationToHebrew(itemPropAttr('prepTime', 'datetime') || itemPropText('prepTime')) || smartExtras.prepTimeText,
    cookTimeText: durationToHebrew(itemPropAttr('cookTime', 'datetime') || itemPropText('cookTime')) || smartExtras.cookTimeText,
    totalTimeText: durationToHebrew(itemPropAttr('totalTime', 'datetime') || itemPropText('totalTime')) || smartExtras.totalTimeText,
    imageUrl: itemPropAttr('image', 'src') || itemPropAttr('image', 'content') || og.imageUrl,
  });
}

/**
 * כרטיסי מתכון של תוספי WordPress נפוצים:
 * WP Recipe Maker (wprm-*), Tasty Recipes (tasty-recipes-*),
 * Recipe Card Blocks (wp-block-recipe-card / recipe-card-*), MV Create.
 * כותרות קבוצה נשמרות כ-### לפי סדר הופעתן.
 */
function extractRecipeCardItems(html: string, kind: 'ingredient' | 'instruction'): string[] {
  const items: string[] = [];
  const groupClass =
    kind === 'ingredient'
      ? '(?:wprm-recipe-ingredient-group-name|tasty-recipes-ingredients-group|mv-create-ingredients-group|recipe-card-ingredients-group)'
      : '(?:wprm-recipe-instruction-group-name|tasty-recipes-instructions-group|mv-create-instructions-group|recipe-card-instructions-group)';
  const itemClass =
    kind === 'ingredient'
      ? '(?:wprm-recipe-ingredient(?![-\\w]*group)|tasty-recipes-ingredient|mv-create-ingredients|recipe-card-ingredient|wp-block-recipe-card-ingredient)'
      : '(?:wprm-recipe-instruction(?![-\\w]*group)|tasty-recipes-instruction|mv-create-instructions|recipe-card-instruction|wp-block-recipe-card-instruction)';

  const tokenRe = new RegExp(
    '<(li|h[2-5]|div|p)[^>]*class=["\'][^"\']*(' + groupClass + '|' + itemClass + ')[^"\']*["\'][^>]*>([\\s\\S]*?)</\\1>',
    'gi'
  );
  let m: RegExpExecArray | null;
  while ((m = tokenRe.exec(html)) !== null) {
    const isGroup = new RegExp(groupClass, 'i').test(m[2]);
    const text = decodeHtmlEntities(m[3]);
    if (!text) continue;
    if (isGroup) {
      if (text.length <= 60) items.push('### ' + text.replace(/:\s*$/, ''));
    } else if (m[1].toLowerCase() === 'li' || items.length === 0 || kind === 'ingredient') {
      // div/p של קבוצת מצרכים שלמה (Tasty) מפוצל לשורות
      const lines = text.split(/\n+/).map((x) => x.trim()).filter(Boolean);
      if (lines.length > 1 && m[1].toLowerCase() !== 'li') items.push(...lines);
      else items.push(text);
    }
  }

  // גיבוי גנרי: li עם class שמכיל ingredient/instruction
  if (items.filter((i) => !i.startsWith('###')).length < 2) {
    const generic = collectRegexMatches(
      stripNoiseBlocks(html),
      new RegExp(
        '<li[^>]*class=["\'][^"\']*' + kind + '[^"\']*["\'][^>]*>([\\s\\S]*?)</li>',
        'gi'
      )
    );
    if (generic.length > items.length) return generic;
  }
  return items;
}

function candidateFromRecipeCard(
  html: string,
  presetTitle: string,
  og: { title: string; imageUrl: string }
): ExtractedRecipePayload | null {
  const cleanHtml = stripNoiseBlocks(html);
  const ings = extractRecipeCardItems(cleanHtml, 'ingredient');
  if (ings.filter((i) => !i.startsWith('###')).length < 2) return null;
  const steps = extractRecipeCardItems(cleanHtml, 'instruction');
  const cardTitleMatch = html.match(
    /<[^>]*class=["'][^"']*(?:wprm-recipe-name|tasty-recipes-title|mv-create-title|recipe-card-title)[^"']*["'][^>]*>([\s\S]*?)<\/[^>]+>/i
  );
  const title =
    cleanDetectedRecipeTitle(presetTitle) ||
    (cardTitleMatch ? cleanDetectedRecipeTitle(decodeHtmlEntities(cardTitleMatch[1])) : '') ||
    og.title ||
    extractDocumentTitle(html, og.title);
  const smartExtras = parseRecipeAndNotes(ings.join('\n') + '\n' + steps.join('\n'));
  const yieldMatch = html.match(
    /<[^>]*class=["'][^"']*(?:wprm-recipe-servings|tasty-recipes-yield|mv-create-yield|recipe-card-yield)[^"']*["'][^>]*>([\s\S]*?)<\/[^>]+>/i
  );
  return sanitizeExtractedPayload({
    title: title || smartExtras.title,
    ingredients: ings,
    steps: steps.length > 0 ? steps : smartExtras.steps,
    equipment: smartExtras.equipment,
    notes: smartExtras.notes,
    sourceMethod: 'Recipe Card',
    yieldText: (yieldMatch ? decodeHtmlEntities(yieldMatch[1]) : '') || smartExtras.yieldText,
    servings: smartExtras.servings,
    prepTimeText: smartExtras.prepTimeText,
    cookTimeText: smartExtras.cookTimeText,
    totalTimeText: smartExtras.totalTimeText,
    imageUrl: og.imageUrl,
  });
}

export async function parseHtmlForRecipe(
  html: string,
  methodLabel: string,
  presetTitle = ''
): Promise<ExtractedRecipePayload | null> {
  if (!html || isBlockedPage(html)) return null;

  const og = extractOpenGraph(html);
  const candidates: Array<ExtractedRecipePayload | null> = [];

  // 1. Schema.org JSON-LD — כל צמתי המתכון, כולל @graph ומערכים מקוננים
  const ldRegex = /<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi;
  let ldMatch: RegExpExecArray | null;
  while ((ldMatch = ldRegex.exec(html)) !== null) {
    try {
      const parsedJson = JSON.parse(ldMatch[1].trim());
      for (const node of findAllRecipeNodesInJsonLd(parsedJson)) {
        candidates.push(candidateFromJsonLdNode(node, presetTitle, og));
      }
    } catch {
      // בלוק JSON פגום — ממשיכים לאסטרטגיות הבאות
    }
  }

  // 2. Microdata
  candidates.push(candidateFromMicrodata(html, presetTitle, og));

  // 3. כרטיס מתכון של תוסף WordPress
  candidates.push(candidateFromRecipeCard(html, presetTitle, og));

  // 4. כותרות עבריות/אנגליות + heuristic על תוכן נקי מרעשים
  const effectiveTitle = cleanDetectedRecipeTitle(presetTitle) || extractDocumentTitle(html, og.title);
  const cleanText = htmlToCleanText(html);
  const smart = parseRecipeAndNotes((effectiveTitle ? effectiveTitle + '\n' : '') + cleanText);
  candidates.push(
    sanitizeExtractedPayload({
      title: effectiveTitle || smart.title,
      ingredients: smart.ingredients,
      steps: smart.steps,
      equipment: smart.equipment,
      notes: smart.notes,
      sourceMethod: methodLabel + ' Smart Parser',
      yieldText: smart.yieldText,
      servings: smart.servings,
      prepTimeText: smart.prepTimeText,
      cookTimeText: smart.cookTimeText,
      totalTimeText: smart.totalTimeText,
      imageUrl: og.imageUrl,
    })
  );

  const best = pickBestCandidate(candidates);
  if (best && scoreExtractedRecipe(best) >= 55) return best;

  // 5. Gemini קיים רק כגיבוי אם כבר מוגדר ואין מועמד טוב
  const aiCandidate = await extractWithGeminiIfConfigured(cleanText, methodLabel);
  return pickBestCandidate([best, aiCandidate]);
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

  const settled = await Promise.allSettled(wpTasks);
  const candidates = settled
    .filter((r): r is PromiseFulfilledResult<ExtractedRecipePayload> => r.status === 'fulfilled')
    .map((r) => r.value);
  const best = pickBestCandidate(candidates);
  if (!best) throw new Error('No recipe via WordPress API');
  return best;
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
  extracted.sourceMethod = 'דרך מסלול גיבוי';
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
      extracted.sourceMethod = 'דרך מסלול גיבוי';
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
      extracted.sourceMethod = 'דרך מסלול גיבוי';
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
      extracted.sourceMethod = 'דרך מסלול גיבוי';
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
      extracted.sourceMethod = 'דרך מסלול גיבוי';
      return extracted;
    })(),
  ];

  const settled = await Promise.allSettled(tasks);
  const candidates = settled
    .filter((r): r is PromiseFulfilledResult<ExtractedRecipePayload> => r.status === 'fulfilled')
    .map((r) => r.value);
  const best = pickBestCandidate(candidates);
  if (!best) throw new Error('No recipe via proxy/cloud readers');
  best.sourceMethod = 'דרך מסלול גיבוי';
  return best;
}

export async function fetchRecipeFromUrlSmart(rawUrl: string): Promise<ExtractedRecipePayload> {
  const parsedUrl = assertPublicHttpUrl(rawUrl);
  const normalizedUrl = parsedUrl.toString();
  await assertHostResolvesPublic(parsedUrl);

  // קודם הדרכים הרגילות: הדף עצמו וה-API הציבורי של האתר (WordPress).
  // מסלולי העוקף (ארכיון/פרוקסי/קוראים חיצוניים) נכנסים רק כגיבוי נוסף
  // כשלא נמצא מתכון בדרכים הרגילות, עם אותו ניקוי וציון ביטחון.
  const [direct, wp] = await Promise.all([
    tryDirectMain(normalizedUrl),
    tryWordPressRestApi(parsedUrl).then(
      (payload) => payload,
      () => null
    ),
  ]);

  const best = pickBestCandidate([direct.payload, wp]);
  if (best) {
    best.sourceUrl = cleanSourceUrl(best.sourceUrl) || cleanSourceUrl(normalizedUrl);
    return best;
  }

  if (direct.status === 404 || direct.status === 410) {
    throw new RecipeFetchError(
      'not_found',
      'הדף בקישור לא נמצא. בדוק שהקישור נכון ומוביל לדף מתכון.'
    );
  }

  // גיבוי נוסף כשלא נמצא מתכון בדרכים הרגילות: פורמטים ציבוריים של אותו
  // אתר (הדפסה/AMP/RSS) ומסלולי העוקף — ארכיון, פרוקסי וקוראים חיצוניים.
  // כולם עוברים את אותו ניקוי, ונבחר המועמד הטוב ביותר לפי ציון ביטחון.
  const fallbackSettled = await Promise.allSettled([
    tryDirectHtmlVariants(normalizedUrl),
    tryWaybackMachine(normalizedUrl),
    tryProxyAndCloudReaders(normalizedUrl),
  ]);
  const fallbackCandidates = fallbackSettled
    .filter((r): r is PromiseFulfilledResult<ExtractedRecipePayload> => r.status === 'fulfilled')
    .map((r) => r.value);
  const fallbackBest = pickBestCandidate(fallbackCandidates);
  if (fallbackBest) {
    fallbackBest.sourceUrl = cleanSourceUrl(fallbackBest.sourceUrl) || cleanSourceUrl(normalizedUrl);
    return fallbackBest;
  }

  if (direct.blocked) {
    throw new RecipeFetchError(
      'blocked',
      'האתר חוסם גישה אוטומטית, וגם מסלולי הגיבוי לא הצליחו לחלץ ממנו מתכון. אפשר להעתיק את המתכון מהדף ולהדביק בלשונית "הדבק טקסט / בלוג", או לצלם את המתכון ולהעלות תמונה.'
    );
  }
  if (!direct.networkError) {
    throw new RecipeFetchError(
      'not_found',
      'לא נמצא מתכון בעמוד הזה. ודא שהקישור מוביל לדף מתכון, או הדבק את הטקסט בלשונית "הדבק טקסט / בלוג", או צלם את המתכון והעלה תמונה.'
    );
  }

  throw new RecipeFetchError(
    'network',
    'לא הצלחנו להגיע לאתר — ייתכן שאין חיבור או שהקישור שגוי. בדוק ונסה שוב, או הדבק את הטקסט בלשונית "הדבק טקסט / בלוג", או צלם את המתכון והעלה תמונה.'
  );
}
