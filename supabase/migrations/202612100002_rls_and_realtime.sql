-- ============================================================================
-- BUSORA: Triggers, Helper Functions, Row Level Security (RLS) & Realtime
-- ============================================================================

-- 1. Trigger: Populate PostGIS point & update bus latest position on live_locations insert
CREATE OR REPLACE FUNCTION public.handle_live_location_insert()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  IF NEW.location_point IS NULL THEN
    NEW.location_point := extensions.ST_SetSRID(extensions.ST_MakePoint(NEW.longitude, NEW.latitude), 4326)::extensions.geography;
  END IF;

  UPDATE public.buses
  SET
    last_latitude = NEW.latitude,
    last_longitude = NEW.longitude,
    last_speed = NEW.speed,
    last_location_at = NEW.recorded_at,
    status = CASE WHEN status = 'idle' THEN 'running' ELSE status END
  WHERE id = NEW.bus_id;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_live_location_insert ON public.live_locations;
CREATE TRIGGER trg_live_location_insert
  BEFORE INSERT ON public.live_locations
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_live_location_insert();

-- 2. Trigger: Prevent non-admins from changing their own role in profiles
CREATE OR REPLACE FUNCTION public.prevent_role_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin'
    ) THEN
      RAISE EXCEPTION 'Only administrators may change user roles';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_role_escalation ON public.profiles;
CREATE TRIGGER trg_prevent_role_escalation
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_role_escalation();

-- 3. Trigger: Populate PostGIS LineString on routes from coordinates JSONB
CREATE OR REPLACE FUNCTION public.handle_route_geom()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  pts extensions.geometry[];
BEGIN
  IF jsonb_typeof(NEW.coordinates) = 'array' AND jsonb_array_length(NEW.coordinates) >= 2 THEN
    SELECT array_agg(
      extensions.ST_SetSRID(
        extensions.ST_MakePoint((elem->>'lng')::double precision, (elem->>'lat')::double precision),
        4326
      )
    )
    INTO pts
    FROM jsonb_array_elements(NEW.coordinates) AS elem;

    IF array_length(pts, 1) >= 2 THEN
      NEW.path_geom := extensions.ST_MakeLine(pts)::extensions.geography;
    END IF;
  END IF;
  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_route_geom ON public.routes;
CREATE TRIGGER trg_route_geom
  BEFORE INSERT OR UPDATE OF coordinates ON public.routes
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_route_geom();

-- 4. Security Definer Helper Functions for RLS
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin'
  );
$$;

CREATE OR REPLACE FUNCTION public.current_driver_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT id FROM public.drivers
  WHERE profile_id = auth.uid() AND account_status = 'active'
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.current_assigned_bus_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT assigned_bus_id FROM public.drivers WHERE profile_id = auth.uid() AND account_status = 'active' LIMIT 1),
    (SELECT assigned_bus_id FROM public.students WHERE profile_id = auth.uid() LIMIT 1)
  );
$$;

-- 5. Atomic Admin RPC: Assign or unassign a driver to a bus cleanly
CREATE OR REPLACE FUNCTION public.admin_assign_driver_to_bus(
  p_bus_id UUID,
  p_driver_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prev_driver_id UUID;
  v_prev_bus_id UUID;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: admin privileges required';
  END IF;

  -- Clear any driver previously assigned to p_bus_id
  SELECT driver_id INTO v_prev_driver_id FROM public.buses WHERE id = p_bus_id;
  IF v_prev_driver_id IS NOT NULL THEN
    UPDATE public.drivers SET assigned_bus_id = NULL WHERE id = v_prev_driver_id;
    UPDATE public.buses SET driver_id = NULL WHERE id = p_bus_id;
  END IF;

  IF p_driver_id IS NOT NULL THEN
    -- Clear any bus previously assigned to p_driver_id
    SELECT assigned_bus_id INTO v_prev_bus_id FROM public.drivers WHERE id = p_driver_id;
    IF v_prev_bus_id IS NOT NULL THEN
      UPDATE public.buses SET driver_id = NULL WHERE id = v_prev_bus_id;
    END IF;

    UPDATE public.drivers SET assigned_bus_id = p_bus_id WHERE id = p_driver_id;
    UPDATE public.buses SET driver_id = p_driver_id WHERE id = p_bus_id;
  END IF;
END;
$$;

-- 6. Safe RPC for Student/Driver to get their assigned bus + driver's name (no PII exposure)
CREATE OR REPLACE FUNCTION public.get_my_bus_overview()
RETURNS TABLE (
  bus_id UUID,
  bus_number TEXT,
  registration_number TEXT,
  status TEXT,
  last_latitude DOUBLE PRECISION,
  last_longitude DOUBLE PRECISION,
  last_speed DOUBLE PRECISION,
  last_location_at TIMESTAMPTZ,
  driver_name TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    b.id AS bus_id,
    b.bus_number,
    b.registration_number,
    b.status,
    b.last_latitude,
    b.last_longitude,
    b.last_speed,
    b.last_location_at,
    COALESCE(p.full_name, 'Unassigned') AS driver_name
  FROM public.buses b
  LEFT JOIN public.drivers d ON d.id = b.driver_id
  LEFT JOIN public.profiles p ON p.id = d.profile_id
  WHERE b.id = public.current_assigned_bus_id();
$$;

-- 7. Enable Row Level Security on all tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.buses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.drivers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.routes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trips ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.live_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_auth_attempts ENABLE ROW LEVEL SECURITY;

-- Profiles policies
DROP POLICY IF EXISTS "Admins full access to profiles" ON public.profiles;
CREATE POLICY "Admins full access to profiles"
  ON public.profiles FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
CREATE POLICY "Users can view own profile"
  ON public.profiles FOR SELECT
  USING (id = auth.uid());

DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
CREATE POLICY "Users can update own profile"
  ON public.profiles FOR UPDATE
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

-- Buses policies
DROP POLICY IF EXISTS "Admins full access to buses" ON public.buses;
CREATE POLICY "Admins full access to buses"
  ON public.buses FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Assigned users can view their bus" ON public.buses;
CREATE POLICY "Assigned users can view their bus"
  ON public.buses FOR SELECT
  USING (id = public.current_assigned_bus_id());

DROP POLICY IF EXISTS "Assigned driver can update bus status" ON public.buses;
CREATE POLICY "Assigned driver can update bus status"
  ON public.buses FOR UPDATE
  USING (id = public.current_assigned_bus_id() AND public.current_driver_id() IS NOT NULL)
  WITH CHECK (id = public.current_assigned_bus_id() AND public.current_driver_id() IS NOT NULL);

-- Drivers policies
DROP POLICY IF EXISTS "Admins full access to drivers" ON public.drivers;
CREATE POLICY "Admins full access to drivers"
  ON public.drivers FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Drivers can view own driver record" ON public.drivers;
CREATE POLICY "Drivers can view own driver record"
  ON public.drivers FOR SELECT
  USING (profile_id = auth.uid());

-- Students policies (strictly own row or admin; never expose sibling students)
DROP POLICY IF EXISTS "Admins full access to students" ON public.students;
CREATE POLICY "Admins full access to students"
  ON public.students FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Students can view own student record" ON public.students;
CREATE POLICY "Students can view own student record"
  ON public.students FOR SELECT
  USING (profile_id = auth.uid());

-- Routes policies
DROP POLICY IF EXISTS "Admins full access to routes" ON public.routes;
CREATE POLICY "Admins full access to routes"
  ON public.routes FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Assigned users can view bus routes" ON public.routes;
CREATE POLICY "Assigned users can view bus routes"
  ON public.routes FOR SELECT
  USING (bus_id = public.current_assigned_bus_id());

DROP POLICY IF EXISTS "Assigned driver can record learned routes" ON public.routes;
CREATE POLICY "Assigned driver can record learned routes"
  ON public.routes FOR INSERT
  WITH CHECK (bus_id = public.current_assigned_bus_id() AND public.current_driver_id() IS NOT NULL);

DROP POLICY IF EXISTS "Assigned driver can update bus routes" ON public.routes;
CREATE POLICY "Assigned driver can update bus routes"
  ON public.routes FOR UPDATE
  USING (bus_id = public.current_assigned_bus_id() AND public.current_driver_id() IS NOT NULL)
  WITH CHECK (bus_id = public.current_assigned_bus_id() AND public.current_driver_id() IS NOT NULL);

-- Trips policies
DROP POLICY IF EXISTS "Admins full access to trips" ON public.trips;
CREATE POLICY "Admins full access to trips"
  ON public.trips FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Assigned users can view bus trips" ON public.trips;
CREATE POLICY "Assigned users can view bus trips"
  ON public.trips FOR SELECT
  USING (bus_id = public.current_assigned_bus_id());

DROP POLICY IF EXISTS "Assigned driver can start trip" ON public.trips;
CREATE POLICY "Assigned driver can start trip"
  ON public.trips FOR INSERT
  WITH CHECK (
    bus_id = public.current_assigned_bus_id()
    AND driver_id = public.current_driver_id()
  );

DROP POLICY IF EXISTS "Assigned driver can update own bus trip" ON public.trips;
CREATE POLICY "Assigned driver can update own bus trip"
  ON public.trips FOR UPDATE
  USING (
    bus_id = public.current_assigned_bus_id()
    AND driver_id = public.current_driver_id()
  )
  WITH CHECK (
    bus_id = public.current_assigned_bus_id()
    AND driver_id = public.current_driver_id()
  );

-- Live Locations policies
DROP POLICY IF EXISTS "Admins full access to live_locations" ON public.live_locations;
CREATE POLICY "Admins full access to live_locations"
  ON public.live_locations FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Assigned users can view bus live_locations" ON public.live_locations;
CREATE POLICY "Assigned users can view bus live_locations"
  ON public.live_locations FOR SELECT
  USING (bus_id = public.current_assigned_bus_id());

DROP POLICY IF EXISTS "Assigned driver can insert live_locations" ON public.live_locations;
CREATE POLICY "Assigned driver can insert live_locations"
  ON public.live_locations FOR INSERT
  WITH CHECK (
    bus_id = public.current_assigned_bus_id()
    AND public.current_driver_id() IS NOT NULL
  );

-- Notifications policies
DROP POLICY IF EXISTS "Admins full access to notifications" ON public.notifications;
CREATE POLICY "Admins full access to notifications"
  ON public.notifications FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Assigned users can view bus notifications" ON public.notifications;
CREATE POLICY "Assigned users can view bus notifications"
  ON public.notifications FOR SELECT
  USING (bus_id = public.current_assigned_bus_id());

DROP POLICY IF EXISTS "Assigned driver can create bus notifications" ON public.notifications;
CREATE POLICY "Assigned driver can create bus notifications"
  ON public.notifications FOR INSERT
  WITH CHECK (
    bus_id = public.current_assigned_bus_id()
    AND public.current_driver_id() IS NOT NULL
  );

-- student_auth_attempts: intentionally ZERO client policies (service_role only)

-- 8. Enable Supabase Realtime publication for live tables
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.buses;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.trips;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.live_locations;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.routes;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
