import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { AppState, ThemePref, UserId } from '../domain/types';
import { isSkin } from '../domain/types';
import { seedState } from '../domain/seed';
import { dropClient, hasClient } from '../domain/dropClient';
import { apiFetch } from '../lib/notify';
import { migrateRules, syncTasks } from '../domain/engine';
import { migrateClients } from '../lib/metricool';
import { migrateStoryKinds, resyncPlans } from '../domain/plans';
import { todayISO, type ISODate } from '../domain/dates';
import { supabase } from '../lib/supabase';
import { CloudSync, type SyncStatus } from './cloud';
import { toast } from '../components/ui';
import { apiHooks, makeApi, uid } from './api';
import { cleanPublishedVideos } from '../lib/cleanup';
import { notifyPartner } from '../lib/notify';

apiHooks.mcChange = (p) => notifyPartner({ type: 'mc-cambio', ...p });

export { uid };

// Fase 1: los datos viven en este dispositivo (memoria + almacenamiento local).
// Fase 2: esta misma capa pasa a leer y escribir en Supabase con sincronización en tiempo real.

const KEY = 'sunshine.v1';

function load(): AppState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as AppState;
      if (s && s.version === 1) return { ...s, notes: s.notes ?? [], personal: s.personal ?? [], finance: s.finance ?? [], plans: migrateStoryKinds(s.plans ?? []), library: s.library ?? [], rules: migrateRules(s.rules), clients: migrateClients(s.clients) };
    }
  } catch {
    /* sin almacenamiento: se trabaja en memoria */
  }
  return seedState();
}

export type Api = ReturnType<typeof makeApi>;

export type AuthStatus = 'demo' | 'comprobando' | 'fuera' | 'recuperar' | 'sin-alta' | 'dentro';

interface Ctx {
  state: AppState;
  api: Api;
  today: ISODate;
  mode: 'demo' | 'nube';
  auth: AuthStatus;
  email?: string;
  sync: SyncStatus | 'local';
  readOnly: boolean;
  /** Se está viendo la copia guardada en este dispositivo mientras llega la nube */
  fromCache: boolean;
  signIn: (email: string, password: string) => Promise<string | null>;
  signOut: () => Promise<void>;
  sendReset: (email: string) => Promise<string | null>;
  updatePassword: (password: string) => Promise<string | null>;
}

const StoreCtx = createContext<Ctx | null>(null);
const CACHE = 'sunshine.cache.v1';
const THEME = 'sunshine.theme';

function authError(msg?: string): string {
  if (!msg) return 'No se ha podido completar. Inténtalo de nuevo.';
  if (/invalid login/i.test(msg)) return 'Email o contraseña incorrectos.';
  if (/email not confirmed/i.test(msg)) return 'Este email todavía no está confirmado.';
  if (/rate limit|too many/i.test(msg)) return 'Demasiados intentos. Espera un momento.';
  if (/password/i.test(msg) && /characters|short|weak/i.test(msg)) return 'La contraseña es demasiado corta o débil.';
  if (/fetch|network/i.test(msg)) return 'Sin conexión. Revisa internet e inténtalo de nuevo.';
  return msg;
}

/**
 * Marcas que ya no llevamos y que se quitan de toda la app (pedido el 23 dic 2026).
 * Antes de quitar nada, el servidor guarda una copia completa que no se sobrescribe nunca.
 * Si la copia falla, no se quita nada (se vuelve a intentar al abrir la app).
 */
const RETIRED = [{ clientId: 'big', backup: 'quitar-big-2026-12-23' }];
async function dropRetired(state: AppState): Promise<AppState> {
  let out = state;
  for (const r of RETIRED) {
    if (!hasClient(out, r.clientId)) continue;
    const res = await apiFetch('/api/backup/now', { label: r.backup }).catch(() => null);
    const ok = !!res?.ok && !!(await res.json().catch(() => ({})))?.ok;
    if (!ok) {
      console.warn('[sunshine] sin copia: no se quita', r.clientId);
      continue;
    }
    const { state: next, count } = dropClient(out, r.clientId);
    console.info('[sunshine] marca quitada', r.clientId, count);
    out = next;
  }
  return out;
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const cloud = !!supabase;
  const [state, setState] = useState<AppState>(() => {
    if (cloud) return { ...seedState(), clients: [], rules: [], projects: [], holidays: [], theme: readTheme() };
    const s = load();
    return resyncPlans({ ...s, tasks: syncTasks(s) });
  });
  const ref = useRef(state);
  const [today, setToday] = useState(todayISO());
  const [auth, setAuth] = useState<AuthStatus>(cloud ? 'comprobando' : 'demo');
  const [email, setEmail] = useState<string>();
  const [uid, setUid] = useState<string>();
  const [sync, setSync] = useState<SyncStatus | 'local'>(cloud ? 'cargando' : 'local');
  const [readOnly, setReadOnly] = useState(cloud);
  const [fromCache, setFromCache] = useState(false);
  const roRef = useRef(readOnly);
  roRef.current = readOnly;
  const engine = useRef<CloudSync | null>(null);

  /** Cambia el estado de forma síncrona (la sincronización siempre ve lo último). */
  const commit = useCallback((next: AppState) => {
    if (next === ref.current) return;
    ref.current = next;
    setState(next);
  }, []);

  const set = useCallback(
    (fn: (s: AppState) => AppState) => {
      const prev = ref.current;
      const next = fn(prev);
      if (next === prev) return;
      const onlyLocal = next.theme !== prev.theme || next.currentUser !== prev.currentUser;
      if (roRef.current && !onlyLocal) {
        toastReadOnly();
        return;
      }
      commit(next);
      engine.current?.schedule();
    },
    [commit],
  );
  const api = useMemo(() => makeApi(set, () => ref.current), [set]);

  // ---------- Modo demo: guardado en este navegador ----------
  useEffect(() => {
    if (cloud) return;
    const h = setTimeout(() => {
      try {
        localStorage.setItem(KEY, JSON.stringify(state));
      } catch {
        /* sin almacenamiento: se mantiene en memoria */
      }
    }, 250);
    return () => clearTimeout(h);
  }, [state, cloud]);

  // ---------- Modo nube: tema por dispositivo y caché para consultar sin conexión ----------
  useEffect(() => {
    if (!cloud) return;
    try {
      localStorage.setItem(THEME, state.theme);
    } catch {
      /* nada */
    }
    if (auth !== 'dentro' || !uid || readOnly) return;
    const h = setTimeout(() => {
      try {
        localStorage.setItem(CACHE, JSON.stringify({ uid, state }));
      } catch {
        /* caché llena: no pasa nada */
      }
    }, 1500);
    return () => clearTimeout(h);
  }, [state, cloud, auth, uid, readOnly]);

  // ---------- Una vez al día: borrar los vídeos ya publicados (Metricool tiene su copia) ----------
  useEffect(() => {
    if (!cloud || auth !== 'dentro' || readOnly) return;
    const h = setTimeout(() => {
      void cleanPublishedVideos(ref.current, (id, p) => api.patchPost(id, p)).catch(() => undefined);
    }, 20_000);
    return () => clearTimeout(h);
  }, [cloud, auth, readOnly, api]);

  // ---------- Sesión ----------
  useEffect(() => {
    if (!supabase) return;
    let alive = true;
    let settled = false;
    supabase.auth.getSession().then(({ data }) => {
      if (!alive) return;
      settled = true;
      const u = data.session?.user;
      setEmail(u?.email);
      setUid(u?.id);
      setAuth(u ? 'dentro' : 'fuera');
    });
    // Si internet va lento (p. ej. bloqueos en días de fútbol), no esperar: con la sesión guardada en el móvil
    // se entra ya con la copia local, y la nube confirma después.
    const peek = setTimeout(() => {
      if (!alive || settled) return;
      const u = storedUser();
      if (!u) return;
      setEmail(u.email);
      setUid(u.id);
      setAuth((a) => (a === 'comprobando' ? 'dentro' : a));
    }, 1500);
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') return setAuth('recuperar');
      const u = session?.user;
      setEmail(u?.email);
      setUid(u?.id);
      if (event === 'SIGNED_OUT') setAuth('fuera');
      else if (u) setAuth((a) => (a === 'recuperar' ? a : 'dentro'));
    });
    return () => {
      alive = false;
      clearTimeout(peek);
      sub.subscription.unsubscribe();
    };
  }, []);

  // ---------- Carga y sincronización al entrar ----------
  useEffect(() => {
    if (!supabase || auth !== 'dentro' || !uid) return;
    const db = supabase;
    let cancelled = false;
    setReadOnly(true);
    setSync('cargando');
    try {
      const raw = localStorage.getItem(CACHE);
      const cached = raw ? (JSON.parse(raw) as { uid: string; state: AppState }) : null;
      if (cached?.uid === uid && cached.state?.version === 1) setFromCache(true);
      if (cached?.uid === uid && cached.state?.version === 1) commit({ ...cached.state, notes: cached.state.notes ?? [], personal: cached.state.personal ?? [], finance: cached.state.finance ?? [], plans: cached.state.plans ?? [], library: cached.state.library ?? [], theme: readTheme() });
    } catch {
      /* sin caché */
    }

    const eng = new CloudSync(db, () => ref.current, set, (st) => !cancelled && setSync(st));
    const start = async () => {
      const { data: member, error } = await db.from('members').select('name').eq('user_id', uid).maybeSingle();
      if (cancelled) return;
      if (error) throw error;
      if (!member) {
        setAuth('sin-alta');
        return;
      }
      const base: AppState = { ...seedState(), currentUser: member.name as UserId, theme: readTheme() };
      const raw = await eng.load(base, seedState());
      if (cancelled) return;
      let loaded = { ...raw, rules: migrateRules(raw.rules), clients: migrateClients(raw.clients), plans: migrateStoryKinds(raw.plans) };
      loaded = await dropRetired(loaded);
      if (cancelled) return;
      const withTasks = resyncPlans({ ...loaded, tasks: syncTasks(loaded) });
      commit(withTasks);
      setFromCache(false);
      engine.current = eng;
      setReadOnly(false);
      roRef.current = false;
      eng.subscribe();
      await eng.push();
    };
    let retry: ReturnType<typeof setTimeout> | null = null;
    const attempt = () =>
      start().catch((e) => {
        console.warn('[sunshine] no se pudo cargar', e);
        if (cancelled) return;
        setSync(navigator.onLine === false ? 'sin-conexion' : 'error');
        retry = setTimeout(attempt, 8000);
      });
    attempt();

    const onVisible = () => {
      if (document.visibilityState === 'visible' && engine.current) void engine.current.refresh();
    };
    const onOnline = () => {
      if (engine.current) void engine.current.refresh();
      else {
        if (retry) clearTimeout(retry);
        attempt();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onOnline);
    return () => {
      cancelled = true;
      if (retry) clearTimeout(retry);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onOnline);
      eng.stop();
      engine.current = null;
    };
  }, [auth, uid, commit, set]);

  // ---------- Cambio de día con la app abierta ----------
  useEffect(() => {
    const i = setInterval(() => {
      const t = todayISO();
      if (t !== today) {
        setToday(t);
        if (!roRef.current) set((s) => resyncPlans({ ...s, tasks: syncTasks(s, t) }));
      }
    }, 60000);
    return () => clearInterval(i);
  }, [today, set]);

  const signIn = useCallback(async (mail: string, password: string) => {
    if (!supabase) return null;
    const { error } = await supabase.auth.signInWithPassword({ email: mail.trim(), password });
    return error ? authError(error.message) : null;
  }, []);
  const signOut = useCallback(async () => {
    if (!supabase) return;
    engine.current?.stop();
    engine.current = null;
    try {
      localStorage.removeItem(CACHE);
    } catch {
      /* nada */
    }
    await supabase.auth.signOut();
    commit({ ...seedState(), clients: [], rules: [], projects: [], holidays: [], theme: readTheme() });
  }, [commit]);
  const sendReset = useCallback(async (mail: string) => {
    if (!supabase) return null;
    const { error } = await supabase.auth.resetPasswordForEmail(mail.trim(), { redirectTo: location.origin + location.pathname });
    return error ? authError(error.message) : null;
  }, []);
  const updatePassword = useCallback(async (password: string) => {
    if (!supabase) return null;
    const { error } = await supabase.auth.updateUser({ password });
    if (error) return authError(error.message);
    setAuth('dentro');
    return null;
  }, []);

  const value = useMemo<Ctx>(
    () => ({
      state, api, today, mode: cloud ? 'nube' : 'demo', auth, email, sync, readOnly: cloud && readOnly, fromCache,
      signIn, signOut, sendReset, updatePassword,
    }),
    [state, api, today, cloud, auth, email, sync, readOnly, signIn, signOut, sendReset, updatePassword, fromCache],
  );
  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>;
}

function readTheme(): ThemePref {
  try {
    const t = localStorage.getItem(THEME);
    if (t === 'light' || t === 'dark' || t === 'system' || (t && isSkin(t))) return t as ThemePref;
  } catch {
    /* nada */
  }
  return 'system';
}

let lastRO = 0;
/** Usuario de la sesión guardada en este dispositivo (sin ir a internet). */
function storedUser(): { id: string; email?: string } | null {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i) ?? '';
      if (!/^sb-.*-auth-token$/.test(k)) continue;
      const v = JSON.parse(localStorage.getItem(k) ?? 'null');
      const u = v?.user ?? v?.currentSession?.user;
      if (u?.id) return { id: u.id, email: u.email };
    }
  } catch {
    /* nada */
  }
  return null;
}

function toastReadOnly() {
  const now = Date.now();
  if (now - lastRO < 3000) return;
  lastRO = now;
  toast('Sin conexión con la base de datos: de momento solo se puede consultar.');
}

export function useStore(): Ctx {
  const c = useContext(StoreCtx);
  if (!c) throw new Error('StoreProvider missing');
  return c;
}

export function useClient(id?: string) {
  const { state } = useStore();
  return id ? state.clients.find((c) => c.id === id) : undefined;
}
