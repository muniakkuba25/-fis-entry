'use client';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import { useEffect, useRef } from 'react';
import { usePrefs } from '@/lib/i18n';

export interface MapMarker { id: string; lat: number; lon: number; color?: string; label?: string; size?: number }

/** Leaflet map with CARTO tiles (OpenStreetMap data). Markers are coloured dots; clicks on the map can pick a point. */
export default function MapView({
  markers = [], center, zoom = 5, height = 320, onMarkerClick, onMapClick, fit = true, pick, className,
}: {
  markers?: MapMarker[]; center?: [number, number]; zoom?: number; height?: number | string; onMarkerClick?: (id: string) => void; onMapClick?: (lat: number, lon: number) => void;
  fit?: boolean; pick?: { lat: number; lon: number } | null; className?: string;
}) {
  const { theme } = usePrefs();
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const tiles = useRef<L.TileLayer | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const pickLayer = useRef<L.LayerGroup | null>(null);
  const cbs = useRef({ onMarkerClick, onMapClick });
  cbs.current = { onMarkerClick, onMapClick };

  useEffect(() => {
    if (!el.current || map.current) return;
    const m = L.map(el.current, { zoomControl: true, attributionControl: true, worldCopyJump: true }).setView(center || [46.5, 11], zoom);
    layer.current = L.layerGroup().addTo(m);
    pickLayer.current = L.layerGroup().addTo(m);
    m.on('click', (e: L.LeafletMouseEvent) => cbs.current.onMapClick?.(e.latlng.lat, e.latlng.lng));
    map.current = m;
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(el.current);
    return () => { ro.disconnect(); m.remove(); map.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    tiles.current?.remove();
    const style = theme === 'dark' ? 'dark_all' : 'light_all';
    tiles.current = L.tileLayer(`https://{s}.basemaps.cartocdn.com/${style}/{z}/{x}/{y}{r}.png`, {
      subdomains: 'abcd', maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
    }).addTo(m);
  }, [theme]);

  useEffect(() => {
    const m = map.current, g = layer.current;
    if (!m || !g) return;
    g.clearLayers();
    const pts: L.LatLngExpression[] = [];
    for (const mk of markers) {
      const s = mk.size || 18;
      const icon = L.divIcon({ className: '', html: `<div class="rd-pin" style="width:${s}px;height:${s}px;background:${mk.color || '#8fd3ff'}"></div>`, iconSize: [s, s], iconAnchor: [s / 2, s / 2] });
      const marker = L.marker([mk.lat, mk.lon], { icon, title: mk.label, keyboard: true, alt: mk.label }).addTo(g);
      if (mk.label) marker.bindTooltip(mk.label, { direction: 'top', offset: [0, -s / 2] });
      marker.on('click', () => cbs.current.onMarkerClick?.(mk.id));
      pts.push([mk.lat, mk.lon]);
    }
    if (fit && pts.length > 1) m.fitBounds(L.latLngBounds(pts), { padding: [36, 36], maxZoom: 11 });
    else if (fit && pts.length === 1) m.setView(pts[0], Math.max(m.getZoom(), 10));
  }, [markers, fit]);

  useEffect(() => {
    const m = map.current, g = pickLayer.current;
    if (!m || !g) return;
    g.clearLayers();
    if (pick) {
      L.circleMarker([pick.lat, pick.lon], { radius: 9, color: '#fff', weight: 3, fillColor: '#ff5a4f', fillOpacity: 1 }).addTo(g);
    }
  }, [pick]);

  useEffect(() => {
    if (center && map.current) map.current.setView(center, zoom);
  }, [center?.[0], center?.[1], zoom]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={el} className={className} style={{ height, width: '100%' }} role="application" aria-label="Map" />;
}
