import { ArrowRight, Bus, Compass, GraduationCap, MapPin, Navigation, ShieldCheck } from 'lucide-react';
import { Footer } from '../components/Footer';
import { PwaInstallBanner } from '../components/PwaInstallBanner';
import type { InfoSection } from './InfoPage';
import type { UserRole } from '../types/database';

interface LandingPageProps {
  onSelectRole: (role: UserRole) => void;
  onOpenInfo: (section: InfoSection) => void;
}

export function LandingPage({ onSelectRole, onOpenInfo }: LandingPageProps) {
  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-800">
      {/* Hero */}
      <section className="relative overflow-hidden bg-gradient-to-br from-navy-950 via-navy-900 to-navy-800 text-white">
        <div className="absolute -right-24 -top-24 h-80 w-80 rounded-full bg-sky-500/15 blur-3xl" />
        <div className="absolute -left-16 bottom-0 h-64 w-64 rounded-full bg-sky-400/10 blur-3xl" />

        <div className="relative mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-16">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <img
                src="/logo.png"
                alt="BUSORA"
                className="h-11 w-11 rounded-2xl bg-white/10 object-contain p-1.5 ring-1 ring-sky-400/40"
              />
              <div>
                <h1 className="font-display text-xl font-bold tracking-tight sm:text-2xl">
                  BUSORA
                </h1>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onSelectRole('student')}
              className="rounded-xl bg-sky-500 px-4 py-2 text-xs font-bold text-white shadow-glow transition hover:bg-sky-400 sm:text-sm"
            >
              Track My Bus
            </button>
          </div>

          <div className="mt-10 grid items-center gap-8 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <span className="inline-flex items-center gap-2 rounded-full border border-sky-400/30 bg-sky-500/15 px-3 py-1 text-xs font-semibold text-sky-300">
                <Compass className="h-3.5 w-3.5" />
                Zero-Config Automatic Route Learning
              </span>
              <h2 className="mt-4 font-display text-3xl font-bold leading-tight sm:text-5xl">
                Every mile tracked live.{' '}
                <span className="text-sky-400">Every campus arrival on time.</span>
              </h2>
              <p className="mt-4 max-w-xl text-sm leading-relaxed text-slate-300 sm:text-base">
                BUSORA records live driver GPS journeys, filters signal noise, recognizes repeat
                and directional routes automatically, and streams real-time location, speed, and
                ETA estimates directly to assigned students.
              </p>

              <div className="mt-7 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => onSelectRole('student')}
                  className="inline-flex items-center gap-2 rounded-xl bg-sky-500 px-5 py-3 text-sm font-bold text-white shadow-glow transition hover:bg-sky-400"
                >
                  <GraduationCap className="h-4 w-4" />
                  Student Portal
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onSelectRole('driver')}
                  className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-5 py-3 text-sm font-bold text-white backdrop-blur transition hover:bg-white/20"
                >
                  <Bus className="h-4 w-4" />
                  Driver Portal
                </button>
                <button
                  type="button"
                  onClick={() => onSelectRole('admin')}
                  className="inline-flex items-center gap-2 rounded-xl border border-white/15 px-4 py-3 text-sm font-semibold text-slate-200 transition hover:bg-white/10"
                >
                  <ShieldCheck className="h-4 w-4" />
                  Admin
                </button>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="rounded-3xl border border-white/15 bg-white/10 p-5 backdrop-blur-md">
                <div className="flex items-center justify-between text-xs text-sky-300">
                  <span className="font-semibold">How Automatic Route Learning Works</span>
                  <Navigation className="h-4 w-4" />
                </div>
                <ol className="mt-4 space-y-3 text-xs text-slate-200">
                  <li className="flex items-start gap-3 rounded-2xl bg-navy-950/50 p-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-sky-500 font-bold text-white">
                      1
                    </span>
                    <div>
                      <p className="font-semibold text-white">Admin Assigns Bus Group</p>
                      <p className="text-slate-300">
                        Buses, drivers, and students are grouped cleanly with zero manual stops.
                      </p>
                    </div>
                  </li>
                  <li className="flex items-start gap-3 rounded-2xl bg-navy-950/50 p-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-sky-500 font-bold text-white">
                      2
                    </span>
                    <div>
                      <p className="font-semibold text-white">Driver Starts Trip</p>
                      <p className="text-slate-300">
                        GPS coordinates stream via Supabase Realtime and learn the route on completion.
                      </p>
                    </div>
                  </li>
                  <li className="flex items-start gap-3 rounded-2xl bg-navy-950/50 p-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-500 font-bold text-white">
                      3
                    </span>
                    <div>
                      <p className="font-semibold text-white">Students Track Live ETA</p>
                      <p className="text-slate-300">
                        Students enter Bus Number + Roll Number to view live map, speed &amp; ETA.
                      </p>
                    </div>
                  </li>
                </ol>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Role Cards & PWA Install */}
      <section className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <PwaInstallBanner />

        <div className="grid gap-4 md:grid-cols-3">
          <button
            type="button"
            onClick={() => onSelectRole('student')}
            className="card group p-6 text-left transition hover:-translate-y-0.5 hover:border-sky-300"
          >
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-sky-50 text-sky-600">
              <MapPin className="h-6 w-6" />
            </div>
            <h3 className="mt-4 text-lg font-bold text-navy-900">Student Dashboard</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
              Sign in securely with your Bus Number and Roll Number to track your assigned bus live.
            </p>
            <span className="mt-4 inline-flex items-center gap-1 text-xs font-bold text-sky-600 group-hover:gap-2 transition-all">
              Open Student Login <ArrowRight className="h-3.5 w-3.5" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => onSelectRole('driver')}
            className="card group p-6 text-left transition hover:-translate-y-0.5 hover:border-sky-300"
          >
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-navy-800 text-sky-400">
              <Bus className="h-6 w-6" />
            </div>
            <h3 className="mt-4 text-lg font-bold text-navy-900">Driver Dashboard</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
              One-tap Start &amp; End Trip with automatic GPS streaming, speed monitoring, and route learning.
            </p>
            <span className="mt-4 inline-flex items-center gap-1 text-xs font-bold text-navy-800 group-hover:gap-2 transition-all">
              Open Driver Login <ArrowRight className="h-3.5 w-3.5" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => onSelectRole('admin')}
            className="card group p-6 text-left transition hover:-translate-y-0.5 hover:border-sky-300"
          >
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <h3 className="mt-4 text-lg font-bold text-navy-900">Admin Console</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
              Manage buses, drivers, students, automatic bus groups, learned routes, and completed trips.
            </p>
            <span className="mt-4 inline-flex items-center gap-1 text-xs font-bold text-emerald-700 group-hover:gap-2 transition-all">
              Open Admin Login <ArrowRight className="h-3.5 w-3.5" />
            </span>
          </button>
        </div>
      </section>

      <div className="mt-auto">
        <Footer onSelectRole={onSelectRole} onOpenInfo={onOpenInfo} />
      </div>
    </div>
  );
}
