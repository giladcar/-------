'use client';

import React, { useState, useRef, useEffect } from 'react';
import {
  createLocalStorageBackup,
  exportAsSyncCode,
  restoreFromBackupInput,
} from '@/lib/recipeSync';

interface SyncBackupBarProps {
  darkMode: boolean;
}

export default function SyncBackupBar({ darkMode }: SyncBackupBarProps) {
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  useEffect(() => {
    if (!isModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopImmediatePropagation(); setIsModalOpen(false); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [isModalOpen]);
  const [importText, setImportText] = useState<string>('');
  const [statusMessage, setStatusMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleDownloadJson = () => {
    try {
      const backup = createLocalStorageBackup();
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const dateTag = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = 'recipes-backup-' + dateTag + '.json';
      a.click();
      URL.revokeObjectURL(url);
      setStatusMessage({ type: 'ok', text: 'קובץ הגיבוי הורד בהצלחה! שלח אותו למכשיר השני וטען אותו.' });
    } catch {
      setStatusMessage({ type: 'err', text: 'שגיאה ביצירת קובץ הגיבוי.' });
    }
  };

  const handleCopySyncCode = async () => {
    try {
      const code = exportAsSyncCode();
      await navigator.clipboard.writeText(code);
      setStatusMessage({
        type: 'ok',
        text: 'קוד הסנכרון הועתק ללוח! הדבק אותו ב-WhatsApp וטען במכשיר השני.',
      });
    } catch {
      setStatusMessage({ type: 'err', text: 'לא ניתן להעתיק ללוח בדפדפן זה.' });
    }
  };

  const handleImportFromText = () => {
    if (!importText.trim()) {
      setStatusMessage({ type: 'err', text: 'הדבק תחילה קוד סנכרון או תוכן של קובץ גיבוי.' });
      return;
    }
    try {
      const { restoredKeys } = restoreFromBackupInput(importText);
      setStatusMessage({
        type: 'ok',
        text: 'יובאו ' + restoredKeys + ' רשומות בהצלחה! מרענן את הדף...',
      });
      setTimeout(() => window.location.reload(), 900);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'קוד הסנכרון שגוי או פגום.';
      setStatusMessage({ type: 'err', text: msg });
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const content = String(reader.result || '');
        const { restoredKeys } = restoreFromBackupInput(content);
        setStatusMessage({
          type: 'ok',
          text: 'הקובץ נטען (' + restoredKeys + ' רשומות)! מרענן את הדף...',
        });
        setTimeout(() => window.location.reload(), 900);
      } catch {
        setStatusMessage({ type: 'err', text: 'הקובץ שנבחר אינו קובץ גיבוי תקין.' });
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div dir="rtl" className="max-w-6xl mx-auto px-4 pt-3 pb-1 flex justify-end">
      <button
        type="button"
        onClick={() => {
          setStatusMessage(null);
          setIsModalOpen(true);
        }}
        className={
          'px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer flex items-center gap-1.5 ' +
          (darkMode
            ? 'bg-slate-800/90 border-slate-700 text-sky-300 hover:bg-slate-700'
            : 'bg-white border-stone-300 text-stone-700 hover:bg-stone-100')
        }
      >
        <span>🔄 סנכרון וגיבוי בין מכשירים</span>
      </button>

      {isModalOpen && (
        <div
          className="layer-sync fixed inset-0 bg-black/70 flex items-center justify-center p-3"
          onClick={() => setIsModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={
              'w-full max-w-lg rounded-2xl border p-5 shadow-2xl space-y-4 ' +
              (darkMode
                ? 'bg-slate-900 border-slate-700 text-slate-100'
                : 'bg-white border-stone-200 text-stone-900')
            }
          >
            <div className="flex items-center justify-between border-b pb-3 border-slate-700/30">
              <div>
                <h3 className="font-bold text-base">🔄 העברת מתכונים בין דפדפנים ומכשירים</h3>
                <p className={'text-xs ' + (darkMode ? 'text-slate-400' : 'text-stone-500')}>
                  הנתונים נשמרים מקומית בכל דפדפן בנפרד — השתמש בגיבוי להעברה מהירה
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="w-8 h-8 rounded-lg font-bold hover:bg-slate-500/20 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-bold">שלב 1: ייצוא מהמכשיר הנוכחי</div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleCopySyncCode}
                  className="flex-1 px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold cursor-pointer"
                >
                  📋 העתק קוד סנכרון (להדבקה ב-WhatsApp)
                </button>
                <button
                  type="button"
                  onClick={handleDownloadJson}
                  className={
                    'px-3 py-2 rounded-xl text-xs font-bold border cursor-pointer ' +
                    (darkMode
                      ? 'bg-slate-800 border-slate-700 hover:bg-slate-700 text-slate-200'
                      : 'bg-stone-100 border-stone-300 hover:bg-stone-200 text-stone-800')
                  }
                >
                  ⬇️ הורד קובץ JSON
                </button>
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-700/30">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold">שלב 2: ייבוא למכשיר החדש</span>
                <div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json,application/json"
                    className="hidden"
                    onChange={handleFileUpload}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="text-xs text-sky-500 hover:underline font-semibold cursor-pointer"
                  >
                    📂 טען מקובץ JSON
                  </button>
                </div>
              </div>

              <textarea
                rows={3}
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder="הדבק כאן את קוד הסנכרון (RECIPE_SYNC_V1:...) שהעתקת מהמכשיר השני..."
                className={
                  'w-full p-2.5 rounded-xl border text-xs focus:outline-none ' +
                  (darkMode
                    ? 'bg-slate-800 border-slate-700 text-white placeholder-slate-400'
                    : 'bg-stone-50 border-stone-300 text-stone-900 placeholder-stone-400')
                }
              />

              <button
                type="button"
                onClick={handleImportFromText}
                className="w-full py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
              >
                ✅ טען וסנכרן נתונים לדפדפן זה
              </button>
            </div>

            {statusMessage && (
              <div
                className={
                  'p-2.5 rounded-xl text-xs font-semibold ' +
                  (statusMessage.type === 'ok'
                    ? 'bg-emerald-500/15 text-emerald-500 border border-emerald-500/30'
                    : 'bg-red-500/15 text-red-500 border border-red-500/30')
                }
              >
                {statusMessage.text}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
