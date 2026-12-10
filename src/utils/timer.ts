import type { DateFilterPreset, SessionRecord } from '../types';

export interface ComputedTimer {
  remainingMs: number;
  remainingSeconds: number;
  elapsedMs: number;
  formatted: string;
  progressPercent: number;
  isWarning: boolean;
  isExpired: boolean;
}

const timeShortFormatter = new Intl.DateTimeFormat(undefined, {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit'
});

const timeHMFormatter = new Intl.DateTimeFormat(undefined, {
  hour: '2-digit',
  minute: '2-digit'
});

const dateShortFormatter = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric'
});

const inrFormatter = new Intl.NumberFormat('en-IN', {
  maximumFractionDigits: 2
});

const inrRoundedFormatter = new Intl.NumberFormat('en-IN');

export function formatInr(amount: number, round = true): string {
  const value = round ? Math.round(amount) : amount;
  return `₹${(round ? inrRoundedFormatter : inrFormatter).format(value)}`;
}

export function isValidNumericInput(val: string, allowDecimal: boolean): boolean {
  return allowDecimal ? /^\d*\.?\d*$/.test(val) : /^\d*$/.test(val);
}

export function formatLocalDateKey(ms = Date.now()): string {
  const d = new Date(ms);
  const m = d.getMonth() + 1;
  const day = d.getDate();
  return `${d.getFullYear()}-${m < 10 ? '0' : ''}${m}-${day < 10 ? '0' : ''}${day}`;
}

export function getDateRangeBounds(
  preset: DateFilterPreset | undefined,
  customDate?: string
): { startMs: number; endMs: number } {
  if (!preset || preset === 'all') {
    return { startMs: 0, endMs: Infinity };
  }
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const dayMs = 24 * 60 * 60 * 1000;

  if (preset === 'today') {
    return { startMs: startOfToday, endMs: startOfToday + dayMs };
  }
  if (preset === 'yesterday') {
    return { startMs: startOfToday - dayMs, endMs: startOfToday };
  }
  if (preset === 'last7days') {
    return { startMs: startOfToday - 6 * dayMs, endMs: startOfToday + dayMs };
  }
  if (preset === 'custom' && customDate && /^\d{4}-\d{2}-\d{2}$/.test(customDate)) {
    const [y, m, d] = customDate.split('-').map(Number);
    const startMs = new Date(y, m - 1, d).getTime();
    return { startMs, endMs: startMs + dayMs };
  }
  return { startMs: 0, endMs: Infinity };
}

export function formatMMSS(totalSeconds: number): string {
  const safeSeconds = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safeSeconds / 60);
  const secs = safeSeconds % 60;
  return `${mins < 10 ? '0' : ''}${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

export function computeSessionTimer(
  session: SessionRecord,
  nowMs: number,
  warningThresholdSeconds = 60
): ComputedTimer {
  const allocatedMs = Math.max(1000, session.allocated_seconds * 1000);

  if (session.status === 'COMPLETED') {
    return {
      remainingMs: 0,
      remainingSeconds: 0,
      elapsedMs: allocatedMs,
      formatted: '00:00',
      progressPercent: 100,
      isWarning: false,
      isExpired: true
    };
  }

  if (session.status === 'STOPPED') {
    const endRef = session.ended_at ?? nowMs;
    const elapsedMs = Math.max(0, Math.min(allocatedMs, endRef - session.started_at - session.total_paused_ms));
    const remainingMs = Math.max(0, allocatedMs - elapsedMs);
    const remainingSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
    return {
      remainingMs,
      remainingSeconds,
      elapsedMs,
      formatted: formatMMSS(remainingSeconds),
      progressPercent: Math.min(100, Math.max(0, (elapsedMs / allocatedMs) * 100)),
      isWarning: false,
      isExpired: false
    };
  }

  const referenceMs = session.status === 'PAUSED' ? (session.paused_at ?? nowMs) : nowMs;
  const elapsedMs = Math.max(0, referenceMs - session.started_at - session.total_paused_ms);
  const remainingMs = Math.max(0, allocatedMs - elapsedMs);
  const remainingSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const progressPercent = Math.min(100, Math.max(0, (elapsedMs / allocatedMs) * 100));

  return {
    remainingMs,
    remainingSeconds,
    elapsedMs,
    formatted: formatMMSS(remainingSeconds),
    progressPercent,
    isWarning: remainingSeconds > 0 && remainingSeconds <= warningThresholdSeconds,
    isExpired: remainingMs <= 0
  };
}

export function formatTimeShort(epochMs: number | null): string {
  if (!epochMs) return '—';
  return timeShortFormatter.format(epochMs);
}

export function formatTimeHM(epochMs: number | null): string {
  if (!epochMs) return '—';
  return timeHMFormatter.format(epochMs);
}

export function formatDateTime(epochMs: number | null): string {
  if (!epochMs) return '—';
  return `${dateShortFormatter.format(epochMs)} · ${timeShortFormatter.format(epochMs)}`;
}
