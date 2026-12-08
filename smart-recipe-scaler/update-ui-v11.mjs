import fs from 'fs';
import path from 'path';

const rootDir = process.cwd();
if (!fs.existsSync(path.join(rootDir, 'package.json'))) {
  console.error('❌ לא נמצא package.json. הרץ מתוך תיקיית smart-recipe-scaler.');
  process.exit(1);
}

const pagePath = path.join(rootDir, 'app', 'page.tsx');
let pageCode = fs.readFileSync(pagePath, 'utf8');

// 1. הסרת ייבוא של SyncBackupBar ו-CloudSyncManager
pageCode = pageCode.replace(/import SyncBackupBar from '@\/components\/SyncBackupBar';\r?\n/g, '');
pageCode = pageCode.replace(/import CloudSyncManager from '@\/components\/CloudSyncManager';\r?\n/g, '');

// 2. עדכון ה-State של topPanel והוספת מצב חיבור לאינטרנט + Refs לגלילה
pageCode = pageCode.replace(
  /const \[topPanel, setTopPanel\] = useState<'none' \| 'vault' \| 'sync'>\('none'\);/,
  `const [topPanel, setTopPanel] = useState<'none' | 'vault'>('none');
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const extractorSectionRef = React.useRef<HTMLElement | null>(null);
  const urlInputRef = React.useRef<HTMLInputElement | null>(null);`
);

// 3. הוספת האזנה בזמן אמת לחיבור לאינטרנט (Online / Offline)
const onlineEffectCode = `  // ניטור בזמן אמת של חיבור לאינטרנט וסטטוס סנכרון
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

`;

if (!pageCode.includes('navigator.onLine')) {
  pageCode = pageCode.replace(
    /\/\/ סנכרון מחלקת dark על אלמנט ה-HTML/,
    onlineEffectCode + '  // סנכרון מחלקת dark על אלמנט ה-HTML'
  );
}

// 4. הוספת תגית חיווי קומפקטית של סנכרון / חיבור לאינטרנט בכותרת העליונה
const syncStatusBadgeCode = `                <span
                  title={isOnline ? 'מחובר לאינטרנט — הנתונים מסונכרנים' : 'אין חיבור לאינטרנט — לא מסונכרן'}
                  className={
                    'inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-bold border ' +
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
                  <span>{isOnline ? 'מסונכרן (מחובר לאינטרנט)' : 'לא מסונכרן (אין אינטרנט)'}</span>
                </span>`;

if (!pageCode.includes('מסונכרן (מחובר לאינטרנט)')) {
  pageCode = pageCode.replace(
    /(<span>\{deviceBadgeInfo\.label\}<\/span>\s*<\/span>)/,
    '$1\n' + syncStatusBadgeCode
  );
}

// 5. הסרת כפתור "סנכרון וגיבוי" מהסרגל העליון
pageCode = pageCode.replace(
  /\s*<button\s+type="button"\s+onClick=\{\(\) => setTopPanel\(\(p\) => \(p === 'sync' \? 'none' : 'sync'\)\)\}[\s\S]*?<\/button>/,
  ''
);

// 6. הסרת פאנל הסנכרון/גיבוי מכל תצורה קיימת
pageCode = pageCode.replace(
  /\s*\{\!cookingMode && topPanel === 'sync' && \([\s\S]*?\)\}/,
  ''
);

// 7. שדרוג פתיחת הייבוא: יציאה ממצב בישול במידת הצורך + גלילה חלקה למעלה
const oldToggleExtractorRegex =
  /const toggleExtractor = \(mode: 'url' \| 'image' \| 'text'\) => \{\s*setExtractFeedback\(null\);\s*setActiveExtractor\(\(prev\) => \(prev === mode \? 'none' : mode\)\);\s*\};/;

const newExtractorHandlers = `const openSmartExtractor = (mode: 'url' | 'image' | 'text', forceOpen = false) => {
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
    }, 80);
  };

  const toggleExtractor = (mode: 'url' | 'image' | 'text') => {
    openSmartExtractor(mode, false);
  };`;

if (!oldToggleExtractorRegex.test(pageCode)) {
  console.error('❌ לא נמצאה הפונקציה toggleExtractor ב-app/page.tsx.');
  process.exit(1);
}
pageCode = pageCode.replace(oldToggleExtractorRegex, newExtractorHandlers);

// 8. חיבור ה-Refs לאזור הייבוא ולשדה הקישור
pageCode = pageCode.replace(
  /(\{\/\* כרטיסיית ייבוא וחילוץ חכם \*\/\}\s*\{\!cookingMode && \(\s*<section )className=/,
  '$1ref={extractorSectionRef} className="scroll-mt-4 " + '
);

pageCode = pageCode.replace(
  /(<input\s+type="url"\s+dir="ltr"\s+value=\{recipeUrl\})/,
  '<input ref={urlInputRef} type="url" dir="ltr" value={recipeUrl}'
);

// 9. עדכון כפתורי המסך הריק (ייבא מקישור / סרוק תמונה / ספר מתכונים) לצאת ממצב בישול ולגלול למעלה
pageCode = pageCode.replace(
  /onClick=\{\(\) => toggleExtractor\('url'\)\}\s*className="px-4 py-2 rounded-xl bg-gradient-to-r/,
  `onClick={() => openSmartExtractor('url', true)}
                      className="px-4 py-2 rounded-xl bg-gradient-to-r`
);

pageCode = pageCode.replace(
  /onClick=\{\(\) => toggleExtractor\('image'\)\}\s*className=\{\s*'px-4 py-2 rounded-xl border/,
  `onClick={() => openSmartExtractor('image', true)}
                      className={
                        'px-4 py-2 rounded-xl border`
);

pageCode = pageCode.replace(
  /onClick=\{\(\) => setTopPanel\('vault'\)\}/,
  `onClick={() => {
                        if (cookingMode) setCookingMode(false);
                        setTopPanel('vault');
                        setTimeout(() => {
                          if (typeof window !== 'undefined') {
                            window.scrollTo({ top: 0, behavior: 'smooth' });
                          }
                        }, 80);
                      }}`
);

fs.writeFileSync(pagePath, pageCode, 'utf8');
console.log('✅ עודכן app/page.tsx בהצלחה!');