import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  Check,
  Clock,
  CreditCard,
  Download,
  Edit3,
  FileText,
  Lock,
  Plus,
  Receipt,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Trash2,
  Wallet,
  X
} from 'lucide-react';
import { hubStore, subscribeStoreChanges } from '../services/hubStore';
import type { CafePaymentMethod, ExpenseRecord } from '../types';
import { useIsDesktop } from '../utils/clock';
import {
  ALL_ADMIN_EXPENSE_CATEGORIES,
  CATEGORY_COLORS,
  PAYMENT_OPTIONS,
  type Meridiem,
  expenseFullDateFormatter,
  expenseWeekdayDateFormatter,
  get12HourTimeParts,
  getDateKeyDaysAgo,
  parseLocalDateTimeMs,
  to24HourTimeString
} from '../utils/expenses';
import {
  formatDateTime,
  formatInr,
  formatLocalDateKey,
  formatTimeShort,
  isValidNumericInput
} from '../utils/timer';
import type { ConfirmDialogOptions } from './ui/ConfirmModal';
import { ThemedSelect, type SelectOption } from './ui/ThemedSelect';
import type { ToastTone } from './ui/ToastContainer';

interface AdminExpensesViewProps {
  isActive?: boolean;
  onBackToExpenses: () => void;
  onLockAndExit: () => void;
  onNotify: (message: string, tone?: ToastTone) => void;
  onConfirm: (options: ConfirmDialogOptions) => Promise<boolean>;
}

const CUSTOM_CATEGORY_VALUE = '__CUSTOM__';

const ADMIN_CATEGORY_OPTIONS: readonly SelectOption[] = [
  ...ALL_ADMIN_EXPENSE_CATEGORIES.map((cat) => ({
    value: cat,
    label: cat,
    dotColor: CATEGORY_COLORS[cat] ?? '#94A3B8'
  })),
  {
    value: CUSTOM_CATEGORY_VALUE,
    label: '+ Custom / Other Category...',
    dotColor: '#FF7A18'
  }
];

const PAYMENT_BADGES: Record<CafePaymentMethod, React.ReactNode> = {
  UPI: (
    <span className="inline-flex items-center gap-1 rounded-full border border-cyan-500/40 bg-cyan-500/15 px-2 py-0.5 text-[10px] font-bold text-cyan-300">
      <Smartphone className="h-3 w-3" />
      <span>UPI</span>
    </span>
  ),
  CARD: (
    <span className="inline-flex items-center gap-1 rounded-full border border-purple-500/40 bg-purple-500/15 px-2 py-0.5 text-[10px] font-bold text-purple-300">
      <CreditCard className="h-3 w-3" />
      <span>Card</span>
    </span>
  ),
  CASH: (
    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
      <Wallet className="h-3 w-3" />
      <span>Cash</span>
    </span>
  )
};

export const AdminExpensesView: React.FC<AdminExpensesViewProps> = React.memo(({
  isActive = true,
  onBackToExpenses,
  onLockAndExit,
  onNotify,
  onConfirm
}) => {
  const isDesktop = useIsDesktop();
  const formRef = useRef<HTMLFormElement>(null);

  // Persisted admin-only expenses (isolated from Total Expenses)
  const [adminExpenses, setAdminExpenses] = useState<ExpenseRecord[]>([]);
  const [recentlySavedId, setRecentlySavedId] = useState<number | null>(null);
  const recentTimerRef = useRef<number | null>(null);

  // Form state (supports both Add and Edit of current-session entries)
  const [editingRecord, setEditingRecord] = useState<ExpenseRecord | null>(null);
  const [categorySelect, setCategorySelect] = useState<string>(ALL_ADMIN_EXPENSE_CATEGORIES[0]);
  const [customCategory, setCustomCategory] = useState('');
  const [title, setTitle] = useState('');
  const [paidTo, setPaidTo] = useState('');
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<CafePaymentMethod>('CASH');
  const [expenseDate, setExpenseDate] = useState<string>(() => getDateKeyDaysAgo(1));
  const [timeHour12, setTimeHour12] = useState<string>(() => get12HourTimeParts().hour12);
  const [timeMinute, setTimeMinute] = useState<string>(() => get12HourTimeParts().minute);
  const [timeSecond, setTimeSecond] = useState<string>(() => get12HourTimeParts().second);
  const [timeMeridiem, setTimeMeridiem] = useState<Meridiem>(() => get12HourTimeParts().meridiem);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (recentTimerRef.current !== null) window.clearTimeout(recentTimerRef.current);
    };
  }, []);

  const loadData = useCallback(async () => {
    const list = await hubStore.getAdminExpenses();
    setAdminExpenses(list);
  }, []);

  useEffect(() => {
    if (!isActive) {
      setEditingRecord(null);
      return;
    }
    void loadData();
    return subscribeStoreChanges(() => {
      void loadData();
    });
  }, [isActive, loadData]);

  const resolvedCategory =
    categorySelect === CUSTOM_CATEGORY_VALUE ? customCategory.trim() : categorySelect.trim();

  const expenseTime24 = useMemo(
    () => to24HourTimeString(timeHour12, timeMinute, timeSecond, timeMeridiem),
    [timeHour12, timeMinute, timeSecond, timeMeridiem]
  );

  const parsedTimestampMs = useMemo(
    () => (expenseTime24 ? parseLocalDateTimeMs(expenseDate, expenseTime24) : null),
    [expenseDate, expenseTime24]
  );

  const parsedPreviewAmount = useMemo(() => {
    const val = Number.parseFloat(amount || '0');
    if (!Number.isFinite(val) || val <= 0) return 0;
    return Math.round(val * 100) / 100;
  }, [amount]);

  const timestampMeta = useMemo(() => {
    if (parsedTimestampMs === null) {
      return { valid: false as const };
    }
    const isFuture = parsedTimestampMs > Date.now() + 60_000;
    return {
      valid: true as const,
      dateText: expenseWeekdayDateFormatter.format(parsedTimestampMs),
      timeText: formatTimeShort(parsedTimestampMs),
      isFuture
    };
  }, [parsedTimestampMs]);

  const adminTotal = useMemo(
    () => adminExpenses.reduce((sum, ex) => sum + ex.amount, 0),
    [adminExpenses]
  );

  const resetForm = useCallback((keepDateAndTime = false) => {
    setEditingRecord(null);
    setCategorySelect(ALL_ADMIN_EXPENSE_CATEGORIES[0]);
    setCustomCategory('');
    setTitle('');
    setPaidTo('');
    setAmount('');
    setPaymentMethod('CASH');
    setNotes('');
    setFormError(null);
    if (!keepDateAndTime) {
      const nowParts = get12HourTimeParts();
      setExpenseDate(getDateKeyDaysAgo(1));
      setTimeHour12(nowParts.hour12);
      setTimeMinute(nowParts.minute);
      setTimeSecond(nowParts.second);
      setTimeMeridiem(nowParts.meridiem);
    }
  }, []);

  const markRecentlySaved = useCallback((id: number) => {
    setRecentlySavedId(id);
    if (recentTimerRef.current !== null) window.clearTimeout(recentTimerRef.current);
    recentTimerRef.current = window.setTimeout(() => {
      setRecentlySavedId((prev) => (prev === id ? null : prev));
    }, 2400);
  }, []);

  const handleBeginEdit = useCallback((row: ExpenseRecord) => {
    setFormError(null);
    setEditingRecord(row);
    const isKnown = ALL_ADMIN_EXPENSE_CATEGORIES.includes(row.category);
    if (isKnown) {
      setCategorySelect(row.category);
      setCustomCategory('');
    } else {
      setCategorySelect(CUSTOM_CATEGORY_VALUE);
      setCustomCategory(row.category);
    }
    setTitle(row.title);
    setPaidTo(row.paid_to === 'General' ? '' : row.paid_to);
    setAmount(String(row.amount));
    setPaymentMethod(row.payment_method);
    const parts = get12HourTimeParts(row.recorded_at);
    setExpenseDate(formatLocalDateKey(row.recorded_at));
    setTimeHour12(parts.hour12);
    setTimeMinute(parts.minute);
    setTimeSecond(parts.second);
    setTimeMeridiem(parts.meridiem);
    setNotes(row.notes ?? '');
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  const handleDelete = useCallback(
    async (row: ExpenseRecord) => {
      const ok = await onConfirm({
        title: 'Delete Expense?',
        message: `Delete ${row.expense_code} (${row.title} · ${formatInr(row.amount)} · ${expenseFullDateFormatter.format(row.recorded_at)})?`,
        confirmLabel: 'Delete Expense'
      });
      if (!ok) return;
      await hubStore.deleteAdminExpense(row.id);
      await loadData();
      if (editingRecord?.id === row.id) {
        resetForm(true);
      }
      onNotify(`Moved ${row.expense_code} to Recycle Bin.`, 'info');
    },
    [editingRecord?.id, loadData, onConfirm, onNotify, resetForm]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!resolvedCategory) {
      setFormError(
        categorySelect === CUSTOM_CATEGORY_VALUE
          ? 'Please enter a custom category name.'
          : 'Please select an expense category.'
      );
      return;
    }
    if (!title.trim()) {
      setFormError('Please enter an expense description / title.');
      return;
    }
    const parsedAmount = Number.parseFloat(amount || '');
    if (!amount.trim() || !Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setFormError('Please enter a valid expense amount greater than 0.');
      return;
    }
    if (parsedTimestampMs === null) {
      setFormError('Please enter a valid date and time.');
      return;
    }

    if (timestampMeta.valid && timestampMeta.isFuture) {
      const proceedFuture = await onConfirm({
        title: 'Future Date & Time Selected',
        message: `You selected a future date/time (${timestampMeta.dateText} · ${timestampMeta.timeText}). Save this expense anyway?`,
        confirmLabel: 'Save Anyway',
        tone: 'warning'
      });
      if (!proceedFuture) return;
    }

    setSubmitting(true);
    try {
      if (editingRecord) {
        const updated = await hubStore.updateAdminExpense({
          id: editingRecord.id,
          title: title.trim(),
          category: resolvedCategory,
          paid_to: paidTo.trim() || 'General',
          amount: parsedAmount,
          payment_method: paymentMethod,
          notes: notes.trim() || undefined,
          recorded_at: parsedTimestampMs
        });
        await loadData();
        resetForm(true);
        markRecentlySaved(updated.id);
        onNotify(
          `Updated ${updated.expense_code} (${expenseFullDateFormatter.format(updated.recorded_at)} · ${formatTimeShort(updated.recorded_at)}).`,
          'success'
        );
      } else {
        const created = await hubStore.addAdminExpense({
          title: title.trim(),
          category: resolvedCategory,
          paid_to: paidTo.trim() || 'General',
          amount: parsedAmount,
          payment_method: paymentMethod,
          notes: notes.trim() || undefined,
          recorded_at: parsedTimestampMs
        });
        await loadData();
        resetForm(true);
        markRecentlySaved(created.id);
        onNotify(
          `Admin expense ${created.expense_code} saved (${expenseFullDateFormatter.format(created.recorded_at)} at ${formatTimeShort(created.recorded_at)}).`,
          'success'
        );
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save expense.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleExportExcel = () => {
    const res = hubStore.exportAdminExpensesExcel();
    onNotify(
      `Exported ${res.filename} · Admin Expenses ${formatInr(res.totalExpenses)}`,
      'success'
    );
  };

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-3 sm:gap-4">
      {/* Top Admin Protected Banner (Compact) */}
      <div className="hud-corner-frame relative overflow-hidden rounded-xl border border-amber-500/40 bg-gradient-to-r from-[#231407]/95 via-[#13111C]/95 to-[#090D16]/95 px-3.5 py-2 shadow-md sm:px-4">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-amber-400 via-[#FF7A18] to-emerald-400" />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-amber-400/45 bg-amber-500/15 text-amber-300">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <h2 className="truncate text-xs font-black tracking-wide text-white uppercase sm:text-sm">
                Admin Expenses
              </h2>
              <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-black tracking-wider text-emerald-300 uppercase">
                Unlocked
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleExportExcel}
              title="Download Expenses & Net Profit Excel (.xlsx)"
              className="btn-gamified inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-gradient-to-r from-[#0EA5E9] to-[#2563EB] px-2.5 py-1.5 text-[11px] font-extrabold text-white shadow shadow-sky-600/30 hover:brightness-110"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export Excel</span>
            </button>

            <button
              type="button"
              onClick={onBackToExpenses}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-700 bg-[#0A0E18] px-2.5 py-1.5 text-[11px] font-bold text-zinc-200 transition hover:border-orange-500/60 hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5 text-orange-400" />
              <span>Back</span>
            </button>

            <button
              type="button"
              onClick={onLockAndExit}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-amber-500/45 bg-amber-500/15 px-2.5 py-1.5 text-[11px] font-extrabold text-amber-200 transition hover:bg-amber-500/25 hover:text-white"
            >
              <Lock className="h-3.5 w-3.5 text-amber-400" />
              <span>Lock &amp; Exit</span>
            </button>
          </div>
        </div>
      </div>

      {/* Small Total Expense Card */}
      <div className="hud-corner-frame relative w-full overflow-hidden rounded-xl border border-rose-500/45 bg-gradient-to-br from-[#260D14]/92 via-[#131420]/92 to-[#090D16]/95 px-3.5 py-2 shadow-md sm:w-fit sm:min-w-[240px]">
        <div className="checkered-overlay pointer-events-none absolute inset-0 opacity-25" />
        <div className="relative z-10 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-[10px] font-semibold tracking-wide text-rose-200/85 uppercase">
              Total Admin Expenses
            </div>
            <div className="mt-0.5 flex items-baseline gap-2">
              <span className="timer-digits text-lg font-black text-rose-300">
                {formatInr(adminTotal)}
              </span>
              <span className="timer-digits text-[10px] font-semibold text-zinc-400">
                ({adminExpenses.length} entr{adminExpenses.length === 1 ? 'y' : 'ies'})
              </span>
            </div>
          </div>
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-rose-500/20 text-rose-400">
            <Receipt className="h-4 w-4" />
          </div>
        </div>
      </div>

      {/* Admin Add / Edit Expense Form */}
      <form
        ref={formRef}
        onSubmit={(e) => void handleSubmit(e)}
        className={`hud-corner-frame relative overflow-hidden rounded-xl border bg-[#090D16]/95 p-3 shadow-lg sm:p-3.5 ${
          editingRecord
            ? 'border-amber-400/70 shadow-[0_0_24px_-12px_rgba(251,191,36,0.45)]'
            : 'border-orange-500/45 shadow-[0_0_24px_-12px_rgba(255,122,24,0.3)]'
        }`}
      >
        <div
          className={`pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r ${
            editingRecord
              ? 'from-amber-400 via-yellow-400 to-orange-500'
              : 'from-[#FF7A18] via-rose-500 to-purple-500'
          }`}
        />

        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex h-6 w-6 items-center justify-center rounded-md ${
                editingRecord ? 'bg-amber-500/20 text-amber-300' : 'bg-orange-500/20 text-orange-300'
              }`}
            >
              {editingRecord ? <Edit3 className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
            </span>
            <h3 className="text-xs font-black tracking-wider text-white uppercase">
              {editingRecord ? `Edit ${editingRecord.expense_code}` : 'Add Expense'}
            </h3>
          </div>

          {editingRecord ? (
            <button
              type="button"
              onClick={() => resetForm(false)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] font-bold text-zinc-300 hover:border-zinc-500 hover:text-white"
            >
              <X className="h-3 w-3" />
              <span>Cancel Edit</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => resetForm(false)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-zinc-800 bg-[#060912] px-2 py-1 text-[11px] font-bold text-zinc-400 hover:border-zinc-600 hover:text-white"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reset</span>
            </button>
          )}
        </div>

        {formError && (
          <div className="mb-3 flex items-center gap-2 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-300">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{formError}</span>
          </div>
        )}

        {/* Row 1: Core Expense Details */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-12">
          <div className={categorySelect === CUSTOM_CATEGORY_VALUE ? 'lg:col-span-2' : 'lg:col-span-3'}>
            <label className="mb-1 block text-[10px] font-bold tracking-wider text-orange-300 uppercase">
              Category *
            </label>
            <ThemedSelect
              value={categorySelect}
              options={ADMIN_CATEGORY_OPTIONS}
              placeholder="Select category"
              onChange={setCategorySelect}
              size="sm"
              className="h-[38px]"
              accent="orange"
            />
          </div>

          {categorySelect === CUSTOM_CATEGORY_VALUE && (
            <div className="lg:col-span-2">
              <label className="mb-1 block text-[10px] font-bold tracking-wider text-amber-300 uppercase">
                Custom Name *
              </label>
              <input
                type="text"
                value={customCategory}
                onChange={(e) => setCustomCategory(e.target.value)}
                placeholder="Enter custom category"
                className="h-[38px] w-full rounded-xl border border-amber-500/50 bg-[#060912] px-3 text-xs font-semibold text-white placeholder-zinc-500 outline-none focus:border-amber-400"
              />
            </div>
          )}

          <div
            className={
              categorySelect === CUSTOM_CATEGORY_VALUE ? 'lg:col-span-3' : 'lg:col-span-4'
            }
          >
            <label className="mb-1 block text-[10px] font-bold tracking-wider text-zinc-300 uppercase">
              Expense Description / Title *
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Enter expense description"
              className="h-[38px] w-full rounded-xl border border-zinc-700/90 bg-[#060912] px-3 text-xs font-semibold text-white placeholder-zinc-500 outline-none transition hover:border-orange-500/60 focus:border-orange-500"
            />
          </div>

          <div className="lg:col-span-3">
            <label className="mb-1 block text-[10px] font-bold tracking-wider text-zinc-300 uppercase">
              Paid To / Vendor
            </label>
            <input
              type="text"
              value={paidTo}
              onChange={(e) => setPaidTo(e.target.value)}
              placeholder="General / Vendor Name"
              className="h-[38px] w-full rounded-xl border border-zinc-700/90 bg-[#060912] px-3 text-xs font-semibold text-white placeholder-zinc-500 outline-none transition hover:border-orange-500/60 focus:border-orange-500"
            />
          </div>

          <div className="lg:col-span-2">
            <label className="mb-1 block text-[10px] font-bold tracking-wider text-zinc-300 uppercase">
              Amount (₹) *
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={amount}
              onChange={(e) => {
                if (isValidNumericInput(e.target.value, true)) setAmount(e.target.value);
              }}
              placeholder="0"
              className="timer-digits h-[38px] w-full rounded-xl border border-zinc-700/90 bg-[#060912] px-3 text-xs font-bold text-white placeholder-zinc-500 outline-none focus:border-orange-500"
            />
          </div>
        </div>

        {/* Row 2: Exact Date, Exact Time, Payment Mode, Notes & Submit */}
        <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-12 lg:items-end">
          <div className="lg:col-span-2">
            <label className="mb-1 flex items-center gap-1.5 text-[10px] font-bold tracking-wider text-cyan-300 uppercase">
              <Calendar className="h-3 w-3" />
              <span>Expense Date *</span>
            </label>
            <input
              type="date"
              value={expenseDate}
              onChange={(e) => setExpenseDate(e.target.value)}
              className="timer-digits h-[38px] w-full rounded-xl border border-cyan-500/45 bg-[#060912] px-2.5 text-xs font-bold text-white outline-none transition focus:border-cyan-400"
            />
          </div>

          <div className="lg:col-span-3">
            <label className="mb-1 flex items-center gap-1.5 text-[10px] font-bold tracking-wider text-cyan-300 uppercase">
              <Clock className="h-3 w-3" />
              <span>Exact Time *</span>
            </label>
            <div className="flex h-[38px] items-center justify-between gap-1 rounded-xl border border-cyan-500/45 bg-[#060912] px-2 transition focus-within:border-cyan-400">
              <div className="timer-digits flex items-center gap-0.5">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={2}
                  aria-label="Hour (1 to 12)"
                  value={timeHour12}
                  onChange={(e) => {
                    if (/^\d{0,2}$/.test(e.target.value)) setTimeHour12(e.target.value);
                  }}
                  onBlur={() => {
                    const n = Number(timeHour12);
                    const clamped = Number.isFinite(n) && n >= 1 && n <= 12 ? n : 12;
                    setTimeHour12(`${clamped < 10 ? '0' : ''}${clamped}`);
                  }}
                  placeholder="HH"
                  className="w-7 rounded-md bg-transparent py-0.5 text-center text-xs font-bold text-white outline-none focus:bg-white/5"
                />
                <span className="font-bold text-zinc-500">:</span>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={2}
                  aria-label="Minute (00 to 59)"
                  value={timeMinute}
                  onChange={(e) => {
                    if (/^\d{0,2}$/.test(e.target.value)) setTimeMinute(e.target.value);
                  }}
                  onBlur={() => {
                    const n = Number(timeMinute);
                    const clamped = timeMinute.trim() !== '' && Number.isFinite(n) && n >= 0 && n <= 59 ? n : 0;
                    setTimeMinute(`${clamped < 10 ? '0' : ''}${clamped}`);
                  }}
                  placeholder="MM"
                  className="w-7 rounded-md bg-transparent py-0.5 text-center text-xs font-bold text-white outline-none focus:bg-white/5"
                />
                <span className="font-bold text-zinc-500">:</span>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={2}
                  aria-label="Second (00 to 59)"
                  value={timeSecond}
                  onChange={(e) => {
                    if (/^\d{0,2}$/.test(e.target.value)) setTimeSecond(e.target.value);
                  }}
                  onBlur={() => {
                    const n = Number(timeSecond);
                    const clamped = timeSecond.trim() !== '' && Number.isFinite(n) && n >= 0 && n <= 59 ? n : 0;
                    setTimeSecond(`${clamped < 10 ? '0' : ''}${clamped}`);
                  }}
                  placeholder="SS"
                  className="w-7 rounded-md bg-transparent py-0.5 text-center text-xs font-bold text-zinc-300 outline-none focus:bg-white/5 focus:text-white"
                />
              </div>

              <div className="flex shrink-0 items-center rounded-lg border border-zinc-800 bg-[#0B101D] p-0.5">
                {(['AM', 'PM'] as const).map((period) => (
                  <button
                    key={period}
                    type="button"
                    onClick={() => setTimeMeridiem(period)}
                    className={`cursor-pointer rounded-md px-1.5 py-0.5 text-[10px] font-extrabold transition ${
                      timeMeridiem === period
                        ? 'bg-cyan-500 text-slate-950 shadow'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {period}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="lg:col-span-2">
            <label className="mb-1 block text-[10px] font-bold tracking-wider text-zinc-300 uppercase">
              Pay Mode *
            </label>
            <ThemedSelect
              value={paymentMethod}
              options={PAYMENT_OPTIONS}
              onChange={(val) => setPaymentMethod(val as CafePaymentMethod)}
              size="sm"
              className="h-[38px]"
              accent="zinc"
            />
          </div>

          <div className="lg:col-span-3">
            <label className="mb-1 flex items-center gap-1.5 text-[10px] font-bold tracking-wider text-zinc-300 uppercase">
              <FileText className="h-3 w-3 text-zinc-400" />
              <span>Notes / Bill / Ref No.</span>
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional bill no., receipt note, reason..."
              className="h-[38px] w-full rounded-xl border border-zinc-700/90 bg-[#060912] px-3 text-xs font-medium text-white placeholder-zinc-500 outline-none transition focus:border-orange-500"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-2">
            <button
              type="submit"
              disabled={submitting}
              className={`btn-gamified flex h-[38px] w-full cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 text-xs font-extrabold tracking-wide text-white uppercase shadow-lg hover:brightness-110 disabled:opacity-60 ${
                editingRecord
                  ? 'bg-gradient-to-r from-amber-500 to-orange-600 shadow-amber-600/30'
                  : 'bg-gradient-to-r from-[#FF7A18] to-rose-600 shadow-orange-600/30'
              }`}
            >
              {editingRecord ? (
                <Check className="h-4 w-4 shrink-0 stroke-[2.75]" />
              ) : (
                <Plus className="h-4 w-4 shrink-0 stroke-[2.75]" />
              )}
              <span>
                {editingRecord
                  ? 'Save Changes'
                  : `Save Expense ${parsedPreviewAmount > 0 ? `(${formatInr(parsedPreviewAmount)})` : ''}`}
              </span>
            </button>
          </div>
        </div>
      </form>

      {/* Only displays admin-only expenses (never shown in Total Expenses) */}
      {adminExpenses.length > 0 && (
        <div className="hud-corner-frame relative overflow-hidden rounded-2xl border border-amber-500/35 bg-[#090D16]/92 shadow-xl">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 px-4 py-2.5 sm:px-5">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-xs font-black tracking-wider text-amber-300 uppercase">
                Admin Expenses ({adminExpenses.length})
              </h3>
              <span className="timer-digits rounded-full border border-rose-500/40 bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-bold text-rose-300">
                {formatInr(adminTotal)}
              </span>
            </div>
            <span className="text-[11px] font-semibold text-zinc-400">
              Private · Only visible in Admin Expenses
            </span>
          </div>

          <div className="p-3 sm:p-4">
            {isDesktop ? (
              <div className="w-full min-w-0 overflow-hidden rounded-xl border border-zinc-800/80 bg-[#060912]/55">
                <table className="w-full table-fixed border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-zinc-800 bg-[#0B101D] text-[11px] font-bold tracking-wider text-zinc-300 uppercase">
                      <th className="w-16 py-2 pl-3 pr-2">Code</th>
                      <th className="px-2 py-2">Category, Description &amp; Notes</th>
                      <th className="w-28 px-2 py-2">Paid To</th>
                      <th className="w-24 px-2 py-2">Amount</th>
                      <th className="w-22 px-2 py-2">Pay</th>
                      <th className="w-36 px-2 py-2">Recorded Date &amp; Time</th>
                      <th className="w-20 py-2 pl-2 pr-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/60">
                    {adminExpenses.map((row) => {
                      const isEditingRow = editingRecord?.id === row.id;
                      const isFresh = recentlySavedId === row.id;
                      return (
                        <tr
                          key={row.id}
                          className={`transition hover:bg-white/[0.03] ${
                            isEditingRow ? 'bg-amber-500/10' : isFresh ? 'animate-row-spawn' : ''
                          }`}
                        >
                          <td className="timer-digits truncate py-2.5 pl-3 pr-2 font-bold text-zinc-400">
                            {row.expense_code}
                          </td>
                          <td className="min-w-0 px-2 py-2.5">
                            <div className="min-w-0 space-y-0.5">
                              {row.category && (
                                <span className="inline-block max-w-full truncate rounded-md border border-rose-500/35 bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-rose-300 uppercase">
                                  {row.category}
                                </span>
                              )}
                              <div className="truncate text-[13px] font-semibold text-white" title={row.title}>
                                {row.title}
                              </div>
                              {row.notes && (
                                <div className="truncate text-[11px] text-zinc-400" title={row.notes}>
                                  Note: {row.notes}
                                </div>
                              )}
                            </div>
                          </td>
                          <td className="min-w-0 px-2 py-2.5 text-zinc-300">
                            <div className="truncate" title={row.paid_to}>
                              {row.paid_to}
                            </div>
                          </td>
                          <td className="timer-digits px-2 py-2.5 font-extrabold text-rose-400">
                            {formatInr(row.amount)}
                          </td>
                          <td className="px-2 py-2.5">{PAYMENT_BADGES[row.payment_method]}</td>
                          <td
                            className="timer-digits px-2 py-2.5 text-[11px]"
                            title={formatDateTime(row.recorded_at)}
                          >
                            <div className="leading-tight font-semibold text-zinc-100">
                              {expenseFullDateFormatter.format(row.recorded_at)}
                            </div>
                            <div className="text-[10px] text-cyan-300/90">
                              {formatTimeShort(row.recorded_at)}
                            </div>
                          </td>
                          <td className="py-2.5 pl-2 pr-3 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleBeginEdit(row)}
                                title="Edit Expense & Date/Time"
                                className="cursor-pointer rounded-lg border border-zinc-700/80 bg-zinc-900 p-1.5 text-zinc-300 hover:border-amber-500/60 hover:text-amber-300"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDelete(row)}
                                title="Delete Expense"
                                className="cursor-pointer rounded-lg border border-zinc-700/80 bg-zinc-900 p-1.5 text-zinc-400 hover:border-red-500/50 hover:text-red-400"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="space-y-2">
                {adminExpenses.map((row) => {
                  const isEditingRow = editingRecord?.id === row.id;
                  return (
                    <div
                      key={row.id}
                      className={`rounded-xl border p-3 text-xs ${
                        isEditingRow
                          ? 'border-amber-500/60 bg-amber-500/10'
                          : 'border-zinc-800/90 bg-[#060912]/90'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="timer-digits font-extrabold text-zinc-400">
                              {row.expense_code}
                            </span>
                            {row.category && (
                              <span className="rounded-md border border-rose-500/35 bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-rose-300 uppercase">
                                {row.category}
                              </span>
                            )}
                          </div>
                          <div className="mt-1 text-[13px] font-semibold text-white">{row.title}</div>
                          <div className="mt-0.5 text-[11px] font-semibold text-zinc-400">
                            {row.paid_to}
                          </div>
                          {row.notes && (
                            <div className="mt-1 text-[11px] text-zinc-400">Note: {row.notes}</div>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5">
                          {PAYMENT_BADGES[row.payment_method]}
                          <button
                            type="button"
                            onClick={() => handleBeginEdit(row)}
                            aria-label="Edit expense"
                            className="rounded-lg border border-zinc-700/80 bg-zinc-900 p-1.5 text-zinc-300"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDelete(row)}
                            aria-label="Delete expense"
                            className="rounded-lg border border-zinc-700/80 bg-zinc-900 p-1.5 text-zinc-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="mt-2 flex items-center justify-between border-t border-zinc-800/70 pt-2">
                        <span className="timer-digits text-[11px] text-cyan-300">
                          {expenseFullDateFormatter.format(row.recorded_at)} ·{' '}
                          {formatTimeShort(row.recorded_at)}
                        </span>
                        <span className="timer-digits font-extrabold text-rose-400">
                          {formatInr(row.amount)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
});

AdminExpensesView.displayName = 'AdminExpensesView';
