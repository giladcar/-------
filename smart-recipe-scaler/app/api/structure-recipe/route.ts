import { NextRequest, NextResponse } from 'next/server';
import { callGeminiWithRetryAndFallback } from '@/lib/geminiResilient';
import { parseRecipeAndNotes } from '@/lib/smartRecipeParser';
import { cleanDetectedRecipeTitle } from '@/lib/recipeEngine';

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
  '- הכותרת היא שם המתכון המדויק מהמקור בלבד — לעולם לא שורת מצרך (למשל לא "גרם קמח" ולא "g flour") ולא קיצור למילה אחת. אם אין כותרת, החזר מחרוזת ריקה.',
  '- שמור כמויות בדיוק: עשרוניים 2.5 ו-0.5, פסיק עשרוני 2,5, שברים, טווחים 2-3, כמויות במילים (שלושת רבעי, חצי כוס, half cup, salt to taste) ומשקל בסוגריים.',
  '- כותרות קבוצת מצרכים (לציפוי, להגשה, למילוי) יישארו ב-ingredients כ-"### כותרת" והמצרכים שאחריהן נשארים מצרכים.',
  '- אל תמזג שלבים נפרדים. כלים (equipment) רק אם מופיעים במפורש — אל תמציא תבנית אפייה או כלי אחר.',
  '- סנן האשטגים, תיוגים, לינק בביו ורעש חברתי. שורת זמן או טמפרטורה היא שלב, לא מצרך.',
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
    const rawBody = await request.text();
    if (new TextEncoder().encode(rawBody).byteLength > 12_000_000) {
      return NextResponse.json({ error: 'הקלט גדול מדי לעיבוד.' }, { status: 413 });
    }
    const body = JSON.parse(rawBody);
    const rawText = typeof body?.text === 'string' ? body.text.trim().slice(0, 60000) : '';
    const rawImages: IncomingImage[] = Array.isArray(body?.images) ? body.images.slice(0, 3) : [];
    const allowedMime = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif']);
    const validImages = rawImages.filter((img) => {
      if (typeof img?.base64Data !== 'string') return false;
      const data = img.base64Data.replace(/^data:[^;]+;base64,/, '').trim();
      return data.length > 20 && data.length <= 4_000_000 && /^[A-Za-z0-9+/=\s]+$/.test(data) &&
        (typeof img.mimeType !== 'string' || allowedMime.has(img.mimeType.toLowerCase()));
    });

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
              typeof img.mimeType === 'string' &&
              ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif'].includes(img.mimeType.toLowerCase())
                ? img.mimeType.toLowerCase()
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
      let title = typeof parsed?.title === 'string' ? cleanDetectedRecipeTitle(parsed.title) : '';
      const firstIng = ingredients.find((i) => !i.startsWith('###')) || '';
      if (title === firstIng || /^(?:-?\d|חצי|רבע|half)\b/i.test(title) ||
          /^(?:\d+(?:[.,]\d+)?\s*)?(?:גרם|ק"ג|מ"ל|כוסות?|כפות?|כפיות?|g|kg|ml|l|cups?|tbsp|tsp)\s+/i.test(title)) {
        title = '';
      }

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

    const ingredients = cleanStringArray(parsed?.ingredients).slice(0, 200);
    let title = typeof parsed?.title === 'string' ? cleanDetectedRecipeTitle(parsed.title) : '';
    const firstIng = ingredients.find((i) => !i.startsWith('###')) || '';
    if (!title || title === firstIng || /^(?:-?\d|חצי|רבע|half)\b/i.test(title) ||
        /^(?:\d+(?:[.,]\d+)?\s*)?(?:גרם|כוסות?|כפות?|כפיות?|g|kg|ml|cups?|tbsp|tsp)\s+/i.test(title)) {
      title = fallback.title;
    }
    const equipment = cleanStringArray(parsed?.equipment).filter((e) => {
      const noun = e.trim().split(/\s+/)[0];
      return noun.length >= 3 && rawText.includes(noun);
    });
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
