import { describe, expect, it } from 'vitest';
import type { GpsCoordinate, LearnedRoute } from '../src/types/database';
import { computeSpeedKmh, haversineDistanceMeters } from '../src/utils/geo';
import {
  calculateBusEta,
  computePathDistanceKm,
  filterGpsPoints,
  matchOrLearnRoute,
  simplifyPolyline,
} from '../src/utils/routeLearning';

function buildLinearCorridor(count: number, latOffset = 0, lngOffset = 0): GpsCoordinate[] {
  const baseLat = 13.451;
  const baseLng = 79.123;
  return Array.from({ length: count }, (_, idx) => ({
    lat: baseLat + idx * 0.002 + latOffset,
    lng: baseLng + idx * 0.0018 + lngOffset,
    accuracy: 8,
    speed: 32,
    timestamp: new Date(Date.UTC(2026, 11, 10, 7, 0, idx * 20)).toISOString(),
  }));
}

describe('Automatic Route Learning Engine', () => {
  it('filters out invalid coordinates, inaccurate fixes, teleport spikes, and jitter', () => {
    const raw: GpsCoordinate[] = [
      { lat: 0, lng: 0, accuracy: 10 },
      { lat: 13.451, lng: 79.123, accuracy: 8, timestamp: '2026-12-10T07:00:00Z' },
      { lat: 13.45102, lng: 79.12302, accuracy: 10, timestamp: '2026-12-10T07:00:05Z' }, // <12m jitter
      { lat: 13.452, lng: 79.124, accuracy: 180, timestamp: '2026-12-10T07:00:10Z' }, // low accuracy
      { lat: 14.9, lng: 80.5, accuracy: 10, timestamp: '2026-12-10T07:00:12Z' }, // impossible teleport
      { lat: 13.455, lng: 79.127, accuracy: 9, timestamp: '2026-12-10T07:00:40Z' },
    ];

    const filtered = filterGpsPoints(raw);
    expect(filtered).toHaveLength(2);
    expect(filtered[0].lat).toBeCloseTo(13.451);
    expect(filtered[1].lat).toBeCloseTo(13.455);
  });

  it('learns a brand new route on the first journey', () => {
    const trip1 = buildLinearCorridor(10);
    const result = matchOrLearnRoute(trip1, []);

    expect(result.isNewRoute).toBe(true);
    expect(result.matchedRoute).toBeNull();
    expect(result.totalDistanceKm).toBeGreaterThan(2);
    expect(result.cleanedCoordinates.length).toBeGreaterThanOrEqual(2);
  });

  it('recognizes a repeat journey with minor GPS drift as the same route (no duplicate)', () => {
    const trip1 = buildLinearCorridor(12);
    const existingRoute: LearnedRoute = {
      id: 'route-1',
      bus_id: 'bus-1',
      route_name: 'Route #1 · Outbound',
      coordinates: simplifyPolyline(trip1, 10),
      total_distance: computePathDistanceKm(trip1),
      direction: 'outbound',
      trip_count: 1,
      avg_speed: 32,
      created_at: '2026-12-10T07:30:00Z',
      last_used_at: '2026-12-10T07:30:00Z',
    };

    // ~22m lateral GPS drift
    const trip2WithDrift = buildLinearCorridor(12, 0.00018, 0.00012);
    const result = matchOrLearnRoute(trip2WithDrift, [existingRoute]);

    expect(result.isNewRoute).toBe(false);
    expect(result.matchedRoute?.id).toBe('route-1');
    expect(result.confidenceScore).toBeGreaterThan(0.75);
  });

  it('treats the opposite return direction on the same road as a distinct inbound route', () => {
    const morning = buildLinearCorridor(12);
    const existingRoute: LearnedRoute = {
      id: 'route-1',
      bus_id: 'bus-1',
      route_name: 'Route #1 · Outbound',
      coordinates: morning,
      total_distance: computePathDistanceKm(morning),
      direction: 'outbound',
      trip_count: 1,
      avg_speed: 32,
      created_at: '2026-12-10T07:30:00Z',
      last_used_at: '2026-12-10T07:30:00Z',
    };

    const eveningReturn = [...morning].reverse().map((p, idx) => ({
      ...p,
      timestamp: new Date(Date.UTC(2026, 11, 10, 16, 0, idx * 20)).toISOString(),
    }));

    const result = matchOrLearnRoute(eveningReturn, [existingRoute]);
    expect(result.isNewRoute).toBe(true);
    expect(result.matchedRoute).toBeNull();
    expect(result.direction).toBe('inbound');
  });

  it('calculates remaining distance and ETA estimate along a learned route', () => {
    const path = buildLinearCorridor(10);
    const route: LearnedRoute = {
      id: 'route-1',
      bus_id: 'bus-1',
      route_name: 'Route #1 · Outbound',
      coordinates: path,
      total_distance: computePathDistanceKm(path),
      direction: 'outbound',
      trip_count: 3,
      avg_speed: 30,
      created_at: '2026-12-10T07:30:00Z',
      last_used_at: '2026-12-10T07:30:00Z',
    };

    const midpoint = path[4];
    const eta = calculateBusEta({
      currentLat: midpoint.lat,
      currentLng: midpoint.lng,
      currentSpeedKmh: 35,
      route,
      historicalAvgSpeedKmh: 30,
    });

    expect(eta).not.toBeNull();
    expect(eta?.isEstimate).toBe(true);
    expect(eta!.remainingDistanceKm).toBeGreaterThan(0.5);
    expect(eta!.estimatedMinutes).toBeGreaterThanOrEqual(1);
    expect(eta!.progressPercent).toBeGreaterThan(20);
    expect(eta!.progressPercent).toBeLessThan(85);
    expect(eta!.targetType).toBe('route_destination');
  });

  it('calculates ETA directly between incoming bus and student location without a learned route', () => {
    const eta = calculateBusEta({
      currentLat: 13.45,
      currentLng: 79.12,
      currentSpeedKmh: 30,
      route: null,
      studentLocation: { lat: 13.495, lng: 79.12 }, // ~5 km north
    });

    expect(eta).not.toBeNull();
    expect(eta!.targetType).toBe('student_location');
    expect(eta!.remainingDistanceKm).toBeGreaterThan(4.5);
    expect(eta!.remainingDistanceKm).toBeLessThan(5.5);
    expect(eta!.estimatedMinutes).toBeGreaterThanOrEqual(8);
    expect(eta!.estimatedMinutes).toBeLessThanOrEqual(12);
    expect(eta!.arrivingNow).toBe(false);

    const arriving = calculateBusEta({
      currentLat: 13.45,
      currentLng: 79.12,
      currentSpeedKmh: 20,
      route: null,
      studentLocation: { lat: 13.4505, lng: 79.12 }, // ~55m away
    });
    expect(arriving?.arrivingNow).toBe(true);
    expect(arriving?.estimatedMinutes).toBe(1);
  });

  it('computes realistic Haversine distance and GPS speed in km/h', () => {
    const d = haversineDistanceMeters({ lat: 13.45, lng: 79.12 }, { lat: 13.459, lng: 79.12 });
    expect(d).toBeGreaterThan(950);
    expect(d).toBeLessThan(1050);

    const speed = computeSpeedKmh(
      { lat: 13.45, lng: 79.12, timestamp: '2026-12-10T07:00:00Z' },
      { lat: 13.455, lng: 79.12, timestamp: '2026-12-10T07:01:00Z' }
    );
    expect(speed).toBeGreaterThan(30);
    expect(speed).toBeLessThan(38);
  });
});
