import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import SignaturePad from 'signature_pad';
import { Icon } from './Icon';

export interface SignatureHandle {
  isEmpty: () => boolean;
  toPng: () => string;
  clear: () => void;
}

/** Captura de firma con mouse, pantalla táctil o panel táctil (Pointer Events). */
export const SignatureBox = forwardRef<SignatureHandle, { disabled?: boolean; onChange: (empty: boolean) => void }>(
  function SignatureBox({ disabled, onChange }, ref) {
    const canvas = useRef<HTMLCanvasElement>(null);
    const pad = useRef<SignaturePad | null>(null);
    const [empty, setEmpty] = useState(true);

    useEffect(() => {
      const el = canvas.current!;
      const p = new SignaturePad(el, { penColor: '#0b2a4a', minWidth: 0.9, maxWidth: 2.6, throttle: 8 });
      pad.current = p;
      const update = () => {
        const e = p.isEmpty();
        setEmpty(e);
        onChange(e);
      };
      p.addEventListener('endStroke', update);

      const resize = () => {
        const data = p.toData();
        const ratio = Math.max(window.devicePixelRatio || 1, 1);
        el.width = el.offsetWidth * ratio;
        el.height = el.offsetHeight * ratio;
        el.getContext('2d')!.scale(ratio, ratio);
        p.clear();
        if (data.length) p.fromData(data);
      };
      resize();
      const ro = new ResizeObserver(resize);
      ro.observe(el);
      return () => {
        ro.disconnect();
        p.removeEventListener('endStroke', update);
        p.off();
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
      if (!pad.current) return;
      if (disabled) pad.current.off();
      else pad.current.on();
    }, [disabled]);

    const clear = () => {
      pad.current?.clear();
      setEmpty(true);
      onChange(true);
    };

    useImperativeHandle(ref, () => ({
      isEmpty: () => pad.current?.isEmpty() ?? true,
      toPng: () => pad.current!.toDataURL('image/png'),
      clear,
    }));

    return (
      <div className={`sigbox ${disabled ? 'is-disabled' : ''}`}>
        <canvas ref={canvas} className="sig-canvas" aria-label="Área de firma. Dibuje su firma con el mouse, el dedo o el panel táctil." data-testid="signature-canvas" />
        {empty && (
          <div className="sig-placeholder" aria-hidden="true">
            <Icon name="pen" size={22} /> {disabled ? 'Acepte la declaración para habilitar la firma' : 'Firme aquí'}
          </div>
        )}
        <div className="sig-line" aria-hidden="true" />
        <div className="sig-tools">
          <span className="sig-tag">Firma demostrativa</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={clear} disabled={disabled || empty}>
            <Icon name="eraser" /> Limpiar firma
          </button>
        </div>
      </div>
    );
  },
);
