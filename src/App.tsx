import { useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AdminDashboard } from './dashboards/admin/AdminDashboard';
import { DriverDashboard } from './dashboards/driver/DriverDashboard';
import { StudentDashboard } from './dashboards/student/StudentDashboard';
import { AuthPage } from './pages/AuthPage';
import { LandingPage } from './pages/LandingPage';
import type { UserRole } from './types/database';

function RootRouter() {
  const { profile, loading, error, logout } = useAuth();
  const [selectedLoginRole, setSelectedLoginRole] = useState<UserRole | null>(null);

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-navy-900 text-white">
        <img src="/logo.png" alt="BUSORA" className="h-14 w-14 animate-pulse rounded-2xl p-1" />
        <p className="mt-3 text-xs font-semibold tracking-wider text-sky-300">LOADING BUSORA...</p>
      </div>
    );
  }

  if (profile) {
    if (profile.role === 'admin') return <AdminDashboard />;
    if (profile.role === 'driver') return <DriverDashboard />;
    if (profile.role === 'student') return <StudentDashboard />;
  }

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
        <div className="card max-w-md p-6 text-center">
          <h2 className="text-lg font-bold text-navy-900">Session Notice</h2>
          <p className="mt-2 text-xs text-red-600">{error}</p>
          <button type="button" onClick={logout} className="btn-primary mt-4 text-xs">
            Return to Sign In
          </button>
        </div>
      </div>
    );
  }

  if (selectedLoginRole) {
    return (
      <AuthPage
        initialRole={selectedLoginRole}
        onBack={() => setSelectedLoginRole(null)}
      />
    );
  }

  return <LandingPage onSelectRole={(role) => setSelectedLoginRole(role)} />;
}

export default function App() {
  return (
    <AuthProvider>
      <RootRouter />
    </AuthProvider>
  );
}
