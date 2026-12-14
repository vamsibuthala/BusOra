import { ArrowLeft, Bus, Compass, FileText, Info, Lock, ShieldCheck } from 'lucide-react';
import { Footer } from '../components/Footer';
import type { UserRole } from '../types/database';

export type InfoSection = 'about' | 'terms' | 'privacy';

interface InfoPageProps {
  section: InfoSection;
  onSelectSection: (section: InfoSection) => void;
  onSelectRole: (role: UserRole) => void;
  onBackHome: () => void;
}

export function InfoPage({
  section,
  onSelectSection,
  onSelectRole,
  onBackHome,
}: InfoPageProps) {
  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-800">
      <header className="border-b border-navy-700/60 bg-navy-900 text-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <img
              src="/logo.png"
              alt="BUSORA"
              className="h-9 w-9 rounded-xl bg-white/10 object-contain p-1 ring-1 ring-sky-400/40"
            />
            <span className="font-display text-lg font-bold tracking-tight">BUSORA</span>
          </div>
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white/20"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Home
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">
        <div className="mb-6 flex flex-wrap gap-2">
          {(
            [
              { id: 'about', label: 'About App', icon: Info },
              { id: 'terms', label: 'Terms & Conditions', icon: FileText },
              { id: 'privacy', label: 'Privacy Policy', icon: Lock },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectSection(item.id)}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
                  active
                    ? 'bg-navy-800 text-white shadow-sm'
                    : 'border border-slate-200 bg-white text-slate-600 hover:text-navy-900'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>

        {section === 'about' && (
          <article className="card space-y-6 p-6 sm:p-8">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-sky-50 text-sky-600">
                <Compass className="h-6 w-6" />
              </div>
              <div>
                <h1 className="font-display text-2xl font-bold text-navy-900">About BUSORA</h1>
                <p className="text-xs text-slate-500">
                  Smart College Bus Tracking &amp; Automatic Route Learning System
                </p>
              </div>
            </div>

            <p className="text-sm leading-relaxed text-slate-600">
              <strong>BUSORA</strong> is a mobile-first college transit platform built around a
              simple promise: <strong>Every mile tracked live. Every campus arrival on time.</strong>{' '}
              Instead of requiring administrators to manually draw stops and polylines, BUSORA
              learns campus bus routes directly from real journeys recorded by drivers.
            </p>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <Bus className="h-5 w-5 text-navy-800" />
                <h2 className="mt-2 text-sm font-bold text-navy-900">Automatic Route Learning</h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Filters GPS noise and jitter, identifies repeat and directional routes
                  (outbound, inbound, and loop), and prevents duplicate route entries.
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <ShieldCheck className="h-5 w-5 text-emerald-600" />
                <h2 className="mt-2 text-sm font-bold text-navy-900">Role-Isolated Security</h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Dedicated Admin, Driver, and Student dashboards backed by Supabase Auth and
                  PostgreSQL Row Level Security so students only access their assigned bus.
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <Info className="h-5 w-5 text-sky-600" />
                <h2 className="mt-2 text-sm font-bold text-navy-900">Live Speed &amp; ETA</h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Streams driver coordinates in real time, displays live bus movement on
                  OpenStreetMap, and calculates estimated arrival times and alerts.
                </p>
              </div>
            </div>

            <div className="rounded-2xl bg-navy-900 p-5 text-xs text-slate-200">
              <p className="font-bold text-white">Developed by Vamsi Buthala</p>
              <p className="mt-1 text-slate-300">
                Full-Stack Developer &amp; System Architect &middot; Contact: vamsibuthala@gmail.com
              </p>
            </div>
          </article>
        )}

        {section === 'terms' && (
          <article className="card space-y-5 p-6 sm:p-8">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-navy-800 text-sky-400">
                <FileText className="h-6 w-6" />
              </div>
              <div>
                <h1 className="font-display text-2xl font-bold text-navy-900">
                  Terms &amp; Conditions
                </h1>
                <p className="text-xs text-slate-500">Effective Date: December 2026</p>
              </div>
            </div>

            <div className="space-y-4 text-sm leading-relaxed text-slate-600">
              <section>
                <h2 className="text-sm font-bold text-navy-900">1. Authorized Campus Use</h2>
                <p className="mt-1 text-xs leading-relaxed">
                  BUSORA is intended solely for authorized college transport administrators, assigned
                  bus drivers, and registered students. Students may only access tracking data for
                  the bus assigned to their roll number.
                </p>
              </section>

              <section>
                <h2 className="text-sm font-bold text-navy-900">2. Safe Driver Operation</h2>
                <p className="mt-1 text-xs leading-relaxed">
                  Drivers must start and end trips only when the bus is safely parked or stationary.
                  Do not interact with the application while the vehicle is in motion.
                </p>
              </section>

              <section>
                <h2 className="text-sm font-bold text-navy-900">3. ETA &amp; GPS Estimates</h2>
                <p className="mt-1 text-xs leading-relaxed">
                  Speed, remaining distance, and Estimated Arrival Times (ETA) are best-effort
                  estimates derived from device GPS signals, learned routes, and traffic conditions.
                  Mobile network dropouts or browser backgrounding may pause live updates.
                </p>
              </section>

              <section>
                <h2 className="text-sm font-bold text-navy-900">4. Account Responsibility</h2>
                <p className="mt-1 text-xs leading-relaxed">
                  Users must keep login credentials confidential and report unauthorized access or
                  incorrect bus assignments to the transport administrator immediately.
                </p>
              </section>
            </div>
          </article>
        )}

        {section === 'privacy' && (
          <article className="card space-y-5 p-6 sm:p-8">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
                <Lock className="h-6 w-6" />
              </div>
              <div>
                <h1 className="font-display text-2xl font-bold text-navy-900">Privacy Policy</h1>
                <p className="text-xs text-slate-500">Effective Date: December 2026</p>
              </div>
            </div>

            <div className="space-y-4 text-sm leading-relaxed text-slate-600">
              <section>
                <h2 className="text-sm font-bold text-navy-900">1. Information We Collect</h2>
                <p className="mt-1 text-xs leading-relaxed">
                  BUSORA stores account details provided by your transport administrator (name,
                  role, email/mobile for staff, and roll number, department, academic year, and
                  assigned bus for students).
                </p>
              </section>

              <section>
                <h2 className="text-sm font-bold text-navy-900">2. Location Data Usage</h2>
                <p className="mt-1 text-xs leading-relaxed">
                  GPS location data is collected strictly from the Driver Dashboard while a trip is
                  actively in progress. Location coordinates are used solely to show live bus
                  progress to assigned students and to learn bus routes automatically. Student
                  devices are never tracked.
                </p>
              </section>

              <section>
                <h2 className="text-sm font-bold text-navy-900">3. Data Access &amp; Protection</h2>
                <p className="mt-1 text-xs leading-relaxed">
                  All records are protected by Supabase Authentication and PostgreSQL Row Level
                  Security (RLS). Students cannot view other students&apos; records or track buses
                  they are not assigned to. Data is never sold or shared with third-party
                  advertisers.
                </p>
              </section>

              <section>
                <h2 className="text-sm font-bold text-navy-900">4. Contact</h2>
                <p className="mt-1 text-xs leading-relaxed">
                  For privacy inquiries or account removal requests, contact your institution&apos;s
                  transport administrator or email{' '}
                  <a
                    href="mailto:vamsibuthala@gmail.com"
                    className="font-semibold text-sky-600 hover:underline"
                  >
                    vamsibuthala@gmail.com
                  </a>
                  .
                </p>
              </section>
            </div>
          </article>
        )}
      </main>

      <Footer onSelectRole={onSelectRole} onOpenInfo={onSelectSection} />
    </div>
  );
}
