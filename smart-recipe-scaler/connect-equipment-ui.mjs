import fs from 'fs';
import path from 'path';

const rootDir = process.cwd();
const useSrc = fs.existsSync(path.join(rootDir, 'src', 'app'));
const pagePath = path.join(rootDir, useSrc ? 'src/app/page.tsx' : 'app/page.tsx');

if (!fs.existsSync(pagePath)) {
  console.error('❌ לא נמצא ' + pagePath);
  process.exit(1);
}

let pageCode = fs.readFileSync(pagePath, 'utf8');
fs.writeFileSync(pagePath + '.bak', pageCode, 'utf8');

// 1. ייבוא extractEquipmentFromText
if (!pageCode.includes('extractEquipmentFromText')) {
  pageCode = pageCode.replace(
    "import { parseRecipeAndNotes } from '@/lib/smartRecipeParser';",
    "import { parseRecipeAndNotes, extractEquipmentFromText } from '@/lib/smartRecipeParser';"
  );
}

// 2. הוספת State לרשימת הכלים וסימוני הצ'קבוקס
if (!pageCode.includes('rawEquipment')) {
  pageCode = pageCode.replace(
    "const [rawNotes, setRawNotes] = useState<string>('');",
    [
      "const [rawNotes, setRawNotes] = useState<string>('');",
      "  const [rawEquipment, setRawEquipment] = useState<string>('');",
      "  const [checkedEquipment, setCheckedEquipment] = useState<Record<number, boolean>>({});",
    ].join('\n')
  );
}

// 3. חישוב parsedEquipment והרחבת applyExtractedData
if (!pageCode.includes('parsedEquipment')) {
  pageCode = pageCode.replace(
    '  const parsedNotes = useMemo(() => {',
    `  const parsedEquipment = useMemo(() => {
    return rawEquipment
      .split('\\n')
      .map((e) => e.trim())
      .filter(Boolean);
  }, [rawEquipment]);

  const parsedNotes = useMemo(() => {`
  );

  pageCode = pageCode.replace(
    `  const applyExtractedData = (
    ingredients: string[],
    steps: string[],
    label: string,
    notes: string[] = []
  ) => {`,
    `  const applyExtractedData = (
    ingredients: string[],
    steps: string[],
    label: string,
    notes: string[] = [],
    equipment: string[] = []
  ) => {`
  );

  pageCode = pageCode.replace(
    "    setRawNotes(notes.join('\\n'));",
    "    setRawNotes(notes.join('\\n'));\n    setRawEquipment(equipment.join('\\n'));\n    setCheckedEquipment({});"
  );
}

// 4. חיבור structureWithGemini, העלאת 3 תמונות, וקישורי URL אל equipment
pageCode = pageCode.replace(
  `        applyExtractedData(
          data.ingredients || [],
          data.steps || [],
          sourceLabel + ' (Gemini 3.5 Flash-Lite)',
          data.notes || []
        );`,
  `        applyExtractedData(
          data.ingredients || [],
          data.steps || [],
          sourceLabel + ' (Gemini 3.5 Flash-Lite)',
          data.notes || [],
          data.equipment || []
        );`
);

pageCode = pageCode.replace(
  `        applyExtractedData(
          data.ingredients || [],
          data.steps || [],
          sourceLabel + ' (Gemini Flash-Lite)',
          data.notes || []
        );`,
  `        applyExtractedData(
          data.ingredients || [],
          data.steps || [],
          sourceLabel + ' (Gemini 3.5 Flash-Lite)',
          data.notes || [],
          data.equipment || []
        );`
);

pageCode = pageCode.replace(
  '    applyExtractedData(fallback.ingredients, fallback.steps, sourceLabel, fallback.notes);',
  '    applyExtractedData(fallback.ingredients, fallback.steps, sourceLabel, fallback.notes, fallback.equipment);'
);

pageCode = pageCode.replace(
  `                        applyExtractedData(
                          res.ingredients,
                          res.steps,
                          'סריקת ' + res.imageCount + ' תמונות (Gemini 3.5 Flash-Lite)',
                          res.notes
                        );`,
  `                        applyExtractedData(
                          res.ingredients,
                          res.steps,
                          'סריקת ' + res.imageCount + ' תמונות (Gemini 3.5 Flash-Lite)',
                          res.notes,
                          res.equipment || []
                        );`
);

pageCode = pageCode.replace(
  `                        applyExtractedData(
                          res.ingredients,
                          res.steps,
                          'סריקת ' + res.imageCount + ' תמונות (Gemini Flash-Lite)',
                          res.notes
                        );`,
  `                        applyExtractedData(
                          res.ingredients,
                          res.steps,
                          'סריקת ' + res.imageCount + ' תמונות (Gemini 3.5 Flash-Lite)',
                          res.notes,
                          res.equipment || []
                        );`
);

pageCode = pageCode.replace(
  `        applyExtractedData(
          data.ingredients,
          localUrlNotes.steps.length > 0 ? localUrlNotes.steps : data.steps,
          methodText,
          localUrlNotes.notes
        );`,
  `        const localUrlEquip = extractEquipmentFromText((data.steps || []).join('\\n'));
        applyExtractedData(
          data.ingredients,
          localUrlNotes.steps.length > 0 ? localUrlNotes.steps : data.steps,
          methodText,
          localUrlNotes.notes,
          localUrlEquip
        );`
);

// 5. הוספת הכלים לשיתוף ב-WhatsApp ולכפתור "נקה הכל"
if (!pageCode.includes('*כלים וציוד להכנה:*')) {
  pageCode = pageCode.replace(
    "    const noteLines = parsedNotes.map((n) => '💡 ' + n).join('\\n');",
    "    const equipLines = parsedEquipment.map((e) => '🍳 ' + e).join('\\n');\n    const noteLines = parsedNotes.map((n) => '💡 ' + n).join('\\n');"
  );

  pageCode = pageCode.replace(
    "      '*מצרכים:*\\n' +\n      ingLines +",
    "      '*מצרכים:*\\n' +\n      ingLines +\n      (equipLines ? '\\n\\n*כלים וציוד להכנה:*\\n' + equipLines : '') +"
  );
}

pageCode = pageCode.replace(
  "                          setRawNotes('');\n                          setCheckedItems({});",
  "                          setRawNotes('');\n                          setRawEquipment('');\n                          setCheckedEquipment({});\n                          setCheckedItems({});"
);

// 6. הוספת רשימת "כלים וציוד להביא בהתחלה" מתחת לרשימת המצרכים (בצד התוצאות)
if (!pageCode.includes('כלים וציוד להביא בהתחלה')) {
  const stepsHeaderIdx = pageCode.indexOf('שלבי הכנה וטיימרים');
  if (stepsHeaderIdx !== -1) {
    const stepsWrapperIdx = pageCode.lastIndexOf('<div', stepsHeaderIdx);
    if (stepsWrapperIdx !== -1) {
      const equipmentDisplayCard = `{parsedEquipment.length > 0 && (
                  <div
                    className={
                      'p-4 rounded-xl border space-y-2.5 ' +
                      (darkMode
                        ? 'bg-orange-950/25 border-orange-500/40 text-orange-100'
                        : 'bg-orange-50/80 border-orange-200 text-orange-950')
                    }
                  >
                    <div className="flex items-center justify-between">
                      <h3 className="font-bold text-sm flex items-center gap-1.5">
                        <span>🍳 כלים וציוד להביא בהתחלה</span>
                      </h3>
                      <span className="text-[11px] opacity-75">
                        {parsedEquipment.filter((_, idx) => checkedEquipment[idx]).length}/{parsedEquipment.length} מוכנים
                      </span>
                    </div>
                    <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {parsedEquipment.map((tool, idx) => {
                        const isReady = Boolean(checkedEquipment[idx]);
                        return (
                          <li
                            key={'equip-' + idx}
                            onClick={() =>
                              setCheckedEquipment((prev) => ({ ...prev, [idx]: !prev[idx] }))
                            }
                            className={
                              'flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold cursor-pointer transition select-none ' +
                              (isReady
                                ? darkMode
                                  ? 'bg-slate-900/40 text-slate-400 line-through'
                                  : 'bg-white/50 text-stone-400 line-through'
                                : darkMode
                                ? 'bg-slate-900/80 hover:bg-slate-900'
                                : 'bg-white hover:bg-orange-100/60')
                            }
                          >
                            <input
                              type="checkbox"
                              checked={isReady}
                              onChange={() => {}}
                              className="accent-orange-500 cursor-pointer"
                            />
                            <span>{tool}</span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}

                `;

      pageCode =
        pageCode.slice(0, stepsWrapperIdx) +
        equipmentDisplayCard +
        pageCode.slice(stepsWrapperIdx);
    }
  }
}

// 7. הוספת תיבת עריכה לכלים וציוד מתחת לתיבת המצרכים בצד ימין
if (!pageCode.includes('כלים וציוד (תבנית, קערה, סיר...)')) {
  const editStepsHeaderIdx = pageCode.indexOf('2. שלבי הכנה');
  if (editStepsHeaderIdx !== -1) {
    const editStepsDivIdx = pageCode.lastIndexOf('<div', editStepsHeaderIdx);
    if (editStepsDivIdx !== -1) {
      const equipmentEditBox = `<div>
                    <h2 className="font-bold text-lg mb-2">
                      כלים וציוד (תבנית, קערה, סיר...)
                    </h2>
                    <textarea
                      rows={2}
                      value={rawEquipment}
                      onChange={(e) => setRawEquipment(e.target.value)}
                      placeholder="לדוגמה: סיר רחב ושטוח, קערת ערבוב, תבנית אפייה..."
                      className={'w-full p-3 border rounded-xl text-sm focus:outline-none ' + inputClass}
                    />
                  </div>

                  `;

      pageCode =
        pageCode.slice(0, editStepsDivIdx) +
        equipmentEditBox +
        pageCode.slice(editStepsDivIdx);
    }
  }
}

fs.writeFileSync(pagePath, pageCode, 'utf8');
console.log('✅ עודכן ' + pagePath + ' — נוספה רשימת כלים וציוד נפרדת מתחת למרכיבים!');