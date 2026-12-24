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
import {
  isFirebaseConfigured,
  saveLocalFirebaseConfig,
  clearLocalFirebaseConfig,
  subscribeToFirebaseSyncSpace,
  pushToFirebaseSyncSpace,
} from '@/lib/firebaseSync';

interface CloudSyncManagerProps {
  darkMode: boolean;
}

interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const DEFAULT_CLOUD_SYNC_KEY = 'gilad-recipes-auto-sync';
const SYNC_KEY_STORAGE = 'smart_recipe_cloud_sync_key';
const LAST_TS_STORAGE = 'smart_recipe_cloud_last_ts';
const META_KEYS = new Set([
  SYNC_KEY_STORAGE,
  'smart_recipe_cloud_device_id',
  LAST_TS_STORAGE,
  'smart_recipe_firebase_config_json',
]);

function normalizeEntries(raw: Record<string, string> | null | undefined): Record<string, string> {
  const normalized: Record<string, string> = {};
  if (!raw || typeof raw !== 'object') return normalized;
  const sortedKeys = Object.keys(raw).sort();
  for (const k of sortedKeys) {
    if (!['smart_recipe_scaler_book_v1', 'smart_recipe_grocery_recipes_v1', 'vault_show_starred_cat', 'vault_keep_starred_regular', 'vault_per_star_keep_regular'].includes(k)) continue;
    const v = raw[k];
    if (typeof v === 'string' && v.length <= 5000000) {
      normalized[k] = v;
    }
  }
  return normalized;
}

export default function CloudSyncManager({ darkMode }: CloudSyncManagerProps) {
  const [firebaseReady, setFirebaseReady] = useState<boolean>(() => isFirebaseConfigured());
  const [supabaseReady, setSupabaseReady] = useState<boolean>(() => isSupabaseConfigured());
  const [activeSyncKey, setActiveSyncKey] = useState<string>(DEFAULT_CLOUD_SYNC_KEY);
  const [inputKey, setInputKey] = useState<string>(DEFAULT_CLOUD_SYNC_KEY);
  const [fbConfigJsonInput, setFbConfigJsonInput] = useState<string>('');
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  useEffect(() => {
    if (!isModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopImmediatePropagation(); setIsModalOpen(false); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [isModalOpen]);
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'synced' | 'error'>('idle');
  const [statusNote, setStatusNote] = useState<string>('');

  // מצב רשת והתקנת PWA (Offline Support)
  const [isOffline, setIsOffline] = useState<boolean>(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  // הפניות לניהול Screen Wake Lock API מול כפתור "מצב בישול" הקיים באפליקציה
  const wakeLockRef = useRef<WakeLockSentinelLike | null>(null);
  const cookModeActiveRef = useRef<boolean>(false);
  const explicitEventReceivedRef = useRef<boolean>(false);

  const isApplyingRemoteRef = useRef<boolean>(false);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastAppliedVersionRef = useRef<string>('');
  const lastPushedSnapshotRef = useRef<string>('');
  const didInitialAutoSyncRef = useRef<boolean>(false);

  const requestScreenWakeLock = useCallback(async () => {
    if (typeof navigator === 'undefined') return;
    if (wakeLockRef.current && !wakeLockRef.current.released) return;
    const navWithWakeLock = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
    };
    if (!navWithWakeLock.wakeLock) return;
    try {
      wakeLockRef.current = await navWithWakeLock.wakeLock.request('screen');
    } catch {
      // הדפדפן חסם נעילת מסך (למשל במצב חיסכון בסוללה)
    }
  }, []);

  const releaseScreenWakeLock = useCallback(async () => {
    if (wakeLockRef.current && !wakeLockRef.current.released) {
      await wakeLockRef.current.release().catch(() => {});
    }
    wakeLockRef.current = null;
  }, []);

  const syncWakeLockState = useCallback(
    async (active: boolean) => {
      cookModeActiveRef.current = active;
      if (active) {
        await requestScreenWakeLock();
      } else {
        await releaseScreenWakeLock();
      }
    },
    [requestScreenWakeLock, releaseScreenWakeLock]
  );

  // חיבור אוטומטי לכפתור "מצב בישול" הקיים בראש האתר (ללא כפתור נוסף)
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleCustomCookMode = (e: Event) => {
      const detail = (e as CustomEvent<{ active?: boolean }>).detail;
      if (typeof detail?.active === 'boolean') {
        explicitEventReceivedRef.current = true;
        syncWakeLockState(detail.active);
      }
    };

    const handleDocumentClick = (e: MouseEvent) => {
      if (explicitEventReceivedRef.current) return;
      const target = e.target as HTMLElement | null;
      const btn = target?.closest('button, [role="button"]') as HTMLElement | null;
      if (!btn) return;

      const label = (btn.textContent || '').trim();
      if (!label.includes('מצב בישול')) return;

      const isExiting =
        label.includes('יציאה') ||
        label.includes('סיום') ||
        label.includes('סגור') ||
        label.includes('בטל');

      const nextActive = isExiting ? false : !cookModeActiveRef.current;
      syncWakeLockState(nextActive);

      // אימות מצב הכפתור ב-DOM מיד לאחר עדכון ה-State של React
      setTimeout(() => {
        if (explicitEventReceivedRef.current) return;
        const buttons = Array.from(document.querySelectorAll('button, [role="button"]'));
        const cookButtons = buttons.filter((b) => (b.textContent || '').includes('מצב בישול'));
        if (cookButtons.length === 0) return;

        const hasExitLabel = cookButtons.some((b) => {
          const txt = b.textContent || '';
          return txt.includes('יציאה') || txt.includes('סיום') || txt.includes('פעיל');
        });
        const hasPressedAttr = cookButtons.some((b) => b.getAttribute('aria-pressed') === 'true');

        if (hasExitLabel || hasPressedAttr) {
          syncWakeLockState(true);
        }
      }, 80);
    };

    const handleVisibilityWake = () => {
      if (document.visibilityState === 'visible' && cookModeActiveRef.current) {
        requestScreenWakeLock();
      }
    };

    window.addEventListener('smart-recipe-cook-mode', handleCustomCookMode);
    document.addEventListener('click', handleDocumentClick, true);
    document.addEventListener('visibilitychange', handleVisibilityWake);

    return () => {
      window.removeEventListener('smart-recipe-cook-mode', handleCustomCookMode);
      document.removeEventListener('click', handleDocumentClick, true);
      document.removeEventListener('visibilitychange', handleVisibilityWake);
      releaseScreenWakeLock();
    };
  }, [syncWakeLockState, requestScreenWakeLock, releaseScreenWakeLock]);

  // רישום Service Worker + Web App Manifest + האזנה למצב Offline
  useEffect(() => {
    if (typeof window === 'undefined') return;

    if (!document.querySelector('link[rel="manifest"]')) {
      const link = document.createElement('link');
      link.rel = 'manifest';
      link.href = '/manifest.json';
      document.head.appendChild(link);
    }

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }

    setIsOffline(!navigator.onLine);
    const goOnline = () => setIsOffline(false);
    const goOffline = () => setIsOffline(true);

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };

    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);

    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
    };
  }, []);

  const applyRemoteEntriesLive = useCallback((remotePayload: Record<string, string>, versionTag: string) => {
    if (typeof window === 'undefined') return;
    isApplyingRemoteRef.current = true;
    try {
      const cleanRemote = normalizeEntries(remotePayload);
      const existingKeys: string[] = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const k = window.localStorage.key(i);
        if (k && ['smart_recipe_scaler_book_v1', 'smart_recipe_grocery_recipes_v1', 'vault_show_starred_cat', 'vault_keep_starred_regular', 'vault_per_star_keep_regular'].includes(k)) {
          existingKeys.push(k);
        }
      }

      const remoteKeys = Object.keys(cleanRemote);
      const remoteKeySet = new Set(remoteKeys);
      const changedKeys: string[] = [];

      for (const oldKey of existingKeys) {
        if (!remoteKeySet.has(oldKey)) {
          window.localStorage.removeItem(oldKey);
          changedKeys.push(oldKey);
        }
      }

      for (const newKey of remoteKeys) {
        const val = cleanRemote[newKey];
        if (window.localStorage.getItem(newKey) !== val) {
          window.localStorage.setItem(newKey, val);
          changedKeys.push(newKey);
        }
      }

      if (versionTag) {
        window.localStorage.setItem(LAST_TS_STORAGE, versionTag);
        lastAppliedVersionRef.current = versionTag;
      }
      lastPushedSnapshotRef.current = JSON.stringify(cleanRemote);

      if (changedKeys.length > 0) {
        window.dispatchEvent(
          new CustomEvent('smart-recipe-cloud-updated', {
            detail: { payload: cleanRemote, updatedAt: versionTag, changedKeys },
          })
        );
        window.dispatchEvent(new Event('local-storage'));
        for (const k of changedKeys) {
          window.dispatchEvent(
            new StorageEvent('storage', {
              key: k,
              newValue: cleanRemote[k] ?? null,
              storageArea: window.localStorage,
            })
          );
        }
      }
    } finally {
      isApplyingRemoteRef.current = false;
    }
  }, []);

  const syncWithFallbackSupabase = useCallback(
    async (keyToUse: string, isInitial = false) => {
      const resolved = await resolveSupabaseConfig();
      const ok = Boolean(resolved.url && resolved.anonKey);
      setSupabaseReady(ok);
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
              lastAppliedVersionRef.current = saved.updated_at;
            }
          }
          setSyncStatus('synced');
          return;
        }

        const remoteClean = normalizeEntries(remote.payload);
        const remoteSnapshot = JSON.stringify(remoteClean);
        const remoteTs = remote.updated_at || '';

        if (remote.updated_by === deviceId && remoteSnapshot === localSnapshot) {
          setSyncStatus('synced');
          return;
        }

        if (remoteSnapshot !== localSnapshot && (isInitial || remoteTs !== lastAppliedVersionRef.current)) {
          applyRemoteEntriesLive(remoteClean, remoteTs);
        }
        setSyncStatus('synced');
      } catch (err) {
        setSyncStatus('error');
        setStatusNote(err instanceof Error ? err.message : 'שגיאת סנכרון');
      }
    },
    [applyRemoteEntriesLive]
  );

  const scheduleCloudUpload = useCallback((keyToUse: string) => {
    if (!keyToUse || isApplyingRemoteRef.current) return;
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);

    setSyncStatus('syncing');
    debounceTimerRef.current = setTimeout(async () => {
      const entries = normalizeEntries(collectSyncableEntries());
      const snapshot = JSON.stringify(entries);
      if (snapshot === lastPushedSnapshotRef.current) {
        setSyncStatus('synced');
        return;
      }

      const deviceId = getOrCreateDeviceId();
      try {
        if (isFirebaseConfigured()) {
          const versionMs = await pushToFirebaseSyncSpace(keyToUse, entries, deviceId);
          lastPushedSnapshotRef.current = snapshot;
          lastAppliedVersionRef.current = String(versionMs);
          window.localStorage.setItem(LAST_TS_STORAGE, String(versionMs));
          setSyncStatus('synced');
          setStatusNote('');
        } else {
          const resolved = await resolveSupabaseConfig();
          if (resolved.url && resolved.anonKey) {
            const saved = await pushCloudState(keyToUse, entries, deviceId);
            lastPushedSnapshotRef.current = snapshot;
            if (saved.updated_at) {
              lastAppliedVersionRef.current = saved.updated_at;
              window.localStorage.setItem(LAST_TS_STORAGE, saved.updated_at);
            }
            setSyncStatus('synced');
            setStatusNote('');
          }
        }
      } catch (err) {
        setSyncStatus('error');
        setStatusNote(err instanceof Error ? err.message : 'שגיאה בשמירה לענן');
      }
    }, 350);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || didInitialAutoSyncRef.current) return;
    didInitialAutoSyncRef.current = true;

    const savedKey = (window.localStorage.getItem(SYNC_KEY_STORAGE) || DEFAULT_CLOUD_SYNC_KEY).trim();
    const resolvedKey = savedKey || DEFAULT_CLOUD_SYNC_KEY;
    window.localStorage.setItem(SYNC_KEY_STORAGE, resolvedKey);

    lastAppliedVersionRef.current = window.localStorage.getItem(LAST_TS_STORAGE) || '';
    lastPushedSnapshotRef.current = JSON.stringify(normalizeEntries(collectSyncableEntries()));

    setActiveSyncKey(resolvedKey);
    setInputKey(resolvedKey);
    setFirebaseReady(isFirebaseConfigured());
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !activeSyncKey) return;

    const origSetItem = window.localStorage.setItem.bind(window.localStorage);
    const origRemoveItem = window.localStorage.removeItem.bind(window.localStorage);

    window.localStorage.setItem = (key: string, value: string) => {
      origSetItem(key, value);
      if (!META_KEYS.has(key) && !isApplyingRemoteRef.current) {
        scheduleCloudUpload(activeSyncKey);
      }
    };

    window.localStorage.removeItem = (key: string) => {
      origRemoveItem(key);
      if (!META_KEYS.has(key) && !isApplyingRemoteRef.current) {
        scheduleCloudUpload(activeSyncKey);
      }
    };

    let unsubscribeFirebase: (() => void) | null = null;
    let fallbackInterval: ReturnType<typeof setInterval> | null = null;

    if (firebaseReady) {
      setSyncStatus('syncing');
      unsubscribeFirebase = subscribeToFirebaseSyncSpace(
        activeSyncKey,
        async (remoteDoc) => {
          const deviceId = getOrCreateDeviceId();
          const localClean = normalizeEntries(collectSyncableEntries());
          const localSnapshot = JSON.stringify(localClean);

          if (!remoteDoc) {
            if (Object.keys(localClean).length > 0) {
              const ts = await pushToFirebaseSyncSpace(activeSyncKey, localClean, deviceId);
              lastPushedSnapshotRef.current = localSnapshot;
              lastAppliedVersionRef.current = String(ts);
            }
            setSyncStatus('synced');
            return;
          }

          const remoteClean = normalizeEntries(remoteDoc.payload);
          const remoteSnapshot = JSON.stringify(remoteClean);

          if (remoteDoc.updatedBy === deviceId && remoteSnapshot === localSnapshot) {
            setSyncStatus('synced');
            return;
          }

          if (remoteSnapshot !== localSnapshot) {
            applyRemoteEntriesLive(remoteClean, String(remoteDoc.updatedAtMs));
          }
          setSyncStatus('synced');
        },
        (err) => {
          setSyncStatus('error');
          setStatusNote(err.message);
        }
      );
    } else {
      syncWithFallbackSupabase(activeSyncKey, true);
      fallbackInterval = setInterval(() => {
        syncWithFallbackSupabase(activeSyncKey, false);
      }, 4000);
    }

    return () => {
      window.localStorage.setItem = origSetItem;
      window.localStorage.removeItem = origRemoveItem;
      if (unsubscribeFirebase) unsubscribeFirebase();
      if (fallbackInterval) clearInterval(fallbackInterval);
    };
  }, [firebaseReady, activeSyncKey, scheduleCloudUpload, applyRemoteEntriesLive, syncWithFallbackSupabase]);

  const handleSaveFirebaseJson = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const cleaned = fbConfigJsonInput.trim();
      const parsed = JSON.parse(cleaned);
      if (!parsed.apiKey || !parsed.projectId || !parsed.appId) {
        setStatusNote('האובייקט חייב לכלול apiKey, projectId ו-appId.');
        return;
      }
      saveLocalFirebaseConfig(parsed);
      setFirebaseReady(true);
      setStatusNote('✅ הגדרות Firebase נשמרו והסנכרון בזמן אמת הופעל!');
      setFbConfigJsonInput('');
    } catch {
      setStatusNote('פורמט JSON לא תקין. הדבק את אובייקט ההגדרות של Firebase במבנה JSON תקני.');
    }
  };

  const handleConnectKey = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = inputKey.trim().toLowerCase() || DEFAULT_CLOUD_SYNC_KEY;
    window.localStorage.setItem(SYNC_KEY_STORAGE, clean);
    window.localStorage.removeItem(LAST_TS_STORAGE);
    lastAppliedVersionRef.current = '';
    setActiveSyncKey(clean);
    setStatusNote('מרחב הסנכרון עודכן ל-' + clean);
  };

  const handleInstallApp = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  };

  return (
    <div dir="rtl" className="max-w-6xl mx-auto px-4 pt-3 pb-1 flex flex-wrap items-center justify-end gap-2">
      {isOffline && (
        <span className="px-3 py-1.5 rounded-xl text-xs font-bold border border-amber-500/50 bg-amber-500/15 text-amber-400">
          📴 מצב ללא אינטרנט (Offline) — המתכונים זמינים מהמטמון
        </span>
      )}

      {installPrompt && (
        <button
          type="button"
          onClick={handleInstallApp}
          className="px-3 py-1.5 rounded-xl text-xs font-bold border border-sky-500/50 bg-sky-500/15 text-sky-400 hover:bg-sky-500/25 transition cursor-pointer"
        >
          📲 התקן כאפליקציה
        </button>
      )}

      <button
        type="button"
        onClick={() => {
          setStatusNote('');
          setIsModalOpen(true);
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
            ? '🔄 מסנכרן שינויים...'
            : syncStatus === 'error'
            ? '⚠️ שגיאת סנכרון ענן'
            : '🔄 סנכרון וגיבוי בין מכשירים'}
        </span>
      </button>

      {isModalOpen && (
        <div
          className="layer-sync fixed inset-0 bg-black/70 flex items-center justify-center p-3"
          onClick={() => setIsModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={
              'w-full max-w-none w-full rounded-2xl border p-5 shadow-2xl space-y-4 ' +
              (darkMode
                ? 'bg-slate-900 border-slate-700 text-slate-100'
                : 'bg-white border-stone-200 text-stone-900')
            }
          >
            <div className="flex items-center justify-between border-b pb-3 border-slate-700/30">
              <div>
                <h3 className="font-bold text-base">🔄 סנכרון וגיבוי בין מכשירים</h3>
                <p className={'text-xs ' + (darkMode ? 'text-slate-400' : 'text-stone-500')}>
                  {firebaseReady
                    ? '🔥 מחובר ל-Firebase Firestore בזמן אמת (ללא רענון דף)'
                    : supabaseReady
                    ? '☁️ פועל כרגע על גיבוי Supabase (ניתן לחבר Firebase למטה)'
                    : 'הזן הגדרות Firebase Firestore לסנכרון חי בין מכשירים'}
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

            <form onSubmit={handleConnectKey} className="space-y-2">
              <label className="text-xs font-bold block">מרחב סנכרון משותף לכל המכשירים:</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  dir="ltr"
                  value={inputKey}
                  onChange={(e) => setInputKey(e.target.value)}
                  className={
                    'flex-1 px-3 py-2 rounded-xl border text-sm font-mono focus:outline-none ' +
                    (darkMode
                      ? 'bg-slate-800 border-slate-700 text-white'
                      : 'bg-stone-50 border-stone-300 text-stone-900')
                  }
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                >
                  חבר
                </button>
              </div>
            </form>

            {!firebaseReady && (
              <form onSubmit={handleSaveFirebaseJson} className="space-y-2 pt-2 border-t border-slate-700/30">
                <label className="text-xs font-bold block">
                  הדבקת הגדרות Firebase (JSON) לחיבור מיידי:
                </label>
                <textarea
                  dir="ltr"
                  rows={4}
                  placeholder={'{"apiKey":"...","projectId":"...","appId":"..."}'}
                  value={fbConfigJsonInput}
                  onChange={(e) => setFbConfigJsonInput(e.target.value)}
                  className={
                    'w-full px-3 py-2 rounded-xl border text-xs font-mono focus:outline-none ' +
                    (darkMode
                      ? 'bg-slate-800 border-slate-700 text-white'
                      : 'bg-stone-50 border-stone-300 text-stone-900')
                  }
                />
                <button
                  type="submit"
                  className="w-full py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold cursor-pointer"
                >
                  🔥 הפעל סנכרון Firebase
                </button>
              </form>
            )}

            {firebaseReady && !process.env.NEXT_PUBLIC_FIREBASE_API_KEY && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    clearLocalFirebaseConfig();
                    setFirebaseReady(false);
                    setStatusNote('הגדרות Firebase המקומיות נוקו.');
                  }}
                  className="text-xs text-red-400 hover:underline cursor-pointer"
                >
                  נקה הגדרות Firebase מקומיות
                </button>
              </div>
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
