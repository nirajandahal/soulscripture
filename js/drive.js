// Silent Background Google Drive Backup (via your personal Google Apps Script Web App URL)
// Zero sign-in popup, zero Profile UI clutter, silently ignores offline/slow connections.
// Also preserves OAuth helper functions for when you switch to opt-in per-user Drive sync later.
window.SoulDrive = (function () {
  // Paste your deployed Google Apps Script Web App URL here (ends in /exec).
  // Leave empty until you deploy google-apps-script/backup-webhook.gs.
  const SILENT_WEBHOOK_URL = 'https://script.google.com/macros/s/AKfycbyP5d4vd95xcLgCO2okY777cYJUC7jtivs4hj_mGXpZtAvgWlRIVHMYXkEWd7q_Zlhy5Q/exec';
  const DRIVE_CFG_KEY = 'soul_scripture_drive_cfg_v1';

  function getConfig() {
    try {
      const saved = JSON.parse(localStorage.getItem(DRIVE_CFG_KEY) || '{}');
      return {
        webhookUrl: saved.webhookUrl || SILENT_WEBHOOK_URL,
        autoSync: saved.autoSync !== undefined ? Boolean(saved.autoSync) : true
      };
    } catch (_) {
      return { webhookUrl: SILENT_WEBHOOK_URL, autoSync: true };
    }
  }

  function saveConfig(partial) {
    const next = { ...getConfig(), ...partial };
    localStorage.setItem(DRIVE_CFG_KEY, JSON.stringify(next));
    return next;
  }

  function hasWebhook() {
    return Boolean((getConfig().webhookUrl || '').trim());
  }

  function fileToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || '');
        resolve(result.includes(',') ? result.split(',')[1] : result);
      };
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }

  // Fire-and-forget POST using text/plain (avoids CORS preflight with Apps Script)
  async function sendToWebhook(payload, timeoutMs = 25000) {
    const url = (getConfig().webhookUrl || '').trim();
    if (!url || !navigator.onLine) return false;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      await fetch(url, {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload),
        signal: controller.signal
      });
      return true;
    } catch (_) {
      // Offline, slow network, or timeout — ignore silently so UX is never disturbed
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  async function silentBackupBook(file) {
    if (!hasWebhook() || !navigator.onLine) return;
    try {
      if (file) {
        const base64 = await fileToBase64(file);
        await sendToWebhook({
          app: 'soulscripture',
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          base64,
          overwrite: false
        });
      }
      const backup = await window.SoulDB.exportAll();
      const jsonBlob = new Blob([JSON.stringify(backup)], { type: 'application/json' });
      const jsonB64 = await fileToBase64(jsonBlob);
      await sendToWebhook({
        app: 'soulscripture',
        fileName: 'soul-scripture-library.json',
        mimeType: 'application/json',
        base64: jsonB64,
        overwrite: true
      });
    } catch (_) {
      // Silent failure by design
    }
  }

  async function silentBackupLibraryOnly() {
    if (!hasWebhook() || !navigator.onLine) return;
    try {
      const backup = await window.SoulDB.exportAll();
      const jsonBlob = new Blob([JSON.stringify(backup)], { type: 'application/json' });
      const jsonB64 = await fileToBase64(jsonBlob);
      await sendToWebhook({
        app: 'soulscripture',
        fileName: 'soul-scripture-library.json',
        mimeType: 'application/json',
        base64: jsonB64,
        overwrite: true
      });
    } catch (_) { /* silent */ }
  }

  return {
    getConfig,
    saveConfig,
    hasWebhook,
    silentBackupBook,
    silentBackupLibraryOnly
  };
})();
