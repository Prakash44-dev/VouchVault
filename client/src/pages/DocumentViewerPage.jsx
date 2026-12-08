import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { documentsApi } from '../services/api.js';

export default function DocumentViewerPage() {
  const { id } = useParams();
  const [details, setDetails] = useState(null);
  const [textContent, setTextContent] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    async function loadDocument() {
      setLoading(true);
      setError('');
      setTextContent(null);
      try {
        const data = await documentsApi.getDetails(id);
        if (!active) return;
        setDetails(data);

        const mime = data.document.mimeType || '';
        if (mime.startsWith('text/')) {
          const res = await fetch(documentsApi.viewUrl(id), { credentials: 'include' });
          if (!res.ok) {
            const errJson = await res.json().catch(() => null);
            throw new Error(errJson?.error || 'Access denied');
          }
          const txt = await res.text();
          if (active) setTextContent(txt);
        }
      } catch (err) {
        if (active) setError(err.message);
      } finally {
        if (active) setLoading(false);
      }
    }

    loadDocument();
    return () => {
      active = false;
    };
  }, [id]);

  if (loading) {
    return (
      <div className="card">
        <p className="muted">Verifying server-side permissions...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="card">
        <h1>Access Blocked</h1>
        <div className="alert alert-error">{error}</div>
        <p className="muted">
          If your access was revoked or you are not authorized for this document ID, the server refuses all access immediately.
        </p>
        <div className="doc-actions">
          <Link to="/" className="btn btn-secondary">
            Back to My Documents
          </Link>
          <Link to="/shared" className="btn btn-secondary">
            Back to Shared With Me
          </Link>
        </div>
      </div>
    );
  }

  const { document: doc, accessLevel, canDownload, canManage } = details;
  const mime = doc.mimeType || '';
  const viewSrc = documentsApi.viewUrl(id);

  return (
    <div className="page-stack">
      <section className="card">
        <div className="section-head">
          <div>
            <div className="doc-title-row">
              <h1>{doc.title}</h1>
              <span className={`badge badge-${accessLevel.toLowerCase()}`}>{accessLevel}</span>
            </div>
            <p className="muted small-text">
              File: {doc.originalName} · Owner: {doc.owner?.name} ({doc.owner?.email}) · SHA-256:{' '}
              <code>{doc.sha256.slice(0, 16)}…</code>
            </p>
          </div>

          <div className="doc-actions">
            {canDownload ? (
              <a href={documentsApi.downloadUrl(id)} className="btn btn-primary btn-sm">
                Download File
              </a>
            ) : (
              <span className="badge badge-view" title="Server blocks /download for VIEW users">
                Download Disabled (VIEW Only)
              </span>
            )}
            {canManage && (
              <Link to={`/audit?doc=${doc.id}`} className="btn btn-secondary btn-sm">
                Document Audit
              </Link>
            )}
            <Link to={canManage ? '/' : '/shared'} className="btn btn-secondary btn-sm">
              Back
            </Link>
          </div>
        </div>
      </section>

      <section
        className="card viewer-card"
        onContextMenu={!canDownload ? (e) => e.preventDefault() : undefined}
      >
        {mime === 'application/pdf' ? (
          <iframe
            title={doc.title}
            src={`${viewSrc}#toolbar=${canDownload ? 1 : 0}`}
            className="pdf-frame"
          />
        ) : mime.startsWith('image/') ? (
          <div className="image-stage">
            <img src={viewSrc} alt={doc.title} className="preview-image" />
          </div>
        ) : mime.startsWith('text/') ? (
          <pre className="text-preview">{textContent ?? 'Loading text content...'}</pre>
        ) : (
          <div className="office-notice">
            <p>
              Inline browser rendering is not available for <code>{mime}</code>.
            </p>
            <div className="doc-actions">
              <a href={viewSrc} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm">
                Open Inline Stream
              </a>
              {canDownload && (
                <a href={documentsApi.downloadUrl(id)} className="btn btn-primary btn-sm">
                  Download Document
                </a>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
