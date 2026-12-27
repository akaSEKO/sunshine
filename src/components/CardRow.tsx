// Fila de tarea en tarjeta (rediseño 1.25): el día delante, la marca, qué es y una píldora con qué hay que hacer.
// El color de la marca se difumina de izquierda a derecha. Los botones de la derecha son los de siempre.
import { useRef } from 'react';
import {
  CalendarCheck, CalendarRange, Camera, Check, CircleDashed, Clapperboard, Eye, FolderKanban, GalleryHorizontal,
  Image, ListChecks, Megaphone, Pencil, Upload, Users, Video, type LucideIcon,
} from 'lucide-react';
import type { Task } from '../domain/types';
import { useStore } from '../store/store';
import { ACT_LABEL, actionOf, customTitle, isBatch, isDone, isPiece, itemsOf, pieceState, pieceType, publishDate, type ActVerb } from '../domain/selectors';
import { weekday, type ISODate } from '../domain/dates';
import { RowActions } from './RowMenu';
import { BatchRow, Swipe, openTask, timeLabel, usePieceSwipe } from './tasks';
import { celebrate } from '../lib/celebrate';
import { anim, POP, sparks } from '../lib/motion';
import { ui } from '../lib/uisound';
import { pendingPlanTitles } from '../domain/plans';
import { notifyDone } from '../lib/marks';

const WD = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const ACT_ICON: Record<ActVerb, LucideIcon> = { crear: Pencil, subir: Upload, programar: CalendarCheck, revisar: Eye, grabar: Video };
const TYPE_ICON: Record<string, LucideIcon> = {
  Post: Image, Story: CircleDashed, Reel: Clapperboard, Carrusel: GalleryHorizontal, 'Anuncio Meta': Megaphone,
  Rodaje: Camera, Reunión: Users, Planificar: CalendarRange, Proyecto: FolderKanban, Tarea: ListChecks,
};
const OTHER: Record<string, string> = { meta_ad: 'Anuncio Meta', rodaje: 'Rodaje', reunion: 'Reunión', planificar: 'Planificar', proyecto: 'Proyecto', otra: 'Tarea' };

/** El cuadrito del día: «HOY 14», «MAR 15»… (en rojo si se ha pasado y no está hecho). */
export function DayBox({ d, today, late }: { d: ISODate; today: ISODate; late?: boolean }) {
  return (
    <div className={`tc-day${d === today ? ' today' : ''}${late ? ' late' : ''}`}>
      <small>{d === today ? 'Hoy' : WD[weekday(d)]}</small>
      <b>{Number(d.slice(8))}</b>
    </div>
  );
}

export function CardRow({ t }: { t: Task }) {
  const { state, api, today } = useStore();
  const btn = useRef<HTMLButtonElement>(null);
  const multi = isBatch(t) && (t.scope || (t.items?.length ?? 0) > 1);
  const it = isBatch(t) && !multi ? itemsOf(state, t)[0] : undefined;
  const piece = isPiece(t) ? t : it;
  const sw = usePieceSwipe(piece ?? t);
  if (multi) return <BatchRow t={t} />;

  const client = state.clients.find((c) => c.id === t.clientId);
  const day = publishDate(state, t);
  const done = isDone(state, t) || (isPiece(t) && ['subida', 'programada'].includes(pieceState(t)));
  const late = !done && day < today;
  const type = pieceType(state, piece ?? t) ?? OTHER[t.kind] ?? 'Tarea';
  const TIcon = TYPE_ICON[type] ?? ListChecks;
  const act = actionOf(t);
  const AIcon = act ? ACT_ICON[act] : undefined;
  const name = client?.name ?? (t.kind === 'otra' || t.kind === 'proyecto' ? t.title : OTHER[t.kind] ?? t.title);
  const pend = piece && !state.posts[piece.id]?.title ? pendingPlanTitles(state).get(piece.id) : undefined;
  // Un título puesto a mano manda; si no, el de la ficha, el del plan (aunque no esté exportado) y por último el de la regla
  const extra = isPiece(t) ? (t.modified && customTitle(t)) || state.posts[t.id]?.title || pend || customTitle(t)
    : it ? customTitle(t) ?? ((it.modified && customTitle(it)) || state.posts[it.id]?.title || pend || customTitle(it))
    : name === t.title ? undefined : t.title;
  const tl = timeLabel(piece ?? t);

  const simple = !piece;
  const toggleDone = () => {
    api.setStatus(t.id, done ? 'pendiente' : 'hecha');
    ui(done ? 'tap' : 'pick');
    anim(btn.current, [{ scale: 0.5 }, { scale: 1 }], POP);
    if (!done) {
      sparks(btn.current, '#2fbf8a');
      celebrate('hecha', `«${t.title}»`);
      notifyDone(state, t);
    }
  };
  const swipe = simple ? { onRight: toggleDone, rightLabel: done ? 'Pendiente' : 'Hecha' } : sw;

  return (
    <Swipe {...swipe}>
      <div className={`crow${client ? ` sw-${client.swatch}` : ' plain'}${done ? ' is-done' : ''}${isPiece(t) && pieceState(t) === 'omitida' ? ' is-omit' : ''}`}>
        <DayBox d={day} today={today} late={late} />
        <div className="tc-body" onClick={() => openTask(t.id)}>
          <b className="tc-brand">{name}</b>
          <span className="tc-type"><TIcon />{type}{tl ? <em> · {tl}</em> : null}</span>
          {extra && <span className="tc-extra">{extra}</span>}
        </div>
        {act && AIcon && <span className={`tc-act a-${act}`} onClick={() => openTask(t.id)}><AIcon />{ACT_LABEL[act]}</span>}
        {simple ? (
          <button ref={btn} className="rb st" data-l={done ? 'terminado' : ''} aria-pressed={done} aria-label={done ? 'Marcar como pendiente' : 'Marcar como hecha'} onClick={toggleDone}>
            {done && <Check />}
          </button>
        ) : (
          <RowActions t={piece!} />
        )}
      </div>
    </Swipe>
  );
}
