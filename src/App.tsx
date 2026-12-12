import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  Car,
  CheckCircle2,
  ChevronDown,
  Cloud,
  CloudOff,
  Download,
  Lock,
  Plus,
  RefreshCw,
  Settings,
  ShieldCheck,
  Trash2,
  Unlock,
  User,
  Volume2,
  VolumeX,
  X
} from 'lucide-react';
import { AdminExpensesView } from './components/AdminExpensesView';
import { AdminLockScreen } from './components/AdminLockScreen';
import { CafeRevenueView } from './components/CafeRevenueView';
import { DashboardView } from './components/DashboardView';
import { HeaderClock } from './components/HeaderClock';
import { IntroSplash } from './components/IntroSplash';
import { NewSessionView } from './components/NewSessionView';
import { RecycleBinView } from './components/RecycleBinView';
import { SettingsView } from './components/SettingsView';
import { MobileBottomNav, Sidebar } from './components/Sidebar';
import { TotalExpensesView } from './components/TotalExpensesView';
import { ConfirmModal, type ConfirmDialogOptions } from './components/ui/ConfirmModal';
import { ToastContainer, type ToastItem, type ToastTone } from './components/ui/ToastContainer';
import {
  getCloudSyncStatus,
  hubStore,
  subscribeCloudSyncStatus,
  subscribeRecycleBinChanges,
  subscribeStoreChanges,
  type CloudSyncStatus
} from './services/hubStore';
import type {
  AppTab,
  ApplicationSettings,
  BookingRecord,
  CafeMenuCategory,
  CarInput,
  DashboardStats,
  RacingCar,
  RacingType,
  RacingTypeInput,
  RecycleBinItem,
  SessionRecord,
  SettingsUpdateInput
} from './types';
import { useLiveNow } from './utils/clock';
import { readAdminSessionUnlocked, writeAdminSessionUnlocked } from './utils/auth';
import { playAlertSound, playStartRaceChime, playWarningChime } from './utils/sound';
import { computeSessionTimer } from './utils/timer';

const ACTIVE_TAB_STORAGE_KEY = 'rc_hub_v1_active_tab';
const VALID_TABS: readonly AppTab[] = [
  'dashboard',
  'new-session',
  'cafe-revenue',
  'total-expenses',
  'admin-expenses',
  'settings',
  'recycle-bin'
];
const ADMIN_INACTIVITY_LOCK_MS = 15 * 60 * 1000;

const ADMIN_PROTECTED_TABS = new Set<AppTab>(['recycle-bin', 'admin-expenses']);
const ADMIN_TAB_LABELS: Record<'recycle-bin' | 'admin-expenses', string> = {
  'recycle-bin': 'Recycle Bin',
  'admin-expenses': 'Admin Expenses'
};

function isValidAppTab(value: string | null | undefined): value is AppTab {
  return Boolean(value && (VALID_TABS as readonly string[]).includes(value));
}

function getInitialActiveTab(): AppTab {
  try {
    const hashTab = window.location.hash.replace(/^#/, '');
    if (isValidAppTab(hashTab)) return hashTab;
    const savedTab = window.localStorage.getItem(ACTIVE_TAB_STORAGE_KEY);
    if (isValidAppTab(savedTab)) return savedTab;
  } catch {
    // Ignore storage/location access errors
  }
  return 'dashboard';
}

const DEFAULT_STATS: DashboardStats = {
  totalSessionsToday: 0,
  currentlyPlaying: 0,
  completedSessionsToday: 0,
  totalPlayingMinutesToday: 0
};

const ARENA_BG_STYLE: React.CSSProperties = {
  backgroundImage:
    "radial-gradient(circle at 18% 8%, rgba(255, 102, 0, 0.24), transparent 36%), radial-gradient(circle at 82% 10%, rgba(168, 85, 247, 0.22), transparent 38%), radial-gradient(circle at 52% 0%, rgba(14, 165, 233, 0.20), transparent 42%), linear-gradient(180deg, rgba(6, 8, 15, 0.42) 0%, rgba(6, 8, 15, 0.78) 45%, rgba(6, 8, 15, 0.94) 100%), url('./assets/arena-bg.jpg')"
};

interface SessionWatcherProps {
  sessions: SessionRecord[];
  settings: ApplicationSettings | null;
  onSessionCompleted: (completedSession: SessionRecord) => Promise<void>;
  onStatsTick: (stats: DashboardStats) => void;
}

const SessionWatcher: React.FC<SessionWatcherProps> = React.memo(
  ({ sessions, settings, onSessionCompleted, onStatsTick }) => {
    const hasRunning = useMemo(() => sessions.some((s) => s.status === 'RUNNING'), [sessions]);
    const nowMs = useLiveNow(hasRunning);
    const completingIdsRef = useRef<Set<number>>(new Set());
    const warnedIdsRef = useRef<Set<number>>(new Set());

    // Prune warned IDs for sessions no longer active
    useEffect(() => {
      const activeIds = new Set(sessions.map((s) => s.id));
      for (const id of warnedIdsRef.current) {
        if (!activeIds.has(id)) warnedIdsRef.current.delete(id);
      }
    }, [sessions]);

    // Lightweight 15s stats refresh only while at least one session is running
    useEffect(() => {
      if (!hasRunning) return;
      const timer = window.setInterval(() => {
        void hubStore.getTodayStats().then(onStatsTick);
      }, 15000);
      return () => window.clearInterval(timer);
    }, [hasRunning, onStatsTick]);

    // Monitor active timers for low-time warning and completion
    useEffect(() => {
      if (!hasRunning || !settings) return;
      const threshold = settings.warning_threshold_seconds;

      for (const session of sessions) {
        if (session.status !== 'RUNNING') continue;
        const computed = computeSessionTimer(session, nowMs, threshold);

        if (computed.isWarning && !warnedIdsRef.current.has(session.id)) {
          warnedIdsRef.current.add(session.id);
          playWarningChime(settings.alert_volume);
        } else if (!computed.isWarning && warnedIdsRef.current.has(session.id)) {
          warnedIdsRef.current.delete(session.id);
        }

        if (computed.isExpired && !completingIdsRef.current.has(session.id)) {
          completingIdsRef.current.add(session.id);
          void hubStore
            .completeSession(session.id)
            .then(onSessionCompleted)
            .finally(() => {
              completingIdsRef.current.delete(session.id);
            });
        }
      }
    }, [hasRunning, nowMs, sessions, settings, onSessionCompleted]);

    return null;
  }
);

SessionWatcher.displayName = 'SessionWatcher';

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<AppTab>(getInitialActiveTab);
  const [showIntro, setShowIntro] = useState(true);
  const [isAdminUnlocked, setIsAdminUnlocked] = useState<boolean>(() => readAdminSessionUnlocked());
  const [mountedTabs, setMountedTabs] = useState<Set<AppTab>>(() => {
    const initial = getInitialActiveTab();
    if (ADMIN_PROTECTED_TABS.has(initial) && !readAdminSessionUnlocked()) {
      return new Set<AppTab>(['dashboard']);
    }
    return new Set<AppTab>([initial]);
  });
  const [unlockModal, setUnlockModal] = useState<{
    open: boolean;
    targetLabel: string;
    afterUnlock?: () => void;
  } | null>(null);
  const [stats, setStats] = useState<DashboardStats>(DEFAULT_STATS);
  const [sessions, setSessions] = useState<SessionRecord[]>([]);
  const [recentSessions, setRecentSessions] = useState<SessionRecord[]>([]);
  const [cars, setCars] = useState<RacingCar[]>([]);
  const [racingTypes, setRacingTypes] = useState<RacingType[]>([]);
  const [cafeMenu, setCafeMenu] = useState<CafeMenuCategory[]>([]);
  const [recycleBin, setRecycleBin] = useState<RecycleBinItem[]>([]);
  const [settings, setSettings] = useState<ApplicationSettings | null>(null);
  const [alertBannerSessions, setAlertBannerSessions] = useState<SessionRecord[]>([]);
  const [bootError, setBootError] = useState<string | null>(null);
  const [cloudStatus, setCloudStatus] = useState<CloudSyncStatus>(() => getCloudSyncStatus());
  const [adminMenuOpen, setAdminMenuOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmDialog, setConfirmDialog] = useState<(ConfirmDialogOptions & { open: boolean }) | null>(
    null
  );

  const mainScrollRef = useRef<HTMLElement>(null);
  const adminMenuRef = useRef<HTMLDivElement>(null);
  const toastIdRef = useRef(0);
  const toastTimersRef = useRef<Map<number, number>>(new Map());
  const confirmResolverRef = useRef<((confirmed: boolean) => void) | null>(null);
  const settingsRef = useRef<ApplicationSettings | null>(null);
  const sessionsRef = useRef<SessionRecord[]>([]);
  const carsRef = useRef<RacingCar[]>([]);
  const racingTypesRef = useRef<RacingType[]>([]);
  const activeTabRef = useRef<AppTab>(activeTab);
  const isAdminUnlockedRef = useRef<boolean>(isAdminUnlocked);
  settingsRef.current = settings;
  sessionsRef.current = sessions;
  carsRef.current = cars;
  racingTypesRef.current = racingTypes;
  activeTabRef.current = activeTab;
  isAdminUnlockedRef.current = isAdminUnlocked;

  const dismissToast = useCallback((id: number) => {
    const timer = toastTimersRef.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    (message: string, tone: ToastTone = 'success') => {
      const id = ++toastIdRef.current;
      setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
      const timer = window.setTimeout(() => {
        toastTimersRef.current.delete(id);
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3600);
      toastTimersRef.current.set(id, timer);
    },
    []
  );

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      for (const timer of timers.values()) {
        window.clearTimeout(timer);
      }
      timers.clear();
      if (confirmResolverRef.current) {
        confirmResolverRef.current(false);
        confirmResolverRef.current = null;
      }
    };
  }, []);

  const requestConfirm = useCallback((options: ConfirmDialogOptions): Promise<boolean> => {
    if (confirmResolverRef.current) {
      confirmResolverRef.current(false);
    }
    return new Promise((resolve) => {
      confirmResolverRef.current = resolve;
      setConfirmDialog({ ...options, open: true });
    });
  }, []);

  const handleConfirmResult = useCallback((confirmed: boolean) => {
    setConfirmDialog(null);
    const resolver = confirmResolverRef.current;
    confirmResolverRef.current = null;
    resolver?.(confirmed);
  }, []);

  const handleStatsTick = useCallback((next: DashboardStats) => {
    setStats((prev) =>
      prev.totalSessionsToday === next.totalSessionsToday &&
      prev.currentlyPlaying === next.currentlyPlaying &&
      prev.completedSessionsToday === next.completedSessionsToday &&
      prev.totalPlayingMinutesToday === next.totalPlayingMinutesToday
        ? prev
        : next
    );
  }, []);

  const refreshAllData = useCallback(async () => {
    const [dash, carList, typeList, menuList, binItems, appSettings] = await Promise.all([
      hubStore.getDashboardData(),
      hubStore.getCars(),
      hubStore.getRacingTypes(),
      hubStore.getCafeMenu(),
      hubStore.getRecycleBin(),
      hubStore.getSettings()
    ]);
    setStats(dash.stats);
    setSessions(dash.sessions);
    setRecentSessions(dash.recentSessions);
    setCars(carList);
    setRacingTypes(typeList);
    setCafeMenu(menuList);
    setRecycleBin(binItems);
    setSettings(appSettings);
  }, []);

  const refreshDashboardOnly = useCallback(async () => {
    const dash = await hubStore.getDashboardData();
    setStats(dash.stats);
    setSessions(dash.sessions);
    setRecentSessions(dash.recentSessions);
  }, []);

  useEffect(() => {
    let mounted = true;
    const init = async () => {
      try {
        const recovery = await hubStore.recoverStartup();
        if (!mounted) return;
        await refreshAllData();

        if (recovery.expiredWhileClosed.length > 0) {
          setAlertBannerSessions(recovery.expiredWhileClosed);
          const currentSettings = await hubStore.getSettings();
          playAlertSound(currentSettings.alert_sound, currentSettings.alert_volume);
        }
      } catch (err) {
        if (mounted) {
          setBootError(err instanceof Error ? err.message : 'Failed to initialize RC Racing Hub.');
        }
      }
    };
    void init();
    const unsubStatus = subscribeCloudSyncStatus(setCloudStatus);
    const unsubChanges = subscribeStoreChanges(() => {
      if (mounted) {
        void refreshAllData();
      }
    });
    const unsubRecycleBin = subscribeRecycleBinChanges(() => {
      if (mounted) {
        void hubStore.getRecycleBin().then(setRecycleBin);
      }
    });
    return () => {
      mounted = false;
      unsubStatus();
      unsubChanges();
      unsubRecycleBin();
    };
  }, [refreshAllData]);

  useEffect(() => {
    if (!adminMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (adminMenuRef.current && !adminMenuRef.current.contains(e.target as Node)) {
        setAdminMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAdminMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [adminMenuOpen]);

  const handleSessionCompleted = useCallback(
    async (completedSession: SessionRecord) => {
      const currentSettings = settingsRef.current;
      if (currentSettings) {
        playAlertSound(currentSettings.alert_sound, currentSettings.alert_volume);
      }
      setAlertBannerSessions((prev) => {
        if (prev.some((item) => item.id === completedSession.id)) return prev;
        return [completedSession, ...prev];
      });
      await refreshDashboardOnly();
    },
    [refreshDashboardOnly]
  );

  const lockAdminSession = useCallback((showToast = true) => {
    const wasUnlocked = isAdminUnlockedRef.current;
    isAdminUnlockedRef.current = false;
    writeAdminSessionUnlocked(false);
    setIsAdminUnlocked(false);
    setAdminMenuOpen(false);
    setUnlockModal(null);
    setMountedTabs((prev) => {
      const next = new Set<AppTab>();
      for (const tab of prev) {
        if (!ADMIN_PROTECTED_TABS.has(tab)) next.add(tab);
      }
      if (next.size === 0) next.add('dashboard');
      return next;
    });
    if (showToast && wasUnlocked) {
      notify('Admin session locked.', 'info');
    }
  }, [notify]);

  const syncTabsForTarget = useCallback(
    (targetTab: AppTab) => {
      const leavingProtectedTab =
        ADMIN_PROTECTED_TABS.has(activeTabRef.current) &&
        targetTab !== activeTabRef.current &&
        isAdminUnlockedRef.current;

      if (leavingProtectedTab) {
        lockAdminSession(true);
      }

      if (!ADMIN_PROTECTED_TABS.has(targetTab) || (isAdminUnlockedRef.current && !leavingProtectedTab)) {
        setMountedTabs((prev) => {
          if (prev.has(targetTab)) return prev;
          const next = new Set(prev);
          next.add(targetTab);
          return next;
        });
      }
    },
    [lockAdminSession]
  );

  const handleNavigate = useCallback(
    (tab: AppTab) => {
      syncTabsForTarget(tab);
      setActiveTab(tab);
      setAdminMenuOpen(false);
      mainScrollRef.current?.scrollTo({ top: 0 });
    },
    [syncTabsForTarget]
  );

  const handleAdminUnlockSuccess = useCallback(() => {
    isAdminUnlockedRef.current = true;
    writeAdminSessionUnlocked(true);
    setIsAdminUnlocked(true);
    setMountedTabs((prev) => {
      if (prev.has(activeTab)) return prev;
      const next = new Set(prev);
      next.add(activeTab);
      return next;
    });
    const pendingAction = unlockModal?.afterUnlock;
    setUnlockModal(null);
    notify('Admin access unlocked for this session.', 'success');
    pendingAction?.();
  }, [activeTab, notify, unlockModal]);

  const handleLockAdmin = useCallback(() => {
    const returnTab: AppTab =
      activeTabRef.current === 'admin-expenses' ? 'total-expenses' : 'dashboard';
    lockAdminSession(true);
    setActiveTab((prev) => (ADMIN_PROTECTED_TABS.has(prev) ? returnTab : prev));
  }, [lockAdminSession]);

  useEffect(() => {
    if (!isAdminUnlocked) return;
    let timer = window.setTimeout(() => {
      lockAdminSession(false);
      setActiveTab((prev) =>
        prev === 'admin-expenses'
          ? 'total-expenses'
          : ADMIN_PROTECTED_TABS.has(prev)
            ? 'dashboard'
            : prev
      );
    }, ADMIN_INACTIVITY_LOCK_MS);

    const resetTimer = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        lockAdminSession(false);
        setActiveTab((prev) =>
          prev === 'admin-expenses'
            ? 'total-expenses'
            : ADMIN_PROTECTED_TABS.has(prev)
              ? 'dashboard'
              : prev
        );
      }, ADMIN_INACTIVITY_LOCK_MS);
    };

    window.addEventListener('pointerdown', resetTimer, { passive: true });
    window.addEventListener('keydown', resetTimer, { passive: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointerdown', resetTimer);
      window.removeEventListener('keydown', resetTimer);
    };
  }, [isAdminUnlocked, lockAdminSession]);

  useEffect(() => {
    try {
      window.localStorage.setItem(ACTIVE_TAB_STORAGE_KEY, activeTab);
      const nextHash = `#${activeTab}`;
      if (window.location.hash !== nextHash) {
        if (ADMIN_PROTECTED_TABS.has(activeTab)) {
          window.history.pushState(null, '', nextHash);
        } else {
          window.history.replaceState(null, '', nextHash);
        }
      }
    } catch {
      // Ignore storage/history access errors
    }
  }, [activeTab]);

  useEffect(() => {
    const handleHashChange = () => {
      const hashTab = window.location.hash.replace(/^#/, '');
      if (ADMIN_PROTECTED_TABS.has(activeTabRef.current) && hashTab !== activeTabRef.current) {
        const fallbackTab: AppTab =
          activeTabRef.current === 'admin-expenses' ? 'total-expenses' : 'dashboard';
        syncTabsForTarget(fallbackTab);
        setActiveTab(fallbackTab);
        try {
          window.history.replaceState(null, '', `#${fallbackTab}`);
        } catch {
          // Ignore history access errors
        }
        return;
      }
      if (isValidAppTab(hashTab)) {
        syncTabsForTarget(hashTab);
        setActiveTab(hashTab);
      }
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, [syncTabsForTarget]);

  const handleStartBookingSession = useCallback(
    async (booking: BookingRecord, preferredCarId?: number) => {
      const currentSessions = sessionsRef.current;
      const currentCars = carsRef.current;
      const currentTypes = racingTypesRef.current;

      const busyIds = new Set(
        currentSessions
          .filter((s) => s.status === 'RUNNING' || s.status === 'PAUSED')
          .map((s) => s.car_id)
      );

      let targetCarId = 0;
      if (preferredCarId === 0) {
        targetCarId = 0;
      } else if (preferredCarId !== undefined && preferredCarId > 0) {
        const preferredCar = currentCars.find(
          (c) => c.id === preferredCarId && c.status === 'AVAILABLE' && !busyIds.has(c.id)
        );
        if (!preferredCar) {
          throw new Error('Selected RC car is no longer available.');
        }
        targetCarId = preferredCar.id;
      } else {
        const availableCar = currentCars.find(
          (c) => c.status === 'AVAILABLE' && !busyIds.has(c.id)
        );
        targetCarId = availableCar ? availableCar.id : 0;
      }

      const matchingType =
        currentTypes.find(
          (t) => t.is_active === 1 && t.name.toLowerCase() === booking.track_type.toLowerCase()
        ) ?? currentTypes.find((t) => t.is_active === 1);

      if (!matchingType) {
        throw new Error('No active racing type is available.');
      }

      const created = await hubStore.createSession({
        customerName: booking.customer_name,
        mobileNo: booking.mobile_no,
        carId: targetCarId,
        racingTypeId: matchingType.id,
        allocatedMinutes: booking.time_minutes,
        rate: booking.rate,
        paymentMethod: booking.payment_method,
        bookingId: booking.id
      });

      await hubStore.updateBooking({
        id: booking.id,
        customer_name: booking.customer_name,
        mobile_no: booking.mobile_no,
        time_minutes: booking.time_minutes,
        track_type: booking.track_type,
        rate: booking.rate,
        payment_method: booking.payment_method,
        status: 'STARTED',
        session_id: created.id
      });

      const currentSettings = settingsRef.current;
      if (currentSettings) {
        playStartRaceChime(currentSettings.alert_sound, currentSettings.alert_volume);
      }

      await refreshDashboardOnly();
    },
    [refreshDashboardOnly]
  );

  const handleStartAllPendingBookings = useCallback(
    async (pendingBookings: BookingRecord[]) => {
      if (pendingBookings.length === 0) return;
      const currentSessions = sessionsRef.current;
      const currentCars = carsRef.current;
      const currentTypes = racingTypesRef.current;

      const busyIds = new Set(
        currentSessions
          .filter((s) => s.status === 'RUNNING' || s.status === 'PAUSED')
          .map((s) => s.car_id)
      );

      let startedCount = 0;
      for (const booking of pendingBookings) {
        const freeCar = currentCars.find(
          (c) => c.status === 'AVAILABLE' && !busyIds.has(c.id)
        );
        const targetCarId = freeCar ? freeCar.id : 0;
        if (freeCar) busyIds.add(freeCar.id);

        const matchingType =
          currentTypes.find(
            (t) => t.is_active === 1 && t.name.toLowerCase() === booking.track_type.toLowerCase()
          ) ?? currentTypes.find((t) => t.is_active === 1);

        if (!matchingType) continue;

        const created = await hubStore.createSession({
          customerName: booking.customer_name,
          mobileNo: booking.mobile_no,
          carId: targetCarId,
          racingTypeId: matchingType.id,
          allocatedMinutes: booking.time_minutes,
          rate: booking.rate,
          paymentMethod: booking.payment_method,
          bookingId: booking.id
        });

        await hubStore.updateBooking({
          id: booking.id,
          customer_name: booking.customer_name,
          mobile_no: booking.mobile_no,
          time_minutes: booking.time_minutes,
          track_type: booking.track_type,
          rate: booking.rate,
          payment_method: booking.payment_method,
          status: 'STARTED',
          session_id: created.id
        });
        startedCount += 1;
      }

      if (startedCount > 0) {
        const currentSettings = settingsRef.current;
        if (currentSettings) {
          playStartRaceChime(currentSettings.alert_sound, currentSettings.alert_volume);
        }
        await refreshDashboardOnly();
        notify(`Started ${startedCount} live racing session${startedCount === 1 ? '' : 's'}!`, 'success');
      }
    },
    [notify, refreshDashboardOnly]
  );

  const handleDeleteBooking = useCallback(
    async (bookingId: number) => {
      const { deletedSessionId } = await hubStore.deleteBooking(bookingId);
      if (deletedSessionId !== undefined) {
        setAlertBannerSessions((prev) => prev.filter((s) => s.id !== deletedSessionId));
      }
      await refreshDashboardOnly();
    },
    [refreshDashboardOnly]
  );

  const handleDeleteSession = useCallback(
    async (sessionId: number) => {
      await hubStore.deleteSession(sessionId);
      setAlertBannerSessions((prev) => prev.filter((s) => s.id !== sessionId));
      await refreshDashboardOnly();
    },
    [refreshDashboardOnly]
  );

  const handlePause = useCallback(
    async (sessionId: number) => {
      await hubStore.pauseSession(sessionId);
      await refreshDashboardOnly();
    },
    [refreshDashboardOnly]
  );

  const handleResume = useCallback(
    async (sessionId: number) => {
      await hubStore.resumeSession(sessionId);
      await refreshDashboardOnly();
    },
    [refreshDashboardOnly]
  );

  const handleStop = useCallback(
    async (sessionId: number) => {
      await hubStore.stopSession(sessionId);
      setAlertBannerSessions((prev) => prev.filter((s) => s.id !== sessionId));
      await refreshDashboardOnly();
    },
    [refreshDashboardOnly]
  );

  const handleAcknowledge = useCallback(
    async (sessionId: number) => {
      await hubStore.acknowledgeAlert(sessionId);
      setAlertBannerSessions((prev) => prev.filter((s) => s.id !== sessionId));
      await refreshDashboardOnly();
    },
    [refreshDashboardOnly]
  );

  const handleReplayAlert = useCallback(() => {
    const currentSettings = settingsRef.current;
    if (!currentSettings) return;
    playAlertSound(currentSettings.alert_sound, currentSettings.alert_volume);
  }, []);

  const handleToggleMute = useCallback(async () => {
    const currentSettings = settingsRef.current;
    if (!currentSettings) return;
    const nextSound = currentSettings.alert_sound === 'muted' ? 'race_horn' : 'muted';
    const updated = await hubStore.updateSettings({
      business_name: currentSettings.business_name,
      business_tagline: currentSettings.business_tagline,
      logo_data_url: currentSettings.logo_data_url,
      alert_sound: nextSound,
      alert_volume: currentSettings.alert_volume,
      warning_threshold_seconds: currentSettings.warning_threshold_seconds
    });
    setSettings(updated);
    if (nextSound !== 'muted') {
      playWarningChime(updated.alert_volume);
    }
  }, []);

  const handleSaveSettings = useCallback(async (input: SettingsUpdateInput) => {
    const updated = await hubStore.updateSettings(input);
    setSettings(updated);
  }, []);

  const handleUpdateAdminPin = useCallback(async (currentPin: string, newPin: string) => {
    const updated = await hubStore.updateAdminPin(currentPin, newPin);
    setSettings(updated);
  }, []);

  const handleRestoreRecycleBinItem = useCallback(
    async (recycleId: string) => {
      const restored = await hubStore.restoreRecycleBinItem(recycleId);
      await refreshAllData();
      return restored;
    },
    [refreshAllData]
  );

  const handleDeleteForeverRecycleBinItem = useCallback(async (recycleId: string) => {
    await hubStore.permanentlyDeleteRecycleBinItem(recycleId);
    setRecycleBin(await hubStore.getRecycleBin());
  }, []);

  const handleEmptyRecycleBin = useCallback(async () => {
    await hubStore.emptyRecycleBin();
    setRecycleBin([]);
  }, []);

  const handleAddCar = useCallback(async (input: CarInput) => {
    await hubStore.addCar(input);
    setCars(await hubStore.getCars());
  }, []);

  const handleUpdateCar = useCallback(async (input: CarInput) => {
    await hubStore.updateCar(input);
    setCars(await hubStore.getCars());
  }, []);

  const handleAddRacingType = useCallback(async (input: RacingTypeInput) => {
    await hubStore.addRacingType(input);
    setRacingTypes(await hubStore.getRacingTypes());
  }, []);

  const handleUpdateRacingType = useCallback(async (input: RacingTypeInput) => {
    await hubStore.updateRacingType(input);
    setRacingTypes(await hubStore.getRacingTypes());
  }, []);

  const handleAddCafeCategory = useCallback(async (name: string) => {
    await hubStore.addCafeCategory(name);
    setCafeMenu(await hubStore.getCafeMenu());
  }, []);

  const handleUpdateCafeCategory = useCallback(
    async (id: number, updates: { name?: string; is_active?: boolean }) => {
      await hubStore.updateCafeCategory(id, updates);
      setCafeMenu(await hubStore.getCafeMenu());
    },
    []
  );

  const handleDeleteCafeCategory = useCallback(async (id: number) => {
    await hubStore.deleteCafeCategory(id);
    setCafeMenu(await hubStore.getCafeMenu());
  }, []);

  const handleAddCafeMenuItem = useCallback(
    async (categoryId: number, name: string, price?: number) => {
      await hubStore.addCafeMenuItem(categoryId, name, price);
      setCafeMenu(await hubStore.getCafeMenu());
    },
    []
  );

  const handleUpdateCafeMenuItem = useCallback(
    async (
      categoryId: number,
      itemId: number,
      updates: { name?: string; price?: number | null; is_active?: boolean }
    ) => {
      await hubStore.updateCafeMenuItem(categoryId, itemId, updates);
      setCafeMenu(await hubStore.getCafeMenu());
    },
    []
  );

  const handleDeleteCafeMenuItem = useCallback(async (categoryId: number, itemId: number) => {
    await hubStore.deleteCafeMenuItem(categoryId, itemId);
    setCafeMenu(await hubStore.getCafeMenu());
  }, []);

  const handleExtendSession = useCallback(
    async (sessionId: number, extraMinutes: number) => {
      await hubStore.extendSession(sessionId, extraMinutes);
      await refreshDashboardOnly();
    },
    [refreshDashboardOnly]
  );

  const handleExportBackup = useCallback(() => hubStore.exportBackupFile(), []);

  const { activeCount, expiredCount, fleetReadyCount, fleetDeployableCount } = useMemo(() => {
    let active = 0;
    let expired = 0;
    const busyCarIds = new Set<number>();
    for (const s of sessions) {
      if (s.status === 'RUNNING' || s.status === 'PAUSED') {
        active += 1;
        busyCarIds.add(s.car_id);
      } else if (s.status === 'COMPLETED') {
        expired += 1;
      }
    }
    let ready = 0;
    let deployable = 0;
    for (const c of cars) {
      if (c.status !== 'RETIRED') deployable += 1;
      if (c.status === 'AVAILABLE' && !busyCarIds.has(c.id)) ready += 1;
    }
    return {
      activeCount: active,
      expiredCount: expired,
      fleetReadyCount: ready,
      fleetDeployableCount: deployable
    };
  }, [sessions, cars]);

  const handleIntroComplete = useCallback(() => {
    setShowIntro(false);
  }, []);

  if (bootError) {
    return (
      <div
        className="hub-arena-bg flex min-h-screen items-center justify-center p-6"
        style={ARENA_BG_STYLE}
      >
        <div className="max-w-md rounded-2xl border border-red-500/40 bg-[#0C101B] p-6 text-center shadow-2xl">
          <h1 className="text-xl font-bold text-red-400">Startup Error</h1>
          <p className="mt-2 text-sm text-zinc-300">{bootError}</p>
        </div>
      </div>
    );
  }

  const isMuted = settings?.alert_sound === 'muted';
  const subtitle =
    settings?.business_tagline &&
    settings.business_tagline !== 'MOTORSPORT TIME CONTROL' &&
    settings.business_tagline !== 'Track Time  •  Play More  •  Have Fun'
      ? settings.business_tagline
      : 'The Ultimate RC Racing Club  •  Race  •  Build  •  Explore';

  return (
    <div
      className="hub-arena-bg relative flex h-dvh w-full flex-col overflow-hidden text-zinc-100 md:flex-row"
      style={ARENA_BG_STYLE}
    >
      <SessionWatcher
        sessions={sessions}
        settings={settings}
        onSessionCompleted={handleSessionCompleted}
        onStatsTick={handleStatsTick}
      />

      {showIntro && (
        <IntroSplash
          logoUrl={settings?.logo_data_url}
          businessName={settings?.business_name}
          onComplete={handleIntroComplete}
        />
      )}

      <Sidebar
        activeTab={activeTab}
        onSelectTab={handleNavigate}
        activeCount={activeCount}
        expiredCount={expiredCount}
        settings={settings}
        isAdminUnlocked={isAdminUnlocked}
      />

      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top Header Bar */}
        <header className="relative z-30 flex items-center justify-between gap-1.5 px-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] pb-2 min-[360px]:gap-2 min-[360px]:px-3 sm:px-6 sm:pt-3.5 sm:pb-2.5">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            {settings?.logo_data_url ? (
              <button
                type="button"
                onClick={() => handleNavigate('dashboard')}
                title={`${settings.business_name || 'RC Racing Hub'} - Dashboard`}
                className="shrink-0 cursor-pointer rounded-lg border border-zinc-700/70 bg-[#060911]/80 p-0.5 transition hover:border-zinc-500 md:hidden"
              >
                <img
                  src={settings.logo_data_url}
                  alt={settings.business_name || 'RC Racing Hub'}
                  className="h-7 w-auto max-w-[104px] rounded-md object-contain min-[360px]:h-8 min-[360px]:max-w-[120px] sm:h-9"
                />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleNavigate('dashboard')}
                title="RC X Factor - Dashboard"
                className="logo-shine-wrap group relative flex shrink-0 cursor-pointer items-center rounded-xl px-1 py-0.5 transition-transform duration-200 active:scale-[0.98] md:hidden"
              >
                <div className="pointer-events-none absolute inset-x-1 inset-y-0 rounded-full bg-radial from-red-600/20 via-orange-500/10 to-transparent blur-sm" />
                <img
                  src="./assets/rc-xfactor-logo.png"
                  alt="RC X Factor — The Ultimate RC Racing Club"
                  decoding="async"
                  className="animate-rc-logo relative z-10 h-8 w-auto max-w-[118px] object-contain select-none min-[360px]:h-9 min-[360px]:max-w-[136px] min-[420px]:h-10 min-[420px]:max-w-[155px] sm:h-11 sm:max-w-[175px]"
                />
              </button>
            )}
            <div className={settings?.logo_data_url ? 'min-w-0' : 'sr-only md:not-sr-only md:min-w-0'}>
              <h1 className="truncate text-[13px] font-bold leading-tight tracking-tight text-white min-[360px]:text-sm sm:text-2xl">
                <span className="sm:hidden">Control Center</span>
                <span className="hidden sm:inline">Gaming Control Center</span>
              </h1>
              <p className="mt-0.5 hidden truncate text-xs font-medium text-zinc-300/80 sm:block">
                {subtitle}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            {/* Live Fleet Availability Pill */}
            {fleetDeployableCount > 0 && (
              <button
                type="button"
                onClick={() => handleNavigate(activeTab === 'new-session' ? 'settings' : 'new-session')}
                title="RC Cars Ready / Active Fleet"
                className={`hidden cursor-pointer items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-bold transition md:inline-flex ${
                  fleetReadyCount > 0
                    ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                    : 'border-amber-500/45 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
                }`}
              >
                <Car className="h-3.5 w-3.5" />
                <span className="timer-digits">
                  {fleetReadyCount}/{fleetDeployableCount} Ready
                </span>
              </button>
            )}

            {/* Quick New Session Shortcut */}
            {activeTab !== 'new-session' && (
              <button
                type="button"
                onClick={() => handleNavigate('new-session')}
                className="btn-gamified hidden cursor-pointer items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#FF7A18] to-[#EA580C] px-3 py-1.5 text-xs font-bold text-white shadow-md shadow-orange-600/30 hover:brightness-110 sm:inline-flex"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>New Session</span>
              </button>
            )}

            {/* Date & Clock Card */}
            <HeaderClock />

            {/* Firebase Firestore Cloud Sync Pill */}
            <button
              type="button"
              onClick={() => {
                const detail = cloudStatus.errorMessage
                  ? `${cloudStatus.errorMessage} (Project: ${cloudStatus.projectId})`
                  : `Connected to Firebase Firestore (${cloudStatus.projectId})`;
                notify(
                  detail,
                  cloudStatus.state === 'error'
                    ? 'error'
                    : cloudStatus.state === 'synced'
                      ? 'success'
                      : 'info'
                );
              }}
              title={
                cloudStatus.errorMessage
                  ? `${cloudStatus.errorMessage} (Project: ${cloudStatus.projectId})`
                  : `Connected to Firebase Firestore (${cloudStatus.projectId})`
              }
              className={`hidden cursor-pointer items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition hover:brightness-110 xl:inline-flex ${
                cloudStatus.state === 'synced'
                  ? 'border-emerald-500/35 bg-[#0D111C]/90 text-emerald-300'
                  : cloudStatus.state === 'syncing' || cloudStatus.state === 'connecting'
                    ? 'border-sky-500/35 bg-[#0D111C]/90 text-sky-300'
                    : cloudStatus.state === 'offline'
                      ? 'border-amber-500/40 bg-[#0D111C]/90 text-amber-300'
                      : 'border-red-500/45 bg-red-950/50 text-red-300'
              }`}
            >
              {cloudStatus.state === 'synced' && <Cloud className="h-3.5 w-3.5 text-emerald-400" />}
              {(cloudStatus.state === 'syncing' || cloudStatus.state === 'connecting') && (
                <RefreshCw className="h-3.5 w-3.5 animate-spin text-sky-400" />
              )}
              {cloudStatus.state === 'offline' && <CloudOff className="h-3.5 w-3.5 text-amber-400" />}
              {cloudStatus.state === 'error' && <AlertTriangle className="h-3.5 w-3.5 text-red-400" />}
              <span>
                {cloudStatus.state === 'synced'
                  ? 'Cloud Synced'
                  : cloudStatus.state === 'syncing'
                    ? 'Syncing...'
                    : cloudStatus.state === 'connecting'
                      ? 'Connecting...'
                      : cloudStatus.state === 'offline'
                        ? 'Offline Cache'
                        : 'Sync Error'}
              </span>
            </button>

            {/* Quick Mute Toggle */}
            <button
              type="button"
              onClick={() => void handleToggleMute()}
              title={isMuted ? 'Unmute Alert Sound' : 'Mute Alert Sound'}
              className={`flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl border transition sm:h-9 sm:w-9 ${
                isMuted
                  ? 'border-zinc-700 bg-[#0D111C]/95 text-zinc-400 hover:text-white'
                  : 'border-sky-500/40 bg-[#0D111C]/95 text-sky-400 hover:bg-sky-500/15'
              }`}
            >
              {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>

            {/* Admin Dropdown Pill */}
            <div ref={adminMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setAdminMenuOpen((v) => !v)}
                aria-label="Admin menu"
                className={`inline-flex h-8 cursor-pointer items-center gap-1 rounded-xl border bg-[#0E121D]/95 p-1 text-xs font-semibold text-zinc-100 transition min-[360px]:pr-1.5 sm:h-9 sm:gap-2 sm:py-1 sm:pr-2.5 sm:pl-1.5 ${
                  isAdminUnlocked
                    ? 'border-emerald-500/45 hover:border-emerald-400/70'
                    : 'border-zinc-700/80 hover:border-zinc-500'
                }`}
              >
                <span
                  className={`flex h-6 w-6 items-center justify-center rounded-lg text-white shadow sm:h-6.5 sm:w-6.5 ${
                    isAdminUnlocked
                      ? 'bg-gradient-to-br from-emerald-500 to-teal-600'
                      : 'bg-gradient-to-br from-orange-500 to-amber-600'
                  }`}
                >
                  {isAdminUnlocked ? (
                    <ShieldCheck className="h-3.5 w-3.5" />
                  ) : (
                    <User className="h-3.5 w-3.5" />
                  )}
                </span>
                <span className="hidden sm:inline">
                  {isAdminUnlocked ? 'Admin' : 'Admin Lock'}
                </span>
                <ChevronDown className="hidden h-3.5 w-3.5 text-zinc-400 min-[360px]:inline" />
              </button>

              {adminMenuOpen && (
                <div className="absolute right-0 mt-2 w-56 rounded-xl border border-zinc-700/80 bg-[#0B0F1A]/98 p-1.5 shadow-2xl backdrop-blur-xl">
                  {!isAdminUnlocked && (
                    <button
                      type="button"
                      onClick={() => {
                        setAdminMenuOpen(false);
                        setUnlockModal({ open: true, targetLabel: 'Admin Controls' });
                      }}
                      className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-xs font-semibold text-emerald-300 hover:bg-emerald-500/10"
                    >
                      <Unlock className="h-3.5 w-3.5 text-emerald-400" />
                      <span>Unlock Admin</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleNavigate('settings')}
                    className="flex w-full cursor-pointer items-center justify-between gap-2.5 rounded-lg px-3 py-2.5 text-left text-xs font-semibold text-zinc-200 hover:bg-white/5"
                  >
                    <span className="flex items-center gap-2.5">
                      <Settings className="h-3.5 w-3.5 text-orange-400" />
                      <span>Settings &amp; Fleet</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleNavigate('recycle-bin')}
                    className="flex w-full cursor-pointer items-center justify-between gap-2.5 rounded-lg px-3 py-2.5 text-left text-xs font-semibold text-zinc-200 hover:bg-white/5"
                  >
                    <span className="flex items-center gap-2.5">
                      <Trash2 className="h-3.5 w-3.5 text-amber-400" />
                      <span>Recycle Bin</span>
                    </span>
                    <span className="flex items-center gap-1.5">
                      {isAdminUnlocked && recycleBin.length > 0 && (
                        <span className="timer-digits rounded-full bg-amber-500/20 px-1.5 py-0.2 text-[10px] font-black text-amber-300">
                          {recycleBin.length}
                        </span>
                      )}
                      {!isAdminUnlocked && <Lock className="h-3 w-3 text-zinc-500" />}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAdminMenuOpen(false);
                      const filename = hubStore.exportBackupFile();
                      notify(`Exported backup workbook: ${filename}`, 'success');
                    }}
                    className="flex w-full cursor-pointer items-center justify-between gap-2.5 rounded-lg px-3 py-2.5 text-left text-xs font-semibold text-zinc-200 hover:bg-white/5"
                  >
                    <span className="flex items-center gap-2.5">
                      <Download className="h-3.5 w-3.5 text-sky-400" />
                      <span>Download All Excel</span>
                    </span>
                  </button>
                  {isAdminUnlocked && (
                    <button
                      type="button"
                      onClick={handleLockAdmin}
                      className="mt-1 flex w-full cursor-pointer items-center gap-2.5 rounded-lg border-t border-zinc-800/90 px-3 py-2.5 text-left text-xs font-semibold text-amber-300 hover:bg-amber-500/10"
                    >
                      <Lock className="h-3.5 w-3.5 text-amber-400" />
                      <span>Lock Admin</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Scrollable Main Content */}
        <main
          ref={mainScrollRef}
          className="min-h-0 flex-1 overscroll-y-contain overflow-y-auto px-2.5 pb-2.5 pt-1 sm:px-5 sm:pb-3 lg:px-6 lg:pb-4"
        >
          {alertBannerSessions.length > 0 && activeTab !== 'dashboard' && (
            <div className="mb-4 flex flex-col gap-2.5 rounded-2xl border border-red-500/70 bg-gradient-to-r from-red-950/80 to-[#18121E] px-3.5 py-3 shadow-xl sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3 sm:px-4">
              <div className="flex items-start gap-2.5 sm:items-center sm:gap-3">
                <BellRing className="mt-0.5 h-5 w-5 shrink-0 text-red-400 animate-pulse sm:mt-0" />
                <div className="min-w-0 text-xs sm:text-sm">
                  <span className="font-bold text-red-200">
                    {alertBannerSessions[0].customer_name} ({alertBannerSessions[0].car_name})
                  </span>{' '}
                  <span className="text-red-300/90">session time has completed!</span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleReplayAlert}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-red-400/30 bg-red-500/15 px-3 py-1.5 text-xs font-bold text-red-200 hover:bg-red-500/25"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                  <span>Replay</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleAcknowledge(alertBannerSessions[0].id)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-red-500 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-400"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Acknowledge</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleNavigate('dashboard')}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-bold text-zinc-200 hover:bg-zinc-800"
                >
                  <span>Dashboard</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAlertBannerSessions([])}
                  aria-label="Dismiss alert"
                  className="ml-auto cursor-pointer rounded-lg p-1.5 text-zinc-400 hover:text-white sm:ml-0"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {mountedTabs.has('dashboard') && (
            <div
              className={
                activeTab === 'dashboard'
                  ? 'animate-tab-enter min-h-full md:flex md:h-full md:min-h-0 md:flex-col'
                  : 'hidden'
              }
            >
              <DashboardView
                stats={stats}
                sessions={sessions}
                recentSessions={recentSessions}
                cars={cars}
                warningThresholdSeconds={settings?.warning_threshold_seconds ?? 60}
                onNavigate={handleNavigate}
                onPause={handlePause}
                onResume={handleResume}
                onStop={handleStop}
                onExtend={handleExtendSession}
                onAcknowledge={handleAcknowledge}
                onDeleteSession={handleDeleteSession}
                onReplayAlert={handleReplayAlert}
                onNotify={notify}
                onConfirm={requestConfirm}
              />
            </div>
          )}

          {mountedTabs.has('new-session') && (
            <div
              className={
                activeTab === 'new-session'
                  ? 'animate-tab-enter min-h-full md:flex md:h-full md:min-h-0 md:flex-col'
                  : 'hidden'
              }
            >
              <NewSessionView
                isActive={activeTab === 'new-session'}
                cars={cars}
                racingTypes={racingTypes}
                activeSessions={sessions}
                allSessions={recentSessions}
                warningThresholdSeconds={settings?.warning_threshold_seconds ?? 60}
                alertSound={settings?.alert_sound ?? 'race_horn'}
                alertVolume={settings?.alert_volume ?? 0.85}
                onStartBookingSession={handleStartBookingSession}
                onStartAllPendingBookings={handleStartAllPendingBookings}
                onDeleteBooking={handleDeleteBooking}
                onPause={handlePause}
                onResume={handleResume}
                onStop={handleStop}
                onAcknowledge={handleAcknowledge}
                onReplayAlert={handleReplayAlert}
                onNotify={notify}
                onConfirm={requestConfirm}
              />
            </div>
          )}

          {ADMIN_PROTECTED_TABS.has(activeTab) && !isAdminUnlocked && (
            <AdminLockScreen
              variant="page"
              adminPinHash={settings?.admin_pin_hash}
              targetLabel={ADMIN_TAB_LABELS[activeTab as 'recycle-bin' | 'admin-expenses']}
              cancelLabel={
                activeTab === 'admin-expenses' ? 'Back to Total Expenses' : 'Back to Dashboard'
              }
              onUnlock={handleAdminUnlockSuccess}
              onCancel={() =>
                handleNavigate(activeTab === 'admin-expenses' ? 'total-expenses' : 'dashboard')
              }
            />
          )}

          {mountedTabs.has('cafe-revenue') && (
            <div
              className={
                activeTab === 'cafe-revenue'
                  ? 'animate-tab-enter min-h-full md:flex md:h-full md:flex-col'
                  : 'hidden'
              }
            >
              <CafeRevenueView
                isActive={activeTab === 'cafe-revenue'}
                activeSessions={sessions}
                allSessions={recentSessions}
                racingTypes={racingTypes}
                cafeMenu={cafeMenu}
                onNotify={notify}
                onConfirm={requestConfirm}
              />
            </div>
          )}

          {mountedTabs.has('total-expenses') && (
            <div
              className={
                activeTab === 'total-expenses'
                  ? 'animate-tab-enter min-h-full md:flex md:h-full md:flex-col'
                  : 'hidden'
              }
            >
              <TotalExpensesView
                isActive={activeTab === 'total-expenses'}
                isAdminUnlocked={isAdminUnlocked}
                activeSessions={sessions}
                allSessions={recentSessions}
                onOpenAdminExpenses={() => handleNavigate('admin-expenses')}
                onNotify={notify}
                onConfirm={requestConfirm}
              />
            </div>
          )}

          {isAdminUnlocked && mountedTabs.has('admin-expenses') && (
            <div
              className={
                activeTab === 'admin-expenses'
                  ? 'animate-tab-enter min-h-full md:flex md:h-full md:flex-col'
                  : 'hidden'
              }
            >
              <AdminExpensesView
                isActive={activeTab === 'admin-expenses'}
                onBackToExpenses={() => handleNavigate('total-expenses')}
                onLockAndExit={handleLockAdmin}
                onNotify={notify}
                onConfirm={requestConfirm}
              />
            </div>
          )}

          {mountedTabs.has('settings') && (
            <div
              className={
                activeTab === 'settings'
                  ? 'animate-tab-enter min-h-full md:flex md:h-full md:flex-col'
                  : 'hidden'
              }
            >
              <SettingsView
                settings={settings}
                cars={cars}
                racingTypes={racingTypes}
                cafeMenu={cafeMenu}
                onSaveSettings={handleSaveSettings}
                onAddCar={handleAddCar}
                onUpdateCar={handleUpdateCar}
                onAddRacingType={handleAddRacingType}
                onUpdateRacingType={handleUpdateRacingType}
                onAddCafeCategory={handleAddCafeCategory}
                onUpdateCafeCategory={handleUpdateCafeCategory}
                onDeleteCafeCategory={handleDeleteCafeCategory}
                onAddCafeMenuItem={handleAddCafeMenuItem}
                onUpdateCafeMenuItem={handleUpdateCafeMenuItem}
                onDeleteCafeMenuItem={handleDeleteCafeMenuItem}
                onExportBackup={handleExportBackup}
                onUpdateAdminPin={handleUpdateAdminPin}
                onLockAdmin={handleLockAdmin}
                isAdminUnlocked={isAdminUnlocked}
                recycleBinCount={recycleBin.length}
                onOpenRecycleBin={() => handleNavigate('recycle-bin')}
                onNotify={notify}
                onConfirm={requestConfirm}
              />
            </div>
          )}

          {isAdminUnlocked && mountedTabs.has('recycle-bin') && (
            <div
              className={
                activeTab === 'recycle-bin'
                  ? 'animate-tab-enter min-h-full md:flex md:h-full md:flex-col'
                  : 'hidden'
              }
            >
              <RecycleBinView
                items={recycleBin}
                onRestore={handleRestoreRecycleBinItem}
                onDeleteForever={handleDeleteForeverRecycleBinItem}
                onEmptyBin={handleEmptyRecycleBin}
                onBackToDashboard={() => handleNavigate('dashboard')}
                onNotify={notify}
                onConfirm={requestConfirm}
              />
            </div>
          )}
        </main>

        {/* Mobile Bottom Navigation */}
        <MobileBottomNav
          activeTab={activeTab}
          onSelectTab={handleNavigate}
          activeCount={activeCount}
          expiredCount={expiredCount}
          isAdminUnlocked={isAdminUnlocked}
        />

        {/* Bottom Neon Horizon Trim (Desktop) */}
        <div className="pointer-events-none relative hidden h-1.5 w-full bg-gradient-to-r from-[#FF6B00] via-sky-500 to-purple-600/40 md:block">
          <div className="checkered-strip absolute right-0 top-0 bottom-0 w-64 opacity-70" />
        </div>
      </div>

      {unlockModal?.open && (
        <AdminLockScreen
          variant="modal"
          adminPinHash={settings?.admin_pin_hash}
          targetLabel={unlockModal.targetLabel}
          onUnlock={handleAdminUnlockSuccess}
          onCancel={() => setUnlockModal(null)}
        />
      )}

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      <ConfirmModal
        open={Boolean(confirmDialog?.open)}
        title={confirmDialog?.title ?? ''}
        message={confirmDialog?.message ?? ''}
        confirmLabel={confirmDialog?.confirmLabel}
        cancelLabel={confirmDialog?.cancelLabel}
        tone={confirmDialog?.tone}
        onConfirm={() => handleConfirmResult(true)}
        onCancel={() => handleConfirmResult(false)}
      />
    </div>
  );
};

export default App;
