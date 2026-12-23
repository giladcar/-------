import { NextRequest, NextResponse } from 'next/server';
import { callGeminiWithRetryAndFallback } from '@/lib/geminiResilient';
import { cleanDetectedRecipeTitle } from '@/lib/recipeEngine';

export const maxDuration = 30;

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    if (new TextEncoder().encode(rawBody).byteLength > 200_000) {
      return NextResponse.json({ error: 'הטקסט גדול מדי לעיבוד.' }, { status: 413 });
    }
    const body = JSON.parse(rawBody);
    const rawText = typeof body?.rawText === 'string' ? body.rawText.trim().slice(0, 60000) : '';
    const currentTitle = typeof body?.currentTitle === 'string' ? body.currentTitle.trim().slice(0, 160) : '';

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
      '8. השאר ב-"equipment" אך ורק כלים שמופיעים במפורש בטקסט — לעולם אל תמציא כלי (למשל תבנית אפייה) שלא נכתב.\n' +
      '9. הכותרת חייבת להיות שם המתכון מהמקור בלבד — לעולם לא שורת מצרך ראשונה ולא קיצור של הכותרת למילה אחת. הסר אימוג׳ים והאשטגים מהכותרת.\n' +
      '10. שמור כמויות בדיוק: עשרוניים (2.5), פסיק עשרוני (2,5), שברים, טווחים (2-3), כמויות במילים (שלושת רבעי, חצי, half cup) וכמות משתמעת (כוס סוכר) ומשקל בסוגריים.\n' +
      '11. כותרות קבוצת מצרכים (לציפוי, להגשה, למילוי, לבצק, לרוטב) יישארו בתוך ingredients כפריט "### כותרת", והמצרכים שאחריהן יישארו מצרכים — לא שלבים.\n' +
      '12. אל תמזג שלבי הכנה נפרדים לשלב אחד. סנן האשטגים, תיוגים, "לינק בביו", "שמרו את הפוסט" ורעש חברתי.\n\n' +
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

    const ingredients = cleanArray(parsed.ingredients).slice(0, 200);
    let title = typeof parsed.title === 'string' ? cleanDetectedRecipeTitle(parsed.title) : '';
    const firstIng = ingredients.find((i) => !i.startsWith('###')) || '';
    if (!title || title === firstIng || /^(?:-?\d|חצי|רבע|half)\b/i.test(title) ||
        /^(?:\d+(?:[.,]\d+)?\s*)?(?:גרם|כוסות?|כפות?|כפיות?|g|kg|ml|cups?|tbsp|tsp)\s+/i.test(title)) {
      title = cleanDetectedRecipeTitle(currentTitle);
    }
    const equipment = cleanArray(parsed.equipment).filter((e) => {
      const noun = e.trim().split(/\s+/)[0];
      return noun.length >= 3 && rawText.includes(noun);
    });
    return NextResponse.json(
      {
        title,
        ingredients,
        equipment,
        steps: cleanArray(parsed.steps).slice(0, 200),
        notes: cleanArray(parsed.notes).slice(0, 100),
      },
      { status: 200 }
    );
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'שגיאה בלתי צפויה בסידור המתכון עם AI.';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
