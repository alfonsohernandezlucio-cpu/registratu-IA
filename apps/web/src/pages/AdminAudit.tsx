import { useEffect, useState } from 'react';
import type { AuditEntryDTO } from '@sumimsa/shared';
import { api, ApiError } from '../api/client';
import { Icon } from '../components/Icon';
import { PageHeader, fmtDate } from '../components/ui';

const LABELS: Record<string, string> = {
  'auth.login': 'Inicio de sesión',
  'auth.logout': 'Cierre de sesión',
  'registro.guardar': 'Registro guardado',
  'declaracion.firmar': 'Declaración firmada',
  'declaracion.descargar': 'Declaración descargada',
  'admin.consultar_colaboradores': 'Consulta de colaboradores',
  'admin.ver_colaborador': 'Consulta de colaborador',
  'admin.ver_declaracion': 'Visualización de declaración',
  'admin.descargar_declaracion': 'Descarga de declaración',
  'admin.verificar_pdf': 'Verificación de PDF',
  'admin.exportar_csv': 'Exportación CSV',
  'sistema.seed': 'Carga de datos ficticios',
};

export function AdminAudit() {
  const [entries, setEntries] = useState<AuditEntryDTO[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api.admin
      .audit()
      .then((r) => setEntries(r.entries))
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Error inesperado.'));
  }, []);

  return (
    <div>
      <PageHeader title="Bitácora de auditoría" subtitle="Registro inalterable (solo inserción) de accesos y acciones administrativas. Últimos 300 eventos." />
      {error && (
        <div className="alert alert-error" role="alert">
          <Icon name="warn" /> {error}
        </div>
      )}
      <section className="card">
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Fecha y hora</th>
                <th>Usuario</th>
                <th>Acción</th>
                <th>Objeto</th>
                <th>Detalle</th>
              </tr>
            </thead>
            <tbody>
              {entries?.map((a) => (
                <tr key={a.id}>
                  <td data-label="Fecha">{fmtDate(a.at, true)}</td>
                  <td data-label="Usuario">{a.actor}</td>
                  <td data-label="Acción">{LABELS[a.action] ?? a.action}</td>
                  <td data-label="Objeto" className="mono small">{a.target ?? '—'}</td>
                  <td data-label="Detalle" className="mono small">{a.details ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
