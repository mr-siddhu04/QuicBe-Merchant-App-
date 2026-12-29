import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { isSupabaseConfigured } from '../config';
import {
  supabase,
  syncRealtimeAuth,
  safeLocalSignOut,
  checkSessionAfterAuthError,
  isLikelyNetworkError,
  getReadableSupabaseError,
} from '../lib/supabase';
import {
  reportNetworkFailure,
  reportNetworkSuccess,
} from '../hooks/useNetworkStatus';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const configured = isSupabaseConfigured();
  const [session, setSession] = useState(null);
  const [merchant, setMerchant] = useState(null);
  const [initializing, setInitializing] = useState(true);
  const [merchantLoading, setMerchantLoading] = useState(false);
  const [merchantError, setMerchantError] = useState(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const fetchMerchantByUserId = useCallback(async (userId) => {
    if (!supabase || !userId) {
      if (mountedRef.current) {
        setMerchant(null);
        setMerchantError(null);
      }
      return { data: null, error: null };
    }

    if (mountedRef.current) {
      setMerchantLoading(true);
      setMerchantError(null);
    }

    try {
      const { data, error } = await supabase
        .from('merchants')
        .select('*')
        .eq('owner_user_id', userId)
        .maybeSingle();

      if (error) {
        if (isLikelyNetworkError(error)) {
          reportNetworkFailure();
        }
        const status = Number(error.status);
        if (status === 401) {
          const check = await checkSessionAfterAuthError();
          if (check.shouldSignOut) {
            await safeLocalSignOut();
            if (mountedRef.current) {
              setSession(null);
              setMerchant(null);
              setMerchantError(null);
            }
            return { data: null, error };
          }
        }
        if (mountedRef.current) {
          setMerchantError(getReadableSupabaseError(error, 'Unable to load store profile.'));
        }
        return { data: null, error };
      }

      reportNetworkSuccess();
      if (mountedRef.current) {
        setMerchant(data || null);
        setMerchantError(null);
      }
      return { data: data || null, error: null };
    } catch (error) {
      if (isLikelyNetworkError(error)) {
        reportNetworkFailure();
      }
      if (mountedRef.current) {
        setMerchantError(getReadableSupabaseError(error, 'Unable to load store profile.'));
      }
      return { data: null, error };
    } finally {
      if (mountedRef.current) {
        setMerchantLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!configured || !supabase) {
      setInitializing(false);
      return undefined;
    }

    let subscription = null;

    async function bootstrap() {
      try {
        const { data, error } = await supabase.auth.getSession();
        if (error) {
          if (isLikelyNetworkError(error)) {
            reportNetworkFailure();
          }
        } else {
          const currentSession = data?.session || null;
          if (mountedRef.current) {
            setSession(currentSession);
          }
          if (currentSession?.access_token) {
            syncRealtimeAuth(currentSession.access_token);
            await fetchMerchantByUserId(currentSession.user.id);
          }
        }
      } catch (error) {
        if (isLikelyNetworkError(error)) {
          reportNetworkFailure();
        }
      } finally {
        if (mountedRef.current) {
          setInitializing(false);
        }
      }
    }

    bootstrap();

    const listener = supabase.auth.onAuthStateChange(async (event, nextSession) => {
      if (!mountedRef.current) return;

      if (nextSession?.access_token) {
        syncRealtimeAuth(nextSession.access_token);
      }

      setSession(nextSession || null);

      if (event === 'SIGNED_OUT') {
        setMerchant(null);
        setMerchantError(null);
        return;
      }

      if (
        (event === 'SIGNED_IN' || event === 'USER_UPDATED') &&
        nextSession?.user?.id
      ) {
        await fetchMerchantByUserId(nextSession.user.id);
      }
    });

    subscription = listener?.data?.subscription || null;

    return () => {
      if (subscription && typeof subscription.unsubscribe === 'function') {
        subscription.unsubscribe();
      }
    };
  }, [configured, fetchMerchantByUserId]);

  const signIn = useCallback(async (email, password) => {
    if (!supabase) {
      return { error: new Error('Supabase publishable key is missing in src/config.js.') };
    }
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: String(email || '').trim().toLowerCase(),
        password: String(password || ''),
      });
      if (error) {
        if (isLikelyNetworkError(error)) reportNetworkFailure();
        return { data: null, error };
      }
      reportNetworkSuccess();
      if (data?.session?.access_token) {
        syncRealtimeAuth(data.session.access_token);
      }
      if (mountedRef.current) {
        setSession(data?.session || null);
      }
      if (data?.user?.id) {
        await fetchMerchantByUserId(data.user.id);
      }
      return { data, error: null };
    } catch (error) {
      if (isLikelyNetworkError(error)) reportNetworkFailure();
      return { data: null, error };
    }
  }, [fetchMerchantByUserId]);

  const signUp = useCallback(async (email, password) => {
    if (!supabase) {
      return { error: new Error('Supabase publishable key is missing in src/config.js.') };
    }
    try {
      const { data, error } = await supabase.auth.signUp({
        email: String(email || '').trim().toLowerCase(),
        password: String(password || ''),
      });
      if (error) {
        if (isLikelyNetworkError(error)) reportNetworkFailure();
        return { data: null, error };
      }
      reportNetworkSuccess();
      if (data?.session?.access_token) {
        syncRealtimeAuth(data.session.access_token);
        if (mountedRef.current) {
          setSession(data.session);
        }
        if (data.user?.id) {
          await fetchMerchantByUserId(data.user.id);
        }
      }
      return { data, error: null };
    } catch (error) {
      if (isLikelyNetworkError(error)) reportNetworkFailure();
      return { data: null, error };
    }
  }, [fetchMerchantByUserId]);

  const signOutLocal = useCallback(async () => {
    const result = await safeLocalSignOut();
    if (mountedRef.current) {
      setSession(null);
      setMerchant(null);
      setMerchantError(null);
    }
    return result;
  }, []);

  const refreshMerchant = useCallback(async () => {
    if (!session?.user?.id) return { data: null, error: null };
    return fetchMerchantByUserId(session.user.id);
  }, [session, fetchMerchantByUserId]);

  const value = useMemo(
    () => ({
      isConfigured: configured,
      session,
      user: session?.user || null,
      merchant,
      setMerchant,
      initializing,
      merchantLoading,
      merchantError,
      signIn,
      signUp,
      signOutLocal,
      refreshMerchant,
    }),
    [
      configured,
      session,
      merchant,
      initializing,
      merchantLoading,
      merchantError,
      signIn,
      signUp,
      signOutLocal,
      refreshMerchant,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
