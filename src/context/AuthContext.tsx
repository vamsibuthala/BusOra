import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import type { DriverRecord, Profile, StudentRecord } from '../types/database';
import { loadCurrentUserContext } from '../services/busoraService';
import { isSupabaseConfigured, supabase } from '../services/supabaseClient';

interface AuthState {
  session: Session | null;
  profile: Profile | null;
  driver: DriverRecord | null;
  student: StudentRecord | null;
  loading: boolean;
  error: string | null;
  refreshContext: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthState | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [driver, setDriver] = useState<DriverRecord | null>(null);
  const [student, setStudent] = useState<StudentRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const hydrate = useCallback(async (activeSession: Session | null) => {
    setSession(activeSession);
    if (!activeSession?.user) {
      setProfile(null);
      setDriver(null);
      setStudent(null);
      setLoading(false);
      return;
    }

    try {
      const ctx = await loadCurrentUserContext(activeSession.user.id);
      if (!ctx) {
        setProfile(null);
        setDriver(null);
        setStudent(null);
        setError('Account profile not found. Contact administrator.');
      } else {
        setProfile(ctx.profile);
        setDriver(ctx.driver);
        setStudent(ctx.student);
        setError(null);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load user profile');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    supabase.auth.getSession().then(({ data }) => {
      hydrate(data.session);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      hydrate(nextSession);
    });

    return () => {
      listener.subscription.unsubscribe();
    };
  }, [hydrate]);

  const refreshContext = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    await hydrate(data.session);
  }, [hydrate]);

  const logout = useCallback(async () => {
    await supabase.auth.signOut();
    setSession(null);
    setProfile(null);
    setDriver(null);
    setStudent(null);
    setError(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        session,
        profile,
        driver,
        student,
        loading,
        error,
        refreshContext,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
