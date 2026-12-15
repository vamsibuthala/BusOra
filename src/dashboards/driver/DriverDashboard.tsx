import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import {
  AlertTriangle,
  Bell,
  Bus as BusIcon,
  CheckCircle2,
  Compass,
  Download,
  Gauge,
  Navigation,
  Pause,
  Play,
  Radio,
  ShieldCheck,
  Square,
  Trash2,
} from 'lucide-react';
import { GpsPermissionModal } from '../../components/GpsPermissionModal';
import { LeafletMap } from '../../components/LeafletMap';
import { PwaInstallBanner } from '../../components/PwaInstallBanner';
import { useAuth } from '../../context/AuthContext';
import { AppShell, type NavItem } from '../../layouts/AppShell';
import {
  clearOfflinePoints,
  enqueueOfflinePoint,
  isNativeBackgroundGpsAvailable,
  readOfflinePoints,
  startNativeBackgroundWatcher,
  stopNativeBackgroundWatcher,
  type GpsReading,
} from '../../services/backgroundLocation';
import {
  deleteRoute,
  fetchActiveTripForBus,
  fetchLiveLocationsForTrip,
  fetchMyBusOverview,
  fetchRoutes,
  fetchTrips,
  finalizeDriverTrip,
  pushDriverLocation,
  sendBusNotification,
  startDriverTrip,
} from '../../services/busoraService';
import { supabase } from '../../services/supabaseClient';
import type { BusOverview, GpsCoordinate, LearnedRoute, Trip } from '../../types/database';
import { computeSpeedKmh, haversineDistanceMeters } from '../../utils/geo';
import { computePathDistanceKm } from '../../utils/routeLearning';

export function DriverDashboard() {
  const { profile, driver, logout } = useAuth();
  const [activeNav, setActiveNav] = useState<'drive' | 'routes' | 'alerts'>('drive');
  const [overview, setOverview] = useState<BusOverview | null>(null);
  const [activeTrip, setActiveTrip] = useState<Trip | null>(null);
  const [routes, setRoutes] = useState<LearnedRoute[]>([]);
  const [recentTrips, setRecentTrips] = useState<Trip[]>([]);
  const [recordedPoints, setRecordedPoints] = useState<GpsCoordinate[]>([]);
  const [currentSpeed, setCurrentSpeed] = useState(0);
  const [maxSpeed, setMaxSpeed] = useState(0);
  const [gpsAccuracy, setGpsAccuracy] = useState<number | null>(null);
  const [gpsStatus, setGpsStatus] = useState<'standby' | 'requesting' | 'tracking' | 'paused' | 'error'>('standby');
  const [gpsManualPaused, setGpsManualPaused] = useState(false);
  const [showPermissionModal, setShowPermissionModal] = useState(false);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [bannerMsg, setBannerMsg] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);

  const watchIdRef = useRef<number | null>(null);
  const nativeWatcherIdRef = useRef<string | null>(null);
  const heartbeatRef = useRef<number | null>(null);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const lastSavedRef = useRef<{ lat: number; lng: number; timeMs: number } | null>(null);
  const recordedPointsRef = useRef<GpsCoordinate[]>([]);
  const isNativeGps = isNativeBackgroundGpsAvailable();

  const loadDriverWorkspace = useCallback(async () => {
    const bus = await fetchMyBusOverview();
    setOverview(bus);
    if (!bus) return;

    const [runningTrip, busRoutes, tripsList] = await Promise.all([
      fetchActiveTripForBus(bus.bus_id),
      fetchRoutes(bus.bus_id),
      fetchTrips(bus.bus_id),
    ]);

    setActiveTrip(runningTrip);
    setRoutes(busRoutes);
    setRecentTrips(tripsList);

    if (runningTrip) {
      const existingPts = await fetchLiveLocationsForTrip(runningTrip.id);
      const mapped = existingPts.map((p) => ({
        lat: p.latitude,
        lng: p.longitude,
        speed: p.speed,
        accuracy: p.accuracy ?? undefined,
        timestamp: p.recorded_at,
      }));
      recordedPointsRef.current = mapped;
      setRecordedPoints(mapped);
    }
  }, []);

  useEffect(() => {
    loadDriverWorkspace();
  }, [loadDriverWorkspace]);

  // Set up broadcast channel while on driver dashboard
  useEffect(() => {
    if (!overview?.bus_id) return;
    const channel = supabase.channel(`bus-tracking:${overview.bus_id}`);
    channel.subscribe();
    channelRef.current = channel;
    return () => {
      channel.unsubscribe();
      channelRef.current = null;
    };
  }, [overview?.bus_id]);

  const stopAllGpsTrackers = useCallback(async () => {
    if (watchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    if (heartbeatRef.current !== null) {
      window.clearInterval(heartbeatRef.current);
      heartbeatRef.current = null;
    }
    if (nativeWatcherIdRef.current) {
      await stopNativeBackgroundWatcher(nativeWatcherIdRef.current);
      nativeWatcherIdRef.current = null;
    }
    await wakeLockRef.current?.release().catch(() => undefined);
    wakeLockRef.current = null;
    setWakeLockActive(false);
  }, []);

  // Clean up GPS watchers and Wake Lock on unmount
  useEffect(() => {
    return () => {
      stopAllGpsTrackers();
    };
  }, [stopAllGpsTrackers]);

  const acquireWakeLock = useCallback(async () => {
    try {
      const nav = navigator as Navigator & {
        wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
      };
      if (nav.wakeLock && document.visibilityState === 'visible') {
        wakeLockRef.current = await nav.wakeLock.request('screen');
        setWakeLockActive(true);
      }
    } catch {
      setWakeLockActive(false);
    }
  }, []);

  const flushOfflineQueue = useCallback(async (tripId: string, busId: string) => {
    const queued = readOfflinePoints(tripId);
    if (queued.length === 0) return;
    try {
      for (const pt of queued) {
        await pushDriverLocation({
          busId,
          tripId,
          latitude: pt.lat,
          longitude: pt.lng,
          speed: pt.speed ?? 0,
          accuracy: pt.accuracy ?? 15,
          channel: channelRef.current,
        });
      }
      clearOfflinePoints(tripId);
    } catch {
      // Keep remaining points queued until network stabilizes
    }
  }, []);

  const processIncomingReading = useCallback(
    async (tripId: string, busId: string, reading: GpsReading) => {
      const { latitude, longitude, accuracy, speedMps, timestampMs } = reading;
      const timestamp = new Date(timestampMs || Date.now()).toISOString();
      setGpsAccuracy(Math.round(accuracy));

      if (accuracy > 75) return;

      const prevPoint =
        recordedPointsRef.current[recordedPointsRef.current.length - 1] ?? null;
      const speedKmh = computeSpeedKmh(
        prevPoint,
        { lat: latitude, lng: longitude, timestamp },
        speedMps
      );

      setCurrentSpeed(speedKmh);
      setMaxSpeed((prev) => Math.max(prev, speedKmh));

      const nowMs = Date.now();
      const lastSaved = lastSavedRef.current;
      const movedM = lastSaved
        ? haversineDistanceMeters(lastSaved, { lat: latitude, lng: longitude })
        : Infinity;

      if (!lastSaved || nowMs - lastSaved.timeMs >= 4000 || movedM >= 12) {
        lastSavedRef.current = { lat: latitude, lng: longitude, timeMs: nowMs };
        const newPt: GpsCoordinate = {
          lat: latitude,
          lng: longitude,
          speed: speedKmh,
          accuracy,
          timestamp,
        };
        recordedPointsRef.current = [...recordedPointsRef.current, newPt];
        setRecordedPoints(recordedPointsRef.current);

        try {
          await pushDriverLocation({
            busId,
            tripId,
            latitude,
            longitude,
            speed: speedKmh,
            accuracy,
            channel: channelRef.current,
          });
          await flushOfflineQueue(tripId, busId);
        } catch {
          enqueueOfflinePoint(tripId, newPt);
        }
      }
    },
    [flushOfflineQueue]
  );

  const startWatchingGps = useCallback(
    async (tripId: string, busId: string, busNumber?: string) => {
      await stopAllGpsTrackers();
      setGpsManualPaused(false);
      setGpsStatus('tracking');

      if (isNativeBackgroundGpsAvailable()) {
        try {
          const watcherId = await startNativeBackgroundWatcher(
            busNumber || 'Bus',
            (reading) => {
              processIncomingReading(tripId, busId, reading);
            },
            (msg) => {
              setGpsStatus('error');
              setBannerMsg({ type: 'error', text: msg });
            }
          );
          if (watcherId) {
            nativeWatcherIdRef.current = watcherId;
            return;
          }
        } catch {
          // Fall back to web geolocation below
        }
      }

      if (!navigator.geolocation) {
        setGpsStatus('error');
        setBannerMsg({ type: 'error', text: 'Geolocation is not supported by this browser.' });
        return;
      }

      await acquireWakeLock();

      watchIdRef.current = navigator.geolocation.watchPosition(
        (pos) => {
          processIncomingReading(tripId, busId, {
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracy: pos.coords.accuracy,
            speedMps: pos.coords.speed,
            timestampMs: pos.timestamp || Date.now(),
          });
        },
        (err) => {
          setGpsStatus('error');
          setBannerMsg({
            type: 'error',
            text: `GPS error (${err.code}): ${err.message}. Ensure location permission is enabled.`,
          });
        },
        {
          enableHighAccuracy: true,
          maximumAge: 3000,
          timeout: 15000,
        }
      );

      // Heartbeat poll while visible so stalled browser watchers recover automatically
      heartbeatRef.current = window.setInterval(() => {
        if (document.visibilityState === 'visible' && navigator.geolocation) {
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              processIncomingReading(tripId, busId, {
                latitude: pos.coords.latitude,
                longitude: pos.coords.longitude,
                accuracy: pos.coords.accuracy,
                speedMps: pos.coords.speed,
                timestampMs: pos.timestamp || Date.now(),
              });
            },
            () => undefined,
            { enableHighAccuracy: true, maximumAge: 3000, timeout: 10000 }
          );
        }
      }, 7000);
    },
    [acquireWakeLock, processIncomingReading, stopAllGpsTrackers]
  );

  // Resume watching if an active trip was already running when page loaded
  useEffect(() => {
    if (
      activeTrip &&
      overview?.bus_id &&
      !gpsManualPaused &&
      watchIdRef.current === null &&
      nativeWatcherIdRef.current === null
    ) {
      startWatchingGps(activeTrip.id, overview.bus_id, overview.bus_number);
    }
  }, [activeTrip, overview?.bus_id, overview?.bus_number, gpsManualPaused, startWatchingGps]);

  // Auto-reacquire Wake Lock and flush offline GPS points when tab becomes visible again
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && activeTrip && !gpsManualPaused && overview) {
        acquireWakeLock();
        flushOfflineQueue(activeTrip.id, overview.bus_id);
        if (!isNativeBackgroundGpsAvailable() && navigator.geolocation) {
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              processIncomingReading(activeTrip.id, overview.bus_id, {
                latitude: pos.coords.latitude,
                longitude: pos.coords.longitude,
                accuracy: pos.coords.accuracy,
                speedMps: pos.coords.speed,
                timestampMs: pos.timestamp || Date.now(),
              });
            },
            () => undefined,
            { enableHighAccuracy: true, timeout: 10000 }
          );
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [activeTrip, gpsManualPaused, overview, acquireWakeLock, flushOfflineQueue, processIncomingReading]);

  const handleConfirmStartTrip = async () => {
    setShowPermissionModal(false);
    if (!overview || !driver) return;

    if (!navigator.geolocation) {
      setBannerMsg({ type: 'error', text: 'GPS Geolocation is unavailable in this browser.' });
      return;
    }

    setBusy(true);
    setGpsStatus('requesting');
    setBannerMsg(null);

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const { latitude, longitude, accuracy, speed } = pos.coords;
          const initSpeed = computeSpeedKmh(null, { lat: latitude, lng: longitude }, speed);
          const trip = await startDriverTrip({
            busId: overview.bus_id,
            driverId: driver.id,
            latitude,
            longitude,
            speed: initSpeed,
            accuracy: Math.round(accuracy),
          });

          const firstPt: GpsCoordinate = {
            lat: latitude,
            lng: longitude,
            speed: initSpeed,
            accuracy,
            timestamp: new Date().toISOString(),
          };
          recordedPointsRef.current = [firstPt];
          lastSavedRef.current = { lat: latitude, lng: longitude, timeMs: Date.now() };
          setRecordedPoints([firstPt]);
          setCurrentSpeed(initSpeed);
          setMaxSpeed(initSpeed);
          setGpsAccuracy(Math.round(accuracy));
          setActiveTrip(trip);

          await startWatchingGps(trip.id, overview.bus_id, overview.bus_number);
          setBannerMsg({
            type: 'success',
            text: 'Trip started! Live GPS tracking and automatic route recording are active.',
          });
        } catch (err) {
          setGpsStatus('error');
          setBannerMsg({
            type: 'error',
            text: err instanceof Error ? err.message : 'Unable to start trip.',
          });
        } finally {
          setBusy(false);
        }
      },
      (err) => {
        setBusy(false);
        setGpsStatus('error');
        setBannerMsg({
          type: 'error',
          text: `Location permission denied or unavailable: ${err.message}`,
        });
      },
      { enableHighAccuracy: true, timeout: 15000 }
    );
  };

  const handleToggleManualGps = async () => {
    if (!activeTrip || !overview) return;
    if (!gpsManualPaused) {
      await stopAllGpsTrackers();
      setGpsManualPaused(true);
      setGpsStatus('paused');
      setCurrentSpeed(0);
      setBannerMsg({
        type: 'info',
        text: 'GPS turned off manually. Tap Resume GPS anytime, or END TRIP to finish.',
      });
    } else {
      setBannerMsg({ type: 'info', text: 'Resuming live GPS tracking...' });
      await startWatchingGps(activeTrip.id, overview.bus_id, overview.bus_number);
    }
  };

  const handleEndTrip = async () => {
    if (!activeTrip) return;
    setBusy(true);
    setBannerMsg(null);

    await stopAllGpsTrackers();
    setGpsManualPaused(false);

    try {
      const offlineExtra = readOfflinePoints(activeTrip.id);
      const mergedPoints =
        offlineExtra.length > 0
          ? [...recordedPointsRef.current, ...offlineExtra]
          : recordedPointsRef.current;

      const result = await finalizeDriverTrip(activeTrip.id, mergedPoints);
      clearOfflinePoints(activeTrip.id);
      setActiveTrip(null);
      setGpsStatus('standby');
      setCurrentSpeed(0);
      recordedPointsRef.current = [];
      lastSavedRef.current = null;

      await loadDriverWorkspace();

      const routeNotice = result.isNewRoute && result.route
        ? `New route automatically learned: ${result.route.route_name}`
        : result.route
        ? `Matched existing route: ${result.route.route_name}`
        : 'Trip saved (journey too short to register a route).';

      setBannerMsg({
        type: 'success',
        text: `Trip ended (${result.stats.distanceKm.toFixed(2)} km). ${routeNotice}`,
      });
    } catch (err) {
      setBannerMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to finalize trip.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleQuickAlert = async (type: 'delay' | 'emergency' | 'info', msg: string) => {
    if (!overview) return;
    try {
      await sendBusNotification(overview.bus_id, type, msg);
      setBannerMsg({ type: 'info', text: `Notification sent to ${overview.bus_number} students.` });
    } catch (err) {
      setBannerMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to send alert.',
      });
    }
  };

  const distanceKm = useMemo(() => computePathDistanceKm(recordedPoints), [recordedPoints]);
  const avgSpeed = useMemo(() => {
    const moving = recordedPoints.map((p) => p.speed ?? 0).filter((s) => s > 0);
    if (moving.length === 0) return 0;
    return Number((moving.reduce((a, b) => a + b, 0) / moving.length).toFixed(1));
  }, [recordedPoints]);

  const currentPoint = recordedPoints[recordedPoints.length - 1] ?? null;

  const navItems: NavItem[] = [
    { id: 'drive', label: 'Drive', icon: <BusIcon className="h-4 w-4" /> },
    { id: 'routes', label: 'Routes', icon: <Compass className="h-4 w-4" /> },
    { id: 'alerts', label: 'Alerts', icon: <Bell className="h-4 w-4" /> },
  ];

  return (
    <AppShell
      profile={profile}
      onLogout={logout}
      navItems={navItems}
      activeNav={activeNav}
      onSelectNav={(id) => setActiveNav(id as 'drive' | 'routes' | 'alerts')}
    >
      <div className="space-y-4">
        <PwaInstallBanner />

        {driver?.account_status !== 'active' ? (
          <div className="card p-8 text-center">
            <AlertTriangle className="mx-auto h-10 w-10 text-amber-500" />
            <h2 className="mt-3 text-lg font-bold text-navy-900">Driver Account Inactive</h2>
            <p className="mt-1 text-xs text-slate-500">
              Your driver account is currently {driver?.account_status ?? 'inactive'}. Contact the
              admin to activate it.
            </p>
          </div>
        ) : !overview ? (
          <div className="card p-8 text-center">
            <BusIcon className="mx-auto h-10 w-10 text-slate-300" />
            <h2 className="mt-3 text-lg font-bold text-navy-900">No Bus Assigned</h2>
            <p className="mt-1 text-xs text-slate-500">
              You do not have an assigned bus yet. Please ask an administrator to assign you to a
              bus.
            </p>
          </div>
        ) : (
          <>
            {/* Driver Header Card */}
            <div className="rounded-3xl bg-gradient-to-r from-navy-900 to-navy-800 p-5 text-white shadow-card">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-display text-2xl font-bold">{overview.bus_number}</span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        activeTrip
                          ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/40'
                          : 'bg-white/10 text-slate-300'
                      }`}
                    >
                      <Radio className="h-3 w-3" />
                      {activeTrip ? 'TRIP IN PROGRESS' : 'IDLE / READY'}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-300">
                    {overview.registration_number} &middot; GPS:{' '}
                    <span className="font-semibold text-sky-300">
                      {gpsStatus === 'tracking'
                        ? `Active (±${gpsAccuracy ?? '--'}m)`
                        : gpsStatus === 'paused'
                        ? 'PAUSED (Manual)'
                        : gpsStatus.toUpperCase()}
                    </span>
                    {wakeLockActive && ' · Screen Awake'}
                  </p>
                </div>

                {/* Primary Start / Manual GPS Toggle / End Trip Action */}
                <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
                  {!activeTrip ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setShowPermissionModal(true)}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-6 py-3.5 text-sm font-extrabold text-white shadow-lg transition hover:bg-emerald-400 active:scale-[0.98] sm:w-auto"
                    >
                      <Play className="h-4 w-4 fill-current" />
                      START TRIP
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleToggleManualGps}
                        className={`inline-flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3.5 text-xs font-extrabold shadow-lg transition active:scale-[0.98] sm:w-auto ${
                          gpsManualPaused
                            ? 'bg-sky-500 text-white hover:bg-sky-400'
                            : 'bg-amber-400 text-navy-950 hover:bg-amber-300'
                        }`}
                      >
                        {gpsManualPaused ? (
                          <>
                            <Play className="h-4 w-4 fill-current" />
                            RESUME GPS
                          </>
                        ) : (
                          <>
                            <Pause className="h-4 w-4 fill-current" />
                            TURN OFF GPS
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleEndTrip}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-red-500 px-6 py-3.5 text-sm font-extrabold text-white shadow-lg transition hover:bg-red-400 active:scale-[0.98] sm:w-auto"
                      >
                        <Square className="h-4 w-4 fill-current" />
                        {busy ? 'FINALIZING ROUTE...' : 'END TRIP'}
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>

            {bannerMsg && (
              <div
                className={`flex items-start gap-2.5 rounded-2xl border p-3.5 text-xs font-medium ${
                  bannerMsg.type === 'success'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                    : bannerMsg.type === 'error'
                    ? 'border-red-200 bg-red-50 text-red-800'
                    : 'border-sky-200 bg-sky-50 text-navy-900'
                }`}
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{bannerMsg.text}</span>
              </div>
            )}

            {activeNav === 'drive' && (
              <>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="card p-4">
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span>Current Speed</span>
                      <Gauge className="h-4 w-4 text-sky-500" />
                    </div>
                    <p className="mt-2 font-display text-2xl font-bold text-navy-900">
                      {currentSpeed.toFixed(1)}{' '}
                      <span className="text-xs font-medium text-slate-500">km/h</span>
                    </p>
                  </div>
                  <div className="card p-4">
                    <span className="text-xs text-slate-500">Average Speed</span>
                    <p className="mt-2 font-display text-2xl font-bold text-navy-900">
                      {avgSpeed.toFixed(1)}{' '}
                      <span className="text-xs font-medium text-slate-500">km/h</span>
                    </p>
                  </div>
                  <div className="card p-4">
                    <span className="text-xs text-slate-500">Max Speed</span>
                    <p className="mt-2 font-display text-2xl font-bold text-navy-900">
                      {maxSpeed.toFixed(1)}{' '}
                      <span className="text-xs font-medium text-slate-500">km/h</span>
                    </p>
                  </div>
                  <div className="card p-4">
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span>Distance Recorded</span>
                      <Navigation className="h-4 w-4 text-emerald-500" />
                    </div>
                    <p className="mt-2 font-display text-2xl font-bold text-navy-900">
                      {distanceKm.toFixed(2)}{' '}
                      <span className="text-xs font-medium text-slate-500">km</span>
                    </p>
                    <p className="text-[10px] text-slate-400">{recordedPoints.length} GPS pts</p>
                  </div>
                </div>

                <div className="card p-3">
                  <LeafletMap
                    busPosition={
                      currentPoint
                        ? {
                            lat: currentPoint.lat,
                            lng: currentPoint.lng,
                            speed: currentSpeed,
                            label: overview.bus_number,
                          }
                        : overview.last_latitude && overview.last_longitude
                        ? {
                            lat: overview.last_latitude,
                            lng: overview.last_longitude,
                            speed: overview.last_speed ?? 0,
                            label: overview.bus_number,
                          }
                        : null
                    }
                    liveTrail={recordedPoints}
                    routes={routes}
                    isLive={Boolean(activeTrip)}
                    heightClass="h-80 sm:h-[420px]"
                  />
                </div>

                {isNativeGps ? (
                  <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-900">
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    <p>
                      <strong>Background GPS Active:</strong> Native Android background location
                      keeps GPS running even when the screen is locked or minimized, and stops
                      automatically on <strong>END TRIP</strong> or <strong>TURN OFF GPS</strong>.
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-col justify-between gap-3 rounded-2xl border border-sky-200 bg-sky-50 p-4 text-xs text-navy-900 sm:flex-row sm:items-center">
                    <div className="flex items-start gap-2.5">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
                      <p>
                        <strong>Background GPS Notice:</strong> In a browser tab, mobile OSes pause
                        GPS if the screen is locked or minimized. Install the{' '}
                        <strong>BUSORA Android Driver APK</strong> for continuous locked-screen &amp;
                        minimized background tracking until you tap <strong>END TRIP</strong> or{' '}
                        <strong>TURN OFF GPS</strong>.
                      </p>
                    </div>
                    <a
                      href="https://github.com/vamsibuthala/BusOra/releases/latest/download/busora-driver.apk"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-navy-800 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-navy-700"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download Android APK
                    </a>
                  </div>
                )}
              </>
            )}

            {activeNav === 'routes' && (
              <div className="grid gap-4 lg:grid-cols-2">
                <div className="card p-5">
                  <h3 className="text-sm font-bold text-navy-900">
                    Automatically Learned Routes ({routes.length})
                  </h3>
                  <p className="mt-1 text-xs text-slate-500">
                    New routes are saved automatically when you finish a trip.
                  </p>
                  {routes.length === 0 ? (
                    <p className="mt-4 text-xs text-slate-500">
                      Complete your first trip to automatically record a route.
                    </p>
                  ) : (
                    <ul className="mt-4 space-y-2.5">
                      {routes.map((r) => (
                        <li
                          key={r.id}
                          className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-navy-900">{r.route_name}</span>
                            <div className="flex items-center gap-2">
                              <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold uppercase text-sky-700">
                                {r.direction}
                              </span>
                              <button
                                type="button"
                                onClick={async () => {
                                  if (!window.confirm(`Delete learned route "${r.route_name}"?`)) {
                                    return;
                                  }
                                  try {
                                    await deleteRoute(r.id);
                                    setRoutes((prev) => prev.filter((item) => item.id !== r.id));
                                    setBannerMsg({
                                      type: 'info',
                                      text: `Deleted learned route "${r.route_name}".`,
                                    });
                                  } catch (err) {
                                    setBannerMsg({
                                      type: 'error',
                                      text:
                                        err instanceof Error
                                          ? err.message
                                          : 'Failed to delete route.',
                                    });
                                  }
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-50"
                                title="Delete learned route"
                              >
                                <Trash2 className="h-3 w-3" />
                                Delete
                              </button>
                            </div>
                          </div>
                          <p className="mt-1 text-slate-600">
                            {r.total_distance.toFixed(2)} km &middot; {r.trip_count} trips &middot;
                            Avg {r.avg_speed ?? 0} km/h
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="card p-5">
                  <h3 className="text-sm font-bold text-navy-900">Recent Trips</h3>
                  {recentTrips.length === 0 ? (
                    <p className="mt-4 text-xs text-slate-500">No trips recorded yet.</p>
                  ) : (
                    <ul className="mt-4 space-y-2">
                      {recentTrips.slice(0, 8).map((t) => (
                        <li
                          key={t.id}
                          className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3 py-2.5 text-xs"
                        >
                          <div>
                            <span className="font-semibold text-navy-900">
                              {new Date(t.start_time).toLocaleDateString()} &middot;{' '}
                              {new Date(t.start_time).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                            <p className="text-[11px] text-slate-500">
                              {t.distance.toFixed(2)} km &middot; Avg {t.average_speed.toFixed(1)}{' '}
                              km/h
                            </p>
                          </div>
                          <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-700">
                            {t.trip_status}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}

            {activeNav === 'alerts' && (
              <div className="card space-y-4 p-5">
                <h3 className="text-sm font-bold text-navy-900">
                  Notify Assigned Students ({overview.bus_number})
                </h3>
                <div className="grid gap-2.5 sm:grid-cols-3">
                  <button
                    type="button"
                    onClick={() =>
                      handleQuickAlert('delay', `${overview.bus_number} is delayed by 10–15 minutes due to traffic.`)
                    }
                    className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-left text-xs font-semibold text-amber-900 hover:bg-amber-100"
                  >
                    Report 10–15m Traffic Delay
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleQuickAlert('info', `${overview.bus_number} has departed from campus on schedule.`)
                    }
                    className="rounded-xl border border-sky-200 bg-sky-50 p-3 text-left text-xs font-semibold text-navy-900 hover:bg-sky-100"
                  >
                    Notify Departed On Time
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleQuickAlert('emergency', `${overview.bus_number} reported a vehicle issue. Alternate transport arranged.`)
                    }
                    className="rounded-xl border border-red-200 bg-red-50 p-3 text-left text-xs font-semibold text-red-800 hover:bg-red-100"
                  >
                    Report Breakdown / SOS
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      <GpsPermissionModal
        isOpen={showPermissionModal}
        onCancel={() => setShowPermissionModal(false)}
        onConfirm={handleConfirmStartTrip}
      />
    </AppShell>
  );
}
