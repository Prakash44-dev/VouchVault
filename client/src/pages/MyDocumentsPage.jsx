import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import ShareModal from '../components/ShareModal.jsx';
import { documentsApi } from '../services/api.js';

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function MyDocumentsPage() {
  const [docs, setDocs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [uploadTitle, setUploadTitle] = useState('');
  const [selectedFile, setSelectedFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [shareDoc, setShareDoc] = useState(null);
  const [notice, setNotice] = useState('');

  async function loadOwned() {
    setLoading(true);
    try {
      const data = await documentsApi.listOwned();
      setDocs(data.documents);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadOwned();
  }, []);

  async function handleUpload(e) {
    e.preventDefault();
    setError('');
    setNotice('');

    if (!selectedFile) {
      setError('Select a file to upload.');
      return;
    }

    setUploading(true);
    try {
      await documentsApi.upload(selectedFile, uploadTitle.trim());
      setUploadTitle('');
      setSelectedFile(null);
      e.target.reset();
      setNotice('Uploaded privately to TrustVault GridFS storage.');
      await loadOwned();
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
    }
  }

  async function handleQuickRevoke(docId, userId, email) {
    setError('');
    setNotice('');
    try {
      await documentsApi.revoke(docId, userId);
      setNotice(`Access revoked immediately for ${email}.`);
      await loadOwned();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDelete(doc) {
    if (!window.confirm(`Permanently delete "${doc.title}"? This revokes all shares and deletes the encrypted blob.`)) {
      return;
    }
    setError('');
    setNotice('');
    try {
      await documentsApi.deleteDoc(doc.id);
      setNotice(`Deleted "${doc.title}".`);
      await loadOwned();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="page-stack">
      <section className="card">
        <div className="section-head">
          <div>
            <h1>Upload Confidential Document</h1>
            <p className="muted">
              Private by default. Allowed: PDF, PNG, JPG, WEBP, TXT, MD, CSV, DOCX, XLSX, PPTX (max 10 MB).
            </p>
          </div>
        </div>

        {error && <div className="alert alert-error">{error}</div>}
        {notice && <div className="alert alert-success">{notice}</div>}

        <form onSubmit={handleUpload} className="upload-grid">
          <div className="form-group">
            <label htmlFor="doc-title">Document title (optional)</label>
            <input
              id="doc-title"
              type="text"
              value={uploadTitle}
              onChange={(e) => setUploadTitle(e.target.value)}
              placeholder="Q4 Board Confidential Brief"
            />
          </div>

          <div className="form-group">
            <label htmlFor="doc-file">File</label>
            <input
              id="doc-file"
              type="file"
              accept=".pdf,.txt,.md,.csv,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.ppt,.pptx"
              onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
            />
          </div>

          <button type="submit" className="btn btn-primary" disabled={uploading}>
            {uploading ? 'Uploading...' : 'Upload Privately'}
          </button>
        </form>
      </section>

      <section className="card">
        <div className="section-head">
          <div>
            <h2>My Owned Documents ({docs.length})</h2>
            <p className="muted">Only you can share, revoke, delete, or view the audit log for these files.</p>
          </div>
        </div>

        {loading ? (
          <p className="muted">Loading your vault...</p>
        ) : docs.length === 0 ? (
          <p className="muted">No documents uploaded yet.</p>
        ) : (
          <div className="doc-list">
            {docs.map((doc) => (
              <article key={doc.id} className="doc-card">
                <div className="doc-main">
                  <div>
                    <div className="doc-title-row">
                      <h3>{doc.title}</h3>
                      <span className="badge badge-owner">OWNER</span>
                      {doc.shares.length === 0 && <span className="badge badge-private">PRIVATE</span>}
                    </div>
                    <p className="muted small-text">
                      {doc.originalName} · {formatBytes(doc.sizeBytes)} · Uploaded{' '}
                      {new Date(doc.createdAt).toLocaleString()}
                    </p>

                    {doc.shares.length > 0 && (
                      <div className="share-chips">
                        {doc.shares.map((s) => (
                          <span key={s.id} className="share-chip">
                            <span>
                              {s.email} · <strong>{s.permission}</strong>
                            </span>
                            <button
                              type="button"
                              className="chip-revoke"
                              title={`Revoke ${s.email}`}
                              onClick={() => handleQuickRevoke(doc.id, s.userId, s.email)}
                            >
                              Revoke
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="doc-actions">
                    <Link to={`/documents/${doc.id}`} className="btn btn-secondary btn-sm">
                      View
                    </Link>
                    <a href={documentsApi.downloadUrl(doc.id)} className="btn btn-secondary btn-sm">
                      Download
                    </a>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => setShareDoc(doc)}
                    >
                      Share
                    </button>
                    <Link to={`/audit?doc=${doc.id}`} className="btn btn-secondary btn-sm">
                      Audit
                    </Link>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() => handleDelete(doc)}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {shareDoc && (
        <ShareModal
          documentItem={shareDoc}
          onClose={() => setShareDoc(null)}
          onUpdated={loadOwned}
        />
      )}
    </div>
  );
}
