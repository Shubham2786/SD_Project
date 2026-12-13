'use client';

import 'leaflet/dist/leaflet.css';
import { useEffect, useRef, useState } from 'react';
import type L from 'leaflet';
import { useTranslation } from '@/lib/i18n';

export interface MapMarker {
  id: string;
  latitude: number;
  longitude: number;
  label: string;
  kind: 'EMERGENCY' | 'AMBULANCE' | 'HOSPITAL';
  stale?: boolean;
}

interface GoogleMapsLike {
  maps: {
    importLibrary?: (name: 'maps' | 'marker') => Promise<unknown>;
    Map: new (
      el: HTMLElement,
      opts: {
        center: { lat: number; lng: number };
        zoom: number;
        streetViewControl?: boolean;
        mapTypeControl?: boolean;
        clickableIcons?: boolean;
      },
    ) => {
      setCenter: (pos: { lat: number; lng: number }) => void;
      addListener: (event: string, cb: (ev: { latLng?: { lat: () => number; lng: () => number } }) => void) => {
        remove: () => void;
      };
    };
    Marker: new (opts: {
      position: { lat: number; lng: number };
      map: unknown;
      title?: string;
      icon?: {
        path: number;
        scale: number;
        fillColor: string;
        fillOpacity: number;
        strokeColor: string;
        strokeWeight: number;
      };
    }) => {
      setMap: (map: unknown | null) => void;
      addListener: (event: string, cb: () => void) => void;
    };
    InfoWindow: new () => {
      setContent: (node: HTMLElement) => void;
      open: (opts: { anchor: unknown; map: unknown }) => void;
      close: () => void;
    };
    SymbolPath: { CIRCLE: number };
  };
}

let googleLoaderPromise: Promise<GoogleMapsLike> | null = null;
let googleAuthFailed = false;

function loadGoogleMapsScript(apiKey: string, language: string): Promise<GoogleMapsLike> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('SSR'));
  }
  if (googleAuthFailed) {
    return Promise.reject(new Error('Google Maps auth failed'));
  }
  const win = window as unknown as {
    google?: GoogleMapsLike;
    gm_authFailure?: () => void;
  };
  if (win.google?.maps?.Map) {
    return Promise.resolve(win.google);
  }
  if (googleLoaderPromise) {
    return googleLoaderPromise;
  }

  googleLoaderPromise = new Promise<GoogleMapsLike>((resolve, reject) => {
    const prevAuthFailure = win.gm_authFailure;
    win.gm_authFailure = () => {
      googleAuthFailed = true;
      prevAuthFailure?.();
      reject(new Error('Google Maps authentication or billing failure'));
    };

    const existing = document.querySelector<HTMLScriptElement>('script[data-google-maps-sdk="true"]');
    if (existing) {
      existing.addEventListener('load', () => {
        if (win.google?.maps?.Map && !googleAuthFailed) resolve(win.google);
        else reject(new Error('Google Maps unavailable'));
      });
      existing.addEventListener('error', () => reject(new Error('Google Maps script failed')));
      return;
    }

    const script = document.createElement('script');
    script.dataset.googleMapsSdk = 'true';
    script.async = true;
    script.defer = true;
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(
      apiKey,
    )}&v=weekly&loading=async&language=${encodeURIComponent(language)}`;
    script.onload = async () => {
      try {
        if (win.google?.maps?.importLibrary) {
          await win.google.maps.importLibrary('maps');
        }
      } catch {
        // Fallback handled below
      }
      // Allow gm_authFailure callback one tick to fire if key is restricted
      setTimeout(() => {
        if (googleAuthFailed || !win.google?.maps?.Map) {
          reject(new Error('Google Maps unavailable'));
        } else {
          resolve(win.google);
        }
      }, 150);
    };
    script.onerror = () => reject(new Error('Failed to load Google Maps JS SDK'));
    document.head.appendChild(script);
  });

  return googleLoaderPromise;
}

function markerColor(m: MapMarker): string {
  if (m.kind === 'EMERGENCY') return '#B3261E';
  if (m.kind === 'HOSPITAL') return '#0F766E';
  return m.stale ? '#8A5A00' : '#1F5FBF';
}

export function MapContainer({
  markers,
  center = [12.9716, 77.5946],
  selectable = false,
  selectedPin = null,
  onSelectLocation,
  ariaLabel,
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
  const { language, dict } = useTranslation();
  const googleApiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY?.trim() || '';
  const [engine, setEngine] = useState<'google' | 'leaflet'>(
    googleApiKey && !googleAuthFailed ? 'google' : 'leaflet',
  );

  const containerRef = useRef<HTMLDivElement | null>(null);
  const leafletMapRef = useRef<L.Map | null>(null);
  const leafletLayerRef = useRef<L.LayerGroup | null>(null);
  const googleMapRef = useRef<InstanceType<GoogleMapsLike['maps']['Map']> | null>(null);
  const googleMarkersRef = useRef<Array<InstanceType<GoogleMapsLike['maps']['Marker']>>>([]);
  const googleInfoRef = useRef<InstanceType<GoogleMapsLike['maps']['InfoWindow']> | null>(null);
  const onSelectRef = useRef(onSelectLocation);
  onSelectRef.current = onSelectLocation;

  // Initialize active map engine (Google Maps JS API primary -> Leaflet OSM automatic fallback)
  useEffect(() => {
    let mounted = true;
    let clickListener: { remove: () => void } | null = null;

    const initLeaflet = async () => {
      const leaflet = (await import('leaflet')).default;
      if (!mounted || !containerRef.current || leafletMapRef.current) return;
      containerRef.current.innerHTML = '';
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
      leafletMapRef.current = map;
      leafletLayerRef.current = layer;
    };

    const initGoogle = async () => {
      if (!googleApiKey || googleAuthFailed) {
        setEngine('leaflet');
        await initLeaflet();
        return;
      }
      try {
        const google = await loadGoogleMapsScript(googleApiKey, language);
        if (!mounted || !containerRef.current) return;
        containerRef.current.innerHTML = '';
        const map = new google.maps.Map(containerRef.current, {
          center: { lat: center[0], lng: center[1] },
          zoom: 13,
          streetViewControl: false,
          mapTypeControl: false,
          clickableIcons: false,
        });
        googleInfoRef.current = new google.maps.InfoWindow();
        if (selectable) {
          clickListener = map.addListener('click', (ev) => {
            if (!ev.latLng) return;
            onSelectRef.current?.(
              Number(ev.latLng.lat().toFixed(6)),
              Number(ev.latLng.lng().toFixed(6)),
            );
          });
        }
        googleMapRef.current = map;
        if (mounted) setEngine('google');
      } catch {
        if (!mounted) return;
        setEngine('leaflet');
        await initLeaflet();
      }
    };

    if (engine === 'google') {
      void initGoogle();
    } else {
      void initLeaflet();
    }

    return () => {
      mounted = false;
      clickListener?.remove();
      googleMarkersRef.current.forEach((m) => m.setMap(null));
      googleMarkersRef.current = [];
      googleInfoRef.current?.close();
      googleInfoRef.current = null;
      googleMapRef.current = null;
      leafletMapRef.current?.remove();
      leafletMapRef.current = null;
      leafletLayerRef.current = null;
    };
  }, [engine, selectable, googleApiKey]);

  // Recenter when coordinates change explicitly
  useEffect(() => {
    if (engine === 'google' && googleMapRef.current) {
      googleMapRef.current.setCenter({ lat: center[0], lng: center[1] });
    } else if (engine === 'leaflet' && leafletMapRef.current) {
      leafletMapRef.current.setView(center);
    }
  }, [center[0], center[1], engine]);

  // Render markers and selected pin cleanly
  useEffect(() => {
    if (engine === 'google' && googleMapRef.current) {
      const win = window as unknown as { google?: GoogleMapsLike };
      const google = win.google;
      const map = googleMapRef.current;
      if (!google?.maps || !map) return;

      googleMarkersRef.current.forEach((m) => m.setMap(null));
      googleMarkersRef.current = [];

      for (const m of markers) {
        const color = markerColor(m);
        const marker = new google.maps.Marker({
          position: { lat: m.latitude, lng: m.longitude },
          map,
          title: `${m.kind}: ${m.label}`,
          icon: {
            path: google.maps.SymbolPath.CIRCLE,
            scale: 9,
            fillColor: color,
            fillOpacity: 0.9,
            strokeColor: '#FFFFFF',
            strokeWeight: 2,
          },
        });
        marker.addListener('click', () => {
          const box = document.createElement('div');
          box.style.color = '#0B2545';
          box.style.fontSize = '12px';
          const title = document.createElement('strong');
          title.textContent = m.kind;
          const line = document.createElement('div');
          line.textContent = `${m.label}${m.stale ? ` (${dict.staleGpsBadge})` : ''}`;
          box.appendChild(title);
          box.appendChild(line);
          googleInfoRef.current?.setContent(box);
          googleInfoRef.current?.open({ anchor: marker, map });
        });
        googleMarkersRef.current.push(marker);
      }

      if (selectedPin) {
        const pinMarker = new google.maps.Marker({
          position: { lat: selectedPin.latitude, lng: selectedPin.longitude },
          map,
          title: dict.selectedPinLabel,
          icon: {
            path: google.maps.SymbolPath.CIRCLE,
            scale: 11,
            fillColor: '#FFFFFF',
            fillOpacity: 0.95,
            strokeColor: '#B3261E',
            strokeWeight: 3,
          },
        });
        googleMarkersRef.current.push(pinMarker);
      }
      return;
    }

    void (async () => {
      const leaflet = (await import('leaflet')).default;
      const layer = leafletLayerRef.current;
      if (!layer) return;
      layer.clearLayers();

      for (const m of markers) {
        const color = markerColor(m);
        const popupEl = document.createElement('div');
        const headingEl = document.createElement('strong');
        headingEl.textContent = m.kind;
        const textEl = document.createElement('div');
        textEl.textContent = `${m.label}${m.stale ? ` (${dict.staleGpsBadge})` : ''}`;
        popupEl.appendChild(headingEl);
        popupEl.appendChild(textEl);

        leaflet
          .circleMarker([m.latitude, m.longitude], {
            radius: 9,
            color,
            weight: 2,
            fillColor: color,
            fillOpacity: 0.78,
          })
          .bindPopup(popupEl)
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
          .bindPopup(dict.selectedPinLabel)
          .addTo(layer);
      }
    })();
  }, [markers, selectedPin, engine, dict.staleGpsBadge, dict.selectedPinLabel]);

  return (
    <div className="space-y-1.5">
      <div
        ref={containerRef}
        className={`${heightClass} w-full rounded-[12px] border border-surface-border bg-surface-app`}
        aria-label={ariaLabel ?? dict.mapDefaultAria}
      />
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary">
        {selectable ? <span>{dict.mapTapHint}</span> : <span />}
        <span className="text-[11px] text-ink-muted">
          {engine === 'google' ? dict.mapEngineGoogle : dict.mapEngineLeafletFallback}
        </span>
      </div>
    </div>
  );
}

export const OperationalMap = MapContainer;
