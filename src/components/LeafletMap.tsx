import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { Crosshair, Navigation } from 'lucide-react';
import type { GpsCoordinate, LearnedRoute } from '../types/database';

interface LeafletMapProps {
  busPosition?: { lat: number; lng: number; speed?: number; label?: string } | null;
  studentPosition?: { lat: number; lng: number } | null;
  liveTrail?: GpsCoordinate[];
  routes?: LearnedRoute[];
  highlightedRouteId?: string | null;
  heightClass?: string;
  isLive?: boolean;
}

const DEFAULT_CENTER: [number, number] = [13.45, 79.12];

export function LeafletMap({
  busPosition,
  studentPosition,
  liveTrail = [],
  routes = [],
  highlightedRouteId,
  heightClass = 'h-72 sm:h-96',
  isLive = false,
}: LeafletMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layersRef = useRef<L.LayerGroup | null>(null);
  const busMarkerRef = useRef<L.Marker | null>(null);
  const studentMarkerRef = useRef<L.CircleMarker | null>(null);
  const hasFittedRef = useRef(false);
  const [followBus, setFollowBus] = useState(true);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: DEFAULT_CENTER,
      zoom: 13,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    map.on('dragstart', () => {
      setFollowBus(false);
    });

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layersRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layersRef.current = null;
      busMarkerRef.current = null;
      studentMarkerRef.current = null;
      hasFittedRef.current = false;
    };
  }, []);

  // Render routes, start/destination markers, and live trail
  useEffect(() => {
    const map = mapRef.current;
    const group = layersRef.current;
    if (!map || !group) return;

    group.clearLayers();
    const boundsPoints: [number, number][] = [];

    routes.forEach((route, idx) => {
      if (!route.coordinates || route.coordinates.length < 2) return;
      const isHighlighted = highlightedRouteId ? route.id === highlightedRouteId : idx === 0;
      const latLngs: [number, number][] = route.coordinates.map((c) => [c.lat, c.lng]);
      boundsPoints.push(...latLngs);

      L.polyline(latLngs, {
        color: isHighlighted ? '#0ea5e9' : '#64748b',
        weight: isHighlighted ? 5 : 3,
        opacity: isHighlighted ? 0.92 : 0.45,
        dashArray: isHighlighted ? undefined : '6 6',
      })
        .bindPopup(
          `<div style="font-size:12px;"><strong>${route.route_name}</strong><br/>${route.total_distance.toFixed(2)} km &middot; ${route.direction}</div>`
        )
        .addTo(group);

      if (isHighlighted) {
        const startPt = latLngs[0];
        const endPt = latLngs[latLngs.length - 1];

        L.circleMarker(startPt, {
          radius: 7,
          color: '#ffffff',
          weight: 2,
          fillColor: '#10b981',
          fillOpacity: 1,
        })
          .bindTooltip('Start', { direction: 'top' })
          .addTo(group);

        L.circleMarker(endPt, {
          radius: 7,
          color: '#ffffff',
          weight: 2,
          fillColor: '#ef4444',
          fillOpacity: 1,
        })
          .bindTooltip('Destination', { direction: 'top' })
          .addTo(group);
      }
    });

    if (liveTrail.length >= 2) {
      const trailLatLngs: [number, number][] = liveTrail.map((p) => [p.lat, p.lng]);
      boundsPoints.push(...trailLatLngs);
      L.polyline(trailLatLngs, {
        color: '#0b1f4d',
        weight: 4,
        opacity: 0.9,
      }).addTo(group);

      if (routes.length === 0) {
        L.circleMarker(trailLatLngs[0], {
          radius: 6,
          color: '#ffffff',
          weight: 2,
          fillColor: '#10b981',
          fillOpacity: 1,
        })
          .bindTooltip('Trip Start')
          .addTo(group);
      }
    }

    if (busPosition) {
      boundsPoints.push([busPosition.lat, busPosition.lng]);
    }
    if (studentPosition) {
      boundsPoints.push([studentPosition.lat, studentPosition.lng]);
    }

    if (!hasFittedRef.current && boundsPoints.length > 0) {
      const bounds = L.latLngBounds(boundsPoints);
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 15 });
      hasFittedRef.current = true;
    }
  }, [routes, highlightedRouteId, liveTrail, busPosition, studentPosition]);

  // Render student position marker when available
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!studentPosition) {
      if (studentMarkerRef.current) {
        studentMarkerRef.current.remove();
        studentMarkerRef.current = null;
      }
      return;
    }

    if (!studentMarkerRef.current) {
      studentMarkerRef.current = L.circleMarker([studentPosition.lat, studentPosition.lng], {
        radius: 8,
        color: '#ffffff',
        weight: 3,
        fillColor: '#10b981',
        fillOpacity: 1,
      })
        .bindTooltip('Your Location', { direction: 'top' })
        .addTo(map);
    } else {
      studentMarkerRef.current.setLatLng([studentPosition.lat, studentPosition.lng]);
    }
  }, [studentPosition]);

  // Update moving bus marker smoothly and pan surroundings when Follow Bus is active
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!busPosition) {
      if (busMarkerRef.current) {
        busMarkerRef.current.remove();
        busMarkerRef.current = null;
      }
      return;
    }

    const iconHtml = `
      <div style="position:relative;display:flex;align-items:center;justify-content:center;width:40px;height:40px;">
        ${
          isLive
            ? '<span style="position:absolute;inset:0;border-radius:9999px;background:rgba(14,165,233,0.35);animation:ping 1.6s cubic-bezier(0,0,0.2,1) infinite;"></span>'
            : ''
        }
        <div style="width:32px;height:32px;border-radius:9999px;background:#0b1f4d;border:3px solid #38bdf8;display:flex;align-items:center;justify-content:center;color:#ffffff;font-weight:800;font-size:13px;box-shadow:0 4px 12px rgba(6,15,38,0.45);">
          B
        </div>
      </div>
    `;

    const busIcon = L.divIcon({
      html: iconHtml,
      className: 'busora-bus-marker',
      iconSize: [40, 40],
      iconAnchor: [20, 20],
    });

    if (!busMarkerRef.current) {
      busMarkerRef.current = L.marker([busPosition.lat, busPosition.lng], { icon: busIcon }).addTo(map);
      if (!hasFittedRef.current) {
        map.setView([busPosition.lat, busPosition.lng], 15);
        hasFittedRef.current = true;
      }
    } else {
      busMarkerRef.current.setLatLng([busPosition.lat, busPosition.lng]);
      busMarkerRef.current.setIcon(busIcon);
      if (isLive && followBus) {
        map.panTo([busPosition.lat, busPosition.lng], { animate: true, duration: 0.7 });
      }
    }

    const speedText = typeof busPosition.speed === 'number' ? `${busPosition.speed.toFixed(1)} km/h` : '';
    busMarkerRef.current.bindPopup(
      `<div style="font-size:12px;"><strong>${busPosition.label || 'College Bus'}</strong>${
        speedText ? `<br/>Speed: ${speedText}` : ''
      }</div>`
    );
  }, [busPosition, isLive, followBus]);

  const handleRecenter = () => {
    const map = mapRef.current;
    if (!map) return;
    setFollowBus(true);
    if (busPosition) {
      map.flyTo([busPosition.lat, busPosition.lng], 15, { duration: 0.6 });
      return;
    }
    if (studentPosition) {
      map.flyTo([studentPosition.lat, studentPosition.lng], 15, { duration: 0.6 });
      return;
    }
    const targetRoute = routes.find((r) => r.id === highlightedRouteId) ?? routes[0];
    if (targetRoute && targetRoute.coordinates.length > 0) {
      const bounds = L.latLngBounds(targetRoute.coordinates.map((c) => [c.lat, c.lng]));
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 15 });
    }
  };

  return (
    <div className={`relative w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 ${heightClass}`}>
      <div ref={containerRef} className="h-full w-full" />
      <div className="absolute bottom-3 right-3 z-[400] flex items-center gap-2">
        {isLive && busPosition && (
          <button
            type="button"
            onClick={() => setFollowBus((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold shadow-md backdrop-blur active:scale-95 ${
              followBus
                ? 'border-sky-500 bg-navy-800/95 text-white'
                : 'border-slate-200 bg-white/95 text-navy-800'
            }`}
          >
            <Navigation className="h-3.5 w-3.5 text-sky-400" />
            {followBus ? 'Following Bus' : 'Follow Bus'}
          </button>
        )}
        <button
          type="button"
          onClick={handleRecenter}
          title="Recenter map"
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white/95 px-3 py-2 text-xs font-semibold text-navy-800 shadow-md backdrop-blur hover:bg-white active:scale-95"
        >
          <Crosshair className="h-3.5 w-3.5 text-sky-600" />
          Center
        </button>
      </div>
    </div>
  );
}
