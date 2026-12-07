import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
import {
  getFirestore,
  doc,
  onSnapshot,
  setDoc,
  serverTimestamp,
  Firestore,
  Unsubscribe,
} from 'firebase/firestore';

export interface FirebaseConfigData {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId: string;
  measurementId?: string;
}

export interface FirebaseCloudDoc {
  payload: Record<string, string>;
  updatedBy: string;
  updatedAtMs: number;
}

const DEFAULT_FIREBASE_CONFIG: FirebaseConfigData = {
  apiKey: 'AIzaSyA94tVR-NSTjRu6ntoCP__g6x9fsW2axPA',
  authDomain: 'cofee-admin.firebaseapp.com',
  projectId: 'cofee-admin',
  storageBucket: 'cofee-admin.firebasestorage.app',
  messagingSenderId: '672467184010',
  appId: '1:672467184010:web:f355b216f92da2021b0073',
  measurementId: 'G-L65F87QE18',
};

const LOCAL_FB_CONFIG_KEY = 'smart_recipe_firebase_config_json';
const COLLECTION_NAME = 'recipe_sync_spaces';

export function getFirebaseConfig(): FirebaseConfigData | null {
  const envApiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY || '';
  const envProjectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || '';
  const envAppId = process.env.NEXT_PUBLIC_FIREBASE_APP_ID || '';

  if (envApiKey && envProjectId && envAppId) {
    return {
      apiKey: envApiKey,
      authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || envProjectId + '.firebaseapp.com',
      projectId: envProjectId,
      storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || envProjectId + '.firebasestorage.app',
      messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || '',
      appId: envAppId,
      measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID || '',
    };
  }

  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(LOCAL_FB_CONFIG_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<FirebaseConfigData>;
        if (parsed.apiKey && parsed.projectId && parsed.appId) {
          return {
            apiKey: parsed.apiKey,
            authDomain: parsed.authDomain || parsed.projectId + '.firebaseapp.com',
            projectId: parsed.projectId,
            storageBucket: parsed.storageBucket || parsed.projectId + '.firebasestorage.app',
            messagingSenderId: parsed.messagingSenderId || '',
            appId: parsed.appId,
            measurementId: parsed.measurementId || '',
          };
        }
      }
    } catch {
      // התעלמות מערך מקומי לא תקין וחזרה להגדרות ברירת המחדל
    }
  }

  return DEFAULT_FIREBASE_CONFIG;
}

export function saveLocalFirebaseConfig(config: FirebaseConfigData): void {
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(LOCAL_FB_CONFIG_KEY, JSON.stringify(config));
  }
}

export function clearLocalFirebaseConfig(): void {
  if (typeof window !== 'undefined') {
    window.localStorage.removeItem(LOCAL_FB_CONFIG_KEY);
  }
}

export function isFirebaseConfigured(): boolean {
  return getFirebaseConfig() !== null;
}

function getDbInstance(): Firestore | null {
  const config = getFirebaseConfig();
  if (!config) return null;

  const app: FirebaseApp = getApps().length > 0 ? getApp() : initializeApp(config);
  return getFirestore(app);
}

export function subscribeToFirebaseSyncSpace(
  syncKey: string,
  onRemoteData: (data: FirebaseCloudDoc | null) => void,
  onError: (err: Error) => void
): Unsubscribe | null {
  const db = getDbInstance();
  if (!db || !syncKey) return null;

  const docRef = doc(db, COLLECTION_NAME, syncKey);
  return onSnapshot(
    docRef,
    (snapshot) => {
      if (!snapshot.exists()) {
        onRemoteData(null);
        return;
      }
      const data = snapshot.data();
      const rawPayload = (data?.payload && typeof data.payload === 'object' ? data.payload : {}) as Record<string, string>;
      onRemoteData({
        payload: rawPayload,
        updatedBy: typeof data?.updatedBy === 'string' ? data.updatedBy : '',
        updatedAtMs: typeof data?.updatedAtMs === 'number' ? data.updatedAtMs : Date.now(),
      });
    },
    (error) => {
      onError(new Error(error.message || 'שגיאת חיבור בזמן אמת ל-Firebase Firestore'));
    }
  );
}

export async function pushToFirebaseSyncSpace(
  syncKey: string,
  payload: Record<string, string>,
  deviceId: string
): Promise<number> {
  const db = getDbInstance();
  if (!db) {
    throw new Error('Firebase לא מוגדר');
  }
  const nowMs = Date.now();
  const docRef = doc(db, COLLECTION_NAME, syncKey);
  await setDoc(
    docRef,
    {
      payload,
      updatedBy: deviceId,
      updatedAtMs: nowMs,
      updatedAtServer: serverTimestamp(),
    },
    { merge: false }
  );
  return nowMs;
}
