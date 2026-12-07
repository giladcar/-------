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

const HEADER_PROFILES: Array<{ name: string; headers: Record<string, string> }> = [
  {
    name: 'Social Preview Crawler',
    headers: {
      'User-Agent': 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'he-IL,he;q=0.9,en-US;q=0.8,en;q=0.7',
    },
  },
  {
    name: 'WhatsApp Link Preview',
    headers: {
      'User-Agent': 'WhatsApp/2.23.20.0',
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'he-IL,he;q=0.9,en;q=0.7',
    },
  },
  {
    name: 'Desktop Chrome',
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
      'Accept-Language': 'he-IL,he;q=0.9,en-US;q=0.8,en;q=0.7',
    },
  },
  {
    name: 'Mobile Safari',
    headers: {
      'User-Agent':
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'he-IL,he;q=0.9,en;q=0.7',
    },
  },
];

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
  if (content.length < 400 && (lower.includes('403 forbidden') || lower.includes('access denied'))) {
    return true;
  }
  return false;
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

  const cleanIngredients = payload.ingredients
    .map((i) => i.trim())
    .filter((i) => !isNoiseLine(i) && i.length >= 2);

  const cleanSteps = payload.steps
    .map((s) => s.trim())
    .filter((s) => !isNoiseLine(s) && s.length >= 3);

  const cleanEquipment = payload.equipment
    .map((e) => e.trim())
    .filter((e) => !isNoiseLine(e));

  const cleanNotes = payload.notes
    .map((n) => n.trim())
    .filter((n) => !isNoiseLine(n));

  let cleanTitle = (payload.title || '').trim();
  if (/^(https?:\/\/|www\.)/i.test(cleanTitle)) {
    cleanTitle = '';
  }

  // אימות קפדני: חייבים להיות לפחות 2 מצרכים אמיתיים (או מצרך אחד + 2 שלבים אמיתיים)
  const hasRealContent =
    cleanIngredients.length >= 2 || (cleanIngredients.length >= 1 && cleanSteps.length >= 2);

  if (!hasRealContent) {
    return null;
  }

  return {
    title: cleanTitle,
    ingredients: cleanIngredients,
    steps: cleanSteps,
    equipment: cleanEquipment,
    notes: cleanNotes,
    sourceMethod: payload.sourceMethod,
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

function htmlToCleanText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, '\n')
    .replace(/<style[\s\S]*?<\/style>/gi, '\n')
    .replace(/<nav[\s\S]*?<\/nav>/gi, '\n')
    .replace(/<header[\s\S]*?<\/header>/gi, '\n')
    .replace(/<footer[\s\S]*?<\/footer>/gi, '\n')
    .replace(/<aside[\s\S]*?<\/aside>/gi, '\n')
    .replace(/<\/(p|div|li|h1|h2|h3|h4|br|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .split('\n')
    .map((l) => decodeHtmlEntities(l))
    .filter((l) => l.length >= 2)
    .join('\n');
}

async function extractWithGeminiIfConfigured(plainText: string, methodLabel: string): Promise<ExtractedRecipePayload | null> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || plainText.length < 80) return null;

  try {
    const trimmedText = plainText.slice(0, 18000);
    const prompt =
      'Extract the cooking/baking recipe from the webpage text below. Return ONLY valid JSON with keys: ' +
      '"title" (string), "ingredients" (array of strings with exact quantities), "equipment" (array of strings for tools/pans/appliances), ' +
      '"steps" (array of strings, prefix subheadings with "### "), "notes" (array of strings). ' +
      'Keep original language (Hebrew/English). Ignore ads, comments, and navigation.\n\n' +
      trimmedText;

    const res = await fetch(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=' + apiKey,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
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
      equipment: Array.isArray(parsed.equipment) ? parsed.equipment.map(String) : [],
      notes: Array.isArray(parsed.notes) ? parsed.notes.map(String) : [],
      sourceMethod: methodLabel + ' + AI',
    });
  } catch {
    return null;
  }
}

async function parseHtmlForRecipe(html: string, methodLabel: string): Promise<ExtractedRecipePayload | null> {
  if (!html || isBlockedPage(html)) return null;

  // 1. חיפוש Schema.org JSON-LD (נתמך ב-10 דקות, ניקי ב, מאקו, וואלה ורוב אתרי המתכונים)
  const ldMatches = html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi);
  for (const match of ldMatches) {
    try {
      const rawBlock = match[1].trim();
      const parsedJson = JSON.parse(rawBlock);
      const recipeNode = findRecipeNodeInJsonLd(parsedJson);
      if (recipeNode) {
        const rawTitle = typeof recipeNode.name === 'string' ? decodeHtmlEntities(recipeNode.name) : '';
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

        if (ingredients.length > 0 || steps.length > 0) {
          const smartExtras = parseRecipeAndNotes(ingredients.join('\n') + '\n' + steps.join('\n'));
          const candidate = sanitizeExtractedPayload({
            title: title || smartExtras.title,
            ingredients: ingredients.length > 0 ? ingredients : smartExtras.ingredients,
            steps: steps.length > 0 ? steps : smartExtras.steps,
            equipment: smartExtras.equipment,
            notes: smartExtras.notes,
            sourceMethod: methodLabel + ' • JSON-LD',
          });
          if (candidate) return candidate;
        }
      }
    } catch {
      // המשך לבלוק JSON-LD הבא
    }
  }

  // 2. חיפוש תבניות WordPress Recipe Maker / Tasty Recipes
  const wprmIngs = Array.from(
    html.matchAll(/<li[^>]*class=["'][^"']*(?:wprm-recipe-ingredient|tasty-recipes-ingredients)[^"']*["'][^>]*>([\s\S]*?)<\/li>/gi)
  )
    .map((m) => decodeHtmlEntities(m[1]))
    .filter(Boolean);

  const wprmSteps = Array.from(
    html.matchAll(/<li[^>]*class=["'][^"']*(?:wprm-recipe-instruction|tasty-recipes-instructions)[^"']*["'][^>]*>([\s\S]*?)<\/li>/gi)
  )
    .map((m) => decodeHtmlEntities(m[1]))
    .filter(Boolean);

  if (wprmIngs.length >= 2) {
    const titleMatch = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
    const title = titleMatch ? cleanDetectedRecipeTitle(decodeHtmlEntities(titleMatch[1])) : '';
    const smartExtras = parseRecipeAndNotes(wprmIngs.join('\n') + '\n' + wprmSteps.join('\n'));
    const candidate = sanitizeExtractedPayload({
      title: title || smartExtras.title,
      ingredients: wprmIngs,
      steps: wprmSteps.length > 0 ? wprmSteps : smartExtras.steps,
      equipment: smartExtras.equipment,
      notes: smartExtras.notes,
      sourceMethod: methodLabel + ' • Recipe Card',
    });
    if (candidate) return candidate;
  }

  // 3. חילוץ טקסט נקי מתוך HTML + ניתוח חכם / AI
  const cleanText = htmlToCleanText(html);
  const smart = parseRecipeAndNotes(cleanText);
  const localCandidate = sanitizeExtractedPayload({
    title: smart.title,
    ingredients: smart.ingredients,
    steps: smart.steps,
    equipment: smart.equipment,
    notes: smart.notes,
    sourceMethod: methodLabel + ' • Smart Parser',
  });
  if (localCandidate) return localCandidate;

  // 4. ניסיון חילוץ בעזרת Gemini API אם הדף נטען בהצלחה אך המבנה לא סטנדרטי
  const aiCandidate = await extractWithGeminiIfConfigured(cleanText, methodLabel);
  if (aiCandidate) return aiCandidate;

  return null;
}

async function tryFetchWithTimeout(url: string, headers: Record<string, string>, timeoutMs = 11000): Promise<Response> {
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

  // שלב 1: ניסיון עם פרופילי דפדפן וסורקי תצוגה מקדימה (עוקף חסימות של אתרי מתכונים ישראליים כמו 10 דקות)
  for (const profile of HEADER_PROFILES) {
    try {
      const res = await tryFetchWithTimeout(normalizedUrl, profile.headers, 9000);
      if (res.ok) {
        const html = await res.text();
        const extracted = await parseHtmlForRecipe(html, profile.name);
        if (extracted) return extracted;
      }
    } catch {
      // ממשיכים לפרופיל הבא
    }
  }

  // שלב 2: ניסיון גרסאות הדפסה / AMP עם כותרות תצוגה מקדימה
  const altUrls: string[] = [];
  if (!normalizedUrl.includes('print=')) {
    altUrls.push(normalizedUrl + (normalizedUrl.includes('?') ? '&print=1' : '?print=1'));
  }
  if (!normalizedUrl.endsWith('/amp') && !normalizedUrl.endsWith('/amp/')) {
    altUrls.push(normalizedUrl.replace(/\/$/, '') + '/amp/');
  }

  for (const alt of altUrls) {
    try {
      const res = await tryFetchWithTimeout(alt, HEADER_PROFILES[0].headers, 8000);
      if (res.ok) {
        const html = await res.text();
        const extracted = await parseHtmlForRecipe(html, 'Print/AMP');
        if (extracted) return extracted;
      }
    } catch {
      // ממשיכים
    }
  }

  // שלב 3: מעקף דרך שרתי פרוקסי חיצוניים (עוקף חסימת IP של שרתים)
  const proxyUrls = [
    {
      name: 'Edge Proxy 1',
      url: 'https://api.allorigins.win/get?url=' + encodeURIComponent(normalizedUrl),
      isJsonWrapped: true,
    },
    {
      name: 'Edge Proxy 2',
      url: 'https://api.codetabs.com/v1/proxy?quest=' + encodeURIComponent(normalizedUrl),
      isJsonWrapped: false,
    },
  ];

  for (const proxy of proxyUrls) {
    try {
      const res = await tryFetchWithTimeout(proxy.url, { Accept: 'application/json, text/html' }, 12000);
      if (res.ok) {
        let html = '';
        if (proxy.isJsonWrapped) {
          const json = await res.json();
          html = typeof json?.contents === 'string' ? json.contents : '';
        } else {
          html = await res.text();
        }
        const extracted = await parseHtmlForRecipe(html, proxy.name);
        if (extracted) return extracted;
      }
    } catch {
      // ממשיכים
    }
  }

  // שלב 4: קורא דפדפן ענן (Jina Reader) עם ניקוי קפדני של שגיאות והודעות מערכת
  try {
    const jinaUrl = 'https://r.jina.ai/' + normalizedUrl;
    const jinaRes = await tryFetchWithTimeout(
      jinaUrl,
      {
        Accept: 'text/plain, text/markdown;q=0.9',
        'X-Return-Format': 'markdown',
        'X-Engine': 'browser',
        'X-Timeout': '15',
      },
      18000
    );

    if (jinaRes.ok) {
      const markdownText = await jinaRes.text();
      if (markdownText && !isBlockedPage(markdownText)) {
        const cleanedLines = markdownText
          .split('\n')
          .filter(
            (line) =>
              !/^(Title|URL Source|Published Time|Markdown Content|Warning)\s*:/i.test(line.trim())
          )
          .join('\n')
          .replace(/!\[[^\]]*\]\([^)]+\)/g, ' ')
          .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');

        const smart = parseRecipeAndNotes(cleanedLines);
        const candidate = sanitizeExtractedPayload({
          title: smart.title,
          ingredients: smart.ingredients,
          steps: smart.steps,
          equipment: smart.equipment,
          notes: smart.notes,
          sourceMethod: 'Cloud Browser',
        });
        if (candidate) return candidate;

        const aiCandidate = await extractWithGeminiIfConfigured(cleanedLines, 'Cloud Browser');
        if (aiCandidate) return aiCandidate;
      }
    }
  } catch {
    // ממשיכים להודעת שגיאה ברורה
  }

  throw new Error(
    'האתר חסם גישה אוטומטית (הגנת Cloudflare / אנטי-בוט). ניתן להעתיק את המתכון מהאתר ולהדביק בלשונית "הדבק טקסט / בלוג" או לצלם מסך בלשונית "חלץ מתמונה".'
  );
}
