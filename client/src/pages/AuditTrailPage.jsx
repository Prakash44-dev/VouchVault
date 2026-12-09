import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ActivityIcon, ShieldIcon } from '../components/Icons.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { auditApi } from '../services/api.js';

const ACTIONS = [
  '',
  'UPLOAD',
  'SHARE',
  'REVOKE',
  'VIEW',
  'DOWNLOAD',
  'DELETE',
  'LOGIN',
  'LOGIN_FAILED',
  'LOGOUT',
  'REGISTER',
];

export default function AuditTrailPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const docFilter = searchParams.get('doc') || '';

  const [actionFilter, setActionFilter] = useState('');
  const [logs, setLogs] = useState([]);
  const [verification, setVerification] = useState(null);
  const [loading, setLoading] = useState(true);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState('');

  async function loadAudit() {
    setLoading(true);
    setError('');
    try {
      if (docFilter) {
        const [docLogs, verifyRes] = await Promise.all([
          auditApi.getForDocument(docFilter),
          auditApi.verify(),
        ]);
        setLogs(docLogs.logs);
        setVerification(verifyRes.verification);
      } else {
        const data = await auditApi.list(actionFilter);
        setLogs(data.logs);
        setVerification(data.verification);
      }
    } catch (err) {
      setError(err.message);
      setLogs([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAudit();
  }, [docFilter, actionFilter]);

  async function handleVerifyChain() {
    setVerifying(true);
    try {
      const res = await auditApi.verify();
      setVerification(res.verification);
    } catch (err) {
      setError(err.message);
    } finally {
      setVerifying(false);
    }
  }

  return (
    <div className="page-stack">
      <section className="card">
        <div className="section-head">
          <div>
            <p className="eyebrow">Append-Only HMAC-SHA256 Ledger</p>
            <h1>Tamper-Evident Audit Trail</h1>
            <p className="muted small-text">
              {user.role === 'ADMIN'
                ? 'Admin scope: viewing full system append-only HMAC hash chain.'
                : 'Owner scope: viewing append-only entries strictly for documents you own.'}
            </p>
          </div>

          <div className="doc-actions">
            {docFilter && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setSearchParams({})}
              >
                Show All My Logs
              </button>
            )}
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={handleVerifyChain}
              disabled={verifying}
            >
              <ShieldIcon size={14} />
              <span>{verifying ? 'Verifying...' : 'Verify Hash Chain'}</span>
            </button>
          </div>
        </div>

        {verification && (
          <div className={`alert ${verification.valid ? 'alert-success' : 'alert-error'}`}>
            {verification.valid ? (
              <>
                <strong>Chain Verified:</strong> {verification.checkedCount} append-only entries
                verified with zero gaps, edits, or trailing deletions.
              </>
            ) : (
              <>
                <strong>Tampering Detected:</strong> {verification.reason || 'Hash chain mismatch'}
              </>
            )}
          </div>
        )}

        {!docFilter && (
          <div className="filter-bar">
            <label htmlFor="audit-action">Filter by action:</label>
            <select
              id="audit-action"
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
            >
              {ACTIONS.map((a) => (
                <option key={a || 'ALL'} value={a}>
                  {a || 'ALL ACTIONS'}
                </option>
              ))}
            </select>
          </div>
        )}

        {error && <div className="alert alert-error">{error}</div>}

        {loading ? (
          <p className="muted">Loading audit entries...</p>
        ) : logs.length === 0 ? (
          <div className="empty-state">
            <ActivityIcon size={24} />
            <h3>No audit entries in this scope</h3>
            <p className="muted small-text">
              Upload, share, view, download, or revoke a document you own to inspect its sealed
              HMAC chain here.
            </p>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="audit-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Timestamp</th>
                  <th>Actor</th>
                  <th>Action</th>
                  <th>Document</th>
                  <th>Target / Level</th>
                  <th>HMAC Chain</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((entry) => (
                  <tr key={entry.id}>
                    <td className="mono">{entry.sequence}</td>
                    <td className="mono small-text">
                      {new Date(entry.occurredAt).toLocaleString()}
                    </td>
                    <td>{entry.actorEmail}</td>
                    <td>
                      <span className={`badge badge-action-${entry.action.toLowerCase()}`}>
                        {entry.action}
                      </span>
                    </td>
                    <td>
                      {entry.documentId ? (
                        <Link to={`/documents/${entry.documentId}`}>
                          {entry.documentTitle || entry.documentId}
                        </Link>
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                    <td className="small-text">
                      {entry.targetEmail ? `${entry.targetEmail} ` : ''}
                      {entry.permission ? `(${entry.permission})` : ''}
                      {!entry.targetEmail && !entry.permission ? entry.outcome : ''}
                    </td>
                    <td className="mono small-text muted" title={entry.entryHash}>
                      {entry.prevHash.slice(0, 6)} → {entry.entryHash.slice(0, 10)}…
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
