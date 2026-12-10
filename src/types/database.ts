export type UserRole = 'admin' | 'driver' | 'student';
export type BusStatus = 'idle' | 'running' | 'maintenance' | 'inactive';
export type DriverAccountStatus = 'active' | 'inactive' | 'suspended';
export type TripStatus = 'not_started' | 'in_progress' | 'completed' | 'cancelled';
export type RouteDirection = 'outbound' | 'inbound' | 'loop';
export type NotificationType =
  | 'trip_started'
  | 'trip_ended'
  | 'route_learned'
  | 'delay'
  | 'emergency'
  | 'info';

export interface GpsCoordinate {
  lat: number;
  lng: number;
  speed?: number;
  accuracy?: number;
  timestamp?: string;
}

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  role: UserRole;
  mobile_number: string;
  created_at: string;
}

export interface Bus {
  id: string;
  bus_number: string;
  registration_number: string;
  driver_id: string | null;
  status: BusStatus;
  last_latitude: number | null;
  last_longitude: number | null;
  last_speed: number | null;
  last_location_at: string | null;
  created_at: string;
}

export interface DriverRecord {
  id: string;
  profile_id: string;
  assigned_bus_id: string | null;
  account_status: DriverAccountStatus;
  created_at: string;
  profile?: Profile;
  bus?: Bus | null;
}

export interface StudentRecord {
  id: string;
  profile_id: string;
  roll_number: string;
  department: string;
  academic_year: string;
  assigned_bus_id: string | null;
  created_at: string;
  profile?: Profile;
  bus?: Bus | null;
}

export interface LearnedRoute {
  id: string;
  bus_id: string;
  route_name: string;
  coordinates: GpsCoordinate[];
  total_distance: number;
  direction: RouteDirection;
  start_label?: string;
  end_label?: string;
  trip_count: number;
  avg_speed: number | null;
  created_at: string;
  last_used_at: string;
}

export interface Trip {
  id: string;
  bus_id: string;
  driver_id: string;
  start_time: string;
  end_time: string | null;
  start_latitude: number;
  start_longitude: number;
  end_latitude: number | null;
  end_longitude: number | null;
  distance: number;
  average_speed: number;
  max_speed: number;
  trip_status: TripStatus;
  route_id: string | null;
}

export interface LiveLocation {
  id: string;
  bus_id: string;
  trip_id: string | null;
  latitude: number;
  longitude: number;
  speed: number;
  accuracy: number | null;
  recorded_at: string;
}

export interface BusNotification {
  id: string;
  bus_id: string;
  message: string;
  notification_type: NotificationType;
  created_at: string;
}

export interface BusOverview {
  bus_id: string;
  bus_number: string;
  registration_number: string;
  status: BusStatus;
  last_latitude: number | null;
  last_longitude: number | null;
  last_speed: number | null;
  last_location_at: string | null;
  driver_name: string;
}
