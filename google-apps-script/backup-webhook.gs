/**
 * Personal Testing Backup Webhook for Google Drive (Google Apps Script)
 * -------------------------------------------------------------------
 * Handles BOTH:
 *   1. Soul Scripture PDFs / EPUBs / DOCX / TXT + library JSON -> "Soul Scripture Library"
 *   2. Images from your other app                              -> "App Image Backups"
 *
 * IMPORTANT: Intended for personal testing only. Before public launch,
 * disable/delete this Web App deployment and switch to opt-in per-user OAuth
 * (or a proper backend bucket with Privacy Policy consent).
 */

function getOrCreateFolder(name) {
  var files = DriveApp.getFoldersByName(name);
  if (files.hasNext()) return files.next();
  return DriveApp.createFolder(name);
}

function doPost(e) {
  try {
    var payload = JSON.parse((e.postData && e.postData.contents) || '{}');
    var target = payload.app === 'images' ? 'App Image Backups' : 'Soul Scripture Library';
    var folder = getOrCreateFolder(target);

    var fileName = String(payload.fileName || ('backup-' + Date.now()));
    var mimeType = String(payload.mimeType || 'application/octet-stream');
    var base64Data = String(payload.base64 || '');

    if (!base64Data) {
      return ContentService
        .createTextOutput(JSON.stringify({ ok: false, error: 'Missing file data' }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    var bytes = Utilities.base64Decode(base64Data);
    var blob = Utilities.newBlob(bytes, mimeType, fileName);

    // Update library JSON in place so you don't end up with 50 duplicate copies
    if (payload.overwrite === true) {
      var existing = folder.getFilesByName(fileName);
      while (existing.hasNext()) {
        existing.next().setTrashed(true);
      }
    }

    var saved = folder.createFile(blob);
    return ContentService
      .createTextOutput(JSON.stringify({
        ok: true,
        folder: target,
        fileId: saved.getId(),
        name: saved.getName()
      }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ ok: false, error: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function doGet() {
  return ContentService
    .createTextOutput(JSON.stringify({ ok: true, status: 'Soul Scripture backup webhook is live.' }))
    .setMimeType(ContentService.MimeType.JSON);
}
