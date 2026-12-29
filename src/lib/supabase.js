import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { createClient } from '@supabase/supabase-js';
import {
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY,
  isSupabaseConfigured,
} from '../config';

const SECURE_STORE_LIMIT_BYTES = 2048;

function sanitizeSecureKey(key) {
  return String(key || 'sb_key').replace(/[^a-zA-Z0-9._-]/g, '_');
}

function getUtf8ByteLength(str) {
  if (typeof str !== 'string') return 0;
  let bytes = 0;
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff) {
      bytes += 4;
      i += 1;
    } else bytes += 3;
  }
  return bytes;
}

const isNative = Platform.OS === 'android' || Platform.OS === 'ios';

// Cross-platform SecureStorageAdapter:
// - Android / iOS: expo-secure-store, falling back to AsyncStorage if payload > 2048 bytes
// - Web: AsyncStorage so Expo Snack Web preview never crashes
export const SecureStorageAdapter = {
  async getItem(key) {
    if (!isNative) {
      try {
        return await AsyncStorage.getItem(key);
      } catch (e) {
        return null;
      }
    }

    const safeKey = sanitizeSecureKey(key);
    try {
      const secureVal = await SecureStore.getItemAsync(safeKey);
      if (secureVal !== null && secureVal !== undefined) {
        return secureVal;
      }
    } catch (e) {
      // Fallback gracefully to AsyncStorage if SecureStore is unavailable
    }

    try {
      return await AsyncStorage.getItem(key);
    } catch (e) {
      return null;
    }
  },

  async setItem(key, value) {
    const strValue = typeof value === 'string' ? value : String(value);

    if (!isNative) {
      try {
        await AsyncStorage.setItem(key, strValue);
      } catch (e) {
        // Ignore storage write errors on restricted web contexts
      }
      return;
    }

    const safeKey = sanitizeSecureKey(key);
    const byteSize = getUtf8ByteLength(strValue);

    if (byteSize <= SECURE_STORE_LIMIT_BYTES) {
      try {
        await SecureStore.setItemAsync(safeKey, strValue);
        await AsyncStorage.removeItem(key);
        return;
      } catch (e) {
        // Fall through to AsyncStorage if SecureStore rejects the value
      }
    } else {
      try {
        await SecureStore.deleteItemAsync(safeKey);
      } catch (e) {
        // Ignore cleanup errors
      }
    }

    try {
      await AsyncStorage.setItem(key, strValue);
    } catch (e) {
      // Ignore fallback write failure
    }
  },

  async removeItem(key) {
    if (isNative) {
      const safeKey = sanitizeSecureKey(key);
      try {
        await SecureStore.deleteItemAsync(safeKey);
      } catch (e) {
        // Ignore cleanup errors
      }
    }

    try {
      await AsyncStorage.removeItem(key);
    } catch (e) {
      // Ignore cleanup errors
    }
  },
};

const configured = isSupabaseConfigured();

// Realtime Isolation:
// Never attach a manual Authorization header on the WebSocket upgrade handshake.
// Authenticate Phoenix channels after connect via syncRealtimeAuth(session.access_token).
export const supabase = configured
  ? createClient(SUPABASE_URL.trim(), SUPABASE_PUBLISHABLE_KEY.trim(), {
      auth: {
        storage: SecureStorageAdapter,
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    })
  : null;

export function syncRealtimeAuth(accessToken) {
  if (!supabase || !accessToken || typeof accessToken !== 'string') {
    return;
  }
  try {
    supabase.realtime.setAuth(accessToken);
  } catch (e) {
    // Non-fatal: next token refresh or subscribe will retry
  }
}

export async function safeLocalSignOut() {
  if (!supabase) return { error: null };
  try {
    return await supabase.auth.signOut({ scope: 'local' });
  } catch (error) {
    return { error };
  }
}

// Only treat explicit HTTP 400 or 401 from refreshSession() as a true sign-out signal.
// Single REST 401/403 errors or Realtime disconnects must NEVER trigger logout loops.
export async function checkSessionAfterAuthError() {
  if (!supabase) return { shouldSignOut: false, session: null };
  try {
    const { data, error } = await supabase.auth.refreshSession();
    if (error) {
      const status = Number(error.status);
      if (status === 400 || status === 401) {
        return { shouldSignOut: true, session: null, error };
      }
      return { shouldSignOut: false, session: null, error };
    }
    if (data && data.session && data.session.access_token) {
      syncRealtimeAuth(data.session.access_token);
      return { shouldSignOut: false, session: data.session, error: null };
    }
    return { shouldSignOut: false, session: null, error: null };
  } catch (error) {
    return { shouldSignOut: false, session: null, error };
  }
}

export function isLikelyNetworkError(error) {
  if (!error) return false;
  const message = String(error.message || error || '').toLowerCase();
  return (
    message.includes('network request failed') ||
    message.includes('failed to fetch') ||
    message.includes('networkerror') ||
    message.includes('timeout') ||
    message.includes('internet connection') ||
    message.includes('unable to resolve host')
  );
}

export function getReadableSupabaseError(error, fallback = 'Something went wrong. Please try again.') {
  if (!error) return fallback;
  if (isLikelyNetworkError(error)) {
    return 'Network connection unavailable. Check your internet and retry.';
  }
  const code = String(error.code || '');
  const msg = String(error.message || '');
  if (code === '23505') {
    const detail = `${msg} ${error.details || ''}`.toLowerCase();
    if (detail.includes('email')) {
      return 'This email address is already registered to another store.';
    }
    if (detail.includes('phone')) {
      return 'This phone number is already registered to another store.';
    }
    return 'A record with these unique details already exists.';
  }
  if (code === '42501') {
    return 'Permission denied by database policy. Verify your account access.';
  }
  return msg || fallback;
}
