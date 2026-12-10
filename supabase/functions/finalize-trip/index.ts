import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

interface GpsPoint {
  lat: number;
  lng: number;
  speed?: number;
  accuracy?: number;
  timestamp?: string;
}

interface ExistingRoute {
  id: string;
  bus_id: string;
  route_name: string;
  coordinates: GpsPoint[];
  total_distance: number;
  direction: 'outbound' | 'inbound' | 'loop';
  trip_count: number;
  avg_speed: number | null;
}

const EARTH_RADIUS_M = 6371000;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function haversineMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_M * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function filterGpsPoints(raw: GpsPoint[]): GpsPoint[] {
  const valid = raw.filter(
    (p) =>
      Number.isFinite(p.lat) &&
      Number.isFinite(p.lng) &&
      Math.abs(p.lat) <= 90 &&
      Math.abs(p.lng) <= 180 &&
      !(p.lat === 0 && p.lng === 0) &&
      (p.accuracy === undefined || p.accuracy <= 75)
  );

  if (valid.length <= 2) return valid;

  const deduped: GpsPoint[] = [valid[0]];
  for (let i = 1; i < valid.length; i++) {
    const prev = deduped[deduped.length - 1];
    const curr = valid[i];
    const dist = haversineMeters(prev, curr);

    if (prev.timestamp && curr.timestamp) {
      const dt = (new Date(curr.timestamp).getTime() - new Date(prev.timestamp).getTime()) / 1000;
      if (dt >= 1 && (dist / dt) * 3.6 > 140) {
        continue; // GPS teleport spike
      }
    }

    if (dist >= 12 || i === valid.length - 1) {
      deduped.push(curr);
    }
  }
  return deduped;
}

function computeDistanceKm(pts: GpsPoint[]): number {
  let totalM = 0;
  for (let i = 1; i < pts.length; i++) {
    totalM += haversineMeters(pts[i - 1], pts[i]);
  }
  return Number((totalM / 1000).toFixed(3));
}

function resamplePath(pts: GpsPoint[], count = 36): GpsPoint[] {
  if (pts.length <= 1) return pts;
  const cum: number[] = [0];
  for (let i = 1; i < pts.length; i++) {
    cum.push(cum[i - 1] + haversineMeters(pts[i - 1], pts[i]));
  }
  const total = cum[cum.length - 1];
  if (total === 0) return Array.from({ length: count }, () => pts[0]);

  const res: GpsPoint[] = [];
  let seg = 0;
  for (let i = 0; i < count; i++) {
    const target = (i / (count - 1)) * total;
    while (seg < cum.length - 2 && cum[seg + 1] < target) seg++;
    const segLen = cum[seg + 1] - cum[seg];
    const t = segLen === 0 ? 0 : (target - cum[seg]) / segLen;
    res.push({
      lat: pts[seg].lat + t * (pts[seg + 1].lat - pts[seg].lat),
      lng: pts[seg].lng + t * (pts[seg + 1].lng - pts[seg].lng),
    });
  }
  return res;
}

function directionalScore(a: GpsPoint[], b: GpsPoint[]): { avgDistM: number; p90DistM: number } {
  const ra = resamplePath(a, 36);
  const rb = resamplePath(b, 36);
  const dists = ra.map((p, idx) => haversineMeters(p, rb[idx])).sort((x, y) => x - y);
  const avgDistM = dists.reduce((s, d) => s + d, 0) / dists.length;
  const p90DistM = dists[Math.min(dists.length - 1, Math.floor(dists.length * 0.9))];
  return { avgDistM, p90DistM };
}

function detectDirection(pts: GpsPoint[], existing: ExistingRoute[]): 'outbound' | 'inbound' | 'loop' {
  if (pts.length < 2) return 'outbound';
  const startEndDist = haversineMeters(pts[0], pts[pts.length - 1]);
  if (startEndDist < 180 && computeDistanceKm(pts) > 0.5) {
    return 'loop';
  }
  for (const r of existing) {
    if (!r.coordinates || r.coordinates.length < 2) continue;
    const rev = [...r.coordinates].reverse();
    const score = directionalScore(pts, rev);
    if (score.avgDistM <= 150) {
      return r.direction === 'outbound' ? 'inbound' : 'outbound';
    }
  }
  const hour = new Date().getHours();
  return hour >= 12 ? 'inbound' : 'outbound';
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';

    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return jsonResponse({ error: 'Unauthorized' }, 401);

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: userData, error: userErr } = await userClient.auth.getUser();
    if (userErr || !userData?.user) return jsonResponse({ error: 'Invalid session' }, 401);

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: profile } = await supabaseAdmin
      .from('profiles')
      .select('role')
      .eq('id', userData.user.id)
      .maybeSingle();

    const body = await req.json();
    const tripId = String(body?.trip_id ?? '');
    if (!tripId) return jsonResponse({ error: 'trip_id is required' }, 400);

    const { data: trip, error: tripErr } = await supabaseAdmin
      .from('trips')
      .select('*')
      .eq('id', tripId)
      .maybeSingle();

    if (tripErr || !trip) return jsonResponse({ error: 'Trip not found' }, 404);

    if (profile?.role !== 'admin') {
      const { data: driver } = await supabaseAdmin
        .from('drivers')
        .select('id, assigned_bus_id, account_status')
        .eq('profile_id', userData.user.id)
        .maybeSingle();

      if (
        !driver ||
        driver.account_status !== 'active' ||
        driver.id !== trip.driver_id ||
        driver.assigned_bus_id !== trip.bus_id
      ) {
        return jsonResponse({ error: 'Forbidden: not authorized for this trip' }, 403);
      }
    }

    if (trip.trip_status !== 'in_progress') {
      return jsonResponse({ error: 'Trip is already finalized' }, 409);
    }

    const { data: dbPoints } = await supabaseAdmin
      .from('live_locations')
      .select('latitude, longitude, speed, accuracy, recorded_at')
      .eq('trip_id', tripId)
      .order('recorded_at', { ascending: true });

    const pointsFromDb: GpsPoint[] = (dbPoints ?? []).map((p) => ({
      lat: p.latitude,
      lng: p.longitude,
      speed: p.speed ?? 0,
      accuracy: p.accuracy ?? undefined,
      timestamp: p.recorded_at,
    }));

    const fallbackPoints: GpsPoint[] = Array.isArray(body?.raw_points) ? body.raw_points : [];
    const sourcePoints = pointsFromDb.length >= fallbackPoints.length ? pointsFromDb : fallbackPoints;

    if (sourcePoints.length === 0) {
      sourcePoints.push({
        lat: trip.start_latitude,
        lng: trip.start_longitude,
        speed: 0,
        timestamp: trip.start_time,
      });
    }

    const cleaned = filterGpsPoints(sourcePoints);
    const distanceKm = computeDistanceKm(cleaned);
    const endTime = new Date().toISOString();
    const durationHours = Math.max(
      1 / 3600,
      (new Date(endTime).getTime() - new Date(trip.start_time).getTime()) / 3600000
    );

    const validSpeeds = cleaned.map((p) => p.speed ?? 0).filter((s) => s > 0 && s <= 130);
    const maxSpeed = validSpeeds.length > 0 ? Math.max(...validSpeeds) : 0;
    const avgSpeed =
      validSpeeds.length > 0
        ? Number((validSpeeds.reduce((a, b) => a + b, 0) / validSpeeds.length).toFixed(1))
        : Number((distanceKm / durationHours).toFixed(1));

    const lastPt = cleaned[cleaned.length - 1] ?? {
      lat: trip.start_latitude,
      lng: trip.start_longitude,
    };

    // Route learning comparison against existing routes for this bus
    const { data: existingRoutes } = await supabaseAdmin
      .from('routes')
      .select('*')
      .eq('bus_id', trip.bus_id)
      .order('last_used_at', { ascending: false });

    const routesList = (existingRoutes ?? []) as ExistingRoute[];
    let matchedRoute: ExistingRoute | null = null;
    let isNewRoute = false;

    if (cleaned.length >= 2 && distanceKm >= 0.08) {
      let bestScore = Infinity;
      for (const route of routesList) {
        if (!Array.isArray(route.coordinates) || route.coordinates.length < 2) continue;
        const startGap = haversineMeters(cleaned[0], route.coordinates[0]);
        const endGap = haversineMeters(
          cleaned[cleaned.length - 1],
          route.coordinates[route.coordinates.length - 1]
        );
        if (startGap > 400 || endGap > 400) continue;

        const { avgDistM, p90DistM } = directionalScore(cleaned, route.coordinates);
        if (avgDistM <= 125 && p90DistM <= 260 && avgDistM < bestScore) {
          bestScore = avgDistM;
          matchedRoute = route;
        }
      }

      if (matchedRoute) {
        const nextCount = (matchedRoute.trip_count ?? 1) + 1;
        const nextAvgSpeed = matchedRoute.avg_speed
          ? Number(((matchedRoute.avg_speed * (nextCount - 1) + avgSpeed) / nextCount).toFixed(1))
          : avgSpeed;

        const { data: updatedRoute } = await supabaseAdmin
          .from('routes')
          .update({
            last_used_at: endTime,
            trip_count: nextCount,
            avg_speed: nextAvgSpeed,
          })
          .eq('id', matchedRoute.id)
          .select('*')
          .single();

        if (updatedRoute) matchedRoute = updatedRoute as ExistingRoute;
      } else {
        const direction = detectDirection(cleaned, routesList);
        const routeIdx = routesList.length + 1;
        const dirLabel =
          direction === 'loop' ? 'Campus Loop' : direction === 'inbound' ? 'Return' : 'Outbound';
        const routeName = `Route #${routeIdx} · ${dirLabel}`;

        const compactCoords = cleaned.map((p) => ({
          lat: Number(p.lat.toFixed(6)),
          lng: Number(p.lng.toFixed(6)),
        }));

        const { data: insertedRoute } = await supabaseAdmin
          .from('routes')
          .insert({
            bus_id: trip.bus_id,
            route_name: routeName,
            coordinates: compactCoords,
            total_distance: distanceKm,
            direction,
            start_label: `${compactCoords[0].lat.toFixed(4)}, ${compactCoords[0].lng.toFixed(4)}`,
            end_label: `${compactCoords[compactCoords.length - 1].lat.toFixed(4)}, ${compactCoords[compactCoords.length - 1].lng.toFixed(4)}`,
            trip_count: 1,
            avg_speed: avgSpeed,
            last_used_at: endTime,
          })
          .select('*')
          .single();

        if (insertedRoute) {
          matchedRoute = insertedRoute as ExistingRoute;
          isNewRoute = true;
        }
      }
    }

    const { data: updatedTrip, error: updateTripErr } = await supabaseAdmin
      .from('trips')
      .update({
        end_time: endTime,
        end_latitude: lastPt.lat,
        end_longitude: lastPt.lng,
        distance: distanceKm,
        average_speed: avgSpeed,
        max_speed: Number(maxSpeed.toFixed(1)),
        trip_status: 'completed',
        route_id: matchedRoute?.id ?? null,
      })
      .eq('id', tripId)
      .select('*')
      .single();

    if (updateTripErr) {
      return jsonResponse({ error: updateTripErr.message }, 500);
    }

    await supabaseAdmin
      .from('buses')
      .update({ status: 'idle', last_speed: 0 })
      .eq('id', trip.bus_id);

    await supabaseAdmin.from('notifications').insert({
      bus_id: trip.bus_id,
      notification_type: 'trip_ended',
      message: `Trip completed (${distanceKm.toFixed(2)} km, avg ${avgSpeed.toFixed(1)} km/h).`,
    });

    if (isNewRoute && matchedRoute) {
      await supabaseAdmin.from('notifications').insert({
        bus_id: trip.bus_id,
        notification_type: 'route_learned',
        message: `New route automatically learned: ${matchedRoute.route_name} (${distanceKm.toFixed(2)} km).`,
      });
    }

    return jsonResponse({
      trip: updatedTrip,
      route: matchedRoute,
      isNewRoute,
      stats: { distanceKm, avgSpeed, maxSpeed, pointCount: cleaned.length },
    });
  } catch (err) {
    console.error('finalize-trip error:', err);
    return jsonResponse({ error: 'Unexpected error finalizing trip' }, 500);
  }
});
