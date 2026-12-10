const normalizeServerUrl = (u: string) => { const t = u.trim(); return t && !/^https?:\/\//i.test(t) && /^[a-z0-9.-]+\.[a-z]{2,}/i.test(t) ? 'https://' + t : t; };
const normalizeBodyUrl = <T extends { url?: unknown }>(d: T): T => { if (d && typeof d.url === 'string') { (d as { url: string }).url = normalizeServerUrl(d.url); } return d; };
import { NextRequest, NextResponse } from 'next/server';
import {
  fetchRecipeFromUrlSmart,
  parseHtmlForRecipe,
  parsePlainTextForRecipe,
} from '@/lib/smartRecipeFetcher';

export const maxDuration = 30;

export async function POST(req: NextRequest) {
  try {
    const body = normalizeBodyUrl(await req.json());
    const url = typeof body?.url === 'string' ? body.url.trim() : '';
    const rawHtml = typeof body?.rawHtml === 'string' ? body.rawHtml : '';
    const rawText = typeof body?.rawText === 'string' ? body.rawText : '';
    const sourceHint = typeof body?.sourceHint === 'string' ? body.sourceHint : 'Browser Relay';

    if (rawHtml && rawHtml.length > 150) {
      const parsedFromHtml = await parseHtmlForRecipe(rawHtml, sourceHint);
      if (parsedFromHtml) {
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
      return NextResponse.json({ error: 'נא להזין כתובת קישור תקינה.' }, { status: 400 });
    }

    const result = await fetchRecipeFromUrlSmart(url);
    return NextResponse.json(result, { status: 200 });
  } catch (err: unknown) {
    const message =
      err instanceof Error
        ? err.message
        : 'לא ניתן היה לחלץ את המתכון מהקישור. נסה להדביק את הטקסט ישירות.';
    return NextResponse.json({ error: message }, { status: 422 });
  }
}
