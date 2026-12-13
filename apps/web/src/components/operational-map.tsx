'use client';

import 'leaflet/dist/leaflet.css';
import { useEffect, useRef } from 'react';
import type L from 'leaflet';

export interface MapMarker {
  id: string;
  latitude: number;
  longitude: number;
  label: string;
  kind: 'EMERGENCY' | 'AMBULANCE' | 'HOSPITAL';
  stale?: boolean;
}

export function OperationalMap({
  markers,
  center = [12.9716, 77.5946],
}: {
  markers: MapMarker[];
  center?: [number, number];
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    let mounted = true;
    void (async () => {
      const leaflet = (await import('leaflet')).default;
      if (!mounted || !containerRef.current || mapRef.current) return;

      const map = leaflet.map(containerRef.current).setView(center, 13);
      leaflet
        .tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          attribution: '&copy; OpenStreetMap contributors',
        })
        .addTo(map);
      const layer = leaflet.layerGroup().addTo(map);
      mapRef.current = map;
      layerRef.current = layer;
    })();

    return () => {
      mounted = false;
      mapRef.current?.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, []);

  useEffect(() => {
    void (async () => {
      const leaflet = (await import('leaflet')).default;
      const layer = layerRef.current;
      if (!layer) return;
      layer.clearLayers();

      for (const m of markers) {
        const color =
          m.kind === 'EMERGENCY'
            ? '#dc2626'
            : m.kind === 'HOSPITAL'
              ? '#059669'
              : m.stale
                ? '#d97706'
                : '#2563eb';
        leaflet
          .circleMarker([m.latitude, m.longitude], {
            radius: 8,
            color,
            fillColor: color,
            fillOpacity: 0.75,
          })
          .bindPopup(`<strong>${m.kind}</strong><br/>${m.label}${m.stale ? ' (STALE GPS)' : ''}`)
          .addTo(layer);
      }
    })();
  }, [markers]);

  return (
    <div
      ref={containerRef}
      className="h-80 w-full rounded-md border border-slate-300 bg-slate-100"
      aria-label="Live operational map"
    />
  );
}

