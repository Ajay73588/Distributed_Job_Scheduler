"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { authApi, type AuthUser } from "./api";
import { loadPersistedTokens, setTokens } from "./api-client";

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, fullName: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const USER_STORAGE_KEY = "job-scheduler:user";

export function AuthProvider({ children }: { children: ReactNode }): JSX.Element {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const tokens = loadPersistedTokens();
    const rawUser = window.localStorage.getItem(USER_STORAGE_KEY);
    if (tokens && rawUser) {
      try {
        setUser(JSON.parse(rawUser) as AuthUser);
      } catch {
        // Corrupted storage - treat as logged out rather than crashing.
      }
    }
    setLoading(false);
  }, []);

  async function login(email: string, password: string): Promise<void> {
    const result = await authApi.login({ email, password });
    setTokens({ accessToken: result.accessToken, refreshToken: result.refreshToken });
    window.localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(result.user));
    setUser(result.user);
  }

  async function register(email: string, password: string, fullName: string): Promise<void> {
    await authApi.register({ email, password, fullName });
    // Registration doesn't auto-issue tokens (see backend AuthService) -
    // the user logs in immediately after with the same credentials.
    await login(email, password);
  }

  async function logout(): Promise<void> {
    const tokens = loadPersistedTokens();
    if (tokens) {
      await authApi.logout(tokens.refreshToken).catch(() => {
        // Best-effort server-side revocation - proceed with local logout regardless.
      });
    }
    setTokens(null);
    window.localStorage.removeItem(USER_STORAGE_KEY);
    setUser(null);
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
