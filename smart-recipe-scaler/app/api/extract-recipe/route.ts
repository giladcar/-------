import { NextResponse } from 'next/server';
import {
  cleanDetectedRecipeTitle,
  extractRecipeFromText,
  splitStepHeadingAndBody,
} from '@/lib/recipeEngine';

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
    .replace(/\s+/g, ' ')
    .trim();
}

function stripTags(html: string): string {
  return decodeHtmlEntities(html.replace(/<[^>]*>/g, ' '));
}

function parseInstructionsNode(node: unknown): string[] {
  const results: string[] = [];
  if (!node) return results;

  const pushCleaned = (raw: string) => {
    const clean = decodeHtmlEntities(raw).replace(/^\d+[.)]\s*/, '').trim();
    if (clean.length <= 2) return;
    const split = splitStepHeadingAndBody(clean);
    if (split.heading) results.push('### ' + split.heading);
    if (split.body) results.push(split.body);
  };

  if (typeof node === 'string') {
    const lines = node
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 2);
    for (const l of lines) pushCleaned(l);
    return results;
  }

  if (Array.isArray(node)) {
    for (const item of node) {
      results.push(...parseInstructionsNode(item));
    }
    return results;
  }

  if (typeof node === 'object') {
    const obj = node as Record<string, unknown>;
    if (obj['@type'] === 'HowToSection') {
      if (typeof obj.name === 'string' && obj.name.trim()) {
        results.push('### ' + decodeHtmlEntities(obj.name));
      }
      if (obj.itemListElement) {
        results.push(...parseInstructionsNode(obj.itemListElement));
      }
      return results;
    }
    if (typeof obj.text === 'string') {
      pushCleaned(obj.text);
    } else if (typeof obj.name === 'string' && !obj.itemListElement) {
      pushCleaned(obj.name);
    } else if (obj.itemListElement) {
      results.push(...parseInstructionsNode(obj.itemListElement));
    }
  }

  return results;
}

function findRecipeInJsonLd(data: unknown): { title: string; ingredients: string[]; steps: string[] } | null {
  if (!data) return null;

  if (Array.isArray(data)) {
    for (const item of data) {
      const found = findRecipeInJsonLd(item);
      if (found) return found;
    }
    return null;
  }

  if (typeof data === 'object') {
    const obj = data as Record<string, unknown>;
    const rawType = obj['@type'];
    const types = Array.isArray(rawType) ? rawType : [rawType];

    if (types.some((t) => typeof t === 'string' && t.toLowerCase() === 'recipe')) {
      const rawIng = obj.recipeIngredient || obj.ingredients;
      const ingredients = Array.isArray(rawIng)
        ? rawIng.map((i) => decodeHtmlEntities(String(i))).filter(Boolean)
        : [];
      const steps = parseInstructionsNode(obj.recipeInstructions);
      const title = typeof obj.name === 'string' ? cleanDetectedRecipeTitle(decodeHtmlEntities(obj.name)) : '';

      if (ingredients.length > 0 || steps.length > 0) {
        return { title, ingredients, steps };
      }
    }

    if (obj['@graph']) {
      return findRecipeInJsonLd(obj['@graph']);
    }
  }

  return null;
}

function extractTitleFromHtml(html: string): string {
  const h1Match = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  if (h1Match) {
    const t = cleanDetectedRecipeTitle(stripTags(h1Match[1]));
    if (t.length >= 3) return t;
  }
  const ogMatch = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i);
  if (ogMatch) {
    const t = cleanDetectedRecipeTitle(decodeHtmlEntities(ogMatch[1]));
    if (t.length >= 3) return t;
  }
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (titleMatch) {
    const t = cleanDetectedRecipeTitle(stripTags(titleMatch[1]));
    if (t.length >= 3) return t;
  }
  return '';
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const rawUrl = typeof body?.url === 'string' ? body.url.trim() : '';

    if (!rawUrl) {
      return NextResponse.json({ error: 'נא להזין כתובת URL תקינה של מתכון.' }, { status: 400 });
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(rawUrl.startsWith('http') ? rawUrl : 'https://' + rawUrl);
    } catch {
      return NextResponse.json({ error: 'כתובת הקישור אינה תקינה.' }, { status: 400 });
    }

    const res = await fetch(parsedUrl.toString(), {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'he-IL,he;q=0.9,en-US;q=0.8,en;q=0.7',
      },
      cache: 'no-store',
    });

    if (!res.ok) {
      return NextResponse.json(
        { error: 'האתר חסם את הגישה (קוד ' + res.status + '). נסה להעתיק ולהדביק את טקסט המתכון.' },
        { status: 422 }
      );
    }

    const html = await res.text();
    const htmlTitle = extractTitleFromHtml(html);

    const ldMatches = [...html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
    for (const m of ldMatches) {
      try {
        const jsonContent = m[1].trim();
        const parsedJson = JSON.parse(jsonContent);
        const recipeData = findRecipeInJsonLd(parsedJson);
        if (recipeData && (recipeData.ingredients.length > 0 || recipeData.steps.length > 0)) {
          return NextResponse.json({
            title: recipeData.title || htmlTitle,
            ingredients: recipeData.ingredients,
            steps: recipeData.steps,
            sourceMethod: 'json-ld',
          });
        }
      } catch {
        // ממשיכים לבלוק הבא
      }
    }

    const cleanedHtml = html
      .replace(/<script[\s\S]*?<\/script>/gi, '\n')
      .replace(/<style[\s\S]*?<\/style>/gi, '\n')
      .replace(/<nav[\s\S]*?<\/nav>/gi, '\n')
      .replace(/<footer[\s\S]*?<\/footer>/gi, '\n')
      .replace(/<(h2|h3|h4)[^>]*>([\s\S]*?)<\/\1>/gi, (_, __, inner) => '\n' + stripTags(inner) + ':\n')
      .replace(/<\/(li|p|div|h1|h2|h3|h4|tr|br)>/gi, '\n')
      .replace(/<br\s*\/?>/gi, '\n');

    const plainText = stripTags(
      cleanedHtml
        .split('\n')
        .map((line) => line.replace(/<[^>]*>/g, ' ').trim())
        .filter(Boolean)
        .join('\n')
    );

    const textLines = cleanedHtml
      .split('\n')
      .map((line) => stripTags(line))
      .filter((line) => line.length > 1)
      .join('\n');

    const fallbackParsed = extractRecipeFromText(textLines || plainText);

    if (fallbackParsed.ingredients.length === 0 && fallbackParsed.steps.length === 0) {
      return NextResponse.json(
        { error: 'לא זוהו מצרכים או שלבי הכנה בדף זה. נסה להעתיק ולהדביק את טקסט המתכון.' },
        { status: 422 }
      );
    }

    return NextResponse.json({
      title: htmlTitle,
      ingredients: fallbackParsed.ingredients,
      steps: fallbackParsed.steps,
      sourceMethod: 'html-fallback',
    });
  } catch (err) {
    console.error('Extract recipe error:', err);
    return NextResponse.json(
      { error: 'אירעה שגיאה בחילוץ המתכון מהקישור. נסה להדביק את הטקסט ישירות.' },
      { status: 500 }
    );
  }
}
