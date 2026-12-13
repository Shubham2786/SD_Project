'use client';

import { Loader2 } from 'lucide-react';
import { ButtonHTMLAttributes, forwardRef, ReactNode } from 'react';

export type ButtonVariant = 'primary' | 'emergency' | 'secondary' | 'healthcare' | 'success' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'touch';

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-[#1F5FBF] hover:bg-[#194FA1] text-white dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8] border border-transparent shadow-sm',
  emergency:
    'bg-[#B3261E] hover:bg-[#921F18] text-white border border-transparent shadow-sm',
  danger:
    'bg-[#B3261E] hover:bg-[#921F18] text-white border border-transparent',
  healthcare:
    'bg-[#0F766E] hover:bg-[#0D5F59] text-white border border-transparent shadow-sm',
  success:
    'bg-[#1B7F3B] hover:bg-[#15652E] text-white border border-transparent shadow-sm',
  secondary:
    'bg-surface-card hover:bg-brand-primarySoft text-ink-primary border border-surface-border',
  ghost:
    'bg-transparent hover:bg-brand-primarySoft text-ink-secondary border border-transparent',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-h-[36px] px-3 py-1.5 text-xs rounded-[8px]',
  md: 'min-h-[44px] px-4 py-2 text-sm rounded-[10px]',
  touch: 'min-h-[48px] px-5 py-3 text-base rounded-[12px]',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  leftIcon?: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = 'primary',
      size = 'md',
      loading = false,
      leftIcon,
      disabled,
      className = '',
      children,
      type = 'button',
      ...rest
    },
    ref,
  ) => (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center gap-2 font-semibold transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50 ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...rest}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : leftIcon}
      <span>{children}</span>
    </button>
  ),
);
Button.displayName = 'Button';

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  variant?: ButtonVariant;
  icon: ReactNode;
}

export function IconButton({
  label,
  variant = 'secondary',
  icon,
  className = '',
  type = 'button',
  ...rest
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[10px] transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50 ${VARIANT_CLASSES[variant]} ${className}`}
      {...rest}
    >
      {icon}
    </button>
  );
}
