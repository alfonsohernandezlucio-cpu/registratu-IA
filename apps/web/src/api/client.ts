import type { EmployeeDTO, MeResponse, RegistrationInput, StatsDTO, AuditEntryDTO, AdminFilters } from '@sumimsa/shared';

/**
 * Cliente HTTP: mismo origen, cookies de sesión httpOnly y token CSRF en encabezado.
 * El token CSRF se mantiene solo en memoria (no en localStorage).
 */
let csrfToken: string | null = null;
export const setCsrf = (t: string | null) => {
  csrfToken = t;
};

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public fields?: Record<string, string>,
  ) {
    super(message);
  }
}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (method !== 'GET' && csrfToken) headers['X-CSRF-Token'] = csrfToken;
  let res: Response;
  try {
    res = await fetch(url, { method, headers, credentials: 'same-origin', body: body !== undefined ? JSON.stringify(body) : undefined });
  } catch {
    throw new ApiError(0, 'No fue posible conectar con el servidor. Verifique su conexión.');
  }
  const data = res.headers.get('content-type')?.includes('application/json') ? await res.json() : null;
  if (!res.ok) throw new ApiError(res.status, data?.error ?? 'Ocurrió un error inesperado.', data?.fields);
  return data as T;
}

export async function fetchBlob(url: string): Promise<Blob> {
  const res = await fetch(url, { credentials: 'same-origin' });
  if (!res.ok) {
    const data = res.headers.get('content-type')?.includes('application/json') ? await res.json() : null;
    throw new ApiError(res.status, data?.error ?? 'No fue posible obtener el documento.');
  }
  return res.blob();
}

/** Descarga un archivo obtenido con fetch (funciona igual con servidor real y en la demostración estática). */
export async function downloadFile(url: string, filename: string): Promise<void> {
  const blob = await fetchBlob(url);
  const href = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = href;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 2000);
}

const qs = (f: AdminFilters) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v) p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
};

export const api = {
  me: () => request<MeResponse>('GET', '/api/auth/me'),
  demoLogin: (email: string) => request<MeResponse>('POST', '/api/auth/demo-login', { email }),
  logout: () => request<{ ok: boolean; redirect: string | null }>('POST', '/api/auth/logout', {}),
  getRegistration: () => request<{ employee: EmployeeDTO | null }>('GET', '/api/registration'),
  saveRegistration: (input: RegistrationInput) =>
    request<{ employee: EmployeeDTO; supersededFolio: string | null }>('PUT', '/api/registration', input),
  sign: (signaturePng: string) =>
    request<{ folio: string; pdfSha256: string; acceptedAt: string; employee: EmployeeDTO }>('POST', '/api/declaration/sign', {
      accepted: true,
      signaturePng,
    }),
  admin: {
    filters: () => request<{ areas: string[]; departments: string[]; tools: string[] }>('GET', '/api/admin/filters'),
    stats: (f: AdminFilters) => request<StatsDTO>('GET', `/api/admin/stats${qs(f)}`),
    employees: (f: AdminFilters) => request<{ employees: EmployeeDTO[] }>('GET', `/api/admin/employees${qs(f)}`),
    audit: () => request<{ entries: AuditEntryDTO[] }>('GET', '/api/admin/audit?limit=300'),
    verify: (id: number) => request<{ folio: string; intact: boolean; expected: string; actual: string }>('GET', `/api/admin/declarations/${id}/verify`),
    exportUrl: (f: AdminFilters) => `/api/admin/export.csv${qs(f)}`,
  },
};
