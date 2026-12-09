import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CalendarCheck, Check, Ellipsis, Palette, RotateCcw, Send, Upload, X } from 'lucide-react';
import { useStore } from '../store/store';
import type { Task } from '../domain/types';
import { pieceState } from '../domain/selectors';
import { pieceTitle } from '../domain/plans';
import { marksOf, toggleMark, type Mark } from '../lib/marks';
import { openPublisher } from './Publisher';
import { toast } from './ui';
import { anim, BOUNCY, buzz, POP, SOFT, sparks } from '../lib/motion';
import { ui } from '../lib/uisound';

type Level = '' | 'terminado' | 'programado' | 'subido' | 'omitida';
export const LEVEL_COLOR: Record<string, string> = { terminado: '#2fbf8a', programado: '#ff9f43', subido: '#3ea6ff', omitida: '#6b6b6b' };

export function levelOf(t: Task): Level {
  if (pieceState(t) === 'omitida') return 'omitida';
  const m = marksOf(t);
  return m.subido ? 'subido' : m.programado ? 'programado' : m.terminado ? 'terminado' : '';
}

interface Open { kind: 'status' | 'duo'; id: string; row: DOMRect; btn: DOMRect; html: string }
let openFn: ((o: Open) => void) | null = null;

function openFrom(kind: Open['kind'], id: string, btn: HTMLElement) {
  const row = (btn.closest('.trow') as HTMLElement | null) ?? btn;
  buzz(8);
  ui('open');
  anim(btn, [{ scale: 1 }, { scale: 0.85 }, { scale: 1 }], 200);
  openFn?.({ kind, id, row: row.getBoundingClientRect(), btn: btn.getBoundingClientRect(), html: row.outerHTML });
}

const LevelIcon = ({ l }: { l: Level }) =>
  l === 'subido' ? <Upload /> : l === 'programado' ? <CalendarCheck /> : l === 'terminado' ? <Check /> : l === 'omitida' ? <X /> : null;

/** Los dos circulitos de la derecha de cada pieza: ⋯ (Canva y Metricool) y el estado. */
export function RowActions({ t }: { t: Task }) {
  const { today } = useStore();
  const l = levelOf(t);
  const late = !l && t.date < today;
  return (
    <div className="ra" onClick={(e) => e.stopPropagation()}>
      {l !== 'omitida' && l !== 'subido' && (
        <button className="rb dots" aria-label="Canva y Metricool" onClick={(e) => openFrom('duo', t.id, e.currentTarget)}>
          <Ellipsis />
        </button>
      )}
      <button className={`rb st${late ? ' late' : ''}`} data-l={l} data-rb={t.id} aria-label="Cambiar estado" onClick={(e) => openFrom('status', t.id, e.currentTarget)}>
        <LevelIcon l={l} />
      </button>
    </div>
  );
}

const OPT: Record<Mark | 'nosube', { l: string; icon: JSX.Element; c: string }> = {
  terminado: { l: 'Terminado', icon: <Check />, c: LEVEL_COLOR.terminado },
  programado: { l: 'Programado', icon: <CalendarCheck />, c: LEVEL_COLOR.programado },
  subido: { l: 'Subido', icon: <Upload />, c: LEVEL_COLOR.subido },
  nosube: { l: 'Hoy no se sube', icon: <X />, c: LEVEL_COLOR.omitida },
};

export function RowMenuHost() {
  const { state, api } = useStore();
  const [o, setO] = useState<Open | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const closing = useRef(false);
  useEffect(() => {
    openFn = (x) => {
      closing.current = false;
      setO(x);
    };
    return () => {
      openFn = null;
    };
  }, []);
  const t = o ? state.tasks[o.id] : undefined;
  useEffect(() => {
    document.documentElement.classList.toggle('locked-menu', !!o);
  }, [o]);

  useLayoutEffect(() => {
    const r = root.current;
    if (!o || !r) return;
    anim(r.querySelector('.bscrim'), [{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: 'ease-out' });
    anim(r.querySelector('.rm-lift'), [{ scale: 1 }, { scale: 1.03 }], { ...POP, fill: 'forwards' });
    if (o.kind === 'status') {
      const up = r.querySelector('.rm-menu')?.classList.contains('up');
      const parts = [...r.querySelectorAll('.rm-opt')];
      (up ? parts.reverse() : parts).forEach((p, k) =>
        anim(p, [{ opacity: 0, scale: 0.5, translate: `0 ${up ? 12 : -12}px` }, { opacity: 1, scale: 1, translate: '0 0' }], { ...POP, delay: 40 + k * 45, fill: 'backwards' }),
      );
    } else {
      anim(r.querySelector('.rm-duo p'), [{ opacity: 0, translate: '0 10px' }, { opacity: 1, translate: '0 0' }], { ...SOFT, fill: 'backwards' });
      [...r.querySelectorAll('.rm-big')].forEach((b, k) =>
        anim(b, [{ opacity: 0, scale: 0.2, rotate: `${k ? 25 : -25}deg`, translate: `${k ? -40 : 40}px 30px` }, { opacity: 1, scale: 1, rotate: '0deg', translate: '0 0' }], { ...BOUNCY, delay: 50 + k * 70, fill: 'backwards' }),
      );
    }
  }, [o]);

  const close = async (after?: () => void) => {
    const r = root.current;
    if (!r || closing.current) return;
    closing.current = true;
    ui('close');
    [...r.querySelectorAll('.rm-opt, .rm-duo > *')].forEach((p, k) => anim(p, [{ opacity: 1, scale: 1 }, { opacity: 0, scale: 0.7 }], { duration: 160, delay: k * 20, easing: 'ease-in', fill: 'forwards' }));
    anim(r.querySelector('.rm-lift'), [{ scale: 1.03 }, { scale: 1 }], { duration: 180, fill: 'forwards' });
    await anim(r.querySelector('.bscrim'), [{ opacity: 1 }, { opacity: 0 }], { duration: 230, delay: 60, easing: 'ease-in', fill: 'forwards' })?.finished.catch(() => {});
    setO(null);
    after?.();
  };
  useEffect(() => {
    if (!o) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  if (!o || !t) return null;
  const client = state.clients.find((c) => c.id === t.clientId);
  const story = t.kind === 'story';
  const m = marksOf(t);
  const omitted = pieceState(t) === 'omitida';
  const W = window.innerWidth;
  const H = window.innerHeight;

  const celebrateAt = (color: string) =>
    requestAnimationFrame(() => {
      const b = document.querySelector(`[data-rb="${t.id}"]`);
      anim(b, [{ scale: 0.4 }, { scale: 1 }], POP);
      sparks(b, color);
    });

  const choose = (k: Mark | 'nosube' | 'reset') => {
    buzz(k === 'reset' ? 8 : [10, 40, 14]);
    ui('pick');
    void close(() => {
      if (k === 'reset') {
        if (omitted) api.setStatus(t.id, 'pendiente');
        else {
          api.setPrep(t.id, 'pendiente');
          if (t.status === 'hecha') api.setStatus(t.id, 'pendiente');
        }
        requestAnimationFrame(() => anim(document.querySelector(`[data-rb="${t.id}"]`), [{ scale: 0.6 }, { scale: 1 }], POP));
        return;
      }
      if (k === 'nosube') {
        api.setStatus(t.id, 'omitida');
        toast(t.prep === 'programada' ? 'Quitada. Recuerda quitarla también de Metricool.' : 'Story quitada: ese día no se sube.', () => api.setStatus(t.id, 'pendiente'));
        return;
      }
      if (omitted) api.setStatus(t.id, 'pendiente');
      if (!m[k]) toggleMark(api, state, t, k);
      celebrateAt(OPT[k].c);
    });
  };

  const lift = (
    <div className="rm-lift" style={{ left: o.row.left, top: o.row.top, width: o.row.width }} dangerouslySetInnerHTML={{ __html: o.html }} />
  );

  if (o.kind === 'status') {
    const keys: (Mark | 'nosube')[] = story ? ['terminado', 'programado', 'subido', 'nosube'] : ['terminado', 'programado', 'subido'];
    const showReset = omitted || m.terminado;
    const n = keys.length + (showReset ? 1 : 0);
    const up = o.row.bottom + 14 + n * 54 > H - 110;
    const pos = up ? { bottom: H - o.row.top + 14 } : { top: o.row.bottom + 14 };
    return (
      <div className="rm" ref={root}>
        <div className="bscrim" onClick={() => close()} />
        {lift}
        <div className={`rm-menu${up ? ' up' : ''}`} style={{ ...pos, right: Math.max(12, W - o.btn.right) }}>
          {keys.map((k) => {
            const on = k === 'nosube' ? omitted : !omitted && m[k];
            if (k === 'nosube' && omitted) return null;
            return (
              <button key={k} className={`rm-opt${on ? ' on' : ''}`} style={{ ['--o' as any]: OPT[k].c }} onClick={() => choose(k)}>
                <span className="oi">{OPT[k].icon}</span>
                {OPT[k].l}
              </button>
            );
          })}
          {showReset && (
            <button className="rm-opt reset" onClick={() => choose('reset')}>
              <span className="oi"><RotateCcw /></span>
              {omitted ? 'Volver a poner' : 'Sin terminar'}
            </button>
          )}
        </div>
      </div>
    );
  }

  const canvaUrl = story ? client?.canvaStories : client?.canvaFeed;
  const canvaName = `${story ? 'Historias' : 'Feed'} ${client?.name ?? ''}`.trim();
  return (
    <div className="rm" ref={root}>
      <div className="bscrim" onClick={() => close()} />
      <div className="rm-duo" onClick={(e) => e.target === e.currentTarget && close()}>
        <p>
          {pieceTitle(state, t)}
          {client && <small>{client.name}</small>}
        </p>
        <div className="two">
          <button
            className="rm-big canva"
            onClick={() => {
              buzz(12);
              ui('pick');
              if (!canvaUrl) {
                void close(() => toast(`Falta el enlace de «${canvaName}». Pégalo en Ajustes → Clientes: plantillas y enlaces.`));
                return;
              }
              window.open(canvaUrl, '_blank', 'noopener');
              void close();
            }}
          >
            <span className="c"><Palette /></span>
            <b>Canva</b>
            <small>{canvaUrl ? canvaName : 'Falta el enlace'}</small>
          </button>
          <button
            className="rm-big mc"
            onClick={() => {
              buzz(12);
              ui('pick');
              void close(() => openPublisher({ taskId: t.id }));
            }}
          >
            <span className="c"><Send /></span>
            <b>Metricool</b>
            <small>Programar</small>
          </button>
        </div>
      </div>
    </div>
  );
}
