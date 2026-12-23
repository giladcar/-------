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
      if (!['smart_recipe_scaler_book_v1', 'smart_recipe_grocery_recipes_v1', 'vault_show_starred_cat', 'vault_keep_starred_regular', 'vault_per_star_keep_regular'].includes(key)) continue;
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
  if (!rawInput || rawInput.length > 8_000_000) throw new Error('קוד הסנכרון גדול מדי או ריק.');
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

  const allowed = new Set(['smart_recipe_scaler_book_v1', 'smart_recipe_grocery_recipes_v1', 'vault_show_starred_cat', 'vault_keep_starred_regular', 'vault_per_star_keep_regular']);
  let restored = 0;
  for (const key of Object.keys(parsed.entries)) {
    if (!allowed.has(key)) continue;
    const value = parsed.entries[key];
    if (typeof value === 'string' && value.length <= 5_000_000) {
      window.localStorage.setItem(key, value);
      restored += 1;
    }
  }
  if (restored === 0) throw new Error('לא נמצאו נתוני מתכונים תקינים בקוד הסנכרון.');
  return { restoredKeys: restored };
}
