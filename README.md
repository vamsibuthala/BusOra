# BUSORA — Smart College Bus Tracking & Automatic Route Learning System

**BUSORA – Routes are not configured. Routes are learned.**

BUSORA is a mobile-first, installable Progressive Web App (PWA) for campus fleet management, live GPS bus tracking, and automatic geographic route learning powered by **React + TypeScript + Vite + Tailwind CSS + Leaflet (OpenStreetMap)** on the frontend and **Supabase (PostgreSQL + PostGIS + Auth + RLS + Realtime + Edge Functions)** on the backend.

---

## Core Architecture & Features

### 1. Automatic Route Learning Engine
- **Zero manual route or stop setup**: Drivers simply tap **START TRIP** and **END TRIP**.
- **GPS Noise Filtering**: Rejects invalid `(0,0)` coordinates, inaccurate readings (`> 75 m`), impossible teleport spikes (`> 140 km/h`), and stationary jitter (`< 12 m`), followed by Ramer-Douglas-Peucker simplification.
- **Direction-Aware Route Recognition**: Resamples journeys along arc length and computes directional point-to-point deviation (`avgDistM`, `p90DistM`, and start/end proximity) so repeat trips match existing routes while return journeys (`inbound` vs `outbound` vs `loop`) are learned as separate routes.
- **Multiple Routes per Bus**: Buses can automatically learn morning, evening, and alternate routes over time.

### 2. Three Role-Based Dashboards
- **Admin Dashboard**:
  - Add, edit, and delete buses; inspect availability and assign/unassign drivers atomically.
  - Register driver accounts, manage bus assignments, and activate/deactivate/suspend driver access.
  - Register students (roll number, department, academic year) and transfer students between buses.
  - **Automatic Bus Groups**: Assigning a student to a bus automatically groups them under that bus.
  - Inspect learned routes on an interactive Leaflet map, delete erroneous routes, and audit completed trips.
- **Driver Dashboard** (Mobile-first):
  - Displays assigned bus number, registration, GPS accuracy, Screen Wake Lock status, and trip status.
  - Clear GPS permission pre-prompt dialog before requesting Browser Geolocation.
  - One-tap **START TRIP** and **END TRIP** with live speed, average speed, max speed, distance, and route breadcrumb.
  - One-tap delay / departure / emergency alerts for assigned students.
- **Student Dashboard** (Mobile-first):
  - Secure **Bus Number + Roll Number** sign-in validated server-side via the `student-auth` Supabase Edge Function (with rate limiting and real Supabase Auth JWT sessions).
  - Live Leaflet map showing moving bus, learned route polyline, starting point, and destination.
  - Current speed, remaining distance, **Estimated Arrival Time (ETA)** clearly labeled as an estimate, last GPS update timestamp, stale-connection warning (`> 35s`), and real-time notifications.

---

## Technology Stack

- **Frontend**: React 18, TypeScript, Vite, Tailwind CSS, Lucide Icons, Leaflet.js + OpenStreetMap
- **Backend & Database**: Supabase PostgreSQL, PostGIS, Supabase Auth, Row Level Security (RLS), Supabase Realtime (Broadcast + Postgres Changes), Supabase Edge Functions (Deno)
- **Testing**: Vitest
- **Hosting**: Vercel (Frontend) + Supabase Cloud (Database, Auth, Realtime, Edge Functions)

---

## Project Structure

```text
busora/
├── public/
│   ├── icons/                # PWA icons (192x192, 512x512, maskable, apple-touch-icon)
│   ├── logo.png
│   ├── manifest.json         # Standalone PWA manifest
│   └── sw.js                 # App-shell service worker
├── src/
│   ├── components/           # LeafletMap, GpsPermissionModal, PwaInstallBanner
│   ├── context/              # AuthContext
│   ├── dashboards/
│   │   ├── admin/            # AdminDashboard
│   │   ├── driver/           # DriverDashboard
│   │   └── student/          # StudentDashboard
│   ├── layouts/              # AppShell (mobile bottom nav + desktop header)
│   ├── pages/                # LandingPage, AuthPage
│   ├── services/             # supabaseClient, busoraService
│   ├── styles/               # Tailwind CSS theme
│   ├── types/                # TypeScript database interfaces
│   └── utils/                # geo.ts & routeLearning.ts
├── supabase/
│   ├── config.toml
│   ├── functions/
│   │   ├── admin-manage-user/
│   │   ├── finalize-trip/
│   │   └── student-auth/
│   ├── migrations/           # Schema, PostGIS triggers, RLS & Realtime policies
│   ├── bootstrap-demo.mjs    # Optional initial user seeding script (service_role)
│   └── seed.sql
├── tests/
│   └── routeLearning.test.ts # Route learning, filtering, and ETA unit tests
├── docs/
│   └── SETUP.md
├── .env.example
├── index.html
├── package.json
├── tailwind.config.ts
├── tsconfig.json
├── vercel.json
└── vite.config.ts
```

---

## Local Installation & Running

1. **Install dependencies**:
   ```bash
   npm install
   ```
2. **Configure environment variables**:
   Copy `.env.example` to `.env`:
   ```env
   VITE_SUPABASE_URL=https://your-project-ref.supabase.co
   VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
   VITE_COLLEGE_NAME=Vemu Institute of Technology
   ```
3. **Run unit tests and typecheck**:
   ```bash
   npm run typecheck
   npm test
   ```
4. **Start local dev server**:
   ```bash
   npm run dev
   ```
5. **Build for production**:
   ```bash
   npm run build
   ```

---

## Supabase Configuration & Migrations

1. Link your Supabase project:
   ```bash
   npx supabase link --project-ref <your-project-ref>
   ```
2. Push PostgreSQL migrations (schema, PostGIS, triggers, RLS policies, Realtime publication):
   ```bash
   npx supabase db push
   ```
3. Deploy Edge Functions:
   ```bash
   npx supabase functions deploy student-auth --no-verify-jwt
   npx supabase functions deploy admin-manage-user
   npx supabase functions deploy finalize-trip
   ```
   > `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` are injected automatically inside Supabase Edge Functions. Never expose `SUPABASE_SERVICE_ROLE_KEY` in frontend `.env` or Vercel client variables.

---

## Authentication & Security Model

- **Admins & Drivers**: Sign in via Supabase Auth email/password. RLS restricts drivers strictly to their `assigned_bus_id` and active trips (`idx_trips_one_active_per_bus`).
- **Students**: Enter **Bus Number** + **Roll Number**. The `student-auth` Edge Function rate-limits failed attempts (8 failures / 15 min), verifies the student belongs to that bus group, and issues a genuine Supabase Auth JWT session. Students can only read their own assigned bus data via RLS and `get_my_bus_overview()`. Logging out clears the session so credentials must be re-entered.

---

## Vercel Deployment

- **Framework Preset**: `Vite`
- **Build Command**: `npm run build`
- **Output Directory**: `dist`
- **Environment Variables**:
  - `VITE_SUPABASE_URL`
  - `VITE_SUPABASE_ANON_KEY`
  - `VITE_COLLEGE_NAME` (optional)

---

## GPS Permissions & Known Browser Limitations

- **HTTPS Required**: The Browser Geolocation API (`navigator.geolocation`) only works on `https://` origins (such as Vercel production URLs) or `localhost`.
- **Mobile Background GPS Limitation**: A browser-based PWA cannot guarantee continuous background GPS tracking when the user locks their phone screen or switches away from the browser on Android/iOS. BUSORA requests the Screen Wake Lock API during active trips and advises drivers to keep the Driver Dashboard open on screen until tapping **END TRIP**. If true locked-screen background tracking is required in production, wrap the driver tracker in a native Android/Capacitor background location service.
