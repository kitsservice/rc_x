import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Coffee,
  CreditCard,
  Download,
  Edit3,
  Flag,
  IndianRupee,
  Plus,
  Search,
  Smartphone,
  Trash2,
  TrendingUp,
  Wallet,
  X
} from 'lucide-react';
import { buildMergedRcRecords, hubStore, subscribeStoreChanges } from '../services/hubStore';
import type {
  BookingRecord,
  CafeMenuCategory,
  CafePaymentMethod,
  CafeRevenueRecord,
  DateFilterPreset,
  RacingType,
  SessionRecord
} from '../types';
import { DEFAULT_CAFE_MENU } from '../utils/cafeMenu';
import { useIsDesktop } from '../utils/clock';
import {
  formatDateTime,
  formatInr,
  formatLocalDateKey,
  formatTimeHM,
  getDateRangeBounds,
  isValidNumericInput
} from '../utils/timer';
import type { ConfirmDialogOptions } from './ui/ConfirmModal';
import { RevenueCharts } from './ui/RevenueCharts';
import { ThemedSelect, type SelectOption } from './ui/ThemedSelect';
import type { ToastTone } from './ui/ToastContainer';

interface CafeRevenueViewProps {
  isActive?: boolean;
  activeSessions: SessionRecord[];
  allSessions: SessionRecord[];
  racingTypes: RacingType[];
  cafeMenu?: CafeMenuCategory[];
  onNotify: (message: string, tone?: ToastTone) => void;
  onConfirm: (options: ConfirmDialogOptions) => Promise<boolean>;
}

function buildMenuLookup(cafeMenu?: CafeMenuCategory[]): {
  categoryNames: string[];
  itemsByCategory: Record<string, Array<{ name: string; price?: number }>>;
} {
  if (cafeMenu && cafeMenu.length > 0) {
    const activeCategories = cafeMenu.filter((c) => c.is_active === 1);
    const itemsByCategory: Record<string, Array<{ name: string; price?: number }>> = {};
    for (const cat of activeCategories) {
      itemsByCategory[cat.name] = cat.items
        .filter((i) => i.is_active === 1)
        .map((i) => ({ name: i.name, price: i.price }));
    }
    return {
      categoryNames: activeCategories.map((c) => c.name),
      itemsByCategory
    };
  }

  const itemsByCategory: Record<string, Array<{ name: string; price?: number }>> = {};
  for (const cat of DEFAULT_CAFE_MENU) {
    itemsByCategory[cat.name] = cat.items.map((name) => ({ name }));
  }
  return {
    categoryNames: DEFAULT_CAFE_MENU.map((c) => c.name),
    itemsByCategory
  };
}

interface CafeItemInputProps {
  menuItems: readonly string[];
  value: string;
  onChange: (value: string) => void;
  className: string;
  compact?: boolean;
  placeholder?: string;
}

const CafeItemInput: React.FC<CafeItemInputProps> = ({
  menuItems,
  value,
  onChange,
  className,
  compact = false,
  placeholder = 'Enter item name'
}) => {
  if (menuItems.length === 0) {
    return (
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={className}
      />
    );
  }

  const options =
    value && !menuItems.includes(value) ? [value, ...menuItems] : menuItems;

  return (
    <ThemedSelect
      value={value}
      options={options.map((item) => ({ value: item, label: item }))}
      placeholder="Select cafe item"
      onChange={onChange}
      size={compact ? 'xs' : 'md'}
      accent="orange"
    />
  );
};

const PAYMENT_METHODS: Array<{ value: CafePaymentMethod; label: string }> = [
  { value: 'CASH', label: 'Cash' },
  { value: 'UPI', label: 'UPI' },
  { value: 'CARD', label: 'Card' }
];

const PAYMENT_OPTIONS: readonly SelectOption[] = PAYMENT_METHODS.map((pm) => ({
  value: pm.value,
  label: pm.label
}));

const PAYMENT_FILTER_OPTIONS: readonly SelectOption[] = [
  { value: 'ALL', label: 'All Pay' },
  { value: 'CASH', label: 'Cash', dotColor: '#34d399' },
  { value: 'UPI', label: 'UPI', dotColor: '#22d3ee' },
  { value: 'CARD', label: 'Card', dotColor: '#a855f7' }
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

interface CafeOrderFormProps {
  categoryNames: string[];
  itemsByCategory: Record<string, Array<{ name: string; price?: number }>>;
  externalError: string | null;
  onClearExternalError: () => void;
  onOrderCreated: (createdId: number) => Promise<void>;
}

const CafeOrderForm: React.FC<CafeOrderFormProps> = React.memo(({
  categoryNames,
  itemsByCategory,
  externalError,
  onClearExternalError,
  onOrderCreated
}) => {
  const [itemName, setItemName] = useState('');
  const [category, setCategory] = useState<string>(categoryNames[0] ?? '');
  const [quantity, setQuantity] = useState('1');
  const [unitPrice, setUnitPrice] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<CafePaymentMethod>('CASH');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (categoryNames.length === 0) return;
    if (!category || !categoryNames.includes(category)) {
      setCategory(categoryNames[0]);
      setItemName('');
    }
  }, [categoryNames, category]);

  const currentCategoryItems = useMemo(
    () => itemsByCategory[category] ?? [],
    [itemsByCategory, category]
  );

  const currentItemNames = useMemo(
    () => currentCategoryItems.map((i) => i.name),
    [currentCategoryItems]
  );

  const previewTotal = useMemo(() => {
    const q = Number.parseInt(quantity || '0', 10);
    const p = Number.parseFloat(unitPrice || '0');
    if (!Number.isFinite(q) || !Number.isFinite(p) || q < 1 || p < 0) return 0;
    return Math.round(q * p * 100) / 100;
  }, [quantity, unitPrice]);

  const handleCategoryChange = (nextCategory: string) => {
    const prevItemNames = (itemsByCategory[category] ?? []).map((i) => i.name);
    const nextItems = itemsByCategory[nextCategory] ?? [];
    const nextItemNames = nextItems.map((i) => i.name);
    setCategory(nextCategory);
    if (nextItemNames.length > 0) {
      setItemName((prev) => (nextItemNames.includes(prev) ? prev : ''));
    } else if (prevItemNames.includes(itemName)) {
      setItemName('');
    }
  };

  const handleItemChange = (nextItem: string) => {
    setItemName(nextItem);
    const matched = currentCategoryItems.find((i) => i.name === nextItem);
    if (matched?.price !== undefined) {
      setUnitPrice(String(matched.price));
    }
  };

  const handleAddCafeOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    onClearExternalError();

    const parsedQty = Number.parseInt(quantity || '0', 10);
    const parsedPrice = Number.parseFloat(unitPrice || '');

    if (!category.trim()) {
      setFormError('Please select a category.');
      return;
    }
    if (!itemName.trim()) {
      setFormError(
        currentItemNames.length > 0
          ? 'Please select a cafe item.'
          : 'Please enter the cafe item name.'
      );
      return;
    }
    if (!Number.isInteger(parsedQty) || parsedQty < 1 || parsedQty > 999) {
      setFormError('Quantity must be between 1 and 999.');
      return;
    }
    if (!unitPrice.trim() || !Number.isFinite(parsedPrice) || parsedPrice < 0) {
      setFormError('Please enter a valid unit price.');
      return;
    }

    setSubmitting(true);
    try {
      const created = await hubStore.addCafeOrder({
        item_name: itemName.trim(),
        category,
        customer_name: 'Walk-in',
        quantity: parsedQty,
        unit_price: parsedPrice,
        payment_method: paymentMethod
      });
      setItemName('');
      setQuantity('1');
      setUnitPrice('');
      await onOrderCreated(created.id);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save cafe entry.');
    } finally {
      setSubmitting(false);
    }
  };

  const displayError = formError ?? externalError;

  return (
    <form
      onSubmit={(e) => void handleAddCafeOrder(e)}
      className="border-b border-zinc-800/80 bg-[#0B101B]/95 px-3.5 py-3 sm:px-5"
    >
      {displayError && (
        <div className="mb-2.5 flex items-center gap-2 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{displayError}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-12 lg:items-end">
        <div className="lg:col-span-3">
          <label className="mb-1 block text-[11px] font-bold tracking-wider text-orange-300 uppercase">
            Category *
          </label>
          <ThemedSelect
            value={category}
            options={categoryNames.map((c) => ({ value: c, label: c }))}
            placeholder="Select category"
            onChange={handleCategoryChange}
            size="md"
            accent="orange"
          />
        </div>

        <div className="lg:col-span-4">
          <label className="mb-1 block text-[11px] font-bold tracking-wider text-zinc-300 uppercase">
            Cafe Item *
          </label>
          <CafeItemInput
            menuItems={currentItemNames}
            value={itemName}
            onChange={handleItemChange}
            className="w-full rounded-xl border border-zinc-700/90 bg-[#060912] px-3 py-2.5 text-sm font-semibold text-white placeholder-zinc-500 outline-none transition hover:border-orange-500/60 focus:border-orange-500"
          />
        </div>

        <div className="grid grid-cols-2 gap-2 lg:col-span-2">
          <div>
            <label className="mb-1 block text-[11px] font-bold tracking-wider text-zinc-300 uppercase">
              Qty
            </label>
            <input
              type="text"
              inputMode="numeric"
              value={quantity}
              onChange={(e) => {
                if (isValidNumericInput(e.target.value, false)) setQuantity(e.target.value);
              }}
              className="timer-digits w-full rounded-xl border border-zinc-700/90 bg-[#060912] px-2.5 py-2.5 text-sm font-bold text-white outline-none transition focus:border-orange-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-bold tracking-wider text-zinc-300 uppercase">
              Price (₹) *
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={unitPrice}
              onChange={(e) => {
                if (isValidNumericInput(e.target.value, true)) setUnitPrice(e.target.value);
              }}
              placeholder="0"
              className="timer-digits w-full rounded-xl border border-zinc-700/90 bg-[#060912] px-2.5 py-2.5 text-sm font-bold text-white placeholder-zinc-500 outline-none transition focus:border-orange-500"
            />
          </div>
        </div>

        <div className="lg:col-span-1">
          <label className="mb-1 block text-[11px] font-bold tracking-wider text-zinc-300 uppercase">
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

        <div className="lg:col-span-2">
          <button
            type="submit"
            disabled={submitting}
            className="btn-gamified flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#FF7A18] to-[#EA580C] px-3 py-2.5 text-xs font-extrabold tracking-wide text-white uppercase shadow-lg shadow-orange-600/30 hover:brightness-110 disabled:opacity-60"
          >
            <Plus className="h-4 w-4 stroke-[2.75]" />
            <span>
              Add Sale {previewTotal > 0 ? `(${formatInr(previewTotal)})` : ''}
            </span>
          </button>
        </div>
      </div>
    </form>
  );
});

CafeOrderForm.displayName = 'CafeOrderForm';

interface CafeOrderItemProps {
  row: CafeRevenueRecord;
  categoryNames: string[];
  editMenuItems: string[];
  isEditing: boolean;
  isFresh: boolean;
  editItem: string;
  editCategory: string;
  editCustomer: string;
  editQty: string;
  editPrice: string;
  editPayment: CafePaymentMethod;
  onEditItemChange: (v: string) => void;
  onEditCategoryChange: (v: string) => void;
  onEditCustomerChange: (v: string) => void;
  onEditQtyChange: (v: string) => void;
  onEditPriceChange: (v: string) => void;
  onEditPaymentChange: (v: CafePaymentMethod) => void;
  onBeginEdit: (row: CafeRevenueRecord) => void;
  onSaveEdit: (row: CafeRevenueRecord) => void;
  onCancelEdit: () => void;
  onDelete: (row: CafeRevenueRecord) => void;
}

const CafeOrderRow: React.FC<CafeOrderItemProps> = React.memo(({
  row,
  categoryNames,
  editMenuItems,
  isEditing,
  isFresh,
  editItem,
  editCategory,
  editCustomer,
  editQty,
  editPrice,
  editPayment,
  onEditItemChange,
  onEditCategoryChange,
  onEditCustomerChange,
  onEditQtyChange,
  onEditPriceChange,
  onEditPaymentChange,
  onBeginEdit,
  onSaveEdit,
  onCancelEdit,
  onDelete
}) => (
  <tr className={`transition hover:bg-white/[0.03] ${isFresh ? 'animate-row-spawn' : ''}`}>
    <td className="timer-digits whitespace-nowrap py-2.5 pr-2 font-bold text-zinc-400">
      {row.entry_code}
    </td>
    <td className="py-2.5 pr-2">
      {isEditing ? (
        <div className="flex flex-col gap-1">
          <ThemedSelect
            value={editCategory}
            options={(editCategory && !categoryNames.includes(editCategory)
              ? [editCategory, ...categoryNames]
              : categoryNames
            ).map((c) => ({ value: c, label: c }))}
            placeholder="Select category"
            onChange={onEditCategoryChange}
            size="xs"
            accent="orange"
          />
          <CafeItemInput
            menuItems={editMenuItems}
            value={editItem}
            onChange={onEditItemChange}
            compact
            className="w-full rounded-lg border border-zinc-600 bg-[#0A0E18] px-2 py-1 text-xs font-semibold text-white outline-none focus:border-orange-500"
          />
        </div>
      ) : (
        <div className="space-y-0.5">
          {row.category && (
            <span className="inline-block rounded-md border border-orange-500/35 bg-orange-500/15 px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-orange-300 uppercase">
              {row.category}
            </span>
          )}
          <div className="text-[13px] font-semibold text-white">
            {row.item_name}
          </div>
        </div>
      )}
    </td>
    <td className="py-2.5 pr-2 text-zinc-300">
      {isEditing ? (
        <input
          type="text"
          value={editCustomer}
          onChange={(e) => onEditCustomerChange(e.target.value)}
          className="w-24 rounded-lg border border-zinc-600 bg-[#0A0E18] px-2 py-1 text-xs text-white outline-none"
        />
      ) : (
        row.customer_name
      )}
    </td>
    <td className="timer-digits whitespace-nowrap py-2.5 pr-2 text-zinc-300">
      {isEditing ? (
        <div className="flex items-center gap-1">
          <input
            type="text"
            inputMode="numeric"
            value={editQty}
            onChange={(e) => {
              if (isValidNumericInput(e.target.value, false)) onEditQtyChange(e.target.value);
            }}
            className="w-11 rounded-lg border border-zinc-600 bg-[#0A0E18] px-1.5 py-1 text-xs text-white outline-none"
          />
          <span>×</span>
          <input
            type="text"
            inputMode="decimal"
            value={editPrice}
            onChange={(e) => {
              if (isValidNumericInput(e.target.value, true)) onEditPriceChange(e.target.value);
            }}
            className="w-16 rounded-lg border border-zinc-600 bg-[#0A0E18] px-1.5 py-1 text-xs text-white outline-none"
          />
        </div>
      ) : (
        `${row.quantity} × ${formatInr(row.unit_price, false)}`
      )}
    </td>
    <td className="timer-digits whitespace-nowrap py-2.5 pr-2 font-extrabold text-emerald-400">
      {formatInr(row.total_amount)}
    </td>
    <td className="whitespace-nowrap py-2.5 pr-2">
      {isEditing ? (
        <div className="w-24">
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
    <td className="timer-digits whitespace-nowrap py-2.5 pr-2 text-[11px] text-zinc-400">
      {formatDateTime(row.recorded_at)}
    </td>
    <td className="py-2.5 text-right">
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
              className="cursor-pointer rounded-lg border border-zinc-700/80 bg-zinc-900 p-1.5 text-zinc-300 hover:border-orange-500/50 hover:text-orange-300"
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

CafeOrderRow.displayName = 'CafeOrderRow';

const CafeOrderMobileCard: React.FC<CafeOrderItemProps> = React.memo(({
  row,
  categoryNames,
  editMenuItems,
  isEditing,
  editItem,
  editCategory,
  editQty,
  editPrice,
  editPayment,
  onEditItemChange,
  onEditCategoryChange,
  onEditQtyChange,
  onEditPriceChange,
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
            options={(editCategory && !categoryNames.includes(editCategory)
              ? [editCategory, ...categoryNames]
              : categoryNames
            ).map((c) => ({ value: c, label: c }))}
            placeholder="Select category"
            onChange={onEditCategoryChange}
            size="xs"
            accent="orange"
          />
          <CafeItemInput
            menuItems={editMenuItems}
            value={editItem}
            onChange={onEditItemChange}
            compact
            className="rounded-lg border border-zinc-600 bg-[#0A0E18] px-2.5 py-1.5 text-xs font-semibold text-white outline-none focus:border-orange-500"
          />
        </div>
        <div className="grid grid-cols-3 gap-2">
          <input
            type="text"
            inputMode="numeric"
            value={editQty}
            onChange={(e) => {
              if (isValidNumericInput(e.target.value, false)) onEditQtyChange(e.target.value);
            }}
            className="timer-digits rounded-lg border border-zinc-600 bg-[#0A0E18] px-2 py-1.5 text-xs text-white outline-none"
          />
          <input
            type="text"
            inputMode="decimal"
            value={editPrice}
            onChange={(e) => {
              if (isValidNumericInput(e.target.value, true)) onEditPriceChange(e.target.value);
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
                {row.entry_code}
              </span>
              {row.category && (
                <span className="rounded-md border border-orange-500/35 bg-orange-500/15 px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-orange-300 uppercase">
                  {row.category}
                </span>
              )}
              <span className="truncate text-[13px] font-semibold text-white">
                {row.item_name}
              </span>
            </div>
            <div className="mt-1 text-[11px] font-semibold text-zinc-400">
              {row.customer_name} · {formatTimeHM(row.recorded_at)}
            </div>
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
          <span className="timer-digits text-zinc-300">
            {row.quantity} × {formatInr(row.unit_price, false)}
          </span>
          <span className="timer-digits font-extrabold text-emerald-400">
            {formatInr(row.total_amount)}
          </span>
        </div>
      </>
    )}
  </div>
));

CafeOrderMobileCard.displayName = 'CafeOrderMobileCard';

export const CafeRevenueView: React.FC<CafeRevenueViewProps> = React.memo(({
  isActive = true,
  activeSessions,
  allSessions,
  racingTypes,
  cafeMenu,
  onNotify,
  onConfirm
}) => {
  const isDesktop = useIsDesktop();
  const { categoryNames, itemsByCategory } = useMemo(
    () => buildMenuLookup(cafeMenu),
    [cafeMenu]
  );
  const [cafeOrders, setCafeOrders] = useState<CafeRevenueRecord[]>([]);
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [actionError, setActionError] = useState<string | null>(null);
  const [recentlyAddedId, setRecentlyAddedId] = useState<number | null>(null);

  // Filter & Export State
  const [datePreset, setDatePreset] = useState<DateFilterPreset>('today');
  const [customDate, setCustomDate] = useState<string>(() => formatLocalDateKey());
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [paymentFilter, setPaymentFilter] = useState<'ALL' | CafePaymentMethod>('ALL');

  // Inline Edit State
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editItem, setEditItem] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editCustomer, setEditCustomer] = useState('');
  const [editQty, setEditQty] = useState('1');
  const [editPrice, setEditPrice] = useState('');
  const [editPayment, setEditPayment] = useState<CafePaymentMethod>('CASH');

  const recentTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (recentTimerRef.current !== null) window.clearTimeout(recentTimerRef.current);
    };
  }, []);

  const loadData = useCallback(async () => {
    const [orders, bookingList] = await Promise.all([
      hubStore.getCafeOrders(),
      hubStore.getBookings()
    ]);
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
    () => buildMergedRcRecords(bookings, mergedSessions).sort((a, b) => b.timeMs - a.timeMs),
    [bookings, mergedSessions]
  );

  const trackColorMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of racingTypes) {
      map.set(t.name.toLowerCase(), t.accent_color || '#FF7A18');
    }
    return map;
  }, [racingTypes]);

  // Today's Totals (independent of filter)
  const todayStats = useMemo(() => {
    const { startMs, endMs } = getDateRangeBounds('today');
    let cafeToday = 0;
    let cafeCountToday = 0;
    for (const c of cafeOrders) {
      if (c.recorded_at >= startMs && c.recorded_at < endMs) {
        cafeToday += c.total_amount;
        cafeCountToday += 1;
      }
    }
    let rcToday = 0;
    let rcCountToday = 0;
    for (const r of rcEntries) {
      if (r.timeMs >= startMs && r.timeMs < endMs) {
        rcToday += r.rate;
        rcCountToday += 1;
      }
    }
    return {
      cafeToday,
      cafeCountToday,
      rcToday,
      rcCountToday,
      combinedToday: cafeToday + rcToday
    };
  }, [cafeOrders, rcEntries]);

  // Filtered Period Bounds & Entries
  const { startMs: filterStart, endMs: filterEnd } = useMemo(
    () => getDateRangeBounds(datePreset, customDate),
    [datePreset, customDate]
  );

  const filteredCafeOrders = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    return cafeOrders.filter((c) => {
      if (c.recorded_at < filterStart || c.recorded_at >= filterEnd) return false;
      if (paymentFilter !== 'ALL' && c.payment_method !== paymentFilter) return false;
      if (q) {
        const hay = `${c.entry_code} ${c.item_name} ${c.category} ${c.customer_name}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [cafeOrders, filterStart, filterEnd, paymentFilter, deferredSearch]);

  const filteredRcEntries = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    return rcEntries.filter((r) => {
      if (r.timeMs < filterStart || r.timeMs >= filterEnd) return false;
      if (paymentFilter !== 'ALL' && r.paymentMethod !== paymentFilter) return false;
      if (q) {
        const hay = `${r.code} ${r.customer} ${r.paymentMethod ?? ''} ${r.track}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rcEntries, filterStart, filterEnd, paymentFilter, deferredSearch]);

  const periodSummary = useMemo(() => {
    let cafeTotal = 0;
    let cashTotal = 0;
    let upiTotal = 0;
    let cardTotal = 0;
    for (const c of filteredCafeOrders) {
      cafeTotal += c.total_amount;
      if (c.payment_method === 'CASH') cashTotal += c.total_amount;
      else if (c.payment_method === 'UPI') upiTotal += c.total_amount;
      else cardTotal += c.total_amount;
    }

    let rcTotal = 0;
    let rcCashTotal = 0;
    let rcUpiTotal = 0;
    let rcCardTotal = 0;
    const trackMap = new Map<string, { count: number; total: number }>();
    for (const r of filteredRcEntries) {
      rcTotal += r.rate;
      if (r.paymentMethod === 'CASH') rcCashTotal += r.rate;
      else if (r.paymentMethod === 'UPI') rcUpiTotal += r.rate;
      else if (r.paymentMethod === 'CARD') rcCardTotal += r.rate;
      const cur = trackMap.get(r.track) ?? { count: 0, total: 0 };
      cur.count += 1;
      cur.total += r.rate;
      trackMap.set(r.track, cur);
    }

    const trackBreakdown = Array.from(trackMap.entries())
      .map(([track, data]) => ({ track, ...data }))
      .sort((a, b) => b.total - a.total);

    const combinedTotal = cafeTotal + rcTotal;
    const cafeSharePct = combinedTotal > 0 ? Math.round((cafeTotal / combinedTotal) * 100) : 0;
    const rcSharePct = combinedTotal > 0 ? 100 - cafeSharePct : 0;

    return {
      cafeTotal,
      cashTotal,
      upiTotal,
      cardTotal,
      rcTotal,
      rcCashTotal,
      rcUpiTotal,
      rcCardTotal,
      combinedTotal,
      cafeSharePct,
      rcSharePct,
      trackBreakdown
    };
  }, [filteredCafeOrders, filteredRcEntries]);

  const clearActionError = useCallback(() => setActionError(null), []);

  const handleOrderCreated = useCallback(
    async (createdId: number) => {
      setRecentlyAddedId(createdId);
      if (recentTimerRef.current !== null) window.clearTimeout(recentTimerRef.current);
      recentTimerRef.current = window.setTimeout(() => {
        setRecentlyAddedId((prev) => (prev === createdId ? null : prev));
      }, 2000);
      await loadData();
    },
    [loadData]
  );

  const beginEdit = useCallback((row: CafeRevenueRecord) => {
    setActionError(null);
    setEditingId(row.id);
    setEditItem(row.item_name);
    setEditCategory(row.category);
    setEditCustomer(row.customer_name);
    setEditQty(String(row.quantity));
    setEditPrice(String(row.unit_price));
    setEditPayment(row.payment_method);
  }, []);

  const handleEditCategoryChange = useCallback(
    (nextCategory: string) => {
      const nextItems = (itemsByCategory[nextCategory] ?? []).map((i) => i.name);
      setEditCategory(nextCategory);
      if (nextItems.length > 0) {
        setEditItem((prev) => (nextItems.includes(prev) ? prev : ''));
      }
    },
    [itemsByCategory]
  );

  const activeEditMenuItems = useMemo(
    () => (itemsByCategory[editCategory] ?? []).map((i) => i.name),
    [itemsByCategory, editCategory]
  );

  const cancelEdit = useCallback(() => {
    setEditingId(null);
  }, []);

  const saveEdit = useCallback(async (row: CafeRevenueRecord) => {
    setActionError(null);
    const parsedQty = Number.parseInt(editQty || '0', 10);
    const parsedPrice = Number.parseFloat(editPrice || '');
    try {
      await hubStore.updateCafeOrder({
        id: row.id,
        item_name: editItem,
        category: editCategory,
        customer_name: editCustomer,
        quantity: parsedQty,
        unit_price: parsedPrice,
        payment_method: editPayment,
        recorded_at: row.recorded_at
      });
      setEditingId(null);
      await loadData();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update cafe entry.');
    }
  }, [editItem, editCategory, editCustomer, editQty, editPrice, editPayment, loadData]);

  const handleDelete = useCallback(
    async (row: CafeRevenueRecord) => {
      const ok = await onConfirm({
        title: 'Delete Cafe Sale?',
        message: `Delete ${row.entry_code} (${row.item_name} · ${formatInr(row.total_amount)})?`,
        confirmLabel: 'Delete Sale'
      });
      if (!ok) return;
      setActionError(null);
      await hubStore.deleteCafeOrder(row.id);
      setEditingId((prev) => (prev === row.id ? null : prev));
      await loadData();
      onNotify(`Deleted cafe entry ${row.entry_code}.`, 'info');
    },
    [loadData, onConfirm, onNotify]
  );

  const handleExportExcel = () => {
    const res = hubStore.exportCombinedRevenueExcel({
      preset: datePreset,
      customDate
    });
    onNotify(
      `Exported ${res.filename} · Combined ${formatInr(res.combinedTotal)}`,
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
      {/* Top Revenue KPI Cards */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        <div className="animate-card-spawn hud-corner-frame relative overflow-hidden rounded-2xl border border-amber-500/45 bg-gradient-to-br from-[#231509]/92 via-[#121622]/92 to-[#090D16]/95 px-3.5 py-3 shadow-lg">
          <div className="checkered-overlay pointer-events-none absolute inset-0 opacity-30" />
          <div className="relative z-10 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="truncate text-[11px] font-medium text-amber-200/80">
                Today&apos;s Combined Revenue
              </div>
              <div className="timer-digits mt-1 text-xl font-black text-white sm:text-2xl">
                {formatInr(todayStats.combinedToday)}
              </div>
              <div className="timer-digits mt-0.5 truncate text-[10px] font-semibold text-zinc-400">
                Cafe {formatInr(todayStats.cafeToday)} · RC {formatInr(todayStats.rcToday)}
              </div>
            </div>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/20 text-amber-400">
              <TrendingUp className="h-5 w-5" />
            </div>
          </div>
        </div>

        <div className="animate-card-spawn hud-corner-frame relative overflow-hidden rounded-2xl border border-orange-500/40 bg-gradient-to-br from-[#1F120A]/92 to-[#090D16]/95 px-3.5 py-3 shadow-lg">
          <div className="checkered-overlay pointer-events-none absolute inset-0 opacity-30" />
          <div className="relative z-10 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="truncate text-[11px] font-medium text-orange-200/80">
                Today&apos;s Cafe Revenue
              </div>
              <div className="timer-digits mt-1 text-xl font-black text-orange-300 sm:text-2xl">
                {formatInr(todayStats.cafeToday)}
              </div>
              <div className="timer-digits mt-0.5 truncate text-[10px] font-semibold text-zinc-400">
                {todayStats.cafeCountToday} order{todayStats.cafeCountToday === 1 ? '' : 's'} today
              </div>
            </div>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-500/20 text-orange-400">
              <Coffee className="h-5 w-5" />
            </div>
          </div>
        </div>

        <div className="animate-card-spawn hud-corner-frame relative overflow-hidden rounded-2xl border border-cyan-500/40 bg-gradient-to-br from-[#0A1B26]/92 to-[#090D16]/95 px-3.5 py-3 shadow-lg">
          <div className="checkered-overlay pointer-events-none absolute inset-0 opacity-30" />
          <div className="relative z-10 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="truncate text-[11px] font-medium text-cyan-200/80">
                Today&apos;s RC Revenue
              </div>
              <div className="timer-digits mt-1 text-xl font-black text-cyan-300 sm:text-2xl">
                {formatInr(todayStats.rcToday)}
              </div>
              <div className="timer-digits mt-0.5 truncate text-[10px] font-semibold text-zinc-400">
                {todayStats.rcCountToday} RC record{todayStats.rcCountToday === 1 ? '' : 's'} today
              </div>
            </div>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-cyan-500/20 text-cyan-400">
              <Flag className="h-5 w-5" />
            </div>
          </div>
        </div>

        <div className="animate-card-spawn hud-corner-frame relative overflow-hidden rounded-2xl border border-emerald-500/40 bg-gradient-to-br from-[#091F19]/92 to-[#090D16]/95 px-3.5 py-3 shadow-lg">
          <div className="checkered-overlay pointer-events-none absolute inset-0 opacity-30" />
          <div className="relative z-10 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="truncate text-[11px] font-medium text-emerald-200/80">
                {periodLabel} Total
              </div>
              <div className="timer-digits mt-1 text-xl font-black text-emerald-300 sm:text-2xl">
                {formatInr(periodSummary.combinedTotal)}
              </div>
              <div className="timer-digits mt-0.5 truncate text-[10px] font-semibold text-zinc-400">
                Cafe {periodSummary.cafeSharePct}% · RC {periodSummary.rcSharePct}%
              </div>
            </div>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-400">
              <IndianRupee className="h-5 w-5" />
            </div>
          </div>
        </div>
      </div>

      {/* Main Cafe & Combined Revenue Panel */}
      <div className="hud-corner-frame relative overflow-hidden rounded-2xl border border-orange-500/40 bg-[#090D16]/92 shadow-[0_0_34px_-12px_rgba(255,107,0,0.35)]">
        <div className="h-1 w-full bg-gradient-to-r from-[#FF7A18] via-amber-400 to-[#00F0FF]" />

        {/* Header & Filter Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/80 px-3.5 py-3 sm:px-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-orange-500/40 bg-orange-500/20 text-orange-400">
              <Coffee className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-black tracking-wide text-white uppercase sm:text-base">
                Cafe&apos;s Revenue &amp; Combined Ledger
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
                      ? 'bg-orange-500 text-white shadow'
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
                className="timer-digits rounded-xl border border-zinc-700 bg-[#060912] px-2.5 py-1.5 text-xs font-semibold text-zinc-100 outline-none focus:border-orange-500"
              />
            )}

            <button
              type="button"
              onClick={handleExportExcel}
              title="Download Combined Cafe + RC Revenue Excel (.xlsx)"
              className="btn-gamified inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#0EA5E9] to-[#2563EB] px-3 py-1.5 text-xs font-extrabold text-white shadow shadow-sky-600/30 hover:brightness-110"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export Excel</span>
            </button>
          </div>
        </div>

        {/* Quick Cafe Sale Entry Form */}
        <CafeOrderForm
          categoryNames={categoryNames}
          itemsByCategory={itemsByCategory}
          externalError={actionError}
          onClearExternalError={clearActionError}
          onOrderCreated={handleOrderCreated}
        />

        {/* Combined Content Grid: Cafe Entries + RC Racing Revenue Summary */}
        <div className="grid grid-cols-1 divide-y divide-zinc-800/80 lg:grid-cols-12 lg:divide-x lg:divide-y-0">
          {/* Cafe Revenue Entries (Left 8 cols) */}
          <div className="flex flex-col p-3.5 sm:p-5 lg:col-span-8">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-xs font-black tracking-wider text-zinc-200 uppercase">
                  Cafe Sales ({filteredCafeOrders.length})
                </h3>
                <span className="timer-digits rounded-full border border-orange-500/40 bg-orange-500/15 px-2.5 py-0.5 text-[11px] font-bold text-orange-300">
                  {formatInr(periodSummary.cafeTotal)}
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
                    placeholder="Search item or customer..."
                    className="w-44 rounded-xl border border-zinc-800 bg-[#060912] py-1.5 pr-2.5 pl-8 text-xs text-white placeholder-zinc-500 outline-none focus:border-orange-500 sm:w-52"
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

            {filteredCafeOrders.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-zinc-800 bg-[#060912]/60 py-10 text-center">
                <Coffee className="h-8 w-8 text-zinc-600" />
                <p className="mt-2 text-xs font-semibold text-zinc-300">
                  No cafe sales recorded for this filter.
                </p>
                <p className="mt-1 text-[11px] text-zinc-500">
                  Use the form above to log drinks, snacks, or meals.
                </p>
              </div>
            ) : isDesktop ? (
              /* Desktop Table */
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-zinc-800 text-[11px] font-bold tracking-wider text-zinc-300 uppercase">
                      <th className="py-2 pr-2">Code</th>
                      <th className="py-2 pr-2">Category &amp; Item</th>
                      <th className="py-2 pr-2">Customer</th>
                      <th className="py-2 pr-2">Qty × Price</th>
                      <th className="py-2 pr-2">Total</th>
                      <th className="py-2 pr-2">Pay</th>
                      <th className="py-2 pr-2">Time</th>
                      <th className="py-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/60">
                    {filteredCafeOrders.map((row) => {
                      const isEditing = editingId === row.id;
                      return (
                        <CafeOrderRow
                          key={row.id}
                          row={row}
                          categoryNames={categoryNames}
                          editMenuItems={isEditing ? activeEditMenuItems : []}
                          isEditing={isEditing}
                          isFresh={recentlyAddedId === row.id}
                          editItem={isEditing ? editItem : ''}
                          editCategory={isEditing ? editCategory : ''}
                          editCustomer={isEditing ? editCustomer : ''}
                          editQty={isEditing ? editQty : '1'}
                          editPrice={isEditing ? editPrice : ''}
                          editPayment={isEditing ? editPayment : 'CASH'}
                          onEditItemChange={setEditItem}
                          onEditCategoryChange={handleEditCategoryChange}
                          onEditCustomerChange={setEditCustomer}
                          onEditQtyChange={setEditQty}
                          onEditPriceChange={setEditPrice}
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
              /* Mobile Cards */
              <div className="space-y-2">
                {filteredCafeOrders.map((row) => {
                  const isEditing = editingId === row.id;
                  return (
                    <CafeOrderMobileCard
                      key={row.id}
                      row={row}
                      categoryNames={categoryNames}
                      editMenuItems={isEditing ? activeEditMenuItems : []}
                      isEditing={isEditing}
                      isFresh={recentlyAddedId === row.id}
                      editItem={isEditing ? editItem : ''}
                      editCategory={isEditing ? editCategory : ''}
                      editCustomer={isEditing ? editCustomer : ''}
                      editQty={isEditing ? editQty : '1'}
                      editPrice={isEditing ? editPrice : ''}
                      editPayment={isEditing ? editPayment : 'CASH'}
                      onEditItemChange={setEditItem}
                      onEditCategoryChange={handleEditCategoryChange}
                      onEditCustomerChange={setEditCustomer}
                      onEditQtyChange={setEditQty}
                      onEditPriceChange={setEditPrice}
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

          {/* Combined Split & RC Racing Revenue Summary (Right 4 cols) */}
          <div className="flex flex-col gap-4 bg-[#070A12]/70 p-3.5 sm:p-5 lg:col-span-4">
            {/* Revenue Split Visual */}
            <div className="rounded-2xl border border-zinc-800/90 bg-[#0A0F1C]/90 p-3.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-black tracking-wider text-zinc-200 uppercase">
                  Combined Revenue Split
                </h3>
                <span className="timer-digits text-sm font-black text-emerald-400">
                  {formatInr(periodSummary.combinedTotal)}
                </span>
              </div>

              <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-zinc-800">
                {periodSummary.combinedTotal > 0 ? (
                  <div className="flex h-full w-full">
                    <div
                      className="h-full bg-gradient-to-r from-[#FF7A18] to-amber-400 transition-all duration-300"
                      style={{ width: `${periodSummary.cafeSharePct}%` }}
                    />
                    <div
                      className="h-full bg-gradient-to-r from-cyan-400 to-sky-500 transition-all duration-300"
                      style={{ width: `${periodSummary.rcSharePct}%` }}
                    />
                  </div>
                ) : null}
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-xl border border-orange-500/30 bg-orange-500/10 p-2.5">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold text-orange-300 uppercase">
                    <span className="h-2 w-2 rounded-full bg-orange-400" />
                    <span>Cafe ({periodSummary.cafeSharePct}%)</span>
                  </div>
                  <div className="timer-digits mt-1 text-base font-black text-white">
                    {formatInr(periodSummary.cafeTotal)}
                  </div>
                </div>
                <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/10 p-2.5">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold text-cyan-300 uppercase">
                    <span className="h-2 w-2 rounded-full bg-cyan-400" />
                    <span>RC Track ({periodSummary.rcSharePct}%)</span>
                  </div>
                  <div className="timer-digits mt-1 text-base font-black text-white">
                    {formatInr(periodSummary.rcTotal)}
                  </div>
                </div>
              </div>
            </div>

            {/* RC Track Revenue Breakdown */}
            <div className="rounded-2xl border border-zinc-800/90 bg-[#0A0F1C]/90 p-3.5">
              <div className="mb-2.5 flex items-center justify-between">
                <h3 className="text-xs font-black tracking-wider text-zinc-200 uppercase">
                  RC Racing Revenue Summary
                </h3>
                <span className="timer-digits text-[11px] font-bold text-cyan-300">
                  {filteredRcEntries.length} session{filteredRcEntries.length === 1 ? '' : 's'}
                </span>
              </div>
              <div className="timer-digits mb-2.5 text-[11px] text-zinc-400">
                Cash {formatInr(periodSummary.rcCashTotal)} · UPI {formatInr(periodSummary.rcUpiTotal)} · Card {formatInr(periodSummary.rcCardTotal)}
              </div>

              {periodSummary.trackBreakdown.length === 0 ? (
                <p className="py-3 text-center text-xs text-zinc-500">
                  No RC racing revenue records for {periodLabel.toLowerCase()}.
                </p>
              ) : (
                <div className="space-y-2">
                  {periodSummary.trackBreakdown.map((item) => {
                    const color = trackColorMap.get(item.track.toLowerCase()) ?? '#00D4FF';
                    return (
                      <div
                        key={item.track}
                        className="flex items-center justify-between rounded-xl border border-zinc-800/80 bg-[#060912]/90 px-3 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: color, boxShadow: `0 0 8px ${color}` }}
                          />
                          <div>
                            <div className="font-semibold text-white">{item.track}</div>
                            <div className="text-[10px] text-zinc-500">
                              {item.count} record{item.count === 1 ? '' : 's'}
                            </div>
                          </div>
                        </div>
                        <span className="timer-digits font-extrabold text-cyan-300">
                          {formatInr(item.total)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Recent RC Sessions Contributing to Revenue */}
            {filteredRcEntries.length > 0 && (
              <div className="rounded-2xl border border-zinc-800/90 bg-[#0A0F1C]/90 p-3.5">
                <h3 className="mb-2 text-xs font-black tracking-wider text-zinc-200 uppercase">
                  Latest RC Track Entries
                </h3>
                <div className="max-h-52 space-y-1.5 overflow-y-auto pr-1">
                  {filteredRcEntries.slice(0, 12).map((entry) => (
                    <div
                      key={entry.key}
                      className="flex items-center justify-between gap-2 rounded-lg border border-zinc-800/60 bg-[#060912]/80 px-2.5 py-1.5 text-[11px]"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-zinc-100">
                          <span className="timer-digits mr-1.5 text-zinc-500">{entry.code}</span>
                          {entry.customer}
                        </div>
                        <div className="truncate text-[10px] text-zinc-500">
                          {entry.track} · {formatTimeHM(entry.timeMs)}
                          {entry.paymentMethod ? ` · ${entry.paymentMethod}` : ''}
                        </div>
                      </div>
                      <span className="timer-digits shrink-0 font-bold text-emerald-400">
                        {formatInr(entry.rate)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Visual Revenue Analytics Charts */}
      <RevenueCharts
        cafeOrders={cafeOrders}
        rcEntries={rcEntries}
        filteredCafeOrders={filteredCafeOrders}
        filteredRcEntries={filteredRcEntries}
        periodLabel={periodLabel}
      />
    </div>
  );
});

CafeRevenueView.displayName = 'CafeRevenueView';
