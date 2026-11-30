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
import { SUMIMSA_LOGO_DATA_URL } from '@sumimsa/shared/brand';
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
          <img className="brand-logo" src={SUMIMSA_LOGO_DATA_URL} alt="SUMIMSA — Un Solo Proveedor" width="152" height="36" />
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
            ? 'Sitio de demostración con datos ficticios: no se guarda ninguna información y al recargar la página todo vuelve al inicio.'
            : 'Entorno de demostración: acceso sin verificación de identidad y datos ficticios. En producción se utiliza Microsoft Entra ID.'}
          {STATIC_DEMO && (
            <span className="demo-reset">
              <ConfirmButton
                className="btn btn-ghost btn-sm"
                confirmLabel="Sí, reiniciar"
                onConfirm={() => window.location.reload()}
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
      <footer className="footer">SUMIMSA · Un Solo Proveedor · Gobierno del uso de Inteligencia Artificial · Uso interno</footer>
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
