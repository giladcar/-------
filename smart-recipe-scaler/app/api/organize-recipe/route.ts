import { NextRequest, NextResponse } from 'next/server';

export const maxDuration = 30;

async function callGeminiAutoModel(apiKey: string, requestBody: Record<string, unknown>) {
  const baseUrl = 'https://generativelanguage.googleapis.com/v1beta';

  // ניסיון ראשון עם הכינוי הרשמי למודל ה-Flash העדכני ביותר
  let res = await fetch(
    baseUrl + '/models/gemini-flash-latest:generateContent?key=' + apiKey,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(requestBody),
    }
  );

  if (res.status !== 404) {
    return res;
  }

  // במקרה של 404 — שליפת רשימת המודלים הפעילים בחשבון ובחירת מודל Flash נתמך אוטומטית
  const listRes = await fetch(baseUrl + '/models?key=' + apiKey);
  if (!listRes.ok) {
    return res;
  }

  const listData = await listRes.json();
  const models: Array<{ name?: string; supportedGenerationMethods?: string[] }> =
    Array.isArray(listData?.models) ? listData.models : [];

  const validFlashModels = models
    .filter((m) => {
      const name = (m.name || '').toLowerCase();
      const methods = m.supportedGenerationMethods || [];
      return (
        methods.includes('generateContent') &&
        name.includes('gemini') &&
        name.includes('flash') &&
        !name.includes('tts') &&
        !name.includes('image') &&
        !name.includes('audio') &&
        !name.includes('embedding')
      );
    })
    .sort((a, b) => {
      const aName = (a.name || '').toLowerCase();
      const bName = (b.name || '').toLowerCase();
      const aLite = aName.includes('lite') ? 1 : 0;
      const bLite = bName.includes('lite') ? 1 : 0;
      if (aLite !== bLite) return aLite - bLite;
      return bName.localeCompare(aName);
    });

  const chosenModel = validFlashModels[0]?.name;
  if (!chosenModel) {
    return res;
  }

  const modelPath = chosenModel.startsWith('models/') ? chosenModel : 'models/' + chosenModel;
  res = await fetch(
    baseUrl + '/' + modelPath + ':generateContent?key=' + apiKey,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(requestBody),
    }
  );

  return res;
}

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
      '5. אל תמציא מצרכים או שלבים שלא מופיעים בטקסט המקורי.\n\n' +
      (currentTitle ? 'כותרת נוכחית: ' + currentTitle + '\n\n' : '') +
      'טקסט המתכון לסידור:\n' +
      rawText.slice(0, 24000);

    const geminiRes = await callGeminiAutoModel(apiKey, {
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.1,
      },
    });

    if (!geminiRes.ok) {
      const errText = await geminiRes.text();
      return NextResponse.json(
        { error: 'שגיאה בתקשורת מול שירות ה-AI (' + geminiRes.status + '). ' + errText.slice(0, 140) },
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
