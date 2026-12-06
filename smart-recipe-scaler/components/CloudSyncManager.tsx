'use client';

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

const DEFAULT_CLOUD_SYNC_KEY = 'gilad-recipes-auto-sync';
const SYNC_KEY_STORAGE = 'smart_recipe_cloud_sync_key';
const LAST_TS_STORAGE = 'smart_recipe_cloud_last_ts';
const META_KEYS = new Set([
  SYNC_KEY_STORAGE,
  'smart_recipe_cloud_device_id',
  LAST_TS_STORAGE,
]);

function normalizeEntries(raw: Record<string, string> | null | undefined): Record<string, string> {
  const normalized: Record<string, string> = {};
  if (!raw || typeof raw !== 'object') return normalized;
  const sortedKeys = Object.keys(raw).sort();
  for (const k of sortedKeys) {
    if (!k || META_KEYS.has(k) || k.startsWith('__next') || k.startsWith('ally-')) continue;
    const v = raw[k];
    if (typeof v === 'string' && v.trim() !== '') {
      normalized[k] = v;
    }
  }
  return normalized;
}

export default function CloudSyncManager({ darkMode }: CloudSyncManagerProps) {
  const [configured, setConfigured] = useState<boolean>(() => isSupabaseConfigured());
  const [checkingConfig, setCheckingConfig] = useState<boolean>(true);
  const [activeSyncKey, setActiveSyncKey] = useState<string>(DEFAULT_CLOUD_SYNC_KEY);
  const [inputKey, setInputKey] = useState<string>(DEFAULT_CLOUD_SYNC_KEY);
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'synced' | 'error'>('idle');
  const [statusNote, setStatusNote] = useState<string>('');
  const [hasRemoteUpdateNotice, setHasRemoteUpdateNotice] = useState<boolean>(false);

  const isApplyingRemoteRef = useRef<boolean>(false);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastAppliedTsRef = useRef<string>('');
  const lastPushedSnapshotRef = useRef<string>('');
  const didInitialAutoSyncRef = useRef<boolean>(false);

  const ensureConfig = useCallback(async (): Promise<boolean> => {
    const resolved = await resolveSupabaseConfig();
    const ok = Boolean(resolved.url && resolved.anonKey);
    setConfigured(ok);
    setCheckingConfig(false);
    return ok;
  }, []);

  const applyRemoteEntriesSilently = useCallback((remotePayload: Record<string, string>, remoteTs: string) => {
    if (typeof window === 'undefined') return;
    isApplyingRemoteRef.current = true;
    try {
      const cleanRemote = normalizeEntries(remotePayload);
      const existingKeys: string[] = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const k = window.localStorage.key(i);
        if (k && !META_KEYS.has(k) && !k.startsWith('__next') && !k.startsWith('ally-')) {
          existingKeys.push(k);
        }
      }

      const remoteKeys = Object.keys(cleanRemote);
      const remoteKeySet = new Set(remoteKeys);

      for (const oldKey of existingKeys) {
        if (!remoteKeySet.has(oldKey)) {
          window.localStorage.removeItem(oldKey);
        }
      }

      for (const newKey of remoteKeys) {
        const val = cleanRemote[newKey];
        if (window.localStorage.getItem(newKey) !== val) {
          window.localStorage.setItem(newKey, val);
        }
      }

      if (remoteTs) {
        window.localStorage.setItem(LAST_TS_STORAGE, remoteTs);
        lastAppliedTsRef.current = remoteTs;
      }
      lastPushedSnapshotRef.current = JSON.stringify(cleanRemote);

      window.dispatchEvent(
        new CustomEvent('smart-recipe-cloud-updated', {
          detail: { payload: cleanRemote, updatedAt: remoteTs },
        })
      );
      setHasRemoteUpdateNotice(true);
    } finally {
      isApplyingRemoteRef.current = false;
    }
  }, []);

  const syncDownFromCloud = useCallback(
    async (keyToUse: string, isInitialConnect = false) => {
      const ok = await ensureConfig();
      if (!ok || !keyToUse) return;
      try {
        const remote = await pullCloudState(keyToUse);
        const deviceId = getOrCreateDeviceId();
        const localClean = normalizeEntries(collectSyncableEntries());
        const localSnapshot = JSON.stringify(localClean);

        if (!remote) {
          if (localSnapshot !== lastPushedSnapshotRef.current) {
            const saved = await pushCloudState(keyToUse, localClean, deviceId);
            lastPushedSnapshotRef.current = localSnapshot;
            if (saved.updated_at) {
              window.localStorage.setItem(LAST_TS_STORAGE, saved.updated_at);
              lastAppliedTsRef.current = saved.updated_at;
            }
          }
          setSyncStatus('synced');
          return;
        }

        const remoteClean = normalizeEntries(remote.payload);
        const remoteSnapshot = JSON.stringify(remoteClean);

        if (remote.updated_by === deviceId && remoteSnapshot === localSnapshot) {
          if (remote.updated_at) {
            window.localStorage.setItem(LAST_TS_STORAGE, remote.updated_at);
            lastAppliedTsRef.current = remote.updated_at;
          }
          setSyncStatus('synced');
          return;
        }

        const localTs = lastAppliedTsRef.current || window.localStorage.getItem(LAST_TS_STORAGE) || '';
        const remoteTime = Date.parse(remote.updated_at || '');
        const localTime = localTs ? Date.parse(localTs) : 0;

        if (remoteSnapshot !== localSnapshot && (isInitialConnect || (!Number.isNaN(remoteTime) && remoteTime > localTime))) {
          applyRemoteEntriesSilently(remoteClean, remote.updated_at || '');
        } else if (remote.updated_at) {
          window.localStorage.setItem(LAST_TS_STORAGE, remote.updated_at);
          lastAppliedTsRef.current = remote.updated_at;
        }

        setSyncStatus('synced');
      } catch (err) {
        setSyncStatus('error');
        setStatusNote(err instanceof Error ? err.message : 'שגיאת סנכרון מול הענן');
      }
    },
    [ensureConfig, applyRemoteEntriesSilently]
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
          const entries = normalizeEntries(collectSyncableEntries());
          const snapshot = JSON.stringify(entries);
          if (snapshot === lastPushedSnapshotRef.current) {
            setSyncStatus('synced');
            return;
          }
          const deviceId = getOrCreateDeviceId();
          const saved = await pushCloudState(keyToUse, entries, deviceId);
          lastPushedSnapshotRef.current = snapshot;
          if (saved.updated_at) {
            window.localStorage.setItem(LAST_TS_STORAGE, saved.updated_at);
            lastAppliedTsRef.current = saved.updated_at;
          }
          setSyncStatus('synced');
          setStatusNote('');
        } catch (err) {
          setSyncStatus('error');
          setStatusNote(err instanceof Error ? err.message : 'שגיאה בשמירה לענן');
        }
      }, 900);
    },
    [ensureConfig]
  );

  useEffect(() => {
    if (typeof window === 'undefined' || didInitialAutoSyncRef.current) return;
    didInitialAutoSyncRef.current = true;

    const savedKey = (window.localStorage.getItem(SYNC_KEY_STORAGE) || DEFAULT_CLOUD_SYNC_KEY).trim();
    const resolvedKey = savedKey || DEFAULT_CLOUD_SYNC_KEY;
    window.localStorage.setItem(SYNC_KEY_STORAGE, resolvedKey);

    const savedTs = window.localStorage.getItem(LAST_TS_STORAGE) || '';
    lastAppliedTsRef.current = savedTs;
    lastPushedSnapshotRef.current = JSON.stringify(normalizeEntries(collectSyncableEntries()));

    setActiveSyncKey(resolvedKey);
    setInputKey(resolvedKey);

    ensureConfig().then((ok) => {
      if (ok) {
        syncDownFromCloud(resolvedKey, true);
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
    }, 10000);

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

  const handleConnectKey = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = inputKey.trim().toLowerCase() || DEFAULT_CLOUD_SYNC_KEY;
    window.localStorage.setItem(SYNC_KEY_STORAGE, clean);
    window.localStorage.removeItem(LAST_TS_STORAGE);
    lastAppliedTsRef.current = '';
    setActiveSyncKey(clean);
    setSyncStatus('syncing');
    setStatusNote('מסנכרן נתונים מול הענן...');
    await syncDownFromCloud(clean, true);
  };

  const handleResetToDefault = async () => {
    window.localStorage.setItem(SYNC_KEY_STORAGE, DEFAULT_CLOUD_SYNC_KEY);
    window.localStorage.removeItem(LAST_TS_STORAGE);
    lastAppliedTsRef.current = '';
    setInputKey(DEFAULT_CLOUD_SYNC_KEY);
    setActiveSyncKey(DEFAULT_CLOUD_SYNC_KEY);
    setSyncStatus('syncing');
    setStatusNote('מחזיר לחיבור אוטומטי לכל המכשירים...');
    await syncDownFromCloud(DEFAULT_CLOUD_SYNC_KEY, true);
  };

  return (
    <div dir="rtl" className="max-w-6xl mx-auto px-4 pt-3 pb-1 flex flex-wrap items-center justify-end gap-2">
      {hasRemoteUpdateNotice && (
        <button
          type="button"
          onClick={() => {
            setHasRemoteUpdateNotice(false);
            window.location.reload();
          }}
          className="px-3 py-1.5 rounded-xl text-xs font-bold border border-sky-500/50 bg-sky-500/15 text-sky-400 hover:bg-sky-500/25 transition cursor-pointer"
        >
          🔄 יש עדכון חדש מהענן — לחץ לרענון ידני
        </button>
      )}

      <button
        type="button"
        onClick={() => {
          setStatusNote('');
          setIsModalOpen(true);
          ensureConfig();
        }}
        className={
          'px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer flex items-center gap-2 ' +
          (syncStatus === 'error'
            ? 'bg-red-950/40 border-red-500/50 text-red-300'
            : darkMode
            ? 'bg-emerald-950/50 border-emerald-500/50 text-emerald-300 hover:bg-emerald-900/50'
            : 'bg-emerald-50 border-emerald-300 text-emerald-900 hover:bg-emerald-100')
        }
      >
        <span>
          {syncStatus === 'syncing'
            ? '☁️ מסנכרן אוטומטית...'
            : syncStatus === 'error'
            ? '⚠️ שגיאת סנכרון ענן'
            : '☁️ סנכרון ענן אוטומטי פעיל (' + activeSyncKey + ')'}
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
                <h3 className="font-bold text-base">☁️ סנכרון ענן אוטומטי בין כל המכשירים</h3>
                <p className={'text-xs ' + (darkMode ? 'text-slate-400' : 'text-stone-500')}>
                  הסנכרון פועל ברקע ללא רענון כפוי של הדף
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
                  הגדר ב-<code>.env.local</code> וב-Vercel את המשתנים <code>SUPABASE_URL</code> ו-<code>SUPABASE_KEY</code> ובצע Redeploy.
                </div>
              </div>
            ) : (
              <form onSubmit={handleConnectKey} className="space-y-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold">מרחב סנכרון פעיל:</label>
                    <button
                      type="button"
                      onClick={handleResetToDefault}
                      className="text-xs text-sky-500 hover:underline font-semibold cursor-pointer"
                    >
                      אפס לברירת מחדל אוטומטית
                    </button>
                  </div>
                  <input
                    type="text"
                    dir="ltr"
                    value={inputKey}
                    onChange={(e) => setInputKey(e.target.value)}
                    className={
                      'w-full px-3 py-2 rounded-xl border text-sm font-mono focus:outline-none ' +
                      (darkMode
                        ? 'bg-slate-800 border-slate-700 text-white'
                        : 'bg-stone-50 border-stone-300 text-stone-900')
                    }
                  />
                </div>

                <button
                  type="submit"
                  className="w-full py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                >
                  🔄 סנכרן עכשיו
                </button>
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
          </div>
        </div>
      )}
    </div>
  );
}
