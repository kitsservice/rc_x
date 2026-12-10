import { useCallback, useSyncExternalStore } from 'react';

const noopUnsubscribe = (): void => {};

function createTicker(intervalMs: number, alignToSecond = false) {
  let snapshot = Date.now();
  let timerId: number | null = null;
  let alignTimeoutId: number | null = null;
  const listeners = new Set<() => void>();

  const emit = () => {
    snapshot = Date.now();
    for (const listener of listeners) {
      listener();
    }
  };

  const handleVisibility = () => {
    if (document.visibilityState === 'visible' && listeners.size > 0) {
      emit();
    }
  };

  const start = () => {
    if (timerId !== null || alignTimeoutId !== null || typeof window === 'undefined') return;
    document.addEventListener('visibilitychange', handleVisibility);

    if (alignToSecond) {
      const delay = Math.max(50, 1000 - (Date.now() % 1000));
      alignTimeoutId = window.setTimeout(() => {
        alignTimeoutId = null;
        emit();
        timerId = window.setInterval(emit, intervalMs);
      }, delay);
    } else {
      timerId = window.setInterval(emit, intervalMs);
    }
  };

  const stop = () => {
    if (alignTimeoutId !== null) {
      window.clearTimeout(alignTimeoutId);
      alignTimeoutId = null;
    }
    if (timerId !== null) {
      window.clearInterval(timerId);
      timerId = null;
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibility);
    }
  };

  const subscribe = (listener: () => void): (() => void) => {
    if (listeners.size === 0) {
      snapshot = Date.now();
      start();
    }
    listeners.add(listener);

    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) {
        stop();
      }
    };
  };

  const getSnapshot = (): number => snapshot;

  return { subscribe, getSnapshot };
}

const liveTicker = createTicker(250, false);
const secondTicker = createTicker(1000, true);

/**
 * Subscribes to the shared 250ms live timer only while `enabled` is true.
 * When `enabled` is false, zero intervals run and the component does not re-render on ticks.
 */
export function useLiveNow(enabled: boolean): number {
  const subscribe = useCallback(
    (listener: () => void) => (enabled ? liveTicker.subscribe(listener) : noopUnsubscribe),
    [enabled]
  );
  return useSyncExternalStore(subscribe, liveTicker.getSnapshot);
}

/**
 * Subscribes to a shared 1-second wall-clock ticker aligned to the second boundary.
 */
export function useSecondNow(enabled = true): number {
  const subscribe = useCallback(
    (listener: () => void) => (enabled ? secondTicker.subscribe(listener) : noopUnsubscribe),
    [enabled]
  );
  return useSyncExternalStore(subscribe, secondTicker.getSnapshot);
}

const DESKTOP_MEDIA_QUERY = '(min-width: 768px)';

function subscribeDesktopQuery(listener: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return noopUnsubscribe;
  }
  const mql = window.matchMedia(DESKTOP_MEDIA_QUERY);
  mql.addEventListener('change', listener);
  return () => mql.removeEventListener('change', listener);
}

function getDesktopSnapshot(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return true;
  }
  return window.matchMedia(DESKTOP_MEDIA_QUERY).matches;
}

/**
 * Returns true when viewport matches Tailwind `md` (>= 768px) so views can mount
 * only desktop OR mobile DOM trees instead of keeping both live in memory.
 */
export function useIsDesktop(): boolean {
  return useSyncExternalStore(subscribeDesktopQuery, getDesktopSnapshot, () => true);
}
