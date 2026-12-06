export interface BackupPayload {
  version: number;
  exportedAt: string;
  entries: Record<string, string>;
}

function encodeUtf8Base64(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function decodeUtf8Base64(base64: string): string {
  const binary = atob(base64.trim());
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function createLocalStorageBackup(): BackupPayload {
  const entries: Record<string, string> = {};
  if (typeof window !== 'undefined') {
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (!key) continue;
      if (key.startsWith('__next') || key.startsWith('ally-')) continue;
      const val = window.localStorage.getItem(key);
      if (val !== null) {
        entries[key] = val;
      }
    }
  }
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    entries,
  };
}

export function exportAsSyncCode(): string {
  const payload = createLocalStorageBackup();
  return 'RECIPE_SYNC_V1:' + encodeUtf8Base64(JSON.stringify(payload));
}

export function restoreFromBackupInput(rawInput: string): { restoredKeys: number } {
  const trimmed = rawInput.trim();
  let jsonString = trimmed;

  if (trimmed.startsWith('RECIPE_SYNC_V1:')) {
    const encodedPart = trimmed.slice('RECIPE_SYNC_V1:'.length);
    jsonString = decodeUtf8Base64(encodedPart);
  }

  const parsed = JSON.parse(jsonString) as Partial<BackupPayload>;
  if (!parsed || typeof parsed.entries !== 'object' || parsed.entries === null) {
    throw new Error('פורמט קובץ או קוד הסנכרון אינו תקין.');
  }

  const keys = Object.keys(parsed.entries);
  for (const key of keys) {
    const value = parsed.entries[key];
    if (typeof value === 'string') {
      window.localStorage.setItem(key, value);
    }
  }

  return { restoredKeys: keys.length };
}
