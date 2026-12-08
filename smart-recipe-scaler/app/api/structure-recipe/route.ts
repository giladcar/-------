import { geminiGenerateContentFetch } from '@/lib/geminiResilient';
import { NextResponse } from 'next/server';
import { parseRecipeAndNotes } from '@/lib/smartRecipeParser';

const SYSTEM_PROMPT = [
  'אתה מומחה לחילוץ וארגון מתכונים בעברית.',
  'תקבל טקסט גולמי (מפוסט, בלוג, הודעת וואטסאפ או סריקת OCR) שעשוי להכיל סיפורים אישיים, פרסומות או שגיאות הקלדה.',
  'עליך להחזיר אך ורק אובייקט JSON תקני בפורמט המדויק הבא (ללא Markdown וללא טקסט נוסף):',
  '{',
  '  "title": "שם המתכון הקצר והנקי (לדוגמה: לביבות תפוחי אדמה)",',
  '  "ingredients": ["כמות יחידה מצרך"],',
  '  "equipment": ["כלי או תבנית נדרשים"],',
  '  "steps": ["### כותרת חלק או שיטת הכנה אם קיימת", "שלב הכנה ברור"],',
  '  "notes": ["הערה, טיפ או הצעת הגשה"]',
  '}',
  'כללים:',
  '- זהה את שם המתכון (title) בצורה קצרה וברורה (ללא המילים "איך מכינים" או סימני שאלה).',
  '- סנן סיפורי רקע, ברכות, הקדמות לא רלוונטיות, שמות משתמשים וסימני ממשק.',
  '- במצרכים: כל שורה תכיל מצרך אחד עם הכמות והיחידה שלו. אם מופיע סימן כפל (*, x, X, ×), חשב ונרמל את הכמות.',
  '- מידות תבנית (כגון "תבנית 20*24" או "20x24") שייכות תמיד לרשימת הכלים (equipment) ולא למצרכים.',
  '- בשלבי הכנה: אם יש חלוקה לשיטות הכנה או חלקים (כגון "לביבות תפוחי אדמה מטוגנות:", "לביבות תפוחי אדמה אפויות:", "בתנור:", "בטיגון:", "להכנת הרוטב:"), הכנס את הכותרת כפריט נפרד במערך steps שמתחיל ב-"### " (לדוגמה: "### לביבות תפוחי אדמה מטוגנות") ואחריו השלבים של אותו חלק.',
  '- אל תכלול מספרי סידור (כמו "1." או "•") בתחילת השורות.',
].join('\n');

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const rawText = typeof body?.text === 'string' ? body.text.trim() : '';

    if (!rawText) {
      return NextResponse.json({ error: 'לא התקבל טקסט לניתוח.' }, { status: 400 });
    }

    const fallback = parseRecipeAndNotes(rawText);
    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
      return NextResponse.json({
        ...fallback,
        source: 'local-parser',
      });
    }

    const geminiUrl =
      '[https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent?key=](https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent?key=)' +
      encodeURIComponent(apiKey);

    const response = await geminiGenerateContentFetch(geminiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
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
      }),
    });

    if (!response.ok) {
      return NextResponse.json({
        ...fallback,
        source: 'local-parser-fallback',
      });
    }

    const data = await response.json();
    const rawModelText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const cleanedJsonText = rawModelText
      .replace(/^[\x60]{3}json\s*/i, '')
      .replace(/[\x60]{3}\s*$/i, '')
      .trim();

    const parsed = JSON.parse(cleanedJsonText);

    const title =
      typeof parsed?.title === 'string' && parsed.title.trim() ? parsed.title.trim() : fallback.title;
    const ingredients = Array.isArray(parsed?.ingredients)
      ? parsed.ingredients.map((x: unknown) => String(x).trim()).filter(Boolean)
      : fallback.ingredients;
    const equipment = Array.isArray(parsed?.equipment)
      ? parsed.equipment.map((x: unknown) => String(x).trim()).filter(Boolean)
      : fallback.equipment;
    const steps = Array.isArray(parsed?.steps)
      ? parsed.steps.map((x: unknown) => String(x).trim()).filter(Boolean)
      : fallback.steps;
    const notes = Array.isArray(parsed?.notes)
      ? parsed.notes.map((x: unknown) => String(x).trim()).filter(Boolean)
      : fallback.notes;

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
      { error: 'אירעה שגיאה בניתוח המתכון.' },
      { status: 500 }
    );
  }
}
