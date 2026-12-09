import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ActivityIcon,
  DownloadIcon,
  EyeIcon,
  FileIcon,
  LockIcon,
  ShieldIcon,
  UploadIcon,
  UsersIcon,
} from '../components/Icons.jsx';
import ShareModal from '../components/ShareModal.jsx';
import { documentsApi } from '../services/api.js';

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getFileTag(mimeType = '', originalName = '') {
  const lower = originalName.toLowerCase();
  if (mimeType === 'application/pdf' || lower.endsWith('.pdf')) return 'PDF';
  if (mimeType.startsWith('image/')) return 'IMG';
  if (mimeType.startsWith('text/')) return 'TXT';
  return 'DOC';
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
      setNotice('Uploaded privately to VouchVault GridFS storage.');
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
    if (
      !window.confirm(
        `Permanently delete "${doc.title}"? This revokes all shares and deletes the private GridFS blob.`
      )
    ) {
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

  const privateCount = docs.filter((d) => d.shares.length === 0).length;
  const activeShareCount = docs.reduce((sum, d) => sum + d.shares.length, 0);

  return (
    <div className="page-stack">
      <section className="stats-strip">
        <div className="stat-card">
          <span className="stat-icon stat-icon-blue">
            <FileIcon size={18} />
          </span>
          <div>
            <span className="stat-label">Vaulted Files</span>
            <strong className="stat-value">{docs.length}</strong>
          </div>
        </div>

        <div className="stat-card">
          <span className="stat-icon stat-icon-slate">
            <LockIcon size={18} />
          </span>
          <div>
            <span className="stat-label">Strictly Private</span>
            <strong className="stat-value">{privateCount}</strong>
          </div>
        </div>

        <div className="stat-card">
          <span className="stat-icon stat-icon-emerald">
            <UsersIcon size={18} />
          </span>
          <div>
            <span className="stat-label">Active Vouches</span>
            <strong className="stat-value">{activeShareCount}</strong>
          </div>
        </div>
      </section>

      <section className="card card-elevated">
        <div className="section-head">
          <div>
            <p className="eyebrow">Private GridFS Ingestion</p>
            <h1>Upload Confidential Document</h1>
            <p className="muted small-text">
              Private by default with zero public URLs. Allowed: PDF, PNG, JPG, WEBP, TXT, MD, CSV,
              DOCX, XLSX, PPTX (max 10 MB).
            </p>
          </div>
          <span className="status-chip">
            <ShieldIcon size={14} />
            <span>Magic-Byte Verified</span>
          </span>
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
            <label htmlFor="doc-file">
              Select file{' '}
              {selectedFile && (
                <span className="selected-file-hint">
                  — {selectedFile.name} ({formatBytes(selectedFile.size)})
                </span>
              )}
            </label>
            <input
              id="doc-file"
              type="file"
              accept=".pdf,.txt,.md,.csv,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.ppt,.pptx"
              onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
            />
          </div>

          <button type="submit" className="btn btn-primary" disabled={uploading}>
            <UploadIcon size={16} />
            <span>{uploading ? 'Encrypting & Uploading...' : 'Upload Privately'}</span>
          </button>
        </form>
      </section>

      <section className="card">
        <div className="section-head">
          <div>
            <h2>My Owned Documents ({docs.length})</h2>
            <p className="muted small-text">
              Only you can share, revoke, delete, or inspect the immutable audit trail for these files.
            </p>
          </div>
        </div>

        {loading ? (
          <p className="muted">Loading your vault...</p>
        ) : docs.length === 0 ? (
          <div className="empty-state">
            <LockIcon size={24} />
            <h3>Your VouchVault is empty</h3>
            <p className="muted small-text">
              Upload a confidential PDF, image, or office document above to protect it behind
              server-side authorization.
            </p>
          </div>
        ) : (
          <div className="doc-list">
            {docs.map((doc) => (
              <article key={doc.id} className="doc-card">
                <div className="doc-main">
                  <div className="doc-info">
                    <div className="doc-title-row">
                      <span className="file-type-pill">
                        {getFileTag(doc.mimeType, doc.originalName)}
                      </span>
                      <h3>{doc.title}</h3>
                      <span className="badge badge-owner">OWNER</span>
                      {doc.shares.length === 0 && <span className="badge badge-private">PRIVATE</span>}
                    </div>
                    <p className="muted small-text doc-meta">
                      <span>{doc.originalName}</span>
                      <span>·</span>
                      <span>{formatBytes(doc.sizeBytes)}</span>
                      <span>·</span>
                      <span>Uploaded {new Date(doc.createdAt).toLocaleString()}</span>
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
                      <EyeIcon size={14} />
                      <span>View</span>
                    </Link>
                    <a href={documentsApi.downloadUrl(doc.id)} className="btn btn-secondary btn-sm">
                      <DownloadIcon size={14} />
                      <span>Download</span>
                    </a>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => setShareDoc(doc)}
                    >
                      <UsersIcon size={14} />
                      <span>Share</span>
                    </button>
                    <Link to={`/audit?doc=${doc.id}`} className="btn btn-secondary btn-sm">
                      <ActivityIcon size={14} />
                      <span>Audit</span>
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
