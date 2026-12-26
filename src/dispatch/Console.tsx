import { useEffect, useState } from 'react';
import { api } from '../api';
import { useNow } from '../hooks';
import { hm, hms, km, mmss, since, unitName } from '../fmt';
import type { Alarm, DispatchState, Operator, Unit } from '../types';
import { MapView } from './MapView';
import { Objects, RaiseAlarm } from './Objects';

type Run = (path: string, body?: unknown) => Promise<any>;
const SIM = ['Autoservis Novák – vloupání', 'Rodinný dům Hrubých – rozbití skla', 'Lékárna U Zámku – tíseň', 'Bytový dům Lipová 8 – požár', 'Sklad Kovo-Profi – sabotáž', 'MŠ Duhová – vstupní dveře'];

export function Console({ st, op, run, err, clearErr, onLogout }: { st: DispatchState; op: Operator; run: Run; err: string; clearErr: () => void; onLogout: () => void }) {
  const now = useNow();
  const [tab, setTab] = useState<'live' | 'sites'>('live');
  const [simIdx, setSimIdx] = useState(0);
  const alarmById = (id: number | null) => st.alarms.find((a) => a.id === id);
  return (
    <>
      <header className="top">
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 14, flexWrap: 'wrap' }}>
          <h1>TOREX dispečink</h1>
          {st.source && <span className={`pill ${st.source.connected ? 'ok' : 'bad'}`} title={st.source.error ?? ''}><span className="dot" />{st.source.connected ? 'Zdroj poplachů připojen' : 'Zdroj poplachů: ' + (st.source.error ?? 'bez spojení')}</span>}
        </div>
        <div className="r">
          {st.config.simEnabled && <>
            <label htmlFor="sim" style={{ position: 'absolute', left: -9999 }}>Simulovaný objekt</label>
            <select id="sim" value={simIdx} onChange={(e) => setSimIdx(+e.target.value)}>{SIM.map((s, i) => <option key={i} value={i}>{s}</option>)}</select>
            <button className="cb go" onClick={() => run('/api/dispatch/sim/alarm', { siteIndex: simIdx })}>Simulovat poplach</button>
          </>}
          <span style={{ color: '#a3adb7', fontSize: 14 }}>{op.name}</span>
          <button className="cb" onClick={onLogout}>Odhlásit</button>
        </div>
      </header>

      {st.panics.map((p) => {
        const u = st.units.find((x) => x.id === p.unitId); const a = alarmById(u?.currentAlarmId ?? null);
        return (
          <div key={p.id} className={`panic ${p.ackedAt ? 'ack' : ''}`}>
            <div>
              <div className="big" style={{ fontSize: 28 }}>TÍSEŇ – {unitName(p.unitCode)}</div>
              <div>Od {hms(p.startedAt)} · trvá <b>{mmss(since(p.startedAt, now))}</b>{a ? ` · u objektu ${a.site.name}, ${a.site.address}` : ''}{p.lat != null ? ` · ${p.lat.toFixed(5)}, ${p.lng!.toFixed(5)}` : ' · poloha neznámá'}{p.ackedBy ? ` · převzal(a) ${p.ackedBy}` : ''}</div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              {!p.ackedAt && <button className="w" onClick={() => run(`/api/dispatch/panics/${p.id}/ack`)}>Převzít tíseň</button>}
              <button onClick={() => run(`/api/dispatch/panics/${p.id}/resolve`)}>Vyřešeno</button>
            </div>
          </div>
        );
      })}
      {err && <div className="err" style={{ borderRadius: 0, display: 'flex', justifyContent: 'space-between' }}>{err}<button className="mini" onClick={clearErr}>Zavřít</button></div>}

      <div className="layout">
        <aside className="side">
          <p className="h3">Výjezdové jednotky</p>
          {st.units.map((u) => <UnitCard key={u.id} u={u} a={alarmById(u.currentAlarmId)} now={now} run={run} />)}
          <p className="h3">Přihlášení výjezdů</p>
          {st.config.shiftPinRequired && <PinCard st={st} now={now} run={run} />}
          <UnitLogins units={st.units} run={run} />
        </aside>
        <main className="main">
          <div className="tabs">
            <button className="mini" aria-pressed={tab === 'live'} onClick={() => setTab('live')}>Přehled</button>
            <button className="mini" aria-pressed={tab === 'sites'} onClick={() => setTab('sites')}>Objekty, zóny a NFC čipy</button>
          </div>
          {tab === 'live' ? <Overview st={st} now={now} run={run} /> : <Objects />}
        </main>
      </div>
    </>
  );
}

function UnitCard({ u, a, now, run }: { u: Unit; a?: Alarm; now: number; run: Run }) {
  const d = u.device;
  const chip: [string, string] = !d ? ['NEPŘIHLÁŠEN', '#475569'] : d.blocked ? ['ZABLOKOVÁN', '#7f1d1d'] : !d.onShift ? ['MIMO SMĚNU', '#475569']
    : a ? ['NA ZÁSAHU', '#b45309'] : u.status === 'free' ? ['VOLNÝ', '#15803d'] : u.status === 'busy' ? ['OBSAZENÝ', '#b45309'] : ['MIMO SLUŽBU', '#475569'];
  const off = d && !d.online;
  return (
    <div className="card">
      <div className="row"><span className="nm">{unitName(u.code)}</span><span className="chip" style={{ background: chip[1] }}>{chip[0]}</span></div>
      {d && <small className={off ? 'warn' : ''}>{off ? `Bez spojení ${mmss(since(d.lastSeenAt, now))} – nedostává poplachy` : `Online · naposledy ${hms(d.lastSeenAt)}`}</small>}
      {d?.battery != null && <small className={d.battery < 20 ? 'warn' : ''}>Baterie {d.battery} %{d.battery < 20 ? ' – nízká, nabít' : ''}</small>}
      {a && <small><b style={{ color: 'var(--ink)' }}>{a.site.name}</b> · {a.onsiteAt ? `na místě · obchůzka ${a.checkpoints.filter((c) => c.scannedAt).length}/${a.checkpoints.length}` : 'na cestě'}</small>}
      {d?.blocked && <button className="mini" onClick={() => run(`/api/dispatch/units/${u.id}/unblock`)}>Odblokovat telefon</button>}
    </div>
  );
}

function PinCard({ st, now, run }: { st: DispatchState; now: number; run: Run }) {
  const left = Math.max(0, new Date(st.pin.validUntil).getTime() - now);
  return (
    <div className="card">
      <small>PIN směny</small>
      <div className="pin">{st.pin.pin}</div>
      <small>Mění se sám v {st.config.pinHours.map((h) => `${h}:00`).join(' a ')}. Platí do <b>{hm(st.pin.validUntil)}</b> (za {Math.floor(left / 3600000)} h {Math.floor((left % 3600000) / 60000)} min).</small>
      <small>Kdo je přihlášený, zůstává přihlášený do konce směny.</small>
      <button className="mini" onClick={() => { if (window.confirm('Opravdu změnit PIN hned? Nový PIN budete muset sdělit všem, kdo se teprve přihlašují.')) void run('/api/dispatch/pin/rotate'); }}>Změnit PIN hned (při úniku)</button>
    </div>
  );
}

function UnitLogins({ units, run }: { units: Unit[]; run: Run }) {
  const [edit, setEdit] = useState<number | null>(null);
  const [email, setEmail] = useState(''), [pw, setPw] = useState('');
  return (
    <div className="card">
      <small>Každý výjezd se přihlašuje svým e-mailem a heslem. Nové heslo odhlásí jeho telefon.</small>
      {units.map((u) => (
        <div key={u.id} style={{ borderTop: '1px solid var(--line)', paddingTop: 8, marginTop: 4, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div className="row"><b>{unitName(u.code)}</b><span className="sm" style={{ overflowWrap: 'anywhere', textAlign: 'right' }}>{u.email ?? 'nenastaveno'}</span></div>
          {edit === u.id ? (
            <form style={{ display: 'flex', flexDirection: 'column', gap: 6 }} onSubmit={async (e) => {
              e.preventDefault();
              await run(`/api/dispatch/units/${u.id}/credentials`, { email, password: pw || undefined }).then(() => { setEdit(null); setPw(''); }).catch(() => {});
            }}>
              <label className="sm" htmlFor={`em${u.id}`}>E-mail</label>
              <input id={`em${u.id}`} type="email" value={email} onChange={(e) => setEmail(e.target.value)} style={{ height: 38, borderRadius: 8, border: '1px solid var(--line)', padding: '0 8px', fontSize: 15 }} />
              <label className="sm" htmlFor={`pw${u.id}`}>{u.email ? 'Nové heslo (prázdné = beze změny)' : 'Heslo (aspoň 8 znaků)'}</label>
              <input id={`pw${u.id}`} type="text" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} style={{ height: 38, borderRadius: 8, border: '1px solid var(--line)', padding: '0 8px', fontSize: 15 }} />
              <div className="tabs"><button className="mini" disabled={!email || (!u.email && pw.length < 8)}>Uložit</button><button type="button" className="mini" onClick={() => setEdit(null)}>Zrušit</button></div>
            </form>
          ) : (
            <div className="tabs">
              <button className="mini" onClick={() => { setEdit(u.id); setEmail(u.email ?? `vyjezd${u.code}@`); setPw(''); }}>{u.email ? 'Změnit' : 'Nastavit přihlášení'}</button>
              {u.device && <button className="mini" disabled={!!u.currentAlarmId} onClick={() => { if (confirm(`Odhlásit telefon ${unitName(u.code)}?`)) void run(`/api/dispatch/units/${u.id}/revoke`); }}>Odhlásit telefon</button>}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function Overview({ st, now, run }: { st: DispatchState; now: number; run: Run }) {
  const active = st.units.filter((u) => u.currentAlarmId);
  const ringingCodes = (a: Alarm) => st.units.filter((u) => u.ringingAlarmId === a.id).map((u) => u.code);
  return (
    <>
      <RaiseAlarm onDone={() => void run('/api/dispatch/state-refresh').catch(() => {})} />
      <p className="h3">Probíhající zásahy</p>
      <div className="live">
        {active.length ? active.map((u) => {
          const a = st.alarms.find((x) => x.id === u.currentAlarmId)!; if (!a) return null;
          const done = a.checkpoints.filter((c) => c.scannedAt).length;
          const pos = u.device?.lat != null && a.site.lat != null ? km({ lat: u.device.lat, lng: u.device.lng! }, { lat: a.site.lat, lng: a.site.lng! }) : null;
          const phase = a.onsiteAt ? ['NA MÍSTĚ', '#0f5132', `Na místě od ${hm(a.onsiteAt)} · obchůzka ${done}/${a.checkpoints.length}`] : a.arrivedAt ? ['U OBJEKTU', '#b45309', 'U objektu podle GPS – čeká na „Jsem na místě“'] : ['NA CESTĚ', '#b45309', 'Na cestě'];
          return (
            <div className="card" key={u.id}>
              <div className="row"><span className="nm" style={{ fontSize: 18 }}>{unitName(u.code)}</span><span className="chip" style={{ background: phase[1] }}>{phase[0]}</span></div>
              <b>{a.site.name}</b><small>{phase[2]}</small>
              <div className="tt"><span>Zásah trvá (od poplachu)</span><b>{mmss(since(a.occurredAt, now))}</b><span>Od přijetí</span><b>{mmss(since(a.acceptedAt, now))}</b>
                {!a.onsiteAt && pos != null && <><span>Vzdálenost (GPS)</span><b>{pos.toFixed(1).replace('.', ',')} km</b></>}</div>
            </div>
          );
        }) : <small>Žádný probíhající zásah.</small>}
      </div>

      <p className="h3">Mapa – poloha vozidel</p>
      <MapView units={st.units} alarms={st.alarms} panics={st.panics} />

      <p className="h3">Poplachy dnes</p>
      <div className="scroll"><table>
        <thead><tr><th style={{ width: '10%' }}>Vznik</th><th style={{ width: '26%' }}>Objekt</th><th style={{ width: '20%' }}>Zóna</th><th style={{ width: '14%' }}>Typ</th><th style={{ width: '30%' }}>Stav</th></tr></thead>
        <tbody>
          {st.alarms.length === 0 && <tr><td colSpan={5} className="sm">Dnes zatím žádné poplachy.</td></tr>}
          {st.alarms.map((a) => (
            <tr key={a.id} className={a.state === 'waiting' ? 'wait' : ''}>
              <td><b>{hms(a.occurredAt)}</b>{a.source === 'sim' && <div className="sm">simulace</div>}</td>
              <td><b>{a.site.number} · {a.site.name}</b><div className="sm">{a.site.address}</div>{a.note && <div className="sm" style={{ color: 'var(--ink)' }}>Pozn.: {a.note}</div>}</td>
              <td>{a.zone.code} – {a.zone.name}<div className="sm">{a.zone.desc}</div></td>
              <td>{a.type}</td>
              <td><AlarmState a={a} st={st} now={now} run={run} ringing={ringingCodes(a)} /></td>
            </tr>
          ))}
        </tbody>
      </table></div>

      <p className="h3">Statistiky – dnes</p>
      <Stats st={st} />

      <p className="h3">Záznam událostí</p>
      <ul className="log">{st.events.map((e) => <li key={e.id}><b>{hms(e.at)}</b><span>{e.text}</span></li>)}</ul>
    </>
  );
}

function AlarmState({ a, st, now, run, ringing }: { a: Alarm; st: DispatchState; now: number; run: Run; ringing: number[] }) {
  if (a.state === 'waiting') {
    const late = !!a.lateAt;
    return <>
      <span className="chip" style={{ background: late ? '#7f1d1d' : '#c81e17' }}>{late ? 'NEPŘIJATO' : 'ČEKÁ NA PŘIJETÍ'} · {mmss(since(a.occurredAt, now))}</span>
      <div className="sm" style={{ marginTop: 6 }}>{a.assignedCode ? `Přiděleno: ${unitName(a.assignedCode)}` : ringing.length ? `Zvoní na: ${ringing.map(unitName).join(', ')}` : 'Nezvoní nikomu – přidělte ručně'}</div>
      <div className="ab">
        {st.units.map((u) => <button key={u.id} className="mini" disabled={!!u.currentAlarmId || !u.device?.onShift || a.assignedUnitId === u.id}
          onClick={() => run(`/api/dispatch/alarms/${a.id}/assign`, { unitId: u.id })}>Přidělit V{u.code}</button>)}
        <button className="mini" onClick={() => { if (window.confirm(`Zrušit poplach ${a.site.name} jako planý?`)) void run(`/api/dispatch/alarms/${a.id}/cancel`, {}); }}>Zrušit</button>
      </div>
    </>;
  }
  if (a.state === 'cancelled') return <span style={{ color: 'var(--amber)', fontWeight: 600 }}>Zrušeno{a.endReason ? ` – ${a.endReason}` : ''}</span>;
  const done = a.checkpoints.filter((c) => c.scannedAt).length;
  const stage = a.state === 'done' ? `Ukončeno ${hms(a.endedAt)}` : a.onsiteAt ? `Na místě od ${hms(a.onsiteAt)}` : a.arrivedAt ? `U objektu (GPS) ${hms(a.arrivedAt)}` : 'Na cestě';
  return <>
    <div style={{ fontWeight: 700, color: 'var(--green)' }}>Přijal {unitName(a.unitCode!)} v {hms(a.acceptedAt)}</div>
    <div className="sm">{stage} · reakce {mmss(since(a.occurredAt, new Date(a.acceptedAt!).getTime()))}</div>
    {a.onsiteAt && a.checkpoints.length > 0 && <div className="sm" style={{ fontWeight: 600, color: done === a.checkpoints.length ? 'var(--green)' : a.state === 'done' ? 'var(--amber)' : undefined }}>
      Obchůzka {done}/{a.checkpoints.length}{done === a.checkpoints.length ? ' · kompletní' : a.endReason ? ` · neúplná: ${a.endReason}` : ''}</div>}
    {a.state !== 'done' && <div className="ab"><button className="mini" onClick={() => { if (window.confirm('Zrušit rozpracovaný zásah? Výjezd se uvolní.')) void run(`/api/dispatch/alarms/${a.id}/cancel`, { reason: 'Zrušeno dispečinkem' }); }}>Zrušit zásah</button></div>}
  </>;
}

function Stats({ st }: { st: DispatchState }) {
  const s = st.stats, mx = Math.max(1, ...s.perUnit.map((p) => p.count));
  return <>
    <div className="kpi">
      <div><b>{s.total}</b><span>poplachů</span></div>
      <div><b>{mmss(s.avgReactionMs)}</b><span>⌀ reakce (do přijetí)</span></div>
      <div><b>{mmss(s.avgArrivalMs)}</b><span>⌀ příjezd na místo</span></div>
      <div><b>{mmss(s.avgDurationMs)}</b><span>⌀ délka zásahu</span></div>
      <div><b>{s.patrolsComplete}/{s.patrolsTotal}</b><span>kompletní obchůzky</span></div>
    </div>
    <div>
      <div className="ur sm" style={{ fontWeight: 700 }}><span>Výjezd</span><span>Zásahů</span><span className="n">⌀ reakce</span><span className="n">⌀ příjezd</span></div>
      {s.perUnit.map((p) => <div className="ur" key={p.unitId}><b>{unitName(p.code)}</b>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><div className="bar" style={{ width: `${(p.count / mx) * 100}%`, minWidth: p.count ? 4 : 0 }} /><span>{p.count}</span></div>
        <span className="n">{mmss(p.avgReactionMs)}</span><span className="n">{mmss(p.avgArrivalMs)}</span></div>)}
    </div>
  </>;
}
