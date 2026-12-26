import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, post, subscribe } from '../api';
import type { DispatchState, Operator } from '../types';
import { Console } from './Console';

export function DispatchApp({ op, onOut }: { op: Operator; onOut: () => void }) {
  return <Live op={op} onOut={onOut} />;
}

function Live({ op, onOut }: { op: Operator; onOut: () => void }) {
  const [st, setSt] = useState<DispatchState | null>(null);
  const [err, setErr] = useState('');
  const load = useCallback(async () => {
    try { setSt(await api<DispatchState>('/api/dispatch/state')); setErr(''); }
    catch (e) { if ((e as ApiError).status === 401) onOut(); else setErr((e as ApiError).message); }
  }, [onOut]);
  useEffect(() => { void load(); return subscribe(() => void load()); }, [load]);
  /** Akce z dispečinku; chyby ukáže nahoře */
  const run = useCallback(async (path: string, body: unknown = {}) => {
    try { const r = await post(path, body); await load(); return r; } catch (e) { setErr((e as ApiError).message); throw e; }
  }, [load]);
  if (!st) return <div className="login" style={{ color: '#fff' }}>{err || 'Načítám…'}</div>;
  return <Console st={st} op={op} run={run} err={err} clearErr={() => setErr('')} onLogout={async () => { await post('/api/auth/logout'); onOut(); }} />;
}
