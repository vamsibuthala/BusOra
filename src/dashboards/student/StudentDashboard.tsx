import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Bus as BusIcon,
  Clock,
  Compass,
  Gauge,
  LocateFixed,
  MapPin,
  Navigation,
  RefreshCw,
} from 'lucide-react';
import { LeafletMap } from '../../components/LeafletMap';
import { PwaInstallBanner } from '../../components/PwaInstallBanner';
import { useAuth } from '../../context/AuthContext';
import { AppShell, type NavItem } from '../../layouts/AppShell';
import {
  fetchBusNotifications,
  fetchLatestTripForBus,
  fetchLiveLocationsForTrip,
  fetchMyBusOverview,
  fetchRoutes,
  subscribeToBusRealtime,
} from '../../services/busoraService';
import type {
  BusNotification,
  BusOverview,
  GpsCoordinate,
  LearnedRoute,
  Trip,
} from '../../types/database';
import { formatDurationMinutes, formatRelativeTime } from '../../utils/geo';
import { calculateBusEta } from '../../utils/routeLearning';

export function StudentDashboard() {
  const { profile, student, logout } = useAuth();
  const [activeNav, setActiveNav] = useState<'map' | 'eta' | 'alerts'>('map');
  const [overview, setOverview] = useState<BusOverview | null>(null);
  const [latestTrip, setLatestTrip] = useState<Trip | null>(null);
  const [routes, setRoutes] = useState<LearnedRoute[]>([]);
  const [trail, setTrail] = useState<GpsCoordinate[]>([]);
  const [notifications, setNotifications] = useState<BusNotification[]>([]);
  const [livePos, setLivePos] = useState<{
    lat: number;
    lng: number;
    speed: number;
    recordedAt: string;
  } | null>(null);
  const [studentPos, setStudentPos] = useState<{ lat: number; lng: number } | null>(null);
  const [studentLocStatus, setStudentLocStatus] = useState<'idle' | 'requesting' | 'active' | 'denied'>('idle');
  const studentWatchRef = useRef<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [nowTick, setNowTick] = useState(Date.now());

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const bus = await fetchMyBusOverview();
      setOverview(bus);
      if (bus) {
        const [trip, busRoutes, alerts] = await Promise.all([
          fetchLatestTripForBus(bus.bus_id),
          fetchRoutes(bus.bus_id),
          fetchBusNotifications(bus.bus_id),
        ]);
        setLatestTrip(trip);
        setRoutes(busRoutes);
        setNotifications(alerts);

        if (bus.last_latitude !== null && bus.last_longitude !== null) {
          setLivePos({
            lat: bus.last_latitude,
            lng: bus.last_longitude,
            speed: bus.last_speed ?? 0,
            recordedAt: bus.last_location_at ?? new Date().toISOString(),
          });
        }

        if (trip && trip.trip_status === 'in_progress') {
          const pts = await fetchLiveLocationsForTrip(trip.id);
          setTrail(pts.map((p) => ({ lat: p.latitude, lng: p.longitude, speed: p.speed })));
        } else {
          setTrail([]);
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Periodic tick to detect stale GPS connection (>30s without updates)
  useEffect(() => {
    const timer = window.setInterval(() => setNowTick(Date.now()), 5000);
    return () => window.clearInterval(timer);
  }, []);

  const enableStudentLocation = useCallback(() => {
    if (!navigator.geolocation) {
      setStudentLocStatus('denied');
      return;
    }
    setStudentLocStatus('requesting');
    if (studentWatchRef.current !== null) {
      navigator.geolocation.clearWatch(studentWatchRef.current);
    }
    studentWatchRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        setStudentPos({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setStudentLocStatus('active');
      },
      () => {
        setStudentLocStatus('denied');
      },
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 15000 }
    );
  }, []);

  // Automatically request student's location when tracking opens so distance/ETA can compute
  useEffect(() => {
    enableStudentLocation();
    return () => {
      if (studentWatchRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(studentWatchRef.current);
      }
    };
  }, [enableStudentLocation]);

  // Subscribe to bus-specific Realtime channel
  useEffect(() => {
    if (!overview?.bus_id) return;
    const channel = subscribeToBusRealtime(overview.bus_id, {
      onLocationBroadcast: (loc) => {
        setLivePos({
          lat: loc.latitude,
          lng: loc.longitude,
          speed: loc.speed ?? 0,
          recordedAt: loc.recorded_at || new Date().toISOString(),
        });
        setTrail((prev) => [...prev.slice(-199), { lat: loc.latitude, lng: loc.longitude, speed: loc.speed }]);
      },
      onLocationDbInsert: (loc) => {
        setLivePos({
          lat: loc.latitude,
          lng: loc.longitude,
          speed: loc.speed ?? 0,
          recordedAt: loc.recorded_at,
        });
      },
      onTripChange: (trip) => {
        setLatestTrip(trip);
        if (trip.trip_status === 'completed') {
          loadData();
        }
      },
      onNotificationInsert: (n) => {
        setNotifications((prev) => [n, ...prev.slice(0, 19)]);
      },
      onRouteInsert: (r) => {
        setRoutes((prev) => [r, ...prev]);
      },
    });

    return () => {
      channel.unsubscribe();
    };
  }, [overview?.bus_id, loadData]);

  const tripStatusLabel = useMemo(() => {
    if (!latestTrip) return 'NOT STARTED';
    if (latestTrip.trip_status === 'in_progress') return 'IN PROGRESS';
    if (latestTrip.trip_status === 'completed') return 'COMPLETED';
    return 'NOT STARTED';
  }, [latestTrip]);

  const activeRoute = useMemo(() => {
    if (latestTrip?.route_id) {
      return routes.find((r) => r.id === latestTrip.route_id) ?? routes[0] ?? null;
    }
    return routes[0] ?? null;
  }, [latestTrip, routes]);

  const eta = useMemo(() => {
    if (!livePos || tripStatusLabel !== 'IN PROGRESS') return null;
    return calculateBusEta({
      currentLat: livePos.lat,
      currentLng: livePos.lng,
      currentSpeedKmh: livePos.speed,
      route: activeRoute,
      studentLocation: studentPos,
      historicalAvgSpeedKmh: activeRoute?.avg_speed ?? latestTrip?.average_speed,
    });
  }, [livePos, tripStatusLabel, activeRoute, studentPos, latestTrip]);

  const isGpsStale = useMemo(() => {
    if (tripStatusLabel !== 'IN PROGRESS' || !livePos?.recordedAt) return false;
    return nowTick - new Date(livePos.recordedAt).getTime() > 35000;
  }, [tripStatusLabel, livePos, nowTick]);

  const navItems: NavItem[] = [
    { id: 'map', label: 'Live Map', icon: <MapPin className="h-4 w-4" /> },
    { id: 'eta', label: 'ETA & Route', icon: <Compass className="h-4 w-4" /> },
    { id: 'alerts', label: 'Alerts', icon: <Bell className="h-4 w-4" /> },
  ];

  const startCoord = activeRoute?.coordinates?.[0];
  const endCoord = activeRoute?.coordinates?.[activeRoute.coordinates.length - 1];

  return (
    <AppShell
      profile={profile}
      onLogout={logout}
      navItems={navItems}
      activeNav={activeNav}
      onSelectNav={(id) => setActiveNav(id as 'map' | 'eta' | 'alerts')}
    >
      <div className="space-y-4">
        <PwaInstallBanner />

        {loading && !overview ? (
          <div className="card p-8 text-center text-sm text-slate-500">
            Loading your assigned bus tracker...
          </div>
        ) : !overview ? (
          <div className="card p-8 text-center">
            <BusIcon className="mx-auto h-10 w-10 text-slate-300" />
            <h2 className="mt-3 text-lg font-bold text-navy-900">No Bus Assigned</h2>
            <p className="mt-1 text-xs text-slate-500">
              Roll Number {student?.roll_number} is not currently assigned to an active bus group.
              Please contact your transport administrator.
            </p>
          </div>
        ) : (
          <>
            {/* Top Bus Summary Card */}
            <div className="rounded-3xl bg-gradient-to-r from-navy-900 to-navy-800 p-5 text-white shadow-card">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-display text-2xl font-bold">{overview.bus_number}</span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        tripStatusLabel === 'IN PROGRESS'
                          ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/40'
                          : tripStatusLabel === 'COMPLETED'
                          ? 'bg-sky-500/20 text-sky-200 ring-1 ring-sky-400/30'
                          : 'bg-white/10 text-slate-300'
                      }`}
                    >
                      {tripStatusLabel}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-300">
                    Driver: <strong className="text-white">{overview.driver_name}</strong> &middot;{' '}
                    Reg: {overview.registration_number}
                  </p>
                  {student && (
                    <p className="mt-0.5 text-[11px] text-sky-300">
                      Student Group: {student.roll_number} ({student.department} &middot;{' '}
                      {student.academic_year})
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={enableStudentLocation}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                      studentLocStatus === 'active'
                        ? 'bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/30'
                        : 'bg-sky-500 text-white hover:bg-sky-400'
                    }`}
                  >
                    <LocateFixed className="h-3.5 w-3.5" />
                    {studentLocStatus === 'active'
                      ? 'My Location Active'
                      : studentLocStatus === 'requesting'
                      ? 'Locating...'
                      : 'Use My Location for ETA'}
                  </button>
                  <button
                    type="button"
                    onClick={loadData}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-2 text-xs font-semibold text-white hover:bg-white/20"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Refresh
                  </button>
                </div>
              </div>
            </div>

            {isGpsStale && (
              <div className="flex items-start gap-2.5 rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <div>
                  <p className="font-bold">Live GPS Connection Interrupted</p>
                  <p className="mt-0.5">
                    No new coordinates received recently. Last GPS update:{' '}
                    <strong>{formatRelativeTime(livePos?.recordedAt)}</strong> (
                    {livePos?.recordedAt
                      ? new Date(livePos.recordedAt).toLocaleTimeString()
                      : 'Unknown'}
                    ).
                  </p>
                </div>
              </div>
            )}

            {/* Metrics Grid */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="card p-4">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Current Speed</span>
                  <Gauge className="h-4 w-4 text-sky-500" />
                </div>
                <p className="mt-2 font-display text-2xl font-bold text-navy-900">
                  {tripStatusLabel === 'IN PROGRESS' ? `${(livePos?.speed ?? 0).toFixed(1)}` : '0.0'}
                  <span className="ml-1 text-xs font-medium text-slate-500">km/h</span>
                </p>
              </div>

              <div className="card p-4">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>ETA (Estimate)</span>
                  <Clock className="h-4 w-4 text-emerald-500" />
                </div>
                <p className="mt-2 font-display text-2xl font-bold text-navy-900">
                  {eta
                    ? eta.arrivingNow
                      ? 'Arriving'
                      : formatDurationMinutes(eta.estimatedMinutes)
                    : '--'}
                </p>
                <p className="text-[10px] text-slate-400">
                  {eta
                    ? `~${new Date(eta.etaIso).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })} · ${
                        eta.targetType === 'student_location' ? 'To your location' : 'To destination'
                      }`
                    : tripStatusLabel === 'IN PROGRESS'
                    ? 'Tap "Use My Location for ETA"'
                    : 'Waiting for trip start'}
                </p>
              </div>

              <div className="card p-4">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Distance Away</span>
                  <Navigation className="h-4 w-4 text-navy-700" />
                </div>
                <p className="mt-2 font-display text-2xl font-bold text-navy-900">
                  {eta ? `${eta.remainingDistanceKm.toFixed(1)}` : '--'}
                  <span className="ml-1 text-xs font-medium text-slate-500">km</span>
                </p>
                <p className="text-[10px] text-slate-400">
                  {eta ? `At ~${eta.effectiveSpeedKmh} km/h avg` : 'Bus to your location'}
                </p>
              </div>

              <div className="card p-4">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Last GPS Update</span>
                  <MapPin className="h-4 w-4 text-sky-500" />
                </div>
                <p className="mt-2 text-sm font-bold text-navy-900">
                  {formatRelativeTime(livePos?.recordedAt ?? overview.last_location_at)}
                </p>
                <p className="text-[10px] text-slate-400">
                  {livePos?.recordedAt
                    ? new Date(livePos.recordedAt).toLocaleTimeString()
                    : 'Waiting for driver'}
                </p>
              </div>
            </div>

            {/* Map Panel */}
            {(activeNav === 'map' || activeNav === 'eta') && (
              <div className="grid gap-4 lg:grid-cols-3">
                <div className="card p-3 lg:col-span-2">
                  <LeafletMap
                    busPosition={
                      livePos
                        ? {
                            lat: livePos.lat,
                            lng: livePos.lng,
                            speed: livePos.speed,
                            label: overview.bus_number,
                          }
                        : null
                    }
                    studentPosition={studentPos}
                    liveTrail={trail}
                    routes={routes}
                    highlightedRouteId={activeRoute?.id ?? null}
                    isLive={tripStatusLabel === 'IN PROGRESS'}
                    heightClass="h-80 sm:h-[430px]"
                  />
                </div>

                <div className="card space-y-4 p-5">
                  <div>
                    <h3 className="text-sm font-bold text-navy-900">Learned Route Details</h3>
                    <p className="text-xs text-slate-500">
                      {activeRoute
                        ? `${activeRoute.route_name} (${activeRoute.total_distance.toFixed(2)} km)`
                        : 'No learned route saved for this bus yet. The first completed trip will record it automatically.'}
                    </p>
                  </div>

                  {activeRoute && startCoord && endCoord && (
                    <div className="space-y-2.5 rounded-2xl bg-slate-50 p-3.5 text-xs">
                      <div>
                        <span className="font-semibold text-emerald-700">Starting Location</span>
                        <p className="text-slate-600">
                          {startCoord.lat.toFixed(5)}, {startCoord.lng.toFixed(5)}
                        </p>
                      </div>
                      <div>
                        <span className="font-semibold text-red-600">Destination</span>
                        <p className="text-slate-600">
                          {endCoord.lat.toFixed(5)}, {endCoord.lng.toFixed(5)}
                        </p>
                      </div>
                      {eta && (
                        <div>
                          <div className="flex justify-between text-[11px] font-semibold text-navy-800">
                            <span>Estimated Route Progress</span>
                            <span>{eta.progressPercent}%</span>
                          </div>
                          <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                            <div
                              className="h-full rounded-full bg-sky-500 transition-all"
                              style={{ width: `${eta.progressPercent}%` }}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {routes.length > 1 && (
                    <div>
                      <h4 className="text-xs font-bold text-navy-900">
                        Known Routes for {overview.bus_number} ({routes.length})
                      </h4>
                      <ul className="mt-2 space-y-1.5">
                        {routes.map((r) => (
                          <li
                            key={r.id}
                            className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-xs"
                          >
                            <span className="font-medium text-navy-900">{r.route_name}</span>
                            <span className="text-slate-500">{r.total_distance.toFixed(1)} km</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Notifications Feed */}
            {(activeNav === 'alerts' || activeNav === 'map') && (
              <div className="card p-5">
                <div className="flex items-center justify-between">
                  <h3 className="flex items-center gap-2 text-sm font-bold text-navy-900">
                    <Bell className="h-4 w-4 text-sky-500" />
                    Bus Notifications ({overview.bus_number})
                  </h3>
                </div>
                {notifications.length === 0 ? (
                  <p className="mt-3 text-xs text-slate-500">No notifications yet for this bus.</p>
                ) : (
                  <ul className="mt-3 space-y-2">
                    {notifications.map((n) => (
                      <li
                        key={n.id}
                        className="flex items-start justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-xs"
                      >
                        <div>
                          <span className="font-semibold text-navy-900">{n.message}</span>
                          <p className="mt-0.5 text-[11px] uppercase tracking-wide text-slate-400">
                            {n.notification_type.replace('_', ' ')}
                          </p>
                        </div>
                        <span className="shrink-0 text-[11px] text-slate-400">
                          {formatRelativeTime(n.created_at)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
