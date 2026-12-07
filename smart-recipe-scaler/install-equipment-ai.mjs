import fs from 'fs';
import path from 'path';

const rootDir = process.cwd();
const pkgPath = path.join(rootDir, 'package.json');

if (!fs.existsSync(pkgPath)) {
  console.error('❌ לא נמצא package.json. הרץ מתוך תיקיית smart-recipe-scaler.');
  process.exit(1);
}

const useSrc = fs.existsSync(path.join(rootDir, 'src', 'app'));
const routePath = path.join(
  rootDir,
  useSrc ? 'src/app/api/structure-recipe/route.ts' : 'app/api/structure-recipe/route.ts'
);
const parserPath = path.join(
  rootDir,
  useSrc ? 'src/lib/smartRecipeParser.ts' : 'lib/smartRecipeParser.ts'
);
const importerPath = path.join(
  rootDir,
  useSrc
    ? 'src/components/RecipeScreenshotsImporter.tsx'
    : 'components/RecipeScreenshotsImporter.tsx'
);

// 1. עדכון app/api/structure-recipe/route.ts כך שיחזיר גם רשימת כלים וציוד (equipment)
if (!fs.existsSync(routePath)) {
  console.error('❌ לא נמצא ' + routePath);
  process.exit(1);
}

fs.writeFileSync(routePath + '.bak', fs.readFileSync(routePath, 'utf8'), 'utf8');

const upgradedRouteCode = `import { NextRequest, NextResponse } from 'next/server';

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
].join('\\n');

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
      ? 'חלק את המתכון הבא ל-4 (1. מצרכים, 2. כלים וציוד שצריך להביא בהתחלה כמו תבנית או קערה, 3. אופן ההכנה, 4. הערות טיפים והחלפות). אל תשנה שום דבר במתכון, אל תרשום שום טקסט לא קשור, ולכל פריט רד שורה:\\n\\n' +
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
                .replace(/^(?:\\d+[.)]|[•\\-*▪▫])\\s*/, '')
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
`;

fs.writeFileSync(routePath, upgradedRouteCode, 'utf8');
console.log('✅ עודכן ' + routePath + ' לחילוץ כלים וציוד (equipment)');

// 2. הוספת חילוץ כלים וציוד מקומי לגיבוי בתוך lib/smartRecipeParser.ts
if (fs.existsSync(parserPath)) {
  fs.writeFileSync(parserPath + '.bak', fs.readFileSync(parserPath, 'utf8'), 'utf8');
  let parserCode = fs.readFileSync(parserPath, 'utf8');

  if (!parserCode.includes('extractEquipmentFromText')) {
    parserCode = parserCode.replace(
      'export interface SmartParsedRecipe {\n  ingredients: string[];\n  steps: string[];\n  notes: string[];\n}',
      'export interface SmartParsedRecipe {\n  ingredients: string[];\n  equipment: string[];\n  steps: string[];\n  notes: string[];\n}'
    );

    const equipmentHelper = `
export function extractEquipmentFromText(text: string): string[] {
  const found: string[] = [];
  const seen = new Set<string>();

  const patterns: Array<{ regex: RegExp; fallbackLabel?: string }> = [
    { regex: /\\b(סיר\\s+(?:רחב\\s+ושטוח|רחב|גדול|בינוני|קטן|לחץ|סוטאז'|סוטאז))\\b/g },
    { regex: /\\bסיר\\b/g, fallbackLabel: 'סיר' },
    { regex: /\\b(מחבת\\s+(?:רחבה|גדולה|פסים|נון-סטיק|עמוקה))\\b/g },
    { regex: /\\bמחבת\\b/g, fallbackLabel: 'מחבת' },
    { regex: /\\b(תבנית\\s+(?:אפייה|אינגליש\\s+קייק|עגולה|מלבנית|מרובעת|תנור|שקעים|קפיצית)(?:\\s+\\d+)?)/g },
    { regex: /\\bתבנית\\b/g, fallbackLabel: 'תבנית אפייה' },
    { regex: /\\b(קערת\\s+(?:ערבוב|מיקסר|הגשה))\\b/g },
    { regex: /\\bקערה\\b/g, fallbackLabel: 'קערה' },
    { regex: /\\bנייר\\s+אפייה\\b/g, fallbackLabel: 'נייר אפייה' },
    { regex: /\\bרדיד\\s+אלומיניום\\b/g, fallbackLabel: 'רדיד אלומיניום' },
    { regex: /\\bניילון\\s+נצמד\\b/g, fallbackLabel: 'ניילון נצמד' },
    { regex: /\\bמטרפה\\b/g, fallbackLabel: 'מטרפה' },
    { regex: /\\bלקקן\\b/g, fallbackLabel: 'לקקן' },
    { regex: /\\bמערוך\\b/g, fallbackLabel: 'מערוך' },
    { regex: /\\bפומפייה\\b/g, fallbackLabel: 'פומפייה' },
    { regex: /\\bמסננת\\b/g, fallbackLabel: 'מסננת' },
    { regex: /\\bקרש\\s+חיתוך\\b/g, fallbackLabel: 'קרש חיתוך' },
    { regex: /\\bמיקסר\\b/g, fallbackLabel: 'מיקסר' },
    { regex: /\\bבלנדר(?:\\s+מוט)?\\b/g },
    { regex: /\\bמעבד\\s+מזון\\b/g, fallbackLabel: 'מעבד מזון' },
  ];

  for (const p of patterns) {
    let m: RegExpExecArray | null;
    p.regex.lastIndex = 0;
    while ((m = p.regex.exec(text)) !== null) {
      const label = (p.fallbackLabel || m[1] || m[0]).trim();
      if (!seen.has(label)) {
        // אם כבר קיים "סיר רחב ושטוח", לא נוסיף גם "סיר" כללי
        const hasMoreSpecific = Array.from(seen).some((existing) => existing.startsWith(label + ' '));
        if (!hasMoreSpecific) {
          seen.add(label);
          found.push(label);
        }
      }
    }
  }

  return found;
}
`;

    parserCode = parserCode.replace(
      'export function parseRecipeAndNotes(rawInput: string): SmartParsedRecipe {',
      equipmentHelper + '\nexport function parseRecipeAndNotes(rawInput: string): SmartParsedRecipe {'
    );

    parserCode = parserCode.replace(
      '  return {\n    ingredients,\n    steps,\n    notes,\n  };',
      '  const equipment = extractEquipmentFromText(recipeSentences.join(\'\\n\'));\n\n  return {\n    ingredients,\n    equipment,\n    steps,\n    notes,\n  };'
    );

    fs.writeFileSync(parserPath, parserCode, 'utf8');
    console.log('✅ עודכן ' + parserPath + ' עם זיהוי כלים מקומי לגיבוי');
  }
}

// 3. עדכון components/RecipeScreenshotsImporter.tsx להע ברת רשימת  הכלים מה-AI
if (fs.existsSync(importerPath)) {
  fs.writeFileSync(importerPath + '.bak', fs.readFileSync(importerPath, 'utf8'), 'utf8');
  let importerCode = fs.readFileSync(importerPath, 'utf8');

  if (!importerCode.includes('equipment?: string[]')) {
    importerCode = importerCode.replace(
      'export interface StructuredImageResult {\n  ingredients: string[];\n  steps: string[];\n  notes: string[];',
      'export interface StructuredImageResult {\n  ingredients: string[];\n  equipment?: string[];\n  steps: string[];\n  notes: string[];'
    );

    importerCode = importerCode.replace(
      '          ingredients: data.ingredients || [],\n          steps: data.steps || [],',
      '          ingredients: data.ingredients || [],\n          equipment: data.equipment || [],\n          steps: data.steps || [],'
    );

    fs.writeFileSync(importerPath, importerCode, 'utf8');
    console.log('✅ עודכן ' + importerPath + ' להעברת כלים וציוד');
  }
}