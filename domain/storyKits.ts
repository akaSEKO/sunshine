// Historias simples por marca: plantillas que vienen de serie, horarios y cómo se escriben los textos sin Banano.
import type { StoryBlock, StoryDesign, StoryKit, StoryTemplate } from './types';

const SABOR_TEMPLATE: StoryTemplate = {
  intro: { family: 'Fraunces', weight: 400, italic: true, ls: -0.01 },
  title: { family: 'Montserrat', weight: 800, upper: true, ls: 0 },
  info: { family: 'Outfit', weight: 400, ls: 0.01 },
  color: '#ffffff',
  accent: '#f6cf04',
  sizes: { grande: [48, 80, 32], normal: [44, 70, 31], pequeño: [34, 36, 28] },
  top: 250,
  bottom: 1780,
  logo: '/plan/sabor/logo.png',
  logoW: 230,
  shade: 'bordes',
};

const PINK = '#ff91ea';
const WHITE = '#ffffff';
const D: StoryDesign[] = [
  // ---- Desayunos (nuestras historias) ----
  { topic: 'desayuno', logo: 'arriba', bottom: { size: 'grande', intro: '¿Y si hoy cambiamos las prisas...', title: 'por un desayuno tranquilo?', info: '¡Te esperamos de {hc}!' } },
  { topic: 'desayuno', top: { size: 'grande', intro: '¡Buenos días!', mark: 'circulo', markOn: 'intro', markColor: PINK }, bottom: { size: 'normal', intro: 'Empieza el {dia}', title: 'en Sabor a Colombia', info: 'DESAYUNOS DE {h-}' } },
  { topic: 'desayuno', top: { size: 'normal', intro: 'Empieza el {dia}', title: '¡de la mejor manera!', info: 'DESAYUNOS DE {h-}' }, bottom: { size: 'pequeño', intro: '¡Tenemos una gran variedad de desayunos en carta', title: 'con un sabor único!' } },
  { topic: 'desayuno', top: { size: 'grande', intro: '¡Buenísimos días!', title: '¡Y buenísimo este desayuno!', info: '¡Ven a probarlo!' }, bottom: { size: 'pequeño', intro: 'Desayunos de {hh}', title: '¡con mucho sabor a Colombia!' } },
  { topic: 'desayuno', days: [1, 2, 3, 4], top: { size: 'normal', intro: 'El secreto para llegar al viernes es...', title: '¡un rico desayuno!', info: 'DESAYUNOS DE {h-}', mark: 'circulo', markOn: 'info' }, bottom: { size: 'pequeño', intro: 'Seis tostas premium en carta', title: '¡con un sabor único!' } },
  { topic: 'desayuno', days: [1], top: { size: 'normal', intro: '¡Buenos días!', title: '¿Un desayuno rico?', info: 'Feliz inicio de semana' }, bottom: { size: 'pequeño', intro: 'Desayunos de {hh}', title: '¡No te los pierdas!' } },
  { topic: 'desayuno', logo: 'arriba', bottom: { size: 'normal', title: '¿Unos buñuelos para alegrarnos el {dia}?', info: 'Desayunos de {hh}' } },
  { topic: 'desayuno', top: { size: 'normal', title: '¡Feliz {dia} a todos!' }, bottom: { size: 'normal', intro: '¿Un desayuno rico para hacerlo más feliz todavía?', info: 'DESAYUNOS DE {hh}', mark: 'circulo', markOn: 'info' } },
  { topic: 'desayuno', logo: 'abajo', top: { size: 'normal', intro: '¡Feliz {dia} a todos!', title: 'Tenemos tostaditas nuevas en carta', info: 'Desayunos de {h}' }, bottom: { size: 'pequeño', intro: '¡Tenéis que probarlas!', mark: 'circulo', markOn: 'intro', markColor: WHITE } },
  { topic: 'desayuno', logo: 'abajo', top: { size: 'grande', intro: '¡Buenísimos días!', title: '¡Todo listo para empezar con nuestros desayunos!', info: 'Desayunos de {h}' } },
  { topic: 'desayuno', logo: 'arriba', bottom: { size: 'normal', intro: '¡Buenos días!', title: 'Es {dia} y eso significa...', info: '¡Desayunos de {h}!' } },
  { topic: 'desayuno', top: { size: 'normal', intro: '¿Te apetece un buen desayuno?', title: '¡Ven a visitarnos!', info: 'Desayunos de {h}' }, bottom: { size: 'pequeño', intro: '¡Tenemos una gran variedad de desayunos en carta', title: 'para transportarte a Colombia!' } },
  { topic: 'desayuno', top: { size: 'normal', intro: 'Un pedacito de nuestro lugar...', title: '¡Feliz {dia} a todos!', info: 'DESAYUNOS DE {h-}' }, bottom: { size: 'pequeño', intro: '¡Os esperamos!' } },
  { topic: 'desayuno', top: { size: 'grande', intro: 'Un buen café', title: 'y un rico desayuno', info: '¿Te apuntas?' }, bottom: { size: 'pequeño', intro: 'Desayunos de {hh}', title: '¡con mucho sabor a Colombia!' } },
  { topic: 'desayuno', top: { size: 'normal', intro: '¡Nos encanta formar parte', title: 'de vuestras mañanas!', info: 'Desayunos de {h}' }, bottom: { size: 'pequeño', intro: '¡Que el {dia} nos pille bien desayunados!', title: 'Te esperamos' } },
  { topic: 'desayuno', top: { size: 'grande', intro: 'Recién hechos', title: 'y muy deliciosos', info: '¡Ven a probarlos!' }, bottom: { size: 'pequeño', intro: '¿Has probado nuestros buñuelos?', title: '¡Son una maravilla, no te los puedes perder!' } },
  { topic: 'desayuno', logo: 'abajo', top: { size: 'normal', intro: 'Te esperamos en Sabor a Colombia', title: 'Desayunos de {h-}', mark: 'subrayado', markOn: 'title' } },
  { topic: 'desayuno', top: { size: 'normal', intro: 'En Colombia,', title: '¡El día empieza con un buen calentado!', mark: 'subrayado', markOn: 'title' }, bottom: { size: 'pequeño', intro: '¡Ven a probarlo!' } },
  // ---- Comidas (sin horario: solo que hay comidas) ----
  { topic: 'comida', top: { size: 'normal', intro: 'Reserva tu mesa en Sabor a Colombia', title: 'y disfruta de este bonito día', info: '¡Hoy hay comidas!', mark: 'circulo', markOn: 'info' } },
  { topic: 'comida', logo: 'abajo', top: { size: 'normal', intro: 'Reserva tu mesa', title: 'y no te las pierdas' } },
  { topic: 'comida', logo: 'arriba', bottom: { size: 'normal', intro: 'No te pierdas estas maravillas', title: 'traídas directamente del corazón de Colombia' } },
  { topic: 'comida', top: { size: 'normal', title: '¡Ven a probarlas a Sabor a Colombia!', info: '¡Te esperamos!' } },
  { topic: 'comida', logo: 'abajo', top: { size: 'normal', intro: '¿Has probado nuestras empanadas?', info: 'Crujientes y rellenas de ternera desmechada, junto con guiso criollo y patata, y servidas con ají casero.' } },
  { topic: 'comida', top: { size: 'normal', intro: 'Un sabor increíble', mark: 'circulo', markOn: 'intro', markColor: PINK }, bottom: { size: 'normal', title: 'Nuestros dados de queso costeño', info: 'con un toque dulce de mermelada de bacon y ralladura de mango' } },
  { topic: 'comida', top: { size: 'grande', intro: '¡Que hoy no te falte...', title: 'un poquito de sabor a Colombia!', mark: 'subrayado', markOn: 'title' }, bottom: { size: 'pequeño', intro: '¡Reserva tu mesa para comer o cenar!', info: 'Te esperamos' } },
  { topic: 'comida', logo: 'abajo', top: { size: 'normal', intro: '¡Haz tu reserva y disfruta', title: 'de tu {dia} con nosotros!' } },
  { topic: 'comida', logo: 'abajo', days: [1, 2, 3, 4, 5, 6], top: { size: 'normal', intro: 'Y si no puedes desayunar...', title: '¡Haz tu reserva para comer o cenar!' } },
  { topic: 'comida', logo: 'abajo', top: { size: 'normal', intro: '¡Reserva tu mesa!', title: 'Disfruta tu {dia}', info: 'En Sabor a Colombia' } },
  // ---- Valen para desayunos y para comidas ----
  { topic: 'otro', top: { size: 'pequeño', intro: 'Pl. del Pla, 27, Onda' }, bottom: { size: 'normal', title: '¡Es como transportarte a Colombia!', info: '¡Ven a visitarnos!' } },
  { topic: 'otro', logo: 'abajo', top: { size: 'normal', intro: '¿Has probado las arepas?', title: '¡Las nuestras son artesanales!', mark: 'subrayado', markOn: 'title' } },
];

const SABOR: StoryKit = {
  refs: [],
  template: SABOR_TEMPLATE,
  examples: D,
  summary:
    'Historias de foto del local o de la comida con un bloque de texto arriba y/o abajo: frase de entrada en cursiva (Fraunces), titular en mayúsculas negritas y una línea pequeña con el horario, a veces con un círculo amarillo a mano o una línea ondulada. Si un bloque va solo, el logo va en el otro extremo.',
  rules:
    'De lunes a viernes, desayunos de 9:00 a 12:00. Los sábados, de 9:30 a 12:00. Los domingos no hay desayunos. En las comidas no ponemos horario: solo que hay comidas (reservar mesa, comer o cenar).',
};

/** Kits que vienen de serie (las marcas que ya tenemos preparadas). */
export const BUILTIN_STORY_KITS: Record<string, StoryKit> = { sabor: SABOR };

/** El kit que se usa: lo que hayáis guardado manda; lo que falte sale del kit de serie. */
export function storyKitOf(clientId: string, saved?: StoryKit): StoryKit {
  const b = BUILTIN_STORY_KITS[clientId];
  if (!b) return saved ?? { refs: [] };
  return {
    ...b,
    ...saved,
    refs: saved?.refs ?? [],
    template: saved?.template ?? b.template,
    examples: saved?.examples?.length ? saved.examples : b.examples,
    rules: saved?.rules?.trim() ? saved.rules : b.rules,
    summary: saved?.summary ?? b.summary,
  };
}

export const WD = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
/** ¿Tiene esta marca desayunos y comidas (reparto por tema)? */
export const hasMeals = (k: StoryKit) => !!k.examples?.some((e) => e.topic === 'desayuno' || e.topic === 'comida');

/** Horario de desayunos de un día (Sabor). Domingo: no hay. */
export function breakfastHours(wd: number) {
  if (wd === 0) return undefined;
  return wd === 6
    ? { h: '9:30 a 12:00', 'h-': '9:30-12:00', hh: '9:30h a 12h', hc: '9:30 a 12' }
    : { h: '9:00 a 12:00', 'h-': '9:00-12:00', hh: '9h a 12h', hc: '9 a 12' };
}

const HOURS_RE = /\d{1,2}(?::\d{2})?\s*h?\s*(?:a|-|–|y)\s*\d{1,2}(?::\d{2})?\s*h?/i;

function mapBlock(b: StoryBlock | undefined, f: (s: string) => string | undefined): StoryBlock | undefined {
  if (!b) return b;
  const out: StoryBlock = { ...b };
  for (const k of ['intro', 'title', 'info'] as const) {
    if (out[k] == null) continue;
    const v = f(out[k]!);
    if (v?.trim()) out[k] = v;
    else delete out[k];
  }
  if (out.mark && out.mark !== 'ninguna' && !out[out.markOn ?? (out.mark === 'subrayado' ? 'title' : 'info')]) delete out.mark;
  return out.intro || out.title || out.info ? out : undefined;
}

/** Rellena el día y el horario y hace cumplir las reglas (comidas sin horario, sábado 9:30, domingo sin desayunos). */
export function finishDesign(d: StoryDesign, wd: number, topic: StoryDesign['topic']): StoryDesign {
  const hrs = breakfastHours(wd);
  const fill = (s: string) => {
    let t = s.replace(/\{dia\}/g, WD[wd]);
    t = t.replace(/\{(h-|hh|hc|h)\}/g, (_, x: 'h' | 'h-' | 'hh' | 'hc') => (hrs ? hrs[x] : ''));
    if (topic === 'comida' && HOURS_RE.test(t)) return undefined; // las comidas no llevan horario
    if (hrs && wd === 6) t = t.replace(/\b9(?::00)?(?=\s*h?\s*(?:a|-|–)\s*12)/g, '9:30');
    if (hrs && wd !== 6) t = t.replace(/\b9:30(?=\s*h?\s*(?:a|-|–)\s*12)/g, '9:00');
    if (/\{\w+-?\}/.test(t)) t = t.replace(/\{\w+-?\}/g, '').trim();
    return t.replace(/\s{2,}/g, ' ').replace(/\s+([!?.,])/g, '$1').trim();
  };
  const out: StoryDesign = { ...d, topic, top: mapBlock(d.top, fill), bottom: mapBlock(d.bottom, fill) };
  if (!out.top && !out.bottom) out.top = { size: 'grande', title: topic === 'comida' ? '¡Hoy hay comidas!' : '¡Buenos días!' };
  // Los desayunos siempre dicen el horario
  if (topic === 'desayuno' && hrs) {
    const txt = [out.top, out.bottom].flatMap((b) => [b?.intro, b?.title, b?.info]).join(' ');
    if (!HOURS_RE.test(txt)) {
      const b = out.top && !out.top.info ? out.top : out.bottom && !out.bottom.info ? out.bottom : undefined;
      if (b) b.info = `Desayunos de ${hrs.h}`;
    }
  }
  // Tamaño si no viene: un bloque solo va grande; con dos, el de abajo pequeño
  const two = !!(out.top && out.bottom);
  for (const [b, low] of [[out.top, false], [out.bottom, true]] as const) {
    if (b && !b.size) b.size = two && low ? 'pequeño' : (b.title?.length ?? 0) > 26 ? 'normal' : two ? 'normal' : 'grande';
  }
  return out;
}

/** Reparte desayunos y comidas entre los días: los domingos, comidas; los desayunos, repartidos. */
export function assignTopics(dates: string[], weekdays: number[], nDes: number): ('desayuno' | 'comida')[] {
  const ok = weekdays.map((w, i) => (w !== 0 ? i : -1)).filter((i) => i >= 0);
  const n = Math.max(0, Math.min(nDes, ok.length));
  const out: ('desayuno' | 'comida')[] = dates.map(() => 'comida');
  for (let k = 0; k < n; k++) out[ok[Math.floor(((k + 0.5) * ok.length) / n)]] = 'desayuno';
  return out;
}

/** Elige un ejemplo distinto para cada historia (sin repetir hasta agotar, respetando el día). */
export function pickExamples(examples: StoryDesign[], list: { wd: number; topic: StoryDesign['topic'] }[], seed = 1): StoryDesign[] {
  let s = seed || 1;
  const rnd = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  const pools = new Map<string, StoryDesign[]>();
  const used = new Map<string, Set<StoryDesign>>();
  let last: StoryDesign | undefined;
  return list.map(({ wd, topic }) => {
    const key = topic ?? 'otro';
    const all = examples.filter((e) => (e.topic ?? 'otro') === key || e.topic === 'otro' || !e.topic);
    const base = all.length ? all : examples;
    if (!pools.has(key)) {
      pools.set(key, base);
      used.set(key, new Set());
    }
    const u = used.get(key)!;
    let cand = base.filter((e) => !u.has(e) && (!e.days || e.days.includes(wd)) && e !== last);
    if (!cand.length) {
      u.clear();
      cand = base.filter((e) => (!e.days || e.days.includes(wd)) && e !== last);
    }
    if (!cand.length) cand = base;
    const e = cand[Math.floor(rnd() * cand.length)];
    u.add(e);
    last = e;
    return e;
  });
}
