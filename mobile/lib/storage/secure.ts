import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const CONNECTION_KEY = 'reserveme.connection.v1';
const TOKEN_KEY = 'reserveme.token.v1';

export interface StoredConnection {
  origin: string;
  apiKey: string;
}

/**
 * Native builds keep secrets in the device keychain (SecureStore). The browser
 * preview (`expo start --web`) has no keychain, so it falls back to
 * localStorage and finally to an in-memory map when storage is blocked.
 */
const memory = new Map<string, string>();

function browserStorage(): Storage | null {
  if (Platform.OS !== 'web') return null;
  try {
    const storage = globalThis.localStorage;
    if (!storage) return null;
    const probe = '__reserveme_probe__';
    storage.setItem(probe, '1');
    storage.removeItem(probe);
    return storage;
  } catch {
    return null;
  }
}

async function readValue(key: string): Promise<string | null> {
  const storage = browserStorage();
  if (storage) {
    const value = storage.getItem(key);
    if (value !== null) return value;
  }
  if (Platform.OS !== 'web') {
    try {
      const value = await SecureStore.getItemAsync(key);
      if (value !== null) return value;
    } catch {
      /* fall through to memory */
    }
  }
  return memory.get(key) ?? null;
}

async function writeValue(key: string, value: string): Promise<void> {
  const storage = browserStorage();
  if (storage) {
    storage.setItem(key, value);
    return;
  }
  if (Platform.OS !== 'web') {
    try {
      await SecureStore.setItemAsync(key, value);
      return;
    } catch {
      /* fall through to memory */
    }
  }
  memory.set(key, value);
}

async function deleteValue(key: string): Promise<void> {
  const storage = browserStorage();
  if (storage) storage.removeItem(key);
  if (Platform.OS !== 'web') {
    try {
      await SecureStore.deleteItemAsync(key);
    } catch {
      /* ignore */
    }
  }
  memory.delete(key);
}

export async function loadConnection(): Promise<StoredConnection | null> {
  const raw = await readValue(CONNECTION_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<StoredConnection>;
    if (typeof parsed.origin !== 'string' || typeof parsed.apiKey !== 'string') return null;
    return { origin: parsed.origin, apiKey: parsed.apiKey };
  } catch {
    return null;
  }
}

export async function saveConnection(connection: StoredConnection): Promise<void> {
  await writeValue(CONNECTION_KEY, JSON.stringify(connection));
}

export async function clearConnection(): Promise<void> {
  await deleteValue(CONNECTION_KEY);
}

export async function loadToken(): Promise<string | null> {
  const value = await readValue(TOKEN_KEY);
  return value && value.length > 0 ? value : null;
}

export async function saveToken(token: string): Promise<void> {
  await writeValue(TOKEN_KEY, token);
}

export async function clearToken(): Promise<void> {
  await deleteValue(TOKEN_KEY);
}
