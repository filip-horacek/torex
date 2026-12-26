import { useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError, post } from '../api';

export interface Zone { id: number; code: string; name: string; desc: string }
export interface Site { id: number; number: string; name: string; address: string; lat: number | null; lng: number | null; notes: string; zones: Zone[]; checkpoints: { id: number; name: string; tagUid: string }[] }

const TYPES = ['Narušení – vloupání', 'Narušení – vstupní dveře', 'Narušení – rozbití skla', 'Tíseň – přepadení', 'Požár', 'Sabotáž', 'Technická porucha', 'Jiný poplach'];
const inp: React.CSSProperties = { height: 42, borderRadius: 10, border: '1px solid var(--line)', padding: '0 10px', fontSize: 16, width: '100%', background: 'var(--panel)' };

export function useSites() {
  const [sites, setSites] = useState<Site[]>([]);
  const load = () => api<Site[]>('/api/admin/sites').then(setSites).catch(() => {});
  useEffect(() => { void load(); }, []);
  return { sites, reload: load };
}

/** PCO: zadá číslo objektu z JABLONET PRO a vyvolá poplach → zvoní volným výjezdům */
export function RaiseAlarm({ onDone }: { onDone: () => void }) {
  const { sites, reload } = useSites();
  const [num, setNum] = useState(''), [zone, setZone] = useState(''), [type, setType] = useState(TYPES[0]), [note, setNote] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null), [busy, setBusy] = useState(false);
  const numRef = useRef<HTMLInputElement>(null);
  const site = useMemo(() => sites.find((s) => s.number === num.trim()), [sites, num]);
  useEffect(() => { setZone(site?.zones[0]?.code ?? ''); }, [site?.id]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!site) return setMsg({ ok: false, text: `Objekt ${num} neexistuje – založte ho v záložce Objekty.` });
    setBusy(true); setMsg(null);
    try {
      await post('/api/dispatch/raise', { number: site.number, zone: zone || null, type, note: note || null });
      setMsg({ ok: true, text: `Poplach vyvolán: ${site.number} ${site.name}. Zvoní volným výjezdům.` });
      setNum(''); setNote(''); onDone(); numRef.current?.focus();
    } catch (x) { setMsg({ ok: false, text: (x as ApiError).message }); } finally { setBusy(false); }
  };

  return (
    <form onSubmit={submit} className="card" style={{ borderColor: '#c81e17', borderWidth: 2, gap: 10 }}>
      <div className="row"><b style={{ fontFamily: '"Inter Tight",sans-serif', fontSize: 22 }}>Vyvolat poplach</b><button type="button" className="mini" onClick={reload}>Obnovit seznam objektů</button></div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))', gap: 10, alignItems: 'end' }}>
        <label className="sm" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>Číslo objektu
          <input ref={numRef} list="site-numbers" value={num} onChange={(e) => setNum(e.target.value)} placeholder="např. 1001" autoComplete="off" style={{ ...inp, fontWeight: 700, fontSize: 20 }} /></label>
        <datalist id="site-numbers">{sites.map((s) => <option key={s.id} value={s.number}>{s.name}</option>)}</datalist>
        <label className="sm" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>Zóna
          {site?.zones.length ? <select value={zone} onChange={(e) => setZone(e.target.value)} style={inp}>
            {site.zones.map((z) => <option key={z.id} value={z.code}>{z.code} – {z.name}</option>)}<option value="">bez zóny</option></select>
            : <input value={zone} onChange={(e) => setZone(e.target.value)} placeholder="číslo zóny (nepovinné)" style={inp} />}</label>
        <label className="sm" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>Typ poplachu
          <select value={type} onChange={(e) => setType(e.target.value)} style={inp}>{TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
        <label className="sm" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>Poznámka pro výjezd
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="nepovinné" style={inp} maxLength={500} /></label>
      </div>
      <div style={{ minHeight: 22, fontSize: 15 }}>{num.trim() ? (site ? <span><b>{site.name}</b> · {site.address || 'bez adresy'}{site.lat == null ? <span className="warn"> · chybí GPS poloha</span> : ''}</span>
        : <span className="warn">Objekt s tímto číslem není založený</span>) : <span className="sm">Napište číslo objektu, které vidíte v JABLONET PRO.</span>}</div>
      {msg && <div className={msg.ok ? '' : 'err'} style={msg.ok ? { background: '#dcfce7', color: '#166534', borderRadius: 10, padding: '8px 12px', fontWeight: 600 } : undefined}>{msg.text}</div>}
      <button disabled={busy || !site} style={{ height: 56, borderRadius: 12, border: 0, background: '#c81e17', color: '#fff', fontFamily: '"Inter Tight",sans-serif', fontWeight: 800, fontSize: 22 }}>
        {busy ? 'Vyvolávám…' : 'VYVOLAT POPLACH'}</button>
    </form>
  );
}

/** Správa objektů: číslo, název, adresa, GPS, poznámky, zóny a NFC čipy */
export function Objects() {
  const { sites, reload } = useSites();
  const [q, setQ] = useState(''), [open, setOpen] = useState<number | 'new' | null>(null), [err, setErr] = useState('');
  const run = async (path: string, body: unknown = {}) => { setErr(''); try { const r = await post(path, body); await reload(); return r; } catch (x) { setErr((x as ApiError).message); throw x; } };
  const shown = sites.filter((s) => !q || `${s.number} ${s.name} ${s.address}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <div className="row" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <input aria-label="Hledat objekt" placeholder="Hledat číslo, název nebo adresu" value={q} onChange={(e) => setQ(e.target.value)} style={{ ...inp, flex: '1 1 240px', width: 'auto' }} />
        <button className="mini" style={{ height: 42, background: 'var(--ink)', color: '#fff' }} onClick={() => setOpen('new')}>+ Přidat objekt</button>
      </div>
      {err && <div className="err">{err}</div>}
      {open === 'new' && <SiteForm onCancel={() => setOpen(null)} onSave={async (b) => { await run('/api/admin/sites/save', b); setOpen(null); }} />}
      <small>{sites.length} objektů. Číslo objektu je stejné jako v JABLONET PRO – podle něj PCO vyvolá poplach.</small>
      {shown.map((s) => (
        <div key={s.id} className="card">
          <div className="row" style={{ cursor: 'pointer' }} onClick={() => setOpen(open === s.id ? null : s.id)}>
            <div><b style={{ fontSize: 17 }}>{s.number}</b> · <b>{s.name}</b><div className="sm">{s.address || 'bez adresy'} · {s.zones.length} zón · {s.checkpoints.length} NFC čipů{s.lat == null ? ' · chybí GPS' : ''}</div></div>
            <button className="mini" aria-expanded={open === s.id}>{open === s.id ? 'Zavřít' : 'Upravit'}</button>
          </div>
          {open === s.id && <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 8 }}>
            <SiteForm site={s} onCancel={() => setOpen(null)} onSave={(b) => run('/api/admin/sites/save', { ...b, id: s.id })}
              onDelete={async () => { if (confirm(`Smazat objekt ${s.number} ${s.name}?`)) { await run(`/api/admin/sites/${s.id}/delete`); setOpen(null); } }} />
            <SubList title="Zóny" items={s.zones.map((z) => ({ id: z.id, text: `${z.code} – ${z.name}${z.desc ? ` (${z.desc})` : ''}` }))}
              onDelete={(id) => run(`/api/admin/zones/${id}/delete`)}
              fields={[['code', 'Číslo zóny'], ['name', 'Název (např. Sklad)'], ['desc', 'Popis (např. PIR u vrat)']]}
              onAdd={(v) => run(`/api/admin/sites/${s.id}/zones`, v)} />
            <SubList title="NFC body obchůzky" items={s.checkpoints.map((c) => ({ id: c.id, text: `${c.name} · UID ${c.tagUid}` }))}
              onDelete={(id) => run(`/api/admin/checkpoints/${id}/delete`)}
              fields={[['name', 'Název bodu (např. Zadní vrata)'], ['tagUid', 'UID čipu']]}
              onAdd={(v) => run(`/api/admin/sites/${s.id}/checkpoints`, v)} />
          </div>}
        </div>
      ))}
    </>
  );
}

function SiteForm({ site, onSave, onCancel, onDelete }: { site?: Site; onSave: (b: any) => Promise<unknown>; onCancel: () => void; onDelete?: () => void }) {
  const [f, setF] = useState({ number: site?.number ?? '', name: site?.name ?? '', address: site?.address ?? '', gps: site?.lat != null ? `${site.lat}, ${site.lng}` : '', notes: site?.notes ?? '' });
  const [info, setInfo] = useState('');
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  const parsed = f.gps.trim() ? f.gps.split(/[,;\s]+/).filter(Boolean).map(Number) : [];
  const gpsOk = parsed.length === 0 || (parsed.length === 2 && parsed.every((x) => Number.isFinite(x)));
  /** Poloha podle adresy (OpenStreetMap) */
  const findGps = async () => {
    setInfo('Hledám…');
    try {
      const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=cz&q=${encodeURIComponent(f.address)}`, { headers: { 'Accept-Language': 'cs' } });
      const j = await r.json();
      if (!j[0]) return setInfo('Adresu se nepodařilo najít – zadejte souřadnice ručně (z Google Maps: pravé tlačítko na místo).');
      setF({ ...f, gps: `${Number(j[0].lat).toFixed(6)}, ${Number(j[0].lon).toFixed(6)}` }); setInfo('Poloha nalezena – zkontrolujte ji v mapě.');
    } catch { setInfo('Hledání polohy teď nefunguje – zadejte souřadnice ručně.'); }
  };
  return (
    <form className="card" style={{ background: 'var(--soft)', gap: 8 }} onSubmit={async (e) => { e.preventDefault(); if (!gpsOk) return;
      await onSave({ number: f.number, name: f.name, address: f.address, lat: parsed[0] ?? null, lng: parsed[1] ?? null, notes: f.notes }).catch(() => {}); }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 8 }}>
        <label className="sm">Číslo objektu<input value={f.number} onChange={set('number')} style={inp} required /></label>
        <label className="sm">Název<input value={f.name} onChange={set('name')} style={inp} required /></label>
      </div>
      <label className="sm">Adresa<input value={f.address} onChange={set('address')} style={inp} placeholder="Ulice č., PSČ Město" /></label>
      <div style={{ display: 'flex', gap: 8, alignItems: 'end', flexWrap: 'wrap' }}>
        <label className="sm" style={{ flex: '1 1 220px' }}>GPS (šířka, délka)<input value={f.gps} onChange={set('gps')} style={{ ...inp, borderColor: gpsOk ? undefined : '#c81e17' }} placeholder="50.034300, 15.781200" /></label>
        <button type="button" className="mini" style={{ height: 42 }} disabled={!f.address} onClick={findGps}>Najít podle adresy</button>
        {parsed.length === 2 && gpsOk && <a className="mini" style={{ height: 42, display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }} href={`https://www.google.com/maps/search/?api=1&query=${parsed[0]},${parsed[1]}`} target="_blank" rel="noopener">Ukázat v mapě</a>}
      </div>
      {info && <small>{info}</small>}
      <label className="sm">Poznámky pro výjezd (klíče, kódy, pes…)<textarea value={f.notes} onChange={set('notes')} rows={2} style={{ ...inp, height: 'auto', padding: 10 }} /></label>
      <div className="tabs"><button className="mini" disabled={!gpsOk}>{site ? 'Uložit změny' : 'Založit objekt'}</button><button type="button" className="mini" onClick={onCancel}>Zrušit</button>
        {onDelete && <button type="button" className="mini" style={{ marginLeft: 'auto', color: '#c81e17' }} onClick={onDelete}>Smazat objekt</button>}</div>
    </form>
  );
}

function SubList({ title, items, fields, onAdd, onDelete }: { title: string; items: { id: number; text: string }[]; fields: [string, string][];
  onAdd: (v: Record<string, string>) => Promise<unknown>; onDelete: (id: number) => Promise<unknown> }) {
  const [v, setV] = useState<Record<string, string>>({});
  return (
    <div>
      <b>{title}</b>
      {items.length ? <ul style={{ margin: '4px 0', paddingLeft: 18 }}>{items.map((i) => <li key={i.id} style={{ marginBottom: 4 }}>{i.text}
        <button type="button" className="mini" style={{ height: 28, marginLeft: 8 }} onClick={() => { if (confirm(`Smazat: ${i.text}?`)) void onDelete(i.id).catch(() => {}); }}>Smazat</button></li>)}</ul>
        : <div className="sm">Zatím žádné.</div>}
      <form className="ab" onSubmit={async (e) => { e.preventDefault(); if (!v[fields[0][0]]) return; await onAdd(v).then(() => setV({})).catch(() => {}); }}>
        {fields.map(([k, label]) => <input key={k} aria-label={label} placeholder={label} value={v[k] ?? ''} onChange={(e) => setV({ ...v, [k]: e.target.value })}
          style={{ height: 36, borderRadius: 8, border: '1px solid var(--line)', padding: '0 8px', flex: '1 1 140px' }} />)}
        <button className="mini">Přidat</button>
      </form>
    </div>
  );
}
