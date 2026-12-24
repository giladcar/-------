'use client';

import React, { useState, useMemo, useEffect } from 'react';

const GROCERY_STORAGE_KEY = 'smart_recipe_grocery_recipes_v1';

type DeviceType = 'mobile' | 'tablet' | 'desktop';

interface ConfirmDialogState {
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => void;
}

const normalizeUrlInput = (u: string) => { const t = u.trim(); return t && !/^https?:\/\//i.test(t) && /^[a-z0-9.-]+\.[a-z]{2,}/i.test(t) ? 'https://' + t : t; };

// --- עזרים מקומיים לתיקוני תצוגה/ייבוא (page בלבד) ---

// ניקוי שורת כותרת: "אופן ההכנה: ###" / "###" לבד נמחקות, "###Base:" -> "### Base"
function cleanRecipeLine(line: string): string {
  let t = String(line || '').trim();
  if (!t) return '';
  if (/^#{1,6}\s*:?\s*$/.test(t)) return '';
  if (/^(?:אופן ההכנה|אופן הכנה|הוראות הכנה|הוראות|instructions?|directions?|method|steps?)\s*:\s*#{1,6}\s*:?\s*$/i.test(t)) return '';
  const heading = t.match(/^#{1,6}\s*(.+?)\s*:?\s*$/);
  if (heading && /^#{1,6}/.test(t)) {
    const title = heading[1].trim();
    if (!title || /^(?:אופן ההכנה|instructions?|directions?|method)$/i.test(title)) return '';
    return '### ' + title;
  }
  // כותרת שהודבקה לתחילת שורה: "אופן ההכנה: ### Base" -> "### Base"
  t = t.replace(/^(?:אופן ההכנה|אופן הכנה|הוראות הכנה|instructions?|directions?|method)\s*:\s*(#{1,6}\s*)/i, '$1');
  if (/^#{1,6}/.test(t)) return cleanRecipeLine(t);
  return t;
}

function cleanRecipeLines(lines: string[] | undefined): string[] {
  const out: string[] = [];
  for (const raw of lines || []) {
    for (const part of String(raw || '').split(/\r?\n/)) {
      const c = cleanRecipeLine(part);
      if (c) out.push(c);
    }
  }
  return out;
}

// כלים: בלי כפילויות (גם בהבדלי רישיות/פיסוק), בלי כותרות קבוצה
function dedupeEquipment(list: string[] | undefined): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of cleanRecipeLines(list)) {
    const eq = raw.replace(/^[•*\-–—]\s*/, '').replace(/^###\s+/, '').trim();
    if (!eq || /^(?:לציפוי|להגשה|למילוי|לבצק|לרוטב|למלית|לקישוט|לקרם|כלים|ציוד|equipment|tools)\s*:?$/i.test(eq)) continue;
    const key = eq.toLowerCase().replace(/[\s.,:;()\-–—]+/g, ' ').trim();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(eq);
  }
  return out;
}

// הכלים המפורשים כפי שהם כתובים בעורך (מקטע "כלים:"/"Equipment:").
// כשיש מקטע מפורש — הוא הקובע, ולא ממזגים כלים שהמנתח הסיק מהטקסט
// (כך לא מתמזגים כלים בעברית לתוך מתכון אנגלי ולהפך).
function explicitEquipmentFromText(text: string): string[] {
  const lines = text.split(/\r?\n/);
  const out: string[] = [];
  let inSection = false;
  for (const raw of lines) {
    const t = raw.trim().replace(/^[•*–—]\s*/, '').replace(/^-\s+/, '').trim();
    if (/^(?:כלים|ציוד|כלים וציוד|equipment|tools)\s*:?\s*$/i.test(t)) { inSection = true; continue; }
    if (inSection) {
      if (/^(?:ה?מצרכים|ה?מרכיבים|רכיבים|חומרים|אופן ההכנה|אופן הכנה|הכנה|שלבי ההכנה|הוראות הכנה|הערות|טיפים|ingredients?|instructions?|directions?|steps?|method|notes?|tips?)\s*:?\s*$/i.test(t) || /^#{1,6}\s/.test(t)) {
        inSection = false;
        continue;
      }
      if (t) out.push(t);
    }
  }
  return dedupeEquipment(out);
}

// מנות מתוך טקסט מודבק/מיובא ("4 מנות", "Serves 4", "Yield: 12 servings")
function parseServingsFromText(text: string): number | undefined {
  const t = String(text || '');
  const patterns = [
    /(?:^|\n)\s*(?:מנות|מספר מנות|כמות מנות|servings?|serves|yield|portions?)\s*[:\-–]?\s*(\d+(?:[.,]\d+)?)/i,
    /(\d+(?:[.,]\d+)?)\s*(?:מנות|מנה|סועדים|servings?|portions?)(?![א-תA-Za-z])/i,
    /(?:מתאים|מספיק)\s+ל[- ]?(\d+(?:[.,]\d+)?)/i,
    /serves\s+(\d+(?:[.,]\d+)?)/i,
  ];
  for (const re of patterns) {
    const m = t.match(re);
    if (m) {
      const n = Number(m[1].replace(',', '.'));
      if (Number.isFinite(n) && n > 0 && n <= 1000) return Math.round(n);
    }
  }
  return undefined;
}

// שברים קריאים: 0.5 -> ½, 1.5 -> 1½, 1/2 -> ½ (לא נוגע באחוזים/טמפרטורה שלמה)
const FRACTION_GLYPHS: Array<[number, string]> = [
  [0.125, '⅛'], [0.25, '¼'], [1 / 3, '⅓'], [0.375, '⅜'], [0.5, '½'],
  [0.625, '⅝'], [2 / 3, '⅔'], [0.75, '¾'], [0.875, '⅞'],
];
function fractionGlyphFor(frac: number): string | null {
  for (const [val, glyph] of FRACTION_GLYPHS) {
    if (Math.abs(frac - val) < 0.02) return glyph;
  }
  return null;
}
function toFractionGlyphs(text: string): string {
  let out = String(text || '');
  // שבר כתוב: "1 1/2" / "1/2"
  out = out.replace(/(\d+)\s+(\d+)\s*\/\s*(\d+)(?!\s*%)/g, (m, w, n, d) => {
    const g = fractionGlyphFor(Number(n) / Number(d));
    return g ? w + g : m;
  });
  out = out.replace(/(?<![\d.,])(\d+)\s*\/\s*(\d+)(?!\s*%)/g, (m, n, d) => {
    const g = fractionGlyphFor(Number(n) / Number(d));
    return g || m;
  });
  // עשרוני: "0.5" / "2.25" (לא כשאחריו %)
  out = out.replace(/(?<![\d.,])(\d+)[.,](\d{1,3})(?!\d)(?!\s*%)/g, (m, w, f) => {
    const frac = Number('0.' + f);
    const g = fractionGlyphFor(frac);
    if (!g) return m;
    return Number(w) > 0 ? w + g : g;
  });
  // רווח אחרי גליף שבר לפני מילה: "½ כוס", "½ בצל", "2½ cups"
  out = out.replace(/([½¼¾⅓⅔⅛⅜⅝⅞])(?=[א-תA-Za-z])/g, '$1 ');
  // "ל- 190 מעלות" / "ל190 מעלות" -> "ל־190 מעלות"
  out = out.replace(/(^|\s)ל\s*[-–—]\s*(?=\d)/g, '$1ל־');
  out = out.replace(/(^|\s)ל(?=\d{2,3}\s*מעלות)/g, '$1ל־');
  return out;
}

// רינדור טקסט עם גליפי שברים מוגדלים מעט, שלא ייראו כמו %
function renderWithFractions(text: string): React.ReactNode {
  const glyphText = toFractionGlyphs(text);
  // הערכת גרמים נשארת יחידה אחת: (~560 גרם, הערכה) לא מתהפכת ולא נשברת
  const segments = glyphText.split(/(\(\s*~\s*[\d,]+(?:\.\d+)?\s*גרם(?:\s*,\s*הערכה)?\s*\))/g);
  return segments.map((segment, si) => {
    const parts = segment.split(/([½¼¾⅓⅔⅛⅜⅝⅞])/g);
    const rendered = parts.map((part, i) =>
      /^[½¼¾⅓⅔⅛⅜⅝⅞]$/.test(part) ? (
        <span key={i} className="fraction-glyph">{part}</span>
      ) : (
        <React.Fragment key={i}>{part}</React.Fragment>
      )
    );
    return /^\(\s*~/.test(segment) ? (
      <span key={si} dir="rtl" className="gram-estimate">{rendered}</span>
    ) : (
      <React.Fragment key={si}>{rendered}</React.Fragment>
    );
  });
}

function isEnglishDominant(text: string): boolean {
  const latin = (text.match(/[A-Za-z]/g) || []).length;
  const hebrew = (text.match(/[\u0590-\u05FF]/g) || []).length;
  return latin > 0 && latin >= hebrew;
}

// דקדוק מספרים: "מצרך אחד" ולא "1 מצרכים"
function countLabel(n: number, singular: string, plural: string): string {
  if (n === 1) return singular;
  return n + ' ' + plural;
}

// URL כיחידה אחת: מסיר רווחים שנכנסו לתוך רצפי %XX ומציג LTR בלי שבירה באמצע קידוד
function cleanUrlToken(url: string): string {
  return url
    .replace(/\s+(?=%[0-9A-Fa-f]{2})/g, '')
    .replace(/%([0-9A-Fa-f])\s+([0-9A-Fa-f])/g, '%$1$2')
    .replace(/[.,;:!?)\]]+$/, '');
}
function renderNoteText(note: string): React.ReactNode {
  const urlRe = /(https?:\/\/[^\s]+(?:\s+(?=%[0-9A-Fa-f]{2})[^\s]+)*)/g;
  const parts = String(note || '').split(urlRe);
  if (parts.length === 1) return note;
  return parts.map((p, i) => {
    if (/^https?:\/\//i.test(p)) {
      const url = cleanUrlToken(p);
      return (
        <a
          key={i}
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          dir="ltr"
          className="underline underline-offset-2 [overflow-wrap:anywhere] [word-break:break-all] [unicode-bidi:isolate]"
        >
          {url}
        </a>
      );
    }
    return <React.Fragment key={i}>{p}</React.Fragment>;
  });
}

function buildUnifiedRecipeString(params: {
  ingredients: string[];
  equipment?: string[];
  steps: string[];
  notes?: string[];
}): string {
  const parts: string[] = [];
  const ingredients = cleanRecipeLines(params.ingredients);
  const equipment = dedupeEquipment(params.equipment);
  const steps = cleanRecipeLines(params.steps);
  const notes = cleanRecipeLines(params.notes);
  if (ingredients.length > 0) {
    parts.push('מצרכים:\n' + ingredients.join('\n'));
  }
  if (equipment.length > 0) {
    parts.push('כלים:\n' + equipment.join('\n'));
  }
  if (steps.length > 0) {
    parts.push('אופן ההכנה:\n' + steps.join('\n'));
  }
  if (notes.length > 0) {
    parts.push('הערות:\n' + notes.join('\n'));
  }
  return parts.join('\n\n');
}

// שליפה ישירה מתוך הדפדפן הביתי של המשתמש (דרך נוספת למצוא את המתכון)
async function fetchFromUserBrowser(
  targetUrl: string,
  excludeHints: Set<string> = new Set()
): Promise<{ rawHtml?: string; rawText?: string; sourceHint?: string } | null> {
  let parsed: URL;
  try {
    parsed = new URL(normalizeUrlInput(targetUrl));
  } catch {
    return null;
  }
  const host = parsed.hostname.toLowerCase();
  if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || parsed.username || parsed.password ||
      (parsed.port && parsed.port !== '80' && parsed.port !== '443') ||
      host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal') ||
      /^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) || /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) || host === '::1') {
    return null;
  }
  const fetchCapped = async (url: string, init?: RequestInit): Promise<string> => {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(12000) });
    if (!res.ok) throw new Error('relay HTTP ' + res.status);
    const text = await res.text();
    if (text.length > 1_200_000) throw new Error('relay too large');
    return text;
  };
  const looksLikeRecipeContent = (text: string): boolean =>
    text.length >= 250 &&
    !/Just a moment\.\.\.|Warning: Target URL returned error|enable javascript and cookies/i.test(text) &&
    /(מצרכים|מרכיבים|רכיבים|אופן ההכנה|איך מכינים|ingredients|recipeIngredient|wprm-recipe|tasty-recipes)/i.test(text);

  const origin = parsed.origin;
  const segments = parsed.pathname.split('/').filter(Boolean);
  const rawSlug = segments[segments.length - 1] || '';
  const decodedSlug = rawSlug ? decodeURIComponent(rawSlug) : '';
  const searchWords = decodedSlug.replace(/[-_]+/g, ' ').trim();

  const tasks: Array<Promise<{ rawHtml?: string; rawText?: string; sourceHint?: string }>> = [];

  if (decodedSlug) {
    const wpEndpoints = [
      origin + '/wp-json/wp/v2/recipe?slug=' + encodeURIComponent(decodedSlug),
      origin + '/wp-json/wp/v2/recipes?slug=' + encodeURIComponent(decodedSlug),
      origin + '/wp-json/wp/v2/wprm_recipe?slug=' + encodeURIComponent(decodedSlug),
      origin + '/wp-json/wp/v2/posts?slug=' + encodeURIComponent(decodedSlug),
      origin + '/wp-json/wp/v2/posts?slug=' + rawSlug.toLowerCase(),
      origin + '/wp-json/wp/v2/posts?search=' + encodeURIComponent(searchWords) + '&per_page=3',
      origin + '/wp-json/wp/v2/pages?search=' + encodeURIComponent(searchWords) + '&per_page=3',
    ];

    wpEndpoints.forEach((ep, epIdx) => {
      const hint = 'Direct Browser WP-API ' + (epIdx + 1);
      if (excludeHints.has(hint)) return;
      tasks.push(
        (async () => {
          const data = JSON.parse(await fetchCapped(ep, { headers: { Accept: 'application/json' } }));
          if (!Array.isArray(data) || data.length === 0) throw new Error('WP empty');
          const first = data.find((post) => {
            if (!post?.content?.rendered || post.content.rendered.length <= 100) return false;
            // אימות זהות: לא מקבלים מתכון אחר מתוצאת חיפוש
            let identity = typeof post?.slug === 'string' ? post.slug : '';
            try {
              const segs = new URL(String(post?.link || '')).pathname.split('/').filter(Boolean);
              identity = decodeURIComponent(segs[segs.length - 1] || '') || identity;
            } catch { /* נשארים עם slug */ }
            return !identity || identity === decodedSlug || identity === rawSlug.toLowerCase();
          });
          if (!first) throw new Error('No matching content');
          const titleHtml = first?.title?.rendered ? '<h1>' + first.title.rendered + '</h1>\n' : '';
          return {
            rawHtml: titleHtml + first.content.rendered,
            sourceHint: hint,
          };
        })()
      );
    });
  }


  // כל המסלולים רצים במקביל מההתחלה, כמו לפני סבב 11: הראשון שמחזיר
  // תוכן תקין מנצח, בלי לחכות שמסלול איטי ייכשל קודם.
  const makeBypassTasks = (): Array<Promise<{ rawHtml?: string; rawText?: string; sourceHint?: string }>> => {
    const bypassTasks: Array<Promise<{ rawHtml?: string; rawText?: string; sourceHint?: string }>> = [];
    const addTask = (hint: string, run: () => Promise<{ rawHtml?: string; rawText?: string; sourceHint?: string }>) => {
      if (!excludeHints.has(hint)) bypassTasks.push(run());
    };

    addTask('Web Archive', async () => {
        const avail = JSON.parse(await fetchCapped(
          'https://archive.org/wayback/available?url=' + encodeURIComponent(targetUrl)
        ));
        const snapUrl: string | undefined = avail?.archived_snapshots?.closest?.url;
        if (!snapUrl) throw new Error('No snapshot');
        const rawSnap = snapUrl.replace(/^http:/i, 'https:').replace(/\/web\/(\d+)\//, '/web/$1id_/');
        const html = await fetchCapped(rawSnap);
        if (!html || html.length < 400) throw new Error('Short html');
        return { rawHtml: html, sourceHint: 'Web Archive' };
    });

    addTask('Search Index Cache', async () => {
        const txt = await fetchCapped('https://s.jina.ai/' + encodeURIComponent(targetUrl), {
          headers: { Accept: 'text/plain' },
        });
        if (!looksLikeRecipeContent(txt)) {
          throw new Error('Invalid jina search');
        }
        return { rawText: txt, sourceHint: 'Search Index Cache' };
    });

    addTask('Browser Gateway', async () => {
        const json = JSON.parse(await fetchCapped('https://api.allorigins.win/get?url=' + encodeURIComponent(targetUrl)));
        const html = typeof json?.contents === 'string' ? json.contents : '';
        if (!looksLikeRecipeContent(html)) {
          throw new Error('Blocked HTML');
        }
        return { rawHtml: html, sourceHint: 'Browser Gateway' };
    });

    addTask('Browser Gateway 2', async () => {
        const html = await fetchCapped('https://api.codetabs.com/v1/proxy?quest=' + encodeURIComponent(targetUrl));
        if (!looksLikeRecipeContent(html)) {
          throw new Error('Blocked HTML');
        }
        return { rawHtml: html, sourceHint: 'Browser Gateway 2' };
    });

    addTask('Browser oEmbed', async () => {
      const data = JSON.parse(await fetchCapped(
        origin + '/wp-json/oembed/1.0/embed?url=' + encodeURIComponent(targetUrl),
        { headers: { Accept: 'application/json' } }
      ));
      const html = typeof data?.html === 'string' ? data.html : '';
      if (!looksLikeRecipeContent(html)) throw new Error('No recipe in oEmbed');
      return { rawHtml: html, sourceHint: 'Browser oEmbed' };
    });

    const cleanBase = targetUrl.replace(/\/$/, '');
    const variantUrls = [cleanBase + '/amp/', cleanBase + '?amp=1', cleanBase + '?print=1', cleanBase + '/feed/'];
    variantUrls.forEach((variant, vi) => {
      addTask('Browser Reader Variant ' + (vi + 1), async () => {
        const txt = await fetchCapped('https://r.jina.ai/' + variant, { headers: { Accept: 'text/plain' } });
        if (!looksLikeRecipeContent(txt)) throw new Error('Invalid variant reader text');
        return { rawText: txt, sourceHint: 'Browser Reader Variant ' + (vi + 1) };
      });
      addTask('Browser Gateway Variant ' + (vi + 1), async () => {
        const html = await fetchCapped('https://api.codetabs.com/v1/proxy?quest=' + encodeURIComponent(variant));
        if (!looksLikeRecipeContent(html)) throw new Error('Invalid variant html');
        return { rawHtml: html, sourceHint: 'Browser Gateway Variant ' + (vi + 1) };
      });
    });

    addTask('Browser Gateway Raw', async () => {
      const html = await fetchCapped('https://api.allorigins.win/raw?url=' + encodeURIComponent(targetUrl));
      if (!looksLikeRecipeContent(html)) throw new Error('Invalid raw html');
      return { rawHtml: html, sourceHint: 'Browser Gateway Raw' };
    });

    addTask('Browser Reader', async () => {
      const txt = await fetchCapped('https://r.jina.ai/' + targetUrl, {
        headers: { Accept: 'text/plain' },
      });
      if (!looksLikeRecipeContent(txt)) {
        throw new Error('Invalid reader text');
      }
      return { rawText: txt, sourceHint: 'Browser Reader' };
    });

    return bypassTasks;
  };

  const firstFulfilledRelay = (
    list: Array<Promise<{ rawHtml?: string; rawText?: string; sourceHint?: string }>>
  ): Promise<{ rawHtml?: string; rawText?: string; sourceHint?: string } | null> =>
    new Promise((resolve) => {
      let settled = false;
      let failed = 0;
      if (list.length === 0) {
        resolve(null);
        return;
      }
      list.forEach((p) => {
        p.then((val) => {
          if (!settled) {
            settled = true;
            resolve(val);
          }
        }).catch(() => {
          failed += 1;
          if (!settled && failed === list.length) {
            resolve(null);
          }
        });
      });
    });

  return firstFulfilledRelay([...tasks, ...makeBypassTasks()]);
}

import { DietMode, MeasureSystem, TempUnit, cleanDetectedRecipeTitle, parseAndScaleLine, extractTimersFromStep, getAirFryerHint, splitStepHeadingAndBody, formatStepTemperatures } from '@/lib/recipeEngine';
import { ConversionUnit, convertIngredientLine } from '@/lib/unitConverter';
import { ActiveTimerItem, ActiveTimersPanel } from '@/components/ActiveTimersPanel';
import { FinishedTimerItem, formatReminderLabel, getReminderOptionsForSeconds, getLogicalDefaultReminderMinutes, formatCountdownClock, TimerActionToast, TimerFinishedModal } from '@/lib/timerUiHelpers';
import { SavedRecipeItem, loadSavedRecipes, persistSavedRecipes, DEFAULT_CATEGORIES } from '@/lib/recipeBook';
import { startLiveBookSync, BOOK_REMOTE_UPDATED_EVENT, BOOK_SYNC_STATUS_EVENT, LiveBookSyncStatus } from '@/lib/liveBookSync';
import { SavedGroceryRecipe } from '@/lib/groceryAndPrep';
import { parseRecipeAndNotes, extractRecipeYield } from '@/lib/smartRecipeParser';
import RecipeScreenshotsImporter, { StructuredImageResult } from '@/components/RecipeScreenshotsImporter';
import RecipeBookVault, { countRecipesInBook } from '@/components/RecipeBookVault';
import { GlobalUnitBar, IngredientUnitSelect } from '@/components/UnitConversionControls';
import PrepChecklistCard from '@/components/PrepChecklistCard';
import SmartGroceryDrawer from '@/components/SmartGroceryDrawer';


// ===== עיצוב נייר שמנת (לפי תמונות גילעד): עיטורי SVG בקוד בלבד =====
const PAPER_FRAME =
  'relative overflow-hidden bg-[#fdfaf1] text-[#173d2a] border-2 border-[#14532d] shadow-[inset_0_0_0_5px_#fdfaf1,inset_0_0_0_6.5px_#e8a2b4,inset_0_0_0_11px_#fdfaf1,inset_0_0_0_12.5px_#7fc8bc]';
function PaperCorner({ className = '', style }: { className?: string; style?: React.CSSProperties }) {
  return (
    <svg viewBox="0 0 120 90" aria-hidden="true" className={'pointer-events-none ' + className} style={style} fill="none">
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
function PaperCorners() {
  return (<>
    <PaperCorner className="absolute top-2 right-2 w-10 sm:w-32 opacity-60 sm:opacity-90" />
    <PaperCorner className="absolute top-2 left-2 w-10 sm:w-32 opacity-60 sm:opacity-90" style={{ transform: 'scaleX(-1)' }} />
    <PaperCorner className="absolute bottom-2 right-2 w-10 sm:w-32 opacity-60 sm:opacity-90" style={{ transform: 'scaleY(-1)' }} />
    <PaperCorner className="absolute bottom-2 left-2 w-10 sm:w-32 opacity-60 sm:opacity-90" style={{ transform: 'scale(-1,-1)' }} />
  </>);
}
function LeafMark({ className = 'w-8' }: { className?: string }) {
  return (
    <svg viewBox="0 0 60 34" aria-hidden="true" className={className} fill="none">
      <path d="M4 28 C20 22 38 14 54 4" stroke="#14532d" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M18 22 C24 14 32 11 40 12 C35 19 27 23 18 22Z" stroke="#14532d" strokeWidth="1.5" fill="#eef6ee" />
      <path d="M12 25 C10 17 13 10 19 6 C21 14 18 21 12 25Z" stroke="#14532d" strokeWidth="1.5" fill="#eef6ee" />
      <circle cx="47" cy="8" r="4" fill="#f4a7b9" stroke="#14532d" strokeWidth="1.2" />
    </svg>
  );
}
function LineIcon({ kind, className = 'w-10 h-10' }: { kind: string; className?: string }) {
  const c = { fill: 'none', stroke: '#14532d', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" className={className} {...c}>
      {kind === 'book' && (<><path d="M12 8h24v32H14a2 2 0 0 1-2-2V8Z" /><path d="M12 36a2 2 0 0 1 2-2h22" /><rect x="19" y="15" width="12" height="8" rx="1" /></>)}
      {kind === 'plus' && (<><path d="M24 10v28M10 24h28" /></>)}
      {kind === 'doc' && (<><path d="M14 6h14l8 8v28H14Z" /><path d="M28 6v8h8M19 22h12M19 28h12M19 34h8" /></>)}
      {kind === 'camera' && (<><rect x="7" y="15" width="34" height="24" rx="4" /><path d="M17 15l3-5h8l3 5" /><circle cx="24" cy="27" r="7" /><circle cx="36" cy="20" r="1.4" fill="#14532d" /></>)}
      {kind === 'link' && (<><path d="M20 28a8 8 0 0 0 11 0l6-6a8 8 0 1 0-11-11l-3 3" /><path d="M28 20a8 8 0 0 0-11 0l-6 6a8 8 0 1 0 11 11l3-3" /></>)}
    </svg>
  );
}

export default function Home() {
  const [darkMode, setDarkMode] = useState(false);
  const [cookingMode, setCookingMode] = useState(false);

  // זיהוי אוטומטי של סוג המכשיר (טלפון / טאבלט / מחשב) + כיוון מסך
  const [deviceType, setDeviceType] = useState<DeviceType>('desktop');
  const [isLandscape, setIsLandscape] = useState<boolean>(true);
  const [mobilePane, setMobilePane] = useState<'both' | 'editor' | 'result'>('both');

  // חלון אישור מרכזי לפעולות חשובות
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);

  // הודעה קופצת (Toast Notification) בעת שמירה או מחיקה מספר המתכונים
  const [vaultToast, setVaultToast] = useState<{
    message: string;
    type: 'save' | 'delete';
  } | null>(null);
  const vaultToastTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const triggerVaultToast = (message: string, type: 'save' | 'delete') => {
    setVaultToast({ message, type });
    if (vaultToastTimerRef.current) {
      clearTimeout(vaultToastTimerRef.current);
    }
    vaultToastTimerRef.current = setTimeout(() => {
      setVaultToast(null);
    }, 4500);
  };

  // סרגל ניווט עליון: ספר מתכונים וסנכרון
  const [topPanel, setTopPanel] = useState<'none' | 'vault'>('none');
  const [appScreen, setAppScreen] = useState<'home' | 'new' | 'vault' | 'cook'>('home');
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const extractorSectionRef = React.useRef<HTMLElement | null>(null);
  const urlInputRef = React.useRef<HTMLInputElement | null>(null);
  const pasteTextRef = React.useRef<HTMLTextAreaElement | null>(null);

  // כרטיסיית ייבוא חיצוני נפרדת (URL / תמונה / הדבקת טקסט)
  const [activeExtractor, setActiveExtractor] = useState<'none' | 'url' | 'image' | 'text'>('none');
  const [recipeUrl, setRecipeUrl] = useState('');
  const [isExtractingUrl, setIsExtractingUrl] = useState(false);
  const [isStructuringText, setIsStructuringText] = useState(false);
  const [rawPasteText, setRawPasteText] = useState('');
  const [extractFeedback, setExtractFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // מצב התחלתי ריק לחלוטין + מעקב אחר שמירה למניעת סגירה בשוגג
  const [recipeName, setRecipeName] = useState('');
  const [unifiedRecipeText, setUnifiedRecipeText] = useState('');
  const [lastSavedSignature, setLastSavedSignature] = useState('||');

  // סימון שורות וכלים
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({});
  const [checkedEquipment, setCheckedEquipment] = useState<Record<string, boolean>>({});

  // הגדרות כמויות והמרה
  const [originalServings, setOriginalServings] = useState<number>(4);
  const [targetServings, setTargetServings] = useState<number>(4);
  const [scaleFactor, setScaleFactor] = useState<number>(1);
  const [customScale, setCustomScale] = useState<string>('1');
  const [customScaleError, setCustomScaleError] = useState<string>('');
  const [dietMode, setDietMode] = useState<DietMode>('none');
  const [measureSystem, setMeasureSystem] = useState<MeasureSystem>('metric');
  const [convertToGrams, setConvertToGrams] = useState<boolean>(false);
  const [tempUnit, setTempUnit] = useState<TempUnit>('C');
  const [showAirFryer, setShowAirFryer] = useState<boolean>(false);
  const [isCookSettingsOpen, setIsCookSettingsOpen] = useState<boolean>(false);

  const applyCookScaleMultiplier = (val: number) => {
    if (!Number.isFinite(val) || val < 0.1 || val > 50) return;
    setCustomScaleError('');
    setScaleFactor(val);
    setCustomScale(String(val));
    setTargetServings(Math.max(1, Math.round(originalServings * val)));
  };

  // המרת יחידות גלובלית ולכל שורה
  const [globalUnit, setGlobalUnit] = useState<ConversionUnit>('original');
  const [lineUnits, setLineUnits] = useState<Record<number, ConversionUnit>>({});

  // איפוס התאמות מתכון: מתכון חדש מתחיל תמיד x1 וביחידות מקוריות,
  // בלי שמצב של מתכון קודם (מכפיל/גרמים/המרות) ידלוף אליו.
  const resetRecipeAdjustments = () => {
    setScaleFactor(1);
    setCustomScale('1');
    setCustomScaleError('');
    setConvertToGrams(false);
    setGlobalUnit('original');
    setLineUnits({});
    setCheckedItems({});
    setCheckedEquipment({});
  };
  // "אפס הכל" אמיתי: מכפיל + כל ההמרות וההעדפות בחלונית
  const resetAllAdjustments = () => {
    resetRecipeAdjustments();
    setDietMode('none');
    setMeasureSystem('metric');
    setTempUnit('C');
    setShowAirFryer(false);
    setTargetServings(originalServings);
  };

  // טיימרים
  const [activeTimers, setActiveTimers] = useState<ActiveTimerItem[]>([]);
  const [stepReminderPrefs, setStepReminderPrefs] = useState<Record<string, number>>({});
  const [timerToast, setTimerToast] = useState<string | null>(null);
  const [isOrganizingAi, setIsOrganizingAi] = useState<boolean>(false);
  const [aiOrganizeFeedback, setAiOrganizeFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [timerToastType, setTimerToastType] = useState<'start' | 'pause' | 'stop'>('start');
  const [finishedModalTimers, setFinishedModalTimers] = useState<FinishedTimerItem[]>([]);

  // רשימת קניות והעתקה
  const [isGroceryOpen, setIsGroceryOpen] = useState(false);
  const [copySuccess, setCopySuccess] = useState(false);

  // ספריית מתכונים ושמירה
  const [savedRecipes, setSavedRecipes] = useState<SavedRecipeItem[]>([]);
  const [mainCategory, setMainCategory] = useState('');
  const [customCategory, setCustomCategory] = useState('');
  const [subCategory, setSubCategory] = useState('');
  const [customSubCategory, setCustomSubCategory] = useState('');
  const [isFavoriteSave, setIsFavoriteSave] = useState(false);
  const [saveValidationError, setSaveValidationError] = useState<string | null>(null);
  const [missingSaveFields, setMissingSaveFields] = useState<{
    name?: boolean;
    category?: boolean;
    subCategory?: boolean;
  }>({});

  const [groceryRecipes, setGroceryRecipes] = useState<SavedGroceryRecipe[]>([]);

  // מידע ייבוא (מנות/זמן/מקור) שמוצג כתגיות ולא רק בהערות
  const [importMeta, setImportMeta] = useState<{ timeText?: string; sourceUrl?: string; servingsKnown?: boolean }>({});
  // מונה הספר במסך הבית: לא מציגים מספר עד שהטעינה והסנכרון הראשון התייצבו (בלי הבהוב 0→1→2)
  const [bookCountReady, setBookCountReady] = useState(false);
  const draftLoadedRef = React.useRef(false);

  // 1. זיהוי אוטומטי של סוג המכשיר (טלפון / טאבלט / מחשב) והתאמת הפריסה
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const detectDevice = () => {
      const width = window.innerWidth;
      const height = window.innerHeight;
      const hasTouch =
        (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0) ||
        window.matchMedia('(pointer: coarse)').matches;
      const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
      const isIpadOrTabletUa = /iPad|Tablet|PlayBook|Silk/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua));

      let detected: DeviceType = 'desktop';
      if (width < 640) {
        detected = 'mobile';
      } else if (width <= 1080 && (hasTouch || isIpadOrTabletUa)) {
        detected = 'tablet';
      } else if (width < 1024) {
        detected = 'tablet';
      } else {
        detected = 'desktop';
      }

      setDeviceType(detected);
      setIsLandscape(width >= height);
    };

    detectDevice();
    window.addEventListener('resize', detectDevice);
    window.addEventListener('orientationchange', detectDevice);
    return () => {
      window.removeEventListener('resize', detectDevice);
      window.removeEventListener('orientationchange', detectDevice);
    };
  }, []);

  // 2. חישוב האם יש מתכון שלא נשמר או טיימר פעיל + התראת דפדפן לפני סגירת הטאב
  const currentSignature = recipeName.trim() + '||' + unifiedRecipeText.trim();
  const hasUnsavedRecipe = unifiedRecipeText.trim().length > 0 && currentSignature !== lastSavedSignature;
  const hasRunningTimer = activeTimers.some((t) => t.isRunning && t.remainingSeconds > 0);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!hasUnsavedRecipe && !hasRunningTimer) return;

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
      return '';
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [hasUnsavedRecipe, hasRunningTimer]);

    // ניטור בזמן אמת של חיבור לאינטרנט וסטטוס סנכרון
  useEffect(() => {
    if (typeof window === 'undefined') return;
    setIsOnline(navigator.onLine);
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // מצב כהה נשמר ברענון
  const darkModeLoadedRef = React.useRef(false);
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('smart_recipe_dark_mode');
      if (saved === '1') setDarkMode(true);
      else if (saved === '0') setDarkMode(false);
    } catch { /* התעלם */ }
    darkModeLoadedRef.current = true;
  }, []);

  // סנכרון מחלקת dark על אלמנט ה-HTML + שמירה
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', darkMode);
    }
    if (darkModeLoadedRef.current) {
      try { window.localStorage.setItem('smart_recipe_dark_mode', darkMode ? '1' : '0'); } catch { /* התעלם */ }
    }
  }, [darkMode]);

  const [bookSyncStatus, setBookSyncStatus] = useState<LiveBookSyncStatus>('live');

  useEffect(() => {
    setSavedRecipes(loadSavedRecipes());
    if (typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem(GROCERY_STORAGE_KEY);
        if (raw) setGroceryRecipes(JSON.parse(raw));
      } catch {
        // התעלם
      }
    }

    const handleRemoteBookUpdated = (e: Event) => {
      const detail = (e as CustomEvent<{ recipes?: SavedRecipeItem[] }>).detail;
      if (Array.isArray(detail?.recipes)) {
        setSavedRecipes(detail.recipes);
      } else {
        setSavedRecipes(loadSavedRecipes());
      }
      // הסנכרון הראשון הגיע — אפשר להציג את המונה
      setBookCountReady(true);
    };

    const handleBookSyncStatus = (e: Event) => {
      const detail = (e as CustomEvent<{ status?: LiveBookSyncStatus }>).detail;
      if (detail?.status) {
        setBookSyncStatus(detail.status);
      }
    };

    window.addEventListener(BOOK_REMOTE_UPDATED_EVENT, handleRemoteBookUpdated);
    window.addEventListener(BOOK_SYNC_STATUS_EVENT, handleBookSyncStatus);
    const stopLiveBookSync = startLiveBookSync();
    // מונה הספר: הטעינה המקומית היא המקור המיידי ברענון; בדיקה חוזרת אחת קצרה
    // למרוץ סנכרון, ואז מציגים מונה אחד יציב בלי הבהוב ובלי קפיצה מאוחרת.
    const reloadTimers = [
      setTimeout(() => {
        const fresh = loadSavedRecipes();
        setSavedRecipes((prev) => (fresh.length !== prev.length ? fresh : prev));
        setBookCountReady(true);
      }, 350),
    ];
    const bookReadyTimer = setTimeout(() => setBookCountReady(true), 900);

    return () => {
      reloadTimers.forEach(clearTimeout);
      clearTimeout(bookReadyTimer);
      window.removeEventListener(BOOK_REMOTE_UPDATED_EVENT, handleRemoteBookUpdated);
      window.removeEventListener(BOOK_SYNC_STATUS_EVENT, handleBookSyncStatus);
      stopLiveBookSync();
    };
  }, []);

  const persistGroceryRecipes = (items: SavedGroceryRecipe[]) => {
    setGroceryRecipes(items);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(GROCERY_STORAGE_KEY, JSON.stringify(items));
      } catch {
        // התעלם
      }
    }
  };

  // טיוטת עורך: שחזור בטעינה (רענון לא מאבד מתכון לא שמור)
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem('smart_recipe_editor_draft_v1');
      if (raw) {
        const draft = JSON.parse(raw) as {
          recipeName?: string;
          unifiedRecipeText?: string;
          originalServings?: number;
          targetServings?: number;
          scaleFactor?: number;
          customScale?: string;
          servingsKnown?: boolean;
        };
        if (draft && (draft.unifiedRecipeText?.trim() || draft.recipeName?.trim())) {
          setRecipeName(draft.recipeName || '');
          setUnifiedRecipeText(draft.unifiedRecipeText || '');
          if (draft.originalServings && draft.originalServings > 0) setOriginalServings(draft.originalServings);
          if (draft.targetServings && draft.targetServings > 0) setTargetServings(draft.targetServings);
          if (draft.scaleFactor && draft.scaleFactor >= 0.1 && draft.scaleFactor <= 50) {
            setScaleFactor(draft.scaleFactor);
            setCustomScale(draft.customScale || String(draft.scaleFactor));
          }
          if (draft.servingsKnown) setImportMeta((prev) => ({ ...prev, servingsKnown: true }));
        }
      }
    } catch { /* התעלם */ }
    draftLoadedRef.current = true;
  }, []);

  // טיוטת עורך: שמירה עם debounce; נמחקת כשהמתכון נשמר לספר או נוקה.
  // לא שומרים לספר אוטומטית ולא דורסים מתכון שמור.
  useEffect(() => {
    if (!draftLoadedRef.current) return;
    const timer = setTimeout(() => {
      try {
        const isSavedVersion =
          unifiedRecipeText.trim().length > 0 && currentSignature === lastSavedSignature;
        if (!unifiedRecipeText.trim() && !recipeName.trim()) {
          window.localStorage.removeItem('smart_recipe_editor_draft_v1');
        } else if (isSavedVersion) {
          window.localStorage.removeItem('smart_recipe_editor_draft_v1');
        } else {
          window.localStorage.setItem(
            'smart_recipe_editor_draft_v1',
            JSON.stringify({
              recipeName,
              unifiedRecipeText,
              originalServings,
              targetServings,
              scaleFactor,
              customScale,
              servingsKnown: !!importMeta.servingsKnown,
              savedAt: Date.now(),
            })
          );
        }
      } catch { /* התעלם */ }
    }, 600);
    return () => clearTimeout(timer);
  }, [recipeName, unifiedRecipeText, originalServings, targetServings, scaleFactor, customScale, currentSignature, lastSavedSignature, importMeta.servingsKnown]);

  const clearEditorDraft = () => {
    try { window.localStorage.removeItem('smart_recipe_editor_draft_v1'); } catch { /* התעלם */ }
  };

  const askConfirm = (opts: ConfirmDialogState) => {
    setConfirmDialog(opts);
  };

  // פיענוח חכם בזמן אמת מתוך הטקסט המאוחד
  const liveParsed = useMemo(() => {
    if (!unifiedRecipeText.trim()) {
      return { title: '', ingredients: [], equipment: [], steps: [], notes: [] };
    }
    return parseRecipeAndNotes(unifiedRecipeText);
  }, [unifiedRecipeText]);

  // נעילת מסך פעילה במצב בישול
  useEffect(() => {
    let wakeLock: { release: () => Promise<void> } | null = null;

    const requestWakeLock = async () => {
      if (cookingMode && typeof navigator !== 'undefined' && 'wakeLock' in navigator) {
        try {
          const nav = navigator as Navigator & {
            wakeLock: { request: (type: string) => Promise<{ release: () => Promise<void> }> };
          };
          wakeLock = await nav.wakeLock.request('screen');
        } catch {
          // הדפדפן חסם
        }
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && cookingMode) {
        requestWakeLock();
      }
    };

    requestWakeLock();
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      if (wakeLock) {
        wakeLock.release().catch(() => {});
      }
    };
  }, [cookingMode]);

  // מנוע צפצוף לטיימרים
  const playBeep = (triple = false) => {
    if (typeof window === 'undefined') return;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const count = triple ? 3 : 1;
      for (let i = 0; i < count; i++) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = triple ? 880 : 660;
        gain.gain.value = 0.25;
        osc.connect(gain);
        gain.connect(ctx.destination);
        const start = ctx.currentTime + i * 0.28;
        osc.start(start);
        osc.stop(start + 0.18);
      }
    } catch {
      // התעלם אם אודיו חסום
    }
  };

  const triggerTimerToast = (msg: string, type: 'start' | 'pause' | 'stop' = 'start') => {
    setTimerToastType(type);
    setTimerToast(msg);
  };

  // סגירה אוטומטית של הודעת הטיימר הקופצת לאחר 5 שניות
  useEffect(() => {
    if (!timerToast) return;
    const autoClose = setTimeout(() => {
      setTimerToast(null);
    }, 5000);
    return () => clearTimeout(autoClose);
  }, [timerToast]);

  // ספירה לאחור של טיימרים + תזכורת נפרדת לכל טיימר
  useEffect(() => {
    if (activeTimers.length === 0) return;

    const interval = setInterval(() => {
      setActiveTimers((prev) =>
        prev.map((t) => {
          if (!t.isRunning || t.remainingSeconds <= 0) return t;
          const nextRemaining = t.remainingSeconds - 1;
          const reminderSec = t.reminderMinutes * 60;

          let earlyTriggered = t.earlyAlertTriggered;
          let finishedTriggered = t.finishedAlertTriggered;

          const originPrefix = t.stepNumber > 0 ? 'שלב ' + t.stepNumber : 'טיימר אישי';

          if (reminderSec > 0 && nextRemaining === reminderSec && !earlyTriggered) {
            earlyTriggered = true;
            playBeep(false);
            triggerTimerToast(
              '🔔 תזכורת (' +
                originPrefix +
                '): נותרו עוד ' +
                formatReminderLabel(t.reminderMinutes) +
                ' לטיימר "' +
                t.label +
                '"!',
              'pause'
            );
          }

          if (nextRemaining === 0 && !finishedTriggered) {
            finishedTriggered = true;
            playBeep(true);
            setFinishedModalTimers((prevFinished) =>
              prevFinished.some((item) => item.id === t.id)
                ? prevFinished
                : [...prevFinished, { id: t.id, name: t.label }]
            );
          }

          return {
            ...t,
            remainingSeconds: nextRemaining,
            isRunning: nextRemaining > 0,
            earlyAlertTriggered: earlyTriggered,
            finishedAlertTriggered: finishedTriggered,
          };
        })
      );
    }, 1000);

    return () => clearInterval(interval);
  }, [activeTimers.length]);

  const applyExtractedDataNow = (
    ingredients: string[],
    steps: string[],
    label: string,
    notes: string[] = [],
    equipment: string[] = [],
    detectedTitle: string = '',
    detectedServings?: number,
    meta?: { timeText?: string; sourceUrl?: string }
  ) => {
    const isOrganize = label === 'ארגון AI' || label === 'סודר עם AI';
    // כלים מתאפסים למתכון החדש בלבד (בלי מיזוג עם הקודם);
    // בארגון של אותו מתכון, אם ה-AI לא החזיר כלים — שומרים את המפורשים הנוכחיים
    const cleanEquipment =
      dedupeEquipment(equipment).length > 0
        ? dedupeEquipment(equipment)
        : isOrganize
        ? explicitEquipmentFromText(unifiedRecipeText)
        : [];
    const unified = buildUnifiedRecipeString({
      ingredients,
      equipment: cleanEquipment,
      steps,
      notes,
    });
    if (unified.trim()) {
      setUnifiedRecipeText(unified);
    }

    if (isOrganize) {
      setCheckedEquipment({});
      setCheckedItems({});
    } else {
      // ייבוא/מתכון חדש תמיד נפתח ב-x1 וביחידות מקוריות (גם גרמים מתאפס)
      resetRecipeAdjustments();
    }
    // מנות: מהייבוא, או מהטקסט עצמו ("4 מנות" בהדבקה לא נעלם)
    const servingsFromText =
      detectedServings && Number.isFinite(detectedServings) && detectedServings > 0
        ? detectedServings
        : parseServingsFromText(
            [detectedTitle, ...ingredients, ...steps, ...notes].join('\n')
          );
    if (servingsFromText) {
      const serv = Math.min(1000, Math.round(servingsFromText));
      setOriginalServings(serv);
      setTargetServings(serv);
    } else if (!isOrganize) {
      setTargetServings(originalServings);
    }
    // מטא מתאפס למתכון החדש (זמן/מקור מהקודם לא נשארים)
    setImportMeta({
      timeText: meta?.timeText || undefined,
      sourceUrl: meta?.sourceUrl || undefined,
      servingsKnown: !!servingsFromText || (isOrganize ? importMeta.servingsKnown : false),
    });

    const cleanTitle = cleanDetectedRecipeTitle(detectedTitle || '');
    const firstIng = ingredients.find((i) => !i.startsWith('###')) || '';
    if (cleanTitle && cleanTitle !== firstIng &&
        !/^(?:-?\d|חצי|רבע|half)\b/i.test(cleanTitle) &&
        !/^(?:\d+(?:[.,]\d+)?\s*)?(?:גרם|כוסות?|כפות?|כפיות?|g|kg|ml|cups?|tbsp|tsp)\s+/i.test(cleanTitle)) {
      setRecipeName(cleanTitle);
    } else if (!isOrganize) {
      // מתכון חדש בלי כותרת מזוהה: לא משאירים שם של מתכון קודם
      setRecipeName('');
    }

    // בטלפון עבור אוטומטית לתצוגת המתכון המוכן לאחר חילוץ מוצלח
    if (deviceType === 'mobile') {
      setMobilePane('result');
    }

    const reparsed = parseRecipeAndNotes(unified);
    const ingCount = reparsed.ingredients.filter((i) => !i.startsWith('###')).length;
    const stepCount = reparsed.steps.filter((st) => !st.startsWith('###')).length;
    const equipCount = cleanEquipment.length > 0 ? cleanEquipment.length : reparsed.equipment.length;
    setExtractFeedback({
      type: 'success',
      message:
        (cleanTitle ? 'חולץ בהצלחה "' + cleanTitle + '": ' : 'חולצו בהצלחה ') +
        countLabel(ingCount, 'מצרך אחד', 'מצרכים') +
        (equipCount > 0 ? ', ' + countLabel(equipCount, 'כלי אחד', 'כלים') : '') +
        ' ו' +
        countLabel(stepCount, 'שלב הכנה אחד', 'שלבי הכנה') +
        ' (' +
        label +
        ').',
    });
  };

  const applyExtractedData = (
    ingredients: string[],
    steps: string[],
    label: string,
    notes: string[] = [],
    equipment: string[] = [],
    detectedTitle: string = '',
    detectedServings?: number,
    meta?: { timeText?: string; sourceUrl?: string }
  ) => {
    const isOrganize = label === 'ארגון AI' || label === 'סודר עם AI';
    if (unifiedRecipeText.trim().length > 15 && !isOrganize) {
      askConfirm({
        title: 'החלפת מתכון קיים בעורך',
        message: 'קיים כרגע מתכון בעורך. האם להחליף אותו במתכון החדש שחולץ (' + label + ')?',
        confirmLabel: 'כן, החלף מתכון',
        onConfirm: () => applyExtractedDataNow(ingredients, steps, label, notes, equipment, detectedTitle, detectedServings, meta),
      });
    } else {
      applyExtractedDataNow(ingredients, steps, label, notes, equipment, detectedTitle, detectedServings, meta);
    }
  };

        // 1. חילוץ חכם מקישור (URL) במרוץ מקבילי בין השרת לדפדפן הביתי
  const handleExtractUrl = async () => {
    const cleanUrl = normalizeUrlInput(recipeUrl); if (cleanUrl !== recipeUrl) setRecipeUrl(cleanUrl);
    if (!cleanUrl) {
      setExtractFeedback({ type: 'error', message: 'נא להזין כתובת URL תקינה של מתכון.' });
      return;
    }
    setIsExtractingUrl(true);
    setExtractFeedback(null);

    const serverFetchPromise = (async () => {
      const res = await fetch('/api/extract-recipe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: cleanUrl }),
      });
      const data = await res.json();
      if (!res.ok) { const e = new Error(data?.error || 'Server extraction failed') as Error & { kind?: string }; e.kind = typeof data?.kind === 'string' ? data.kind : undefined; throw e; }
      return data;
    })();

    const clientRelayPromise = (async () => {
      // עד 3 מסלולים שונים מהדפדפן: אם תוכן ממסלול אחד לא נמצא בו מתכון,
      // מנסים מיד את המסלול הבא במקום לוותר.
      const triedHints = new Set<string>();
      let lastError: Error & { kind?: string } = new Error('Client relay failed');
      for (let attempt = 0; attempt < 3; attempt++) {
        const relay = await fetchFromUserBrowser(cleanUrl, triedHints);
        if (!relay || (!relay.rawHtml && !relay.rawText)) break;
        if (relay.sourceHint) triedHints.add(relay.sourceHint);
        const res = await fetch('/api/extract-recipe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: cleanUrl,
            rawHtml: relay.rawHtml,
            rawText: relay.rawText,
            sourceHint: relay.sourceHint,
          }),
        });
        const data = await res.json();
        if (res.ok) return data;
        const e = new Error(data?.error || 'Client relay parse failed') as Error & { kind?: string };
        e.kind = typeof data?.kind === 'string' ? data.kind : undefined;
        lastError = e;
        if (e.kind !== 'relay_parse') break;
      }
      throw lastError;
    })();

    try {
      const data = await new Promise<Record<string, unknown>>((resolve, reject) => {
        let settled = false;
        let failures = 0;
        const errors: unknown[] = [];

        [serverFetchPromise, clientRelayPromise].forEach((p) => {
          p.then((val) => {
            if (!settled) {
              settled = true;
              resolve(val);
            }
          }).catch((err) => {
            errors.push(err);
            failures += 1;
            if (!settled && failures === 2) {
              const preferred = errors.find((e) => {
                const kind = (e as { kind?: string })?.kind;
                const msg = e instanceof Error ? e.message : '';
                return kind === 'not_found' || /לא נמצא מתכון/.test(msg);
              }) || errors.find((e) => e instanceof Error && /[\u0590-\u05FF]/.test(e.message) && !/failed/i.test(e.message)) || errors[errors.length - 1];
              reject(preferred);
            }
          });
        });
      });

      const titleStr = typeof data.title === 'string' ? data.title : '';
      const ingsArr = Array.isArray(data.ingredients) ? (data.ingredients as string[]) : [];
      const stepsArr = Array.isArray(data.steps) ? (data.steps as string[]) : [];
      const notesArr = Array.isArray(data.notes) ? (data.notes as string[]) : [];
      const equipArr = Array.isArray(data.equipment) ? (data.equipment as string[]) : [];
      const methodStr = typeof data.sourceMethod === 'string' ? data.sourceMethod : '';

      const yieldMatch = /^תבנית(?:\s|$)/.test(String(data.yieldText || '').trim())
        ? null
        : String(data.yieldText || '').match(/(\d+(?:[.,]\d+)?)/);
      const detectedServings = yieldMatch ? Number(yieldMatch[1].replace(',', '.')) : undefined;
      const extraNotes: string[] = [];
      if (typeof data.totalTimeText === 'string' && data.totalTimeText) extraNotes.push('זמן כולל: ' + data.totalTimeText);
      else {
        if (typeof data.prepTimeText === 'string' && data.prepTimeText) extraNotes.push('זמן הכנה: ' + data.prepTimeText);
        if (typeof data.cookTimeText === 'string' && data.cookTimeText) extraNotes.push('זמן בישול/אפייה: ' + data.cookTimeText);
      }
      if (typeof data.sourceUrl === 'string' && data.sourceUrl) extraNotes.push('מקור: ' + data.sourceUrl);
      const smartFallback = parseRecipeAndNotes(
        (titleStr ? titleStr + '\n' : '') + ingsArr.join('\n') + '\n' + stepsArr.join('\n')
      );
      const methodBadge = methodStr ? ' • ' + methodStr : '';
      const timeText =
        (typeof data.totalTimeText === 'string' && data.totalTimeText) ||
        [data.prepTimeText, data.cookTimeText]
          .filter((v): v is string => typeof v === 'string' && !!v)
          .join(' + ') ||
        undefined;
      applyExtractedData(
        ingsArr.length ? ingsArr : smartFallback.ingredients,
        stepsArr.length ? stepsArr : smartFallback.steps,
        'מקישור' + methodBadge,
        [...(notesArr.length ? notesArr : smartFallback.notes), ...extraNotes.filter((n) => !(notesArr.length ? notesArr : smartFallback.notes).includes(n))],
        equipArr.length ? equipArr : smartFallback.equipment,
        titleStr || smartFallback.title,
        detectedServings ?? parseServingsFromText(String(data.yieldText || '')),
        {
          timeText: timeText || undefined,
          sourceUrl: typeof data.sourceUrl === 'string' && data.sourceUrl ? data.sourceUrl : cleanUrl,
        }
      );
    } catch (err: unknown) {
      const errMsg =
        err instanceof Error && err.message && !/failed/i.test(err.message)
          ? err.message
          : 'לא הצלחנו לייבא מהקישור. ניתן להעתיק את המתכון מהדף ולהדביק בלשונית "הדבק טקסט / בלוג".';
      setExtractFeedback({ type: 'error', message: errMsg });
    } finally {
      setIsExtractingUrl(false);
    }
  };

  // 2. חילוץ מתמונה / צילומי מסך (OCR)
  const handleExtractedFromScreenshotsStructured = (result: StructuredImageResult) => {
    const combinedRaw = [
      ...result.ingredients,
      ...(result.equipment || []),
      ...result.steps,
      ...result.notes,
    ].join('\n');
    const localTitle = parseRecipeAndNotes(combinedRaw).title;
    applyExtractedData(
      result.ingredients,
      result.steps,
      countLabel(result.imageCount, 'תמונה אחת', 'תמונות'),
      result.notes,
      result.equipment || [],
      result.title || localTitle,
      parseServingsFromText(combinedRaw)
    );
  };

  const handleExtractedFromScreenshotsText = (combinedText: string, imageCount: number) => {
    const parsed = parseRecipeAndNotes(combinedText);
    applyExtractedData(
      parsed.ingredients,
      parsed.steps,
      countLabel(imageCount, 'תמונה אחת', 'תמונות'),
      parsed.notes,
      parsed.equipment,
      parsed.title,
      parseServingsFromText(combinedText)
    );
  };

  // 3. חילוץ מטקסט חופשי / בלוג
  const handleExtractFromFreeText = async (sourceText: string, sourceLabel: string) => {
    if (!sourceText.trim()) {
      setExtractFeedback({ type: 'error', message: 'הזן טקסט מתכון לפני הלחיצה על החילוץ.' });
      return;
    }
    setIsStructuringText(true);
    setExtractFeedback(null);

    const localParsed = parseRecipeAndNotes(sourceText);

    try {
      const res = await fetch('/api/structure-recipe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: sourceText }),
      });
      if (res.ok) {
        const data = await res.json();
        applyExtractedData(
          data.ingredients?.length ? data.ingredients : localParsed.ingredients,
          data.steps?.length ? data.steps : localParsed.steps,
          sourceLabel,
          data.notes?.length ? data.notes : localParsed.notes,
          data.equipment?.length ? data.equipment : localParsed.equipment,
          data.title || localParsed.title,
          parseServingsFromText(sourceText) ?? parseServingsFromText(localParsed.yieldText || '')
        );
      } else {
        applyExtractedData(
          localParsed.ingredients,
          localParsed.steps,
          sourceLabel,
          localParsed.notes,
          localParsed.equipment,
          localParsed.title,
          parseServingsFromText(sourceText) ?? parseServingsFromText(localParsed.yieldText || '')
        );
      }
    } catch {
      applyExtractedData(
        localParsed.ingredients,
        localParsed.steps,
        sourceLabel,
        localParsed.notes,
        localParsed.equipment,
        localParsed.title,
        parseServingsFromText(sourceText) ?? parseServingsFromText(localParsed.yieldText || '')
      );
    } finally {
      setIsStructuringText(false);
    }
  };

  // עיבוד מצרכים מותאמים + המרת יחידות
  const parsedIngredients = useMemo(() => {
    return liveParsed.ingredients.map((line, idx) => {
      if (line.trim().startsWith('### ')) {
        const headingTitle = line.trim().replace(/^###\s+/, '').trim();
        return {
          originalLine: line,
          amount: null,
          unit: null,
          ingredientName: headingTitle,
          scaledAmount: null,
          gramsEquivalent: null,
          substitutionNote: null,
          isOptional: false,
          displayText: headingTitle,
          effectiveUnit: 'original' as ConversionUnit,
          finalDisplayText: headingTitle,
          showCountUnit: false,
          isGroupHeading: true,
        };
      }
      const scaled = parseAndScaleLine(line, scaleFactor, dietMode, convertToGrams, measureSystem);
      const targetUnit: ConversionUnit = lineUnits[idx] || globalUnit;
      let finalDisplay = scaled.displayText;
      let unitConverted = false;

      if (targetUnit !== 'original') {
        const convRes = convertIngredientLine(scaled.displayText, targetUnit) as unknown;
        if (typeof convRes === 'string') {
          finalDisplay = convRes;
          unitConverted = convRes !== scaled.displayText;
        } else if (convRes && typeof convRes === 'object') {
          const obj = convRes as Record<string, unknown>;
          const candidate = obj.convertedText || obj.text || obj.convertedText || obj.converted || obj.displayText;
          if (typeof candidate === 'string' && candidate.trim()) {
            finalDisplay = candidate;
          }
          unitConverted = obj.isConverted === true;
        }
      }

      return {
        ...scaled,
        effectiveUnit: targetUnit,
        // בורר מציג יחידה בפועל: ספירה שלא הומרה = "יחידות", לא "גרם"
        showCountUnit: targetUnit !== 'original' && !unitConverted && scaled.scaledAmount !== null && !/^(?:כוסות?|כפות?|כפיות?|גרם|גרמים|קילו|ק"ג|מ"ל|מל|ליטר|cups?|tbsp|tablespoons?|tsp|teaspoons?|grams?|g|kg|ml|liters?|l|oz|ounces?|lbs?|pounds?)$/i.test(scaled.unit || ''),
        finalDisplayText: finalDisplay,
        isGroupHeading: false,
      };
    });
  }, [liveParsed.ingredients, scaleFactor, dietMode, convertToGrams, measureSystem, globalUnit, lineUnits]);

  // כלים: אם בעורך יש מקטע "כלים:" מפורש — רק הוא מוצג (בלי מיזוג הסקות
  // מהמנתח שיכולות להוסיף כלים בשפה אחרת / תבנית שלא הופיעה במתכון)
  const explicitEquipment = useMemo(
    () => explicitEquipmentFromText(unifiedRecipeText),
    [unifiedRecipeText]
  );
  const equipmentList = explicitEquipment.length > 0 ? explicitEquipment : dedupeEquipment(liveParsed.equipment);

  // הערות מטא (מנות/זמן/מקור) מוצגות כתגיות מעודכנות, לא כהערות מיושנות
  const metaFromNotes = useMemo(() => {
    let timeText = importMeta.timeText || '';
    let sourceUrl = importMeta.sourceUrl || '';
    for (const n of liveParsed.notes) {
      const t = n.trim();
      const timeMatch = t.match(/^(?:זמן כולל|זמן הכנה|זמן בישול\/אפייה|זמן בישול|זמן אפייה|total time|prep time|cook time)\s*:\s*(.+)$/i);
      if (timeMatch && !timeText) timeText = timeMatch[1].trim();
      const srcMatch = t.match(/^(?:מקור|source)\s*:\s*(https?:\/\/\S+(?:\s+(?=%[0-9A-Fa-f]{2})\S+)*)/i);
      if (srcMatch && !sourceUrl) sourceUrl = cleanUrlToken(srcMatch[1]);
    }
    return { timeText, sourceUrl };
  }, [liveParsed.notes, importMeta.timeText, importMeta.sourceUrl]);

  const notesList = liveParsed.notes.filter((n) => {
    const t = n.trim();
    // "מנות: X" מיושנת אחרי הכפלה — המנות מוצגות בתגית מעודכנת
    if (/^(?:מנות|מספר מנות|servings?|yield)\s*[:\-–]?\s*\d/i.test(t)) return false;
    if (metaFromNotes.timeText && /^(?:זמן כולל|זמן הכנה|זמן בישול\/אפייה|זמן בישול|זמן אפייה|total time|prep time|cook time)\s*:/i.test(t)) return false;
    if (metaFromNotes.sourceUrl && /^(?:מקור|source)\s*:\s*https?:\/\//i.test(t)) return false;
    return true;
  });
  const detectedYieldText = useMemo(() => {
    const rawYield0 = liveParsed.yieldText || extractRecipeYield(unifiedRecipeText);
    const rawYield = /^תבנית(?:\s|$)/.test(rawYield0.trim()) ? '' : rawYield0;
    if (!rawYield) return '';
    if (Math.abs(scaleFactor - 1) < 0.001) return rawYield;
    return rawYield.replace(/\d+(?:\.\d+)?/g, (numStr) => {
      const n = parseFloat(numStr);
      if (!Number.isFinite(n)) return numStr;
      const scaled = Math.round(n * scaleFactor * 10) / 10;
      return Number.isInteger(scaled) ? String(scaled) : String(scaled);
    });
  }, [liveParsed.yieldText, unifiedRecipeText, scaleFactor]);

  // מנות שכתובות בעורך עצמו ("4 מנות") — לתגית, גם בלי ייבוא
  const editorServings = useMemo(
    () => parseServingsFromText(unifiedRecipeText),
    [unifiedRecipeText]
  );

  // עיבוד שלבי הכנה כולל כותרות משנה (### ...) וטיימרים
  const processedSteps = useMemo(() => {
    const items: Array<
      | { kind: 'heading'; id: string; title: string }
      | {
          kind: 'step';
          id: string;
          stepNumber: number;
          text: string;
          timers: ReturnType<typeof extractTimersFromStep>;
          airFryer: ReturnType<typeof getAirFryerHint>;
        }
    > = [];

    let stepCounter = 0;

    liveParsed.steps.forEach((rawLine, idx) => {
      const split = splitStepHeadingAndBody(rawLine);
      if (split.heading) {
        items.push({
          kind: 'heading',
          id: 'heading-' + idx,
          title: split.heading,
        });
      }
      if (split.body) {
        stepCounter += 1;
        const formattedText = formatStepTemperatures(split.body, tempUnit);
        const timers = extractTimersFromStep(formattedText, stepCounter);
        const airFryer = showAirFryer ? getAirFryerHint(formattedText, timers) : null;
        items.push({
          kind: 'step',
          id: 'step-' + idx,
          stepNumber: stepCounter,
          text: formattedText,
          timers,
          airFryer,
        });
      }
    });

    return items;
  }, [liveParsed.steps, tempUnit, showAirFryer]);

  // הפעלת טיימר משלב מתכון
  const handleStartTimer = (timerId: string, label: string, seconds: number, stepNumber: number) => {
    const validOptions = getReminderOptionsForSeconds(seconds);
    const defaultRem = getLogicalDefaultReminderMinutes(seconds);
    const rawPref = stepReminderPrefs[timerId] ?? defaultRem;
    const reminderMin = validOptions.some((o) => o.value === rawPref) ? rawPref : 0;

    setActiveTimers((prev) => {
      const exists = prev.find((t) => t.id === timerId);
      if (exists) {
        return prev.map((t) =>
          t.id === timerId
            ? {
                ...t,
                remainingSeconds: seconds,
                totalSeconds: seconds,
                isRunning: true,
                reminderMinutes: reminderMin,
                earlyAlertTriggered: false,
                finishedAlertTriggered: false,
              }
            : t
        );
      }
      return [
        ...prev,
        {
          id: timerId,
          label,
          stepNumber,
          totalSeconds: seconds,
          remainingSeconds: seconds,
          isRunning: true,
          reminderMinutes: reminderMin,
          earlyAlertTriggered: false,
          finishedAlertTriggered: false,
        },
      ];
    });

    triggerTimerToast('הטיימר "' + label + '" הופעל', 'start');
  };

  // הוספת טיימר מותאם אישית של המשתמש
  const handleAddCustomTimer = (label: string, totalSeconds: number, reminderMinutes: number) => {
    const newId = 'custom-timer-' + Date.now();
    setActiveTimers((prev) => [
      {
        id: newId,
        label,
        stepNumber: 0,
        totalSeconds,
        remainingSeconds: totalSeconds,
        isRunning: true,
        reminderMinutes,
        earlyAlertTriggered: false,
        finishedAlertTriggered: false,
      },
      ...prev,
    ]);

    triggerTimerToast('הטיימר "' + label + '" הופעל', 'start');
  };

  const handleToggleTimerById = (id: string) => {
    const target = activeTimers.find((t) => t.id === id);
    if (!target) return;
    if (target.remainingSeconds === 0) {
      handleRemoveTimerById(id);
      return;
    }
    const willRun = !target.isRunning;
    setActiveTimers((prev) =>
      prev.map((t) => (t.id === id ? { ...t, isRunning: willRun } : t))
    );
    triggerTimerToast(
      'הטיימר "' + target.label + '" ' + (willRun ? 'הופעל' : 'הושהה'),
      willRun ? 'start' : 'pause'
    );
  };

  const handleResetTimerById = (id: string) => {
    const target = activeTimers.find((t) => t.id === id);
    setActiveTimers((prev) =>
      prev.map((t) =>
        t.id === id
          ? {
              ...t,
              remainingSeconds: t.totalSeconds,
              isRunning: false,
              earlyAlertTriggered: false,
              finishedAlertTriggered: false,
            }
          : t
      )
    );
    setFinishedModalTimers((prev) => prev.filter((item) => item.id !== id));
    if (target) {
      triggerTimerToast('הטיימר "' + target.label + '" אופס', 'pause');
    }
  };

  const handleRemoveTimerById = (id: string) => {
    const target = activeTimers.find((t) => t.id === id);
    setActiveTimers((prev) => prev.filter((t) => t.id !== id));
    setFinishedModalTimers((prev) => prev.filter((item) => item.id !== id));
    if (target) {
      triggerTimerToast('הטיימר "' + target.label + '" נסגר', 'stop');
    }
  };

  const handleConfirmFinishedTimer = (id: string) => {
    setFinishedModalTimers((prev) => prev.filter((item) => item.id !== id));
    setActiveTimers((prev) => prev.filter((t) => t.id !== id));
  };

  // סידור וארגון ידני של המתכון בעזרת AI (לפי לחיצת משתמש בלבד)
  const handleOrganizeWithAi = async () => {
    const cleanText = unifiedRecipeText.trim();
    if (!cleanText || cleanText.length < 15) {
      setAiOrganizeFeedback({
        type: 'error',
        message: 'נא להזין או להדביק מתכון לפני הסידור.',
      });
      return;
    }

    setIsOrganizingAi(true);
    setAiOrganizeFeedback(null);

    try {
      const res = await fetch('/api/organize-recipe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rawText: cleanText,
          currentTitle: recipeName.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setAiOrganizeFeedback({
          type: 'error',
          message: data?.error || 'לא ניתן היה לסדר את המתכון עם AI כרגע.',
        });
        return;
      }

      applyExtractedData(
        Array.isArray(data.ingredients) ? data.ingredients : [],
        Array.isArray(data.steps) ? data.steps : [],
        'סודר עם AI',
        Array.isArray(data.notes) ? data.notes : [],
        Array.isArray(data.equipment) ? data.equipment : [],
        typeof data.title === 'string' && data.title ? data.title : recipeName,
        parseServingsFromText(cleanText),
        { timeText: importMeta.timeText, sourceUrl: importMeta.sourceUrl }
      );

      setAiOrganizeFeedback({
        type: 'success',
        message: '✨ המתכון סודר ואורגן בהצלחה!',
      });
    } catch {
      setAiOrganizeFeedback({
        type: 'error',
        message: 'שגיאת תקשורת בעת הפנייה ל-AI.',
      });
    } finally {
      setIsOrganizingAi(false);
    }
  };

  // מעבר מבוקר למצב בישול / יציאה ממצב בישול עם שאלת אישור אם יש טיימרים רצים
  const handleToggleCookingMode = () => {
    // שמירת מיקום גלילה: כניסה/יציאה ממצב בישול לא קופצת למיקום קודם
    const keepScroll = () => {
      const y = typeof window !== 'undefined' ? window.scrollY : 0;
      requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo({ top: y })));
    };
    if (cookingMode) {
      const runningTimers = activeTimers.filter((t) => t.isRunning && t.remainingSeconds > 0);
      if (runningTimers.length > 0) {
        askConfirm({
          title: 'יציאה ממצב בישול',
          message:
            'יש לך כרגע ' +
            countLabel(runningTimers.length, 'טיימר פעיל אחד שרץ', 'טיימרים פעילים שרצים') +
            '. ביציאה ממצב בישול לוח הטיימרים יוסתר (הספירה תמשיך ברקע). לצאת ממצב בישול?',
          confirmLabel: 'כן, צא ממצב בישול',
          onConfirm: () => { setCookingMode(false); keepScroll(); },
        });
        return;
      }
      setCookingMode(false);
      keepScroll();
    } else {
      setActiveExtractor('none');
      setCookingMode(true);
      keepScroll();
    }
  };

  // שיתוף והעתקה
  const buildFormattedRecipeText = () => {
    const header = recipeName.trim() ? '🍽️ ' + recipeName.trim() + ' (x' + scaleFactor + ')\n\n' : '';
    const ings = parsedIngredients.map((i) => '• ' + toFractionGlyphs(i.finalDisplayText)).join('\n');
    const equip = equipmentList.length > 0 ? '\n\n🧰 כלים וציוד:\n' + equipmentList.map((e) => '• ' + e).join('\n') : '';
    const stepsTxt = processedSteps
      .map((item) => (item.kind === 'heading' ? '\n📌 ' + item.title + ':' : item.stepNumber + '. ' + item.text))
      .join('\n');
    const notesTxt = notesList.length > 0 ? '\n\n💡 הערות:\n' + notesList.map((n) => '• ' + n).join('\n') : '';
    return header + '🛒 מצרכים:\n' + ings + equip + '\n\n👨‍🍳 אופן ההכנה:\n' + stepsTxt + notesTxt;
  };

  const handleCopyRecipe = async () => {
    try {
      await navigator.clipboard.writeText(buildFormattedRecipeText());
      setCopySuccess(true);
      setTimeout(() => setCopySuccess(false), 2000);
    } catch {
      // התעלם
    }
  };

  const handleShareWhatsApp = () => {
    const text = encodeURIComponent(buildFormattedRecipeText());
    window.open('https://wa.me/?text=' + text, '_blank', 'noopener,noreferrer');
  };

  const handleClearCanvasWithConfirm = () => {
    askConfirm({
      title: 'ניקוי כל המתכון',
      message: 'האם אתה בטוח שברצונך למחוק את שם המתכון ואת כל הטקסט מהעורך?',
      confirmLabel: 'כן, נקה הכל',
      danger: true,
      onConfirm: () => {
        setRecipeName('');
        setUnifiedRecipeText('');
        setLastSavedSignature('||');
        resetAllAdjustments();
        setImportMeta({});
        clearEditorDraft();
        setExtractFeedback(null);
        setSaveValidationError(null);
        setMissingSaveFields({});
      },
    });
  };

  // מצב חלונית קופצת לשמירת מתכון בספר המתכונים
  const [isSaveBookModalOpen, setIsSaveBookModalOpen] = useState<boolean>(false);

  // אישור תמיד מעל מגירות וחלוניות; Escape סוגר קודם את האישור בלבד
  useEffect(() => {
    if (!confirmDialog) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopImmediatePropagation();
        setConfirmDialog(null);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [confirmDialog]);

  // פאנל המרות ועוד / שמירה: נעילת גלילת רקע שמשתחררת תמיד + סגירה ב-Escape.
  // בלי זה גלילת מגע בתוך הפאנל גוררת את הדף מאחור והפאנל נראה תקוע בטלפון.
  useEffect(() => {
    if (!isCookSettingsOpen && !isSaveBookModalOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setIsCookSettingsOpen(false); setIsSaveBookModalOpen(false); }
    };
    window.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = prevOverflow; window.removeEventListener('keydown', onKey); };
  }, [isCookSettingsOpen, isSaveBookModalOpen]);

  const [saveModalTitle, setSaveModalTitle] = useState<string>('');
  const [saveModalCategory, setSaveModalCategory] = useState<string>('קינוחים');
  const [saveModalCustomCategory, setSaveModalCustomCategory] = useState<string>('');
  const [saveModalSubCategory, setSaveModalSubCategory] = useState<string>('עוגות');
  const [saveModalCustomSubCategory, setSaveModalCustomSubCategory] = useState<string>('');
  const [saveModalFavorite, setSaveModalFavorite] = useState<boolean>(false);

  const openSaveToBookModal = () => {
    const firstCat = Object.keys(DEFAULT_CATEGORIES)[0] || 'קינוחים';
    const firstSub = (DEFAULT_CATEGORIES[firstCat] && DEFAULT_CATEGORIES[firstCat][0]) || 'כללי';
    setSaveModalTitle((recipeName || liveParsed.title || '').trim());
    setSaveModalCategory(firstCat);
    setSaveModalCustomCategory('');
    setSaveModalSubCategory(firstSub);
    setSaveModalCustomSubCategory('');
    setSaveModalFavorite(false);
    setSaveValidationError(null);
    setMissingSaveFields({});
    setIsCookSettingsOpen(false);
    setIsSaveBookModalOpen(true);
  };

  const handleSubmitSaveBookModal = (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedCat = (saveModalCustomCategory.trim() || saveModalCategory || '').trim();
    const resolvedSub = (saveModalCustomSubCategory.trim() || saveModalSubCategory || '').trim();
    const savedOk = saveRecipeValidated({
      title: saveModalTitle,
      category: resolvedCat,
      subCategory: resolvedSub,
      favorite: saveModalFavorite,
    });
    if (savedOk) {
      setIsSaveBookModalOpen(false);
      triggerVaultToast(
        'המתכון "' +
          saveModalTitle.trim() +
          '" נשמר בהצלחה בספר המתכונים (' +
          resolvedCat +
          ' - ' +
          resolvedSub +
          ')',
        'save'
      );
    }
  };

  // שמירה לספרייה עם חסימה והתראה בשדות חסרים
  const saveRecipeValidated = (meta: {
    title: string;
    category: string;
    subCategory: string;
    favorite: boolean;
  }): boolean => {
    const finalName = meta.title.trim();
    const finalCategory = meta.category.trim();
    const finalSubCategory = meta.subCategory.trim();

    const missing: { name?: boolean; category?: boolean; subCategory?: boolean } = {};
    const missingLabels: string[] = [];

    if (!finalName) {
      missing.name = true;
      missingLabels.push('שם המתכון');
    }
    if (!finalCategory) {
      missing.category = true;
      missingLabels.push('קטגוריה ראשית');
    }
    if (!finalSubCategory) {
      missing.subCategory = true;
      missingLabels.push('תת-קטגוריה');
    }

    if (missingLabels.length > 0) {
      setMissingSaveFields(missing);
      const errMsg = 'לא ניתן לשמור את המתכון! חובה למלא: ' + missingLabels.join(', ') + '.';
      setSaveValidationError(errMsg);
      if (typeof window !== 'undefined') {
        window.alert(errMsg);
      }
      return false;
    }

    setMissingSaveFields({});
    setSaveValidationError(null);

    // כלים והערות נשמרים עם המתכון כדי שעמוד הספר יציג אותם
    const newItem: SavedRecipeItem & { equipment?: string[]; notes?: string[] } = {
      id: 'rec-' + Date.now(),
      title: finalName,
      category: finalCategory,
      subCategory: finalSubCategory,
      favorite: meta.favorite,
      rawIngredients: liveParsed.ingredients.join('\n'),
      rawSteps: liveParsed.steps.join('\n'),
      equipment: equipmentList,
      notes: liveParsed.notes,
      originalServings,
      targetServings,
      dietMode,
      convertToGrams,
      createdAt: new Date().toISOString(),
    };

    const nextList = [newItem, ...savedRecipes];
    if (!persistSavedRecipes(nextList)) {
      const errMsg = 'השמירה נכשלה — אחסון הדפדפן מלא או חסום. פנה מקום ונסה שוב.';
      setSaveValidationError(errMsg);
      if (typeof window !== 'undefined') window.alert(errMsg);
      return false;
    }
    setSavedRecipes(nextList);
    setBookCountReady(true);
    clearEditorDraft();
    setLastSavedSignature(finalName + '||' + unifiedRecipeText.trim());
    setExtractFeedback({ type: 'success', message: 'המתכון "' + finalName + '" נשמר בהצלחה בספרייה!' });
    triggerVaultToast(
      'המתכון "' +
        finalName +
        '" בקטגוריה (' +
        finalCategory +
        ' - ' +
        finalSubCategory +
        ') נשמר בספר המתכונים',
      'save'
    );
    return true;
  };

  const handleQuickSaveSubmit = () => {
    const finalCategory = (customCategory.trim() || mainCategory).trim();
    const finalSubCategory = (customSubCategory.trim() || subCategory).trim();
    const ok = saveRecipeValidated({
      title: recipeName,
      category: finalCategory,
      subCategory: finalSubCategory,
      favorite: isFavoriteSave,
    });
    if (ok) {
      setCustomCategory('');
      setCustomSubCategory('');
    }
  };

  const loadRecipeItemNow = (item: SavedRecipeItem) => {
    setAppScreen('cook');
    setRecipeName(item.title);
    setMainCategory(item.category);
    setSubCategory(item.subCategory);
    setIsFavoriteSave(item.favorite);
    const itemExtra = item as SavedRecipeItem & { equipment?: string[]; notes?: string[] };
    const loadedUnified = buildUnifiedRecipeString({
      ingredients: item.rawIngredients.split('\n').filter(Boolean),
      equipment: Array.isArray(itemExtra.equipment) ? itemExtra.equipment : [],
      steps: item.rawSteps.split('\n').filter(Boolean),
      notes: Array.isArray(itemExtra.notes) ? itemExtra.notes : [],
    });
    setImportMeta({ servingsKnown: true });
    clearEditorDraft();
    setUnifiedRecipeText(loadedUnified);
    setLastSavedSignature(item.title.trim() + '||' + loadedUnified.trim());
    setOriginalServings(item.originalServings || 4);
    setTargetServings(item.targetServings || 4);
    const ratio =
      item.originalServings && item.targetServings
        ? Number((item.targetServings / item.originalServings).toFixed(2))
        : 1;
    setScaleFactor(ratio > 0 ? ratio : 1);
    setCustomScale(String(ratio > 0 ? ratio : 1));
    setDietMode(item.dietMode || 'none');
    setConvertToGrams(!!item.convertToGrams);
    setGlobalUnit('original');
    setLineUnits({});
    setCustomScaleError('');
    setCheckedItems({});
    setCheckedEquipment({});
    setSaveValidationError(null);
    setMissingSaveFields({});
    setTopPanel('none');
    if (deviceType === 'mobile') {
      setMobilePane('result');
    }
  };

  const handleLoadRecipeFromVault = (item: SavedRecipeItem) => {
    setAppScreen('cook');
    if (hasUnsavedRecipe) {
      askConfirm({
        title: 'טעינת מתכון מהספר',
        message: 'העורך מכיל כרגע מתכון שלא נשמר. להחליף אותו ב-"' + item.title + '"?',
        confirmLabel: 'כן, טען מתכון',
        onConfirm: () => loadRecipeItemNow(item),
      });
    } else {
      loadRecipeItemNow(item);
    }
  };

  const handleAddCurrentToGrocery = () => {
    const title = recipeName.trim() || 'מתכון מותאם (x' + scaleFactor + ')';
    const newEntry: SavedGroceryRecipe = {
      id: 'groc-' + Date.now(),
      servings: targetServings,
      addedAt: Date.now(),
      title,
      // כמויות לפי המכפיל הנוכחי בעורך, בלי כותרות קבוצה
      ingredients: parsedIngredients
        .filter((i) => !i.isGroupHeading)
        .map((i) => i.finalDisplayText),
    };
    const signature = title + '|' + newEntry.ingredients.join('|');
    const alreadyAdded = groceryRecipes.some(
      (r) => r.title + '|' + r.ingredients.join('|') === signature
    );
    if (!alreadyAdded) {
      persistGroceryRecipes([newEntry, ...groceryRecipes]);
    }
    setIsGroceryOpen(true);
  };

  const availableCategories = useMemo(() => {
    const set = new Set([...Object.keys(DEFAULT_CATEGORIES), ...savedRecipes.map((r) => r.category)]);
    return Array.from(set);
  }, [savedRecipes]);

  const availableSubCategories = useMemo(() => {
    const base = mainCategory && DEFAULT_CATEGORIES[mainCategory] ? DEFAULT_CATEGORIES[mainCategory] : [];
    const fromSaved = savedRecipes
      .filter((r) => !mainCategory || r.category === mainCategory)
      .map((r) => r.subCategory);
    return Array.from(new Set([...base, ...fromSaved]));
  }, [mainCategory, savedRecipes]);

  const cardClass = darkMode
    ? 'bg-[#12291f]/97 border-[#2a9d8f]/55 text-[#f5eedd] shadow-[inset_0_0_0_3px_#12291f,inset_0_0_0_4px_rgba(232,162,180,0.45),0_14px_34px_-24px_rgba(0,0,0,0.85)] transition-all duration-200'
    : 'bg-[#fdfaf1]/97 border-[#14532d]/55 text-[#173d2a] shadow-[inset_0_0_0_3px_#fdfaf1,inset_0_0_0_4px_rgba(232,162,180,0.65),0_14px_34px_-26px_rgba(20,83,45,0.55)] transition-all duration-200';

  const inputClass = darkMode
    ? 'bg-[#1a3629] border-[#2a9d8f]/55 text-[#f5eedd] placeholder-[#a8c8b8] focus:border-[#e8a2b4] focus:bg-[#1a3629] focus:ring-4 focus:ring-[#2a9d8f]/20 focus:outline-none transition-all duration-200'
    : 'bg-white/80 border-[#14532d]/35 text-[#173d2a] placeholder-[#52705f]/70 focus:border-[#2a9d8f] focus:bg-[#fdfaf1] focus:ring-4 focus:ring-[#2a9d8f]/15 focus:outline-none transition-all duration-200';

  const labelTitleClass = darkMode ? 'text-[#f5eedd]' : 'text-[#173d2a]';
  const mutedTextClass = darkMode ? 'text-[#a8c8b8]' : 'text-[#52705f]';
  // כרטיס נייר שמנת לעורך (במצב כהה: ירוק־כהה קריא עם אותם קווי ורוד/טורקיז)
  const paperCardClass = darkMode
    ? 'bg-[#12291f] border-2 border-[#2a9d8f]/60 text-slate-100 shadow-[inset_0_0_0_4px_#12291f,inset_0_0_0_5.5px_rgba(232,162,180,0.55)]'
    : 'bg-[#fdfaf1] border-2 border-[#14532d] text-[#173d2a] shadow-[inset_0_0_0_4px_#fdfaf1,inset_0_0_0_5.5px_#e8a2b4,inset_0_0_0_9px_#fdfaf1,inset_0_0_0_10px_#7fc8bc]';

  const openSmartExtractor = (mode: 'url' | 'image' | 'text', forceOpen = false) => {
    setExtractFeedback(null);
    const wasCooking = cookingMode;
    if (wasCooking) {
      setCookingMode(false);
    }
    setActiveExtractor((prev) => {
      if (forceOpen || wasCooking) return mode;
      return prev === mode ? 'none' : mode;
    });

    setTimeout(() => {
      if (extractorSectionRef.current) {
        extractorSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
      if (mode === 'url' && urlInputRef.current) {
        urlInputRef.current.focus({ preventScroll: true });
      }
      if (mode === 'text' && pasteTextRef.current) {
        pasteTextRef.current.focus({ preventScroll: true });
      }
    }, 80);
  };

  const toggleExtractor = (mode: 'url' | 'image' | 'text') => {
    openSmartExtractor(mode, false);
  };

  const getHeadingBadgeIcon = (headingTitle: string) => {
    if (/תנור|אפוי|אפייה|oven|bake/i.test(headingTitle)) return '♨️';
    if (/טיגון|מטוגנ|מחבת|fry|pan/i.test(headingTitle)) return '🍳';
    if (/רוטב|מילוי|ציפוי|בצק|קרם/i.test(headingTitle)) return '🥣';
    return '📌';
  };

  const hasUnitOverrides = Object.values(lineUnits).some((u) => u !== 'original');
  const hasRecipeContent = parsedIngredients.filter((i) => !i.isGroupHeading).length > 0 || processedSteps.length > 0;

  // התאמת רשתות אוטומטית לפי סוג המכשיר
  const controlsGridClass =
    deviceType === 'mobile'
      ? 'grid-cols-1'
      : deviceType === 'tablet'
      ? 'grid-cols-2'
      : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4';

  const workspaceGridClass = cookingMode
    ? 'grid-cols-1'
    : deviceType === 'desktop' || (deviceType === 'tablet' && isLandscape)
    ? 'grid-cols-12'
    : 'grid-cols-1';

  const editorColClass =
    deviceType === 'desktop' || (deviceType === 'tablet' && isLandscape) ? 'col-span-5' : 'col-span-1';

  const resultColClass = cookingMode
    ? 'col-span-1'
    : deviceType === 'desktop' || (deviceType === 'tablet' && isLandscape)
    ? 'col-span-7'
    : 'col-span-1';

  const showEditorPane =
    !cookingMode && (deviceType !== 'mobile' || mobilePane === 'both' || mobilePane === 'editor');
  const showResultPane =
    cookingMode || deviceType !== 'mobile' || mobilePane === 'both' || mobilePane === 'result';

  const deviceBadgeInfo =
    deviceType === 'mobile'
      ? { icon: '📱', label: 'מותאם לנייד' }
      : deviceType === 'tablet'
      ? { icon: '📟', label: 'מותאם לטאבלט' }
      : { icon: '💻', label: 'מותאם למחשב' };

  return (
    <main
      dir="rtl"
      className={
        'min-h-screen overflow-x-hidden font-sans transition-colors ' +
        (deviceType === 'mobile' ? 'p-2.5 ' : deviceType === 'tablet' ? 'p-4 ' : 'p-5 md:p-7 ') +
        'pb-bottom-bar ' +
        (darkMode ? 'bg-gradient-to-b from-[#0d2118] via-[#102b1e] to-[#0d2118] text-[#f5eedd]' : 'bg-gradient-to-b from-[#f7f0dd] via-[#fdfaf1] to-[#f3ecd9] text-[#173d2a]')
      }
    >
      <div className="max-w-7xl mx-auto space-y-3.5 sm:space-y-4 min-w-0">
        {/* סרגל ניווט עליון מותאם לנייד, טאבלט ומחשב */}
        <header className={'flex flex-wrap items-center justify-between gap-x-2 gap-y-2 px-3 sm:px-5 py-2.5 sm:py-3.5 rounded-[1.75rem] border-2 ' + cardClass}>
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-[1_1_190px]">
            <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-2xl bg-gradient-to-br from-[#14532d] via-[#2a9d8f] to-[#e8a2b4] text-white flex items-center justify-center text-lg sm:text-2xl shadow-md shadow-[#14532d]/25 ring-2 ring-[#e8a2b4]/70 shrink-0">
              👨‍🍳
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                <h1 title="ממיר ומנהל מתכונים חכם" className={'text-[13px] min-[390px]:text-sm sm:text-lg font-black tracking-tight truncate ' + labelTitleClass}>
                  ממיר ומנהל מתכונים חכם
                </h1>
                <span
                  className={
                    'hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-extrabold border shrink-0 ' +
                    (darkMode
                      ? 'bg-slate-800 text-slate-300 border-slate-700'
                      : 'bg-stone-100 text-stone-700 border-stone-300')
                  }
                >
                  <span>{deviceBadgeInfo.icon}</span>
                  <span>{deviceBadgeInfo.label}</span>
                </span>
                <span
                  title={isOnline ? 'מחובר לאינטרנט — הנתונים מסונכרנים' : 'אין חיבור לאינטרנט — לא מסונכרן'}
                  className={
                    'inline-flex items-center gap-1 px-1.5 sm:px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-bold border shrink-0 ' +
                    (isOnline
                      ? darkMode
                        ? 'bg-emerald-950/70 text-emerald-300 border-emerald-700/60'
                        : 'bg-emerald-50 text-emerald-800 border-emerald-300'
                      : darkMode
                      ? 'bg-red-950/70 text-red-300 border-red-700/60'
                      : 'bg-red-50 text-red-800 border-red-300')
                  }
                >
                  <span className={'w-1.5 h-1.5 rounded-full ' + (isOnline ? 'bg-emerald-500' : 'bg-red-500')} />
                  <span className="sm:hidden">{isOnline ? 'מסונכרן' : 'אופליין'}</span>
                  <span className="hidden sm:inline">{isOnline ? (bookSyncStatus === 'syncing' ? 'מסנכרן ספר מתכונים...' : bookSyncStatus === 'error' ? 'שגיאת סנכרון ספר' : 'ספר מתכונים מסונכרן חי') : 'לא מסונכרן (אין אינטרנט)'}</span>
                </span>
              </div>
              <p className={'text-xs hidden lg:block ' + mutedTextClass}>
                התאמת כמויות חכמה, מחפש את המתכון בקישור, חילוץ כלים אוטומטי וספר מתכונים אישי
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 ms-auto">
            {appScreen !== 'home' && (
              <button
                type="button"
                onClick={() => {
                  setCookingMode(false);
                  setAppScreen('home');
                }}
                className={
                  'px-3 sm:px-3.5 py-2 rounded-xl text-xs font-extrabold transition-all border flex items-center gap-1.5 cursor-pointer shadow-xs ' +
                  (darkMode
                    ? 'bg-gradient-to-r from-[#14532d] to-[#2a9d8f] border-indigo-500 hover:from-[#14532d] hover:to-[#2a9d8f] text-white'
                    : 'bg-gradient-to-r from-[#14532d] to-[#2a9d8f] border-indigo-600 hover:from-[#14532d] hover:to-[#2a9d8f] text-white')
                }
              >
                <span>🏠</span>
                <span>חזור לבית</span>
              </button>
            )}

            {appScreen === 'cook' && (
              <button
                type="button"
                onClick={handleToggleCookingMode}
                className={
                  'px-3 sm:px-3.5 py-2 rounded-xl text-xs font-extrabold transition-all flex items-center gap-1.5 cursor-pointer ' +
                  (cookingMode
                    ? 'bg-gradient-to-r from-[#14532d] to-[#2a9d8f] text-white border border-orange-500 shadow-md shadow-orange-500/30 ring-2 ring-orange-400/40'
                    : darkMode
                    ? 'bg-slate-800/80 hover:bg-slate-700 text-slate-200 border border-slate-700'
                    : 'bg-white hover:bg-stone-100 text-stone-700 border border-stone-300')
                }
              >
                🔥 {cookingMode ? 'מצב בישול פעיל' : 'מצב בישול'}
              </button>
            )}

            <button
              type="button"
              onClick={() => setDarkMode((prev) => !prev)}
              aria-label="החלף ערכת נושא"
              className={
                'min-w-11 min-h-11 px-2.5 sm:px-3 py-2 rounded-xl text-base leading-none font-bold border-2 transition-colors cursor-pointer shadow-sm flex items-center justify-center ' +
                (darkMode
                  ? 'bg-slate-800 border-amber-300 text-amber-300 hover:bg-slate-700 shadow-amber-400/40'
                  : 'bg-slate-900 border-slate-700 text-amber-300 hover:bg-slate-800')
              }
            >
              {darkMode ? '☀️' : '🌙'}
            </button>
          </div>
        </header>

        {/* פאנל ספר מתכונים או סנכרון שנפתח מתוך הסרגל העליון */}
        {/* מסך פתיחה — תמונה 1: מה תרצה לעשות? */}
        {appScreen === 'home' && (
          <section dir="rtl" className={PAPER_FRAME + ' polish-paper my-2 sm:my-6 px-4 py-6 sm:px-12 sm:py-14 text-center rounded-[1.75rem]'}>
            <PaperCorners />
            <div className="relative max-w-xl mx-auto space-y-5 sm:space-y-8">
              <div className="space-y-3">
              <h2 className="relative z-10 text-[clamp(1.75rem,8.5vw,3rem)] font-black tracking-tight text-[#14532d] px-7 sm:px-0 break-words">מה תרצה לעשות?</h2>
              <div aria-hidden="true" className="polish-dots mx-auto w-40" />
              </div>
              <div className="space-y-4 sm:space-y-6">
                <button
                  type="button"
                  onClick={() => setAppScreen('vault')}
                  className="polish-choice w-full p-4 sm:p-8 rounded-[1.75rem] border-2 border-[#14532d] bg-[#fdfaf1] hover:bg-[#f7f0dd] transition-all hover:-translate-y-0.5 flex flex-col items-center justify-center gap-2.5 sm:gap-3 cursor-pointer text-[#14532d]"
                >
                  <LineIcon kind="book" className="w-11 h-11 sm:w-14 sm:h-14" />
                  <span className="text-xl sm:text-2xl font-black">ספר המתכונים</span>
                  <span className="text-xs sm:text-sm font-semibold text-[#14532d]/70">
                    {!bookCountReady
                      ? 'צפייה בספר המתכונים'
                      : countRecipesInBook(savedRecipes) === 0
                      ? 'עדיין אין מתכונים בספר'
                      : countRecipesInBook(savedRecipes) === 1
                      ? 'מתכון אחד בספר'
                      : countRecipesInBook(savedRecipes) + ' מתכונים בספר'}
                    {bookCountReady && savedRecipes.length > countRecipesInBook(savedRecipes) && (
                      <span className="block mt-1 text-[11px] font-semibold text-[#14532d]/60">
                        {'בעריכת מתכונים יש ' + savedRecipes.length + ' עותקים. בספר כל מתכון מוצג פעם אחת, ושום עותק לא נמחק.'}
                      </span>
                    )}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setAppScreen('new')}
                  className="polish-choice w-full p-4 sm:p-8 rounded-[1.75rem] border-2 border-[#14532d] bg-[#fdfaf1] hover:bg-[#f7f0dd] transition-all hover:-translate-y-0.5 flex flex-col items-center justify-center gap-2.5 sm:gap-3 cursor-pointer text-[#14532d]"
                >
                  <LineIcon kind="plus" className="w-11 h-11 sm:w-14 sm:h-14" />
                  <span className="text-xl sm:text-2xl font-black">הזנת מתכון חדש</span>
                  <span className="text-xs sm:text-sm font-semibold text-[#14532d]/70">הקלדת טקסט, צילום מתכון או הזנת כתובת אתר</span>
                </button>
              </div>
            </div>
          </section>
        )}

        {/* מסך הזנת מתכון חדש — תמונה 2 */}
        {appScreen === 'new' && (
          <section dir="rtl" className={PAPER_FRAME + ' polish-paper my-2 sm:my-6 px-4 pt-10 pb-6 sm:px-12 sm:py-14 text-center rounded-[1.75rem]'}>
            <PaperCorners />
            <div className="relative max-w-xl mx-auto space-y-5 sm:space-y-8">
              <div className="relative">
                <button
                  type="button"
                  aria-label="חזרה לבית"
                  onClick={() => { setCookingMode(false); setAppScreen('home'); }}
                  className="absolute right-0 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full border-2 border-[#14532d] text-[#14532d] text-2xl font-black flex items-center justify-center hover:bg-[#f3ecd9] cursor-pointer"
                >
                  ›
                </button>
                <h2 className="relative z-10 w-full text-center text-[clamp(1.4rem,6.8vw,2.25rem)] font-black tracking-tight text-[#14532d] px-12 break-words">הזנת מתכון חדש</h2>
              </div>
              <div className="space-y-4 sm:space-y-6">
                <button
                  type="button"
                  onClick={() => { setAppScreen('cook'); openSmartExtractor('text', true); }}
                  className="polish-choice w-full p-4 sm:p-7 rounded-[1.75rem] border-2 border-[#14532d] bg-[#f6e8ec] hover:bg-[#f2dde4] transition-all hover:-translate-y-0.5 flex flex-col items-center justify-center gap-2.5 sm:gap-3 cursor-pointer text-[#14532d]"
                >
                  <LineIcon kind="doc" className="w-11 h-11 sm:w-14 sm:h-14" />
                  <span className="text-xl sm:text-2xl font-black">הקלדת טקסט</span>
                  <span className="text-xs sm:text-sm font-semibold text-[#14532d]/70">הקלדה או הדבקת פוסט, הודעה או טקסט מבלוג</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setAppScreen('cook'); openSmartExtractor('image', true); }}
                  className="polish-choice w-full p-4 sm:p-7 rounded-[1.75rem] border-2 border-[#14532d] bg-[#f6e8ec] hover:bg-[#f2dde4] transition-all hover:-translate-y-0.5 flex flex-col items-center justify-center gap-2.5 sm:gap-3 cursor-pointer text-[#14532d]"
                >
                  <LineIcon kind="camera" className="w-11 h-11 sm:w-14 sm:h-14" />
                  <span className="text-xl sm:text-2xl font-black">צילום מתכון</span>
                  <span className="text-xs sm:text-sm font-semibold text-[#14532d]/70">סריקת תמונה או צילום מסך של מתכון</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setAppScreen('cook'); openSmartExtractor('url', true); }}
                  className="polish-choice w-full p-4 sm:p-7 rounded-[1.75rem] border-2 border-[#14532d] bg-[#f6e8ec] hover:bg-[#f2dde4] transition-all hover:-translate-y-0.5 flex flex-col items-center justify-center gap-2.5 sm:gap-3 cursor-pointer text-[#14532d]"
                >
                  <LineIcon kind="link" className="w-11 h-11 sm:w-14 sm:h-14" />
                  <span className="text-xl sm:text-2xl font-black">הזנת כתובת אתר</span>
                  <span className="text-xs sm:text-sm font-semibold text-[#14532d]/70">ייבוא מתכון מקישור לאתר</span>
                </button>
              </div>
            </div>
          </section>
        )}

        {/* מסך ספר המתכונים בלבד */}
        {appScreen === 'vault' && (
          <RecipeBookVault
            savedRecipes={savedRecipes}
            onSaveCurrentRecipe={(meta) => {
              saveRecipeValidated(meta);
            }}
            onUpdateRecipe={(updated) => {
              const next = savedRecipes.map((r) => (r.id === updated.id ? updated : r));
              setSavedRecipes(next);
              persistSavedRecipes(next);
            }}
            onReplaceAllRecipes={(nextList) => {
              setSavedRecipes(nextList);
              persistSavedRecipes(nextList);
            }}
            onLoadRecipeToScaler={handleLoadRecipeFromVault}
            onToggleFavorite={(id) => {
              const next = savedRecipes.map((r) => (r.id === id ? { ...r, favorite: !r.favorite } : r));
              setSavedRecipes(next);
              persistSavedRecipes(next);
            }}
            onDeleteRecipe={(id) => {
              const target = savedRecipes.find((r) => r.id === id);
              askConfirm({
                title: 'מחיקת מתכון מהספר',
                message: 'האם למחוק לצמיתות את המתכון "' + (target?.title || '') + '" מספר המתכונים?',
                confirmLabel: 'כן, מחק מתכון',
                danger: true,
                onConfirm: () => {
                  const next = savedRecipes.filter((r) => r.id !== id);
                  setSavedRecipes(next);
                  persistSavedRecipes(next);
                  if (target) {
                    triggerVaultToast(
                      'המתכון "' +
                        target.title +
                        '" בקטגוריה (' +
                        target.category +
                        ' - ' +
                        target.subCategory +
                        ') נמחק מספר המתכונים',
                      'delete'
                    );
                  }
                },
              });
            }}
            onUpdateRecipeCategory={(id, category, subCategory) => {
              const next = savedRecipes.map((r) =>
                r.id === id ? { ...r, category, subCategory } : r
              );
              setSavedRecipes(next);
              persistSavedRecipes(next);
            }}
            measureSystem={measureSystem}
            darkMode={darkMode}
          />
        )}

        {/* כרטיסיית ייבוא וחילוץ חכם */}
        {appScreen === 'cook' && !cookingMode && activeExtractor !== 'none' && (
          <section ref={extractorSectionRef} className={'scroll-mt-4 p-4 sm:p-7 rounded-[1.75rem] space-y-3.5 ' + paperCardClass}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="grid grid-cols-3 items-stretch gap-1.5 sm:flex sm:flex-wrap sm:items-center sm:gap-2 w-full">
                <span className={'col-span-3 sm:col-span-1 text-xs font-black tracking-wide ' + (darkMode ? 'text-[#f4a7b9]' : 'text-[#b04a68]')}>
                  ✨ ייבוא מתכון חכם:
                </span>
                <button
                  type="button"
                  onClick={() => toggleExtractor('url')}
                  className={
                    'min-h-11 px-1 sm:px-3.5 py-2 rounded-xl text-[11px] sm:text-xs font-bold leading-snug whitespace-normal break-words transition-all border cursor-pointer ' +
                    (activeExtractor === 'url'
                      ? 'bg-gradient-to-r from-[#14532d] to-[#2a9d8f] text-white border-orange-500 shadow-sm'
                      : darkMode
                      ? 'bg-slate-800 border-slate-700 hover:bg-slate-700 text-slate-100'
                      : 'bg-stone-50 border-stone-300 hover:bg-orange-50 hover:border-orange-300 text-stone-800')
                  }
                >
                  🔗 חלץ מקישור (URL)
                </button>

                <button
                  type="button"
                  onClick={() => toggleExtractor('image')}
                  className={
                    'min-h-11 px-1 sm:px-3.5 py-2 rounded-xl text-[11px] sm:text-xs font-bold leading-snug whitespace-normal break-words transition-all border cursor-pointer ' +
                    (activeExtractor === 'image'
                      ? 'bg-gradient-to-r from-[#14532d] to-[#2a9d8f] text-white border-orange-500 shadow-sm'
                      : darkMode
                      ? 'bg-slate-800 border-slate-700 hover:bg-slate-700 text-slate-100'
                      : 'bg-stone-50 border-stone-300 hover:bg-orange-50 hover:border-orange-300 text-stone-800')
                  }
                >
                  📷 חלץ מתמונה (OCR)
                </button>

                <button
                  type="button"
                  onClick={() => toggleExtractor('text')}
                  className={
                    'min-h-11 px-1 sm:px-3.5 py-2 rounded-xl text-[11px] sm:text-xs font-bold leading-snug whitespace-normal break-words transition-all border cursor-pointer ' +
                    (activeExtractor === 'text'
                      ? 'bg-gradient-to-r from-[#14532d] to-[#2a9d8f] text-white border-orange-500 shadow-sm'
                      : darkMode
                      ? 'bg-slate-800 border-slate-700 hover:bg-slate-700 text-slate-100'
                      : 'bg-stone-50 border-stone-300 hover:bg-orange-50 hover:border-orange-300 text-stone-800')
                  }
                >
                  📝 הדבק טקסט מבלוג
                </button>
              </div>

              {(unifiedRecipeText.trim() || recipeName.trim()) && (
                <button
                  type="button"
                  onClick={handleClearCanvasWithConfirm}
                  className="min-h-11 px-3 py-1.5 rounded-xl text-xs font-extrabold text-red-700 dark:text-rose-200 bg-red-500/10 hover:bg-red-500/20 border border-red-500/50 transition-colors cursor-pointer"
                >
                  🗑️ נקה הכל
                </button>
              )}
            </div>

            {activeExtractor === 'url' && (
              <div className="space-y-2 pt-1">
                <div className="flex flex-col sm:flex-row gap-2">
                  <input ref={urlInputRef} type="url" dir="ltr" value={recipeUrl}
                    onChange={(e) => setRecipeUrl(e.target.value)}
                    placeholder="https://www.10dakot.co.il/recipe/..."
                    className={'flex-1 px-3.5 py-2 rounded-xl border text-xs ' + inputClass}
                  />
                  <button
                    type="button"
                    onClick={handleExtractUrl}
                    disabled={isExtractingUrl}
                    className="px-5 py-2 rounded-xl bg-gradient-to-r from-[#14532d] to-[#2a9d8f] hover:from-[#14532d] hover:to-[#2a9d8f] text-white text-xs font-extrabold shadow-sm disabled:opacity-50 cursor-pointer"
                  >
                    {isExtractingUrl ? 'מחפש ומחלץ את המתכון...' : 'חלץ מתכון מהקישור'}
                  </button>
                </div>
                <p className={'text-[11px] ' + mutedTextClass}>
                  🛡️ מותאם לאתרי מתכונים ישראליים ובינלאומיים (10 דקות, ניקי ב, מאקו, וואלה ועוד) כולל דרכים נוספות למצוא את המתכון.
                </p>
              </div>
            )}

            {activeExtractor === 'image' && (
              <div className="pt-1">
                <RecipeScreenshotsImporter
                  darkMode={darkMode}
                  onExtractedStructured={handleExtractedFromScreenshotsStructured}
                  onExtractedCombinedText={handleExtractedFromScreenshotsText}
                />
              </div>
            )}

            {activeExtractor === 'text' && (
              <div className="space-y-2 pt-1">
                <textarea
                  ref={pasteTextRef}
                  rows={4}
                  dir="auto"
                  value={rawPasteText}
                  onChange={(e) => setRawPasteText(e.target.value)}
                  placeholder="הדבק פוסט או טקסט מבלוג..."
                  className={'w-full p-3 rounded-xl border text-xs ' + inputClass}
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => handleExtractFromFreeText(rawPasteText, 'טקסט חופשי')}
                    disabled={isStructuringText}
                    className="px-5 py-2 rounded-xl bg-gradient-to-r from-[#14532d] to-[#2a9d8f] hover:from-[#14532d] hover:to-[#2a9d8f] text-white text-xs font-extrabold shadow-sm disabled:opacity-50 cursor-pointer"
                  >
                    {isStructuringText ? 'מנתח...' : 'חלץ מצרכים, כלים ושלבים'}
                  </button>
                </div>
              </div>
            )}

            {extractFeedback && (
              <div
                className={
                  'px-3.5 py-2.5 rounded-xl text-xs font-bold flex flex-wrap items-center justify-between gap-2 ' +
                  (extractFeedback.type === 'success'
                    ? darkMode
                      ? 'bg-emerald-950/80 text-emerald-300 border border-emerald-700'
                      : 'bg-emerald-50 text-emerald-900 border border-emerald-300'
                    : darkMode
                    ? 'bg-red-950/80 text-red-300 border border-red-700'
                    : 'bg-red-50 text-red-900 border border-red-300')
                }
              >
                <span>{extractFeedback.message}</span>
                {extractFeedback.type === 'error' && activeExtractor === 'url' && (
                  <button
                    type="button"
                    onClick={() => toggleExtractor('text')}
                    className="px-2.5 py-1 rounded-lg bg-red-600 text-white text-[11px] font-bold hover:bg-red-700 cursor-pointer"
                  >
                    עבור להדבקת טקסט ←
                  </button>
                )}
              </div>
            )}
          </section>
        )}

        {appScreen === 'cook' && (
          <>
            {/* מרכז טיימרים במצב בישול */}
            {cookingMode && (
              <ActiveTimersPanel
                timers={activeTimers}
                darkMode={darkMode}
                onToggleTimer={handleToggleTimerById}
                onResetTimer={handleResetTimerById}
                onRemoveTimer={handleRemoveTimerById}
                onUpdateReminder={(id, reminderMinutes) =>
                  setActiveTimers((prev) =>
                    prev.map((t) =>
                      t.id === id ? { ...t, reminderMinutes, earlyAlertTriggered: false } : t
                    )
                  )
                }
                onAddCustomTimer={handleAddCustomTimer}
              />
            )}
          {/* סרגל ייבוא מהיר לנייד וטאבלט (מחוץ למצב בישול) */}
          {!cookingMode && activeExtractor === 'none' && (
            <div
              data-testid="quick-mobile-import-bar"
              className={'p-3 sm:p-4 rounded-[1.5rem] flex flex-wrap items-center justify-between gap-2 ' + paperCardClass}
            >
              <span className={'text-xs font-black ' + (darkMode ? 'text-orange-400' : 'text-orange-700')}>
                ✨ ייבוא מהיר:
              </span>
              <div className="grid grid-cols-3 sm:flex items-center gap-1.5 flex-1 sm:flex-initial">
                <button
                  type="button"
                  onClick={() => openSmartExtractor('url', true)}
                  className={
                    'px-2.5 sm:px-3 py-2 rounded-xl text-[11px] sm:text-xs font-bold border text-center cursor-pointer transition-all ' +
                    (darkMode
                      ? 'bg-slate-800 border-slate-700 hover:bg-slate-700 text-slate-100'
                      : 'bg-stone-50 border-stone-200 hover:bg-orange-50 hover:border-orange-300 text-stone-800')
                  }
                >
                  🔗 קישור
                </button>
                <button
                  type="button"
                  onClick={() => openSmartExtractor('image', true)}
                  className={
                    'px-2.5 sm:px-3 py-2 rounded-xl text-[11px] sm:text-xs font-bold border text-center cursor-pointer transition-all ' +
                    (darkMode
                      ? 'bg-slate-800 border-slate-700 hover:bg-slate-700 text-slate-100'
                      : 'bg-stone-50 border-stone-200 hover:bg-orange-50 hover:border-orange-300 text-stone-800')
                  }
                >
                  📷 תמונה
                </button>
                <button
                  type="button"
                  onClick={() => openSmartExtractor('text', true)}
                  className={
                    'px-2.5 sm:px-3 py-2 rounded-xl text-[11px] sm:text-xs font-bold border text-center cursor-pointer transition-all ' +
                    (darkMode
                      ? 'bg-slate-800 border-slate-700 hover:bg-slate-700 text-slate-100'
                      : 'bg-stone-50 border-stone-200 hover:bg-orange-50 hover:border-orange-300 text-stone-800')
                  }
                >
                  📝 טקסט
                </button>
              </div>
            </div>
          )}

          {/* בורר תצוגה אוטומטי לטלפון נייד (מופיע רק בנייד מחוץ למצב בישול) */}
        {deviceType === 'mobile' && !cookingMode && (
          <div className={'grid grid-cols-3 gap-1.5 p-2 rounded-[1.5rem] ' + paperCardClass}>
            <button
              type="button"
              onClick={() => setMobilePane('both')}
              className={
                'min-h-11 px-1 py-2 rounded-xl text-xs font-extrabold leading-snug whitespace-normal break-words transition-all cursor-pointer ' +
                (mobilePane === 'both'
                  ? 'bg-orange-500 text-white shadow-sm'
                  : darkMode
                  ? 'text-slate-300 hover:bg-slate-800'
                  : 'text-stone-700 hover:bg-stone-100')
              }
            >
              📑 הכל
            </button>
            <button
              type="button"
              onClick={() => setMobilePane('editor')}
              className={
                'min-h-11 px-1 py-2 rounded-xl text-xs font-extrabold leading-snug whitespace-normal break-words transition-all cursor-pointer ' +
                (mobilePane === 'editor'
                  ? 'bg-orange-500 text-white shadow-sm'
                  : darkMode
                  ? 'text-slate-300 hover:bg-slate-800'
                  : 'text-stone-700 hover:bg-stone-100')
              }
            >
              ✍️ עורך
            </button>
            <button
              type="button"
              onClick={() => setMobilePane('result')}
              className={
                'min-h-11 px-1 py-2 rounded-xl text-xs font-extrabold leading-snug whitespace-normal break-words transition-all cursor-pointer ' +
                (mobilePane === 'result'
                  ? 'bg-orange-500 text-white shadow-sm'
                  : darkMode
                  ? 'text-slate-300 hover:bg-slate-800'
                  : 'text-stone-700 hover:bg-stone-100')
              }
            >
              <span className="inline-flex items-center gap-1.5"><span className="text-lg leading-none shrink-0">🍽️</span><span>מתכון ({parsedIngredients.filter((i) => !i.isGroupHeading).length})</span></span>
            </button>
          </div>
        )}

        {/* אזור עבודה ראשי מותאם למכשיר */}
        <div className={'grid gap-4 min-w-0 ' + workspaceGridClass}>
          {/* עמודת קלט מאוחדת */}
          {showEditorPane && (
            <section className={editorColClass + ' flex flex-col justify-between space-y-3 p-4 sm:p-6 rounded-[1.75rem] min-w-0 overflow-hidden ' + paperCardClass}>
              <div className="space-y-3">
                <div
                  className={
                    'flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b ' +
                    (darkMode ? 'border-slate-800' : 'border-stone-200')
                  }
                >
                  <div className="flex items-center gap-2.5">
                    <span className="w-8 h-8 rounded-xl bg-orange-500/15 text-orange-600 flex items-center justify-center text-base border border-orange-500/25">
                      ✍️
                    </span>
                    <div>
                      <h2 className={'text-sm font-black ' + labelTitleClass}>עורך מתכון מאוחד</h2>
                      <p className={'text-[11px] ' + mutedTextClass}>
                        רשום או הדבק הכל יחד — כלים, מצרכים ושלבים יחולצו לבד
                      </p>
                    </div>
                  </div>

                  {unifiedRecipeText.trim().length > 0 && (
                    <>
<button
                      type="button"
                      onClick={handleOrganizeWithAi}
                      disabled={isOrganizingAi}
                      className={
                        'px-3 py-1.5 rounded-xl border text-[11px] font-extrabold transition-colors disabled:opacity-50 cursor-pointer ' +
                        (darkMode
                          ? 'bg-orange-500/20 hover:bg-orange-500/30 text-orange-300 border-orange-500/40'
                          : 'bg-orange-100 hover:bg-orange-200 text-orange-800 border-orange-300')
                      }
                    >
                      {(isStructuringText || isOrganizingAi) ? '⏳ מסדר עם AI...' : '✨ סדר עם AI'}
                    </button>
                  {aiOrganizeFeedback && (
                    <span
                      className={
                        'text-[11px] font-bold ' +
                        (aiOrganizeFeedback.type === 'error'
                          ? 'text-red-500'
                          : darkMode
                          ? 'text-emerald-400'
                          : 'text-emerald-700')
                      }
                    >
                      {aiOrganizeFeedback.message}
                    </span>
                  )}
</>
                  )}
                </div>

                <div className={'relative border-2 px-4 py-4 sm:px-6 text-center ' + (darkMode ? 'border-[#2a9d8f]/70 shadow-[inset_0_0_0_4px_#12291f,inset_0_0_0_5.5px_rgba(232,162,180,0.55)]' : 'border-[#14532d] shadow-[inset_0_0_0_4px_#fdfaf1,inset_0_0_0_5.5px_#e8a2b4]')}>
                  <LeafMark className="absolute top-1 right-2 w-7 opacity-55 pointer-events-none" />
                  <label className={'text-lg sm:text-xl font-black block mb-2 px-10 ' + (darkMode ? 'text-emerald-100' : 'text-[#14532d]')}>שם המתכון</label>
                  <textarea
                    rows={Math.min(6, Math.max(2, Math.ceil((recipeName.length || 1) / 22)))}
                    dir="auto"
                    value={recipeName}
                    title={recipeName}
                    onChange={(e) => setRecipeName(e.target.value.replace(/\n/g, ' '))}
                    placeholder="הקלד את שם המתכון..."
                    className={'w-full px-3.5 py-3 rounded-xl border-2 text-center text-[clamp(0.875rem,4vw,1rem)] recipe-name-field font-bold resize-none break-words ' + (darkMode ? 'bg-slate-800/85 border-[#2a9d8f]/60 text-slate-100 placeholder-slate-400 focus:outline-none focus:border-[#e8a2b4]' : 'bg-[#fdfaf1] border-[#14532d]/70 text-[#173d2a] placeholder-[#14532d]/40 focus:outline-none focus:border-[#2a9d8f]')}
                  />
                </div>

                <div>
                  <label className={'text-[11px] font-bold block mb-1 ' + labelTitleClass}>
                    טקסט המתכון המלא
                  </label>
                  <textarea
                    rows={deviceType === 'mobile' ? (mobilePane === 'both' ? 6 : 11) : 16}
                    dir="auto"
                    value={unifiedRecipeText}
                    onPaste={(e) => {
                      const pasted = e.clipboardData.getData('text');
                      const el = e.currentTarget;
                      const replacesAll =
                        !unifiedRecipeText.trim() ||
                        (el.selectionStart === 0 && el.selectionEnd >= unifiedRecipeText.length);
                      if (replacesAll && pasted.trim()) {
                        // הדבקת מתכון חדש: כלים/סימונים/מטא מתאפסים, מנות נשמרות
                        const pastedTitle = cleanDetectedRecipeTitle(parseRecipeAndNotes(pasted).title || '');
                        setRecipeName(pastedTitle);
                        resetRecipeAdjustments();
                        const serv = parseServingsFromText(pasted);
                        if (serv) {
                          setOriginalServings(serv);
                          setTargetServings(serv);
                        }
                        setImportMeta({ servingsKnown: !!serv });
                      }
                    }}
                    onChange={(e) => setUnifiedRecipeText(e.target.value)}
                    placeholder="התחל לכתוב או להדביק כאן את המתכון שלך...&#10;&#10;המערכת תפריד אוטומטית מצרכים, כלים נדרשים, הכנות מראש, שלבי הכנה והערות."
                    className={
                      'w-full px-3.5 pt-4 pb-3.5 rounded-xl border text-xs sm:text-sm leading-loose ' +
                      (isEnglishDominant(unifiedRecipeText) ? 'text-left ' : 'text-right ') +
                      inputClass
                    }
                  />
                </div>
              </div>

              {hasRecipeContent && (
                <div
                  className={
                    'p-2.5 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold ' +
                    (darkMode ? 'bg-slate-800 border-slate-700 text-slate-200' : 'bg-stone-100 border-stone-200 text-stone-800')
                  }
                >
                  <span>🔍 זוהה אוטומטית:</span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="px-2 py-0.5 rounded-md bg-orange-500/20 text-orange-900 dark:text-orange-100 border border-orange-500/30 font-extrabold">
                      {countLabel(parsedIngredients.filter((i) => !i.isGroupHeading).length, 'מצרך אחד', 'מצרכים')}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-amber-500/25 text-amber-950 dark:text-amber-100 border border-amber-500/30 font-extrabold">
                      {countLabel(equipmentList.length, 'כלי אחד', 'כלים')}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-950 dark:text-emerald-100 border border-emerald-500/30 font-extrabold">
                      {countLabel(processedSteps.filter((s) => s.kind === 'step').length, 'שלב אחד', 'שלבים')}
                    </span>
                    {notesList.length > 0 && (
                      <span className="px-2 py-0.5 rounded-md bg-sky-500/20 text-sky-950 dark:text-sky-100 border border-sky-500/30 font-extrabold">
                        {countLabel(notesList.length, 'הערה אחת', 'הערות')}
                      </span>
                    )}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* עמודת מתכון מותאם ומוכן לעבודה */}
          {showResultPane && (
            <section className={resultColClass + ' space-y-4 sm:space-y-5 p-4 sm:p-7 rounded-[1.75rem] min-w-0 overflow-hidden ' + paperCardClass}>
              {!hasRecipeContent ? (
                <div
                  className={
                    'h-full min-h-[340px] flex flex-col items-center justify-center text-center p-6 rounded-2xl border ' +
                    (darkMode ? 'border-slate-700 bg-slate-800/30' : 'border-stone-300 bg-stone-50/70')
                  }
                >
                  <div className="w-16 h-16 rounded-3xl bg-gradient-to-br from-[#14532d]/20 to-[#2a9d8f]/25 border border-orange-500/30 flex items-center justify-center text-3xl mb-4 shadow-sm">
                    🍽️
                  </div>
                  <h3 className={'text-base sm:text-lg font-black mb-1.5 ' + labelTitleClass}>
                    המטבח מוכן — איזה מתכון מכינים היום?
                  </h3>
                  <p className={'text-xs sm:text-sm max-w-md leading-relaxed mb-5 ' + mutedTextClass}>
                    הקלד או הדבק מתכון בעורך, או בחר אחת מאפשרויות הייבוא המהירות למעלה. המערכת תחשב כמויות, תזהה כלים ותיצור רשימת הכנות מראש אוטומטית.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => openSmartExtractor('url', true)}
                      className={'px-4 py-2 rounded-xl border text-xs font-bold transition-all cursor-pointer '+(darkMode?'bg-slate-800 border-slate-700 hover:bg-slate-700 text-slate-100':'bg-white border-stone-300 hover:bg-stone-100 text-stone-800')}
                    >
                      🔗 ייבא מקישור
                    </button>
                    <button
                      type="button"
                      onClick={() => openSmartExtractor('image', true)}
                      className={
                        'px-4 py-2 rounded-xl border text-xs font-bold transition-all cursor-pointer ' +
                        (darkMode
                          ? 'bg-slate-800 border-slate-700 hover:bg-slate-700 text-slate-100'
                          : 'bg-white border-stone-300 hover:bg-stone-100 text-stone-800')
                      }
                    >
                      📷 סרוק תמונה
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (cookingMode) setCookingMode(false);
                        setTopPanel('vault');
                        setAppScreen('vault');
                        setTimeout(() => {
                          if (typeof window !== 'undefined') {
                            window.scrollTo({ top: 0, behavior: 'smooth' });
                          }
                        }, 80);
                      }}
                      className={
                        'px-4 py-2 rounded-xl border text-xs font-bold transition-all cursor-pointer ' +
                        (darkMode
                          ? 'bg-slate-800 border-slate-700 hover:bg-slate-700 text-slate-100'
                          : 'bg-white border-stone-300 hover:bg-stone-100 text-stone-800')
                      }
                    >
                      📚 פתח ספר מתכונים
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {/* כותרת מתכון + כמות מנות + פעולות */}
                  <div
                    className={
                      'flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b ' +
                      (darkMode ? 'border-slate-800' : 'border-stone-200')
                    }
                  >
                    <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
                      <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#14532d] to-[#2a9d8f] text-white flex items-center justify-center text-sm shadow-sm shrink-0">
                        ✨
                      </span>
                      <textarea
                        rows={Math.min(6, Math.max(2, Math.ceil((recipeName.length || 1) / 26)))}
                        dir="auto"
                        value={recipeName}
                        title={recipeName}
                        onChange={(e) => setRecipeName(e.target.value.replace(/\n/g, ' '))}
                        placeholder="הוסף שם למתכון..."
                        className={
                          'flex-1 basis-full sm:basis-auto min-w-0 w-full px-3.5 py-3 rounded-xl border-2 text-[clamp(0.95rem,4.5vw,1rem)] leading-snug recipe-name-field font-black text-center resize-none break-words ' +
                          (darkMode
                            ? 'bg-slate-800 border-[#2a9d8f]/70 text-emerald-50 shadow-[inset_0_0_0_3px_rgba(18,41,31,1),inset_0_0_0_4px_rgba(232,162,180,0.5)]'
                            : 'bg-[#fdfaf1] border-[#14532d] text-[#14532d] shadow-[inset_0_0_0_3px_#fdfaf1,inset_0_0_0_4px_#e8a2b4]')
                        }
                      />
                      {(detectedYieldText || importMeta.servingsKnown || editorServings) && (
                        <span
                          className={
                            'inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-extrabold border shrink-0 ' +
                            (darkMode
                              ? 'bg-amber-950/70 border-amber-700/70 text-amber-200'
                              : 'bg-amber-100/90 border-amber-300 text-amber-950')
                          }
                        >
                          <span>🍽️</span>
                          <span>{detectedYieldText || countLabel(importMeta.servingsKnown ? targetServings : Math.max(1, Math.round((editorServings || targetServings) * scaleFactor)), 'מנה אחת', 'מנות')}</span>
                        </span>
                      )}
                      {metaFromNotes.timeText && (
                        <span
                          className={
                            'inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-extrabold border shrink-0 ' +
                            (darkMode
                              ? 'bg-sky-950/70 border-sky-700/70 text-sky-200'
                              : 'bg-sky-100/90 border-sky-300 text-sky-950')
                          }
                        >
                          <span>⏱️</span>
                          <span>{metaFromNotes.timeText}</span>
                        </span>
                      )}
                      {metaFromNotes.sourceUrl && (
                        <a
                          href={metaFromNotes.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={metaFromNotes.sourceUrl}
                          className={
                            'inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-extrabold border shrink-0 max-w-[180px] ' +
                            (darkMode
                              ? 'bg-slate-800 border-slate-600 text-sky-300 hover:bg-slate-700'
                              : 'bg-white border-stone-300 text-sky-800 hover:bg-sky-50')
                          }
                        >
                          <span>🔗</span>
                          <span dir="ltr" className="truncate [unicode-bidi:isolate]">
                            {(() => { try { return new URL(metaFromNotes.sourceUrl).hostname.replace(/^www\./, ''); } catch { return 'מקור'; } })()}
                          </span>
                        </a>
                      )}
                    </div>

                    <div className="grid grid-cols-3 sm:flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={handleAddCurrentToGrocery}
                        className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition-colors cursor-pointer text-center"
                      >
                        + לקניות
                      </button>
                      <button
                        type="button"
                        onClick={handleShareWhatsApp}
                        className="px-3 py-1.5 rounded-xl bg-green-600 hover:bg-green-700 text-white text-xs font-bold shadow-sm transition-colors cursor-pointer text-center"
                      >
                        וואטסאפ
                      </button>
                      <button
                        type="button"
                        onClick={handleCopyRecipe}
                        className={'px-3 py-1.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer text-center ' + inputClass}
                      >
                        {copySuccess ? '✓ הועתק' : 'העתק'}
                      </button>
                    </div>
                  </div>

                  {/* 1. מצרכים מותאמים */}
                  {parsedIngredients.filter((i) => !i.isGroupHeading).length > 0 && (
                    <div className="space-y-2">
                      <h3 className={'text-lg sm:text-xl font-black flex items-center gap-2 border-b-2 pb-1.5 ' + (darkMode ? 'text-emerald-100 border-[#e8a2b4]/70' : 'text-[#14532d] border-[#e8a2b4]')}>
                        <LeafMark className="w-9" />
                        <span>מצרכים</span>
                        <span className={'text-xs font-extrabold ' + (darkMode ? 'text-emerald-200/80' : 'text-[#14532d]/70')}>(x{scaleFactor})</span>
                      </h3>
                      <ul className="space-y-1.5">
                        {parsedIngredients.map((item, idx) => {
                          const key = 'ing-' + idx;
                          if (item.isGroupHeading) {
                            return (
                              <li
                                key={key}
                                className={
                                  'px-3.5 py-2 font-extrabold text-sm sm:text-base flex items-center gap-2 mt-3 border-b-2 ' +
                                  (darkMode ? 'text-[#f4a7b9] border-[#e8a2b4]/50' : 'text-[#b04a68] border-[#e8a2b4]')
                                }
                              >
                                <LeafMark className="w-7" />
                                <span dir="auto">{item.finalDisplayText}</span>
                              </li>
                            );
                          }
                          const isChecked = !!checkedItems[key];
                          const hasMeasure = item.scaledAmount !== null;
                          const effectiveUnit = item.effectiveUnit;

                          return (
                            <li
                              key={key}
                              className={
                                'flex items-center justify-between gap-2 px-1 py-2 border-b transition-all ' +
                                (isChecked
                                  ? 'opacity-50 ' + (darkMode ? 'border-slate-700' : 'border-[#14532d]/25')
                                  : darkMode
                                  ? 'border-[#2a9d8f]/40 hover:border-[#e8a2b4]/70'
                                  : 'border-[#14532d]/45 hover:border-[#2a9d8f]')
                              }
                            >
                              <div
                                onClick={() => setCheckedItems((p) => ({ ...p, [key]: !p[key] }))}
                                className="flex items-start gap-2.5 cursor-pointer min-w-0 flex-1"
                              >
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={() => {}}
                                  className="mt-0.5 w-5 h-5 shrink-0 cursor-pointer appearance-none rounded-full border-2 border-[#14532d] bg-transparent checked:bg-[#2a9d8f] checked:border-[#14532d]"
                                />
                                <div className="min-w-0 flex-1">
                                  <div
                                    className={
                                      (cookingMode || deviceType === 'mobile' ? 'text-sm sm:text-base ' : 'text-xs sm:text-sm ') +
                                      'font-semibold break-words flex flex-wrap items-center gap-1.5 ' +
                                      (isChecked ? 'line-through' : '')
                                    }
                                  >
                                    <span dir="auto" className="min-w-0 break-words text-start [unicode-bidi:plaintext]">
                                      {renderWithFractions(item.finalDisplayText)}
                                    </span>
                                    {item.isOptional && (
                                      <span
                                        className={
                                          'inline-flex items-center px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-extrabold border ' +
                                          (darkMode
                                            ? 'bg-slate-700/90 border-slate-600 text-amber-300'
                                            : 'bg-amber-100 border-amber-300 text-amber-900')
                                        }
                                      >
                                        לא חובה
                                      </span>
                                    )}
                                  </div>
                                  {item.substitutionNote && (
                                    <div
                                      className={
                                        'text-[11px] font-semibold mt-0.5 ' +
                                        (darkMode ? 'text-emerald-400' : 'text-emerald-700')
                                      }
                                    >
                                      💡 {item.substitutionNote}
                                    </div>
                                  )}
                                </div>
                              </div>

                              <div className="shrink-0">
                                {hasMeasure && (
                          <IngredientUnitSelect
                            
                            value={effectiveUnit}
                            isOverridden={Boolean(lineUnits[idx] && lineUnits[idx] !== 'original')}
                            onChange={(u: ConversionUnit) =>
                              setLineUnits((prev) => ({ ...prev, [idx]: u }))
                            }
                            darkMode={darkMode}
                            showCountUnit={Boolean((item as { showCountUnit?: boolean }).showCountUnit)}
                          />
                        )}
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}

                  {/* הכנות מראש — מתחת למצרכים */}
                  <div className="pt-1">
                    <PrepChecklistCard
                      steps={processedSteps.filter((s) => s.kind === 'step').map((s) => s.text)}
                      ingredients={parsedIngredients.filter((i) => !i.isGroupHeading).map((i) => i.finalDisplayText)}
                      darkMode={darkMode}
                    />
                  </div>

                  {/* כלים וציוד */}
                  {equipmentList.length > 0 && (
                    <div className="space-y-2 pt-1">
                      <h3
                        className={
                          'text-xs font-black flex items-center gap-1.5 ' +
                          (darkMode ? 'text-amber-300' : 'text-amber-800')
                        }
                      >
                        <span>🧰</span>
                        <span>כלים וציוד נדרשים (חולצו אוטומטית)</span>
                      </h3>
                      <div className="flex flex-wrap gap-1.5">
                        {equipmentList.map((eq, idx) => {
                          const key = 'eq-' + idx;
                          const done = !!checkedEquipment[key];
                          return (
                            <button
                              key={key}
                              type="button"
                              onClick={() => setCheckedEquipment((p) => ({ ...p, [key]: !p[key] }))}
                              className={
                                'max-w-full whitespace-normal break-words text-start leading-relaxed px-3 py-1.5 min-h-11 rounded-2xl text-xs font-bold border transition-all cursor-pointer ' +
                                (done
                                  ? 'line-through opacity-50 ' + inputClass
                                  : darkMode
                                  ? 'bg-slate-800 border-slate-700 text-amber-200 hover:border-amber-500/50'
                                  : 'bg-amber-100/80 border-amber-300 text-amber-950 hover:bg-amber-200/70')
                              }
                            >
                              {done ? '✓ ' : ''}
                              <span dir="auto" className="break-words [unicode-bidi:plaintext]">{eq}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* 2. שלבי הכנה */}
                  {processedSteps.length > 0 && (
                    <div className="space-y-2 pt-1">
                      <h3 className={'text-lg sm:text-xl font-black flex items-center gap-2 border-b-2 pb-1.5 ' + (darkMode ? 'text-emerald-100 border-[#e8a2b4]/70' : 'text-[#14532d] border-[#e8a2b4]')}>
                        <LeafMark className="w-9" />
                        <span>אופן ההכנה</span>
                      </h3>
                      <div className="space-y-2">
                        {processedSteps.map((entry) => {
                          if (entry.kind === 'heading') {
                            return (
                              <div
                                key={entry.id}
                                className={
                                  'px-3.5 py-2 font-extrabold text-sm sm:text-base flex items-center gap-2 mt-3 border-b-2 ' +
                                  (darkMode ? 'text-[#f4a7b9] border-[#e8a2b4]/50' : 'text-[#b04a68] border-[#e8a2b4]')
                                }
                              >
                                <span>{getHeadingBadgeIcon(entry.title)}</span>
                                <span dir="auto">{entry.title}</span>
                              </div>
                            );
                          }

                          const stepKey = entry.id;
                          const isChecked = !!checkedItems[stepKey];

                          return (
                            <div
                              key={entry.id}
                              className={
                                'px-1 py-2.5 border-b transition-all ' +
                                (isChecked
                                  ? 'opacity-50 ' + (darkMode ? 'border-slate-700' : 'border-[#14532d]/25')
                                  : darkMode
                                  ? 'border-[#2a9d8f]/40'
                                  : 'border-[#14532d]/45')
                              }
                            >
                              <div
                                onClick={() => setCheckedItems((p) => ({ ...p, [stepKey]: !p[stepKey] }))}
                                className="flex items-start gap-2.5 cursor-pointer"
                              >
                                <span dir="ltr" className={'text-base font-black shrink-0 mt-0.5 min-w-7 text-center [unicode-bidi:isolate] ' + (darkMode ? 'text-emerald-100' : 'text-[#14532d]')}>
                                  {entry.stepNumber}.
                                </span>
                                <p
                                  dir="auto"
                                  className={
                                    (cookingMode || deviceType === 'mobile' ? 'text-sm sm:text-base ' : 'text-xs sm:text-sm ') +
                                    'leading-relaxed break-words min-w-0 flex-1 text-start [unicode-bidi:plaintext] ' +
                                    (isChecked ? 'line-through' : '')
                                  }
                                >
                                  {renderWithFractions(entry.text)}
                                </p>
                              </div>

                              {entry.airFryer && (
                                <div
                                  className={
                                    'mt-2 mr-8 px-3 py-1.5 rounded-lg border text-[11px] font-bold ' +
                                    (darkMode
                                      ? 'bg-emerald-950/70 border-emerald-700 text-emerald-300'
                                      : 'bg-emerald-50 border-emerald-300 text-emerald-900')
                                  }
                                >
                                  💨 {entry.airFryer.summary}
                                </div>
                              )}

                              {cookingMode && entry.timers.length > 0 && (
                                <div className="mt-2.5 mr-8 flex flex-wrap items-center gap-2">
                                  {entry.timers.map((tm) => {
                                    const activeMatch = activeTimers.find((t) => t.id === tm.id);
                                    const validOptions = getReminderOptionsForSeconds(tm.seconds);
                                    const defaultRem = getLogicalDefaultReminderMinutes(tm.seconds);
                                    const rawPref = activeMatch
                                      ? activeMatch.reminderMinutes
                                      : stepReminderPrefs[tm.id] ?? defaultRem;
                                    const selectedReminder = validOptions.some((o) => o.value === rawPref)
                                      ? rawPref
                                      : 0;

                                    if (activeMatch) {
                                      const isDone = activeMatch.remainingSeconds === 0;
                                      return (
                                        <div
                                          key={tm.id}
                                          className={
                                            'inline-flex flex-wrap items-center gap-2 px-3 py-2 rounded-xl border-2 text-xs shadow-xs ' +
                                            (isDone
                                              ? 'bg-red-500/15 border-red-500 text-red-700 dark:text-red-300'
                                              : darkMode
                                              ? 'bg-slate-900 border-amber-500/70 text-amber-200'
                                              : 'bg-amber-100/90 border-amber-400 text-amber-950')
                                          }
                                        >
                                          <span className="font-black flex items-center gap-1.5">
                                            <span>{activeMatch.isRunning ? '⏱️' : isDone ? '⏰' : '⏸️'}</span>
                                            <span>{tm.label}:</span>
                                            <span
                                              dir="ltr"
                                              className="font-mono text-sm px-1.5 py-0.5 rounded bg-black/10 dark:bg-white/10 font-black"
                                            >
                                              {formatCountdownClock(activeMatch.remainingSeconds)}
                                            </span>
                                          </span>

                                          <div className="flex flex-wrap items-center gap-1.5">
                                            {!isDone && (
                                              <button
                                                type="button"
                                                onClick={() => handleToggleTimerById(tm.id)}
                                                className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-extrabold text-[11px] shadow-2xs cursor-pointer"
                                              >
                                                {activeMatch.isRunning ? '⏸️ השהה' : '▶️ המשך'}
                                              </button>
                                            )}

                                            <button
                                              type="button"
                                              onClick={() => handleResetTimerById(tm.id)}
                                              className={
                                                'px-2.5 py-1 rounded-lg border font-bold text-[11px] cursor-pointer ' +
                                                (darkMode
                                                  ? 'bg-slate-800 border-slate-600 text-slate-200 hover:bg-slate-700'
                                                  : 'bg-white border-amber-300 text-stone-800 hover:bg-amber-50')
                                              }
                                            >
                                              🔄 איפוס
                                            </button>

                                            <button
                                              type="button"
                                              onClick={() => handleRemoveTimerById(tm.id)}
                                              className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-extrabold text-[11px] shadow-2xs cursor-pointer"
                                            >
                                              ✕ סגור טיימר
                                            </button>
                                          </div>

                                          {validOptions.length > 1 && (
                                            <label className="flex items-center gap-1 text-[11px] font-semibold">
                                              <span>🔔</span>
                                              <select
                                                value={selectedReminder}
                                                onChange={(e) => {
                                                  const val = Number(e.target.value);
                                                  setStepReminderPrefs((prev) => ({ ...prev, [tm.id]: val }));
                                                  setActiveTimers((prev) =>
                                                    prev.map((t) =>
                                                      t.id === tm.id
                                                        ? { ...t, reminderMinutes: val, earlyAlertTriggered: false }
                                                        : t
                                                    )
                                                  );
                                                }}
                                                className={
                                                  'px-1.5 py-0.5 rounded-md border text-[11px] ' +
                                                  (darkMode
                                                    ? 'bg-slate-900 border-slate-600 text-white'
                                                    : 'bg-white border-amber-300 text-stone-900')
                                                }
                                              >
                                                {validOptions.map((opt) => (
                                                  <option key={opt.value} value={opt.value}>
                                                    {opt.label}
                                                  </option>
                                                ))}
                                              </select>
                                            </label>
                                          )}
                                        </div>
                                      );
                                    }

                                    return (
                                      <div
                                        key={tm.id}
                                        className={
                                          'inline-flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-xl border text-xs ' +
                                          (darkMode
                                            ? 'bg-amber-950/60 border-amber-700 text-amber-200'
                                            : 'bg-amber-50 border-amber-300 text-amber-950')
                                        }
                                      >
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleStartTimer(tm.id, tm.label, tm.seconds, entry.stepNumber)
                                          }
                                          className="font-extrabold hover:underline flex items-center gap-1 cursor-pointer"
                                        >
                                          ⏱️ הפעל טיימר: {tm.label}
                                        </button>

                                        {validOptions.length > 1 && (
                                          <>
                                            <span className="opacity-40">|</span>
                                            <label className="flex items-center gap-1 text-[11px] font-semibold">
                                              <span>🔔 תזכורת:</span>
                                              <select
                                                value={selectedReminder}
                                                onChange={(e) =>
                                                  setStepReminderPrefs((prev) => ({
                                                    ...prev,
                                                    [tm.id]: Number(e.target.value),
                                                  }))
                                                }
                                                className={
                                                  'px-1.5 py-0.5 rounded-md border text-[11px] ' +
                                                  (darkMode
                                                    ? 'bg-slate-900 border-slate-600 text-white'
                                                    : 'bg-white border-amber-300 text-stone-900')
                                                }
                                              >
                                                {validOptions.map((opt) => (
                                                  <option key={opt.value} value={opt.value}>
                                                    {opt.label}
                                                  </option>
                                                ))}
                                              </select>
                                            </label>
                                          </>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* הערות וטיפים */}
                  {notesList.length > 0 && (
                    <div
                      className={
                        'p-3 rounded-xl border space-y-1 ' +
                        (darkMode
                          ? 'bg-amber-950/40 border-amber-700/60 text-amber-200'
                          : 'bg-amber-50 border-amber-300 text-amber-950')
                      }
                    >
                      <div className="text-xs font-extrabold">💡 הערות וטיפים</div>
                      <ul className="list-disc list-inside text-xs space-y-0.5">
                        {notesList.map((n, i) => (
                          <li key={i} dir="auto" className="break-words text-start [unicode-bidi:plaintext] [overflow-wrap:anywhere]">
                            {renderNoteText(n)}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              )}
            </section>
          )}
        </div>

                  </>
        )}
      </div>

      {/* מגירת רשימת קניות חכמה עם אישור לפני מחיקה */}
      <SmartGroceryDrawer
        isOpen={isGroceryOpen}
        onClose={() => setIsGroceryOpen(false)}
        darkMode={darkMode}
        recipes={groceryRecipes}
        currentRecipeTitle={recipeName.trim() || liveParsed.title || ''}
        currentRecipeIngredientCount={parsedIngredients.filter((i) => !i.isGroupHeading).length}
        onAddCurrentRecipe={hasRecipeContent ? handleAddCurrentToGrocery : undefined}
        onRemoveRecipe={(id) => {
          const target = groceryRecipes.find((r) => r.id === id);
          askConfirm({
            title: 'הסרת מתכון מרשימת הקניות',
            message: 'להסיר את "' + (target?.title || 'המתכון') + '" מרשימת הקניות?',
            confirmLabel: 'כן, הסר',
            danger: true,
            onConfirm: () => persistGroceryRecipes(groceryRecipes.filter((r) => r.id !== id)),
          });
        }}
        onClearAllRecipes={(onConfirmed) => {
          askConfirm({
            title: 'ניקוי כל רשימת הקניות',
            message: 'האם למחוק את כל המתכונים והמצרכים מרשימת הקניות?',
            confirmLabel: 'כן, נקה הכל',
            danger: true,
            onConfirm: () => {
              persistGroceryRecipes([]);
              onConfirmed?.();
            },
          });
        }}
      />

      {/* חלון אישור מרכזי (Confirmation Dialog) לפעולות חשובות */}
      {confirmDialog && (
        <div
          dir="rtl"
          role="dialog" aria-modal="true" aria-label={confirmDialog.title} className="layer-confirm fixed inset-0 flex items-center justify-center bg-black/70 p-3 sm:p-4"
          onClick={() => setConfirmDialog(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={
              'w-full max-w-md max-h-[calc(100dvh-1.5rem)] overflow-y-auto modal-scroll rounded-2xl border-2 p-5 shadow-2xl space-y-4 ' +
              (darkMode ? 'bg-slate-900 border-slate-700 text-slate-100' : 'bg-white border-stone-200 text-stone-900')
            }
          >
            <div className="flex items-start gap-3">
              <div
                className={
                  'w-10 h-10 rounded-xl flex items-center justify-center text-xl shrink-0 ' +
                  (confirmDialog.danger ? 'bg-red-500/15 text-red-600' : 'bg-amber-500/15 text-amber-600')
                }
              >
                {confirmDialog.danger ? '⚠️' : '❓'}
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-black">{confirmDialog.title}</h3>
                <p className={'text-xs mt-1 leading-relaxed ' + mutedTextClass}>{confirmDialog.message}</p>
              </div>
            </div>

            <div className="flex items-stretch gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDialog(null)}
                className={
                  'flex-1 min-h-12 px-4 py-3 rounded-xl text-sm font-extrabold border-2 cursor-pointer ' +
                  (darkMode
                    ? 'bg-slate-800 border-slate-500 text-slate-100 hover:bg-slate-700'
                    : 'bg-stone-100 border-stone-400 text-stone-800 hover:bg-stone-200')
                }
              >
                ביטול
              </button>
              <button
                type="button"
                autoFocus
                onClick={() => {
                  const fn = confirmDialog.onConfirm;
                  setConfirmDialog(null);
                  fn();
                }}
                className={
                  'flex-1 min-h-12 px-4 py-3 rounded-xl text-sm font-extrabold text-white shadow-sm cursor-pointer ' +
                  (confirmDialog.danger
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'bg-gradient-to-r from-[#14532d] to-[#2a9d8f] hover:from-[#14532d] hover:to-[#2a9d8f]')
                }
              >
                {confirmDialog.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
          {/* הודעה קופצת אוטומטית ל-5 שניות בהפעלה / השהיה / סגירת טיימר */}
      <TimerActionToast
        message={timerToast}
        type={timerToastType}
        onClose={() => setTimerToast(null)}
      />

      {/* חלונית קופצת בסיום טיימר עם כפתור אישור וסגירה */}
      <TimerFinishedModal
        finishedTimers={finishedModalTimers}
        onConfirmAndCloseTimer={handleConfirmFinishedTimer}
      />
      {/* הודעה קופצת (Toast Notification) לשמירה ומחיקה מספר המתכונים */}
      {vaultToast && (
        <div
          dir="rtl"
          role="status"
          aria-live="polite"
          className="layer-toast fixed bottom-5 left-1/2 -translate-x-1/2 w-[92%] max-w-xl px-4 py-3.5 rounded-2xl shadow-2xl border flex items-center justify-between gap-3 transition-all animate-bounce"
          style={{
            animationIterationCount: 1,
            backgroundColor:
              vaultToast.type === 'save'
                ? darkMode
                  ? '#064e3b'
                  : '#ecfdf5'
                : darkMode
                ? '#7f1d1d'
                : '#fef2f2',
            borderColor:
              vaultToast.type === 'save'
                ? darkMode
                  ? '#10b981'
                  : '#34d399'
                : darkMode
                ? '#f87171'
                : '#fca5a5',
            color:
              vaultToast.type === 'save'
                ? darkMode
                  ? '#ecfdf5'
                  : '#065f46'
                : darkMode
                ? '#fef2f2'
                : '#991b1b',
          }}
        >
          <div className="flex items-center gap-2.5 text-xs sm:text-sm font-extrabold leading-snug">
            <span className="text-lg shrink-0">
              {vaultToast.type === 'save' ? '✅' : '🗑️'}
            </span>
            <span>{vaultToast.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setVaultToast(null)}
            aria-label="סגור הודעה"
            className="text-xs font-black opacity-70 hover:opacity-100 px-1.5 py-0.5 rounded-lg cursor-pointer shrink-0"
          >
            ✕
          </button>
        </div>
      )}

      {/* אייקון מרחף להגדרות מתכון (מופיע אך ורק במסך הבישול) */}
      {appScreen === 'cook' && (
        <>
          {/* סרגל תחתון מרחף — תמונה 3 */}
          <nav
            dir="rtl"
            aria-label="פעולות מתכון"
            className="layer-bottom-bar fixed bottom-0 inset-x-0 border-t-2 border-[#14532d]/70 bg-[#fdfaf1]/98 px-2 pt-1.5 bottom-bar-safe sm:px-4 sm:pt-2.5 shadow-[0_-10px_28px_-18px_rgba(20,83,45,0.55),inset_0_1px_0_rgba(232,162,180,0.8)]"
          >
            <div className="max-w-5xl mx-auto grid grid-cols-2 sm:flex items-stretch gap-1.5 sm:gap-3">
              <button
                type="button"
                disabled={!hasRecipeContent}
                onClick={openSaveToBookModal}
                className="flex-1 min-w-0 min-h-11 px-1.5 py-1.5 sm:px-3 sm:py-2.5 rounded-full bg-[#14532d] hover:bg-[#0e3d21] disabled:opacity-40 text-white font-extrabold text-[clamp(0.72rem,3.6vw,0.875rem)] shadow-md transition-all active:scale-95 cursor-pointer leading-tight"
              >
                📚 שמירה בספר המתכונים
              </button>
              <button
                type="button"
                onClick={() => setIsGroceryOpen(true)}
                className={"flex-1 min-w-0 min-h-11 px-1.5 py-1.5 sm:px-3 sm:py-2.5 rounded-full font-extrabold " + (darkMode ? "bg-[#8e3a56] hover:bg-[#a34463] text-[#ffe9f0] border border-[#e8a2b4]/60 " : "bg-[#f4a7b9] hover:bg-[#ef93aa] text-[#5b1f30] ") + " text-[clamp(0.72rem,3.6vw,0.875rem)] shadow-md transition-all active:scale-95 cursor-pointer leading-tight"}
              >
                🛒 רשימת קניות{groceryRecipes.length > 0 ? ' (' + groceryRecipes.length + ')' : ''}
              </button>
              <button
                type="button"
                onClick={handleToggleCookingMode}
                className={
                  'flex-1 min-w-0 min-h-11 px-1.5 py-1.5 sm:px-3 sm:py-2.5 rounded-full font-extrabold text-[clamp(0.72rem,3.6vw,0.875rem)] shadow-md transition-all active:scale-95 cursor-pointer leading-tight ' +
                  (cookingMode ? 'bg-[#14532d] text-white ring-2 ring-[#2a9d8f]' : 'bg-[#2a9d8f] hover:bg-[#238578] text-white')
                }
              >
                👨‍🍳 {cookingMode ? 'מצב בישול פעיל' : 'מצב בישול'}
              </button>
              <button
                type="button"
                onClick={() => setIsCookSettingsOpen((prev) => !prev)}
                aria-label="המרות ועוד"
                className="flex-1 min-w-0 min-h-11 px-1.5 py-1.5 sm:px-3 sm:py-2.5 rounded-full bg-[#fdfaf1] hover:bg-[#f3ecd9] border-2 border-[#14532d] text-[#14532d] font-extrabold text-[clamp(0.72rem,3.6vw,0.875rem)] shadow-md transition-all active:scale-95 cursor-pointer leading-tight flex items-center justify-center gap-1.5 flex-wrap"
              >
                <span>⚙️</span>
                <span>המרות ועוד</span>
                {(scaleFactor !== 1 || dietMode !== 'none' || convertToGrams || measureSystem !== 'metric' || tempUnit !== 'C' || showAirFryer) && (
                  <span className="px-1.5 py-0.5 rounded-full bg-[#f4a7b9]/60 text-[10px] font-black">
                    {scaleFactor !== 1 ? 'x' + scaleFactor : 'פעיל'}
                  </span>
                )}
              </button>
            </div>
          </nav>

          {isCookSettingsOpen && (
            <div
              dir="rtl"
              onClick={() => setIsCookSettingsOpen(false)}
              className="layer-conversions fixed inset-0 bg-black/65 flex items-end sm:items-center justify-center p-2 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))] sm:p-4"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className={
                  'w-full max-w-2xl max-h-[calc(100dvh-1rem)] sm:max-h-[92dvh] overflow-y-auto overscroll-contain modal-scroll [touch-action:pan-y] [-webkit-overflow-scrolling:touch] p-4 sm:p-6 rounded-[1.75rem] border-2 shadow-2xl space-y-4 ' +
                  (darkMode
                    ? 'bg-[#12291f] border-[#2a9d8f]/70 text-[#f5eedd] shadow-[inset_0_0_0_3px_#12291f,inset_0_0_0_4px_rgba(232,162,180,0.5)]'
                    : 'bg-[#fdfaf1] border-[#14532d] text-[#173d2a] shadow-[inset_0_0_0_3px_#fdfaf1,inset_0_0_0_4px_#e8a2b4]')
                }
              >
                {/* כותרת חלונית ההגדרות המרחפת */}
                <div className={'sticky -top-4 sm:-top-6 z-10 -mx-4 sm:-mx-6 px-4 sm:px-6 pt-4 sm:pt-6 -mt-4 sm:-mt-6 flex flex-wrap items-center justify-between gap-x-2 gap-y-2 pb-2.5 border-b border-[#e8a2b4]/60 ' + (darkMode ? 'bg-[#12291f]' : 'bg-[#fdfaf1]')}>
                  <div className="flex items-center gap-2">
                    <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#14532d] to-[#2a9d8f] text-white flex items-center justify-center text-base shadow-xs">
                      ⚙️
                    </span>
                    <div>
                      <h3 className="text-sm sm:text-base font-black">המרות ועוד</h3>
                      <p className={'text-[11px] ' + mutedTextClass}>
                        השינויים חלים מיד על המצרכים ושלבי ההכנה
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={resetAllAdjustments}
                      className={
                        'px-3 py-1.5 rounded-xl text-[11px] font-bold border cursor-pointer whitespace-nowrap shrink-0 min-h-11 ' +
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
                        'w-11 h-11 rounded-xl border font-black text-xs flex items-center justify-center cursor-pointer shrink-0 ' +
                        (darkMode
                          ? 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                          : 'bg-stone-100 border-stone-300 text-stone-700 hover:bg-stone-200')
                      }
                    >
                      ✕
                    </button>
                  </div>
                </div>

                {/* פעולות מהירות למתכון */}
<div className={'p-3 rounded-2xl border space-y-2 '+(darkMode?'bg-slate-800/70 border-slate-700':'bg-amber-50/60 border-amber-200/80')}>
<div className='flex items-center justify-between'>
<span className='text-xs font-black'>⚡ פעולות מהירות למתכון</span>
<button type='button' onClick={()=>{setIsCookSettingsOpen(false);setIsGroceryOpen(true);}} className={'px-2.5 py-1 rounded-lg text-[11px] font-extrabold border cursor-pointer '+(darkMode?'bg-slate-900 border-slate-700 text-amber-300 hover:bg-slate-700':'bg-white border-stone-300 text-stone-800 hover:bg-stone-100')}>🛒 רשימת קניות ({groceryRecipes.length})</button>
</div>
<div className='grid grid-cols-2 sm:grid-cols-4 gap-2'>
<button type='button' disabled={hasRecipeContent===false} onClick={openSaveToBookModal} className='py-2 px-2 rounded-xl bg-gradient-to-r from-[#14532d] to-[#2a9d8f] hover:from-[#14532d] hover:to-[#2a9d8f] disabled:opacity-40 text-white text-xs font-extrabold shadow-xs transition-colors cursor-pointer text-center'>📚 שמור בספר</button>
<button type='button' disabled={hasRecipeContent===false} onClick={()=>{handleAddCurrentToGrocery();setIsCookSettingsOpen(false);}} className='py-2 px-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-extrabold shadow-xs transition-colors cursor-pointer text-center'>+ לקניות</button>
<button type='button' disabled={hasRecipeContent===false} onClick={handleShareWhatsApp} className='py-2 px-2 rounded-xl bg-green-600 hover:bg-green-700 disabled:opacity-40 text-white text-xs font-extrabold shadow-xs transition-colors cursor-pointer text-center'>וואטסאפ</button>
<button type='button' disabled={hasRecipeContent===false} onClick={handleCopyRecipe} className={'py-2 px-2 rounded-xl border disabled:opacity-40 text-xs font-extrabold transition-colors cursor-pointer text-center '+inputClass}>{copySuccess?'✓ הועתק':'📋 העתק'}</button>
</div>
</div>
{/* המרת מידות לכל המצרכים — עבר מהחלק העליון ל"המרות ועוד" */}
                {parsedIngredients.filter((i) => !i.isGroupHeading).length > 0 && (
                  <GlobalUnitBar
                    globalUnit={globalUnit}
                    onChangeGlobalUnit={(u) => {
                      setGlobalUnit(u);
                      if (u === 'original') setLineUnits({});
                    }}
                    hasOverrides={hasUnitOverrides}
                    onResetAll={() => {
                      setGlobalUnit('original');
                      setLineUnits({});
                    }}
                    darkMode={darkMode}
                  />
                )}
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
                      {scaleFactor !== 1 && (
                        <button type="button" onClick={() => applyCookScaleMultiplier(1)} className={'ms-auto px-2.5 min-h-11 rounded-lg text-[11px] font-bold border cursor-pointer ' + (darkMode ? 'bg-slate-900 border-slate-700 text-slate-200' : 'bg-white border-stone-300 text-stone-700')}>
                          אפס מכפיל
                        </button>
                      )}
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
                              'min-w-11 min-h-11 px-2.5 py-1.5 rounded-xl text-xs font-extrabold border transition-all cursor-pointer ' +
                              (isActive
                                ? 'bg-gradient-to-r from-[#14532d] to-[#2a9d8f] text-white border-orange-500 shadow-xs'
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
                        type="text"
                        inputMode="decimal"
                        value={customScale}
                        onChange={(e) => {
                          // הקלדה בלבד, בלי החלה מיידית: 999 לא יהפוך ל-x9 בדרך
                          if (/^-?\d*[.,]?\d*$/.test(e.target.value)) {
                            setCustomScale(e.target.value);
                            setCustomScaleError('');
                          }
                        }}
                        onBlur={() => {
                          const raw = customScale.trim().replace(',', '.');
                          if (!raw || raw === '-' || raw === '.') { setCustomScale(String(scaleFactor)); return; }
                          const parsed = parseFloat(raw);
                          if (!Number.isFinite(parsed)) {
                            setCustomScaleError('המכפיל צריך להיות מספר, למשל 0.5 או 2');
                            return;
                          }
                          if (parsed === 0) {
                            setCustomScaleError('המכפיל לא יכול להיות אפס — צריך מספר גדול מאפס, למשל 0.5, 1 או 2');
                            return;
                          }
                          if (parsed < 0) {
                            setCustomScaleError('המכפיל לא יכול להיות שלילי — צריך מספר גדול מאפס, למשל 0.5, 1 או 2');
                            return;
                          }
                          if (parsed < 0.1) { setCustomScaleError('המכפיל המינימלי הוא 0.1'); return; }
                          if (parsed > 50) {
                            setCustomScaleError('המכפיל המקסימלי הוא 50 — הערך שהוזן גדול מדי, נסה עד 50');
                            return;
                          }
                          setCustomScaleError('');
                          setScaleFactor(parsed);
                          setCustomScale(String(parsed));
                          setTargetServings(Math.max(1, Math.round(originalServings * parsed)));
                        }}
                        onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                        aria-label="מכפיל מותאם אישית"
                        dir="ltr"
                        className={'w-16 px-2 py-1.5 rounded-xl border text-xs font-extrabold text-center [unicode-bidi:isolate] ' + inputClass}
                      />
                    </div>
                    {customScaleError && (
                      <div dir="rtl" className="text-[11px] font-bold text-red-500">{customScaleError}</div>
                    )}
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
                    >
                    <option value="none">רגיל (ללא שינוי)</option>
                    <option value="vegan">טבעוני (ללא ביצים וחלב)</option>
                    <option value="gluten-free">ללא גלוטן</option>
                    <option value="dairy-free">ללא לקטוז / חלב</option>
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
                            ? 'bg-gradient-to-r from-[#14532d] to-[#2a9d8f] text-white border-orange-500 shadow-xs'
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
                            ? 'bg-gradient-to-r from-[#14532d] to-[#2a9d8f] text-white border-orange-500 shadow-xs'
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
                            ? 'bg-gradient-to-r from-[#14532d] to-[#2a9d8f] text-white border-orange-500 shadow-xs'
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

          {isSaveBookModalOpen && (
            <div
              dir="rtl"
              onClick={() => setIsSaveBookModalOpen(false)}
              className="layer-save fixed inset-0 bg-black/65 flex items-end sm:items-center justify-center p-2 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))] sm:p-4"
            >
              <form
                onSubmit={handleSubmitSaveBookModal}
                onClick={(e) => e.stopPropagation()}
                className={
                  'w-full max-w-lg max-h-[calc(100dvh-1rem)] sm:max-h-[92dvh] overflow-y-auto overscroll-contain modal-scroll [touch-action:pan-y] [-webkit-overflow-scrolling:touch] p-4 sm:p-6 rounded-[1.75rem] border-2 shadow-2xl space-y-4 ' +
                  (darkMode
                    ? 'bg-[#12291f] border-[#2a9d8f]/70 text-[#f5eedd] shadow-[inset_0_0_0_3px_#12291f,inset_0_0_0_4px_rgba(232,162,180,0.5)]'
                    : 'bg-[#fdfaf1] border-[#14532d] text-[#173d2a] shadow-[inset_0_0_0_3px_#fdfaf1,inset_0_0_0_4px_#e8a2b4]')
                }
              >
                <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-stone-500/15">
                  <div className="flex items-center gap-2">
                    <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#14532d] to-[#2a9d8f] text-white flex items-center justify-center text-base shadow-xs">
                      📚
                    </span>
                    <div>
                      <h3 className="text-sm sm:text-base font-black">שמירת מתכון בספר המתכונים</h3>
                      <p className={'text-[11px] ' + mutedTextClass}>
                        הגדר שם, קטגוריה ותת-קטגוריה לשמירה בספר
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setIsSaveBookModalOpen(false)}
                    aria-label="סגור חלונית שמירה"
                    className={
                      'w-11 h-11 shrink-0 rounded-xl border font-black text-xs flex items-center justify-center cursor-pointer ' +
                      (darkMode
                        ? 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                        : 'bg-stone-100 border-stone-300 text-stone-700 hover:bg-stone-200')
                    }
                  >
                    ✕
                  </button>
                </div>

                {saveValidationError && (
                  <div className="p-2.5 rounded-xl bg-red-500/15 border border-red-500/40 text-red-600 dark:text-red-300 text-xs font-bold">
                    ⚠️ {saveValidationError}
                  </div>
                )}

                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-extrabold mb-1">שם המתכון</label>
                    <input
                      type="text"
                      dir="auto"
                      value={saveModalTitle}
                      onChange={(e) => setSaveModalTitle(e.target.value)}
                      placeholder="הקלד שם למתכון..."
                      className={
                        'w-full px-3.5 py-2 rounded-xl border text-xs font-bold ' +
                        inputClass +
                        (missingSaveFields.name ? ' border-red-500 ring-1 ring-red-500' : '')
                      }
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-extrabold mb-1">קטגוריה ראשית</label>
                      <select
                        value={saveModalCategory}
                        onChange={(e) => {
                          const nextCat = e.target.value;
                          setSaveModalCategory(nextCat);
                          const firstSub =
                            (DEFAULT_CATEGORIES[nextCat] && DEFAULT_CATEGORIES[nextCat][0]) || 'כללי';
                          setSaveModalSubCategory(firstSub);
                        }}
                        className={
                          'w-full px-3 py-2 rounded-xl border text-xs font-bold ' +
                          inputClass +
                          (missingSaveFields.category ? ' border-red-500 ring-1 ring-red-500' : '')
                        }
                      >
                        {Array.from(
                          new Set([
                            ...Object.keys(DEFAULT_CATEGORIES),
                            ...savedRecipes.map((r) => r.category).filter(Boolean),
                          ])
                        ).map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={saveModalCustomCategory}
                        onChange={(e) => setSaveModalCustomCategory(e.target.value)}
                        placeholder="או הקלד קטגוריה חדשה..."
                        className={'w-full mt-1.5 px-3 py-1.5 rounded-xl border text-xs ' + inputClass}
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-extrabold mb-1">תת-קטגוריה</label>
                      <select
                        value={saveModalSubCategory}
                        onChange={(e) => setSaveModalSubCategory(e.target.value)}
                        className={
                          'w-full px-3 py-2 rounded-xl border text-xs font-bold ' +
                          inputClass +
                          (missingSaveFields.subCategory ? ' border-red-500 ring-1 ring-red-500' : '')
                        }
                      >
                        {Array.from(
                          new Set([
                            ...(DEFAULT_CATEGORIES[saveModalCustomCategory.trim() || saveModalCategory] || ['כללי']),
                            ...savedRecipes
                              .filter((r) => r.category === (saveModalCustomCategory.trim() || saveModalCategory))
                              .map((r) => r.subCategory)
                              .filter(Boolean),
                          ])
                        ).map((sub) => (
                          <option key={sub} value={sub}>
                            {sub}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={saveModalCustomSubCategory}
                        onChange={(e) => setSaveModalCustomSubCategory(e.target.value)}
                        placeholder="או הקלד תת-קטגוריה חדשה..."
                        className={'w-full mt-1.5 px-3 py-1.5 rounded-xl border text-xs ' + inputClass}
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setSaveModalFavorite((prev) => !prev)}
                    className={
                      'w-full py-2.5 px-3.5 rounded-xl border text-xs font-extrabold flex items-center justify-center gap-2 transition-all cursor-pointer ' +
                      (saveModalFavorite
                        ? 'bg-gradient-to-r from-[#14532d] to-[#2a9d8f] border-amber-500 text-white shadow-xs'
                        : darkMode
                        ? 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                        : 'bg-stone-50 border-stone-300 text-stone-700 hover:bg-stone-100')
                    }
                  >
                    <span>{saveModalFavorite ? '⭐' : '☆'}</span>
                    <span>{saveModalFavorite ? 'מסומן כמועדף (כוכב)' : 'סמן מתכון זה כמועדף (כוכב)'}</span>
                  </button>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-500/15">
                  <button
                    type="button"
                    onClick={() => setIsSaveBookModalOpen(false)}
                    className={
                      'px-4 py-2 rounded-xl text-xs font-bold border cursor-pointer ' +
                      (darkMode
                        ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                        : 'bg-stone-100 border-stone-300 text-stone-700 hover:bg-stone-200')
                    }
                  >
                    ביטול
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-xl bg-gradient-to-r from-[#14532d] to-[#2a9d8f] hover:from-[#14532d] hover:to-[#2a9d8f] text-white text-xs font-extrabold shadow-sm cursor-pointer"
                  >
                    💾 שמור בספר המתכונים
                  </button>
                </div>
              </form>
            </div>
          )}
        </>
      )}

    </main>
  );
}
