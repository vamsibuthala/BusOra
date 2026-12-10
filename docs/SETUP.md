# BUSORA Setup & Bootstrap Guide

## 1. Initial Admin & Sample Fleet Seeding

After pushing Supabase migrations (`npx supabase db push`) and deploying Edge Functions:

1. Ensure the sample buses exist (via `supabase/seed.sql` or Admin UI).
2. Run the bootstrap script once locally with your Supabase Service Role key (never commit this key):

```powershell
$env:SUPABASE_URL="https://your-project-ref.supabase.co"
$env:SUPABASE_SERVICE_ROLE_KEY="your-service-role-key"
node supabase/bootstrap-demo.mjs
```

This creates:
- Admin account (`admin@busora.app`)
- Sample Driver accounts assigned to `BUS-01` and `BUS-02`
- Sample Student accounts grouped under `BUS-01` and `BUS-02`

## 2. Verifying Workflows

1. **Admin**: Sign in with the Admin email/password, inspect Buses, Drivers, Students, and Bus Groups.
2. **Driver**: Sign in on mobile (HTTPS) with a Driver account, tap **START TRIP**, grant GPS permission, move along a path, and tap **END TRIP** to observe automatic route creation.
3. **Student**: Sign in with Bus Number (e.g. `BUS-01`) and Roll Number (e.g. `23A91A0501`) to watch live GPS updates, speed, ETA estimate, and notifications.
