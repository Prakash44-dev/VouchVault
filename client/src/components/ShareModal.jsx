import { useEffect, useState } from 'react';
import { ShieldIcon, UsersIcon } from './Icons.jsx';
import { authApi, documentsApi } from '../services/api.js';

export default function ShareModal({ documentItem, onClose, onUpdated }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [selectedEmail, setSelectedEmail] = useState('');
  const [permission, setPermission] = useState('VIEW');
  const [history, setHistory] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  async function loadPermissions() {
    setLoadingHistory(true);
    try {
      const data = await documentsApi.getPermissions(documentItem.id);
      setHistory(data.permissions);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingHistory(false);
    }
  }

  useEffect(() => {
    loadPermissions();
  }, [documentItem.id]);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      return undefined;
    }

    const timer = setTimeout(async () => {
      try {
        const data = await authApi.searchUsers(trimmed);
        setResults(data.users);
      } catch {
        setResults([]);
      }
    }, 220);

    return () => clearTimeout(timer);
  }, [query]);

  async function handleShare(e) {
    e.preventDefault();
    setError('');
    setSuccess('');

    const targetEmail = (selectedEmail || query).trim();
    if (!targetEmail) {
      setError('Enter or select a colleague email address.');
      return;
    }

    setSubmitting(true);
    try {
      await documentsApi.share(documentItem.id, { email: targetEmail, permission });
      setSuccess(`Granted ${permission} access to ${targetEmail}`);
      setQuery('');
      setSelectedEmail('');
      setResults([]);
      await loadPermissions();
      onUpdated?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRevoke(targetUserId, targetEmail) {
    setError('');
    setSuccess('');
    try {
      await documentsApi.revoke(documentItem.id, targetUserId);
      setSuccess(`Revoked access for ${targetEmail} immediately.`);
      await loadPermissions();
      onUpdated?.();
    } catch (err) {
      setError(err.message);
    }
  }

  const activeShares = history.filter((p) => p.status === 'ACTIVE');
  const revokedShares = history.filter((p) => p.status === 'REVOKED');

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-card">
        <div className="modal-header">
          <div>
            <p className="eyebrow">Owner-Enforced Sharing</p>
            <h2>Share &amp; Access Control</h2>
            <p className="muted small-text">{documentItem.title}</p>
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
            Close
          </button>
        </div>

        {error && <div className="alert alert-error">{error}</div>}
        {success && <div className="alert alert-success">{success}</div>}

        <form onSubmit={handleShare} className="stack">
          <div className="form-group">
            <label htmlFor="share-search">Colleague email or name</label>
            <input
              id="share-search"
              type="text"
              placeholder="Search colleague by name or email..."
              value={selectedEmail || query}
              onChange={(e) => {
                setSelectedEmail('');
                setQuery(e.target.value);
              }}
            />
            {results.length > 0 && !selectedEmail && (
              <div className="search-dropdown">
                {results.map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    className="search-option"
                    onClick={() => {
                      setSelectedEmail(u.email);
                      setResults([]);
                    }}
                  >
                    <strong>{u.name}</strong>
                    <span className="muted">{u.email}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="row-between">
            <div className="form-group inline-group">
              <label htmlFor="share-level">Permission level</label>
              <select
                id="share-level"
                value={permission}
                onChange={(e) => setPermission(e.target.value)}
              >
                <option value="VIEW">VIEW only (cannot download)</option>
                <option value="DOWNLOAD">DOWNLOAD (view + download)</option>
              </select>
            </div>

            <button type="submit" className="btn btn-primary" disabled={submitting}>
              <UsersIcon size={15} />
              <span>{submitting ? 'Granting...' : 'Grant Access'}</span>
            </button>
          </div>
        </form>

        <div className="divider" />

        <div className="section-head">
          <h3>Active Vouches ({activeShares.length})</h3>
          <span className="status-chip status-chip-compact">
            <ShieldIcon size={12} />
            <span>Revokes Instantly</span>
          </span>
        </div>

        {loadingHistory ? (
          <p className="muted small-text">Loading permissions...</p>
        ) : activeShares.length === 0 ? (
          <p className="muted small-text">Private — no one else currently has access.</p>
        ) : (
          <ul className="perm-list">
            {activeShares.map((item) => (
              <li key={item.id} className="perm-item">
                <div>
                  <strong>{item.name}</strong> <span className="muted small-text">({item.email})</span>
                </div>
                <div className="perm-actions">
                  <span className={`badge badge-${item.permission.toLowerCase()}`}>
                    {item.permission}
                  </span>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => handleRevoke(item.userId, item.email)}
                  >
                    Revoke
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        {revokedShares.length > 0 && (
          <details className="revoked-history">
            <summary className="muted small-text">Revoked history ({revokedShares.length})</summary>
            <ul className="perm-list">
              {revokedShares.map((item) => (
                <li key={item.id} className="perm-item">
                  <span className="muted small-text">
                    {item.email} ({item.permission})
                  </span>
                  <span className="badge badge-revoked">REVOKED</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </div>
  );
}
