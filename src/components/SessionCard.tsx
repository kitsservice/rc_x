import React, { useMemo, useState } from 'react';
import {
  BellRing,
  Car,
  CheckCircle2,
  Clock,
  Flag,
  Pause,
  Play,
  Square,
  Volume2
} from 'lucide-react';
import type { RacingCar, SessionRecord } from '../types';
import { getCarImage } from '../utils/cars';
import { useLiveNow } from '../utils/clock';
import { computeSessionTimer, formatTimeHM } from '../utils/timer';

interface SessionCardProps {
  session: SessionRecord;
  car?: RacingCar | null;
  index: number;
  warningThresholdSeconds: number;
  onPause: (sessionId: number) => void;
  onResume: (sessionId: number) => void;
  onStop: (sessionId: number) => void;
  onExtend: (sessionId: number, extraMinutes: number) => void;
  onAcknowledge: (sessionId: number) => void;
  onReplayAlert: () => void;
}

const RING_RADIUS = 44;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

const STATUS_VISUALS = {
  COMPLETED: {
    ringStroke: '#EF4444',
    ringGlow: 'drop-shadow(0 0 10px rgba(239, 68, 68, 0.85))',
    cardBorder: 'border-red-500/80 animate-urgent-card',
    pill: (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold text-white animate-pulse">
        <span className="h-1.5 w-1.5 rounded-full bg-white" />
        Time Up
      </span>
    )
  },
  WARNING: {
    ringStroke: '#EF4444',
    ringGlow: 'drop-shadow(0 0 10px rgba(239, 68, 68, 0.85))',
    cardBorder: 'border-red-500/70 shadow-[0_0_22px_-10px_rgba(239,68,68,0.45)]',
    pill: (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-red-400/45 bg-red-500/20 px-2 py-0.5 text-[10px] font-bold text-red-200">
        <span className="h-1.5 w-1.5 rounded-full bg-red-500 animate-ping" />
        Playing
      </span>
    )
  },
  PAUSED: {
    ringStroke: '#F59E0B',
    ringGlow: 'drop-shadow(0 0 8px rgba(245, 158, 11, 0.7))',
    cardBorder: 'border-amber-500/50 shadow-[0_0_20px_-12px_rgba(245,158,11,0.35)]',
    pill: (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-300">
        <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
        Paused
      </span>
    )
  },
  RUNNING: {
    ringStroke: '#22C55E',
    ringGlow: 'drop-shadow(0 0 8px rgba(34, 197, 94, 0.7))',
    cardBorder:
      'border-cyan-500/45 shadow-[0_0_20px_-12px_rgba(34,211,238,0.35)] hover:border-cyan-400/70',
    pill: (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_#34d399]" />
        Playing
      </span>
    )
  }
} as const;

export const SessionCard: React.FC<SessionCardProps> = React.memo(({
  session,
  car,
  index,
  warningThresholdSeconds,
  onPause,
  onResume,
  onStop,
  onExtend,
  onAcknowledge,
  onReplayAlert
}) => {
  const [confirmStop, setConfirmStop] = useState(false);
  const isRunning = session.status === 'RUNNING';
  const nowMs = useLiveNow(isRunning);
  const timer = computeSessionTimer(session, nowMs, warningThresholdSeconds);

  const isCompleted = session.status === 'COMPLETED';
  const isPaused = session.status === 'PAUSED';
  const isWarning = !isCompleted && timer.isWarning;

  const remainingFraction = Math.max(0, Math.min(1, 1 - timer.progressPercent / 100));
  const strokeDashoffset = RING_CIRCUMFERENCE * (1 - remainingFraction);
  const carImg = useMemo(
    () => getCarImage(car ?? { id: session.car_id, car_code: session.car_code }, index),
    [car, session.car_id, session.car_code, index]
  );
  const startedLabel = useMemo(() => formatTimeHM(session.started_at), [session.started_at]);

  const visual = isCompleted
    ? STATUS_VISUALS.COMPLETED
    : isWarning
      ? STATUS_VISUALS.WARNING
      : isPaused
        ? STATUS_VISUALS.PAUSED
        : STATUS_VISUALS.RUNNING;

  const { ringStroke, ringGlow, cardBorder, pill: statusPill } = visual;

  return (
    <div
      className={`animate-card-spawn relative flex flex-col justify-between overflow-hidden rounded-xl border bg-gradient-to-b from-[#101624]/95 to-[#090D16] p-2.5 transition-all duration-200 hover:-translate-y-0.5 sm:p-3 ${cardBorder}`}
      style={{ animationDelay: `${Math.min(index, 5) * 65}ms` }}
    >
      {/* Subtle checkered flag background texture */}
      <div className="checkered-overlay pointer-events-none absolute inset-0 opacity-20" />

      <div className="relative z-10">
        {/* Top Row: Status Pill & Started Time */}
        <div className="flex items-center justify-between gap-1.5">
          <div className="shrink-0">{statusPill}</div>
          <div className="flex min-w-0 items-center gap-1 text-[10px] font-medium text-zinc-400">
            <Clock className="h-3 w-3 shrink-0 text-zinc-500" />
            <span className="truncate">Started: {startedLabel}</span>
          </div>
        </div>

        {/* Customer Name & Session Code */}
        <div className="mt-2 flex items-baseline justify-between gap-2">
          <h4 className="truncate text-sm font-bold leading-tight text-white">
            {session.customer_name}
          </h4>
          <span className="timer-digits shrink-0 text-[11px] font-semibold text-zinc-400">
            {session.session_code}
          </span>
        </div>

        {/* Middle Row: Car + Specs on Left, Circular Timer Ring on Right */}
        <div className="my-2 flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="relative flex h-12 items-center overflow-hidden sm:h-14">
              {isRunning && (
                <div className="pointer-events-none absolute inset-y-0 right-1 flex flex-col justify-center gap-1">
                  <span className="animate-streak-1 h-0.5 w-6 rounded-full bg-gradient-to-r from-orange-500 to-transparent" />
                  <span className="animate-streak-2 h-0.5 w-8 rounded-full bg-gradient-to-r from-sky-400 to-transparent" />
                </div>
              )}
              <img
                src={carImg}
                alt={session.car_name}
                decoding="async"
                className={`h-12 w-full max-w-[104px] object-contain object-left mix-blend-screen brightness-110 contrast-110 [mask-image:radial-gradient(ellipse_at_center,black_55%,transparent_96%)] sm:h-14 sm:max-w-[112px] ${
                  isRunning ? 'animate-car-race' : ''
                }`}
              />
            </div>

            <div className="space-y-0.5 text-[11px] text-zinc-200">
              <div className="flex items-center gap-1.5 truncate">
                <Car className="h-3 w-3 shrink-0 text-zinc-400" />
                <span className="truncate font-semibold">{session.car_name}</span>
              </div>
              <div className="flex items-center gap-1.5 truncate">
                <Flag className="h-3 w-3 shrink-0 text-zinc-400" />
                <span className="truncate text-zinc-300">{session.racing_type_name}</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Clock className="h-3 w-3 shrink-0 text-zinc-400" />
                <span className="shrink-0 text-zinc-300">{session.allocated_minutes} min</span>
                {!isCompleted && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onExtend(session.id, 5)}
                      disabled={session.allocated_minutes >= 480}
                      title="Extend session by 5 minutes"
                      className="timer-digits cursor-pointer rounded border border-sky-500/40 bg-sky-500/10 px-2 py-0.5 text-[11px] font-bold text-sky-300 transition hover:bg-sky-500/20 disabled:opacity-40 sm:px-1.5 sm:text-[10px]"
                    >
                      +5m
                    </button>
                    <button
                      type="button"
                      onClick={() => onExtend(session.id, 10)}
                      disabled={session.allocated_minutes >= 480}
                      title="Extend session by 10 minutes"
                      className="timer-digits cursor-pointer rounded border border-sky-500/40 bg-sky-500/10 px-2 py-0.5 text-[11px] font-bold text-sky-300 transition hover:bg-sky-500/20 disabled:opacity-40 sm:px-1.5 sm:text-[10px]"
                    >
                      +10m
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Circular Countdown Ring */}
          <div className="flex shrink-0 flex-col items-center">
            <div className="relative flex h-20 w-20 items-center justify-center rounded-full bg-[#070A12]/90 shadow-inner sm:h-24 sm:w-24">
              <svg viewBox="0 0 110 110" className="h-full w-full">
                <circle
                  cx="55"
                  cy="55"
                  r={RING_RADIUS}
                  fill="none"
                  stroke="#1B2235"
                  strokeWidth="8"
                />
                <circle
                  cx="55"
                  cy="55"
                  r={RING_RADIUS}
                  fill="none"
                  stroke={ringStroke}
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={RING_CIRCUMFERENCE}
                  strokeDashoffset={isCompleted ? 0 : strokeDashoffset}
                  transform="rotate(-90 55 55)"
                  style={{
                    filter: ringGlow,
                    transition: 'stroke-dashoffset 0.22s linear, stroke 0.25s ease'
                  }}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span
                  className={`timer-digits text-base font-extrabold tracking-tight leading-none sm:text-lg ${
                    isCompleted ? 'text-red-400' : 'text-white'
                  }`}
                >
                  {timer.formatted}
                </span>
                <span className="mt-0.5 text-[8px] font-medium text-zinc-400 sm:text-[9px]">
                  {isCompleted ? 'Completed' : 'Remaining'}
                </span>
              </div>
            </div>

            {(isWarning || isCompleted) && (
              <div className="-mt-3 relative z-20 flex h-6 w-6 items-center justify-center rounded-full bg-red-600/90 text-white shadow-[0_0_14px_rgba(239,68,68,0.95)] ring-2 ring-[#090D16] animate-bounce">
                <BellRing className="h-3 w-3" />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Action Buttons */}
      <div className="relative z-10 mt-1.5 flex items-center gap-2">
        {isCompleted ? (
          <>
            <button
              type="button"
              onClick={onReplayAlert}
              className="btn-gamified flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-zinc-600/80 bg-[#171D2B] px-3 py-2 text-xs font-bold text-zinc-100 hover:bg-[#222A3D] sm:px-2.5 sm:py-1.5 sm:text-[11px]"
            >
              <Volume2 className="h-3.5 w-3.5 text-orange-400" />
              <span>Alert</span>
            </button>
            <button
              type="button"
              onClick={() => onAcknowledge(session.id)}
              className="btn-gamified flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg bg-gradient-to-r from-[#FF7A18] to-[#EA580C] px-3 py-2 text-xs font-bold text-white shadow-md shadow-orange-600/30 hover:brightness-110 sm:px-2.5 sm:py-1.5 sm:text-[11px]"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>Acknowledge</span>
            </button>
          </>
        ) : (
          <>
            {isPaused ? (
              <button
                type="button"
                onClick={() => {
                  setConfirmStop(false);
                  onResume(session.id);
                }}
                className="btn-gamified flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-[#22C55E] to-[#15803D] px-2.5 py-2 text-xs font-bold text-white shadow-md shadow-emerald-600/25 hover:brightness-110 sm:py-1.5"
              >
                <Play className="h-3 w-3 fill-current" />
                <span>Resume</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setConfirmStop(false);
                  onPause(session.id);
                }}
                className="btn-gamified flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-zinc-600/70 bg-gradient-to-b from-[#232A3B] to-[#151A27] px-2.5 py-2 text-xs font-bold text-zinc-100 hover:brightness-115 sm:py-1.5"
              >
                <Pause className="h-3 w-3 fill-current" />
                <span>Pause</span>
              </button>
            )}

            {confirmStop ? (
              <div className="flex flex-1 items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmStop(false);
                    onStop(session.id);
                  }}
                  className="flex-1 cursor-pointer rounded-lg bg-red-600 px-2 py-2 text-xs font-bold text-white hover:bg-red-500 sm:py-1.5 sm:text-[11px]"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmStop(false)}
                  className="cursor-pointer rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-2 text-xs text-zinc-300 hover:text-white sm:px-2 sm:py-1.5 sm:text-[11px]"
                >
                  No
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmStop(true)}
                className="btn-gamified flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-[#DC2626] to-[#991B1B] px-2.5 py-2 text-xs font-bold text-white shadow-md shadow-red-700/25 hover:brightness-110 sm:py-1.5"
              >
                <Square className="h-3 w-3 fill-current" />
                <span>Stop</span>
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
});

SessionCard.displayName = 'SessionCard';
