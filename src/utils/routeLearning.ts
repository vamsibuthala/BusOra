import type { GpsCoordinate, LearnedRoute, RouteDirection } from '../types/database';
import { haversineDistanceMeters, isValidCoordinate } from './geo';

export interface RouteFilterOptions {
  maxAccuracyMeters?: number;
  minStepMeters?: number;
  maxImpliedSpeedKmh?: number;
  simplifyToleranceMeters?: number;
}

export interface RouteMatchResult {
  matchedRoute: LearnedRoute | null;
  isNewRoute: boolean;
  confidenceScore: number;
  averageDeviationMeters: number | null;
  direction: RouteDirection;
  cleanedCoordinates: GpsCoordinate[];
  totalDistanceKm: number;
}

export interface EtaEstimate {
  remainingDistanceKm: number;
  estimatedMinutes: number;
  etaIso: string;
  progressPercent: number;
  effectiveSpeedKmh: number;
  targetType: 'student_location' | 'route_destination';
  arrivingNow: boolean;
  isEstimate: true;
}

/**
 * Filter raw GPS points by validity, accuracy, impossible speed spikes, and jitter deduplication.
 */
export function filterGpsPoints(
  rawPoints: GpsCoordinate[],
  options: RouteFilterOptions = {}
): GpsCoordinate[] {
  const maxAcc = options.maxAccuracyMeters ?? 75;
  const minStep = options.minStepMeters ?? 12;
  const maxSpeed = options.maxImpliedSpeedKmh ?? 140;

  const valid = rawPoints.filter(
    (p) =>
      isValidCoordinate(p.lat, p.lng) &&
      (p.accuracy === undefined || !Number.isFinite(p.accuracy) || p.accuracy <= maxAcc)
  );

  if (valid.length <= 2) return valid;

  const deduped: GpsCoordinate[] = [valid[0]];
  for (let i = 1; i < valid.length; i++) {
    const prev = deduped[deduped.length - 1];
    const curr = valid[i];
    const dist = haversineDistanceMeters(prev, curr);

    if (prev.timestamp && curr.timestamp) {
      const dtSec = (new Date(curr.timestamp).getTime() - new Date(prev.timestamp).getTime()) / 1000;
      if (dtSec >= 1 && (dist / dtSec) * 3.6 > maxSpeed) {
        continue;
      }
    }

    if (dist >= minStep || i === valid.length - 1) {
      deduped.push(curr);
    }
  }

  return deduped;
}

/**
 * Perpendicular distance from point p to line segment a-b in approximate meters.
 */
function perpendicularDistanceMeters(
  p: GpsCoordinate,
  a: GpsCoordinate,
  b: GpsCoordinate
): number {
  const meanLatRad = ((a.lat + b.lat) / 2) * (Math.PI / 180);
  const kx = 111320 * Math.cos(meanLatRad);
  const ky = 110540;

  const ax = a.lng * kx;
  const ay = a.lat * ky;
  const bx = b.lng * kx;
  const by = b.lat * ky;
  const px = p.lng * kx;
  const py = p.lat * ky;

  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - ax, py - ay);

  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  const projX = ax + t * dx;
  const projY = ay + t * dy;
  return Math.hypot(px - projX, py - projY);
}

/**
 * Ramer-Douglas-Peucker polyline simplification for compact route storage.
 */
export function simplifyPolyline(
  points: GpsCoordinate[],
  toleranceMeters = 10
): GpsCoordinate[] {
  if (points.length <= 2) return points;

  let maxDist = 0;
  let splitIdx = 0;
  const first = points[0];
  const last = points[points.length - 1];

  for (let i = 1; i < points.length - 1; i++) {
    const d = perpendicularDistanceMeters(points[i], first, last);
    if (d > maxDist) {
      maxDist = d;
      splitIdx = i;
    }
  }

  if (maxDist > toleranceMeters) {
    const left = simplifyPolyline(points.slice(0, splitIdx + 1), toleranceMeters);
    const right = simplifyPolyline(points.slice(splitIdx), toleranceMeters);
    return [...left.slice(0, -1), ...right];
  }

  return [first, last];
}

export function computePathDistanceKm(points: GpsCoordinate[]): number {
  if (points.length < 2) return 0;
  let meters = 0;
  for (let i = 1; i < points.length; i++) {
    meters += haversineDistanceMeters(points[i - 1], points[i]);
  }
  return Number((meters / 1000).toFixed(3));
}

/**
 * Resample a polyline to N equidistant points along arc length for direction-aware comparison.
 */
export function resamplePath(points: GpsCoordinate[], sampleCount = 36): GpsCoordinate[] {
  if (points.length === 0) return [];
  if (points.length === 1) return Array.from({ length: sampleCount }, () => points[0]);

  const cumulative: number[] = [0];
  for (let i = 1; i < points.length; i++) {
    cumulative.push(cumulative[i - 1] + haversineDistanceMeters(points[i - 1], points[i]));
  }
  const total = cumulative[cumulative.length - 1];
  if (total === 0) return Array.from({ length: sampleCount }, () => points[0]);

  const resampled: GpsCoordinate[] = [];
  let seg = 0;
  for (let i = 0; i < sampleCount; i++) {
    const target = (i / (sampleCount - 1)) * total;
    while (seg < cumulative.length - 2 && cumulative[seg + 1] < target) {
      seg++;
    }
    const segLen = cumulative[seg + 1] - cumulative[seg];
    const ratio = segLen === 0 ? 0 : (target - cumulative[seg]) / segLen;
    resampled.push({
      lat: points[seg].lat + ratio * (points[seg + 1].lat - points[seg].lat),
      lng: points[seg].lng + ratio * (points[seg + 1].lng - points[seg].lng),
    });
  }
  return resampled;
}

/**
 * Compute ordered directional deviation metrics (mean & 90th percentile in meters) between two paths.
 */
export function computeDirectionalDeviation(
  pathA: GpsCoordinate[],
  pathB: GpsCoordinate[]
): { avgDistM: number; p90DistM: number } {
  const ra = resamplePath(pathA, 36);
  const rb = resamplePath(pathB, 36);
  const dists = ra
    .map((pt, idx) => haversineDistanceMeters(pt, rb[idx]))
    .sort((x, y) => x - y);

  const avgDistM = dists.reduce((sum, d) => sum + d, 0) / dists.length;
  const p90DistM = dists[Math.min(dists.length - 1, Math.floor(dists.length * 0.9))];
  return { avgDistM, p90DistM };
}

/**
 * Determine whether a journey is outbound, inbound (reverse of an existing route), or a loop.
 */
export function detectDirection(
  cleaned: GpsCoordinate[],
  existingRoutes: LearnedRoute[]
): RouteDirection {
  if (cleaned.length < 2) return 'outbound';
  const distKm = computePathDistanceKm(cleaned);
  const endpointGapM = haversineDistanceMeters(cleaned[0], cleaned[cleaned.length - 1]);
  if (endpointGapM < 180 && distKm > 0.5) {
    return 'loop';
  }

  for (const route of existingRoutes) {
    if (!route.coordinates || route.coordinates.length < 2) continue;
    const reversed = [...route.coordinates].reverse();
    const { avgDistM } = computeDirectionalDeviation(cleaned, reversed);
    if (avgDistM <= 150) {
      return route.direction === 'outbound' ? 'inbound' : 'outbound';
    }
  }

  const hour = new Date().getHours();
  return hour >= 12 ? 'inbound' : 'outbound';
}

/**
 * Compare a completed trip path against previously learned routes for the same bus.
 * Matches existing routes with GPS drift tolerance while preserving travel direction.
 */
export function matchOrLearnRoute(
  rawPoints: GpsCoordinate[],
  existingRoutes: LearnedRoute[],
  options: RouteFilterOptions & { minRouteDistanceKm?: number } = {}
): RouteMatchResult {
  const filtered = filterGpsPoints(rawPoints, options);
  const cleanedCoordinates = simplifyPolyline(
    filtered,
    options.simplifyToleranceMeters ?? 10
  );
  const totalDistanceKm = computePathDistanceKm(cleanedCoordinates);
  const direction = detectDirection(cleanedCoordinates, existingRoutes);
  const minDistKm = options.minRouteDistanceKm ?? 0.08;

  if (filtered.length < 3 || cleanedCoordinates.length < 2 || totalDistanceKm < minDistKm) {
    return {
      matchedRoute: null,
      isNewRoute: false,
      confidenceScore: 0,
      averageDeviationMeters: null,
      direction,
      cleanedCoordinates,
      totalDistanceKm,
    };
  }

  let bestRoute: LearnedRoute | null = null;
  let bestAvgDist = Infinity;

  for (const route of existingRoutes) {
    if (!route.coordinates || route.coordinates.length < 2) continue;
    const startGap = haversineDistanceMeters(cleanedCoordinates[0], route.coordinates[0]);
    const endGap = haversineDistanceMeters(
      cleanedCoordinates[cleanedCoordinates.length - 1],
      route.coordinates[route.coordinates.length - 1]
    );
    if (startGap > 400 || endGap > 400) continue;

    const { avgDistM, p90DistM } = computeDirectionalDeviation(
      cleanedCoordinates,
      route.coordinates
    );

    if (avgDistM <= 125 && p90DistM <= 260 && avgDistM < bestAvgDist) {
      bestAvgDist = avgDistM;
      bestRoute = route;
    }
  }

  if (bestRoute) {
    const confidenceScore = Math.max(0.5, Math.min(0.99, 1 - bestAvgDist / 250));
    return {
      matchedRoute: bestRoute,
      isNewRoute: false,
      confidenceScore: Number(confidenceScore.toFixed(2)),
      averageDeviationMeters: Number(bestAvgDist.toFixed(1)),
      direction: bestRoute.direction,
      cleanedCoordinates,
      totalDistanceKm,
    };
  }

  return {
    matchedRoute: null,
    isNewRoute: true,
    confidenceScore: 1,
    averageDeviationMeters: null,
    direction,
    cleanedCoordinates,
    totalDistanceKm,
  };
}

/**
 * Estimate remaining distance and ETA using:
 * 1) Distance between the incoming bus and the student's live location (when available), or
 * 2) Remaining distance along a learned route to its destination.
 */
export function calculateBusEta(params: {
  currentLat: number;
  currentLng: number;
  currentSpeedKmh: number;
  route: LearnedRoute | null;
  studentLocation?: { lat: number; lng: number } | null;
  historicalAvgSpeedKmh?: number | null;
}): EtaEstimate | null {
  const {
    currentLat,
    currentLng,
    currentSpeedKmh,
    route,
    studentLocation,
    historicalAvgSpeedKmh,
  } = params;

  const currentPos = { lat: currentLat, lng: currentLng };

  // Determine effective speed in km/h (blend live GPS speed with historical/urban baseline)
  const fallbackSpeed =
    historicalAvgSpeedKmh && historicalAvgSpeedKmh > 5 ? historicalAvgSpeedKmh : 25;
  const effectiveSpeedKmh =
    currentSpeedKmh >= 3
      ? historicalAvgSpeedKmh && historicalAvgSpeedKmh > 5
        ? Number((currentSpeedKmh * 0.7 + historicalAvgSpeedKmh * 0.3).toFixed(1))
        : Number(currentSpeedKmh.toFixed(1))
      : Number(fallbackSpeed.toFixed(1));

  // Priority 1: Calculate distance & ETA directly to the student's location
  if (studentLocation && isValidCoordinate(studentLocation.lat, studentLocation.lng)) {
    let distanceMeters = haversineDistanceMeters(currentPos, studentLocation);
    let progressPercent = 0;

    if (route && route.coordinates && route.coordinates.length >= 2) {
      const coords = route.coordinates;
      let busIdx = 0;
      let busDist = Infinity;
      let stuIdx = 0;
      let stuDist = Infinity;

      for (let i = 0; i < coords.length; i++) {
        const db = haversineDistanceMeters(currentPos, coords[i]);
        if (db < busDist) {
          busDist = db;
          busIdx = i;
        }
        const ds = haversineDistanceMeters(studentLocation, coords[i]);
        if (ds < stuDist) {
          stuDist = ds;
          stuIdx = i;
        }
      }

      // If both bus and student lie near the learned route and student is ahead of bus
      if (busDist <= 600 && stuDist <= 600 && stuIdx > busIdx) {
        let routeSegmentMeters = 0;
        for (let i = busIdx + 1; i <= stuIdx; i++) {
          routeSegmentMeters += haversineDistanceMeters(coords[i - 1], coords[i]);
        }
        distanceMeters = Math.max(routeSegmentMeters, distanceMeters);
        progressPercent = Math.max(0, Math.min(100, Math.round((busIdx / stuIdx) * 100)));
      }
    }

    const remainingDistanceKm = Number((distanceMeters / 1000).toFixed(2));
    const arrivingNow = distanceMeters <= 150;
    const estimatedMinutes = arrivingNow
      ? 1
      : Math.max(1, Math.round((remainingDistanceKm / Math.max(effectiveSpeedKmh, 1)) * 60));
    const etaIso = new Date(Date.now() + estimatedMinutes * 60 * 1000).toISOString();

    return {
      remainingDistanceKm,
      estimatedMinutes,
      etaIso,
      progressPercent,
      effectiveSpeedKmh,
      targetType: 'student_location',
      arrivingNow,
      isEstimate: true,
    };
  }

  // Priority 2: Fallback to remaining distance along the learned route destination
  if (!route || !route.coordinates || route.coordinates.length < 2) {
    return null;
  }

  const coords = route.coordinates;
  let closestIdx = 0;
  let closestDist = Infinity;

  for (let i = 0; i < coords.length; i++) {
    const d = haversineDistanceMeters(currentPos, coords[i]);
    if (d < closestDist) {
      closestDist = d;
      closestIdx = i;
    }
  }

  let remainingMeters = closestDist;
  for (let i = closestIdx + 1; i < coords.length; i++) {
    remainingMeters += haversineDistanceMeters(coords[i - 1], coords[i]);
  }

  const totalMeters = Math.max(remainingMeters, route.total_distance * 1000, 1);
  const remainingDistanceKm = Number((remainingMeters / 1000).toFixed(2));
  const progressPercent = Math.max(
    0,
    Math.min(100, Math.round(((totalMeters - remainingMeters) / totalMeters) * 100))
  );
  const arrivingNow = remainingMeters <= 150;
  const estimatedMinutes = arrivingNow
    ? 1
    : Math.max(1, Math.round((remainingDistanceKm / Math.max(effectiveSpeedKmh, 1)) * 60));
  const etaIso = new Date(Date.now() + estimatedMinutes * 60 * 1000).toISOString();

  return {
    remainingDistanceKm,
    estimatedMinutes,
    etaIso,
    progressPercent,
    effectiveSpeedKmh,
    targetType: 'route_destination',
    arrivingNow,
    isEstimate: true,
  };
}
