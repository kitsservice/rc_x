import React, { useMemo, useState } from 'react';
import { BarChart3, Clock, Coffee } from 'lucide-react';
import type { CafeRevenueRecord } from '../../types';
import type { MergedRcRecord } from '../../services/hubStore';
import { formatInr, formatLocalDateKey } from '../../utils/timer';

interface RevenueChartsProps {
  cafeOrders: CafeRevenueRecord[];
  rcEntries: MergedRcRecord[];
  filteredCafeOrders: CafeRevenueRecord[];
  filteredRcEntries: MergedRcRecord[];
  periodLabel: string;
}

const shortDayFormatter = new Intl.DateTimeFormat(undefined, { weekday: 'short' });

export const RevenueCharts: React.FC<RevenueChartsProps> = React.memo(({
  cafeOrders,
  rcEntries,
  filteredCafeOrders,
  filteredRcEntries,
  periodLabel
}) => {
  const [hoveredDay, setHoveredDay] = useState<number | null>(null);

  // 1. Last 7 Days Stacked Bar Data (RC + Cafe)
  const sevenDayData = useMemo(() => {
    const dayMs = 24 * 60 * 60 * 1000;
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

    const buckets = Array.from({ length: 7 }, (_, i) => {
      const start = todayStart - (6 - i) * dayMs;
      return {
        key: formatLocalDateKey(start),
        label: i === 6 ? 'Today' : shortDayFormatter.format(start),
        start,
        end: start + dayMs,
        rc: 0,
        cafe: 0
      };
    });

    const bucketMap = new Map(buckets.map((b) => [b.key, b]));

    for (const order of cafeOrders) {
      const bucket = bucketMap.get(formatLocalDateKey(order.recorded_at));
      if (bucket) bucket.cafe += order.total_amount;
    }
    for (const rc of rcEntries) {
      const bucket = bucketMap.get(formatLocalDateKey(rc.timeMs));
      if (bucket) bucket.rc += rc.rate;
    }

    const maxTotal = Math.max(100, ...buckets.map((b) => b.rc + b.cafe));
    return { buckets, maxTotal };
  }, [cafeOrders, rcEntries]);

  // 2. Hourly Activity (Filtered Period: 8 AM – 11 PM + any late-night activity)
  const hourlyData = useMemo(() => {
    const hours = Array.from({ length: 24 }, (_, hour) => ({
      hour,
      rcAmount: 0,
      cafeAmount: 0,
      count: 0
    }));

    for (const r of filteredRcEntries) {
      const h = new Date(r.timeMs).getHours();
      hours[h].rcAmount += r.rate;
      hours[h].count += 1;
    }
    for (const c of filteredCafeOrders) {
      const h = new Date(c.recorded_at).getHours();
      hours[h].cafeAmount += c.total_amount;
      hours[h].count += 1;
    }

    const activeHours = hours.filter((h) => h.count > 0);
    const minHour = activeHours.length > 0 ? Math.min(9, activeHours[0].hour) : 10;
    const maxHour = activeHours.length > 0 ? Math.max(22, activeHours[activeHours.length - 1].hour) : 22;
    const slice = hours.slice(minHour, maxHour + 1);
    const maxCount = Math.max(1, ...slice.map((h) => h.count));
    const peakHour = slice.reduce((best, cur) => (cur.count > best.count ? cur : best), slice[0]);

    return { slice, maxCount, peakHour, hasData: activeHours.length > 0 };
  }, [filteredCafeOrders, filteredRcEntries]);

  // 3. Top Selling Cafe Items (Filtered Period)
  const topCafeItems = useMemo(() => {
    const itemMap = new Map<string, { qty: number; revenue: number }>();
    for (const c of filteredCafeOrders) {
      const cur = itemMap.get(c.item_name) ?? { qty: 0, revenue: 0 };
      cur.qty += c.quantity;
      cur.revenue += c.total_amount;
      itemMap.set(c.item_name, cur);
    }
    const sorted = Array.from(itemMap.entries())
      .map(([name, data]) => ({ name, ...data }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);
    const maxRevenue = Math.max(1, ...sorted.map((i) => i.revenue));
    return { items: sorted, maxRevenue };
  }, [filteredCafeOrders]);

  const formatHourLabel = (h: number) => {
    if (h === 0) return '12a';
    if (h < 12) return `${h}a`;
    if (h === 12) return '12p';
    return `${h - 12}p`;
  };

  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
      {/* 7-Day Revenue Trend Chart */}
      <div className="rounded-2xl border border-zinc-800/90 bg-[#0A0F1C]/92 p-4 lg:col-span-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-orange-400" />
            <h3 className="text-xs font-bold tracking-wider text-zinc-200 uppercase">
              7-Day Revenue Trend
            </h3>
          </div>
          <div className="flex items-center gap-3 text-[11px] font-semibold">
            <span className="flex items-center gap-1.5 text-cyan-300">
              <span className="h-2 w-2 rounded-full bg-cyan-400" />
              RC
            </span>
            <span className="flex items-center gap-1.5 text-orange-300">
              <span className="h-2 w-2 rounded-full bg-orange-400" />
              Cafe
            </span>
          </div>
        </div>

        <div className="relative flex h-36 items-end justify-between gap-2 pt-5">
          {sevenDayData.buckets.map((day, idx) => {
            const total = day.rc + day.cafe;
            const totalHeightPct = total > 0 ? Math.max(6, (total / sevenDayData.maxTotal) * 100) : 0;
            const rcPct = total > 0 ? (day.rc / total) * 100 : 0;
            const cafePct = total > 0 ? 100 - rcPct : 0;
            const isHovered = hoveredDay === idx;

            return (
              <div
                key={day.key}
                onMouseEnter={() => setHoveredDay(idx)}
                onMouseLeave={() => setHoveredDay(null)}
                className="group relative flex h-full flex-1 flex-col items-center justify-end gap-1.5"
              >
                {isHovered && (
                  <div className="pointer-events-none absolute -top-2 z-20 whitespace-nowrap rounded-lg border border-zinc-700 bg-[#060912]/95 px-2 py-1 text-[10px] font-bold text-white shadow-xl">
                    <span className="timer-digits text-emerald-400">{formatInr(total)}</span>
                    <span className="ml-1 text-zinc-400">
                      (RC {formatInr(day.rc)} · Cafe {formatInr(day.cafe)})
                    </span>
                  </div>
                )}

                <div className="flex h-full w-full max-w-[34px] items-end rounded-lg bg-zinc-900/60 p-0.5">
                  {total > 0 ? (
                    <div
                      className={`flex w-full flex-col overflow-hidden rounded-md transition-all duration-300 ${
                        isHovered ? 'brightness-115 ring-1 ring-white/30' : ''
                      }`}
                      style={{ height: `${totalHeightPct}%` }}
                    >
                      {day.cafe > 0 && (
                        <div
                          className="w-full bg-gradient-to-t from-orange-500 to-amber-400"
                          style={{ height: `${cafePct}%` }}
                        />
                      )}
                      {day.rc > 0 && (
                        <div
                          className="w-full bg-gradient-to-t from-sky-500 to-cyan-400"
                          style={{ height: `${rcPct}%` }}
                        />
                      )}
                    </div>
                  ) : (
                    <div className="h-1 w-full rounded-full bg-zinc-800/80" />
                  )}
                </div>

                <span
                  className={`text-[11px] font-semibold ${
                    idx === 6 ? 'text-orange-300' : 'text-zinc-400'
                  }`}
                >
                  {day.label}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Hourly Peak Activity Chart */}
      <div className="rounded-2xl border border-zinc-800/90 bg-[#0A0F1C]/92 p-4 lg:col-span-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-cyan-400" />
            <h3 className="text-xs font-bold tracking-wider text-zinc-200 uppercase">
              Hourly Traffic ({periodLabel})
            </h3>
          </div>
          {hourlyData.hasData && hourlyData.peakHour && (
            <span className="timer-digits rounded-full border border-cyan-500/35 bg-cyan-500/10 px-2 py-0.5 text-[11px] font-bold text-cyan-300">
              Peak {formatHourLabel(hourlyData.peakHour.hour)}
            </span>
          )}
        </div>

        {!hourlyData.hasData ? (
          <div className="flex h-36 items-center justify-center text-xs text-zinc-500">
            No hourly traffic recorded for {periodLabel.toLowerCase()}.
          </div>
        ) : (
          <div className="flex h-36 items-end gap-1 pt-4">
            {hourlyData.slice.map((h) => {
              const heightPct = h.count > 0 ? Math.max(10, (h.count / hourlyData.maxCount) * 100) : 0;
              const isPeak = h.hour === hourlyData.peakHour?.hour && h.count > 0;
              return (
                <div
                  key={h.hour}
                  title={`${formatHourLabel(h.hour)}: ${h.count} order/session(s) · ${formatInr(h.rcAmount + h.cafeAmount)}`}
                  className="flex h-full flex-1 flex-col items-center justify-end gap-1"
                >
                  <div className="flex h-full w-full items-end">
                    <div
                      className={`w-full rounded-t-md transition-all duration-300 ${
                        h.count === 0
                          ? 'h-0.5 bg-zinc-800/70'
                          : isPeak
                            ? 'bg-gradient-to-t from-orange-500 to-amber-300 shadow-[0_0_12px_rgba(255,122,24,0.5)]'
                            : 'bg-gradient-to-t from-sky-600/80 to-cyan-400/90'
                      }`}
                      style={h.count > 0 ? { height: `${heightPct}%` } : undefined}
                    />
                  </div>
                  <span className="timer-digits text-[10px] font-medium text-zinc-400">
                    {h.hour % 2 === 0 ? formatHourLabel(h.hour) : ''}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Top Selling Cafe Items */}
      <div className="rounded-2xl border border-zinc-800/90 bg-[#0A0F1C]/92 p-4 lg:col-span-3">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Coffee className="h-4 w-4 text-amber-400" />
            <h3 className="text-xs font-bold tracking-wider text-zinc-200 uppercase">
              Top Cafe Items
            </h3>
          </div>
          <span className="text-[11px] font-semibold text-zinc-400">{periodLabel}</span>
        </div>

        {topCafeItems.items.length === 0 ? (
          <div className="flex h-36 items-center justify-center text-xs text-zinc-500">
            No cafe items sold in this period.
          </div>
        ) : (
          <div className="space-y-2.5">
            {topCafeItems.items.map((item, idx) => {
              const pct = Math.max(8, (item.revenue / topCafeItems.maxRevenue) * 100);
              return (
                <div key={item.name} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-semibold text-zinc-100">
                      <span className="timer-digits mr-1.5 text-zinc-500">{idx + 1}.</span>
                      {item.name}
                    </span>
                    <span className="timer-digits shrink-0 font-bold text-orange-300">
                      {item.qty}× · {formatInr(item.revenue)}
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800/90">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#FF7A18] to-amber-400 transition-all duration-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
});

RevenueCharts.displayName = 'RevenueCharts';
