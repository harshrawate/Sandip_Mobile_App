import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import type { AuthTokens } from "./types";

const REFRESH_KEY = "refresh_token";

let accessToken: string | null = null;
// undefined = not read from storage yet.
let refreshCache: string | null | undefined;
let onLogout: (() => void) | null = null;
let onTokens: ((t: AuthTokens) => void) | null = null;

async function readStored(): Promise<string | null> {
  if (Platform.OS === "web") return globalThis.localStorage?.getItem(REFRESH_KEY) ?? null;
  return SecureStore.getItemAsync(REFRESH_KEY);
}

// Storage writes run strictly in order, so a late delete can never remove a newly saved refresh token.
let writeQueue: Promise<void> = Promise.resolve();
function enqueueWrite(value: string | null): Promise<void> {
  const next = writeQueue.then(() => writeStored(value));
  writeQueue = next.catch(() => undefined);
  return next;
}

async function writeStored(value: string | null): Promise<void> {
  if (Platform.OS === "web") {
    if (value) globalThis.localStorage?.setItem(REFRESH_KEY, value);
    else globalThis.localStorage?.removeItem(REFRESH_KEY);
    return;
  }
  if (value) await SecureStore.setItemAsync(REFRESH_KEY, value);
  else await SecureStore.deleteItemAsync(REFRESH_KEY);
}

export function getAccessToken(): string | null {
  return accessToken;
}
export function setAccessToken(t: string | null): void {
  accessToken = t;
}

export async function getRefreshToken(): Promise<string | null> {
  if (refreshCache === undefined) refreshCache = await readStored();
  return refreshCache;
}
export async function setRefreshToken(t: string | null): Promise<void> {
  refreshCache = t;
  await enqueueWrite(t);
}

/** Keep both tokens (access in memory only, refresh in secure storage). */
export async function saveTokens(t: { access_token: string; refresh_token: string }): Promise<void> {
  accessToken = t.access_token;
  await setRefreshToken(t.refresh_token);
}

export function setAuthHandlers(h: { onLogout?: (() => void) | null; onTokens?: ((t: AuthTokens) => void) | null }): void {
  onLogout = h.onLogout ?? null;
  onTokens = h.onTokens ?? null;
}
export function notifyTokens(t: AuthTokens): void {
  onTokens?.(t);
}

/**
 * End the session exactly once: tokens are cleared and `onLogout` fires only if a session existed, so parallel
 * requests that all fail with 401 log out a single time. In-memory state is cleared synchronously.
 */
export async function logoutOnce(): Promise<void> {
  if (accessToken === null && refreshCache === null) return;
  accessToken = null;
  refreshCache = null;
  onLogout?.();
  // Storage failure is ignored: memory is already cleared and a stale token is rejected by the server later.
  await enqueueWrite(null).catch(() => undefined);
}

export function __resetTokensForTests(): void {
  accessToken = null;
  refreshCache = undefined;
  writeQueue = Promise.resolve();
  onLogout = null;
  onTokens = null;
}
