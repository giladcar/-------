import { NextRequest, NextResponse } from 'next/server';

const SYSTEM_PROMPT = [
  'אתה מנוע פירוק וסידור מתכונים מדויק.',
  'קבל את טקסט המתכון (או צילומי המסך של המתכון) וחלק אותו ל-3 חלקים בלבד:',
  '1. ingredients (מצרכים) — כל מצרך בשורה נפרדת, כולל כמות ויחידת מידה כפי שמופיעות במתכון.',
  '2. steps (אופן ההכנה) — כל שלב הכנה בשורה נפרדת, לפי סדר ההכנה.',
  '3. notes (הערות, טיפים והחלפות) — כל הערה, טיפ, אזהרה ("רק לוודא ש...", "לפי הצורך"), או הצעת החלפה ("אני שמתי במקום...", "אפשר להחליף..."), כל הערה בשורה נפרדת.',
  '',
  'כללי ברזל:',
  '- אסור לשנות, להמציא, להוסיף או להשמיט שום פרט או מילה מהמתכון המקורי.',
  '- תקן אך ורק שיבושי הקלדה/סריקה ברורים (כמו סימני שאלה מיותרים או אותיות משובשות מ-OCR) כדי שהעברית תהיה תקינה וקריאה.',
  '- עבור מצרכים ואופן ההכנה חובה להחזיר כל פריט וכל שלב כאיבר נפרד במערך (שורה נפרדת לכל פריט).',
  '- אם המתכון כתוב כפסקה רציפה (כמו בסטורי), חלץ מתוכה את כל המצרכים עם הכמויות שלהם לרשימת המצרכים, ואת פעולות ההכנה לרשימת אופן ההכנה.',
  '- אל תכלול מספרי סידור (כמו "1." או "•") בתחילת השורות.',
].join('\n');

interface ImagePayload {
  mimeType: string;
  base64Data: string;
}

export async function POST(req: NextRequest) {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: 'MISSING_API_KEY', fallbackNeeded: true },
        { status: 503 }
      );
    }

    const body = (await req.json()) as {
      rawText?: string;
      images?: ImagePayload[];
    };

    const rawText = (body.rawText || '').trim();
    const images = Array.isArray(body.images) ? body.images.slice(0, 3) : [];

    if (!rawText && images.length === 0) {
      return NextResponse.json(
        { error: 'לא התקבל טקסט או תמונות לסידור המתכון.' },
        { status: 400 }
      );
    }

    const userParts: Array<Record<string, unknown>> = [];

    for (const img of images) {
      if (img.base64Data && img.mimeType) {
        userParts.push({
          inlineData: {
            mimeType: img.mimeType,
            data: img.base64Data,
          },
        });
      }
    }

    const instructionText = rawText
      ? 'חלק את המתכון הבא ל-3 (1. מצרכים, 2. אופן ההכנה, 3. הערות טיפים והחלפות). אל תשנה שום דבר במתכון, ולמצרכים ולאופן ההכנה רד שורה בכל פריט/שלב:\n\n' +
        rawText
      : 'חלץ וחלק את המתכון מתוך צילומי המסך המצורפים ל-3 (1. מצרכים, 2. אופן ההכנה, 3. הערות טיפים והחלפות). אל תשנה שום דבר במתכון, ולמצרכים ולאופן ההכנה רד שורה בכל פריט/שלב.';

    userParts.push({ text: instructionText });

    const geminiUrl =
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent?key=' +
      encodeURIComponent(apiKey);

    const response = await fetch(geminiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: SYSTEM_PROMPT }],
        },
        contents: [
          {
            role: 'user',
            parts: userParts,
          },
        ],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json',
          responseSchema: {
            type: 'OBJECT',
            properties: {
              ingredients: {
                type: 'ARRAY',
                items: { type: 'STRING' },
                description: 'רשימת המצרכים, כל מצרך בשורה נפרדת ללא שינוי מהמתכון',
              },
              steps: {
                type: 'ARRAY',
                items: { type: 'STRING' },
                description: 'שלבי אופן ההכנה, כל שלב בשורה נפרדת ללא שינוי מהמתכון',
              },
              notes: {
                type: 'ARRAY',
                items: { type: 'STRING' },
                description: 'הערות, טיפים והחלפות מתוך המתכון, כל הערה בשורה נפרדת',
              },
            },
            required: ['ingredients', 'steps', 'notes'],
          },
        },
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      return NextResponse.json(
        { error: 'Gemini API error: ' + response.status + ' ' + errText, fallbackNeeded: true },
        { status: 502 }
      );
    }

    const data = (await response.json()) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{ text?: string }>;
        };
      }>;
    };

    const jsonText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    if (!jsonText) {
      return NextResponse.json(
        { error: 'תשובה ריקה מ-Gemini', fallbackNeeded: true },
        { status: 502 }
      );
    }

    const parsed = JSON.parse(jsonText) as {
      ingredients?: string[];
      steps?: string[];
      notes?: string[];
    };

    const cleanList = (arr?: string[]) =>
      Array.isArray(arr)
        ? arr
            .map((x) =>
              String(x)
                .replace(/^(?:\d+[.)]|[•\-*▪▫])\s*/, '')
                .trim()
            )
            .filter(Boolean)
        : [];

    return NextResponse.json({
      ingredients: cleanList(parsed.ingredients),
      steps: cleanList(parsed.steps),
      notes: cleanList(parsed.notes),
      sourceMethod: 'gemini-flash-lite',
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'שגיאה בעיבוד המתכון עם Gemini';
    return NextResponse.json({ error: msg, fallbackNeeded: true }, { status: 500 });
  }
}
