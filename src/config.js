// QuicBe Partner configuration.
// Paste ONLY your public Supabase publishable key (sb_publishable_...) below.
// NEVER embed a service_role key or any payment secret in client code.

export const SUPABASE_URL = 'https://zkmlxlfgeensgrhudfqi.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = '';

// Modular image upload switch. Keep 'pending' until ImageKit / storage upload is wired.
export const IMAGE_UPLOAD_PROVIDER = 'pending';

export const APP_NAME = 'QuicBe Partner';
export const PAGE_SIZE = 20;
export const DEFAULT_TIMINGS = '08:00 AM - 10:00 PM';
export const DEFAULT_SERVICE_RADIUS_KM = 20;
export const DEFAULT_LOW_STOCK_THRESHOLD = 5;

export function isSupabaseConfigured() {
  return Boolean(
    SUPABASE_URL &&
      typeof SUPABASE_URL === 'string' &&
      SUPABASE_URL.trim().length > 0 &&
      SUPABASE_PUBLISHABLE_KEY &&
      typeof SUPABASE_PUBLISHABLE_KEY === 'string' &&
      SUPABASE_PUBLISHABLE_KEY.trim().length > 0
  );
}
