import React from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

export type ToastTone = 'success' | 'info' | 'error';

export interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

interface ToastContainerProps {
  toasts: ToastItem[];
  onDismiss: (id: number) => void;
}

const TONE_STYLES: Record<ToastTone, { box: string; icon: React.ReactNode }> = {
  success: {
    box: 'border-emerald-500/50 bg-[#0A1715]/95 text-emerald-100 shadow-[0_12px_32px_-8px_rgba(16,185,129,0.45)]',
    icon: <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
  },
  info: {
    box: 'border-sky-500/50 bg-[#0A1322]/95 text-sky-100 shadow-[0_12px_32px_-8px_rgba(14,165,233,0.45)]',
    icon: <Info className="h-4 w-4 shrink-0 text-sky-400" />
  },
  error: {
    box: 'border-red-500/55 bg-[#1B0D14]/95 text-red-100 shadow-[0_12px_32px_-8px_rgba(239,68,68,0.5)]',
    icon: <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
  }
};

export const ToastContainer: React.FC<ToastContainerProps> = React.memo(({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed right-3 bottom-20 z-[9998] flex w-[min(360px,calc(100vw-24px))] flex-col gap-2 md:right-5 md:bottom-5"
    >
      {toasts.map((toast) => {
        const style = TONE_STYLES[toast.tone];
        return (
          <div
            key={toast.id}
            className={`animate-card-spawn pointer-events-auto flex items-center justify-between gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs font-semibold backdrop-blur-xl ${style.box}`}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              {style.icon}
              <span className="leading-snug">{toast.message}</span>
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
              className="shrink-0 cursor-pointer rounded-lg p-1 text-zinc-400 transition hover:bg-white/10 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
});

ToastContainer.displayName = 'ToastContainer';
