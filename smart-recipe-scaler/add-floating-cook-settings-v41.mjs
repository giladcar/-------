import fs from 'fs';
import path from 'path';
import ts from 'typescript';

const rootDir = process.cwd();
const pagePath = path.join(rootDir, 'app', 'page.tsx');
const enginePath = path.join(rootDir, 'lib', 'recipeEngine.ts');

if (!fs.existsSync(pagePath)) {
  console.error('❌ לא נמצא app/page.tsx. הרץ מתוך תיקיית smart-recipe-scaler.');
  process.exit(1);
}

let pageCode = fs.readFileSync(pagePath, 'utf8');

if (pageCode.includes('isCookSettingsOpen')) {
  console.log('ℹ️ הכפתור המרחף של הגדרות הבישול כבר קיים ב-app/page.tsx.');
  process.exit(0);
}

// ============================================================================
// 1. זיהוי ערכי DietMode המדויקים מתוך lib/recipeEngine.ts למניעת שגיאות TypeScript
// ============================================================================
let dietOptionsJsx = `\n                    <option value="none">רגיל (ללא שינוי)</option>`;
if (fs.existsSync(enginePath)) {
  const engineSrc = fs.readFileSync(enginePath, 'utf8');
  const dietMatch = engineSrc.match(/export\s+type\s+DietMode\s*=\s*([^;]+);/);
  if (dietMatch) {
    const modes = Array.from(dietMatch[1].matchAll(/'([^']+)'/g)).map((m) => m[1]);
    const labelMap = {
      none: 'רגיל (ללא שינוי)',
      vegan: 'טבעוני (ללא ביצים וחלב)',
      vegetarian: 'צמחוני',
      parve: 'פרווה (המרת מוצרי חלב)',
      'dairy-free': 'ללא לקטוז / חלב',
      dairyFree: 'ללא לקטוז / חלב',
      'gluten-free': 'ללא גלוטן',
      glutenFree: 'ללא גלוטן',
      'sugar-free': 'ללא סוכר / מופחת סוכר',
      sugarFree: 'ללא סוכר / מופחת סוכר',
      keto: 'קטוגני (דל פחמימות)',
    };
    if (modes.length > 0) {
      dietOptionsJsx = modes
        .map((mode) => `\n                    <option value="${mode}">${labelMap[mode] || mode}</option>`)
        .join('');
    }
  }
}

// ============================================================================
// 2. הוספת State לפתיחה/סגירה של חלונית ההגדרות המרחפת
// ============================================================================
const airFryerStateAnchor = 'const [showAirFryer, setShowAirFryer] = useState<boolean>(false);';
if (!pageCode.includes(airFryerStateAnchor)) {
  console.error('❌ לא נמצא עוגן showAirFryer ב-app/page.tsx.');
  process.exit(1);
}

const hasOriginalServings = pageCode.includes('originalServings');
const syncServingsSnippet = hasOriginalServings
  ? '\n    setTargetServings(Math.max(1, Math.round(originalServings * val)));'
  : '';

const stateAndHelperBlock = `${airFryerStateAnchor}
  const [isCookSettingsOpen, setIsCookSettingsOpen] = useState<boolean>(false);

  const applyCookScaleMultiplier = (val: number) => {
    if (!Number.isFinite(val) || val <= 0) return;
    setScaleFactor(val);
    setCustomScale(String(val));${syncServingsSnippet}
  };`;

pageCode = pageCode.replace(airFryerStateAnchor, stateAndHelperBlock);
console.log('✅ 1/3 הוגדר מצב הפתיחה והעדכון המיידי של ההגדרות המרחפות.');

// ============================================================================
// 3. הוספת הכפתור המרחף וחלונית ההגדרות הצפה במסך הבישול בלבד
// ============================================================================
const mainCloseAnchor = '    </main>\n  );\n}';
const normalizedMainClose = pageCode.includes(mainCloseAnchor)
  ? mainCloseAnchor
  : '    </main>\r\n  );\r\n}';

if (!pageCode.includes(normalizedMainClose)) {
  console.error('❌ לא נמצא סוף הרכיב </main> ב-app/page.tsx.');
  process.exit(1);
}

const floatingSettingsUi = `      {/* אייקון מרחף להגדרות מתכון (מופיע אך ורק במסך הבישול) */}
      {appScreen === 'cook' && (
        <>
          <button
            type="button"
            onClick={() => setIsCookSettingsOpen((prev) => !prev)}
            aria-label="הגדרות מתכון וכמויות"
            className={
              'fixed bottom-5 left-4 sm:bottom-6 sm:left-6 z-40 px-4 py-3 rounded-full bg-gradient-to-r from-orange-500 via-amber-500 to-orange-600 hover:from-orange-600 hover:to-orange-700 text-white font-extrabold text-xs sm:text-sm shadow-lg shadow-orange-500/35 ring-2 flex items-center gap-2 transition-all active:scale-95 cursor-pointer ' +
              (darkMode ? 'ring-slate-900' : 'ring-white')
            }
          >
            <span className="text-base leading-none">⚙️</span>
            <span>הגדרות</span>
            {(scaleFactor !== 1 || dietMode !== 'none' || convertToGrams || measureSystem !== 'metric' || tempUnit !== 'C' || showAirFryer) && (
              <span className="px-1.5 py-0.5 rounded-full bg-white/25 text-[10px] font-black">
                {scaleFactor !== 1 ? 'x' + scaleFactor : 'פעיל'}
              </span>
            )}
          </button>

          {isCookSettingsOpen && (
            <div
              dir="rtl"
              onClick={() => setIsCookSettingsOpen(false)}
              className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-end sm:items-center justify-center p-2.5 sm:p-4"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className={
                  'w-full max-w-2xl max-h-[88vh] overflow-y-auto p-4 sm:p-6 rounded-3xl border shadow-2xl space-y-4 ' +
                  (darkMode
                    ? 'bg-slate-900 border-slate-700 text-slate-100'
                    : 'bg-white border-stone-200 text-stone-900')
                }
              >
                {/* כותרת חלונית ההגדרות המרחפת */}
                <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-stone-500/15">
                  <div className="flex items-center gap-2">
                    <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-orange-500 to-amber-500 text-white flex items-center justify-center text-base shadow-xs">
                      ⚙️
                    </span>
                    <div>
                      <h3 className="text-sm sm:text-base font-black">הגדרות מתכון וכמויות</h3>
                      <p className={'text-[11px] ' + mutedTextClass}>
                        השינויים חלים מיד על המצרכים ושלבי ההכנה
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        applyCookScaleMultiplier(1);
                        setDietMode('none');
                        setMeasureSystem('metric');
                        setConvertToGrams(false);
                        setTempUnit('C');
                        setShowAirFryer(false);
                      }}
                      className={
                        'px-2.5 py-1.5 rounded-xl text-[11px] font-bold border cursor-pointer ' +
                        (darkMode
                          ? 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                          : 'bg-stone-100 border-stone-300 text-stone-700 hover:bg-stone-200')
                      }
                    >
                      אפס הכל
                    </button>

                    <button
                      type="button"
                      onClick={() => setIsCookSettingsOpen(false)}
                      aria-label="סגור הגדרות"
                      className={
                        'w-8 h-8 rounded-xl border font-black text-xs flex items-center justify-center cursor-pointer ' +
                        (darkMode
                          ? 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                          : 'bg-stone-100 border-stone-300 text-stone-700 hover:bg-stone-200')
                      }
                    >
                      ✕
                    </button>
                  </div>
                </div>

                {/* רשת 4 כרטיסי השליטה (מותאם לטלפון, טאבלט ומחשב) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* 1. מכפיל כמויות */}
                  <div
                    className={
                      'p-3.5 rounded-2xl border space-y-2.5 ' +
                      (darkMode ? 'bg-slate-800/70 border-slate-700' : 'bg-stone-50/90 border-stone-200/90')
                    }
                  >
                    <div className="flex items-center gap-2">
                      <span className="w-7 h-7 rounded-lg bg-orange-500/15 text-orange-600 flex items-center justify-center text-sm">
                        ⚖️
                      </span>
                      <span className="text-xs font-black">מכפיל כמויות</span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {[0.5, 1, 1.5, 2, 3].map((mult) => {
                        const isActive = Math.abs(scaleFactor - mult) < 0.001;
                        return (
                          <button
                            key={mult}
                            type="button"
                            onClick={() => applyCookScaleMultiplier(mult)}
                            className={
                              'px-2.5 py-1.5 rounded-xl text-xs font-extrabold border transition-all cursor-pointer ' +
                              (isActive
                                ? 'bg-gradient-to-r from-orange-500 to-amber-500 text-white border-orange-500 shadow-xs'
                                : darkMode
                                ? 'bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-700'
                                : 'bg-white border-stone-300 text-stone-800 hover:bg-orange-50')
                            }
                          >
                            x{mult}
                          </button>
                        );
                      })}

                      <input
                        type="number"
                        step="0.1"
                        min="0.1"
                        max="50"
                        value={customScale}
                        onChange={(e) => {
                          setCustomScale(e.target.value);
                          const parsed = parseFloat(e.target.value);
                          if (Number.isFinite(parsed) && parsed > 0) {
                            setScaleFactor(parsed);${syncServingsSnippet}
                          }
                        }}
                        aria-label="מכפיל מותאם אישית"
                        className={'w-16 px-2 py-1.5 rounded-xl border text-xs font-extrabold text-center ' + inputClass}
                      />
                    </div>
                  </div>

                  {/* 2. התאמה תזונתית */}
                  <div
                    className={
                      'p-3.5 rounded-2xl border space-y-2.5 ' +
                      (darkMode ? 'bg-slate-800/70 border-slate-700' : 'bg-stone-50/90 border-stone-200/90')
                    }
                  >
                    <div className="flex items-center gap-2">
                      <span className="w-7 h-7 rounded-lg bg-emerald-500/15 text-emerald-600 flex items-center justify-center text-sm">
                        🌱
                      </span>
                      <span className="text-xs font-black">התאמה תזונתית</span>
                    </div>

                    <select
                      value={dietMode}
                      onChange={(e) => setDietMode(e.target.value as DietMode)}
                      className={'w-full px-3 py-2 rounded-xl border text-xs font-bold ' + inputClass}
                    >${dietOptionsJsx}
                    </select>
                  </div>

                  {/* 3. מידות ומשקל */}
                  <div
                    className={
                      'p-3.5 rounded-2xl border space-y-2.5 ' +
                      (darkMode ? 'bg-slate-800/70 border-slate-700' : 'bg-stone-50/90 border-stone-200/90')
                    }
                  >
                    <div className="flex items-center gap-2">
                      <span className="w-7 h-7 rounded-lg bg-sky-500/15 text-sky-600 flex items-center justify-center text-sm">
                        📏
                      </span>
                      <span className="text-xs font-black">מידות ומשקל</span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <select
                        value={measureSystem}
                        onChange={(e) => setMeasureSystem(e.target.value as MeasureSystem)}
                        className={'flex-1 px-2.5 py-2 rounded-xl border text-xs font-bold ' + inputClass}
                      >
                        <option value="metric">מטרי (גרם/מ&quot;ל/כוס)</option>
                        <option value="us">אמריקאי (cup / oz)</option>
                      </select>

                      <button
                        type="button"
                        onClick={() => setConvertToGrams((prev) => !prev)}
                        className={
                          'px-3 py-2 rounded-xl text-xs font-extrabold border transition-all shrink-0 cursor-pointer ' +
                          (convertToGrams
                            ? 'bg-gradient-to-r from-orange-500 to-amber-500 text-white border-orange-500 shadow-xs'
                            : darkMode
                            ? 'bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-700'
                            : 'bg-white border-stone-300 text-stone-800 hover:bg-orange-50')
                        }
                      >
                        כוסות→גרם
                      </button>
                    </div>
                  </div>

                  {/* 4. תנור ואייר-פריי */}
                  <div
                    className={
                      'p-3.5 rounded-2xl border space-y-2.5 ' +
                      (darkMode ? 'bg-slate-800/70 border-slate-700' : 'bg-stone-50/90 border-stone-200/90')
                    }
                  >
                    <div className="flex items-center gap-2">
                      <span className="w-7 h-7 rounded-lg bg-rose-500/15 text-rose-600 flex items-center justify-center text-sm">
                        🌡️
                      </span>
                      <span className="text-xs font-black">תנור ואייר-פריי</span>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setTempUnit((prev) => (prev === 'C' ? 'F' : 'C'))}
                        className={
                          'px-2.5 py-2 rounded-xl text-xs font-extrabold border transition-all cursor-pointer ' +
                          (tempUnit === 'F'
                            ? 'bg-gradient-to-r from-orange-500 to-amber-500 text-white border-orange-500 shadow-xs'
                            : darkMode
                            ? 'bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-700'
                            : 'bg-white border-stone-300 text-stone-800 hover:bg-stone-100')
                        }
                      >
                        {tempUnit === 'C' ? 'C° צלזיוס' : 'F° פרנהייט'}
                      </button>

                      <button
                        type="button"
                        onClick={() => setShowAirFryer((prev) => !prev)}
                        className={
                          'px-2.5 py-2 rounded-xl text-xs font-extrabold border transition-all cursor-pointer ' +
                          (showAirFryer
                            ? 'bg-gradient-to-r from-orange-500 to-amber-500 text-white border-orange-500 shadow-xs'
                            : darkMode
                            ? 'bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-700'
                            : 'bg-white border-stone-300 text-stone-800 hover:bg-stone-100')
                        }
                      >
                        🌪️ {showAirFryer ? 'אייר-פריי פעיל' : 'הצג אייר-פריי'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}

${normalizedMainClose}`;

pageCode = pageCode.replace(normalizedMainClose, floatingSettingsUi);
console.log('✅ 2/3 הוספו הכפתור המרחף וחלונית ההגדרות הצפה למסך הבישול.');

// ============================================================================
// 4. אימות תחבירי מלא באמצעות TypeScript AST לפני שמירת הקובץ
// ============================================================================
const sourceFile = ts.createSourceFile(
  'app/page.tsx',
  pageCode,
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TSX
);

const diagnostics = sourceFile.parseDiagnostics || [];
if (diagnostics.length > 0) {
  console.error(`⚠️ נמצאו ${diagnostics.length} שגיאות תחביר ב-app/page.tsx:`);
  for (const d of diagnostics) {
    const { line, character } = sourceFile.getLineAndCharacterOfPosition(d.start || 0);
    console.error(`   • שורה ${line + 1}, עמודה ${character + 1}: ${ts.flattenDiagnosticMessageText(d.messageText, '\n')}`);
  }
  process.exit(1);
}

fs.writeFileSync(pagePath, pageCode, 'utf8');
console.log('✅ 3/3 אימות TypeScript AST עבר בהצלחה — 0 שגיאות תחביר!');