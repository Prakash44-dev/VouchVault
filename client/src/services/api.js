const API_BASE = '/api';

async function request(path, options = {}) {
  const { body, headers = {}, isFormData = false, ...rest } = options;

  const finalHeaders = isFormData
    ? headers
    : {
        'Content-Type': 'application/json',
        ...headers,
      };

  const res = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    headers: finalHeaders,
    body: isFormData ? body : body !== undefined ? JSON.stringify(body) : undefined,
    ...rest,
  });

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : null;

  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }

  return data;
}

export const authApi = {
  register: (payload) => request('/auth/register', { method: 'POST', body: payload }),
  login: (payload) => request('/auth/login', { method: 'POST', body: payload }),
  logout: () => request('/auth/logout', { method: 'POST' }),
  me: () => request('/auth/me'),
  searchUsers: (q) => request(`/auth/users/search?q=${encodeURIComponent(q)}`),
};

export const documentsApi = {
  upload: (file, title) => {
    const formData = new FormData();
    formData.append('file', file);
    if (title) formData.append('title', title);
    return request('/documents', {
      method: 'POST',
      body: formData,
      isFormData: true,
    });
  },
  listOwned: () => request('/documents/owned'),
  listShared: () => request('/documents/shared'),
  getDetails: (id) => request(`/documents/${id}`),
  getPermissions: (id) => request(`/documents/${id}/permissions`),
  share: (id, payload) => request(`/documents/${id}/share`, { method: 'POST', body: payload }),
  revoke: (id, targetUserId) =>
    request(`/documents/${id}/revoke`, { method: 'POST', body: { targetUserId } }),
  deleteDoc: (id) => request(`/documents/${id}`, { method: 'DELETE' }),
  viewUrl: (id) => `${API_BASE}/documents/${id}/view`,
  downloadUrl: (id) => `${API_BASE}/documents/${id}/download`,
};

export const auditApi = {
  list: (action = '') =>
    request(`/audit${action ? `?action=${encodeURIComponent(action)}` : ''}`),
  getForDocument: (docId) => request(`/audit/documents/${docId}`),
  verify: () => request('/audit/verify'),
};
