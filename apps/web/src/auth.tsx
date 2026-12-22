import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, type AppConfig, type CatalogSystem, type SystemInfo, type TourPart, type User } from './api';
import { useI18n } from './i18n';

interface AuthState {
  ready: boolean;
  user: User | null;
  config: AppConfig;
  /** The shared systems and the user's own, for the pickers of the forms. */
  systems: SystemInfo[];
  /** The game systems that have sheet templates. */
  catalog: CatalogSystem[];
  refresh(): Promise<void>;
  /** Remembers how tall a text area is (in lines), with the account, so that it is the same on every device. */
  setAreaRows(where: string, rows: number): void;
  /** Which parts of the tutorial are still to be shown: fewer after one is finished, none when skipped, all when turned on again. */
  setTour(parts: TourPart[]): void;
  reloadSystems(): Promise<void>;
  logout(): Promise<void>;
}

const Ctx = createContext<AuthState | null>(null);
const defaultConfig: AppConfig = { version: '', registrationEnabled: true, mailEnabled: false, googleEnabled: false, discordEnabled: false, diceBotEnabled: false };

export function AuthProvider(props: { children: ReactNode }) {
  const { lang } = useI18n();
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [config, setConfig] = useState<AppConfig>(defaultConfig);
  const [systems, setSystems] = useState<SystemInfo[]>([]);
  const [catalog, setCatalog] = useState<CatalogSystem[]>([]);

  const reloadSystems = useCallback(async () => {
    const s = await api<{ systems: SystemInfo[] }>('GET', '/api/systems');
    setSystems(s.systems);
  }, []);

  /** The systems that have sheet templates. A failure here only leaves the list empty: it must never look like a sign-out. */
  const reloadCatalog = useCallback(async () => {
    await api<{ systems: CatalogSystem[] }>('GET', '/api/catalog/systems').then(
      (c) => setCatalog(c.systems),
      () => setCatalog([]),
    );
  }, []);

  const refresh = useCallback(async () => {
    try {
      const [cfg, me] = await Promise.all([
        api<AppConfig>('GET', '/api/config'),
        api<{ user: User | null }>('GET', '/api/auth/me'),
      ]);
      setConfig(cfg);
      setUser(me.user);
      if (me.user) await Promise.all([reloadSystems(), reloadCatalog()]);
      else {
        setSystems([]);
        setCatalog([]);
      }
    } catch {
      setUser(null);
    } finally {
      setReady(true);
    }
  }, [reloadSystems, reloadCatalog]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Keep the stored preference (used for e-mails) in step with the language chosen in the UI.
  useEffect(() => {
    if (user && user.locale !== lang) {
      api('PATCH', '/api/auth/me', { locale: lang }).then(
        () => setUser((u) => (u ? { ...u, locale: lang } : u)),
        () => undefined,
      );
    }
  }, [lang, user]);

  const setAreaRows = useCallback((where: string, rows: number) => {
    setUser((u) => (u ? { ...u, ui: { ...u.ui, areas: { ...u.ui.areas, [where]: rows } } } : u));
    // a failure leaves the height as it is on this screen; the next change tries again
    api('PATCH', '/api/auth/me', { ui: { areas: { [where]: rows } } }).catch(() => undefined);
  }, []);

  const setTour = useCallback((parts: TourPart[]) => {
    setUser((u) => (u ? { ...u, ui: { ...u.ui, tour: parts } } : u));
    // a failure only means that the tutorial shows once more after a reload
    api('PATCH', '/api/auth/me', { ui: { tour: parts } }).catch(() => undefined);
  }, []);

  const logout = useCallback(async () => {
    await api('POST', '/api/auth/logout').catch(() => undefined);
    setUser(null);
    setSystems([]);
    setCatalog([]);
  }, []);

  return <Ctx.Provider value={{ ready, user, config, systems, catalog, refresh, setAreaRows, setTour, reloadSystems, logout }}>{props.children}</Ctx.Provider>;
}

export function useAuth(): AuthState {
  const v = useContext(Ctx);
  if (!v) throw new Error('AuthProvider missing');
  return v;
}
