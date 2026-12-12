import React, { useDeferredValue, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Coffee,
  Flag,
  PlaySquare,
  Receipt,
  RotateCcw,
  Search,
  Trash2,
  X
} from 'lucide-react';
import type { RecycleBinEntityType, RecycleBinItem } from '../types';
import { formatInr, formatTimeHM } from '../utils/timer';
import type { ConfirmDialogOptions } from './ui/ConfirmModal';
import type { ToastTone } from './ui/ToastContainer';

type RecycleFilter = 'all' | 'session' | 'booking' | 'cafe_order' | 'expense' | 'menu';

interface RecycleBinViewProps {
  items: RecycleBinItem[];
  onRestore: (recycleId: string) => Promise<RecycleBinItem>;
  onDeleteForever: (recycleId: string) => Promise<void>;
  onEmptyBin: () => Promise<void>;
  onBackToDashboard: () => void;
  onNotify: (message: string, tone?: ToastTone) => void;
  onConfirm: (options: ConfirmDialogOptions) => Promise<boolean>;
}

const dateFormatter = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  year: 'numeric'
});

const TYPE_META: Record<
  RecycleBinEntityType,
  { label: string; badgeClass: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  session: {
    label: 'Session',
    badgeClass: 'border-cyan-500/40 bg-cyan-500/12 text-cyan-300',
    Icon: PlaySquare
  },
  booking: {
    label: 'Booking',
    badgeClass: 'border-orange-500/40 bg-orange-500/12 text-orange-300',
    Icon: Flag
  },
  cafe_order: {
    label: 'Cafe Order',
    badgeClass: 'border-amber-500/40 bg-amber-500/12 text-amber-300',
    Icon: Coffee
  },
  expense: {
    label: 'Expense',
    badgeClass: 'border-rose-500/40 bg-rose-500/12 text-rose-300',
    Icon: Receipt
  },
  admin_expense: {
    label: 'Admin Expense',
    badgeClass: 'border-amber-500/40 bg-amber-500/12 text-amber-300',
    Icon: Receipt
  },
  cafe_category: {
    label: 'Cafe Category',
    badgeClass: 'border-purple-500/40 bg-purple-500/12 text-purple-300',
    Icon: Coffee
  },
  cafe_menu_item: {
    label: 'Menu Item',
    badgeClass: 'border-purple-500/40 bg-purple-500/12 text-purple-300',
    Icon: Coffee
  }
};

function matchesFilter(item: RecycleBinItem, filter: RecycleFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'expense') {
    return item.entity_type === 'expense' || item.entity_type === 'admin_expense';
  }
  if (filter === 'menu') {
    return item.entity_type === 'cafe_category' || item.entity_type === 'cafe_menu_item';
  }
  return item.entity_type === filter;
}

export const RecycleBinView: React.FC<RecycleBinViewProps> = React.memo(({
  items,
  onRestore,
  onDeleteForever,
  onEmptyBin,
  onBackToDashboard,
  onNotify,
  onConfirm
}) => {
  const [filter, setFilter] = useState<RecycleFilter>('all');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [emptying, setEmptying] = useState(false);
  const deferredSearch = useDeferredValue(search);

  const counts = useMemo(() => {
    const map: Record<RecycleFilter, number> = {
      all: items.length,
      session: 0,
      booking: 0,
      cafe_order: 0,
      expense: 0,
      menu: 0
    };
    for (const item of items) {
      if (item.entity_type === 'session') map.session += 1;
      else if (item.entity_type === 'booking') map.booking += 1;
      else if (item.entity_type === 'cafe_order') map.cafe_order += 1;
      else if (item.entity_type === 'expense' || item.entity_type === 'admin_expense') map.expense += 1;
      else map.menu += 1;
    }
    return map;
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    return items.filter((item) => {
      if (!matchesFilter(item, filter)) return false;
      if (!q) return true;
      return (
        item.code.toLowerCase().includes(q) ||
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q)
      );
    });
  }, [items, filter, deferredSearch]);

  const handleRestoreClick = async (item: RecycleBinItem) => {
    setBusyId(item.id);
    try {
      await onRestore(item.id);
      onNotify(`Restored ${item.code} (${item.title}).`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to restore item.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteForeverClick = async (item: RecycleBinItem) => {
    const confirmed = await onConfirm({
      title: 'Delete Permanently?',
      message: `Permanently remove "${item.code} — ${item.title}" from the Recycle Bin? This cannot be undone.`,
      confirmLabel: 'Delete Forever',
      tone: 'danger'
    });
    if (!confirmed) return;

    setBusyId(item.id);
    try {
      await onDeleteForever(item.id);
      onNotify(`Permanently deleted ${item.code}.`, 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to delete item.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleEmptyBinClick = async () => {
    if (items.length === 0) return;
    const confirmed = await onConfirm({
      title: 'Empty Recycle Bin?',
      message: `Permanently delete all ${items.length} item${items.length === 1 ? '' : 's'} in the Recycle Bin? This cannot be undone.`,
      confirmLabel: 'Empty Bin',
      tone: 'danger'
    });
    if (!confirmed) return;

    setEmptying(true);
    try {
      await onEmptyBin();
      onNotify('Recycle Bin emptied.', 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to empty Recycle Bin.', 'error');
    } finally {
      setEmptying(false);
    }
  };

  const filterTabs: Array<{ id: RecycleFilter; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'session', label: 'Sessions' },
    { id: 'booking', label: 'Bookings' },
    { id: 'cafe_order', label: 'Cafe Orders' },
    { id: 'expense', label: 'Expenses' },
    { id: 'menu', label: 'Cafe Menu' }
  ];

  return (
    <div className="mx-auto w-full max-w-5xl space-y-4 sm:space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-xs font-black tracking-[0.2em] text-orange-400 uppercase">
            <Trash2 className="h-4 w-4" />
            <span>Admin Recovery Center</span>
          </div>
          <div className="mt-1 flex items-center gap-2.5">
            <h2 className="text-2xl font-black tracking-tight text-white">Recycle Bin</h2>
            <span className="timer-digits rounded-full border border-zinc-700 bg-zinc-900 px-2.5 py-0.5 text-xs font-bold text-zinc-300">
              {items.length} {items.length === 1 ? 'Item' : 'Items'}
            </span>
          </div>
          <p className="mt-1 text-xs text-zinc-400">
            Deleted sessions, bookings, cafe orders, expenses, and menu items are stored here so
            admins can restore or permanently delete them.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onBackToDashboard}
            title="Lock Admin & return to Dashboard"
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-zinc-700 bg-[#0A0E18] px-3.5 py-2 text-xs font-bold text-zinc-200 transition hover:border-zinc-500 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Dashboard</span>
          </button>

          <button
            type="button"
            disabled={items.length === 0 || emptying}
            onClick={() => void handleEmptyBinClick()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-red-500/45 bg-red-500/12 px-3.5 py-2 text-xs font-extrabold tracking-wide text-red-300 uppercase transition hover:bg-red-500/25 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>{emptying ? 'Emptying...' : 'Empty Recycle Bin'}</span>
          </button>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="rounded-2xl border border-zinc-700/70 bg-[#0A0E18]/92 p-3.5 space-y-3 sm:p-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            {filterTabs.map((tab) => {
              const isActive = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                    isActive
                      ? 'border-orange-500/60 bg-orange-500/20 text-orange-200 shadow-sm'
                      : 'border-zinc-800 bg-[#060911] text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`timer-digits rounded-full px-1.5 py-0.2 text-[10px] font-black ${
                      isActive ? 'bg-orange-500/30 text-orange-100' : 'bg-zinc-800 text-zinc-400'
                    }`}
                  >
                    {counts[tab.id]}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full md:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search deleted items..."
              className="w-full rounded-xl border border-zinc-700 bg-[#060911] py-2 pr-8 pl-8 text-xs font-medium text-white placeholder-zinc-500 outline-none focus:border-orange-500"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear search"
                className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded p-0.5 text-zinc-400 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Items List */}
      {filteredItems.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-zinc-800/80 bg-[#0A0E18]/85 px-6 py-14 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-zinc-800 bg-[#060911] text-zinc-500">
            <Trash2 className="h-5 w-5" />
          </div>
          <h3 className="mt-3 text-sm font-bold text-zinc-200">
            {items.length === 0 ? 'Recycle Bin is Empty' : 'No Matching Deleted Items'}
          </h3>
          <p className="mt-1 max-w-sm text-xs text-zinc-500">
            {items.length === 0
              ? 'Any deleted sessions, bookings, cafe orders, expenses, or menu items will appear here for recovery.'
              : 'Try clearing your search query or switching category filters.'}
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredItems.map((item) => {
            const meta = TYPE_META[item.entity_type];
            const TypeIcon = meta.Icon;
            const isBusy = busyId === item.id || emptying;
            return (
              <div
                key={item.id}
                className="flex flex-col gap-3 rounded-2xl border border-zinc-800/90 bg-[#0A0E18]/92 px-4 py-3.5 transition hover:border-zinc-700 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10px] font-black tracking-wide uppercase ${meta.badgeClass}`}
                    >
                      <TypeIcon className="h-3 w-3" />
                      <span>{meta.label}</span>
                    </span>
                    <span className="timer-digits text-xs font-black text-orange-400">
                      {item.code}
                    </span>
                    <span className="truncate text-sm font-bold text-white">{item.title}</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400">
                    <span className="truncate">{item.subtitle}</span>
                    {item.amount !== undefined && (
                      <span className="timer-digits font-bold text-emerald-400">
                        {formatInr(item.amount)}
                      </span>
                    )}
                    <span className="text-[11px] text-zinc-500">
                      Deleted {dateFormatter.format(item.deleted_at)} at{' '}
                      {formatTimeHM(item.deleted_at)}
                    </span>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleRestoreClick(item)}
                    className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-emerald-500/45 bg-emerald-500/12 px-3 py-2 text-xs font-extrabold text-emerald-300 transition hover:bg-emerald-500/25 disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Restore</span>
                  </button>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleDeleteForeverClick(item)}
                    title="Delete Forever"
                    className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-[#060911] px-3 py-2 text-xs font-bold text-zinc-300 transition hover:border-red-500/55 hover:bg-red-500/12 hover:text-red-300 disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
});

RecycleBinView.displayName = 'RecycleBinView';
