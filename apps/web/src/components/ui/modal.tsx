'use client';

import { X } from 'lucide-react';
import { ReactNode, useEffect, useRef } from 'react';
import { useTranslation } from '@/lib/i18n';
import { Button, IconButton } from './button';

export function Modal({
  open,
  title,
  description,
  onClose,
  children,
  maxWidthClass = 'max-w-lg',
}: {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  children: ReactNode;
  maxWidthClass?: string;
}) {
  const { dict } = useTranslation();
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const prevFocus = document.activeElement as HTMLElement | null;
    panelRef.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      prevFocus?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-heading"
        tabIndex={-1}
        className={`max-h-[90vh] w-full overflow-y-auto rounded-[12px] border border-surface-border bg-surface-card p-6 shadow-xl ${maxWidthClass}`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-surface-border pb-3">
          <div>
            <h2 id="modal-heading" className="text-lg font-bold text-ink-primary">
              {title}
            </h2>
            {description && <p className="mt-1 text-sm text-ink-secondary">{description}</p>}
          </div>
          <IconButton
            label={dict.closeDialogAria}
            variant="ghost"
            icon={<X className="h-5 w-5" aria-hidden="true" />}
            onClick={onClose}
          />
        </div>
        <div className="mt-4">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmationDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel,
  variant = 'danger',
  loading = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  variant?: 'danger' | 'primary' | 'healthcare';
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { dict } = useTranslation();
  return (
    <Modal open={open} title={title} description={description} onClose={onCancel} maxWidthClass="max-w-md">
      <div className="flex flex-wrap justify-end gap-3 pt-2">
        <Button variant="secondary" size="touch" onClick={onCancel} disabled={loading}>
          {cancelLabel ?? dict.keepActiveBtn}
        </Button>
        <Button variant={variant} size="touch" onClick={onConfirm} loading={loading}>
          {confirmLabel}
        </Button>
      </div>
    </Modal>
  );
}
