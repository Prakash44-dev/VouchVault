import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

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
          <span className="brand-mark">TV</span>
          <span>TrustVault</span>
        </Link>

        {user ? (
          <>
            <nav className="nav-links">
              <NavLink to="/" end className={({ isActive }) => (isActive ? 'nav-link active' : 'nav-link')}>
                My Documents
              </NavLink>
              <NavLink to="/shared" className={({ isActive }) => (isActive ? 'nav-link active' : 'nav-link')}>
                Shared With Me
              </NavLink>
              <NavLink to="/audit" className={({ isActive }) => (isActive ? 'nav-link active' : 'nav-link')}>
                Audit Trail
              </NavLink>
            </nav>

            <div className="nav-user">
              <div className="user-pill">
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
            <NavLink to="/login" className={({ isActive }) => (isActive ? 'nav-link active' : 'nav-link')}>
              Log in
            </NavLink>
            <NavLink to="/register" className={({ isActive }) => (isActive ? 'nav-link active' : 'nav-link')}>
              Sign up
            </NavLink>
          </div>
        )}
      </div>
    </header>
  );
}
