// Google Drive Sync via Google Identity Services (OAuth 2.0 browser flow) + Drive REST API v3
// Scope: drive.file (strictly limited to files & folders created by Soul Scripture — zero access to other Drive files)
window.SoulDrive = (function () {
  const DEFAULT_CLIENT_ID = '544213670779-8pqls3dcs445nr0ji9e5a27jl1sn94r4.apps.googleusercontent.com';
  const SCOPE = 'https://www.googleapis.com/auth/drive.file';
  const FOLDER_NAME = 'Soul Scripture Library';
  const BACKUP_FILE_NAME = 'soul-scripture-library.json';
  const DRIVE_CFG_KEY = 'soul_scripture_drive_cfg_v1';
  const DRIVE_TOK_KEY = 'soul_scripture_drive_tok_v1';

  let tokenClient = null;
  let accessToken = '';
  let tokenExpiresAt = 0;

  function getConfig() {
    try {
      const saved = JSON.parse(localStorage.getItem(DRIVE_CFG_KEY) || '{}');
      return {
        clientId: saved.clientId || DEFAULT_CLIENT_ID,
        autoSync: saved.autoSync !== undefined ? Boolean(saved.autoSync) : true,
        folderId: saved.folderId || '',
        backupFileId: saved.backupFileId || '',
        lastSyncedAt: saved.lastSyncedAt || 0,
        userEmail: saved.userEmail || ''
      };
    } catch (_) {
      return {
        clientId: DEFAULT_CLIENT_ID,
        autoSync: true,
        folderId: '',
        backupFileId: '',
        lastSyncedAt: 0,
        userEmail: ''
      };
    }
  }

  function saveConfig(partial) {
    const next = { ...getConfig(), ...partial };
    localStorage.setItem(DRIVE_CFG_KEY, JSON.stringify(next));
    return next;
  }

  function loadSessionToken() {
    try {
      const raw = JSON.parse(sessionStorage.getItem(DRIVE_TOK_KEY) || 'null');
      if (raw && raw.token && raw.expiresAt > Date.now() + 30000) {
        accessToken = raw.token;
        tokenExpiresAt = raw.expiresAt;
      }
    } catch (_) { /* ignore */ }
  }
  loadSessionToken();

  function isConnected() {
    return Boolean(accessToken && tokenExpiresAt > Date.now() + 15000);
  }

  function ensureGisLoaded() {
    return new Promise((resolve, reject) => {
      if (window.google && window.google.accounts && window.google.accounts.oauth2) {
        return resolve();
      }
      let waited = 0;
      const timer = setInterval(() => {
        waited += 150;
        if (window.google && window.google.accounts && window.google.accounts.oauth2) {
          clearInterval(timer);
          resolve();
        } else if (waited > 7000) {
          clearInterval(timer);
          reject(new Error('Google Sign-In script failed to load. Check your internet connection or ad blocker.'));
        }
      }, 150);
    });
  }

  async function requestAccessToken(promptMode = 'consent') {
    await ensureGisLoaded();
    const { clientId } = getConfig();
    if (!clientId) throw new Error('Google OAuth Client ID is missing.');

    return new Promise((resolve, reject) => {
      tokenClient = window.google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: SCOPE,
        callback: (resp) => {
          if (resp.error) {
            return reject(new Error(resp.error_description || resp.error));
          }
          accessToken = resp.access_token;
          tokenExpiresAt = Date.now() + ((resp.expires_in || 3500) * 1000);
          sessionStorage.setItem(DRIVE_TOK_KEY, JSON.stringify({ token: accessToken, expiresAt: tokenExpiresAt }));
          resolve(accessToken);
        }
      });
      tokenClient.requestAccessToken({ prompt: promptMode });
    });
  }

  async function getValidToken() {
    if (isConnected()) return accessToken;
    return requestAccessToken('');
  }

  async function driveFetch(url, options = {}) {
    const token = await getValidToken();
    const headers = new Headers(options.headers || {});
    headers.set('Authorization', `Bearer ${token}`);
    const res = await fetch(url, { ...options, headers });
    if (res.status === 401) {
      // Token expired — clear and surface clear error
      accessToken = '';
      tokenExpiresAt = 0;
      sessionStorage.removeItem(DRIVE_TOK_KEY);
      throw new Error('Google Drive session expired. Please click Reconnect.');
    }
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      throw new Error(errBody?.error?.message || `Google Drive HTTP ${res.status}`);
    }
    return res;
  }

  async function fetchAboutUser() {
    try {
      const res = await driveFetch('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress,displayName)');
      const data = await res.json();
      const email = data?.user?.emailAddress || data?.user?.displayName || '';
      if (email) saveConfig({ userEmail: email });
      return email;
    } catch (_) {
      return '';
    }
  }

  async function connect() {
    await requestAccessToken('consent');
    const email = await fetchAboutUser();
    await ensureLibraryFolder();
    return { email };
  }

  function disconnect() {
    if (accessToken && window.google?.accounts?.oauth2?.revoke) {
      try { window.google.accounts.oauth2.revoke(accessToken, () => {}); } catch (_) { /* ignore */ }
    }
    accessToken = '';
    tokenExpiresAt = 0;
    sessionStorage.removeItem(DRIVE_TOK_KEY);
    saveConfig({ userEmail: '' });
  }

  async function ensureLibraryFolder() {
    const cfg = getConfig();
    if (cfg.folderId) {
      try {
        const check = await driveFetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(cfg.folderId)}?fields=id,trashed`);
        const meta = await check.json();
        if (meta && meta.id && !meta.trashed) return meta.id;
      } catch (_) { /* create below */ }
    }

    // Search for existing Soul Scripture Library folder created by this app
    const q = encodeURIComponent(`name='${FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
    const search = await driveFetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)`);
    const found = await search.json();
    if (found.files && found.files.length) {
      saveConfig({ folderId: found.files[0].id });
      return found.files[0].id;
    }

    // Create new dedicated folder
    const created = await driveFetch('https://www.googleapis.com/drive/v3/files?fields=id,name', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: FOLDER_NAME,
        mimeType: 'application/vnd.google-apps.folder'
      })
    });
    const folder = await created.json();
    saveConfig({ folderId: folder.id });
    return folder.id;
  }

  function buildMultipartBody(metadata, contentBlob, contentType) {
    const boundary = '-------soulscripture' + Date.now();
    const metaPart = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n`;
    const fileHeader = `--${boundary}\r\nContent-Type: ${contentType}\r\n\r\n`;
    const footer = `\r\n--${boundary}--`;
    return {
      contentType: `multipart/related; boundary="${boundary}"`,
      body: new Blob([metaPart, fileHeader, contentBlob, footer])
    };
  }

  async function findBackupFileId(folderId) {
    const cfg = getConfig();
    if (cfg.backupFileId) {
      try {
        const res = await driveFetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(cfg.backupFileId)}?fields=id,trashed`);
        const meta = await res.json();
        if (meta && meta.id && !meta.trashed) return meta.id;
      } catch (_) { /* search below */ }
    }
    const q = encodeURIComponent(`name='${BACKUP_FILE_NAME}' and '${folderId}' in parents and trashed=false`);
    const res = await driveFetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,modifiedTime)`);
    const data = await res.json();
    if (data.files && data.files.length) {
      saveConfig({ backupFileId: data.files[0].id });
      return data.files[0].id;
    }
    return '';
  }

  async function syncLibraryToDrive() {
    const folderId = await ensureLibraryFolder();
    const backup = await window.SoulDB.exportAll();
    const blob = new Blob([JSON.stringify(backup)], { type: 'application/json' });
    const existingId = await findBackupFileId(folderId);

    if (existingId) {
      const mp = buildMultipartBody({ name: BACKUP_FILE_NAME }, blob, 'application/json');
      await driveFetch(`https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existingId)}?uploadType=multipart`, {
        method: 'PATCH',
        headers: { 'Content-Type': mp.contentType },
        body: mp.body
      });
    } else {
      const mp = buildMultipartBody({ name: BACKUP_FILE_NAME, parents: [folderId] }, blob, 'application/json');
      const res = await driveFetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', {
        method: 'POST',
        headers: { 'Content-Type': mp.contentType },
        body: mp.body
      });
      const created = await res.json();
      saveConfig({ backupFileId: created.id });
    }
    const now = Date.now();
    saveConfig({ lastSyncedAt: now });
    return { syncedAt: now, bookCount: backup.books.length };
  }

  async function restoreLibraryFromDrive() {
    const folderId = await ensureLibraryFolder();
    const fileId = await findBackupFileId(folderId);
    if (!fileId) throw new Error('No Soul Scripture library backup found in your Google Drive yet.');
    const res = await driveFetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`);
    const data = await res.json();
    const count = await window.SoulDB.importBackup(data);
    saveConfig({ lastSyncedAt: Date.now() });
    return count;
  }

  async function uploadOriginalBookFile(file) {
    if (!file) return null;
    const folderId = await ensureLibraryFolder();
    const mime = file.type || 'application/octet-stream';
    const mp = buildMultipartBody({ name: file.name, parents: [folderId] }, file, mime);
    const res = await driveFetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink,size', {
      method: 'POST',
      headers: { 'Content-Type': mp.contentType },
      body: mp.body
    });
    saveConfig({ lastSyncedAt: Date.now() });
    return res.json();
  }

  async function listDriveFiles() {
    const folderId = await ensureLibraryFolder();
    const q = encodeURIComponent(`'${folderId}' in parents and trashed=false`);
    const res = await driveFetch(`https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime desc&fields=files(id,name,size,modifiedTime,webViewLink,mimeType)`);
    const data = await res.json();
    return data.files || [];
  }

  return {
    DEFAULT_CLIENT_ID,
    FOLDER_NAME,
    getConfig,
    saveConfig,
    isConnected,
    connect,
    disconnect,
    syncLibraryToDrive,
    restoreLibraryFromDrive,
    uploadOriginalBookFile,
    listDriveFiles
  };
})();
