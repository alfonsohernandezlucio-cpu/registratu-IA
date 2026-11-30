import type { DeclarationStatus, Frequency, InfoType, Role } from './catalog';

/** Contratos de la API (DTO) compartidos. */

export interface SessionUser {
  email: string;
  displayName: string | null;
  role: Role;
  authMode: 'demo' | 'entra';
}

export interface MeResponse {
  user: SessionUser | null;
  csrfToken: string | null;
  authMode: 'demo' | 'entra';
  allowedDomain: string;
}

export interface ToolDTO {
  id: number;
  toolName: string;
  provider: string;
  usageDescription: string;
  applicationArea: string;
  frequency: Frequency;
  infoType: InfoType;
  registeredAt: string;
}

export interface DeclarationDTO {
  id: number;
  folio: string;
  version: string;
  acceptedAt: string;
  sha256: string;
}

export interface EmployeeDTO {
  id: number;
  fullName: string;
  email: string;
  area: string;
  department: string;
  position: string;
  registeredAt: string;
  updatedAt: string;
  tools: ToolDTO[];
  declaration: DeclarationDTO | null;
  status: DeclarationStatus;
}

export interface StatsDTO {
  totalEmployees: number;
  totalTools: number;
  signedDeclarations: number;
  pendingSignatures: number;
  sensitiveTools: number;
  topTools: { label: string; count: number }[];
  toolsByDepartment: { label: string; count: number }[];
  employeesByArea: { label: string; count: number }[];
  infoTypes: { label: string; count: number }[];
}

export interface AuditEntryDTO {
  id: number;
  at: string;
  actor: string;
  action: string;
  target: string | null;
  details: string | null;
}
