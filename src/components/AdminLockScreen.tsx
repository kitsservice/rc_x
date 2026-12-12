import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Delete,
  Eye,
  EyeOff,
  Lock,
  Unlock,
  X
} from 'lucide-react';
import { verifyAdminPin } from '../utils/auth';

interface AdminLockScreenProps {
  adminPinHash?: string;
  targetLabel?: string;
  cancelLabel?: string;
  variant?: 'page' | 'modal';
  onUnlock: () => void;
  onCancel?: () => void;
}

const KEYPAD_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;
const LOCKOUT_STORAGE_KEY = 'rc_hub_v1_admin_lockout';
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15_000;

interface PinLockoutState {
  count: number;
  lockedUntil: number;
}

function readPinLockout(): PinLockoutState {
  try {
    const raw = window.sessionStorage.getItem(LOCKOUT_STORAGE_KEY);
    if (!raw) return { count: 0, lockedUntil: 0 };
    const parsed = JSON.parse(raw) as Partial<PinLockoutState>;
    const count = typeof parsed.count === 'number' && parsed.count >= 0 ? parsed.count : 0;
    const lockedUntil =
      typeof parsed.lockedUntil === 'number' && parsed.lockedUntil > Date.now()
        ? parsed.lockedUntil
        : 0;
    return { count: lockedUntil > 0 ? count : Math.min(count, MAX_FAILED_ATTEMPTS - 1), lockedUntil };
  } catch {
    return { count: 0, lockedUntil: 0 };
  }
}

function writePinLockout(state: PinLockoutState): void {
  try {
    if (state.count === 0 && state.lockedUntil === 0) {
      window.sessionStorage.removeItem(LOCKOUT_STORAGE_KEY);
    } else {
      window.sessionStorage.setItem(LOCKOUT_STORAGE_KEY, JSON.stringify(state));
    }
  } catch {
    // Ignore storage errors
  }
}

export const AdminLockScreen: React.FC<AdminLockScreenProps> = ({
  adminPinHash,
  targetLabel = 'Admin Area',
  cancelLabel = 'Back to Dashboard',
  variant = 'page',
  onUnlock,
  onCancel
}) => {
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shaking, setShaking] = useState(false);
  const [lockout, setLockout] = useState<PinLockoutState>(() => readPinLockout());
  const [nowMs, setNowMs] = useState(() => Date.now());
  const inputRef = useRef<HTMLInputElement>(null);
  const unlockedRef = useRef(false);

  const isLockedOut = lockout.lockedUntil > nowMs;
  const remainingLockSeconds = isLockedOut
    ? Math.max(1, Math.ceil((lockout.lockedUntil - nowMs) / 1000))
    : 0;

  useEffect(() => {
    if (!isLockedOut) return;
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (current >= lockout.lockedUntil) {
        const resetState: PinLockoutState = { count: 0, lockedUntil: 0 };
        setLockout(resetState);
        writePinLockout(resetState);
        setError(null);
        inputRef.current?.focus();
      }
    }, 250);
    return () => window.clearInterval(timer);
  }, [isLockedOut, lockout.lockedUntil]);

  useEffect(() => {
    if (unlockedRef.current || isLockedOut) return;
    if (pin.length >= 4 && verifyAdminPin(pin, adminPinHash)) {
      unlockedRef.current = true;
      writePinLockout({ count: 0, lockedUntil: 0 });
      onUnlock();
    }
  }, [pin, adminPinHash, isLockedOut, onUnlock]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 40);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (variant !== 'modal' || !onCancel) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [variant, onCancel]);

  const triggerError = (message: string) => {
    setError(message);
    setShaking(false);
    window.requestAnimationFrame(() => {
      setShaking(true);
    });
  };

  const handleDigit = (digit: string) => {
    if (isLockedOut) return;
    if (error) setError(null);
    setPin((prev) => (prev.length < 32 ? `${prev}${digit}` : prev));
  };

  const handleBackspace = () => {
    if (isLockedOut) return;
    if (error) setError(null);
    setPin((prev) => prev.slice(0, -1));
  };

  const handleClear = () => {
    if (isLockedOut) return;
    if (error) setError(null);
    setPin('');
    inputRef.current?.focus();
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (isLockedOut) return;
    const nextValue = e.target.value.slice(0, 32);
    if (error) setError(null);
    setPin(nextValue);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (unlockedRef.current) return;
    if (isLockedOut) {
      triggerError(`Too many incorrect attempts. Wait ${remainingLockSeconds}s.`);
      return;
    }
    if (!pin.trim()) {
      triggerError('Please enter your Admin password or PIN.');
      inputRef.current?.focus();
      return;
    }

    if (!verifyAdminPin(pin, adminPinHash)) {
      setPin('');
      const nextCount = lockout.count + 1;
      if (nextCount >= MAX_FAILED_ATTEMPTS) {
        const until = Date.now() + LOCKOUT_DURATION_MS;
        const nextState: PinLockoutState = { count: nextCount, lockedUntil: until };
        setNowMs(Date.now());
        setLockout(nextState);
        writePinLockout(nextState);
        triggerError(`Too many incorrect attempts. Try again in ${LOCKOUT_DURATION_MS / 1000}s.`);
      } else {
        const nextState: PinLockoutState = { count: nextCount, lockedUntil: 0 };
        setLockout(nextState);
        writePinLockout(nextState);
        const remainingTries = MAX_FAILED_ATTEMPTS - nextCount;
        triggerError(
          `Incorrect Admin password. ${remainingTries} attempt${remainingTries === 1 ? '' : 's'} left before cooldown.`
        );
      }
      inputRef.current?.focus();
      return;
    }

    unlockedRef.current = true;
    writePinLockout({ count: 0, lockedUntil: 0 });
    onUnlock();
  };

  const card = (
    <div
      className={`hud-corner-frame relative w-full max-w-sm overflow-hidden rounded-2xl border border-orange-500/35 bg-[#0A0E18]/96 p-5 shadow-[0_24px_64px_rgba(0,0,0,0.75)] backdrop-blur-xl sm:p-6 ${
        shaking ? 'animate-pin-shake' : 'animate-card-spawn'
      }`}
      onAnimationEnd={() => setShaking(false)}
    >
      <div className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#FF7A18] via-amber-400 to-purple-500" />

      {variant === 'modal' && onCancel && (
        <button
          type="button"
          onClick={onCancel}
          aria-label="Close Admin Login"
          className="absolute top-3.5 right-3.5 cursor-pointer rounded-lg border border-zinc-800 bg-zinc-900/90 p-1.5 text-zinc-400 transition hover:border-zinc-600 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      )}

      <div className="flex flex-col items-center text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-orange-500/40 bg-gradient-to-br from-orange-500/20 to-amber-600/10 text-orange-400 shadow-[0_0_24px_rgba(255,122,24,0.22)]">
          <Lock className="h-5 w-5" />
        </div>
        <div className="mt-3 text-[10px] font-black tracking-[0.22em] text-orange-400 uppercase">
          Admin Access Required
        </div>
        <h2 className="mt-1 text-lg font-black tracking-tight text-white sm:text-xl">
          Unlock {targetLabel}
        </h2>
        <p className="mt-1 text-xs text-zinc-400">
          Enter your admin password or PIN to access this personal space.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        <div>
          <div className="relative">
            <input
              ref={inputRef}
              type={showPin ? 'text' : 'password'}
              autoComplete="current-password"
              maxLength={32}
              value={pin}
              onChange={handleInputChange}
              disabled={isLockedOut}
              placeholder={isLockedOut ? `Locked (${remainingLockSeconds}s)` : 'Enter Admin Password / PIN'}
              aria-label="Admin Password"
              className="timer-digits w-full rounded-xl border border-zinc-700/90 bg-[#060911] py-3 pr-11 pl-4 text-center text-base font-bold tracking-widest text-white placeholder:text-xs placeholder:font-semibold placeholder:tracking-normal placeholder:text-zinc-500 outline-none transition focus:border-orange-500 focus:shadow-[0_0_0_3px_rgba(255,122,24,0.15)] disabled:cursor-not-allowed disabled:opacity-50"
            />
            <button
              type="button"
              onClick={() => setShowPin((v) => !v)}
              title={showPin ? 'Hide PIN' : 'Show PIN'}
              aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
              className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer rounded-lg p-1.5 text-zinc-400 transition hover:bg-white/5 hover:text-white"
            >
              {showPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>

          {(error || isLockedOut) && (
            <div className="mt-2 flex items-center justify-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-xs font-semibold text-red-300">
              <AlertCircle className="h-3.5 w-3.5 shrink-0 text-red-400" />
              <span>
                {isLockedOut
                  ? `Too many incorrect attempts. Try again in ${remainingLockSeconds}s.`
                  : error}
              </span>
            </div>
          )}
        </div>

        {/* Touch-friendly Numeric Keypad */}
        <div className="grid grid-cols-3 gap-2">
          {KEYPAD_KEYS.map((digit) => (
            <button
              key={digit}
              type="button"
              disabled={isLockedOut}
              onClick={() => handleDigit(digit)}
              className="timer-digits flex h-11 cursor-pointer items-center justify-center rounded-xl border border-zinc-800 bg-[#060911] text-base font-extrabold text-zinc-100 transition hover:border-orange-500/45 hover:bg-zinc-900 active:scale-95 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {digit}
            </button>
          ))}
          <button
            type="button"
            disabled={isLockedOut}
            onClick={handleClear}
            className="flex h-11 cursor-pointer items-center justify-center rounded-xl border border-zinc-800 bg-[#060911] text-xs font-bold tracking-wider text-zinc-400 uppercase transition hover:border-zinc-600 hover:text-white active:scale-95 disabled:cursor-not-allowed disabled:opacity-45"
          >
            Clear
          </button>
          <button
            type="button"
            disabled={isLockedOut}
            onClick={() => handleDigit('0')}
            className="timer-digits flex h-11 cursor-pointer items-center justify-center rounded-xl border border-zinc-800 bg-[#060911] text-base font-extrabold text-zinc-100 transition hover:border-orange-500/45 hover:bg-zinc-900 active:scale-95 disabled:cursor-not-allowed disabled:opacity-45"
          >
            0
          </button>
          <button
            type="button"
            disabled={isLockedOut}
            onClick={handleBackspace}
            aria-label="Backspace"
            className="flex h-11 cursor-pointer items-center justify-center rounded-xl border border-zinc-800 bg-[#060911] text-zinc-300 transition hover:border-zinc-600 hover:text-white active:scale-95 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Delete className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-col gap-2 pt-1">
          <button
            type="submit"
            disabled={isLockedOut}
            className="btn-gamified inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#FF7A18] to-[#EA580C] px-4 py-2.5 text-xs font-extrabold tracking-wider text-white uppercase shadow-lg shadow-orange-600/30 hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Unlock className="h-4 w-4" />
            <span>{isLockedOut ? `Locked (${remainingLockSeconds}s)` : 'Unlock Admin Access'}</span>
          </button>

          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-zinc-800 bg-[#060911] px-4 py-2 text-xs font-bold text-zinc-300 transition hover:border-zinc-600 hover:text-white"
            >
              {variant === 'page' ? (
                <>
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>{cancelLabel}</span>
                </>
              ) : (
                <span>Cancel</span>
              )}
            </button>
          )}
        </div>
      </form>
    </div>
  );

  if (variant === 'modal') {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Unlock ${targetLabel}`}
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      >
        {card}
      </div>
    );
  }

  return (
    <div className="flex min-h-full w-full items-center justify-center py-6 sm:py-10">
      {card}
    </div>
  );
};
