import type { AuthResponse, PublicUser } from "@pulse/shared";
import { useQueryClient } from "@tanstack/react-query";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api, setUnauthorizedHandler, tokenStore } from "../api/client";

type Status = "loading" | "authenticated" | "anonymous";

interface AuthContextValue {
  user: PublicUser | null;
  token: string | null;
  status: Status;
  login(username: string, password: string): Promise<void>;
  register(input: { username: string; displayName: string; password: string }): Promise<void>;
  logout(): void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<PublicUser | null>(null);
  const [token, setToken] = useState<string | null>(() => tokenStore.get());
  const [status, setStatus] = useState<Status>(() => (tokenStore.get() ? "loading" : "anonymous"));

  const logout = useCallback(() => {
    tokenStore.set(null);
    setToken(null);
    setUser(null);
    setStatus("anonymous");
    queryClient.clear();
  }, [queryClient]);

  useEffect(() => setUnauthorizedHandler(logout), [logout]);

  useEffect(() => {
    if (!tokenStore.get()) return;
    let cancelled = false;
    api<{ user: PublicUser }>("GET", "/auth/me")
      .then(({ user }) => {
        if (cancelled) return;
        setUser(user);
        setStatus("authenticated");
      })
      .catch(() => {
        if (!cancelled) logout();
      });
    return () => {
      cancelled = true;
    };
  }, [logout]);

  const start = useCallback((response: AuthResponse) => {
    tokenStore.set(response.token);
    setToken(response.token);
    setUser(response.user);
    setStatus("authenticated");
  }, []);

  const login = useCallback(
    async (username: string, password: string) => {
      start(await api<AuthResponse>("POST", "/auth/login", { username, password }));
    },
    [start],
  );

  const register = useCallback(
    async (input: { username: string; displayName: string; password: string }) => {
      start(await api<AuthResponse>("POST", "/auth/register", input));
    },
    [start],
  );

  const value = useMemo(
    () => ({ user, token, status, login, register, logout }),
    [user, token, status, login, register, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside <AuthProvider>");
  return context;
}
