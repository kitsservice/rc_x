import type {
  ApplicationSettings,
  BookingInput,
  BookingRecord,
  CafeMenuCategory,
  CafeMenuItem,
  CafePaymentMethod,
  CafeRevenueInput,
  CafeRevenueRecord,
  CarInput,
  CreateSessionInput,
  CustomerRecord,
  DashboardStats,
  DateFilterPreset,
  ExpenseInput,
  ExpenseRecord,
  HistoryFilterInput,
  PauseInterval,
  RacingCar,
  RacingType,
  RacingTypeInput,
  RecycleBinItem,
  SessionRecord,
  SettingsUpdateInput,
  StartupRecoveryResult
} from '../types';
import { DEFAULT_CAFE_MENU } from '../utils/cafeMenu';
import { DEFAULT_RACING_TRACKS } from '../utils/cars';
import { hashAdminPin, isValidAdminPinFormat, verifyAdminPin } from '../utils/auth';
import {
  downloadExcelWorkbook,
  excelDateCell,
  excelDateTimeCell,
  excelTimeCell,
  type ExcelCellValue
} from '../utils/excel';
import { formatLocalDateKey, formatTimeShort, getDateRangeBounds } from '../utils/timer';
import {
  allocateNextId,
  deleteEntityDoc,
  getCloudSyncStatus,
  initFirestoreSync,
  subscribeCloudSyncStatus,
  subscribeStoreChanges,
  upsertEntityDoc,
  upsertRecycleBinDoc,
  upsertSettingsDoc,
  type CloudSyncStatus,
  type LocalStorageAdapter,
  type SeqCounters
} from './firestoreSync';

export type { CloudSyncStatus };
export { getCloudSyncStatus, subscribeCloudSyncStatus, subscribeStoreChanges };

const KEYS = {
  cars: 'rc_hub_v1_cars',
  types: 'rc_hub_v1_types',
  customers: 'rc_hub_v1_customers',
  sessions: 'rc_hub_v1_sessions',
  bookings: 'rc_hub_v1_bookings',
  cafeOrders: 'rc_hub_v1_cafe_orders',
  cafeMenu: 'rc_hub_v1_cafe_menu',
  expenses: 'rc_hub_v1_expenses',
  adminExpenses: 'rc_hub_v1_admin_expenses',
  settings: 'rc_hub_v1_settings',
  recycleBin: 'rc_hub_v1_recycle_bin',
  seq: 'rc_hub_v1_seq'
} as const;

const memoryCache = new Map<string, unknown>();
const recycleBinListeners = new Set<() => void>();
let isSeeded = false;
let typesHydratedFromCloud = false;

export function subscribeRecycleBinChanges(listener: () => void): () => void {
  recycleBinListeners.add(listener);
  return () => {
    recycleBinListeners.delete(listener);
  };
}

function emitRecycleBinChange(): void {
  for (const listener of recycleBinListeners) {
    listener();
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', () => {
    memoryCache.clear();
    isSeeded = false;
  });
}

const STATUS_RANK: Record<SessionRecord['status'], number> = {
  RUNNING: 0,
  PAUSED: 1,
  COMPLETED: 2,
  STOPPED: 3
};

function pushToRecycleBin(entry: Omit<RecycleBinItem, 'id' | 'deleted_at'>): RecycleBinItem {
  const existing = readJson<RecycleBinItem[]>(KEYS.recycleBin, []);
  const item: RecycleBinItem = {
    ...entry,
    id: `${entry.entity_type}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    deleted_at: Date.now()
  };
  const next = [item, ...existing].slice(0, 500);
  writeJson(KEYS.recycleBin, next);
  upsertRecycleBinDoc(next);
  emitRecycleBinChange();
  return item;
}

function nowIso(): string {
  return new Date().toISOString();
}

export interface ExcelDateFilter {
  preset?: DateFilterPreset;
  customDate?: string;
}

interface ResolvedExcelDateRange {
  startMs: number;
  endMs: number;
  fileLabel: string;
  sheetLabel: string;
}

function resolveExcelDateRange(
  dateOrFilter: string | ExcelDateFilter | undefined,
  defaultPreset: DateFilterPreset
): ResolvedExcelDateRange {
  if (typeof dateOrFilter === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateOrFilter)) {
    const { startMs, endMs } = getLocalDayBounds(dateOrFilter);
    return { startMs, endMs, fileLabel: dateOrFilter, sheetLabel: dateOrFilter };
  }

  const filterObj =
    typeof dateOrFilter === 'object' && dateOrFilter !== null ? dateOrFilter : undefined;
  const preset: DateFilterPreset = filterObj?.preset ?? defaultPreset;

  if (preset === 'today') {
    const key = formatLocalDateKey(Date.now());
    const { startMs, endMs } = getLocalDayBounds(key);
    return { startMs, endMs, fileLabel: key, sheetLabel: key };
  }
  if (preset === 'yesterday') {
    const now = new Date();
    const key = formatLocalDateKey(
      new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1).getTime()
    );
    const { startMs, endMs } = getLocalDayBounds(key);
    return { startMs, endMs, fileLabel: key, sheetLabel: key };
  }
  if (preset === 'custom') {
    const custom = filterObj?.customDate;
    const key =
      custom && /^\d{4}-\d{2}-\d{2}$/.test(custom) ? custom : formatLocalDateKey(Date.now());
    const { startMs, endMs } = getLocalDayBounds(key);
    return { startMs, endMs, fileLabel: key, sheetLabel: key };
  }
  if (preset === 'last7days') {
    const { startMs, endMs } = getDateRangeBounds('last7days');
    const startKey = formatLocalDateKey(startMs);
    const endKey = formatLocalDateKey(Date.now());
    return {
      startMs,
      endMs,
      fileLabel: `${startKey}_to_${endKey}`,
      sheetLabel: 'Last 7 Days'
    };
  }

  return {
    startMs: 0,
    endMs: Infinity,
    fileLabel: 'all-time',
    sheetLabel: 'All Dates'
  };
}

function readJson<T>(key: string, fallback: T): T {
  if (memoryCache.has(key)) {
    return memoryCache.get(key) as T;
  }
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as T;
    memoryCache.set(key, parsed);
    return parsed;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    memoryCache.set(key, value);
  } catch (err) {
    if (err instanceof DOMException && err.name === 'QuotaExceededError') {
      throw new Error('Browser storage is full. Please export a backup or empty the Recycle Bin.');
    }
    throw err;
  }
}

function getLocalDayBounds(dateStr: string): { startMs: number; endMs: number } {
  const [y, m, d] = dateStr.split('-').map(Number);
  return {
    startMs: new Date(y, m - 1, d, 0, 0, 0, 0).getTime(),
    endMs: new Date(y, m - 1, d + 1, 0, 0, 0, 0).getTime()
  };
}

function ensureSeeded(): void {
  if (isSeeded && window.localStorage.getItem(KEYS.seq) !== null) return;
  if (isSeeded) {
    memoryCache.clear();
    isSeeded = false;
  }

  const existingCars = readJson<RacingCar[] | null>(KEYS.cars, null);
  const existingTypes = readJson<RacingType[] | null>(KEYS.types, null);
  const existingSettings = readJson<ApplicationSettings | null>(KEYS.settings, null);
  const existingSeq = readJson<SeqCounters | null>(KEYS.seq, null);

  const stamp = nowIso();
  let carCount = existingSeq?.car ?? 0;
  let typeCount = existingSeq?.type ?? 0;

  if (!existingCars || existingCars.length === 0) {
    const defaults: Array<[string, string, string, string]> = [
      ['RC Car 01', 'RC-01', 'Traxxas Slash 4x4 Brushless', './assets/rc-car-orange.jpg'],
      ['RC Car 02', 'RC-02', 'Arrma Senton 3S BLX', './assets/rc-car-blue.jpg'],
      ['RC Car 03', 'RC-03', 'Yokomo YD-2 Drift Spec', './assets/rc-car-red.jpg'],
      ['RC Car 04', 'RC-04', 'Tamiya TT-02 Track Edition', './assets/rc-car-yellow.jpg'],
      ['RC Car 05', 'RC-05', 'Losi Tenacity DB Pro', './assets/rc-car-green.jpg'],
      ['RC Car 06', 'RC-06', 'Axial SCX10 III Crawler', './assets/rc-car-pink.jpg']
    ];
    const seededCars: RacingCar[] = defaults.map(([name, car_code, model, image_url], idx) => ({
      id: idx + 1,
      name,
      car_code,
      model,
      status: idx === 3 ? 'MAINTENANCE' : 'AVAILABLE',
      image_url,
      created_at: stamp,
      updated_at: stamp
    }));
    writeJson(KEYS.cars, seededCars);
    carCount = seededCars.length;
  }

  const hasNewTracks =
    typesHydratedFromCloud ||
    (Array.isArray(existingTypes) &&
      existingTypes.some((t) => t.name === 'Big Builders') &&
      existingTypes.some((t) => t.name === 'Construction'));

  if (!existingTypes || existingTypes.length === 0 || !hasNewTracks) {
    const seededTypes: RacingType[] = DEFAULT_RACING_TRACKS.map((track, idx) => ({
      id: idx + 1,
      name: track.name,
      description: track.description,
      default_duration_minutes: track.defaultMins,
      default_rate: track.defaultRate,
      accent_color: track.color,
      is_active: 1,
      created_at: stamp,
      updated_at: stamp
    }));
    writeJson(KEYS.types, seededTypes);
    typeCount = seededTypes.length;
  }

  if (!existingSettings) {
    writeJson<ApplicationSettings>(KEYS.settings, {
      id: 1,
      business_name: 'RC X FACTOR',
      business_tagline: 'THE ULTIMATE RC RACING CLUB',
      logo_data_url: '',
      alert_sound: 'race_horn',
      alert_volume: 0.85,
      warning_threshold_seconds: 60,
      updated_at: stamp
    });
  }

  if (!readJson<CustomerRecord[] | null>(KEYS.customers, null)) {
    writeJson<CustomerRecord[]>(KEYS.customers, []);
  }
  if (!readJson<SessionRecord[] | null>(KEYS.sessions, null)) {
    writeJson<SessionRecord[]>(KEYS.sessions, []);
  }
  if (!readJson<CafeRevenueRecord[] | null>(KEYS.cafeOrders, null)) {
    writeJson<CafeRevenueRecord[]>(KEYS.cafeOrders, []);
  }
  if (!readJson<ExpenseRecord[] | null>(KEYS.expenses, null)) {
    writeJson<ExpenseRecord[]>(KEYS.expenses, []);
  }
  if (!readJson<ExpenseRecord[] | null>(KEYS.adminExpenses, null)) {
    writeJson<ExpenseRecord[]>(KEYS.adminExpenses, []);
  }
  if (!readJson<RecycleBinItem[] | null>(KEYS.recycleBin, null)) {
    writeJson<RecycleBinItem[]>(KEYS.recycleBin, []);
  }
  const existingCafeMenu = readJson<CafeMenuCategory[] | null>(KEYS.cafeMenu, null);
  let cafeCategoryCount = existingSeq?.cafeCategory ?? 0;
  let cafeMenuItemCount = existingSeq?.cafeMenuItem ?? 0;
  if (!existingCafeMenu || existingCafeMenu.length === 0) {
    let nextItemId = 1;
    const seededCafeMenu: CafeMenuCategory[] = DEFAULT_CAFE_MENU.map((cat, idx) => ({
      id: idx + 1,
      name: cat.name,
      is_active: 1,
      items: cat.items.map((itemName) => ({
        id: nextItemId++,
        name: itemName,
        is_active: 1,
        created_at: stamp,
        updated_at: stamp
      })),
      created_at: stamp,
      updated_at: stamp
    }));
    writeJson(KEYS.cafeMenu, seededCafeMenu);
    cafeCategoryCount = seededCafeMenu.length;
    cafeMenuItemCount = nextItemId - 1;
  }
  if (!existingSeq) {
    writeJson<SeqCounters>(KEYS.seq, {
      car: carCount,
      type: typeCount,
      customer: 0,
      session: 0,
      cafeCategory: cafeCategoryCount,
      cafeMenuItem: cafeMenuItemCount
    });
  } else if (
    existingSeq.cafeCategory === undefined ||
    existingSeq.cafeMenuItem === undefined
  ) {
    writeJson<SeqCounters>(KEYS.seq, {
      ...existingSeq,
      cafeCategory: existingSeq.cafeCategory ?? cafeCategoryCount,
      cafeMenuItem: existingSeq.cafeMenuItem ?? cafeMenuItemCount
    });
  }
  isSeeded = true;
}

const syncAdapter: LocalStorageAdapter = {
  readCars: () => readJson<RacingCar[]>(KEYS.cars, []),
  writeCars: (items) => writeJson(KEYS.cars, items),
  readTypes: () => readJson<RacingType[]>(KEYS.types, []),
  writeTypes: (items) => {
    typesHydratedFromCloud = true;
    writeJson(KEYS.types, items);
  },
  readCustomers: () => readJson<CustomerRecord[]>(KEYS.customers, []),
  writeCustomers: (items) => writeJson(KEYS.customers, items),
  readSessions: () => readJson<SessionRecord[]>(KEYS.sessions, []),
  writeSessions: (items) => writeJson(KEYS.sessions, items),
  readBookings: () => readJson<BookingRecord[]>(KEYS.bookings, []),
  writeBookings: (items) => writeJson(KEYS.bookings, items),
  readCafeOrders: () => readJson<CafeRevenueRecord[]>(KEYS.cafeOrders, []),
  writeCafeOrders: (items) => writeJson(KEYS.cafeOrders, items),
  readCafeMenu: () => readJson<CafeMenuCategory[]>(KEYS.cafeMenu, []),
  writeCafeMenu: (items) => writeJson(KEYS.cafeMenu, items),
  readExpenses: () => readJson<ExpenseRecord[]>(KEYS.expenses, []),
  writeExpenses: (items) => writeJson(KEYS.expenses, items),
  readAdminExpenses: () => readJson<ExpenseRecord[]>(KEYS.adminExpenses, []),
  writeAdminExpenses: (items) => writeJson(KEYS.adminExpenses, items),
  readSettings: () => readJson<ApplicationSettings | null>(KEYS.settings, null),
  writeSettings: (settings) => writeJson(KEYS.settings, settings),
  readRecycleBin: () => readJson<RecycleBinItem[]>(KEYS.recycleBin, []),
  writeRecycleBin: (items) => writeJson(KEYS.recycleBin, items),
  readSeq: () => readJson<SeqCounters | null>(KEYS.seq, null),
  writeSeq: (seq) => writeJson(KEYS.seq, seq),
  ensureSeeded
};

async function nextId(field: keyof SeqCounters): Promise<number> {
  return allocateNextId(field, syncAdapter);
}

function parsePauseHistory(raw: string): PauseInterval[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PauseInterval[]) : [];
  } catch {
    return [];
  }
}

function getAllSessions(): SessionRecord[] {
  ensureSeeded();
  return readJson<SessionRecord[]>(KEYS.sessions, []);
}

function saveAllSessions(sessions: SessionRecord[]): void {
  writeJson(KEYS.sessions, sessions);
}

function syncLinkedBookingStatus(sessionId: number, status: BookingRecord['status']): void {
  const bookings = readJson<BookingRecord[]>(KEYS.bookings, []);
  let changed = false;
  const changedBookings: BookingRecord[] = [];
  const updated = bookings.map((b) => {
    if (b.session_id === sessionId && b.status !== status) {
      changed = true;
      const nextBooking = { ...b, status, updated_at: nowIso() };
      changedBookings.push(nextBooking);
      return nextBooking;
    }
    return b;
  });
  if (changed) {
    writeJson(KEYS.bookings, updated);
    for (const b of changedBookings) {
      upsertEntityDoc('bookings', b);
    }
  }
}

function validateBookingInput(input: BookingInput): {
  customer_name: string;
  mobile_no?: string;
  track_type: string;
  time_minutes: number;
  rate: number;
  payment_method?: CafePaymentMethod;
} {
  const customer_name = input.customer_name.trim();
  const track_type = input.track_type.trim();
  const rawMobile = input.mobile_no !== undefined ? input.mobile_no.trim() : undefined;
  if (!customer_name) throw new Error('Name is required.');
  if (rawMobile && !/^[+\d\s()-]{5,20}$/.test(rawMobile)) {
    throw new Error('Mobile No must be 5 to 20 phone characters.');
  }
  if (!track_type) throw new Error('Type RC Track is required.');
  if (!Number.isFinite(input.time_minutes) || input.time_minutes < 1 || input.time_minutes > 480) {
    throw new Error('Time must be between 1 and 480 minutes.');
  }
  if (!Number.isFinite(input.rate) || input.rate < 0) {
    throw new Error('Rate must be 0 or greater.');
  }
  if (
    input.payment_method !== undefined &&
    input.payment_method !== 'CASH' &&
    input.payment_method !== 'UPI' &&
    input.payment_method !== 'CARD'
  ) {
    throw new Error('Payment mode must be Cash, UPI, or Card.');
  }
  return {
    customer_name,
    mobile_no: rawMobile || undefined,
    track_type,
    time_minutes: Math.round(input.time_minutes),
    rate: Math.round(input.rate * 100) / 100,
    payment_method: input.payment_method
  };
}

function validateCafeRevenueInput(input: CafeRevenueInput): {
  item_name: string;
  category: string;
  customer_name: string;
  quantity: number;
  unit_price: number;
  total_amount: number;
  payment_method: CafeRevenueInput['payment_method'];
  notes: string;
  recorded_at: number;
} {
  const item_name = input.item_name.trim();
  const category = input.category.trim();
  const customer_name = (input.customer_name ?? '').trim() || 'Walk-in';
  const notes = (input.notes ?? '').trim();
  if (!item_name) throw new Error('Item name is required.');
  if (!Number.isFinite(input.quantity) || input.quantity < 1 || input.quantity > 999) {
    throw new Error('Quantity must be between 1 and 999.');
  }
  if (!Number.isFinite(input.unit_price) || input.unit_price < 0) {
    throw new Error('Price must be 0 or greater.');
  }
  const quantity = Math.round(input.quantity);
  const unit_price = Math.round(input.unit_price * 100) / 100;
  const total_amount = Math.round(quantity * unit_price * 100) / 100;
  const recorded_at =
    input.recorded_at && Number.isFinite(input.recorded_at) ? input.recorded_at : Date.now();

  return {
    item_name,
    category,
    customer_name,
    quantity,
    unit_price,
    total_amount,
    payment_method: input.payment_method,
    notes,
    recorded_at
  };
}

function validateExpenseInput(input: ExpenseInput): {
  title: string;
  category: string;
  paid_to: string;
  amount: number;
  payment_method: ExpenseInput['payment_method'];
  notes: string;
  recorded_at: number;
} {
  const title = input.title.trim();
  const category = input.category.trim();
  const paid_to = (input.paid_to ?? '').trim() || 'General';
  const notes = (input.notes ?? '').trim();
  if (!title) throw new Error('Expense title is required.');
  if (!category) throw new Error('Expense category is required.');
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    throw new Error('Expense amount must be greater than 0.');
  }
  const amount = Math.round(input.amount * 100) / 100;
  const recorded_at =
    input.recorded_at && Number.isFinite(input.recorded_at) ? input.recorded_at : Date.now();

  return {
    title,
    category,
    paid_to,
    amount,
    payment_method: input.payment_method,
    notes,
    recorded_at
  };
}

function listExpenseRecords(storageKey: string): ExpenseRecord[] {
  ensureSeeded();
  const list = readJson<ExpenseRecord[]>(storageKey, []);
  return [...list].sort((a, b) => b.recorded_at - a.recorded_at || b.id - a.id);
}

async function createExpenseRecord(
  storageKey: string,
  colKey: 'expenses' | 'adminExpenses',
  seqField: 'expense' | 'adminExpense',
  codePrefix: string,
  input: ExpenseInput
): Promise<ExpenseRecord> {
  ensureSeeded();
  const validated = validateExpenseInput(input);
  const list = readJson<ExpenseRecord[]>(storageKey, []);
  const newId = await nextId(seqField);
  const stamp = nowIso();
  const created: ExpenseRecord = {
    id: newId,
    expense_code: `${codePrefix}${String(newId).padStart(3, '0')}`,
    ...validated,
    created_at: stamp,
    updated_at: stamp
  };
  writeJson(storageKey, [...list, created]);
  upsertEntityDoc(colKey, created);
  return created;
}

function updateExpenseRecord(
  storageKey: string,
  colKey: 'expenses' | 'adminExpenses',
  input: ExpenseInput
): ExpenseRecord {
  if (!input.id) throw new Error('Expense ID is required.');
  const validated = validateExpenseInput(input);
  const list = [...readJson<ExpenseRecord[]>(storageKey, [])];
  const idx = list.findIndex((e) => e.id === input.id);
  if (idx === -1) throw new Error('Expense record not found.');

  const updated: ExpenseRecord = {
    ...list[idx],
    ...validated,
    recorded_at: input.recorded_at ?? list[idx].recorded_at,
    updated_at: nowIso()
  };
  list[idx] = updated;
  writeJson(storageKey, list);
  upsertEntityDoc(colKey, updated);
  return updated;
}

function deleteExpenseRecord(
  storageKey: string,
  colKey: 'expenses' | 'adminExpenses',
  recycleType: 'expense' | 'admin_expense',
  id: number
): void {
  ensureSeeded();
  const list = readJson<ExpenseRecord[]>(storageKey, []);
  const target = list.find((e) => e.id === id);
  writeJson(
    storageKey,
    list.filter((e) => e.id !== id)
  );
  deleteEntityDoc(colKey, id);
  if (target) {
    pushToRecycleBin({
      entity_type: recycleType,
      code: target.expense_code,
      title: target.title,
      subtitle: `${target.category}${target.paid_to ? ` • Paid to ${target.paid_to}` : ''} • ${target.payment_method}`,
      amount: target.amount,
      payload: {
        type: recycleType,
        expense: target
      }
    });
  }
}

function computeTodaySessionPlayedMs(s: SessionRecord, currentMs: number): number {
  const allocatedMs = s.allocated_seconds * 1000;
  if (s.status === 'COMPLETED') {
    return allocatedMs;
  }
  const ref =
    s.status === 'STOPPED'
      ? (s.ended_at ?? currentMs)
      : s.status === 'PAUSED'
        ? (s.paused_at ?? currentMs)
        : currentMs;
  return Math.max(0, Math.min(allocatedMs, ref - s.started_at - s.total_paused_ms));
}

export interface MergedRcRecord {
  key: string;
  code: string;
  customer: string;
  mobileNo: string;
  track: string;
  minutes: number;
  rate: number;
  paymentMethod?: CafePaymentMethod;
  car: string;
  startTime: string;
  endTime: string;
  startedAtMs: number | null;
  endedAtMs: number | null;
  status: string;
  timeMs: number;
}

/**
 * Deduplicates linked bookings and sessions into a unified RC record list
 * so views and Excel exports share identical revenue and minute totals.
 */
export function buildMergedRcRecords(
  bookings: BookingRecord[],
  sessions: SessionRecord[]
): MergedRcRecord[] {
  const sessionById = new Map<number, SessionRecord>();
  for (let i = 0; i < sessions.length; i++) {
    sessionById.set(sessions[i].id, sessions[i]);
  }

  const linkedSessionIds = new Set<number>();
  const records: MergedRcRecord[] = [];

  for (let i = 0; i < bookings.length; i++) {
    const b = bookings[i];
    const linked = b.session_id ? sessionById.get(b.session_id) : undefined;
    if (linked) linkedSessionIds.add(linked.id);
    const parsedCreated = Date.parse(b.created_at);
    const timeMs = linked
      ? linked.started_at
      : Number.isFinite(parsedCreated)
        ? parsedCreated
        : 0;
    records.push({
      key: `b-${b.id}`,
      code: linked ? linked.session_code : b.booking_code,
      customer: b.customer_name,
      mobileNo: b.mobile_no ?? linked?.mobile_no ?? '',
      track: linked ? linked.racing_type_name : b.track_type,
      minutes: linked ? linked.allocated_minutes : b.time_minutes,
      rate: linked?.rate ?? b.rate,
      paymentMethod: b.payment_method ?? linked?.payment_method,
      car: linked?.car_name ?? '',
      startTime: linked ? formatTimeShort(linked.started_at) : '',
      endTime: linked?.ended_at ? formatTimeShort(linked.ended_at) : '',
      startedAtMs: linked ? linked.started_at : null,
      endedAtMs: linked?.ended_at ?? null,
      status: linked ? linked.status : b.status,
      timeMs
    });
  }

  for (let i = 0; i < sessions.length; i++) {
    const s = sessions[i];
    if (linkedSessionIds.has(s.id)) continue;
    records.push({
      key: `s-${s.id}`,
      code: s.session_code,
      customer: s.customer_name,
      mobileNo: s.mobile_no ?? '',
      track: s.racing_type_name,
      minutes: s.allocated_minutes,
      rate: s.rate ?? 0,
      paymentMethod: s.payment_method,
      car: s.car_name,
      startTime: formatTimeShort(s.started_at),
      endTime: s.ended_at ? formatTimeShort(s.ended_at) : '',
      startedAtMs: s.started_at,
      endedAtMs: s.ended_at ?? null,
      status: s.status,
      timeMs: s.started_at
    });
  }

  return records;
}

export function filterSessionHistory(
  sessions: SessionRecord[],
  filter: HistoryFilterInput
): SessionRecord[] {
  const search = (filter.search || '').trim().toLowerCase();
  const hasDateFilter = Boolean(filter.datePreset && filter.datePreset !== 'all');
  const { startMs, endMs } = hasDateFilter
    ? getDateRangeBounds(filter.datePreset, filter.customDate)
    : { startMs: 0, endMs: Infinity };

  return sessions.filter((s) => {
    if (filter.status && filter.status !== 'ALL' && s.status !== filter.status) {
      return false;
    }
    if (search) {
      const hay = `${s.session_code} ${s.customer_name} ${s.mobile_no ?? ''} ${s.payment_method ?? ''} ${s.car_name} ${s.car_code} ${s.racing_type_name}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    if (hasDateFilter && (s.started_at < startMs || s.started_at >= endMs)) {
      return false;
    }
    return true;
  });
}

export const hubStore = {
  async recoverStartup(): Promise<StartupRecoveryResult> {
    await initFirestoreSync(syncAdapter);
    ensureSeeded();
    const now = Date.now();
    const rawSessions = getAllSessions();
    const isDemoSession = (s: SessionRecord) =>
      (s.customer_id === 101 && s.customer_name === 'Rahul Kumar') ||
      (s.customer_id === 102 && s.customer_name === 'Priya Sharma') ||
      (s.customer_id === 103 && s.customer_name === 'Amit Patel');
    const removedDemos = rawSessions.filter((s) => isDemoSession(s));
    const sessions = rawSessions.filter((s) => !isDemoSession(s));
    const recoveredSessions: SessionRecord[] = [];
    const expiredWhileClosed: SessionRecord[] = [];
    const expiredOnStartup: SessionRecord[] = [];
    let mutated = sessions.length !== rawSessions.length;

    const updated = sessions.map((s) => {
      if (s.status === 'RUNNING') {
        const elapsedMs = Math.max(0, now - s.started_at - s.total_paused_ms);
        const allocatedMs = s.allocated_seconds * 1000;
        if (elapsedMs >= allocatedMs) {
          mutated = true;
          const completed: SessionRecord = {
            ...s,
            status: 'COMPLETED',
            ended_at: s.started_at + allocatedMs + s.total_paused_ms,
            paused_at: null,
            updated_at: nowIso()
          };
          expiredWhileClosed.push(completed);
          expiredOnStartup.push(completed);
          return completed;
        }
        recoveredSessions.push(s);
        return s;
      }
      if (s.status === 'PAUSED') {
        recoveredSessions.push(s);
        return s;
      }
      if (s.status === 'COMPLETED' && s.alert_acknowledged === 0) {
        expiredWhileClosed.push(s);
      }
      return s;
    });

    if (mutated) {
      saveAllSessions(updated);
      for (const d of removedDemos) {
        deleteEntityDoc('sessions', d.id);
      }
      for (const s of expiredOnStartup) {
        upsertEntityDoc('sessions', s);
      }
      for (const s of expiredWhileClosed) {
        syncLinkedBookingStatus(s.id, 'COMPLETED');
      }
    }

    return { recoveredSessions, expiredWhileClosed };
  },

  async getTodayStats(): Promise<DashboardStats> {
    const sessions = getAllSessions();
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const currentMs = Date.now();

    let totalSessionsToday = 0;
    let currentlyPlaying = 0;
    let completedSessionsToday = 0;
    let totalPlayingMsToday = 0;

    for (let i = 0; i < sessions.length; i++) {
      const s = sessions[i];
      if (s.status === 'RUNNING' || s.status === 'PAUSED') {
        currentlyPlaying += 1;
      }
      if (s.started_at >= startOfToday) {
        totalSessionsToday += 1;
        if (s.status === 'COMPLETED') completedSessionsToday += 1;
        totalPlayingMsToday += computeTodaySessionPlayedMs(s, currentMs);
      }
    }

    return {
      totalSessionsToday,
      currentlyPlaying,
      completedSessionsToday,
      totalPlayingMinutesToday: Math.round(totalPlayingMsToday / 60000)
    };
  },

  async getDashboardData(): Promise<{
    stats: DashboardStats;
    sessions: SessionRecord[];
    recentSessions: SessionRecord[];
  }> {
    const sessions = getAllSessions();
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const currentMs = Date.now();

    let totalSessionsToday = 0;
    let currentlyPlaying = 0;
    let completedSessionsToday = 0;
    let totalPlayingMsToday = 0;
    const activeAndUnacked: SessionRecord[] = [];

    for (let i = 0; i < sessions.length; i++) {
      const s = sessions[i];
      if (s.status === 'RUNNING' || s.status === 'PAUSED') {
        currentlyPlaying += 1;
        activeAndUnacked.push(s);
      } else if (s.status === 'COMPLETED' && s.alert_acknowledged === 0) {
        activeAndUnacked.push(s);
      }

      if (s.started_at >= startOfToday) {
        totalSessionsToday += 1;
        if (s.status === 'COMPLETED') completedSessionsToday += 1;
        totalPlayingMsToday += computeTodaySessionPlayedMs(s, currentMs);
      }
    }

    activeAndUnacked.sort(
      (a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status] || a.started_at - b.started_at
    );

    const recentSessions = [...sessions].sort((a, b) => b.started_at - a.started_at);

    return {
      stats: {
        totalSessionsToday,
        currentlyPlaying,
        completedSessionsToday,
        totalPlayingMinutesToday: Math.round(totalPlayingMsToday / 60000)
      },
      sessions: activeAndUnacked,
      recentSessions
    };
  },

  async createSession(input: CreateSessionInput): Promise<SessionRecord> {
    ensureSeeded();
    const customerName = input.customerName.trim();
    if (!customerName) throw new Error('Customer Name is required.');
    if (!Number.isInteger(input.allocatedMinutes) || input.allocatedMinutes < 1 || input.allocatedMinutes > 480) {
      throw new Error('Playing duration must be between 1 and 480 minutes.');
    }

    const cars = readJson<RacingCar[]>(KEYS.cars, []);
    const sessions = getAllSessions();

    let resolvedCarId = 0;
    let resolvedCarName = 'Track Slot';
    let resolvedCarCode = 'SLOT';

    if (input.carId !== undefined && input.carId > 0) {
      const car = cars.find((c) => c.id === input.carId);
      if (!car) throw new Error('Selected RC car was not found.');
      if (car.status !== 'AVAILABLE') {
        throw new Error(`${car.name} is currently ${car.status.toLowerCase()} and cannot start a session.`);
      }
      const activeCar = sessions.find(
        (s) => s.car_id === input.carId && (s.status === 'RUNNING' || s.status === 'PAUSED')
      );
      if (activeCar) {
        throw new Error(`${car.name} is already active in session ${activeCar.session_code}.`);
      }
      resolvedCarId = car.id;
      resolvedCarName = car.name;
      resolvedCarCode = car.car_code;
    } else if (input.carId === undefined) {
      const busyIds = new Set(
        sessions
          .filter((s) => s.status === 'RUNNING' || s.status === 'PAUSED')
          .map((s) => s.car_id)
      );
      const freeCar = cars.find((c) => c.status === 'AVAILABLE' && !busyIds.has(c.id));
      if (freeCar) {
        resolvedCarId = freeCar.id;
        resolvedCarName = freeCar.name;
        resolvedCarCode = freeCar.car_code;
      }
    }

    const types = readJson<RacingType[]>(KEYS.types, []);
    const racingType = types.find((t) => t.id === input.racingTypeId);
    if (!racingType || racingType.is_active !== 1) {
      throw new Error('Selected racing type is unavailable.');
    }

    const mobileNo = (input.mobileNo ?? '').trim() || undefined;
    const customers = [...readJson<CustomerRecord[]>(KEYS.customers, [])];
    const customerIdx = customers.findIndex((c) => c.name.toLowerCase() === customerName.toLowerCase());
    const stamp = nowIso();
    let customer: CustomerRecord;
    if (customerIdx !== -1) {
      customer = {
        ...customers[customerIdx],
        name: customerName,
        mobile_no: mobileNo ?? customers[customerIdx].mobile_no,
        updated_at: stamp
      };
      customers[customerIdx] = customer;
    } else {
      customer = {
        id: await nextId('customer'),
        name: customerName,
        mobile_no: mobileNo,
        created_at: stamp,
        updated_at: stamp
      };
      customers.push(customer);
    }
    writeJson(KEYS.customers, customers);
    upsertEntityDoc('customers', customer);

    const newId = await nextId('session');
    const created: SessionRecord = {
      id: newId,
      session_code: `#S${String(newId).padStart(3, '0')}`,
      customer_id: customer.id,
      customer_name: customer.name,
      mobile_no: mobileNo,
      car_id: resolvedCarId,
      car_name: resolvedCarName,
      car_code: resolvedCarCode,
      racing_type_id: racingType.id,
      racing_type_name: racingType.name,
      racing_type_color: racingType.accent_color,
      allocated_minutes: input.allocatedMinutes,
      allocated_seconds: input.allocatedMinutes * 60,
      rate: input.rate,
      payment_method: input.paymentMethod,
      booking_id: input.bookingId,
      started_at: Date.now(),
      ended_at: null,
      paused_at: null,
      total_paused_ms: 0,
      pause_count: 0,
      pause_history: '[]',
      status: 'RUNNING',
      alert_acknowledged: 0,
      created_at: stamp,
      updated_at: stamp
    };

    saveAllSessions([...sessions, created]);
    upsertEntityDoc('sessions', created);
    return created;
  },

  async pauseSession(sessionId: number): Promise<SessionRecord> {
    const sessions = [...getAllSessions()];
    const idx = sessions.findIndex((s) => s.id === sessionId);
    if (idx === -1) throw new Error('Session not found.');
    const session = sessions[idx];
    if (session.status !== 'RUNNING') throw new Error('Only running sessions can be paused.');

    const now = Date.now();
    const elapsedMs = Math.max(0, now - session.started_at - session.total_paused_ms);
    if (elapsedMs >= session.allocated_seconds * 1000) {
      return this.completeSession(sessionId);
    }

    const history = parsePauseHistory(session.pause_history);
    history.push({ pausedAt: now, resumedAt: null, durationMs: 0 });

    const updated: SessionRecord = {
      ...session,
      status: 'PAUSED',
      paused_at: now,
      pause_count: session.pause_count + 1,
      pause_history: JSON.stringify(history),
      updated_at: nowIso()
    };
    sessions[idx] = updated;
    saveAllSessions(sessions);
    upsertEntityDoc('sessions', updated);
    return updated;
  },

  async resumeSession(sessionId: number): Promise<SessionRecord> {
    const sessions = [...getAllSessions()];
    const idx = sessions.findIndex((s) => s.id === sessionId);
    if (idx === -1) throw new Error('Session not found.');
    const session = sessions[idx];
    if (session.status !== 'PAUSED' || session.paused_at === null) {
      throw new Error('Only paused sessions can be resumed.');
    }

    const now = Date.now();
    const pauseDelta = Math.max(0, now - session.paused_at);
    const history = parsePauseHistory(session.pause_history);
    if (history.length > 0 && history[history.length - 1].resumedAt === null) {
      history[history.length - 1].resumedAt = now;
      history[history.length - 1].durationMs = pauseDelta;
    }

    const updated: SessionRecord = {
      ...session,
      status: 'RUNNING',
      paused_at: null,
      total_paused_ms: session.total_paused_ms + pauseDelta,
      pause_history: JSON.stringify(history),
      updated_at: nowIso()
    };
    sessions[idx] = updated;
    saveAllSessions(sessions);
    upsertEntityDoc('sessions', updated);
    return updated;
  },

  async completeSession(sessionId: number): Promise<SessionRecord> {
    const sessions = [...getAllSessions()];
    const idx = sessions.findIndex((s) => s.id === sessionId);
    if (idx === -1) throw new Error('Session not found.');
    const session = sessions[idx];
    if (session.status === 'COMPLETED' || session.status === 'STOPPED') {
      return session;
    }

    const now = Date.now();
    const exactScheduledEnd = session.started_at + session.allocated_seconds * 1000 + session.total_paused_ms;
    const endedAt = session.status === 'RUNNING' ? Math.min(now, exactScheduledEnd) : now;

    const updated: SessionRecord = {
      ...session,
      status: 'COMPLETED',
      ended_at: endedAt,
      paused_at: null,
      updated_at: nowIso()
    };
    sessions[idx] = updated;
    saveAllSessions(sessions);
    upsertEntityDoc('sessions', updated);
    syncLinkedBookingStatus(sessionId, 'COMPLETED');
    return updated;
  },

  async stopSession(sessionId: number): Promise<SessionRecord> {
    const sessions = [...getAllSessions()];
    const idx = sessions.findIndex((s) => s.id === sessionId);
    if (idx === -1) throw new Error('Session not found.');
    const session = sessions[idx];
    if (session.status !== 'RUNNING' && session.status !== 'PAUSED') {
      return session;
    }

    const now = Date.now();
    let totalPausedMs = session.total_paused_ms;
    const history = parsePauseHistory(session.pause_history);

    if (session.status === 'PAUSED' && session.paused_at !== null) {
      const pauseDelta = Math.max(0, now - session.paused_at);
      totalPausedMs += pauseDelta;
      if (history.length > 0 && history[history.length - 1].resumedAt === null) {
        history[history.length - 1].resumedAt = now;
        history[history.length - 1].durationMs = pauseDelta;
      }
    }

    const updated: SessionRecord = {
      ...session,
      status: 'STOPPED',
      ended_at: now,
      paused_at: null,
      total_paused_ms: totalPausedMs,
      pause_history: JSON.stringify(history),
      alert_acknowledged: 1,
      updated_at: nowIso()
    };
    sessions[idx] = updated;
    saveAllSessions(sessions);
    upsertEntityDoc('sessions', updated);
    syncLinkedBookingStatus(sessionId, 'STOPPED');
    return updated;
  },

  async extendSession(sessionId: number, extraMinutes: number, extraRate = 0): Promise<SessionRecord> {
    if (!Number.isInteger(extraMinutes) || extraMinutes < 1 || extraMinutes > 240) {
      throw new Error('Extension must be between 1 and 240 minutes.');
    }
    const sessions = [...getAllSessions()];
    const idx = sessions.findIndex((s) => s.id === sessionId);
    if (idx === -1) throw new Error('Session not found.');
    const session = sessions[idx];
    if (session.status !== 'RUNNING' && session.status !== 'PAUSED') {
      throw new Error('Only active sessions can be extended.');
    }

    const nextMinutes = Math.min(480, session.allocated_minutes + extraMinutes);
    const addedMinutes = nextMinutes - session.allocated_minutes;
    if (addedMinutes <= 0) {
      throw new Error('Session has reached the 480-minute maximum.');
    }

    const nextRate =
      extraRate > 0 ? Math.round(((session.rate ?? 0) + extraRate) * 100) / 100 : session.rate;

    const updated: SessionRecord = {
      ...session,
      allocated_minutes: nextMinutes,
      allocated_seconds: nextMinutes * 60,
      rate: nextRate,
      updated_at: nowIso()
    };
    sessions[idx] = updated;
    saveAllSessions(sessions);
    upsertEntityDoc('sessions', updated);

    // Sync linked booking's duration & rate if present
    const bookings = readJson<BookingRecord[]>(KEYS.bookings, []);
    let bookingChanged = false;
    const changedBookings: BookingRecord[] = [];
    const updatedBookings = bookings.map((b) => {
      if (b.session_id === sessionId || b.id === session.booking_id) {
        bookingChanged = true;
        const nextBooking = {
          ...b,
          time_minutes: nextMinutes,
          rate: nextRate ?? b.rate,
          updated_at: nowIso()
        };
        changedBookings.push(nextBooking);
        return nextBooking;
      }
      return b;
    });
    if (bookingChanged) {
      writeJson(KEYS.bookings, updatedBookings);
      for (const b of changedBookings) {
        upsertEntityDoc('bookings', b);
      }
    }

    return updated;
  },

  async acknowledgeAlert(sessionId: number): Promise<SessionRecord> {
    const sessions = [...getAllSessions()];
    const idx = sessions.findIndex((s) => s.id === sessionId);
    if (idx === -1) throw new Error('Session not found.');
    const updated: SessionRecord = {
      ...sessions[idx],
      alert_acknowledged: 1,
      updated_at: nowIso()
    };
    sessions[idx] = updated;
    saveAllSessions(sessions);
    upsertEntityDoc('sessions', updated);
    return updated;
  },

  async getCars(): Promise<RacingCar[]> {
    ensureSeeded();
    return [...readJson<RacingCar[]>(KEYS.cars, [])].sort(
      (a, b) => a.car_code.localeCompare(b.car_code) || a.name.localeCompare(b.name)
    );
  },

  async addCar(input: CarInput): Promise<RacingCar> {
    ensureSeeded();
    const name = input.name.trim();
    const car_code = input.car_code.trim().toUpperCase();
    const model = input.model.trim();
    if (!name || !car_code) throw new Error('Car name and car code are required.');

    const cars = readJson<RacingCar[]>(KEYS.cars, []);
    if (cars.some((c) => c.name.toLowerCase() === name.toLowerCase() || c.car_code.toLowerCase() === car_code.toLowerCase())) {
      throw new Error('An RC car with that name or car code already exists.');
    }
    const stamp = nowIso();
    const created: RacingCar = {
      id: await nextId('car'),
      name,
      car_code,
      model,
      status: input.status,
      image_url: input.image_url,
      created_at: stamp,
      updated_at: stamp
    };
    writeJson(KEYS.cars, [...cars, created]);
    upsertEntityDoc('cars', created);
    return created;
  },

  async updateCar(input: CarInput): Promise<RacingCar> {
    if (!input.id) throw new Error('Car ID is required.');
    const name = input.name.trim();
    const car_code = input.car_code.trim().toUpperCase();
    const model = input.model.trim();
    if (!name || !car_code) throw new Error('Car name and car code are required.');

    const cars = [...readJson<RacingCar[]>(KEYS.cars, [])];
    const idx = cars.findIndex((c) => c.id === input.id);
    if (idx === -1) throw new Error('RC car not found.');

    if (
      cars.some(
        (c) =>
          c.id !== input.id &&
          (c.name.toLowerCase() === name.toLowerCase() || c.car_code.toLowerCase() === car_code.toLowerCase())
      )
    ) {
      throw new Error('Another RC car already uses that name or car code.');
    }

    const updated: RacingCar = {
      ...cars[idx],
      name,
      car_code,
      model,
      status: input.status,
      image_url: input.image_url ?? cars[idx].image_url,
      updated_at: nowIso()
    };
    cars[idx] = updated;
    writeJson(KEYS.cars, cars);
    upsertEntityDoc('cars', updated);
    return updated;
  },

  async getRacingTypes(): Promise<RacingType[]> {
    ensureSeeded();
    return [...readJson<RacingType[]>(KEYS.types, [])].sort(
      (a, b) => b.is_active - a.is_active || a.name.localeCompare(b.name)
    );
  },

  async addRacingType(input: RacingTypeInput): Promise<RacingType> {
    ensureSeeded();
    const name = input.name.trim();
    const description = input.description.trim();
    if (!name) throw new Error('Racing type name is required.');

    const types = readJson<RacingType[]>(KEYS.types, []);
    if (types.some((t) => t.name.toLowerCase() === name.toLowerCase())) {
      throw new Error('A racing type with that name already exists.');
    }
    const stamp = nowIso();
    const created: RacingType = {
      id: await nextId('type'),
      name,
      description,
      default_duration_minutes: input.default_duration_minutes,
      default_rate: input.default_rate,
      accent_color: input.accent_color,
      is_active: input.is_active ? 1 : 0,
      created_at: stamp,
      updated_at: stamp
    };
    writeJson(KEYS.types, [...types, created]);
    upsertEntityDoc('types', created);
    return created;
  },

  async updateRacingType(input: RacingTypeInput): Promise<RacingType> {
    if (!input.id) throw new Error('Racing type ID is required.');
    const name = input.name.trim();
    const description = input.description.trim();
    if (!name) throw new Error('Racing type name is required.');

    const types = [...readJson<RacingType[]>(KEYS.types, [])];
    const idx = types.findIndex((t) => t.id === input.id);
    if (idx === -1) throw new Error('Racing type not found.');

    if (types.some((t) => t.id !== input.id && t.name.toLowerCase() === name.toLowerCase())) {
      throw new Error('Another racing type already uses that name.');
    }

    const updated: RacingType = {
      ...types[idx],
      name,
      description,
      default_duration_minutes: input.default_duration_minutes,
      default_rate: input.default_rate ?? types[idx].default_rate,
      accent_color: input.accent_color,
      is_active: input.is_active ? 1 : 0,
      updated_at: nowIso()
    };
    types[idx] = updated;
    writeJson(KEYS.types, types);
    upsertEntityDoc('types', updated);
    return updated;
  },

  async getSettings(): Promise<ApplicationSettings> {
    ensureSeeded();
    return readJson<ApplicationSettings>(KEYS.settings, {
      id: 1,
      business_name: 'RC X FACTOR',
      business_tagline: 'THE ULTIMATE RC RACING CLUB',
      logo_data_url: '',
      alert_sound: 'race_horn',
      alert_volume: 0.85,
      warning_threshold_seconds: 60,
      updated_at: nowIso()
    });
  },

  async updateSettings(input: SettingsUpdateInput): Promise<ApplicationSettings> {
    ensureSeeded();
    const business_name = input.business_name.trim();
    if (!business_name) throw new Error('Business Name is required.');

    const existing = await this.getSettings();
    const updated: ApplicationSettings = {
      id: 1,
      business_name,
      business_tagline: input.business_tagline.trim(),
      logo_data_url: input.logo_data_url,
      alert_sound: input.alert_sound,
      alert_volume: input.alert_volume,
      warning_threshold_seconds: input.warning_threshold_seconds,
      admin_pin_hash:
        input.admin_pin_hash !== undefined ? input.admin_pin_hash : existing.admin_pin_hash,
      updated_at: nowIso()
    };
    writeJson(KEYS.settings, updated);
    upsertSettingsDoc(updated);
    return updated;
  },

  async updateAdminPin(currentPin: string, newPin: string): Promise<ApplicationSettings> {
    ensureSeeded();
    const existing = await this.getSettings();
    if (!verifyAdminPin(currentPin, existing.admin_pin_hash)) {
      throw new Error('Current Admin password/PIN is incorrect.');
    }
    const cleanedNew = newPin.trim();
    if (!isValidAdminPinFormat(cleanedNew)) {
      throw new Error('New Admin password/PIN must be 4 to 32 characters.');
    }
    const updated: ApplicationSettings = {
      ...existing,
      admin_pin_hash: hashAdminPin(cleanedNew),
      updated_at: nowIso()
    };
    writeJson(KEYS.settings, updated);
    upsertSettingsDoc(updated);
    return updated;
  },

  exportBackupFile(): string {
    ensureSeeded();
    const todayStr = formatLocalDateKey(Date.now());
    const bookings = readJson<BookingRecord[]>(KEYS.bookings, []);
    const sessions = getAllSessions();
    const cafeOrders = readJson<CafeRevenueRecord[]>(KEYS.cafeOrders, []);
    const expenses = readJson<ExpenseRecord[]>(KEYS.expenses, []);

    const sessionRows: Array<Array<ExcelCellValue>> = [
      ['Date', 'Session ID', 'Customer Name', 'Mobile No', 'Type RC Track', 'Time (Min)', 'Rate (INR)', 'Payment', 'RC Car', 'Start Time', 'End Time', 'Status'],
      ...[...sessions]
        .sort((a, b) => b.started_at - a.started_at)
        .map((s) => [
          excelDateCell(s.started_at),
          s.session_code,
          s.customer_name,
          s.mobile_no ?? '',
          s.racing_type_name,
          s.allocated_minutes,
          s.rate ?? 0,
          s.payment_method ?? '',
          s.car_name,
          excelDateTimeCell(s.started_at),
          excelDateTimeCell(s.ended_at),
          s.status
        ])
    ];

    const bookingRows: Array<Array<ExcelCellValue>> = [
      ['Date', 'Booking ID', 'Name', 'Mobile No', 'Type RC Track', 'Time (Min)', 'Rate (INR)', 'Payment', 'Status', 'Created At'],
      ...[...bookings]
        .sort((a, b) => b.id - a.id)
        .map((b) => [
          excelDateCell(b.created_at),
          b.booking_code,
          b.customer_name,
          b.mobile_no ?? '',
          b.track_type,
          b.time_minutes,
          b.rate,
          b.payment_method ?? '',
          b.status,
          excelDateTimeCell(b.created_at)
        ])
    ];

    const cafeRows: Array<Array<ExcelCellValue>> = [
      ['Date', 'Entry ID', 'Item Name', 'Category', 'Customer', 'Qty', 'Unit Price (INR)', 'Total (INR)', 'Payment', 'Notes', 'Recorded At'],
      ...[...cafeOrders]
        .sort((a, b) => b.recorded_at - a.recorded_at)
        .map((c) => [
          excelDateCell(c.recorded_at),
          c.entry_code,
          c.item_name,
          c.category,
          c.customer_name,
          c.quantity,
          c.unit_price,
          c.total_amount,
          c.payment_method,
          c.notes ?? '',
          excelDateTimeCell(c.recorded_at)
        ])
    ];

    const expenseRows: Array<Array<ExcelCellValue>> = [
      ['Date', 'Time', 'Expense ID', 'Title', 'Category', 'Paid To', 'Amount (INR)', 'Payment', 'Notes', 'Recorded At'],
      ...[...expenses]
        .sort((a, b) => b.recorded_at - a.recorded_at)
        .map((e) => [
          excelDateCell(e.recorded_at),
          excelTimeCell(e.recorded_at),
          e.expense_code,
          e.title,
          e.category,
          e.paid_to,
          e.amount,
          e.payment_method,
          e.notes ?? '',
          excelDateTimeCell(e.recorded_at)
        ])
    ];

    // Daily Summary Sheet across all dates
    const dailyMap = new Map<
      string,
      { rcCount: number; minutes: number; rcRate: number; cafeCount: number; cafeTotal: number; expenseCount: number; expenseTotal: number }
    >();

    const ensureDay = (key: string) => {
      const existing = dailyMap.get(key);
      if (existing) return existing;
      const fresh = { rcCount: 0, minutes: 0, rcRate: 0, cafeCount: 0, cafeTotal: 0, expenseCount: 0, expenseTotal: 0 };
      dailyMap.set(key, fresh);
      return fresh;
    };

    const mergedRc = buildMergedRcRecords(bookings, sessions);
    for (const r of mergedRc) {
      const key = formatLocalDateKey(r.timeMs);
      const cur = ensureDay(key);
      cur.rcCount += 1;
      cur.minutes += r.minutes;
      cur.rcRate += r.rate;
    }

    for (const c of cafeOrders) {
      const key = formatLocalDateKey(c.recorded_at);
      const cur = ensureDay(key);
      cur.cafeCount += 1;
      cur.cafeTotal += c.total_amount;
    }

    for (const ex of expenses) {
      const key = formatLocalDateKey(ex.recorded_at);
      const cur = ensureDay(key);
      cur.expenseCount += 1;
      cur.expenseTotal += ex.amount;
    }

    const dailySorted = Array.from(dailyMap.entries()).sort((a, b) => b[0].localeCompare(a[0]));
    let totalRcCount = 0;
    let totalMinutes = 0;
    let totalRcRate = 0;
    let totalCafeCount = 0;
    let totalCafeAmount = 0;
    let totalExpenseCount = 0;
    let totalExpenseAmount = 0;
    const summaryRows: Array<Array<ExcelCellValue>> = [
      ['Date', 'RC Records', 'RC Minutes', 'RC Revenue (INR)', 'Cafe Orders', 'Cafe Revenue (INR)', 'Combined Revenue (INR)', 'Expense Entries', 'Total Expenses (INR)', 'Net Profit (INR)']
    ];
    for (const [date, agg] of dailySorted) {
      totalRcCount += agg.rcCount;
      totalMinutes += agg.minutes;
      totalRcRate += agg.rcRate;
      totalCafeCount += agg.cafeCount;
      totalCafeAmount += agg.cafeTotal;
      totalExpenseCount += agg.expenseCount;
      totalExpenseAmount += agg.expenseTotal;
      const dayRevenue = agg.rcRate + agg.cafeTotal;
      summaryRows.push([
        excelDateCell(date),
        agg.rcCount,
        agg.minutes,
        agg.rcRate,
        agg.cafeCount,
        agg.cafeTotal,
        dayRevenue,
        agg.expenseCount,
        agg.expenseTotal,
        dayRevenue - agg.expenseTotal
      ]);
    }
    const allCombined = totalRcRate + totalCafeAmount;
    summaryRows.push([
      'ALL DAYS TOTAL',
      totalRcCount,
      totalMinutes,
      totalRcRate,
      totalCafeCount,
      totalCafeAmount,
      allCombined,
      totalExpenseCount,
      totalExpenseAmount,
      allCombined - totalExpenseAmount
    ]);

    return downloadExcelWorkbook(`rc-racing-all-data-${todayStr}.xlsx`, [
      { name: 'Daily Summary', rows: summaryRows, hasHeader: true, highlightLastRow: true },
      { name: 'Cafe Revenue', rows: cafeRows, hasHeader: true },
      { name: 'Expenses', rows: expenseRows, hasHeader: true },
      { name: 'Sessions', rows: sessionRows, hasHeader: true },
      { name: 'Bookings', rows: bookingRows, hasHeader: true }
    ]);
  },

  exportDailyReportExcel(
    dateOrFilter?: string | ExcelDateFilter
  ): { filename: string; count: number; totalRate: number } {
    ensureSeeded();
    const { startMs: dayStart, endMs: dayEnd, fileLabel, sheetLabel } = resolveExcelDateRange(
      dateOrFilter,
      'today'
    );

    const bookings = readJson<BookingRecord[]>(KEYS.bookings, []);
    const sessions = getAllSessions();
    const rows = buildMergedRcRecords(bookings, sessions)
      .filter((r) => r.timeMs >= dayStart && r.timeMs < dayEnd)
      .sort((a, b) => a.timeMs - b.timeMs);

    let totalMinutes = 0;
    let totalRate = 0;
    let cashTotal = 0;
    let cashCount = 0;
    let upiTotal = 0;
    let upiCount = 0;
    let cardTotal = 0;
    let cardCount = 0;
    let unsetTotal = 0;
    let unsetCount = 0;
    const sheetRows: Array<Array<ExcelCellValue>> = [
      ['Date', 'Code', 'Name', 'Mobile No', 'Type RC Track', 'Time (Min)', 'Rate (INR)', 'Payment', 'RC Car', 'Start Time', 'End Time', 'Status']
    ];
    for (const r of rows) {
      totalMinutes += r.minutes;
      totalRate += r.rate;
      if (r.paymentMethod === 'CASH') {
        cashTotal += r.rate;
        cashCount += 1;
      } else if (r.paymentMethod === 'UPI') {
        upiTotal += r.rate;
        upiCount += 1;
      } else if (r.paymentMethod === 'CARD') {
        cardTotal += r.rate;
        cardCount += 1;
      } else {
        unsetTotal += r.rate;
        unsetCount += 1;
      }
      sheetRows.push([
        excelDateCell(r.timeMs),
        r.code,
        r.customer,
        r.mobileNo,
        r.track,
        r.minutes,
        r.rate,
        r.paymentMethod ?? '',
        r.car,
        excelDateTimeCell(r.startedAtMs),
        excelDateTimeCell(r.endedAtMs),
        r.status
      ]);
    }
    sheetRows.push(['TOTAL', `${rows.length} Records`, '', '', '', totalMinutes, totalRate, '', '', '', '', '']);

    const paymentSummaryRows: Array<Array<ExcelCellValue>> = [
      ['Payment Mode', 'Records', 'Amount (INR)'],
      ['Cash', cashCount, cashTotal],
      ['UPI', upiCount, upiTotal],
      ['Card', cardCount, cardTotal]
    ];
    if (unsetCount > 0) {
      paymentSummaryRows.push(['Unspecified', unsetCount, unsetTotal]);
    }
    paymentSummaryRows.push(['TOTAL', rows.length, totalRate]);

    const filename = downloadExcelWorkbook(`rc-racing-data-${fileLabel}.xlsx`, [
      {
        name: sheetLabel,
        rows: sheetRows,
        hasHeader: true,
        highlightLastRow: true
      },
      {
        name: 'Payment Summary',
        rows: paymentSummaryRows,
        hasHeader: true,
        highlightLastRow: true
      }
    ]);

    return { filename, count: rows.length, totalRate };
  },

  async getBookings(): Promise<BookingRecord[]> {
    ensureSeeded();
    const list = readJson<BookingRecord[]>(KEYS.bookings, []);
    return [...list].sort((a, b) => b.id - a.id);
  },

  async addBooking(input: BookingInput): Promise<BookingRecord> {
    ensureSeeded();
    const validated = validateBookingInput(input);
    const list = readJson<BookingRecord[]>(KEYS.bookings, []);
    const newId = await nextId('booking');
    const stamp = nowIso();
    const created: BookingRecord = {
      id: newId,
      booking_code: `#B${String(newId).padStart(3, '0')}`,
      ...validated,
      payment_method: validated.payment_method ?? 'CASH',
      status: input.status ?? 'PENDING',
      created_at: stamp,
      updated_at: stamp
    };
    writeJson(KEYS.bookings, [...list, created]);
    upsertEntityDoc('bookings', created);
    return created;
  },

  async updateBooking(input: BookingInput): Promise<BookingRecord> {
    if (!input.id) throw new Error('Booking ID is required.');
    const validated = validateBookingInput(input);

    const list = [...readJson<BookingRecord[]>(KEYS.bookings, [])];
    const idx = list.findIndex((b) => b.id === input.id);
    if (idx === -1) throw new Error('Booking not found.');

    const updated: BookingRecord = {
      ...list[idx],
      ...validated,
      mobile_no: input.mobile_no !== undefined ? validated.mobile_no : list[idx].mobile_no,
      payment_method:
        input.payment_method !== undefined ? validated.payment_method : list[idx].payment_method,
      status: input.status ?? list[idx].status,
      session_id: input.session_id ?? list[idx].session_id,
      updated_at: nowIso()
    };
    list[idx] = updated;
    writeJson(KEYS.bookings, list);
    upsertEntityDoc('bookings', updated);
    return updated;
  },

  async deleteBooking(bookingId: number): Promise<{ deletedSessionId?: number }> {
    ensureSeeded();
    const list = readJson<BookingRecord[]>(KEYS.bookings, []);
    const target = list.find((b) => b.id === bookingId);
    writeJson(
      KEYS.bookings,
      list.filter((b) => b.id !== bookingId)
    );
    deleteEntityDoc('bookings', bookingId);

    if (target) {
      const sessions = getAllSessions();
      let deletedSessionId = target.session_id;

      if (!deletedSessionId) {
        const byBooking = sessions.find((s) => s.booking_id === target.id);
        deletedSessionId = byBooking?.id;
      }

      if (!deletedSessionId && target.status !== 'PENDING') {
        // Fallback for bookings started before session_id linking was added
        const matching = [...sessions]
          .reverse()
          .find(
            (s) =>
              s.customer_name.trim().toLowerCase() === target.customer_name.trim().toLowerCase() &&
              s.allocated_minutes === target.time_minutes
          );
        deletedSessionId = matching?.id;
      }

      let linkedSession: SessionRecord | undefined;
      if (deletedSessionId !== undefined) {
        linkedSession = sessions.find((s) => s.id === deletedSessionId);
        const filteredSessions = sessions.filter((s) => s.id !== deletedSessionId);
        if (filteredSessions.length !== sessions.length) {
          saveAllSessions(filteredSessions);
          deleteEntityDoc('sessions', deletedSessionId);
        }
      }

      pushToRecycleBin({
        entity_type: 'booking',
        code: target.booking_code,
        title: `${target.customer_name} — ${target.track_type}`,
        subtitle: `${target.time_minutes} min • ${target.status}${linkedSession ? ` (with ${linkedSession.session_code})` : ''}`,
        amount: target.rate,
        payload: {
          type: 'booking',
          booking: target,
          linkedSession
        }
      });

      if (deletedSessionId !== undefined) {
        return { deletedSessionId };
      }
    }

    return {};
  },

  async deleteSession(sessionId: number): Promise<void> {
    ensureSeeded();
    const sessions = getAllSessions();
    const targetSession = sessions.find((s) => s.id === sessionId);
    saveAllSessions(sessions.filter((s) => s.id !== sessionId));
    deleteEntityDoc('sessions', sessionId);

    const bookings = readJson<BookingRecord[]>(KEYS.bookings, []);
    let filteredBookings = bookings.filter(
      (b) => b.session_id !== sessionId && b.id !== targetSession?.booking_id
    );

    if (filteredBookings.length === bookings.length && targetSession) {
      const legacyIdx = bookings.findIndex(
        (b) =>
          !b.session_id &&
          b.status === 'STARTED' &&
          b.customer_name.trim().toLowerCase() === targetSession.customer_name.trim().toLowerCase() &&
          b.time_minutes === targetSession.allocated_minutes
      );
      if (legacyIdx !== -1) {
        filteredBookings = bookings.filter((_, idx) => idx !== legacyIdx);
      }
    }

    const removedBookings: BookingRecord[] = [];
    if (filteredBookings.length !== bookings.length) {
      const keptIds = new Set(filteredBookings.map((b) => b.id));
      for (const b of bookings) {
        if (!keptIds.has(b.id)) {
          removedBookings.push(b);
          deleteEntityDoc('bookings', b.id);
        }
      }
      writeJson(KEYS.bookings, filteredBookings);
    }

    if (targetSession) {
      pushToRecycleBin({
        entity_type: 'session',
        code: targetSession.session_code,
        title: `${targetSession.customer_name} — ${targetSession.racing_type_name}`,
        subtitle: `${targetSession.allocated_minutes} min • ${targetSession.car_name} • ${targetSession.status}`,
        amount: targetSession.rate,
        payload: {
          type: 'session',
          session: targetSession,
          linkedBookings: removedBookings
        }
      });
    }
  },

  async getAllSessionsList(): Promise<SessionRecord[]> {
    return getAllSessions();
  },

  async getCafeOrders(): Promise<CafeRevenueRecord[]> {
    ensureSeeded();
    const list = readJson<CafeRevenueRecord[]>(KEYS.cafeOrders, []);
    return [...list].sort((a, b) => b.recorded_at - a.recorded_at || b.id - a.id);
  },

  async addCafeOrder(input: CafeRevenueInput): Promise<CafeRevenueRecord> {
    ensureSeeded();
    const validated = validateCafeRevenueInput(input);
    const list = readJson<CafeRevenueRecord[]>(KEYS.cafeOrders, []);
    const newId = await nextId('cafeOrder');
    const stamp = nowIso();
    const created: CafeRevenueRecord = {
      id: newId,
      entry_code: `#C${String(newId).padStart(3, '0')}`,
      ...validated,
      created_at: stamp,
      updated_at: stamp
    };
    writeJson(KEYS.cafeOrders, [...list, created]);
    upsertEntityDoc('cafeOrders', created);
    return created;
  },

  async updateCafeOrder(input: CafeRevenueInput): Promise<CafeRevenueRecord> {
    if (!input.id) throw new Error('Cafe order ID is required.');
    const validated = validateCafeRevenueInput(input);
    const list = [...readJson<CafeRevenueRecord[]>(KEYS.cafeOrders, [])];
    const idx = list.findIndex((c) => c.id === input.id);
    if (idx === -1) throw new Error('Cafe revenue record not found.');

    const updated: CafeRevenueRecord = {
      ...list[idx],
      ...validated,
      recorded_at: input.recorded_at ?? list[idx].recorded_at,
      updated_at: nowIso()
    };
    list[idx] = updated;
    writeJson(KEYS.cafeOrders, list);
    upsertEntityDoc('cafeOrders', updated);
    return updated;
  },

  async deleteCafeOrder(id: number): Promise<void> {
    ensureSeeded();
    const list = readJson<CafeRevenueRecord[]>(KEYS.cafeOrders, []);
    const target = list.find((c) => c.id === id);
    writeJson(
      KEYS.cafeOrders,
      list.filter((c) => c.id !== id)
    );
    deleteEntityDoc('cafeOrders', id);
    if (target) {
      pushToRecycleBin({
        entity_type: 'cafe_order',
        code: target.entry_code,
        title: `${target.item_name} (x${target.quantity})`,
        subtitle: `${target.category} • ${target.customer_name || 'Walk-in'} • ${target.payment_method}`,
        amount: target.total_amount,
        payload: {
          type: 'cafe_order',
          order: target
        }
      });
    }
  },

  async getCafeMenu(): Promise<CafeMenuCategory[]> {
    ensureSeeded();
    return readJson<CafeMenuCategory[]>(KEYS.cafeMenu, []);
  },

  async addCafeCategory(name: string): Promise<CafeMenuCategory> {
    ensureSeeded();
    const trimmed = name.trim();
    if (!trimmed) throw new Error('Category name is required.');
    const list = readJson<CafeMenuCategory[]>(KEYS.cafeMenu, []);
    if (list.some((c) => c.name.toLowerCase() === trimmed.toLowerCase())) {
      throw new Error('A category with this name already exists.');
    }
    const stamp = nowIso();
    const created: CafeMenuCategory = {
      id: await nextId('cafeCategory'),
      name: trimmed,
      is_active: 1,
      items: [],
      created_at: stamp,
      updated_at: stamp
    };
    writeJson(KEYS.cafeMenu, [...list, created]);
    upsertEntityDoc('cafeMenu', created);
    return created;
  },

  async updateCafeCategory(
    id: number,
    updates: { name?: string; is_active?: boolean }
  ): Promise<CafeMenuCategory> {
    ensureSeeded();
    const list = [...readJson<CafeMenuCategory[]>(KEYS.cafeMenu, [])];
    const idx = list.findIndex((c) => c.id === id);
    if (idx === -1) throw new Error('Cafe category not found.');
    const existing = list[idx];
    const nextName = updates.name !== undefined ? updates.name.trim() : existing.name;
    if (!nextName) throw new Error('Category name is required.');
    if (list.some((c) => c.id !== id && c.name.toLowerCase() === nextName.toLowerCase())) {
      throw new Error('Another category with this name already exists.');
    }
    const updated: CafeMenuCategory = {
      ...existing,
      name: nextName,
      is_active: updates.is_active !== undefined ? (updates.is_active ? 1 : 0) : existing.is_active,
      updated_at: nowIso()
    };
    list[idx] = updated;
    writeJson(KEYS.cafeMenu, list);
    upsertEntityDoc('cafeMenu', updated);
    return updated;
  },

  async deleteCafeCategory(id: number): Promise<void> {
    ensureSeeded();
    const list = readJson<CafeMenuCategory[]>(KEYS.cafeMenu, []);
    const target = list.find((c) => c.id === id);
    writeJson(
      KEYS.cafeMenu,
      list.filter((c) => c.id !== id)
    );
    deleteEntityDoc('cafeMenu', id);
    if (target) {
      pushToRecycleBin({
        entity_type: 'cafe_category',
        code: `CAT-${target.id}`,
        title: target.name,
        subtitle: `Cafe menu category (${target.items.length} item${target.items.length === 1 ? '' : 's'})`,
        payload: {
          type: 'cafe_category',
          category: target
        }
      });
    }
  },

  async addCafeMenuItem(
    categoryId: number,
    name: string,
    price?: number
  ): Promise<CafeMenuCategory> {
    ensureSeeded();
    const trimmed = name.trim();
    if (!trimmed) throw new Error('Item name is required.');
    if (price !== undefined && (!Number.isFinite(price) || price < 0)) {
      throw new Error('Price must be 0 or greater.');
    }
    const list = [...readJson<CafeMenuCategory[]>(KEYS.cafeMenu, [])];
    const idx = list.findIndex((c) => c.id === categoryId);
    if (idx === -1) throw new Error('Cafe category not found.');
    const cat = list[idx];
    if (cat.items.some((i) => i.name.toLowerCase() === trimmed.toLowerCase())) {
      throw new Error('This item already exists in the selected category.');
    }
    const stamp = nowIso();
    const newItem: CafeMenuItem = {
      id: await nextId('cafeMenuItem'),
      name: trimmed,
      price: price !== undefined ? Math.round(price * 100) / 100 : undefined,
      is_active: 1,
      created_at: stamp,
      updated_at: stamp
    };
    const updatedCat: CafeMenuCategory = {
      ...cat,
      items: [...cat.items, newItem],
      updated_at: stamp
    };
    list[idx] = updatedCat;
    writeJson(KEYS.cafeMenu, list);
    upsertEntityDoc('cafeMenu', updatedCat);
    return updatedCat;
  },

  async updateCafeMenuItem(
    categoryId: number,
    itemId: number,
    updates: { name?: string; price?: number | null; is_active?: boolean }
  ): Promise<CafeMenuCategory> {
    ensureSeeded();
    const list = [...readJson<CafeMenuCategory[]>(KEYS.cafeMenu, [])];
    const catIdx = list.findIndex((c) => c.id === categoryId);
    if (catIdx === -1) throw new Error('Cafe category not found.');
    const cat = list[catIdx];
    const itemIdx = cat.items.findIndex((i) => i.id === itemId);
    if (itemIdx === -1) throw new Error('Cafe menu item not found.');
    const existingItem = cat.items[itemIdx];
    const nextName = updates.name !== undefined ? updates.name.trim() : existingItem.name;
    if (!nextName) throw new Error('Item name is required.');
    if (cat.items.some((i) => i.id !== itemId && i.name.toLowerCase() === nextName.toLowerCase())) {
      throw new Error('Another item with this name already exists in this category.');
    }
    let nextPrice = existingItem.price;
    if (updates.price === null) {
      nextPrice = undefined;
    } else if (updates.price !== undefined) {
      if (!Number.isFinite(updates.price) || updates.price < 0) {
        throw new Error('Price must be 0 or greater.');
      }
      nextPrice = Math.round(updates.price * 100) / 100;
    }
    const stamp = nowIso();
    const nextItems = [...cat.items];
    nextItems[itemIdx] = {
      ...existingItem,
      name: nextName,
      price: nextPrice,
      is_active:
        updates.is_active !== undefined ? (updates.is_active ? 1 : 0) : existingItem.is_active,
      updated_at: stamp
    };
    const updatedCat: CafeMenuCategory = {
      ...cat,
      items: nextItems,
      updated_at: stamp
    };
    list[catIdx] = updatedCat;
    writeJson(KEYS.cafeMenu, list);
    upsertEntityDoc('cafeMenu', updatedCat);
    return updatedCat;
  },

  async deleteCafeMenuItem(categoryId: number, itemId: number): Promise<void> {
    ensureSeeded();
    const list = [...readJson<CafeMenuCategory[]>(KEYS.cafeMenu, [])];
    const catIdx = list.findIndex((c) => c.id === categoryId);
    if (catIdx === -1) return;
    const cat = list[catIdx];
    const targetItem = cat.items.find((i) => i.id === itemId);
    const updatedCat: CafeMenuCategory = {
      ...cat,
      items: cat.items.filter((i) => i.id !== itemId),
      updated_at: nowIso()
    };
    list[catIdx] = updatedCat;
    writeJson(KEYS.cafeMenu, list);
    upsertEntityDoc('cafeMenu', updatedCat);
    if (targetItem) {
      pushToRecycleBin({
        entity_type: 'cafe_menu_item',
        code: `ITEM-${targetItem.id}`,
        title: targetItem.name,
        subtitle: `Menu item in "${cat.name}"`,
        amount: targetItem.price,
        payload: {
          type: 'cafe_menu_item',
          categoryId: cat.id,
          categoryName: cat.name,
          item: targetItem
        }
      });
    }
  },

  exportCombinedRevenueExcel(dateOrFilter?: string | ExcelDateFilter): {
    filename: string;
    cafeTotal: number;
    rcTotal: number;
    combinedTotal: number;
    count: number;
  } {
    ensureSeeded();
    const { startMs, endMs, fileLabel } = resolveExcelDateRange(dateOrFilter, 'all');

    const cafeOrders = readJson<CafeRevenueRecord[]>(KEYS.cafeOrders, [])
      .filter((c) => c.recorded_at >= startMs && c.recorded_at < endMs)
      .sort((a, b) => a.recorded_at - b.recorded_at);

    const bookings = readJson<BookingRecord[]>(KEYS.bookings, []);
    const sessions = getAllSessions();
    const rcRowsList = buildMergedRcRecords(bookings, sessions)
      .filter((r) => r.timeMs >= startMs && r.timeMs < endMs)
      .sort((a, b) => a.timeMs - b.timeMs);

    const cafeTotal = cafeOrders.reduce((sum, c) => sum + c.total_amount, 0);
    const rcTotal = rcRowsList.reduce((sum, r) => sum + r.rate, 0);
    const combinedTotal = cafeTotal + rcTotal;

    const summaryRows: Array<Array<ExcelCellValue>> = [
      ['Revenue Stream', 'Records', 'Total Revenue (INR)'],
      ["Cafe's Revenue", cafeOrders.length, cafeTotal],
      ['RC Racing Revenue', rcRowsList.length, rcTotal],
      ['COMBINED TOTAL', cafeOrders.length + rcRowsList.length, combinedTotal]
    ];

    const cafeSheetRows: Array<Array<ExcelCellValue>> = [
      ['Date', 'Code', 'Item Name', 'Category', 'Customer', 'Qty', 'Unit Price (INR)', 'Total (INR)', 'Payment', 'Date & Time']
    ];
    for (const c of cafeOrders) {
      cafeSheetRows.push([
        excelDateCell(c.recorded_at),
        c.entry_code,
        c.item_name,
        c.category,
        c.customer_name,
        c.quantity,
        c.unit_price,
        c.total_amount,
        c.payment_method,
        excelDateTimeCell(c.recorded_at)
      ]);
    }
    cafeSheetRows.push(['TOTAL', `${cafeOrders.length} Orders`, '', '', '', '', '', cafeTotal, '', '']);

    const rcSheetRows: Array<Array<ExcelCellValue>> = [
      ['Date', 'Code', 'Customer', 'Mobile No', 'Track Type', 'Minutes', 'Rate (INR)', 'Payment', 'Status', 'Date & Time']
    ];
    for (const r of rcRowsList) {
      rcSheetRows.push([
        excelDateCell(r.timeMs),
        r.code,
        r.customer,
        r.mobileNo,
        r.track,
        r.minutes,
        r.rate,
        r.paymentMethod ?? '',
        r.status,
        excelDateTimeCell(r.timeMs)
      ]);
    }
    rcSheetRows.push(['TOTAL', `${rcRowsList.length} Sessions`, '', '', '', '', rcTotal, '', '', '']);

    const filename = downloadExcelWorkbook(`cafe-and-rc-revenue-${fileLabel}.xlsx`, [
      { name: 'Combined Summary', rows: summaryRows, hasHeader: true, highlightLastRow: true },
      { name: "Cafe's Revenue", rows: cafeSheetRows, hasHeader: true, highlightLastRow: true },
      { name: 'RC Racing Revenue', rows: rcSheetRows, hasHeader: true, highlightLastRow: true }
    ]);

    return {
      filename,
      cafeTotal,
      rcTotal,
      combinedTotal,
      count: cafeOrders.length + rcRowsList.length
    };
  },

  async getExpenses(): Promise<ExpenseRecord[]> {
    return listExpenseRecords(KEYS.expenses);
  },

  async addExpense(input: ExpenseInput): Promise<ExpenseRecord> {
    return createExpenseRecord(KEYS.expenses, 'expenses', 'expense', '#E', input);
  },

  async updateExpense(input: ExpenseInput): Promise<ExpenseRecord> {
    return updateExpenseRecord(KEYS.expenses, 'expenses', input);
  },

  async deleteExpense(id: number): Promise<void> {
    deleteExpenseRecord(KEYS.expenses, 'expenses', 'expense', id);
  },

  async getAdminExpenses(): Promise<ExpenseRecord[]> {
    return listExpenseRecords(KEYS.adminExpenses);
  },

  async addAdminExpense(input: ExpenseInput): Promise<ExpenseRecord> {
    return createExpenseRecord(KEYS.adminExpenses, 'adminExpenses', 'adminExpense', '#AE', input);
  },

  async updateAdminExpense(input: ExpenseInput): Promise<ExpenseRecord> {
    return updateExpenseRecord(KEYS.adminExpenses, 'adminExpenses', input);
  },

  async deleteAdminExpense(id: number): Promise<void> {
    deleteExpenseRecord(KEYS.adminExpenses, 'adminExpenses', 'admin_expense', id);
  },

  async getRecycleBin(): Promise<RecycleBinItem[]> {
    ensureSeeded();
    const items = readJson<RecycleBinItem[]>(KEYS.recycleBin, []);
    return [...items].sort((a, b) => b.deleted_at - a.deleted_at);
  },

  async restoreRecycleBinItem(recycleId: string): Promise<RecycleBinItem> {
    ensureSeeded();
    const bin = readJson<RecycleBinItem[]>(KEYS.recycleBin, []);
    const entry = bin.find((item) => item.id === recycleId);
    if (!entry) throw new Error('Recycle bin item not found.');

    const payload = entry.payload;
    if (payload.type === 'session') {
      const sessions = getAllSessions();
      if (!sessions.some((s) => s.id === payload.session.id)) {
        saveAllSessions([...sessions, payload.session]);
        upsertEntityDoc('sessions', payload.session);
      }
      if (payload.linkedBookings.length > 0) {
        const bookings = readJson<BookingRecord[]>(KEYS.bookings, []);
        const existingIds = new Set(bookings.map((b) => b.id));
        const toAdd = payload.linkedBookings.filter((b) => !existingIds.has(b.id));
        if (toAdd.length > 0) {
          writeJson(KEYS.bookings, [...bookings, ...toAdd]);
          for (const b of toAdd) {
            upsertEntityDoc('bookings', b);
          }
        }
      }
    } else if (payload.type === 'booking') {
      const bookings = readJson<BookingRecord[]>(KEYS.bookings, []);
      if (!bookings.some((b) => b.id === payload.booking.id)) {
        writeJson(KEYS.bookings, [...bookings, payload.booking]);
        upsertEntityDoc('bookings', payload.booking);
      }
      if (payload.linkedSession) {
        const sessions = getAllSessions();
        if (!sessions.some((s) => s.id === payload.linkedSession!.id)) {
          saveAllSessions([...sessions, payload.linkedSession]);
          upsertEntityDoc('sessions', payload.linkedSession);
        }
      }
    } else if (payload.type === 'cafe_order') {
      const orders = readJson<CafeRevenueRecord[]>(KEYS.cafeOrders, []);
      if (!orders.some((o) => o.id === payload.order.id)) {
        writeJson(KEYS.cafeOrders, [...orders, payload.order]);
        upsertEntityDoc('cafeOrders', payload.order);
      }
    } else if (payload.type === 'expense') {
      const expenses = readJson<ExpenseRecord[]>(KEYS.expenses, []);
      if (!expenses.some((e) => e.id === payload.expense.id)) {
        writeJson(KEYS.expenses, [...expenses, payload.expense]);
        upsertEntityDoc('expenses', payload.expense);
      }
    } else if (payload.type === 'admin_expense') {
      const adminExpenses = readJson<ExpenseRecord[]>(KEYS.adminExpenses, []);
      if (!adminExpenses.some((e) => e.id === payload.expense.id)) {
        writeJson(KEYS.adminExpenses, [...adminExpenses, payload.expense]);
        upsertEntityDoc('adminExpenses', payload.expense);
      }
    } else if (payload.type === 'cafe_category') {
      const menu = readJson<CafeMenuCategory[]>(KEYS.cafeMenu, []);
      if (!menu.some((c) => c.id === payload.category.id)) {
        writeJson(KEYS.cafeMenu, [...menu, payload.category]);
        upsertEntityDoc('cafeMenu', payload.category);
      }
    } else if (payload.type === 'cafe_menu_item') {
      const menu = [...readJson<CafeMenuCategory[]>(KEYS.cafeMenu, [])];
      const catIdx = menu.findIndex((c) => c.id === payload.categoryId);
      if (catIdx !== -1) {
        const cat = menu[catIdx];
        if (!cat.items.some((i) => i.id === payload.item.id)) {
          const updatedCat: CafeMenuCategory = {
            ...cat,
            items: [...cat.items, payload.item],
            updated_at: nowIso()
          };
          menu[catIdx] = updatedCat;
          writeJson(KEYS.cafeMenu, menu);
          upsertEntityDoc('cafeMenu', updatedCat);
        }
      } else {
        const stamp = nowIso();
        const restoredCat: CafeMenuCategory = {
          id: payload.categoryId,
          name: payload.categoryName,
          is_active: 1,
          items: [payload.item],
          created_at: stamp,
          updated_at: stamp
        };
        writeJson(KEYS.cafeMenu, [...menu, restoredCat]);
        upsertEntityDoc('cafeMenu', restoredCat);
      }
    }

    const nextBin = bin.filter((item) => item.id !== recycleId);
    writeJson(KEYS.recycleBin, nextBin);
    upsertRecycleBinDoc(nextBin);
    emitRecycleBinChange();
    return entry;
  },

  async permanentlyDeleteRecycleBinItem(recycleId: string): Promise<void> {
    ensureSeeded();
    const bin = readJson<RecycleBinItem[]>(KEYS.recycleBin, []);
    const nextBin = bin.filter((item) => item.id !== recycleId);
    writeJson(KEYS.recycleBin, nextBin);
    upsertRecycleBinDoc(nextBin);
    emitRecycleBinChange();
  },

  async emptyRecycleBin(): Promise<void> {
    ensureSeeded();
    writeJson<RecycleBinItem[]>(KEYS.recycleBin, []);
    upsertRecycleBinDoc([]);
    emitRecycleBinChange();
  },

  exportExpensesExcel(dateOrFilter?: string | ExcelDateFilter): {
    filename: string;
    totalExpenses: number;
    totalRevenue: number;
    netProfit: number;
    count: number;
  } {
    ensureSeeded();
    const { startMs, endMs, fileLabel } = resolveExcelDateRange(dateOrFilter, 'all');

    const expenses = readJson<ExpenseRecord[]>(KEYS.expenses, [])
      .filter((e) => e.recorded_at >= startMs && e.recorded_at < endMs)
      .sort((a, b) => a.recorded_at - b.recorded_at);

    const cafeOrders = readJson<CafeRevenueRecord[]>(KEYS.cafeOrders, [])
      .filter((c) => c.recorded_at >= startMs && c.recorded_at < endMs);
    const bookings = readJson<BookingRecord[]>(KEYS.bookings, []);
    const sessions = getAllSessions();
    const rcRowsList = buildMergedRcRecords(bookings, sessions)
      .filter((r) => r.timeMs >= startMs && r.timeMs < endMs);

    const cafeTotal = cafeOrders.reduce((sum, c) => sum + c.total_amount, 0);
    const rcTotal = rcRowsList.reduce((sum, r) => sum + r.rate, 0);
    const totalRevenue = cafeTotal + rcTotal;
    const totalExpenses = expenses.reduce((sum, e) => sum + e.amount, 0);
    const netProfit = totalRevenue - totalExpenses;

    const categoryMap = new Map<string, { count: number; total: number }>();
    for (const e of expenses) {
      const cur = categoryMap.get(e.category) ?? { count: 0, total: 0 };
      cur.count += 1;
      cur.total += e.amount;
      categoryMap.set(e.category, cur);
    }

    const summaryRows: Array<Array<ExcelCellValue>> = [
      ['Metric / Category', 'Entries', 'Amount (INR)'],
      ["Cafe's Revenue", cafeOrders.length, cafeTotal],
      ['RC Racing Revenue', rcRowsList.length, rcTotal],
      ['Gross Revenue', cafeOrders.length + rcRowsList.length, totalRevenue],
      ['Total Expenses', expenses.length, totalExpenses],
      ['NET PROFIT / BALANCE', '', netProfit]
    ];

    const categoryRows: Array<Array<ExcelCellValue>> = [
      ['Category', 'Entries', 'Total Amount (INR)']
    ];
    for (const [cat, data] of Array.from(categoryMap.entries()).sort((a, b) => b[1].total - a[1].total)) {
      categoryRows.push([cat, data.count, data.total]);
    }
    categoryRows.push(['TOTAL', expenses.length, totalExpenses]);

    const expenseSheetRows: Array<Array<ExcelCellValue>> = [
      ['Date', 'Time', 'Code', 'Title / Description', 'Category', 'Paid To', 'Amount (INR)', 'Payment', 'Notes', 'Date & Time']
    ];
    for (const e of expenses) {
      expenseSheetRows.push([
        excelDateCell(e.recorded_at),
        excelTimeCell(e.recorded_at),
        e.expense_code,
        e.title,
        e.category,
        e.paid_to,
        e.amount,
        e.payment_method,
        e.notes ?? '',
        excelDateTimeCell(e.recorded_at)
      ]);
    }
    expenseSheetRows.push(['TOTAL', '', `${expenses.length} Expenses`, '', '', '', totalExpenses, '', '', '']);

    const filename = downloadExcelWorkbook(`rc-expenses-${fileLabel}.xlsx`, [
      { name: 'Profit & Loss Summary', rows: summaryRows, hasHeader: true, highlightLastRow: true },
      { name: 'Expenses Ledger', rows: expenseSheetRows, hasHeader: true, highlightLastRow: true },
      { name: 'By Category', rows: categoryRows, hasHeader: true, highlightLastRow: true }
    ]);

    return {
      filename,
      totalExpenses,
      totalRevenue,
      netProfit,
      count: expenses.length
    };
  },

  exportAdminExpensesExcel(): {
    filename: string;
    totalExpenses: number;
    count: number;
  } {
    ensureSeeded();
    const adminExpenses = [...readJson<ExpenseRecord[]>(KEYS.adminExpenses, [])].sort(
      (a, b) => a.recorded_at - b.recorded_at
    );
    const totalExpenses = adminExpenses.reduce((sum, e) => sum + e.amount, 0);

    const categoryMap = new Map<string, { count: number; total: number }>();
    for (const e of adminExpenses) {
      const cur = categoryMap.get(e.category) ?? { count: 0, total: 0 };
      cur.count += 1;
      cur.total += e.amount;
      categoryMap.set(e.category, cur);
    }

    const categoryRows: Array<Array<ExcelCellValue>> = [
      ['Category', 'Entries', 'Total Amount (INR)']
    ];
    for (const [cat, data] of Array.from(categoryMap.entries()).sort((a, b) => b[1].total - a[1].total)) {
      categoryRows.push([cat, data.count, data.total]);
    }
    categoryRows.push(['TOTAL', adminExpenses.length, totalExpenses]);

    const expenseSheetRows: Array<Array<ExcelCellValue>> = [
      ['Date', 'Time', 'Code', 'Title / Description', 'Category', 'Paid To', 'Amount (INR)', 'Payment', 'Notes', 'Date & Time']
    ];
    for (const e of adminExpenses) {
      expenseSheetRows.push([
        excelDateCell(e.recorded_at),
        excelTimeCell(e.recorded_at),
        e.expense_code,
        e.title,
        e.category,
        e.paid_to,
        e.amount,
        e.payment_method,
        e.notes ?? '',
        excelDateTimeCell(e.recorded_at)
      ]);
    }
    expenseSheetRows.push(['TOTAL', '', `${adminExpenses.length} Admin Expenses`, '', '', '', totalExpenses, '', '', '']);

    const filename = downloadExcelWorkbook(`rc-admin-expenses-${formatLocalDateKey()}.xlsx`, [
      { name: 'Admin Expenses', rows: expenseSheetRows, hasHeader: true, highlightLastRow: true },
      { name: 'By Category', rows: categoryRows, hasHeader: true, highlightLastRow: true }
    ]);

    return {
      filename,
      totalExpenses,
      count: adminExpenses.length
    };
  }
};
