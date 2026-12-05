'use client';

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
    return parts.join('\n\n').trim();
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
          ].join('\n');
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
