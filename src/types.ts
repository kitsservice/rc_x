export type CarStatus = 'AVAILABLE' | 'MAINTENANCE' | 'RETIRED';
export type SessionStatus = 'RUNNING' | 'PAUSED' | 'COMPLETED' | 'STOPPED';
export type BookingStatus = 'PENDING' | 'STARTED' | 'COMPLETED' | 'STOPPED';
export type AlertSoundPreset = 'race_horn' | 'pit_chime' | 'digital_beep' | 'triple_klaxon' | 'muted';
export type AppTab =
  | 'dashboard'
  | 'new-session'
  | 'cafe-revenue'
  | 'total-expenses'
  | 'admin-expenses'
  | 'settings'
  | 'recycle-bin';

export type DateFilterPreset = 'today' | 'yesterday' | 'last7days' | 'all' | 'custom';

export interface RacingCar {
  id: number;
  name: string;
  car_code: string;
  model: string;
  status: CarStatus;
  image_url?: string;
  created_at: string;
  updated_at: string;
}

export interface RacingType {
  id: number;
  name: string;
  description: string;
  default_duration_minutes: number;
  default_rate?: number;
  accent_color: string;
  is_active: number;
  created_at: string;
  updated_at: string;
}

export interface CustomerRecord {
  id: number;
  name: string;
  mobile_no?: string;
  created_at: string;
  updated_at: string;
}

export interface PauseInterval {
  pausedAt: number;
  resumedAt: number | null;
  durationMs: number;
}

export interface SessionRecord {
  id: number;
  session_code: string;
  customer_id: number;
  customer_name: string;
  mobile_no?: string;
  car_id: number;
  car_name: string;
  car_code: string;
  racing_type_id: number;
  racing_type_name: string;
  racing_type_color: string;
  allocated_minutes: number;
  allocated_seconds: number;
  rate?: number;
  payment_method?: CafePaymentMethod;
  booking_id?: number;
  started_at: number;
  ended_at: number | null;
  paused_at: number | null;
  total_paused_ms: number;
  pause_count: number;
  pause_history: string;
  status: SessionStatus;
  alert_acknowledged: number;
  created_at: string;
  updated_at: string;
}

export interface ApplicationSettings {
  id: number;
  business_name: string;
  business_tagline: string;
  logo_data_url: string;
  alert_sound: AlertSoundPreset;
  alert_volume: number;
  warning_threshold_seconds: number;
  admin_pin_hash?: string;
  updated_at: string;
}

export interface DashboardStats {
  totalSessionsToday: number;
  currentlyPlaying: number;
  completedSessionsToday: number;
  totalPlayingMinutesToday: number;
}

export interface CreateSessionInput {
  customerName: string;
  mobileNo?: string;
  carId?: number;
  racingTypeId: number;
  allocatedMinutes: number;
  rate?: number;
  paymentMethod?: CafePaymentMethod;
  bookingId?: number;
}

export interface CarInput {
  id?: number;
  name: string;
  car_code: string;
  model: string;
  status: CarStatus;
  image_url?: string;
}

export interface RacingTypeInput {
  id?: number;
  name: string;
  description: string;
  default_duration_minutes: number;
  default_rate?: number;
  accent_color: string;
  is_active: boolean;
}

export interface SettingsUpdateInput {
  business_name: string;
  business_tagline: string;
  logo_data_url: string;
  alert_sound: AlertSoundPreset;
  alert_volume: number;
  warning_threshold_seconds: number;
  admin_pin_hash?: string;
}

export interface HistoryFilterInput {
  search?: string;
  datePreset?: 'today' | 'yesterday' | 'last7days' | 'all' | 'custom';
  customDate?: string;
  status?: 'ALL' | SessionStatus;
}

export interface StartupRecoveryResult {
  recoveredSessions: SessionRecord[];
  expiredWhileClosed: SessionRecord[];
}

export interface BookingRecord {
  id: number;
  booking_code: string;
  customer_name: string;
  mobile_no?: string;
  time_minutes: number;
  track_type: string;
  rate: number;
  payment_method?: CafePaymentMethod;
  status: BookingStatus;
  session_id?: number;
  created_at: string;
  updated_at: string;
}

export interface BookingInput {
  id?: number;
  customer_name: string;
  mobile_no?: string;
  time_minutes: number;
  track_type: string;
  rate: number;
  payment_method?: CafePaymentMethod;
  status?: BookingStatus;
  session_id?: number;
}

export type CafePaymentMethod = 'CASH' | 'UPI' | 'CARD';

export interface CafeRevenueRecord {
  id: number;
  entry_code: string;
  item_name: string;
  category: string;
  customer_name: string;
  quantity: number;
  unit_price: number;
  total_amount: number;
  payment_method: CafePaymentMethod;
  notes?: string;
  recorded_at: number;
  created_at: string;
  updated_at: string;
}

export interface CafeRevenueInput {
  id?: number;
  item_name: string;
  category: string;
  customer_name?: string;
  quantity: number;
  unit_price: number;
  payment_method: CafePaymentMethod;
  notes?: string;
  recorded_at?: number;
}

export interface CafeMenuItem {
  id: number;
  name: string;
  price?: number;
  is_active: number;
  created_at: string;
  updated_at: string;
}

export interface CafeMenuCategory {
  id: number;
  name: string;
  is_active: number;
  items: CafeMenuItem[];
  created_at: string;
  updated_at: string;
}

export interface ExpenseRecord {
  id: number;
  expense_code: string;
  title: string;
  category: string;
  paid_to: string;
  amount: number;
  payment_method: CafePaymentMethod;
  notes?: string;
  recorded_at: number;
  created_at: string;
  updated_at: string;
}

export interface ExpenseInput {
  id?: number;
  title: string;
  category: string;
  paid_to?: string;
  amount: number;
  payment_method: CafePaymentMethod;
  notes?: string;
  recorded_at?: number;
}

export type RecycleBinEntityType =
  | 'session'
  | 'booking'
  | 'cafe_order'
  | 'expense'
  | 'admin_expense'
  | 'cafe_category'
  | 'cafe_menu_item';

export type RecycleBinPayload =
  | {
      type: 'session';
      session: SessionRecord;
      linkedBookings: BookingRecord[];
    }
  | {
      type: 'booking';
      booking: BookingRecord;
      linkedSession?: SessionRecord;
    }
  | {
      type: 'cafe_order';
      order: CafeRevenueRecord;
    }
  | {
      type: 'expense';
      expense: ExpenseRecord;
    }
  | {
      type: 'admin_expense';
      expense: ExpenseRecord;
    }
  | {
      type: 'cafe_category';
      category: CafeMenuCategory;
    }
  | {
      type: 'cafe_menu_item';
      categoryId: number;
      categoryName: string;
      item: CafeMenuItem;
    };

export interface RecycleBinItem {
  id: string;
  entity_type: RecycleBinEntityType;
  code: string;
  title: string;
  subtitle: string;
  amount?: number;
  deleted_at: number;
  payload: RecycleBinPayload;
}
