import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { getApi } from "../api/client";
import {
  getRefreshToken,
  logoutOnce,
  saveTokens,
  setAuthHandlers,
} from "../api/tokenStore";
import type { AuthTokens, User } from "../api/types";
import { ApiError } from "../lib/errors";

export type { Role, User } from "../api/types";

export interface AuthValue {
  user: User | null;
  /** True while the stored session is being restored on app start. */
  loading: boolean;
  /** Restoring failed for a non-auth reason (offline, server down); the token is kept for `retryRestore`. */
  restoreFailed: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  retryRestore: () => void;
}

export const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [restoreFailed, setRestoreFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  // The client reports refreshed tokens and forced logouts (failed refresh) through these.
  useEffect(() => {
    setAuthHandlers({ onLogout: () => setUser(null), onTokens: (t) => setUser(t.user) });
    return () => setAuthHandlers({});
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const rt = await getRefreshToken();
      if (cancelled) return;
      if (!rt) {
        setLoading(false);
        return;
      }
      try {
        const t = await getApi().post<AuthTokens>("/api/auth/refresh", { refresh_token: rt });
        await saveTokens(t);
        if (!cancelled) setUser(t.user);
      } catch (e) {
        if (cancelled) return;
        // Only a rejected token ends the session. Offline, 429 or 5xx keeps it for a retry.
        if (e instanceof ApiError && (e.status === 401 || e.status === 403)) await logoutOnce();
        else setRestoreFailed(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const retryRestore = useCallback(() => {
    setRestoreFailed(false);
    setLoading(true);
    setAttempt((n) => n + 1);
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const t = await getApi().post<AuthTokens>("/api/auth/login", { email, password });
    await saveTokens(t);
    setUser(t.user);
  }, []);

  const logout = useCallback(() => {
    setUser(null);
    void logoutOnce();
  }, []);

  const value = useMemo(
    () => ({ user, loading, restoreFailed, login, logout, retryRestore }),
    [user, loading, restoreFailed, login, logout, retryRestore],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
