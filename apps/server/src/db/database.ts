import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

/**
 * Capa de persistencia (prototipo): SQLite embebido vía node:sqlite.
 * - Todas las consultas usan sentencias preparadas con parámetros (prevención de SQL Injection).
 * - El esquema es portable a PostgreSQL / Azure SQL; ver docs/ARQUITECTURA.md.
 */
export type DB = DatabaseSync;

const SCHEMA = `
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  email         TEXT NOT NULL UNIQUE,
  display_name  TEXT,
  external_id   TEXT,              -- oid de Entra ID (producción)
  role          TEXT NOT NULL DEFAULT 'employee' CHECK (role IN ('employee','admin')),
  created_at    TEXT NOT NULL,
  last_login_at TEXT
);

CREATE TABLE IF NOT EXISTS sessions (
  id_hash     TEXT PRIMARY KEY,    -- SHA-256 del identificador; el valor en claro solo vive en la cookie
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  csrf_token  TEXT NOT NULL,
  created_at  TEXT NOT NULL,
  expires_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS auth_requests (   -- estado OIDC (state, nonce, PKCE) de un solo uso
  state        TEXT PRIMARY KEY,
  nonce        TEXT NOT NULL,
  verifier     TEXT NOT NULL,
  expires_at   TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS employees (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id       INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  full_name     TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE,
  area          TEXT NOT NULL,
  department    TEXT NOT NULL,
  position      TEXT NOT NULL,
  registered_at TEXT NOT NULL,
  updated_at    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_employees_dept ON employees(department);
CREATE INDEX IF NOT EXISTS idx_employees_area ON employees(area);

CREATE TABLE IF NOT EXISTS ai_tools (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id       INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  tool_name         TEXT NOT NULL,
  provider          TEXT NOT NULL,
  usage_description TEXT NOT NULL,
  application_area  TEXT NOT NULL,
  frequency         TEXT NOT NULL,
  info_type         TEXT NOT NULL,
  registered_at     TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tools_employee ON ai_tools(employee_id);
CREATE INDEX IF NOT EXISTS idx_tools_name ON ai_tools(tool_name);

CREATE TABLE IF NOT EXISTS declarations (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  folio           TEXT NOT NULL UNIQUE,
  employee_id     INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  version         TEXT NOT NULL,
  status          TEXT NOT NULL CHECK (status IN ('vigente','sustituida')),
  accepted_at     TEXT NOT NULL,
  content_sha256  TEXT NOT NULL,     -- hash del contenido declarado (datos + herramientas + texto)
  pdf_sha256      TEXT NOT NULL,     -- hash del PDF firmado almacenado
  pdf             BLOB NOT NULL,
  evidence        TEXT NOT NULL,     -- JSON: método de autenticación, hash de IP, user-agent truncado
  superseded_at   TEXT
);
CREATE INDEX IF NOT EXISTS idx_decl_employee ON declarations(employee_id, status);

CREATE TABLE IF NOT EXISTS audit_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  at         TEXT NOT NULL,
  actor_id   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  actor      TEXT NOT NULL,
  action     TEXT NOT NULL,
  target     TEXT,
  details    TEXT
);
CREATE INDEX IF NOT EXISTS idx_audit_at ON audit_log(at);

-- La bitácora es de solo inserción: se bloquean UPDATE y DELETE a nivel de base de datos.
CREATE TRIGGER IF NOT EXISTS audit_no_update BEFORE UPDATE ON audit_log
BEGIN SELECT RAISE(ABORT, 'audit_log es de solo inserción'); END;
CREATE TRIGGER IF NOT EXISTS audit_no_delete BEFORE DELETE ON audit_log
BEGIN SELECT RAISE(ABORT, 'audit_log es de solo inserción'); END;
`;

export function openDatabase(path: string): DB {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(SCHEMA);
  return db;
}

/** Ejecuta una función dentro de una transacción. */
export function tx<T>(db: DB, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export const nowIso = () => new Date().toISOString();
