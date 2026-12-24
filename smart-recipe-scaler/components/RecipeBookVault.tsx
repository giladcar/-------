'use client';

import React, { useState, useMemo , useEffect } from 'react';
import {
  DEFAULT_CATEGORIES,
  SavedRecipeItem,
  BookExportScope,
  FIXED_PAGE_CAPACITY_LINES,
  buildFixedSizeBookPages,
} from '@/lib/recipeBook';
import { parseAndScaleLine, MeasureSystem } from '@/lib/recipeEngine';
import { downloadStructuredRecipeBookPdf } from '@/lib/pdfBookExporter';

interface RecipeBookVaultProps {
  savedRecipes: SavedRecipeItem[];
  onSaveCurrentRecipe: (meta: {
    title: string;
    category: string;
    subCategory: string;
    favorite: boolean;
  }) => void;
  onUpdateRecipe: (updated: SavedRecipeItem) => void;
  onLoadRecipeToScaler: (item: SavedRecipeItem) => void;
  onToggleFavorite: (id: string) => void;
  onDeleteRecipe: (id: string) => void;
  onUpdateRecipeCategory: (id: string, category: string, subCategory: string) => void;
  measureSystem: MeasureSystem;
  onReplaceAllRecipes?: (nextRecipes: SavedRecipeItem[]) => void;
  darkMode: boolean;
}


// ===== עיטורי מהדורת הספר (SVG בקוד, לפי תמונות העיצוב) =====
function LeafSprig({ className = '', flip = false }: { className?: string; flip?: boolean }) {
  return (
    <svg
      viewBox="0 0 80 110"
      aria-hidden="true"
      className={className}
      style={flip ? { transform: 'scaleX(-1)' } : undefined}
      fill="none"
    >
      <path d="M40 108 C38 78 34 48 22 14" stroke="#14532d" strokeWidth="2" strokeLinecap="round" />
      <path d="M38 84 C54 78 64 66 66 50 C52 54 42 66 38 84Z" stroke="#14532d" strokeWidth="1.8" fill="#eef6ee" />
      <path d="M36 62 C20 58 12 46 12 32 C26 36 34 46 36 62Z" stroke="#14532d" strokeWidth="1.8" fill="#eef6ee" />
      <path d="M32 40 C46 34 54 24 55 10 C42 14 34 24 32 40Z" stroke="#14532d" strokeWidth="1.8" fill="#eef6ee" />
      <path d="M26 24 C14 20 8 12 8 3 C19 6 25 13 26 24Z" stroke="#14532d" strokeWidth="1.8" fill="#eef6ee" />
      <circle cx="58" cy="78" r="6" fill="#f4a7b9" stroke="#14532d" strokeWidth="1.4" />
      <circle cx="70" cy="64" r="4" fill="#2a9d8f" />
      <circle cx="64" cy="90" r="3.5" fill="#2a9d8f" />
      <circle cx="18" cy="74" r="3.5" fill="#f4a7b9" />
    </svg>
  );
}

function CornerOrnament({ className = '', style }: { className?: string; style?: React.CSSProperties }) {
  return (
    <svg viewBox="0 0 120 90" aria-hidden="true" className={className} style={style} fill="none">
      <path d="M6 84 C30 70 58 44 104 12" stroke="#14532d" strokeWidth="2" strokeLinecap="round" />
      <path d="M34 62 C48 62 58 54 62 42 C48 42 38 50 34 62Z" stroke="#14532d" strokeWidth="1.7" fill="#eef6ee" />
      <path d="M58 42 C70 40 78 32 80 20 C68 22 60 30 58 42Z" stroke="#14532d" strokeWidth="1.7" fill="#eef6ee" />
      <path d="M22 72 C24 58 20 48 12 40 C8 54 12 66 22 72Z" stroke="#14532d" strokeWidth="1.7" fill="#eef6ee" />
      <circle cx="92" cy="34" r="6" fill="#f4a7b9" stroke="#14532d" strokeWidth="1.4" />
      <circle cx="104" cy="22" r="4" fill="#2a9d8f" />
      <circle cx="82" cy="52" r="3.5" fill="#2a9d8f" />
      <circle cx="46" cy="76" r="3.5" fill="#f4a7b9" />
    </svg>
  );
}

function DotSeparator() {
  return (
    <div aria-hidden="true" className="flex items-center justify-center gap-2 py-1.5">
      <span className="w-1.5 h-1.5 rounded-full bg-[#2a9d8f]" />
      <span className="w-7 border-t border-[#14532d]/70" />
      <span className="w-2 h-2 rounded-full bg-[#f4a7b9]" />
      <span className="w-7 border-t border-[#14532d]/70" />
      <span className="w-1.5 h-1.5 rounded-full bg-[#2a9d8f]" />
    </div>
  );
}

const BOOK_FRAME =
  'polish-paper relative bg-[#fdfaf1] text-[#173d2a] border-2 border-[#14532d]';

function recipeTags(rec: SavedRecipeItem): string[] {
  const tags: string[] = [];
  if (rec.category && rec.category !== 'כללי') tags.push(rec.category);
  if (rec.subCategory && rec.subCategory !== 'כללי' && rec.subCategory !== rec.category)
    tags.push(rec.subCategory);
  if (rec.dietMode === 'gluten-free') tags.push('ללא גלוטן');
  else if (rec.dietMode === 'vegan') tags.push('טבעוני');
  tags.push(servingsLabel(rec.targetServings));
  if (rec.favorite) tags.push('מועדף ⭐');
  return tags.slice(0, 3);
}

function splitNotes(steps: string[]): { steps: string[]; notes: string[] } {
  const main: string[] = [];
  const notes: string[] = [];
  let inNotes = false;
  const headerRe =
    /^[^\p{L}#]*(?:#{1,6}\s*)?(?:הערות\s*(?:ו|&|and)?\s*טיפים|טיפים\s*(?:ו|&|and)?\s*הערות|הערות|טיפים|הערה|טיפ|המלצות|notes?\s*(?:&|and)?\s*tips?|tips?\s*(?:&|and)?\s*notes?|notes?|tips?)\s*:?\s*$/iu;
  const inlineRe =
    /^[^\p{L}#]*(?:#{1,6}\s*)?(?:הערות\s*(?:ו|&|and)?\s*טיפים|טיפים\s*(?:ו|&|and)?\s*הערות|הערות|טיפים|המלצות|notes?\s*(?:&|and)?\s*tips?|tips?\s*(?:&|and)?\s*notes?|notes|tips)\s*[:\-–]\s*(.+)$/iu;
  for (const st of steps) {
    const t = st.trim();
    if (headerRe.test(t)) {
      inNotes = true;
      continue;
    }
    const m = t.match(inlineRe);
    if (m) {
      notes.push(m[1].trim());
      inNotes = true;
      continue;
    }
    const single = t.match(/^(?:הערה|טיפ|note|tip)\s*[:\-]\s*(.+)$/i);
    if (single && !inNotes) {
      notes.push(single[1].trim());
      continue;
    }
    if (inNotes) notes.push(t.replace(/^#{1,6}\s*/, ''));
    else main.push(st);
  }
  return { steps: main, notes: notes.filter((n) => n && !headerRe.test(n)) };
}


// ===== תיקוני תצוגת ספר: כותרות קבוצה, שברים, כלים ודקדוק =====
function stripGroupMarker(line: string): string | null {
  const m = line.trim().match(/^#{1,6}\s*(.+)$/);
  return m ? m[1].trim() : null;
}

// כותרת קבוצה אמיתית היא קצרה (עד ~6 מילים / 40 תווים) או מסתיימת בנקודתיים;
// משפט תיאור ארוך אינו כותרת ויוצג כשורת טקסט רגילה.
function isShortGroupHeading(text: string): boolean {
  const clean = text.trim();
  if (!clean) return false;
  if (/[:：]\s*$/.test(clean)) return true;
  return clean.length <= 40 && clean.split(/\s+/).filter(Boolean).length <= 6;
}

const FRACTION_GLYPHS: Record<string, string> = {
  '25': '¼',
  '33': '⅓',
  '333': '⅓',
  '5': '½',
  '50': '½',
  '67': '⅔',
  '666': '⅔',
  '667': '⅔',
  '75': '¾',
};
const SLASH_FRACTIONS: Record<string, string> = {
  '1/4': '¼',
  '1/3': '⅓',
  '1/2': '½',
  '2/3': '⅔',
  '3/4': '¾',
};

// המרת כמויות עשרוניות לגליפי שבר קריאים (0.5 ← ½, 1.5 ← 1½),
// בלי לגעת באחוזים, טמפרטורה, זמנים או מספרים ארוכים יותר.
function formatFractions(text: string): string {
  if (!text) return text;
  let out = text.replace(
    /(^|[^\d.,/])(\d+)\s+(\d+)\s*\/\s*(\d+)(?![\d/])/g,
    (m, prefix: string, whole: string, num: string, den: string) => {
      const g = SLASH_FRACTIONS[num + '/' + den];
      return g ? prefix + whole + g : m;
    }
  );
  out = out.replace(
    /(^|[^\d.,/])(\d+)\s*\/\s*(\d+)(?![\d/])(?!\s*(?:%|אחוז))/g,
    (m, prefix: string, num: string, den: string) => {
      const g = SLASH_FRACTIONS[num + '/' + den];
      return g ? prefix + g : m;
    }
  );
  out = out.replace(
    /(^|[^\d.,/])(\d+)[.,](25|333|33|50|5|667|666|67|75)(?!\d)(?![.,]\d)(?!\s*(?:%|אחוז|מעלות|°|דקות|דקה|שעות|שעה|שניות|שנייה|ימים|יום))/g,
    (_m, prefix: string, whole: string, frac: string) => {
      const g = FRACTION_GLYPHS[frac];
      const w = parseInt(whole, 10);
      return prefix + (w > 0 ? String(w) + g : g);
    }
  );
  // רווח אחרי גליף שבר לפני מילה: "½ כוס", "½ בצל", "2½ cups"
  out = out.replace(/([½¾¼⅓⅔⅛])(?=[א-תA-Za-z])/g, '$1 ');
  // "ל- 190 מעלות" / "ל190 מעלות" -> "ל־190 מעלות"
  out = out.replace(/(^|\s)ל\s*[-–—]\s*(?=\d)/g, '$1ל־');
  out = out.replace(/(^|\s)ל(?=\d{2,3}\s*מעלות)/g, '$1ל־');
  return out;
}

const TOOL_PHRASES: Array<{ canonical: string; forms: string[] }> = [
  { canonical: 'נייר סופג', forms: ['נייר סופג'] },
  { canonical: 'נייר אפייה', forms: ['נייר אפייה', 'נייר אפיה'] },
  {
    canonical: 'תבנית אפייה',
    forms: ['תבנית אפייה', 'תבנית אפיה', 'תבניות אפייה', 'תבניות אפיה'],
  },
  { canonical: 'מעבד מזון', forms: ['מעבד מזון'] },
  { canonical: 'קערה', forms: ['קערה', 'קערות', 'קערת'] },
  { canonical: 'מחבת', forms: ['מחבת', 'מחבתות'] },
  { canonical: 'תבנית', forms: ['תבנית', 'תבניות'] },
  { canonical: 'מטרפה', forms: ['מטרפה', 'מטרפות', 'מטרפת'] },
  { canonical: 'סיר', forms: ['סיר', 'סירים'] },
  { canonical: 'תנור', forms: ['תנור', 'תנורים'] },
  { canonical: 'קיסם', forms: ['קיסם', 'קיסמים'] },
  { canonical: 'כף', forms: ['כף'] },
  { canonical: 'סכין', forms: ['סכין', 'סכינים'] },
  { canonical: 'קרש', forms: ['קרש', 'קרשים'] },
  { canonical: 'מסננת', forms: ['מסננת', 'מסננות'] },
  { canonical: 'מיקסר', forms: ['מיקסר', 'מיקסרים'] },
  { canonical: 'רשת', forms: ['רשת', 'רשתות'] },
];

function cleanToolWord(w: string): string {
  return w.replace(/^[^\u0590-\u05FFa-zA-Z]+|[^\u0590-\u05FFa-zA-Z]+$/g, '');
}

function wordMatchesTool(word: string, formWord: string): boolean {
  if (word === formWord) return true;
  // קידומות עבריות נפוצות: בקערה, למחבת, התבנית, ובסיר...
  for (const p of ['וה', 'וב', 'ול', 'ב', 'ל', 'ה', 'ו', 'ש']) {
    if (word.startsWith(p) && word.slice(p.length) === formWord) return true;
  }
  return false;
}

// חילוץ כלים רק ממה שהופיע במפורש בשלבים, לפי סדר ההופעה.
function extractEquipmentFromSteps(stepsText: string): string[] {
  const tokens = stepsText.split(/\s+/).map(cleanToolWord).filter(Boolean);
  const used = tokens.map(() => false);
  const found: Array<{ name: string; at: number }> = [];
  for (const tool of TOOL_PHRASES) {
    for (const form of tool.forms) {
      const fw = form.split(' ');
      for (let i = 0; i + fw.length <= tokens.length; i++) {
        if (used[i]) continue;
        if (!fw.every((w, j) => wordMatchesTool(tokens[i + j], w))) continue;
        if (tool.canonical === 'כף') {
          // "כף שמן" היא כמות, לא כלי; כלי רק בהקשר מפורש (בכף / עם כף / כף עץ...)
          const prev = tokens[i - 1] || '';
          const next = tokens[i + 1] || '';
          const ok =
            tokens[i] === 'בכף' ||
            prev === 'עם' ||
            ['עץ', 'סיליקון', 'ערבוב', 'הגשה', 'מחוררת'].indexOf(next) >= 0;
          if (!ok) continue;
        }
        if (!found.some((f) => f.name === tool.canonical)) {
          found.push({ name: tool.canonical, at: i });
        }
        for (let j = 0; j < fw.length; j++) used[i + j] = true;
        break;
      }
    }
  }
  return found
    .sort((a, b) => a.at - b.at)
    .map((f) => f.name)
    .slice(0, 12);
}

// כלים מהנתונים אם קיימים (equipment), אחרת מסעיף "כלים:" בשלבים, אחרת חילוץ מהשלבים.
function recipeEquipment(rec: SavedRecipeItem, fallbackSteps: string[]): string[] {
  const raw: unknown = (rec as SavedRecipeItem & { equipment?: unknown }).equipment;
  let list: string[] = [];
  if (Array.isArray(raw)) {
    list = raw
      .map((x) => String(x).trim().replace(/^[•\-*]\s*/, ''))
      .filter(Boolean);
  } else if (typeof raw === 'string') {
    list = raw
      .split(/\n|,/)
      .map((x) => x.trim().replace(/^[•\-*]\s*/, ''))
      .filter(Boolean);
  }
  if (list.length === 0 && rec.rawSteps) {
    const lines = rec.rawSteps.split('\n').map((s) => s.trim());
    const inline = lines
      .map((l) => l.match(/^(?:כלים|ציוד|כלים וציוד)\s*[:\-]\s*(.+)$/))
      .find(Boolean);
    if (inline) {
      list = inline[1]
        .split(/[,،;•·]/)
        .map((x) => x.trim().replace(/^[•\-*]\s*/, '').replace(/\.$/, '').trim())
        .filter(Boolean);
    }
    const start = lines.findIndex((l) => /^(?:כלים|ציוד|כלים וציוד)\s*:?$/.test(l));
    if (list.length === 0 && start >= 0) {
      for (const l of lines.slice(start + 1)) {
        if (!l) {
          if (list.length > 0) break;
          continue;
        }
        if (/^(?:אופן ההכנה|הערות|מצרכים|חומרים)\s*:?$/.test(l)) break;
        list.push(l.replace(/^[•\-*]\s*/, ''));
        if (list.length >= 12) break;
      }
    }
  }
  const dedup = Array.from(new Set(list)).slice(0, 12);
  if (dedup.length > 0) return dedup;
  return extractEquipmentFromSteps(rec.rawSteps || fallbackSteps.join('\n'));
}

// אם סעיף הכלים תקוע בתוך השלבים, לא להציג אותו גם כשלב ממוספר.
function removeEquipmentSection(steps: string[], equipment: string[]): string[] {
  // שורת "כלים: קערה, סכין" בתוך השלבים לא מוצגת כשלב ממוספר
  steps = steps.filter(
    (l) => !/^(?:כלים|ציוד|כלים וציוד)\s*[:\-]\s*.+$/.test(l.trim())
  );
  const idx = steps.findIndex((l) => /^(?:כלים|ציוד|כלים וציוד)\s*:?$/.test(l.trim()));
  if (idx < 0) return steps;
  const equipSet = new Set(equipment.map((e) => e.trim()));
  const out = steps.slice(0, idx);
  let i = idx + 1;
  while (i < steps.length && equipSet.has(steps[i].trim().replace(/^[•\-*]\s*/, ''))) i++;
  return out.concat(steps.slice(i));
}

function recipesCountLabel(n: number): string {
  return n === 1 ? 'מתכון אחד' : n + ' מתכונים';
}

function servingsLabel(n: number): string {
  return n === 1 ? 'מנה אחת' : n + ' מנות';
}

// גליף שבר בגופן גדול וברור, שלא ייראה כמו %.
function FractionText({ text }: { text: string }) {
  const estimate = String(text || '').match(/^(.*?)(\(\s*~\s*[\d.,]+\s*גרם(?:\s*,\s*הערכה)?\s*\))(.*)$/);
  if (estimate) {
    return (
      <>
        <FractionText text={estimate[1]} />
        <span dir="rtl" className="gram-estimate">{estimate[2]}</span>
        <FractionText text={estimate[3]} />
      </>
    );
  }
  const parts = text.split(/([½¾¼⅓⅔⅛])/g);
  return (
    <>
      {parts.map((p, i) =>
        /[½¾¼⅓⅔⅛]/.test(p) ? (
          <span
            key={i}
            className="fraction-glyph"
          >
            {p}
          </span>
        ) : (
          <React.Fragment key={i}>{p}</React.Fragment>
        )
      )}
    </>
  );
}

// ===== מניעת כפילות בתצוגת הספר בלבד (הנתונים עצמם לא נמחקים) =====
function normalizeForCompare(s: string): string {
  return s
    .toLowerCase()
    .replace(/[\u0591-\u05c7]/g, '')
    .replace(/[^\u0590-\u05ffa-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function recipeContentLineSet(rec: SavedRecipeItem): Set<string> {
  const set = new Set<string>();
  const lines = (rec.rawIngredients || '')
    .split('\n')
    .concat((rec.rawSteps || '').split('\n'));
  for (const l of lines) {
    const clean = normalizeForCompare(
      l
        .replace(/^#{1,6}\s*/, '')
        .replace(/\d+(?:[.,]\d+)?/g, ' ')
        .replace(/[½¾¼⅓⅔]/g, ' ')
    );
    if (clean) set.add(clean);
  }
  return set;
}

function isSameRecipeForBook(a: SavedRecipeItem, b: SavedRecipeItem): boolean {
  if (a.id && a.id === b.id) return true;
  const ta = normalizeForCompare(a.title || '');
  const tb = normalizeForCompare(b.title || '');
  if (!ta || ta !== tb) return false;
  const sa = recipeContentLineSet(a);
  const sb = recipeContentLineSet(b);
  if (sa.size === 0 && sb.size === 0) return true;
  const minSize = Math.min(sa.size, sb.size);
  if (minSize < 3) return false;
  let inter = 0;
  sa.forEach((x) => {
    if (sb.has(x)) inter++;
  });
  return inter / minSize >= 0.85 && inter / Math.max(sa.size, sb.size) >= 0.6;
}

/** מונה אחד עקבי בכל מקום: מתכונים בספר אחרי מניעת כפילות בתצוגה. */
export function countRecipesInBook(items: SavedRecipeItem[]): number {
  return dedupeRecipesForBook(items).length;
}

function dedupeRecipesForBook(items: SavedRecipeItem[]): SavedRecipeItem[] {
  const dessertPenalty = (r: SavedRecipeItem) =>
    /קינוח|עוגות|עוגיות|מתוק/.test((r.category || '') + ' ' + (r.subCategory || ''))
      ? 1
      : 0;
  const kept: SavedRecipeItem[] = [];
  for (const rec of items) {
    const idx = kept.findIndex((k) => isSameRecipeForBook(k, rec));
    if (idx === -1) {
      kept.push(rec);
    } else if (dessertPenalty(rec) < dessertPenalty(kept[idx])) {
      // מעדיפים את העותק שאינו בקינוחים/עוגות
      kept[idx] = rec;
    }
  }
  return kept;
}

export default function RecipeBookVault({
  savedRecipes,
  onSaveCurrentRecipe,
  onUpdateRecipe,
  onLoadRecipeToScaler,
  onToggleFavorite,
  onDeleteRecipe,
  onUpdateRecipeCategory,
  onReplaceAllRecipes,
  measureSystem,
  darkMode,
}: RecipeBookVaultProps) {
  const [newTitle, setNewTitle] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<string>('קינוחים');
  const [customCategory, setCustomCategory] = useState<string>('');
  const [selectedSubCategory, setSelectedSubCategory] = useState<string>('עוגות');
  const [customSubCategory, setCustomSubCategory] = useState<string>('');
  const [newFavorite, setNewFavorite] = useState<boolean>(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState<string>('');
  const [editCategory, setEditCategory] = useState<string>('');
  const [editSubCategory, setEditSubCategory] = useState<string>('');
  const [editOriginalServings, setEditOriginalServings] = useState<number>(4);
  const [editTargetServings, setEditTargetServings] = useState<number>(4);
  const [editIngredients, setEditIngredients] = useState<string>('');
  const [editSteps, setEditSteps] = useState<string>('');

  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [exportScope, setExportScope] = useState<BookExportScope>('all');
  const [bookTitle, setBookTitle] = useState<string>('ספר המתכונים של משפחת קרליבך');
  // מסך הספר נפתח במהדורת הספר בלבד; חלק הניהול/עריכה מוסתר עד לחיצה על הכפתור
  const [isEditingRecipes, setIsEditingRecipes] = useState<boolean>(false);
  const [copiedBook, setCopiedBook] = useState<boolean>(false);

  // מצב פעולות מרובות (Bulk Actions), חלון אישור והודעת שחזור (Undo)
  const [bulkConfirmAction, setBulkConfirmAction] = useState<'delete' | 'favorite' | null>(null);
  const [bulkToast, setBulkToast] = useState<{
    message: string;
    type: 'info' | 'delete' | 'favorite';
    canUndo?: boolean;
  } | null>(null);
  const [lastDeletedBackup, setLastDeletedBackup] = useState<{
    recipes: SavedRecipeItem[];
    selectedMap: Record<string, boolean>;
  } | null>(null);
  const bulkToastTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const showBulkToast = (
    message: string,
    type: 'info' | 'delete' | 'favorite',
    canUndo = false,
    durationMs = 4500
  ) => {
    setBulkToast({ message, type, canUndo });
    if (bulkToastTimerRef.current) {
      clearTimeout(bulkToastTimerRef.current);
    }
    bulkToastTimerRef.current = setTimeout(() => {
      setBulkToast(null);
    }, durationMs);
  };

  const selectedCount = useMemo(
    () => savedRecipes.filter((r) => !!selectedIds[r.id]).length,
    [savedRecipes, selectedIds]
  );

  const allSelected = savedRecipes.length > 0 && selectedCount === savedRecipes.length;

  const handleToggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds({});
      return;
    }
    const nextMap: Record<string, boolean> = {};
    for (const rec of savedRecipes) {
      nextMap[rec.id] = true;
    }
    setSelectedIds(nextMap);
  };

  const handleConfirmBulkAction = () => {
    const action = bulkConfirmAction;
    setBulkConfirmAction(null);
    if (!action) return;

    if (action === 'favorite') {
      const nextRecipes = savedRecipes.map((rec) =>
        selectedIds[rec.id] ? { ...rec, favorite: true } : rec
      );
      if (onReplaceAllRecipes) {
        onReplaceAllRecipes(nextRecipes);
      } else {
        for (const rec of nextRecipes) {
          if (selectedIds[rec.id]) onUpdateRecipe(rec);
        }
      }
      showBulkToast(
        selectedCount === 1
          ? 'המתכון המסומן סומן בכוכב ⭐'
          : 'כל ' + selectedCount + ' המתכונים המסומנים סומנו בכוכב ⭐',
        'favorite',
        false,
        4500
      );
      return;
    }

    if (action === 'delete') {
      const snapshotRecipes = [...savedRecipes];
      const snapshotSelected: Record<string, boolean> = { ...selectedIds };
      setLastDeletedBackup({
        recipes: snapshotRecipes,
        selectedMap: snapshotSelected,
      });

      const remaining = savedRecipes.filter((rec) => !selectedIds[rec.id]);
      if (onReplaceAllRecipes) {
        onReplaceAllRecipes(remaining);
      } else {
        for (const rec of savedRecipes) {
          if (selectedIds[rec.id]) onDeleteRecipe(rec.id);
        }
      }
      setSelectedIds({});
      showBulkToast('כל המסומנים נמחקו -- ', 'delete', true, 10000);
    }
  };

  const handleCancelBulkAction = () => {
    setBulkConfirmAction(null);
    showBulkToast('ביטלת את האפשרות', 'info', false, 3500);
  };

  const handleUndoBulkDelete = () => {
    if (!lastDeletedBackup) return;
    if (onReplaceAllRecipes) {
      onReplaceAllRecipes(lastDeletedBackup.recipes);
    }
    setSelectedIds(lastDeletedBackup.selectedMap);
    setLastDeletedBackup(null);
    showBulkToast('המחיקה בוטלה — כל המתכונים הוחזרו ועדיין מסומנים ✅', 'info', false, 4500);
  };

  // מצב העברה מרובה לקטגוריה ותת-קטגוריה (Bulk Move)
  const [isBulkMoveOpen, setIsBulkMoveOpen] = useState<boolean>(false);
  const [moveTargetCategory, setMoveTargetCategory] = useState<string>('קינוחים');
  const [moveCustomCategory, setMoveCustomCategory] = useState<string>('');
  const [moveTargetSubCategory, setMoveTargetSubCategory] = useState<string>('עוגות');
  const [moveCustomSubCategory, setMoveCustomSubCategory] = useState<string>('');

  const moveSubCategoriesList = useMemo(() => {
    const activeCat = moveCustomCategory.trim() || moveTargetCategory;
    const base = DEFAULT_CATEGORIES[activeCat] || ['כללי'];
    const set = new Set<string>(base);
    savedRecipes.forEach((r) => {
      if (r.category === activeCat && r.subCategory) {
        set.add(r.subCategory);
      }
    });
    return Array.from(set);
  }, [moveTargetCategory, moveCustomCategory, savedRecipes]);

  const openBulkMoveModal = () => {
    const defaultCat = availableCategories[0] || 'כללי';
    const defaultSub = (DEFAULT_CATEGORIES[defaultCat] && DEFAULT_CATEGORIES[defaultCat][0]) || 'כללי';
    setMoveTargetCategory(defaultCat);
    setMoveCustomCategory('');
    setMoveTargetSubCategory(defaultSub);
    setMoveCustomSubCategory('');
    setIsBulkMoveOpen(true);
  };

  useEffect(() => {
    if (!bulkConfirmAction && !isBulkMoveOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      if (bulkConfirmAction) setBulkConfirmAction(null);
      else setIsBulkMoveOpen(false);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [bulkConfirmAction, isBulkMoveOpen]);

  const handleConfirmBulkMove = (e: React.FormEvent) => {
    e.preventDefault();
    const finalCat = (moveCustomCategory.trim() || moveTargetCategory || 'כללי').trim();
    const finalSubCat = (moveCustomSubCategory.trim() || moveTargetSubCategory || 'כללי').trim();

    const nextRecipes = savedRecipes.map((rec) =>
      selectedIds[rec.id]
        ? { ...rec, category: finalCat, subCategory: finalSubCat }
        : rec
    );

    if (onReplaceAllRecipes) {
      onReplaceAllRecipes(nextRecipes);
    } else {
      for (const rec of savedRecipes) {
        if (selectedIds[rec.id]) {
          onUpdateRecipeCategory(rec.id, finalCat, finalSubCat);
        }
      }
    }

    setIsBulkMoveOpen(false);
    showBulkToast(
      (selectedCount === 1
        ? 'המתכון המסומן הועבר לקטגוריה ('
        : 'כל ' + selectedCount + ' המתכונים המסומנים הועברו לקטגוריה (') +
        finalCat +
        ' - ' +
        finalSubCat +
        ') 📁',
      'info',
      false,
      4500
    );
  };

  // הגדרות קטגוריית "מסומנים בכוכב" (ניתן להדלקה/כיבוי + שליטה לכל כוכב בנפרד)
  const [showStarredCategory, setShowStarredCategory] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    const saved = window.localStorage.getItem('vault_show_starred_cat');
    return saved === null ? true : saved === 'true';
  });

  const [keepStarredInRegularDefault, setKeepStarredInRegularDefault] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    const saved = window.localStorage.getItem('vault_keep_starred_regular');
    return saved === null ? true : saved === 'true';
  });

  const [perStarKeepInRegular, setPerStarKeepInRegular] = useState<Record<string, boolean>>(() => {
    if (typeof window === 'undefined') return {};
    try {
      const raw = window.localStorage.getItem('vault_per_star_keep_regular');
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  const toggleShowStarredCategory = () => {
    setShowStarredCategory((prev) => {
      const next = !prev;
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('vault_show_starred_cat', String(next));
      }
      return next;
    });
  };

  const toggleKeepStarredInRegularDefault = () => {
    setKeepStarredInRegularDefault((prev) => {
      const next = !prev;
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('vault_keep_starred_regular', String(next));
        window.localStorage.removeItem('vault_per_star_keep_regular');
      }
      setPerStarKeepInRegular({});
      return next;
    });
  };

  const isRecipeShownInRegular = (rec: SavedRecipeItem): boolean => {
    if (!rec.favorite) return true;
    if (!showStarredCategory) return true;
    if (Object.prototype.hasOwnProperty.call(perStarKeepInRegular, rec.id)) {
      return Boolean(perStarKeepInRegular[rec.id]);
    }
    return keepStarredInRegularDefault;
  };

  const togglePerRecipeInRegular = (recipeId: string) => {
    setPerStarKeepInRegular((prev) => {
      const currentVal = Object.prototype.hasOwnProperty.call(prev, recipeId)
        ? Boolean(prev[recipeId])
        : keepStarredInRegularDefault;
      const nextMap = { ...prev, [recipeId]: !currentVal };
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('vault_per_star_keep_regular', JSON.stringify(nextMap));
      }
      return nextMap;
    });
  };

  const starredRecipes = useMemo(
    () => savedRecipes.filter((r) => r.favorite),
    [savedRecipes]
  );

  const regularVisibleRecipes = useMemo(
    () => savedRecipes.filter((rec) => isRecipeShownInRegular(rec)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [savedRecipes, showStarredCategory, keepStarredInRegularDefault, perStarKeepInRegular]
  );

  const [generatedDateLabel, setGeneratedDateLabel] = useState<string>('');
  useEffect(() => {
    setGeneratedDateLabel(
      new Date().toLocaleDateString('he-IL', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    );
  }, []);

  const availableCategories = useMemo(() => {
    const set = new Set<string>(Object.keys(DEFAULT_CATEGORIES));
    savedRecipes.forEach((r) => {
      if (r.category) set.add(r.category);
    });
    return Array.from(set);
  }, [savedRecipes]);

  const availableSubCategories = useMemo(() => {
    const base = DEFAULT_CATEGORIES[selectedCategory] || ['כללי'];
    const set = new Set<string>(base);
    savedRecipes.forEach((r) => {
      if (r.category === selectedCategory && r.subCategory) {
        set.add(r.subCategory);
      }
    });
    return Array.from(set);
  }, [selectedCategory, savedRecipes]);

  const resolvedCategory = customCategory.trim() || selectedCategory || 'כללי';
  const resolvedSubCategory = customSubCategory.trim() || selectedSubCategory || 'כללי';

  const handleSaveClick = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveCurrentRecipe({
      title: newTitle.trim() || 'מתכון ללא שם',
      category: resolvedCategory,
      subCategory: resolvedSubCategory,
      favorite: newFavorite,
    });
    setNewTitle('');
    setCustomCategory('');
    setCustomSubCategory('');
    setNewFavorite(false);
  };

  const startEditingRecipe = (rec: SavedRecipeItem) => {
    setEditingId(rec.id);
    setEditTitle(rec.title);
    setEditCategory(rec.category);
    setEditSubCategory(rec.subCategory);
    setEditOriginalServings(rec.originalServings);
    setEditTargetServings(rec.targetServings);
    setEditIngredients(rec.rawIngredients);
    setEditSteps(rec.rawSteps);
  };

  const saveEditedRecipe = (original: SavedRecipeItem) => {
    onUpdateRecipe({
      ...original,
      title: editTitle.trim() || original.title,
      category: editCategory.trim() || 'כללי',
      subCategory: editSubCategory.trim() || 'כללי',
      originalServings: Math.max(1, editOriginalServings || 1),
      targetServings: Math.max(1, editTargetServings || 1),
      rawIngredients: editIngredients,
      rawSteps: editSteps,
    });
    setEditingId(null);
  };

  const toggleSelectId = (id: string) => {
    setSelectedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const recipesForBook = useMemo(() => {
    let scoped: SavedRecipeItem[];
    if (exportScope === 'favorites') {
      scoped = savedRecipes.filter((r) => r.favorite);
    } else if (exportScope === 'selected') {
      scoped = savedRecipes.filter((r) => !!selectedIds[r.id]);
    } else {
      scoped = savedRecipes;
    }
    // אותו מתכון לא יופיע פעמיים בספר/בתוכן העניינים; הנתונים עצמם לא נמחקים
    return dedupeRecipesForBook(scoped);
  }, [savedRecipes, exportScope, selectedIds]);

  const { sheets, toc } = useMemo(
    () => buildFixedSizeBookPages(recipesForBook),
    [recipesForBook]
  );

  const scrollToSection = (elementId: string) => {
    if (typeof document === 'undefined') return;
    const el = document.getElementById(elementId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const buildBookPlainText = () => {
    if (sheets.length === 0) return 'אין מתכונים תואמים להצגה בספר המתכונים.';
    const lines: string[] = [
      '📖 ' + (bookTitle.trim() || 'ספר המתכונים של משפחת קרליבך'),
      'עמוד 1 — כריכה ותוכן עניינים | גודל עמוד קבוע: ' +
        FIXED_PAGE_CAPACITY_LINES +
        ' שורות | תאריך: ' +
        generatedDateLabel,
      '====================================',
    ];

    for (const sheet of sheets) {
      lines.push(
        '\n--- עמוד ' + sheet.pageNumber + ' (' + sheet.usedLines + '/' + sheet.capacity + ') ---'
      );
      for (const blk of sheet.blocks) {
        if (blk.kind === 'category-banner') {
          lines.push('📁 ' + blk.title + ' [עמוד ' + blk.pageNumber + ']');
        } else if (blk.kind === 'subcategory-banner') {
          lines.push(
            '  📂 ' + blk.category + ' ← ' + blk.title + ' [עמוד ' + blk.pageNumber + ']'
          );
        } else if (blk.kind === 'recipe-part' && blk.recipe) {
          lines.push(
            '    • ' +
              blk.recipe.title +
              (blk.isContinuation ? ' (המשך)' : '') +
              ' [עמוד ' +
              blk.pageNumber +
              ']'
          );
          const plainEquipment = blk.isContinuation
            ? []
            : recipeEquipment(blk.recipe, blk.steps || []);
          if (plainEquipment.length > 0) {
            lines.push('        כלים: ' + plainEquipment.join(' • '));
          }
          (blk.ingredients || []).forEach((ing) => {
            const head = stripGroupMarker(ing);
            if (head !== null) lines.push('        ' + formatFractions(head));
            else lines.push('        * ' + formatFractions(ing));
          });
          let plainStepNo = 0;
          removeEquipmentSection(blk.steps || [], plainEquipment).forEach((st) => {
            const head = stripGroupMarker(st);
            if (head !== null) {
              lines.push('        ' + head);
            } else {
              plainStepNo += 1;
              lines.push('        ' + plainStepNo + '. ' + formatFractions(st));
            }
          });
        }
      }
    }

    return lines.join('\n');
  };

  const handleCopyBookText = () => {
    navigator.clipboard.writeText(buildBookPlainText());
    setCopiedBook(true);
    setTimeout(() => setCopiedBook(false), 2000);
  };

  const handleDownloadBookPdf = () =>
    downloadStructuredRecipeBookPdf({
      bookTitle: bookTitle.trim() || 'ספר המתכונים של משפחת קרליבך',
      dateLabel: generatedDateLabel,
      scopeLabel:
        exportScope === 'all' ? 'הכל' : exportScope === 'favorites' ? 'רק מועדפים' : 'רק נבחרים',
      measureSystem,
      sheets,
      toc,
    });

  const surfaceClass = darkMode
    ? 'bg-slate-900 text-slate-100 border-slate-800'
    : 'bg-white text-stone-900 border-stone-200';
  const mutedClass = darkMode ? 'text-slate-400' : 'text-stone-500';
  const inputClass = darkMode
    ? 'bg-slate-800 text-slate-100 border-slate-700 focus:border-amber-400'
    : 'bg-white text-stone-900 border-stone-300 focus:border-amber-500';

  return (
    <div className="space-y-5">
      <div className="flex">
        <button
          type="button"
          onClick={() => setIsEditingRecipes((prev) => !prev)}
          className="w-full sm:w-auto min-h-11 px-5 py-2.5 rounded-full bg-gradient-to-r from-[#14532d] to-[#2a9d8f] hover:from-[#0e3d21] hover:to-[#238578] text-white font-extrabold text-sm shadow-md shadow-[#14532d]/20 ring-1 ring-[#e8a2b4]/70 cursor-pointer transition-all"
        >
          {isEditingRecipes ? '📚 לספר המתכונים' : '🍳 לעריכת המתכונים'}
        </button>
      </div>

      {isEditingRecipes && (
      <section className={'p-4 sm:p-6 rounded-[1.75rem] shadow-sm border-2 space-y-4 ' + surfaceClass}>
        {/* כותרת וסרגל ייצוא ספר מתכונים מותאם לנייד וטאבלט */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
          <div>
            <h2 className="font-black text-base sm:text-lg flex flex-wrap items-center gap-2">
              <span>
                <span className="block">📚 {recipesCountLabel(countRecipesInBook(savedRecipes))} בספר</span>
                {savedRecipes.length !== countRecipesInBook(savedRecipes) ? (
                  <span className="block text-xs font-bold opacity-80">
                    {savedRecipes.length} עותקים בעריכה, כולל כפילויות
                  </span>
                ) : null}
              </span>
              <span className={"text-xs font-bold px-2.5 py-1 rounded-full " + (darkMode ? "bg-amber-500/25 text-amber-300" : "bg-amber-500/15 text-amber-700")}>
                ⭐{' '}
                {savedRecipes.filter((r) => r.favorite).length === 1
                  ? 'מועדף אחד'
                  : savedRecipes.filter((r) => r.favorite).length + ' מועדפים'}
              </span>
            </h2>
            <p className={mutedClass + ' text-xs mt-1'}>
              בחר מתכונים לייצוא, סמן ⭐ למועדפים, או לחץ &ldquo;השתמש במתכון&rdquo; להתאמת כמויות
            </p>
            {savedRecipes.length > countRecipesInBook(savedRecipes) && (
              <p className="text-xs mt-1.5 font-semibold text-amber-700 dark:text-amber-300">
                שים לב: בעריכה יש עותקים נוספים של אותו מתכון (למשל בקטגוריות שונות). בספר ובייצוא כל מתכון מוצג פעם אחת בלבד. שום עותק לא נמחק מעצמו — אפשר להשאיר את כולם, ולמחוק ידנית רק אם אתה רוצה.
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2">
            <input
              type="text"
              value={bookTitle}
              onChange={(e) => setBookTitle(e.target.value)}
              placeholder="כותרת לספר המתכונים..."
              className={'w-full sm:w-44 px-3 py-2.5 border rounded-xl text-xs ' + inputClass}
              title="כותרת ספר המתכונים"
            />

            <div className="w-full sm:w-auto sm:flex items-center gap-2">
              <select
                value={exportScope}
                onChange={(e) => setExportScope(e.target.value as BookExportScope)}
                className={'w-full sm:w-auto px-3 py-2.5 border rounded-xl text-xs font-semibold ' + inputClass}
              >
                <option value="all">ייצוא: הכל</option>
                <option value="selected">ייצוא: נבחרים</option>
                <option value="favorites">ייצוא: מועדפים</option>
              </select>
              <button
                type="button"
                onClick={handleDownloadBookPdf}
                disabled={recipesForBook.length === 0}
                className="w-full sm:w-auto min-h-11 px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-700 to-teal-700 hover:from-emerald-600 hover:to-teal-600 text-white font-extrabold text-sm cursor-pointer whitespace-nowrap"
              >
                ⬇️ ייצא PDF ({recipesCountLabel(recipesForBook.length)})
              </button>
            </div>
          </div>
        </div>

        {/* סרגל פעולות מרובות — רשת 2x2 מסודרת בנייד, שורה אחת בטאבלט/מחשב */}
        {savedRecipes.length > 0 && (
          <div
            dir="rtl"
            className={
              'p-3 rounded-2xl border space-y-2.5 ' +
              (darkMode
                ? 'bg-slate-800/70 border-slate-700'
                : 'bg-amber-50/60 border-amber-200/80')
            }
          >
            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleToggleSelectAll}
                className={
                  'px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer text-center ' +
                  (allSelected
                    ? 'bg-gradient-to-r from-[#14532d] to-[#2a9d8f] border-amber-500 text-white shadow-xs'
                    : darkMode
                    ? 'bg-slate-900 border-slate-600 text-slate-200 hover:bg-slate-700'
                    : 'bg-white border-stone-300 text-stone-800 hover:bg-stone-100')
                }
              >
                {allSelected ? '☑ בטל הכל' : '☐ בחר הכל'}
              </button>

              <button
                type="button"
                disabled={selectedCount === 0}
                onClick={() => setBulkConfirmAction('favorite')}
                className={
                  'px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer text-center disabled:opacity-40 disabled:cursor-not-allowed ' +
                  (darkMode
                    ? 'bg-amber-950/70 border-amber-600/60 text-amber-300 hover:bg-amber-900/70'
                    : 'bg-gradient-to-r from-[#14532d] to-[#2a9d8f] border-amber-500 text-white shadow-xs hover:bg-amber-200/80')
                }
              >
                ⭐ סמן בכוכב
              </button>

              <button
                type="button"
                disabled={selectedCount === 0}
                onClick={openBulkMoveModal}
                className={
                  'px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer text-center disabled:opacity-40 disabled:cursor-not-allowed ' +
                  (darkMode
                    ? 'bg-indigo-950/70 border-indigo-600/70 text-indigo-300 hover:bg-indigo-900/70'
                    : 'bg-indigo-50 border-indigo-300 text-indigo-900 hover:bg-indigo-100')
                }
              >
                📁 העבר קטגוריה
              </button>

              <button
                type="button"
                disabled={selectedCount === 0}
                onClick={() => setBulkConfirmAction('delete')}
                className={
                  'px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer text-center disabled:opacity-40 disabled:cursor-not-allowed ' +
                  (darkMode
                    ? 'bg-red-950/70 border-red-700/70 text-red-300 hover:bg-red-900/70'
                    : 'bg-red-50 border-red-300 text-red-800 hover:bg-red-100')
                }
              >
                🗑️ מחק מסומנים
              </button>
            </div>

            <div className="flex items-center justify-between text-[11px] font-semibold px-0.5">
              <span className={mutedClass}>
                מסומנים: <strong className={darkMode ? 'text-amber-300' : 'text-amber-700'}>{selectedCount}</strong> מתוך {savedRecipes.length} עותקים בניהול
              </span>
              {selectedCount > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedIds({})}
                  className="text-orange-600 hover:underline font-bold cursor-pointer"
                >
                  נקה בחירה
                </button>
              )}
            </div>
          </div>
        )}

        {/* חלון אישור: האם אתה בטוח? */}
        {bulkConfirmAction && (
          <div
            dir="rtl"
            className="layer-confirm fixed inset-0 bg-black/70 flex items-center justify-center p-3"
          >
            <div
              className={
                'w-full max-w-md max-h-[calc(100dvh-1.5rem)] overflow-y-auto modal-scroll p-5 rounded-3xl border-2 shadow-2xl space-y-4 ' +
                (darkMode
                  ? 'bg-slate-900 border-slate-700 text-slate-100'
                  : 'bg-white border-stone-200 text-stone-900')
              }
            >
              <h3 className="text-lg font-black">האם אתה בטוח?</h3>
              <p className={mutedClass + ' text-sm'}>
                {bulkConfirmAction === 'delete'
                  ? selectedCount === 1
                    ? 'פעולה זו תמחק מתכון מסומן אחד מספר המתכונים.'
                    : 'פעולה זו תמחק ' + selectedCount + ' מתכונים מסומנים מספר המתכונים.'
                  : selectedCount === 1
                    ? 'פעולה זו תהפוך את המתכון המסומן למועדף (כוכב ⭐).'
                    : 'פעולה זו תהפוך את כל ' +
                      selectedCount +
                      ' המתכונים המסומנים למועדפים (כוכב ⭐).'}
              </p>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={handleCancelBulkAction}
                  className={
                    'px-4 py-2.5 rounded-xl text-xs font-bold border cursor-pointer ' +
                    (darkMode
                      ? 'bg-slate-800 border-slate-600 text-slate-200 hover:bg-slate-700'
                      : 'bg-stone-100 border-stone-300 text-stone-800 hover:bg-stone-200')
                  }
                >
                  לא
                </button>
                <button
                  type="button"
                  onClick={handleConfirmBulkAction}
                  className={
                    'px-4 py-2.5 rounded-xl text-xs font-extrabold text-white cursor-pointer ' +
                    (bulkConfirmAction === 'delete'
                      ? 'bg-red-600 hover:bg-red-500'
                      : 'bg-gradient-to-r from-[#14532d] to-[#2a9d8f] hover:from-[#14532d] hover:to-[#2a9d8f]')
                  }
                >
                  כן
                </button>
              </div>
            </div>
          </div>
        )}

        {/* הודעה קופצת לפעולות מרובות + כפתור לביטול לחץ כאן */}
        {bulkToast && (
          <div
            dir="rtl"
            role="status"
            aria-live="polite"
            className="layer-toast fixed bottom-5 left-1/2 -translate-x-1/2 w-[92%] max-w-xl px-4 py-3.5 rounded-2xl shadow-2xl border flex items-center justify-between gap-3"
            style={{
              backgroundColor:
                bulkToast.type === 'delete'
                  ? darkMode
                    ? '#7f1d1d'
                    : '#fef2f2'
                  : bulkToast.type === 'favorite'
                  ? darkMode
                    ? '#78350f'
                    : '#fffbeb'
                  : darkMode
                  ? '#1e293b'
                  : '#f8fafc',
              borderColor:
                bulkToast.type === 'delete'
                  ? '#f87171'
                  : bulkToast.type === 'favorite'
                  ? '#f59e0b'
                  : '#94a3b8',
              color:
                bulkToast.type === 'delete'
                  ? darkMode
                    ? '#fef2f2'
                    : '#991b1b'
                  : bulkToast.type === 'favorite'
                  ? darkMode
                    ? '#fef3c7'
                    : '#92400e'
                  : darkMode
                  ? '#f1f5f9'
                  : '#1e293b',
            }}
          >
            <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm font-extrabold">
              <span>{bulkToast.message}</span>
              {bulkToast.canUndo && (
                <button
                  type="button"
                  onClick={handleUndoBulkDelete}
                  className="px-3 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-stone-950 text-xs font-black shadow-xs cursor-pointer transition"
                >
                  לביטול לחץ כאן
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setBulkToast(null)}
              aria-label="סגור הודעה"
              className="text-xs font-black opacity-70 hover:opacity-100 px-1.5 py-0.5 rounded-lg cursor-pointer shrink-0"
            >
              ✕
            </button>
          </div>
        )}

        {/* הגדרות הצגת קטגוריית כוכבים */}
        {savedRecipes.length > 0 && (
          <div
            dir="rtl"
            className={
              'p-3 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 ' +
              (darkMode
                ? 'bg-slate-900/80 border-slate-700'
                : 'bg-stone-50/90 border-stone-200/80')
            }
          >
            <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={toggleShowStarredCategory}
                className={
                  'px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer text-right sm:text-center ' +
                  (showStarredCategory
                    ? darkMode
                      ? 'bg-amber-500/20 border-amber-400 text-amber-200 shadow-xs'
                      : 'bg-gradient-to-r from-[#14532d] to-[#2a9d8f] border-amber-500 text-white shadow-xs'
                    : darkMode
                    ? 'bg-slate-800/70 border-slate-700 text-slate-400 hover:bg-slate-800'
                    : 'bg-stone-100 border-stone-300 text-stone-500 hover:bg-stone-200/70')
                }
              >
                ⭐ קטגוריית &quot;מסומנים בכוכב&quot;: {showStarredCategory ? 'דלוק' : 'כבוי'}
              </button>

              {showStarredCategory && (
                <button
                  type="button"
                  onClick={toggleKeepStarredInRegularDefault}
                  className={
                    'px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer text-right sm:text-center ' +
                    (keepStarredInRegularDefault
                      ? darkMode
                        ? 'bg-sky-500/20 border-sky-400 text-sky-200 shadow-xs'
                        : 'bg-sky-600 border-sky-600 text-white shadow-xs'
                      : darkMode
                      ? 'bg-slate-800/70 border-slate-700 text-slate-400 hover:bg-slate-800'
                      : 'bg-stone-100 border-stone-300 text-stone-500 hover:bg-stone-200/70')
                  }
                >
                  📌 הצג גם בקטגוריה רגילה: {keepStarredInRegularDefault ? 'דלוק' : 'כבוי'}
                </button>
              )}
            </div>
          </div>
        )}

        {/* חלון העברת כל המסומנים לקטגוריה ותת-קטגוריה */}
        {isBulkMoveOpen && (
          <div
            dir="rtl"
            className="layer-confirm fixed inset-0 bg-black/70 flex items-center justify-center p-3"
          >
            <form
              onSubmit={handleConfirmBulkMove}
              className={
                'w-full max-w-md max-h-[calc(100dvh-1.5rem)] overflow-y-auto modal-scroll p-5 rounded-3xl border-2 shadow-2xl space-y-4 ' +
                (darkMode
                  ? 'bg-slate-900 border-slate-700 text-slate-100'
                  : 'bg-white border-stone-200 text-stone-900')
              }
            >
              <div>
                <h3 className="text-lg font-black">
                  📁 העברת{' '}
                  {selectedCount === 1
                    ? 'מתכון מסומן אחד'
                    : selectedCount + ' מתכונים מסומנים'}{' '}
                  לקטגוריה
                </h3>
                <p className={mutedClass + ' text-xs mt-1'}>
                  בחר קטגוריה ותת-קטגוריה קיימות או הקלד שמות חדשים
                </p>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-bold mb-1">קטגוריה ראשית</label>
                  <select
                    value={moveTargetCategory}
                    onChange={(e) => {
                      const nextCat = e.target.value;
                      setMoveTargetCategory(nextCat);
                      const firstSub =
                        (DEFAULT_CATEGORIES[nextCat] && DEFAULT_CATEGORIES[nextCat][0]) || 'כללי';
                      setMoveTargetSubCategory(firstSub);
                    }}
                    className={'w-full px-3 py-2 rounded-xl border text-xs font-semibold ' + inputClass}
                  >
                    {availableCategories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={moveCustomCategory}
                    onChange={(e) => setMoveCustomCategory(e.target.value)}
                    placeholder="או הקלד קטגוריה חדשה..."
                    className={'w-full mt-1.5 px-3 py-1.5 rounded-xl border text-xs ' + inputClass}
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold mb-1">תת-קטגוריה</label>
                  <select
                    value={moveTargetSubCategory}
                    onChange={(e) => setMoveTargetSubCategory(e.target.value)}
                    className={'w-full px-3 py-2 rounded-xl border text-xs font-semibold ' + inputClass}
                  >
                    {moveSubCategoriesList.map((sub) => (
                      <option key={sub} value={sub}>
                        {sub}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={moveCustomSubCategory}
                    onChange={(e) => setMoveCustomSubCategory(e.target.value)}
                    placeholder="או הקלד תת-קטגוריה חדשה..."
                    className={'w-full mt-1.5 px-3 py-1.5 rounded-xl border text-xs ' + inputClass}
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsBulkMoveOpen(false);
                    showBulkToast('ביטלת את האפשרות', 'info', false, 3500);
                  }}
                  className={
                    'px-4 py-2 rounded-xl text-xs font-bold border cursor-pointer ' +
                    (darkMode
                      ? 'bg-slate-800 border-slate-600 text-slate-200 hover:bg-slate-700'
                      : 'bg-stone-100 border-stone-300 text-stone-800 hover:bg-stone-200')
                  }
                >
                  ביטול
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl text-xs font-extrabold bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer"
                >
                  העבר עכשיו
                </button>
              </div>
            </form>
          </div>
        )}

        {savedRecipes.length === 0 ? (
          <div className={mutedClass + ' text-sm py-10 text-center border rounded-2xl'}>
            עדיין לא נשמרו מתכונים. שמור מתכון ממסך הבישול כדי להתחיל.
          </div>
        ) : (
          <div className="space-y-5">
            {/* קטגוריית מסומנים בכוכב */}
            {showStarredCategory && starredRecipes.length > 0 && (
              <div
                dir="rtl"
                className={
                  'p-3.5 sm:p-4 rounded-2xl border space-y-3 ' +
                  (darkMode
                    ? 'bg-amber-950/20 border-amber-500/35'
                    : 'bg-amber-50/70 border-amber-300/75')
                }
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-black text-sm sm:text-base flex items-center gap-1.5 text-amber-600">
                    <span>⭐ מסומנים בכוכב ({starredRecipes.length})</span>
                  </h3>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {starredRecipes.map((rec) => {
                    const isSelected = !!selectedIds[rec.id];
                    const isEditing = editingId === rec.id;

                    return (
                      <div
                        key={rec.id}
                        className={
                          'p-4 rounded-2xl border flex flex-col justify-between gap-3 transition-all ' +
                          (darkMode
                            ? 'bg-slate-900/90 border-slate-700/90'
                            : 'bg-white border-stone-200/90 shadow-xs')
                        }
                      >
                        {isEditing ? (
                          <div className="space-y-2.5">
                            <input
                              type="text"
                              value={editTitle}
                              onChange={(e) => setEditTitle(e.target.value)}
                              placeholder="שם המתכון"
                              className={'w-full px-3 py-2 border rounded-xl text-sm font-bold ' + inputClass}
                            />
                            <div className="grid grid-cols-2 gap-2">
                              <input
                                type="text"
                                value={editCategory}
                                onChange={(e) => setEditCategory(e.target.value)}
                                placeholder="קטגוריה"
                                className={'w-full px-2.5 py-2 border rounded-xl text-xs ' + inputClass}
                              />
                              <input
                                type="text"
                                value={editSubCategory}
                                onChange={(e) => setEditSubCategory(e.target.value)}
                                placeholder="תת-קטגוריה"
                                className={'w-full px-2.5 py-2 border rounded-xl text-xs ' + inputClass}
                              />
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <label className={mutedClass + ' text-[11px]'}>מנות במקור:</label>
                                <input
                                  type="number"
                                  min={1}
                                  value={editOriginalServings}
                                  onChange={(e) => setEditOriginalServings(Number(e.target.value))}
                                  className={'w-full px-2 py-1.5 border rounded-xl text-xs text-center ' + inputClass}
                                />
                              </div>
                              <div>
                                <label className={mutedClass + ' text-[11px]'}>מנות רצוי:</label>
                                <input
                                  type="number"
                                  min={1}
                                  value={editTargetServings}
                                  onChange={(e) => setEditTargetServings(Number(e.target.value))}
                                  className={'w-full px-2 py-1.5 border rounded-xl text-xs text-center ' + inputClass}
                                />
                              </div>
                            </div>
                            <div>
                              <label className={mutedClass + ' text-[11px]'}>מצרכים:</label>
                              <textarea
                                rows={4}
                                value={editIngredients}
                                onChange={(e) => setEditIngredients(e.target.value)}
                                className={'w-full p-2.5 border rounded-xl text-xs ' + inputClass}
                              />
                            </div>
                            <div>
                              <label className={mutedClass + ' text-[11px]'}>שלבי הכנה:</label>
                              <textarea
                                rows={3}
                                value={editSteps}
                                onChange={(e) => setEditSteps(e.target.value)}
                                className={'w-full p-2.5 border rounded-xl text-xs ' + inputClass}
                              />
                            </div>
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setEditingId(null)}
                                className={
                                  'px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ' +
                                  (darkMode ? 'bg-slate-700 text-slate-200' : 'bg-stone-200 text-stone-700')
                                }
                              >
                                ביטול
                              </button>
                              <button
                                type="button"
                                onClick={() => saveEditedRecipe(rec)}
                                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs cursor-pointer"
                              >
                                שמור שינויים
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="flex items-start justify-between gap-2.5">
                              <div className="flex items-start gap-2.5 min-w-0">
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  onChange={() => toggleSelectId(rec.id)}
                                  className="mt-1.5 w-4 h-4 rounded accent-amber-500 cursor-pointer shrink-0"
                                  title="בחר לספר המתכונים"
                                />
                                <div className="min-w-0">
                                  <div className="font-black text-sm sm:text-base leading-snug break-words">
                                    {rec.title}
                                  </div>
                                  <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                                    <span className={"text-xs px-2.5 py-1 rounded-full font-bold " + (darkMode ? "bg-amber-500/25 text-amber-300" : "bg-amber-500/15 text-amber-700")}>
                                      {rec.category}
                                    </span>
                                    <span
                                      className={
                                        'text-[11px] px-2.5 py-0.5 rounded-full font-semibold ' +
                                        (darkMode
                                          ? 'bg-slate-800 text-slate-300'
                                          : 'bg-stone-100 text-stone-700')
                                      }
                                    >
                                      {rec.subCategory}
                                    </span>
                                    <span className={mutedClass + ' text-[11px] font-semibold'}>
                                      • {servingsLabel(rec.targetServings)}
                                    </span>
                                    {rec.favorite && showStarredCategory && (
                                      <button
                                        type="button"
                                        onClick={() => togglePerRecipeInRegular(rec.id)}
                                        className={
                                          'text-[11px] px-2 py-0.5 rounded-full font-bold border transition cursor-pointer ' +
                                          (isRecipeShownInRegular(rec)
                                            ? darkMode
                                              ? 'bg-sky-500/25 border-sky-400 text-sky-200 shadow-2xs'
                                              : 'bg-sky-600 border-sky-600 text-white shadow-2xs'
                                            : darkMode
                                            ? 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                                            : 'bg-stone-100 border-stone-300 text-stone-600 hover:bg-stone-200/70')
                                        }
                                      >
                                        {isRecipeShownInRegular(rec) ? '📌 גם ברגילה' : '⭐ רק בכוכבים'}
                                      </button>
                                    )}
                                  </div>
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={() => onToggleFavorite(rec.id)}
                                className="w-9 h-9 rounded-xl flex items-center justify-center text-lg hover:bg-amber-500/10 cursor-pointer shrink-0"
                                title={rec.favorite ? 'הסר ממועדפים' : 'הוסף למועדפים'}
                              >
                                {rec.favorite ? '⭐' : '☆'}
                              </button>
                            </div>

                            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-stone-500/15">
                              <input
                                type="text"
                                defaultValue={rec.category}
                                onBlur={(e) =>
                                  onUpdateRecipeCategory(
                                    rec.id,
                                    e.target.value.trim() || rec.category,
                                    rec.subCategory
                                  )
                                }
                                className={'w-full px-2.5 py-1.5 border rounded-xl text-[11px] ' + inputClass}
                                title="שנה קטגוריה"
                              />
                              <input
                                type="text"
                                defaultValue={rec.subCategory}
                                onBlur={(e) =>
                                  onUpdateRecipeCategory(
                                    rec.id,
                                    rec.category,
                                    e.target.value.trim() || rec.subCategory
                                  )
                                }
                                className={'w-full px-2.5 py-1.5 border rounded-xl text-[11px] ' + inputClass}
                                title="שנה תת-קטגוריה"
                              />
                            </div>

                            <div className="grid grid-cols-12 gap-2">
                              <button
                                type="button"
                                onClick={() => onLoadRecipeToScaler(rec)}
                                className="col-span-6 py-2 rounded-xl bg-gradient-to-r from-[#14532d] to-[#2a9d8f] hover:from-[#14532d] hover:to-[#2a9d8f] text-white font-extrabold text-xs shadow-xs cursor-pointer transition-all"
                              >
                                🍳 השתמש במתכון
                              </button>
                              <button
                                type="button"
                                onClick={() => startEditingRecipe(rec)}
                                className={
                                  'col-span-3 py-2 rounded-xl text-xs font-bold border cursor-pointer ' +
                                  (darkMode
                                    ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                                    : 'bg-stone-50 border-stone-300 text-stone-700 hover:bg-stone-100')
                                }
                              >
                                עריכה
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteRecipe(rec.id)}
                                className="col-span-3 py-2 rounded-xl bg-red-600/12 hover:bg-red-600 text-red-600 hover:text-white font-bold text-xs transition-colors cursor-pointer"
                              >
                                מחק
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* רשימת המתכונים בקטגוריות הרגילות */}
            {regularVisibleRecipes.length === 0 ? (
              <div className={mutedClass + ' text-xs py-6 text-center border rounded-2xl'}>
                כל המתכונים שלך מסומנים בכוכב ומוצגים למעלה בקטגוריית &quot;מסומנים בכוכב&quot; ⭐
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {regularVisibleRecipes.map((rec) => {
                  const isSelected = !!selectedIds[rec.id];
                  const isEditing = editingId === rec.id;

                  return (
                    <div
                      key={rec.id}
                      className={
                        'p-4 rounded-2xl border flex flex-col justify-between gap-3 transition-all ' +
                        (darkMode
                          ? 'bg-slate-900/90 border-slate-700/90'
                          : 'bg-white border-stone-200/90 shadow-xs')
                      }
                    >
                      {isEditing ? (
                        <div className="space-y-2.5">
                          <input
                            type="text"
                            value={editTitle}
                            onChange={(e) => setEditTitle(e.target.value)}
                            placeholder="שם המתכון"
                            className={'w-full px-3 py-2 border rounded-xl text-sm font-bold ' + inputClass}
                          />
                          <div className="grid grid-cols-2 gap-2">
                            <input
                              type="text"
                              value={editCategory}
                              onChange={(e) => setEditCategory(e.target.value)}
                              placeholder="קטגוריה"
                              className={'w-full px-2.5 py-2 border rounded-xl text-xs ' + inputClass}
                            />
                            <input
                              type="text"
                              value={editSubCategory}
                              onChange={(e) => setEditSubCategory(e.target.value)}
                              placeholder="תת-קטגוריה"
                              className={'w-full px-2.5 py-2 border rounded-xl text-xs ' + inputClass}
                            />
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className={mutedClass + ' text-[11px]'}>מנות במקור:</label>
                              <input
                                type="number"
                                min={1}
                                value={editOriginalServings}
                                onChange={(e) => setEditOriginalServings(Number(e.target.value))}
                                className={'w-full px-2 py-1.5 border rounded-xl text-xs text-center ' + inputClass}
                              />
                            </div>
                            <div>
                              <label className={mutedClass + ' text-[11px]'}>מנות רצוי:</label>
                              <input
                                type="number"
                                min={1}
                                value={editTargetServings}
                                onChange={(e) => setEditTargetServings(Number(e.target.value))}
                                className={'w-full px-2 py-1.5 border rounded-xl text-xs text-center ' + inputClass}
                              />
                            </div>
                          </div>
                          <div>
                            <label className={mutedClass + ' text-[11px]'}>מצרכים:</label>
                            <textarea
                              rows={4}
                              value={editIngredients}
                              onChange={(e) => setEditIngredients(e.target.value)}
                              className={'w-full p-2.5 border rounded-xl text-xs ' + inputClass}
                            />
                          </div>
                          <div>
                            <label className={mutedClass + ' text-[11px]'}>שלבי הכנה:</label>
                            <textarea
                              rows={3}
                              value={editSteps}
                              onChange={(e) => setEditSteps(e.target.value)}
                              className={'w-full p-2.5 border rounded-xl text-xs ' + inputClass}
                            />
                          </div>
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className={
                                'px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ' +
                                (darkMode ? 'bg-slate-700 text-slate-200' : 'bg-stone-200 text-stone-700')
                              }
                            >
                              ביטול
                            </button>
                            <button
                              type="button"
                              onClick={() => saveEditedRecipe(rec)}
                              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs cursor-pointer"
                            >
                              שמור שינויים
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-start justify-between gap-2.5">
                            <div className="flex items-start gap-2.5 min-w-0">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => toggleSelectId(rec.id)}
                                className="mt-1.5 w-4 h-4 rounded accent-amber-500 cursor-pointer shrink-0"
                                title="בחר לספר המתכונים"
                              />
                              <div className="min-w-0">
                                <div className="font-black text-sm sm:text-base leading-snug break-words">
                                  {rec.title}
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                                  <span className={"text-xs px-2.5 py-1 rounded-full font-bold " + (darkMode ? "bg-amber-500/25 text-amber-300" : "bg-amber-500/15 text-amber-700")}>
                                    {rec.category}
                                  </span>
                                  <span
                                    className={
                                      'text-[11px] px-2.5 py-0.5 rounded-full font-semibold ' +
                                      (darkMode
                                        ? 'bg-slate-800 text-slate-300'
                                        : 'bg-stone-100 text-stone-700')
                                    }
                                  >
                                    {rec.subCategory}
                                  </span>
                                  <span className={mutedClass + ' text-[11px] font-semibold'}>
                                    • {servingsLabel(rec.targetServings)}
                                  </span>
                                  {rec.favorite && showStarredCategory && (
                                    <button
                                      type="button"
                                      onClick={() => togglePerRecipeInRegular(rec.id)}
                                      className={
                                        'text-[11px] px-2 py-0.5 rounded-full font-bold border transition cursor-pointer ' +
                                        (isRecipeShownInRegular(rec)
                                          ? darkMode
                                            ? 'bg-sky-500/25 border-sky-400 text-sky-200 shadow-2xs'
                                            : 'bg-sky-600 border-sky-600 text-white shadow-2xs'
                                          : darkMode
                                          ? 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                                          : 'bg-stone-100 border-stone-300 text-stone-600 hover:bg-stone-200/70')
                                      }
                                    >
                                      {isRecipeShownInRegular(rec) ? '📌 גם ברגילה' : '⭐ רק בכוכבים'}
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => onToggleFavorite(rec.id)}
                              className="w-9 h-9 rounded-xl flex items-center justify-center text-lg hover:bg-amber-500/10 cursor-pointer shrink-0"
                              title={rec.favorite ? 'הסר ממועדפים' : 'הוסף למועדפים'}
                            >
                              {rec.favorite ? '⭐' : '☆'}
                            </button>
                          </div>

                          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-stone-500/15">
                            <input
                              type="text"
                              defaultValue={rec.category}
                              onBlur={(e) =>
                                onUpdateRecipeCategory(
                                  rec.id,
                                  e.target.value.trim() || rec.category,
                                  rec.subCategory
                                )
                              }
                              className={'w-full px-2.5 py-1.5 border rounded-xl text-[11px] ' + inputClass}
                              title="שנה קטגוריה"
                            />
                            <input
                              type="text"
                              defaultValue={rec.subCategory}
                              onBlur={(e) =>
                                onUpdateRecipeCategory(
                                  rec.id,
                                  rec.category,
                                  e.target.value.trim() || rec.subCategory
                                )
                              }
                              className={'w-full px-2.5 py-1.5 border rounded-xl text-[11px] ' + inputClass}
                              title="שנה תת-קטגוריה"
                            />
                          </div>

                          <div className="grid grid-cols-12 gap-2">
                            <button
                              type="button"
                              onClick={() => onLoadRecipeToScaler(rec)}
                              className="col-span-6 py-2 rounded-xl bg-gradient-to-r from-[#14532d] to-[#2a9d8f] hover:from-[#14532d] hover:to-[#2a9d8f] text-white font-extrabold text-xs shadow-xs cursor-pointer transition-all"
                            >
                              🍳 השתמש במתכון
                            </button>
                            <button
                              type="button"
                              onClick={() => startEditingRecipe(rec)}
                              className={
                                'col-span-3 py-2 rounded-xl text-xs font-bold border cursor-pointer ' +
                                (darkMode
                                  ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                                  : 'bg-stone-50 border-stone-300 text-stone-700 hover:bg-stone-100')
                              }
                            >
                              עריכה
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteRecipe(rec.id)}
                              className="col-span-3 py-2 rounded-xl bg-red-600/12 hover:bg-red-600 text-red-600 hover:text-white font-bold text-xs transition-colors cursor-pointer"
                            >
                              מחק
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>
      )}

      {!isEditingRecipes && (
        <section dir="rtl" className="space-y-6">
          {/* ===== דף ראשי / כריכה (תמונה 2) ===== */}
          <div
            style={{ pageBreakAfter: 'always', breakAfter: 'page' }}
            className={BOOK_FRAME + ' rounded-[28px] px-4 pt-10 pb-24 sm:px-12 sm:pt-14 sm:pb-28 min-h-[560px] sm:min-h-[720px] flex flex-col'}
          >
            <CornerOrnament className="absolute top-2 right-2 w-11 sm:w-36 opacity-60 sm:opacity-90 pointer-events-none" />
            <CornerOrnament className="absolute top-2 left-2 w-11 sm:w-36 opacity-60 sm:opacity-90 pointer-events-none" style={{ transform: 'scaleX(-1)' }} />
            <CornerOrnament className="absolute bottom-2 right-2 w-11 sm:w-36 opacity-60 sm:opacity-90 pointer-events-none" style={{ transform: 'scaleY(-1)' }} />
            <CornerOrnament className="absolute bottom-2 left-2 w-11 sm:w-36 opacity-60 sm:opacity-90 pointer-events-none" style={{ transform: 'scale(-1,-1)' }} />
            <div className="flex-1 flex items-center justify-center py-16">
              <div className="relative border-2 border-[#14532d] shadow-[inset_0_0_0_4px_#fdfaf1,inset_0_0_0_5.5px_#e8a2b4] px-4 py-10 sm:px-16 sm:py-14 text-center max-w-xl w-full mx-2 sm:mx-4">
                <LeafSprig className="absolute -top-12 -right-7 w-9 sm:w-14 pointer-events-none" />
                <LeafSprig className="absolute -bottom-12 -left-7 w-9 sm:w-14 pointer-events-none" flip />
                <h2 className="text-[clamp(1.65rem,8vw,3rem)] font-black leading-snug text-[#14532d] break-words">
                  {bookTitle.trim() || 'ספר המתכונים של משפחת קרליבך'}
                </h2>
                <DotSeparator />
                <p className="text-xs sm:text-sm text-[#14532d]/75">
                  {recipesCountLabel(recipesForBook.length) + ' '}
                  {exportScope === 'all' ? 'בספר' : 'בייצוא'} • תאריך הפקה: {generatedDateLabel} • מידות:{' '}
                  {measureSystem === 'us' ? 'אמריקאיות (cup / tbsp / oz)' : 'מטריות / ישראליות'}
                </p>
                {savedRecipes.length > countRecipesInBook(savedRecipes) && (
                  <p className="text-[11px] sm:text-xs text-[#14532d]/60 mt-1">
                    {'בניהול: ' + savedRecipes.length + ' עותקים, כולל כפילויות שלא מוצגות פעמיים בספר'}
                  </p>
                )}
              </div>
            </div>
            <div className="relative z-10 text-center text-[11px] text-[#14532d]/60 pb-1"><bdi>עמוד 1</bdi></div>
          </div>

          {/* ===== תוכן עניינים ===== */}
          {toc.length > 0 && (
            <div
              style={{ pageBreakAfter: 'always', breakAfter: 'page' }}
              className={BOOK_FRAME + ' rounded-[28px] px-5 pt-8 pb-20 sm:px-12 sm:pt-10 sm:pb-24'}
            >
              <CornerOrnament className="absolute top-2 right-2 w-10 sm:w-28 opacity-55 sm:opacity-80 pointer-events-none" />
              <CornerOrnament className="absolute bottom-2 left-2 w-10 sm:w-28 opacity-55 sm:opacity-80 pointer-events-none" style={{ transform: 'scale(-1,-1)' }} />
              <div className="relative z-10">
                <h3 className="text-center text-2xl sm:text-3xl font-black text-[#14532d] px-14 sm:px-0">תוכן עניינים</h3>
                <DotSeparator />
                <div className="space-y-4 mt-4">
                  {toc.map((cat) => (
                    <div key={cat.category} className="space-y-2">
                      <div className="flex items-baseline justify-between gap-3 border-b border-dotted border-[#14532d]/40 pb-1">
                        <button
                          type="button"
                          onClick={() => scrollToSection(cat.categoryDomId)}
                          className="font-black text-base sm:text-lg text-[#14532d] hover:underline cursor-pointer text-right min-w-0 break-words"
                        >
                          {cat.category}
                        </button>
                        <span className="text-xs font-bold text-[#b3546e] shrink-0"><bdi>עמוד {cat.categoryPage}</bdi></span>
                      </div>
                      {cat.subCategories.map((sub) => (
                        <div key={sub.subCategory} className="space-y-1 pr-3">
                          <div className="flex items-baseline justify-between gap-3">
                            <button
                              type="button"
                              onClick={() => scrollToSection(sub.subDomId)}
                              className="font-bold text-sm hover:underline cursor-pointer text-right min-w-0 break-words"
                            >
                              {sub.subCategory} <bdi>({sub.recipes.length})</bdi>
                            </button>
                            <span className="text-[11px] text-[#14532d]/60 shrink-0"><bdi>עמוד {sub.subPage}</bdi></span>
                          </div>
                          <ul className="pr-4 space-y-0.5">
                            {sub.recipes.map((r) => (
                              <li key={r.id} className="flex items-baseline justify-between gap-3 text-[13px]">
                                <button
                                  type="button"
                                  onClick={() => scrollToSection(r.domId)}
                                  className="hover:underline cursor-pointer text-right text-[#173d2a]/85 min-w-0 break-words"
                                >
                                  {r.favorite ? '⭐ ' : ''}
                                  {r.title}
                                </button>
                                <span className="flex-1 min-w-4 border-b border-dotted border-[#14532d]/30 mx-1" />
                                <span className="text-[11px] text-[#14532d]/60 shrink-0">{r.pageNumber}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ===== סרגל פעולות ===== */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className={"text-xs font-semibold " + (darkMode ? "text-emerald-200/85" : "text-[#14532d]/75")}>
              גודל עמוד קבוע (<bdi>{FIXED_PAGE_CAPACITY_LINES} שורות</bdi>) • גלישה אוטומטית לעמוד הבא
            </span>
            <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={handleCopyBookText}
                className="px-3.5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-700 to-teal-700 hover:from-emerald-600 hover:to-teal-600 text-white font-extrabold text-xs cursor-pointer"
              >
                {copiedBook ? 'הספר הועתק!' : 'העתק טקסט ספר'}
              </button>
              <button
                type="button"
                onClick={handleDownloadBookPdf}
                className="px-3.5 py-2.5 rounded-xl text-xs font-bold border border-[#14532d]/40 bg-[#fdfaf1] text-[#14532d] hover:bg-[#f3ecd9] cursor-pointer"
              >
                הורד PDF מסודר
              </button>
            </div>
          </div>

          {/* ===== עמודי הספר ===== */}
          {sheets.length === 0 ? (
            <div className={BOOK_FRAME + ' rounded-[28px] px-6 py-14 text-center text-sm'}>
              אין מתכונים להצגה עבור הבחירה הנוכחית.
            </div>
          ) : (
            <div className="space-y-6">
              {sheets.map((sheet) => {
                const isBannerSheet =
                  sheet.blocks.length === 1 &&
                  (sheet.blocks[0].kind === 'category-banner' ||
                    sheet.blocks[0].kind === 'subcategory-banner');

                if (isBannerSheet) {
                  const banner = sheet.blocks[0];
                  return (
                    <div
                      key={sheet.pageNumber}
                      id={banner.domId}
                      style={{ pageBreakAfter: 'always', breakAfter: 'page' }}
                      className={BOOK_FRAME + ' rounded-[28px] px-4 pt-10 pb-8 sm:px-12 sm:pt-12 sm:pb-28 sm:min-h-[640px] print:min-h-[640px] flex flex-col'}
                    >
                      <CornerOrnament className="absolute top-2 right-2 w-10 sm:w-32 opacity-55 sm:opacity-90 pointer-events-none" />
                      <CornerOrnament className="absolute top-2 left-2 w-10 sm:w-32 opacity-55 sm:opacity-90 pointer-events-none" style={{ transform: 'scaleX(-1)' }} />
                      <CornerOrnament className="absolute bottom-2 right-2 w-10 sm:w-32 opacity-55 sm:opacity-90 pointer-events-none" style={{ transform: 'scaleY(-1)' }} />
                      <CornerOrnament className="absolute bottom-2 left-2 w-10 sm:w-32 opacity-55 sm:opacity-90 pointer-events-none" style={{ transform: 'scale(-1,-1)' }} />
                      <div className="relative z-10 sm:flex-1 flex flex-col items-center justify-center text-center px-10 sm:px-4 py-8 sm:py-0 space-y-3">
                        <div className="text-xs tracking-widest font-bold text-[#b3546e] px-6 sm:px-0">
                          {banner.kind === 'category-banner'
                            ? 'קטגוריה ראשית'
                            : banner.category}
                        </div>
                        <div className="relative border-2 border-[#14532d] shadow-[inset_0_0_0_4px_#fdfaf1,inset_0_0_0_5.5px_#e8a2b4] px-8 py-8 sm:px-14">
                          <LeafSprig className="absolute -top-11 -right-6 w-8 sm:w-11 pointer-events-none" />
                          <LeafSprig className="absolute -bottom-11 -left-6 w-8 sm:w-11 pointer-events-none" flip />
                          <h3 className="text-[clamp(1.65rem,8vw,3rem)] font-black text-[#14532d] break-words">{banner.title}</h3>
                        </div>
                        <DotSeparator />
                        <p className="text-sm text-[#14532d]/75"><bdi>{recipesCountLabel(banner.recipeCount || 0)}</bdi> בחלק זה</p>
                      </div>
                      <div className="relative z-10 flex justify-between gap-3 text-[11px] text-[#14532d]/60 px-1 pb-1">
                        <span title={bookTitle.trim() || 'ספר המתכונים של משפחת קרליבך'} className="min-w-0 truncate">{bookTitle.trim() || 'ספר המתכונים של משפחת קרליבך'}</span>
                        <span className="font-bold shrink-0"><bdi>עמוד {sheet.pageNumber}</bdi></span>
                      </div>
                    </div>
                  );
                }

                return (
                  <div key={sheet.pageNumber} className="space-y-6">
                    {sheet.blocks.map((blk, bIdx) => {
                      if (blk.kind !== 'recipe-part' || !blk.recipe) return null;
                      const rec = blk.recipe;
                      const factor =
                        rec.originalServings > 0 ? rec.targetServings / rec.originalServings : 1;
                      const ings = (blk.ingredients || []).map((l) =>
                        stripGroupMarker(l) !== null
                          ? l
                          : formatFractions(
                              parseAndScaleLine(
                                l,
                                factor,
                                rec.dietMode,
                                rec.convertToGrams,
                                measureSystem
                              ).displayText
                            )
                      );
                      const equipment = blk.isContinuation
                        ? []
                        : recipeEquipment(rec, blk.steps || []);
                      const split = splitNotes(
                        removeEquipmentSection(blk.steps || [], equipment)
                      );
                      const steps = split.steps;
                      const notes = Array.from(
                        new Set([
                          ...split.notes,
                          ...(blk.isContinuation ? [] : rec.notes || []),
                        ].map((n) => n.trim()).filter(Boolean))
                      );
                      const tags = recipeTags(rec);
                      while (tags.length < 3) tags.push('');

                      return (
                        <article
                          key={blk.domId + '-' + bIdx}
                          id={blk.domId}
                          style={{ pageBreakAfter: 'always', breakAfter: 'page' }}
                          className={BOOK_FRAME + ' rounded-[28px] px-5 pt-8 pb-11 sm:px-12 sm:pt-9 sm:pb-12'}
                        >
                          <CornerOrnament className="absolute top-2 right-2 w-9 sm:w-20 opacity-45 sm:opacity-70 pointer-events-none" />
                          <CornerOrnament className="absolute top-2 left-2 w-9 sm:w-20 opacity-45 sm:opacity-70 pointer-events-none" style={{ transform: 'scaleX(-1)' }} />

                          {/* שם המתכון במסגרת גדולה */}
                          <div className="relative mx-auto max-w-2xl border-2 border-[#14532d] shadow-[inset_0_0_0_4px_#fdfaf1,inset_0_0_0_5.5px_#e8a2b4] px-3 py-5 sm:px-6 sm:py-6 text-center">
                            <LeafSprig className="absolute top-1/2 -translate-y-1/2 -right-12 w-10 hidden md:block" />
                            <LeafSprig className="absolute top-1/2 -translate-y-1/2 -left-12 w-10 hidden md:block" flip />
                            <h4 title={rec.title} className="text-[clamp(1.35rem,6.5vw,2.25rem)] font-black text-[#14532d] leading-snug break-words">
                              {rec.favorite ? '⭐ ' : ''}
                              {rec.title}
                              {blk.isContinuation ? ' (המשך)' : ''}
                            </h4>
                          </div>

                          {/* שלושה מלבני תגיות */}
                          <div className="grid grid-cols-3 gap-2 sm:gap-3 mt-4">
                            {tags.map((tag, i) => (
                              <div
                                key={i}
                                className="border border-[#14532d] bg-[#fdfaf1] shadow-[inset_0_0_0_3px_#fdfaf1,inset_0_0_0_4px_#e8a2b4] px-1.5 py-2.5 text-center text-[clamp(0.8rem,3.8vw,0.95rem)] font-extrabold text-[#14532d] min-h-[48px] flex items-center justify-center min-w-0 break-words leading-tight"
                              >
                                {tag}
                              </div>
                            ))}
                          </div>

                          {/* כלים */}
                          {equipment.length > 0 && (
                            <div className="mt-3 border border-[#2a9d8f]/70 shadow-[inset_0_0_0_3px_#fdfaf1,inset_0_0_0_4px_#7fc8bc] px-4 py-2.5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                              <span className="font-black text-sm text-[#14532d]">כלים</span>
                              <span className="text-[13px] sm:text-sm leading-relaxed text-[#173d2a]/85">
                                {equipment.join(' • ')}
                              </span>
                            </div>
                          )}

                          {/* גוף: מימין שלבים, משמאל חומרים */}
                          <div className="mt-5 flex flex-col md:grid md:grid-cols-[1.55fr_1fr] md:gap-0">
                            <div className="order-2 md:order-1 md:pl-6">
                              <h5 className="font-black text-base text-[#14532d] mb-1">אופן ההכנה</h5>
                              {steps.length === 0 ? (
                                <div className="border-b border-[#14532d]/25 py-2 text-sm text-[#14532d]/50">—</div>
                              ) : (
                                (() => {
                                  let stepNo = 0;
                                  return steps.map((st, i) => {
                                    const head = stripGroupMarker(st);
                                    if (head !== null) {
                                      return (
                                        <React.Fragment key={i}>
                                          {i > 0 && <DotSeparator />}
                                          <div className="pt-3 pb-1 font-black text-sm text-[#b3546e]">
                                            {head.replace(/[:：]\s*$/, '')}
                                          </div>
                                        </React.Fragment>
                                      );
                                    }
                                    stepNo += 1;
                                    const n = stepNo;
                                    return (
                                      <div
                                        key={i}
                                        className="flex gap-2 border-b border-[#14532d]/25 py-2 text-[14px] sm:text-[15px] leading-relaxed"
                                      >
                                        <span dir="ltr" className="font-black text-[#b3546e] shrink-0 [unicode-bidi:isolate]">
                                          {n}.
                                        </span>
                                        <span className="min-w-0 break-words">
                                          <FractionText text={formatFractions(st)} />
                                        </span>
                                      </div>
                                    );
                                  });
                                })()
                              )}
                            </div>

                            <div className="order-1 md:order-2 md:border-r md:border-[#14532d]/50 md:pr-6 mb-5 md:mb-0">
                              <h5 className="font-black text-base text-[#14532d] mb-1">החומרים</h5>
                              {ings.length === 0 ? (
                                <div className="border-b border-[#14532d]/25 py-2 text-sm text-[#14532d]/50">—</div>
                              ) : (
                                ings.map((line, i) => {
                                  const head = stripGroupMarker(line);
                                  if (head !== null && isShortGroupHeading(head)) {
                                    return (
                                      <div
                                        key={i}
                                        className="pt-3 pb-1 font-black text-sm text-[#b3546e]"
                                      >
                                        {head.replace(/[:：]\s*$/, '')}
                                      </div>
                                    );
                                  }
                                  if (head !== null) {
                                    // משפט תיאור ארוך: שורת טקסט רגילה, בלי כותרת ורודה ובלי עיגול
                                    return (
                                      <div
                                        key={i}
                                        className="border-b border-[#14532d]/25 py-2 text-[14px] sm:text-[15px] leading-relaxed text-[#173d2a]/80"
                                      >
                                        <FractionText text={formatFractions(head)} />
                                      </div>
                                    );
                                  }
                                  return (
                                    <div
                                      key={i}
                                      className="flex items-baseline gap-2 border-b border-[#14532d]/25 py-2 text-[14px] sm:text-[15px] leading-relaxed"
                                    >
                                      <span
                                        aria-hidden="true"
                                        className={
                                          'inline-block w-3 h-3 rounded-full border-[1.5px] shrink-0 translate-y-0.5 ' +
                                          (i % 2 === 0
                                            ? 'border-[#2a9d8f] bg-[#2a9d8f]/30'
                                            : 'border-[#e8a2b4]')
                                        }
                                      />
                                      <span className="min-w-0 break-words">
                                        <FractionText text={line} />
                                      </span>
                                    </div>
                                  );
                                })
                              )}
                            </div>
                          </div>

                          {/* הערות */}
                          <div className="relative mt-6 border border-[#14532d] px-4 py-3 sm:px-6">
                            <LeafSprig className="absolute bottom-1 left-2 w-9 opacity-80 pointer-events-none" flip />
                            {notes.length > 0 && (
                              <h5 className="font-black text-sm text-[#14532d]">הערות</h5>
                            )}
                            {notes.length > 0 ? (
                              notes.map((n, i) => (
                                <div
                                  key={i}
                                  className="border-b border-dashed border-[#14532d]/35 py-1.5 text-[14px] leading-relaxed"
                                >
                                  <FractionText text={formatFractions(n)} />
                                </div>
                              ))
                            ) : (
                              <>
                                <div className="border-b border-dashed border-[#14532d]/35 py-3" />
                                <div className="border-b border-dashed border-[#14532d]/35 py-3" />
                                <div className="border-b border-dashed border-[#14532d]/35 py-3" />
                              </>
                            )}
                          </div>

                          <div className="relative z-10 flex justify-between gap-3 text-[11px] text-[#14532d]/60 mt-6 px-1">
                            <span title={bookTitle.trim() || 'ספר המתכונים של משפחת קרליבך'} className="min-w-0 truncate">{bookTitle.trim() || 'ספר המתכונים של משפחת קרליבך'}</span>
                            <span className="font-bold shrink-0"><bdi>עמוד {blk.pageNumber}</bdi></span>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
