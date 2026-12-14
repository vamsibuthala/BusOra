import { Capacitor, registerPlugin } from '@capacitor/core';
import type { BackgroundGeolocationPlugin } from '@capacitor-community/background-geolocation';
import type { GpsCoordinate } from '../types/database';

const BackgroundGeolocation =
  registerPlugin<BackgroundGeolocationPlugin>('BackgroundGeolocation');

export interface GpsReading {
  latitude: number;
  longitude: number;
  accuracy: number;
  speedMps: number | null;
  timestampMs: number;
}

export function isNativeBackgroundGpsAvailable(): boolean {
  return Capacitor.isNativePlatform();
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
  if (!Capacitor.isNativePlatform()) return null;

  const watcherId = await BackgroundGeolocation.addWatcher(
    {
      backgroundTitle: `BUSORA · ${busNumber} Live Tracking`,
      backgroundMessage:
        'GPS tracking stays active even when locked or minimized. Tap END TRIP to stop.',
      requestPermissions: true,
      stale: false,
      distanceFilter: 8,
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
  if (!watcherId || !Capacitor.isNativePlatform()) return;
  await BackgroundGeolocation.removeWatcher({ id: watcherId }).catch(() => undefined);
}

export async function openNativeLocationSettings(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  await BackgroundGeolocation.openSettings().catch(() => undefined);
}
