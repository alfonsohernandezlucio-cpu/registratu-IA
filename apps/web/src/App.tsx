import { Navigate, NavLink, Route, Routes } from 'react-router-dom';
import { useState } from 'react';
import { useAuth } from './auth';
import { LoginPage } from './pages/LoginPage';
import { RegistrationWizard } from './pages/RegistrationWizard';
import { MyRegistration } from './pages/MyRegistration';
import { AdminDashboard } from './pages/AdminDashboard';
import { AdminAudit } from './pages/AdminAudit';
import { Icon } from './components/Icon';
import { STATIC_DEMO } from './env';
import { ConfirmButton } from './components/ConfirmButton';

function Shell({ children }: { children: React.ReactNode }) {
  const { me, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const user = me?.user;
  const initials = (user?.displayName ?? user?.email ?? '?')
    .split(/[\s.@]+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-brand">
          <span className="waffle" aria-hidden="true">
            <Icon name="grid" />
          </span>
          <span className="brand-name">SUMIMSA</span>
          <span className="brand-sep" aria-hidden="true" />
          <span className="brand-app">Registro y Gobierno del Uso de IA</span>
        </div>
        {user && (
          <div className="topbar-user">
            <button className="avatar" aria-label="Menú de usuario" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
              {initials}
            </button>
            {open && (
              <div className="user-menu" role="menu">
                <div className="user-menu-email">{user.email}</div>
                <div className="user-menu-role">{user.role === 'admin' ? 'Administrador' : 'Colaborador'}</div>
                <button role="menuitem" className="btn btn-ghost" onClick={() => void logout()}>
                  <Icon name="logout" /> Cerrar sesión
                </button>
              </div>
            )}
          </div>
        )}
      </header>
      {me?.authMode === 'demo' && (
        <div className="demo-banner" role="note">
          <Icon name="info" />{' '}
          {STATIC_DEMO
            ? 'Demostración en línea con datos ficticios: todo se ejecuta y guarda solo en su navegador. En producción se utiliza Microsoft Entra ID y un servidor seguro.'
            : 'Entorno de demostración: acceso sin verificación de identidad y datos ficticios. En producción se utiliza Microsoft Entra ID.'}
          {STATIC_DEMO && (
            <span className="demo-reset">
              <ConfirmButton
                className="btn btn-ghost btn-sm"
                confirmLabel="Sí, borrar mis cambios"
                onConfirm={async () => {
                  await (await import('./api/demoBackend')).resetDemo();
                  window.location.reload();
                }}
              >
                Reiniciar demo
              </ConfirmButton>
            </span>
          )}
        </div>
      )}
      {user && (
        <nav className="subnav" aria-label="Navegación principal">
          <NavLink to="/mi-registro">
            <Icon name="person" /> Mi registro
          </NavLink>
          <NavLink to="/registro">
            <Icon name="edit" /> Registrar herramientas
          </NavLink>
          {user.role === 'admin' && (
            <>
              <NavLink to="/admin" end>
                <Icon name="chart" /> Panel administrativo
              </NavLink>
              <NavLink to="/admin/auditoria">
                <Icon name="shield" /> Auditoría
              </NavLink>
            </>
          )}
        </nav>
      )}
      <main className="content">{children}</main>
      <footer className="footer">SUMIMSA · Uso interno · Gobierno del uso de Inteligencia Artificial</footer>
    </div>
  );
}

export function App() {
  const { me, loading } = useAuth();
  if (loading) {
    return (
      <div className="splash" aria-busy="true">
        <div className="spinner" />
      </div>
    );
  }
  const user = me?.user;
  return (
    <Shell>
      <Routes>
        {!user ? (
          <>
            <Route path="/acceso" element={<LoginPage />} />
            <Route path="*" element={<Navigate to="/acceso" replace />} />
          </>
        ) : (
          <>
            <Route path="/mi-registro" element={<MyRegistration />} />
            <Route path="/registro" element={<RegistrationWizard />} />
            {user.role === 'admin' && <Route path="/admin" element={<AdminDashboard />} />}
            {user.role === 'admin' && <Route path="/admin/auditoria" element={<AdminAudit />} />}
            <Route path="*" element={<Navigate to="/mi-registro" replace />} />
          </>
        )}
      </Routes>
    </Shell>
  );
}
