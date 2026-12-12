import React from 'react';
import { CreditCard, Smartphone, Wallet } from 'lucide-react';
import type { CafePaymentMethod } from '../../types';
import type { SelectOption } from './ThemedSelect';

export const PAYMENT_METHODS: Array<{ value: CafePaymentMethod; label: string }> = [
  { value: 'CASH', label: 'Cash' },
  { value: 'UPI', label: 'UPI' },
  { value: 'CARD', label: 'Card' }
];

export const PAYMENT_OPTIONS: readonly SelectOption[] = PAYMENT_METHODS.map((pm) => ({
  value: pm.value,
  label: pm.label
}));

export const PAYMENT_FILTER_OPTIONS: readonly SelectOption[] = [
  { value: 'ALL', label: 'All Pay' },
  { value: 'CASH', label: 'Cash', dotColor: '#34d399' },
  { value: 'UPI', label: 'UPI', dotColor: '#22d3ee' },
  { value: 'CARD', label: 'Card', dotColor: '#a855f7' }
];

export const PAYMENT_BADGES: Record<CafePaymentMethod, React.ReactNode> = {
  UPI: (
    <span className="inline-flex items-center gap-1 rounded-full border border-cyan-500/40 bg-cyan-500/15 px-2 py-0.5 text-[10px] font-bold text-cyan-300">
      <Smartphone className="h-3 w-3" />
      <span>UPI</span>
    </span>
  ),
  CARD: (
    <span className="inline-flex items-center gap-1 rounded-full border border-purple-500/40 bg-purple-500/15 px-2 py-0.5 text-[10px] font-bold text-purple-300">
      <CreditCard className="h-3 w-3" />
      <span>Card</span>
    </span>
  ),
  CASH: (
    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
      <Wallet className="h-3 w-3" />
      <span>Cash</span>
    </span>
  )
};
