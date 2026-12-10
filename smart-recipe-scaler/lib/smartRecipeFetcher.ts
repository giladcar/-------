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
  });
  if (localCandidate) return localCandidate;

  const aiCandidate = await extractWithGeminiIfConfigured(cleanText, methodLabel);
  if (aiCandidate) return aiCandidate;

  return null;
}

async function tryFetchWithTimeout(
  url: string,
  headers: Record<string, string>,
  timeoutMs = 10000
): Promise<Response> {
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
    const res = await tryFetchWithTimeout(
      endpoint,
      {
        Accept: 'application/json',
        'User-Agent': CHROME_HEADERS['User-Agent'],
        Referer: origin + '/',
      },
      8500
    );
    if (!res.ok) throw new Error('WP endpoint not ok');
    const data = await res.json();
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
      const res = await tryFetchWithTimeout(
        origin + '/wp-json/oembed/1.0/embed?url=' + encodeURIComponent(parsedUrl.toString()),
        { Accept: 'application/json', 'User-Agent': CHROME_HEADERS['User-Agent'] },
        8500
      );
      if (!res.ok) throw new Error('oEmbed failed');
      const data = await res.json();
      if (typeof data?.html === 'string' && data.html.length > 100) {
        const extracted = await parseHtmlForRecipe(data.html, 'WordPress oEmbed', data.title || '');
        if (extracted) return extracted;
      }
      throw new Error('No recipe in oEmbed');
    })()
  );

  return firstFulfilled(wpTasks);
}

async function tryDirectHtmlVariants(normalizedUrl: string): Promise<ExtractedRecipePayload> {
  const cleanBase = normalizedUrl.replace(/\/$/, '');
  const candidates = [
    normalizedUrl,
    cleanBase + '/feed/',
    normalizedUrl + (normalizedUrl.includes('?') ? '&print=1' : '?print=1'),
    cleanBase + '/amp/',
  ];

  const tasks = candidates.map(async (targetUrl, idx) => {
    const res = await tryFetchWithTimeout(targetUrl, CHROME_HEADERS, 8500);
    if (!res.ok) throw new Error('Direct HTTP ' + res.status);
    const bodyText = await res.text();

    if (targetUrl.endsWith('/feed/')) {
      const cdataMatch = bodyText.match(/<content:encoded><!\[CDATA\[([\s\S]*?)\]\]><\/content:encoded>/i);
      const titleMatch = bodyText.match(/<item>[\s\S]*?<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i);
      if (cdataMatch && cdataMatch[1]) {
        const extracted = await parseHtmlForRecipe(
          cdataMatch[1],
          'RSS Feed',
          titleMatch ? decodeHtmlEntities(titleMatch[1]) : ''
        );
        if (extracted) return extracted;
      }
      throw new Error('No recipe in RSS');
    }

    const extracted = await parseHtmlForRecipe(bodyText, idx === 0 ? 'Direct Fetch' : 'Print/AMP');
    if (!extracted) throw new Error('No recipe in direct HTML');
    return extracted;
  });

  return firstFulfilled(tasks);
}

async function tryWaybackMachine(normalizedUrl: string): Promise<ExtractedRecipePayload> {
  const availRes = await tryFetchWithTimeout(
    'https://archive.org/wayback/available?url=' + encodeURIComponent(normalizedUrl),
    { Accept: 'application/json' },
    9000
  );
  if (!availRes.ok) throw new Error('Wayback API unavailable');
  const availJson = await availRes.json();
  const closestUrl: string | undefined = availJson?.archived_snapshots?.closest?.url;
  if (!closestUrl) throw new Error('No Wayback snapshot');

  const rawSnapshotUrl = closestUrl
    .replace(/^http:/i, 'https:')
    .replace(/\/web\/(\d+)\//, '/web/$1id_/');

  const snapRes = await tryFetchWithTimeout(rawSnapshotUrl, { Accept: 'text/html' }, 11000);
  if (!snapRes.ok) throw new Error('Wayback snapshot fetch failed');
  const html = await snapRes.text();
  const extracted = await parseHtmlForRecipe(html, 'Web Archive');
  if (!extracted) throw new Error('No recipe in Wayback snapshot');
  return extracted;
}

async function tryProxyAndCloudReaders(normalizedUrl: string): Promise<ExtractedRecipePayload> {
  const tasks: Array<Promise<ExtractedRecipePayload>> = [
    (async () => {
      const res = await tryFetchWithTimeout(
        'https://api.allorigins.win/get?url=' + encodeURIComponent(normalizedUrl),
        { Accept: 'application/json' },
        10000
      );
      if (!res.ok) throw new Error('AllOrigins failed');
      const json = await res.json();
      const html = typeof json?.contents === 'string' ? json.contents : '';
      const extracted = await parseHtmlForRecipe(html, 'Cloud Proxy 1');
      if (!extracted) throw new Error('No recipe in AllOrigins');
      return extracted;
    })(),

    (async () => {
      const res = await tryFetchWithTimeout(
        'https://api.codetabs.com/v1/proxy?quest=' + encodeURIComponent(normalizedUrl),
        { Accept: 'text/html' },
        10000
      );
      if (!res.ok) throw new Error('CodeTabs failed');
      const html = await res.text();
      const extracted = await parseHtmlForRecipe(html, 'Cloud Proxy 2');
      if (!extracted) throw new Error('No recipe in CodeTabs');
      return extracted;
    })(),

    (async () => {
      const res = await tryFetchWithTimeout(
        'https://s.jina.ai/' + encodeURIComponent(normalizedUrl),
        { Accept: 'text/plain' },
        12000
      );
      if (!res.ok) throw new Error('Jina Search failed');
      const txt = await res.text();
      const extracted = await parsePlainTextForRecipe(txt, 'Search Index Cache');
      if (!extracted) throw new Error('No recipe in Jina Search');
      return extracted;
    })(),

    (async () => {
      const res = await tryFetchWithTimeout(
        'https://r.jina.ai/' + normalizedUrl,
        {
          Accept: 'text/plain, text/markdown;q=0.9',
          'X-Return-Format': 'markdown',
          'X-Timeout': '12',
        },
        13000
      );
      if (!res.ok) throw new Error('Jina Reader failed');
      const markdownText = await res.text();
      const extracted = await parsePlainTextForRecipe(markdownText, 'Cloud Reader');
      if (!extracted) throw new Error('No recipe in Jina Reader');
      return extracted;
    })(),
  ];

  return firstFulfilled(tasks);
}

export async function fetchRecipeFromUrlSmart(rawUrl: string): Promise<ExtractedRecipePayload> {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawUrl.trim());
  } catch {
    throw new Error('כתובת הקישור אינה תקינה. ודא שהיא מתחילה ב-http:// או https://');
  }

  const normalizedUrl = parsedUrl.toString();

  try {
    return await firstFulfilled([
      tryWordPressRestApi(parsedUrl),
      tryDirectHtmlVariants(normalizedUrl),
      tryWaybackMachine(normalizedUrl),
      tryProxyAndCloudReaders(normalizedUrl),
    ]);
  } catch {
    throw new Error(
      'האתר מוגן בחומת אש קשיחה שחוסמת גישה אוטומטית. ניתן להעתיק את המתכון מהדף ולהדביק בלשונית "הדבק טקסט / בלוג".'
    );
  }
}
