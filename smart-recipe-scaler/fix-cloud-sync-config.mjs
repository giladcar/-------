import fs from 'fs';
import path from 'path';

const rootDir = process.cwd();
const pkgPath = path.join(rootDir, 'package.json');

if (!fs.existsSync(pkgPath)) {
  console.error('❌ לא נמצא package.json. הרץ מתוך תיקיית smart-recipe-scaler.');
  process.exit(1);
}

const useSrc = fs.existsSync(path.join(rootDir, 'src', 'app'));
const apiDir = path.join(rootDir, useSrc ? 'src/app/api/supabase-config' : 'app/api/supabase-config');
const libDir = path.join(rootDir, useSrc ? 'src/lib' : 'lib');
const componentsDir = path.join(rootDir, useSrc ? 'src/components' : 'components');

fs.mkdirSync(apiDir, { recursive: true });
fs.mkdirSync(libDir, { recursive: true });
fs.mkdirSync(componentsDir, { recursive: true });

// 1. עדכון /api/supabase-config לקריאת משתני הסביבה מהשרת
const apiRouteCode = `import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  const url = (
    process.env.SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.SUPABASE_PROJECT_URL ||
    ''
  ).trim();

  const anonKey = (
    process.env.SUPABASE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    ''
  ).trim();

  return NextResponse.json(
    {
      configured: Boolean(url && anonKey),
      url,
      anonKey,
    },
    { status: 200 }
  );
}
`;

fs.writeFileSync(path.join(apiDir, 'route.ts'), apiRouteCode, 'utf8');
console.log('✅ עודכן ' + path.join(apiDir, 'route.ts'));

// 2. עדכון lib/supabaseSync.ts
const supabaseSyncCode = `export interface CloudSyncRecord {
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

let runtimeConfigCache: { url: string; anonKey: string } | null = null;

export async function resolveSupabaseConfig(): Promise<{ url: string; anonKey: string }> {
  if (runtimeConfigCache && runtimeConfigCache.url && runtimeConfigCache.anonKey) {
    return runtimeConfigCache;
  }

  const envUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const envKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();
  if (envUrl && envKey) {
    runtimeConfigCache = { url: envUrl.replace(/\\/+$/, ''), anonKey: envKey };
    return runtimeConfigCache;
  }

  if (typeof window !== 'undefined') {
    try {
      const res = await fetch('/api/supabase-config', { cache: 'no-store' });
      if (res.ok) {
        const data = (await res.json()) as { configured?: boolean; url?: string; anonKey?: string };
        const cleanUrl = (data.url || '').trim().replace(/\\/+$/, '');
        const cleanKey = (data.anonKey || '').trim();
        if (cleanUrl && cleanKey) {
          runtimeConfigCache = { url: cleanUrl, anonKey: cleanKey };
          return runtimeConfigCache;
        }
      }
    } catch {}
  }

  return { url: '', anonKey: '' };
}

export function isSupabaseConfigured(): boolean {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const key = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();
  return Boolean((url && key) || (runtimeConfigCache && runtimeConfigCache.url && runtimeConfigCache.anonKey));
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
  const { url: baseUrl, anonKey } = await resolveSupabaseConfig();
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
  const { url: baseUrl, anonKey } = await resolveSupabaseConfig();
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
`;

fs.writeFileSync(path.join(libDir, 'supabaseSync.ts'), supabaseSyncCode, 'utf8');
console.log('✅ עודכן ' + path.join(libDir, 'supabaseSync.ts'));

// 3. עדכון components/CloudSyncManager.tsx כך שיבדוק אסינכרונית את ההגדרות מהשרת
const cloudSyncManagerCode = `'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  resolveSupabaseConfig,
  isSupabaseConfigured,
  getOrCreateDeviceId,
  collectSyncableEntries,
  pullCloudState,
  pushCloudState,
} from '@/lib/supabaseSync';

interface CloudSyncManagerProps {
  darkMode: boolean;
}

const SYNC_KEY_STORAGE = 'smart_recipe_cloud_sync_key';
const LAST_TS_STORAGE = 'smart_recipe_cloud_last_ts';
const META_KEYS = new Set([
  SYNC_KEY_STORAGE,
  'smart_recipe_cloud_device_id',
  LAST_TS_STORAGE,
]);

export default function CloudSyncManager({ darkMode }: CloudSyncManagerProps) {
  const [configured, setConfigured] = useState<boolean>(() => isSupabaseConfigured());
  const [checkingConfig, setCheckingConfig] = useState<boolean>(true);
  const [activeSyncKey, setActiveSyncKey] = useState<string>('');
  const [inputKey, setInputKey] = useState<string>('');
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'synced' | 'error'>('idle');
  const [statusNote, setStatusNote] = useState<string>('');
  const [pendingReload, setPendingReload] = useState<boolean>(false);

  const isApplyingRemoteRef = useRef<boolean>(false);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastAppliedTsRef = useRef<string>('');

  const ensureConfig = useCallback(async (): Promise<boolean> => {
    const resolved = await resolveSupabaseConfig();
    const ok = Boolean(resolved.url && resolved.anonKey);
    setConfigured(ok);
    setCheckingConfig(false);
    return ok;
  }, []);

  const applyRemoteEntriesSafely = useCallback((remotePayload: Record<string, string>, remoteTs: string) => {
    if (typeof window === 'undefined') return;
    isApplyingRemoteRef.current = true;
    try {
      const existingKeys: string[] = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const k = window.localStorage.key(i);
        if (k && !META_KEYS.has(k) && !k.startsWith('__next') && !k.startsWith('ally-')) {
          existingKeys.push(k);
        }
      }

      const remoteKeys = Object.keys(remotePayload || {});
      const remoteKeySet = new Set(remoteKeys);

      for (const oldKey of existingKeys) {
        if (!remoteKeySet.has(oldKey)) {
          window.localStorage.removeItem(oldKey);
        }
      }

      for (const newKey of remoteKeys) {
        const val = remotePayload[newKey];
        if (typeof val === 'string') {
          window.localStorage.setItem(newKey, val);
        }
      }

      window.localStorage.setItem(LAST_TS_STORAGE, remoteTs);
      lastAppliedTsRef.current = remoteTs;
    } finally {
      isApplyingRemoteRef.current = false;
    }

    const activeTag = document.activeElement?.tagName;
    if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') {
      setPendingReload(true);
      setStatusNote('☁️ התקבל עדכון ממכשיר אחר — יוחל מיד בסיום ההקלדה');
    } else {
      window.location.reload();
    }
  }, []);

  const syncDownFromCloud = useCallback(
    async (keyToUse: string, isInitialConnect = false) => {
      const ok = await ensureConfig();
      if (!ok || !keyToUse) return;
      try {
        const remote = await pullCloudState(keyToUse);
        const deviceId = getOrCreateDeviceId();

        if (!remote) {
          const localEntries = collectSyncableEntries();
          const saved = await pushCloudState(keyToUse, localEntries, deviceId);
          window.localStorage.setItem(LAST_TS_STORAGE, saved.updated_at);
          lastAppliedTsRef.current = saved.updated_at;
          setSyncStatus('synced');
          setStatusNote('חובר לענן בהצלחה! הנתונים הועלו.');
          return;
        }

        const localTs = lastAppliedTsRef.current || window.localStorage.getItem(LAST_TS_STORAGE) || '';
        const remoteTime = Date.parse(remote.updated_at || '');
        const localTime = localTs ? Date.parse(localTs) : 0;

        if (isInitialConnect || (!Number.isNaN(remoteTime) && remoteTime > localTime)) {
          const currentLocalSnapshot = JSON.stringify(collectSyncableEntries());
          const remoteSnapshot = JSON.stringify(remote.payload || {});

          window.localStorage.setItem(LAST_TS_STORAGE, remote.updated_at);
          lastAppliedTsRef.current = remote.updated_at;
          setSyncStatus('synced');

          if (currentLocalSnapshot !== remoteSnapshot) {
            applyRemoteEntriesSafely(remote.payload || {}, remote.updated_at);
            return;
          }
        }

        setSyncStatus('synced');
      } catch (err) {
        setSyncStatus('error');
        setStatusNote(err instanceof Error ? err.message : 'שגיאת סנכרון מול הענן');
      }
    },
    [ensureConfig, applyRemoteEntriesSafely]
  );

  const scheduleUploadToCloud = useCallback(
    (keyToUse: string) => {
      if (!keyToUse || isApplyingRemoteRef.current) return;
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);

      setSyncStatus('syncing');
      debounceTimerRef.current = setTimeout(async () => {
        const ok = await ensureConfig();
        if (!ok) return;
        try {
          const entries = collectSyncableEntries();
          const deviceId = getOrCreateDeviceId();
          const saved = await pushCloudState(keyToUse, entries, deviceId);
          window.localStorage.setItem(LAST_TS_STORAGE, saved.updated_at);
          lastAppliedTsRef.current = saved.updated_at;
          setSyncStatus('synced');
          setStatusNote('');
        } catch (err) {
          setSyncStatus('error');
          setStatusNote(err instanceof Error ? err.message : 'שגיאה בשמירה לענן');
        }
      }, 650);
    },
    [ensureConfig]
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const savedKey = window.localStorage.getItem(SYNC_KEY_STORAGE) || '';
    const savedTs = window.localStorage.getItem(LAST_TS_STORAGE) || '';
    lastAppliedTsRef.current = savedTs;

    ensureConfig().then((ok) => {
      if (ok && savedKey) {
        setActiveSyncKey(savedKey);
        setInputKey(savedKey);
        syncDownFromCloud(savedKey, false);
      }
    });
  }, [ensureConfig, syncDownFromCloud]);

  useEffect(() => {
    if (typeof window === 'undefined' || !configured || !activeSyncKey) return;

    const origSetItem = window.localStorage.setItem.bind(window.localStorage);
    const origRemoveItem = window.localStorage.removeItem.bind(window.localStorage);

    window.localStorage.setItem = (key: string, value: string) => {
      origSetItem(key, value);
      if (!META_KEYS.has(key) && !isApplyingRemoteRef.current) {
        scheduleUploadToCloud(activeSyncKey);
      }
    };

    window.localStorage.removeItem = (key: string) => {
      origRemoveItem(key);
      if (!META_KEYS.has(key) && !isApplyingRemoteRef.current) {
        scheduleUploadToCloud(activeSyncKey);
      }
    };

    const intervalId = setInterval(() => {
      syncDownFromCloud(activeSyncKey, false);
    }, 6000);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncDownFromCloud(activeSyncKey, false);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.localStorage.setItem = origSetItem;
      window.localStorage.removeItem = origRemoveItem;
      clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [configured, activeSyncKey, scheduleUploadToCloud, syncDownFromCloud]);

  useEffect(() => {
    if (!pendingReload) return;
    const onFocusOut = () => {
      setTimeout(() => {
        const tag = document.activeElement?.tagName;
        if (tag !== 'INPUT' && tag !== 'TEXTAREA') {
          window.location.reload();
        }
      }, 150);
    };
    window.addEventListener('focusout', onFocusOut);
    return () => window.removeEventListener('focusout', onFocusOut);
  }, [pendingReload]);

  const handleConnectKey = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = inputKey.trim().toLowerCase();
    if (clean.length < 3) {
      setStatusNote('יש להזין מזהה סנכרון באורך 3 תווים לפחות (באנגלית או מספרים).');
      return;
    }
    window.localStorage.setItem(SYNC_KEY_STORAGE, clean);
    window.localStorage.removeItem(LAST_TS_STORAGE);
    lastAppliedTsRef.current = '';
    setActiveSyncKey(clean);
    setSyncStatus('syncing');
    setStatusNote('מתחבר ומסנכרן נתונים...');
    await syncDownFromCloud(clean, true);
  };

  const handleDisconnect = () => {
    window.localStorage.removeItem(SYNC_KEY_STORAGE);
    window.localStorage.removeItem(LAST_TS_STORAGE);
    lastAppliedTsRef.current = '';
    setActiveSyncKey('');
    setSyncStatus('idle');
    setStatusNote('הסנכרון לענן נותק במכשיר זה.');
  };

  const handleGenerateRandomCode = () => {
    const code = 'kitchen-' + Math.random().toString(36).slice(2, 7);
    setInputKey(code);
  };

  return (
    <div dir="rtl" className="max-w-6xl mx-auto px-4 pt-3 pb-1 flex flex-wrap items-center justify-end gap-2">
      <button
        type="button"
        onClick={() => {
          setStatusNote('');
          setIsModalOpen(true);
          ensureConfig();
        }}
        className={
          'px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer flex items-center gap-2 ' +
          (activeSyncKey
            ? darkMode
              ? 'bg-emerald-950/50 border-emerald-500/50 text-emerald-300 hover:bg-emerald-900/50'
              : 'bg-emerald-50 border-emerald-300 text-emerald-900 hover:bg-emerald-100'
            : darkMode
            ? 'bg-slate-800 border-slate-700 text-amber-300 hover:bg-slate-700'
            : 'bg-white border-stone-300 text-stone-800 hover:bg-stone-100')
        }
      >
        <span>
          {activeSyncKey
            ? syncStatus === 'syncing'
              ? '☁️ מסנכרן כעת...'
              : syncStatus === 'error'
              ? '⚠️ שגיאת סנכרון ענן'
              : '☁️ מסונכרן לענן (' + activeSyncKey + ')'
            : '☁️ חבר סנכרון ענן בין מכשירים'}
        </span>
      </button>

      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setIsModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={
              'w-full max-w-md rounded-2xl border p-5 shadow-2xl space-y-4 ' +
              (darkMode
                ? 'bg-slate-900 border-slate-700 text-slate-100'
                : 'bg-white border-stone-200 text-stone-900')
            }
          >
            <div className="flex items-center justify-between border-b pb-3 border-slate-700/30">
              <div>
                <h3 className="font-bold text-base">☁️ סנכרון אוטומטי בענן (Supabase)</h3>
                <p className={'text-xs ' + (darkMode ? 'text-slate-400' : 'text-stone-500')}>
                  הזן את אותו מזהה סנכרון במחשב ובטלפון לסנכרון חי
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="w-8 h-8 rounded-lg font-bold hover:bg-slate-500/20 cursor-pointer"
              >
                ✕
              </button>
            </div>

            {checkingConfig && !configured ? (
              <div className="p-3 rounded-xl text-xs font-semibold opacity-75">
                בודק הגדרות חיבור ל-Supabase מול השרת...
              </div>
            ) : !configured ? (
              <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/40 text-red-500 text-xs space-y-1">
                <div className="font-bold">חסרים משתני סביבה של Supabase:</div>
                <div>
                  הגדר ב-<code>.env.local</code> וב-Vercel את המשתנים <code>SUPABASE_URL</code> ו-<code>SUPABASE_KEY</code> (או <code>NEXT_PUBLIC_SUPABASE_URL</code> ו-<code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>) ובצע Redeploy.
                </div>
              </div>
            ) : (
              <form onSubmit={handleConnectKey} className="space-y-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold">מזהה סנכרון אישי (Sync Key):</label>
                    <button
                      type="button"
                      onClick={handleGenerateRandomCode}
                      className="text-xs text-sky-500 hover:underline font-semibold cursor-pointer"
                    >
                      צור קוד אקראי
                    </button>
                  </div>
                  <input
                    type="text"
                    dir="ltr"
                    value={inputKey}
                    onChange={(e) => setInputKey(e.target.value)}
                    placeholder="לדוגמה: gilad-kitchen"
                    className={
                      'w-full px-3 py-2 rounded-xl border text-sm font-mono focus:outline-none ' +
                      (darkMode
                        ? 'bg-slate-800 border-slate-700 text-white'
                        : 'bg-stone-50 border-stone-300 text-stone-900')
                    }
                  />
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    className="flex-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                  >
                    {activeSyncKey ? '🔄 עדכן / סנכרן עכשיו' : '✅ חבר וסנכרן מכשיר זה'}
                  </button>

                  {activeSyncKey && (
                    <button
                      type="button"
                      onClick={handleDisconnect}
                      className="px-3 py-2 rounded-xl bg-red-500/15 hover:bg-red-500/25 text-red-500 text-xs font-bold cursor-pointer"
                    >
                      נתק
                    </button>
                  )}
                </div>
              </form>
            )}

            {statusNote && (
              <div
                className={
                  'p-2.5 rounded-xl text-xs font-semibold ' +
                  (syncStatus === 'error'
                    ? 'bg-red-500/15 text-red-500 border border-red-500/30'
                    : 'bg-emerald-500/15 text-emerald-500 border border-emerald-500/30')
                }
              >
                {statusNote}
              </div>
            )}

            <div className={'text-[11px] leading-relaxed ' + (darkMode ? 'text-slate-400' : 'text-stone-500')}>
              <strong>איך זה עובד?</strong> במכשיר הראשון שבו כבר שמורים מתכונים, הזן מזהה חדש ולחץ חבר — המתכונים יועלו לענן. במכשיר השני הזן את <strong>אותו מזהה בדיוק</strong> וכל המתכונים ירדו אוטומטית.
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
`;

fs.writeFileSync(path.join(componentsDir, 'CloudSyncManager.tsx'), cloudSyncManagerCode, 'utf8');
console.log('✅ עודכן ' + path.join(componentsDir, 'CloudSyncManager.tsx'));