import { SUPABASE_KEY, SUPABASE_URL } from './config';

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public body: any) { super(message); }
}

const PCO_KEY = 'torex_pco_token';
export const pcoToken = {
  get: () => { try { return localStorage.getItem(PCO_KEY); } catch { return null; } },
  set: (t: string) => { try { localStorage.setItem(PCO_KEY, t); } catch { /* */ } },
  clear: () => { try { localStorage.removeItem(PCO_KEY); } catch { /* */ } }
};

/** Volání databázové funkce v Supabase */
export async function rpc<T = any>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(args)
    });
  } catch {
    throw new ApiError(0, 'network', 'Bez spojení se serverem', null);
  }
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const code = data?.hint ?? data?.code ?? 'error';
    const status = code === 'unauthenticated' || code === 'device_unknown' ? 401 : code === 'blocked' ? 423 : res.status;
    throw new ApiError(status, code, data?.message ?? `Chyba ${res.status}`, data);
  }
  if (data && typeof data === 'object' && data.ok === false) {
    throw new ApiError(data.error === 'blocked' ? 423 : 401, data.error ?? 'error', data.message ?? 'Chyba', data);
  }
  return data as T;
}

type Route = [RegExp, (m: RegExpMatchArray, body: any, token: string | undefined) => Promise<any>];
const n = (s: string) => Number(s);

/** Překlad dřívějších adres API na funkce v Supabase – komponenty se tak nemusely měnit */
const routes: Route[] = [
  [/^\/api\/auth\/me$/, () => rpc('pco_me', { p_token: pcoToken.get() }).then((operator) => ({ operator }))],
  [/^\/api\/auth\/login$/, async (_m, b) => { const r = await rpc('pco_login', { p_password: b.password }); pcoToken.set(r.token); return { operator: r.operator }; }],
  [/^\/api\/auth\/setup$/, async (_m, b) => { const r = await rpc('pco_setup', { p_code: b.code, p_password: b.password }); pcoToken.set(r.token); return { operator: r.operator }; }],
  [/^\/api\/auth\/logout$/, async () => { await rpc('pco_logout', { p_token: pcoToken.get() }).catch(() => {}); pcoToken.clear(); return { ok: true }; }],
  [/^\/api\/dispatch\/state$/, async () => withStats(await rpc('dispatch_state', { p_token: pcoToken.get() }))],
  [/^\/api\/dispatch\/alarms\/(\d+)\/assign$/, (m, b) => rpc('dispatch_assign', { p_token: pcoToken.get(), p_alarm: n(m[1]), p_unit: b.unitId })],
  [/^\/api\/dispatch\/alarms\/(\d+)\/cancel$/, (m, b) => rpc('dispatch_cancel', { p_token: pcoToken.get(), p_alarm: n(m[1]), p_reason: b?.reason ?? null })],
  [/^\/api\/dispatch\/pin\/rotate$/, () => rpc('dispatch_rotate_pin', { p_token: pcoToken.get() })],
  [/^\/api\/dispatch\/units\/(\d+)\/credentials$/, (m, b) => rpc('dispatch_set_unit_credentials', { p_token: pcoToken.get(), p_unit: n(m[1]), p_email: b.email, p_password: b.password ?? null })],
  [/^\/api\/dispatch\/units\/(\d+)\/unblock$/, (m) => rpc('dispatch_unblock', { p_token: pcoToken.get(), p_unit: n(m[1]) })],
  [/^\/api\/dispatch\/units\/(\d+)\/revoke$/, (m) => rpc('dispatch_revoke', { p_token: pcoToken.get(), p_unit: n(m[1]) })],
  [/^\/api\/dispatch\/panics\/(\d+)\/ack$/, (m) => rpc('dispatch_panic_ack', { p_token: pcoToken.get(), p_panic: n(m[1]) })],
  [/^\/api\/dispatch\/panics\/(\d+)\/resolve$/, (m) => rpc('dispatch_panic_resolve', { p_token: pcoToken.get(), p_panic: n(m[1]) })],
  [/^\/api\/dispatch\/sim\/alarm$/, (_m, b) => rpc('dispatch_sim_alarm', { p_token: pcoToken.get(), p_index: b?.siteIndex ?? 0 })],
  [/^\/api\/admin\/sites$/, () => rpc('admin_sites', { p_token: pcoToken.get() })],
  [/^\/api\/dispatch\/state-refresh$/, async () => ({ ok: true })],
  [/^\/api\/dispatch\/raise$/, (_m, b) => rpc('dispatch_raise_alarm', { p_token: pcoToken.get(), p_number: b.number, p_zone: b.zone ?? null, p_type: b.type ?? null, p_note: b.note ?? null })],
  [/^\/api\/admin\/sites\/save$/, (_m, b) => rpc('admin_save_site', { p_token: pcoToken.get(), p_id: b.id ?? null, p_number: b.number, p_name: b.name, p_address: b.address ?? '', p_lat: b.lat ?? null, p_lng: b.lng ?? null, p_notes: b.notes ?? '' })],
  [/^\/api\/admin\/sites\/(\d+)\/delete$/, (m) => rpc('admin_delete_site', { p_token: pcoToken.get(), p_id: n(m[1]) })],
  [/^\/api\/admin\/sites\/(\d+)\/zones$/, (m, b) => rpc('admin_save_zone', { p_token: pcoToken.get(), p_site: n(m[1]), p_code: b.code, p_name: b.name ?? '', p_desc: b.desc ?? '' })],
  [/^\/api\/admin\/zones\/(\d+)\/delete$/, (m) => rpc('admin_delete_zone', { p_token: pcoToken.get(), p_zone: n(m[1]) })],
  [/^\/api\/admin\/checkpoints\/(\d+)\/delete$/, (m) => rpc('admin_delete_checkpoint', { p_token: pcoToken.get(), p_checkpoint: n(m[1]) })],
  [/^\/api\/admin\/sites\/(\d+)\/checkpoints$/, (m, b) => rpc('admin_add_checkpoint', { p_token: pcoToken.get(), p_site: n(m[1]), p_name: b.name, p_tag: b.tagUid })],
  // telefon výjezdu
  [/^\/api\/phone\/login$/, (_m, b) => rpc('unit_login', { p_email: b.email, p_password: b.password })],
  [/^\/api\/phone\/logout$/, (_m, _b, t) => rpc('unit_logout', { p_token: t })],
  [/^\/api\/phone\/state$/, (_m, _b, t) => rpc('phone_state', { p_token: t })],
  [/^\/api\/phone\/heartbeat$/, (_m, b, t) => rpc('phone_heartbeat', { p_token: t, p_battery: b.battery ?? null, p_lat: b.lat ?? null, p_lng: b.lng ?? null })],
  [/^\/api\/phone\/shift$/, (_m, b, t) => rpc('phone_shift', { p_token: t, p_pin: b.pin })],
  [/^\/api\/phone\/shift\/end$/, (_m, _b, t) => rpc('phone_shift_end', { p_token: t })],
  [/^\/api\/phone\/status$/, (_m, b, t) => rpc('phone_status', { p_token: t, p_status: b.status })],
  [/^\/api\/phone\/alarms\/(\d+)\/accept$/, (m, _b, t) => rpc('phone_accept', { p_token: t, p_alarm: n(m[1]) })],
  [/^\/api\/phone\/alarms\/(\d+)\/onsite$/, (m, _b, t) => rpc('phone_onsite', { p_token: t, p_alarm: n(m[1]) })],
  [/^\/api\/phone\/alarms\/(\d+)\/scan$/, (m, b, t) => rpc('phone_scan', { p_token: t, p_alarm: n(m[1]), p_tag: b.tagUid, p_lat: b.lat ?? null, p_lng: b.lng ?? null })],
  [/^\/api\/phone\/alarms\/(\d+)\/finish$/, (m, b, t) => rpc('phone_finish', { p_token: t, p_alarm: n(m[1]), p_reason: b?.reason ?? null })],
  [/^\/api\/phone\/panic$/, (_m, _b, t) => rpc('phone_panic', { p_token: t })],
  [/^\/api\/phone\/panic\/cancel$/, (_m, _b, t) => rpc('phone_panic_cancel', { p_token: t })]
];

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown; token?: string } = {}): Promise<T> {
  for (const [re, fn] of routes) {
    const m = path.match(re);
    if (m) return (await fn(m, opts.body ?? {}, opts.token)) ?? { ok: true };
  }
  throw new ApiError(404, 'not_found', `Neznámá akce ${path}`, null);
}
export const post = <T = any>(path: string, body: unknown = {}, token?: string) => api<T>(path, { body, token });

/** Živé obnovování: dotaz každé 2 s (a hned po návratu do okna) */
export function subscribe(onChange: () => void, _token?: string) {
  const t = window.setInterval(onChange, 2000);
  const vis = () => { if (document.visibilityState === 'visible') onChange(); };
  document.addEventListener('visibilitychange', vis);
  return () => { clearInterval(t); document.removeEventListener('visibilitychange', vis); };
}

const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((s, x) => s + x, 0) / xs.length) : null);
function withStats(st: any) {
  st.source = null; st.config.simEnabled = false; // poplachy zadává PCO ručně (zatím bez API JABLONET PRO)
  const day0 = new Date(); day0.setHours(0, 0, 0, 0);
  const ms = (a?: string | null, b?: string | null) => (a && b ? new Date(b).getTime() - new Date(a).getTime() : 0);
  const today = st.alarms.filter((a: any) => new Date(a.occurredAt) >= day0);
  const acc = today.filter((a: any) => a.acceptedAt), ons = acc.filter((a: any) => a.onsiteAt), done = today.filter((a: any) => a.state === 'done');
  const pat = done.filter((a: any) => a.checkpoints.length > 0);
  st.stats = {
    total: today.length,
    avgReactionMs: avg(acc.map((a: any) => ms(a.occurredAt, a.acceptedAt))),
    avgArrivalMs: avg(ons.map((a: any) => ms(a.acceptedAt, a.onsiteAt))),
    avgDurationMs: avg(done.map((a: any) => ms(a.occurredAt, a.endedAt))),
    patrolsComplete: pat.filter((a: any) => a.checkpoints.every((c: any) => c.scannedAt)).length,
    patrolsTotal: pat.length,
    perUnit: st.units.map((u: any) => {
      const m = acc.filter((a: any) => a.unitId === u.id);
      return { unitId: u.id, code: u.code, count: m.length, avgReactionMs: avg(m.map((a: any) => ms(a.occurredAt, a.acceptedAt))),
        avgArrivalMs: avg(m.filter((a: any) => a.onsiteAt).map((a: any) => ms(a.acceptedAt, a.onsiteAt))) };
    })
  };
  return st;
}
