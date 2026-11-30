import { useEffect, type ButtonHTMLAttributes, type ReactNode } from 'react';
import {
  AlertCircle,
  Boxes,
  CheckCircle2,
  ChevronRight,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react';
import type { MachineState } from '../../../shared/contracts';

export type StatusTone = 'success' | 'warning' | 'danger' | 'neutral';
export type MetricTone = 'blue' | 'purple' | 'amber' | 'green';
export type CalloutTone = 'blue' | 'amber' | 'purple';
export type ButtonVariant = 'primary' | 'secondary' | 'danger';

export const PANEL_CLASS = 'min-w-0 rounded-[9px] border border-line bg-white shadow-card';
export const EYEBROW_CLASS = 'text-[8px] font-bold tracking-[1.08px] text-[#8895a9] uppercase';
export const PILL_CLASS = 'inline-flex items-center gap-[7px] rounded-[5px] border border-[#f3e8cf] bg-[#fff8e9] px-[6px] py-[6px] text-[7px] font-bold tracking-[0.7px] whitespace-nowrap text-[#a56d1c] md:px-[9px] md:text-[8px]';
export const ICON_BUTTON_CLASS = 'grid h-[33px] w-[33px] shrink-0 cursor-pointer place-items-center rounded-[7px] border border-transparent bg-transparent text-[#748198] hover:border-[#ebeff5] hover:bg-[#f4f6f9] hover:text-ink';
export const TEXT_ACTION_CLASS = 'cursor-pointer border-0 bg-transparent px-[6px] py-1 text-[8px] font-semibold whitespace-nowrap text-[#5873b2] hover:text-[#324f99] hover:underline';
export const AXIS_LETTER_CLASS = 'grid h-[27px] w-[27px] shrink-0 place-items-center rounded-[7px] border border-[#e7ecf7] bg-[#eff3fb] text-[10px] font-bold text-[#5a71ad]';
export const LINK_BUTTON_CLASS = 'inline-flex cursor-pointer items-center gap-[5px] border-0 bg-transparent p-0 text-[9px] font-semibold whitespace-nowrap text-[#536eae] hover:text-[#2d4d98]';
export const TH_CLASS = 'border-y border-[#edf0f4] bg-[#fafbfd] px-[10px] py-[10px] text-[7px] font-bold tracking-[0.6px] whitespace-nowrap text-[#98a3b2] first:pl-[17px] md:px-3';
export const TD_CLASS = 'border-b border-[#f0f2f5] px-[10px] py-[11px] text-[9px] whitespace-nowrap text-[#68758a] group-last:border-b-0 first:pl-[17px] md:px-3';
export const INPUT_BASE_CLASS = 'w-full min-w-0 rounded-[6px] border border-[#e2e7ee] bg-white px-[10px] py-[9px] text-[9px] font-normal text-[#46546b] outline-0 placeholder:text-[#acb5c1]';
export const INPUT_CLASS = `${INPUT_BASE_CLASS} h-[35px]`;
export const TEXTAREA_CLASS = `${INPUT_BASE_CLASS} resize-y`;

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary: 'border-[#4968b6] bg-[#4968b6] text-white shadow-[0_2px_5px_rgba(54,80,147,0.12)] hover:not-disabled:border-[#3c599f] hover:not-disabled:bg-[#3c599f]',
  secondary: 'border-[#e2e7ee] bg-white text-[#59677e] hover:not-disabled:border-[#ccd4e0] hover:not-disabled:bg-[#f8f9fb]',
  danger: 'border-[#df999c] bg-[#fff4f4] text-[#a8434a] hover:not-disabled:border-[#cf797d] hover:not-disabled:bg-[#ffe8e8]',
};

export const HERO_ICON_TONES: Record<StatusTone, string> = {
  success: 'border-[#d8eee4] bg-[#eaf6f1] text-[#278566]',
  danger: 'border-[#f5dddb] bg-[#fff0ef] text-[#b94d58]',
  warning: 'border-[#f2e7cc] bg-[#fff7e7] text-[#9e782e]',
  neutral: 'border-[#f2e7cc] bg-[#fff7e7] text-[#9e782e]',
};

const METRIC_ICON_TONES: Record<MetricTone, string> = {
  blue: 'bg-[#eef2fc] text-[#5474c2]',
  purple: 'bg-[#f3effa] text-[#8873bd]',
  amber: 'bg-[#fff6e8] text-[#bd8a35]',
  green: 'bg-[#ecf7f2] text-[#348e70]',
};

const BADGE_TONES: Record<StatusTone, string> = {
  success: 'border-[#e3f1e9] bg-[#edf7f2] text-[#388368]',
  warning: 'border-[#f5ecd8] bg-[#fff7e9] text-[#a5752b]',
  danger: 'border-[#f7e1df] bg-[#fff0ef] text-[#b94c55]',
  neutral: 'border-[#eaedf1] bg-[#f3f5f8] text-[#768398]',
};

const CALLOUT_TONES: Record<CalloutTone, { wrapper: string; message: string }> = {
  blue: { wrapper: 'border-[#e4eaf6] bg-[#f0f4fc] text-[#526a9d]', message: 'text-[#7585a1]' },
  amber: { wrapper: 'border-[#f3e8cf] bg-[#fff8eb] text-[#a27635]', message: 'text-[#958268]' },
  purple: { wrapper: 'border-[#ebe4f6] bg-[#f6f2fb] text-[#79669d]', message: 'text-[#8c82a0]' },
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
    REFERENCING: 'Referencing',
    READY: simulation ? 'Ready · simulation' : 'Ready · hardware',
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
      className={`inline-flex min-h-9 cursor-pointer items-center justify-center gap-[7px] rounded-[6px] border px-3 text-[10px] font-semibold whitespace-nowrap transition-[background-color,border-color,transform] duration-150 active:not-disabled:translate-y-px ${BUTTON_VARIANTS[variant]} ${className}`}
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
  tone,
  trend,
  onClick,
}: {
  label: string;
  value: string;
  detail: string;
  icon: ReactNode;
  tone: MetricTone;
  trend: string;
  onClick?: () => void;
}) {
  const baseClass = `${PANEL_CLASS} relative grid min-h-[117px] grid-cols-[35px_1fr] grid-rows-[24px_37px_18px_17px] items-center px-[11px] pt-[13px] pb-[11px] text-left md:min-h-[119px] lg:min-h-[127px] lg:px-[15px] 2xl:min-h-[137px] 2xl:px-[17px] 2xl:py-[15px]`;
  const content = (
    <>
      <div className={`row-span-2 grid h-[29px] w-[29px] place-items-center rounded-lg ${METRIC_ICON_TONES[tone]}`}>{icon}</div>
      <span className="col-start-2 text-[9px] font-medium text-[#8290a3]">{label}</span>
      <strong className="col-span-full text-[23px] leading-none font-bold tracking-[-0.5px] text-[#29364b] tabular-nums">{value}</strong>
      <span className="col-span-full text-[9px] text-[#929eaf]">{detail}</span>
      <span className="absolute right-[13px] bottom-[14px] text-[8px] font-semibold text-[#6e80ae]">{trend}</span>
    </>
  );
  return onClick ? (
    <button
      type="button"
      className={`${baseClass} cursor-pointer hover:border-[#cdd7eb] hover:shadow-[0_4px_15px_rgba(37,53,78,0.07)]`}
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
}: {
  tone: 'error' | 'success';
  message: string;
  onDismiss: () => void;
}) {
  const isError = tone === 'error';
  return (
    <div
      className={`-mt-[7px] mb-[14px] flex items-center gap-[9px] rounded-[7px] border px-3 py-[10px] text-[10px] ${
        isError
          ? 'border-[#f2dedd] bg-[#fff2f1] text-[#a8474d]'
          : 'border-[#dcefe4] bg-[#edf8f2] text-[#2f7e62]'
      }`}
      role={isError ? 'alert' : 'status'}
    >
      {isError ? <AlertCircle size={17} /> : <CheckCircle2 size={17} />}
      <span className="flex-1">{message}</span>
      <button
        type="button"
        className="grid cursor-pointer place-items-center border-0 bg-transparent p-[2px]"
        aria-label={isError ? 'Dismiss error' : 'Dismiss message'}
        onClick={onDismiss}
      >
        <X size={15} />
      </button>
    </div>
  );
}

export function Callout({
  tone,
  icon,
  title,
  message,
  trailing,
}: {
  tone: CalloutTone;
  icon: ReactNode;
  title: string;
  message: string;
  trailing?: ReactNode;
}) {
  const styles = CALLOUT_TONES[tone];
  return (
    <div className={`mb-[14px] flex items-start gap-[11px] rounded-lg border px-[14px] py-3 [&>svg]:mt-px [&>svg]:shrink-0 ${styles.wrapper}`}>
      {icon}
      <div className="flex flex-1 flex-col gap-1">
        <strong className="text-[10px] font-bold">{title}</strong>
        <span className={`text-[9px] leading-[1.5] ${styles.message}`}>{message}</span>
      </div>
      {trailing}
    </div>
  );
}

export function SetupNote({ text }: { text: string }) {
  return (
    <div className="mt-[11px] flex items-start gap-[7px] rounded-[6px] border border-[#f4ecd9] bg-[#fff9ee] p-[10px] text-[8px] leading-[1.55] text-[#99773d]">
      <ShieldAlert size={15} className="shrink-0" />
      <span>{text}</span>
    </div>
  );
}

export function FormNote({ text }: { text: string }) {
  return (
    <div className="col-span-full flex items-start gap-[7px] rounded-[6px] border border-[#f2ead9] bg-[#fff9ed] p-[9px] text-[8px] leading-[1.5] text-[#94733d]">
      <ShieldAlert size={16} className="shrink-0" />
      <span>{text}</span>
    </div>
  );
}

export function StatusDot({ active }: { active: boolean }) {
  return (
    <span
      className={`inline-block h-[6px] w-[6px] shrink-0 rounded-full ${
        active ? 'bg-[#45a17d] shadow-[0_0_0_3px_#e9f5ef]' : 'bg-[#c0c8d3]'
      }`}
    />
  );
}

export function ProgressBar({ progress, className = '' }: { progress: number; className?: string }) {
  return (
    <div className={`h-1 overflow-hidden rounded-[4px] bg-[#edf0f5] ${className}`}>
      <span className="block h-full rounded-[4px] bg-[#6881c3]" style={{ width: `${Math.max(0, Math.min(100, progress))}%` }} />
    </div>
  );
}

export function TableToolbar({ title, subtitle, children }: { title: string; subtitle: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-[11px] px-4 pt-4 pb-[14px] md:flex-nowrap">
      <div className="flex-1 max-md:basis-[calc(100%-10px)]">
        <h2 className="m-0 text-[12px] leading-[1.3] font-bold text-[#35435a]">{title}</h2>
        <p className="mt-1 mb-0 text-[9px] text-[#97a2b2]">{subtitle}</p>
      </div>
      {children}
    </div>
  );
}

export function TableFooter({ left, right }: { left: string; right: string }) {
  return (
    <div className="flex justify-between gap-2 border-t border-[#eff1f5] bg-[#fcfcfd] px-4 py-[11px] text-[7px] text-[#9aa5b4] md:text-[8px]">
      <span>{left}</span>
      <span className="max-md:text-right">{right}</span>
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
    <div className="mb-4 flex items-start justify-between gap-3">
      <div>
        <h2 className="m-0 text-[12px] leading-[1.3] font-bold text-[#35435a]">{title}</h2>
        <p className="mt-1 mb-0 text-[9px] text-[#97a2b2]">{subtitle}</p>
      </div>
      {action &&
        (onAction ? (
          <button type="button" className={`${LINK_BUTTON_CLASS} mt-[3px]`} onClick={onAction}>
            {action} <ChevronRight size={14} />
          </button>
        ) : (
          <span className="mt-[3px] inline-flex items-center gap-[5px] text-[9px] font-semibold whitespace-nowrap text-[#536eae]">
            {action}
          </span>
        ))}
    </div>
  );
}

export function StatusBadge({ label, tone }: { label: string; tone: StatusTone }) {
  return (
    <span
      className={`inline-flex min-h-5 items-center gap-[5px] rounded-[5px] border px-[7px] text-[8px] font-semibold whitespace-nowrap ${BADGE_TONES[tone]}`}
    >
      <span aria-hidden="true" className="h-[5px] w-[5px] rounded-full bg-current opacity-70" />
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
    <label className="flex h-[33px] w-full flex-1 items-center gap-[7px] rounded-[6px] border border-[#e5e9ef] bg-white px-[9px] text-[#9aa5b4] md:w-[min(250px,27vw)] md:flex-initial">
      <Search size={16} />
      <input
        className="w-full min-w-0 border-0 bg-transparent text-[9px] text-[#526078] outline-0 placeholder:text-[#aab3bf]"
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
    <label className={`flex min-w-0 flex-col gap-[6px] text-[9px] font-semibold text-[#69768a] ${wide ? 'col-span-full' : ''}`}>
      <span>{label}</span>
      {children}
    </label>
  );
}

export function FormActions({ onCancel, busy, submitLabel = 'Save record' }: { onCancel: () => void; busy: boolean; submitLabel?: string }) {
  return (
    <div className="col-span-full flex justify-end gap-2 pt-[3px]">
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
  maxWidth = 'max-w-[540px]',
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
      className="fixed inset-0 z-40 grid place-items-center overflow-y-auto bg-[#141f31]/43 p-3 backdrop-blur-[3px] md:p-[22px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className={`max-h-[calc(100vh-44px)] w-full ${maxWidth} overflow-y-auto rounded-[11px] border border-white/80 bg-white p-[15px] shadow-modal md:p-[19px]`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-heading"
      >
        <div className="mb-[17px] flex items-start justify-between">
          <div>
            <span className={EYEBROW_CLASS}>ZYVORA WORKSPACE</span>
            <h2 id="modal-heading" className="mt-[5px] mb-0 text-[16px] font-bold text-[#34425a]">
              {title}
            </h2>
          </div>
          <button type="button" className={ICON_BUTTON_CLASS} aria-label="Close dialog" onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}

export function InterlockRow({ label, value, tone }: { label: string; value: string; tone: StatusTone }) {
  return (
    <div className="flex items-center justify-between gap-[10px] border-t border-[#f0f2f6] py-[10px]">
      <div className="flex items-center gap-2">
        <StatusDot active={tone === 'success'} />
        <strong className="text-[9px] font-medium text-[#5d6a7e]">{label}</strong>
      </div>
      <StatusBadge label={value} tone={tone} />
    </div>
  );
}

export function InfoCard({ icon, title, text }: { icon: ReactNode; title: string; text: string }) {
  return (
    <article className={`${PANEL_CLASS} p-4`}>
      <div className="mb-[11px] grid h-8 w-8 place-items-center rounded-lg bg-[#f0f3fa] text-[#637bb7]">{icon}</div>
      <h3 className="m-0 text-[10px] font-bold text-[#45536a]">{title}</h3>
      <p className="mt-[6px] mb-0 text-[8px] leading-[1.6] text-[#8e9aab]">{text}</p>
    </article>
  );
}

export function EmptyState({ title, message, action }: { title: string; message: string; action?: ReactNode }) {
  return (
    <div className="flex min-h-[155px] flex-col items-center justify-center p-[17px] text-center">
      <div className="mb-[10px] grid h-9 w-9 place-items-center rounded-[10px] bg-[#f1f4f9] text-[#8492b0]">
        <Boxes size={20} />
      </div>
      <strong className="text-[10px] text-[#58667c]">{title}</strong>
      <p className="mt-[5px] mb-3 max-w-[300px] text-[8px] leading-[1.55] text-[#98a2b0]">{message}</p>
      {action && <div className="mt-[2px]">{action}</div>}
    </div>
  );
}

export function LoadingState() {
  return (
    <div className={`${PANEL_CLASS} flex min-h-[280px] flex-col items-center justify-center gap-[9px]`}>
      <span className="h-[22px] w-[22px] animate-[spin_0.75s_linear_infinite] rounded-full border-2 border-[#e6eaf1] border-t-[#5c77ba]" />
      <strong className="text-[11px] text-[#526178]">Opening local workspace…</strong>
      <span className="text-[9px] text-[#95a0ae]">Loading machine profile and records.</span>
    </div>
  );
}
