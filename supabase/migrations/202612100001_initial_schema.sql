-- ============================================================================
-- BUSORA: Initial Database Schema Migration
-- Smart College Bus Tracking & Automatic Route Learning System
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "postgis" WITH SCHEMA extensions;

-- 1. Profiles Table (linked 1:1 with auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL CHECK (char_length(trim(full_name)) >= 2),
  email TEXT UNIQUE NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'driver', 'student')),
  mobile_number TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- 2. Buses Table
CREATE TABLE IF NOT EXISTS public.buses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bus_number TEXT UNIQUE NOT NULL CHECK (char_length(trim(bus_number)) >= 1),
  registration_number TEXT UNIQUE NOT NULL CHECK (char_length(trim(registration_number)) >= 3),
  driver_id UUID,
  status TEXT NOT NULL DEFAULT 'idle' CHECK (status IN ('idle', 'running', 'maintenance', 'inactive')),
  last_latitude DOUBLE PRECISION,
  last_longitude DOUBLE PRECISION,
  last_speed DOUBLE PRECISION DEFAULT 0,
  last_location_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- 3. Drivers Table
CREATE TABLE IF NOT EXISTS public.drivers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID UNIQUE NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  assigned_bus_id UUID UNIQUE REFERENCES public.buses(id) ON DELETE SET NULL,
  account_status TEXT NOT NULL DEFAULT 'active' CHECK (account_status IN ('active', 'inactive', 'suspended')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- Circular FK from buses.driver_id -> drivers.id (deferrable for atomic assignment)
ALTER TABLE public.buses
  DROP CONSTRAINT IF EXISTS fk_buses_driver;
ALTER TABLE public.buses
  ADD CONSTRAINT fk_buses_driver
  FOREIGN KEY (driver_id) REFERENCES public.drivers(id)
  ON DELETE SET NULL
  DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE public.buses
  DROP CONSTRAINT IF EXISTS uq_buses_driver_id;
ALTER TABLE public.buses
  ADD CONSTRAINT uq_buses_driver_id UNIQUE (driver_id);

-- 4. Students Table (Automatic Bus Group membership via assigned_bus_id)
CREATE TABLE IF NOT EXISTS public.students (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID UNIQUE NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  roll_number TEXT UNIQUE NOT NULL CHECK (char_length(trim(roll_number)) >= 2),
  department TEXT NOT NULL CHECK (char_length(trim(department)) >= 2),
  academic_year TEXT NOT NULL CHECK (char_length(trim(academic_year)) >= 1),
  assigned_bus_id UUID REFERENCES public.buses(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- 5. Routes Table (Automatically learned from driver GPS journeys)
CREATE TABLE IF NOT EXISTS public.routes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bus_id UUID NOT NULL REFERENCES public.buses(id) ON DELETE CASCADE,
  route_name TEXT NOT NULL,
  coordinates JSONB NOT NULL DEFAULT '[]'::jsonb,
  path_geom extensions.geography(LineString, 4326),
  total_distance DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK (total_distance >= 0),
  direction TEXT NOT NULL DEFAULT 'outbound' CHECK (direction IN ('outbound', 'inbound', 'loop')),
  start_label TEXT DEFAULT '',
  end_label TEXT DEFAULT '',
  trip_count INTEGER NOT NULL DEFAULT 1 CHECK (trip_count >= 1),
  avg_speed DOUBLE PRECISION DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  last_used_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- 6. Trips Table
CREATE TABLE IF NOT EXISTS public.trips (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bus_id UUID NOT NULL REFERENCES public.buses(id) ON DELETE CASCADE,
  driver_id UUID NOT NULL REFERENCES public.drivers(id) ON DELETE CASCADE,
  start_time TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  end_time TIMESTAMPTZ,
  start_latitude DOUBLE PRECISION NOT NULL,
  start_longitude DOUBLE PRECISION NOT NULL,
  end_latitude DOUBLE PRECISION,
  end_longitude DOUBLE PRECISION,
  distance DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK (distance >= 0),
  average_speed DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK (average_speed >= 0),
  max_speed DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK (max_speed >= 0),
  trip_status TEXT NOT NULL DEFAULT 'in_progress' CHECK (trip_status IN ('not_started', 'in_progress', 'completed', 'cancelled')),
  route_id UUID REFERENCES public.routes(id) ON DELETE SET NULL
);

-- Enforce single active trip per bus at the database level
CREATE UNIQUE INDEX IF NOT EXISTS idx_trips_one_active_per_bus
  ON public.trips (bus_id)
  WHERE trip_status = 'in_progress';

-- 7. Live Locations Table
CREATE TABLE IF NOT EXISTS public.live_locations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bus_id UUID NOT NULL REFERENCES public.buses(id) ON DELETE CASCADE,
  trip_id UUID REFERENCES public.trips(id) ON DELETE CASCADE,
  latitude DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  location_point extensions.geography(Point, 4326),
  speed DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK (speed >= 0),
  accuracy DOUBLE PRECISION,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- 8. Notifications Table
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bus_id UUID NOT NULL REFERENCES public.buses(id) ON DELETE CASCADE,
  message TEXT NOT NULL,
  notification_type TEXT NOT NULL CHECK (notification_type IN ('trip_started', 'trip_ended', 'route_learned', 'delay', 'emergency', 'info')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- 9. Student Auth Rate-Limiting Table (service_role only)
CREATE TABLE IF NOT EXISTS public.student_auth_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  identifier TEXT NOT NULL,
  success BOOLEAN NOT NULL DEFAULT FALSE,
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- Performance Indexes
CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);
CREATE INDEX IF NOT EXISTS idx_buses_bus_number_upper ON public.buses (upper(bus_number));
CREATE INDEX IF NOT EXISTS idx_buses_status ON public.buses(status);
CREATE INDEX IF NOT EXISTS idx_drivers_assigned_bus ON public.drivers(assigned_bus_id);
CREATE INDEX IF NOT EXISTS idx_students_assigned_bus ON public.students(assigned_bus_id);
CREATE INDEX IF NOT EXISTS idx_students_roll_upper ON public.students (upper(roll_number));
CREATE INDEX IF NOT EXISTS idx_routes_bus_last_used ON public.routes(bus_id, last_used_at DESC);
CREATE INDEX IF NOT EXISTS idx_routes_path_geom ON public.routes USING GIST(path_geom);
CREATE INDEX IF NOT EXISTS idx_trips_bus_start ON public.trips(bus_id, start_time DESC);
CREATE INDEX IF NOT EXISTS idx_trips_route ON public.trips(route_id);
CREATE INDEX IF NOT EXISTS idx_live_locations_bus_recorded ON public.live_locations(bus_id, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_live_locations_trip_recorded ON public.live_locations(trip_id, recorded_at ASC);
CREATE INDEX IF NOT EXISTS idx_notifications_bus_created ON public.notifications(bus_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_student_auth_attempts_id_time ON public.student_auth_attempts(identifier, attempted_at DESC);
