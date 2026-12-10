import type { RealtimeChannel } from '@supabase/supabase-js';
import type {
  Bus,
  BusNotification,
  BusOverview,
  BusStatus,
  DriverAccountStatus,
  DriverRecord,
  GpsCoordinate,
  LearnedRoute,
  LiveLocation,
  NotificationType,
  Profile,
  StudentRecord,
  Trip,
} from '../types/database';
import { invokeEdgeFunction, supabase } from './supabaseClient';

export interface AuthContextPayload {
  profile: Profile;
  driver: DriverRecord | null;
  student: StudentRecord | null;
}

export async function signInWithEmailPassword(email: string, password: string) {
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function signInStudentWithBusAndRoll(busNumber: string, rollNumber: string) {
  const result = await invokeEdgeFunction<{
    session: { access_token: string; refresh_token: string };
    student: {
      id: string;
      roll_number: string;
      department: string;
      academic_year: string;
      assigned_bus_id: string;
      full_name: string;
      bus_number: string;
    };
  }>(
    'student-auth',
    { bus_number: busNumber.trim(), roll_number: rollNumber.trim() },
    { requireAuth: false }
  );

  const { error } = await supabase.auth.setSession({
    access_token: result.session.access_token,
    refresh_token: result.session.refresh_token,
  });
  if (error) throw new Error(error.message);

  return result.student;
}

export async function loadCurrentUserContext(userId: string): Promise<AuthContextPayload | null> {
  const { data: profile, error: profErr } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle();

  if (profErr || !profile) return null;

  let driver: DriverRecord | null = null;
  let student: StudentRecord | null = null;

  if (profile.role === 'driver') {
    const { data: d } = await supabase
      .from('drivers')
      .select('*')
      .eq('profile_id', userId)
      .maybeSingle();
    driver = (d as DriverRecord) ?? null;
  } else if (profile.role === 'student') {
    const { data: s } = await supabase
      .from('students')
      .select('*')
      .eq('profile_id', userId)
      .maybeSingle();
    student = (s as StudentRecord) ?? null;
  }

  return {
    profile: profile as Profile,
    driver,
    student,
  };
}

// ============================================================================
// Admin Operations
// ============================================================================

export async function fetchAllBuses(): Promise<Bus[]> {
  const { data, error } = await supabase
    .from('buses')
    .select('*')
    .order('bus_number', { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as Bus[];
}

export async function createBus(payload: {
  bus_number: string;
  registration_number: string;
  status?: BusStatus;
}): Promise<Bus> {
  const { data, error } = await supabase
    .from('buses')
    .insert({
      bus_number: payload.bus_number.trim().toUpperCase(),
      registration_number: payload.registration_number.trim().toUpperCase(),
      status: payload.status ?? 'idle',
    })
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return data as Bus;
}

export async function updateBus(
  busId: string,
  updates: Partial<Pick<Bus, 'bus_number' | 'registration_number' | 'status'>>
): Promise<Bus> {
  const { data, error } = await supabase
    .from('buses')
    .update(updates)
    .eq('id', busId)
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return data as Bus;
}

export async function deleteBus(busId: string): Promise<void> {
  const { error } = await supabase.from('buses').delete().eq('id', busId);
  if (error) throw new Error(error.message);
}

export async function assignDriverToBus(busId: string, driverId: string | null): Promise<void> {
  const { error } = await supabase.rpc('admin_assign_driver_to_bus', {
    p_bus_id: busId,
    p_driver_id: driverId,
  });
  if (error) throw new Error(error.message);
}

export async function fetchAllDrivers(): Promise<DriverRecord[]> {
  const { data, error } = await supabase
    .from('drivers')
    .select('*, profile:profiles(*)')
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as DriverRecord[];
}

export async function createDriverAccount(payload: {
  full_name: string;
  email: string;
  password: string;
  mobile_number: string;
  assigned_bus_id?: string | null;
}) {
  return invokeEdgeFunction<{ driver: DriverRecord }>('admin-manage-user', {
    action: 'create_driver',
    ...payload,
  });
}

export async function toggleDriverStatus(driverId: string, accountStatus: DriverAccountStatus) {
  return invokeEdgeFunction<{ driver: DriverRecord }>('admin-manage-user', {
    action: 'toggle_driver_status',
    driver_id: driverId,
    account_status: accountStatus,
  });
}

export async function fetchAllStudents(): Promise<StudentRecord[]> {
  const { data, error } = await supabase
    .from('students')
    .select('*, profile:profiles(*)')
    .order('roll_number', { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as StudentRecord[];
}

export async function createStudentAccount(payload: {
  full_name: string;
  roll_number: string;
  department: string;
  academic_year: string;
  mobile_number?: string;
  assigned_bus_id?: string | null;
}) {
  return invokeEdgeFunction<{ student: StudentRecord }>('admin-manage-user', {
    action: 'create_student',
    ...payload,
  });
}

export async function transferStudentToBus(studentId: string, busId: string | null): Promise<void> {
  const { error } = await supabase
    .from('students')
    .update({ assigned_bus_id: busId })
    .eq('id', studentId);
  if (error) throw new Error(error.message);
}

export async function deleteManagedUser(profileId: string): Promise<void> {
  await invokeEdgeFunction('admin-manage-user', {
    action: 'delete_user',
    profile_id: profileId,
  });
}

export async function fetchRoutes(busId?: string): Promise<LearnedRoute[]> {
  let query = supabase.from('routes').select('*').order('last_used_at', { ascending: false });
  if (busId) query = query.eq('bus_id', busId);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data ?? []) as LearnedRoute[];
}

export async function deleteRoute(routeId: string): Promise<void> {
  const { error } = await supabase.from('routes').delete().eq('id', routeId);
  if (error) throw new Error(error.message);
}

export async function fetchTrips(busId?: string): Promise<Trip[]> {
  let query = supabase
    .from('trips')
    .select('*')
    .order('start_time', { ascending: false })
    .limit(50);
  if (busId) query = query.eq('bus_id', busId);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data ?? []) as Trip[];
}

// ============================================================================
// Driver & Student Shared / Realtime Operations
// ============================================================================

export async function fetchMyBusOverview(): Promise<BusOverview | null> {
  const { data, error } = await supabase.rpc('get_my_bus_overview');
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as BusOverview[];
  return rows[0] ?? null;
}

export async function fetchLatestTripForBus(busId: string): Promise<Trip | null> {
  const { data, error } = await supabase
    .from('trips')
    .select('*')
    .eq('bus_id', busId)
    .order('start_time', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as Trip) ?? null;
}

export async function fetchActiveTripForBus(busId: string): Promise<Trip | null> {
  const { data, error } = await supabase
    .from('trips')
    .select('*')
    .eq('bus_id', busId)
    .eq('trip_status', 'in_progress')
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as Trip) ?? null;
}

export async function fetchLiveLocationsForTrip(tripId: string): Promise<LiveLocation[]> {
  const { data, error } = await supabase
    .from('live_locations')
    .select('*')
    .eq('trip_id', tripId)
    .order('recorded_at', { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as LiveLocation[];
}

export async function fetchBusNotifications(busId: string): Promise<BusNotification[]> {
  const { data, error } = await supabase
    .from('notifications')
    .select('*')
    .eq('bus_id', busId)
    .order('created_at', { ascending: false })
    .limit(20);
  if (error) throw new Error(error.message);
  return (data ?? []) as BusNotification[];
}

export async function startDriverTrip(params: {
  busId: string;
  driverId: string;
  latitude: number;
  longitude: number;
  speed: number;
  accuracy: number;
}): Promise<Trip> {
  const { busId, driverId, latitude, longitude, speed, accuracy } = params;

  const { data: trip, error } = await supabase
    .from('trips')
    .insert({
      bus_id: busId,
      driver_id: driverId,
      start_latitude: latitude,
      start_longitude: longitude,
      trip_status: 'in_progress',
    })
    .select('*')
    .single();

  if (error) {
    if (error.message.includes('idx_trips_one_active_per_bus')) {
      throw new Error('An active trip is already running for this bus.');
    }
    throw new Error(error.message);
  }

  await supabase.from('live_locations').insert({
    bus_id: busId,
    trip_id: trip.id,
    latitude,
    longitude,
    speed,
    accuracy,
  });

  await supabase.from('buses').update({ status: 'running' }).eq('id', busId);

  await supabase.from('notifications').insert({
    bus_id: busId,
    notification_type: 'trip_started',
    message: 'Bus trip has started. Live GPS tracking is now active.',
  });

  return trip as Trip;
}

export async function pushDriverLocation(params: {
  busId: string;
  tripId: string;
  latitude: number;
  longitude: number;
  speed: number;
  accuracy: number;
  channel?: RealtimeChannel | null;
}) {
  const now = new Date().toISOString();
  const { error } = await supabase.from('live_locations').insert({
    bus_id: params.busId,
    trip_id: params.tripId,
    latitude: params.latitude,
    longitude: params.longitude,
    speed: params.speed,
    accuracy: params.accuracy,
    recorded_at: now,
  });
  if (error) throw new Error(error.message);

  if (params.channel) {
    await params.channel.send({
      type: 'broadcast',
      event: 'gps_update',
      payload: {
        bus_id: params.busId,
        trip_id: params.tripId,
        latitude: params.latitude,
        longitude: params.longitude,
        speed: params.speed,
        accuracy: params.accuracy,
        recorded_at: now,
      },
    });
  }
}

export async function finalizeDriverTrip(tripId: string, rawPoints: GpsCoordinate[]) {
  return invokeEdgeFunction<{
    trip: Trip;
    route: LearnedRoute | null;
    isNewRoute: boolean;
    stats: { distanceKm: number; avgSpeed: number; maxSpeed: number; pointCount: number };
  }>('finalize-trip', {
    trip_id: tripId,
    raw_points: rawPoints,
  });
}

export async function sendBusNotification(
  busId: string,
  notificationType: NotificationType,
  message: string
): Promise<void> {
  const { error } = await supabase.from('notifications').insert({
    bus_id: busId,
    notification_type: notificationType,
    message,
  });
  if (error) throw new Error(error.message);
}

export function subscribeToBusRealtime(
  busId: string,
  handlers: {
    onLocationBroadcast?: (loc: {
      latitude: number;
      longitude: number;
      speed: number;
      accuracy?: number;
      recorded_at: string;
      trip_id?: string;
    }) => void;
    onLocationDbInsert?: (loc: LiveLocation) => void;
    onTripChange?: (trip: Trip) => void;
    onNotificationInsert?: (n: BusNotification) => void;
    onRouteInsert?: (r: LearnedRoute) => void;
  }
): RealtimeChannel {
  const channel = supabase.channel(`bus-tracking:${busId}`, {
    config: { broadcast: { self: false } },
  });

  if (handlers.onLocationBroadcast) {
    channel.on('broadcast', { event: 'gps_update' }, ({ payload }) => {
      if (payload && typeof payload.latitude === 'number') {
        handlers.onLocationBroadcast?.(payload);
      }
    });
  }

  if (handlers.onLocationDbInsert) {
    channel.on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'live_locations',
        filter: `bus_id=eq.${busId}`,
      },
      (payload) => {
        handlers.onLocationDbInsert?.(payload.new as LiveLocation);
      }
    );
  }

  if (handlers.onTripChange) {
    channel.on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'trips',
        filter: `bus_id=eq.${busId}`,
      },
      (payload) => {
        if (payload.new) {
          handlers.onTripChange?.(payload.new as Trip);
        }
      }
    );
  }

  if (handlers.onNotificationInsert) {
    channel.on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'notifications',
        filter: `bus_id=eq.${busId}`,
      },
      (payload) => {
        handlers.onNotificationInsert?.(payload.new as BusNotification);
      }
    );
  }

  if (handlers.onRouteInsert) {
    channel.on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'routes',
        filter: `bus_id=eq.${busId}`,
      },
      (payload) => {
        handlers.onRouteInsert?.(payload.new as LearnedRoute);
      }
    );
  }

  channel.subscribe();
  return channel;
}
