import type { GpsCoordinate } from '../types/database';

interface NativeBackgroundWatcher {
  addWatcher: (
    options: {
      backgroundMessage?: string;
      backgroundTitle?: string;
      requestPermissions?: boolean;
      stale?: boolean;
      distanceFilter?: number;
    },
    callback: (
      location: {
        latitude: number;
        longitude: number;
        accuracy: number;
        speed: number | null;
        time: number | null;
      } | null,
      error?: { code?: string; message?: string }
    ) => void
  ) => Promise<string>;
  removeWatcher: (options: { id: string }) => Promise<void>;
}

interface CapacitorWindow extends Window {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    Plugins?: {
      BackgroundGeolocation?: NativeBackgroundWatcher;
    };
  };
}

export interface GpsReading {
  latitude: number;
  longitude: number;
  accuracy: number;
  speedMps: number | null;
  timestampMs: number;
}

export function isNativeBackgroundGpsAvailable(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as CapacitorWindow).Capacitor;
  return Boolean(cap?.isNativePlatform?.() && cap?.Plugins?.BackgroundGeolocation);
}

const QUEUE_KEY_PREFIX = 'busora_gps_offline_queue_';

export function enqueueOfflinePoint(tripId: string, point: GpsCoordinate): void {
  try {
    const key = `${QUEUE_KEY_PREFIX}${tripId}`;
    const raw = localStorage.getItem(key);
    const existing: GpsCoordinate[] = raw ? JSON.parse(raw) : [];
    const next = [...existing.slice(-249), point];
    localStorage.setItem(key, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

export function readOfflinePoints(tripId: string): GpsCoordinate[] {
  try {
    const raw = localStorage.getItem(`${QUEUE_KEY_PREFIX}${tripId}`);
    return raw ? (JSON.parse(raw) as GpsCoordinate[]) : [];
  } catch {
    return [];
  }
}

export function clearOfflinePoints(tripId: string): void {
  try {
    localStorage.removeItem(`${QUEUE_KEY_PREFIX}${tripId}`);
  } catch {
    // Ignore
  }
}

export async function startNativeBackgroundWatcher(
  busNumber: string,
  onFix: (reading: GpsReading) => void,
  onError: (msg: string) => void
): Promise<string | null> {
  const plugin = (window as CapacitorWindow).Capacitor?.Plugins?.BackgroundGeolocation;
  if (!plugin) return null;

  const watcherId = await plugin.addWatcher(
    {
      backgroundTitle: `BUSORA · ${busNumber} Live Tracking`,
      backgroundMessage: 'GPS tracking active in background. Tap END TRIP to stop.',
      requestPermissions: true,
      stale: false,
      distanceFilter: 10,
    },
    (loc, err) => {
      if (err) {
        onError(err.message || err.code || 'Native background GPS error');
        return;
      }
      if (!loc) return;
      onFix({
        latitude: loc.latitude,
        longitude: loc.longitude,
        accuracy: loc.accuracy ?? 15,
        speedMps: loc.speed ?? null,
        timestampMs: loc.time ?? Date.now(),
      });
    }
  );
  return watcherId;
}

export async function stopNativeBackgroundWatcher(watcherId: string | null): Promise<void> {
  if (!watcherId) return;
  const plugin = (window as CapacitorWindow).Capacitor?.Plugins?.BackgroundGeolocation;
  if (!plugin) return;
  await plugin.removeWatcher({ id: watcherId }).catch(() => undefined);
}
