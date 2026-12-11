import React from 'react';
import { Bus, LogOut, ShieldCheck, UserCheck } from 'lucide-react';
import type { Profile } from '../types/database';

export interface NavItem {
  id: string;
  label: string;
  icon: React.ReactNode;
}

interface AppShellProps {
  profile: Profile | null;
  onLogout?: () => void;
  navItems?: NavItem[];
  activeNav?: string;
  onSelectNav?: (id: string) => void;
  children: React.ReactNode;
}

export function AppShell({
  profile,
  onLogout,
  navItems = [],
  activeNav,
  onSelectNav,
  children,
}: AppShellProps) {
  const roleLabel =
    profile?.role === 'admin'
      ? 'Admin'
      : profile?.role === 'driver'
      ? 'Driver'
      : profile?.role === 'student'
      ? 'Student'
      : null;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-800">
      <header className="sticky top-0 z-30 border-b border-navy-700/60 bg-navy-900 text-white shadow-sm">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <img
              src="/logo.png"
              alt="BUSORA Logo"
              className="h-9 w-9 rounded-xl bg-white/10 object-contain p-1 ring-1 ring-sky-400/40"
            />
            <div>
              <div className="flex items-center gap-2">
                <span className="font-display text-lg font-bold tracking-tight text-white">
                  BUSORA
                </span>
                {roleLabel && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-sky-300 ring-1 ring-sky-400/30">
                    {profile?.role === 'admin' ? (
                      <ShieldCheck className="h-3 w-3" />
                    ) : profile?.role === 'driver' ? (
                      <Bus className="h-3 w-3" />
                    ) : (
                      <UserCheck className="h-3 w-3" />
                    )}
                    {roleLabel}
                  </span>
                )}
              </div>
              <p className="hidden text-[11px] text-slate-300 lg:block">
                Smart College Bus Tracking &amp; Automatic Route Learning
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {navItems.length > 0 && (
              <nav className="hidden items-center gap-1 md:flex">
                {navItems.map((item) => {
                  const active = activeNav === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onSelectNav?.(item.id)}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                        active
                          ? 'bg-sky-500 text-white shadow-sm'
                          : 'text-slate-300 hover:bg-navy-800 hover:text-white'
                      }`}
                    >
                      {item.icon}
                      {item.label}
                    </button>
                  );
                })}
              </nav>
            )}

            {profile && onLogout && (
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-white/20"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-5 pb-24 sm:px-6 md:pb-8">
        {children}
      </main>

      {navItems.length > 0 && (
        <nav className="fixed bottom-0 left-0 right-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur md:hidden safe-bottom">
          <div className="mx-auto flex max-w-md items-center justify-around px-2 pt-1.5">
            {navItems.map((item) => {
              const active = activeNav === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectNav?.(item.id)}
                  className={`flex flex-1 flex-col items-center gap-0.5 rounded-xl py-1.5 text-[11px] font-semibold transition ${
                    active ? 'text-navy-800' : 'text-slate-400 hover:text-slate-600'
                  }`}
                >
                  <span className={active ? 'text-sky-600' : ''}>{item.icon}</span>
                  <span className="truncate max-w-[76px]">{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}
    </div>
  );
}
