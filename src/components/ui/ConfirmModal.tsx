import React, { useEffect } from 'react';
import { AlertTriangle, Trash2, X } from 'lucide-react';
import { createPortal } from 'react-dom';

export interface ConfirmDialogOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'warning';
}

interface ConfirmModalProps extends ConfirmDialogOptions {
  open: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  open,
  title,
  message,
  confirmLabel = 'Delete',
  cancelLabel = 'Cancel',
  tone = 'danger',
  onConfirm,
  onCancel
}) => {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [open, onCancel]);

  if (!open) return null;

  const isDanger = tone === 'danger';

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="animate-card-spawn w-full max-w-md overflow-hidden rounded-2xl border border-zinc-700/80 bg-[#0B101D] shadow-[0_24px_60px_-12px_rgba(0,0,0,0.95)]">
        <div
          className={`h-1 w-full ${
            isDanger
              ? 'bg-gradient-to-r from-red-500 via-orange-500 to-red-500'
              : 'bg-gradient-to-r from-amber-500 via-orange-400 to-amber-500'
          }`}
        />

        <div className="p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
                  isDanger
                    ? 'border-red-500/40 bg-red-500/15 text-red-400'
                    : 'border-amber-500/40 bg-amber-500/15 text-amber-400'
                }`}
              >
                {isDanger ? <Trash2 className="h-5 w-5" /> : <AlertTriangle className="h-5 w-5" />}
              </div>
              <div>
                <h3 id="confirm-modal-title" className="text-base font-bold text-white">
                  {title}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-zinc-300">{message}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onCancel}
              aria-label="Close confirmation"
              className="cursor-pointer rounded-lg p-1 text-zinc-400 transition hover:bg-white/5 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-5 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onCancel}
              className="cursor-pointer rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2 text-xs font-semibold text-zinc-200 transition hover:border-zinc-500 hover:text-white"
            >
              {cancelLabel}
            </button>
            <button
              type="button"
              autoFocus
              onClick={onConfirm}
              className={`btn-gamified cursor-pointer rounded-xl px-4 py-2 text-xs font-bold text-white shadow-lg transition hover:brightness-110 ${
                isDanger
                  ? 'bg-gradient-to-r from-red-600 to-rose-600 shadow-red-600/30'
                  : 'bg-gradient-to-r from-amber-500 to-orange-600 shadow-orange-600/30'
              }`}
            >
              {confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
