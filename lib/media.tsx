import { useEffect, useState, type ImgHTMLAttributes } from 'react';
import { supabase } from './supabase';
import { fileToDataURL } from '../components/ui';

// Archivos: en la nube se suben al bucket privado "media" y se guardan como "sb:<ruta>".
// Para verlos se pide una URL firmada temporal. En modo demo se guardan como data URL.

const PREFIX = 'sb:';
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
  const [url, setUrl] = useState<string | undefined>(() => (src && !src.startsWith(PREFIX) ? src : cache.get(src?.slice(PREFIX.length) ?? '')?.url));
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
