import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { DownloadIcon, EyeIcon, ShieldIcon, UsersIcon } from '../components/Icons.jsx';
import { documentsApi } from '../services/api.js';

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function SharedWithMePage() {
  const [docs, setDocs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function loadShared() {
    setLoading(true);
    setError('');
    try {
      const data = await documentsApi.listShared();
      setDocs(data.documents);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadShared();
  }, []);

  return (
    <div className="page-stack">
      <section className="card">
        <div className="section-head">
          <div>
            <p className="eyebrow">Live Server-Checked Permissions</p>
            <h1>Shared With Me ({docs.length})</h1>
            <p className="muted small-text">
              Every view and download checks live permission state on the server. Revoked documents
              disappear immediately.
            </p>
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={loadShared}>
            Refresh
          </button>
        </div>

        {error && <div className="alert alert-error">{error}</div>}

        {loading ? (
          <p className="muted">Loading shared documents...</p>
        ) : docs.length === 0 ? (
          <div className="empty-state">
            <UsersIcon size={24} />
            <h3>No shared documents yet</h3>
            <p className="muted small-text">
              Documents vouched for your account by other owners will appear here automatically.
            </p>
          </div>
        ) : (
          <div className="doc-list">
            {docs.map((doc) => (
              <article key={doc.id} className="doc-card">
                <div className="doc-main">
                  <div className="doc-info">
                    <div className="doc-title-row">
                      <h3>{doc.title}</h3>
                      <span className={`badge badge-${doc.permission.toLowerCase()}`}>
                        {doc.permission}
                      </span>
                      <span className="status-chip status-chip-compact">
                        <ShieldIcon size={12} />
                        <span>{doc.permission === 'VIEW' ? 'Read-Only' : 'Download Allowed'}</span>
                      </span>
                    </div>
                    <p className="muted small-text doc-meta">
                      <span>
                        Shared by {doc.owner?.name} ({doc.owner?.email})
                      </span>
                      <span>·</span>
                      <span>{doc.originalName}</span>
                      <span>·</span>
                      <span>{formatBytes(doc.sizeBytes)}</span>
                    </p>
                  </div>

                  <div className="doc-actions">
                    <Link to={`/documents/${doc.id}`} className="btn btn-primary btn-sm">
                      <EyeIcon size={14} />
                      <span>Open Viewer</span>
                    </Link>
                    {doc.permission === 'DOWNLOAD' && (
                      <a href={documentsApi.downloadUrl(doc.id)} className="btn btn-secondary btn-sm">
                        <DownloadIcon size={14} />
                        <span>Download</span>
                      </a>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
