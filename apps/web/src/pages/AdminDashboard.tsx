import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { Bar } from 'react-chartjs-2';
import { BarElement, CategoryScale, Chart as ChartJS, LinearScale, Tooltip, type ChartOptions } from 'chart.js';
import { DECLARATION_STATUSES, type AdminFilters, type EmployeeDTO, type StatsDTO } from '@sumimsa/shared';
import { api, ApiError, downloadFile, fetchBlob } from '../api/client';
import { Icon } from '../components/Icon';
import { PdfViewer } from '../components/PdfViewer';
import { InfoBadge, PageHeader, StatusBadge, fmtDate } from '../components/ui';

ChartJS.register(BarElement, CategoryScale, LinearScale, Tooltip);

// Colores de la marca SUMIMSA (azul de acción derivado del azul cielo del logotipo, y azul marino).
const BAR = '#0a6fae';
const BAR_HOVER = '#011971';
const TEXT_MUTED = '#5c6370';
const GRID = '#eceef2';

/** Barra horizontal de una sola serie: un solo tono, sin leyenda; el título nombra la serie. */
function HBar({ data, unit }: { data: { label: string; count: number }[]; unit: string }) {
  const options: ChartOptions<'bar'> = useMemo(
    () => ({
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 250 },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: '#1b1f24',
          padding: 10,
          displayColors: false,
          callbacks: { label: (ctx) => `${ctx.parsed.x} ${unit}` },
        },
      },
      scales: {
        x: { beginAtZero: true, ticks: { precision: 0, color: TEXT_MUTED }, grid: { color: GRID }, border: { display: false } },
        y: { ticks: { color: '#1f2328', font: { size: 12 } }, grid: { display: false }, border: { color: '#d0d4db' } },
      },
    }),
    [unit],
  );
  if (data.length === 0) return <p className="muted center pad">Sin datos para los filtros seleccionados.</p>;
  return (
    <div style={{ height: Math.max(140, data.length * 30 + 40) }}>
      <Bar
        options={options}
        data={{
          labels: data.map((d) => d.label),
          datasets: [{ data: data.map((d) => d.count), backgroundColor: BAR, hoverBackgroundColor: BAR_HOVER, borderRadius: 4, borderSkipped: 'start', barThickness: 16 }],
        }}
      />
    </div>
  );
}

function Kpi({ label, value, icon, tone, hint }: { label: string; value: number | string; icon: string; tone?: string; hint?: string }) {
  return (
    <div className={`kpi ${tone ?? ''}`}>
      <div className="kpi-icon">
        <Icon name={icon} size={22} />
      </div>
      <div>
        <div className="kpi-value">{value}</div>
        <div className="kpi-label">{label}</div>
        {hint && <div className="kpi-hint">{hint}</div>}
      </div>
    </div>
  );
}

export function AdminDashboard() {
  const [filters, setFilters] = useState<AdminFilters>({});
  const [nameInput, setNameInput] = useState('');
  const [options, setOptions] = useState<{ areas: string[]; departments: string[]; tools: string[] }>({ areas: [], departments: [], tools: [] });
  const [stats, setStats] = useState<StatsDTO | null>(null);
  const [employees, setEmployees] = useState<EmployeeDTO[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [viewer, setViewer] = useState<{ id: number; folio: string } | null>(null);
  const [verify, setVerify] = useState<Record<number, boolean>>({});

  useEffect(() => {
    api.admin.filters().then(setOptions).catch(() => undefined);
  }, []);

  // Búsqueda por nombre con debounce
  useEffect(() => {
    const t = setTimeout(() => setFilters((f) => ({ ...f, name: nameInput.trim() || undefined })), 300);
    return () => clearTimeout(t);
  }, [nameInput]);

  useEffect(() => {
    let cancel = false;
    Promise.all([api.admin.stats(filters), api.admin.employees(filters)])
      .then(([s, e]) => {
        if (cancel) return;
        setStats(s);
        setEmployees(e.employees);
        setError(null);
      })
      .catch((err) => !cancel && setError(err instanceof ApiError ? err.message : 'Error inesperado.'));
    return () => {
      cancel = true;
    };
  }, [filters]);

  const setF = (k: keyof AdminFilters, v: string) => setFilters((f) => ({ ...f, [k]: v || undefined }));
  const active = Object.values(filters).some(Boolean);
  const loadPdf = useCallback(() => fetchBlob(`/api/admin/declarations/${viewer?.id}/pdf`), [viewer?.id]);

  const doVerify = async (id: number) => {
    try {
      const r = await api.admin.verify(id);
      setVerify((v) => ({ ...v, [id]: r.intact }));
    } catch {
      setVerify((v) => ({ ...v, [id]: false }));
    }
  };

  const pct = stats && stats.totalEmployees ? Math.round((stats.signedDeclarations / stats.totalEmployees) * 100) : 0;

  return (
    <div>
      <PageHeader
        title="Panel administrativo"
        subtitle="Inventario y gobierno del uso de Inteligencia Artificial en SUMIMSA"
        actions={
          <button className="btn btn-secondary" onClick={() => void downloadFile(api.admin.exportUrl(filters), 'inventario-uso-ia.csv')}>
            <Icon name="download" /> Exportar CSV
          </button>
        }
      />

      <section className="filters card" aria-label="Filtros">
        <label className="field">
          <span className="field-label">Colaborador</span>
          <div className="input-icon">
            <Icon name="search" />
            <input value={nameInput} onChange={(e) => setNameInput(e.target.value)} placeholder="Buscar por nombre" maxLength={120} />
          </div>
        </label>
        <label className="field">
          <span className="field-label">Departamento</span>
          <select value={filters.department ?? ''} onChange={(e) => setF('department', e.target.value)}>
            <option value="">Todos</option>
            {options.departments.map((d) => (
              <option key={d}>{d}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Área</span>
          <select value={filters.area ?? ''} onChange={(e) => setF('area', e.target.value)}>
            <option value="">Todas</option>
            {options.areas.map((d) => (
              <option key={d}>{d}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Herramienta de IA</span>
          <select value={filters.tool ?? ''} onChange={(e) => setF('tool', e.target.value)}>
            <option value="">Todas</option>
            {options.tools.map((d) => (
              <option key={d}>{d}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Estado de declaración</span>
          <select value={filters.status ?? ''} onChange={(e) => setF('status', e.target.value)}>
            <option value="">Todos</option>
            {DECLARATION_STATUSES.map((d) => (
              <option key={d} value={d}>
                {d === 'firmada' ? 'Firmada' : 'Pendiente de firma'}
              </option>
            ))}
          </select>
        </label>
        {active && (
          <button
            className="btn btn-ghost filters-clear"
            onClick={() => {
              setNameInput('');
              setFilters({});
            }}
          >
            <Icon name="close" /> Limpiar filtros
          </button>
        )}
      </section>

      {error && (
        <div className="alert alert-error" role="alert">
          <Icon name="warn" /> {error}
        </div>
      )}

      {stats && (
        <>
          <section className="kpis" aria-label="Indicadores">
            <Kpi label="Colaboradores registrados" value={stats.totalEmployees} icon="users" />
            <Kpi label="Herramientas de IA registradas" value={stats.totalTools} icon="robot" />
            <Kpi label="Declaraciones firmadas" value={stats.signedDeclarations} icon="check" tone="ok" hint={`${pct}% de los registrados`} />
            <Kpi label="Pendientes de firmar" value={stats.pendingSignatures} icon="clock" tone={stats.pendingSignatures ? 'warn' : ''} />
            <Kpi label="Usos con información sensible" value={stats.sensitiveTools} icon="shield" tone={stats.sensitiveTools ? 'risk' : ''} hint="Confidencial o datos personales" />
          </section>

          <section className="charts">
            <div className="card chart-card">
              <h2>Herramientas de IA más utilizadas</h2>
              <p className="chart-sub">Número de colaboradores que declaran cada herramienta</p>
              <HBar data={stats.topTools} unit="colaboradores" />
            </div>
            <div className="card chart-card">
              <h2>Herramientas por departamento</h2>
              <p className="chart-sub">Total de herramientas registradas en cada departamento</p>
              <HBar data={stats.toolsByDepartment} unit="herramientas" />
            </div>
            <div className="card chart-card">
              <h2>Colaboradores por área</h2>
              <p className="chart-sub">Colaboradores registrados en cada área</p>
              <HBar data={stats.employeesByArea} unit="colaboradores" />
            </div>
            <div className="card chart-card">
              <h2>Tipo de información utilizada</h2>
              <p className="chart-sub">Herramientas según la información que se ingresa</p>
              <HBar data={stats.infoTypes} unit="herramientas" />
            </div>
          </section>
        </>
      )}

      <section className="card">
        <h2>Colaboradores ({employees.length})</h2>
        <div className="table-wrap">
          <table className="table table-admin">
            <thead>
              <tr>
                <th>Colaborador</th>
                <th>Área / Departamento</th>
                <th>Puesto</th>
                <th>Herramientas</th>
                <th>Estado</th>
                <th>Registro</th>
                <th aria-label="Acciones" />
              </tr>
            </thead>
            <tbody>
              {employees.length === 0 && (
                <tr>
                  <td colSpan={7} className="center muted">
                    No hay colaboradores que coincidan con los filtros.
                  </td>
                </tr>
              )}
              {employees.map((e) => (
                <Fragment key={e.id}>
                  <tr>
                    <td data-label="Colaborador">
                      <strong>{e.fullName}</strong>
                      <div className="muted small">{e.email}</div>
                    </td>
                    <td data-label="Área / Depto.">
                      {e.area}
                      <div className="muted small">{e.department}</div>
                    </td>
                    <td data-label="Puesto">{e.position}</td>
                    <td data-label="Herramientas">
                      <div className="tags">
                        {e.tools.map((t) => (
                          <span key={t.id} className="tag">
                            {t.toolName}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td data-label="Estado">
                      <StatusBadge status={e.status} />
                    </td>
                    <td data-label="Registro">{fmtDate(e.registeredAt)}</td>
                    <td className="row-actions">
                      <button className="btn btn-ghost btn-sm" aria-expanded={expanded === e.id} onClick={() => setExpanded(expanded === e.id ? null : e.id)}>
                        {expanded === e.id ? 'Ocultar' : 'Detalle'}
                      </button>
                      {e.declaration && (
                        <button className="btn btn-ghost btn-sm" onClick={() => setViewer({ id: e.declaration!.id, folio: e.declaration!.folio })}>
                          <Icon name="doc" /> PDF
                        </button>
                      )}
                    </td>
                  </tr>
                  {expanded === e.id && (
                    <tr className="detail-row">
                      <td colSpan={7}>
                        {e.declaration && (
                          <div className="detail-decl">
                            <span>
                              Folio <strong className="mono">{e.declaration.folio}</strong> · Aceptada {fmtDate(e.declaration.acceptedAt, true)}
                            </span>
                            <button className="btn btn-ghost btn-sm" onClick={() => void doVerify(e.declaration!.id)}>
                              <Icon name="shield" /> Verificar integridad
                            </button>
                            {verify[e.declaration.id] !== undefined &&
                              (verify[e.declaration.id] ? (
                                <span className="badge badge-ok">Íntegro: el hash coincide</span>
                              ) : (
                                <span className="badge badge-risk">¡Alterado o no verificable!</span>
                              ))}
                          </div>
                        )}
                        <ul className="detail-tools">
                          {e.tools.map((t) => (
                            <li key={t.id}>
                              <strong>{t.toolName}</strong> <span className="muted">({t.provider})</span> — {t.usageDescription}
                              <div className="tool-meta">
                                <span>{t.applicationArea}</span>
                                <span>{t.frequency}</span>
                                <InfoBadge type={t.infoType} />
                              </div>
                            </li>
                          ))}
                        </ul>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {viewer && <PdfViewer title={`Declaración — ${viewer.folio}`} load={loadPdf} downloadName={`${viewer.folio}.pdf`} onClose={() => setViewer(null)} />}
    </div>
  );
}
