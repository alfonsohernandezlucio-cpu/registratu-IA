import { useEffect, useState, type ReactNode } from 'react';

/** Botón con confirmación en dos pasos dentro de la página (sin window.confirm, que algunos entornos bloquean). */
export function ConfirmButton({
  children,
  confirmLabel,
  onConfirm,
  className = 'btn btn-ghost btn-sm',
  disabled,
  ariaLabel,
}: {
  children: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  className?: string;
  disabled?: boolean;
  ariaLabel?: string;
}) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 5000);
    return () => clearTimeout(t);
  }, [armed]);
  if (!armed)
    return (
      <button type="button" className={className} disabled={disabled} aria-label={ariaLabel} onClick={() => setArmed(true)}>
        {children}
      </button>
    );
  return (
    <span className="confirm-group" role="group">
      <button type="button" className={`${className} is-armed`} onClick={() => { setArmed(false); onConfirm(); }} autoFocus>
        {confirmLabel}
      </button>
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setArmed(false)}>
        Cancelar
      </button>
    </span>
  );
}
