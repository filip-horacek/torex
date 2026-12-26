import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError, post, subscribe } from '../api';
import { useNow } from '../hooks';
import { dateCz, hm, hms, mmss, since, unitName } from '../fmt';
import type { Alarm } from '../types';

/**
 * Testovací telefon v prohlížeči. Mluví se serverem stejně jako budoucí Android aplikace
 * (stejné API), takže na něm jde vyzkoušet celý postup ještě před fází 2.
 */
type RingAlarm = Alarm & { alsoRingingCodes: number[]; assignedToMe: boolean };
interface PState {
  unit: { id: number; code: number; status: 'free' | 'busy' | 'off' }; onShift: boolean; blocked: boolean;
  screen: 'pin' | 'blocked' | 'home' | 'alarm' | 'enroute' | 'patrol';
  ringing: RingAlarm | null; current: Alarm | null; notice: { text: string } | null; history: Alarm[];
  panic: { id: number; startedAt: string; ackedAt: string | null } | null;
}
export const PHONE_TOKEN_KEY = 'torex_phone_token';
const BASES: Record<number, [number, number]> = { 1: [50.0405, 15.7605], 2: [50.0525, 15.805], 3: [50.031, 15.79] };

export function PhoneApp({ token, onOut }: { token: string; onOut: () => void }) {
  const [st, setSt] = useState<PState | null>(null);
  const [err, setErr] = useState('');
  const [pos, setPos] = useState<[number, number] | null>(null);
  const [battery, setBattery] = useState(80);
  const [sound, setSound] = useState(false);
  const [ask, setAsk] = useState(0);
  const now = useNow();
  const drive = useRef<number | undefined>(undefined);

  const forget = onOut;
  const load = useCallback(async () => {
    if (!token) return;
    try { setSt(await api<PState>('/api/phone/state', { token })); } catch (e) { if ((e as ApiError).status === 401) forget(); }
  }, [token]);
  const act = async (path: string, body: unknown = {}) => {
    setErr('');
    try { const r = await post(path, body, token!); await load(); return r; } catch (e) { setErr((e as ApiError).message); await load(); }
  };
  useEffect(() => { if (!token) return; void load(); return subscribe(() => void load(), token); }, [token, load]);
  useEffect(() => { if (st && !pos) setPos(BASES[st.unit.code] ?? [50.04, 15.78]); }, [st, pos]);
  // heartbeat každých 15 s (baterie + GPS)
  const hb = useCallback(() => { if (token) void post('/api/phone/heartbeat', { battery, lat: pos?.[0], lng: pos?.[1] }, token).catch(() => {}); }, [token, battery, pos]);
  useEffect(() => { hb(); const t = setInterval(hb, 15000); return () => clearInterval(t); }, [hb]);

  // siréna: zní, dokud poplach někdo nepřijme
  const ac = useRef<AudioContext | null>(null);
  useEffect(() => {
    if (!sound || st?.screen !== 'alarm') return;
    const beep = () => { const c = ac.current; if (!c) return; const o = c.createOscillator(), g = c.createGain(), t = c.currentTime;
      o.type = 'square'; o.frequency.setValueAtTime(880, t); o.frequency.linearRampToValueAtTime(1320, t + 0.35); o.frequency.linearRampToValueAtTime(880, t + 0.7);
      g.gain.setValueAtTime(0.06, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.75); o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + 0.76); };
    beep(); const i = setInterval(beep, 1100); return () => clearInterval(i);
  }, [sound, st?.screen]);

  /** Simulace jízdy: poloha se během 30 s přesune k objektu (jako GPS ve voze) */
  const driveTo = (lat: number, lng: number) => {
    if (!pos) return; clearInterval(drive.current);
    const from = pos, t0 = Date.now();
    drive.current = window.setInterval(() => {
      const p = Math.min(1, (Date.now() - t0) / 30000);
      const np: [number, number] = [from[0] + (lat - from[0]) * p, from[1] + (lng - from[1]) * p];
      setPos(np);
      void post('/api/phone/heartbeat', { battery, lat: np[0], lng: np[1] }, token!).catch(() => {});
      if (p >= 1) clearInterval(drive.current);
    }, 3000);
  };

  if (!st) return <Page><div className="body" style={{ justifyContent: 'center', textAlign: 'center' }}>Připojuji…</div></Page>;

  const cur = st.current;
  return (
    <Page tools={<DevTools st={st} token={token} battery={battery} setBattery={setBattery} pos={pos} sound={sound}
      onSound={() => { try { ac.current = ac.current ?? new AudioContext(); void ac.current.resume(); setSound(true); } catch { /* */ } }}
      onDrive={cur?.site.lat != null ? () => driveTo(cur.site.lat!, cur.site.lng!) : undefined}
      onScan={(uid) => act(`/api/phone/alarms/${cur!.id}/scan`, { tagUid: uid, lat: pos?.[0], lng: pos?.[1] })}
      onForget={async () => { try { await post('/api/phone/logout', {}, token); forget(); } catch (e) { setErr((e as ApiError).message); } }} />}>
      {st.onShift && !st.blocked && <Strip battery={battery} onPanic={() => setAsk(Date.now())} />}
      {err && <div className="note bad" style={{ margin: '8px 14px 0' }}>{err}</div>}
      <Screen st={st} now={now} act={act} pos={pos} />
      <PanicLayer st={st} now={now} act={act} ask={ask} setAsk={setAsk} />
    </Page>
  );
}

function Page({ children, tools }: { children: React.ReactNode; tools?: React.ReactNode }) {
  return <div className="phonepage"><div style={{ width: '100%', maxWidth: 400 }}><div className="dev"><div className="scr">{children}</div></div>{tools}</div></div>;
}
function Strip({ battery, onPanic }: { battery: number; onPanic: () => void }) {
  return <div className="strip"><span style={battery < 20 ? { color: '#fca5a5', fontWeight: 700 } : undefined}>Baterie {battery} %</span><button type="button" onClick={onPanic}>TÍSEŇ</button></div>;
}

function Screen({ st, now, act, pos }: { st: PState; now: number; act: (p: string, b?: unknown) => Promise<any>; pos: [number, number] | null }) {
  const [entry, setEntry] = useState('');
  const [why, setWhy] = useState(false);
  const name = unitName(st.unit.code);
  if (st.screen === 'blocked') return <div className="body" style={{ justifyContent: 'center', textAlign: 'center', gap: 12 }}><h1 style={{ fontSize: 32, color: '#fca5a5' }}>Telefon zablokován</h1><div style={{ color: '#cbd5e1' }}>5× zadán špatný PIN. Odblokovat ho může jen operátorka v dispečinku.</div></div>;
  if (st.screen === 'pin') {
    const press = async (k: string) => {
      if (k === 'del') return setEntry(entry.slice(0, -1));
      const e = (entry + k).slice(0, 4); setEntry(e);
      if (e.length === 4) { await act('/api/phone/shift', { pin: e }); setEntry(''); }
    };
    return <div className="body" style={{ paddingTop: 24, gap: 16 }}>
      <div style={{ textAlign: 'center' }}><div className="unit big">{name}</div><div style={{ color: '#cbd5e1', marginTop: 6 }}>Začátek směny – zadejte PIN od operátorky</div></div>
      <div className="pdots">{[0, 1, 2, 3].map((i) => <i key={i} className={i < entry.length ? 'on' : ''} />)}</div>
      <div style={{ flex: 1 }} />
      <div className="keys">{['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'].map((k, i) => k === '' ? <span key={i} /> :
        <button key={i} type="button" onClick={() => press(k)} aria-label={k === 'del' ? 'Smazat' : k} style={k === 'del' ? { fontSize: 16 } : undefined}>{k === 'del' ? 'Smazat' : k}</button>)}</div>
    </div>;
  }
  if (st.screen === 'alarm' && st.ringing) {
    const r = st.ringing;
    return <>
      <div className="alarm">
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 700 }}><span>{name} · SIRÉNA ZNÍ DO PŘIJETÍ</span><span className="pill" style={{ background: '#0005', color: '#fff' }}>před {mmss(since(r.occurredAt, now))}</span></div>
        <div className="big" style={{ fontSize: 44 }}>POPLACH</div>
        <div style={{ fontSize: 20, fontWeight: 700 }}>{r.type}</div>
        <div style={{ fontSize: 14 }}>{dateCz(r.occurredAt)} · {hms(r.occurredAt)}</div>
      </div>
      <div className="body" style={{ paddingTop: 14 }}>
        {r.assignedToMe && <div className="note" style={{ background: '#3a2a0b', color: '#fcd34d' }}>Přidělila operátorka – prosím potvrďte</div>}
        <div><div className="k">OBJEKT {r.site.number}</div><div style={{ fontSize: 21, fontWeight: 700 }}>{r.site.name}</div></div>
        <div><div className="k">ADRESA</div><div style={{ fontSize: 17, fontWeight: 600 }}>{r.site.address}</div></div>
        {(r.zone.code || r.zone.name) && <div className="pcard"><div className="k">ZÓNA {r.zone.code}</div><div style={{ fontWeight: 700 }}>{r.zone.name}</div><div style={{ fontSize: 14, color: '#cbd5e1' }}>{r.zone.desc}</div></div>}
        {r.note && <div className="note" style={{ background: '#3a2a0b', color: '#fcd34d' }}>Poznámka PCO: {r.note}</div>}
        <a href={r.mapsUrl} target="_blank" rel="noopener" style={{ color: '#93c5fd', fontWeight: 600, fontSize: 14 }}>Poloha v Google Maps{r.site.lat != null ? ` · ${r.site.lat}, ${r.site.lng}` : ''}</a>
        <div style={{ fontSize: 13, color: '#94a3b8' }}>{r.alsoRingingCodes.length ? `Zvoní také: ${r.alsoRingingCodes.map(unitName).join(', ')}. Převezme ten, kdo potvrdí první.` : 'Poplach zvoní jen u vás.'}</div>
      </div>
      <div className="acts"><button className="btn b-ok" onClick={() => act(`/api/phone/alarms/${r.id}/accept`)}>PŘIJÍMÁM POPLACH</button><a className="btn b-nav" href={r.navUrl} target="_blank" rel="noopener">NAVIGOVAT</a></div>
    </>;
  }
  const cur = st.current;
  if (st.screen === 'enroute' && cur) return <>
    <div style={{ background: '#15803d', padding: 18, display: 'flex', flexDirection: 'column', gap: 4 }}><div style={{ fontSize: 12, fontWeight: 700 }}>{name} · NA CESTĚ</div><div className="big" style={{ fontSize: 32 }}>PŘIJATO {hms(cur.acceptedAt)}</div><div style={{ fontSize: 14 }}>Dispečink vidí, že poplach řešíte vy.</div></div>
    <div className="body" style={{ paddingTop: 14 }}>
      <div><div style={{ fontSize: 20, fontWeight: 700 }}>{cur.site.name}</div><div style={{ color: '#cbd5e1' }}>{cur.site.address}</div><div style={{ fontSize: 14, color: '#cbd5e1' }}>{cur.type}{cur.zone.code ? ` · Zóna ${cur.zone.code} – ${cur.zone.name}` : ''}</div></div>
      {cur.note && <div className="note" style={{ background: '#3a2a0b', color: '#fcd34d' }}>Poznámka PCO: {cur.note}</div>}
      {cur.site.notes && <div className="pcard" style={{ fontSize: 14 }}><div className="k">K OBJEKTU</div>{cur.site.notes}</div>}
      <a className="btn b-nav" style={{ minHeight: 80, flexDirection: 'column', gap: 0 }} href={cur.navUrl} target="_blank" rel="noopener">NAVIGOVAT<span style={{ font: '500 12px Inter,sans-serif' }}>Google Maps · v autě přes Android Auto</span></a>
      <div className="pcard" style={{ display: 'grid', gridTemplateColumns: '1fr auto', rowGap: 6, fontSize: 14 }}>
        <span>Vznik poplachu</span><b>{hms(cur.occurredAt)}</b><span>Přijato</span><b style={{ color: '#86efac' }}>{hms(cur.acceptedAt)}</b>
        <span>Na cestě</span><b>{mmss(since(cur.acceptedAt, now))}</b>{cur.arrivedAt && <><span>U objektu (GPS)</span><b>{hms(cur.arrivedAt)}</b></>}<span>Na místě čeká</span><b>{cur.checkpoints.length} NFC čipů</b>
      </div>
    </div>
    <div className="acts"><button className="btn b-am" onClick={() => act(`/api/phone/alarms/${cur.id}/onsite`)}>JSEM NA MÍSTĚ</button></div>
  </>;
  if (st.screen === 'patrol' && cur) {
    const done = cur.checkpoints.filter((c) => c.scannedAt).length, tot = cur.checkpoints.length, all = done === tot;
    return <>
      <div style={{ background: '#0f5132', padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ fontSize: 12, fontWeight: 700 }}>{name} · NA MÍSTĚ OD {hm(cur.onsiteAt)}</div>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}><div className="big" style={{ fontSize: 30 }}>OBCHŮZKA</div><div className="big" style={{ fontSize: 30 }}>{done} / {tot}</div></div>
        <div style={{ height: 10, borderRadius: 5, background: '#0006', overflow: 'hidden' }}><div style={{ height: '100%', width: `${tot ? (done / tot) * 100 : 100}%`, background: '#86efac' }} /></div>
        <div style={{ fontSize: 13 }}>{cur.site.name} · {cur.site.address}</div>
      </div>
      <div className="body" style={{ paddingTop: 14 }}>
        {all ? <div className="note" style={{ background: '#0f2a1b', color: '#86efac' }}>{tot ? 'Obchůzka kompletní. Můžete ukončit zásah.' : 'Objekt nemá NFC body – můžete ukončit zásah.'}</div>
          : <div className="pcard" style={{ borderStyle: 'dashed', borderColor: '#3b82f6' }}><b>Přiložte telefon k čipu</b><div style={{ fontSize: 13, color: '#94a3b8' }}>Pořadí nerozhoduje. (V testovacím telefonu použijte tlačítka pod telefonem.)</div></div>}
        {cur.checkpoints.map((c, i) => <div key={c.id} className="pcard" style={{ display: 'flex', gap: 10, alignItems: 'center', borderColor: c.scannedAt ? '#166534' : undefined }}>
          <span style={{ width: 26, height: 26, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 13, background: c.scannedAt ? '#15803d' : '#263040', flex: 'none' }}>{c.scannedAt ? '✓' : i + 1}</span>
          <div><div style={{ fontWeight: 600 }}>{c.name}</div><div style={{ fontSize: 12, color: c.scannedAt ? '#86efac' : '#94a3b8' }}>{c.scannedAt ? `Načteno ${hms(c.scannedAt)}` : 'Čeká na načtení'}</div></div></div>)}
      </div>
      <div className="acts">
        {all ? <button className="btn b-ok" style={{ minHeight: 64, fontSize: 20 }} onClick={() => act(`/api/phone/alarms/${cur.id}/finish`, {})}>UKONČIT ZÁSAH</button>
          : why ? <>
            <div style={{ fontSize: 13, color: '#cbd5e1', textAlign: 'center' }}>Proč nelze obchůzku dokončit?</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>{['Objekt nepřístupný', 'Pokyn dispečinku', 'Zjištěn pachatel', 'Majitel na místě'].map((r) =>
              <button key={r} className="btn b-gr" style={{ minHeight: 48, fontSize: 13, fontFamily: 'Inter,sans-serif' }} onClick={async () => { await act(`/api/phone/alarms/${cur.id}/finish`, { reason: r }); setWhy(false); }}>{r}</button>)}</div>
            <button className="btn b-ol" onClick={() => setWhy(false)}>Zpět k obchůzce</button></>
          : <><button className="btn b-gr" disabled>UKONČIT – zbývá {tot - done} {tot - done === 1 ? 'čip' : tot - done < 5 ? 'čipy' : 'čipů'}</button><button className="btn b-ol" onClick={() => setWhy(true)}>Nelze dokončit obchůzku</button></>}
      </div>
    </>;
  }
  // domů
  const S: [('free' | 'busy' | 'off'), string, string][] = [['free', 'VOLNÝ', '#15803d'], ['busy', 'OBSAZENÝ', '#b45309'], ['off', 'MIMO SLUŽBU', '#475569']];
  return <>
    <div className="ph"><div style={{ display: 'flex', justifyContent: 'space-between' }}><span className="lbl">TOREX SECURITY</span><span className="pill ok"><span className="dot" />Připojeno</span></div><div className="unit big">{name}</div>
      <div style={{ fontSize: 13, color: '#94a3b8' }}>{pos ? `GPS ${pos[0].toFixed(4)}, ${pos[1].toFixed(4)}` : 'GPS čeká'}</div></div>
    <div className="body">
      {st.notice && <div className="note" style={{ background: '#1e293b' }}>{st.notice.text}</div>}
      <div><div className="k" style={{ marginBottom: 6 }}>STAV JEDNOTKY</div><div className="seg">{S.map(([k, l, c]) =>
        <button key={k} aria-pressed={st.unit.status === k} style={st.unit.status === k ? { background: c, borderColor: c, color: '#fff' } : undefined} onClick={() => act('/api/phone/status', { status: k })}>{l}</button>)}</div></div>
      <div className="pcard" style={{ textAlign: 'center', color: '#cbd5e1', fontSize: 14 }}>{st.unit.status === 'free' ? 'Připraven. Nový poplach se zobrazí sám.' : st.unit.status === 'busy' ? 'Obsazeno – zvoní jen poplachy přidělené dispečinkem.' : 'Mimo službu – poplachy nezvoní.'}</div>
      <div style={{ fontWeight: 700 }}>Historie poplachů</div>
      {st.history.length ? st.history.map((a) => <div key={a.id} className="pcard" style={{ display: 'flex', gap: 12 }}><b style={{ width: 44, flex: 'none' }}>{hm(a.occurredAt)}</b><div>
        <div style={{ fontWeight: 600 }}>{a.site.name}</div><div style={{ fontSize: 13, color: '#cbd5e1' }}>{a.type} · zóna {a.zone.code}</div>
        <div style={{ fontSize: 13, fontWeight: 600, color: a.unitId === st.unit.id ? '#86efac' : a.state === 'cancelled' ? '#fcd34d' : '#94a3b8' }}>
          {a.state === 'cancelled' ? 'Zrušeno dispečinkem' : a.unitId === st.unit.id ? (a.state === 'done' ? `Váš zásah · ukončeno ${hm(a.endedAt)}` : 'Váš zásah') : a.unitCode ? `Převzal ${unitName(a.unitCode)}` : ''}</div></div></div>)
        : <div style={{ color: '#94a3b8', fontSize: 14 }}>Zatím žádné poplachy.</div>}
      <button className="btn b-ol" style={{ minHeight: 46, fontSize: 14, fontFamily: 'Inter,sans-serif' }} onClick={() => act('/api/phone/shift/end')}>Ukončit směnu</button>
      <button className="btn b-ol" style={{ minHeight: 46, fontSize: 14, fontFamily: 'Inter,sans-serif' }} onClick={() => { if (confirm('Odhlásit telefon výjezdu?')) void act('/api/phone/logout'); }}>Odhlásit telefon</button>
    </div>
  </>;
}

function PanicLayer({ st, now, act, ask, setAsk: setAskLocal }: { st: PState; now: number; act: (p: string, b?: unknown) => Promise<any>; ask: number; setAsk: (n: number) => void }) {
  const [undo, setUndo] = useState(false);
  useEffect(() => { if (!ask) return; const t = setTimeout(() => setAskLocal(0), 10000); return () => clearTimeout(t); }, [ask]);
  if (st.panic) return <div className="ov" style={{ background: '#c81e17' }}>
    <div className="big" style={{ fontSize: 40 }}>TÍSEŇ VYHLÁŠENA</div>
    <div>{st.panic.ackedAt ? <b>Operátorka tíseň převzala a řeší ji.</b> : 'Dispečink vidí vaši polohu a byl upozorněn.'}</div>
    <div>Od {hms(st.panic.startedAt)} · {mmss(since(st.panic.startedAt, now))}</div><div style={{ flex: 1 }} />
    {undo ? <><b style={{ textAlign: 'center' }}>Opravdu zrušit tíseň?</b><button className="btn" style={{ background: '#fff', color: '#7f1d1d' }} onClick={async () => { await act('/api/phone/panic/cancel'); setUndo(false); }}>ANO, BYL TO OMYL</button><button className="btn b-ol" style={{ borderColor: '#fff' }} onClick={() => setUndo(false)}>Ne, tíseň trvá</button></>
      : <button className="btn b-ol" style={{ borderColor: '#fff' }} onClick={() => setUndo(true)}>Zrušit tíseň (omyl)</button>}
  </div>;
  if (ask) return <div className="ov" style={{ background: '#0b0f14' }}>
    <div className="big" style={{ fontSize: 34, color: '#fca5a5' }}>Vyhlásit tíseň?</div>
    <div style={{ color: '#e2e8f0' }}>Operátorka okamžitě uvidí vaši polohu a začne jednat – může volat policii.</div>
    <div style={{ fontSize: 14, color: '#94a3b8' }}>Bez potvrzení se okno samo zavře za {Math.max(0, Math.ceil((ask + 10000 - now) / 1000))} s.</div><div style={{ flex: 1 }} />
    <button className="btn b-red" style={{ minHeight: 76, fontSize: 22 }} onClick={async () => { await act('/api/phone/panic'); setAskLocal(0); }}>ANO, VYHLÁSIT TÍSEŇ</button>
    <button className="btn b-gr" onClick={() => setAskLocal(0)}>Zrušit</button>
  </div>;
  return null;
}

function DevTools({ st, token, battery, setBattery, pos, sound, onSound, onDrive, onScan, onForget }: {
  st: PState; token: string; battery: number; setBattery: (n: number) => void; pos: [number, number] | null; sound: boolean;
  onSound: () => void; onDrive?: () => void; onScan: (uid: string) => void; onForget: () => void }) {
  const [tags, setTags] = useState<{ name: string; tagUid: string }[]>([]);
  const [uid, setUid] = useState('');
  const siteId = st.current?.site.id;
  useEffect(() => {
    if (!siteId) return setTags([]);
    // seznam UID čipů je jen pro testování – bere se z dispečinku, pokud jste v tomto prohlížeči přihlášení jako operátorka
    api<any[]>('/api/admin/sites').then((s) => setTags(s.find((x) => x.id === siteId)?.checkpoints ?? [])).catch(() => setTags([]));
  }, [siteId]);
  return <div className="devtools">
    <b style={{ color: '#e2e8f0' }}>Ovládání (simulace v prohlížeči)</b>
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      {!sound && <button onClick={onSound}>Zapnout zvuk sirény</button>}
      {onDrive && st.screen === 'enroute' && <button onClick={onDrive}>Simulovat jízdu k objektu (30 s)</button>}
      <button onClick={() => setBattery(battery > 20 ? 15 : 80)}>Baterie {battery > 20 ? 'na 15 %' : 'na 80 %'}</button>
      <button onClick={() => { if (confirm('Odhlásit tento telefon? Přihlásit se půjde znovu e-mailem a heslem výjezdu.')) onForget(); }}>Odhlásit telefon</button>
    </div>
    {st.screen === 'patrol' && <>
      <span>Přiložit NFC čip (simulace):</span>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{tags.map((t) => <button key={t.tagUid} onClick={() => onScan(t.tagUid)}>{t.name}</button>)}</div>
      <form style={{ display: 'flex', gap: 6 }} onSubmit={(e) => { e.preventDefault(); if (uid) { onScan(uid); setUid(''); } }}>
        <input aria-label="UID čipu" placeholder="nebo UID čipu ručně" value={uid} onChange={(e) => setUid(e.target.value)} style={{ flex: 1, height: 36, borderRadius: 9, border: '1px solid #334155', background: '#111827', color: '#fff', padding: '0 8px' }} />
        <button>Načíst</button></form>
    </>}
    <span>Poloha: {pos ? `${pos[0].toFixed(5)}, ${pos[1].toFixed(5)}` : '—'} · heartbeat každých 15 s · token …{token.slice(-6)}</span>
  </div>;
}
