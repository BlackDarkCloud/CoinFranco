import type { ReactNode } from 'react';

export function Field({
  label,
  htmlFor,
  hint,
  optional,
  children
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  optional?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <label htmlFor={htmlFor} className="label">
        {label}
        {optional ? <span className="ml-1 font-normal text-ink-400">({optional})</span> : null}
      </label>
      {children}
      {hint ? <p className="hint">{hint}</p> : null}
    </div>
  );
}

export function Alert({ kind = 'error', children }: { kind?: 'error' | 'success' | 'info'; children: ReactNode }) {
  const styles = {
    error: 'border-red-200 bg-red-50 text-red-800',
    success: 'border-leaf-100 bg-leaf-50 text-leaf-700',
    info: 'border-ink-100 bg-ink-50 text-ink-700'
  }[kind];
  return (
    <div role={kind === 'error' ? 'alert' : 'status'} className={`rounded-xl border px-4 py-3 text-sm ${styles}`}>
      {children}
    </div>
  );
}

export function EmptyState({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center gap-4 px-6 py-14 text-center">
      <div className="kente h-1.5 w-16 rounded-full" aria-hidden />
      <p className="max-w-sm text-ink-600">{title}</p>
      {action}
    </div>
  );
}

const STATUS_TONE: Record<string, string> = {
  AWAITING_PAYMENT: 'bg-ink-50 text-ink-600',
  PAYMENT_CONFIRMED: 'bg-gold-50 text-gold-800',
  ACCEPTED: 'bg-gold-50 text-gold-800',
  PREPARING: 'bg-gold-50 text-gold-800',
  READY_FOR_PICKUP: 'bg-ink-100 text-ink-800',
  OUT_FOR_DELIVERY: 'bg-ink-100 text-ink-800',
  DELIVERED: 'bg-ink-100 text-ink-800',
  COMPLETED: 'bg-leaf-50 text-leaf-700',
  REJECTED: 'bg-red-50 text-red-700',
  CANCELLED: 'bg-red-50 text-red-700',
  DISPUTED: 'bg-red-50 text-red-700',
  REFUNDED: 'bg-ink-50 text-ink-600',
  active: 'bg-leaf-50 text-leaf-700',
  paused: 'bg-gold-50 text-gold-800',
  sold: 'bg-ink-100 text-ink-700',
  draft: 'bg-ink-50 text-ink-600',
  removed: 'bg-red-50 text-red-700'
};

export function StatusBadge({ status, label }: { status: string; label: string }) {
  return <span className={`badge ${STATUS_TONE[status] ?? 'bg-ink-50 text-ink-600'}`}>{label}</span>;
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h1>
        {subtitle ? <p className="mt-2 max-w-2xl text-ink-500">{subtitle}</p> : null}
      </div>
      {action}
    </div>
  );
}
