import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { Alarm, Panic, Unit } from '../types';

const unitColor = (u: Unit, a?: Alarm) => !u.device?.onShift ? '#64748b' : a ? (a.onsiteAt ? '#0f5132' : '#b45309') : u.status === 'free' ? '#15803d' : u.status === 'busy' ? '#b45309' : '#475569';

/** Mapa: vozy (z GPS) a objekty s aktivním poplachem */
export function MapView({ units, alarms, panics }: { units: Unit[]; alarms: Alarm[]; panics: Panic[] }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const fitted = useRef(false);

  useEffect(() => {
    if (!el.current || map.current) return;
    map.current = L.map(el.current, { zoomControl: true }).setView([50.038, 15.78], 13);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map.current);
    layer.current = L.layerGroup().addTo(map.current);
    return () => { map.current?.remove(); map.current = null; };
  }, []);

  useEffect(() => {
    const g = layer.current; if (!g || !map.current) return;
    g.clearLayers();
    const pts: L.LatLngExpression[] = [];
    const active = alarms.filter((a) => ['waiting', 'accepted', 'onsite'].includes(a.state) && a.site.lat != null);
    for (const a of active) {
      const p: L.LatLngExpression = [a.site.lat!, a.site.lng!];
      pts.push(p);
      L.circleMarker(p, { radius: a.state === 'waiting' ? 11 : 9, color: '#fff', weight: 2, fillColor: '#c81e17', fillOpacity: 1 })
        .bindTooltip(`${a.site.name} – ${a.type}`, { permanent: true, direction: 'right', offset: [10, 0] }).addTo(g);
    }
    for (const u of units) {
      if (u.device?.lat == null || u.device.lng == null) continue;
      const p: L.LatLngExpression = [u.device.lat, u.device.lng];
      pts.push(p);
      const a = alarms.find((x) => x.id === u.currentAlarmId);
      if (a && !a.onsiteAt && a.site.lat != null) L.polyline([p, [a.site.lat, a.site.lng!]], { color: '#1d4ed8', weight: 3, dashArray: '6 6' }).addTo(g);
      if (panics.some((x) => x.unitId === u.id)) L.circleMarker(p, { radius: 24, color: '#c81e17', weight: 5, fill: false }).addTo(g);
      L.marker(p, { icon: L.divIcon({ className: '', html: `<div style="width:30px;height:30px;border-radius:50%;background:${unitColor(u, a)};border:3px solid #fff;color:#fff;font:800 14px Inter,sans-serif;display:flex;align-items:center;justify-content:center;box-shadow:0 1px 4px #0006">${u.code}</div>`, iconSize: [30, 30], iconAnchor: [15, 15] }) })
        .bindTooltip(`VÝJEZD ${u.code}`).addTo(g);
    }
    if (!fitted.current && pts.length) { map.current.fitBounds(L.latLngBounds(pts).pad(0.3), { maxZoom: 15 }); fitted.current = true; }
  }, [units, alarms, panics]);

  return <div className="map" ref={el} />;
}
