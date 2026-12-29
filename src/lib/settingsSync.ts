/**
 * Account-level settings sync (graphics, keybinds, HUD layout, aim assist).
 *
 * Settings persist per-account in the Supabase `user_settings` table keyed by
 * the Firebase uid, so a player's setup follows them across devices and
 * survives browser-data clears — localStorage remains the offline cache.
 * Firestore's deployed rules reject extra fields on the users doc, hence the
 * dedicated table. Saves are debounced and held until the initial cloud load
 * for that account has finished, so stale local defaults never clobber the
 * cloud copy. When Supabase is not configured this becomes a no-op and the
 * app behaves exactly as before (localStorage only).
 */
import { supabase } from './supabase';
import { GRAPHICS_STORAGE_KEY } from '../game3d/graphicsSettings';
import { CLASH_KEYBINDS_STORAGE_KEY } from '../game/clashKeybinds';
import { CLASH_HUD_STORAGE_KEY } from '../game/clashHudLayout';
import { AIM_ASSIST_STORAGE_KEY } from '../game/aimAssistSettings';

export interface CloudSettingsData {
  graphics?: unknown;
  keybinds?: unknown;
  hud?: unknown;
  aimAssist?: unknown;
}

export type CloudSettingsPatch = Partial<CloudSettingsData>;

export const CLOUD_SETTINGS_EVENT = 'zanqa-cloud-settings';

const TABLE = 'user_settings';

const cache = new Map<string, CloudSettingsData>();
const loadedUids = new Set<string>();
let pending: { uid: string; patch: CloudSettingsPatch } | null = null;
let flushTimer: ReturnType<typeof setTimeout> | null = null;

export function mergeCloudSettings(base: CloudSettingsData, patch: CloudSettingsPatch): CloudSettingsData {
  return { ...base, ...patch };
}

function readLocalValue(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : undefined;
  } catch {
    return undefined;
  }
}

function readLocalSettings(): CloudSettingsData {
  const out: CloudSettingsData = {};
  const graphics = readLocalValue(GRAPHICS_STORAGE_KEY);
  if (graphics !== undefined) out.graphics = graphics;
  const keybinds = readLocalValue(CLASH_KEYBINDS_STORAGE_KEY);
  if (keybinds !== undefined) out.keybinds = keybinds;
  const hud = readLocalValue(CLASH_HUD_STORAGE_KEY);
  if (hud !== undefined) out.hud = hud;
  const aimAssist = readLocalValue(AIM_ASSIST_STORAGE_KEY);
  if (aimAssist !== undefined) out.aimAssist = aimAssist;
  return out;
}

function applyToLocalStorage(data: CloudSettingsData): void {
  try {
    if (data.graphics !== undefined) localStorage.setItem(GRAPHICS_STORAGE_KEY, JSON.stringify(data.graphics));
    if (data.keybinds !== undefined) localStorage.setItem(CLASH_KEYBINDS_STORAGE_KEY, JSON.stringify(data.keybinds));
    if (data.hud !== undefined) localStorage.setItem(CLASH_HUD_STORAGE_KEY, JSON.stringify(data.hud));
    if (data.aimAssist !== undefined) localStorage.setItem(AIM_ASSIST_STORAGE_KEY, JSON.stringify(data.aimAssist));
  } catch {
    // storage unavailable (private mode etc.) — in-memory state still applies via event
  }
}

async function flushPending(): Promise<void> {
  if (!pending || !supabase) return;
  const { uid, patch } = pending;
  pending = null;
  const merged = mergeCloudSettings(cache.get(uid) ?? {}, patch);
  cache.set(uid, merged);
  try {
    const { error } = await supabase
      .from(TABLE)
      .upsert({ user_id: uid, data: merged, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
    if (error) console.warn('[settings] cloud save failed', error.message);
  } catch (err) {
    console.warn('[settings] cloud save threw', err);
  }
}

function scheduleFlush(): void {
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    void flushPending();
  }, 700);
}

/** Queue a debounced cloud save. Held back until the account's initial load finished. */
export function queueCloudSettingsSave(uid: string | null | undefined, patch: CloudSettingsPatch): void {
  if (!uid || !supabase) return;
  if (pending && pending.uid === uid) {
    pending.patch = mergeCloudSettings(pending.patch, patch);
  } else {
    pending = { uid, patch: { ...patch } };
  }
  if (!loadedUids.has(uid)) return;
  scheduleFlush();
}

/**
 * Loads the account's cloud settings (once per uid): applies them to
 * localStorage and fires CLOUD_SETTINGS_EVENT so mounted views reload.
 * If the account has no cloud row yet, current local settings are seeded.
 * Returns the applied cloud data, or null when seeded/none.
 */
export async function loadCloudSettings(uid: string): Promise<CloudSettingsData | null> {
  if (loadedUids.has(uid)) return cache.get(uid) ?? null;
  if (!supabase) {
    loadedUids.add(uid);
    return null;
  }
  try {
    const { data, error } = await supabase.from(TABLE).select('data').eq('user_id', uid).maybeSingle();
    const cloud =
      !error && data?.data && typeof data.data === 'object' ? (data.data as CloudSettingsData) : null;
    if (cloud) {
      cache.set(uid, cloud);
      applyToLocalStorage(cloud);
      loadedUids.add(uid);
      if (typeof window !== 'undefined') window.dispatchEvent(new Event(CLOUD_SETTINGS_EVENT));
      if (pending && pending.uid === uid) scheduleFlush();
      return cloud;
    }
    // First login on this account: seed the cloud from local settings.
    const local = readLocalSettings();
    if (Object.keys(local).length > 0) {
      cache.set(uid, local);
      pending = { uid, patch: local };
    }
    loadedUids.add(uid);
    scheduleFlush();
    return null;
  } catch (err) {
    console.warn('[settings] cloud load failed', err);
    loadedUids.add(uid);
    return null;
  }
}
