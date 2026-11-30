import { useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { institutionalEmail } from '@sumimsa/shared';
import { api, ApiError } from '../api/client';
import { useAuth } from '../auth';
import { Icon } from '../components/Icon';
import { STATIC_DEMO } from '../env';
import { SUMIMSA_LOGO_DATA_URL } from '@sumimsa/shared/brand';

const QUICK = [
  { email: 'admin.demo@sumimsa.com.mx', label: 'Administrador', hint: 'Panel, indicadores y auditoría' },
  { email: 'laura.ficticia@sumimsa.com.mx', label: 'Colaboradora con declaración firmada', hint: 'Ver y descargar el PDF firmado' },
  { email: 'nuevo.colaborador@sumimsa.com.mx', label: 'Colaborador nuevo', hint: 'Registrar herramientas y firmar' },
];

export function LoginPage() {
  const { me, setMe } = useAuth();
  const [params] = useSearchParams();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(params.get('error') ? 'Su cuenta no pertenece al entorno autorizado de SUMIMSA.' : null);
  const [busy, setBusy] = useState(false);
  const domain = me?.allowedDomain ?? 'sumimsa.com.mx';

  const submit = async (e: FormEvent | null, override?: string) => {
    e?.preventDefault();
    // Validación en frontend (la definitiva ocurre en el backend con el mismo esquema).
    const parsed = institutionalEmail(domain).safeParse(override ?? email);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Correo inválido.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      setMe(await api.demoLogin(parsed.data));
    } catch (err) {
      setError(err instanceof ApiError ? (err.fields?.email ?? err.message) : 'Error inesperado.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login-wrap">
      <section className="card login-card">
        <img className="login-logo" src={SUMIMSA_LOGO_DATA_URL} alt="SUMIMSA — Un Solo Proveedor" width="240" height="56" />
        <h1>Registro del uso de Inteligencia Artificial</h1>
        <p className="muted">
          Registre las herramientas de IA que utiliza en su trabajo y firme la declaración de uso responsable. El proceso toma
          aproximadamente 5 minutos.
        </p>

        {me?.authMode === 'entra' ? (
          <a className="btn btn-primary btn-block" href="/api/auth/login">
            Iniciar sesión con su cuenta Microsoft de SUMIMSA
          </a>
        ) : (
          <form onSubmit={submit} noValidate>
            <label className="field">
              <span className="field-label">Correo electrónico institucional</span>
              <input
                type="email"
                inputMode="email"
                autoComplete="email"
                placeholder={`nombre.apellido@${domain}`}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                aria-invalid={Boolean(error)}
                aria-describedby="login-help login-error"
                maxLength={254}
                required
              />
              <span id="login-help" className="field-help">
                Solo se aceptan cuentas @{domain}. No se permiten correos personales (Gmail, Outlook, Hotmail, Yahoo, etc.).
              </span>
            </label>
            {error && (
              <div id="login-error" className="alert alert-error" role="alert">
                <Icon name="warn" /> {error}
              </div>
            )}
            <button className="btn btn-primary btn-block" type="submit" disabled={busy}>
              {busy ? 'Validando…' : 'Continuar'}
            </button>
            <p className="field-help center">
              Acceso demostrativo. En producción el inicio de sesión se realiza con Microsoft Entra ID.
            </p>
            {STATIC_DEMO && (
              <div className="quick">
                <p className="field-label">Acceso rápido a cuentas de demostración (ficticias)</p>
                {QUICK.map((q) => (
                  <button key={q.email} type="button" className="quick-item" disabled={busy} onClick={() => void submit(null, q.email)}>
                    <strong>{q.label}</strong>
                    <span>{q.email}</span>
                    <small>{q.hint}</small>
                  </button>
                ))}
              </div>
            )}
          </form>
        )}
      </section>
    </div>
  );
}
