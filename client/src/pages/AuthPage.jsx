import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ActivityIcon, LockIcon, ShieldIcon, VouchVaultLogo } from '../components/Icons.jsx';
import { useAuth } from '../context/AuthContext.jsx';

export default function AuthPage({ mode = 'login' }) {
  const isRegister = mode === 'register';
  const { login, register } = useAuth();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setError('');
    setShowPassword(false);
  }, [mode]);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      if (isRegister) {
        await register(name, email, password);
      } else {
        await login(email, password);
      }
      navigate('/');
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-shell">
      <section className="auth-showcase">
        <div className="hero-pill">
          <VouchVaultLogo size={16} />
          <span>VouchVault · Server-Enforced Document Security</span>
        </div>

        <h1 className="hero-title">
          Every access <span className="text-accent">vouched for</span>.
          <br />
          Every action <span className="text-emerald">cryptographically sealed</span>.
        </h1>

        <p className="hero-subtitle">
          Upload confidential documents to private MongoDB GridFS storage, share with strict
          VIEW or DOWNLOAD boundaries, revoke access instantly, and verify an append-only
          HMAC-SHA256 audit ledger.
        </p>

        <div className="feature-grid">
          <div className="feature-tile">
            <span className="feature-icon feature-icon-blue">
              <LockIcon size={17} />
            </span>
            <div>
              <h3>Private by Default</h3>
              <p className="muted small-text">
                Zero public file URLs. Every byte streams through server-side capability checks.
              </p>
            </div>
          </div>

          <div className="feature-tile">
            <span className="feature-icon feature-icon-emerald">
              <ShieldIcon size={17} />
            </span>
            <div>
              <h3>Immediate Revocation</h3>
              <p className="muted small-text">
                Live permission lookups + no-store headers invalidate old links the instant you revoke.
              </p>
            </div>
          </div>

          <div className="feature-tile">
            <span className="feature-icon feature-icon-cyan">
              <ActivityIcon size={17} />
            </span>
            <div>
              <h3>Tamper-Evident Ledger</h3>
              <p className="muted small-text">
                Sequential HMAC-SHA256 hash chain detects edits, gaps, or deleted trailing rows.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="card auth-card">
        <p className="eyebrow">Server-Side Sessions &amp; Access Control</p>
        <h2>{isRegister ? 'Create your VouchVault account' : 'Sign in to VouchVault'}</h2>
        <p className="muted small-text">
          {isRegister
            ? 'Files you upload stay private by default until you explicitly vouch for a colleague.'
            : 'Every document view, download, share, and revocation is enforced on the server.'}
        </p>

        {error && <div className="alert alert-error">{error}</div>}

        <form onSubmit={handleSubmit} className="stack">
          {isRegister && (
            <div className="form-group">
              <label htmlFor="auth-name">Full name</label>
              <input
                id="auth-name"
                type="text"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Alice Sharma"
              />
            </div>
          )}

          <div className="form-group">
            <label htmlFor="auth-email">Email</label>
            <input
              id="auth-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="alice@company.com"
            />
          </div>

          <div className="form-group">
            <label htmlFor="auth-password">Password</label>
            <div className="password-input-wrap">
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={8}
                autoComplete={isRegister ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 8 characters"
              />
              <button
                type="button"
                className="password-toggle"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>

          <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
            {submitting ? 'Please wait...' : isRegister ? 'Create account' : 'Sign in'}
          </button>
        </form>

        <p className="auth-switch muted small-text">
          {isRegister ? (
            <>
              Already have an account? <Link to="/login">Log in</Link>
            </>
          ) : (
            <>
              Need an account? <Link to="/register">Sign up</Link>
            </>
          )}
        </p>
      </section>
    </div>
  );
}
