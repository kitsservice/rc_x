import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { createPortal } from 'react-dom';

export interface SelectOption {
  value: string;
  label: string;
  dotColor?: string;
  sublabel?: string;
  disabled?: boolean;
}

interface ThemedSelectProps {
  id?: string;
  value: string;
  options: readonly SelectOption[];
  placeholder?: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  size?: 'xs' | 'sm' | 'md';
  accent?: 'orange' | 'cyan' | 'emerald' | 'purple' | 'zinc';
  className?: string;
  title?: string;
  ariaLabel?: string;
}

const ACCENT_TRIGGER: Record<NonNullable<ThemedSelectProps['accent']>, { idle: string; open: string }> = {
  orange: {
    idle: 'border-orange-500/40 bg-[#060912] text-white hover:border-orange-400/80 hover:bg-orange-500/[0.06]',
    open: 'border-orange-400 bg-[#0D1322] text-white ring-2 ring-orange-500/25 shadow-[0_0_20px_-6px_rgba(255,122,24,0.65)]'
  },
  cyan: {
    idle: 'border-cyan-500/40 bg-[#060912] text-white hover:border-cyan-400/80 hover:bg-cyan-500/[0.06]',
    open: 'border-cyan-400 bg-[#0D1322] text-white ring-2 ring-cyan-500/25 shadow-[0_0_20px_-6px_rgba(34,211,238,0.6)]'
  },
  emerald: {
    idle: 'border-emerald-500/40 bg-[#060912] text-emerald-300 hover:border-emerald-400/80 hover:bg-emerald-500/[0.06]',
    open: 'border-emerald-400 bg-[#0D1322] text-white ring-2 ring-emerald-500/25 shadow-[0_0_20px_-6px_rgba(16,185,129,0.55)]'
  },
  purple: {
    idle: 'border-purple-500/40 bg-[#060912] text-white hover:border-purple-400/80 hover:bg-purple-500/[0.06]',
    open: 'border-purple-400 bg-[#0D1322] text-white ring-2 ring-purple-500/25 shadow-[0_0_20px_-6px_rgba(168,85,247,0.55)]'
  },
  zinc: {
    idle: 'border-zinc-700/85 bg-[#060912] text-zinc-100 hover:border-orange-500/60 hover:bg-white/[0.03]',
    open: 'border-orange-400 bg-[#0D1322] text-white ring-2 ring-orange-500/20 shadow-[0_0_18px_-6px_rgba(255,122,24,0.5)]'
  }
};

const SIZE_CLASSES: Record<NonNullable<ThemedSelectProps['size']>, string> = {
  xs: 'rounded-lg px-2.5 py-1.5 text-xs',
  sm: 'rounded-xl px-3 py-2 text-xs',
  md: 'rounded-xl px-3.5 py-2.5 text-sm'
};

export const ThemedSelect: React.FC<ThemedSelectProps> = React.memo(({
  id,
  value,
  options,
  placeholder = 'Select...',
  onChange,
  disabled = false,
  size = 'sm',
  accent = 'zinc',
  className = '',
  title,
  ariaLabel
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [menuStyle, setMenuStyle] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
  } | null>(null);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value),
    [options, value]
  );

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const width = Math.min(Math.max(rect.width, 168), viewportW - 16);
    const left = Math.max(8, Math.min(rect.left, viewportW - width - 8));

    const spaceBelow = viewportH - rect.bottom - 10;
    const spaceAbove = rect.top - 10;
    const desiredMaxHeight = 272;
    const openUpward = spaceBelow < 170 && spaceAbove > spaceBelow;

    if (openUpward) {
      const maxHeight = Math.max(120, Math.min(desiredMaxHeight, spaceAbove));
      const estimatedHeight = Math.min(maxHeight, options.length * 38 + 14);
      setMenuStyle({
        top: Math.max(8, rect.top - estimatedHeight - 6),
        left,
        width,
        maxHeight
      });
    } else {
      const maxHeight = Math.max(120, Math.min(desiredMaxHeight, spaceBelow));
      setMenuStyle({
        top: rect.bottom + 6,
        left,
        width,
        maxHeight
      });
    }
  }, [options.length]);

  useEffect(() => {
    if (!isOpen) return;
    updatePosition();
    const selectedIdx = options.findIndex((o) => o.value === value && !o.disabled);
    const firstEnabled = options.findIndex((o) => !o.disabled);
    setHighlightedIndex(selectedIdx >= 0 ? selectedIdx : firstEnabled);

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      setIsOpen(false);
    };
    const handleScrollOrResize = () => updatePosition();

    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
    };
  }, [isOpen, options, updatePosition, value]);

  const moveHighlight = (dir: 1 | -1) => {
    if (options.length === 0) return;
    let next = highlightedIndex;
    for (let step = 0; step < options.length; step++) {
      next = (next + dir + options.length) % options.length;
      if (!options[next]?.disabled) {
        setHighlightedIndex(next);
        return;
      }
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (e.key === 'Escape') {
      setIsOpen(false);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!isOpen) setIsOpen(true);
      else moveHighlight(1);
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!isOpen) setIsOpen(true);
      else moveHighlight(-1);
      return;
    }
    if (e.key === 'Enter' && isOpen && highlightedIndex >= 0) {
      const target = options[highlightedIndex];
      if (target && !target.disabled) {
        e.preventDefault();
        onChange(target.value);
        setIsOpen(false);
      }
    }
  };

  const triggerPalette = ACCENT_TRIGGER[accent];

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        title={title}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        onClick={() => !disabled && setIsOpen((prev) => !prev)}
        onKeyDown={handleKeyDown}
        className={`group flex w-full cursor-pointer items-center justify-between gap-2 border font-semibold outline-none transition-all duration-150 disabled:cursor-not-allowed disabled:opacity-45 ${SIZE_CLASSES[size]} ${isOpen ? triggerPalette.open : triggerPalette.idle} ${className}`}
      >
        <span className="flex min-w-0 items-center gap-2">
          {selectedOption?.dotColor && (
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{
                backgroundColor: selectedOption.dotColor,
                boxShadow: `0 0 8px ${selectedOption.dotColor}`
              }}
            />
          )}
          <span className={`truncate ${selectedOption ? '' : 'text-zinc-400 font-medium'}`}>
            {selectedOption ? selectedOption.label : placeholder}
          </span>
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 transition-transform duration-150 ${
            isOpen ? 'rotate-180 text-orange-400' : 'text-zinc-400 group-hover:text-zinc-200'
          }`}
        />
      </button>

      {isOpen &&
        menuStyle &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            style={{
              position: 'fixed',
              top: menuStyle.top,
              left: menuStyle.left,
              width: menuStyle.width,
              maxHeight: menuStyle.maxHeight,
              zIndex: 9999
            }}
            className="overflow-y-auto rounded-xl border border-zinc-700/90 bg-[#0A0F1D]/98 p-1.5 shadow-[0_20px_50px_-10px_rgba(0,0,0,0.95),0_0_24px_-8px_rgba(255,122,24,0.3)] backdrop-blur-xl"
          >
            {options.length === 0 ? (
              <div className="px-3 py-2 text-xs text-zinc-500">No options available</div>
            ) : (
              options.map((opt, idx) => {
                const isSelected = opt.value === value;
                const isHighlighted = idx === highlightedIndex;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    disabled={opt.disabled}
                    onMouseEnter={() => !opt.disabled && setHighlightedIndex(idx)}
                    onClick={() => {
                      if (opt.disabled) return;
                      onChange(opt.value);
                      setIsOpen(false);
                    }}
                    className={`mb-0.5 flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold transition-colors last:mb-0 disabled:cursor-not-allowed disabled:opacity-40 ${
                      isHighlighted
                        ? 'bg-gradient-to-r from-[#FF7A18] to-[#EA580C] text-white shadow-[0_4px_14px_-4px_rgba(255,122,24,0.75)]'
                        : isSelected
                          ? 'bg-orange-500/15 text-orange-200'
                          : 'text-zinc-200 hover:bg-white/[0.06] hover:text-white'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      {opt.dotColor && (
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{
                            backgroundColor: opt.dotColor,
                            boxShadow: `0 0 8px ${opt.dotColor}`
                          }}
                        />
                      )}
                      <span className="truncate">{opt.label}</span>
                      {opt.sublabel && (
                        <span
                          className={`truncate text-[11px] font-medium ${
                            isHighlighted ? 'text-orange-100/90' : 'text-zinc-400'
                          }`}
                        >
                          {opt.sublabel}
                        </span>
                      )}
                    </span>
                    {isSelected && (
                      <Check
                        className={`h-3.5 w-3.5 shrink-0 ${
                          isHighlighted ? 'text-white' : 'text-orange-400'
                        }`}
                      />
                    )}
                  </button>
                );
              })
            )}
          </div>,
          document.body
        )}
    </>
  );
});

ThemedSelect.displayName = 'ThemedSelect';
