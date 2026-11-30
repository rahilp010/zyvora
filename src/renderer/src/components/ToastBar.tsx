import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

export type ToastTone = 'error' | 'warning' | 'success' | 'info';

export interface ToastInput {
  tone: ToastTone;
  title?: string;
  message: string;
  durationMs?: number;
  actionLabel?: string;
  onAction?: () => void;
  dedupeKey?: string;
}

interface ToastItem extends ToastInput {
  id: string;
  title: string;
  durationMs: number;
  createdAt: number;
}

interface ToastContextValue {
  pushToast: (input: ToastInput) => string;
  dismissToast: (id: string) => void;
  dismissByKey: (dedupeKey: string) => void;
  error: (message: string, opts?: Omit<ToastInput, 'tone' | 'message'>) => string;
  warning: (message: string, opts?: Omit<ToastInput, 'tone' | 'message'>) => string;
  success: (message: string, opts?: Omit<ToastInput, 'tone' | 'message'>) => string;
  info: (message: string, opts?: Omit<ToastInput, 'tone' | 'message'>) => string;
}

const DEFAULT_TITLES: Record<ToastTone, string> = {
  error: 'Action failed',
  warning: 'Attention required',
  success: 'Completed',
  info: 'Notice',
};

const DEFAULT_DURATIONS: Record<ToastTone, number> = {
  error: 7500,
  warning: 6000,
  success: 3800,
  info: 4200,
};

const TONE_STYLES: Record<
  ToastTone,
  { border: string; iconBox: string; bar: string; action: string }
> = {
  error: {
    border: 'border-[#E6B2B2]/90',
    iconBox: 'border-[#F3C5C5] bg-[#FEF2F2]/90 text-danger',
    bar: 'bg-danger/75',
    action: 'border-[#E5B4B4] bg-white/85 text-danger hover:bg-[#FEF2F2]',
  },
  warning: {
    border: 'border-[#E9CF9B]/90',
    iconBox: 'border-[#F3DFB8] bg-[#FEF7EA]/90 text-warn',
    bar: 'bg-[#D97706]/80',
    action: 'border-[#E5C992] bg-white/85 text-warn hover:bg-[#FEF7EA]',
  },
  success: {
    border: 'border-[#B4DFCD]/90',
    iconBox: 'border-[#CBE8DB] bg-[#ECF7F2]/90 text-ok',
    bar: 'bg-ok/80',
    action: 'border-[#BEE0D0] bg-white/85 text-ok hover:bg-[#ECF7F2]',
  },
  info: {
    border: 'border-[#C3D3E8]/90',
    iconBox: 'border-[#D2E0F2] bg-[#EEF3FA]/90 text-brand',
    bar: 'bg-brand/80',
    action: 'border-[#C3D3E8] bg-white/85 text-brand hover:bg-[#EEF3FA]',
  },
};

const ToastContext = createContext<ToastContextValue | null>(null);

export function formatErrorMessage(reason: unknown, fallback = 'An unexpected error occurred.'): string {
  if (reason instanceof Error) {
    const cleaned = reason.message.replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/i, '').trim();
    return cleaned || fallback;
  }
  if (typeof reason === 'string' && reason.trim()) {
    return reason.trim();
  }
  return fallback;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const counterRef = useRef(0);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const dismissByKey = useCallback((dedupeKey: string) => {
    setToasts((prev) => prev.filter((item) => item.dedupeKey !== dedupeKey));
  }, []);

  const pushToast = useCallback((input: ToastInput) => {
    const id = `toast-${Date.now()}-${++counterRef.current}`;
    const next: ToastItem = {
      ...input,
      id,
      title: input.title ?? DEFAULT_TITLES[input.tone],
      durationMs: input.durationMs ?? DEFAULT_DURATIONS[input.tone],
      createdAt: Date.now(),
    };

    setToasts((prev) => {
      const filtered = prev.filter(
        (t) => !(input.dedupeKey && t.dedupeKey === input.dedupeKey) && !(t.tone === input.tone && t.message === input.message),
      );
      return [...filtered, next].slice(-4);
    });
    return id;
  }, []);

  const value = useMemo<ToastContextValue>(
    () => ({
      pushToast,
      dismissToast,
      dismissByKey,
      error: (message, opts) => pushToast({ tone: 'error', message, ...opts }),
      warning: (message, opts) => pushToast({ tone: 'warning', message, ...opts }),
      success: (message, opts) => pushToast({ tone: 'success', message, ...opts }),
      info: (message, opts) => pushToast({ tone: 'info', message, ...opts }),
    }),
    [pushToast, dismissToast, dismissByKey],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <ToastBar toasts={toasts} onDismiss={dismissToast} />
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within a ToastProvider.');
  }
  return ctx;
}

export function ToastBar({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  if (toasts.length === 0) return null;

  return (
    <aside
      aria-label="Notifications"
      aria-live="polite"
      className="pointer-events-none fixed right-4 bottom-11 z-50 flex w-[min(410px,calc(100vw-2rem))] flex-col gap-2.5 md:right-6"
    >
      {toasts.map((toast) => (
        <ToastCard key={toast.id} toast={toast} onDismiss={() => onDismiss(toast.id)} />
      ))}
    </aside>
  );
}

function ToastCard({ toast, onDismiss }: { toast: ToastItem; onDismiss: () => void }) {
  const [paused, setPaused] = useState(false);
  const remainingRef = useRef(toast.durationMs);
  const startedAtRef = useRef(Date.now());
  const styles = TONE_STYLES[toast.tone];

  useEffect(() => {
    if (toast.durationMs <= 0 || paused) return;
    startedAtRef.current = Date.now();
    const timer = window.setTimeout(onDismiss, remainingRef.current);
    return () => {
      remainingRef.current = Math.max(0, remainingRef.current - (Date.now() - startedAtRef.current));
      window.clearTimeout(timer);
    };
  }, [paused, toast.durationMs, onDismiss]);

  const Icon =
    toast.tone === 'error'
      ? AlertCircle
      : toast.tone === 'warning'
        ? AlertTriangle
        : toast.tone === 'success'
          ? CheckCircle2
          : Info;

  return (
    <div
      role={toast.tone === 'error' || toast.tone === 'warning' ? 'alert' : 'status'}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className={`toast-glass pointer-events-auto relative overflow-hidden rounded-[10px] border ${styles.border}`}
    >
      <div className="flex items-start gap-3 px-3.5 py-3">
        <span className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-[7px] border ${styles.iconBox}`}>
          <Icon size={15} strokeWidth={1.75} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-[12.5px] leading-tight font-semibold text-ink">{toast.title}</div>
          <p className="mt-0.5 mb-0 text-[12.5px] leading-[1.45] break-words text-ink-secondary">
            {toast.message}
          </p>
          {toast.actionLabel && toast.onAction && (
            <button
              type="button"
              onClick={() => {
                toast.onAction?.();
                onDismiss();
              }}
              className={`mt-2 inline-flex cursor-pointer items-center rounded-[5px] border px-2.5 py-1 text-[12px] font-medium transition-colors ${styles.action}`}
            >
              {toast.actionLabel}
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="grid h-6 w-6 shrink-0 cursor-pointer place-items-center rounded-[5px] border-0 bg-transparent text-muted transition-colors hover:bg-black/5 hover:text-ink"
        >
          <X size={14} strokeWidth={1.75} />
        </button>
      </div>
      {toast.durationMs > 0 && (
        <div className="h-[2px] w-full bg-black/[0.04]">
          <div
            className={`toast-progress h-full ${styles.bar}`}
            style={{
              animationDuration: `${toast.durationMs}ms`,
              animationPlayState: paused ? 'paused' : 'running',
            }}
          />
        </div>
      )}
    </div>
  );
}
