export type SupermarketCategory =
  | 'ירקות ופירות'
  | 'לחם ומאפים'
  | 'בשר, עוף ודגים'
  | 'קירור ומוצרי חלב'
  | 'קפואים'
  | 'מוצרי יסוד ואפייה'
  | 'תבלינים'
  | 'מזווה ורטבים'
  | 'שימורים'
  | 'חד־פעמי וניקיון'
  | 'כללי';

export interface SavedGroceryRecipe {
  id: string;
  title: string;
  servings: number;
  ingredients: string[];
  addedAt: number;
}

export interface AggregatedGroceryItem {
  key: string;
  name: string;
  category: SupermarketCategory;
  displayText: string;
  sources: string[];
  sourceCount: number;
  /** מצרך מזווה בסיסי שבדרך כלל כבר יש בבית — מסומן בעדינות, לא מוסתר */
  pantryStaple: boolean;
  /** הערות הכנה/גודל שנאספו מהמתכונים, למשל: בינוני, קצוץ */
  prepNotes: string[];
  /** למשל "לפי הטעם" — בלי להמציא כמות */
  unquantifiedNote?: string;
  isManual?: boolean;
}

export interface PrepTaskItem {
  id: string;
  category: 'חימום מוקדם' | 'חיתוך וקיצוץ' | 'שטיפה, השריה וסינון' | 'הכנות מקדימות נוספות';
  text: string;
}

/** סדר מדפים הגיוני בסופר: טרי קודם, קפוא/יבש אחר כך, חד־פעמי בסוף */
export const GROCERY_CATEGORY_ORDER: SupermarketCategory[] = [
  'ירקות ופירות',
  'לחם ומאפים',
  'בשר, עוף ודגים',
  'קירור ומוצרי חלב',
  'קפואים',
  'מוצרי יסוד ואפייה',
  'תבלינים',
  'מזווה ורטבים',
  'שימורים',
  'חד־פעמי וניקיון',
  'כללי',
];

const CATEGORY_ORDER = GROCERY_CATEGORY_ORDER;

/* ------------------------------------------------------------------ */
/* סיווג למחלקות — לפי עדיפות, מהספציפי לכללי.                        */
/* פלפל שחור הוא תבלין (לא בשר בגלל "טחון"), גריל עוף הוא תבלין,      */
/* אבקת שום תבלין אבל שום טרי ירק, שמן במזווה ולא בתבלינים.           */
/* ------------------------------------------------------------------ */

const CATEGORY_RULES: Array<{ category: SupermarketCategory; re: RegExp }> = [
  {
    category: 'חד־פעמי וניקיון',
    re: /(?:נייר\s+(?:אפייה|סופג|טואלט|מגבות)|רדיד\s+אלומיניום|ניילון\s+נצמד|שקיות?\s+(?:אשפה|זיפ|סנדוויץ|הקפאה)|כפפות|סבון|אקונומיקה|מגבונים|חומר\s+ניקוי|נוזל\s+כלים|אבקת\s+כביסה|מרכך\s+כביסה|צלחות\s+חד|כוסות\s+חד|סכו"ם\s+חד|חד[-\s]?פעמי|נרות?\s+שבת|גפרורים|מצית|שקית\s+קרח|parchment\s+paper|paper\s+towels?|aluminum\s+foil|plastic\s+wrap|gloves?|soap|detergent|napkins?|disposable)/i,
  },
  {
    category: 'קפואים',
    re: /(?:קפוא(?:ה|ים|ות)?|גלידה|ארטיק|בצק\s+(?:עלים|פילו|בורקס)|מלוואח|ג'חנון\s+קפוא|פיצה\s+קפואה|שניצל\s+קפוא|המבורגר\s+קפוא|ירקות\s+קפואים|פירות\s+יער\s+קפואים|frozen|ice\s+cream|puff\s+pastry|phyllo)/i,
  },
  {
    category: 'שימורים',
    re: /(?:שימורים|טונה(?!\s+טרי)(?:\s+ב(?:שמן|מים))?|רסק\s+עגבניות|עגבניות\s+(?:מרוסקות|קצוצות|שלמות|מקולפות)(?:\s+בקופסה)?|תירס\s+(?:בקופסה|בשימורים|גרגרים)|גרגרי\s+חומוס\s+בקופסה|חומוס\s+בקופסה|שעועית\s+בקופסה|זיתים|מלפפון(?:ים)?\s+חמוץ(?:ים)?|חמוצים|כבושים|אנשובי|סרדינים|לבבות\s+דקל|פטריות\s+בקופסה|אפונה\s+בקופסה|canned|tuna|tomato\s+paste|olives|pickles)/i,
  },
  {
    // תבלינים לפני בשר/ירקות: "פלפל שחור טחון" ו"גריל עוף" אינם בשר
    category: 'תבלינים',
    re: /(?:פלפל\s+(?:שחור|לבן|גרוס|טחון|אנגלית|קאיין)|מלח(?:\s+(?:גס|דק|שולחן|ים|הימלאיה|לימון))?(?![א-ת])|פפריקה|כמון|כורכום|קינמון|תבלין|בהרט|ראס\s+אל\s+חנות|גריל\s+עוף|אבקת\s+(?:שום|בצל|מרק|קארי|צ'ילי|ג'ינג'ר|זנגביל)|שום\s+גבישי|זעתר|סומק|חוואיג|קארי|הל(?![א-ת])|ציפורן|אגוז\s+מוסקט|עלי\s+דפנה|אורגנו\s+יבש|טימין|רוזמרין\s+יבש|פתיתי\s+צ'ילי|צ'ילי\s+(?:גרוס|יבש|אבקה)|שומשום|קצח|פרג(?![א-ת])|זרעי\s+(?:כוסברה|שומר|קימל|חרדל|אניס)|כוסברה\s+טחונה|גרגרי\s+חרדל|מלח\s+לימון|black\s+pepper|white\s+pepper|salt(?![a-z])|paprika|cumin|turmeric|cinnamon|oregano|thyme|bay\s+leaves?|nutmeg|cardamom|cloves?\s+spice|curry\s+powder|garlic\s+powder|onion\s+powder|chili\s+(?:powder|flakes)|sesame\s+seeds?|poppy\s+seeds?|spices?)/i,
  },
  {
    category: 'מזווה ורטבים',
    re: /(?:שמן(?:\s+(?:זית|קנולה|חמניות|שומשום|קוקוס|לטיגון|צמחי|סויה|אבוקדו|ענבים))?(?![א-ת])|חומץ|רוטב\s+(?:סויה|טריאקי|צ'ילי|ברביקיו|סריראצ'ה|ווסטרשייר|דגים|פסטה|עגבניות)|סויה(?![א-ת])|טריאקי|קטשופ|מיונז|חרדל(?!\s+גרגרים)|טחינה|סילאן|דבש|מייפל|חמאת\s+בוטנים|ממרח|ריבה|נוטלה|שוקולד\s+למריחה|חלב\s+קוקוס|קרם\s+קוקוס|מיץ\s+לימון\s+בבקבוק|קפה|תה(?![א-ת])|אבקת\s+קקאו\s+לשתייה|סוכרזית|ממתיק|olive\s+oil|vegetable\s+oil|canola\s+oil|sesame\s+oil|coconut\s+oil|vinegar|soy\s+sauce|ketchup|mayonnaise|mustard|tahini|honey|maple\s+syrup|peanut\s+butter|jam|nutella|coconut\s+milk|coffee)/i,
  },
  {
    // שמרים טריים ובצק מוכן בקירור, לפני מוצרי יסוד
    category: 'קירור ומוצרי חלב',
    re: /(?:שמרים\s+טריים|בצק\s+(?:שמרים|פיצה|פריך)\s+(?:מוכן|מצונן)|(?<!גרגרי\s)חומוס(?!\s+(?:יבש|גרגר|בקופסה))|סלט\s+(?:חצילים|מטבוחה|כרוב|טחינה)\s+מוכן|fresh\s+yeast|hummus)/i,
  },
  {
    category: 'מוצרי יסוד ואפייה',
    re: /(?:קמח|סוכר|אבקת\s+אפייה|סודה\s+לשתייה|שמרים|קורנפלור|קקאו|שוקולד\s+(?:מריר|לבן|חלב|צ'יפס|לאפייה)|שוקולד(?![א-ת])|וניל|פירורי\s+לחם|קוקוס\s+(?:טחון|מגורד)|שקדים|אגוזי?\s+(?:מלך|פקאן|לוז|קשיו|ברזיל|מקדמיה)|אגוזים|בוטנים|פקאן|קשיו|צימוקים|חמוציות|תמרים\s+יבשים|משמש\s+יבש|שיבולת\s+שועל|סולת|בורגול|קינואה|אורז|פסטה|אטריות|פתיתים|קוסקוס|עדשים|חומוס\s+יבש|גרגרי\s+חומוס|שעועית\s+(?:יבשה|לבנה|אדומה|שחורה)|אפונה\s+יבשה|גריסים|דוחן|טפיוקה|ג'לטין|צבע\s+מאכל|סוכריות|מרשמלו|קרקרים|בייגלה|חטיף|flour|sugar|baking\s+(?:powder|soda)|yeast|cornstarch|cocoa|chocolate|vanilla|breadcrumbs|almonds?|walnuts?|pecans?|cashews?|peanuts?|raisins?|oats?|rice|pasta|noodles?|couscous|lentils?|quinoa|semolina|gelatin)/i,
  },
  {
    category: 'קירור ומוצרי חלב',
    re: /(?:ביצ(?:ה|ים)|חלמון|חלבון\s+ביצה|חלב(?!\s+קוקוס)|שמנת|חמאה|מרגרינה|גבינ(?:ה|ת)|קוטג|יוגורט|לבן(?![א-ת])|מוצרלה|פרמזן|בולגרית|פטה|ריקוטה|מסקרפונה|צהובה|טופו|קרם\s+פרש|אשל|גיל(?![א-ת])|שוקו|eggs?|egg\s+(?:yolk|white)|milk|cream|butter|margarine|cheese|cottage|yogurt|mozzarella|parmesan|feta|ricotta|mascarpone|tofu|sour\s+cream|heavy\s+cream)/i,
  },
  {
    category: 'בשר, עוף ודגים',
    re: /(?:בשר\s+(?:טחון|בקר|כבש|טלה|צלי|לצלייה|אסאדו)|בקר\s+טחון|עוף\s+(?:טחון|שלם)|חזה\s+(?:עוף|הודו)|פרגית|פרגיות|כרעיים|שוקיים|כנפיים|ירכיים|עוף(?![א-ת])|הודו|בקר|אנטריקוט|סינטה|אסאדו|צלעות|כבד|לבבות|קורקבנים|דג(?:ים)?(?![א-ת])|סלמון|אמנון|בורי|לברק|דניס|מושט|קרפיון|נסיכת\s+הנילוס|טונה\s+טרייה|שרימפס|פירות\s+ים|קלמרי|קבב|המבורגר|שניצל|נקניקיות|נקניק|פסטרמה|סלמי|קבנוס|בשר(?![א-ת])|ground\s+(?:beef|chicken|turkey|meat)|chicken|turkey|beef|lamb|steak|salmon|fish|shrimp|sausages?|hamburger|meat)/i,
  },
  {
    category: 'לחם ומאפים',
    re: /(?:לחם|חלה|חלות|פיתה|פיתות|לחמני(?:ה|ות)|בגט|טורטיה|לאפה|קרואסון|מצות|מצה|בורקס|מאפה|עוגיות|עוגה\s+מוכנה|bread|challah|pita|baguette|tortillas?|croissants?|buns?|rolls?)/i,
  },
  {
    category: 'ירקות ופירות',
    re: /(?:בצל|שום(?!\s+(?:גבישי|אבקה))|עגבני|מלפפון|פלפל\s+(?:אדום|ירוק|צהוב|כתום|חריף|צ'ילי\s+טרי)|פלפלים|גמבה|תפוחי?\s+אדמה|תפו"א|בטטה|בטטות|גזר|קישוא|חציל|כרובית|ברוקולי|כרוב|חסה|תרד|מנגולד|פטריות|לימון|ליים|תפוז|קלמנטינה|אשכולית|פומלה|תפוח(?:ים)?(?!\s+אדמה)|אגס|בננה|אבוקדו|ענבים|אפרסק|נקטרינה|שזיף|משמש(?!\s+יבש)|מנגו|אננס|קיווי|רימון|תותים|אוכמניות|פטל|אבטיח|מלון|חבוש|גויאבה|פסיפלורה|ליצ'י|תאנים|דלעת|דלורית|כרישה|שומר|סלק|צנון|צנונית|קולורבי|שעועית\s+ירוקה|אפונה(?!\s+(?:יבשה|בקופסה))|תירס(?:\s+על\s+הקלח)?(?![א-ת])|סלרי|פטרוזיליה|כוסברה|שמיר|נענע|בזיליקום|רוזמרין\s+טרי|טימין\s+טרי|אורגנו\s+טרי|עלי\s+בייבי|רוקט|ג'ינג'ר|זנגביל\s+טרי|כורכום\s+טרי|ירק(?:ות)?(?![א-ת])|onions?|garlic|tomato(?:es)?|cucumbers?|bell\s+peppers?|peppers?|potato(?:es)?|sweet\s+potato(?:es)?|carrots?|zucchini|eggplant|cauliflower|broccoli|cabbage|lettuce|spinach|mushrooms?|lemons?|limes?|oranges?|apples?|pears?|bananas?|avocados?|grapes?|peaches?|plums?|mangoes?|pineapple|kiwi|pomegranate|strawberries|blueberries|watermelon|melon|celery|parsley|cilantro|dill|mint|basil|leeks?|beets?|radish|green\s+beans?|peas?|corn|ginger|vegetables?|fruits?)/i,
  },
];

export function classifySupermarketCategory(ingredientName: string): SupermarketCategory {
  const n = ' ' + ingredientName.toLowerCase().replace(/\s+/g, ' ').trim() + ' ';
  for (const rule of CATEGORY_RULES) {
    if (rule.re.test(n)) return rule.category;
  }
  return 'כללי';
}

const PANTRY_STAPLE_KEYS = new Set(['מלח', 'פלפל שחור', 'שמן', 'סוכר']);

/* ------------------------------------------------------------------ */
/* נרמול שמות: אותו מצרך בשמות שונים מתאחד לאחד                      */
/* ------------------------------------------------------------------ */

interface Identity {
  key: string;
  singular: string;
  plural: string;
  /** שם לתצוגת משקל/נפח, למשל "500 גרם תפוחי אדמה" */
  massName: string;
  prepNotes: string[];
}

const CANONICAL_RULES: Array<{ re: RegExp; key: string; singular: string; plural: string; massName?: string }> = [
  { re: /^(?:בצל\s+ירוק|בצלים\s+ירוקים|green\s+onions?|scallions?)$/i, key: 'בצל ירוק', singular: 'בצל ירוק', plural: 'בצלים ירוקים' },
  { re: /^(?:בצל(?:ים)?(?:\s+(?:סגול|לבן|אדום|צהוב))?|onions?)$/i, key: 'בצל', singular: 'בצל', plural: 'בצלים' },
  { re: /^(?:שיני\s+שום|שן\s+שום|שום|garlic(?:\s+cloves?)?)$/i, key: 'שום', singular: 'שן שום', plural: 'שיני שום' },
  { re: /^(?:ראש\s+שום|ראשי\s+שום|garlic\s+heads?)$/i, key: 'ראש שום', singular: 'ראש שום', plural: 'ראשי שום' },
  { re: /^(?:ביצה|ביצים|eggs?)$/i, key: 'ביצה', singular: 'ביצה', plural: 'ביצים' },
  { re: /^(?:חלמון|חלמונים|egg\s+yolks?)$/i, key: 'חלמון', singular: 'חלמון', plural: 'חלמונים' },
  { re: /^(?:חלבון|חלבונים|egg\s+whites?)$/i, key: 'חלבון', singular: 'חלבון', plural: 'חלבונים' },
  { re: /^(?:קמח\s+מלא|whole\s+wheat\s+flour)$/i, key: 'קמח מלא', singular: 'קמח מלא', plural: 'קמח מלא' },
  { re: /^(?:קמח\s+תופח|self[-\s]?rising\s+flour)$/i, key: 'קמח תופח', singular: 'קמח תופח', plural: 'קמח תופח' },
  { re: /^(?:קמח(?:\s+(?:לבן|רגיל|חיטה|מנופה|רב[-\s]?תכליתי))?|flour|all[-\s]?purpose\s+flour)$/i, key: 'קמח', singular: 'קמח', plural: 'קמח' },
  { re: /^(?:סוכר\s+חום|brown\s+sugar)$/i, key: 'סוכר חום', singular: 'סוכר חום', plural: 'סוכר חום' },
  { re: /^(?:אבקת\s+סוכר|powdered\s+sugar|confectioners'?\s+sugar)$/i, key: 'אבקת סוכר', singular: 'אבקת סוכר', plural: 'אבקת סוכר' },
  { re: /^(?:סוכר(?:\s+(?:לבן|רגיל|דק))?|sugar)$/i, key: 'סוכר', singular: 'סוכר', plural: 'סוכר' },
  { re: /^(?:מלח\s+גס|coarse\s+salt|kosher\s+salt)$/i, key: 'מלח גס', singular: 'מלח גס', plural: 'מלח גס' },
  { re: /^(?:מלח(?:\s+(?:שולחן|דק|ים))?|salt)$/i, key: 'מלח', singular: 'מלח', plural: 'מלח' },
  { re: /^(?:פלפל\s+שחור(?:\s+(?:טחון|גרוס))?|black\s+pepper)$/i, key: 'פלפל שחור', singular: 'פלפל שחור', plural: 'פלפל שחור' },
  { re: /^(?:פלפל\s+לבן(?:\s+(?:טחון|גרוס))?|white\s+pepper)$/i, key: 'פלפל לבן', singular: 'פלפל לבן', plural: 'פלפל לבן' },
  { re: /^(?:פפריקה(?:\s+(?:מתוקה|חריפה|מעושנת))?|paprika)$/i, key: 'פפריקה', singular: 'פפריקה', plural: 'פפריקה' },
  { re: /^(?:שמן\s+זית|olive\s+oil)$/i, key: 'שמן זית', singular: 'שמן זית', plural: 'שמן זית' },
  { re: /^(?:שמן\s+שומשום|sesame\s+oil)$/i, key: 'שמן שומשום', singular: 'שמן שומשום', plural: 'שמן שומשום' },
  { re: /^(?:שמן\s+קוקוס|coconut\s+oil)$/i, key: 'שמן קוקוס', singular: 'שמן קוקוס', plural: 'שמן קוקוס' },
  { re: /^(?:שמן(?:\s+(?:לטיגון|קנולה|חמניות|צמחי|סויה|רגיל))?|oil|vegetable\s+oil|canola\s+oil)$/i, key: 'שמן', singular: 'שמן', plural: 'שמן' },
  { re: /^(?:חלב(?:\s+\d+%?)?|milk)$/i, key: 'חלב', singular: 'חלב', plural: 'חלב' },
  { re: /^(?:שמנת\s+(?:מתוקה|להקצפה)|heavy\s+cream|whipping\s+cream)$/i, key: 'שמנת מתוקה', singular: 'שמנת מתוקה', plural: 'שמנת מתוקה' },
  { re: /^(?:שמנת\s+חמוצה|sour\s+cream)$/i, key: 'שמנת חמוצה', singular: 'שמנת חמוצה', plural: 'שמנת חמוצה' },
  { re: /^(?:חמאה|butter)$/i, key: 'חמאה', singular: 'חמאה', plural: 'חמאה' },
  { re: /^(?:גבינה\s+צהובה(?:\s+מגורדת)?|גבינה\s+מגורדת|cheddar|yellow\s+cheese)$/i, key: 'גבינה צהובה', singular: 'גבינה צהובה', plural: 'גבינה צהובה' },
  { re: /^(?:גבינת\s+שמנת|cream\s+cheese)$/i, key: 'גבינת שמנת', singular: 'גבינת שמנת', plural: 'גבינת שמנת' },
  { re: /^(?:גבינה\s+לבנה|white\s+cheese)$/i, key: 'גבינה לבנה', singular: 'גבינה לבנה', plural: 'גבינה לבנה' },
  { re: /^(?:עגבניות\s+שרי|cherry\s+tomatoes?)$/i, key: 'עגבניות שרי', singular: 'עגבניות שרי', plural: 'עגבניות שרי' },
  { re: /^(?:עגבניה|עגבנייה|עגבניות|tomato(?:es)?)$/i, key: 'עגבניות', singular: 'עגבנייה', plural: 'עגבניות', massName: 'עגבניות' },
  { re: /^(?:מלפפון|מלפפונים|cucumbers?)$/i, key: 'מלפפון', singular: 'מלפפון', plural: 'מלפפונים' },
  { re: /^(?:תפוח\s+אדמה|תפוחי\s+אדמה|תפו"א|potato(?:es)?)$/i, key: 'תפוחי אדמה', singular: 'תפוח אדמה', plural: 'תפוחי אדמה', massName: 'תפוחי אדמה' },
  { re: /^(?:בטטה|בטטות|sweet\s+potato(?:es)?)$/i, key: 'בטטה', singular: 'בטטה', plural: 'בטטות' },
  { re: /^(?:גזר|גזרים|carrots?)$/i, key: 'גזר', singular: 'גזר', plural: 'גזרים' },
  { re: /^(?:קישוא|קישואים|zucchini)$/i, key: 'קישוא', singular: 'קישוא', plural: 'קישואים' },
  { re: /^(?:לימון|לימונים|lemons?)$/i, key: 'לימון', singular: 'לימון', plural: 'לימונים' },
  { re: /^(?:תפוז|תפוזים|oranges?)$/i, key: 'תפוז', singular: 'תפוז', plural: 'תפוזים' },
  { re: /^(?:תפוח|תפוחים|apples?)$/i, key: 'תפוח', singular: 'תפוח', plural: 'תפוחים' },
  { re: /^(?:בננה|בננות|bananas?)$/i, key: 'בננה', singular: 'בננה', plural: 'בננות' },
  { re: /^(?:אבוקדו|avocados?)$/i, key: 'אבוקדו', singular: 'אבוקדו', plural: 'אבוקדו' },
  { re: /^(?:גמבה|גמבות|פלפל\s+אדום|פלפלים\s+אדומים|red\s+(?:bell\s+)?peppers?)$/i, key: 'פלפל אדום', singular: 'פלפל אדום', plural: 'פלפלים אדומים' },
  { re: /^(?:פלפל\s+ירוק|פלפלים\s+ירוקים|green\s+(?:bell\s+)?peppers?)$/i, key: 'פלפל ירוק', singular: 'פלפל ירוק', plural: 'פלפלים ירוקים' },
  { re: /^(?:פלפל\s+צהוב|פלפלים\s+צהובים|yellow\s+(?:bell\s+)?peppers?)$/i, key: 'פלפל צהוב', singular: 'פלפל צהוב', plural: 'פלפלים צהובים' },
  { re: /^(?:פלפל\s+חריף|פלפלים\s+חריפים|hot\s+peppers?|chili\s+peppers?)$/i, key: 'פלפל חריף', singular: 'פלפל חריף', plural: 'פלפלים חריפים' },
  { re: /^(?:חזה\s+עוף|chicken\s+breasts?)$/i, key: 'חזה עוף', singular: 'חזה עוף', plural: 'חזה עוף' },
  { re: /^(?:בשר\s+בקר\s+טחון|בשר\s+טחון|בקר\s+טחון|ground\s+beef)$/i, key: 'בשר בקר טחון', singular: 'בשר בקר טחון', plural: 'בשר בקר טחון' },
  { re: /^(?:אבקת\s+אפייה|baking\s+powder)$/i, key: 'אבקת אפייה', singular: 'אבקת אפייה', plural: 'אבקת אפייה' },
  { re: /^(?:תמצית\s+וניל|וניל|vanilla\s+extract)$/i, key: 'תמצית וניל', singular: 'תמצית וניל', plural: 'תמצית וניל' },
];

const DESCRIPTOR_RE =
  /(?:^|\s)(גדולים|גדולות|גדול|גדולה|בינוניים|בינוניות|בינוני|בינונית|קטנים|קטנות|קטן|קטנה|פרוסים|פרוסות|פרוס|פרוסה|קצוצים|קצוצות|קצוץ|קצוצה|חתוכים|חתוכות|חתוך|חתוכה|מגורדים|מגורדות|מגורד|מגורדת|כתושים|כתושות|כתוש|כתושה|מקולפים|מקולפות|מקולף|מקולפת|שטופים|שטוף|טריים|טריות|טרי|טרייה|בשלים|בשל|בשלה|קשה|רכה|רך|למקלות|לקוביות|לרצועות|דק|דקה|עבה|איכותי|איכותית|טוב|טובה|יפה|יפים|large|medium|small|chopped|sliced|diced|minced|grated|crushed|peeled|fresh|ripe)(?=\s|$)/gi;

function normalizeIngredientIdentity(rawName: string): Identity {
  const prepNotes: string[] = [];
  let cleaned = rawName
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[,.;:]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  cleaned = cleaned
    .replace(DESCRIPTOR_RE, (_m, word: string) => {
      const note = word.trim();
      if (note && !prepNotes.includes(note)) prepNotes.push(note);
      return ' ';
    })
    .replace(/\s+/g, ' ')
    .trim();

  // "בצל לטיגון" / "שמן לטיגון" — המטרה היא הערה, לא חלק מהשם (חוץ משמן לטיגון שמתאחד לשמן)
  const purpose = cleaned.match(/^(.+?)\s+(לטיגון|לאפייה|לקישוט|להגשה|לרוטב|למילוי|לציפוי)$/);
  if (purpose && purpose[1].split(/\s+/).length <= 3) {
    cleaned = purpose[1].trim();
    if (!prepNotes.includes(purpose[2])) prepNotes.push(purpose[2]);
  }

  const lower = cleaned.toLowerCase();
  for (const rule of CANONICAL_RULES) {
    if (rule.re.test(lower)) {
      return { key: rule.key, singular: rule.singular, plural: rule.plural, massName: rule.massName || rule.singular, prepNotes };
    }
  }
  return { key: lower, singular: cleaned, plural: cleaned, massName: cleaned, prepNotes };
}

/* ------------------------------------------------------------------ */
/* פענוח כמויות: מספרים, שברים, מילים, טווחים                          */
/* ------------------------------------------------------------------ */

const UNICODE_FRACTIONS: Record<string, number> = {
  '½': 0.5, '⅓': 1 / 3, '⅔': 2 / 3, '¼': 0.25, '¾': 0.75, '⅛': 0.125,
};

const WORD_AMOUNTS: Record<string, number> = {
  חצי: 0.5, רבע: 0.25, שליש: 1 / 3, אחד: 1, אחת: 1, שניים: 2, שתיים: 2, שני: 2, שתי: 2,
  שלושה: 3, שלוש: 3, ארבעה: 4, ארבע: 4, חמישה: 5, חמש: 5, שישה: 6, שש: 6,
  שבעה: 7, שבע: 7, שמונה: 8, תשעה: 9, תשע: 9, עשרה: 10, עשר: 10,
  half: 0.5, quarter: 0.25, third: 1 / 3, one: 1, two: 2, three: 3, four: 4,
  five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
};

function parseSingleAmount(token: string): number | null {
  const t = token.trim().toLowerCase().replace(/^(?:כ-)?/, '');
  if (!t) return null;
  const mixedUnicode = t.match(/^(\d+)\s*([½⅓⅔¼¾⅛])$/);
  if (mixedUnicode) return Number(mixedUnicode[1]) + (UNICODE_FRACTIONS[mixedUnicode[2]] || 0);
  if (UNICODE_FRACTIONS[t] !== undefined) return UNICODE_FRACTIONS[t];
  const mixedFrac = t.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (mixedFrac && Number(mixedFrac[3]) !== 0) return Number(mixedFrac[1]) + Number(mixedFrac[2]) / Number(mixedFrac[3]);
  const frac = t.match(/^(\d+)\/(\d+)$/);
  if (frac && Number(frac[2]) !== 0) return Number(frac[1]) / Number(frac[2]);
  const andHalf = t.match(/^(.+?)\s+(?:וחצי|and\s+a\s+half)$/);
  if (andHalf) {
    const base = parseSingleAmount(andHalf[1]);
    return base === null ? null : base + 0.5;
  }
  if (/^-?\d+(?:[.,]\d+)?$/.test(t)) {
    const v = Number(t.replace(',', '.'));
    return v > 0 ? v : null;
  }
  if (WORD_AMOUNTS[t] !== undefined) return WORD_AMOUNTS[t];
  if (t === 'שלושת רבעי' || t === 'שלושה רבעים') return 0.75;
  if (t === 'שני שלישים' || t === 'שני שליש') return 2 / 3;
  return null;
}

const AMOUNT_TOKEN =
  '(?:(?:כ-)?\\d+\\s*[½⅓⅔¼¾⅛]|(?:כ-)?[½⅓⅔¼¾⅛]|(?:כ-)?\\d+\\s+\\d+/\\d+|(?:כ-)?\\d+/\\d+|(?:כ-)?\\d+(?:[.,]\\d+)?(?:\\s+(?:וחצי|and\\s+a\\s+half))?|(?:אחד|אחת|שניים|שתיים|שלושה|שלוש|ארבעה|ארבע|חמישה|חמש|שישה|שש|שבעה|שבע|שמונה|תשעה|תשע|עשרה|עשר|one|two|three|four|five|six|seven|eight|nine|ten)\\s+(?:וחצי|and\\s+a\\s+half)|שלושת\\s+רבעי|שלושה\\s+רבעים|שני\\s+שלישים|חצי|רבע|שליש|אחד|אחת|שניים|שתיים|שני|שתי|שלושה|שלוש|ארבעה|ארבע|חמישה|חמש|שישה|שש|שבעה|שבע|שמונה|תשעה|תשע|עשרה|עשר|half|quarter|third|one|two|three|four|five|six|seven|eight|nine|ten)';

interface ParsedQuantity {
  min: number;
  max: number;
  rest: string;
}

function parseQuantityToken(raw: string): ParsedQuantity | null {
  const s = raw.trim();
  const rangeRe = new RegExp('^(' + AMOUNT_TOKEN + ')\\s*[-–—]\\s*(' + AMOUNT_TOKEN + ')\\s*(.*)$', 'i');
  const range = s.match(rangeRe);
  if (range && range[3]) {
    const a = parseSingleAmount(range[1]);
    const b = parseSingleAmount(range[2]);
    if (a !== null && b !== null) {
      return { min: Math.min(a, b), max: Math.max(a, b), rest: range[3].trim() };
    }
  }
  const singleRe = new RegExp('^(' + AMOUNT_TOKEN + ')(?:\\s+|(?=[a-zA-Z]))(.*)$', 'i');
  const single = s.match(singleRe);
  if (single && single[2]) {
    const v = parseSingleAmount(single[1]);
    if (v !== null) return { min: v, max: v, rest: single[2].trim() };
  }
  const attached = s.match(/^(-?\d+(?:[.,]\d+)?)(g|kg|ml|l|oz|lb)\s+(.*)$/i);
  if (attached) {
    const v = Number(attached[1].replace(',', '.'));
    if (v > 0) return { min: v, max: v, rest: attached[2] + ' ' + attached[3].trim() };
  }
  const implicitUnit = s.match(/^(כוסות|כוס|כפות|כף|כפיות|כפית|חבילת|חבילה|קופסת|קופסה|פחית|שקית|צרור|קורט|קמצוץ|cups?|tbsp|tsp)\s+(.*)$/i);
  if (implicitUnit) return { min: 1, max: 1, rest: s };
  return null;
}

/* יחידות: משפחות בטוחות להמרה — משקל, נפח מ"ל, כפית/כף/כוס */
type UnitFamily = 'weight' | 'volume' | 'spoon' | 'count' | string;

const UNIT_DEFS: Record<string, { family: UnitFamily; factor: number; label: string }> = {
  גרם: { family: 'weight', factor: 1, label: 'גרם' },
  גרמים: { family: 'weight', factor: 1, label: 'גרם' },
  'ג׳': { family: 'weight', factor: 1, label: 'גרם' },
  "ג'": { family: 'weight', factor: 1, label: 'גרם' },
  קילו: { family: 'weight', factor: 1000, label: 'קילו' },
  'ק"ג': { family: 'weight', factor: 1000, label: 'קילו' },
  קג: { family: 'weight', factor: 1000, label: 'קילו' },
  g: { family: 'weight', factor: 1, label: 'גרם' },
  gram: { family: 'weight', factor: 1, label: 'גרם' },
  grams: { family: 'weight', factor: 1, label: 'גרם' },
  kg: { family: 'weight', factor: 1000, label: 'קילו' },
  oz: { family: 'weight', factor: 28.35, label: 'גרם' },
  ounce: { family: 'weight', factor: 28.35, label: 'גרם' },
  ounces: { family: 'weight', factor: 28.35, label: 'גרם' },
  lb: { family: 'weight', factor: 453.6, label: 'גרם' },
  lbs: { family: 'weight', factor: 453.6, label: 'גרם' },
  'מ"ל': { family: 'volume', factor: 1, label: 'מ"ל' },
  מל: { family: 'volume', factor: 1, label: 'מ"ל' },
  ליטר: { family: 'volume', factor: 1000, label: 'ליטר' },
  ml: { family: 'volume', factor: 1, label: 'מ"ל' },
  l: { family: 'volume', factor: 1000, label: 'ליטר' },
  liter: { family: 'volume', factor: 1000, label: 'ליטר' },
  liters: { family: 'volume', factor: 1000, label: 'ליטר' },
  litre: { family: 'volume', factor: 1000, label: 'ליטר' },
  כפית: { family: 'spoon', factor: 1, label: 'כפיות' },
  כפיות: { family: 'spoon', factor: 1, label: 'כפיות' },
  כף: { family: 'spoon', factor: 3, label: 'כפות' },
  כפות: { family: 'spoon', factor: 3, label: 'כפות' },
  כוס: { family: 'spoon', factor: 48, label: 'כוסות' },
  כוסות: { family: 'spoon', factor: 48, label: 'כוסות' },
  tsp: { family: 'spoon', factor: 1, label: 'כפיות' },
  teaspoon: { family: 'spoon', factor: 1, label: 'כפיות' },
  teaspoons: { family: 'spoon', factor: 1, label: 'כפיות' },
  tbsp: { family: 'spoon', factor: 3, label: 'כפות' },
  tablespoon: { family: 'spoon', factor: 3, label: 'כפות' },
  tablespoons: { family: 'spoon', factor: 3, label: 'כפות' },
  cup: { family: 'spoon', factor: 48, label: 'כוסות' },
  cups: { family: 'spoon', factor: 48, label: 'כוסות' },
  יחידה: { family: 'count', factor: 1, label: 'יחידות' },
  יחידות: { family: 'count', factor: 1, label: 'יחידות' },
  'יח׳': { family: 'count', factor: 1, label: 'יחידות' },
  חבילה: { family: 'חבילות', factor: 1, label: 'חבילות' },
  חבילת: { family: 'חבילות', factor: 1, label: 'חבילות' },
  חבילות: { family: 'חבילות', factor: 1, label: 'חבילות' },
  'חב׳': { family: 'חבילות', factor: 1, label: 'חבילות' },
  שקית: { family: 'שקיות', factor: 1, label: 'שקיות' },
  שקיות: { family: 'שקיות', factor: 1, label: 'שקיות' },
  קופסה: { family: 'קופסאות', factor: 1, label: 'קופסאות' },
  קופסת: { family: 'קופסאות', factor: 1, label: 'קופסאות' },
  קופסאות: { family: 'קופסאות', factor: 1, label: 'קופסאות' },
  פחית: { family: 'פחיות', factor: 1, label: 'פחיות' },
  פחיות: { family: 'פחיות', factor: 1, label: 'פחיות' },
  צרור: { family: 'צרור', factor: 1, label: 'צרור' },
  צרורות: { family: 'צרור', factor: 1, label: 'צרור' },
  קורט: { family: 'קורט', factor: 1, label: 'קורט' },
  קמצוץ: { family: 'קורט', factor: 1, label: 'קורט' },
  קמצוצים: { family: 'קורט', factor: 1, label: 'קורט' },
  pinch: { family: 'קורט', factor: 1, label: 'קורט' },
  pinches: { family: 'קורט', factor: 1, label: 'קורט' },
  פרוסה: { family: 'פרוסות', factor: 1, label: 'פרוסות' },
  פרוסות: { family: 'פרוסות', factor: 1, label: 'פרוסות' },
  slices: { family: 'פרוסות', factor: 1, label: 'פרוסות' },
  slice: { family: 'פרוסות', factor: 1, label: 'פרוסות' },
  שן: { family: 'שיני', factor: 1, label: 'שיני' },
  שיני: { family: 'שיני', factor: 1, label: 'שיני' },
  שיניים: { family: 'שיני', factor: 1, label: 'שיני' },
  clove: { family: 'שיני', factor: 1, label: 'שיני' },
  cloves: { family: 'שיני', factor: 1, label: 'שיני' },
  ראש: { family: 'ראשים', factor: 1, label: 'ראשים' },
  ראשי: { family: 'ראשים', factor: 1, label: 'ראשים' },
  עלה: { family: 'עלים', factor: 1, label: 'עלים' },
  עלים: { family: 'עלים', factor: 1, label: 'עלים' },
  ענף: { family: 'ענפים', factor: 1, label: 'ענפים' },
  ענפי: { family: 'ענפים', factor: 1, label: 'ענפים' },
  גביע: { family: 'גביעים', factor: 1, label: 'גביעים' },
  גביעים: { family: 'גביעים', factor: 1, label: 'גביעים' },
  מיכל: { family: 'מיכלים', factor: 1, label: 'מיכלים' },
  קובייה: { family: 'קוביות', factor: 1, label: 'קוביות' },
  קוביות: { family: 'קוביות', factor: 1, label: 'קוביות' },
  מקל: { family: 'מקלות', factor: 1, label: 'מקלות' },
  מקלות: { family: 'מקלות', factor: 1, label: 'מקלות' },
  can: { family: 'פחיות', factor: 1, label: 'פחיות' },
  cans: { family: 'פחיות', factor: 1, label: 'פחיות' },
  package: { family: 'חבילות', factor: 1, label: 'חבילות' },
  packages: { family: 'חבילות', factor: 1, label: 'חבילות' },
};

function formatAmountHebrew(num: number): string {
  if (num >= 1000) return Number(num.toFixed(3)).toLocaleString('en-US', { maximumFractionDigits: 3 });
  const rounded = Math.round(num * 100) / 100;
  const whole = Math.floor(rounded);
  const frac = Math.round((rounded - whole) * 100);
  let fracStr = '';
  if (Math.abs(frac - 50) <= 2) fracStr = '½';
  else if (Math.abs(frac - 25) <= 2) fracStr = '¼';
  else if (Math.abs(frac - 75) <= 2) fracStr = '¾';
  else if (Math.abs(frac - 33) <= 2) fracStr = '⅓';
  else if (Math.abs(frac - 67) <= 2) fracStr = '⅔';
  else if (Math.abs(frac - 13) <= 2) fracStr = '⅛';
  if (fracStr) return whole > 0 ? whole + fracStr : fracStr;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2).replace(/0$/, '').replace(/\.$/, '');
}

function formatRange(min: number, max: number): string {
  return min === max
    ? formatAmountHebrew(min)
    : formatAmountHebrew(min) + '-' + formatAmountHebrew(max);
}

const SINGULAR_UNIT: Record<string, string> = {
  כפות: 'כף', כפיות: 'כפית', כוסות: 'כוס', יחידות: 'יחידה', חבילות: 'חבילה',
  קופסאות: 'קופסה', פחיות: 'פחית', שקיות: 'שקית', פרוסות: 'פרוסה',
  גביעים: 'גביע', מיכלים: 'מיכל', קוביות: 'קובייה', מקלות: 'מקל', ראשים: 'ראש',
};

function unitLabel(label: string, max: number): string {
  if (max <= 1 && SINGULAR_UNIT[label]) return SINGULAR_UNIT[label];
  return label;
}

/** כפיות כוללות -> תצוגה אנושית: כוס + כפות + כפיות */
function formatSpoonTotal(minTsp: number, maxTsp: number, name: string): string {
  if (minTsp !== maxTsp) {
    if (maxTsp >= 48) return formatRange(minTsp / 48, maxTsp / 48) + ' ' + unitLabel('כוסות', maxTsp / 48) + ' ' + name;
    if (maxTsp >= 3) return formatRange(minTsp / 3, maxTsp / 3) + ' ' + unitLabel('כפות', maxTsp / 3) + ' ' + name;
    return formatRange(minTsp, maxTsp) + ' ' + unitLabel('כפיות', maxTsp) + ' ' + name;
  }
  const total = minTsp;
  if (total >= 12 && total < 48) {
    const cupsExact = total / 48;
    const cupsFrac = Math.round((cupsExact - Math.floor(cupsExact)) * 100);
    if ([25, 33, 50, 67, 75].includes(cupsFrac)) {
      return formatAmountHebrew(cupsExact) + ' ' + unitLabel('כוסות', cupsExact) + ' ' + name;
    }
  }
  if (total < 3) return formatAmountHebrew(total) + ' ' + unitLabel('כפיות', total) + ' ' + name;
  if (total < 48) {
    const tbsp = Math.floor(total / 3);
    const tsp = total - tbsp * 3;
    if (tsp < 0.01) return formatAmountHebrew(tbsp) + ' ' + unitLabel('כפות', tbsp) + ' ' + name;
    return (
      formatAmountHebrew(tbsp) + ' ' + unitLabel('כפות', tbsp) +
      ' + ' + formatAmountHebrew(tsp) + ' ' + unitLabel('כפיות', tsp) + ' ' + name
    );
  }
  const cupsExact = total / 48;
  const cupsFrac = Math.round((cupsExact - Math.floor(cupsExact)) * 100);
  if ([0, 25, 33, 50, 67, 75].includes(cupsFrac)) {
    return formatAmountHebrew(cupsExact) + ' ' + unitLabel('כוסות', cupsExact) + ' ' + name;
  }
  const cups = Math.floor(total / 48);
  const remTsp = total - cups * 48;
  const tbsp = Math.floor(remTsp / 3);
  const tsp = remTsp - tbsp * 3;
  const parts = [formatAmountHebrew(cups) + ' ' + unitLabel('כוסות', cups)];
  if (tbsp > 0) parts.push(formatAmountHebrew(tbsp) + ' ' + unitLabel('כפות', tbsp));
  if (tsp >= 0.01) parts.push(formatAmountHebrew(tsp) + ' ' + unitLabel('כפיות', tsp));
  return parts.join(' + ') + ' ' + name;
}

/* ------------------------------------------------------------------ */
/* איחוד רשימת קניות                                                   */
/* ------------------------------------------------------------------ */

interface Bucket {
  key: string;
  singular: string;
  plural: string;
  massName: string;
  category: SupermarketCategory;
  /** family -> [min,max] ביחידת הבסיס של המשפחה */
  totals: Map<string, { min: number; max: number; label: string }>;
  unquantifiedNote?: string;
  hasUnquantified: boolean;
  prepNotes: string[];
  sources: Set<string>;
  isManual: boolean;
}

const STEP_VERB_GUARD =
  /(?:מחממים|טורפים|מקפלים|מערבבים|אופים|מבשלים|מטגנים|מקציפים|מקררים|מכניסים|יוצקים|מרדדים|מתבלים|מגישים|משמנים|מעלות|דקות)(?=\s|[.,!?;:]|$)/;

function splitSecondaryQuantity(line: string): string[] {
  // "2 כוסות קמח ו-3 כפות דבש" -> שתי שורות. רק כשברור שיש כמות שנייה.
  const m = line.match(/^(.+?)\s+ו-?\s*(\d+(?:[.,]\d+)?\s+(?:כוסות|כוס|כפות|כף|כפיות|כפית|גרם|קילו|מ"ל|ליטר)\s+.+)$/);
  if (m && parseQuantityToken(m[1])) return [m[1].trim(), m[2].trim()];
  return [line];
}

export function aggregateGroceryList(
  recipes: SavedGroceryRecipe[],
  manualItems: string[] = []
): {
  grouped: Record<SupermarketCategory, AggregatedGroceryItem[]>;
  totalItems: number;
} {
  const buckets = new Map<string, Bucket>();

  const addLine = (rawLine: string, sourceTitle: string, isManual: boolean) => {
    let line = rawLine
      .replace(/\(~[^)]+\)/g, '')
      .replace(/⚠️.*$/, '')
      .replace(/^(?:[•*▪▫]+\s*|[-–—]+\s*(?=[א-תA-Za-z]))/, '')
      .replace(/^(?:###\s*)?(?:לציפוי|להגשה|לרוטב|לבצק|למילוי|למלית|לקרם|לקישוט|לבסיס|לתחתית|לגנאש|for\s+the\s+[a-z][a-z\s-]*)\s*:\s*/i, '')
      .trim();
    if (!line || line.startsWith('###')) return;
    if (/^(?:לציפוי|להגשה|לרוטב|לבצק|למילוי|למלית|לקרם|לקישוט|לבסיס|לתחתית|לגנאש)\s*:?$/.test(line)) return;
    if (!isManual && (line.length > 80 || STEP_VERB_GUARD.test(line))) return;

    for (const part of splitSecondaryQuantity(line)) {
      line = part;

      let unquantifiedNote: string | undefined;
      const tasteMatch = line.match(/\s*[-–—(,]?\s*(לפי\s+הטעם|לפי\s+הצורך|לפי\s+הטעם\s+האישי|to\s+taste)\s*\)?\s*$/i);
      if (tasteMatch) {
        unquantifiedNote = /to\s+taste/i.test(tasteMatch[1]) ? 'לפי הטעם' : tasteMatch[1].replace(/\s+/g, ' ');
        line = line.slice(0, tasteMatch.index).replace(/[-–—,]\s*$/, '').trim();
      } else if (/^(?:מעט|קצת)\s+/.test(line)) {
        unquantifiedNote = 'מעט';
        line = line.replace(/^(?:מעט|קצת)\s+/, '').trim();
      }
      if (!line) continue;

      let parsed = parseQuantityToken(line);
      let itemPart = line;

      // "קמח (500 גרם)" בלי כמות בתחילת השורה — הכמות בסוגריים
      if (!parsed) {
        const parenQty = line.match(/^(.+?)\s*\(\s*(\d+(?:[.,]\d+)?)\s*(גרם|קילו|מ"ל|ליטר|כוסות|כוס|כפות|כף)\s*\)\s*$/);
        if (parenQty) {
          const v = Number(parenQty[2].replace(',', '.'));
          if (v > 0) {
            parsed = { min: v, max: v, rest: parenQty[3] + ' ' + parenQty[1].trim() };
          }
        }
      }

      let family: UnitFamily = 'count';
      let label = 'יחידות';
      let factor = 1;
      let hasQuantity = false;

      if (parsed) {
        hasQuantity = true;
        itemPart = parsed.rest;
        const words = parsed.rest.split(/\s+/);
        const firstWord = (words[0] || '').replace(/[,.:]+$/, '');
        const secondWord = (words[1] || '').replace(/[,.:]+$/, '');
        // "2 שיני שום" / "3 כפות שמן זית" / "1 ראש שום"
        if (words.length > 1 && UNIT_DEFS[firstWord]) {
          const def = UNIT_DEFS[firstWord];
          family = def.family;
          label = def.label;
          factor = def.factor;
          itemPart = words.slice(1).join(' ');
          // "2 כפות גדושות סוכר" — גדושות היא הערה
          itemPart = itemPart.replace(/^(גדושות|גדושה|שטוחות|שטוחה|מלאות|מלאה)\s+/, '');
        } else if (words.length > 2 && UNIT_DEFS[firstWord + ' ' + secondWord]) {
          const def = UNIT_DEFS[firstWord + ' ' + secondWord];
          family = def.family;
          label = def.label;
          factor = def.factor;
          itemPart = words.slice(2).join(' ');
        }
      }

      const identity = normalizeIngredientIdentity(itemPart);
      if (!identity.key) continue;

      // שום בלי יחידה מפורשת נספר בשיניים רק אם נכתב "שיני"; אחרת יחידות רגילות
      const category = classifySupermarketCategory(identity.singular + ' ' + itemPart);
      let bucket = buckets.get(identity.key);
      if (!bucket) {
        bucket = {
          key: identity.key,
          singular: identity.singular,
          plural: identity.plural,
          massName: identity.massName,
          category,
          totals: new Map(),
          hasUnquantified: false,
          prepNotes: [],
          sources: new Set(),
          isManual: false,
        };
        buckets.set(identity.key, bucket);
      }
      bucket.sources.add(sourceTitle);
      if (isManual) bucket.isManual = true;
      for (const note of identity.prepNotes) {
        if (!bucket.prepNotes.includes(note)) bucket.prepNotes.push(note);
      }

      if (hasQuantity && parsed) {
        const existing = bucket.totals.get(family) || { min: 0, max: 0, label };
        existing.min += parsed.min * factor;
        existing.max += parsed.max * factor;
        existing.label = label;
        bucket.totals.set(family, existing);
        if (unquantifiedNote && !bucket.unquantifiedNote) bucket.unquantifiedNote = unquantifiedNote;
      } else {
        bucket.hasUnquantified = true;
        if (unquantifiedNote && !bucket.unquantifiedNote) bucket.unquantifiedNote = unquantifiedNote;
      }
    }
  };

  for (const recipe of recipes) {
    for (const rawLine of recipe.ingredients) addLine(rawLine, recipe.title, false);
  }
  for (const manual of manualItems) {
    if (manual.trim()) addLine(manual, 'הוספה ידנית', true);
  }

  const grouped = Object.fromEntries(
    CATEGORY_ORDER.map((cat) => [cat, [] as AggregatedGroceryItem[]])
  ) as Record<SupermarketCategory, AggregatedGroceryItem[]>;

  let totalItems = 0;
  for (const bucket of buckets.values()) {
    const parts: string[] = [];
    const familyOrder = ['weight', 'volume', 'spoon', 'count'];
    const entries = Array.from(bucket.totals.entries()).sort((a, b) => {
      const ia = familyOrder.indexOf(a[0]);
      const ib = familyOrder.indexOf(b[0]);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });

    for (const [family, total] of entries) {
      const nameForCount = total.max > 1 ? bucket.plural : bucket.singular;
      if (family === 'weight') {
        if (total.max >= 1000) {
          parts.push(formatRange(total.min / 1000, total.max / 1000) + ' קילו ' + bucket.massName);
        } else {
          parts.push(formatRange(total.min, total.max) + ' גרם ' + bucket.massName);
        }
      } else if (family === 'volume') {
        if (total.max >= 1000) {
          parts.push(formatRange(total.min / 1000, total.max / 1000) + ' ליטר ' + bucket.massName);
        } else {
          parts.push(formatRange(total.min, total.max) + ' מ"ל ' + bucket.massName);
        }
      } else if (family === 'spoon') {
        parts.push(formatSpoonTotal(total.min, total.max, bucket.massName));
      } else if (family === 'count') {
        parts.push(formatRange(total.min, total.max) + ' ' + nameForCount);
      } else {
        // חבילות / קופסאות / שיני / צרור וכו'
        const displayName = family === 'שיני' ? 'שום' : bucket.singular;
        parts.push(
          formatRange(total.min, total.max) + ' ' + unitLabel(total.label, total.max) + ' ' + displayName
        );
      }
    }

    if (parts.length === 0) {
      parts.push(bucket.singular);
    }
    let displayText = parts.join(' + ');
    if (!bucket.unquantifiedNote && bucket.hasUnquantified && bucket.totals.size > 0) {
      displayText += ' (+ עוד בלי כמות)';
    }
    if (bucket.unquantifiedNote) {
      displayText += parts.length > 0 && bucket.totals.size > 0
        ? ' (+ ' + bucket.unquantifiedNote + ')'
        : ' (' + bucket.unquantifiedNote + ')';
    }

    grouped[bucket.category].push({
      key: bucket.key,
      name: bucket.singular,
      category: bucket.category,
      displayText,
      sources: Array.from(bucket.sources),
      sourceCount: bucket.sources.size,
      pantryStaple: PANTRY_STAPLE_KEYS.has(bucket.key),
      prepNotes: bucket.prepNotes,
      unquantifiedNote: bucket.unquantifiedNote,
      isManual: bucket.isManual,
    });
    totalItems += 1;
  }

  for (const cat of CATEGORY_ORDER) {
    grouped[cat].sort((a, b) => a.name.localeCompare(b.name, 'he'));
  }

  return { grouped, totalItems };
}

export interface GroceryTextOptions {
  hiddenKeys?: Record<string, boolean>;
  overrides?: Record<string, string>;
}

export function buildGroceryWhatsAppText(
  recipes: SavedGroceryRecipe[],
  grouped: Record<SupermarketCategory, AggregatedGroceryItem[]>,
  checkedKeys: Record<string, boolean>,
  manualItems: string[],
  options: GroceryTextOptions = {}
): string {
  const hiddenKeys = options.hiddenKeys || {};
  const overrides = options.overrides || {};
  // פריטים ידניים שלא אוחדו עדיין לתוך grouped מסווגים כאן לאותו סדר מדפים
  let effectiveGrouped = grouped;
  if (manualItems.length > 0) {
    const manualGrouped = aggregateGroceryList([], manualItems).grouped;
    effectiveGrouped = Object.fromEntries(
      CATEGORY_ORDER.map((cat) => [cat, [...(grouped[cat] || []), ...(manualGrouped[cat] || [])]])
    ) as Record<SupermarketCategory, AggregatedGroceryItem[]>;
  }

  const recipeNames = recipes.map((r) => r.title + ' (' + r.servings + ' מנות)').join(', ');
  const lines: string[] = ['🛒 *רשימת קניות מאוחדת*'];
  if (recipeNames) lines.push('📋 *מתכונים:* ' + recipeNames);
  lines.push('');

  for (const cat of CATEGORY_ORDER) {
    const items = (effectiveGrouped[cat] || []).filter(
      (item) => !checkedKeys[item.key] && !hiddenKeys[item.key]
    );
    if (items.length === 0) continue;
    lines.push('*' + cat + ':*');
    for (const item of items) {
      const text = overrides[item.key]?.trim() || item.displayText;
      const notes = item.prepNotes.length > 0 ? ' (' + item.prepNotes.join(', ') + ')' : '';
      const pantry = item.pantryStaple ? ' — בדרך כלל יש בבית' : '';
      lines.push('☐ ' + text + notes + pantry);
    }
    lines.push('');
  }

  return lines.join('\n').trim();
}


export function extractPrepChecklist(steps: string[], ingredients: string[]): PrepTaskItem[] {
  const tasks: PrepTaskItem[] = [];
  const seen = new Set<string>();

  const ACTIVE_COOKING_CLAUSE_RE =
    /(?:להקציף|מקציפים|לערבב|מערבבים|לאפות|אופים|לטגן|מטגנים|לבשל|מבשלים|להרתיח\s+(?:ה?רוטב|ה?תערובת|ה?מרק)|מרתיחים|לשפוך|שופכים|לצקת|יוצקים|לקפל|מקפלים|ללוש|לשים|לרדד|מרדדים|להוסיף|מוסיפים|להפוך|הופכים|להגיש|מגישים|\d+\s*(?:[-–]\s*\d+\s*)?(?:דקות|דקה|שעות|שעה)|עד\s+להזהבה|עד\s+ש|אש\s+(?:נמוכה|בינונית|גבוהה))/i;

  const addTask = (category: PrepTaskItem['category'], rawText: string) => {
    const clean = rawText
      .replace(/^(?:יש\s+)?/, '')
      .replace(/[,.;:]+$/, '')
      .trim();
    if (clean.length < 5) return;
    if (ACTIVE_COOKING_CLAUSE_RE.test(clean)) return;

    const normKey = clean.toLowerCase();
    if (!seen.has(normKey)) {
      seen.add(normKey);
      tasks.push({
        id: 'prep-' + tasks.length + '-' + normKey.slice(0, 12),
        category,
        text: clean,
      });
    }
  };

  for (const step of steps) {
    if (step.trim().startsWith('### ')) continue;

    const clauses = step
      .split(/[,.;]|\b(?:ואז|ולאחר\s+מכן|במקביל)\b/)
      .map((c) => c.trim())
      .filter(Boolean);

    for (const clause of clauses) {
      if (ACTIVE_COOKING_CLAUSE_RE.test(clause)) continue;

      // חימום מוקדם מיועד אך ורק לתנור, גריל או פלנצ'ה (לא חימום מחבת/סיר עם שמן לטיגון)
      if (/(?:לחמם|מחממים|להדליק)\s+(?:מראש\s+)?(?:את\s+)?(?:ה?תנור|ה?גריל|ה?פלנצ'ה)/i.test(clause)) {
        addTask('חימום מוקדם', clause);
        continue;
      }

      if (
        /(?:לקצוץ|קוצצים|לפרוס|פורסים|לחתוך|חותכים|לגרד|מגרדים|לכתוש|כותשים|לקלף|מקלפים|לגלען|לפלט)/i.test(
          clause
        )
      ) {
        addTask('חיתוך וקיצוץ', clause);
        continue;
      }

      if (/(?:לשטוף|שוטפים|לסנן|מסננים|להשרות|משרים|להפשיר|מפשירים|להרתיח\s+מים)/i.test(clause)) {
        addTask('שטיפה, השריה וסינון', clause);
        continue;
      }

      if (
        /(?:לרפד\s+תבנית|לשמן\s+תבנית|להפריד\s+ביצים|להמיס\s+(?:חמאה|שוקולד))/i.test(
          clause
        )
      ) {
        addTask('הכנות מקדימות נוספות', clause);
      }
    }
  }

  for (const ing of ingredients) {
    const cleanIng = ing.replace(/\(~[^)]+\)/g, '').trim();
    if (/(?:קצוץ|קצוצים|קצוצות)/.test(cleanIng)) {
      addTask('חיתוך וקיצוץ', 'לקצוץ: ' + cleanIng);
    } else if (/(?:פרוס|פרוסים|פרוסות)/.test(cleanIng)) {
      addTask('חיתוך וקיצוץ', 'לפרוס: ' + cleanIng);
    } else if (/(?:חתוך|חתוכים|חתוכות|למקלות|לקוביות)/.test(cleanIng)) {
      addTask('חיתוך וקיצוץ', 'לחתוך: ' + cleanIng);
    } else if (/(?:מגורד|מגורדים|מגורדות)/.test(cleanIng)) {
      addTask('חיתוך וקיצוץ', 'לגרד: ' + cleanIng);
    } else if (/(?:כתוש|כתושים|כתושות)/.test(cleanIng)) {
      addTask('חיתוך וקיצוץ', 'לכתוש: ' + cleanIng);
    } else if (/(?:מסונן|מסוננים|מסוננות|מושרה|מושרים)/.test(cleanIng)) {
      addTask('שטיפה, השריה וסינון', 'להכין מראש: ' + cleanIng);
    }
  }

  return tasks;
}
