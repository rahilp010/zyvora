import { useEffect, type ButtonHTMLAttributes, type ReactNode } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Diamond,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react';
import type { MachineState } from '../../../shared/contracts';

export type StatusTone = 'success' | 'warning' | 'danger' | 'neutral';
export type MetricTone = 'brand' | 'success' | 'warning' | 'neutral';
export type CalloutTone = 'neutral' | 'amber' | 'danger';
export type ButtonVariant = 'primary' | 'secondary' | 'danger';

export const PANEL_CLASS = 'min-w-0 rounded-[8px] border border-line bg-surface shadow-card';
export const META_CLASS = 'text-[12px] font-medium text-muted';
export const PILL_CLASS =
  'inline-flex items-center gap-1.5 rounded-[6px] border border-line bg-surface-subtle px-2.5 py-1 text-[12px] font-medium whitespace-nowrap text-ink-secondary';
export const ICON_BUTTON_CLASS =
  'grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-[6px] border border-transparent bg-transparent text-muted transition-colors duration-150 hover:border-line hover:bg-surface-subtle hover:text-ink';
export const TEXT_ACTION_CLASS =
  'cursor-pointer border-0 bg-transparent px-2 py-1 text-[12px] font-medium whitespace-nowrap text-brand transition-colors hover:text-brand-dark hover:underline';
export const AXIS_LETTER_CLASS =
  'grid h-8 w-8 shrink-0 place-items-center rounded-[6px] border border-line bg-surface-subtle font-mono text-[13px] font-semibold text-ink';
export const LINK_BUTTON_CLASS =
  'inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent p-0 text-[12.5px] font-medium whitespace-nowrap text-brand transition-colors hover:text-brand-dark';
export const TH_CLASS =
  'border-y border-line-subtle bg-surface-subtle px-3.5 py-2.5 text-[11.5px] font-semibold whitespace-nowrap text-muted first:pl-4 last:pr-4';
export const TD_CLASS =
  'border-b border-line-subtle px-3.5 py-3 text-[13px] whitespace-nowrap text-ink-secondary group-last:border-b-0 first:pl-4 last:pr-4';
export const INPUT_BASE_CLASS =
  'w-full min-w-0 rounded-[6px] border border-line-strong bg-surface px-3 py-2 text-[13px] font-normal text-ink outline-0 transition-colors placeholder:text-muted/70 focus:border-brand';
export const INPUT_CLASS = `${INPUT_BASE_CLASS} h-9`;
export const TEXTAREA_CLASS = `${INPUT_BASE_CLASS} resize-y`;

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary:
    'border-brand bg-brand text-white hover:not-disabled:border-brand-dark hover:not-disabled:bg-brand-dark',
  secondary:
    'border-line-strong bg-surface text-ink hover:not-disabled:border-ink/30 hover:not-disabled:bg-surface-subtle',
  danger:
    'border-[#E5B4B4] bg-surface text-danger hover:not-disabled:border-danger hover:not-disabled:bg-[#FEF2F2]',
};

export const HERO_ICON_TONES: Record<StatusTone, string> = {
  success: 'border-[#CBE8DB] bg-[#ECF7F2] text-ok',
  danger: 'border-[#F3C5C5] bg-[#FEF2F2] text-danger',
  warning: 'border-[#F3DFB8] bg-[#FEF7EA] text-warn',
  neutral: 'border-line bg-surface-subtle text-ink-secondary',
};

const METRIC_ICON_TONES: Record<MetricTone, string> = {
  brand: 'border-line bg-surface-subtle text-brand',
  success: 'border-[#CBE8DB] bg-[#ECF7F2] text-ok',
  warning: 'border-[#F3DFB8] bg-[#FEF7EA] text-warn',
  neutral: 'border-line bg-surface-subtle text-ink-secondary',
};

const BADGE_TONES: Record<StatusTone, string> = {
  success: 'border-[#CBE8DB] bg-[#ECF7F2] text-ok',
  warning: 'border-[#F3DFB8] bg-[#FEF7EA] text-warn',
  danger: 'border-[#F3C5C5] bg-[#FEF2F2] text-danger',
  neutral: 'border-line bg-surface-subtle text-ink-secondary',
};

const CALLOUT_TONES: Record<CalloutTone, { wrapper: string; icon: string; message: string }> = {
  neutral: {
    wrapper: 'border-line bg-surface text-ink',
    icon: 'text-brand',
    message: 'text-ink-secondary',
  },
  amber: {
    wrapper: 'border-[#F3DFB8] bg-[#FFFDF8] text-[#6E400C]',
    icon: 'text-warn',
    message: 'text-[#7C531E]',
  },
  danger: {
    wrapper: 'border-[#F3C5C5] bg-[#FFF9F9] text-[#7F1D1D]',
    icon: 'text-danger',
    message: 'text-[#991B1B]',
  },
};

export const formatNumber = (value: number | null | undefined, digits = 3) =>
  value === null || value === undefined ? '—' : value.toFixed(digits);

export function formatTime(value: string) {
  return new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

export function getStateLabel(state: MachineState, simulation = false) {
  const labels: Record<MachineState, string> = {
    OFFLINE: 'Offline',
    CONNECTING: 'Connecting',
    CONNECTED_NOT_REFERENCED: 'Connected · Not referenced',
    REFERENCING: 'Referencing axes',
    READY: simulation ? 'Ready · Simulation' : 'Ready · Hardware',
    RUNNING: 'Running',
    HOLDING: 'Holding',
    HELD: 'Held',
    STOPPING: 'Stopping',
    FAULT: 'Fault',
    SAFETY_STOP: 'Safety stop',
    COMMUNICATION_LOST: 'Connection lost',
  };
  return labels[state];
}

export function getStateTone(state: MachineState): StatusTone {
  if (state === 'READY' || state === 'RUNNING') return 'success';
  if (state === 'FAULT' || state === 'SAFETY_STOP' || state === 'COMMUNICATION_LOST') return 'danger';
  if (state === 'CONNECTED_NOT_REFERENCED' || state === 'REFERENCING' || state === 'HELD' || state === 'HOLDING') return 'warning';
  return 'neutral';
}

export function Button({
  variant = 'primary',
  type = 'button',
  className = '',
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant }) {
  return (
    <button
      type={type}
      className={`inline-flex h-9 cursor-pointer items-center justify-center gap-2 rounded-[6px] border px-3.5 text-[13px] font-medium whitespace-nowrap transition-[background-color,border-color,color,transform] duration-150 active:not-disabled:translate-y-px ${BUTTON_VARIANTS[variant]} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

export function MetricCard({
  label,
  value,
  detail,
  icon,
  tone = 'neutral',
  trend,
  onClick,
}: {
  label: string;
  value: string;
  detail: string;
  icon: ReactNode;
  tone?: MetricTone;
  trend: string;
  onClick?: () => void;
}) {
  const baseClass = `${PANEL_CLASS} flex flex-col justify-between gap-3 p-4 text-left transition-colors duration-150`;
  const content = (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12.5px] font-medium text-muted">{label}</span>
        <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-[6px] border ${METRIC_ICON_TONES[tone]}`}>
          {icon}
        </span>
      </div>
      <div className="min-w-0">
        <strong className="block font-mono text-[24px] leading-none font-semibold tracking-[-0.02em] text-ink tabular-nums">
          {value}
        </strong>
        <div className="mt-2 flex items-center justify-between gap-2 text-[12px]">
          <span className="min-w-0 truncate text-ink-secondary">{detail}</span>
          <span className="shrink-0 font-medium text-brand">{trend}</span>
        </div>
      </div>
    </>
  );

  return onClick ? (
    <button
      type="button"
      className={`${baseClass} cursor-pointer hover:border-line-strong hover:bg-surface-subtle/50`}
      onClick={onClick}
    >
      {content}
    </button>
  ) : (
    <div className={baseClass}>{content}</div>
  );
}

export function NoticeBanner({
  tone,
  message,
  onDismiss,
  actionLabel,
  onAction,
}: {
  tone: 'error' | 'success';
  message: string;
  onDismiss: () => void;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const isError = tone === 'error';
  return (
    <div
      className={`mb-4 flex flex-wrap items-center gap-2.5 rounded-[8px] border px-3.5 py-2.5 text-[13px] ${
        isError
          ? 'border-[#F3C5C5] bg-[#FEF2F2] text-danger'
          : 'border-[#CBE8DB] bg-[#ECF7F2] text-ok'
      }`}
      role={isError ? 'alert' : 'status'}
    >
      {isError ? <AlertCircle size={16} strokeWidth={1.75} className="shrink-0" /> : <CheckCircle2 size={16} strokeWidth={1.75} className="shrink-0" />}
      <span className="min-w-[180px] flex-1">{message}</span>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="cursor-pointer rounded-[6px] border border-current/25 bg-white px-2.5 py-1 text-[12px] font-medium whitespace-nowrap hover:bg-surface-subtle"
        >
          {actionLabel}
        </button>
      )}
      <button
        type="button"
        className="grid h-6 w-6 cursor-pointer place-items-center rounded border-0 bg-transparent hover:bg-black/5"
        aria-label={isError ? 'Dismiss error' : 'Dismiss message'}
        onClick={onDismiss}
      >
        <X size={15} strokeWidth={1.75} />
      </button>
    </div>
  );
}

export function Callout({
  tone = 'neutral',
  icon,
  title,
  message,
  trailing,
}: {
  tone?: CalloutTone;
  icon: ReactNode;
  title: string;
  message: string;
  trailing?: ReactNode;
}) {
  const styles = CALLOUT_TONES[tone];
  return (
    <div className={`mb-4 flex flex-wrap items-center justify-between gap-3 rounded-[8px] border px-4 py-3 ${styles.wrapper}`}>
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <span className={`mt-0.5 shrink-0 ${styles.icon}`}>{icon}</span>
        <div className="flex min-w-0 flex-col gap-0.5">
          <strong className="text-[13px] font-semibold">{title}</strong>
          <span className={`text-[12.5px] leading-[1.45] ${styles.message}`}>{message}</span>
        </div>
      </div>
      {trailing && <div className="flex shrink-0 flex-wrap items-center gap-2">{trailing}</div>}
    </div>
  );
}

export function SetupNote({ text }: { text: string }) {
  return (
    <div className="mt-3 flex items-start gap-2 rounded-[6px] border border-[#F3DFB8] bg-[#FFFDF8] px-3 py-2.5 text-[12px] leading-[1.45] text-[#7C531E]">
      <ShieldAlert size={16} strokeWidth={1.65} className="mt-0.5 shrink-0 text-warn" />
      <span>{text}</span>
    </div>
  );
}

export function FormNote({ text }: { text: string }) {
  return (
    <div className="col-span-full flex items-start gap-2 rounded-[6px] border border-[#F3DFB8] bg-[#FFFDF8] px-3 py-2.5 text-[12px] leading-[1.45] text-[#7C531E]">
      <ShieldAlert size={16} strokeWidth={1.65} className="mt-0.5 shrink-0 text-warn" />
      <span>{text}</span>
    </div>
  );
}

export function StatusDot({ active, tone }: { active?: boolean; tone?: StatusTone }) {
  const color =
    tone === 'danger'
      ? 'bg-danger'
      : tone === 'warning'
        ? 'bg-[#D97706]'
        : tone === 'success' || active
          ? 'bg-ok'
          : 'bg-[#B4B8C2]';
  return <span aria-hidden="true" className={`inline-block h-2 w-2 shrink-0 rounded-full ${color}`} />;
}

export function VernierToleranceBar({
  errorUm,
  toleranceUm,
}: {
  errorUm: number | null;
  toleranceUm: number;
}) {
  if (errorUm === null) {
    return (
      <div className="h-1.5 w-full rounded-[2px] bg-line-subtle" aria-hidden="true" />
    );
  }
  const absErr = Math.abs(errorUm);
  const ratio = Math.min(1, absErr / Math.max(0.5, toleranceUm));
  const ok = absErr <= toleranceUm;
  return (
    <div className="flex items-center gap-2" title={`Following error ${absErr.toFixed(1)} µm vs ±${toleranceUm} µm target`}>
      <div className="relative h-1.5 flex-1 overflow-hidden rounded-[2px] bg-line-subtle">
        <span
          className={`block h-full rounded-[2px] transition-[width] duration-150 ${ok ? 'bg-ok' : 'bg-danger'}`}
          style={{ width: `${Math.max(8, ratio * 100)}%` }}
        />
      </div>
    </div>
  );
}

export function ProgressBar({ progress, className = '' }: { progress: number; className?: string }) {
  return (
    <div className={`h-1.5 overflow-hidden rounded-[2px] bg-line-subtle ${className}`}>
      <span
        className="block h-full rounded-[2px] bg-brand transition-[width] duration-150"
        style={{ width: `${Math.max(0, Math.min(100, progress))}%` }}
      />
    </div>
  );
}

export function TableToolbar({ title, subtitle, children }: { title: string; subtitle: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
      <div className="min-w-[240px] flex-1">
        <h2 className="m-0 text-[15px] leading-[1.3] font-semibold text-ink">{title}</h2>
        <p className="mt-0.5 mb-0 text-[12px] text-muted">{subtitle}</p>
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export function TableFooter({ left, right }: { left: string; right: string }) {
  return (
    <div className="flex flex-wrap justify-between gap-2 border-t border-line-subtle bg-surface-subtle px-4 py-2.5 text-[12px] text-muted">
      <span>{left}</span>
      <span>{right}</span>
    </div>
  );
}

export function PanelHeading({
  title,
  subtitle,
  action,
  onAction,
}: {
  title: string;
  subtitle: string;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <div className="mb-3.5 flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
      <div className="min-w-0 flex-1 basis-[200px]">
        <h2 className="m-0 text-[15px] leading-[1.3] font-semibold text-ink">{title}</h2>
        <p className="mt-0.5 mb-0 text-[12px] text-muted">{subtitle}</p>
      </div>
      {action &&
        (onAction ? (
          <button type="button" className={`${LINK_BUTTON_CLASS} mt-0.5 shrink-0`} onClick={onAction}>
            {action} <ChevronRight size={15} strokeWidth={1.65} />
          </button>
        ) : (
          <span className="mt-0.5 inline-flex shrink-0 items-center gap-1 text-[12px] font-medium whitespace-nowrap text-brand">
            {action}
          </span>
        ))}
    </div>
  );
}

export function StatusBadge({ label, tone }: { label: string; tone: StatusTone }) {
  return (
    <span
      className={`inline-flex h-6 items-center gap-1.5 rounded-[5px] border px-2 text-[11.5px] font-medium whitespace-nowrap ${BADGE_TONES[tone]}`}
    >
      <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />
      {label}
    </span>
  );
}

export function SearchBox({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}) {
  return (
    <label className="flex h-9 w-full flex-1 items-center gap-2 rounded-[6px] border border-line-strong bg-surface px-3 text-muted transition-colors focus-within:border-brand md:w-[min(260px,28vw)] md:flex-initial">
      <Search size={15} strokeWidth={1.65} />
      <input
        className="w-full min-w-0 border-0 bg-transparent text-[13px] text-ink outline-0 placeholder:text-muted/70"
        aria-label={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
      />
    </label>
  );
}

export function Field({ label, children, wide = false }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <label className={`flex min-w-0 flex-col gap-1.5 text-[12.5px] font-medium text-ink-secondary ${wide ? 'col-span-full' : ''}`}>
      <span>{label}</span>
      {children}
    </label>
  );
}

export function FormActions({ onCancel, busy, submitLabel = 'Save record' }: { onCancel: () => void; busy: boolean; submitLabel?: string }) {
  return (
    <div className="col-span-full flex justify-end gap-2 pt-2">
      <Button variant="secondary" onClick={onCancel}>
        Cancel
      </Button>
      <Button type="submit" disabled={busy}>
        {busy ? 'Saving…' : submitLabel}
      </Button>
    </div>
  );
}

export function Modal({
  title,
  onClose,
  children,
  maxWidth = 'max-w-[560px]',
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  maxWidth?: string;
}) {
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-40 grid place-items-center overflow-y-auto bg-[#15171B]/45 p-4 backdrop-blur-[2px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className={`max-h-[calc(100vh-40px)] w-full ${maxWidth} overflow-y-auto rounded-[10px] border border-line bg-surface p-5 shadow-modal md:p-6`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-heading"
      >
        <div className="mb-4 flex items-center justify-between border-b border-line-subtle pb-3">
          <h2 id="modal-heading" className="m-0 text-[17px] font-semibold text-ink">
            {title}
          </h2>
          <button type="button" className={ICON_BUTTON_CLASS} aria-label="Close dialog" onClick={onClose}>
            <X size={17} strokeWidth={1.65} />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}

export function InterlockRow({ label, value, tone }: { label: string; value: string; tone: StatusTone }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line-subtle py-2.5 first:border-t-0">
      <div className="flex min-w-0 items-center gap-2.5">
        <StatusDot tone={tone} />
        <strong className="text-[13px] font-medium text-ink">{label}</strong>
      </div>
      <StatusBadge label={value} tone={tone} />
    </div>
  );
}

export function InfoCard({ icon, title, text }: { icon: ReactNode; title: string; text: string }) {
  return (
    <article className={`${PANEL_CLASS} p-4`}>
      <div className="mb-3 grid h-8 w-8 place-items-center rounded-[6px] border border-line bg-surface-subtle text-brand">
        {icon}
      </div>
      <h3 className="m-0 text-[13.5px] font-semibold text-ink">{title}</h3>
      <p className="mt-1.5 mb-0 text-[12.5px] leading-[1.55] text-muted">{text}</p>
    </article>
  );
}

export function EmptyState({ title, message, action }: { title: string; message: string; action?: ReactNode }) {
  return (
    <div className="flex min-h-[160px] flex-col items-center justify-center p-5 text-center">
      <div className="mb-3 grid h-9 w-9 place-items-center rounded-[8px] border border-line bg-surface-subtle text-muted">
        <Diamond size={18} strokeWidth={1.65} />
      </div>
      <strong className="text-[13.5px] font-semibold text-ink">{title}</strong>
      <p className="mt-1 mb-3.5 max-w-[340px] text-[12.5px] leading-[1.5] text-muted">{message}</p>
      {action && <div>{action}</div>}
    </div>
  );
}

export function LoadingState() {
  return (
    <div className={`${PANEL_CLASS} flex min-h-[280px] flex-col items-center justify-center gap-2.5`}>
      <span className="h-6 w-6 animate-[spin_0.75s_linear_infinite] rounded-full border-2 border-line border-t-brand" />
      <strong className="text-[14px] font-semibold text-ink">Opening local workspace</strong>
      <span className="text-[12.5px] text-muted">Loading machine profile and telemetry records…</span>
    </div>
  );
}
