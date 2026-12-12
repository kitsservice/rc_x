import React, { useCallback, useDeferredValue, useMemo, useState } from 'react';
import {
  BellRing,
  Car,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  Flag,
  Gamepad2,
  PauseCircle,
  Play,
  PlusCircle,
  Search,
  Trash2,
  Trophy,
  Users,
  Volume2,
  X,
  XCircle
} from 'lucide-react';
import type {
  AppTab,
  DashboardStats,
  HistoryFilterInput,
  RacingCar,
  SessionRecord,
  SessionStatus
} from '../types';
import { filterSessionHistory, hubStore } from '../services/hubStore';
import { useIsDesktop } from '../utils/clock';
import { formatInr, formatLocalDateKey, formatTimeHM } from '../utils/timer';
import { SessionCard } from './SessionCard';
import type { ConfirmDialogOptions } from './ui/ConfirmModal';
import { PAYMENT_BADGES } from './ui/PaymentBadge';
import { ThemedSelect, type SelectOption } from './ui/ThemedSelect';
import type { ToastTone } from './ui/ToastContainer';

interface DashboardViewProps {
  stats: DashboardStats;
  sessions: SessionRecord[];
  recentSessions: SessionRecord[];
  cars: RacingCar[];
  warningThresholdSeconds: number;
  onNavigate: (tab: AppTab) => void;
  onPause: (sessionId: number) => void;
  onResume: (sessionId: number) => void;
  onStop: (sessionId: number) => void;
  onExtend: (sessionId: number, extraMinutes: number) => void;
  onAcknowledge: (sessionId: number) => void;
  onDeleteSession: (sessionId: number) => Promise<void> | void;
  onReplayAlert: () => void;
  onNotify: (message: string, tone?: ToastTone) => void;
  onConfirm: (options: ConfirmDialogOptions) => Promise<boolean>;
}

interface RecentSessionRowProps {
  row: SessionRecord;
  onDeleteSession: (row: SessionRecord) => void;
}

const DESKTOP_INITIAL_LIMIT = 100;

const DATE_FILTER_OPTIONS: readonly SelectOption[] = [
  { value: 'all', label: 'All Dates' },
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: 'last7days', label: 'Last 7 Days' },
  { value: 'custom', label: 'Custom Date' }
];

const STATUS_FILTER_OPTIONS: readonly SelectOption[] = [
  { value: 'ALL', label: 'All Statuses' },
  { value: 'RUNNING', label: 'Playing', dotColor: '#34d399' },
  { value: 'PAUSED', label: 'Paused', dotColor: '#fbbf24' },
  { value: 'COMPLETED', label: 'Completed', dotColor: '#10b981' },
  { value: 'STOPPED', label: 'Stopped', dotColor: '#71717a' }
];

const SESSION_STATUS_BADGES: Record<SessionStatus, React.ReactNode> = {
  COMPLETED: (
    <span className="inline-flex items-center gap-1 font-semibold text-emerald-400">
      <CheckCircle2 className="h-3.5 w-3.5" />
      <span>Completed</span>
    </span>
  ),
  RUNNING: (
    <span className="inline-flex items-center gap-1 font-semibold text-emerald-400">
      <Play className="h-3 w-3 fill-current" />
      <span>Playing</span>
    </span>
  ),
  PAUSED: (
    <span className="inline-flex items-center gap-1 font-semibold text-amber-400">
      <PauseCircle className="h-3.5 w-3.5" />
      <span>Paused</span>
    </span>
  ),
  STOPPED: (
    <span className="inline-flex items-center gap-1 font-semibold text-zinc-400">
      <XCircle className="h-3.5 w-3.5" />
      <span>Stopped</span>
    </span>
  )
};

const RecentSessionRow: React.FC<RecentSessionRowProps> = React.memo(({ row, onDeleteSession }) => {
  const estEnd =
    row.ended_at ?? row.started_at + row.allocated_seconds * 1000 + row.total_paused_ms;
  const codeClean = row.session_code.replace(/^#/, '');

  return (
    <tr className="transition hover:bg-white/[0.03]">
      <td className="timer-digits whitespace-nowrap py-2 pr-2 font-semibold text-zinc-400 xl:pr-3">{codeClean}</td>
      <td className="max-w-[140px] truncate py-2 pr-2 font-semibold text-white xl:max-w-none xl:pr-3">{row.customer_name}</td>
      <td className="whitespace-nowrap py-2 pr-2 text-zinc-300 xl:pr-3">{row.car_name}</td>
      <td className="whitespace-nowrap py-2 pr-2 text-zinc-300 xl:pr-3">{row.racing_type_name}</td>
      <td className="timer-digits whitespace-nowrap py-2 pr-2 text-zinc-300 xl:pr-3">{row.allocated_minutes} min</td>
      <td className="timer-digits whitespace-nowrap py-2 pr-2 font-bold text-emerald-400 xl:pr-3">
        {row.rate !== undefined ? formatInr(row.rate, false) : '—'}
      </td>
      <td className="whitespace-nowrap py-2 pr-2 xl:pr-3">
        {row.payment_method ? PAYMENT_BADGES[row.payment_method] : <span className="text-zinc-600">—</span>}
      </td>
      <td className="timer-digits whitespace-nowrap py-2 pr-2 text-zinc-300 xl:pr-3">{formatTimeHM(row.started_at)}</td>
      <td className="timer-digits whitespace-nowrap py-2 pr-2 text-zinc-300 xl:pr-3">{formatTimeHM(estEnd)}</td>
      <td className="whitespace-nowrap py-2 pr-2 text-right xl:pr-3">{SESSION_STATUS_BADGES[row.status]}</td>
      <td className="py-2 text-right">
        <button
          type="button"
          onClick={() => onDeleteSession(row)}
          title="Delete session"
          className="inline-flex cursor-pointer items-center justify-center rounded-lg border border-zinc-700/80 bg-zinc-900 p-1.5 text-zinc-400 transition hover:border-red-500/50 hover:text-red-400"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </td>
    </tr>
  );
});

RecentSessionRow.displayName = 'RecentSessionRow';

const RecentSessionMobileCard: React.FC<RecentSessionRowProps> = React.memo(
  ({ row, onDeleteSession }) => {
    const estEnd =
      row.ended_at ?? row.started_at + row.allocated_seconds * 1000 + row.total_paused_ms;
    const codeClean = row.session_code.replace(/^#/, '');

    return (
      <div className="rounded-xl border border-zinc-800/80 bg-[#060911]/90 p-3 text-xs">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="timer-digits font-bold text-zinc-400">{codeClean}</span>
              <span className="truncate font-bold text-white">{row.customer_name}</span>
            </div>
            <div className="mt-0.5 text-[11px] text-zinc-400">
              {row.car_name} · {row.racing_type_name}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {SESSION_STATUS_BADGES[row.status]}
            <button
              type="button"
              onClick={() => onDeleteSession(row)}
              title="Delete session"
              className="inline-flex cursor-pointer items-center justify-center rounded-lg border border-zinc-700/80 bg-zinc-900 p-1.5 text-zinc-400 transition hover:border-red-500/50 hover:text-red-400"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800/70 pt-2 text-[11px]">
          <span className="timer-digits text-zinc-300">
            {row.allocated_minutes} min · {formatTimeHM(row.started_at)} – {formatTimeHM(estEnd)}
          </span>
          <div className="flex items-center gap-2">
            {row.payment_method && PAYMENT_BADGES[row.payment_method]}
            <span className="timer-digits font-bold text-emerald-400">
              {row.rate !== undefined ? formatInr(row.rate, false) : '—'}
            </span>
          </div>
        </div>
      </div>
    );
  }
);

RecentSessionMobileCard.displayName = 'RecentSessionMobileCard';

interface KpiCardProps {
  label: string;
  valueNode: React.ReactNode;
  icon: React.ReactNode;
  cardClassName: string;
  iconClassName: string;
  animationDelayMs: number;
}

const KpiCard: React.FC<KpiCardProps> = ({
  label,
  valueNode,
  icon,
  cardClassName,
  iconClassName,
  animationDelayMs
}) => (
  <div
    className={`animate-card-spawn hud-corner-frame relative overflow-hidden rounded-2xl border px-3 py-2.5 transition-transform duration-200 hover:-translate-y-0.5 lg:px-3.5 lg:py-2.5 xl:px-4 xl:py-3 ${cardClassName}`}
    style={{ animationDelay: `${animationDelayMs}ms` }}
  >
    <div className="checkered-overlay pointer-events-none absolute inset-0 opacity-35" />
    <div className="relative z-10 flex w-full flex-col gap-1 lg:flex-row lg:items-center lg:gap-3">
      <div
        className={`hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl lg:flex xl:h-11 xl:w-11 ${iconClassName}`}
      >
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[11px] font-medium text-zinc-300 xl:text-xs">{label}</div>
        <div className="mt-1 flex items-center justify-between gap-2 lg:mt-0.5 lg:justify-start">
          <div className="flex items-baseline gap-1.5">{valueNode}</div>
          <div
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg sm:h-8 sm:w-8 lg:hidden ${iconClassName}`}
          >
            {icon}
          </div>
        </div>
      </div>
    </div>
  </div>
);

export const DashboardView: React.FC<DashboardViewProps> = React.memo(({
  stats,
  sessions,
  recentSessions,
  cars,
  warningThresholdSeconds,
  onNavigate,
  onPause,
  onResume,
  onStop,
  onExtend,
  onAcknowledge,
  onDeleteSession,
  onReplayAlert,
  onNotify,
  onConfirm
}) => {
  const isDesktop = useIsDesktop();
  const [expandHistory, setExpandHistory] = useState(false);
  const [showAllDesktop, setShowAllDesktop] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [datePreset, setDatePreset] = useState<NonNullable<HistoryFilterInput['datePreset']>>('all');
  const [customDate, setCustomDate] = useState(() => formatLocalDateKey());
  const [statusFilter, setStatusFilter] = useState<'ALL' | SessionStatus>('ALL');

  const handleRequestDeleteSession = useCallback(
    async (row: SessionRecord) => {
      const ok = await onConfirm({
        title: 'Delete Session?',
        message: `Delete session ${row.session_code} for "${row.customer_name}" (${row.car_name})?`,
        confirmLabel: 'Delete Session'
      });
      if (!ok) return;
      await onDeleteSession(row.id);
      onNotify(`Deleted session ${row.session_code}.`, 'info');
    },
    [onConfirm, onDeleteSession, onNotify]
  );

  const carById = useMemo(() => {
    const map = new Map<number, RacingCar>();
    for (const c of cars) map.set(c.id, c);
    return map;
  }, [cars]);

  const fleetCounts = useMemo(() => {
    const busyIds = new Set<number>();
    let extraSlotCount = 0;
    for (const s of sessions) {
      if (s.status === 'RUNNING' || s.status === 'PAUSED') {
        if (s.car_id > 0) busyIds.add(s.car_id);
        else extraSlotCount += 1;
      }
    }
    let ready = 0;
    let total = 0;
    for (const c of cars) {
      if (c.status !== 'RETIRED') total += 1;
      if (c.status === 'AVAILABLE' && !busyIds.has(c.id)) ready += 1;
    }
    return { ready, total, extraSlotCount };
  }, [cars, sessions]);

  const completedUnacked = useMemo(
    () => sessions.filter((s) => s.status === 'COMPLETED'),
    [sessions]
  );

  const filteredRecentSessions = useMemo(
    () =>
      filterSessionHistory(recentSessions, {
        search: deferredSearchQuery,
        datePreset,
        customDate,
        status: statusFilter
      }),
    [recentSessions, deferredSearchQuery, datePreset, customDate, statusFilter]
  );

  const visibleMobileHistory = expandHistory
    ? filteredRecentSessions
    : filteredRecentSessions.slice(0, 5);

  const visibleDesktopHistory =
    showAllDesktop || filteredRecentSessions.length <= DESKTOP_INITIAL_LIMIT
      ? filteredRecentSessions
      : filteredRecentSessions.slice(0, DESKTOP_INITIAL_LIMIT);

  return (
    <div className="flex flex-col gap-2.5 sm:gap-3 md:h-full md:min-h-0">
      {/* Row 1: 4 Neon KPI Cards */}
      <div className="grid shrink-0 grid-cols-2 gap-2.5 sm:gap-3 md:grid-cols-4">
        <KpiCard
          label="Today's Sessions"
          animationDelayMs={0}
          cardClassName="border-sky-500/45 bg-gradient-to-br from-[#0D254D]/85 via-[#091224]/95 to-[#070B14] shadow-[0_10px_28px_-12px_rgba(14,165,233,0.45)]"
          iconClassName="bg-sky-500/15 text-sky-400"
          icon={<Users className="h-4 w-4 lg:h-5 lg:w-5 xl:h-6 xl:w-6" />}
          valueNode={
            <span className="timer-digits text-2xl font-extrabold leading-none text-white xl:text-3xl">
              {stats.totalSessionsToday}
            </span>
          }
        />

        <KpiCard
          label="Currently Playing"
          animationDelayMs={60}
          cardClassName="border-orange-500/50 bg-gradient-to-br from-[#3B1B09]/80 via-[#18100C]/95 to-[#090B14] shadow-[0_10px_28px_-12px_rgba(249,115,22,0.45)]"
          iconClassName="bg-orange-500/15 text-orange-400"
          icon={<Gamepad2 className="h-4 w-4 lg:h-5 lg:w-5 xl:h-6 xl:w-6" />}
          valueNode={
            <div className="flex items-center gap-2">
              <span className="timer-digits text-2xl font-extrabold leading-none text-white xl:text-3xl">
                {String(stats.currentlyPlaying).padStart(2, '0')}
              </span>
              <span
                className={`h-2 w-2 rounded-full sm:h-2.5 sm:w-2.5 ${
                  stats.currentlyPlaying > 0
                    ? 'bg-orange-400 shadow-[0_0_10px_#fb923c] animate-pulse'
                    : 'bg-zinc-600'
                }`}
              />
            </div>
          }
        />

        <KpiCard
          label="Completed"
          animationDelayMs={120}
          cardClassName="border-emerald-500/45 bg-gradient-to-br from-[#093222]/80 via-[#091813]/95 to-[#070B14] shadow-[0_10px_28px_-12px_rgba(16,185,129,0.45)]"
          iconClassName="bg-emerald-500/15 text-emerald-400"
          icon={<CheckCircle2 className="h-4 w-4 lg:h-5 lg:w-5 xl:h-6 xl:w-6" />}
          valueNode={
            <span className="timer-digits text-2xl font-extrabold leading-none text-white xl:text-3xl">
              {stats.completedSessionsToday}
            </span>
          }
        />

        <KpiCard
          label="Playing Minutes"
          animationDelayMs={180}
          cardClassName="border-purple-500/45 bg-gradient-to-br from-[#2B1248]/80 via-[#140D24]/95 to-[#070B14] shadow-[0_10px_28px_-12px_rgba(168,85,247,0.45)]"
          iconClassName="bg-purple-500/15 text-purple-400"
          icon={<Clock className="h-4 w-4 lg:h-5 lg:w-5 xl:h-6 xl:w-6" />}
          valueNode={
            <div className="flex items-baseline gap-1">
              <span className="timer-digits text-2xl font-extrabold leading-none text-white xl:text-3xl">
                {stats.totalPlayingMinutesToday}
              </span>
              <span className="text-xs font-bold text-zinc-200 xl:text-base">min</span>
            </div>
          }
        />
      </div>

      {/* Row 2: Active Sessions Full-Width Panel */}
      <section
        className={`flex flex-col rounded-2xl border border-amber-500/35 bg-[#090D16]/90 p-2.5 shadow-2xl sm:p-3 md:shrink-0 ${
          sessions.length > 4 ? 'md:max-h-[58%]' : sessions.length > 0 ? 'md:max-h-[52%]' : ''
        }`}
      >
          <div className="mb-2 flex shrink-0 items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400">
                <Flag className="h-4 w-4" />
              </div>
              <h2 className="text-sm font-bold tracking-wide text-white">Active Sessions</h2>
              {sessions.length > 0 && (
                <span className="timer-digits rounded-full border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[11px] font-bold text-zinc-300">
                  {sessions.length}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {fleetCounts.extraSlotCount > 0 && (
                <span className="timer-digits inline-flex items-center gap-1 rounded-full border border-cyan-500/35 bg-cyan-500/10 px-2.5 py-0.5 text-[11px] font-bold text-cyan-300">
                  +{fleetCounts.extraSlotCount} Track Slot{fleetCounts.extraSlotCount === 1 ? '' : 's'}
                </span>
              )}
              {fleetCounts.total > 0 && (
                <span
                  className={`timer-digits inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                    fleetCounts.ready > 0
                      ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                      : 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                  }`}
                >
                  <Car className="h-3 w-3" />
                  <span>
                    {fleetCounts.ready}/{fleetCounts.total} Cars Ready
                  </span>
                </span>
              )}
            </div>
          </div>

          {completedUnacked.length > 0 && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-500/60 bg-gradient-to-r from-red-950/80 via-[#1E1016] to-[#111521] px-3.5 py-2.5">
              <div className="flex items-center gap-2.5 text-xs">
                <BellRing className="h-4 w-4 shrink-0 text-red-400 animate-pulse" />
                <div>
                  <span className="font-bold text-red-200">
                    {completedUnacked.length === 1
                      ? `${completedUnacked[0].customer_name} (${completedUnacked[0].car_name})`
                      : `${completedUnacked.length} sessions`}
                  </span>{' '}
                  <span className="text-red-300/90">playing time completed!</span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onReplayAlert}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-red-400/35 bg-red-500/15 px-2.5 py-1.5 text-[11px] font-bold text-red-200 hover:bg-red-500/25 sm:py-1"
                >
                  <Volume2 className="h-3 w-3" />
                  <span>Replay</span>
                </button>
                {completedUnacked.length === 1 && (
                  <button
                    type="button"
                    onClick={() => onAcknowledge(completedUnacked[0].id)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-red-500 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-red-400 sm:py-1"
                  >
                    <CheckCircle2 className="h-3 w-3" />
                    <span>Acknowledge</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {sessions.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-zinc-700/80 bg-[#070A12]/70 px-4 py-4 text-center sm:px-6 sm:py-5">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-orange-500/15 text-orange-400">
                <Gamepad2 className="h-5 w-5" />
              </div>
              <h3 className="mt-2 text-sm font-bold text-white sm:text-base">No Active Racing Sessions</h3>
              <p className="mt-0.5 max-w-md text-xs text-zinc-400">
                Track is clear and ready. Add a booking in Sessions and press Start to launch a live timer.
              </p>
              <div className="mt-3 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onNavigate('new-session')}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-gradient-to-r from-[#FF7A18] to-[#EA580C] px-4 py-1.5 text-xs font-bold text-white shadow-lg shadow-orange-600/30 transition hover:brightness-110"
                >
                  <PlusCircle className="h-4 w-4" />
                  <span>Go to Sessions</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="md:min-h-0 md:flex-1 md:overflow-y-auto md:pr-1">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {sessions.map((session, idx) => (
                  <SessionCard
                    key={session.id}
                    session={session}
                    car={carById.get(session.car_id)}
                    index={idx}
                    warningThresholdSeconds={warningThresholdSeconds}
                    onPause={onPause}
                    onResume={onResume}
                    onStop={onStop}
                    onExtend={onExtend}
                    onAcknowledge={onAcknowledge}
                    onReplayAlert={onReplayAlert}
                  />
                ))}
              </div>
            </div>
          )}
        </section>

      {/* Row 3: Recent Sessions Roll-Down Panel */}
      <section className="flex flex-col rounded-2xl border border-zinc-700/60 bg-[#090D16]/90 p-3 shadow-2xl sm:p-3.5 md:min-h-[170px] md:flex-1">
          <div className="mb-2.5 flex shrink-0 flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
              <Trophy className="h-4 w-4 shrink-0 text-amber-400" />
              <h2 className="truncate text-sm font-bold tracking-wide text-white">Recent Sessions</h2>
              <span className="timer-digits shrink-0 rounded-full border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[10px] font-bold text-zinc-300 sm:text-[11px]">
                {filteredRecentSessions.length === recentSessions.length
                  ? `${recentSessions.length} Total`
                  : `${filteredRecentSessions.length} of ${recentSessions.length}`}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const res = hubStore.exportDailyReportExcel({
                    preset: datePreset,
                    customDate
                  });
                  onNotify(`Downloaded ${res.filename} (${res.count} records)`, 'success');
                }}
                title="Download sessions for selected date filter as Excel (.xlsx)"
                className="btn-gamified inline-flex cursor-pointer items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1.5 text-xs font-bold text-sky-300 hover:bg-sky-500/25"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="sm:hidden">Excel</span>
                <span className="hidden sm:inline">Download Excel</span>
              </button>
              {filteredRecentSessions.length > 5 && (
                <button
                  type="button"
                  onClick={() => setExpandHistory((v) => !v)}
                  className="hidden cursor-pointer items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900/90 px-2.5 py-1 text-xs font-semibold text-zinc-200 transition hover:border-orange-500/50 hover:text-orange-300 md:inline-flex"
                >
                  <span>{expandHistory ? 'Roll Up' : 'Roll Down'}</span>
                  {expandHistory ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </button>
              )}
            </div>
          </div>

          {/* Search & Date/Status Filters */}
          <div className="mb-3 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
            <div className="relative col-span-2 sm:w-auto sm:min-w-[200px] sm:flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search customer, car, track, or #code..."
                className="w-full rounded-lg border border-zinc-700/80 bg-[#060911] py-2 pr-8 pl-8 text-sm text-white placeholder-zinc-500 outline-none focus:border-orange-500 sm:py-1.5 sm:text-xs"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  title="Clear search"
                  className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer p-1 text-zinc-400 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="col-span-1 sm:w-36">
              <ThemedSelect
                value={datePreset}
                options={DATE_FILTER_OPTIONS}
                onChange={(val) =>
                  setDatePreset(val as NonNullable<HistoryFilterInput['datePreset']>)
                }
                size="xs"
                ariaLabel="Filter by date"
              />
            </div>

            <div className="col-span-1 sm:w-36">
              <ThemedSelect
                value={statusFilter}
                options={STATUS_FILTER_OPTIONS}
                onChange={(val) => setStatusFilter(val as 'ALL' | SessionStatus)}
                size="xs"
                ariaLabel="Filter by status"
              />
            </div>

            {datePreset === 'custom' && (
              <input
                type="date"
                value={customDate}
                onChange={(e) => setCustomDate(e.target.value)}
                className="timer-digits col-span-2 cursor-pointer rounded-lg border border-zinc-700/80 bg-[#060911] px-2.5 py-2 text-xs font-semibold text-zinc-200 outline-none focus:border-orange-500 sm:py-1.5"
              />
            )}
          </div>

          {isDesktop ? (
            /* Desktop & Tablet Table */
            <div
              className={`overflow-x-auto overflow-y-auto pr-1 transition-all duration-300 md:min-h-0 md:flex-1 ${
                expandHistory ? 'md:max-h-[600px]' : ''
              }`}
            >
              <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 z-10 bg-[#090D16]">
                  <tr className="border-b border-zinc-800/90 text-[11px] font-semibold text-zinc-400">
                    <th className="py-2 pr-2 xl:pr-3">#</th>
                    <th className="py-2 pr-2 xl:pr-3">Customer Name</th>
                    <th className="py-2 pr-2 xl:pr-3">Car</th>
                    <th className="py-2 pr-2 xl:pr-3">Type</th>
                    <th className="py-2 pr-2 xl:pr-3">Duration</th>
                    <th className="py-2 pr-2 xl:pr-3">Rate</th>
                    <th className="py-2 pr-2 xl:pr-3">Pay</th>
                    <th className="py-2 pr-2 xl:pr-3">Start Time</th>
                    <th className="py-2 pr-2 xl:pr-3">End Time</th>
                    <th className="py-2 pr-2 text-right xl:pr-3">Status</th>
                    <th className="py-2 text-right">Delete</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60">
                  {filteredRecentSessions.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="py-8 text-center text-xs text-zinc-500">
                        {recentSessions.length === 0
                          ? 'No sessions recorded yet. Start a session to populate recent race logs.'
                          : 'No sessions match the current search or filter.'}
                      </td>
                    </tr>
                  ) : (
                    visibleDesktopHistory.map((row) => (
                      <RecentSessionRow
                        key={row.id}
                        row={row}
                        onDeleteSession={handleRequestDeleteSession}
                      />
                    ))
                  )}
                </tbody>
              </table>
              {!showAllDesktop && filteredRecentSessions.length > DESKTOP_INITIAL_LIMIT && (
                <div className="mt-2 flex justify-center">
                  <button
                    type="button"
                    onClick={() => setShowAllDesktop(true)}
                    className="cursor-pointer rounded-lg border border-zinc-700/80 bg-zinc-900/90 px-3 py-1.5 text-xs font-semibold text-zinc-200 transition hover:border-orange-500/50 hover:text-orange-300"
                  >
                    Show All ({filteredRecentSessions.length} sessions)
                  </button>
                </div>
              )}
            </div>
          ) : (
            /* Mobile One-by-One Card List */
            <div className="space-y-2">
              {filteredRecentSessions.length === 0 ? (
                <div className="py-6 text-center text-xs text-zinc-500">
                  {recentSessions.length === 0
                    ? 'No sessions recorded yet. Start a session to populate recent race logs.'
                    : 'No sessions match the current search or filter.'}
                </div>
              ) : (
                <>
                  <div className="space-y-2">
                    {visibleMobileHistory.map((row) => (
                      <RecentSessionMobileCard
                        key={row.id}
                        row={row}
                        onDeleteSession={handleRequestDeleteSession}
                      />
                    ))}
                  </div>
                  {filteredRecentSessions.length > 5 && (
                    <button
                      type="button"
                      onClick={() => setExpandHistory((v) => !v)}
                      className="mt-2.5 flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-zinc-700/80 bg-zinc-900/80 py-2 text-xs font-semibold text-zinc-200 transition hover:border-orange-500/50 hover:text-orange-300"
                    >
                      <span>
                        {expandHistory
                          ? 'Show Less'
                          : `Show All (${filteredRecentSessions.length})`}
                      </span>
                      {expandHistory ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                    </button>
                  )}
                </>
              )}
            </div>
          )}
        </section>
    </div>
  );
});

DashboardView.displayName = 'DashboardView';
