const tz = 'Europe/Prague';
export const hms = (d?: string | Date | null) => (d ? new Date(d).toLocaleTimeString('cs-CZ', { timeZone: tz, hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—');
export const hm = (d?: string | Date | null) => (d ? new Date(d).toLocaleTimeString('cs-CZ', { timeZone: tz, hour: 'numeric', minute: '2-digit' }) : '—');
export const dateCz = (d: string | Date) => new Date(d).toLocaleDateString('cs-CZ', { timeZone: tz });
export function mmss(ms?: number | null) {
  if (ms == null) return '—';
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
}
export const since = (d: string | Date | null | undefined, now: number) => (d ? now - new Date(d).getTime() : null);
export const unitName = (code: number) => `VÝJEZD ${code}`;
export function km(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371, r = Math.PI / 180, dl = (b.lat - a.lat) * r, dn = (b.lng - a.lng) * r;
  const x = Math.sin(dl / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dn / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
