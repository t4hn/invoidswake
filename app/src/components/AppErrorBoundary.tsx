import React from 'react';

const RELOAD_GUARD_KEY = 'ivw_chunk_reload_at';
const RELOAD_COOLDOWN_MS = 15_000;

export function isChunkLoadError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const msg = error.message || '';
  return (
    /Failed to fetch dynamically imported module/i.test(msg) ||
    /Importing a module script failed/i.test(msg) ||
    /error loading dynamically imported module/i.test(msg) ||
    /Loading chunk [\w-]+ failed/i.test(msg)
  );
}

export function tryOneShotChunkReload(): boolean {
  try {
    const lastReload = Number(window.sessionStorage.getItem(RELOAD_GUARD_KEY) || '0');
    const now = Date.now();
    if (now - lastReload < RELOAD_COOLDOWN_MS) {
      return false;
    }
    window.sessionStorage.setItem(RELOAD_GUARD_KEY, String(now));
    window.location.reload();
    return true;
  } catch {
    return false;
  }
}

interface AppErrorBoundaryState {
  error: Error | null;
}

export class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  AppErrorBoundaryState
> {
  state: AppErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error): void {
    if (isChunkLoadError(error)) {
      tryOneShotChunkReload();
    }
  }

  handleReload = (): void => {
    try {
      window.sessionStorage.removeItem(RELOAD_GUARD_KEY);
    } catch {
      // Ignore storage errors
    }
    window.location.reload();
  };

  render(): React.ReactNode {
    if (!this.state.error) {
      return this.props.children;
    }

    const isStaleChunk = isChunkLoadError(this.state.error);

    return (
      <div className="fixed inset-0 bg-[#050811] text-slate-100 flex items-center justify-center p-6">
        <div className="w-full max-w-sm rounded-2xl border border-slate-700/80 bg-[#0B1220] p-6 text-center shadow-2xl space-y-4">
          <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-amber-400">
            {isStaleChunk ? 'Update Available' : 'Display Fault'}
          </div>
          <h1 className="font-display text-lg font-semibold text-slate-50">
            {isStaleChunk
              ? 'A newer version was deployed'
              : 'Something went wrong'}
          </h1>
          <p className="text-xs text-slate-400 leading-relaxed">
            {isStaleChunk
              ? 'Reload to load the latest app modules and continue your expedition.'
              : this.state.error.message || 'An unexpected UI error occurred.'}
          </p>
          <button
            type="button"
            onClick={this.handleReload}
            className="w-full py-2.5 px-4 rounded-xl bg-sky-500 hover:bg-sky-400 text-[#050811] font-display text-sm font-semibold transition-colors cursor-pointer"
          >
            Reload App
          </button>
        </div>
      </div>
    );
  }
}
