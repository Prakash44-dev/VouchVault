import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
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
            <h1>Shared With Me ({docs.length})</h1>
            <p className="muted">
              Permissions are enforced on the server on every request. Revoked documents vanish immediately.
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
          <p className="muted">No documents are currently shared with you.</p>
        ) : (
          <div className="doc-list">
            {docs.map((doc) => (
              <article key={doc.id} className="doc-card">
                <div className="doc-main">
                  <div>
                    <div className="doc-title-row">
                      <h3>{doc.title}</h3>
                      <span className={`badge badge-${doc.permission.toLowerCase()}`}>
                        {doc.permission}
                      </span>
                    </div>
                    <p className="muted small-text">
                      Shared by {doc.owner?.name} ({doc.owner?.email}) · {doc.originalName} ·{' '}
                      {formatBytes(doc.sizeBytes)}
                    </p>
                  </div>

                  <div className="doc-actions">
                    <Link to={`/documents/${doc.id}`} className="btn btn-primary btn-sm">
                      Open Viewer
                    </Link>
                    {doc.permission === 'DOWNLOAD' && (
                      <a href={documentsApi.downloadUrl(doc.id)} className="btn btn-secondary btn-sm">
                        Download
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
