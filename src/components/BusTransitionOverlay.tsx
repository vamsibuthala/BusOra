interface BusTransitionOverlayProps {
  visible: boolean;
  label?: string;
}

export function BusTransitionOverlay({ visible, label = 'On the way...' }: BusTransitionOverlayProps) {
  if (!visible) return null;

  return (
    <div
      aria-live="polite"
      className="fixed inset-0 z-[999] flex flex-col items-center justify-center bg-navy-950/92 backdrop-blur-sm transition-opacity duration-200"
    >
      <div className="relative h-44 w-full max-w-md overflow-hidden rounded-3xl border border-sky-400/20 bg-gradient-to-b from-navy-900 via-navy-800 to-slate-900 shadow-2xl">
        {/* Moving clouds / sky */}
        <div className="animate-clouds-scroll absolute top-5 left-0 flex w-[200%] items-center gap-16 opacity-35">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-3 w-14 rounded-full bg-sky-300/60 blur-[1px]" />
          ))}
        </div>

        {/* Moving surroundings (trees & campus silhouettes) */}
        <div className="animate-scenery-scroll absolute bottom-12 left-0 flex w-[200%] items-end justify-around">
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} className="flex items-end gap-5">
              {/* Streetlamp */}
              <div className="flex flex-col items-center">
                <div className="h-1.5 w-3 rounded-full bg-sky-300 shadow-[0_0_8px_#38bdf8]" />
                <div className="h-10 w-0.5 bg-slate-500/70" />
              </div>
              {/* Tree / Building silhouette */}
              {i % 2 === 0 ? (
                <div className="flex flex-col items-center">
                  <div className="h-7 w-7 rounded-full bg-emerald-500/40" />
                  <div className="h-3 w-1 bg-slate-600" />
                </div>
              ) : (
                <div className="h-11 w-8 rounded-t-md border-t border-sky-400/20 bg-navy-950/80" />
              )}
            </div>
          ))}
        </div>

        {/* Road & moving lane dashes */}
        <div className="absolute bottom-0 left-0 right-0 h-12 bg-slate-800 border-t border-slate-600">
          <div className="animate-road-scroll mt-5 flex w-[200%] items-center gap-6">
            {Array.from({ length: 16 }).map((_, i) => (
              <div key={i} className="h-1.5 w-10 shrink-0 rounded-full bg-amber-300/85" />
            ))}
          </div>
        </div>

        {/* Centered moving bus (surroundings scroll past) */}
        <div className="animate-bus-ride absolute bottom-7 left-1/2 -translate-x-1/2">
          <div className="relative flex h-12 w-24 items-center justify-between rounded-xl border-2 border-sky-400 bg-navy-800 px-2 shadow-[0_6px_18px_rgba(14,165,233,0.4)]">
            <div className="flex gap-1">
              <span className="h-4 w-3.5 rounded-sm bg-sky-300/90" />
              <span className="h-4 w-3.5 rounded-sm bg-sky-300/90" />
              <span className="h-4 w-3.5 rounded-sm bg-sky-300/90" />
            </div>
            <span className="font-display text-[9px] font-extrabold tracking-wider text-white">
              BUSORA
            </span>
            {/* Headlight beam */}
            <div className="absolute -right-7 top-6 h-3 w-7 rounded-r-full bg-amber-200/40 blur-[2px]" />
            {/* Wheels */}
            <span className="absolute -bottom-2.5 left-3 h-4 w-4 rounded-full border-2 border-slate-300 bg-slate-900" />
            <span className="absolute -bottom-2.5 right-3 h-4 w-4 rounded-full border-2 border-slate-300 bg-slate-900" />
          </div>
        </div>
      </div>
      <p className="mt-4 text-xs font-semibold tracking-wider text-sky-300 uppercase">
        {label}
      </p>
    </div>
  );
}
