import { NextRequest, NextResponse } from 'next/server';
import { callGeminiWithRetryAndFallback } from '@/lib/geminiResilient';

export const maxDuration = 30;

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const rawText = typeof body?.rawText === 'string' ? body.rawText.trim() : '';
    const currentTitle = typeof body?.currentTitle === 'string' ? body.currentTitle.trim() : '';

    if (!rawText || rawText.length < 15) {
      return NextResponse.json(
        { error: 'אין מספיק טקסט מתכון לסידור. הדבק או כתוב מתכון תחילה.' },
        { status: 400 }
      );
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: 'מפתח GEMINI_API_KEY אינו מוגדר בקובץ .env.local או בהגדרות השרת.' },
        { status: 400 }
      );
    }

    const prompt =
      'אתה עורך מתכונים מקצועי. קבל טקסט מתכון שעשוי להיות מבולגן או מעורבב, וסדר אותו בצורה מושלמת ומדויקת.\n' +
      'החזר אך ורק JSON תקני במבנה הבא:\n' +
      '{\n' +
      '  "title": "שם המתכון הנקי",\n' +
      '  "ingredients": ["רשימת מצרכים עם כמויות ויחידות מדויקות בלבד"],\n' +
      '  "equipment": ["רשימת כלים, תבניות, מידות תבניות, נייר אפייה וציוד נדרש"],\n' +
      '  "steps": ["שלבי הכנה כרונולוגיים וברורים בלבד. כותרות משנה יתחילו ב-### "],\n' +
      '  "notes": ["הערות מידה (כגון כוס מידה 250 מ\\"ל), טיפים, המלצות והחלפות"]\n' +
      '}\n\n' +
      'חוקים מחייבים:\n' +
      '1. שמור על שפת המקור (עברית/אנגלית) ועל הכמויות והמספרים המדויקים מהמתכון המקורי.\n' +
      '2. העבר הערות כלליות והערות על כוסות מידה (למשל "השימוש בכוס מידה של 250 מ\\"ל") אך ורק ל-"notes" — לעולם לא ל-"steps".\n' +
      '3. העבר מפרט תבניות וכלים (למשל "2 תבניות אינגליש קייק או תבנית עגולה 24-26 ס\\"מ מרופדות בנייר אפייה") אך ורק ל-"equipment" — לעולם לא ל-"steps" או "ingredients".\n' +
      '4. השאר ב-"steps" אך ורק פעולות הכנה, הקצפה, ערבוב, בישול ואפייה אמיתיות לפי הסדר.\n' +
      '5. אל תמציא מצרכים או שלבים שלא מופיעים בטקסט המקורי.\n' +
      '6. אם בטקסט מופיעים כמה מתכונים או גרסאות (למשל "(1) מתכון ללביבות..." ו-"(2) מתכון ל..."), שים את הכותרת הכללית ב-"title" בלבד, ואת כותרת כל תת-מתכון הכנס ל-"steps" עם קידומת "### " וללא מספור כמו (1) או (2).\n' +
      '7. אם בשורת מצרכים מופיעים שני מצרכים נפרדים מופרדים בפסיק (כגון "שני שליש כפית מלח, קמצוץ פלפל שחור"), פצל אותם לשני פריטים נפרדים במערך "ingredients".\n' +
      '8. השאר ב-"equipment" את כל הכלים והעזרים הנדרשים כולל נייר סופג ונייר אפייה.\n\n' +
      (currentTitle ? 'כותרת נוכחית: ' + currentTitle + '\n\n' : '') +
      'טקסט המתכון לסידור:\n' +
      rawText.slice(0, 24000);

    const geminiRes = await callGeminiWithRetryAndFallback(
      apiKey,
      {
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.1,
        },
      },
      'gemini-flash-latest'
    );

    if (!geminiRes.ok) {
      if (geminiRes.status === 503 || geminiRes.status === 429) {
        return NextResponse.json(
          { error: 'שרתי ה-AI של Google עמוסים כרגע באופן זמני. המתן 3 שניות ולחץ שוב.' },
          { status: 503 }
        );
      }
      const errText = await geminiRes.text();
      return NextResponse.json(
        { error: 'שגיאה בתקשורת מול שירות ה-AI (' + geminiRes.status + '). ' + errText.slice(0, 120) },
        { status: 502 }
      );
    }

    const geminiJson = await geminiRes.json();
    const rawJsonOutput = geminiJson?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawJsonOutput) {
      return NextResponse.json(
        { error: 'ה-AI לא החזיר תשובה תקינה. נסה שוב.' },
        { status: 502 }
      );
    }

    const parsed = JSON.parse(rawJsonOutput);

    const cleanArray = (arr: unknown): string[] =>
      Array.isArray(arr)
        ? arr.map((item) => String(item).trim()).filter(Boolean)
        : [];

    return NextResponse.json(
      {
        title: typeof parsed.title === 'string' ? parsed.title.trim() : currentTitle,
        ingredients: cleanArray(parsed.ingredients),
        equipment: cleanArray(parsed.equipment),
        steps: cleanArray(parsed.steps),
        notes: cleanArray(parsed.notes),
      },
      { status: 200 }
    );
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'שגיאה בלתי צפויה בסידור המתכון עם AI.';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
