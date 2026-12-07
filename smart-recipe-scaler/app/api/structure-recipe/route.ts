import { NextRequest, NextResponse } from 'next/server';

const DAILY_MAX_REQUESTS = 50;
let currentDayKey = '';
let dailyRequestCount = 0;

function checkAndIncrementQuota(): boolean {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== currentDayKey) {
    currentDayKey = today;
    dailyRequestCount = 0;
  }
  if (dailyRequestCount >= DAILY_MAX_REQUESTS) {
    return false;
  }
  dailyRequestCount += 1;
  return true;
}

const SYSTEM_PROMPT = [
  'אתה מנוע פירוק וסידור מתכונים מדויק.',
  'קבל את טקסט המתכון (או צילומי המסך של המתכון) וחלק אותו ל-4 חלקים בלבד:',
  '1. ingredients (מצרכים) — רק חומרי הגלם והכמויות שלהם. כל מצרך בשורה נפרדת.',
  '2. equipment (כלים וציוד להביא בהתחלה) — כל כלי מטבח, סיר, מחבת, תבנית אפייה, קערה, מטרפה, בלנדר, מעבד מזון, מסננת, קרש חיתוך, נייר אפייה או כלי עזר שמוזכר או נדרש במתכון. כל כלי בשורה נפרדת (לדוגמה: "סיר רחב ושטוח", "קערת ערבוב", "תבנית אפייה").',
  '3. steps (אופן ההכנה) — רק פעולות ההכנה, הבישול או האפייה המעשיות. כל שלב בשורה נפרדת לפי הסדר.',
  '4. notes (הערות, טיפים והחלפות) — רק טיפים, אזהרות בישול ("רק לוודא ש...", "לפי הצורך") והצעות החלפה ("אפשר להחליף...", "אני שמתי במקום..."). כל הערה בשורה נפרדת.',
  '',
  'כללי ברזל מחייבים:',
  '- אל תרשום שום טקסט לא קשור! התעלם לחלוטין מהקדמות, סיפורים אישיים מבלוגים, ברכות ("בתיאבון", "שבת שלום"), בקשות ללייק/עוקב, פרסומות, קישורים, שמות משתמשים, תאריכים, שעות, אחוזי סוללה וכותרות כלליות.',
  '- אסור לשנות, להמציא, להוסיף או להשמיט שום פרט או מילה מתוך המתכון עצמו.',
  '- תקן אך ורק שיבושי הקלדה או סריקה ברורים (כמו סימני שאלה מיותרים או אותיות משובשות מ-OCR) כדי שהעברית תהיה תקינה.',
  '- עבור מצרכים, כלים ואופן ההכנה חובה להחזיר כל פריט וכל שלב כאיבר נפרד במערך (ירידת שורה לכל פריט ולכל שלב).',
  '- אם המתכון כתוב כפסקה רציפה (כמו בסטורי), חלץ מתוכה את כל המצרכים עם הכמויות לרשימת המצרכים, את הכלים הנדרשים לרשימת הכלים, ואת פעולות ההכנה לרשימת אופן ההכנה.',
  '- אל תכלול מספרי סידור (כמו "1." או "•") בתחילת השורות.',
  '- אם מופיע סימן כפל (*, x, X, ×) בכמות מצרך (כגון "2 * 100 גרם שוקולד" או "2x כוסות קמח" או "ביצים X2"), חשב ונרמל את הכמות בצורה נקייה במצרכים.',
  '- מידות תבנית (כגון "תבנית 20*24" או "תבנית 20x24" או "20X24") שייכות תמיד לרשימת הכלים והציוד (equipment) ולעולם לא למצרכים.',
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

    if (!checkAndIncrementQuota()) {
      return NextResponse.json(
        { error: 'הגעת למגבלת 50 הסריקות היומית שהוגדרה להגנה על המפתח.', fallbackNeeded: true },
        { status: 429 }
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
      ? 'חלק את המתכון הבא ל-4 (1. מצרכים, 2. כלים וציוד שצריך להביא בהתחלה כמו תבנית או קערה, 3. אופן ההכנה, 4. הערות טיפים והחלפות). אל תשנה שום דבר במתכון, אל תרשום שום טקסט לא קשור, ולכל פריט רד שורה:\n\n' +
        rawText
      : 'חלץ וחלק את המתכון מתוך צילומי המסך המצורפים ל-4 (1. מצרכים, 2. כלים וציוד שצריך להביא בהתחלה כמו תבנית או קערה, 3. אופן ההכנה, 4. הערות טיפים והחלפות). אל תשנה שום דבר במתכון, אל תרשום שום טקסט לא קשור, ולכל פריט רד שורה.';

    userParts.push({ text: instructionText });

    const geminiUrl =
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=' +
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
          temperature: 0.05,
          responseMimeType: 'application/json',
          responseSchema: {
            type: 'OBJECT',
            properties: {
              ingredients: {
                type: 'ARRAY',
                items: { type: 'STRING' },
                description: 'רשימת המצרכים בלבד, כל מצרך בשורה נפרדת ללא שינוי מהמתכון',
              },
              equipment: {
                type: 'ARRAY',
                items: { type: 'STRING' },
                description: 'כלים וציוד שצריך להביא בהתחלה (סיר, מחבת, תבנית, קערה, נייר אפייה וכו), כל כלי בשורה נפרדת',
              },
              steps: {
                type: 'ARRAY',
                items: { type: 'STRING' },
                description: 'שלבי אופן ההכנה בלבד, כל שלב בשורה נפרדת ללא שינוי מהמתכון',
              },
              notes: {
                type: 'ARRAY',
                items: { type: 'STRING' },
                description: 'הערות, טיפים והחלפות מתוך המתכון בלבד, כל הערה בשורה נפרדת',
              },
            },
            required: ['ingredients', 'equipment', 'steps', 'notes'],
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
      equipment?: string[];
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
      equipment: cleanList(parsed.equipment),
      steps: cleanList(parsed.steps),
      notes: cleanList(parsed.notes),
      sourceMethod: 'gemini-3.5-flash-lite',
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'שגיאה בעיבוד המתכון עם Gemini';
    return NextResponse.json({ error: msg, fallbackNeeded: true }, { status: 500 });
  }
}
