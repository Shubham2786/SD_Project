'use client';

import { AlertTriangle, Inbox, Minus, Plus } from 'lucide-react';
import {
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
  forwardRef,
} from 'react';
import { Button } from './button';

export interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string;
  hint?: string;
}

export const Input = forwardRef<HTMLInputElement, FieldProps>(
  ({ label, error, hint, id, className = '', ...rest }, ref) => {
    const fieldId = id ?? `input-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    return (
      <div className="space-y-1">
        <label htmlFor={fieldId} className="block text-sm font-medium text-ink-primary">
          {label}
        </label>
        <input
          ref={ref}
          id={fieldId}
          aria-invalid={error ? 'true' : 'false'}
          className={`min-h-[44px] w-full rounded-[8px] border bg-surface-card px-3 py-2 text-base text-ink-primary placeholder:text-ink-muted transition-colors ${
            error ? 'border-brand-emergency' : 'border-surface-border'
          } ${className}`}
          {...rest}
        />
        {hint && !error && <p className="text-xs text-ink-muted">{hint}</p>}
        {error && (
          <p role="alert" className="text-xs font-medium text-brand-emergency">
            {error}
          </p>
        )}
      </div>
    );
  },
);
Input.displayName = 'Input';

export interface SelectFieldProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  error?: string;
  children: ReactNode;
}

export const Select = forwardRef<HTMLSelectElement, SelectFieldProps>(
  ({ label, error, id, className = '', children, ...rest }, ref) => {
    const fieldId = id ?? `select-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    return (
      <div className="space-y-1">
        <label htmlFor={fieldId} className="block text-sm font-medium text-ink-primary">
          {label}
        </label>
        <select
          ref={ref}
          id={fieldId}
          aria-invalid={error ? 'true' : 'false'}
          className={`min-h-[44px] w-full rounded-[8px] border bg-surface-card px-3 py-2 text-base text-ink-primary ${
            error ? 'border-brand-emergency' : 'border-surface-border'
          } ${className}`}
          {...rest}
        >
          {children}
        </select>
        {error && (
          <p role="alert" className="text-xs font-medium text-brand-emergency">
            {error}
          </p>
        )}
      </div>
    );
  },
);
Select.displayName = 'Select';

export interface TextareaFieldProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string;
  error?: string;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaFieldProps>(
  ({ label, error, id, className = '', ...rest }, ref) => {
    const fieldId = id ?? `textarea-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    return (
      <div className="space-y-1">
        <label htmlFor={fieldId} className="block text-sm font-medium text-ink-primary">
          {label}
        </label>
        <textarea
          ref={ref}
          id={fieldId}
          aria-invalid={error ? 'true' : 'false'}
          className={`w-full rounded-[8px] border bg-surface-card px-3 py-2 text-base text-ink-primary placeholder:text-ink-muted ${
            error ? 'border-brand-emergency' : 'border-surface-border'
          } ${className}`}
          {...rest}
        />
        {error && (
          <p role="alert" className="text-xs font-medium text-brand-emergency">
            {error}
          </p>
        )}
      </div>
    );
  },
);
Textarea.displayName = 'Textarea';

export function CapacityStepper({
  label,
  value,
  min = 0,
  max = 500,
  disabled,
  onChange,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  disabled?: boolean;
  onChange: (next: number) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-[8px] border border-surface-border bg-surface-app px-3 py-2">
      <span className="text-xs font-medium text-ink-secondary">{label}</span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-label={`Decrease ${label}`}
          disabled={disabled || value <= min}
          onClick={() => onChange(Math.max(min, value - 1))}
          className="flex h-9 w-9 items-center justify-center rounded-[8px] border border-surface-border bg-surface-card text-ink-primary hover:bg-brand-primarySoft disabled:opacity-40"
        >
          <Minus className="h-4 w-4" aria-hidden="true" />
        </button>
        <span className="min-w-[2ch] text-center text-sm font-bold text-ink-primary">{value}</span>
        <button
          type="button"
          aria-label={`Increase ${label}`}
          disabled={disabled || value >= max}
          onClick={() => onChange(Math.min(max, value + 1))}
          className="flex h-9 w-9 items-center justify-center rounded-[8px] border border-surface-border bg-surface-card text-ink-primary hover:bg-brand-primarySoft disabled:opacity-40"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-[12px] border border-dashed border-surface-border bg-surface-card px-6 py-10 text-center">
      <Inbox className="h-8 w-8 text-ink-muted" aria-hidden="true" />
      <h3 className="mt-3 text-base font-semibold text-ink-primary">{title}</h3>
      <p className="mt-1 max-w-md text-sm text-ink-secondary">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({
  title,
  message,
  onRetry,
}: {
  title: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="rounded-[12px] border border-brand-emergency bg-brand-emergencySoft p-4 text-sm text-ink-primary"
    >
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-brand-emergency" aria-hidden="true" />
        <div className="flex-1">
          <div className="font-bold text-brand-emergency">{title}</div>
          <p className="mt-1 text-sm text-ink-primary">{message}</p>
          {onRetry && (
            <div className="mt-3">
              <Button variant="secondary" size="sm" onClick={onRetry}>
                Retry
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function LoadingSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading content">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="h-14 w-full animate-pulse rounded-[12px] border border-surface-border bg-surface-card opacity-70"
        />
      ))}
    </div>
  );
}
