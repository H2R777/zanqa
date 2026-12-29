import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Supabase client used ONLY for Realtime Broadcast/Presence relay between
 * players in the same room. This replaces the same-origin WebSocket relay
 * from `server.ts`, which cannot run on Vercel (static deployment), so
 * movement / arena / ronda events now travel through Supabase Realtime
 * channels keyed by room code — no custom server required.
 *
 * Configure with VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY (the publishable
 * anon key is safe to expose in the browser; it is NOT the service_role key).
 * When unset, the app falls back to the legacy WebSocket relay / solo bots.
 */
const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();

export const supabase: SupabaseClient | null =
  supabaseUrl && supabaseAnonKey
    ? createClient(supabaseUrl, supabaseAnonKey, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
        realtime: {
          params: { eventsPerSecond: 60 },
        },
      })
    : null;

export function isSupabaseRealtimeConfigured(): boolean {
  return supabase !== null;
}

/** Deterministic seeded RNG (mulberry32) so every client in a room deals the same deck. */
export function mulberry32(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randomSeed(): number {
  return Math.floor(Math.random() * 2 ** 31);
}
