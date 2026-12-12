import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BellRing,
  Car,
  Check,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  Flag,
  Flame,
  IndianRupee,
  Pause,
  Phone,
  Play,
  Plus,
  Search,
  Square,
  Trash2,
  Trophy,
  User,
  Volume2,
  Wallet,
  X,
  Zap
} from 'lucide-react';
import { hubStore, subscribeStoreChanges } from '../services/hubStore';
import type {
  AlertSoundPreset,
  BookingRecord,
  CafePaymentMethod,
  RacingCar,
  RacingType,
  SessionRecord
} from '../types';
import { DEFAULT_RACING_TRACKS } from '../utils/cars';
import { useIsDesktop, useLiveNow } from '../utils/clock';
import { playAddBookingChime } from '../utils/sound';
import {
  computeSessionTimer,
  formatInr,
  formatLocalDateKey,
  formatMMSS,
  isValidNumericInput
} from '../utils/timer';
import type { ConfirmDialogOptions } from './ui/ConfirmModal';
import {
  PAYMENT_BADGES,
  PAYMENT_FILTER_OPTIONS,
  PAYMENT_OPTIONS
} from './ui/PaymentBadge';
import { ThemedSelect, type SelectOption } from './ui/ThemedSelect';
import type { ToastTone } from './ui/ToastContainer';

interface NewSessionViewProps {
  isActive?: boolean;
  cars: RacingCar[];
  racingTypes: RacingType[];
  activeSessions: SessionRecord[];
  allSessions: SessionRecord[];
  warningThresholdSeconds: number;
  alertSound: AlertSoundPreset;
  alertVolume: number;
  onStartBookingSession: (booking: BookingRecord, preferredCarId?: number) => Promise<void>;
  onStartAllPendingBookings: (pendingBookings: BookingRecord[]) => Promise<void>;
  onDeleteBooking: (bookingId: number) => Promise<void>;
  onPause: (sessionId: number) => void;
  onResume: (sessionId: number) => void;
  onStop: (sessionId: number) => void;
  onAcknowledge: (sessionId: number) => void;
  onReplayAlert: () => void;
  onNotify: (message: string, tone?: ToastTone) => void;
  onConfirm: (options: ConfirmDialogOptions) => Promise<boolean>;
}

const TIME_OPTIONS = [5, 10, 15, 20, 25, 30, 45, 60];

function isValidPhoneInput(val: string): boolean {
  return /^[+\d\s()-]*$/.test(val);
}

interface TrackOption {
  name: string;
  defaultMins: number;
  defaultRate: number;
  color: string;
}

const DEFAULT_TRACK_SUGGESTIONS: TrackOption[] = DEFAULT_RACING_TRACKS.map((t) => ({
  name: t.name,
  defaultMins: t.defaultMins,
  defaultRate: t.defaultRate,
  color: t.color
}));

interface BookingTimerCellProps {
  timeMinutes: number;
  linkedSession?: SessionRecord;
  warningThresholdSeconds: number;
}

const BookingTimerCell: React.FC<BookingTimerCellProps> = React.memo(
  ({ timeMinutes, linkedSession, warningThresholdSeconds }) => {
    const isRunning = linkedSession?.status === 'RUNNING';
    const nowMs = useLiveNow(isRunning);

    if (!linkedSession) {
      return (
        <div className="inline-flex items-center gap-2">
          <span className="timer-digits inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/40 bg-gradient-to-r from-cyan-950/60 to-[#060A14] px-2.5 py-1 text-xs font-extrabold text-cyan-200 shadow-[0_0_12px_rgba(0,240,255,0.14)]">
            <Clock className="h-3.5 w-3.5 text-cyan-400" />
            <span>{formatMMSS(timeMinutes * 60)}</span>
          </span>
        </div>
      );
    }

    const timer = computeSessionTimer(linkedSession, nowMs, warningThresholdSeconds);
    const isPaused = linkedSession.status === 'PAUSED';
    const isCompleted = linkedSession.status === 'COMPLETED';
    const isStopped = linkedSession.status === 'STOPPED';
    const isWarning = isRunning && timer.isWarning;
    const remainingPct = Math.max(0, Math.min(100, 100 - timer.progressPercent));

    return (
      <div className="inline-flex items-center gap-2.5">
        <div
          className={`relative overflow-hidden rounded-lg border px-2.5 py-1 ${
            isCompleted
              ? 'border-red-400/75 bg-gradient-to-r from-red-500/25 to-rose-950/60 text-red-100 shadow-[0_0_14px_rgba(239,68,68,0.35)] animate-pulse'
              : isWarning
                ? 'border-red-400/65 bg-gradient-to-r from-red-500/20 to-orange-950/50 text-red-100 shadow-[0_0_12px_rgba(239,68,68,0.28)]'
                : isPaused
                  ? 'border-amber-400/60 bg-gradient-to-r from-amber-500/20 to-amber-950/40 text-amber-100 shadow-[0_0_10px_rgba(245,158,11,0.2)]'
                  : isStopped
                    ? 'border-zinc-700 bg-zinc-800/75 text-zinc-300'
                    : 'border-emerald-400/60 bg-gradient-to-r from-emerald-500/20 to-cyan-950/40 text-emerald-100 shadow-[0_0_12px_rgba(16,185,129,0.24)]'
          }`}
        >
          <div className="timer-digits flex items-center gap-1.5 text-xs font-extrabold leading-tight">
            {(isWarning || isCompleted) && <BellRing className="h-3.5 w-3.5 text-red-300" />}
            {isRunning && !isWarning && (
              <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399] animate-pulse" />
            )}
            <span>{timer.formatted}</span>
          </div>
          {/* Nitro/Remaining Time Progress Strip */}
          <div className="mt-1 h-1 w-18 overflow-hidden rounded-full bg-black/55">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                isCompleted || isWarning
                  ? 'bg-gradient-to-r from-red-500 to-orange-400'
                  : isPaused
                    ? 'bg-gradient-to-r from-amber-400 to-yellow-300'
                    : isStopped
                      ? 'bg-zinc-500'
                      : 'bg-gradient-to-r from-emerald-400 to-cyan-400'
              }`}
              style={{ width: `${isCompleted ? 0 : remainingPct}%` }}
            />
          </div>
        </div>
        <span className="text-[11px] font-semibold text-zinc-300">
          {linkedSession.car_name} · <span className="font-bold text-cyan-300">{linkedSession.session_code}</span>
        </span>
      </div>
    );
  }
);

BookingTimerCell.displayName = 'BookingTimerCell';

interface BookingStatusBadgeProps {
  linkedSession?: SessionRecord;
}

const BookingStatusBadge: React.FC<BookingStatusBadgeProps> = React.memo(({ linkedSession }) => {
  if (!linkedSession) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-orange-400/45 bg-orange-500/15 px-2.5 py-0.5 text-[10px] font-black tracking-wider text-orange-300 uppercase shadow-[0_0_10px_rgba(249,115,22,0.2)]">
        <span className="h-1.5 w-1.5 rounded-full bg-orange-400" />
        Ready
      </span>
    );
  }
  if (linkedSession.status === 'RUNNING') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/50 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-black tracking-wider text-emerald-300 uppercase shadow-[0_0_12px_rgba(16,185,129,0.28)]">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_#34d399] animate-ping" />
        Racing
      </span>
    );
  }
  if (linkedSession.status === 'PAUSED') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/45 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-black tracking-wider text-amber-300 uppercase shadow-[0_0_10px_rgba(245,158,11,0.2)]">
        <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
        Pit Hold
      </span>
    );
  }
  if (linkedSession.status === 'COMPLETED') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-red-400/60 bg-red-600/85 px-2.5 py-0.5 text-[10px] font-black tracking-wider text-white uppercase shadow-[0_0_14px_rgba(239,68,68,0.5)] animate-pulse">
        <span className="h-1.5 w-1.5 rounded-full bg-white" />
        Finish
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-600/50 bg-zinc-800/80 px-2.5 py-0.5 text-[10px] font-black tracking-wider text-zinc-400 uppercase">
      Stopped
    </span>
  );
});

BookingStatusBadge.displayName = 'BookingStatusBadge';

interface BookingActionsProps {
  row: BookingRecord;
  linkedSession?: SessionRecord;
  availableCars: RacingCar[];
  isEditing: boolean;
  resolvedCarId?: number;
  onSelectCarId: (val: string) => void;
  onSaveEdit: (row: BookingRecord) => void;
  onCancelEdit: () => void;
  onBeginEdit: (row: BookingRecord) => void;
  onStartSession: (row: BookingRecord, preferredCarId?: number) => void;
  onDelete: (row: BookingRecord) => void;
  onPause: (sessionId: number) => void;
  onResume: (sessionId: number) => void;
  onStop: (sessionId: number) => void;
  onAcknowledge: (sessionId: number) => void;
  onReplayAlert: () => void;
}

const BookingActions: React.FC<BookingActionsProps> = React.memo(({
  row,
  linkedSession,
  availableCars,
  isEditing,
  resolvedCarId,
  onSelectCarId,
  onSaveEdit,
  onCancelEdit,
  onBeginEdit,
  onStartSession,
  onDelete,
  onPause,
  onResume,
  onStop,
  onAcknowledge,
  onReplayAlert
}) => {
  const hasAvailableCar = availableCars.length > 0;
  const sessionStatus = linkedSession?.status;
  const isRunning = sessionStatus === 'RUNNING';
  const isPaused = sessionStatus === 'PAUSED';
  const isCompleted = sessionStatus === 'COMPLETED';

  const carSelectOptions = useMemo<SelectOption[]>(
    () => [
      { value: '', label: hasAvailableCar ? 'Auto Car' : 'Track Slot (Extra)' },
      ...availableCars.map((c) => ({
        value: String(c.id),
        label: c.car_code,
        sublabel: c.name
      })),
      { value: '0', label: 'Track Slot (Extra)', sublabel: 'Own / Extra Car' }
    ],
    [availableCars, hasAvailableCar]
  );

  const willUseTrackSlot = resolvedCarId === 0 || (!hasAvailableCar && resolvedCarId === undefined);

  if (isEditing) {
    return (
      <>
        <button
          type="button"
          onClick={() => onSaveEdit(row)}
          title="Save"
          className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-2 text-xs font-bold text-white hover:bg-emerald-500 md:flex-none md:py-1.5"
        >
          <Check className="h-3.5 w-3.5" />
          <span>Save</span>
        </button>
        <button
          type="button"
          onClick={onCancelEdit}
          title="Cancel"
          className="inline-flex cursor-pointer items-center justify-center rounded-lg border border-zinc-700 bg-zinc-900 p-2 text-zinc-300 hover:text-white md:p-1.5"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </>
    );
  }

  return (
    <>
      {!linkedSession && (
        <>
          <div className="min-w-0 flex-1 md:w-[132px] md:flex-none">
            <ThemedSelect
              value={resolvedCarId !== undefined ? String(resolvedCarId) : ''}
              options={carSelectOptions}
              onChange={onSelectCarId}
              size="xs"
              accent={willUseTrackSlot ? 'cyan' : 'emerald'}
              title="Choose RC car, Auto, or Track Slot (Extra)"
              ariaLabel="Choose RC car"
            />
          </div>
          <button
            type="button"
            onClick={() => onStartSession(row, resolvedCarId)}
            title={
              willUseTrackSlot
                ? 'Start live timer using an open track slot (extra / own car)'
                : 'Start live timer'
            }
            className={`btn-gamified inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg px-2.5 py-2 text-xs font-bold text-white shadow hover:brightness-110 md:flex-none md:py-1.5 ${
              willUseTrackSlot
                ? 'bg-gradient-to-r from-cyan-500 to-sky-600'
                : 'bg-gradient-to-r from-[#22C55E] to-[#16A34A]'
            }`}
          >
            <Play className="h-3 w-3 fill-current" />
            <span>{willUseTrackSlot ? 'Start Slot' : 'Start'}</span>
          </button>
        </>
      )}

      {linkedSession && isRunning && (
        <button
          type="button"
          onClick={() => onPause(linkedSession.id)}
          title="Pause timer"
          className="btn-gamified inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg border border-zinc-600 bg-[#1B2233] px-2.5 py-2 text-xs font-bold text-zinc-100 hover:bg-[#252E44] md:flex-none md:py-1.5"
        >
          <Pause className="h-3 w-3 fill-current" />
          <span>Pause</span>
        </button>
      )}

      {linkedSession && isPaused && (
        <button
          type="button"
          onClick={() => onResume(linkedSession.id)}
          title="Resume timer"
          className="btn-gamified inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-2 text-xs font-bold text-white hover:bg-emerald-500 md:flex-none md:py-1.5"
        >
          <Play className="h-3 w-3 fill-current" />
          <span>Resume</span>
        </button>
      )}

      {linkedSession && (isRunning || isPaused) && (
        <button
          type="button"
          onClick={() => onStop(linkedSession.id)}
          title="Stop session"
          className="btn-gamified inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg bg-red-600 px-2.5 py-2 text-xs font-bold text-white hover:bg-red-500 md:flex-none md:py-1.5"
        >
          <Square className="h-3 w-3 fill-current" />
          <span>Stop</span>
        </button>
      )}

      {linkedSession && isCompleted && linkedSession.alert_acknowledged === 0 && (
        <>
          <button
            type="button"
            onClick={onReplayAlert}
            title="Replay alert"
            className="inline-flex cursor-pointer items-center justify-center rounded-lg border border-red-400/35 bg-red-500/15 p-2 text-red-200 hover:bg-red-500/25 md:p-1.5"
          >
            <Volume2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onAcknowledge(linkedSession.id)}
            title="Acknowledge alert"
            className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg bg-orange-600 px-2.5 py-2 text-xs font-bold text-white hover:bg-orange-500 md:flex-none md:py-1.5"
          >
            <CheckCircle2 className="h-3 w-3" />
            <span>Ack</span>
          </button>
        </>
      )}

      {!linkedSession && (
        <button
          type="button"
          onClick={() => onBeginEdit(row)}
          title="Edit booking"
          className="inline-flex cursor-pointer items-center justify-center rounded-lg border border-zinc-700 bg-zinc-900 p-2 text-zinc-300 transition hover:border-sky-500/50 hover:text-white md:p-1.5"
        >
          <Edit3 className="h-3.5 w-3.5" />
        </button>
      )}

      <button
        type="button"
        onClick={() => onDelete(row)}
        title="Delete booking"
        className="inline-flex cursor-pointer items-center justify-center rounded-lg border border-zinc-700 bg-zinc-900 p-2 text-zinc-400 transition hover:border-red-500/50 hover:text-red-400 md:p-1.5"
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </>
  );
});

BookingActions.displayName = 'BookingActions';

interface BookingRowProps {
  row: BookingRecord;
  linkedSession?: SessionRecord;
  trackColor: string;
  trackOptions: Array<{ name: string; defaultMins: number; defaultRate: number; color: string }>;
  availableCars: RacingCar[];
  isEditing: boolean;
  isNewlyAdded: boolean;
  queueRank?: number;
  warningThresholdSeconds: number;
  editName: string;
  editMobile: string;
  editTrack: string;
  editTime: string;
  editRate: string;
  editPayment: CafePaymentMethod;
  onEditNameChange: (val: string) => void;
  onEditMobileChange: (val: string) => void;
  onEditTrackChange: (val: string) => void;
  onEditTimeChange: (val: string) => void;
  onEditRateChange: (val: string) => void;
  onEditPaymentChange: (val: CafePaymentMethod) => void;
  onSaveEdit: (row: BookingRecord) => void;
  onCancelEdit: () => void;
  onBeginEdit: (row: BookingRecord) => void;
  onStartSession: (row: BookingRecord, preferredCarId?: number) => void;
  onDelete: (row: BookingRecord) => void;
  onPause: (sessionId: number) => void;
  onResume: (sessionId: number) => void;
  onStop: (sessionId: number) => void;
  onAcknowledge: (sessionId: number) => void;
  onReplayAlert: () => void;
}

function getBookingAccent(linkedSession?: SessionRecord): {
  rowClass: string;
  cardClass: string;
} {
  if (!linkedSession) {
    return {
      rowClass:
        'border-l-[3px] border-l-cyan-400/85 bg-gradient-to-r from-cyan-500/[0.08] via-[#0B1222]/60 to-transparent hover:from-cyan-500/[0.14] hover:via-cyan-500/[0.04]',
      cardClass:
        'border-cyan-500/45 bg-gradient-to-br from-[#0E1A2F]/95 via-[#0B1220]/95 to-[#070A12] shadow-[0_8px_24px_-12px_rgba(0,240,255,0.42)]'
    };
  }
  switch (linkedSession.status) {
    case 'RUNNING':
      return {
        rowClass:
          'border-l-[3px] border-l-emerald-400 bg-gradient-to-r from-emerald-500/[0.11] via-emerald-500/[0.035] to-transparent hover:from-emerald-500/[0.17] hover:via-emerald-500/[0.06]',
        cardClass:
          'border-emerald-500/60 bg-gradient-to-br from-[#0A221B]/95 via-[#09151A]/95 to-[#070A12] shadow-[0_8px_26px_-10px_rgba(16,185,129,0.5)]'
      };
    case 'PAUSED':
      return {
        rowClass:
          'border-l-[3px] border-l-amber-400 bg-gradient-to-r from-amber-500/[0.10] via-amber-500/[0.03] to-transparent hover:from-amber-500/[0.16] hover:via-amber-500/[0.05]',
        cardClass:
          'border-amber-500/55 bg-gradient-to-br from-[#23180A]/95 via-[#141118]/95 to-[#070A12] shadow-[0_8px_24px_-10px_rgba(245,158,11,0.45)]'
      };
    case 'COMPLETED':
      return {
        rowClass:
          'border-l-[3px] border-l-red-500 bg-gradient-to-r from-red-500/[0.12] via-rose-500/[0.04] to-transparent hover:from-red-500/[0.18] hover:via-rose-500/[0.07]',
        cardClass:
          'border-red-500/80 bg-gradient-to-br from-[#280D14]/95 via-[#150C16]/95 to-[#070A12] animate-urgent-card'
      };
    case 'STOPPED':
      return {
        rowClass:
          'border-l-[3px] border-l-zinc-600/70 bg-zinc-900/20 opacity-85 hover:bg-white/[0.04]',
        cardClass: 'border-zinc-700/80 opacity-85'
      };
  }
}

const BookingRow: React.FC<BookingRowProps> = React.memo(({
  row,
  linkedSession,
  trackColor,
  trackOptions,
  availableCars,
  isEditing,
  isNewlyAdded,
  queueRank,
  warningThresholdSeconds,
  editName,
  editMobile,
  editTrack,
  editTime,
  editRate,
  editPayment,
  onEditNameChange,
  onEditMobileChange,
  onEditTrackChange,
  onEditTimeChange,
  onEditRateChange,
  onEditPaymentChange,
  onSaveEdit,
  onCancelEdit,
  onBeginEdit,
  onStartSession,
  onDelete,
  onPause,
  onResume,
  onStop,
  onAcknowledge,
  onReplayAlert
}) => {
  const [selectedCarId, setSelectedCarId] = useState<string>('');
  const resolvedCarId =
    selectedCarId === '0'
      ? 0
      : selectedCarId && availableCars.some((c) => String(c.id) === selectedCarId)
        ? Number(selectedCarId)
        : undefined;
  const accent = getBookingAccent(linkedSession);

  return (
    <tr className={`transition ${accent.rowClass} ${isNewlyAdded ? 'animate-row-spawn' : ''}`}>
      <td className="timer-digits whitespace-nowrap px-2.5 py-2 xl:px-3 xl:py-2.5">
        <span className="inline-flex items-center rounded-md border border-cyan-400/45 bg-gradient-to-r from-cyan-500/18 to-sky-500/10 px-2 py-0.5 text-xs font-black tracking-wide text-[#38F5FF] shadow-[0_0_12px_rgba(0,240,255,0.16)]">
          {row.booking_code}
        </span>
      </td>

      <td className="px-2.5 py-2 font-bold text-white xl:px-3 xl:py-2.5">
        {isEditing ? (
          <input
            type="text"
            value={editName}
            onChange={(e) => onEditNameChange(e.target.value)}
            className="w-full rounded-lg border border-zinc-600 bg-[#060911] px-2.5 py-1 text-xs font-semibold text-white outline-none focus:border-orange-500"
          />
        ) : (
          <div className="flex items-center gap-1.5">
            <span className="inline-flex min-w-0 items-center gap-1.5 rounded-lg border border-indigo-400/45 bg-gradient-to-r from-indigo-500/22 via-blue-500/12 to-[#0F172A]/95 px-2.5 py-1 text-xs font-bold text-indigo-50 shadow-[0_2px_12px_-4px_rgba(99,102,241,0.45)]">
              <User className="h-3.5 w-3.5 shrink-0 text-indigo-300" />
              <span className="min-w-[68px] max-w-[165px] truncate tracking-wide">
                {row.customer_name}
              </span>
            </span>
            {queueRank !== undefined && (
              <span className="timer-digits rounded-full border border-amber-500/45 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                Q#{queueRank}
              </span>
            )}
            {isNewlyAdded && (
              <span className="rounded-full border border-orange-400/60 bg-orange-500/25 px-1.5 py-0.5 text-[9px] font-black tracking-wider text-orange-200 uppercase animate-pulse">
                NEW
              </span>
            )}
          </div>
        )}
      </td>

      <td className="timer-digits whitespace-nowrap px-2.5 py-2 text-zinc-300 xl:px-3 xl:py-2.5">
        {isEditing ? (
          <input
            type="tel"
            inputMode="tel"
            maxLength={20}
            value={editMobile}
            onChange={(e) => {
              if (isValidPhoneInput(e.target.value)) onEditMobileChange(e.target.value);
            }}
            placeholder="Mobile No"
            className="timer-digits w-28 rounded-lg border border-zinc-600 bg-[#060911] px-2.5 py-1 text-xs font-semibold text-white placeholder-zinc-500 outline-none focus:border-cyan-500"
          />
        ) : row.mobile_no ? (
          <span className="inline-flex items-center gap-1.5 font-semibold text-sky-100">
            <Phone className="h-3 w-3 shrink-0 text-cyan-400" />
            <span>{row.mobile_no}</span>
          </span>
        ) : (
          <span className="text-zinc-600">—</span>
        )}
      </td>

      <td className="whitespace-nowrap px-2.5 py-2 xl:px-3 xl:py-2.5">
        {isEditing ? (
          <ThemedSelect
            value={editTrack}
            options={trackOptions.map((opt) => ({
              value: opt.name,
              label: opt.name,
              dotColor: opt.color
            }))}
            onChange={onEditTrackChange}
            size="xs"
            accent="orange"
          />
        ) : (
          <span
            className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-bold text-zinc-100"
            style={{
              borderColor: `${trackColor}55`,
              backgroundColor: `${trackColor}18`
            }}
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{
                backgroundColor: trackColor,
                boxShadow: `0 0 6px ${trackColor}`
              }}
            />
            {row.track_type}
          </span>
        )}
      </td>

      <td className="timer-digits whitespace-nowrap px-2.5 py-2 font-semibold text-zinc-200 xl:px-3 xl:py-2.5">
        {isEditing ? (
          <ThemedSelect
            value={editTime}
            options={(TIME_OPTIONS.includes(Number(editTime))
              ? TIME_OPTIONS
              : [Number(editTime), ...TIME_OPTIONS].filter((n) => n > 0)
            ).map((mins) => ({ value: String(mins), label: `${mins} min` }))}
            onChange={onEditTimeChange}
            size="xs"
            accent="cyan"
            className="timer-digits"
          />
        ) : (
          <span className="inline-flex items-center rounded-md border border-sky-500/25 bg-sky-500/10 px-2 py-0.5 text-xs font-bold text-sky-200">
            {row.time_minutes} min
          </span>
        )}
      </td>

      <td className="timer-digits whitespace-nowrap px-2.5 py-2 font-extrabold text-emerald-300 xl:px-3 xl:py-2.5">
        {isEditing ? (
          <input
            type="text"
            inputMode="decimal"
            value={editRate}
            onChange={(e) => {
              if (isValidNumericInput(e.target.value, true)) onEditRateChange(e.target.value);
            }}
            className="timer-digits w-20 rounded-lg border border-zinc-600 bg-[#060911] px-2 py-1 text-xs font-bold text-white outline-none focus:border-emerald-500"
          />
        ) : (
          <span className="drop-shadow-[0_0_8px_rgba(16,185,129,0.28)]">
            {formatInr(row.rate, false)}
          </span>
        )}
      </td>

      <td className="whitespace-nowrap px-2.5 py-2 xl:px-3 xl:py-2.5">
        {isEditing ? (
          <div className="w-22">
            <ThemedSelect
              value={editPayment}
              options={PAYMENT_OPTIONS}
              onChange={(val) => onEditPaymentChange(val as CafePaymentMethod)}
              size="xs"
              accent="zinc"
              ariaLabel="Payment mode"
            />
          </div>
        ) : row.payment_method ? (
          PAYMENT_BADGES[row.payment_method]
        ) : (
          <span className="text-zinc-600">—</span>
        )}
      </td>

      {/* Live Timer Column */}
      <td className="whitespace-nowrap px-2.5 py-2 xl:px-3 xl:py-2.5">
        <BookingTimerCell
          timeMinutes={row.time_minutes}
          linkedSession={linkedSession}
          warningThresholdSeconds={warningThresholdSeconds}
        />
      </td>

      {/* Live Status Column */}
      <td className="whitespace-nowrap py-2 pl-2.5 pr-1.5 xl:py-2.5 xl:pl-3">
        <BookingStatusBadge linkedSession={linkedSession} />
      </td>

      <td className="whitespace-nowrap py-2 pl-1.5 pr-2.5 text-left xl:py-2.5 xl:pr-3">
        <div className="inline-flex items-center gap-1.5">
          <BookingActions
            row={row}
            linkedSession={linkedSession}
            availableCars={availableCars}
            isEditing={isEditing}
            resolvedCarId={resolvedCarId}
            onSelectCarId={setSelectedCarId}
            onSaveEdit={onSaveEdit}
            onCancelEdit={onCancelEdit}
            onBeginEdit={onBeginEdit}
            onStartSession={onStartSession}
            onDelete={onDelete}
            onPause={onPause}
            onResume={onResume}
            onStop={onStop}
            onAcknowledge={onAcknowledge}
            onReplayAlert={onReplayAlert}
          />
        </div>
      </td>
    </tr>
  );
});

BookingRow.displayName = 'BookingRow';

const BookingMobileCard: React.FC<BookingRowProps> = React.memo(({
  row,
  linkedSession,
  trackColor,
  trackOptions,
  availableCars,
  isEditing,
  isNewlyAdded,
  queueRank,
  warningThresholdSeconds,
  editName,
  editMobile,
  editTrack,
  editTime,
  editRate,
  editPayment,
  onEditNameChange,
  onEditMobileChange,
  onEditTrackChange,
  onEditTimeChange,
  onEditRateChange,
  onEditPaymentChange,
  onSaveEdit,
  onCancelEdit,
  onBeginEdit,
  onStartSession,
  onDelete,
  onPause,
  onResume,
  onStop,
  onAcknowledge,
  onReplayAlert
}) => {
  const [selectedCarId, setSelectedCarId] = useState<string>('');
  const resolvedCarId =
    selectedCarId === '0'
      ? 0
      : selectedCarId && availableCars.some((c) => String(c.id) === selectedCarId)
        ? Number(selectedCarId)
        : undefined;
  const accent = getBookingAccent(linkedSession);

  return (
    <div
      className={`relative overflow-hidden rounded-xl border p-3 space-y-2 transition ${accent.cardClass} ${
        isNewlyAdded ? 'animate-row-spawn' : ''
      }`}
    >
      <div className="checkered-overlay pointer-events-none absolute inset-0 opacity-15" />
      <div className="relative z-10 flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="timer-digits inline-flex items-center rounded-md border border-cyan-400/35 bg-cyan-500/10 px-1.5 py-0.5 text-[11px] font-black text-[#00F0FF]">
              {row.booking_code}
            </span>
            {queueRank !== undefined && (
              <span className="timer-digits rounded-full border border-amber-500/45 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                Queue #{queueRank}
              </span>
            )}
            {isNewlyAdded && (
              <span className="rounded-full border border-orange-400/60 bg-orange-500/25 px-1.5 py-0.5 text-[9px] font-black tracking-wider text-orange-200 uppercase animate-pulse">
                NEW
              </span>
            )}
          </div>
          {isEditing ? (
            <div className="mt-1 space-y-1.5">
              <input
                type="text"
                value={editName}
                onChange={(e) => onEditNameChange(e.target.value)}
                placeholder="Customer Name"
                className="w-full rounded-lg border border-zinc-600 bg-[#0A0E18] px-2.5 py-1 text-sm font-semibold text-white placeholder-zinc-500 outline-none focus:border-orange-500"
              />
              <input
                type="tel"
                inputMode="tel"
                maxLength={20}
                value={editMobile}
                onChange={(e) => {
                  if (isValidPhoneInput(e.target.value)) onEditMobileChange(e.target.value);
                }}
                placeholder="Mobile No"
                className="timer-digits w-full rounded-lg border border-zinc-600 bg-[#0A0E18] px-2.5 py-1 text-xs font-semibold text-white placeholder-zinc-500 outline-none focus:border-cyan-500"
              />
            </div>
          ) : (
            <>
              <div className="mt-1.5">
                <span className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-indigo-400/45 bg-gradient-to-r from-indigo-500/22 via-blue-500/12 to-[#0F172A]/95 px-2.5 py-1 text-sm font-bold text-indigo-50 shadow-[0_2px_12px_-4px_rgba(99,102,241,0.45)]">
                  <User className="h-3.5 w-3.5 shrink-0 text-indigo-300" />
                  <span className="truncate">{row.customer_name}</span>
                </span>
              </div>
              {row.mobile_no && (
                <div className="timer-digits mt-1 flex items-center gap-1 text-[11px] font-medium text-cyan-300/85">
                  <Phone className="h-3 w-3 shrink-0 text-cyan-400/80" />
                  <span>{row.mobile_no}</span>
                </div>
              )}
            </>
          )}
        </div>
        <BookingStatusBadge linkedSession={linkedSession} />
      </div>

      {isEditing ? (
        <div className="relative z-10 grid grid-cols-2 gap-2">
          <div className="col-span-2 min-w-0">
            <ThemedSelect
              value={editTrack}
              options={trackOptions.map((opt) => ({
                value: opt.name,
                label: opt.name,
                dotColor: opt.color
              }))}
              onChange={onEditTrackChange}
              size="xs"
              accent="orange"
            />
          </div>
          <div className="min-w-0">
            <ThemedSelect
              value={editTime}
              options={(TIME_OPTIONS.includes(Number(editTime))
                ? TIME_OPTIONS
                : [Number(editTime), ...TIME_OPTIONS].filter((n) => n > 0)
              ).map((mins) => ({ value: String(mins), label: `${mins} min` }))}
              onChange={onEditTimeChange}
              size="xs"
              accent="cyan"
              className="timer-digits"
            />
          </div>
          <input
            type="text"
            inputMode="decimal"
            value={editRate}
            onChange={(e) => {
              if (isValidNumericInput(e.target.value, true)) onEditRateChange(e.target.value);
            }}
            className="timer-digits min-w-0 w-full rounded-lg border border-zinc-600 bg-[#0A0E18] px-2.5 py-2 text-xs font-bold text-white outline-none focus:border-emerald-500"
          />
          <div className="col-span-2 min-w-0">
            <ThemedSelect
              value={editPayment}
              options={PAYMENT_OPTIONS}
              onChange={(val) => onEditPaymentChange(val as CafePaymentMethod)}
              size="xs"
              accent="zinc"
              ariaLabel="Payment mode"
            />
          </div>
        </div>
      ) : (
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2.5">
            <span
              className="inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-bold text-zinc-100"
              style={{
                borderColor: `${trackColor}55`,
                backgroundColor: `${trackColor}18`
              }}
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{
                  backgroundColor: trackColor,
                  boxShadow: `0 0 8px ${trackColor}`
                }}
              />
              {row.track_type}
            </span>
            <span className="timer-digits text-zinc-300 font-semibold">{row.time_minutes} min</span>
          </div>
          <div className="flex items-center gap-2">
            {row.payment_method && PAYMENT_BADGES[row.payment_method]}
            <span className="timer-digits font-extrabold text-emerald-400">
              {formatInr(row.rate, false)}
            </span>
          </div>
        </div>
      )}

      <div className="relative z-10 flex flex-col gap-2.5 border-t border-zinc-800/70 pt-2.5">
        <BookingTimerCell
          timeMinutes={row.time_minutes}
          linkedSession={linkedSession}
          warningThresholdSeconds={warningThresholdSeconds}
        />
        <div className="flex w-full flex-wrap items-center gap-1.5">
          <BookingActions
            row={row}
            linkedSession={linkedSession}
            availableCars={availableCars}
            isEditing={isEditing}
            resolvedCarId={resolvedCarId}
            onSelectCarId={setSelectedCarId}
            onSaveEdit={onSaveEdit}
            onCancelEdit={onCancelEdit}
            onBeginEdit={onBeginEdit}
            onStartSession={onStartSession}
            onDelete={onDelete}
            onPause={onPause}
            onResume={onResume}
            onStop={onStop}
            onAcknowledge={onAcknowledge}
            onReplayAlert={onReplayAlert}
          />
        </div>
      </div>
    </div>
  );
});

BookingMobileCard.displayName = 'BookingMobileCard';

interface NewSessionBookingFormProps {
  trackOptions: TrackOption[];
  alertSound: AlertSoundPreset;
  alertVolume: number;
  externalError: string | null;
  onClearExternalError: () => void;
  onBookingCreated: (createdId: number, count: number) => Promise<void>;
}

const NewSessionBookingForm: React.FC<NewSessionBookingFormProps> = React.memo(({
  trackOptions,
  alertSound,
  alertVolume,
  externalError,
  onClearExternalError,
  onBookingCreated
}) => {
  const firstTrack = trackOptions[0];
  const [name, setName] = useState('');
  const [mobileNo, setMobileNo] = useState('');
  const [trackType, setTrackType] = useState(firstTrack?.name ?? 'Drift');
  const [timeMinutes, setTimeMinutes] = useState(
    firstTrack ? String(firstTrack.defaultMins) : '10'
  );
  const [rate, setRate] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<CafePaymentMethod>('CASH');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (trackOptions.length === 0) return;
    if (!trackOptions.some((t) => t.name === trackType)) {
      const next = trackOptions[0];
      setTrackType(next.name);
      setTimeMinutes(String(next.defaultMins));
    }
  }, [trackOptions, trackType]);

  const handleTrackChange = (nextTrackName: string) => {
    setTrackType(nextTrackName);
    const matched = trackOptions.find((t) => t.name === nextTrackName);
    if (matched) {
      setTimeMinutes(String(matched.defaultMins));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    onClearExternalError();

    const parsedTime = Number.parseInt(timeMinutes || '0', 10);
    const trimmedRate = rate.trim();
    const parsedRate = Number.parseFloat(trimmedRate);
    const trimmedMobile = mobileNo.trim();

    const customerNames = name
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    if (customerNames.length === 0) {
      setFormError('Please enter the customer name.');
      return;
    }
    if (trimmedMobile && !/^[+\d\s()-]{5,20}$/.test(trimmedMobile)) {
      setFormError('Please enter a valid mobile number (5–20 characters).');
      return;
    }
    if (!timeMinutes || !Number.isInteger(parsedTime) || parsedTime < 1 || parsedTime > 480) {
      setFormError('Please select a valid time (1–480 minutes).');
      return;
    }
    if (!trimmedRate || !Number.isFinite(parsedRate) || parsedRate < 0) {
      setFormError('Please enter a valid rate.');
      return;
    }

    setSubmitting(true);
    try {
      let lastCreatedId = 0;
      for (const customerName of customerNames) {
        const created = await hubStore.addBooking({
          customer_name: customerName,
          mobile_no: trimmedMobile || undefined,
          time_minutes: parsedTime,
          track_type: trackType,
          rate: parsedRate,
          payment_method: paymentMethod
        });
        lastCreatedId = created.id;
      }
      playAddBookingChime(alertSound, alertVolume);
      setName('');
      setMobileNo('');
      setRate('');
      setPaymentMethod('CASH');
      await onBookingCreated(lastCreatedId, customerNames.length);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to add booking.');
    } finally {
      setSubmitting(false);
    }
  };

  const displayError = formError ?? externalError;
  const formTimeOptions = useMemo(() => {
    const num = Number(timeMinutes);
    const list =
      num > 0 && !TIME_OPTIONS.includes(num) ? [num, ...TIME_OPTIONS] : TIME_OPTIONS;
    return list.map((mins) => ({ value: String(mins), label: `${mins} min` }));
  }, [timeMinutes]);

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="shrink-0 border-b border-zinc-800/80 bg-gradient-to-r from-[#0C1324]/95 via-[#0B101D]/95 to-[#0D1120]/95 px-2.5 py-1.5 sm:px-4 sm:py-2"
    >
      {displayError && (
        <div className="mb-1.5 flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-red-300">
          <AlertCircle className="h-3.5 w-3.5 shrink-0 text-red-400" />
          <span>{displayError}</span>
        </div>
      )}

      <div className="grid grid-cols-2 items-end gap-1.5 sm:grid-cols-6 sm:gap-2 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1.05fr)_minmax(0,1.2fr)_minmax(0,0.8fr)_minmax(0,0.75fr)_minmax(0,0.75fr)_122px]">
        <div className="col-span-2 min-w-0 sm:col-span-3 lg:col-span-1">
          <label
            htmlFor="booking-name"
            className="mb-0.5 flex items-center gap-1 text-[9px] font-bold tracking-wider text-zinc-400 uppercase"
          >
            <User className="h-3 w-3 text-orange-400" />
            <span>Name</span>
          </label>
          <input
            id="booking-name"
            type="text"
            maxLength={240}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Customer Name"
            className="w-full rounded-lg border border-zinc-700/80 bg-[#060911] px-2.5 py-1.5 text-xs font-medium text-white placeholder-zinc-500 outline-none transition focus:border-orange-500"
          />
        </div>

        <div className="col-span-2 min-w-0 sm:col-span-3 lg:col-span-1">
          <label
            htmlFor="booking-mobile"
            className="mb-0.5 flex items-center gap-1 text-[9px] font-bold tracking-wider text-zinc-400 uppercase"
          >
            <Phone className="h-3 w-3 text-cyan-400" />
            <span>Mobile No</span>
          </label>
          <input
            id="booking-mobile"
            type="tel"
            inputMode="tel"
            maxLength={20}
            value={mobileNo}
            onChange={(e) => {
              if (isValidPhoneInput(e.target.value)) setMobileNo(e.target.value);
            }}
            placeholder="Mobile No"
            className="timer-digits w-full rounded-lg border border-zinc-700/80 bg-[#060911] px-2.5 py-1.5 text-xs font-medium text-white placeholder-zinc-500 outline-none transition focus:border-cyan-500"
          />
        </div>

        <div className="col-span-2 min-w-0 sm:col-span-2 lg:col-span-1">
          <label
            htmlFor="booking-track"
            className="mb-0.5 flex items-center gap-1 text-[9px] font-bold tracking-wider text-zinc-400 uppercase"
          >
            <Flag className="h-3 w-3 text-orange-400" />
            <span>Type RC Track</span>
          </label>
          <ThemedSelect
            id="booking-track"
            value={trackType}
            options={trackOptions.map((opt) => ({
              value: opt.name,
              label: opt.name,
              dotColor: opt.color
            }))}
            onChange={handleTrackChange}
            size="xs"
            accent="orange"
          />
        </div>

        <div className="col-span-1 min-w-0 sm:col-span-2 lg:col-span-1">
          <label
            htmlFor="booking-time"
            className="mb-0.5 flex items-center gap-1 text-[9px] font-bold tracking-wider text-zinc-400 uppercase"
          >
            <Clock className="h-3 w-3 text-sky-400" />
            <span>Time</span>
          </label>
          <ThemedSelect
            id="booking-time"
            value={timeMinutes}
            options={formTimeOptions}
            placeholder="Select time"
            onChange={setTimeMinutes}
            size="xs"
            accent="cyan"
            className="timer-digits"
          />
        </div>

        <div className="col-span-1 min-w-0 sm:col-span-2 lg:col-span-1">
          <label
            htmlFor="booking-rate"
            className="mb-0.5 flex items-center gap-1 text-[9px] font-bold tracking-wider text-zinc-400 uppercase"
          >
            <IndianRupee className="h-3 w-3 text-emerald-400" />
            <span>Rate</span>
          </label>
          <input
            id="booking-rate"
            type="text"
            inputMode="decimal"
            value={rate}
            onChange={(e) => {
              if (isValidNumericInput(e.target.value, true)) setRate(e.target.value);
            }}
            placeholder="Enter rate"
            className="timer-digits w-full rounded-lg border border-zinc-700/80 bg-[#060911] px-2 py-1.5 text-xs font-bold text-white placeholder-zinc-500 outline-none transition focus:border-emerald-500"
          />
        </div>

        <div className="col-span-2 min-w-0 sm:col-span-2 lg:col-span-1">
          <label
            htmlFor="booking-payment"
            className="mb-0.5 flex items-center gap-1 text-[9px] font-bold tracking-wider text-zinc-400 uppercase"
          >
            <Wallet className="h-3 w-3 text-emerald-400" />
            <span>Pay</span>
          </label>
          <ThemedSelect
            id="booking-payment"
            value={paymentMethod}
            options={PAYMENT_OPTIONS}
            onChange={(val) => setPaymentMethod(val as CafePaymentMethod)}
            size="xs"
            accent="zinc"
            ariaLabel="Payment mode"
          />
        </div>

        <div className="col-span-2 min-w-0 sm:col-span-4 lg:col-span-1">
          <button
            type="submit"
            disabled={submitting}
            className="btn-gamified flex w-full cursor-pointer items-center justify-center gap-1 rounded-lg bg-gradient-to-r from-[#FF7A18] to-[#EA580C] px-3 py-1.5 text-[11px] font-extrabold tracking-wider text-white uppercase shadow-md shadow-orange-600/30 hover:brightness-110 disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{submitting ? 'Adding...' : 'Add Booking'}</span>
          </button>
        </div>
      </div>
    </form>
  );
});

NewSessionBookingForm.displayName = 'NewSessionBookingForm';

interface QueueStatusStripProps {
  activeSessions: SessionRecord[];
  deployableCarsCount: number;
  pendingCount: number;
  onStartAllPending: () => void;
}

const QueueStatusStrip: React.FC<QueueStatusStripProps> = React.memo(({
  activeSessions,
  deployableCarsCount,
  pendingCount,
  onStartAllPending
}) => {
  const runningSessions = useMemo(
    () => activeSessions.filter((s) => s.status === 'RUNNING'),
    [activeSessions]
  );
  const nowMs = useLiveNow(runningSessions.length > 0);

  const soonest = useMemo(() => {
    let minSeconds = Infinity;
    let carCode = '';
    for (const s of runningSessions) {
      const t = computeSessionTimer(s, nowMs);
      if (t.remainingSeconds < minSeconds) {
        minSeconds = t.remainingSeconds;
        carCode = s.car_code;
      }
    }
    return minSeconds < Infinity ? { seconds: minSeconds, carCode } : null;
  }, [runningSessions, nowMs]);

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/30 bg-gradient-to-r from-amber-500/12 via-cyan-500/8 to-transparent px-3 py-2 text-xs sm:px-5">
      <div className="flex flex-wrap items-center gap-2 text-amber-200">
        <span className="inline-flex h-2 w-2 rounded-full bg-amber-400 animate-pulse" />
        <span className="font-bold">
          All {deployableCarsCount} RC cars are on track · {pendingCount} waiting
        </span>
        {soonest && (
          <span className="timer-digits rounded-md border border-cyan-500/35 bg-cyan-500/10 px-2 py-0.5 text-[11px] font-bold text-cyan-200">
            Next car ({soonest.carCode}) free in {formatMMSS(soonest.seconds)}
          </span>
        )}
        <span className="text-[11px] text-zinc-300">
          Or click <strong className="text-cyan-300">Start Slot</strong> to run extra / own cars right away.
        </span>
      </div>
      {pendingCount >= 2 && (
        <button
          type="button"
          onClick={onStartAllPending}
          className="btn-gamified inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-gradient-to-r from-cyan-500 to-sky-600 px-3 py-1 text-xs font-bold text-white shadow hover:brightness-110"
        >
          <Play className="h-3 w-3 fill-current" />
          <span>Start All ({pendingCount})</span>
        </button>
      )}
    </div>
  );
});

QueueStatusStrip.displayName = 'QueueStatusStrip';

export const NewSessionView: React.FC<NewSessionViewProps> = React.memo(({
  isActive = true,
  cars,
  racingTypes,
  activeSessions,
  allSessions,
  warningThresholdSeconds,
  alertSound,
  alertVolume,
  onStartBookingSession,
  onStartAllPendingBookings,
  onDeleteBooking,
  onPause,
  onResume,
  onStop,
  onAcknowledge,
  onReplayAlert,
  onNotify,
  onConfirm
}) => {
  const isDesktop = useIsDesktop();
  const trackOptions = useMemo(() => {
    const active = racingTypes.filter((t) => t.is_active === 1);
    if (active.length === 0) return DEFAULT_TRACK_SUGGESTIONS;

    return active.map((t) => {
      const preset = DEFAULT_TRACK_SUGGESTIONS.find(
        (p) => p.name.toLowerCase() === t.name.toLowerCase()
      );
      return {
        name: t.name,
        defaultMins: t.default_duration_minutes ?? preset?.defaultMins ?? 10,
        defaultRate: t.default_rate ?? preset?.defaultRate ?? 200,
        color: t.accent_color || preset?.color || '#FF5500'
      };
    });
  }, [racingTypes]);

  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [actionError, setActionError] = useState<string | null>(null);
  const [recentlyAddedId, setRecentlyAddedId] = useState<number | null>(null);
  const [popKey, setPopKey] = useState(0);
  const [downloadDate, setDownloadDate] = useState<string>(() => formatLocalDateKey());
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearch = useDeferredValue(searchQuery);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'READY' | 'RACING' | 'FINISH'>('ALL');
  const [paymentFilter, setPaymentFilter] = useState<'ALL' | CafePaymentMethod>('ALL');

  // Inline edit state
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editName, setEditName] = useState('');
  const [editMobile, setEditMobile] = useState('');
  const [editTime, setEditTime] = useState('');
  const [editTrack, setEditTrack] = useState('');
  const [editRate, setEditRate] = useState('');
  const [editPayment, setEditPayment] = useState<CafePaymentMethod>('CASH');

  const recentTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (recentTimerRef.current !== null) window.clearTimeout(recentTimerRef.current);
    };
  }, []);

  const trackColorMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const opt of trackOptions) {
      map.set(opt.name.toLowerCase(), opt.color);
    }
    return map;
  }, [trackOptions]);

  const busyCarIds = useMemo(
    () =>
      new Set(
        activeSessions
          .filter((s) => s.status === 'RUNNING' || s.status === 'PAUSED')
          .map((s) => s.car_id)
      ),
    [activeSessions]
  );

  const availableCars = useMemo(
    () => cars.filter((c) => c.status === 'AVAILABLE' && !busyCarIds.has(c.id)),
    [cars, busyCarIds]
  );

  const deployableCarsCount = useMemo(
    () => cars.filter((c) => c.status !== 'RETIRED').length,
    [cars]
  );

  const loadBookings = useCallback(async () => {
    setBookings(await hubStore.getBookings());
  }, []);

  useEffect(() => {
    if (!isActive) return;
    void loadBookings();
    return subscribeStoreChanges(() => {
      void loadBookings();
    });
  }, [isActive, loadBookings, activeSessions]);

  const sessionById = useMemo(() => {
    const map = new Map<number, SessionRecord>();
    for (const s of allSessions) map.set(s.id, s);
    for (const s of activeSessions) map.set(s.id, s);
    return map;
  }, [allSessions, activeSessions]);

  const clearActionError = useCallback(() => setActionError(null), []);

  const handleBookingCreated = useCallback(
    async (createdId: number, count: number) => {
      setRecentlyAddedId(createdId);
      setPopKey((k) => k + 1);
      if (recentTimerRef.current !== null) window.clearTimeout(recentTimerRef.current);
      recentTimerRef.current = window.setTimeout(() => {
        setRecentlyAddedId((prev) => (prev === createdId ? null : prev));
      }, 2000);
      await loadBookings();
      if (count > 1) {
        onNotify(`Added ${count} players to Race Grid.`, 'success');
      }
    },
    [loadBookings, onNotify]
  );

  const beginEdit = useCallback((row: BookingRecord) => {
    setActionError(null);
    setEditingId(row.id);
    setEditName(row.customer_name);
    setEditMobile(row.mobile_no ?? '');
    setEditTime(String(row.time_minutes));
    setEditTrack(row.track_type);
    setEditRate(String(row.rate));
    setEditPayment(row.payment_method ?? 'CASH');
  }, []);

  const cancelEdit = useCallback(() => {
    setEditingId(null);
  }, []);

  const saveEdit = useCallback(async (row: BookingRecord) => {
    setActionError(null);
    const parsedTime = Number.parseInt(editTime || '0', 10);
    const parsedRate = Number.parseFloat(editRate || '0');

    try {
      await hubStore.updateBooking({
        id: row.id,
        customer_name: editName,
        mobile_no: editMobile,
        time_minutes: parsedTime,
        track_type: editTrack,
        rate: parsedRate,
        payment_method: editPayment,
        status: row.status,
        session_id: row.session_id
      });
      setEditingId(null);
      await loadBookings();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update booking.');
    }
  }, [editName, editMobile, editTime, editTrack, editRate, editPayment, loadBookings]);

  const handleDelete = useCallback(
    async (row: BookingRecord) => {
      const ok = await onConfirm({
        title: 'Delete Booking?',
        message: `Delete ${row.booking_code} for "${row.customer_name}" (${row.track_type})? Any linked session will also be deleted.`,
        confirmLabel: 'Delete Booking'
      });
      if (!ok) return;
      setActionError(null);
      await onDeleteBooking(row.id);
      setEditingId((prev) => (prev === row.id ? null : prev));
      await loadBookings();
      onNotify(`Deleted booking ${row.booking_code}.`, 'info');
    },
    [loadBookings, onConfirm, onDeleteBooking, onNotify]
  );

  const handleStartSession = useCallback(async (row: BookingRecord, preferredCarId?: number) => {
    setActionError(null);
    try {
      await onStartBookingSession(row, preferredCarId);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to start booking session.');
    }
  }, [onStartBookingSession]);

  const totalRate = useMemo(
    () => bookings.reduce((sum, b) => sum + (Number.isFinite(b.rate) ? b.rate : 0), 0),
    [bookings]
  );

  const paymentTotals = useMemo(() => {
    let cash = 0;
    let upi = 0;
    let card = 0;
    for (const b of bookings) {
      const amount = Number.isFinite(b.rate) ? b.rate : 0;
      const linked = b.session_id ? sessionById.get(b.session_id) : undefined;
      const mode = b.payment_method ?? linked?.payment_method;
      if (mode === 'CASH') cash += amount;
      else if (mode === 'UPI') upi += amount;
      else if (mode === 'CARD') card += amount;
    }
    return { cash, upi, card };
  }, [bookings, sessionById]);

  const liveRacingCount = useMemo(
    () =>
      bookings.filter((b) => {
        const s = b.session_id ? sessionById.get(b.session_id) : undefined;
        return s?.status === 'RUNNING';
      }).length,
    [bookings, sessionById]
  );

  const pendingBookings = useMemo(
    () => bookings.filter((b) => !b.session_id || !sessionById.has(b.session_id)),
    [bookings, sessionById]
  );

  const queueRankById = useMemo(() => {
    const map = new Map<number, number>();
    if (availableCars.length > 0) return map;
    pendingBookings.forEach((b, idx) => map.set(b.id, idx + 1));
    return map;
  }, [availableCars.length, pendingBookings]);

  const filteredBookings = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    return bookings.filter((b) => {
      const linked = b.session_id ? sessionById.get(b.session_id) : undefined;
      if (statusFilter === 'READY' && linked) return false;
      if (
        statusFilter === 'RACING' &&
        (!linked || (linked.status !== 'RUNNING' && linked.status !== 'PAUSED'))
      ) {
        return false;
      }
      if (
        statusFilter === 'FINISH' &&
        (!linked || (linked.status !== 'COMPLETED' && linked.status !== 'STOPPED'))
      ) {
        return false;
      }
      if (paymentFilter !== 'ALL') {
        const mode = b.payment_method ?? linked?.payment_method;
        if (mode !== paymentFilter) return false;
      }
      if (q) {
        const hay = `${b.booking_code} ${b.customer_name} ${b.mobile_no ?? ''} ${b.payment_method ?? ''} ${b.track_type} ${linked?.car_name ?? ''} ${linked?.session_code ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [bookings, sessionById, statusFilter, paymentFilter, deferredSearch]);

  const handleStartAllPending = useCallback(async () => {
    setActionError(null);
    try {
      await onStartAllPendingBookings(pendingBookings);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to start pending bookings.');
    }
  }, [onStartAllPendingBookings, pendingBookings]);

  const handleDownloadDaily = () => {
    const res = hubStore.exportDailyReportExcel(downloadDate);
    onNotify(`Downloaded ${res.filename} (${res.count} records)`, 'success');
  };

  return (
    <div className="mx-auto w-full max-w-7xl md:flex md:h-full md:min-h-0 md:flex-col">
      <div className="hud-corner-frame relative flex flex-col overflow-hidden rounded-2xl border border-orange-500/45 bg-[#090D16]/92 shadow-[0_0_36px_-12px_rgba(255,107,0,0.4)] md:min-h-0 md:flex-1">
        {/* Top Neon Racing Accent Stripe */}
        <div className="h-1 w-full shrink-0 bg-gradient-to-r from-[#FF7A18] via-[#00F0FF] to-[#8B5CF6]" />

        {/* Table Panel Header */}
        <div className="relative flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 px-3 py-2 sm:px-4">
          <div className="checkered-overlay pointer-events-none absolute inset-0 opacity-20" />
          <div className="relative z-10 flex min-w-0 items-center gap-2">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-orange-500/40 bg-gradient-to-br from-orange-500/25 to-red-600/15 text-orange-400 shadow-[0_0_12px_rgba(255,107,0,0.3)]">
              <Flag className="h-3.5 w-3.5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-black tracking-wide text-white uppercase">
                  Race Grid · Sessions
                </h2>
                {liveRacingCount > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/50 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-black tracking-wider text-emerald-300 uppercase">
                    <Flame className="h-3 w-3 text-emerald-400 animate-pulse" />
                    <span>{liveRacingCount} Live</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="relative z-10 flex w-full flex-wrap items-center justify-between gap-2 sm:w-auto sm:justify-end">
            <div key={popKey} className="flex items-center gap-1.5 sm:gap-2">
              <span className="animate-badge-pop timer-digits inline-flex items-center gap-1 rounded-full border border-cyan-500/35 bg-cyan-500/10 px-2.5 py-0.5 text-[11px] font-bold text-cyan-200 shadow-[0_0_10px_rgba(0,240,255,0.15)] sm:px-3 sm:py-1 sm:text-xs">
                <Zap className="h-3 w-3 text-cyan-400" />
                {bookings.length} Racer{bookings.length === 1 ? '' : 's'}
              </span>
              <span className="animate-badge-pop timer-digits inline-flex items-center gap-1 rounded-full border border-emerald-500/45 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300 shadow-[0_0_12px_rgba(16,185,129,0.22)] sm:px-3 sm:py-1 sm:text-xs">
                <Trophy className="h-3 w-3 text-amber-400" />
                {formatInr(totalRate, false)}
              </span>
              {deployableCarsCount > 0 && (
                <span
                  className={`timer-digits hidden items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-bold sm:inline-flex ${
                    availableCars.length > 0
                      ? 'border-sky-500/35 bg-sky-500/10 text-sky-300'
                      : 'border-amber-500/45 bg-amber-500/15 text-amber-300'
                  }`}
                >
                  <Car className="h-3 w-3" />
                  <span>
                    {availableCars.length}/{deployableCarsCount} Ready
                  </span>
                </span>
              )}
              {pendingBookings.length >= 2 && availableCars.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleStartAllPending()}
                  className="btn-gamified inline-flex cursor-pointer items-center gap-1 rounded-full bg-gradient-to-r from-[#22C55E] to-[#16A34A] px-2.5 py-1 text-xs font-bold text-white shadow hover:brightness-110"
                >
                  <Play className="h-3 w-3 fill-current" />
                  <span>Start All ({pendingBookings.length})</span>
                </button>
              )}
            </div>

            {/* Daily Report Date + Download Button */}
            <div className="flex w-full items-center justify-between gap-1.5 rounded-xl border border-sky-500/35 bg-[#070B14] p-1 sm:w-auto sm:flex-nowrap">
              <input
                type="date"
                value={downloadDate}
                onChange={(e) => setDownloadDate(e.target.value)}
                title="Select date to download"
                className="timer-digits min-w-0 flex-1 cursor-pointer rounded-lg bg-transparent px-1.5 py-1 text-[11px] font-semibold text-zinc-200 outline-none sm:flex-none sm:px-2 sm:text-xs"
              />
              <button
                type="button"
                onClick={handleDownloadDaily}
                title="Download daily data as Excel (.xlsx)"
                className="btn-gamified inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-gradient-to-r from-[#0EA5E9] to-[#2563EB] px-2.5 py-1.5 text-[11px] font-extrabold tracking-wide text-white shadow shadow-sky-600/30 hover:brightness-110 sm:px-3 sm:text-xs"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="min-[360px]:hidden">Excel</span>
                <span className="hidden min-[360px]:inline">Download Excel</span>
              </button>
            </div>
          </div>
        </div>

        {/* Inline Add Booking Bar */}
        <NewSessionBookingForm
          trackOptions={trackOptions}
          alertSound={alertSound}
          alertVolume={alertVolume}
          externalError={actionError}
          onClearExternalError={clearActionError}
          onBookingCreated={handleBookingCreated}
        />

        {availableCars.length === 0 && deployableCarsCount > 0 && pendingBookings.length > 0 && (
          <QueueStatusStrip
            activeSessions={activeSessions}
            deployableCarsCount={deployableCarsCount}
            pendingCount={pendingBookings.length}
            onStartAllPending={() => void handleStartAllPending()}
          />
        )}

        {/* Contestant Search & Status Filter Strip */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 bg-[#070B14]/85 px-3 py-1.5 sm:px-4">
          <div className="relative min-w-0 flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, mobile no, pay mode, track, or #slot..."
              className="w-full rounded-lg border border-zinc-700/80 bg-[#060911] py-1.5 pr-7 pl-8 text-xs text-white placeholder-zinc-500 outline-none focus:border-orange-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                title="Clear search"
                className="absolute top-1/2 right-1.5 -translate-y-1/2 cursor-pointer p-1 text-zinc-400 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="timer-digits text-[10px] font-semibold text-zinc-400 sm:text-[11px]">
              Cash {formatInr(paymentTotals.cash, false)} · UPI {formatInr(paymentTotals.upi, false)} · Card {formatInr(paymentTotals.card, false)}
            </span>
            <div className="w-26">
              <ThemedSelect
                value={paymentFilter}
                options={PAYMENT_FILTER_OPTIONS}
                onChange={(val) => setPaymentFilter(val as 'ALL' | CafePaymentMethod)}
                size="xs"
                accent="zinc"
                ariaLabel="Filter by payment mode"
              />
            </div>
            {(
              [
                ['ALL', 'All'],
                ['READY', 'Ready'],
                ['RACING', 'Racing'],
                ['FINISH', 'Finish']
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setStatusFilter(key)}
                className={`cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                  statusFilter === key
                    ? 'bg-orange-500 text-white shadow'
                    : 'border border-zinc-800 bg-[#060911] text-zinc-400 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
            <span className="timer-digits ml-1 text-[11px] font-semibold text-zinc-400">
              {filteredBookings.length}/{bookings.length}
            </span>
          </div>
        </div>

        {isDesktop ? (
          /* Desktop & Tablet Booking Table (Scrollable Horizontally & Vertically) */
          <div className="min-h-0 flex-1 overflow-x-auto overflow-y-auto overscroll-contain">
            <table className="w-full min-w-[880px] border-collapse text-left text-xs xl:text-[13px]">
              <thead className="sticky top-0 z-10 bg-gradient-to-r from-[#090F1D]/98 via-[#0B1222]/98 to-[#090F1D]/98 backdrop-blur-md">
                <tr className="border-b border-orange-500/40 text-[10px] font-black tracking-[0.12em] text-zinc-300 uppercase">
                  <th className="px-2.5 py-2.5 text-cyan-300 xl:px-3">Slot</th>
                  <th className="px-2.5 py-2.5 text-indigo-300 xl:px-3">Racer</th>
                  <th className="px-2.5 py-2.5 text-sky-300 xl:px-3">Mobile No</th>
                  <th className="px-2.5 py-2.5 text-orange-300 xl:px-3">Track</th>
                  <th className="px-2.5 py-2.5 text-sky-300 xl:px-3">Time</th>
                  <th className="px-2.5 py-2.5 text-emerald-300 xl:px-3">Rate</th>
                  <th className="px-2.5 py-2.5 text-purple-300 xl:px-3">Pay</th>
                  <th className="px-2.5 py-2.5 text-emerald-300 xl:px-3">Nitro Timer</th>
                  <th className="py-2.5 pl-2.5 pr-1.5 text-zinc-200 xl:pl-3">Status</th>
                  <th className="py-2.5 pl-1.5 pr-2.5 text-left text-orange-300 xl:pr-3">Pit Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {filteredBookings.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-6 py-12 text-center text-sm text-zinc-500">
                      {bookings.length === 0
                        ? 'No bookings yet. Use the form above to add a contestant with Name, Mobile No, Time, Type RC Track, Rate, and Pay.'
                        : 'No contestants match your search or status filter.'}
                    </td>
                  </tr>
                ) : (
                  filteredBookings.map((row) => {
                    const isEditing = editingId === row.id;
                    return (
                      <BookingRow
                        key={row.id}
                        row={row}
                        linkedSession={row.session_id ? sessionById.get(row.session_id) : undefined}
                        trackColor={trackColorMap.get(row.track_type.toLowerCase()) ?? '#FF5500'}
                        trackOptions={trackOptions}
                        availableCars={availableCars}
                        isEditing={isEditing}
                        isNewlyAdded={recentlyAddedId === row.id}
                        queueRank={queueRankById.get(row.id)}
                        warningThresholdSeconds={warningThresholdSeconds}
                        editName={isEditing ? editName : ''}
                        editMobile={isEditing ? editMobile : ''}
                        editTrack={isEditing ? editTrack : ''}
                        editTime={isEditing ? editTime : ''}
                        editRate={isEditing ? editRate : ''}
                        editPayment={isEditing ? editPayment : 'CASH'}
                        onEditNameChange={setEditName}
                        onEditMobileChange={setEditMobile}
                        onEditTrackChange={setEditTrack}
                        onEditTimeChange={setEditTime}
                        onEditRateChange={setEditRate}
                        onEditPaymentChange={setEditPayment}
                        onSaveEdit={saveEdit}
                        onCancelEdit={cancelEdit}
                        onBeginEdit={beginEdit}
                        onStartSession={handleStartSession}
                        onDelete={handleDelete}
                        onPause={onPause}
                        onResume={onResume}
                        onStop={onStop}
                        onAcknowledge={onAcknowledge}
                        onReplayAlert={onReplayAlert}
                      />
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        ) : (
          /* Mobile One-by-One Scrollable Card List */
          <div className="max-h-[58dvh] space-y-2.5 overflow-y-auto overscroll-contain p-3">
            {filteredBookings.length === 0 ? (
              <div className="py-8 text-center text-xs text-zinc-500">
                {bookings.length === 0
                  ? 'No bookings yet. Use the form above to add a contestant with Name, Mobile No, Time, Type RC Track, Rate, and Pay.'
                  : 'No contestants match your search or status filter.'}
              </div>
            ) : (
              filteredBookings.map((row) => {
                const isEditing = editingId === row.id;
                return (
                  <BookingMobileCard
                    key={row.id}
                    row={row}
                    linkedSession={row.session_id ? sessionById.get(row.session_id) : undefined}
                    trackColor={trackColorMap.get(row.track_type.toLowerCase()) ?? '#FF5500'}
                    trackOptions={trackOptions}
                    availableCars={availableCars}
                    isEditing={isEditing}
                    isNewlyAdded={recentlyAddedId === row.id}
                    queueRank={queueRankById.get(row.id)}
                    warningThresholdSeconds={warningThresholdSeconds}
                    editName={isEditing ? editName : ''}
                    editMobile={isEditing ? editMobile : ''}
                    editTrack={isEditing ? editTrack : ''}
                    editTime={isEditing ? editTime : ''}
                    editRate={isEditing ? editRate : ''}
                    editPayment={isEditing ? editPayment : 'CASH'}
                    onEditNameChange={setEditName}
                    onEditMobileChange={setEditMobile}
                    onEditTrackChange={setEditTrack}
                    onEditTimeChange={setEditTime}
                    onEditRateChange={setEditRate}
                    onEditPaymentChange={setEditPayment}
                    onSaveEdit={saveEdit}
                    onCancelEdit={cancelEdit}
                    onBeginEdit={beginEdit}
                    onStartSession={handleStartSession}
                    onDelete={handleDelete}
                    onPause={onPause}
                    onResume={onResume}
                    onStop={onStop}
                    onAcknowledge={onAcknowledge}
                    onReplayAlert={onReplayAlert}
                  />
                );
              })
            )}
          </div>
        )}
      </div>
    </div>
  );
});

NewSessionView.displayName = 'NewSessionView';
