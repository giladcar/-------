import { SavedRecipeItem, loadSavedRecipes, normalizeSavedRecipes } from '@/lib/recipeBook';
import {
  subscribeToFirebaseSyncSpace,
  pushToFirebaseSyncSpace,
  isFirebaseConfigured,
} from '@/lib/firebaseSync';
import {
  getOrCreateDeviceId,
  pullCloudState,
  pushCloudState,
  resolveSupabaseConfig,
} from '@/lib/supabaseSync';

export const BOOK_STORAGE_KEY = 'smart_recipe_scaler_book_v1';
export const BOOK_LOCAL_WRITE_EVENT = 'smart-recipe-book-local-write';
export const BOOK_REMOTE_UPDATED_EVENT = 'smart-recipe-book-remote-updated';
export const BOOK_SYNC_STATUS_EVENT = 'smart-recipe-book-sync-status';

const DEFAULT_SYNC_SPACE_KEY = 'gilad-recipes-auto-sync';
const SYNC_KEY_STORAGE = 'smart_recipe_cloud_sync_key';

export type LiveBookSyncStatus = 'live' | 'syncing' | 'offline' | 'error';

function emitSyncStatus(status: LiveBookSyncStatus, detail?: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent(BOOK_SYNC_STATUS_EVENT, {
      detail: { status, detail: detail || '' },
    })
  );
}

function getActiveSpaceKey(): string {
  if (typeof window === 'undefined') return DEFAULT_SYNC_SPACE_KEY;
  const existing = (window.localStorage.getItem(SYNC_KEY_STORAGE) || '').trim();
  if (existing) return existing;
  window.localStorage.setItem(SYNC_KEY_STORAGE, DEFAULT_SYNC_SPACE_KEY);
  return DEFAULT_SYNC_SPACE_KEY;
}

function parseBookJson(raw: string | undefined | null): SavedRecipeItem[] | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? normalizeSavedRecipes(parsed) : null;
  } catch {
    return null;
  }
}

function serializeBook(items: SavedRecipeItem[]): string {
  return JSON.stringify(Array.isArray(items) ? items : []);
}

function writeBookSilentlyToStorage(items: SavedRecipeItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(BOOK_STORAGE_KEY, serializeBook(items));
  } catch {
    // חריגת מכסת אחסון מקומי
  }
}

export function startLiveBookSync(): () => void {
  if (typeof window === 'undefined') return () => {};

  const spaceKey = getActiveSpaceKey();
  const deviceId = getOrCreateDeviceId();

  let isDisposed = false;
  let isApplyingRemote = false;
  let uploadTimer: ReturnType<typeof setTimeout> | null = null;
  let fallbackPollTimer: ReturnType<typeof setInterval> | null = null;
  let unsubscribeFirebase: (() => void) | null = null;
  let lastSyncedSerialized = serializeBook(loadSavedRecipes());
  let pendingLocalSerialized: string | null = null;
  let useSupabaseFallback = !isFirebaseConfigured();

  const applyRemoteBook = (remoteItemsIn: SavedRecipeItem[]) => {
    let remoteItems = normalizeSavedRecipes(remoteItemsIn);
    if (pendingLocalSerialized && pendingLocalSerialized !== serializeBook(remoteItems)) {
      // שינוי מקומי שטרם עלה לא נדרס: מקומי גובר על אותו id, תוספות מרוחקות נשמרות
      const localItems = parseBookJson(pendingLocalSerialized) || loadSavedRecipes();
      const localIds = new Set(localItems.map((r) => r.id));
      remoteItems = [...localItems, ...remoteItems.filter((r) => !localIds.has(r.id))];
      const mergedSerialized = serializeBook(remoteItems);
      pendingLocalSerialized = mergedSerialized;
      writeBookSilentlyToStorage(remoteItems);
      window.dispatchEvent(new CustomEvent(BOOK_REMOTE_UPDATED_EVENT, { detail: { recipes: remoteItems } }));
      void pushBookNow(remoteItems);
      return;
    }
    const remoteSerialized = serializeBook(remoteItems);
    if (remoteSerialized === lastSyncedSerialized) {
      emitSyncStatus(navigator.onLine ? 'live' : 'offline');
      return;
    }

    isApplyingRemote = true;
    try {
      lastSyncedSerialized = remoteSerialized;
      writeBookSilentlyToStorage(remoteItems);
      window.dispatchEvent(
        new CustomEvent(BOOK_REMOTE_UPDATED_EVENT, {
          detail: { recipes: remoteItems },
        })
      );
      emitSyncStatus(navigator.onLine ? 'live' : 'offline');
    } finally {
      isApplyingRemote = false;
    }
  };

  const pushBookNow = async (itemsToPush: SavedRecipeItem[]) => {
    if (isDisposed || isApplyingRemote) return;
    const serialized = serializeBook(normalizeSavedRecipes(itemsToPush));
    pendingLocalSerialized = serialized;

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      emitSyncStatus('offline');
      return;
    }

    emitSyncStatus('syncing');
    const payload: Record<string, string> = {
      [BOOK_STORAGE_KEY]: serialized,
    };

    try {
      if (!useSupabaseFallback && isFirebaseConfigured()) {
        await pushToFirebaseSyncSpace(spaceKey, payload, deviceId);
        lastSyncedSerialized = serialized;
        if (pendingLocalSerialized === serialized) pendingLocalSerialized = null;
        if (!isDisposed) emitSyncStatus('live');
        return;
      }
    } catch {
      useSupabaseFallback = true;
    }

    try {
      const sb = await resolveSupabaseConfig();
      if (sb.url && sb.anonKey) {
        const existing = await pullCloudState(spaceKey);
        const mergedPayload: Record<string, string> = { [BOOK_STORAGE_KEY]: serialized };
        for (const [k, v] of Object.entries(existing?.payload || {})) {
          if (k === BOOK_STORAGE_KEY) continue;
          if (['smart_recipe_grocery_recipes_v1', 'vault_show_starred_cat', 'vault_keep_starred_regular', 'vault_per_star_keep_regular'].includes(k) && typeof v === 'string') {
            mergedPayload[k] = v;
          }
        }
        await pushCloudState(spaceKey, mergedPayload, deviceId);
        lastSyncedSerialized = serialized;
        if (pendingLocalSerialized === serialized) pendingLocalSerialized = null;
        if (!isDisposed) emitSyncStatus('live');
      } else if (!isDisposed) {
        emitSyncStatus('error', 'אין חיבור לענן');
      }
    } catch (err) {
      if (!isDisposed) {
        emitSyncStatus('error', err instanceof Error ? err.message : 'שגיאת סנכרון');
      }
    }
  };

  const scheduleBookPush = (items: SavedRecipeItem[]) => {
    if (isDisposed || isApplyingRemote) return;
    if (uploadTimer) clearTimeout(uploadTimer);
    uploadTimer = setTimeout(() => {
      void pushBookNow(items);
    }, 220);
  };

  const pullFromSupabaseOnce = async () => {
    if (isDisposed) return;
    try {
      const sb = await resolveSupabaseConfig();
      if (!sb.url || !sb.anonKey) return;
      const remote = await pullCloudState(spaceKey);
      if (!remote || !remote.payload) return;
      const remoteItems = parseBookJson(remote.payload[BOOK_STORAGE_KEY]);
      if (remoteItems) {
        applyRemoteBook(remoteItems);
      }
    } catch {
      // ניסיון חוזר במחזור הבא
    }
  };

  const startSupabaseFallbackPolling = () => {
    if (fallbackPollTimer || isDisposed) return;
    void pullFromSupabaseOnce();
    fallbackPollTimer = setInterval(() => {
      if (typeof navigator !== 'undefined' && navigator.onLine) {
        void pullFromSupabaseOnce();
      }
    }, 3000);
  };

  // האזנה לשמירה/עריכה/מחיקה מקומית בספר המתכונים בלבד
  const handleLocalBookWrite = (e: Event) => {
    if (isDisposed || isApplyingRemote) return;
    const detail = (e as CustomEvent<{ recipes?: SavedRecipeItem[] }>).detail;
    const items = Array.isArray(detail?.recipes) ? detail.recipes : loadSavedRecipes();
    scheduleBookPush(items);
  };

  // סנכרון מיידי בין לשוניות פתוחות באותו דפדפן
  const handleWindowStorage = (e: StorageEvent) => {
    if (isDisposed || e.key !== BOOK_STORAGE_KEY) return;
    const parsed = parseBookJson(e.newValue);
    if (parsed) {
      applyRemoteBook(parsed);
    }
  };

  // סנכרון מיידי כשהמסך נדלק או בחזרה ללשונית/חיבור לרשת
  const handleWakeOrOnline = () => {
    if (isDisposed) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      emitSyncStatus('offline');
      return;
    }
    const currentLocal = loadSavedRecipes();
    const currentSerialized = serializeBook(currentLocal);
    if (currentSerialized !== lastSyncedSerialized) {
      void pushBookNow(currentLocal);
    } else if (useSupabaseFallback) {
      void pullFromSupabaseOnce();
    } else {
      emitSyncStatus('live');
    }
  };

  const handleOffline = () => {
    if (!isDisposed) emitSyncStatus('offline');
  };

  const handleVisibilityChange = () => {
    if (document.visibilityState === 'visible') {
      handleWakeOrOnline();
    }
  };

  window.addEventListener(BOOK_LOCAL_WRITE_EVENT, handleLocalBookWrite);
  window.addEventListener('storage', handleWindowStorage);
  window.addEventListener('online', handleWakeOrOnline);
  window.addEventListener('offline', handleOffline);
  window.addEventListener('focus', handleWakeOrOnline);
  document.addEventListener('visibilitychange', handleVisibilityChange);

  // חיבור בזמן אמת ל-Firebase Firestore (onSnapshot)
  if (!useSupabaseFallback && isFirebaseConfigured()) {
    emitSyncStatus('syncing');
    unsubscribeFirebase = subscribeToFirebaseSyncSpace(
      spaceKey,
      async (remoteDoc) => {
        if (isDisposed) return;
        const localItems = loadSavedRecipes();

        if (!remoteDoc) {
          // מסמך חדש בענן: מעלה רק אם יש מתכונים מקומיים (מונע דריסה ממכשיר ריק)
          if (localItems.length > 0) {
            await pushBookNow(localItems);
          } else {
            emitSyncStatus('live');
          }
          return;
        }

        const remoteItems = parseBookJson(remoteDoc.payload?.[BOOK_STORAGE_KEY]);
        if (!remoteItems) {
          if (localItems.length > 0) {
            await pushBookNow(localItems);
          } else {
            emitSyncStatus('live');
          }
          return;
        }

        applyRemoteBook(remoteItems);
      },
      () => {
        useSupabaseFallback = true;
        startSupabaseFallbackPolling();
      }
    );
  } else {
    startSupabaseFallbackPolling();
  }

  return () => {
    isDisposed = true;
    if (uploadTimer) clearTimeout(uploadTimer);
    if (fallbackPollTimer) clearInterval(fallbackPollTimer);
    if (unsubscribeFirebase) unsubscribeFirebase();
    window.removeEventListener(BOOK_LOCAL_WRITE_EVENT, handleLocalBookWrite);
    window.removeEventListener('storage', handleWindowStorage);
    window.removeEventListener('online', handleWakeOrOnline);
    window.removeEventListener('offline', handleOffline);
    window.removeEventListener('focus', handleWakeOrOnline);
    document.removeEventListener('visibilitychange', handleVisibilityChange);
  };
}
