import { MapPin, ShieldAlert, X } from 'lucide-react';

interface GpsPermissionModalProps {
  isOpen: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function GpsPermissionModal({ isOpen, onCancel, onConfirm }: GpsPermissionModalProps) {
  if (!isOpen) return null;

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
            BUSORA needs high-accuracy GPS location access while your trip is active so it can:
          </p>
          <ul className="space-y-1.5 rounded-xl bg-slate-50 p-3 text-xs text-slate-700">
            <li>1. Share live bus location, speed, and ETA with assigned students.</li>
            <li>2. Automatically record and learn this trip&apos;s route path when you end the trip.</li>
          </ul>
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <p>
              <strong>Browser PWA Limitation:</strong> Mobile browsers may pause GPS if the screen
              is locked or the browser is minimized. Keep BUSORA open on your dashboard while
              driving (Screen Wake Lock will be requested automatically).
            </p>
          </div>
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
