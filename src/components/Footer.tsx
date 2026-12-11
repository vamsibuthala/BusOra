import { Bus, Code2, Github, GraduationCap, Linkedin, Mail, Phone, ShieldCheck } from 'lucide-react';
import type { UserRole } from '../types/database';

interface FooterProps {
  onSelectRole: (role: UserRole) => void;
}

const LINKEDIN_URL =
  'https://www.linkedin.com/in/vamsi-buthala-375859432?utm_source=share_via&utm_content=profile&utm_medium=member_android';
const GITHUB_URL = 'https://github.com/vamsibuthala/BusOra';

export function Footer({ onSelectRole }: FooterProps) {
  return (
    <footer className="mt-8 border-t border-navy-800 bg-navy-950 text-slate-300">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {/* Brand */}
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <img
                src="/logo.png"
                alt="BUSORA Logo"
                className="h-10 w-10 rounded-xl bg-white/10 object-contain p-1 ring-1 ring-sky-400/40"
              />
              <div>
                <span className="font-display text-xl font-bold tracking-tight text-white">
                  BUSORA
                </span>
                <p className="text-[11px] font-medium text-sky-400">
                  Smart College Bus Tracking
                </p>
              </div>
            </div>
            <p className="text-xs leading-relaxed text-slate-400">
              Routes are not configured. Routes are learned. Real-time GPS tracking, automatic
              directional route recognition, and live ETA updates for campus fleets.
            </p>
          </div>

          {/* Portals */}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-white">
              Access Portals
            </h4>
            <ul className="mt-4 space-y-2.5 text-xs">
              <li>
                <button
                  type="button"
                  onClick={() => onSelectRole('student')}
                  className="inline-flex items-center gap-2 text-slate-300 transition hover:text-sky-400"
                >
                  <GraduationCap className="h-3.5 w-3.5 text-sky-400" />
                  Student Live Tracker
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onSelectRole('driver')}
                  className="inline-flex items-center gap-2 text-slate-300 transition hover:text-sky-400"
                >
                  <Bus className="h-3.5 w-3.5 text-emerald-400" />
                  Driver Trip Console
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onSelectRole('admin')}
                  className="inline-flex items-center gap-2 text-slate-300 transition hover:text-sky-400"
                >
                  <ShieldCheck className="h-3.5 w-3.5 text-amber-400" />
                  Admin Fleet Console
                </button>
              </li>
            </ul>
          </div>

          {/* Developer Details */}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-white">
              Developer
            </h4>
            <ul className="mt-4 space-y-2.5 text-xs">
              <li>
                <p className="text-sm font-bold text-white">Vamsi Buthala</p>
                <p className="text-[11px] text-sky-300">
                  Full-Stack Developer &amp; System Architect
                </p>
              </li>
              <li className="flex items-center gap-2">
                <Mail className="h-3.5 w-3.5 shrink-0 text-sky-400" />
                <a
                  href="mailto:vamsibuthala@gmail.com"
                  className="text-slate-300 transition hover:text-sky-400"
                >
                  vamsibuthala@gmail.com
                </a>
              </li>
              <li className="flex items-center gap-2">
                <Phone className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                <a
                  href="tel:+916304652913"
                  className="text-slate-300 transition hover:text-emerald-400"
                >
                  +91 6304652913
                </a>
              </li>
              <li className="flex flex-wrap gap-2 pt-1">
                <a
                  href={LINKEDIN_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0a66c2] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#004182]"
                >
                  <Linkedin className="h-3.5 w-3.5" />
                  LinkedIn
                </a>
                <a
                  href={GITHUB_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-white/20"
                >
                  <Github className="h-3.5 w-3.5" />
                  GitHub
                </a>
              </li>
            </ul>
          </div>

          {/* Platform Stack */}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-white">
              Platform Architecture
            </h4>
            <p className="mt-4 text-xs leading-relaxed text-slate-400">
              Engineered as a mobile-first installable PWA with automatic GPS route learning,
              PostgreSQL Row Level Security, and low-latency Realtime telemetry.
            </p>
            <div className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-sky-400/20 bg-sky-500/10 px-2.5 py-1 text-[11px] font-medium text-sky-300">
              <Code2 className="h-3.5 w-3.5" />
              React · TypeScript · Supabase · Leaflet
            </div>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-2 border-t border-navy-800/80 pt-6 text-center text-xs text-slate-500 sm:flex-row">
          <p>
            &copy; {new Date().getFullYear()} BUSORA. All rights reserved.
          </p>
          <p>
            Designed &amp; developed by <strong className="text-slate-300">Vamsi Buthala</strong>
          </p>
        </div>
      </div>
    </footer>
  );
}
