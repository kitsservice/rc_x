import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  runTransaction,
  setDoc,
  writeBatch,
  type Unsubscribe
} from 'firebase/firestore';
import type {
  ApplicationSettings,
  BookingRecord,
  CafeMenuCategory,
  CafeRevenueRecord,
  CustomerRecord,
  ExpenseRecord,
  RacingCar,
  RacingType,
  RecycleBinItem,
  SessionRecord
} from '../types';
import { db, firebaseConfig, isFirebaseConfigured } from './firebase';

export const COLLECTIONS = {
  cars: 'rc_cars',
  types: 'rc_types',
  customers: 'rc_customers',
  sessions: 'rc_sessions',
  bookings: 'rc_bookings',
  cafeOrders: 'rc_cafe_orders',
  cafeMenu: 'rc_cafe_menu',
  expenses: 'rc_expenses',
  adminExpenses: 'rc_admin_expenses',
  meta: 'rc_meta'
} as const;

export type EntityCollectionKey = Exclude<keyof typeof COLLECTIONS, 'meta'>;

export interface SeqCounters {
  car: number;
  type: number;
  customer: number;
  session: number;
  booking?: number;
  cafeOrder?: number;
  cafeCategory?: number;
  cafeMenuItem?: number;
  expense?: number;
  adminExpense?: number;
}

export type CloudSyncState = 'connecting' | 'synced' | 'syncing' | 'offline' | 'error';

export interface CloudSyncStatus {
  state: CloudSyncState;
  projectId: string;
  lastSyncedAt: number | null;
  errorMessage: string | null;
}

type StatusListener = (status: CloudSyncStatus) => void;
type DataChangeListener = () => void;

export interface LocalStorageAdapter {
  readCars: () => RacingCar[];
  writeCars: (items: RacingCar[]) => void;
  readTypes: () => RacingType[];
  writeTypes: (items: RacingType[]) => void;
  readCustomers: () => CustomerRecord[];
  writeCustomers: (items: CustomerRecord[]) => void;
  readSessions: () => SessionRecord[];
  writeSessions: (items: SessionRecord[]) => void;
  readBookings: () => BookingRecord[];
  writeBookings: (items: BookingRecord[]) => void;
  readCafeOrders: () => CafeRevenueRecord[];
  writeCafeOrders: (items: CafeRevenueRecord[]) => void;
  readCafeMenu: () => CafeMenuCategory[];
  writeCafeMenu: (items: CafeMenuCategory[]) => void;
  readExpenses: () => ExpenseRecord[];
  writeExpenses: (items: ExpenseRecord[]) => void;
  readAdminExpenses: () => ExpenseRecord[];
  writeAdminExpenses: (items: ExpenseRecord[]) => void;
  readSettings: () => ApplicationSettings | null;
  writeSettings: (settings: ApplicationSettings) => void;
  readRecycleBin: () => RecycleBinItem[];
  writeRecycleBin: (items: RecycleBinItem[]) => void;
  readSeq: () => SeqCounters | null;
  writeSeq: (seq: SeqCounters) => void;
  ensureSeeded: () => void;
}

let syncStatus: CloudSyncStatus = {
  state: typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'connecting',
  projectId: firebaseConfig.projectId || 'unconfigured',
  lastSyncedAt: null,
  errorMessage: null
};

const statusListeners = new Set<StatusListener>();
const dataListeners = new Set<DataChangeListener>();
const activeUnsubs: Unsubscribe[] = [];
let initialized = false;
let initPromise: Promise<void> | null = null;
let pendingWrites = 0;

function emitStatus(partial: Partial<CloudSyncStatus>): void {
  syncStatus = { ...syncStatus, ...partial };
  if (syncStatus.state === 'error' && syncStatus.errorMessage) {
    console.error(`[FirestoreSync] (${syncStatus.projectId}): ${syncStatus.errorMessage}`);
  }
  for (const listener of statusListeners) {
    listener(syncStatus);
  }
}

function emitDataChange(): void {
  for (const listener of dataListeners) {
    listener();
  }
}

export function getCloudSyncStatus(): CloudSyncStatus {
  return syncStatus;
}

export function subscribeCloudSyncStatus(listener: StatusListener): () => void {
  statusListeners.add(listener);
  listener(syncStatus);
  return () => {
    statusListeners.delete(listener);
  };
}

export function subscribeStoreChanges(listener: DataChangeListener): () => void {
  dataListeners.add(listener);
  return () => {
    dataListeners.delete(listener);
  };
}

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error('Firestore operation timed out.'));
    }, ms);
    promise.then(
      (val) => {
        window.clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function formatFirestoreError(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err) {
    const code = String((err as { code?: unknown }).code ?? '');
    if (code === 'permission-denied') {
      return 'Firestore permission denied. Check Security Rules in Firebase Console.';
    }
    if (code === 'unavailable') {
      return 'Firestore unavailable (offline). Changes cached locally.';
    }
  }
  return err instanceof Error ? err.message : 'Firestore sync error.';
}

function beginWrite(): void {
  pendingWrites += 1;
  if (syncStatus.state === 'synced' || syncStatus.state === 'connecting') {
    emitStatus({ state: 'syncing' });
  }
}

function endWriteSuccess(): void {
  pendingWrites = Math.max(0, pendingWrites - 1);
  if (pendingWrites === 0) {
    emitStatus({
      state: typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'synced',
      lastSyncedAt: Date.now(),
      errorMessage: null
    });
  }
}

function endWriteError(err: unknown): void {
  pendingWrites = Math.max(0, pendingWrites - 1);
  const isOffline =
    (typeof navigator !== 'undefined' && !navigator.onLine) ||
    (err && typeof err === 'object' && 'code' in err && (err as { code?: string }).code === 'unavailable');

  emitStatus({
    state: isOffline ? 'offline' : 'error',
    errorMessage: formatFirestoreError(err)
  });
}

async function commitBatchInChunks(
  collectionName: string,
  items: Array<{ id: number | string }>
): Promise<void> {
  const firestore = db;
  if (!firestore) return;
  const CHUNK_SIZE = 400;
  for (let i = 0; i < items.length; i += CHUNK_SIZE) {
    const batch = writeBatch(firestore);
    const slice = items.slice(i, i + CHUNK_SIZE);
    for (const item of slice) {
      const ref = doc(firestore, collectionName, String(item.id));
      batch.set(ref, stripUndefined(item));
    }
    await batch.commit();
  }
}

function maxIdOf<T extends { id: number }>(items: T[]): number {
  let max = 0;
  for (let i = 0; i < items.length; i++) {
    if (items[i].id > max) max = items[i].id;
  }
  return max;
}

function maxCafeItemId(categories: CafeMenuCategory[]): number {
  let max = 0;
  for (const cat of categories) {
    for (const item of cat.items) {
      if (item.id > max) max = item.id;
    }
  }
  return max;
}

function mergeSeqCounters(
  remote: SeqCounters | null,
  local: SeqCounters | null,
  adapter: LocalStorageAdapter
): SeqCounters {
  const cars = adapter.readCars();
  const types = adapter.readTypes();
  const customers = adapter.readCustomers();
  const sessions = adapter.readSessions();
  const bookings = adapter.readBookings();
  const cafeOrders = adapter.readCafeOrders();
  const cafeMenu = adapter.readCafeMenu();
  const expenses = adapter.readExpenses();
  const adminExpenses = adapter.readAdminExpenses();

  return {
    car: Math.max(remote?.car ?? 0, local?.car ?? 0, maxIdOf(cars)),
    type: Math.max(remote?.type ?? 0, local?.type ?? 0, maxIdOf(types)),
    customer: Math.max(remote?.customer ?? 0, local?.customer ?? 0, maxIdOf(customers)),
    session: Math.max(remote?.session ?? 0, local?.session ?? 0, maxIdOf(sessions)),
    booking: Math.max(remote?.booking ?? 0, local?.booking ?? 0, maxIdOf(bookings)),
    cafeOrder: Math.max(remote?.cafeOrder ?? 0, local?.cafeOrder ?? 0, maxIdOf(cafeOrders)),
    cafeCategory: Math.max(remote?.cafeCategory ?? 0, local?.cafeCategory ?? 0, maxIdOf(cafeMenu)),
    cafeMenuItem: Math.max(
      remote?.cafeMenuItem ?? 0,
      local?.cafeMenuItem ?? 0,
      maxCafeItemId(cafeMenu)
    ),
    expense: Math.max(remote?.expense ?? 0, local?.expense ?? 0, maxIdOf(expenses)),
    adminExpense: Math.max(remote?.adminExpense ?? 0, local?.adminExpense ?? 0, maxIdOf(adminExpenses))
  };
}

function attachRealtimeListeners(adapter: LocalStorageAdapter): void {
  const firestore = db;
  if (!firestore) return;

  for (const unsub of activeUnsubs) {
    unsub();
  }
  activeUnsubs.length = 0;

  const watchCollection = <T extends { id: number }>(
    colKey: EntityCollectionKey,
    writeLocal: (items: T[]) => void
  ) => {
    let firstSnap = true;
    const unsub = onSnapshot(
      collection(firestore, COLLECTIONS[colKey]),
      (snapshot) => {
        if (firstSnap) {
          firstSnap = false;
          emitStatus({
            state: snapshot.metadata.fromCache && typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'synced',
            lastSyncedAt: Date.now(),
            errorMessage: null
          });
        }
        if (snapshot.empty && snapshot.metadata.fromCache) return;
        const items = snapshot.docs.map((d) => d.data() as T);
        writeLocal(items);
        emitDataChange();
      },
      (err) => {
        emitStatus({
          state: 'error',
          errorMessage: formatFirestoreError(err)
        });
      }
    );
    activeUnsubs.push(unsub);
  };

  watchCollection<RacingCar>('cars', adapter.writeCars);
  watchCollection<RacingType>('types', adapter.writeTypes);
  watchCollection<CustomerRecord>('customers', adapter.writeCustomers);
  watchCollection<SessionRecord>('sessions', adapter.writeSessions);
  watchCollection<BookingRecord>('bookings', adapter.writeBookings);
  watchCollection<CafeRevenueRecord>('cafeOrders', adapter.writeCafeOrders);
  watchCollection<CafeMenuCategory>('cafeMenu', adapter.writeCafeMenu);
  watchCollection<ExpenseRecord>('expenses', adapter.writeExpenses);
  watchCollection<ExpenseRecord>('adminExpenses', adapter.writeAdminExpenses);

  let firstSettings = true;
  activeUnsubs.push(
    onSnapshot(
      doc(firestore, COLLECTIONS.meta, 'settings'),
      (snap) => {
        if (firstSettings) {
          firstSettings = false;
        }
        if (snap.exists()) {
          adapter.writeSettings(snap.data() as ApplicationSettings);
          emitDataChange();
        }
      },
      (err) => {
        emitStatus({ state: 'error', errorMessage: formatFirestoreError(err) });
      }
    )
  );

  activeUnsubs.push(
    onSnapshot(doc(firestore, COLLECTIONS.meta, 'seq'), (snap) => {
      if (snap.exists()) {
        const merged = mergeSeqCounters(snap.data() as SeqCounters, adapter.readSeq(), adapter);
        adapter.writeSeq(merged);
      }
    })
  );

  activeUnsubs.push(
    onSnapshot(
      doc(firestore, COLLECTIONS.meta, 'recycle_bin'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as { items?: RecycleBinItem[] } | undefined;
          if (Array.isArray(data?.items)) {
            adapter.writeRecycleBin(data.items);
            emitDataChange();
          }
        }
      },
      (err) => {
        emitStatus({ state: 'error', errorMessage: formatFirestoreError(err) });
      }
    )
  );
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    if (syncStatus.state === 'offline') {
      emitStatus({ state: 'synced', errorMessage: null });
    }
  });
  window.addEventListener('offline', () => {
    emitStatus({ state: 'offline', errorMessage: 'Browser is offline. Changes queued locally.' });
  });
}

export async function initFirestoreSync(adapter: LocalStorageAdapter): Promise<void> {
  if (initialized) return;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const firestore = db;
    if (!isFirebaseConfigured || !firestore) {
      adapter.ensureSeeded();
      initialized = true;
      emitStatus({
        state: 'error',
        projectId: firebaseConfig.projectId || 'unconfigured',
        errorMessage: 'Missing VITE_FIREBASE_* environment variables.'
      });
      return;
    }

    emitStatus({
      state: typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'connecting'
    });

    try {
      const [
        carsSnap,
        typesSnap,
        customersSnap,
        sessionsSnap,
        bookingsSnap,
        cafeOrdersSnap,
        cafeMenuSnap,
        expensesSnap,
        adminExpensesSnap,
        settingsSnap,
        seqSnap,
        recycleBinSnap
      ] = await withTimeout(
        Promise.all([
          getDocs(collection(firestore, COLLECTIONS.cars)),
          getDocs(collection(firestore, COLLECTIONS.types)),
          getDocs(collection(firestore, COLLECTIONS.customers)),
          getDocs(collection(firestore, COLLECTIONS.sessions)),
          getDocs(collection(firestore, COLLECTIONS.bookings)),
          getDocs(collection(firestore, COLLECTIONS.cafeOrders)),
          getDocs(collection(firestore, COLLECTIONS.cafeMenu)),
          getDocs(collection(firestore, COLLECTIONS.expenses)),
          getDocs(collection(firestore, COLLECTIONS.adminExpenses)),
          getDoc(doc(firestore, COLLECTIONS.meta, 'settings')),
          getDoc(doc(firestore, COLLECTIONS.meta, 'seq')),
          getDoc(doc(firestore, COLLECTIONS.meta, 'recycle_bin'))
        ]),
        7000
      );

      // Hydrate local store from Firestore whenever Firestore has data
      if (!carsSnap.empty) {
        adapter.writeCars(carsSnap.docs.map((d) => d.data() as RacingCar));
      }
      if (!typesSnap.empty) {
        adapter.writeTypes(typesSnap.docs.map((d) => d.data() as RacingType));
      }
      if (!customersSnap.empty) {
        adapter.writeCustomers(customersSnap.docs.map((d) => d.data() as CustomerRecord));
      }
      if (!sessionsSnap.empty) {
        adapter.writeSessions(sessionsSnap.docs.map((d) => d.data() as SessionRecord));
      }
      if (!bookingsSnap.empty) {
        adapter.writeBookings(bookingsSnap.docs.map((d) => d.data() as BookingRecord));
      }
      if (!cafeOrdersSnap.empty) {
        adapter.writeCafeOrders(cafeOrdersSnap.docs.map((d) => d.data() as CafeRevenueRecord));
      }
      if (!cafeMenuSnap.empty) {
        adapter.writeCafeMenu(cafeMenuSnap.docs.map((d) => d.data() as CafeMenuCategory));
      }
      if (!expensesSnap.empty) {
        adapter.writeExpenses(expensesSnap.docs.map((d) => d.data() as ExpenseRecord));
      }
      if (!adminExpensesSnap.empty) {
        adapter.writeAdminExpenses(adminExpensesSnap.docs.map((d) => d.data() as ExpenseRecord));
      }
      if (settingsSnap.exists()) {
        adapter.writeSettings(settingsSnap.data() as ApplicationSettings);
      }
      if (recycleBinSnap.exists()) {
        const rbData = recycleBinSnap.data() as { items?: RecycleBinItem[] } | undefined;
        if (Array.isArray(rbData?.items)) {
          adapter.writeRecycleBin(rbData.items);
        }
      }

      // Ensure defaults are seeded for anything missing in both Firestore and localStorage
      adapter.ensureSeeded();

      // Upload any local-only collections / initial seeded defaults to Firestore
      const uploads: Array<Promise<void>> = [];
      if (carsSnap.empty && adapter.readCars().length > 0) {
        uploads.push(commitBatchInChunks(COLLECTIONS.cars, adapter.readCars()));
      }
      if (typesSnap.empty && adapter.readTypes().length > 0) {
        uploads.push(commitBatchInChunks(COLLECTIONS.types, adapter.readTypes()));
      }
      if (customersSnap.empty && adapter.readCustomers().length > 0) {
        uploads.push(commitBatchInChunks(COLLECTIONS.customers, adapter.readCustomers()));
      }
      if (sessionsSnap.empty && adapter.readSessions().length > 0) {
        uploads.push(commitBatchInChunks(COLLECTIONS.sessions, adapter.readSessions()));
      }
      if (bookingsSnap.empty && adapter.readBookings().length > 0) {
        uploads.push(commitBatchInChunks(COLLECTIONS.bookings, adapter.readBookings()));
      }
      if (cafeOrdersSnap.empty && adapter.readCafeOrders().length > 0) {
        uploads.push(commitBatchInChunks(COLLECTIONS.cafeOrders, adapter.readCafeOrders()));
      }
      if (cafeMenuSnap.empty && adapter.readCafeMenu().length > 0) {
        uploads.push(commitBatchInChunks(COLLECTIONS.cafeMenu, adapter.readCafeMenu()));
      }
      if (expensesSnap.empty && adapter.readExpenses().length > 0) {
        uploads.push(commitBatchInChunks(COLLECTIONS.expenses, adapter.readExpenses()));
      }
      if (adminExpensesSnap.empty && adapter.readAdminExpenses().length > 0) {
        uploads.push(commitBatchInChunks(COLLECTIONS.adminExpenses, adapter.readAdminExpenses()));
      }
      if (!settingsSnap.exists()) {
        const localSettings = adapter.readSettings();
        if (localSettings) {
          uploads.push(setDoc(doc(firestore, COLLECTIONS.meta, 'settings'), stripUndefined(localSettings)));
        }
      }
      if (!recycleBinSnap.exists()) {
        const localRecycleBin = adapter.readRecycleBin();
        if (localRecycleBin.length > 0) {
          uploads.push(
            setDoc(doc(firestore, COLLECTIONS.meta, 'recycle_bin'), {
              items: stripUndefined(localRecycleBin),
              updated_at: new Date().toISOString()
            })
          );
        }
      }

      const mergedSeq = mergeSeqCounters(
        seqSnap.exists() ? (seqSnap.data() as SeqCounters) : null,
        adapter.readSeq(),
        adapter
      );
      adapter.writeSeq(mergedSeq);
      uploads.push(setDoc(doc(firestore, COLLECTIONS.meta, 'seq'), stripUndefined(mergedSeq), { merge: true }));

      if (uploads.length > 0) {
        await withTimeout(Promise.all(uploads), 7000);
      }

      attachRealtimeListeners(adapter);
      initialized = true;
      emitStatus({
        state: typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'synced',
        lastSyncedAt: Date.now(),
        errorMessage: null
      });
    } catch (err) {
      adapter.ensureSeeded();
      attachRealtimeListeners(adapter);
      initialized = true;
      const isOffline =
        (typeof navigator !== 'undefined' && !navigator.onLine) ||
        (err && typeof err === 'object' && 'code' in err && (err as { code?: string }).code === 'unavailable');

      emitStatus({
        state: isOffline ? 'offline' : 'error',
        errorMessage: formatFirestoreError(err)
      });
    }
  })();

  return initPromise;
}

export async function allocateNextId(
  field: keyof SeqCounters,
  adapter: LocalStorageAdapter
): Promise<number> {
  const localMerged = mergeSeqCounters(null, adapter.readSeq(), adapter);
  const localNext = (localMerged[field] ?? 0) + 1;
  const firestore = db;

  if (!isFirebaseConfigured || !firestore) {
    const fallbackSeq: SeqCounters = { ...localMerged, [field]: localNext };
    adapter.writeSeq(fallbackSeq);
    return localNext;
  }

  if ((typeof navigator !== 'undefined' && !navigator.onLine) || syncStatus.state === 'offline') {
    const fallbackSeq: SeqCounters = { ...localMerged, [field]: localNext };
    adapter.writeSeq(fallbackSeq);
    void setDoc(doc(firestore, COLLECTIONS.meta, 'seq'), stripUndefined(fallbackSeq), { merge: true }).catch(
      () => undefined
    );
    return localNext;
  }

  try {
    const seqRef = doc(firestore, COLLECTIONS.meta, 'seq');
    const allocated = await withTimeout(
      runTransaction(firestore, async (tx) => {
        const snap = await tx.get(seqRef);
        const remote = snap.exists() ? (snap.data() as SeqCounters) : null;
        const current = Math.max(remote?.[field] ?? 0, localMerged[field] ?? 0);
        const nextVal = current + 1;
        const updated: SeqCounters = { ...localMerged, ...(remote ?? {}), [field]: nextVal };
        tx.set(seqRef, stripUndefined(updated), { merge: true });
        return nextVal;
      }),
      1500
    );
    adapter.writeSeq({ ...localMerged, [field]: allocated });
    return allocated;
  } catch {
    const fallbackSeq: SeqCounters = { ...localMerged, [field]: localNext };
    adapter.writeSeq(fallbackSeq);
    void setDoc(doc(firestore, COLLECTIONS.meta, 'seq'), stripUndefined(fallbackSeq), { merge: true }).catch(
      () => undefined
    );
    return localNext;
  }
}

function canWriteCloud(): boolean {
  return Boolean(isFirebaseConfigured && db);
}

export function upsertEntityDoc<T extends { id: number }>(
  colKey: EntityCollectionKey,
  record: T
): void {
  if (!canWriteCloud() || !db) return;
  beginWrite();
  void setDoc(doc(db, COLLECTIONS[colKey], String(record.id)), stripUndefined(record))
    .then(() => {
      endWriteSuccess();
    })
    .catch((err) => {
      endWriteError(err);
    });
}

export function deleteEntityDoc(colKey: EntityCollectionKey, id: number): void {
  if (!canWriteCloud() || !db) return;
  beginWrite();
  void deleteDoc(doc(db, COLLECTIONS[colKey], String(id)))
    .then(() => {
      endWriteSuccess();
    })
    .catch((err) => {
      endWriteError(err);
    });
}

export function upsertSettingsDoc(settings: ApplicationSettings): void {
  if (!canWriteCloud() || !db) return;
  beginWrite();
  void setDoc(doc(db, COLLECTIONS.meta, 'settings'), stripUndefined(settings))
    .then(() => {
      endWriteSuccess();
    })
    .catch((err) => {
      endWriteError(err);
    });
}

export function upsertRecycleBinDoc(items: RecycleBinItem[]): void {
  if (!canWriteCloud() || !db) return;
  beginWrite();
  void setDoc(doc(db, COLLECTIONS.meta, 'recycle_bin'), {
    items: stripUndefined(items),
    updated_at: new Date().toISOString()
  })
    .then(() => {
      endWriteSuccess();
    })
    .catch((err) => {
      endWriteError(err);
    });
}
