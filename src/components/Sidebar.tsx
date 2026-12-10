import React, { useMemo } from 'react';
import {
  Coffee,
  Home,
  PlaySquare,
  Receipt,
  Settings,
  type LucideIcon
} from 'lucide-react';
import type { AppTab, ApplicationSettings } from '../types';

interface SidebarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  activeCount: number;
  expiredCount: number;
  settings: ApplicationSettings | null;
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
  settings
}) => {
  const businessName = settings?.business_name || 'RC RACING HUB';
  const logoUrl = settings?.logo_data_url || '';
  const navItems = useMemo(() => buildNavItems(activeCount, expiredCount), [activeCount, expiredCount]);

  return (
    <aside className="relative hidden h-dvh w-44 shrink-0 flex-col justify-between overflow-hidden border-r border-zinc-800/80 bg-[#090B12]/96 md:flex lg:w-52 xl:w-56">
      {/* Right-edge neon orange glowing accent line */}
      <div className="pointer-events-none absolute top-0 right-0 h-56 w-[2px] bg-gradient-to-b from-[#FF8A00] via-[#FF5500]/70 to-transparent shadow-[0_0_12px_#FF6B00]" />
      {/* Subtle orange glow at bottom edge */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-orange-600/30 via-orange-500/8 to-transparent" />

      <div>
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
            const isActive = activeTab === item.id;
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
                {item.badge !== undefined && (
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
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom RACE PLAY REPEAT + RC Buggy Illustration */}
      <div className="relative mt-auto select-none pt-2">
        <div className="checkered-overlay pointer-events-none absolute inset-x-0 top-0 h-16 opacity-40 lg:h-20" />
        <div className="relative z-10 px-4 pb-1 lg:px-5">
          <div className="-rotate-6 space-y-0.5 leading-none">
            <div className="text-xs font-black italic tracking-wider text-zinc-100 drop-shadow lg:text-sm xl:text-base">
              RACE
            </div>
            <div className="text-xs font-black italic tracking-wider text-zinc-100 drop-shadow lg:text-sm xl:text-base">
              PLAY
            </div>
            <div className="text-xs font-black italic tracking-wider text-[#FF6B00] drop-shadow lg:text-sm xl:text-base">
              REPEAT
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
    </aside>
  );
});

Sidebar.displayName = 'Sidebar';

interface MobileBottomNavProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  activeCount: number;
  expiredCount: number;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = React.memo(({
  activeTab,
  onSelectTab,
  activeCount,
  expiredCount
}) => {
  const navItems = useMemo(() => buildNavItems(activeCount, expiredCount), [activeCount, expiredCount]);

  return (
    <nav
      aria-label="Mobile Navigation"
      className="relative z-30 grid grid-cols-5 border-t border-zinc-800/90 bg-[#090B12]/96 px-1.5 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] md:hidden"
    >
      {navItems.map((item) => {
        const isActive = activeTab === item.id;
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
              {item.badge !== undefined && (
                <span
                  className={`absolute -top-1.5 -right-2.5 inline-flex min-w-4 items-center justify-center rounded-full px-1 text-[9px] font-black leading-4 ${
                    item.badgeUrgent
                      ? 'animate-pulse bg-red-500 text-white'
                      : 'bg-orange-500 text-white'
                  }`}
                >
                  {item.badge}
                </span>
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
