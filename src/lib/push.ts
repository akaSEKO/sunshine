// Notificaciones push en este dispositivo (iPhone/Mac/Windows).
import { apiFetch } from './notify';
import type { Prefs } from '../domain/notifications';

export type PushState = 'no-disponible' | 'instalar' | 'bloqueadas' | 'desactivadas' | 'activadas';

const ua = () => navigator.userAgent;
export const isIOS = () => /iPhone|iPad|iPod/.test(ua()) || (/Macintosh/.test(ua()) && navigator.maxTouchPoints > 1);
export const isStandalone = () =>
  window.matchMedia?.('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;

export function deviceName(): string {
  if (/iPhone/.test(ua())) return 'iPhone';
  if (isIOS()) return 'iPad';
  if (/Macintosh/.test(ua())) return 'Mac';
  if (/Windows/.test(ua())) return 'Windows';
  if (/Android/.test(ua())) return 'Android';
  return 'Navegador';
}

const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

export async function pushState(): Promise<PushState> {
  if (isIOS() && !isStandalone()) return 'instalar';
  if (!supported()) return 'no-disponible';
  if (Notification.permission === 'denied') return 'bloqueadas';
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    return sub && Notification.permission === 'granted' ? 'activadas' : 'desactivadas';
  } catch {
    return 'desactivadas';
  }
}

function keyBytes(b64: string): Uint8Array {
  const pad = b64.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64.length + 3) % 4);
  const bin = atob(pad);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

/** Debe llamarse desde un toque del usuario (requisito de iOS). */
export async function enablePush(): Promise<string | null> {
  if (!supported()) return 'Este navegador no admite notificaciones.';
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return 'No se ha dado permiso para las notificaciones.';
  const reg = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register('/sw.js'));
  await navigator.serviceWorker.ready;
  const res = await fetch('/api/push/key');
  if (!res.ok) return 'El servidor de avisos no responde. ¿Está añadida la clave secreta en Cloudflare?';
  const { publicKey } = await res.json();
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) });
  const r = await apiFetch('/api/push/subscribe', { subscription: sub.toJSON(), device: deviceName() });
  if (!r?.ok) return 'No se ha podido registrar este dispositivo.';
  return null;
}

export async function disablePush() {
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (sub) {
    await apiFetch('/api/push/unsubscribe', { endpoint: sub.endpoint });
    await sub.unsubscribe();
  }
}

export async function testPush(): Promise<string> {
  const r = await apiFetch('/api/push/test', {});
  if (!r?.ok) return 'No se ha podido enviar la prueba.';
  const j = await r.json();
  return j.sent ? `Enviada a ${j.sent} ${j.sent === 1 ? 'dispositivo' : 'dispositivos'}.` : 'No hay dispositivos activados.';
}

export async function loadPrefs(): Promise<Prefs> {
  const r = await apiFetch('/api/prefs', undefined, 'GET');
  if (!r?.ok) return {};
  return (await r.json()).prefs ?? {};
}

export async function savePrefs(prefs: Prefs) {
  await apiFetch('/api/prefs', { prefs });
}

export function setBadge(n: number) {
  const nav = navigator as unknown as { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
  try {
    if (n > 0) void nav.setAppBadge?.(n);
    else void nav.clearAppBadge?.();
  } catch {
    /* no disponible */
  }
}
