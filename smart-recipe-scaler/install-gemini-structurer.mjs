import fs from 'fs';
import path from 'path';

const rootDir = process.cwd();
const pkgPath = path.join(rootDir, 'package.json');

if (!fs.existsSync(pkgPath)) {
  console.error('❌ לא נמצא package.json. הרץ מתוך תיקיית smart-recipe-scaler.');
  process.exit(1);
}

const useSrc = fs.existsSync(path.join(rootDir, 'src', 'app'));
const apiDir = path.join(rootDir, useSrc ? 'src/app/api/structure-recipe' : 'app/api/structure-recipe');
const pagePath = path.join(rootDir, useSrc ? 'src/app/page.tsx' : 'app/page.tsx');
const importerPath = path.join(
  rootDir,
  useSrc ? 'src/components/RecipeScreenshotsImporter.tsx' : 'components/RecipeScreenshotsImporter.tsx'
);

fs.mkdirSync(apiDir, { recursive: true });

// 1. יצירת נתיב שרת שמריץ Gemini 2.5 Flash-Lite עם Structured JSON Output
const apiRouteCode = `import { NextRequest, NextResponse } from 'next/server';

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
      ? 'חלק את המתכון הבא ל-3 (1. מצרכים, 2. אופן ההכנה, 3. הערות טיפים והחלפות). אל תשנה שום דבר במתכון, ולמצרכים ולאופן ההכנה רד שורה בכל פריט/שלב:\\n\\n' +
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
                .replace(/^(?:\\d+[.)]|[•\\-*▪▫])\\s*/, '')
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
`;

fs.writeFileSync(path.join(apiDir, 'route.ts'), apiRouteCode, 'utf8');
console.log('✅ נוצר ' + path.join(apiDir, 'route.ts') + ' (Gemini 2.5 Flash-Lite)');

// 2. עדכון רכיב 3 התמונות כך שישלח את התמונות ישירות ל-Gemini Flash-Lite (ועם גיבוי OCR מקומי אם אין מפתח)
if (fs.existsSync(importerPath)) {
  fs.writeFileSync(importerPath + '.bak', fs.readFileSync(importerPath, 'utf8'), 'utf8');

  const upgradedImporterCode = `'use client';

import React, { useState, useRef } from 'react';
import { createWorker } from 'tesseract.js';
import { cleanOcrNoise } from '@/lib/smartRecipeParser';

interface ScreenshotSlot {
  file: File;
  previewUrl: string;
}

export interface StructuredImageResult {
  ingredients: string[];
  steps: string[];
  notes: string[];
  imageCount: number;
  usedGemini: boolean;
  rawFallbackText?: string;
}

interface RecipeScreenshotsImporterProps {
  darkMode: boolean;
  onExtractedStructured?: (result: StructuredImageResult) => void;
  onExtractedCombinedText: (combinedText: string, imageCount: number) => void;
}

const SLOT_LABELS = ['צילום 1 (התחלה)', 'צילום 2 (המשך)', 'צילום 3 (סוף)'];

async function fileToCompressedBase64(file: File): Promise<{ mimeType: string; base64Data: string }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      try {
        const maxDim = 1600;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          reject(new Error('Canvas context unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
        URL.revokeObjectURL(objectUrl);
        const base64Data = dataUrl.split(',')[1] || '';
        resolve({ mimeType: 'image/jpeg', base64Data });
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err);
      }
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(objectUrl);
      reject(err);
    };
    img.src = objectUrl;
  });
}

async function fallbackLocalOcr(files: File[], onProgress: (pct: number) => void): Promise<string> {
  const worker = await createWorker(['heb', 'eng'], 1, {
    logger: (m: { status?: string; progress?: number }) => {
      if (m.status === 'recognizing text' && typeof m.progress === 'number') {
        onProgress(Math.round(m.progress * 100));
      }
    },
  });
  try {
    const parts: string[] = [];
    for (const file of files) {
      const res = await worker.recognize(file);
      const cleaned = cleanOcrNoise(res?.data?.text || '');
      if (cleaned) parts.push(cleaned);
    }
    return parts.join('\\n\\n').trim();
  } finally {
    await worker.terminate();
  }
}

export default function RecipeScreenshotsImporter({
  darkMode,
  onExtractedStructured,
  onExtractedCombinedText,
}: RecipeScreenshotsImporterProps) {
  const [slots, setSlots] = useState<Array<ScreenshotSlot | null>>([null, null, null]);
  const [scanning, setScanning] = useState<boolean>(false);
  const [progressText, setProgressText] = useState<string>('');
  const [progressPct, setProgressPct] = useState<number>(0);
  const [ocrError, setOcrError] = useState<string | null>(null);

  const multiInputRef = useRef<HTMLInputElement | null>(null);
  const singleInputRefs = [
    useRef<HTMLInputElement | null>(null),
    useRef<HTMLInputElement | null>(null),
    useRef<HTMLInputElement | null>(null),
  ];

  const setSlotFile = (index: number, file: File) => {
    setOcrError(null);
    setSlots((prev) => {
      const next = [...prev];
      if (next[index]?.previewUrl) URL.revokeObjectURL(next[index]!.previewUrl);
      next[index] = { file, previewUrl: URL.createObjectURL(file) };
      return next;
    });
  };

  const handleMultiFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setOcrError(null);
    const imageFiles = Array.from(fileList)
      .filter((f) => f.type.startsWith('image/'))
      .slice(0, 3);

    if (imageFiles.length === 0) {
      setOcrError('יש לבחור קבצי תמונה בלבד (PNG, JPG, WebP).');
      return;
    }

    setSlots((prev) => {
      const next = [...prev];
      const hasEmpty = next.some((s) => s === null);
      if (!hasEmpty) {
        next.forEach((s) => {
          if (s?.previewUrl) URL.revokeObjectURL(s.previewUrl);
        });
        return [0, 1, 2].map((i) =>
          imageFiles[i]
            ? { file: imageFiles[i], previewUrl: URL.createObjectURL(imageFiles[i]) }
            : null
        );
      }
      let cursor = 0;
      for (let i = 0; i < 3 && cursor < imageFiles.length; i++) {
        if (next[i] === null) {
          const f = imageFiles[cursor++];
          next[i] = { file: f, previewUrl: URL.createObjectURL(f) };
        }
      }
      return next;
    });
  };

  const removeSlot = (index: number) => {
    setSlots((prev) => {
      const next = [...prev];
      if (next[index]?.previewUrl) URL.revokeObjectURL(next[index]!.previewUrl);
      next[index] = null;
      return next;
    });
  };

  const clearAllSlots = () => {
    setSlots((prev) => {
      prev.forEach((s) => {
        if (s?.previewUrl) URL.revokeObjectURL(s.previewUrl);
      });
      return [null, null, null];
    });
    setOcrError(null);
    setProgressText('');
    setProgressPct(0);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const pastedImages: File[] = [];
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.startsWith('image/')) {
        const f = items[i].getAsFile();
        if (f) pastedImages.push(f);
      }
    }
    if (pastedImages.length > 0) {
      e.preventDefault();
      const dt = new DataTransfer();
      pastedImages.slice(0, 3).forEach((f) => dt.items.add(f));
      handleMultiFiles(dt.files);
    }
  };

  const filledCount = slots.filter(Boolean).length;

  const handleScanScreenshots = async () => {
    const activeFiles = slots
      .filter((s): s is ScreenshotSlot => s !== null)
      .map((s) => s.file);

    if (activeFiles.length === 0) {
      setOcrError('יש להעלות לפחות צילום מסך אחד (עד 3 תמונות לאותו מתכון ארוך).');
      return;
    }

    setScanning(true);
    setOcrError(null);
    setProgressPct(25);
    setProgressText('מנתח את צילומי המסך עם Gemini Flash-Lite...');

    try {
      const encodedImages = await Promise.all(activeFiles.map(fileToCompressedBase64));
      setProgressPct(60);

      const res = await fetch('/api/structure-recipe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ images: encodedImages }),
      });

      const data = await res.json();

      if (res.ok && Array.isArray(data.ingredients)) {
        setProgressPct(100);
        setProgressText('חולץ וסודר בהצלחה מ-' + activeFiles.length + ' תמונות (Gemini Flash-Lite)!');
        if (onExtractedStructured) {
          onExtractedStructured({
            ingredients: data.ingredients || [],
            steps: data.steps || [],
            notes: data.notes || [],
            imageCount: activeFiles.length,
            usedGemini: true,
          });
        } else {
          const combined = [
            'מצרכים:',
            ...(data.ingredients || []),
            '',
            'אופן ההכנה:',
            ...(data.steps || []),
            '',
            ...(data.notes || []).map((n: string) => 'הערה: ' + n),
          ].join('\\n');
          onExtractedCombinedText(combined, activeFiles.length);
        }
        return;
      }

      // גיבוי מקומי אם אין מפתח API מוגדר עדיין
      setProgressText('עובר לגיבוי OCR מקומי...');
      const localText = await fallbackLocalOcr(activeFiles, setProgressPct);
      if (!localText) {
        setOcrError('לא זוהה טקסט ברור בתמונות.');
      } else {
        onExtractedCombinedText(localText, activeFiles.length);
        setProgressText('הסריקה הושלמה (גיבוי מקומי).');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'שגיאה בסריקת התמונות';
      setOcrError('שגיאה: ' + msg);
    } finally {
      setScanning(false);
    }
  };

  return (
    <div
      dir="rtl"
      onPaste={handlePaste}
      className={
        'p-4 rounded-xl border space-y-3 ' +
        (darkMode ? 'bg-slate-800/60 border-slate-700' : 'bg-amber-50/40 border-amber-200/80')
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-bold">
            סריקת צילומי מסך / סטורי למתכון (עד 3 תמונות ברצף — Gemini Flash-Lite)
          </h3>
          <p className={'text-[11px] ' + (darkMode ? 'text-slate-400' : 'text-stone-500')}>
            קורא כל תמונה במדויק ומפריד אוטומטית ל-1. מצרכים, 2. אופן ההכנה, 3. הערות וטיפים
          </p>
        </div>

        <div className="flex items-center gap-2">
          <input
            ref={multiInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              handleMultiFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            disabled={scanning}
            onClick={() => multiInputRef.current?.click()}
            className={
              'px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ' +
              (darkMode
                ? 'bg-slate-800 hover:bg-slate-700 text-amber-300 border-slate-600'
                : 'bg-white hover:bg-amber-50 text-amber-900 border-amber-300')
            }
          >
            בחר עד 3 תמונות יחד
          </button>

          {filledCount > 0 && !scanning && (
            <button
              type="button"
              onClick={clearAllSlots}
              className="text-xs text-red-500 hover:underline px-1 cursor-pointer"
            >
              נקה תמונות
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {[0, 1, 2].map((idx) => {
          const slot = slots[idx];
          return (
            <div
              key={idx}
              onClick={() => {
                if (!scanning) singleInputRefs[idx].current?.click();
              }}
              className={
                'relative h-32 rounded-xl border-2 border-dashed flex flex-col items-center justify-center overflow-hidden transition cursor-pointer ' +
                (slot
                  ? darkMode
                    ? 'border-amber-500/60 bg-slate-900'
                    : 'border-amber-400 bg-white'
                  : darkMode
                  ? 'border-slate-700 hover:border-amber-400/60 bg-slate-900/40'
                  : 'border-stone-300 hover:border-amber-400 bg-white/70')
              }
            >
              <input
                ref={singleInputRefs[idx]}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) setSlotFile(idx, f);
                  e.target.value = '';
                }}
              />

              {slot ? (
                <>
                  <img
                    src={slot.previewUrl}
                    alt={SLOT_LABELS[idx]}
                    className="w-full h-full object-cover opacity-85"
                  />
                  <div className="absolute inset-x-0 bottom-0 bg-black/70 text-white text-[11px] font-semibold px-2 py-1 flex items-center justify-between">
                    <span>{SLOT_LABELS[idx]}</span>
                    <button
                      type="button"
                      disabled={scanning}
                      onClick={(e) => {
                        e.stopPropagation();
                        removeSlot(idx);
                      }}
                      className="text-red-300 hover:text-red-400 font-bold px-1 cursor-pointer"
                      title="הסר תמונה"
                    >
                      ✕
                    </button>
                  </div>
                </>
              ) : (
                <div className="text-center px-2 space-y-1">
                  <div className="w-6 h-6 mx-auto rounded-full bg-amber-500/20 text-amber-500 font-bold text-xs flex items-center justify-center">
                    {idx + 1}
                  </div>
                  <div className="text-xs font-semibold">{SLOT_LABELS[idx]}</div>
                  <div className={'text-[10px] ' + (darkMode ? 'text-slate-400' : 'text-stone-400')}>
                    לחץ להעלאת צילום מסך
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          disabled={scanning || filledCount === 0}
          onClick={handleScanScreenshots}
          className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-stone-950 text-xs font-bold transition cursor-pointer"
        >
          {scanning
            ? 'מפענח עם Gemini Flash-Lite... (' + progressPct + '%)'
            : 'חלץ וחלק ל-3 מ-' + (filledCount || 3) + ' התמונות'}
        </button>

        {progressText && !ocrError && (
          <span className="text-xs font-medium text-emerald-500">{progressText}</span>
        )}
        {ocrError && <span className="text-xs font-medium text-red-500">{ocrError}</span>}
      </div>

      {scanning && (
        <div className="w-full h-1.5 rounded-full bg-slate-700/30 overflow-hidden">
          <div
            className="h-full bg-amber-500 transition-all duration-200"
            style={{ width: Math.max(8, progressPct) + '%' }}
          />
        </div>
      )}
    </div>
  );
}
`;

  fs.writeFileSync(importerPath, upgradedImporterCode, 'utf8');
  console.log('✅ שודרג ' + importerPath + ' לעבודה ישירה מול Gemini 2.5 Flash-Lite');
}

// 3. חיבור app/page.tsx כך שגם טקסט מודבק, גם קישור וגם תמונות יעברו דרך Gemini Flash-Lite
if (!fs.existsSync(pagePath)) {
  console.error('❌ לא נמצא ' + pagePath);
  process.exit(1);
}

let pageCode = fs.readFileSync(pagePath, 'utf8');
fs.writeFileSync(pagePath + '.bak', pageCode, 'utf8');

if (!pageCode.includes('structureWithGemini')) {
  // הוספת פונקציית עזר שקוראת ל-/api/structure-recipe ומגבה אוטומטית ב-parseRecipeAndNotes
  const helperFn = `  const structureWithGemini = async (rawText: string, sourceLabel: string) => {
    setImportStatus('מסדר את המתכון ל-3 חלקים עם Gemini Flash-Lite...');
    try {
      const res = await fetch('/api/structure-recipe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rawText }),
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.ingredients)) {
        applyExtractedData(
          data.ingredients || [],
          data.steps || [],
          sourceLabel + ' (Gemini Flash-Lite)',
          data.notes || []
        );
        return;
      }
    } catch {
      // מעבר לגיבוי מקומי אם אין חיבור או מפתח API
    }
    const fallback = parseRecipeAndNotes(rawText);
    applyExtractedData(fallback.ingredients, fallback.steps, sourceLabel, fallback.notes);
  };

  const handleExtractFromLongText = async () => {
    if (!longTextInput.trim()) return;
    await structureWithGemini(longTextInput, 'חילוץ מטקסט');
  };`;

  pageCode = pageCode.replace(
    `  const handleExtractFromLongText = () => {
    const res = parseRecipeAndNotes(longTextInput);
    applyExtractedData(res.ingredients, res.steps, 'חילוץ מטקסט', res.notes);
  };`,
    helperFn
  );

  // חיבור תוצאה מובנית ישירה מתמונות ב-RecipeScreenshotsImporter
  pageCode = pageCode.replace(
    `<RecipeScreenshotsImporter
                      darkMode={darkMode}`,
    `<RecipeScreenshotsImporter
                      darkMode={darkMode}
                      onExtractedStructured={(res) => {
                        applyExtractedData(
                          res.ingredients,
                          res.steps,
                          'סריקת ' + res.imageCount + ' תמונות (Gemini Flash-Lite)',
                          res.notes
                        );
                      }}`
  );

  // גם לאחר משיכה מקישור אינטרנט — העברת הטקסט דרך Gemini Flash-Lite כדי לנקות סימני שאלה ולחלק ל-3
  pageCode = pageCode.replace(
    `      applyExtractedData(data.ingredients || [], data.steps || [], methodText);`,
    `      const combinedFromUrl = [
        'מצרכים:',
        ...(data.ingredients || []),
        '',
        'אופן ההכנה:',
        ...(data.steps || []),
      ].join('\\n');
      await structureWithGemini(combinedFromUrl, methodText);`
  );

  fs.writeFileSync(pagePath, pageCode, 'utf8');
  console.log('✅ עודכן ' + pagePath + ' — כל מקור (קישור, טקסט או 3 תמונות) עובר דרך Gemini Flash-Lite!');
}