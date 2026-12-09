import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { ActivityIcon, FileIcon, UsersIcon, VouchVaultLogo } from './Icons.jsx';

export default function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  async function handleLogout() {
    await logout();
    navigate('/login');
  }

  return (
    <header className="navbar">
      <div className="navbar-inner">
        <Link to="/" className="brand">
          <span className="brand-mark">
            <VouchVaultLogo size={20} />
          </span>
          <span className="brand-copy">
            <span className="brand-name">VouchVault</span>
            <span className="brand-tagline">Zero-Trust Vault</span>
          </span>
        </Link>

        {user ? (
          <>
            <nav className="nav-links" aria-label="Primary navigation">
              <NavLink
                to="/"
                end
                className={({ isActive }) => (isActive ? 'nav-link active' : 'nav-link')}
              >
                <FileIcon size={15} />
                <span>My Documents</span>
              </NavLink>
              <NavLink
                to="/shared"
                className={({ isActive }) => (isActive ? 'nav-link active' : 'nav-link')}
              >
                <UsersIcon size={15} />
                <span>Shared With Me</span>
              </NavLink>
              <NavLink
                to="/audit"
                className={({ isActive }) => (isActive ? 'nav-link active' : 'nav-link')}
              >
                <ActivityIcon size={15} />
                <span>Audit Trail</span>
              </NavLink>
            </nav>

            <div className="nav-user">
              <div className="user-pill">
                <span className="user-avatar">{user.name.slice(0, 1).toUpperCase()}</span>
                <span className="user-name">{user.name}</span>
                <span className={`role-tag role-${user.role.toLowerCase()}`}>{user.role}</span>
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={handleLogout}>
                Log out
              </button>
            </div>
          </>
        ) : (
          <div className="nav-links">
            <NavLink
              to="/login"
              className={({ isActive }) => (isActive ? 'nav-link active' : 'nav-link')}
            >
              Log in
            </NavLink>
            <NavLink
              to="/register"
              className={({ isActive }) => (isActive ? 'nav-link active' : 'nav-link')}
            >
              Sign up
            </NavLink>
          </div>
        )}
      </div>
    </header>
  );
}
