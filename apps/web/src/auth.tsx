import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { MeResponse } from '@sumimsa/shared';
import { api, setCsrf } from './api/client';

interface AuthState {
  me: MeResponse | null;
  loading: boolean;
  refresh: () => Promise<void>;
  setMe: (m: MeResponse) => void;
  logout: () => Promise<void>;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMeState] = useState<MeResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const setMe = useCallback((m: MeResponse) => {
    setCsrf(m.csrfToken);
    setMeState(m);
  }, []);

  const refresh = useCallback(async () => {
    try {
      setMe(await api.me());
    } catch {
      setMeState(null);
    } finally {
      setLoading(false);
    }
  }, [setMe]);

  const logout = useCallback(async () => {
    const r = await api.logout().catch(() => null);
    setCsrf(null);
    if (r?.redirect) {
      window.location.href = r.redirect;
      return;
    }
    await refresh();
  }, [refresh]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return <Ctx.Provider value={{ me, loading, refresh, setMe, logout }}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth fuera de AuthProvider');
  return v;
}
