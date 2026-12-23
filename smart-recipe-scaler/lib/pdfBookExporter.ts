import { BookPageSheet, TocEntry, SavedRecipeItem } from '@/lib/recipeBook';
import { parseAndScaleLine, MeasureSystem } from '@/lib/recipeEngine';

// ===== סגנון מהדורת הספר: שמנת, ירוק כהה, ורוד וטורקיז =====
const CREAM = '#fdfaf1';
const GREEN = '#14532d';
const INK = '#173d2a';
const PINK = '#e8a2b4';
const PINK_DARK = '#b3546e';
const TEAL = '#2a9d8f';

function wrapHebrewLine(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  font?: string
): string[] {
  ctx.save();
  if (font) ctx.font = font;
  const safeMaxWidth = Math.max(80, maxWidth - 10);
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    ctx.restore();
    return [''];
  }
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? current + ' ' + word : word;
    if (ctx.measureText(candidate).width > safeMaxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);
  ctx.restore();
  return lines;
}

function drawAlignedLine(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  font: string,
  color: string,
  align: CanvasTextAlign = 'right'
): void {
  ctx.save();
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'top';
  ctx.direction = 'rtl';
  ctx.fillText(text, x, y);
  ctx.restore();
}

function drawLeaf(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  len: number,
  angle: number
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(len * 0.55, -len * 0.34, len, 0);
  ctx.quadraticCurveTo(len * 0.55, len * 0.34, 0, 0);
  ctx.fillStyle = '#eef6ee';
  ctx.fill();
  ctx.strokeStyle = GREEN;
  ctx.lineWidth = 2.4;
  ctx.stroke();
  ctx.restore();
}

function drawSprig(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  flipX: boolean,
  flipY: boolean
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale((flipX ? -1 : 1) * scale, (flipY ? -1 : 1) * scale);
  ctx.strokeStyle = GREEN;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 130);
  ctx.quadraticCurveTo(6, 70, 34, 8);
  ctx.stroke();
  drawLeaf(ctx, 4, 104, 52, -0.55);
  drawLeaf(ctx, 10, 76, 48, Math.PI + 0.5);
  drawLeaf(ctx, 20, 48, 44, -0.7);
  drawLeaf(ctx, 30, 24, 38, Math.PI + 0.65);
  const berry = (bx: number, by: number, r: number, color: string) => {
    ctx.beginPath();
    ctx.arc(bx, by, r, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = GREEN;
    ctx.lineWidth = 1.8;
    ctx.stroke();
  };
  berry(62, 96, 10, '#f4a7b9');
  berry(80, 76, 7, TEAL);
  berry(70, 116, 6, TEAL);
  berry(-24, 92, 6, '#f4a7b9');
  ctx.restore();
}

function drawPageFrame(ctx: CanvasRenderingContext2D, widthPx: number, heightPx: number): void {
  ctx.fillStyle = CREAM;
  ctx.fillRect(0, 0, widthPx, heightPx);
  const frame = (inset: number, color: string, width: number) => {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.roundRect(inset, inset, widthPx - inset * 2, heightPx - inset * 2, 26);
    ctx.stroke();
    ctx.restore();
  };
  frame(26, GREEN, 3.5);
  frame(38, PINK, 2);
  frame(50, TEAL, 2);
  // נקודות פינה
  for (const [cx, cy] of [
    [18, 18],
    [widthPx - 18, 18],
    [18, heightPx - 18],
    [widthPx - 18, heightPx - 18],
  ]) {
    ctx.beginPath();
    ctx.arc(cx, cy, 5, 0, Math.PI * 2);
    ctx.fillStyle = GREEN;
    ctx.fill();
  }
}

function drawDotSeparator(ctx: CanvasRenderingContext2D, cx: number, y: number): void {
  ctx.save();
  ctx.strokeStyle = GREEN;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(cx - 62, y);
  ctx.lineTo(cx - 16, y);
  ctx.moveTo(cx + 16, y);
  ctx.lineTo(cx + 62, y);
  ctx.stroke();
  const dot = (x: number, r: number, color: string) => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  };
  dot(cx - 76, 5, TEAL);
  dot(cx, 7, '#f4a7b9');
  dot(cx + 76, 5, TEAL);
  ctx.restore();
}

function recipeTags(rec: SavedRecipeItem): string[] {
  const tags: string[] = [];
  if (rec.category && rec.category !== 'כללי') tags.push(rec.category);
  if (rec.subCategory && rec.subCategory !== 'כללי' && rec.subCategory !== rec.category)
    tags.push(rec.subCategory);
  if (rec.dietMode === 'gluten-free') tags.push('ללא גלוטן');
  else if (rec.dietMode === 'vegan') tags.push('טבעוני');
  tags.push(servingsLabel(rec.targetServings));
  if (rec.favorite) tags.push('מועדף ★');
  const out = tags.slice(0, 3);
  while (out.length < 3) out.push('');
  return out;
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

function renderPagesToJpegDataUrls(params: {
  bookTitle: string;
  dateLabel: string;
  scopeLabel: string;
  measureSystem: MeasureSystem;
  sheets: BookPageSheet[];
  toc: TocEntry[];
}): Array<{ jpegBytes: Uint8Array; widthPx: number; heightPx: number }> {
  const { bookTitle, dateLabel, scopeLabel, measureSystem, sheets, toc } = params;

  const widthPx = 1190;
  const heightPx = 1684;
  const marginX = 92;
  const contentWidth = widthPx - marginX * 2;
  const rightEdge = widthPx - marginX;
  const centerX = widthPx / 2;
  const bottomLimit = heightPx - 110;

  const pageCanvases: HTMLCanvasElement[] = [];

  const createPage = (footerPage?: number) => {
    const canvas = document.createElement('canvas');
    canvas.width = widthPx;
    canvas.height = heightPx;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    drawPageFrame(ctx, widthPx, heightPx);
    if (footerPage !== undefined) {
      drawAlignedLine(ctx, bookTitle, rightEdge, heightPx - 80, '19px Arial, sans-serif', '#5b7a68', 'right');
      drawAlignedLine(ctx, 'עמוד ' + footerPage, marginX + 56, heightPx - 80, 'bold 19px Arial, sans-serif', GREEN, 'left');
    }
    return { canvas, ctx };
  };

  const framedTitle = (
    ctx: CanvasRenderingContext2D,
    title: string,
    cy: number,
    fontSize: number,
    boxWidth: number
  ) => {
    const font = 'bold ' + fontSize + 'px Arial, sans-serif';
    const lines = wrapHebrewLine(ctx, title, boxWidth - 90, font);
    const lineHeight = fontSize * 1.35;
    const boxHeight = lines.length * lineHeight + 84;
    const x = centerX - boxWidth / 2;
    const y = cy - boxHeight / 2;
    ctx.save();
    ctx.strokeStyle = GREEN;
    ctx.lineWidth = 3.5;
    ctx.strokeRect(x, y, boxWidth, boxHeight);
    ctx.strokeStyle = PINK;
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 10, y + 10, boxWidth - 20, boxHeight - 20);
    ctx.restore();
    drawSprig(ctx, x + boxWidth - 6, y - 66, 0.62, false, false);
    drawSprig(ctx, x + 6, y + boxHeight + 66, 0.62, true, true);
    let ty = y + 42;
    for (const line of lines) {
      drawAlignedLine(ctx, line, centerX, ty, font, GREEN, 'center');
      ty += lineHeight;
    }
    return boxHeight;
  };

  // ===== כריכה (תמונה 2) =====
  const cover = createPage(1);
  if (cover) {
    const { canvas, ctx } = cover;
    drawSprig(ctx, marginX + 6, 86, 1.05, false, false);
    drawSprig(ctx, widthPx - marginX - 6, 86, 1.05, true, false);
    drawSprig(ctx, marginX + 6, heightPx - 175, 1.05, false, true);
    drawSprig(ctx, widthPx - marginX - 6, heightPx - 175, 1.05, true, true);
    const h = framedTitle(ctx, bookTitle, heightPx / 2 - 40, 62, 760);
    drawDotSeparator(ctx, centerX, heightPx / 2 - 40 + h / 2 + 58);
    drawAlignedLine(
      ctx,
      'תאריך הפקה: ' + dateLabel + ' • היקף: ' + scopeLabel + ' • מידות: ' +
        (measureSystem === 'us' ? 'אמריקאיות' : 'מטריות / ישראליות'),
      centerX,
      heightPx / 2 - 40 + h / 2 + 92,
      '22px Arial, sans-serif',
      '#4c6b58',
      'center'
    );
    pageCanvases.push(canvas);
  }

  // ===== תוכן עניינים =====
  if (toc.length > 0) {
    let tocPage = createPage(1);
    if (tocPage) {
      let { canvas, ctx } = tocPage;
      drawSprig(ctx, marginX + 2, 80, 0.8, false, false);
      drawSprig(ctx, widthPx - marginX - 2, heightPx - 175, 0.8, true, true);
      drawAlignedLine(ctx, 'תוכן עניינים', centerX, 120, 'bold 46px Arial, sans-serif', GREEN, 'center');
      drawDotSeparator(ctx, centerX, 196);
      let y = 240;
      const ensure = (need: number) => {
        if (y + need <= bottomLimit) return;
        pageCanvases.push(canvas);
        const next = createPage(1);
        if (!next) return;
        canvas = next.canvas;
        ctx = next.ctx;
        y = 120;
      };
      for (const cat of toc) {
        ensure(52);
        drawAlignedLine(ctx, cat.category, rightEdge, y, 'bold 30px Arial, sans-serif', GREEN, 'right');
        drawAlignedLine(ctx, 'עמוד ' + cat.categoryPage, marginX + 90, y + 4, 'bold 20px Arial, sans-serif', PINK_DARK, 'left');
        y += 44;
        ctx.save();
        ctx.strokeStyle = 'rgba(20,83,45,0.35)';
        ctx.setLineDash([3, 6]);
        ctx.beginPath();
        ctx.moveTo(marginX, y);
        ctx.lineTo(rightEdge, y);
        ctx.stroke();
        ctx.restore();
        y += 16;
        for (const sub of cat.subCategories) {
          ensure(40);
          drawAlignedLine(ctx, sub.subCategory + ' (' + sub.recipes.length + ')', rightEdge - 24, y, 'bold 24px Arial, sans-serif', INK, 'right');
          drawAlignedLine(ctx, String(sub.subPage), marginX + 40, y + 2, '20px Arial, sans-serif', '#5b7a68', 'left');
          y += 38;
          for (const r of sub.recipes) {
            for (const line of wrapHebrewLine(ctx, (r.favorite ? '★ ' : '') + r.title, contentWidth - 170, '22px Arial, sans-serif')) {
              ensure(34);
              drawAlignedLine(ctx, line, rightEdge - 52, y, '22px Arial, sans-serif', INK, 'right');
              drawAlignedLine(ctx, String(r.pageNumber), marginX + 40, y, '20px Arial, sans-serif', '#5b7a68', 'left');
              y += 34;
            }
          }
          y += 8;
        }
        y += 18;
      }
      pageCanvases.push(canvas);
    }
  }

  // ===== עמודי תוכן =====
  for (const sheet of sheets) {
    const isBannerSheet =
      sheet.blocks.length === 1 &&
      (sheet.blocks[0].kind === 'category-banner' ||
        sheet.blocks[0].kind === 'subcategory-banner');

    if (isBannerSheet) {
      const banner = sheet.blocks[0];
      const page = createPage(sheet.pageNumber);
      if (!page) continue;
      const { canvas, ctx } = page;
      drawSprig(ctx, marginX + 6, 86, 1.0, false, false);
      drawSprig(ctx, widthPx - marginX - 6, 86, 1.0, true, false);
      drawSprig(ctx, marginX + 6, heightPx - 175, 1.0, false, true);
      drawSprig(ctx, widthPx - marginX - 6, heightPx - 175, 1.0, true, true);
      drawAlignedLine(
        ctx,
        banner.kind === 'category-banner' ? 'קטגוריה ראשית' : banner.category,
        centerX,
        heightPx / 2 - 300,
        'bold 30px Arial, sans-serif',
        PINK_DARK,
        'center'
      );
      const h = framedTitle(ctx, banner.title, heightPx / 2 - 60, 72, 800);
      drawDotSeparator(ctx, centerX, heightPx / 2 - 60 + h / 2 + 56);
      drawAlignedLine(
        ctx,
        recipesCountLabel(banner.recipeCount || 0) + ' בחלק זה',
        centerX,
        heightPx / 2 - 60 + h / 2 + 90,
        '26px Arial, sans-serif',
        '#4c6b58',
        'center'
      );
      pageCanvases.push(canvas);
      continue;
    }

    for (const blk of sheet.blocks) {
      if (blk.kind !== 'recipe-part' || !blk.recipe) continue;
      const rec = blk.recipe;
      const factor = rec.originalServings > 0 ? rec.targetServings / rec.originalServings : 1;
      const equipment = blk.isContinuation ? [] : recipeEquipment(rec, blk.steps || []);
      const split = splitNotes(removeEquipmentSection(blk.steps || [], equipment));
      const steps = split.steps;
      const notes = Array.from(
        new Set([
          ...split.notes,
          ...(blk.isContinuation ? [] : rec.notes || []),
        ].map((n) => n.trim()).filter(Boolean))
      );
      const ings = (blk.ingredients || []).map((l) =>
        stripGroupMarker(l) !== null
          ? l
          : formatFractions(
              parseAndScaleLine(l, factor, rec.dietMode, rec.convertToGrams, measureSystem)
                .displayText
            )
      );

      // עמודות: מימין שלבים (רחבה), משמאל חומרים
      const gap = 56;
      const ingColW = Math.floor((contentWidth - gap) * 0.38);
      const stepColW = contentWidth - gap - ingColW;
      const stepRight = rightEdge;
      const ingRight = marginX + ingColW;
      const dividerX = marginX + ingColW + gap / 2;

      const bodyFont = '24px Arial, sans-serif';
      const lineH = 36;

      interface ColItem { text: string; kind: 'line' | 'head' | 'sep' | 'desc'; }
      const measureCtx = document.createElement('canvas').getContext('2d')!;
      const stepItems: ColItem[] = [];
      let stepNo = 0;
      steps.forEach((st, i) => {
        const head = stripGroupMarker(st);
        if (head !== null) {
          // מפריד נקודות רק לפני כותרת קבוצה אמיתית, לא באמצע רשימת שלבים
          if (i > 0) stepItems.push({ text: '', kind: 'sep' });
          wrapHebrewLine(
            measureCtx,
            head.replace(/[:：]\s*$/, ''),
            stepColW - 16,
            'bold 24px Arial, sans-serif'
          ).forEach((l) => stepItems.push({ text: l, kind: 'head' }));
          return;
        }
        stepNo += 1;
        wrapHebrewLine(
          measureCtx,
          stepNo + '. ' + formatFractions(st),
          stepColW - 16,
          bodyFont
        ).forEach((l) => stepItems.push({ text: l, kind: 'line' }));
      });
      const ingItems: ColItem[] = [];
      for (const ing of ings) {
        const head = stripGroupMarker(ing);
        if (head !== null && isShortGroupHeading(head)) {
          wrapHebrewLine(
            measureCtx,
            head.replace(/[:：]\s*$/, ''),
            ingColW - 16,
            'bold 24px Arial, sans-serif'
          ).forEach((l) => ingItems.push({ text: l, kind: 'head' }));
        } else if (head !== null) {
          // משפט תיאור ארוך: טקסט רגיל, בלי כותרת ורודה ובלי עיגול סימון
          wrapHebrewLine(measureCtx, formatFractions(head), ingColW - 16, bodyFont).forEach(
            (l) => ingItems.push({ text: l, kind: 'desc' })
          );
        } else {
          wrapHebrewLine(measureCtx, ing, ingColW - 44, bodyFont).forEach((l) =>
            ingItems.push({ text: l, kind: 'line' })
          );
        }
      }

      let sIdx = 0;
      let iIdx = 0;
      let firstPage = true;

      while (firstPage || sIdx < stepItems.length || iIdx < ingItems.length) {
        const page = createPage(blk.pageNumber);
        if (!page) break;
        const { canvas, ctx } = page;
        drawSprig(ctx, marginX + 2, 78, 0.66, false, false);
        drawSprig(ctx, widthPx - marginX - 2, 78, 0.66, true, false);

        let y = 104;
        if (firstPage) {
          const titleFont = 'bold 46px Arial, sans-serif';
          const titleLines = wrapHebrewLine(
            ctx,
            (rec.favorite ? '★ ' : '') + rec.title + (blk.isContinuation ? ' (המשך)' : ''),
            700,
            titleFont
          );
          const boxH = titleLines.length * 62 + 56;
          const boxW = 800;
          const bx = centerX - boxW / 2;
          ctx.save();
          ctx.strokeStyle = GREEN;
          ctx.lineWidth = 3.5;
          ctx.strokeRect(bx, y, boxW, boxH);
          ctx.strokeStyle = PINK;
          ctx.lineWidth = 2;
          ctx.strokeRect(bx + 10, y + 10, boxW - 20, boxH - 20);
          ctx.restore();
          let ty = y + 28;
          for (const l of titleLines) {
            drawAlignedLine(ctx, l, centerX, ty, titleFont, GREEN, 'center');
            ty += 62;
          }
          y += boxH + 26;

          // שלושה מלבני תגיות
          const tags = recipeTags(rec);
          const tagGap = 18;
          const tagW = (contentWidth - tagGap * 2) / 3;
          tags.forEach((tag, i) => {
            const tx = rightEdge - (i + 1) * tagW - i * tagGap;
            ctx.save();
            ctx.strokeStyle = GREEN;
            ctx.lineWidth = 2.6;
            ctx.strokeRect(tx, y, tagW, 76);
            ctx.strokeStyle = PINK;
            ctx.lineWidth = 1.6;
            ctx.strokeRect(tx + 7, y + 7, tagW - 14, 62);
            ctx.restore();
            if (tag) {
              const lines = wrapHebrewLine(ctx, tag, tagW - 30, 'bold 23px Arial, sans-serif').slice(0, 2);
              lines.forEach((line, li) => {
                drawAlignedLine(ctx, line, tx + tagW / 2, y + (lines.length > 1 ? 10 + li * 28 : 24), 'bold 23px Arial, sans-serif', GREEN, 'center');
              });
            }
          });
          y += 76 + 34;

          // כלים (רק אם יש)
          if (equipment.length > 0) {
            const equipFont = '23px Arial, sans-serif';
            const equipLines = wrapHebrewLine(
              ctx,
              'כלים: ' + equipment.join(' • '),
              contentWidth - 56,
              equipFont
            );
            const equipBoxH = equipLines.length * 32 + 30;
            ctx.save();
            ctx.strokeStyle = TEAL;
            ctx.lineWidth = 2.2;
            ctx.strokeRect(marginX, y, contentWidth, equipBoxH);
            ctx.strokeStyle = PINK;
            ctx.lineWidth = 1.4;
            ctx.strokeRect(marginX + 7, y + 7, contentWidth - 14, equipBoxH - 14);
            ctx.restore();
            let equipY = y + 16;
            for (const l of equipLines) {
              drawAlignedLine(ctx, l, rightEdge - 24, equipY, equipFont, INK, 'right');
              equipY += 32;
            }
            y += equipBoxH + 28;
          }
        } else {
          drawAlignedLine(
            ctx,
            rec.title + ' (המשך)',
            centerX,
            y,
            'bold 34px Arial, sans-serif',
            GREEN,
            'center'
          );
          y += 74;
        }

        const notesH = 210;
        const bodyBottom = bottomLimit - notesH - 30;
        const bodyTop = y;

        // כותרות עמודות וקו מפריד
        drawAlignedLine(ctx, 'אופן ההכנה', stepRight, y, 'bold 27px Arial, sans-serif', GREEN, 'right');
        drawAlignedLine(ctx, 'החומרים', ingRight, y, 'bold 27px Arial, sans-serif', GREEN, 'right');
        y += 46;
        ctx.save();
        ctx.strokeStyle = 'rgba(20,83,45,0.55)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(dividerX, bodyTop);
        ctx.lineTo(dividerX, bodyBottom);
        ctx.stroke();
        ctx.strokeStyle = PINK;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(dividerX + 7, bodyTop);
        ctx.lineTo(dividerX + 7, bodyBottom);
        ctx.stroke();
        ctx.restore();

        let sy = y;
        while (sIdx < stepItems.length) {
          const item = stepItems[sIdx];
          const need = item.kind === 'sep' ? 34 : item.kind === 'head' ? 42 : lineH;
          if (sy + need > bodyBottom) break;
          if (item.kind === 'sep') {
            drawDotSeparator(ctx, stepRight - stepColW / 2, sy + 16);
          } else if (item.kind === 'head') {
            drawAlignedLine(ctx, item.text, stepRight, sy + 4, 'bold 24px Arial, sans-serif', PINK_DARK, 'right');
          } else {
            drawAlignedLine(ctx, item.text, stepRight, sy, bodyFont, INK, 'right');
            ctx.save();
            ctx.strokeStyle = 'rgba(20,83,45,0.28)';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(stepRight - stepColW, sy + lineH - 6);
            ctx.lineTo(stepRight, sy + lineH - 6);
            ctx.stroke();
            ctx.restore();
          }
          sy += need;
          sIdx += 1;
        }

        let iy = y;
        while (iIdx < ingItems.length) {
          const item = ingItems[iIdx];
          const need = item.kind === 'head' ? 44 : lineH;
          if (iy + need > bodyBottom) break;
          if (item.kind === 'head') {
            drawAlignedLine(ctx, item.text, ingRight, iy + 6, 'bold 24px Arial, sans-serif', PINK_DARK, 'right');
          } else if (item.kind === 'desc') {
            drawAlignedLine(ctx, item.text, ingRight, iy, bodyFont, '#3d5c4a', 'right');
            ctx.save();
            ctx.strokeStyle = 'rgba(20,83,45,0.28)';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(marginX, iy + lineH - 6);
            ctx.lineTo(ingRight, iy + lineH - 6);
            ctx.stroke();
            ctx.restore();
          } else {
            // עיגול סימון
            ctx.save();
            ctx.beginPath();
            ctx.arc(marginX + 12, iy + 15, 8, 0, Math.PI * 2);
            ctx.strokeStyle = iIdx % 2 === 0 ? TEAL : PINK;
            ctx.lineWidth = 2.4;
            ctx.stroke();
            if (iIdx % 2 === 0) {
              ctx.beginPath();
              ctx.arc(marginX + 12, iy + 15, 3.4, 0, Math.PI * 2);
              ctx.fillStyle = TEAL;
              ctx.fill();
            }
            ctx.restore();
            drawAlignedLine(ctx, item.text, ingRight, iy, bodyFont, INK, 'right');
            ctx.save();
            ctx.strokeStyle = 'rgba(20,83,45,0.28)';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(marginX + 32, iy + lineH - 6);
            ctx.lineTo(ingRight, iy + lineH - 6);
            ctx.stroke();
            ctx.restore();
          }
          iy += need;
          iIdx += 1;
        }

        const isLast = sIdx >= stepItems.length && iIdx >= ingItems.length;

        // מסגרת הערות
        const ny = bottomLimit - notesH;
        ctx.save();
        ctx.strokeStyle = GREEN;
        ctx.lineWidth = 2.6;
        ctx.strokeRect(marginX, ny, contentWidth, notesH);
        ctx.restore();
        if (isLast && notes.length > 0) {
          drawAlignedLine(ctx, 'הערות', rightEdge - 22, ny + 16, 'bold 24px Arial, sans-serif', GREEN, 'right');
        }
        drawSprig(ctx, marginX + 16, ny + notesH - 8, 0.52, true, true);
        let noteY = ny + 62;
        const noteLines: string[] = [];
        if (isLast) {
          for (const n of notes) {
            noteLines.push(...wrapHebrewLine(ctx, formatFractions(n), contentWidth - 130, '23px Arial, sans-serif'));
          }
        }
        for (let r = 0; r < 3; r++) {
          if (noteLines[r]) {
            drawAlignedLine(ctx, noteLines[r], rightEdge - 22, noteY, '23px Arial, sans-serif', INK, 'right');
          }
          ctx.save();
          ctx.strokeStyle = 'rgba(20,83,45,0.4)';
          ctx.setLineDash([7, 7]);
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(marginX + 90, noteY + 36);
          ctx.lineTo(rightEdge - 22, noteY + 36);
          ctx.stroke();
          ctx.restore();
          noteY += 48;
        }
        // הערות ארוכות מהמסגרת ממשיכות בעמוד נוסף באותו סגנון
        if (isLast && noteLines.length > 3) {
          pageCanvases.push(canvas);
          let rest = noteLines.slice(3);
          while (rest.length > 0) {
            const extra = createPage(blk.pageNumber);
            if (!extra) break;
            drawAlignedLine(extra.ctx, rec.title + ' — הערות (המשך)', centerX, 120, 'bold 34px Arial, sans-serif', GREEN, 'center');
            drawDotSeparator(extra.ctx, centerX, 190);
            let ey = 240;
            while (rest.length > 0 && ey + 44 <= bottomLimit) {
              drawAlignedLine(extra.ctx, rest[0], rightEdge, ey, '24px Arial, sans-serif', INK, 'right');
              extra.ctx.save();
              extra.ctx.strokeStyle = 'rgba(20,83,45,0.3)';
              extra.ctx.setLineDash([7, 7]);
              extra.ctx.beginPath();
              extra.ctx.moveTo(marginX, ey + 38);
              extra.ctx.lineTo(rightEdge, ey + 38);
              extra.ctx.stroke();
              extra.ctx.restore();
              ey += 48;
              rest = rest.slice(1);
            }
            pageCanvases.push(extra.canvas);
          }
        } else {
          pageCanvases.push(canvas);
        }

        firstPage = false;
        if (isLast) break;
      }
    }
  }

  return pageCanvases.map((c) => {
    const dataUrl = c.toDataURL('image/jpeg', 0.92);
    const base64 = dataUrl.split(',')[1] || '';
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return { jpegBytes: bytes, widthPx: c.width, heightPx: c.height };
  });
}

export function downloadStructuredRecipeBookPdf(params: {
  bookTitle: string;
  dateLabel: string;
  scopeLabel: string;
  measureSystem: MeasureSystem;
  sheets: BookPageSheet[];
  toc: TocEntry[];
}): void {
  if (typeof document === 'undefined') return;

  const renderedPages = renderPagesToJpegDataUrls(params);
  if (renderedPages.length === 0) return;

  const chunks: Array<string | Uint8Array> = ['%PDF-1.4\n'];
  const offsets: number[] = [0];
  let currentLength = chunks[0].length as number;

  const pushStr = (s: string) => {
    chunks.push(s);
    currentLength += s.length;
  };

  const pushBytes = (b: Uint8Array) => {
    chunks.push(b);
    currentLength += b.length;
  };

  let nextObjId = 1;
  const catalogId = nextObjId++;
  const pagesId = nextObjId++;

  const pageEntries: Array<{ pageObjId: number }> = [];
  const objDefinitions: Array<{ id: number; header: string; stream?: Uint8Array; footer?: string }> =
    [];

  for (const p of renderedPages) {
    const imgId = nextObjId++;
    const contentId = nextObjId++;
    const pageObjId = nextObjId++;

    const drawCmd = 'q\n595 0 0 842 0 0 cm\n/Im' + imgId + ' Do\nQ\n';

    objDefinitions.push({
      id: imgId,
      header:
        '<< /Type /XObject /Subtype /Image /Width ' +
        p.widthPx +
        ' /Height ' +
        p.heightPx +
        ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' +
        p.jpegBytes.length +
        ' >>\nstream\n',
      stream: p.jpegBytes,
      footer: '\nendstream',
    });

    const cmdBytes = new TextEncoder().encode(drawCmd);
    objDefinitions.push({
      id: contentId,
      header: '<< /Length ' + cmdBytes.length + ' >>\nstream\n',
      stream: cmdBytes,
      footer: 'endstream',
    });

    objDefinitions.push({
      id: pageObjId,
      header:
        '<< /Type /Page /Parent ' +
        pagesId +
        ' 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im' +
        imgId +
        ' ' +
        imgId +
        ' 0 R >> >> /Contents ' +
        contentId +
        ' 0 R >>',
    });

    pageEntries.push({ pageObjId });
  }

  const allObjs: Array<{ id: number; header: string; stream?: Uint8Array; footer?: string }> = [
    { id: catalogId, header: '<< /Type /Catalog /Pages ' + pagesId + ' 0 R >>' },
    {
      id: pagesId,
      header:
        '<< /Type /Pages /Kids [' +
        pageEntries.map((e) => e.pageObjId + ' 0 R').join(' ') +
        '] /Count ' +
        pageEntries.length +
        ' >>',
    },
    ...objDefinitions,
  ].sort((a, b) => a.id - b.id);

  for (const obj of allObjs) {
    offsets[obj.id] = currentLength;
    pushStr(obj.id + ' 0 obj\n' + obj.header);
    if (obj.stream) {
      pushBytes(obj.stream);
    }
    if (obj.footer) {
      pushStr(obj.footer);
    }
    pushStr('\nendobj\n');
  }

  const xrefStart = currentLength;
  pushStr('xref\n0 ' + (allObjs.length + 1) + '\n');
  pushStr('0000000000 65535 f \n');
  for (let i = 1; i <= allObjs.length; i++) {
    pushStr(String(offsets[i] || 0).padStart(10, '0') + ' 00000 n \n');
  }

  pushStr(
    'trailer\n<< /Size ' +
      (allObjs.length + 1) +
      ' /Root ' +
      catalogId +
      ' 0 R >>\nstartxref\n' +
      xrefStart +
      '\n%%EOF'
  );

  const blob = new Blob(chunks as BlobPart[], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const safeFileName = (params.bookTitle.trim() || 'recipe-book').replace(/[^a-zA-Z0-9_-]+/g, '-');
  link.href = url;
  link.download = safeFileName + '.pdf';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
