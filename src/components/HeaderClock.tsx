import React from 'react';
import { Calendar } from 'lucide-react';
import { useSecondNow } from '../utils/clock';

const headerDateFormatter = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  year: 'numeric'
});

const headerTimeFormatter = new Intl.DateTimeFormat(undefined, {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit'
});

export const HeaderClock: React.FC = React.memo(() => {
  const nowMs = useSecondNow();

  return (
    <div className="flex items-center gap-1.5 rounded-xl border border-zinc-700/75 bg-[#0A0E18]/90 px-2 py-1 backdrop-blur-md shadow-lg sm:gap-2 sm:px-3 sm:py-1.5">
      <Calendar className="hidden h-3.5 w-3.5 text-orange-400/90 sm:block" />
      <div className="flex flex-col gap-0.5 leading-none">
        <div className="hidden text-[11px] font-medium text-zinc-300 sm:block">
          {headerDateFormatter.format(nowMs)}
        </div>
        <div className="timer-digits whitespace-nowrap text-[11px] font-extrabold tracking-wide text-white sm:text-xs">
          {headerTimeFormatter.format(nowMs)}
        </div>
      </div>
    </div>
  );
});

HeaderClock.displayName = 'HeaderClock';
