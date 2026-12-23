let cachedDiscoveredTiers: { lite: string; standard: string } | null = null;
let cachedAt = 0;
const CACHE_TTL_MS = 10 * 60 * 1000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function discoverFallbackTiers(
  apiKey: string
): Promise<{ lite: string; standard: string }> {
  if (cachedDiscoveredTiers && Date.now() - cachedAt < CACHE_TTL_MS) {
    return cachedDiscoveredTiers;
  }

  const fallback = {
    lite: 'gemini-flash-lite-latest',
    standard: 'gemini-flash-latest',
  };

  try {
    const listRes = await fetch('https://generativelanguage.googleapis.com/v1beta/models', {
      headers: { 'x-goog-api-key': apiKey },
      signal: AbortSignal.timeout(15000),
    });
    if (!listRes.ok) return fallback;

    const data = await listRes.json();
    const models: Array<{ name?: string; supportedGenerationMethods?: string[] }> =
      Array.isArray(data?.models) ? data.models : [];

    const validModels = models
      .filter((m) => {
        const name = (m.name || '').toLowerCase();
        const methods = m.supportedGenerationMethods || [];
        return (
          methods.includes('generateContent') &&
          name.includes('gemini') &&
          name.includes('flash') &&
          !name.includes('tts') &&
          !name.includes('image') &&
          !name.includes('audio') &&
          !name.includes('embedding')
        );
      })
      .map((m) => (m.name || '').replace(/^models\//, ''))
      .filter(Boolean)
      .sort((a, b) => b.localeCompare(a));

    const liteCandidate = validModels.find((m) => m.toLowerCase().includes('lite'));
    const standardCandidate = validModels.find((m) => !m.toLowerCase().includes('lite'));

    const resolved = {
      lite: liteCandidate || fallback.lite,
      standard: standardCandidate || fallback.standard,
    };

    cachedDiscoveredTiers = resolved;
    cachedAt = Date.now();
    return resolved;
  } catch {
    return fallback;
  }
}

async function postToGeminiModel(
  baseUrl: string,
  model: string,
  apiKey: string,
  requestBody: Record<string, unknown>
): Promise<Response> {
  return fetch(baseUrl + '/models/' + encodeURIComponent(model) + ':generateContent', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify(requestBody),
    signal: AbortSignal.timeout(60000),
  });
}

export async function callGeminiWithRetryAndFallback(
  apiKey: string,
  requestBody: Record<string, unknown>,
  _preferredModel?: string
): Promise<Response> {
  const baseUrl = 'https://generativelanguage.googleapis.com/v1beta';
  let liteModel = cachedDiscoveredTiers?.lite || 'gemini-flash-lite-latest';
  let standardModel = cachedDiscoveredTiers?.standard || 'gemini-flash-latest';
  let lastResponse: Response | null = null;

  // =========================================================================
  // שלב 1: הדרגה הנמוכה ביותר (Flash-Lite) — עד 2 ניסיונות
  // =========================================================================
  for (let attempt = 1; attempt <= 2; attempt++) {
    let res = await postToGeminiModel(baseUrl, liteModel, apiKey, requestBody);

    // אם שם המודל החזיר 404, מאתרים אוטומטית את שם ה-Lite הפעיל ומבצעים את הניסיון
    if (res.status === 404) {
      const discovered = await discoverFallbackTiers(apiKey);
      standardModel = discovered.standard;
      if (discovered.lite && discovered.lite !== liteModel) {
        liteModel = discovered.lite;
        res = await postToGeminiModel(baseUrl, liteModel, apiKey, requestBody);
      }
    }

    if (res.ok) {
      return res;
    }

    lastResponse = res;

    // שגיאת בקשה או הרשאה (400/401/403) — עצירה מיידית ללא בזבוז ניסיונות
    if (res.status !== 503 && res.status !== 429 && res.status !== 404) {
      return res;
    }

    // אם זו שגיאת עומס (503/429) בניסיון הראשון — ממתינים רגע לניסיון השני באותה דרגה
    if ((res.status === 503 || res.status === 429) && attempt === 1) {
      await sleep(1100);
      continue;
    }

    // אחרי 2 כישלונות (או 404 ללא מודל Lite זמין), יוצאים לדרגה שמעליו
    break;
  }

  // =========================================================================
  // שלב 2: הדרגה שמעליו (Flash) — ניסיון 1 בלבד
  // =========================================================================
  let upperRes = await postToGeminiModel(baseUrl, standardModel, apiKey, requestBody);

  if (upperRes.status === 404) {
    const discovered = await discoverFallbackTiers(apiKey);
    if (discovered.standard && discovered.standard !== standardModel) {
      standardModel = discovered.standard;
      upperRes = await postToGeminiModel(baseUrl, standardModel, apiKey, requestBody);
    }
  }

  return upperRes || lastResponse!;
}

/**
 * מעטפת תואמת-fetch לכל נתיבי ה-API הקיימים (תמונות, קישורים וטקסט)
 */
export async function geminiGenerateContentFetch(
  input: string | URL | Request,
  init?: RequestInit
): Promise<Response> {
  const urlStr =
    typeof input === 'string'
      ? input
      : input instanceof URL
      ? input.toString()
      : input.url;

  if (
    urlStr.includes('generativelanguage.googleapis.com') &&
    urlStr.includes(':generateContent') &&
    typeof init?.body === 'string'
  ) {
    try {
      const parsedUrl = new URL(urlStr);
      const apiKey = parsedUrl.searchParams.get('key') || process.env.GEMINI_API_KEY || '';
      const parsedBody = JSON.parse(init.body);

      if (apiKey && parsedBody && typeof parsedBody === 'object') {
        return await callGeminiWithRetryAndFallback(apiKey, parsedBody);
      }
    } catch {
      // במקרה של מבנה לא סטנדרטי, ממשיך ל-fetch הרגיל
    }
  }

  return fetch(input, init);
}
