// Modo rodaje en la pantalla de bloqueo (y en el reloj): Sunshine se presenta como «lo que suena»,
// con el plano que toca como título. Los botones de pista hacen de mando:
//   ⏭ siguiente = plano hecho (se tacha para los dos) y pasa al siguiente
//   ⏮ anterior  = deshace el último que se marcó desde aquí
// Por dentro suena un audio en silencio en bucle: es lo que hace que el iPhone enseñe los controles.

export interface ShotNow { title: string; artist: string; album: string }

let audio: HTMLAudioElement | null = null;

/** 1 segundo de silencio en WAV (8 kHz, 8 bits, mono). */
function silentWav(): string {
  const rate = 8000;
  const n = rate;
  const buf = new ArrayBuffer(44 + n);
  const v = new DataView(buf);
  const w = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
  w(36, 'data'); v.setUint32(40, n, true);
  for (let i = 0; i < n; i++) v.setUint8(44 + i, 128);
  let bin = '';
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:audio/wav;base64,${btoa(bin)}`;
}

export const lockScreenSupported = () => typeof navigator !== 'undefined' && 'mediaSession' in navigator;

/** Empieza (tiene que llamarse desde un toque). */
export async function startLockScreen(now: ShotNow | null, on: { next: () => void; prev: () => void; stop: () => void }): Promise<boolean> {
  if (!lockScreenSupported()) return false;
  if (!audio) {
    audio = new Audio(silentWav());
    audio.loop = true;
    audio.setAttribute('playsinline', '');
  }
  try {
    await audio.play();
  } catch {
    return false;
  }
  const ms = navigator.mediaSession;
  ms.setActionHandler('nexttrack', () => on.next());
  ms.setActionHandler('previoustrack', () => on.prev());
  ms.setActionHandler('play', () => void audio?.play());
  ms.setActionHandler('pause', () => audio?.pause());
  ms.setActionHandler('stop', () => on.stop());
  // Sin «adelantar 15 s»: así salen ⏮ y ⏭
  for (const a of ['seekforward', 'seekbackward', 'seekto'] as MediaSessionAction[]) {
    try {
      ms.setActionHandler(a, null);
    } catch {
      /* nada */
    }
  }
  updateLockScreen(now);
  return true;
}

export function updateLockScreen(now: ShotNow | null) {
  if (!lockScreenSupported() || !audio) return;
  const meta = now ?? { title: '¡Todo grabado! 🎉', artist: 'No queda ningún plano', album: 'Sunshine' };
  navigator.mediaSession.metadata = new MediaMetadata({
    ...meta,
    artwork: [
      { src: '/sol-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/sol-192.png', sizes: '192x192', type: 'image/png' },
    ],
  });
  navigator.mediaSession.playbackState = 'playing';
}

export function stopLockScreen() {
  if (audio) {
    audio.pause();
    audio.currentTime = 0;
  }
  if (lockScreenSupported()) {
    const ms = navigator.mediaSession;
    for (const a of ['nexttrack', 'previoustrack', 'play', 'pause', 'stop'] as MediaSessionAction[]) {
      try {
        ms.setActionHandler(a, null);
      } catch {
        /* nada */
      }
    }
    ms.metadata = null;
    ms.playbackState = 'none';
  }
}
