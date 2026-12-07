import { parseRecipeAndNotes } from './smartRecipeParser';
import { cleanDetectedRecipeTitle } from './recipeEngine';

export interface ExtractedRecipePayload {
  title: string;
  ingredients: string[];
  steps: string[];
  equipment: string[];
  notes: string[];
  sourceMethod?: string;
}

const BROWSER_HEADERS: Record<string, string> = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept:
    'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
  'Accept-Language': 'he-IL,he;q=0.9,en-US;q=0.8,en;q=0.7',
  'Cache-Control': 'no-cache',
  Pragma: 'no-cache',
  Referer: 'https://www.google.com/',
  'Upgrade-Insecure-Requests': '1',
  'Sec-Fetch-Dest': 'document',
  'Sec-Fetch-Mode': 'navigate',
  'Sec-Fetch-Site': 'cross-site',
};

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

  if (types.some((t) => t.toLowerCase() === 'recipe')) {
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

function parseHtmlForRecipe(html: string): ExtractedRecipePayload | null {
  // 1. חיפוש Schema.org JSON-LD
  const ldMatches = html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
  for (const match of ldMatches) {
    try {
      const parsedJson = JSON.parse(match[1].trim());
      const recipeNode = findRecipeNodeInJsonLd(parsedJson);
      if (recipeNode) {
        const rawTitle = typeof recipeNode.name === 'string' ? decodeHtmlEntities(recipeNode.name) : '';
        const title = cleanDetectedRecipeTitle(rawTitle);

        const rawIngs = Array.isArray(recipeNode.recipeIngredient) ? recipeNode.recipeIngredient : [];
        const ingredients = rawIngs
          .map((i) => (typeof i === 'string' ? decodeHtmlEntities(i) : ''))
          .filter(Boolean);

        const steps = extractInstructionsFromJsonLd(recipeNode.recipeInstructions);

        if (ingredients.length > 0 || steps.length > 0) {
          const smartExtras = parseRecipeAndNotes(ingredients.join('\n') + '\n' + steps.join('\n'));
          return {
            title: title || smartExtras.title,
            ingredients: ingredients.length > 0 ? ingredients : smartExtras.ingredients,
            steps: steps.length > 0 ? steps : smartExtras.steps,
            equipment: smartExtras.equipment,
            notes: smartExtras.notes,
            sourceMethod: 'Schema.org JSON-LD',
          };
        }
      }
    } catch {
      // המשך לבלוק הבא
    }
  }

  // 2. חיפוש תבניות WordPress (WPRM / Tasty Recipes)
  const wprmIngs = Array.from(
    html.matchAll(/<li[^>]*class=["'][^"']*wprm-recipe-ingredient[^"']*["'][^>]*>([\s\S]*?)<\/li>/gi)
  )
    .map((m) => decodeHtmlEntities(m[1]))
    .filter(Boolean);

  const wprmSteps = Array.from(
    html.matchAll(/<li[^>]*class=["'][^"']*wprm-recipe-instruction[^"']*["'][^>]*>([\s\S]*?)<\/li>/gi)
  )
    .map((m) => decodeHtmlEntities(m[1]))
    .filter(Boolean);

  if (wprmIngs.length > 0 && wprmSteps.length > 0) {
    const titleMatch = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
    const title = titleMatch ? cleanDetectedRecipeTitle(decodeHtmlEntities(titleMatch[1])) : '';
    const smartExtras = parseRecipeAndNotes(wprmIngs.join('\n') + '\n' + wprmSteps.join('\n'));
    return {
      title: title || smartExtras.title,
      ingredients: wprmIngs,
      steps: wprmSteps,
      equipment: smartExtras.equipment,
      notes: smartExtras.notes,
      sourceMethod: 'WPRM DOM',
    };
  }

  // 3. חילוץ טקסט נקי מתוך HTML (הסרת תפריטים, סקריפטים וסגנונות)
  const bodyClean = html
    .replace(/<script[\s\S]*?<\/script>/gi, '\n')
    .replace(/<style[\s\S]*?<\/style>/gi, '\n')
    .replace(/<nav[\s\S]*?<\/nav>/gi, '\n')
    .replace(/<footer[\s\S]*?<\/footer>/gi, '\n')
    .replace(/<\/(p|div|li|h1|h2|h3|h4|br|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');

  const plainLines = bodyClean
    .split('\n')
    .map((l) => decodeHtmlEntities(l))
    .filter((l) => l.length >= 2);

  const smart = parseRecipeAndNotes(plainLines.join('\n'));
  if (smart.ingredients.length >= 2 && smart.steps.length >= 1) {
    return {
      title: smart.title,
      ingredients: smart.ingredients,
      steps: smart.steps,
      equipment: smart.equipment,
      notes: smart.notes,
      sourceMethod: 'Smart HTML Parser',
    };
  }

  return null;
}

async function tryFetchWithTimeout(url: string, headers: Record<string, string>, timeoutMs = 12000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      headers,
      redirect: 'follow',
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchRecipeFromUrlSmart(rawUrl: string): Promise<ExtractedRecipePayload> {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawUrl.trim());
  } catch {
    throw new Error('כתובת הקישור אינה תקינה. ודא שהיא מתחילה ב-http:// או https://');
  }

  const normalizedUrl = parsedUrl.toString();

  // שכבה 1: גישה ישירה עם כותרות דפדפן מלאות
  try {
    const res = await tryFetchWithTimeout(normalizedUrl, BROWSER_HEADERS, 10000);
    if (res.ok) {
      const html = await res.text();
      const extracted = parseHtmlForRecipe(html);
      if (extracted && (extracted.ingredients.length >= 2 || extracted.steps.length >= 1)) {
        return extracted;
      }
    }
  } catch {
    // ממשיכים לשכבה הבאה
  }

  // שכבה 2: ניסיון גישה לגרסת הדפסה / AMP (עוקף חסימות בלוגים רבים)
  const altUrls: string[] = [];
  if (!normalizedUrl.includes('print=')) {
    altUrls.push(normalizedUrl + (normalizedUrl.includes('?') ? '&print=1' : '?print=1'));
  }
  if (!normalizedUrl.endsWith('/amp') && !normalizedUrl.endsWith('/amp/')) {
    altUrls.push(normalizedUrl.replace(/\/$/, '') + '/amp/');
  }

  for (const alt of altUrls) {
    try {
      const res = await tryFetchWithTimeout(alt, BROWSER_HEADERS, 8000);
      if (res.ok) {
        const html = await res.text();
        const extracted = parseHtmlForRecipe(html);
        if (extracted && extracted.ingredients.length >= 2 && extracted.steps.length >= 1) {
          return { ...extracted, sourceMethod: 'Print/AMP Bypass' };
        }
      }
    } catch {
      // ממשיכים לשכבה הבאה
    }
  }

  // שכבה 3: מעקף דרך דפדפן ענן (Jina Reader Headless Browser) לעקיפת Cloudflare וחסימות IP
  try {
    const jinaUrl = 'https://r.jina.ai/' + normalizedUrl;
    const jinaRes = await tryFetchWithTimeout(
      jinaUrl,
      {
        Accept: 'text/plain, text/markdown;q=0.9',
        'X-Return-Format': 'markdown',
        'X-Timeout': '15',
      },
      18000
    );

    if (jinaRes.ok) {
      const markdownText = await jinaRes.text();
      if (markdownText && markdownText.length > 100) {
        // ניקוי קישורי תמונות ותפריטי Markdown
        const cleanedMarkdown = markdownText
          .replace(/!\[[^\]]*\]\([^)]+\)/g, ' ')
          .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
          .replace(/^Title:\s*/im, '');

        const smart = parseRecipeAndNotes(cleanedMarkdown);
        if (smart.ingredients.length >= 2 || smart.steps.length >= 1) {
          return {
            title: smart.title,
            ingredients: smart.ingredients,
            steps: smart.steps,
            equipment: smart.equipment,
            notes: smart.notes,
            sourceMethod: 'Cloud Headless Reader',
          };
        }
      }
    }
  } catch {
    // ממשיכים לשגיאה מסודרת
  }

  throw new Error(
    'האתר חסם גישה אוטומטית (הגנת Cloudflare / התחברות). באפשרותך להעתיק את טקסט המתכון ולהדביק בלשונית "הדבק טקסט" או להעלות צילום מסך.'
  );
}
