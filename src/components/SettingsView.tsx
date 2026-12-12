import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BellRing,
  Car,
  CheckCircle2,
  Coffee,
  Download,
  Flag,
  ImagePlus,
  KeyRound,
  Lock,
  Plus,
  RotateCcw,
  Save,
  Settings,
  ShieldCheck,
  Trash2,
  Volume2
} from 'lucide-react';
import type {
  AlertSoundPreset,
  ApplicationSettings,
  CafeMenuCategory,
  CafeMenuItem,
  CarInput,
  CarStatus,
  RacingCar,
  RacingType,
  RacingTypeInput,
  SettingsUpdateInput
} from '../types';
import { CAR_IMAGE_PRESETS, DEFAULT_RACING_TRACKS, getCarImage } from '../utils/cars';
import { isValidAdminPinFormat } from '../utils/auth';
import { playAlertSound } from '../utils/sound';
import type { ConfirmDialogOptions } from './ui/ConfirmModal';
import { ThemedSelect, type SelectOption } from './ui/ThemedSelect';
import type { ToastTone } from './ui/ToastContainer';

type SettingsSubPage = 'general' | 'cafe';
const SETTINGS_SUBPAGE_KEY = 'rc_hub_v1_settings_subpage';

function getInitialSettingsSubPage(): SettingsSubPage {
  try {
    return window.localStorage.getItem(SETTINGS_SUBPAGE_KEY) === 'cafe' ? 'cafe' : 'general';
  } catch {
    return 'general';
  }
}

interface SettingsViewProps {
  settings: ApplicationSettings | null;
  cars: RacingCar[];
  racingTypes: RacingType[];
  cafeMenu: CafeMenuCategory[];
  onSaveSettings: (input: SettingsUpdateInput) => Promise<void>;
  onAddCar: (input: CarInput) => Promise<void>;
  onUpdateCar: (input: CarInput) => Promise<void>;
  onAddRacingType: (input: RacingTypeInput) => Promise<void>;
  onUpdateRacingType: (input: RacingTypeInput) => Promise<void>;
  onAddCafeCategory: (name: string) => Promise<void>;
  onUpdateCafeCategory: (id: number, updates: { name?: string; is_active?: boolean }) => Promise<void>;
  onDeleteCafeCategory: (id: number) => Promise<void>;
  onAddCafeMenuItem: (categoryId: number, name: string, price?: number) => Promise<void>;
  onUpdateCafeMenuItem: (
    categoryId: number,
    itemId: number,
    updates: { name?: string; price?: number | null; is_active?: boolean }
  ) => Promise<void>;
  onDeleteCafeMenuItem: (categoryId: number, itemId: number) => Promise<void>;
  onExportBackup: () => string;
  onUpdateAdminPin: (currentPin: string, newPin: string) => Promise<void>;
  onLockAdmin: () => void;
  isAdminUnlocked: boolean;
  recycleBinCount: number;
  onOpenRecycleBin: () => void;
  onNotify: (message: string, tone?: ToastTone) => void;
  onConfirm: (options: ConfirmDialogOptions) => Promise<boolean>;
}

const SOUND_PRESETS: Array<{ value: AlertSoundPreset; label: string }> = [
  { value: 'race_horn', label: 'Race Horn (Default)' },
  { value: 'pit_chime', label: 'Pit Lane Chime' },
  { value: 'digital_beep', label: 'Digital Lap Beep' },
  { value: 'triple_klaxon', label: 'Triple Klaxon' },
  { value: 'muted', label: 'Muted' }
];

const CAR_STATUS_OPTIONS: readonly SelectOption[] = [
  { value: 'AVAILABLE', label: 'Available', dotColor: '#34d399' },
  { value: 'MAINTENANCE', label: 'Maintenance', dotColor: '#fbbf24' },
  { value: 'RETIRED', label: 'Retired', dotColor: '#71717a' }
];

const CAR_STYLE_OPTIONS: readonly SelectOption[] = CAR_IMAGE_PRESETS.map((preset) => ({
  value: preset.url,
  label: preset.label
}));

const DEFAULT_RATES_BY_NAME: Record<string, number> = Object.fromEntries(
  DEFAULT_RACING_TRACKS.map((t) => [t.name.toLowerCase(), t.defaultRate])
);

const MAX_LOGO_BYTES = 512 * 1024;
const ALLOWED_LOGO_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp'
]);

export const SettingsView: React.FC<SettingsViewProps> = React.memo(({
  settings,
  cars,
  racingTypes,
  cafeMenu,
  onSaveSettings,
  onAddCar,
  onUpdateCar,
  onAddRacingType,
  onUpdateRacingType,
  onAddCafeCategory,
  onUpdateCafeCategory,
  onDeleteCafeCategory,
  onAddCafeMenuItem,
  onUpdateCafeMenuItem,
  onDeleteCafeMenuItem,
  onExportBackup,
  onUpdateAdminPin,
  onLockAdmin,
  isAdminUnlocked,
  recycleBinCount,
  onOpenRecycleBin,
  onNotify,
  onConfirm
}) => {
  const [subPage, setSubPage] = useState<SettingsSubPage>(getInitialSettingsSubPage);
  const [businessName, setBusinessName] = useState(
    settings?.business_name && settings.business_name !== 'RC RACING HUB'
      ? settings.business_name
      : 'RC X FACTOR'
  );
  const [tagline, setTagline] = useState(
    settings?.business_tagline && settings.business_tagline !== 'Track Time  •  Play More  •  Have Fun'
      ? settings.business_tagline
      : 'THE ULTIMATE RC RACING CLUB'
  );
  const [logoDataUrl, setLogoDataUrl] = useState(settings?.logo_data_url || '');
  const [alertSound, setAlertSound] = useState<AlertSoundPreset>(
    settings?.alert_sound || 'race_horn'
  );
  const [alertVolume, setAlertVolume] = useState<number>(settings?.alert_volume ?? 0.85);
  const [warningSeconds, setWarningSeconds] = useState<number>(
    settings?.warning_threshold_seconds ?? 60
  );
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);

  // Add Car form
  const [newCarName, setNewCarName] = useState('');
  const [newCarCode, setNewCarCode] = useState('');
  const [newCarModel, setNewCarModel] = useState('');
  const [newCarImage, setNewCarImage] = useState<string>(CAR_IMAGE_PRESETS[0].url);

  // Add Track Type form
  const [newTrackName, setNewTrackName] = useState('');
  const [newTrackMins, setNewTrackMins] = useState('15');
  const [newTrackRate, setNewTrackRate] = useState('250');
  const [newTrackColor, setNewTrackColor] = useState('#00D4FF');

  // Add Cafe Category form
  const [newCafeCategory, setNewCafeCategory] = useState('');

  // Admin PIN form
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmNewPin, setConfirmNewPin] = useState('');
  const [savingPin, setSavingPin] = useState(false);

  const handleSelectSubPage = (page: SettingsSubPage) => {
    setSubPage(page);
    try {
      window.localStorage.setItem(SETTINGS_SUBPAGE_KEY, page);
    } catch {
      // Ignore storage errors
    }
  };

  const totalCafeItems = useMemo(
    () => cafeMenu.reduce((sum, cat) => sum + cat.items.length, 0),
    [cafeMenu]
  );

  useEffect(() => {
    if (!settings) return;
    setBusinessName(
      settings.business_name && settings.business_name !== 'RC RACING HUB'
        ? settings.business_name
        : 'RC X FACTOR'
    );
    setTagline(
      settings.business_tagline && settings.business_tagline !== 'Track Time  •  Play More  •  Have Fun'
        ? settings.business_tagline
        : 'THE ULTIMATE RC RACING CLUB'
    );
    setLogoDataUrl(settings.logo_data_url || '');
    setAlertSound(settings.alert_sound);
    setAlertVolume(settings.alert_volume);
    setWarningSeconds(settings.warning_threshold_seconds);
  }, [settings]);

  const showNotice = (msg: string) => {
    setErrorNotice(null);
    setSavedNotice(msg);
    onNotify(msg, 'success');
  };

  const showError = (err: unknown) => {
    const msg = err instanceof Error ? err.message : 'Operation failed.';
    setSavedNotice(null);
    setErrorNotice(msg);
    onNotify(msg, 'error');
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!ALLOWED_LOGO_MIME_TYPES.has(file.type)) {
      setErrorNotice('Please select a PNG, JPG, or WebP image.');
      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      setErrorNotice('Logo image must be 512 KB or smaller.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result.startsWith('data:image/')) {
        setLogoDataUrl(reader.result);
        setErrorNotice(null);
      } else {
        setErrorNotice('Invalid image file.');
      }
    };
    reader.onerror = () => {
      setErrorNotice('Unable to read the selected logo image.');
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedNotice(null);
    setErrorNotice(null);
    try {
      await onSaveSettings({
        business_name: businessName.trim() || 'RC X FACTOR',
        business_tagline: tagline.trim(),
        logo_data_url: logoDataUrl,
        alert_sound: alertSound,
        alert_volume: alertVolume,
        warning_threshold_seconds: warningSeconds
      });
      showNotice('Settings saved & synced.');
    } catch (err) {
      showError(err);
    } finally {
      setSaving(false);
    }
  };

  const handleBackup = () => {
    const filename = onExportBackup();
    showNotice(`Downloaded Excel workbook: ${filename}`);
  };

  const handleUpdatePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedCurrent = currentPin.trim();
    const cleanedNew = newPin.trim();
    const cleanedConfirm = confirmNewPin.trim();

    if (!cleanedCurrent) {
      showError(new Error('Please enter your current Admin password/PIN.'));
      return;
    }
    if (!isValidAdminPinFormat(cleanedNew)) {
      showError(new Error('New Admin password/PIN must be 4 to 32 characters.'));
      return;
    }
    if (cleanedNew !== cleanedConfirm) {
      showError(new Error('New password/PIN and confirmation do not match.'));
      return;
    }

    setSavingPin(true);
    setSavedNotice(null);
    setErrorNotice(null);
    try {
      await onUpdateAdminPin(cleanedCurrent, cleanedNew);
      setCurrentPin('');
      setNewPin('');
      setConfirmNewPin('');
      showNotice('Admin password/PIN updated & synced.');
    } catch (err) {
      showError(err);
    } finally {
      setSavingPin(false);
    }
  };

  const handleCarStatusChange = async (car: RacingCar, status: CarStatus) => {
    try {
      await onUpdateCar({
        id: car.id,
        name: car.name,
        car_code: car.car_code,
        model: car.model,
        status,
        image_url: car.image_url
      });
      showNotice(`${car.name} marked as ${status.toLowerCase()}.`);
    } catch (err) {
      showError(err);
    }
  };

  const handleAddCarSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await onAddCar({
        name: newCarName,
        car_code: newCarCode,
        model: newCarModel,
        status: 'AVAILABLE',
        image_url: newCarImage
      });
      setNewCarName('');
      setNewCarCode('');
      setNewCarModel('');
      showNotice('Added new RC car to fleet.');
    } catch (err) {
      showError(err);
    }
  };

  const handleToggleTrackActive = async (track: RacingType) => {
    try {
      await onUpdateRacingType({
        id: track.id,
        name: track.name,
        description: track.description,
        default_duration_minutes: track.default_duration_minutes,
        default_rate: track.default_rate,
        accent_color: track.accent_color,
        is_active: track.is_active !== 1
      });
      showNotice(`${track.name} ${track.is_active === 1 ? 'disabled' : 'enabled'}.`);
    } catch (err) {
      showError(err);
    }
  };

  const handleTrackDefaultsBlur = async (
    track: RacingType,
    nextMinutes: number,
    nextRate: number
  ) => {
    const safeMins = Math.min(480, Math.max(1, Math.round(nextMinutes || track.default_duration_minutes)));
    const safeRate = Math.max(0, Math.round((nextRate || 0) * 100) / 100);
    const prevRate = track.default_rate ?? DEFAULT_RATES_BY_NAME[track.name.toLowerCase()] ?? 200;
    if (safeMins === track.default_duration_minutes && safeRate === prevRate) return;
    try {
      await onUpdateRacingType({
        id: track.id,
        name: track.name,
        description: track.description,
        default_duration_minutes: safeMins,
        default_rate: safeRate,
        accent_color: track.accent_color,
        is_active: track.is_active === 1
      });
      showNotice(`Updated ${track.name} defaults.`);
    } catch (err) {
      showError(err);
    }
  };

  const handleAddTrackSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const mins = Number.parseInt(newTrackMins, 10) || 15;
    const rate = Number.parseFloat(newTrackRate) || 0;
    try {
      await onAddRacingType({
        name: newTrackName,
        description: `${newTrackName.trim()} RC Track`,
        default_duration_minutes: Math.min(480, Math.max(1, mins)),
        default_rate: Math.max(0, rate),
        accent_color: newTrackColor,
        is_active: true
      });
      setNewTrackName('');
      showNotice('Added new RC track type.');
    } catch (err) {
      showError(err);
    }
  };

  const handleAddCafeCategorySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCafeCategory.trim()) {
      showError('Please enter a cafe category name.');
      return;
    }
    try {
      await onAddCafeCategory(newCafeCategory);
      setNewCafeCategory('');
      showNotice('Added new cafe category.');
    } catch (err) {
      showError(err);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-4 sm:space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-xs font-black tracking-[0.2em] text-purple-400 uppercase">
            <Settings className="h-4 w-4" />
            <span>Control Center Configuration</span>
          </div>
          <h2 className="mt-1 text-2xl font-black tracking-tight text-white">Settings</h2>
        </div>

        {/* Sub-page Switcher inside Settings */}
        <div
          role="tablist"
          aria-label="Settings sections"
          className="inline-flex rounded-xl border border-zinc-700/80 bg-[#070B14] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subPage === 'general'}
            onClick={() => handleSelectSubPage('general')}
            className={`inline-flex cursor-pointer items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-extrabold tracking-wide uppercase transition-colors ${
              subPage === 'general'
                ? 'bg-gradient-to-r from-[#8B5CF6] to-[#6D28D9] text-white shadow'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Flag className="h-3.5 w-3.5" />
            <span>RC &amp; General</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subPage === 'cafe'}
            onClick={() => handleSelectSubPage('cafe')}
            className={`inline-flex cursor-pointer items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-extrabold tracking-wide uppercase transition-colors ${
              subPage === 'cafe'
                ? 'bg-gradient-to-r from-[#FF7A18] to-[#EA580C] text-white shadow'
                : 'text-zinc-400 hover:text-orange-300'
            }`}
          >
            <Coffee className="h-3.5 w-3.5" />
            <span>Cafe Settings</span>
          </button>
        </div>
      </div>

      {savedNotice && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/45 bg-emerald-500/10 px-4 py-2.5 text-xs font-semibold text-emerald-300">
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          <span>{savedNotice}</span>
        </div>
      )}

      {errorNotice && (
        <div className="flex items-center gap-2 rounded-xl border border-red-500/45 bg-red-500/10 px-4 py-2.5 text-xs font-semibold text-red-300">
          <AlertCircle className="h-4 w-4 text-red-400" />
          <span>{errorNotice}</span>
        </div>
      )}

      {subPage === 'general' ? (
        <div className="space-y-4 sm:space-y-5">
      {/* General Branding & Alerts */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-zinc-700/70 bg-[#0A0E18]/92 p-4 space-y-5 sm:p-6"
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-bold tracking-wider text-zinc-400 uppercase">
              Hub / Arena Name
            </label>
            <input
              type="text"
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              className="w-full rounded-xl border border-zinc-700 bg-[#060911] px-4 py-2.5 text-sm font-semibold text-white outline-none focus:border-purple-500"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-bold tracking-wider text-zinc-400 uppercase">
              Control Center Subtitle
            </label>
            <input
              type="text"
              value={tagline}
              onChange={(e) => setTagline(e.target.value)}
              className="w-full rounded-xl border border-zinc-700 bg-[#060911] px-4 py-2.5 text-sm font-medium text-white outline-none focus:border-purple-500"
            />
          </div>
        </div>

        {/* Client Logo Upload */}
        <div className="flex flex-col gap-3 border-t border-zinc-800 pt-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-4">
          <div className="flex items-center gap-3">
            <img
              src={logoDataUrl || './assets/rc-xfactor-logo.png'}
              alt="Arena Logo Preview"
              className="h-12 w-auto max-w-[144px] shrink-0 rounded-xl border border-zinc-700 bg-[#060911] object-contain px-2 py-1"
            />
            <div className="min-w-0">
              <div className="text-xs font-bold tracking-wider text-zinc-300 uppercase">
                Sidebar Brand Logo
              </div>
              <div className="text-[11px] text-zinc-500">
                PNG, JPG, or WebP (max 512 KB). Remember to click Save Settings.
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={logoInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleLogoUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => logoInputRef.current?.click()}
              className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-[#060911] px-3 py-2 text-xs font-bold text-zinc-200 transition hover:border-purple-500 hover:text-white sm:flex-none"
            >
              <ImagePlus className="h-3.5 w-3.5 text-purple-400" />
              <span>Upload Logo</span>
            </button>
            {logoDataUrl && (
              <button
                type="button"
                onClick={() => setLogoDataUrl('')}
                className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-bold text-zinc-300 hover:text-white"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>

        <div className="border-t border-zinc-800 pt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-xs font-bold tracking-wider text-zinc-400 uppercase">
              <BellRing className="h-3.5 w-3.5 text-orange-400" />
              <span>Alert Sound</span>
            </label>
            <div className="flex gap-2">
              <div className="min-w-0 flex-1">
                <ThemedSelect
                  value={alertSound}
                  options={SOUND_PRESETS}
                  onChange={(val) => setAlertSound(val as AlertSoundPreset)}
                  size="md"
                  accent="purple"
                />
              </div>
              <button
                type="button"
                onClick={() => playAlertSound(alertSound, alertVolume)}
                title="Test Alert Sound"
                className="cursor-pointer rounded-xl border border-zinc-700 bg-zinc-900 px-3 text-zinc-200 hover:border-purple-500 hover:text-white"
              >
                <Volume2 className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-bold tracking-wider text-zinc-400 uppercase">
              Alert Volume ({Math.round(alertVolume * 100)}%)
            </label>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={alertVolume}
              onChange={(e) => setAlertVolume(Number(e.target.value))}
              className="mt-2.5 w-full cursor-pointer accent-purple-500"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-bold tracking-wider text-zinc-400 uppercase">
              Low-Time Warning (Seconds)
            </label>
            <input
              type="number"
              min={10}
              max={300}
              step={5}
              value={warningSeconds}
              onChange={(e) => setWarningSeconds(Number(e.target.value))}
              className="timer-digits w-full rounded-xl border border-zinc-700 bg-[#060911] px-3.5 py-2.5 text-sm font-bold text-white outline-none focus:border-purple-500"
            />
          </div>
        </div>

        <div className="flex flex-col gap-3 border-t border-zinc-800 pt-5 sm:flex-row sm:items-center sm:justify-between">
          <button
            type="button"
            onClick={handleBackup}
            className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-zinc-700 bg-[#060911] px-4 py-2.5 text-xs font-bold text-zinc-200 transition hover:border-sky-500/60 hover:text-white sm:w-auto"
          >
            <Download className="h-4 w-4 text-sky-400" />
            <span>Download All Data (Excel)</span>
          </button>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#6D28D9] px-5 py-2.5 text-xs font-extrabold tracking-wider text-white uppercase shadow-lg shadow-purple-600/30 transition hover:brightness-110 disabled:opacity-50 sm:w-auto"
          >
            <Save className="h-4 w-4" />
            <span>{saving ? 'Saving...' : 'Save Settings'}</span>
          </button>
        </div>
      </form>

      {/* Admin Security & PIN */}
      <section className="rounded-2xl border border-zinc-700/70 bg-[#0A0E18]/92 p-4 space-y-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            <h3 className="text-sm font-bold tracking-wide text-white uppercase">
              Admin Security &amp; Password
            </h3>
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                settings?.admin_pin_hash
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                  : 'border-amber-500/40 bg-amber-500/10 text-amber-300'
              }`}
            >
              {settings?.admin_pin_hash ? 'Custom Password Active' : 'Default PIN Active'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenRecycleBin}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-zinc-700 bg-[#060911] px-3 py-1.5 text-xs font-bold text-zinc-200 transition hover:border-amber-500/50 hover:text-amber-300"
            >
              <Trash2 className="h-3.5 w-3.5 text-amber-400" />
              <span>Recycle Bin</span>
              {isAdminUnlocked && recycleBinCount > 0 && (
                <span className="timer-digits rounded-full bg-amber-500/20 px-1.5 py-0.2 text-[10px] font-black text-amber-300">
                  {recycleBinCount}
                </span>
              )}
              {!isAdminUnlocked && <Lock className="h-3 w-3 text-zinc-500" />}
            </button>

            {isAdminUnlocked && (
              <button
                type="button"
                onClick={onLockAdmin}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-zinc-700 bg-[#060911] px-3 py-1.5 text-xs font-bold text-zinc-200 transition hover:border-orange-500/50 hover:text-orange-300"
              >
                <Lock className="h-3.5 w-3.5 text-orange-400" />
                <span>Lock Admin Now</span>
              </button>
            )}
          </div>
        </div>

        <p className="text-xs text-zinc-400">
          Protects the Recycle Bin and Admin Expenses personal spaces. Re-entering the password/PIN is required when
          reopening the tab, navigating away from an admin page, or after 15 minutes of inactivity.
        </p>

        <form
          onSubmit={(e) => void handleUpdatePinSubmit(e)}
          className="grid grid-cols-1 gap-3 border-t border-zinc-800 pt-4 sm:grid-cols-4 sm:items-end"
        >
          <div>
            <label className="mb-1 block text-[10px] font-bold tracking-wider text-zinc-400 uppercase">
              Current Password / PIN
            </label>
            <input
              type="password"
              autoComplete="current-password"
              maxLength={32}
              value={currentPin}
              onChange={(e) => setCurrentPin(e.target.value.slice(0, 32))}
              placeholder="Current Password / PIN"
              className="timer-digits w-full rounded-xl border border-zinc-700 bg-[#060911] px-3 py-2 text-xs font-bold text-white outline-none focus:border-emerald-500"
            />
          </div>

          <div>
            <label className="mb-1 block text-[10px] font-bold tracking-wider text-zinc-400 uppercase">
              New Password (4-32 Chars)
            </label>
            <input
              type="password"
              autoComplete="new-password"
              maxLength={32}
              value={newPin}
              onChange={(e) => setNewPin(e.target.value.slice(0, 32))}
              placeholder="New Password / PIN"
              className="timer-digits w-full rounded-xl border border-zinc-700 bg-[#060911] px-3 py-2 text-xs font-bold text-white outline-none focus:border-emerald-500"
            />
          </div>

          <div>
            <label className="mb-1 block text-[10px] font-bold tracking-wider text-zinc-400 uppercase">
              Confirm Password
            </label>
            <input
              type="password"
              autoComplete="new-password"
              maxLength={32}
              value={confirmNewPin}
              onChange={(e) => setConfirmNewPin(e.target.value.slice(0, 32))}
              placeholder="Repeat New Password"
              className="timer-digits w-full rounded-xl border border-zinc-700 bg-[#060911] px-3 py-2 text-xs font-bold text-white outline-none focus:border-emerald-500"
            />
          </div>

          <button
            type="submit"
            disabled={savingPin}
            className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-4 py-2 text-xs font-extrabold tracking-wider text-white uppercase shadow-md shadow-emerald-950/50 transition hover:brightness-110 disabled:opacity-50"
          >
            <KeyRound className="h-3.5 w-3.5" />
            <span>{savingPin ? 'Updating...' : 'Update Password'}</span>
          </button>
        </form>
      </section>

      {/* RC Car Fleet Management */}
      <section className="rounded-2xl border border-zinc-700/70 bg-[#0A0E18]/92 p-4 space-y-4 sm:p-6">
        <div className="flex items-center gap-2">
          <Car className="h-4 w-4 text-orange-400" />
          <h3 className="text-sm font-bold tracking-wide text-white uppercase">RC Car Fleet</h3>
          <span className="timer-digits rounded-full border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[11px] font-bold text-zinc-300">
            {cars.length} Cars
          </span>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {cars.map((car) => (
            <div
              key={car.id}
              className="flex items-center justify-between gap-2.5 rounded-xl border border-zinc-800 bg-[#060911] px-3 py-2.5"
            >
              <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
                <img
                  src={getCarImage(car)}
                  alt={car.name}
                  decoding="async"
                  className="h-9 w-12 shrink-0 rounded-lg object-contain bg-zinc-900/70 sm:h-10 sm:w-14"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="timer-digits shrink-0 text-[11px] font-black text-orange-400">
                      {car.car_code}
                    </span>
                    <span className="truncate text-xs font-bold text-white">{car.name}</span>
                  </div>
                  <div className="truncate text-[11px] text-zinc-400">
                    {car.model || 'Standard RC Model'}
                  </div>
                </div>
              </div>

              <div className="w-32 shrink-0">
                <ThemedSelect
                  value={car.status}
                  options={CAR_STATUS_OPTIONS}
                  onChange={(val) => void handleCarStatusChange(car, val as CarStatus)}
                  size="xs"
                  accent={car.status === 'AVAILABLE' ? 'emerald' : car.status === 'MAINTENANCE' ? 'orange' : 'zinc'}
                />
              </div>
            </div>
          ))}
        </div>

        <form
          onSubmit={(e) => void handleAddCarSubmit(e)}
          className="grid grid-cols-2 gap-2.5 border-t border-zinc-800 pt-4 sm:grid-cols-12 items-end"
        >
          <div className="col-span-1 min-w-0 sm:col-span-3">
            <label className="mb-1 block text-[10px] font-bold tracking-wider text-zinc-400 uppercase">
              Car Name
            </label>
            <input
              type="text"
              value={newCarName}
              onChange={(e) => setNewCarName(e.target.value)}
              placeholder="RC Car 07"
              className="w-full rounded-lg border border-zinc-700 bg-[#060911] px-3 py-1.5 text-xs text-white outline-none focus:border-orange-500"
            />
          </div>
          <div className="col-span-1 min-w-0 sm:col-span-2">
            <label className="mb-1 block text-[10px] font-bold tracking-wider text-zinc-400 uppercase">
              Code
            </label>
            <input
              type="text"
              value={newCarCode}
              onChange={(e) => setNewCarCode(e.target.value)}
              placeholder="RC-07"
              className="timer-digits w-full rounded-lg border border-zinc-700 bg-[#060911] px-3 py-1.5 text-xs text-white uppercase outline-none focus:border-orange-500"
            />
          </div>
          <div className="col-span-1 min-w-0 sm:col-span-3">
            <label className="mb-1 block text-[10px] font-bold tracking-wider text-zinc-400 uppercase">
              Model
            </label>
            <input
              type="text"
              value={newCarModel}
              onChange={(e) => setNewCarModel(e.target.value)}
              placeholder="Model / Spec"
              className="w-full rounded-lg border border-zinc-700 bg-[#060911] px-3 py-1.5 text-xs text-white outline-none focus:border-orange-500"
            />
          </div>
          <div className="col-span-1 min-w-0 sm:col-span-2">
            <label className="mb-1 block text-[10px] font-bold tracking-wider text-zinc-400 uppercase">
              Style
            </label>
            <ThemedSelect
              value={newCarImage}
              options={CAR_STYLE_OPTIONS}
              onChange={setNewCarImage}
              size="xs"
              accent="orange"
            />
          </div>
          <div className="col-span-2 sm:col-span-2">
            <button
              type="submit"
              className="flex w-full cursor-pointer items-center justify-center gap-1 rounded-lg bg-orange-600 px-3 py-2 text-xs font-bold text-white hover:bg-orange-500 sm:py-1.5"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Car</span>
            </button>
          </div>
        </form>
      </section>

      {/* RC Track Types & Default Pricing */}
      <section className="rounded-2xl border border-zinc-700/70 bg-[#0A0E18]/92 p-4 space-y-4 sm:p-6">
        <div className="flex items-center gap-2">
          <Flag className="h-4 w-4 text-sky-400" />
          <h3 className="text-sm font-bold tracking-wide text-white uppercase">
            RC Track Types &amp; Default Rates
          </h3>
        </div>

        <div className="space-y-2">
          {racingTypes.map((track) => {
            const defaultRate =
              track.default_rate ?? DEFAULT_RATES_BY_NAME[track.name.toLowerCase()] ?? 200;
            return (
              <TrackTypeRow
                key={track.id}
                track={track}
                defaultRate={defaultRate}
                onToggleActive={() => void handleToggleTrackActive(track)}
                onSaveDefaults={(mins, rate) => void handleTrackDefaultsBlur(track, mins, rate)}
              />
            );
          })}
        </div>

        <form
          onSubmit={(e) => void handleAddTrackSubmit(e)}
          className="grid grid-cols-2 gap-2.5 border-t border-zinc-800 pt-4 sm:grid-cols-12 items-end"
        >
          <div className="col-span-2 min-w-0 sm:col-span-4">
            <label className="mb-1 block text-[10px] font-bold tracking-wider text-zinc-400 uppercase">
              Track Name
            </label>
            <input
              type="text"
              value={newTrackName}
              onChange={(e) => setNewTrackName(e.target.value)}
              placeholder="e.g. Rally Sprint"
              className="w-full rounded-lg border border-zinc-700 bg-[#060911] px-3 py-1.5 text-xs text-white outline-none focus:border-sky-500"
            />
          </div>
          <div className="col-span-1 min-w-0 sm:col-span-2">
            <label className="mb-1 block text-[10px] font-bold tracking-wider text-zinc-400 uppercase">
              Default Min
            </label>
            <input
              type="number"
              min={1}
              max={480}
              value={newTrackMins}
              onChange={(e) => setNewTrackMins(e.target.value)}
              className="timer-digits w-full rounded-lg border border-zinc-700 bg-[#060911] px-3 py-1.5 text-xs text-white outline-none focus:border-sky-500"
            />
          </div>
          <div className="col-span-1 min-w-0 sm:col-span-2">
            <label className="mb-1 block text-[10px] font-bold tracking-wider text-zinc-400 uppercase">
              Rate (INR)
            </label>
            <input
              type="number"
              min={0}
              value={newTrackRate}
              onChange={(e) => setNewTrackRate(e.target.value)}
              className="timer-digits w-full rounded-lg border border-zinc-700 bg-[#060911] px-3 py-1.5 text-xs text-white outline-none focus:border-sky-500"
            />
          </div>
          <div className="col-span-1 min-w-0 sm:col-span-2">
            <label className="mb-1 block text-[10px] font-bold tracking-wider text-zinc-400 uppercase">
              Color
            </label>
            <input
              type="color"
              value={newTrackColor}
              onChange={(e) => setNewTrackColor(e.target.value)}
              className="h-9 w-full cursor-pointer rounded-lg border border-zinc-700 bg-[#060911] p-0.5 sm:h-7"
            />
          </div>
          <div className="col-span-1 sm:col-span-2">
            <button
              type="submit"
              className="flex h-9 w-full cursor-pointer items-center justify-center gap-1 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-sky-500 sm:h-auto"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Track</span>
            </button>
          </div>
        </form>
      </section>
        </div>
      ) : (
        /* Dedicated Cafe Settings Page */
        <div className="space-y-4 sm:space-y-5">
          <section className="rounded-2xl border border-orange-500/40 bg-[#0A0E18]/92 p-4 space-y-4 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-orange-500/40 bg-orange-500/20 text-orange-400">
                  <Coffee className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-black tracking-wide text-white uppercase">
                    Cafe Menu &amp; Default Prices
                  </h3>
                  <p className="text-[11px] text-zinc-400">
                    Manage cafe categories, dropdown items, and optional default prices (auto-fills when selected)
                  </p>
                </div>
              </div>
              <span className="timer-digits rounded-full border border-orange-500/40 bg-orange-500/15 px-3 py-1 text-[11px] font-bold text-orange-300">
                {cafeMenu.length} Categories · {totalCafeItems} Items
              </span>
            </div>

            <form
              onSubmit={(e) => void handleAddCafeCategorySubmit(e)}
              className="flex flex-col gap-2 border-t border-zinc-800 pt-4 sm:flex-row sm:items-end"
            >
              <div className="flex-1">
                <label className="mb-1 block text-[11px] font-bold tracking-wider text-orange-300 uppercase">
                  Add New Cafe Category
                </label>
                <input
                  type="text"
                  value={newCafeCategory}
                  onChange={(e) => setNewCafeCategory(e.target.value)}
                  placeholder="Enter new category name"
                  className="w-full rounded-xl border border-zinc-700 bg-[#060911] px-3.5 py-2 text-xs font-semibold text-white placeholder-zinc-500 outline-none focus:border-orange-500"
                />
              </div>
              <button
                type="submit"
                className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#FF7A18] to-[#EA580C] px-4 py-2 text-xs font-extrabold tracking-wide text-white uppercase shadow shadow-orange-600/30 hover:brightness-110"
              >
                <Plus className="h-4 w-4" />
                <span>Add Category</span>
              </button>
            </form>
          </section>

          <div className="space-y-3">
            {cafeMenu.map((cat) => (
              <CafeCategoryCard
                key={cat.id}
                category={cat}
                onUpdateCategory={onUpdateCafeCategory}
                onDeleteCategory={onDeleteCafeCategory}
                onAddItem={onAddCafeMenuItem}
                onUpdateItem={onUpdateCafeMenuItem}
                onDeleteItem={onDeleteCafeMenuItem}
                onConfirm={onConfirm}
                onNotice={showNotice}
                onError={showError}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
});

SettingsView.displayName = 'SettingsView';

interface CafeCategoryCardProps {
  category: CafeMenuCategory;
  onUpdateCategory: (id: number, updates: { name?: string; is_active?: boolean }) => Promise<void>;
  onDeleteCategory: (id: number) => Promise<void>;
  onAddItem: (categoryId: number, name: string, price?: number) => Promise<void>;
  onUpdateItem: (
    categoryId: number,
    itemId: number,
    updates: { name?: string; price?: number | null; is_active?: boolean }
  ) => Promise<void>;
  onDeleteItem: (categoryId: number, itemId: number) => Promise<void>;
  onConfirm: (options: ConfirmDialogOptions) => Promise<boolean>;
  onNotice: (msg: string) => void;
  onError: (err: unknown) => void;
}

const CafeCategoryCard: React.FC<CafeCategoryCardProps> = React.memo(({
  category,
  onUpdateCategory,
  onDeleteCategory,
  onAddItem,
  onUpdateItem,
  onDeleteItem,
  onConfirm,
  onNotice,
  onError
}) => {
  const [catName, setCatName] = useState(category.name);
  const [newItemName, setNewItemName] = useState('');
  const [newItemPrice, setNewItemPrice] = useState('');

  useEffect(() => {
    setCatName(category.name);
  }, [category.name]);

  const handleRenameCategory = async () => {
    const trimmed = catName.trim();
    if (!trimmed || trimmed === category.name) {
      setCatName(category.name);
      return;
    }
    try {
      await onUpdateCategory(category.id, { name: trimmed });
      onNotice(`Renamed category to "${trimmed}".`);
    } catch (err) {
      setCatName(category.name);
      onError(err);
    }
  };

  const handleAddItemSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newItemName.trim()) {
      onError('Please enter an item name.');
      return;
    }
    const parsedPrice = newItemPrice.trim() ? Number.parseFloat(newItemPrice) : undefined;
    if (parsedPrice !== undefined && (!Number.isFinite(parsedPrice) || parsedPrice < 0)) {
      onError('Default price must be 0 or greater.');
      return;
    }
    try {
      await onAddItem(category.id, newItemName, parsedPrice);
      setNewItemName('');
      setNewItemPrice('');
      onNotice(`Added item to ${category.name}.`);
    } catch (err) {
      onError(err);
    }
  };

  return (
    <section className="rounded-2xl border border-zinc-700/70 bg-[#0A0E18]/92 p-4 space-y-3 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-zinc-800 pb-3">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <input
            type="text"
            value={catName}
            onChange={(e) => setCatName(e.target.value)}
            onBlur={() => void handleRenameCategory()}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.currentTarget.blur();
              }
            }}
            className="min-w-0 flex-1 max-w-xs rounded-lg border border-orange-500/40 bg-[#060911] px-3 py-1.5 text-sm font-bold text-white outline-none focus:border-orange-500"
          />
          <span className="timer-digits shrink-0 rounded-full border border-zinc-700 bg-zinc-900 px-2.5 py-0.5 text-[11px] font-bold text-zinc-300">
            {category.items.length} items
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              void onUpdateCategory(category.id, { is_active: category.is_active !== 1 }).catch(onError)
            }
            className={`cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
              category.is_active === 1
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:text-white'
            }`}
          >
            {category.is_active === 1 ? 'Active' : 'Disabled'}
          </button>
          <button
            type="button"
            title="Delete Category"
            onClick={() => {
              void (async () => {
                const ok = await onConfirm({
                  title: 'Delete Cafe Category?',
                  message: `Delete "${category.name}" and its ${category.items.length} menu item(s)?`,
                  confirmLabel: 'Delete Category'
                });
                if (!ok) return;
                try {
                  await onDeleteCategory(category.id);
                  onNotice(`Deleted category "${category.name}".`);
                } catch (err) {
                  onError(err);
                }
              })();
            }}
            className="cursor-pointer rounded-lg border border-zinc-700/80 bg-zinc-900 p-1.5 text-zinc-400 hover:border-red-500/50 hover:text-red-400"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {category.items.length > 0 && (
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
          {category.items.map((item) => (
            <CafeMenuItemRow
              key={item.id}
              categoryId={category.id}
              item={item}
              onUpdateItem={onUpdateItem}
              onDeleteItem={onDeleteItem}
              onConfirm={onConfirm}
              onNotice={onNotice}
              onError={onError}
            />
          ))}
        </div>
      )}

      <form
        onSubmit={(e) => void handleAddItemSubmit(e)}
        className="grid grid-cols-1 gap-2 border-t border-zinc-800/80 pt-3 sm:grid-cols-12 sm:items-end"
      >
        <div className="sm:col-span-6">
          <input
            type="text"
            value={newItemName}
            onChange={(e) => setNewItemName(e.target.value)}
            placeholder={`Add item to ${category.name}...`}
            className="w-full rounded-lg border border-zinc-700 bg-[#060911] px-3 py-1.5 text-xs font-semibold text-white placeholder-zinc-500 outline-none focus:border-orange-500"
          />
        </div>
        <div className="sm:col-span-3">
          <input
            type="number"
            min={0}
            step="any"
            value={newItemPrice}
            onChange={(e) => setNewItemPrice(e.target.value)}
            placeholder="Price ₹ (optional)"
            className="timer-digits w-full rounded-lg border border-zinc-700 bg-[#060911] px-3 py-1.5 text-xs font-bold text-emerald-400 placeholder-zinc-500 outline-none focus:border-emerald-500"
          />
        </div>
        <div className="sm:col-span-3">
          <button
            type="submit"
            className="flex w-full cursor-pointer items-center justify-center gap-1 rounded-lg bg-orange-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-orange-500"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Item</span>
          </button>
        </div>
      </form>
    </section>
  );
});

CafeCategoryCard.displayName = 'CafeCategoryCard';

interface CafeMenuItemRowProps {
  categoryId: number;
  item: CafeMenuItem;
  onUpdateItem: (
    categoryId: number,
    itemId: number,
    updates: { name?: string; price?: number | null; is_active?: boolean }
  ) => Promise<void>;
  onDeleteItem: (categoryId: number, itemId: number) => Promise<void>;
  onConfirm: (options: ConfirmDialogOptions) => Promise<boolean>;
  onNotice: (msg: string) => void;
  onError: (err: unknown) => void;
}

const CafeMenuItemRow: React.FC<CafeMenuItemRowProps> = React.memo(({
  categoryId,
  item,
  onUpdateItem,
  onDeleteItem,
  onConfirm,
  onNotice,
  onError
}) => {
  const [name, setName] = useState(item.name);
  const [price, setPrice] = useState(item.price !== undefined ? String(item.price) : '');

  useEffect(() => {
    setName(item.name);
    setPrice(item.price !== undefined ? String(item.price) : '');
  }, [item.name, item.price]);

  const handleSave = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setName(item.name);
      return;
    }
    const parsedPrice = price.trim() === '' ? null : Number.parseFloat(price);
    if (parsedPrice !== null && (!Number.isFinite(parsedPrice) || parsedPrice < 0)) {
      setPrice(item.price !== undefined ? String(item.price) : '');
      onError('Price must be 0 or greater.');
      return;
    }
    const currentPrice = item.price ?? null;
    if (trimmed === item.name && parsedPrice === currentPrice) return;
    try {
      await onUpdateItem(categoryId, item.id, { name: trimmed, price: parsedPrice });
    } catch (err) {
      setName(item.name);
      setPrice(item.price !== undefined ? String(item.price) : '');
      onError(err);
    }
  };

  return (
    <div className="flex items-center gap-2 rounded-xl border border-zinc-800 bg-[#060911] px-2.5 py-2">
      <input
        type="text"
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => void handleSave()}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
        className="min-w-0 flex-1 rounded-lg border border-zinc-800 bg-[#0A0E18] px-2.5 py-1 text-xs font-semibold text-white outline-none focus:border-orange-500"
      />
      <div className="flex items-center gap-1 rounded-lg border border-zinc-800 bg-[#0A0E18] px-2 py-1">
        <span className="text-[11px] text-zinc-400">₹</span>
        <input
          type="number"
          min={0}
          step="any"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          onBlur={() => void handleSave()}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
          }}
          placeholder="—"
          className="timer-digits w-14 bg-transparent text-xs font-bold text-emerald-400 placeholder-zinc-600 outline-none"
        />
      </div>
      <button
        type="button"
        onClick={() =>
          void onUpdateItem(categoryId, item.id, { is_active: item.is_active !== 1 }).catch(onError)
        }
        className={`shrink-0 cursor-pointer rounded-lg border px-2 py-1 text-[10px] font-bold transition ${
          item.is_active === 1
            ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
            : 'border-zinc-700 bg-zinc-900 text-zinc-500'
        }`}
      >
        {item.is_active === 1 ? 'On' : 'Off'}
      </button>
      <button
        type="button"
        title="Delete Item"
        onClick={() => {
          void (async () => {
            const ok = await onConfirm({
              title: 'Delete Menu Item?',
              message: `Delete "${item.name}" from this category?`,
              confirmLabel: 'Delete Item'
            });
            if (!ok) return;
            try {
              await onDeleteItem(categoryId, item.id);
              onNotice(`Deleted "${item.name}".`);
            } catch (err) {
              onError(err);
            }
          })();
        }}
        className="shrink-0 cursor-pointer rounded-lg border border-zinc-800 bg-zinc-900 p-1 text-zinc-400 hover:border-red-500/50 hover:text-red-400"
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </div>
  );
});

CafeMenuItemRow.displayName = 'CafeMenuItemRow';

interface TrackTypeRowProps {
  track: RacingType;
  defaultRate: number;
  onToggleActive: () => void;
  onSaveDefaults: (mins: number, rate: number) => void;
}

const TrackTypeRow: React.FC<TrackTypeRowProps> = React.memo(({
  track,
  defaultRate,
  onToggleActive,
  onSaveDefaults
}) => {
  const [mins, setMins] = useState(String(track.default_duration_minutes));
  const [rate, setRate] = useState(String(defaultRate));

  useEffect(() => {
    setMins(String(track.default_duration_minutes));
    setRate(String(defaultRate));
  }, [track.default_duration_minutes, defaultRate]);

  return (
    <div className="flex flex-col gap-2.5 rounded-xl border border-zinc-800 bg-[#060911] px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
      <div className="flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5">
          <span
            className="h-3 w-3 shrink-0 rounded-full"
            style={{ backgroundColor: track.accent_color }}
          />
          <span className="text-xs font-bold text-white">{track.name}</span>
        </div>

        <button
          type="button"
          onClick={onToggleActive}
          className={`cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-bold transition sm:hidden ${
            track.is_active === 1
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
              : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:text-white'
          }`}
        >
          {track.is_active === 1 ? 'Active' : 'Disabled'}
        </button>
      </div>

      <div className="grid grid-cols-2 items-center gap-2 sm:flex sm:flex-wrap">
        <label className="flex min-w-0 items-center justify-between gap-1.5 rounded-lg border border-zinc-800/80 bg-[#0A0E18] px-2.5 py-1 text-[11px] text-zinc-400 sm:border-0 sm:bg-transparent sm:p-0">
          <span className="shrink-0">Min:</span>
          <input
            type="number"
            min={1}
            max={480}
            value={mins}
            onChange={(e) => setMins(e.target.value)}
            onBlur={() => onSaveDefaults(Number(mins), Number(rate))}
            className="timer-digits min-w-0 w-full max-w-[64px] rounded-lg border border-zinc-700 bg-[#0A0E18] px-2 py-1 text-xs font-bold text-white outline-none focus:border-sky-500 sm:w-14"
          />
        </label>

        <label className="flex min-w-0 items-center justify-between gap-1.5 rounded-lg border border-zinc-800/80 bg-[#0A0E18] px-2.5 py-1 text-[11px] text-zinc-400 sm:border-0 sm:bg-transparent sm:p-0">
          <span className="shrink-0">₹</span>
          <input
            type="number"
            min={0}
            value={rate}
            onChange={(e) => setRate(e.target.value)}
            onBlur={() => onSaveDefaults(Number(mins), Number(rate))}
            className="timer-digits min-w-0 w-full max-w-[78px] rounded-lg border border-zinc-700 bg-[#0A0E18] px-2 py-1 text-xs font-bold text-emerald-400 outline-none focus:border-emerald-500 sm:w-20"
          />
        </label>

        <button
          type="button"
          onClick={onToggleActive}
          className={`hidden cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-bold transition sm:inline-flex ${
            track.is_active === 1
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
              : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:text-white'
          }`}
        >
          {track.is_active === 1 ? 'Active' : 'Disabled'}
        </button>
      </div>
    </div>
  );
});

TrackTypeRow.displayName = 'TrackTypeRow';
