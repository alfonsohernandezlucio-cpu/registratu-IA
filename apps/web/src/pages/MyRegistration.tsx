import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { EmployeeDTO } from '@sumimsa/shared';
import { api, ApiError, downloadFile, fetchBlob } from '../api/client';
import { Icon } from '../components/Icon';
import { PdfViewer } from '../components/PdfViewer';
import { InfoBadge, PageHeader, StatusBadge, fmtDate } from '../components/ui';

export function MyRegistration() {
  const [params] = useSearchParams();
  const [employee, setEmployee] = useState<EmployeeDTO | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [viewer, setViewer] = useState(false);

  useEffect(() => {
    api
      .getRegistration()
      .then((r) => setEmployee(r.employee))
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Error inesperado.'));
  }, []);

  const loadSigned = useCallback(() => fetchBlob('/api/declaration/pdf'), []);

  if (error)
    return (
      <div className="alert alert-error" role="alert">
        <Icon name="warn" /> {error}
      </div>
    );
  if (employee === undefined)
    return (
      <div className="center pad">
        <div className="spinner" />
      </div>
    );

  if (!employee)
    return (
      <div className="card hero">
        <Icon name="robot" size={44} />
        <h1>Bienvenido(a)</h1>
        <p className="muted">
          SUMIMSA está integrando un inventario de las herramientas de Inteligencia Artificial utilizadas en la organización. Registre las que
          usted utiliza y firme la declaración de uso responsable.
        </p>
        <ol className="hero-steps">
          <li>Capture sus datos laborales.</li>
          <li>Agregue las herramientas de IA que utiliza.</li>
          <li>Revise y confirme.</li>
          <li>Lea y firme la declaración.</li>
        </ol>
        <Link to="/registro" className="btn btn-primary">
          Iniciar registro <Icon name="next" />
        </Link>
      </div>
    );

  const d = employee.declaration;
  return (
    <div>
      <PageHeader
        title="Mi registro"
        subtitle={`Registrado el ${fmtDate(employee.registeredAt)} · Última actualización ${fmtDate(employee.updatedAt, true)}`}
        actions={
          <Link to="/registro" className="btn btn-secondary">
            <Icon name="edit" /> Actualizar registro
          </Link>
        }
      />
      {params.get('firmado') && d && (
        <div className="alert alert-ok" role="status">
          <Icon name="check" /> Su declaración fue firmada correctamente. Folio <strong>{d.folio}</strong>.
        </div>
      )}

      <div className="grid-cards">
        <section className="card">
          <h2>Declaración de uso responsable</h2>
          <StatusBadge status={employee.status} />
          {d ? (
            <>
              <dl className="dl compact">
                <dt>Folio</dt>
                <dd className="mono">{d.folio}</dd>
                <dt>Fecha y hora de aceptación</dt>
                <dd>{fmtDate(d.acceptedAt, true)}</dd>
                <dt>Huella SHA-256</dt>
                <dd className="mono hash" title={d.sha256}>
                  {d.sha256}
                </dd>
              </dl>
              <div className="actions start">
                <button className="btn btn-primary" onClick={() => setViewer(true)}>
                  <Icon name="doc" /> Ver documento firmado
                </button>
                <button className="btn btn-secondary" onClick={() => void downloadFile('/api/declaration/pdf?download=1', `${d.folio}.pdf`)}>
                  <Icon name="download" /> Descargar PDF
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="muted">Su registro está guardado pero la declaración aún no ha sido firmada.</p>
              <Link to="/registro" className="btn btn-primary">
                <Icon name="pen" /> Revisar y firmar
              </Link>
            </>
          )}
        </section>

        <section className="card">
          <h2>Datos del colaborador</h2>
          <dl className="dl compact">
            <dt>Nombre</dt>
            <dd>{employee.fullName}</dd>
            <dt>Correo</dt>
            <dd>{employee.email}</dd>
            <dt>Área</dt>
            <dd>{employee.area}</dd>
            <dt>Departamento</dt>
            <dd>{employee.department}</dd>
            <dt>Puesto</dt>
            <dd>{employee.position}</dd>
          </dl>
        </section>
      </div>

      <section className="card">
        <h2>Herramientas registradas ({employee.tools.length})</h2>
        <ul className="tool-list">
          {employee.tools.map((t) => (
            <li key={t.id} className="tool-item">
              <div className="tool-main">
                <div className="tool-title">
                  <strong>{t.toolName}</strong> <span className="muted">· {t.provider}</span>
                </div>
                <p>{t.usageDescription}</p>
                <div className="tool-meta">
                  <span>{t.applicationArea}</span>
                  <span>{t.frequency}</span>
                  <InfoBadge type={t.infoType} />
                  <span className="muted">Registrada {fmtDate(t.registeredAt)}</span>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {viewer && d && <PdfViewer title={`Declaración firmada — ${d.folio}`} load={loadSigned} downloadName={`${d.folio}.pdf`} onClose={() => setViewer(false)} />}
    </div>
  );
}
