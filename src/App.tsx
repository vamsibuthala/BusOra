import { useCallback, useEffect, useRef, useState } from 'react';
import { BusTransitionOverlay } from './components/BusTransitionOverlay';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AdminDashboard } from './dashboards/admin/AdminDashboard';
import { DriverDashboard } from './dashboards/driver/DriverDashboard';
import { StudentDashboard } from './dashboards/student/StudentDashboard';
import { AuthPage } from './pages/AuthPage';
import { InfoPage, type InfoSection } from './pages/InfoPage';
import { LandingPage } from './pages/LandingPage';
import type { UserRole } from './types/database';

function parseInfoPath(pathname: string): InfoSection | null {
  const clean = pathname.replace(/\/+$/, '');
  if (clean === '/about') return 'about';
  if (clean === '/terms') return 'terms';
  if (clean === '/privacy') return 'privacy';
  return null;
}

function RootRouter() {
  const { profile, loading, error, logout } = useAuth();
  const [selectedLoginRole, setSelectedLoginRole] = useState<UserRole | null>(null);
  const [infoSection, setInfoSection] = useState<InfoSection | null>(() =>
    typeof window !== 'undefined' ? parseInfoPath(window.location.pathname) : null
  );
  const [transitionLabel, setTransitionLabel] = useState<string | null>(null);
  const transitionTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const onPopState = () => {
      setInfoSection(parseInfoPath(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
      if (transitionTimerRef.current) window.clearTimeout(transitionTimerRef.current);
    };
  }, []);

  const runWithBusTransition = useCallback((label: string, action: () => void) => {
    if (transitionTimerRef.current) window.clearTimeout(transitionTimerRef.current);
    setTransitionLabel(label);
    transitionTimerRef.current = window.setTimeout(() => {
      action();
      window.setTimeout(() => {
        setTransitionLabel(null);
      }, 220);
    }, 320);
  }, []);

  const navigateInfo = (section: InfoSection | null) => {
    const label = section ? `Opening ${section}...` : 'Returning to Home...';
    runWithBusTransition(label, () => {
      setInfoSection(section);
      setSelectedLoginRole(null);
      const targetPath = section ? `/${section}` : '/';
      if (window.location.pathname !== targetPath) {
        window.history.pushState({}, '', targetPath);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  };

  const navigateLoginRole = (role: UserRole | null) => {
    const label = role ? `Entering ${role} portal...` : 'Returning to Home...';
    runWithBusTransition(label, () => {
      setSelectedLoginRole(role);
    });
  };

  const handleLogoutWithTransition = () => {
    runWithBusTransition('Signing out...', () => {
      logout();
    });
  };

  if (loading) {
    return <BusTransitionOverlay visible label="Starting BUSORA..." />;
  }

  let content: JSX.Element;

  if (infoSection) {
    content = (
      <InfoPage
        section={infoSection}
        onSelectSection={(sec) => navigateInfo(sec)}
        onSelectRole={(role) => {
          runWithBusTransition(`Opening ${role} login...`, () => {
            setInfoSection(null);
            window.history.pushState({}, '', '/');
            setSelectedLoginRole(role);
          });
        }}
        onBackHome={() => navigateInfo(null)}
      />
    );
  } else if (profile) {
    if (profile.role === 'admin') content = <AdminDashboard />;
    else if (profile.role === 'driver') content = <DriverDashboard />;
    else content = <StudentDashboard />;
  } else if (error) {
    content = (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
        <div className="card max-w-md p-6 text-center">
          <h2 className="text-lg font-bold text-navy-900">Session Notice</h2>
          <p className="mt-2 text-xs text-red-600">{error}</p>
          <button type="button" onClick={handleLogoutWithTransition} className="btn-primary mt-4 text-xs">
            Return to Sign In
          </button>
        </div>
      </div>
    );
  } else if (selectedLoginRole) {
    content = (
      <AuthPage
        initialRole={selectedLoginRole}
        onBack={() => navigateLoginRole(null)}
      />
    );
  } else {
    content = (
      <LandingPage
        onSelectRole={(role) => navigateLoginRole(role)}
        onOpenInfo={(sec) => navigateInfo(sec)}
      />
    );
  }

  return (
    <>
      {content}
      <BusTransitionOverlay visible={Boolean(transitionLabel)} label={transitionLabel ?? undefined} />
    </>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <RootRouter />
    </AuthProvider>
  );
}
