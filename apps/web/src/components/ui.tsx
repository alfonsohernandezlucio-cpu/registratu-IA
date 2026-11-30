import type { ReactNode } from 'react';
import type { DeclarationStatus } from '@sumimsa/shared';
import { Icon } from './Icon';

export const fmtDate = (iso: string, withTime = false) =>
  new Intl.DateTimeFormat('es-MX', withTime ? { dateStyle: 'medium', timeStyle: 'short' } : { dateStyle: 'medium' }).format(new Date(iso));

export function Stepper({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="stepper" aria-label="Progreso del registro">
      {steps.map((s, i) => (
        <li key={s} className={i < current ? 'done' : i === current ? 'current' : ''} aria-current={i === current ? 'step' : undefined}>
          <span className="step-dot">{i < current ? <Icon name="check" size={14} /> : i + 1}</span>
          <span className="step-label">{s}</span>
        </li>
      ))}
    </ol>
  );
}

export function StatusBadge({ status }: { status: DeclarationStatus }) {
  return status === 'firmada' ? (
    <span className="badge badge-ok">
      <Icon name="check" size={13} /> Firmada
    </span>
  ) : (
    <span className="badge badge-pending">
      <Icon name="clock" size={13} /> Pendiente de firma
    </span>
  );
}

export function InfoBadge({ type }: { type: string }) {
  const cls = type === 'Pública' ? 'low' : type === 'Interna' ? 'mid' : 'high';
  return <span className={`badge badge-info-${cls}`}>{type}</span>;
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="page-header">
      <div>
        <h1>{title}</h1>
        {subtitle && <p className="muted">{subtitle}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </div>
  );
}
