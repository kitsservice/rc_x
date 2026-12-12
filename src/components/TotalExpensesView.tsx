import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Clock,
  CreditCard,
  Download,
  Edit3,
  IndianRupee,
  Lock,
  Plus,
  Receipt,
  Search,
  ShieldCheck,
  Smartphone,
  Trash2,
  TrendingDown,
  TrendingUp,
  Wallet,
  X
} from 'lucide-react';
import { buildMergedRcRecords, hubStore, subscribeStoreChanges } from '../services/hubStore';
import type {
  BookingRecord,
  CafePaymentMethod,
  CafeRevenueRecord,
  DateFilterPreset,
  ExpenseRecord,
  SessionRecord
} from '../types';
import { useIsDesktop, useSecondNow } from '../utils/clock';
import {
  CATEGORY_COLORS,
  CATEGORY_OPTIONS,
  EXPENSE_CATEGORIES,
  PAYMENT_FILTER_OPTIONS,
  PAYMENT_OPTIONS,
  expenseFullDateFormatter
} from '../utils/expenses';
import {
  formatDateTime,
  formatInr,
  formatLocalDateKey,
  formatTimeShort,
  getDateRangeBounds,
  isValidNumericInput
} from '../utils/timer';
import type { ConfirmDialogOptions } from './ui/ConfirmModal';
import { ThemedSelect, type SelectOption } from './ui/ThemedSelect';
import type { ToastTone } from './ui/ToastContainer';

interface TotalExpensesViewProps {
  isActive?: boolean;
  isAdminUnlocked?: boolean;
  activeSessions: SessionRecord[];
  allSessions: SessionRecord[];
  onOpenAdminExpenses: () => void;
  onNotify: (message: string, tone?: ToastTone) => void;
  onConfirm: (options: ConfirmDialogOptions) => Promise<boolean>;
}

const AutoTimestampBadge: React.FC<{ enabled: boolean }> = React.memo(({ enabled }) => {
  const nowMs = useSecondNow(enabled);
  return (
    <div className="timer-digits inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-[#060912] px-2.5 py-1 text-[11px] font-semibold text-zinc-300">
      <Clock className="h-3 w-3 shrink-0 text-rose-400" />
      <span className="text-zinc-400">Date &amp; Time:</span>
      <span className="text-zinc-100">
        {expenseFullDateFormatter.format(nowMs)} · {formatTimeShort(nowMs)}
      </span>
    </div>
  );
});

AutoTimestampBadge.displayName = 'AutoTimestampBadge';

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

interface ExpenseFormProps {
  isActive: boolean;
  externalError: string | null;
  onClearExternalError: () => void;
  onExpenseCreated: (createdId: number) => Promise<void>;
}

const ExpenseForm: React.FC<ExpenseFormProps> = React.memo(({
  isActive,
  externalError,
  onClearExternalError,
  onExpenseCreated
}) => {
  const [category, setCategory] = useState<string>(EXPENSE_CATEGORIES[0]);
  const [title, setTitle] = useState('');
  const [paidTo, setPaidTo] = useState('');
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<CafePaymentMethod>('CASH');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const parsedPreviewAmount = useMemo(() => {
    const val = Number.parseFloat(amount || '0');
    if (!Number.isFinite(val) || val <= 0) return 0;
    return Math.round(val * 100) / 100;
  }, [amount]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    onClearExternalError();

    const parsedAmount = Number.parseFloat(amount || '');
    if (!category.trim()) {
      setFormError('Please select a category.');
      return;
    }
    if (!title.trim()) {
      setFormError('Please enter an expense description.');
      return;
    }
    if (!amount.trim() || !Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setFormError('Please enter a valid expense amount greater than 0.');
      return;
    }

    setSubmitting(true);
    try {
      const created = await hubStore.addExpense({
        title: title.trim(),
        category,
        paid_to: paidTo.trim() || 'General',
        amount: parsedAmount,
        payment_method: paymentMethod,
        recorded_at: Date.now()
      });
      setTitle('');
      setPaidTo('');
      setAmount('');
      await onExpenseCreated(created.id);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save expense.');
    } finally {
      setSubmitting(false);
    }
  };

  const displayError = formError ?? externalError;

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="border-b border-zinc-800/80 bg-[#0B101B]/95 px-3.5 py-3 sm:px-5"
    >
      {displayError && (
        <div className="mb-2.5 flex items-center gap-2 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{displayError}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-6 xl:grid-cols-[minmax(155px,1.25fr)_minmax(190px,1.8fr)_minmax(135px,1.1fr)_minmax(110px,0.85fr)_minmax(105px,0.8fr)_auto] xl:items-end">
        <div className="md:col-span-2 xl:col-span-1">
          <label className="mb-1.5 block whitespace-nowrap text-[11px] font-bold tracking-wider text-rose-300 uppercase">
            Category *
          </label>
          <ThemedSelect
            value={category}
            options={CATEGORY_OPTIONS}
            placeholder="Select category"
            onChange={setCategory}
            size="md"
            accent="orange"
          />
        </div>

        <div className="md:col-span-2 xl:col-span-1">
          <label className="mb-1.5 block whitespace-nowrap text-[11px] font-bold tracking-wider text-zinc-300 uppercase">
            Expense Description *
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Enter expense description"
            className="h-[42px] w-full rounded-xl border border-zinc-700/90 bg-[#060912] px-3 text-sm font-semibold text-white placeholder-zinc-500 outline-none transition hover:border-rose-500/60 focus:border-rose-500"
          />
        </div>

        <div className="md:col-span-2 xl:col-span-1">
          <label className="mb-1.5 block whitespace-nowrap text-[11px] font-bold tracking-wider text-zinc-300 uppercase">
            Paid To / Vendor
          </label>
          <input
            type="text"
            value={paidTo}
            onChange={(e) => setPaidTo(e.target.value)}
            placeholder="General"
            className="h-[42px] w-full rounded-xl border border-zinc-700/90 bg-[#060912] px-3 text-sm font-semibold text-white placeholder-zinc-500 outline-none transition hover:border-rose-500/60 focus:border-rose-500"
          />
        </div>

        <div className="md:col-span-2 xl:col-span-1">
          <label className="mb-1.5 block whitespace-nowrap text-[11px] font-bold tracking-wider text-zinc-300 uppercase">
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
            className="timer-digits h-[42px] w-full rounded-xl border border-zinc-700/90 bg-[#060912] px-3 text-sm font-bold text-white placeholder-zinc-500 outline-none transition focus:border-rose-500"
          />
        </div>

        <div className="md:col-span-2 xl:col-span-1">
          <label className="mb-1.5 block whitespace-nowrap text-[11px] font-bold tracking-wider text-zinc-300 uppercase">
            Pay
          </label>
          <ThemedSelect
            value={paymentMethod}
            options={PAYMENT_OPTIONS}
            onChange={(val) => setPaymentMethod(val as CafePaymentMethod)}
            size="md"
            accent="zinc"
          />
        </div>

        <div className="sm:col-span-2 md:col-span-2 xl:col-span-1">
          <button
            type="submit"
            disabled={submitting}
            className="btn-gamified flex h-[42px] w-full cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-gradient-to-r from-rose-500 to-orange-600 px-4 text-xs font-extrabold tracking-wide text-white uppercase shadow-lg shadow-rose-600/30 hover:brightness-110 disabled:opacity-60"
          >
            <Plus className="h-4 w-4 shrink-0 stroke-[2.75]" />
            <span>
              Add Expense {parsedPreviewAmount > 0 ? `(${formatInr(parsedPreviewAmount)})` : ''}
            </span>
          </button>
        </div>
      </div>

      <div className="mt-2 flex items-center justify-end">
        <AutoTimestampBadge enabled={isActive} />
      </div>
    </form>
  );
});

ExpenseForm.displayName = 'ExpenseForm';

interface ExpenseItemProps {
  row: ExpenseRecord;
  isEditing: boolean;
  isFresh: boolean;
  editTitle: string;
  editCategory: string;
  editPaidTo: string;
  editAmount: string;
  editPayment: CafePaymentMethod;
  onEditTitleChange: (v: string) => void;
  onEditCategoryChange: (v: string) => void;
  onEditPaidToChange: (v: string) => void;
  onEditAmountChange: (v: string) => void;
  onEditPaymentChange: (v: CafePaymentMethod) => void;
  onBeginEdit: (row: ExpenseRecord) => void;
  onSaveEdit: (row: ExpenseRecord) => void;
  onCancelEdit: () => void;
  onDelete: (row: ExpenseRecord) => void;
}

const ExpenseRow: React.FC<ExpenseItemProps> = React.memo(({
  row,
  isEditing,
  isFresh,
  editTitle,
  editCategory,
  editPaidTo,
  editAmount,
  editPayment,
  onEditTitleChange,
  onEditCategoryChange,
  onEditPaidToChange,
  onEditAmountChange,
  onEditPaymentChange,
  onBeginEdit,
  onSaveEdit,
  onCancelEdit,
  onDelete
}) => (
  <tr className={`transition hover:bg-white/[0.03] ${isFresh ? 'animate-row-spawn' : ''}`}>
    <td className="timer-digits truncate py-2.5 pl-3 pr-2 font-bold text-zinc-400">
      {row.expense_code}
    </td>
    <td className="min-w-0 px-2 py-2.5">
      {isEditing ? (
        <div className="flex flex-col gap-1">
          <ThemedSelect
            value={editCategory}
            options={(editCategory && !EXPENSE_CATEGORIES.includes(editCategory)
              ? [{ value: editCategory, label: editCategory }, ...CATEGORY_OPTIONS]
              : CATEGORY_OPTIONS)}
            placeholder="Select category"
            onChange={onEditCategoryChange}
            size="xs"
            accent="orange"
          />
          <input
            type="text"
            value={editTitle}
            onChange={(e) => onEditTitleChange(e.target.value)}
            className="w-full min-w-0 rounded-lg border border-zinc-600 bg-[#0A0E18] px-2 py-1 text-xs font-semibold text-white outline-none focus:border-rose-500"
          />
        </div>
      ) : (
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
            <div className="truncate text-[10px] text-zinc-400" title={row.notes}>
              Note: {row.notes}
            </div>
          )}
        </div>
      )}
    </td>
    <td className="min-w-0 px-2 py-2.5 text-zinc-300">
      {isEditing ? (
        <input
          type="text"
          value={editPaidTo}
          onChange={(e) => onEditPaidToChange(e.target.value)}
          className="w-full min-w-0 rounded-lg border border-zinc-600 bg-[#0A0E18] px-2 py-1 text-xs text-white outline-none"
        />
      ) : (
        <div className="truncate" title={row.paid_to}>
          {row.paid_to}
        </div>
      )}
    </td>
    <td className="timer-digits px-2 py-2.5 font-extrabold text-rose-400">
      {isEditing ? (
        <input
          type="text"
          inputMode="decimal"
          value={editAmount}
          onChange={(e) => {
            if (isValidNumericInput(e.target.value, true)) onEditAmountChange(e.target.value);
          }}
          className="w-full min-w-0 rounded-lg border border-zinc-600 bg-[#0A0E18] px-2 py-1 text-xs text-white outline-none"
        />
      ) : (
        <div className="truncate">{formatInr(row.amount)}</div>
      )}
    </td>
    <td className="px-2 py-2.5">
      {isEditing ? (
        <div className="w-full min-w-0">
          <ThemedSelect
            value={editPayment}
            options={PAYMENT_OPTIONS}
            onChange={(val) => onEditPaymentChange(val as CafePaymentMethod)}
            size="xs"
            accent="zinc"
          />
        </div>
      ) : (
        PAYMENT_BADGES[row.payment_method]
      )}
    </td>
    <td className="timer-digits px-2 py-2.5 text-[11px] text-zinc-400" title={formatDateTime(row.recorded_at)}>
      <div className="leading-tight font-medium text-zinc-200">{formatTimeShort(row.recorded_at)}</div>
      <div className="text-[10px] text-zinc-400">{expenseFullDateFormatter.format(row.recorded_at)}</div>
    </td>
    <td className="py-2.5 pl-2 pr-3 text-right">
      <div className="inline-flex items-center gap-1">
        {isEditing ? (
          <>
            <button
              type="button"
              onClick={() => onSaveEdit(row)}
              title="Save"
              className="cursor-pointer rounded-lg bg-emerald-600 p-1.5 text-white hover:bg-emerald-500"
            >
              <Check className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onCancelEdit}
              title="Cancel"
              className="cursor-pointer rounded-lg border border-zinc-700 bg-zinc-900 p-1.5 text-zinc-300 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => onBeginEdit(row)}
              title="Edit"
              className="cursor-pointer rounded-lg border border-zinc-700/80 bg-zinc-900 p-1.5 text-zinc-300 hover:border-rose-500/50 hover:text-rose-300"
            >
              <Edit3 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onDelete(row)}
              title="Delete"
              className="cursor-pointer rounded-lg border border-zinc-700/80 bg-zinc-900 p-1.5 text-zinc-400 hover:border-red-500/50 hover:text-red-400"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </>
        )}
      </div>
    </td>
  </tr>
));

ExpenseRow.displayName = 'ExpenseRow';

const ExpenseMobileCard: React.FC<ExpenseItemProps> = React.memo(({
  row,
  isEditing,
  editTitle,
  editCategory,
  editPaidTo,
  editAmount,
  editPayment,
  onEditTitleChange,
  onEditCategoryChange,
  onEditPaidToChange,
  onEditAmountChange,
  onEditPaymentChange,
  onBeginEdit,
  onSaveEdit,
  onCancelEdit,
  onDelete
}) => (
  <div className="rounded-xl border border-zinc-800/90 bg-[#060912]/90 p-3 text-xs">
    {isEditing ? (
      <div className="space-y-2">
        <div className="grid grid-cols-2 gap-2">
          <ThemedSelect
            value={editCategory}
            options={(editCategory && !EXPENSE_CATEGORIES.includes(editCategory)
              ? [{ value: editCategory, label: editCategory }, ...CATEGORY_OPTIONS]
              : CATEGORY_OPTIONS)}
            placeholder="Select category"
            onChange={onEditCategoryChange}
            size="xs"
            accent="orange"
          />
          <input
            type="text"
            value={editTitle}
            onChange={(e) => onEditTitleChange(e.target.value)}
            placeholder="Description"
            className="rounded-lg border border-zinc-600 bg-[#0A0E18] px-2.5 py-1.5 text-xs font-semibold text-white outline-none focus:border-rose-500"
          />
        </div>
        <div className="grid grid-cols-3 gap-2">
          <input
            type="text"
            value={editPaidTo}
            onChange={(e) => onEditPaidToChange(e.target.value)}
            placeholder="Paid to"
            className="rounded-lg border border-zinc-600 bg-[#0A0E18] px-2 py-1.5 text-xs text-white outline-none"
          />
          <input
            type="text"
            inputMode="decimal"
            value={editAmount}
            onChange={(e) => {
              if (isValidNumericInput(e.target.value, true)) onEditAmountChange(e.target.value);
            }}
            className="timer-digits rounded-lg border border-zinc-600 bg-[#0A0E18] px-2 py-1.5 text-xs text-white outline-none"
          />
          <ThemedSelect
            value={editPayment}
            options={PAYMENT_OPTIONS}
            onChange={(val) => onEditPaymentChange(val as CafePaymentMethod)}
            size="xs"
            accent="zinc"
          />
        </div>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => onSaveEdit(row)}
            className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white"
          >
            Save
          </button>
          <button
            type="button"
            onClick={onCancelEdit}
            className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-bold text-zinc-300"
          >
            Cancel
          </button>
        </div>
      </div>
    ) : (
      <>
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
              <span className="truncate text-[13px] font-semibold text-white">
                {row.title}
              </span>
            </div>
            <div className="mt-1 text-[11px] font-semibold text-zinc-400">
              {row.paid_to} · {formatTimeShort(row.recorded_at)}
            </div>
            {row.notes && (
              <div className="mt-0.5 text-[10px] text-zinc-400">Note: {row.notes}</div>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            {PAYMENT_BADGES[row.payment_method]}
            <button
              type="button"
              onClick={() => onBeginEdit(row)}
              className="rounded-lg border border-zinc-700/80 bg-zinc-900 p-1.5 text-zinc-300"
            >
              <Edit3 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onDelete(row)}
              className="rounded-lg border border-zinc-700/80 bg-zinc-900 p-1.5 text-zinc-400"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
        <div className="mt-2 flex items-center justify-between border-t border-zinc-800/70 pt-2">
          <span className="timer-digits text-[11px] text-zinc-400">
            {expenseFullDateFormatter.format(row.recorded_at)} · {formatTimeShort(row.recorded_at)}
          </span>
          <span className="timer-digits font-extrabold text-rose-400">
            {formatInr(row.amount)}
          </span>
        </div>
      </>
    )}
  </div>
));

ExpenseMobileCard.displayName = 'ExpenseMobileCard';

export const TotalExpensesView: React.FC<TotalExpensesViewProps> = React.memo(({
  isActive = true,
  isAdminUnlocked = false,
  activeSessions,
  allSessions,
  onOpenAdminExpenses,
  onNotify,
  onConfirm
}) => {
  const isDesktop = useIsDesktop();
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [cafeOrders, setCafeOrders] = useState<CafeRevenueRecord[]>([]);
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [actionError, setActionError] = useState<string | null>(null);
  const [recentlyAddedId, setRecentlyAddedId] = useState<number | null>(null);

  // Filter state
  const [datePreset, setDatePreset] = useState<DateFilterPreset>('today');
  const [customDate, setCustomDate] = useState<string>(() => formatLocalDateKey());
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [paymentFilter, setPaymentFilter] = useState<'ALL' | CafePaymentMethod>('ALL');

  // Inline Edit state
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editPaidTo, setEditPaidTo] = useState('');
  const [editAmount, setEditAmount] = useState('');
  const [editPayment, setEditPayment] = useState<CafePaymentMethod>('CASH');

  const recentTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (recentTimerRef.current !== null) window.clearTimeout(recentTimerRef.current);
    };
  }, []);

  const loadData = useCallback(async () => {
    const [expenseList, orders, bookingList] = await Promise.all([
      hubStore.getExpenses(),
      hubStore.getCafeOrders(),
      hubStore.getBookings()
    ]);
    setExpenses(expenseList);
    setCafeOrders(orders);
    setBookings(bookingList);
  }, []);

  useEffect(() => {
    if (!isActive) return;
    void loadData();
    return subscribeStoreChanges(() => {
      void loadData();
    });
  }, [isActive, loadData, activeSessions]);

  const mergedSessions = useMemo(() => {
    const map = new Map<number, SessionRecord>();
    for (const s of allSessions) map.set(s.id, s);
    for (const s of activeSessions) map.set(s.id, s);
    return Array.from(map.values());
  }, [allSessions, activeSessions]);

  const rcEntries = useMemo(
    () => buildMergedRcRecords(bookings, mergedSessions),
    [bookings, mergedSessions]
  );

  // Today's Totals (independent of filter)
  const todayStats = useMemo(() => {
    const { startMs, endMs } = getDateRangeBounds('today');
    let expenseToday = 0;
    let expenseCountToday = 0;
    for (const ex of expenses) {
      if (ex.recorded_at >= startMs && ex.recorded_at < endMs) {
        expenseToday += ex.amount;
        expenseCountToday += 1;
      }
    }
    let cafeToday = 0;
    for (const c of cafeOrders) {
      if (c.recorded_at >= startMs && c.recorded_at < endMs) {
        cafeToday += c.total_amount;
      }
    }
    let rcToday = 0;
    for (const r of rcEntries) {
      if (r.timeMs >= startMs && r.timeMs < endMs) {
        rcToday += r.rate;
      }
    }
    const grossRevenueToday = cafeToday + rcToday;
    return {
      expenseToday,
      expenseCountToday,
      grossRevenueToday,
      netToday: grossRevenueToday - expenseToday
    };
  }, [expenses, cafeOrders, rcEntries]);

  // Filtered Period Bounds & Entries
  const categoryFilterOptions = useMemo<readonly SelectOption[]>(() => {
    const known = new Set<string>(EXPENSE_CATEGORIES);
    const extras: string[] = [];
    for (const ex of expenses) {
      if (ex.category && !known.has(ex.category)) {
        known.add(ex.category);
        extras.push(ex.category);
      }
    }
    extras.sort((a, b) => a.localeCompare(b));
    return [
      { value: 'ALL', label: 'All Categories' },
      ...CATEGORY_OPTIONS,
      ...extras.map((cat) => ({
        value: cat,
        label: cat,
        dotColor: CATEGORY_COLORS[cat] ?? '#94A3B8'
      }))
    ];
  }, [expenses]);

  const { startMs: filterStart, endMs: filterEnd } = useMemo(
    () => getDateRangeBounds(datePreset, customDate),
    [datePreset, customDate]
  );

  const filteredExpenses = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    return expenses.filter((ex) => {
      if (ex.recorded_at < filterStart || ex.recorded_at >= filterEnd) return false;
      if (categoryFilter !== 'ALL' && ex.category !== categoryFilter) return false;
      if (paymentFilter !== 'ALL' && ex.payment_method !== paymentFilter) return false;
      if (q) {
        const hay = `${ex.expense_code} ${ex.title} ${ex.category} ${ex.paid_to} ${ex.notes ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [expenses, filterStart, filterEnd, categoryFilter, paymentFilter, deferredSearch]);

  const periodSummary = useMemo(() => {
    let expenseTotal = 0;
    let cashTotal = 0;
    let upiTotal = 0;
    let cardTotal = 0;
    const catMap = new Map<string, { count: number; total: number }>();

    for (const ex of filteredExpenses) {
      expenseTotal += ex.amount;
      if (ex.payment_method === 'CASH') cashTotal += ex.amount;
      else if (ex.payment_method === 'UPI') upiTotal += ex.amount;
      else cardTotal += ex.amount;

      const cur = catMap.get(ex.category) ?? { count: 0, total: 0 };
      cur.count += 1;
      cur.total += ex.amount;
      catMap.set(ex.category, cur);
    }

    let cafePeriod = 0;
    for (const c of cafeOrders) {
      if (c.recorded_at >= filterStart && c.recorded_at < filterEnd) {
        cafePeriod += c.total_amount;
      }
    }
    let rcPeriod = 0;
    for (const r of rcEntries) {
      if (r.timeMs >= filterStart && r.timeMs < filterEnd) {
        rcPeriod += r.rate;
      }
    }
    const periodRevenue = cafePeriod + rcPeriod;
    const netBalance = periodRevenue - expenseTotal;
    const expenseRatioPct =
      periodRevenue > 0 ? Math.min(100, Math.round((expenseTotal / periodRevenue) * 100)) : expenseTotal > 0 ? 100 : 0;

    const categoryBreakdown = Array.from(catMap.entries())
      .map(([category, data]) => ({
        category,
        ...data,
        sharePct: expenseTotal > 0 ? Math.round((data.total / expenseTotal) * 100) : 0
      }))
      .sort((a, b) => b.total - a.total);

    return {
      expenseTotal,
      cashTotal,
      upiTotal,
      cardTotal,
      periodRevenue,
      netBalance,
      expenseRatioPct,
      categoryBreakdown
    };
  }, [filteredExpenses, cafeOrders, rcEntries, filterStart, filterEnd]);

  const clearActionError = useCallback(() => setActionError(null), []);

  const handleExpenseCreated = useCallback(
    async (createdId: number) => {
      setRecentlyAddedId(createdId);
      if (recentTimerRef.current !== null) window.clearTimeout(recentTimerRef.current);
      recentTimerRef.current = window.setTimeout(() => {
        setRecentlyAddedId((prev) => (prev === createdId ? null : prev));
      }, 2000);
      await loadData();
      onNotify('Expense entry recorded.', 'success');
    },
    [loadData, onNotify]
  );

  const beginEdit = useCallback((row: ExpenseRecord) => {
    setActionError(null);
    setEditingId(row.id);
    setEditTitle(row.title);
    setEditCategory(row.category);
    setEditPaidTo(row.paid_to);
    setEditAmount(String(row.amount));
    setEditPayment(row.payment_method);
  }, []);

  const cancelEdit = useCallback(() => {
    setEditingId(null);
  }, []);

  const saveEdit = useCallback(
    async (row: ExpenseRecord) => {
      setActionError(null);
      const parsedAmount = Number.parseFloat(editAmount || '');
      try {
        await hubStore.updateExpense({
          id: row.id,
          title: editTitle,
          category: editCategory,
          paid_to: editPaidTo,
          amount: parsedAmount,
          payment_method: editPayment,
          notes: row.notes,
          recorded_at: row.recorded_at
        });
        setEditingId(null);
        await loadData();
        onNotify(`Updated expense ${row.expense_code}.`, 'success');
      } catch (err) {
        setActionError(err instanceof Error ? err.message : 'Unable to update expense.');
      }
    },
    [editTitle, editCategory, editPaidTo, editAmount, editPayment, loadData, onNotify]
  );

  const handleDelete = useCallback(
    async (row: ExpenseRecord) => {
      const ok = await onConfirm({
        title: 'Delete Expense?',
        message: `Delete ${row.expense_code} (${row.title} · ${formatInr(row.amount)})?`,
        confirmLabel: 'Delete Expense'
      });
      if (!ok) return;
      setActionError(null);
      await hubStore.deleteExpense(row.id);
      setEditingId((prev) => (prev === row.id ? null : prev));
      await loadData();
      onNotify(`Deleted expense ${row.expense_code}.`, 'info');
    },
    [loadData, onConfirm, onNotify]
  );

  const handleExportExcel = () => {
    const res = hubStore.exportExpensesExcel({
      preset: datePreset,
      customDate
    });
    onNotify(
      `Exported ${res.filename} · Expenses ${formatInr(res.totalExpenses)}`,
      'success'
    );
  };

  const periodLabel =
    datePreset === 'today'
      ? "Today's Filter"
      : datePreset === 'yesterday'
        ? 'Yesterday'
        : datePreset === 'last7days'
          ? 'Last 7 Days'
          : datePreset === 'custom'
            ? customDate
            : 'All Time';

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-3 sm:gap-4">
      {/* Top Expense & Net Balance KPI Cards */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        <div className="animate-card-spawn hud-corner-frame relative overflow-hidden rounded-2xl border border-rose-500/45 bg-gradient-to-br from-[#260D14]/92 via-[#131420]/92 to-[#090D16]/95 px-3.5 py-3 shadow-lg">
          <div className="checkered-overlay pointer-events-none absolute inset-0 opacity-30" />
          <div className="relative z-10 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="truncate text-[11px] font-medium text-rose-200/80">
                Today&apos;s Total Expenses
              </div>
              <div className="timer-digits mt-1 text-xl font-black text-rose-300 sm:text-2xl">
                {formatInr(todayStats.expenseToday)}
              </div>
              <div className="timer-digits mt-0.5 truncate text-[10px] font-semibold text-zinc-400">
                {todayStats.expenseCountToday} expense{todayStats.expenseCountToday === 1 ? '' : 's'} today
              </div>
            </div>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-500/20 text-rose-400">
              <TrendingDown className="h-5 w-5" />
            </div>
          </div>
        </div>

        <div className="animate-card-spawn hud-corner-frame relative overflow-hidden rounded-2xl border border-amber-500/40 bg-gradient-to-br from-[#231509]/92 to-[#090D16]/95 px-3.5 py-3 shadow-lg">
          <div className="checkered-overlay pointer-events-none absolute inset-0 opacity-30" />
          <div className="relative z-10 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="truncate text-[11px] font-medium text-amber-200/80">
                Today&apos;s Gross Revenue
              </div>
              <div className="timer-digits mt-1 text-xl font-black text-amber-300 sm:text-2xl">
                {formatInr(todayStats.grossRevenueToday)}
              </div>
              <div className="timer-digits mt-0.5 truncate text-[10px] font-semibold text-zinc-400">
                RC + Cafe combined
              </div>
            </div>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/20 text-amber-400">
              <TrendingUp className="h-5 w-5" />
            </div>
          </div>
        </div>

        <div
          className={`animate-card-spawn hud-corner-frame relative overflow-hidden rounded-2xl border bg-gradient-to-br px-3.5 py-3 shadow-lg ${
            todayStats.netToday >= 0
              ? 'border-emerald-500/40 from-[#091F19]/92 to-[#090D16]/95'
              : 'border-red-500/45 from-[#240B10]/92 to-[#090D16]/95'
          }`}
        >
          <div className="checkered-overlay pointer-events-none absolute inset-0 opacity-30" />
          <div className="relative z-10 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div
                className={`truncate text-[11px] font-medium ${
                  todayStats.netToday >= 0 ? 'text-emerald-200/80' : 'text-red-200/80'
                }`}
              >
                Today&apos;s Net Balance
              </div>
              <div
                className={`timer-digits mt-1 text-xl font-black sm:text-2xl ${
                  todayStats.netToday >= 0 ? 'text-emerald-300' : 'text-red-300'
                }`}
              >
                {todayStats.netToday < 0 ? '-' : ''}
                {formatInr(Math.abs(todayStats.netToday))}
              </div>
              <div className="timer-digits mt-0.5 truncate text-[10px] font-semibold text-zinc-400">
                Revenue − Expenses
              </div>
            </div>
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                todayStats.netToday >= 0
                  ? 'bg-emerald-500/20 text-emerald-400'
                  : 'bg-red-500/20 text-red-400'
              }`}
            >
              <IndianRupee className="h-5 w-5" />
            </div>
          </div>
        </div>

        <div className="animate-card-spawn hud-corner-frame relative overflow-hidden rounded-2xl border border-orange-500/40 bg-gradient-to-br from-[#1F120A]/92 to-[#090D16]/95 px-3.5 py-3 shadow-lg">
          <div className="checkered-overlay pointer-events-none absolute inset-0 opacity-30" />
          <div className="relative z-10 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="truncate text-[11px] font-medium text-orange-200/80">
                {periodLabel} Expenses
              </div>
              <div className="timer-digits mt-1 text-xl font-black text-white sm:text-2xl">
                {formatInr(periodSummary.expenseTotal)}
              </div>
              <div className="timer-digits mt-0.5 truncate text-[10px] font-semibold text-zinc-400">
                {filteredExpenses.length} entr{filteredExpenses.length === 1 ? 'y' : 'ies'} matched
              </div>
            </div>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-500/20 text-orange-400">
              <Receipt className="h-5 w-5" />
            </div>
          </div>
        </div>
      </div>

      {/* Main Total Expenses Panel */}
      <div className="hud-corner-frame relative overflow-hidden rounded-2xl border border-rose-500/40 bg-[#090D16]/92 shadow-[0_0_34px_-12px_rgba(244,63,94,0.3)]">
        <div className="h-1 w-full bg-gradient-to-r from-rose-500 via-[#FF7A18] to-amber-400" />

        {/* Header & Filter Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/80 px-3.5 py-3 sm:px-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-rose-500/40 bg-rose-500/20 text-rose-400">
              <Receipt className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-black tracking-wide text-white uppercase sm:text-base">
                Total Expenses &amp; Outflow Ledger
              </h2>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Date Preset Pills */}
            <div className="flex flex-wrap items-center gap-1 rounded-xl border border-zinc-800 bg-[#060912] p-1">
              {(
                [
                  ['today', 'Today'],
                  ['yesterday', 'Yesterday'],
                  ['last7days', '7 Days'],
                  ['all', 'All'],
                  ['custom', 'Date']
                ] as Array<[DateFilterPreset, string]>
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setDatePreset(key)}
                  className={`cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                    datePreset === key
                      ? 'bg-rose-500 text-white shadow'
                      : 'text-zinc-400 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {datePreset === 'custom' && (
              <input
                type="date"
                value={customDate}
                onChange={(e) => setCustomDate(e.target.value)}
                className="timer-digits rounded-xl border border-zinc-700 bg-[#060912] px-2.5 py-1.5 text-xs font-semibold text-zinc-100 outline-none focus:border-rose-500"
              />
            )}

            <button
              type="button"
              onClick={handleExportExcel}
              title="Download Expenses & Net Profit Excel (.xlsx)"
              className="btn-gamified inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#0EA5E9] to-[#2563EB] px-3 py-1.5 text-xs font-extrabold text-white shadow shadow-sky-600/30 hover:brightness-110"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export Excel</span>
            </button>

            <button
              type="button"
              onClick={onOpenAdminExpenses}
              title="Open Admin-only page to add older & other expenses"
              className="btn-gamified inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-amber-400/55 bg-gradient-to-r from-amber-500/25 via-orange-500/20 to-amber-500/15 px-3 py-1.5 text-xs font-extrabold text-amber-200 shadow shadow-amber-600/20 transition hover:border-amber-300 hover:text-white hover:brightness-110"
            >
              {isAdminUnlocked ? (
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" />
              ) : (
                <Lock className="h-3.5 w-3.5 text-amber-300" />
              )}
              <span>For Admin</span>
            </button>
          </div>
        </div>

        {/* Quick Expense Entry Form */}
        <ExpenseForm
          isActive={isActive}
          externalError={actionError}
          onClearExternalError={clearActionError}
          onExpenseCreated={handleExpenseCreated}
        />

        {/* Combined Content Grid: Expense Ledger + Breakdown Summary */}
        <div className="grid grid-cols-1 divide-y divide-zinc-800/80 xl:grid-cols-12 xl:divide-x xl:divide-y-0">
          {/* Expenses Ledger (Left 8 cols) */}
          <div className="flex min-w-0 flex-col p-3.5 sm:p-5 xl:col-span-8">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-xs font-black tracking-wider text-zinc-200 uppercase">
                  Expenses ({filteredExpenses.length})
                </h3>
                <span className="timer-digits rounded-full border border-rose-500/40 bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-bold text-rose-300">
                  {formatInr(periodSummary.expenseTotal)}
                </span>
                <span className="timer-digits hidden text-[11px] text-zinc-400 sm:inline">
                  Cash {formatInr(periodSummary.cashTotal)} · UPI {formatInr(periodSummary.upiTotal)} · Card {formatInr(periodSummary.cardTotal)}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search expense or vendor..."
                    className="w-40 rounded-xl border border-zinc-800 bg-[#060912] py-1.5 pr-2.5 pl-8 text-xs text-white placeholder-zinc-500 outline-none focus:border-rose-500 sm:w-48"
                  />
                </div>
                <div className="w-36">
                  <ThemedSelect
                    value={categoryFilter}
                    options={categoryFilterOptions}
                    onChange={setCategoryFilter}
                    size="xs"
                    accent="zinc"
                    ariaLabel="Filter by category"
                  />
                </div>
                <div className="w-28">
                  <ThemedSelect
                    value={paymentFilter}
                    options={PAYMENT_FILTER_OPTIONS}
                    onChange={(val) => setPaymentFilter(val as 'ALL' | CafePaymentMethod)}
                    size="xs"
                    accent="zinc"
                    ariaLabel="Filter by payment method"
                  />
                </div>
              </div>
            </div>

            {filteredExpenses.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-zinc-800 bg-[#060912]/60 py-10 text-center">
                <Receipt className="h-8 w-8 text-zinc-600" />
                <p className="mt-2 text-xs font-semibold text-zinc-300">
                  No expenses recorded for this filter.
                </p>
                <p className="mt-1 text-[11px] text-zinc-500">
                  Use the form above to log maintenance, supplies, electricity, or wages.
                </p>
              </div>
            ) : isDesktop ? (
              <div className="w-full min-w-0 overflow-hidden rounded-xl border border-zinc-800/80 bg-[#060912]/55">
                <table className="w-full table-fixed border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-zinc-800 bg-[#0B101D] text-[11px] font-bold tracking-wider text-zinc-300 uppercase">
                      <th className="w-16 py-2.5 pl-3 pr-2">Code</th>
                      <th className="px-2 py-2.5">Category &amp; Description</th>
                      <th className="w-24 px-2 py-2.5">Paid To</th>
                      <th className="w-22 px-2 py-2.5">Amount</th>
                      <th className="w-22 px-2 py-2.5">Pay</th>
                      <th className="w-28 px-2 py-2.5">Date &amp; Time</th>
                      <th className="w-20 py-2.5 pl-2 pr-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/60">
                    {filteredExpenses.map((row) => {
                      const isEditing = editingId === row.id;
                      return (
                        <ExpenseRow
                          key={row.id}
                          row={row}
                          isEditing={isEditing}
                          isFresh={recentlyAddedId === row.id}
                          editTitle={isEditing ? editTitle : ''}
                          editCategory={isEditing ? editCategory : ''}
                          editPaidTo={isEditing ? editPaidTo : ''}
                          editAmount={isEditing ? editAmount : ''}
                          editPayment={isEditing ? editPayment : 'CASH'}
                          onEditTitleChange={setEditTitle}
                          onEditCategoryChange={setEditCategory}
                          onEditPaidToChange={setEditPaidTo}
                          onEditAmountChange={setEditAmount}
                          onEditPaymentChange={setEditPayment}
                          onBeginEdit={beginEdit}
                          onSaveEdit={saveEdit}
                          onCancelEdit={cancelEdit}
                          onDelete={handleDelete}
                        />
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="space-y-2">
                {filteredExpenses.map((row) => {
                  const isEditing = editingId === row.id;
                  return (
                    <ExpenseMobileCard
                      key={row.id}
                      row={row}
                      isEditing={isEditing}
                      isFresh={recentlyAddedId === row.id}
                      editTitle={isEditing ? editTitle : ''}
                      editCategory={isEditing ? editCategory : ''}
                      editPaidTo={isEditing ? editPaidTo : ''}
                      editAmount={isEditing ? editAmount : ''}
                      editPayment={isEditing ? editPayment : 'CASH'}
                      onEditTitleChange={setEditTitle}
                      onEditCategoryChange={setEditCategory}
                      onEditPaidToChange={setEditPaidTo}
                      onEditAmountChange={setEditAmount}
                      onEditPaymentChange={setEditPayment}
                      onBeginEdit={beginEdit}
                      onSaveEdit={saveEdit}
                      onCancelEdit={cancelEdit}
                      onDelete={handleDelete}
                    />
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Column: Revenue vs Expenses & Category Breakdown */}
          <div className="flex min-w-0 flex-col gap-4 bg-[#070A12]/70 p-3.5 sm:p-5 xl:col-span-4">
            {/* Revenue vs Expenses Summary */}
            <div className="rounded-2xl border border-zinc-800/90 bg-[#0A0F1C]/90 p-3.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-black tracking-wider text-zinc-200 uppercase">
                  Revenue vs Expenses
                </h3>
                <span
                  className={`timer-digits text-sm font-black ${
                    periodSummary.netBalance >= 0 ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {periodSummary.netBalance < 0 ? '-' : '+'}
                  {formatInr(Math.abs(periodSummary.netBalance))}
                </span>
              </div>

              <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-emerald-500/25">
                <div
                  className="h-full bg-gradient-to-r from-rose-500 to-orange-500 transition-all duration-300"
                  style={{ width: `${periodSummary.expenseRatioPct}%` }}
                />
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-2.5">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold text-emerald-300 uppercase">
                    <span className="h-2 w-2 rounded-full bg-emerald-400" />
                    <span>Gross Revenue</span>
                  </div>
                  <div className="timer-digits mt-1 text-base font-black text-white">
                    {formatInr(periodSummary.periodRevenue)}
                  </div>
                </div>
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-2.5">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold text-rose-300 uppercase">
                    <span className="h-2 w-2 rounded-full bg-rose-400" />
                    <span>Expenses ({periodSummary.expenseRatioPct}%)</span>
                  </div>
                  <div className="timer-digits mt-1 text-base font-black text-white">
                    {formatInr(periodSummary.expenseTotal)}
                  </div>
                </div>
              </div>
            </div>

            {/* Category Breakdown */}
            <div className="rounded-2xl border border-zinc-800/90 bg-[#0A0F1C]/90 p-3.5">
              <div className="mb-2.5 flex items-center justify-between">
                <h3 className="text-xs font-black tracking-wider text-zinc-200 uppercase">
                  Expenses by Category
                </h3>
                <span className="timer-digits text-[11px] font-bold text-rose-300">
                  {periodSummary.categoryBreakdown.length} categor{periodSummary.categoryBreakdown.length === 1 ? 'y' : 'ies'}
                </span>
              </div>

              {periodSummary.categoryBreakdown.length === 0 ? (
                <p className="py-3 text-center text-xs text-zinc-500">
                  No expenses recorded for {periodLabel.toLowerCase()}.
                </p>
              ) : (
                <div className="space-y-2">
                  {periodSummary.categoryBreakdown.map((item) => {
                    const color = CATEGORY_COLORS[item.category] ?? '#94A3B8';
                    return (
                      <div
                        key={item.category}
                        className="rounded-xl border border-zinc-800/80 bg-[#060912]/90 px-3 py-2 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-full"
                              style={{ backgroundColor: color, boxShadow: `0 0 8px ${color}` }}
                            />
                            <div className="min-w-0">
                              <div className="truncate font-semibold text-white">{item.category}</div>
                              <div className="text-[10px] text-zinc-500">
                                {item.count} entr{item.count === 1 ? 'y' : 'ies'} · {item.sharePct}%
                              </div>
                            </div>
                          </div>
                          <span className="timer-digits shrink-0 font-extrabold text-rose-300">
                            {formatInr(item.total)}
                          </span>
                        </div>
                        <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-zinc-800">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{ width: `${item.sharePct}%`, backgroundColor: color }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Payment Split */}
            <div className="rounded-2xl border border-zinc-800/90 bg-[#0A0F1C]/90 p-3.5">
              <h3 className="mb-2.5 text-xs font-black tracking-wider text-zinc-200 uppercase">
                Payment Breakdown
              </h3>
              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-2">
                  <div className="text-[10px] font-bold text-emerald-300 uppercase">Cash</div>
                  <div className="timer-digits mt-1 font-extrabold text-white">
                    {formatInr(periodSummary.cashTotal)}
                  </div>
                </div>
                <div className="rounded-xl border border-cyan-500/25 bg-cyan-500/10 p-2">
                  <div className="text-[10px] font-bold text-cyan-300 uppercase">UPI</div>
                  <div className="timer-digits mt-1 font-extrabold text-white">
                    {formatInr(periodSummary.upiTotal)}
                  </div>
                </div>
                <div className="rounded-xl border border-purple-500/25 bg-purple-500/10 p-2">
                  <div className="text-[10px] font-bold text-purple-300 uppercase">Card</div>
                  <div className="timer-digits mt-1 font-extrabold text-white">
                    {formatInr(periodSummary.cardTotal)}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});

TotalExpensesView.displayName = 'TotalExpensesView';
