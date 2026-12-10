-- ============================================================================
-- BUSORA Seed Data (Sample Buses)
-- Note: User accounts (Admin, Drivers, Students) are provisioned via Supabase Auth
-- using the setup/seed script or Edge Function so auth.users & profiles stay synced.
-- ============================================================================

INSERT INTO public.buses (bus_number, registration_number, status)
VALUES
  ('BUS-01', 'AP-03-TD-1001', 'idle'),
  ('BUS-02', 'AP-03-TD-1002', 'idle'),
  ('BUS-03', 'AP-03-TD-1003', 'idle')
ON CONFLICT (bus_number) DO NOTHING;
