type GeminiTier = { primary: string; fallback: string };
let cachedTiers: GeminiTier | null = null;
let cachedAt = 0;
const CACHE_TTL_MS = 10 * 60 * 1000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const GEMINI_QUALITY = {
  // לפי בקשת גילעד: הכי נמוך וחסכוני. Flash-Lite ראשון תמיד,
  // חשיבה מינימלית, ורק בעומס/כשל עוברים ל-Flash רגיל כגיבוי.
  primaryModel: () => 'gemini-flash-lite-latest',
  fallbackModel: 'gemini-flash-latest',
  thinkingLevel: 'MINIMAL',
  maxOutputTokens: 4096,
} as const;

function versionScore(name: string): number {
  const m = name.match(/gemini-(\d+(?:\.\d+)?)/i);
  return m ? Number(m[1]) : 0;
}

async function discoverTiers(apiKey: string): Promise<GeminiTier> {
  if (cachedTiers && Date.now() - cachedAt < CACHE_TTL_MS) return cachedTiers;
  const fallback = { primary: GEMINI_QUALITY.primaryModel(), fallback: GEMINI_QUALITY.fallbackModel };
  try {
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models', {
      headers: { 'x-goog-api-key': apiKey },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return fallback;
    const data = await res.json();
    const models: string[] = (Array.isArray(data?.models) ? data.models : [])
      .filter((m: any) => (m?.supportedGenerationMethods || []).includes('generateContent'))
      .map((m: any) => String(m?.name || '').replace(/^models\//, ''))
      .filter((n: string) => /gemini/i.test(n) && /flash/i.test(n) && !/(tts|image|audio|embedding|live)/i.test(n))
      .sort((a: string, b: string) => versionScore(b) - versionScore(a) || b.localeCompare(a));
    const primary = models.find((m) => /lite/i.test(m)) || fallback.primary;
    const flash = models.find((m) => !/lite/i.test(m)) || fallback.fallback;
    cachedTiers = { primary, fallback: flash };
    cachedAt = Date.now();
    return cachedTiers;
  } catch {
    return fallback;
  }
}

function withQuality(body: Record<string, unknown>, thinking: 'level' | 'budget' | 'none'): Record<string, unknown> {
  const generationConfig: Record<string, unknown> = {
    temperature: 0.1,
    ...((body.generationConfig as Record<string, unknown>) || {}),
    // חסכוני תמיד, גם אם קורא ביקש יותר
    maxOutputTokens: GEMINI_QUALITY.maxOutputTokens,
  };
  if (thinking === 'level') {
    generationConfig.thinkingConfig = { thinkingLevel: GEMINI_QUALITY.thinkingLevel };
  } else if (thinking === 'budget') {
    generationConfig.thinkingConfig = { thinkingBudget: 0 };
  } else if (thinking === 'none') {
    delete generationConfig.thinkingConfig;
  }
  return { ...body, generationConfig };
}

async function post(model: string, apiKey: string, body: Record<string, unknown>, timeoutMs: number): Promise<Response> {
  return fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
}

async function tagged(res: Response, model: string, thinking: string, fallbackUsed: boolean): Promise<Response> {
  const headers = new Headers(res.headers);
  headers.set('x-gemini-model', model);
  headers.set('x-gemini-thinking', thinking);
  headers.set('x-gemini-fallback', fallbackUsed ? '1' : '0');
  return new Response(await res.arrayBuffer(), { status: res.status, statusText: res.statusText, headers });
}

export async function callGeminiWithRetryAndFallback(
  apiKey: string,
  requestBody: Record<string, unknown>,
  preferredModel?: string
): Promise<Response> {
  const deadline = Date.now() + 30000;
  const remaining = () => Math.max(5000, deadline - Date.now());
  let tiers: GeminiTier = { primary: preferredModel && /lite/i.test(preferredModel) ? preferredModel : GEMINI_QUALITY.primaryModel(), fallback: GEMINI_QUALITY.fallbackModel };
  let last: Response | null = null;

  const attempts: Array<{ model: () => string; thinking: 'level' | 'budget' | 'none'; fallback: boolean }> = [
    { model: () => tiers.primary, thinking: 'level', fallback: false },
    { model: () => tiers.primary, thinking: 'level', fallback: false }, // ניסיון חוזר אחד בעומס/רשת
    { model: () => tiers.fallback, thinking: 'level', fallback: true },
  ];

  for (let i = 0; i < attempts.length; i++) {
    const a = attempts[i];
    try {
      let res = await post(a.model(), apiKey, withQuality(requestBody, a.thinking), Math.min(20000, remaining()));
      // מודל לא קיים: גלה שמות פעילים בחשבון ונסה שוב באותה דרגה
      if (res.status === 404) {
        const discovered = await discoverTiers(apiKey);
        if (discovered.primary !== tiers.primary || discovered.fallback !== tiers.fallback) {
          tiers = discovered;
          res = await post(a.model(), apiKey, withQuality(requestBody, a.thinking), Math.min(20000, remaining()));
        }
      }
      // thinkingLevel לא נתמך במודל ישן: תקציב חשיבה 0, ואז בלי thinking
      if (res.status === 400) {
        const peek = await res.clone().text().catch(() => '');
        if (/thinking/i.test(peek)) {
          res = await post(a.model(), apiKey, withQuality(requestBody, 'budget'), Math.min(20000, remaining()));
          if (res.ok) return tagged(res, a.model(), 'MINIMAL', a.fallback);
          if (res.status === 400) {
            res = await post(a.model(), apiKey, withQuality(requestBody, 'none'), Math.min(20000, remaining()));
            if (res.ok) return tagged(res, a.model(), 'model-default', a.fallback);
          }
        }
      }
      if (res.ok) return tagged(res, a.model(), GEMINI_QUALITY.thinkingLevel, a.fallback);
      last = res;
      if (res.status !== 429 && res.status !== 503 && res.status !== 404) {
        return tagged(res, a.model(), GEMINI_QUALITY.thinkingLevel, a.fallback);
      }
      if (i === 0) await sleep(1200);
    } catch (err) {
      if (i === attempts.length - 1) throw err;
      await sleep(800);
    }
  }
  return tagged(last!, tiers.fallback, GEMINI_QUALITY.thinkingLevel, true);
}

export function geminiMetaFromResponse(res: Response) {
  return {
    aiModel: res.headers.get('x-gemini-model') || GEMINI_QUALITY.primaryModel(),
    aiThinking: res.headers.get('x-gemini-thinking') || GEMINI_QUALITY.thinkingLevel,
    aiFallbackUsed: res.headers.get('x-gemini-fallback') === '1',
  };
}

export const RECIPE_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    title: { type: 'STRING' },
    ingredients: { type: 'ARRAY', items: { type: 'STRING' } },
    equipment: { type: 'ARRAY', items: { type: 'STRING' } },
    steps: { type: 'ARRAY', items: { type: 'STRING' } },
    notes: { type: 'ARRAY', items: { type: 'STRING' } },
    yieldText: { type: 'STRING' },
    prepTimeText: { type: 'STRING' },
    cookTimeText: { type: 'STRING' },
    totalTimeText: { type: 'STRING' },
  },
  required: ['title', 'ingredients', 'equipment', 'steps', 'notes'],
} as const;

export async function geminiGenerateContentFetch(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
  if (urlStr.includes('generativelanguage.googleapis.com') && urlStr.includes(':generateContent') && typeof init?.body === 'string') {
    try {
      const parsedUrl = new URL(urlStr);
      const apiKey = parsedUrl.searchParams.get('key') || process.env.GEMINI_API_KEY || '';
      const parsedBody = JSON.parse(init.body);
      if (apiKey && parsedBody && typeof parsedBody === 'object') {
        return await callGeminiWithRetryAndFallback(apiKey, parsedBody);
      }
    } catch { /* ממשיך ל-fetch רגיל */ }
  }
  return fetch(input, init);
}
