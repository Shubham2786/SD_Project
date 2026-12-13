'use client';

import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { createContext, ReactNode, useCallback, useContext, useState } from 'react';
import { BadgeTone } from '@/lib/presentation';

interface ToastItem {
  id: string;
  tone: BadgeTone;
  message: string;
}

interface ToastContextValue {
  pushToast: (message: string, tone?: BadgeTone) => void;
}

const ToastContext = createContext<ToastContextValue>({ pushToast: () => undefined });

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushToast = useCallback(
    (message: string, tone: BadgeTone = 'primary') => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setItems((prev) => [...prev.slice(-3), { id, tone, message }]);
      setTimeout(() => dismiss(id), 4500);
    },
    [dismiss],
  );

  return (
    <ToastContext.Provider value={{ pushToast }}>
      {children}
      <div
        aria-live="polite"
        aria-label="Notifications"
        className="fixed bottom-20 right-4 z-50 flex max-w-sm flex-col gap-2 sm:bottom-4"
      >
        {items.map((item) => (
          <div
            key={item.id}
            role="status"
            className="flex items-start gap-2.5 rounded-[12px] border border-surface-border bg-surface-card px-4 py-3 text-sm text-ink-primary shadow-lg"
          >
            {item.tone === 'success' ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-success" aria-hidden="true" />
            ) : item.tone === 'emergency' || item.tone === 'warning' ? (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-brand-emergency" aria-hidden="true" />
            ) : (
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-primary" aria-hidden="true" />
            )}
            <span className="flex-1 text-xs font-medium">{item.message}</span>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => dismiss(item.id)}
              className="rounded p-0.5 text-ink-muted hover:text-ink-primary"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
