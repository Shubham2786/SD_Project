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

export function MapContainer({
  markers,
  center = [12.9716, 77.5946],
  selectable = false,
  selectedPin = null,
  onSelectLocation,
  ariaLabel = 'Live operational map',
  heightClass = 'h-80',
}: {
  markers: MapMarker[];
  center?: [number, number];
  selectable?: boolean;
  selectedPin?: { latitude: number; longitude: number } | null;
  onSelectLocation?: (latitude: number, longitude: number) => void;
  ariaLabel?: string;
  heightClass?: string;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const onSelectRef = useRef(onSelectLocation);
  onSelectRef.current = onSelectLocation;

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

      if (selectable) {
        map.on('click', (ev: L.LeafletMouseEvent) => {
          onSelectRef.current?.(Number(ev.latlng.lat.toFixed(6)), Number(ev.latlng.lng.toFixed(6)));
        });
      }

      mapRef.current = map;
      layerRef.current = layer;
    })();

    return () => {
      mounted = false;
      mapRef.current?.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, [selectable]);

  useEffect(() => {
    void (async () => {
      const leaflet = (await import('leaflet')).default;
      const layer = layerRef.current;
      if (!layer) return;
      layer.clearLayers();

      for (const m of markers) {
        const color =
          m.kind === 'EMERGENCY'
            ? '#B3261E'
            : m.kind === 'HOSPITAL'
              ? '#0F766E'
              : m.stale
                ? '#8A5A00'
                : '#1F5FBF';
        leaflet
          .circleMarker([m.latitude, m.longitude], {
            radius: 9,
            color,
            weight: 2,
            fillColor: color,
            fillOpacity: 0.78,
          })
          .bindPopup(`<strong>${m.kind}</strong><br/>${m.label}${m.stale ? ' (STALE GPS)' : ''}`)
          .addTo(layer);
      }

      if (selectedPin) {
        leaflet
          .circleMarker([selectedPin.latitude, selectedPin.longitude], {
            radius: 10,
            color: '#B3261E',
            weight: 3,
            fillColor: '#FFFFFF',
            fillOpacity: 0.9,
          })
          .bindPopup('Selected Pickup Pin')
          .addTo(layer);
      }
    })();
  }, [markers, selectedPin]);

  return (
    <div className="space-y-1.5">
      <div
        ref={containerRef}
        className={`${heightClass} w-full rounded-[12px] border border-surface-border bg-surface-app`}
        aria-label={ariaLabel}
      />
      {selectable && (
        <p className="text-xs text-ink-secondary">
          Tap or click anywhere on the map to place the exact pickup pin manually.
        </p>
      )}
    </div>
  );
}

export const OperationalMap = MapContainer;
