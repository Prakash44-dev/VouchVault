import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ActivityIcon, DownloadIcon, LockIcon, ShieldIcon } from '../components/Icons.jsx';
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
      <div className="card blocked-card">
        <div className="blocked-head">
          <span className="blocked-icon">
            <LockIcon size={22} />
          </span>
          <div>
            <p className="eyebrow">VouchVault Zero-Trust Gate</p>
            <h1>Access Blocked</h1>
          </div>
        </div>
        <div className="alert alert-error">{error}</div>
        <p className="muted small-text">
          If your access was revoked or you are not authorized for this document ID, the server
          refuses all metadata, view, and download paths immediately.
        </p>
        <div className="doc-actions">
          <Link to="/" className="btn btn-secondary btn-sm">
            Back to My Documents
          </Link>
          <Link to="/shared" className="btn btn-secondary btn-sm">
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
            <p className="eyebrow">Authenticated GridFS Stream</p>
            <div className="doc-title-row">
              <h1>{doc.title}</h1>
              <span className={`badge badge-${accessLevel.toLowerCase()}`}>{accessLevel}</span>
            </div>
            <p className="muted small-text doc-meta">
              <span>File: {doc.originalName}</span>
              <span>·</span>
              <span>
                Owner: {doc.owner?.name} ({doc.owner?.email})
              </span>
              <span>·</span>
              <span>
                SHA-256: <code>{doc.sha256.slice(0, 16)}…</code>
              </span>
            </p>
          </div>

          <div className="doc-actions">
            {canDownload ? (
              <a href={documentsApi.downloadUrl(id)} className="btn btn-primary btn-sm">
                <DownloadIcon size={14} />
                <span>Download File</span>
              </a>
            ) : (
              <span className="badge badge-view" title="Server blocks /download for VIEW users">
                <ShieldIcon size={12} /> Download Disabled (VIEW Only)
              </span>
            )}
            {canManage && (
              <Link to={`/audit?doc=${doc.id}`} className="btn btn-secondary btn-sm">
                <ActivityIcon size={14} />
                <span>Document Audit</span>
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
