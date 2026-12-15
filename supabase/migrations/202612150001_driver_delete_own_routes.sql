-- Allow active assigned drivers to delete erroneous learned routes for their own bus
DROP POLICY IF EXISTS "Assigned driver can delete own bus routes" ON public.routes;
CREATE POLICY "Assigned driver can delete own bus routes"
  ON public.routes FOR DELETE
  USING (
    bus_id = public.current_assigned_bus_id()
    AND public.current_driver_id() IS NOT NULL
  );
