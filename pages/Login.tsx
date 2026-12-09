import { useState } from 'react';
import { useStore } from '../store/store';
import { Field, SunMark } from '../components/ui';

export default function Login() {
  const { auth, signIn, sendReset, updatePassword, signOut, email: current } = useStore();
  const [mode, setMode] = useState<'entrar' | 'olvido'>('entrar');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const run = async (fn: () => Promise<string | null>, ok?: string) => {
    setBusy(true);
    setErr(null);
    setInfo(null);
    const e = await fn();
    setBusy(false);
    if (e) setErr(e);
    else if (ok) setInfo(ok);
  };

  const Brand = (
    <a className="brand" href="#inicio" aria-label="Sunshine">
      <SunMark />
      <b>Sunshine</b>
    </a>
  );

  if (auth === 'comprobando')
    return (
      <div className="login">
        <div className="box">{Brand}<p className="muted">Cargando…</p></div>
      </div>
    );

  if (auth === 'sin-alta')
    return (
      <div className="login">
        <div className="box">
          {Brand}
          <h1>Esta cuenta no tiene acceso</h1>
          <p className="muted">{current} ha iniciado sesión, pero no está dada de alta como Jenni o Sergio en la base de datos.</p>
          <button className="btn" onClick={() => void signOut()}>Salir</button>
        </div>
      </div>
    );

  if (auth === 'recuperar')
    return (
      <div className="login">
        <form className="box" onSubmit={(e) => { e.preventDefault(); void run(() => updatePassword(password)); }}>
          {Brand}
          <h1>Nueva contraseña</h1>
          <Field label="Contraseña nueva (mínimo 8 caracteres)">
            <input className="input" type="password" autoComplete="new-password" minLength={8} required value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
          </Field>
          {err && <p className="err" role="alert">{err}</p>}
          <button className="btn primary" disabled={busy || password.length < 8}>{busy ? 'Guardando…' : 'Guardar y entrar'}</button>
        </form>
      </div>
    );

  return (
    <div className="login">
      {mode === 'entrar' ? (
        <form className="box" onSubmit={(e) => { e.preventDefault(); void run(() => signIn(email, password)); }}>
          {Brand}
          <h1>Hola de nuevo</h1>
          <Field label="Email">
            <input className="input" type="email" autoComplete="username" inputMode="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
          </Field>
          <Field label="Contraseña">
            <input className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          {err && <p className="err" role="alert">{err}</p>}
          <button className="btn primary" disabled={busy || !email || !password}>{busy ? 'Entrando…' : 'Entrar'}</button>
          <button type="button" className="btn ghost" onClick={() => { setMode('olvido'); setErr(null); }}>He olvidado la contraseña</button>
        </form>
      ) : (
        <form className="box" onSubmit={(e) => { e.preventDefault(); void run(() => sendReset(email), 'Si el email es correcto, te llegará un enlace para crear una contraseña nueva.'); }}>
          {Brand}
          <h1>Recuperar contraseña</h1>
          <Field label="Email">
            <input className="input" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
          </Field>
          {err && <p className="err" role="alert">{err}</p>}
          {info && <p className="note">{info}</p>}
          <button className="btn primary" disabled={busy || !email}>{busy ? 'Enviando…' : 'Enviar enlace'}</button>
          <button type="button" className="btn ghost" onClick={() => { setMode('entrar'); setErr(null); setInfo(null); }}>Volver</button>
        </form>
      )}
    </div>
  );
}
