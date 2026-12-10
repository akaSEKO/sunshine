import { useEffect, useState, type ImgHTMLAttributes } from 'react';
import { supabase } from './supabase';
import { apiFetch } from './notify';
import { fileToDataURL } from '../components/ui';

// Archivos: en la nube se suben al bucket privado "media" y se guardan como "sb:<ruta>".
// Para verlos se pide una URL firmada temporal. En modo demo se guardan como data URL.

const PREFIX = 'sb:';
const R2 = 'r2:';

/** Tamaño máximo por archivo (MB). Con el almacén de vídeos grandes (R2) activado, mucho más. */
export let MAX_MB = 50;
let limits: Promise<void> | null = null;
let r2On = false;
export function loadMediaLimits(): Promise<void> {
  if (!supabase) return Promise.resolve();
  limits ??= apiFetch('/api/media/limits', {})
    .then((r) => (r?.ok ? r.json() : null))
    .then((j: { r2?: boolean; maxMB?: number } | null) => {
      r2On = !!j?.r2;
      MAX_MB = r2On ? 4000 : Math.max(1, Number(j?.maxMB) || 50);
    })
    .catch(() => undefined);
  return limits;
}

/** Sube un archivo grande a R2 en trozos de 40 MB (cada trozo se reintenta). */
async function uploadR2(file: File, onProgress?: (p: number) => void): Promise<string> {
  const call = async (path: string, body: unknown) => {
    const r = await apiFetch(path, body);
    const j = await r?.json().catch(() => ({}));
    if (!r?.ok) throw new Error(j?.error ?? 'No se ha podido subir el vídeo.');
    return j;
  };
  const { key, uploadId } = await call('/api/r2/start', { name: file.name, type: file.type || 'video/mp4', size: file.size });
  const CHUNK = 40 * 1024 * 1024;
  const parts: { partNumber: number; etag: string }[] = [];
  try {
    const { data } = await supabase!.auth.getSession();
    for (let n = 1, off = 0; off < file.size; n++, off += CHUNK) {
      let ok = false;
      for (let tries = 0; tries < 3 && !ok; tries++) {
        const r = await fetch(`/api/r2/part?key=${encodeURIComponent(key)}&uploadId=${encodeURIComponent(uploadId)}&n=${n}`, {
          method: 'PUT', headers: { Authorization: `Bearer ${data.session?.access_token ?? ''}` }, body: file.slice(off, off + CHUNK),
        }).catch(() => null);
        if (r?.ok) { parts.push(await r.json()); ok = true; }
      }
      if (!ok) throw new Error('Se ha cortado la subida del vídeo. Probad otra vez con buena conexión.');
      onProgress?.(Math.min(1, (off + CHUNK) / file.size));
    }
    return (await call('/api/r2/finish', { key, uploadId, parts })).ref as string;
  } catch (e) {
    void call('/api/r2/finish', { key, uploadId, abort: true }).catch(() => undefined);
    throw e;
  }
}

/** Borra archivos subidos (de Supabase o de R2). */
export async function deleteMedia(refs: string[]): Promise<number> {
  if (!supabase) return 0;
  const sb = refs.filter((r) => r.startsWith(PREFIX)).map((r) => r.slice(PREFIX.length));
  const r2 = refs.filter((r) => r.startsWith(R2)).map((r) => r.slice(R2.length));
  let n = 0;
  if (sb.length) {
    const { data } = await supabase.storage.from('media').remove(sb);
    n += data?.length ?? 0;
  }
  if (r2.length) {
    const r = await apiFetch('/api/r2/delete', { keys: r2 });
    if (r?.ok) n += r2.length;
  }
  return n;
}
const cache = new Map<string, { url: string; exp: number }>();
const inflight = new Map<string, Promise<string | undefined>>();

function dataURLToBlob(d: string): Blob {
  const [head, b64] = d.split(',');
  const mime = /data:([^;]+)/.exec(head)?.[1] ?? 'application/octet-stream';
  const bin = atob(b64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: mime });
}

const ext = (type: string, name: string) =>
  type === 'image/jpeg' ? 'jpg' : type === 'image/png' ? 'png' : type === 'application/pdf' ? 'pdf' : (name.split('.').pop() || 'bin').toLowerCase().slice(0, 5);

/** Sube un archivo (las imágenes se comprimen antes). Devuelve la referencia a guardar. */
export async function uploadMedia(file: File, maxSide = 1080, original = false): Promise<string> {
  const isImg = !original && file.type.startsWith('image/') && file.type !== 'image/svg+xml' && file.type !== 'image/gif';
  if (!supabase)
    return original
      ? new Promise<string>((res, rej) => {
          const r = new FileReader();
          r.onload = () => res(r.result as string);
          r.onerror = rej;
          r.readAsDataURL(file);
        })
      : fileToDataURL(file, maxSide);
  // Vídeos grandes: al almacén de R2 si está activado (Supabase gratis no deja más de 50 MB)
  if (file.size > 45 * 1024 * 1024) {
    await loadMediaLimits();
    if (r2On) return uploadR2(file);
  }
  let blob: Blob = file;
  let type = file.type || 'application/octet-stream';
  if (isImg) {
    const d = await fileToDataURL(file, maxSide);
    blob = dataURLToBlob(d);
    type = blob.type;
  }
  const now = new Date();
  const path = `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, '0')}/${crypto.randomUUID()}.${ext(type, file.name)}`;
  const { error } = await supabase.storage.from('media').upload(path, blob, { contentType: type, upsert: false });
  if (error) throw error;
  return PREFIX + path;
}

export async function resolveMedia(src?: string): Promise<string | undefined> {
  if (src?.startsWith(R2)) {
    const hit = cache.get(src);
    if (hit && hit.exp > Date.now()) return hit.url;
    if (inflight.has(src)) return inflight.get(src);
    const p = apiFetch('/api/r2/sign', { key: src.slice(R2.length) })
      .then((r) => (r?.ok ? r.json() : null))
      .then((j: { url?: string } | null) => {
        inflight.delete(src);
        if (!j?.url) return undefined;
        cache.set(src, { url: j.url, exp: Date.now() + 50 * 60 * 1000 });
        return j.url;
      });
    inflight.set(src, p);
    return p;
  }
  if (!src || !src.startsWith(PREFIX)) return src;
  if (!supabase) return undefined;
  const path = src.slice(PREFIX.length);
  const hit = cache.get(path);
  if (hit && hit.exp > Date.now()) return hit.url;
  if (inflight.has(path)) return inflight.get(path);
  const p = supabase.storage
    .from('media')
    .createSignedUrl(path, 3600)
    .then(({ data }) => {
      inflight.delete(path);
      if (!data?.signedUrl) return undefined;
      cache.set(path, { url: data.signedUrl, exp: Date.now() + 50 * 60 * 1000 });
      return data.signedUrl;
    });
  inflight.set(path, p);
  return p;
}

export function useMedia(src?: string): string | undefined {
  const [url, setUrl] = useState<string | undefined>(() => (src && !src.startsWith(PREFIX) && !src.startsWith(R2) ? src : src?.startsWith(R2) ? cache.get(src)?.url : cache.get(src?.slice(PREFIX.length) ?? '')?.url));
  useEffect(() => {
    let alive = true;
    if (!src) return setUrl(undefined);
    resolveMedia(src).then((u) => alive && setUrl(u));
    return () => {
      alive = false;
    };
  }, [src]);
  return url;
}

export function Media({ src, ...rest }: { src?: string } & Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'>) {
  const url = useMedia(src);
  if (!url) return <span className="media-loading" aria-hidden="true" />;
  return <img src={url} {...rest} />;
}

/** Abre un archivo guardado (PDF, documento) en una pestaña nueva. */
export async function openMedia(src: string) {
  const url = await resolveMedia(src);
  if (url) window.open(url, '_blank', 'noopener');
}
