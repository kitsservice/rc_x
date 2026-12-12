import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Coffee,
  Home,
  Lock,
  Maximize2,
  PlaySquare,
  QrCode,
  Receipt,
  RotateCcw,
  Settings,
  X,
  type LucideIcon
} from 'lucide-react';
import type { AppTab, ApplicationSettings } from '../types';

const ADMIN_PROTECTED_TABS = new Set<AppTab>(['recycle-bin', 'admin-expenses']);

interface SidebarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  activeCount: number;
  expiredCount: number;
  settings: ApplicationSettings | null;
  isAdminUnlocked: boolean;
}

interface NavItemConfig {
  id: AppTab;
  label: string;
  mobileLabel?: string;
  Icon: LucideIcon;
}

const NAV_CONFIG: readonly NavItemConfig[] = [
  { id: 'dashboard', label: 'Dashboard', Icon: Home },
  { id: 'new-session', label: 'Sessions', Icon: PlaySquare },
  { id: 'cafe-revenue', label: "Cafe's Revenue", Icon: Coffee },
  { id: 'total-expenses', label: 'Total Expenses', mobileLabel: 'Expenses', Icon: Receipt },
  { id: 'settings', label: 'Settings', Icon: Settings }
];

interface NavItem extends NavItemConfig {
  badge?: number;
  badgeUrgent?: boolean;
}

function buildNavItems(activeCount: number, expiredCount: number): NavItem[] {
  const dashboardBadge = expiredCount > 0 ? expiredCount : activeCount > 0 ? activeCount : undefined;
  return NAV_CONFIG.map((item) =>
    item.id === 'dashboard'
      ? { ...item, badge: dashboardBadge, badgeUrgent: expiredCount > 0 }
      : item
  );
}

export const Sidebar: React.FC<SidebarProps> = React.memo(({
  activeTab,
  onSelectTab,
  activeCount,
  expiredCount,
  settings,
  isAdminUnlocked
}) => {
  const businessName =
    settings?.business_name && settings.business_name !== 'RC RACING HUB'
      ? settings.business_name
      : 'RC X FACTOR';
  const logoUrl = settings?.logo_data_url || '';
  const navItems = useMemo(() => buildNavItems(activeCount, expiredCount), [activeCount, expiredCount]);
  const [qrFlipped, setQrFlipped] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);

  useEffect(() => {
    if (!qrModalOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setQrModalOpen(false);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [qrModalOpen]);

  return (
    <aside className="relative hidden h-dvh w-44 shrink-0 flex-col overflow-hidden border-r border-zinc-800/80 bg-[#090B12]/96 md:flex lg:w-52 xl:w-56">
      {/* Right-edge neon orange glowing accent line */}
      <div className="pointer-events-none absolute top-0 right-0 h-56 w-[2px] bg-gradient-to-b from-[#FF8A00] via-[#FF5500]/70 to-transparent shadow-[0_0_12px_#FF6B00]" />
      {/* Subtle orange glow at bottom edge */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-orange-600/30 via-orange-500/8 to-transparent" />

      <div className="shrink-0">
        {/* RC X Factor Logo Emblem */}
        <div className="px-3 pt-4 pb-3">
          {logoUrl ? (
            <div className="flex items-center gap-3">
              <img
                src={logoUrl}
                alt={businessName}
                className="animate-rc-logo h-11 w-11 rounded-xl border border-zinc-700 object-cover shadow-lg"
              />
              <div className="min-w-0">
                <div className="truncate text-sm font-black italic tracking-wide text-white uppercase">
                  {businessName}
                </div>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onSelectTab('dashboard')}
              title="RC X Factor - Dashboard"
              className="logo-shine-wrap group relative flex w-full cursor-pointer flex-col items-center rounded-xl px-1.5 py-2 transition-transform duration-200 hover:scale-[1.03] active:scale-[0.98]"
            >
              <div className="pointer-events-none absolute inset-x-4 top-2 bottom-2 rounded-full bg-radial from-red-600/20 via-orange-500/10 to-transparent blur-md transition-opacity group-hover:opacity-100 opacity-75" />
              <img
                src="./assets/rc-xfactor-logo.png"
                alt="RC X Factor — The Ultimate RC Racing Club"
                decoding="async"
                className="animate-rc-logo relative z-10 h-auto w-full max-w-[196px] object-contain select-none"
              />
            </button>
          )}
        </div>

        {/* Navigation Links */}
        <nav className="mt-2 space-y-1 px-2.5">
          {navItems.map((item) => {
            const isActive =
              activeTab === item.id ||
              (item.id === 'total-expenses' && activeTab === 'admin-expenses');
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`btn-gamified relative flex w-full cursor-pointer items-center justify-between rounded-xl px-3.5 py-2.5 text-[13px] font-semibold transition-colors duration-150 ${
                  isActive
                    ? 'bg-gradient-to-r from-[#FF7A18]/90 via-[#C2490A]/55 to-transparent text-white shadow-[0_6px_22px_-6px_rgba(255,107,0,0.7)]'
                    : 'text-zinc-300/90 hover:translate-x-0.5 hover:bg-white/5 hover:text-white'
                }`}
              >
                {isActive && (
                  <span className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r-full bg-amber-300 shadow-[0_0_10px_#fcd34d]" />
                )}
                <span className="flex items-center gap-3">
                  <span className={isActive ? 'text-white' : 'text-zinc-400'}>
                    <item.Icon className="h-4 w-4 shrink-0" />
                  </span>
                  <span className="truncate text-[13px] font-semibold leading-tight">{item.label}</span>
                </span>
                {item.badge !== undefined ? (
                  <span
                    className={`inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-black ${
                      item.badgeUrgent
                        ? 'animate-pulse bg-red-500 text-white'
                        : isActive
                          ? 'bg-black/35 text-white'
                          : 'bg-orange-500/20 text-orange-300'
                    }`}
                  >
                    {item.badge}
                  </span>
                ) : (
                  !isAdminUnlocked &&
                  ADMIN_PROTECTED_TABS.has(item.id) && (
                    <Lock className="h-3 w-3 shrink-0 text-zinc-500" aria-label="Admin locked" />
                  )
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* 3D Flip PhonePe QR Card in Middle Blank Space (hidden by default until flipped) */}
      <div className="relative z-10 flex min-h-0 flex-1 items-center justify-center px-2.5 py-1.5">
        <div className="qr-flip-scene h-full max-h-[224px] min-h-[138px] w-full">
          <div className={`qr-flip-card h-full w-full ${qrFlipped ? 'is-flipped' : ''}`}>
            {/* Front Face: Sleek Cover (QR stays hidden until clicked) */}
            <button
              type="button"
              onClick={() => setQrFlipped(true)}
              title="Tap to flip and reveal UPI QR"
              aria-label="Flip card to view payment QR code"
              aria-hidden={qrFlipped}
              tabIndex={qrFlipped ? -1 : 0}
              className={`qr-flip-face group absolute inset-0 flex w-full cursor-pointer flex-col items-center justify-between overflow-hidden rounded-xl border border-purple-500/35 bg-gradient-to-br from-[#130E22] via-[#0B0A14] to-[#070910] p-2.5 text-center shadow-[0_10px_28px_-12px_rgba(168,85,247,0.5)] transition hover:border-purple-400/75 hover:brightness-110 ${
                qrFlipped ? 'pointer-events-none' : ''
              }`}
            >
              <div className="checkered-overlay pointer-events-none absolute inset-0 opacity-25" />

              <div className="relative z-10 flex w-full items-center justify-between">
                <span className="inline-flex items-center gap-1 rounded-full border border-purple-500/40 bg-purple-500/15 px-2 py-0.5 text-[9px] font-black tracking-wider text-purple-200 uppercase">
                  <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#5f259f] text-[8px] font-black text-white">
                    पे
                  </span>
                  <span>UPI</span>
                </span>
                <span className="h-1.5 w-1.5 rounded-full bg-purple-400 shadow-[0_0_8px_#c084fc]" />
              </div>

              <div className="relative z-10 flex flex-col items-center justify-center gap-1.5">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-purple-400/40 bg-purple-500/15 text-purple-300 shadow-[0_0_22px_rgba(168,85,247,0.3)] transition-transform duration-200 group-hover:scale-105 lg:h-12 lg:w-12">
                  <QrCode className="h-6 w-6 lg:h-7 lg:w-7" />
                </div>
                <div>
                  <div className="text-[11px] font-black tracking-wider text-white uppercase">
                    Scan &amp; Pay
                  </div>
                  <div className="mt-0.5 text-[9px] font-semibold text-zinc-400">
                    Tap to reveal QR
                  </div>
                </div>
              </div>

              <div className="relative z-10 flex w-full items-center justify-center gap-1 rounded-lg border border-zinc-800/90 bg-black/50 py-1 text-[9px] font-bold tracking-wider text-purple-300 uppercase transition group-hover:border-purple-500/40">
                <RotateCcw className="h-2.5 w-2.5" />
                <span>Flip Card</span>
              </div>
            </button>

            {/* Back Face: Crisp PhonePe QR Code */}
            <div
              aria-hidden={!qrFlipped}
              className={`qr-flip-face qr-flip-back absolute inset-0 flex flex-col items-center justify-between gap-1 overflow-hidden rounded-xl border border-purple-400/60 bg-[#0A0912] p-2 shadow-[0_10px_28px_-10px_rgba(168,85,247,0.55)] ${
                qrFlipped ? '' : 'pointer-events-none'
              }`}
            >
              <div className="flex w-full shrink-0 items-center justify-between gap-1">
                <span className="flex items-center gap-1 text-[10px] font-black tracking-wide text-purple-300 uppercase">
                  <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#5f259f] text-[9px] font-black text-white">
                    पे
                  </span>
                  <span>PhonePe</span>
                </span>
                <button
                  type="button"
                  onClick={() => setQrFlipped(false)}
                  tabIndex={qrFlipped ? 0 : -1}
                  title="Flip back to hide QR"
                  className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-zinc-700/80 bg-zinc-900 px-1.5 py-0.5 text-[9px] font-bold text-zinc-300 transition hover:border-purple-400 hover:text-white"
                >
                  <RotateCcw className="h-2.5 w-2.5" />
                  <span>Hide</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setQrModalOpen(true)}
                tabIndex={qrFlipped ? 0 : -1}
                title="Click to enlarge QR code"
                aria-label="Enlarge PhonePe QR code"
                className="group flex min-h-0 w-full flex-1 cursor-pointer items-center justify-center"
              >
                <img
                  src="./assets/phonepe-qr-square.png"
                  alt="PhonePe Accepted Here — Scan & Pay QR"
                  decoding="async"
                  className="aspect-square max-h-full w-full max-w-[140px] rounded-lg border border-purple-500/25 bg-black object-contain p-1 transition group-hover:border-purple-400/70 lg:max-w-[158px]"
                />
              </button>

              <button
                type="button"
                onClick={() => setQrModalOpen(true)}
                tabIndex={qrFlipped ? 0 : -1}
                className="inline-flex w-full shrink-0 cursor-pointer items-center justify-center gap-1 text-[9px] font-bold tracking-wider text-purple-300 uppercase transition hover:text-white"
              >
                <Maximize2 className="h-2.5 w-2.5" />
                <span>Enlarge QR</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom RACE BUILD EXPLORE + RC Buggy Illustration */}
      <div className="relative mt-auto shrink-0 select-none pt-1">
        <div className="checkered-overlay pointer-events-none absolute inset-x-0 top-0 h-16 opacity-40 lg:h-20" />
        <div className="relative z-10 px-4 pb-1 lg:px-5">
          <div className="-rotate-6 space-y-0.5 leading-none">
            <div className="text-xs font-black italic tracking-wider text-zinc-100 drop-shadow lg:text-sm xl:text-base">
              RACE
            </div>
            <div className="text-xs font-black italic tracking-wider text-zinc-100 drop-shadow lg:text-sm xl:text-base">
              BUILD
            </div>
            <div className="text-xs font-black italic tracking-wider text-[#FF6B00] drop-shadow lg:text-sm xl:text-base">
              EXPLORE
            </div>
          </div>
        </div>

        <div className="relative h-16 w-full overflow-hidden lg:h-24 xl:h-28">
          <img
            src="./assets/sidebar-car.jpg"
            alt="RC Buggy"
            decoding="async"
            className="h-full w-full object-cover object-center mix-blend-lighten"
          />
          <div className="absolute inset-x-0 bottom-0 h-1 bg-gradient-to-r from-[#FF6B00] via-amber-400 to-transparent shadow-[0_0_14px_#FF6B00]" />
        </div>
      </div>
      {qrModalOpen &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="PhonePe Scan & Pay QR Code"
            className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setQrModalOpen(false);
            }}
          >
            <div className="animate-card-spawn relative w-full max-w-sm overflow-hidden rounded-2xl border border-purple-500/45 bg-[#09080E] p-3 shadow-[0_24px_60px_-12px_rgba(168,85,247,0.55)]">
              <button
                type="button"
                onClick={() => setQrModalOpen(false)}
                aria-label="Close QR Code"
                className="absolute top-3 right-3 z-10 cursor-pointer rounded-lg border border-zinc-700/80 bg-black/70 p-1.5 text-zinc-300 transition hover:border-purple-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
              <img
                src="./assets/phonepe-qr.jpg"
                alt="PhonePe Accepted Here — Sudhakar Kisanrao Zade"
                className="h-auto w-full rounded-xl object-contain"
              />
            </div>
          </div>,
          document.body
        )}
    </aside>
  );
});

Sidebar.displayName = 'Sidebar';

interface MobileBottomNavProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  activeCount: number;
  expiredCount: number;
  isAdminUnlocked: boolean;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = React.memo(({
  activeTab,
  onSelectTab,
  activeCount,
  expiredCount,
  isAdminUnlocked
}) => {
  const navItems = useMemo(() => buildNavItems(activeCount, expiredCount), [activeCount, expiredCount]);

  return (
    <nav
      aria-label="Mobile Navigation"
      className="relative z-30 grid grid-cols-5 border-t border-zinc-800/90 bg-[#090B12]/96 px-1.5 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] md:hidden"
    >
      {navItems.map((item) => {
        const isActive =
          activeTab === item.id ||
          (item.id === 'total-expenses' && activeTab === 'admin-expenses');
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelectTab(item.id)}
            className={`relative flex min-h-[46px] cursor-pointer flex-col items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-bold transition ${
              isActive
                ? 'bg-orange-500/15 text-orange-300 shadow-[inset_0_1px_0_rgba(255,138,0,0.35)]'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {isActive && (
              <span className="absolute top-0 left-1/2 h-0.5 w-8 -translate-x-1/2 rounded-full bg-[#FF7A18] shadow-[0_0_8px_#FF7A18]" />
            )}
            <div className="relative">
              <item.Icon className="h-4 w-4" />
              {item.badge !== undefined ? (
                <span
                  className={`absolute -top-1.5 -right-2.5 inline-flex min-w-4 items-center justify-center rounded-full px-1 text-[9px] font-black leading-4 ${
                    item.badgeUrgent
                      ? 'animate-pulse bg-red-500 text-white'
                      : 'bg-orange-500 text-white'
                  }`}
                >
                  {item.badge}
                </span>
              ) : (
                !isAdminUnlocked &&
                ADMIN_PROTECTED_TABS.has(item.id) && (
                  <Lock className="absolute -top-1 -right-2 h-2.5 w-2.5 text-amber-400/90" />
                )
              )}
            </div>
            <span className="max-w-full truncate px-0.5 text-[11px] leading-tight">
              {item.mobileLabel ?? item.label}
            </span>
          </button>
        );
      })}
    </nav>
  );
});

MobileBottomNav.displayName = 'MobileBottomNav';
