// Ajustes → Atajos del iPhone: la dirección secreta de cada uno y el paso a paso para crear
// «Enviar a Sunshine» (hoja de compartir de Instagram) y «Captura a Sunshine» (doble toque en la parte de atrás).
import { useEffect, useState } from 'react';
import { Copy, Loader2, RefreshCw } from 'lucide-react';
import { apiFetch } from '../lib/notify';
import { cloudEnabled } from '../lib/supabase';
import { toast } from './ui';

export function ShortcutSetup() {
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = async (renew = false) => {
    setBusy(true);
    try {
      const r = await apiFetch('/api/shortcut-token', { renew });
      if (!r?.ok) throw new Error(r ? `error ${r.status}` : 'sin sesión');
      setToken(((await r.json()) as { token: string }).token);
      if (renew) toast('Dirección nueva: cambiadla en los dos atajos.');
    } catch (e) {
      toast('No se ha podido crear la dirección: ' + (e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    if (cloudEnabled) void load();
  }, []);
  const url = token ? `${location.origin}/api/inbox?k=${token}` : '';
  const copy = () => void navigator.clipboard?.writeText(url).then(() => toast('Dirección copiada: pégala en el atajo.'), () => toast('No se ha podido copiar.'));

  return (
    <div className="sc">
      <p style={{ marginTop: 0 }}>
        Con estos dos atajos, lo que veis en Instagram llega a la <b>Biblioteca</b> de Sunshine con su texto, sus hashtags y la portada. Al abrir la app, elegís la marca y si es reel o carrusel.
      </p>
      <div className="sc-url">
        <div className="label">Tu dirección secreta (cada uno tiene la suya)</div>
        {!cloudEnabled ? (
          <p className="muted" style={{ margin: 0 }}>En la vista previa no hay dirección: entrad con vuestra cuenta.</p>
        ) : !token ? (
          <p className="muted" style={{ margin: 0 }}><Loader2 className="spin" /> Creándola…</p>
        ) : (
          <>
            <code>{url}</code>
            <div className="chips-row">
              <button className="btn sm primary" onClick={copy}><Copy />Copiar</button>
              <button className="btn sm ghost" disabled={busy} onClick={() => { if (confirm('La dirección anterior dejará de funcionar. ¿Crear una nueva?')) void load(true); }}><RefreshCw />Cambiarla</button>
            </div>
          </>
        )}
        <p className="muted" style={{ fontSize: 12.5, margin: 0 }}>No la compartáis: quien la tenga puede mandar cosas a vuestra biblioteca.</p>
      </div>

      <h3 className="sc-h">1 · «Enviar a Sunshine» (desde Compartir)</h3>
      <ol className="sc-steps">
        <li>Abre la app <b>Atajos</b> → <b>+</b> (arriba a la derecha) → nombre: <b>Enviar a Sunshine</b>.</li>
        <li>Toca la <b>ⓘ</b> de abajo → activa <b>Mostrar en la hoja de compartir</b>. Arriba sale «Recibir…»: deja solo <b>URL</b> y <b>Texto</b>, y en «Si no hay datos de entrada» elige <b>Obtener portapapeles</b>.</li>
        <li>Añade la acción <b>Obtener contenido de URL</b>. En URL, pega tu dirección secreta.</li>
        <li>Toca la flecha de la acción → <b>Método: POST</b> → <b>Cuerpo de la solicitud: JSON</b> → <b>Añadir campo nuevo → Texto</b>: clave <code>url</code>, valor <b>Entrada del atajo</b> (la variable azul).</li>
        <li>Añade <b>Mostrar notificación</b> y en el texto pon la variable <b>Contenido de URL</b> (te dirá «Guardado en Sunshine ✓»).</li>
      </ol>
      <p className="sc-use"><b>Para usarlo:</b> en el post de Instagram, toca el avión de papel → <b>Compartir en…</b> → <b>Enviar a Sunshine</b>. O más rápido: <b>⋯ → Copiar enlace</b> y dos toquecitos detrás del móvil (Ajustes del iPhone → Accesibilidad → Tocar → Toque posterior → Doble toque → <b>Enviar a Sunshine</b>).</p>

      <h3 className="sc-h">2 · «Captura a Sunshine» (doble toque detrás del móvil)</h3>
      <ol className="sc-steps">
        <li>Atajos → <b>+</b> → nombre: <b>Captura a Sunshine</b>.</li>
        <li><b>Hacer captura de pantalla</b> (no se guarda en la galería).</li>
        <li><b>Redimensionar imagen</b>: ancho <b>720</b>, alto automático.</li>
        <li><b>Convertir imagen</b> a <b>JPEG</b>, calidad al <b>35 %</b> (queda en unos 50 KB).</li>
        <li><b>Codificar en Base64</b> (saltos de línea: <b>Ninguno</b>).</li>
        <li><b>Obtener portapapeles</b>.</li>
        <li><b>Obtener contenido de URL</b> con tu dirección, <b>POST</b>, <b>JSON</b> y dos campos de texto: <code>url</code> = <b>Portapapeles</b> e <code>image</code> = <b>Texto codificado en Base64</b>.</li>
        <li><b>Mostrar notificación</b> con <b>Contenido de URL</b>.</li>
        <li>En <b>Ajustes del iPhone → Accesibilidad → Tocar → Toque posterior → Doble toque</b>, elige <b>Captura a Sunshine</b>.</li>
      </ol>
      <p className="sc-use"><b>Para usarlo:</b> en Instagram, <b>⋯ → Copiar enlace</b> y luego dos toquecitos en la parte de atrás del móvil. Llegan la captura y el enlace (con su texto y hashtags).</p>
      <p className="muted" style={{ fontSize: 12.5 }}>Si Instagram no deja leer algún post, se guarda igual con el enlace y la captura; al abrirlo en Sunshine se vuelve a intentar.</p>
    </div>
  );
}
