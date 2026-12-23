import { NextRequest, NextResponse } from 'next/server';
import {
  fetchRecipeFromUrlSmart,
  parseHtmlForRecipe,
  parsePlainTextForRecipe,
  assertPublicHttpUrl,
  RecipeFetchError,
} from '@/lib/smartRecipeFetcher';

export const maxDuration = 30;

const MAX_PAYLOAD_BYTES = 1_500_000; // 1.5MB הגבלת גודל קלט

const normalizeServerUrl = (u: string): string => {
  const t = u.trim();
  if (!t) return '';
  if (!/^https?:\/\//i.test(t) && /^[a-z0-9.-]+\.[a-z]{2,}/i.test(t)) {
    return 'https://' + t;
  }
  return t;
};

export async function POST(req: NextRequest) {
  try {
    const rawBodyText = await req.text();
    if (new TextEncoder().encode(rawBodyText).byteLength > MAX_PAYLOAD_BYTES) {
      return NextResponse.json({ error: 'תוכן הדף גדול מדי לעיבוד.' }, { status: 413 });
    }

    const body = JSON.parse(rawBodyText) as Record<string, unknown>;
    const rawUrlInput = typeof body?.url === 'string' ? body.url.trim() : '';
    const url = normalizeServerUrl(rawUrlInput);
    const rawHtml = typeof body?.rawHtml === 'string' ? body.rawHtml : '';
    const rawText = typeof body?.rawText === 'string' ? body.rawText : '';
    const sourceHint = typeof body?.sourceHint === 'string' ? body.sourceHint.replace(/[^\w \-•]/g, '').slice(0, 40) || 'Browser Relay' : 'Browser Relay';

    if (url) {
      try {
        assertPublicHttpUrl(url);
      } catch (e) {
        return NextResponse.json({ error: e instanceof Error ? e.message : 'קישור לא תקין.' }, { status: 400 });
      }
    }

    if (rawHtml && rawHtml.length > 150) {
      const parsedFromHtml = await parseHtmlForRecipe(rawHtml, sourceHint);
      if (parsedFromHtml) {
        if (url && !parsedFromHtml.sourceUrl) parsedFromHtml.sourceUrl = url;
        return NextResponse.json(parsedFromHtml, { status: 200 });
      }
    }

    if (rawText && rawText.length > 100) {
      const parsedFromText = await parsePlainTextForRecipe(rawText, sourceHint);
      if (parsedFromText) {
        return NextResponse.json(parsedFromText, { status: 200 });
      }
    }

    if (!url) {
      return NextResponse.json({ error: 'קישור לא תקין. נא להזין כתובת URL מלאה של מתכון.' }, { status: 400 });
    }

    const result = await fetchRecipeFromUrlSmart(url);
    return NextResponse.json(result, { status: 200 });
  } catch (err: unknown) {
    if (err instanceof RecipeFetchError) {
      const status = err.kind === 'invalid' ? 400 : err.kind === 'not_found' ? 404 : 422;
      return NextResponse.json({ error: err.message, kind: err.kind }, { status });
    }
    return NextResponse.json(
      { error: 'לא נמצא מתכון מובנה בקישור זה. נסה קישור ישיר לעמוד מתכון או הדבק את הטקסט.' },
      { status: 422 }
    );
  }
}