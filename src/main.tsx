import { createRoot } from 'react-dom/client';
import { useEffect, useState } from 'react';
import './styles.css';
import { api, pcoToken } from './api';
import { DispatchApp } from './dispatch/DispatchApp';
import { PhoneApp, PHONE_TOKEN_KEY } from './phone/PhoneApp';
import { Start } from './Start';
import type { Operator } from './types';

type Mode = { kind: 'loading' } | { kind: 'start' } | { kind: 'pco'; op: Operator } | { kind: 'vyjezd'; token: string };

function readToken() { try { return localStorage.getItem(PHONE_TOKEN_KEY); } catch { return null; } }

function Root() {
  const [mode, setMode] = useState<Mode>({ kind: 'loading' });
  useEffect(() => {
    const t = readToken();
    if (t && !location.hash.startsWith('#pco')) return setMode({ kind: 'vyjezd', token: t });
    if (!pcoToken.get()) return setMode({ kind: 'start' });
    api<{ operator: Operator }>('/api/auth/me').then((r) => setMode({ kind: 'pco', op: r.operator })).catch(() => setMode({ kind: 'start' }));
  }, []);
  const toStart = () => setMode({ kind: 'start' });
  if (mode.kind === 'loading') return null;
  if (mode.kind === 'pco') return <DispatchApp op={mode.op} onOut={toStart} />;
  if (mode.kind === 'vyjezd') return <PhoneApp token={mode.token} onOut={() => { try { localStorage.removeItem(PHONE_TOKEN_KEY); } catch { /* */ } toStart(); }} />;
  return <Start onPco={(op) => setMode({ kind: 'pco', op })} onUnit={(token) => { try { localStorage.setItem(PHONE_TOKEN_KEY, token); } catch { /* */ } setMode({ kind: 'vyjezd', token }); }} />;
}
createRoot(document.getElementById('root')!).render(<Root />);
