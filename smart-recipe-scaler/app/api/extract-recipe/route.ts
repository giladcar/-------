import { NextRequest, NextResponse } from 'next/server';
import { fetchRecipeFromUrlSmart } from '@/lib/smartRecipeFetcher';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const url = typeof body?.url === 'string' ? body.url.trim() : '';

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
