import { NextRequest, NextResponse } from 'next/server';
import { callGeminiWithRetryAndFallback } from '@/lib/geminiResilient';
import { parseRecipeAndNotes } from '@/lib/smartRecipeParser';

export const maxDuration = 30;

const SYSTEM_PROMPT = [
  'אתה מומחה לחילוץ וארגון מתכונים בעברית ולועזית מתוך טקסט או צילומי מסך.',
  'תקבל טקסט גולמי או תמונה אחת עד שלוש תמונות ברצף של מתכון (ייתכן שתמונה תכיל רק חלק מהמתכון, למשל רק מצרכים או רק שלבי הכנה והערות).',
  'קרא את כל הטקסט המופיע בתמונות לפי הסדר, והחזר אך ורק אובייקט JSON תקני בפורמט המדויק הבא (ללא Markdown וללא טקסט נוסף):',
  '{',
  '  "title": "שם המתכון הקצר והנקי אם מופיע, או מחרוזת ריקה אם לא מופיע",',
  '  "ingredients": ["כמות יחידה מצרך"],',
  '  "equipment": ["כלי או תבנית נדרשים"],',
  '  "steps": ["### כותרת חלק או שיטת הכנה אם קיימת", "שלב הכנה ברור"],',
  '  "notes": ["הערה, טיפ או הצעת הגשה"]',
  '}',
  'כללים מחייבים:',
  '- חלץ אך ורק מה שמופיע בפועל בטקסט או בתמונות — אל תמציא מצרכים או שלבים חסרים.',
  '- סנן רעשי ממשק, שעות, אחוזי סוללה, שמות משתמשים וסימנים לא רלוונטיים.',
  '- במצרכים: כל שורה תכיל מצרך אחד עם הכמות והיחידה שלו.',
  '- מידות תבנית וכלים שייכים תמיד לרשימת הכלים (equipment) ולא למצרכים או לשלבים.',
  '- הערות, טיפים, המלצות והבהרות (כגון "אפשר להוסיף מים לפי הצורך", "לא צריכים להיות בתבשיל הרבה נוזלים", "רק לוודא שהוא לא מתייבש") שייכים לרשימת ההערות (notes).',
  '- בשלבי הכנה: אם יש חלוקה לחלקים או שיטות הכנה, הכנס את הכותרת כפריט נפרד במערך steps שמתחיל ב-"### ".',
  '- אל תכלול מספרי סידור (כמו "1." או "•") בתחילת השורות.',
].join('\n');

interface IncomingImage {
  mimeType?: string;
  base64Data?: string;
}

type GeminiContentPart =
  | { text: string }
  | { inline_data: { mime_type: string; data: string } };

function cleanStringArray(val: unknown): string[] {
  return Array.isArray(val)
    ? val.map((item) => String(item).trim()).filter(Boolean)
    : [];
}

function stripMarkdownFences(raw: string): string {
  return raw
    .replace(/^[\x60]{3}(?:json)?\s*/i, '')
    .replace(/[\x60]{3}\s*$/i, '')
    .trim();
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const rawText = typeof body?.text === 'string' ? body.text.trim() : '';
    const rawImages: IncomingImage[] = Array.isArray(body?.images) ? body.images : [];

    const validImages = rawImages.filter(
      (img) => typeof img?.base64Data === 'string' && img.base64Data.trim().length > 20
    );

    if (!rawText && validImages.length === 0) {
      return NextResponse.json(
        { error: 'לא התקבלו תמונות או טקסט לניתוח.' },
        { status: 400 }
      );
    }

    const apiKey = process.env.GEMINI_API_KEY;

    // מצב סריקת תמונות (1 עד 3 צילומי מסך)
    if (validImages.length > 0) {
      if (!apiKey) {
        return NextResponse.json({ error: 'MISSING_API_KEY' }, { status: 400 });
      }

      const parts: GeminiContentPart[] = [
        {
          text:
            SYSTEM_PROMPT +
            '\n\nחלץ את כל תוכן המתכון מתוך ' +
            validImages.length +
            ' התמונות הבאות לפי הסדר:',
        },
      ];

      for (const img of validImages.slice(0, 3)) {
        const cleanBase64 = img.base64Data!.replace(/^data:[^;]+;base64,/, '').trim();
        parts.push({
          inline_data: {
            mime_type:
              typeof img.mimeType === 'string' && img.mimeType.startsWith('image/')
                ? img.mimeType
                : 'image/jpeg',
            data: cleanBase64,
          },
        });
      }

      const response = await callGeminiWithRetryAndFallback(apiKey, {
        contents: [{ role: 'user', parts }],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json',
        },
      });

      if (!response.ok) {
        if (response.status === 503 || response.status === 429) {
          return NextResponse.json(
            { error: 'שרתי ה-AI עמוסים כרגע באופן זמני. המתן 3 שניות ונסה שוב.' },
            { status: 503 }
          );
        }
        const errText = await response.text();
        return NextResponse.json(
          { error: 'שגיאה בתקשורת (' + response.status + '): ' + errText.slice(0, 120) },
          { status: 502 }
        );
      }

      const data = await response.json();
      const rawModelText: string =
        data?.candidates?.[0]?.content?.parts
          ?.map((p: { text?: string }) => (typeof p?.text === 'string' ? p.text : ''))
          .join('') || '';

      const cleanedJsonText = stripMarkdownFences(rawModelText);

      if (!cleanedJsonText) {
        return NextResponse.json(
          { error: 'המודל החזיר תשובה ריקה. נסה לסרוק שוב.' },
          { status: 502 }
        );
      }

      const parsed = JSON.parse(cleanedJsonText);
      const ingredients = cleanStringArray(parsed?.ingredients);
      const equipment = cleanStringArray(parsed?.equipment);
      const steps = cleanStringArray(parsed?.steps);
      const notes = cleanStringArray(parsed?.notes);
      const title = typeof parsed?.title === 'string' ? parsed.title.trim() : '';

      if (ingredients.length === 0 && steps.length === 0 && notes.length === 0) {
        return NextResponse.json(
          { error: 'לא זוהה טקסט מתכון קריא בתמונות שהועלו.' },
          { status: 422 }
        );
      }

      return NextResponse.json(
        {
          title,
          ingredients,
          equipment,
          steps,
          notes,
          source: 'gemini-ai-vision',
        },
        { status: 200 }
      );
    }

    // מצב ארגון טקסט (תאימות מלאה לאחור)
    const fallback = parseRecipeAndNotes(rawText);
    if (!apiKey) {
      return NextResponse.json({
        ...fallback,
        source: 'local-parser',
      });
    }

    const response = await callGeminiWithRetryAndFallback(apiKey, {
      contents: [
        {
          role: 'user',
          parts: [{ text: SYSTEM_PROMPT + '\n\nטקסט המתכון:\n' + rawText }],
        },
      ],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json',
      },
    });

    if (!response.ok) {
      return NextResponse.json({
        ...fallback,
        source: 'local-parser-fallback',
      });
    }

    const data = await response.json();
    const rawModelText: string =
      data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const cleanedJsonText = stripMarkdownFences(rawModelText);

    const parsed = JSON.parse(cleanedJsonText);

    const title =
      typeof parsed?.title === 'string' && parsed.title.trim()
        ? parsed.title.trim()
        : fallback.title;
    const ingredients = cleanStringArray(parsed?.ingredients);
    const equipment = cleanStringArray(parsed?.equipment);
    const steps = cleanStringArray(parsed?.steps);
    const notes = cleanStringArray(parsed?.notes);

    return NextResponse.json({
      title,
      ingredients: ingredients.length > 0 ? ingredients : fallback.ingredients,
      equipment: equipment.length > 0 ? equipment : fallback.equipment,
      steps: steps.length > 0 ? steps : fallback.steps,
      notes: notes.length > 0 ? notes : fallback.notes,
      source: 'gemini-ai',
    });
  } catch (error) {
    console.error('Structure recipe error:', error);
    return NextResponse.json(
      { error: 'אירעה שגיאה בניתוח המתכון או התמונות.' },
      { status: 500 }
    );
  }
}
