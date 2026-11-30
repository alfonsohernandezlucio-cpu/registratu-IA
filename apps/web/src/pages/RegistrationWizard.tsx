import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AREAS,
  DECLARATION_PARAGRAPHS,
  DECLARATION_TITLE,
  DEPARTMENTS,
  MAX_TOOLS_PER_EMPLOYEE,
  employeeSchema,
  flattenIssues,
  type EmployeeDTO,
  type EmployeeInput,
  type ToolInput,
} from '@sumimsa/shared';
import { api, ApiError, fetchBlob } from '../api/client';
import { useAuth } from '../auth';
import { Icon } from '../components/Icon';
import { ConfirmButton } from '../components/ConfirmButton';
import { PdfViewer } from '../components/PdfViewer';
import { SignatureBox, type SignatureHandle } from '../components/SignatureBox';
import { ToolEditor, emptyTool } from '../components/ToolEditor';
import { InfoBadge, PageHeader, Stepper, fmtDate } from '../components/ui';

const STEPS = ['Datos del colaborador', 'Herramientas de IA', 'Revisión', 'Declaración y firma'];
const emptyEmployee = (): EmployeeInput => ({ fullName: '', area: '' as EmployeeInput['area'], department: '' as EmployeeInput['department'], position: '' });

export function RegistrationWizard() {
  const { me } = useAuth();
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(true);
  const [employee, setEmployee] = useState<EmployeeInput>(emptyEmployee());
  const [tools, setTools] = useState<ToolInput[]>([]);
  const [saved, setSaved] = useState<EmployeeDTO | null>(null);
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [alert, setAlert] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [sigEmpty, setSigEmpty] = useState(true);
  const sig = useRef<SignatureHandle>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    api
      .getRegistration()
      .then(({ employee: e }) => {
        if (e) {
          setSaved(e);
          setEmployee({ fullName: e.fullName, area: e.area as EmployeeInput['area'], department: e.department as EmployeeInput['department'], position: e.position });
          setTools(e.tools.map(({ toolName, provider, usageDescription, applicationArea, frequency, infoType }) => ({ toolName, provider, usageDescription, applicationArea, frequency, infoType })));
        }
      })
      .catch((err) => setAlert(err instanceof ApiError ? err.message : 'No fue posible cargar su registro.'))
      .finally(() => setLoading(false));
  }, []);

  const go = (s: number) => {
    setStep(s);
    setAlert(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setTimeout(() => heading.current?.focus(), 50);
  };

  const submitEmployee = (e: FormEvent) => {
    e.preventDefault();
    const r = employeeSchema.safeParse(employee);
    if (!r.success) {
      setErrors(flattenIssues(r.error));
      setAlert('Revise los campos marcados.');
      return;
    }
    setErrors({});
    setEmployee(r.data);
    go(1);
  };

  const confirmRegistration = async () => {
    setBusy(true);
    setAlert(null);
    try {
      const r = await api.saveRegistration({ employee, tools });
      setSaved(r.employee);
      setAccepted(false);
      go(3);
    } catch (err) {
      setAlert(err instanceof ApiError ? err.message + (err.fields ? ' ' + Object.values(err.fields).join(' ') : '') : 'Error inesperado.');
    } finally {
      setBusy(false);
    }
  };

  const signNow = async () => {
    if (!accepted) return setAlert('Debe marcar la casilla de aceptación.');
    if (!sig.current || sig.current.isEmpty()) return setAlert('Dibuje su firma en el recuadro.');
    setBusy(true);
    setAlert(null);
    try {
      await api.sign(sig.current.toPng());
      navigate('/mi-registro?firmado=1');
    } catch (err) {
      setAlert(err instanceof ApiError ? err.message : 'Error inesperado.');
    } finally {
      setBusy(false);
    }
  };

  const loadPreview = useCallback(() => fetchBlob('/api/declaration/preview.pdf'), []);
  const set = <K extends keyof EmployeeInput>(k: K, v: EmployeeInput[K]) => {
    setEmployee((p) => ({ ...p, [k]: v }));
    setErrors((e) => ({ ...e, [k]: '' }));
  };
  const fieldErr = (k: string) =>
    errors[k] ? (
      <span className="field-error" role="alert">
        {errors[k]}
      </span>
    ) : null;

  if (loading)
    return (
      <div className="center pad">
        <div className="spinner" />
      </div>
    );

  return (
    <div className="wizard">
      <PageHeader title="Registro de uso de Inteligencia Artificial" subtitle="Complete los pasos para registrar sus herramientas y firmar la declaración." />
      <Stepper steps={STEPS} current={step} />

      {saved?.status === 'firmada' && step < 3 && (
        <div className="alert alert-info" role="status">
          <Icon name="info" /> Ya cuenta con una declaración firmada (folio {saved.declaration?.folio}). Si confirma cambios, deberá firmar nuevamente.
        </div>
      )}
      {alert && (
        <div className="alert alert-error" role="alert">
          <Icon name="warn" /> {alert}
        </div>
      )}

      {step === 0 && (
        <form className="card" onSubmit={submitEmployee} noValidate>
          <h2 ref={heading} tabIndex={-1}>
            1. Datos del colaborador
          </h2>
          <div className="grid-2">
            <label className="field span-2">
              <span className="field-label">Nombre completo *</span>
              <input value={employee.fullName} maxLength={120} autoComplete="name" onChange={(e) => set('fullName', e.target.value)} aria-invalid={!!errors.fullName} placeholder="Nombre(s) y apellidos" />
              {fieldErr('fullName')}
            </label>
            <label className="field">
              <span className="field-label">Correo electrónico institucional</span>
              <input value={me?.user?.email ?? ''} readOnly aria-readonly="true" />
              <span className="field-help">Tomado de su sesión institucional; no es editable.</span>
            </label>
            <label className="field">
              <span className="field-label">Fecha de registro</span>
              <input value={saved ? fmtDate(saved.registeredAt) : `${fmtDate(new Date().toISOString())} (automática)`} readOnly aria-readonly="true" />
            </label>
            <label className="field">
              <span className="field-label">Área *</span>
              <select value={employee.area} onChange={(e) => set('area', e.target.value as EmployeeInput['area'])} aria-invalid={!!errors.area}>
                <option value="">Seleccione…</option>
                {AREAS.map((a) => (
                  <option key={a}>{a}</option>
                ))}
              </select>
              {fieldErr('area')}
            </label>
            <label className="field">
              <span className="field-label">Departamento *</span>
              <select value={employee.department} onChange={(e) => set('department', e.target.value as EmployeeInput['department'])} aria-invalid={!!errors.department}>
                <option value="">Seleccione…</option>
                {DEPARTMENTS.map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
              {fieldErr('department')}
            </label>
            <label className="field span-2">
              <span className="field-label">Puesto *</span>
              <input value={employee.position} maxLength={100} onChange={(e) => set('position', e.target.value)} aria-invalid={!!errors.position} placeholder="Ej. Analista de compras" />
              {fieldErr('position')}
            </label>
          </div>
          <div className="actions">
            <span />
            <button className="btn btn-primary" type="submit">
              Continuar <Icon name="next" />
            </button>
          </div>
        </form>
      )}

      {step === 1 && (
        <section className="card">
          <h2 ref={heading} tabIndex={-1}>
            2. Herramientas de IA que utiliza
          </h2>
          <p className="muted">Agregue cada herramienta que utilice en sus actividades laborales. Puede editarlas o eliminarlas antes de confirmar.</p>

          {tools.length === 0 && editing === null && (
            <div className="empty">
              <Icon name="robot" size={36} />
              <p>Aún no ha agregado herramientas.</p>
            </div>
          )}

          <ul className="tool-list" aria-label="Herramientas agregadas">
            {tools.map((t, i) =>
              editing === i ? (
                <li key={i}>
                  <ToolEditor
                    initial={t}
                    existingNames={tools.filter((_, j) => j !== i).map((x) => x.toolName.toLowerCase())}
                    onSave={(nt) => {
                      setTools((ts) => ts.map((x, j) => (j === i ? nt : x)));
                      setEditing(null);
                    }}
                    onCancel={() => setEditing(null)}
                  />
                </li>
              ) : (
                <li key={i} className="tool-item">
                  <div className="tool-main">
                    <div className="tool-title">
                      <strong>{t.toolName}</strong> <span className="muted">· {t.provider}</span>
                    </div>
                    <p>{t.usageDescription}</p>
                    <div className="tool-meta">
                      <span>{t.applicationArea}</span>
                      <span>{t.frequency}</span>
                      <InfoBadge type={t.infoType} />
                    </div>
                  </div>
                  <div className="tool-actions">
                    <button className="btn btn-ghost btn-sm" onClick={() => setEditing(i)} disabled={editing !== null} aria-label={`Editar ${t.toolName}`}>
                      <Icon name="edit" /> Editar
                    </button>
                    <ConfirmButton
                      className="btn btn-ghost btn-sm btn-danger"
                      disabled={editing !== null}
                      ariaLabel={`Eliminar ${t.toolName}`}
                      confirmLabel="Sí, eliminar"
                      onConfirm={() => setTools((ts) => ts.filter((_, j) => j !== i))}
                    >
                      <Icon name="trash" /> Eliminar
                    </ConfirmButton>
                  </div>
                </li>
              ),
            )}
          </ul>

          {editing === 'new' ? (
            <ToolEditor
              initial={emptyTool()}
              existingNames={tools.map((x) => x.toolName.toLowerCase())}
              onSave={(nt) => {
                setTools((ts) => [...ts, nt]);
                setEditing(null);
              }}
              onCancel={() => setEditing(null)}
            />
          ) : (
            editing === null &&
            tools.length < MAX_TOOLS_PER_EMPLOYEE && (
              <button className="btn btn-outline btn-block" onClick={() => setEditing('new')}>
                <Icon name="plus" /> Agregar herramienta
              </button>
            )
          )}

          <div className="actions">
            <button className="btn btn-secondary" onClick={() => go(0)} disabled={editing !== null}>
              <Icon name="back" /> Regresar
            </button>
            <button
              className="btn btn-primary"
              disabled={editing !== null}
              onClick={() => (tools.length === 0 ? setAlert('Registre al menos una herramienta de IA para continuar.') : go(2))}
            >
              Revisar registro <Icon name="next" />
            </button>
          </div>
        </section>
      )}

      {step === 2 && (
        <section className="card">
          <h2 ref={heading} tabIndex={-1}>
            3. Revise su información
          </h2>
          <p className="muted">Verifique que los datos sean correctos. Puede regresar para corregirlos.</p>
          <div className="review-block">
            <div className="review-head">
              <h3>Datos del colaborador</h3>
              <button className="btn btn-ghost btn-sm" onClick={() => go(0)}>
                <Icon name="edit" /> Corregir
              </button>
            </div>
            <dl className="dl">
              <dt>Nombre completo</dt>
              <dd>{employee.fullName}</dd>
              <dt>Correo institucional</dt>
              <dd>{me?.user?.email}</dd>
              <dt>Área</dt>
              <dd>{employee.area}</dd>
              <dt>Departamento</dt>
              <dd>{employee.department}</dd>
              <dt>Puesto</dt>
              <dd>{employee.position}</dd>
            </dl>
          </div>
          <div className="review-block">
            <div className="review-head">
              <h3>Herramientas registradas ({tools.length})</h3>
              <button className="btn btn-ghost btn-sm" onClick={() => go(1)}>
                <Icon name="edit" /> Corregir
              </button>
            </div>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Herramienta</th>
                    <th>Proveedor</th>
                    <th>Uso laboral</th>
                    <th>Área de aplicación</th>
                    <th>Frecuencia</th>
                    <th>Información</th>
                  </tr>
                </thead>
                <tbody>
                  {tools.map((t) => (
                    <tr key={t.toolName}>
                      <td data-label="Herramienta"><strong>{t.toolName}</strong></td>
                      <td data-label="Proveedor">{t.provider}</td>
                      <td data-label="Uso laboral">{t.usageDescription}</td>
                      <td data-label="Área de aplicación">{t.applicationArea}</td>
                      <td data-label="Frecuencia">{t.frequency}</td>
                      <td data-label="Información"><InfoBadge type={t.infoType} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <div className="actions">
            <button className="btn btn-secondary" onClick={() => go(1)}>
              <Icon name="back" /> Regresar
            </button>
            <button className="btn btn-primary" onClick={confirmRegistration} disabled={busy}>
              {busy ? 'Guardando…' : 'Confirmar registro'} <Icon name="check" />
            </button>
          </div>
        </section>
      )}

      {step === 3 && (
        <section className="card">
          <h2 ref={heading} tabIndex={-1}>
            4. Declaración de responsabilidad y firma
          </h2>
          <div className="alert alert-ok" role="status">
            <Icon name="check" /> Su registro fue guardado. Para concluir, lea y firme la declaración.
          </div>
          <div className="declaration">
            <h3>{DECLARATION_TITLE}</h3>
            {DECLARATION_PARAGRAPHS.map((p) => (
              <p key={p.slice(0, 20)}>{p}</p>
            ))}
            <button className="btn btn-secondary" onClick={() => setPreview(true)}>
              <Icon name="doc" /> Ver documento completo (PDF)
            </button>
          </div>

          <label className="checkbox">
            <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
            <span>He leído la declaración y acepto el compromiso de uso responsable de Inteligencia Artificial.</span>
          </label>

          <div className="field">
            <span className="field-label">Firma del colaborador</span>
            <SignatureBox ref={sig} disabled={!accepted} onChange={setSigEmpty} />
            <span className="field-help">Use el mouse, su dedo o el panel táctil. La fecha y hora de aceptación se registran automáticamente.</span>
          </div>

          <div className="actions">
            <button className="btn btn-secondary" onClick={() => go(2)} disabled={busy}>
              <Icon name="back" /> Regresar
            </button>
            <button className="btn btn-primary" onClick={signNow} disabled={busy || !accepted || sigEmpty}>
              <Icon name="pen" /> {busy ? 'Generando documento…' : 'Firmar declaración'}
            </button>
          </div>
        </section>
      )}

      {preview && <PdfViewer title="Declaración — vista previa" load={loadPreview} onClose={() => setPreview(false)} />}
    </div>
  );
}
