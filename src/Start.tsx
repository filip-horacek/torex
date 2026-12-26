import { useState } from 'react';
import { ApiError, post } from './api';
import type { Operator } from './types';

/** Úvodní přihlášení: PCO (dispečink, jeden společný účet) nebo Výjezd (e-mail daného výjezdu) */
export function Start({ onPco, onUnit }: { onPco: (op: Operator) => void; onUnit: (token: string) => void }) {
  const [who, setWho] = useState<'pco' | 'vyjezd' | 'setup' | null>(() => (location.hash.startsWith('#pco') ? 'pco' : location.hash.startsWith('#vyjezd') ? 'vyjezd' : null));
  const [email, setEmail] = useState(''), [pw, setPw] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const [code, setCode] = useState('');
  const pick = (w: 'pco' | 'vyjezd' | 'setup' | null) => { setWho(w); setErr(''); setPw(''); };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      if (who === 'pco') onPco((await post<{ operator: Operator }>('/api/auth/login', { username: 'pco', password: pw })).operator);
      else if (who === 'setup') onPco((await post<{ operator: Operator }>('/api/auth/setup', { code, password: pw })).operator);
      else onUnit((await post<{ token: string }>('/api/phone/login', { email, password: pw })).token);
    } catch (x) { setErr((x as ApiError).message); } finally { setBusy(false); }
  };

  return (
    <div className="login">
      <div className="startbox">
        <div className="brand"><span className="mark" aria-hidden="true">T</span><div><h1 style={{ fontSize: 28 }}>TOREX SECURITY</h1><div className="sm" style={{ color: '#a3adb7' }}>Výjezdový systém</div></div></div>
        {!who ? <>
          <p style={{ margin: '4px 0 0', color: '#cbd5e1' }}>Kdo se přihlašuje?</p>
          <div className="choice">
            <button type="button" onClick={() => pick('pco')}><b>PCO</b><span>Dispečink – pult centralizované ochrany</span></button>
            <button type="button" onClick={() => pick('vyjezd')}><b>VÝJEZD</b><span>Telefon výjezdové jednotky</span></button>
          </div>
        </> : <form onSubmit={submit}>
          <button type="button" className="back" onClick={() => pick(null)}>← Zpět</button>
          <h2 style={{ fontSize: 26 }}>{who === 'pco' ? 'Přihlášení PCO' : who === 'setup' ? 'První nastavení hesla PCO' : 'Přihlášení výjezdu'}</h2>
          {who === 'setup' && <><div className="sm">Zadejte jednorázový kód nastavení a zvolte heslo PCO (aspoň 10 znaků).</div>
            <label htmlFor="code">Kód nastavení</label>
            <input id="code" value={code} onChange={(e) => setCode(e.target.value)} autoFocus autoComplete="off" /></>}
          {who === 'vyjezd' && <><label htmlFor="email">E-mail výjezdu</label>
            <input id="email" type="email" inputMode="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus placeholder="vyjezd1@…" /></>}
          <label htmlFor="pw">{who === 'setup' ? 'Nové heslo PCO' : 'Heslo'}</label>
          <input id="pw" type="password" autoComplete={who === 'setup' ? 'new-password' : 'current-password'} value={pw} onChange={(e) => setPw(e.target.value)} autoFocus={who === 'pco'} />
          {err && <div className="err">{err}</div>}
          <button className="go" disabled={busy || !pw || (who === 'vyjezd' && !email) || (who === 'setup' && (!code || pw.length < 10))}>{busy ? 'Přihlašuji…' : who === 'setup' ? 'Nastavit a přihlásit' : 'Přihlásit'}</button>
          {who === 'pco' && <button type="button" className="back" style={{ alignSelf: 'center' }} onClick={() => pick('setup')}>První nastavení hesla PCO</button>}
        </form>}
      </div>
    </div>
  );
}
