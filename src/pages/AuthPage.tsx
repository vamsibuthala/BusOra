import React, { useState } from 'react';
import { ArrowLeft, Bus, GraduationCap, Lock, Mail, ShieldCheck, UserCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  signInStudentWithBusAndRoll,
  signInWithEmailPassword,
} from '../services/busoraService';
import { isSupabaseConfigured } from '../services/supabaseClient';
import type { UserRole } from '../types/database';

interface AuthPageProps {
  initialRole: UserRole;
  onBack: () => void;
}

export function AuthPage({ initialRole, onBack }: AuthPageProps) {
  const { refreshContext } = useAuth();
  const [role, setRole] = useState<UserRole>(initialRole);
  const [busNumber, setBusNumber] = useState('');
  const [rollNumber, setRollNumber] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!isSupabaseConfigured) {
      setErrorMsg(
        'Supabase environment variables (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY) are missing.'
      );
      return;
    }

    setSubmitting(true);
    try {
      if (role === 'student') {
        if (!busNumber.trim() || !rollNumber.trim()) {
          throw new Error('Please enter both your Bus Number and Roll Number.');
        }
        await signInStudentWithBusAndRoll(busNumber, rollNumber);
      } else {
        if (!email.trim() || !password) {
          throw new Error('Please enter your email and password.');
        }
        await signInWithEmailPassword(email, password);
      }
      await refreshContext();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-center bg-gradient-to-b from-navy-950 via-navy-900 to-navy-800 px-4 py-8">
      <div className="mx-auto w-full max-w-md">
        <button
          type="button"
          onClick={onBack}
          className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold text-sky-300 hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Home
        </button>

        <div className="rounded-3xl bg-white p-6 shadow-2xl sm:p-8">
          <div className="flex items-center gap-3">
            <img
              src="/logo.png"
              alt="BUSORA"
              className="h-11 w-11 rounded-2xl bg-navy-900 p-1.5 object-contain"
            />
            <div>
              <h1 className="font-display text-xl font-bold text-navy-900">Sign in to BUSORA</h1>
              <p className="text-xs text-slate-500">Select your role to continue</p>
            </div>
          </div>

          {/* Role selector tabs */}
          <div className="mt-5 grid grid-cols-3 gap-1.5 rounded-2xl bg-slate-100 p-1">
            {(
              [
                { id: 'student', label: 'Student', icon: GraduationCap },
                { id: 'driver', label: 'Driver', icon: Bus },
                { id: 'admin', label: 'Admin', icon: ShieldCheck },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = role === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setRole(tab.id);
                    setErrorMsg(null);
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold transition ${
                    active
                      ? 'bg-navy-800 text-white shadow-sm'
                      : 'text-slate-600 hover:text-navy-900'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {errorMsg && (
            <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {role === 'student' ? (
              <>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-navy-900">
                    Assigned Bus Number
                  </label>
                  <div className="relative">
                    <Bus className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                    <input
                      type="text"
                      value={busNumber}
                      onChange={(e) => setBusNumber(e.target.value)}
                      placeholder="e.g. BUS-01"
                      autoComplete="off"
                      className="input-field pl-10 uppercase"
                      required
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-navy-900">
                    College Roll Number
                  </label>
                  <div className="relative">
                    <UserCheck className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                    <input
                      type="text"
                      value={rollNumber}
                      onChange={(e) => setRollNumber(e.target.value)}
                      placeholder="e.g. 23A91A0501"
                      autoComplete="off"
                      className="input-field pl-10 uppercase"
                      required
                    />
                  </div>
                </div>
                <p className="rounded-xl bg-sky-50 p-3 text-[11px] text-navy-800">
                  Your bus number and roll number are verified securely server-side. Only your
                  assigned bus is accessible.
                </p>
              </>
            ) : (
              <>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-navy-900">
                    {role === 'admin' ? 'Admin Email' : 'Driver Email'}
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder={role === 'admin' ? 'admin@busora.app' : 'driver@busora.app'}
                      className="input-field pl-10"
                      required
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-navy-900">
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter password"
                      className="input-field pl-10"
                      required
                    />
                  </div>
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="btn-primary w-full py-3 text-sm font-bold"
            >
              {submitting
                ? 'Verifying...'
                : role === 'student'
                ? 'Verify & View My Bus'
                : `Sign In as ${role === 'admin' ? 'Admin' : 'Driver'}`}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
