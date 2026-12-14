import { MapPin, ShieldCheck, Smartphone, X } from 'lucide-react';
import { isNativeBackgroundGpsAvailable } from '../services/backgroundLocation';

interface GpsPermissionModalProps {
  isOpen: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function GpsPermissionModal({ isOpen, onCancel, onConfirm }: GpsPermissionModalProps) {
  if (!isOpen) return null;

  const isNative = isNativeBackgroundGpsAvailable();

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-navy-950/70 p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="w-full max-w-md rounded-t-3xl bg-white p-6 shadow-2xl sm:rounded-3xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-sky-100 text-sky-600">
              <MapPin className="h-6 w-6" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-navy-900">Enable Live GPS Tracking</h3>
              <p className="text-xs text-slate-500">Required to start trip &amp; learn route</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-3 text-sm text-slate-600">
          <p>
            BUSORA uses high-accuracy GPS while your trip is active so it can:
          </p>
          <ul className="space-y-1.5 rounded-xl bg-slate-50 p-3 text-xs text-slate-700">
            <li>1. Stream live bus location, speed, and ETA to assigned students.</li>
            <li>2. Automatically record the route and turn GPS off when you tap END TRIP.</li>
            <li>3. Let you pause or turn off GPS manually anytime during the trip.</li>
          </ul>

          {isNative ? (
            <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <p>
                <strong>Background Service Ready:</strong> Native background GPS stays active even
                if you lock the screen or minimize the app, until you pause GPS or end the trip.
              </p>
            </div>
          ) : (
            <div className="flex items-start gap-2.5 rounded-xl border border-sky-200 bg-sky-50 p-3 text-xs text-navy-900">
              <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
              <p>
                <strong>Screen Wake Lock Enabled:</strong> BUSORA automatically keeps your screen
                awake during the trip. Note: web browsers restrict GPS if you manually lock the
                phone or minimize the browser; keep the app open on your dashboard (or use the
                Android APK for locked-screen background tracking).
              </p>
            </div>
          )}
        </div>

        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={onCancel} className="btn-secondary">
            Cancel
          </button>
          <button type="button" onClick={onConfirm} className="btn-accent">
            Allow GPS &amp; Start Trip
          </button>
        </div>
      </div>
    </div>
  );
}
