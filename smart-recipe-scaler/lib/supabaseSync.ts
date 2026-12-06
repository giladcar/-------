export interface CloudSyncRecord {
  sync_key: string;
  payload: Record<string, string>;
  updated_by: string | null;
  updated_at: string;
}

const META_KEYS = new Set([
  'smart_recipe_cloud_sync_key',
  'smart_recipe_cloud_device_id',
  'smart_recipe_cloud_last_ts',
]);

export function isSupabaseConfigured(): boolean {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const key = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();
  return Boolean(url && key);
}

export function getOrCreateDeviceId(): string {
  if (typeof window === 'undefined') return 'server';
  let id = window.localStorage.getItem('smart_recipe_cloud_device_id');
  if (!id) {
    id = 'dev-' + Math.random().toString(36).slice(2, 10) + '-' + Date.now().toString(36);
    window.localStorage.setItem('smart_recipe_cloud_device_id', id);
  }
  return id;
}

export function collectSyncableEntries(): Record<string, string> {
  const entries: Record<string, string> = {};
  if (typeof window === 'undefined') return entries;

  for (let i = 0; i < window.localStorage.length; i++) {
    const key = window.localStorage.key(i);
    if (!key) continue;
    if (META_KEYS.has(key)) continue;
    if (key.startsWith('__next') || key.startsWith('ally-')) continue;
    const val = window.localStorage.getItem(key);
    if (val !== null) {
      entries[key] = val;
    }
  }
  return entries;
}

function getHeaders(anonKey: string, extra?: Record<string, string>): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    apikey: anonKey,
    Authorization: 'Bearer ' + anonKey,
    ...(extra || {}),
  };
}

export async function pullCloudState(syncKey: string): Promise<CloudSyncRecord | null> {
  const baseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/$/, '');
  const anonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();
  if (!baseUrl || !anonKey || !syncKey.trim()) return null;

  const endpoint =
    baseUrl +
    '/rest/v1/recipe_sync_spaces?sync_key=eq.' +
    encodeURIComponent(syncKey.trim()) +
    '&select=sync_key,payload,updated_by,updated_at';

  const res = await fetch(endpoint, {
    method: 'GET',
    headers: getHeaders(anonKey),
    cache: 'no-store',
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error('שגיאת קריאה מ-Supabase (' + res.status + '): ' + errText);
  }

  const rows = (await res.json()) as CloudSyncRecord[];
  if (!Array.isArray(rows) || rows.length === 0) return null;
  return rows[0];
}

export async function pushCloudState(
  syncKey: string,
  entries: Record<string, string>,
  deviceId: string
): Promise<CloudSyncRecord> {
  const baseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/$/, '');
  const anonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();
  if (!baseUrl || !anonKey) {
    throw new Error('משתני הסביבה של Supabase אינם מוגדרים.');
  }

  const nowIso = new Date().toISOString();
  const endpoint = baseUrl + '/rest/v1/recipe_sync_spaces?on_conflict=sync_key';

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: getHeaders(anonKey, {
      Prefer: 'resolution=merge-duplicates,return=representation',
    }),
    body: JSON.stringify({
      sync_key: syncKey.trim(),
      payload: entries,
      updated_by: deviceId,
      updated_at: nowIso,
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error('שגיאת שמירה ב-Supabase (' + res.status + '): ' + errText);
  }

  const rows = (await res.json()) as CloudSyncRecord[];
  if (Array.isArray(rows) && rows.length > 0) {
    return rows[0];
  }
  return {
    sync_key: syncKey.trim(),
    payload: entries,
    updated_by: deviceId,
    updated_at: nowIso,
  };
}
