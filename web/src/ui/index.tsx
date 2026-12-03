import type { ButtonHTMLAttributes, HTMLAttributes, InputHTMLAttributes, ReactNode } from 'react';
import { X } from 'lucide-react';

export function GlassPanel({
  children,
  className = '',
  accent = false,
  ...rest
}: HTMLAttributes<HTMLDivElement> & { accent?: boolean }) {
  return (
    <div
      className={`hs-glass-panel ${accent ? 'accent-border' : ''} ${className}`.trim()}
      {...rest}
    >
      {children}
    </div>
  );
}

export function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'danger';
  size?: 'md' | 'sm';
}) {
  return (
    <button
      type={rest.type ?? 'button'}
      className={`hs-ui-btn hs-ui-btn-${variant} ${size === 'sm' ? 'hs-ui-btn-sm' : ''} ${className}`.trim()}
      {...rest}
    >
      {children}
    </button>
  );
}

export function Chip({
  label,
  color = '#e6c27a',
}: {
  label: string;
  color?: string;
}) {
  return (
    <span className="hs-ui-chip">
      <span className="hs-ui-chip-dot" style={{ background: color }} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export function StatTile({
  label,
  value,
  hint,
  accent = false,
}: {
  label: string;
  value: string | number;
  hint?: string;
  accent?: boolean;
}) {
  return (
    <GlassPanel accent={accent} className="hs-stat-tile">
      <span className="hs-stat-tile-label">{label}</span>
      <strong className="hs-stat-tile-num">{value}</strong>
      {hint && <span className="hs-stat-tile-hint">{hint}</span>}
    </GlassPanel>
  );
}

export function StatusStamp({
  label,
  tone = 'gold',
}: {
  label: string;
  tone?: 'green' | 'gold' | 'amber' | 'red';
}) {
  return <span className={`hs-status-stamp tone-${tone}`}>{label}</span>;
}

export function Field({
  label,
  hint,
  error,
  id,
  className = '',
  ...inputProps
}: InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  hint?: string;
  error?: string | null;
}) {
  return (
    <div className={`hs-ui-field ${className}`.trim()}>
      <label className="hs-ui-field-label" htmlFor={id}>
        {label}
      </label>
      <input id={id} className="hs-ui-input" {...inputProps} />
      {error ? (
        <span className="hs-ui-field-error" role="alert">
          {error}
        </span>
      ) : hint ? (
        <span className="hs-ui-field-hint">{hint}</span>
      ) : null}
    </div>
  );
}

export function Stepper({
  steps,
  current,
}: {
  steps: string[];
  current: number;
}) {
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
      {steps.map((step, i) => (
        <Chip
          key={step}
          label={`${i + 1}. ${step}`}
          color={i <= current ? '#5ce1a0' : 'rgba(255,244,218,0.28)'}
        />
      ))}
    </div>
  );
}

export interface ColumnDef<T> {
  key: string;
  header: string;
  render: (row: T) => ReactNode;
}

export function DataTable<T>({
  rows,
  columns,
  rowKey,
  onRowClick,
}: {
  rows: T[];
  columns: ColumnDef<T>[];
  rowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
}) {
  return (
    <>
      <div className="hs-table-wrap">
        <table className="hs-data-table">
          <thead>
            <tr>
              {columns.map((c) => (
                <th key={c.key}>{c.header}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={rowKey(row)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                style={onRowClick ? { cursor: 'pointer' } : undefined}
              >
                {columns.map((c) => (
                  <td key={c.key}>{c.render(row)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="hs-table-cards">
        {rows.map((row) => (
          <GlassPanel
            key={rowKey(row)}
            onClick={onRowClick ? () => onRowClick(row) : undefined}
            style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 8 }}
          >
            {columns.map((c) => (
              <div
                key={c.key}
                style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center' }}
              >
                <span style={{ fontSize: '0.76rem', color: 'var(--text-dim)', fontFamily: 'var(--font-mono)' }}>
                  {c.header}
                </span>
                <div>{c.render(row)}</div>
              </div>
            ))}
          </GlassPanel>
        ))}
      </div>
    </>
  );
}

export function Modal({
  open,
  title,
  onClose,
  children,
  footer,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  if (!open) return null;
  return (
    <div className="hs-modal-backdrop" role="dialog" aria-modal="true" aria-label={title}>
      <div className="hs-modal-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.25rem' }}>{title}</h2>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close modal"
          >
            <X size={16} />
          </button>
        </div>
        <div style={{ color: 'var(--text-dim)', fontSize: '0.92rem', lineHeight: 1.5 }}>{children}</div>
        {footer && (
          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap', marginTop: 6 }}>
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export function Drawer({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  if (!open) return null;
  return (
    <div
      className="hs-drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div className="hs-drawer-panel" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.25rem' }}>{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close drawer">
            <X size={16} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Toast({
  message,
  onDismiss,
}: {
  message: string | null;
  onDismiss: () => void;
}) {
  if (!message) return null;
  return (
    <div className="hs-toast" role="status">
      <span style={{ flex: 1, fontSize: '0.86rem' }}>{message}</span>
      <button type="button" className="icon-btn" onClick={onDismiss} aria-label="Dismiss notification">
        <X size={14} />
      </button>
    </div>
  );
}

export function Skeleton({ rows = 3 }: { rows?: number }) {
  return (
    <GlassPanel style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="hs-skeleton" style={{ width: i === 0 ? '48%' : '100%' }} />
      ))}
    </GlassPanel>
  );
}

export function EmptyState({
  title,
  message,
  actionLabel,
  onAction,
}: {
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <GlassPanel className="hs-empty-state">
      <div style={{ width: 64, height: 2, background: 'var(--gold)', opacity: 0.6 }} aria-hidden="true" />
      <h3 style={{ fontFamily: 'var(--font-display)', fontSize: '1.2rem' }}>{title}</h3>
      <p style={{ color: 'var(--text-dim)', fontSize: '0.9rem', maxWidth: 420 }}>{message}</p>
      {actionLabel && onAction && (
        <Button variant="secondary" onClick={onAction}>
          {actionLabel}
        </Button>
      )}
    </GlassPanel>
  );
}

export function Avatar({ name }: { name: string }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
  return <span className="hs-avatar-circle" aria-hidden="true">{initials || 'HS'}</span>;
}
