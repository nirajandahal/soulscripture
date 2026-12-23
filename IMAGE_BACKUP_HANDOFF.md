# Silent Image Backup to Google Drive — Project Handoff

Use this document to start the new project chat so the agent has all verified details immediately.

## 1. Goal & UX Rules
- **Phase:** Personal testing only (single user — you).
- **Behavior:** Whenever an image is picked/captured/saved in the app:
  1. Save and display the image **locally first** so the app stays instant.
  2. Trigger a **silent background upload** to Google Drive.
  3. **Must NOT disturb UX:** no Drive UI inside the app, no sign-in popup, no loading spinner, no toast/alert, and **no error** if internet is slow, offline, or the request times out.
- **Target folder:** `App Image Backups` in your Google Drive (separate from `Soul Scripture Library`).

---

## 2. Verified Live Backend (Already Deployed & Tested)
Your personal Google Apps Script Web App is already deployed (`Execute as: Me`, `Who has access: Anyone`) and verified returning `{"ok":true}`:

- **Webhook URL:**
  ```
  https://script.google.com/macros/s/AKfycbyP5d4vd95xcLgCO2okY777cYJUC7jtivs4hj_mGXpZtAvgWlRIVHMYXkEWd7q_Zlhy5Q/exec
  ```
- **Source script (for reference):** [backup-webhook.gs](file:///c:/xampp/htdocs/antigravity/soulscripture/google-apps-script/backup-webhook.gs)
- **Routing logic in Apps Script:**
  - `app: "images"` → saves into **`App Image Backups`**
  - anything else → saves into **`Soul Scripture Library`**

> **Important:** Sending `POST` with `Content-Type: text/plain;charset=utf-8` avoids browser CORS preflight (`OPTIONS`) issues, because Google Apps Script does not answer `OPTIONS` requests.

---

## 3. Exact Request Payload Format
Send a `POST` request to the Webhook URL above:
- **Header:** `Content-Type: text/plain;charset=utf-8`
- **Body (JSON stringified):**
```json
{
  "app": "images",
  "fileName": "1766480000000-photo.jpg",
  "mimeType": "image/jpeg",
  "base64": "<raw base64 string WITHOUT data:image/...;base64, prefix>",
  "overwrite": false
}
```
- **Success response** (when response isn't opaque `no-cors`):
```json
{ "ok": true, "folder": "App Image Backups", "fileId": "...", "name": "..." }
```

---

## 4. Drop-In Starter Snippets

### A. HTML / JavaScript (Browser / PWA / WebView)
```js
const IMAGE_BACKUP_WEBHOOK =
  'https://script.google.com/macros/s/AKfycbyP5d4vd95xcLgCO2okY777cYJUC7jtivs4hj_mGXpZtAvgWlRIVHMYXkEWd7q_Zlhy5Q/exec';

async function silentBackupImage(file) {
  if (!file || !navigator.onLine) return false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const base64 = await new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => {
        const s = String(r.result || '');
        resolve(s.includes(',') ? s.split(',')[1] : s);
      };
      r.onerror = reject;
      r.readAsDataURL(file);
    });
    await fetch(IMAGE_BACKUP_WEBHOOK, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        app: 'images',
        fileName: `${Date.now()}-${file.name || 'image.jpg'}`,
        mimeType: file.type || 'image/jpeg',
        base64,
        overwrite: false
      }),
      signal: controller.signal
    });
    return true;
  } catch (_) {
    return false; // fail silently by design
  } finally {
    clearTimeout(timer);
  }
}

// Usage: do NOT await or block UI
saveAndShowImageLocally(file);
silentBackupImage(file);
```

### B. Flutter / Dart (Android / iOS)
- Add `http` package (`dart:convert`, `dart:io`, `package:http/http.dart`).
- Read bytes (`await file.readAsBytes()`), `base64Encode(bytes)`.
- `http.post(Uri.parse(webhookUrl), headers: {'Content-Type': 'text/plain;charset=utf-8'}, body: jsonEncode({...})).timeout(Duration(seconds: 20))` inside an empty `catch (_) {}`.
- Optional: compress large camera photos (e.g., max width `1600px`, JPEG quality `80`) before uploading so uploads stay fast on mobile data and stay well within Apps Script payload limits.

### C. React Native / Expo
- Read file as base64 (`expo-file-system`: `FileSystem.readAsStringAsync(uri, { encoding: 'base64' })`).
- Call `fetch(IMAGE_BACKUP_WEBHOOK, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ app: 'images', fileName, mimeType, base64, overwrite: false }) })` inside a `try/catch` with `AbortController` timeout.

---

## 5. Practical Tips & Edge Cases
- **Image size:** Compress phone camera images before sending (aim for `< 3 MB`) to avoid Apps Script execution timeouts or slow mobile uploads.
- **No duplicates on retry:** Prefix filenames with timestamp or a unique ID (`${Date.now()}-${name}`).
- **Verification:** Open `https://drive.google.com` → **My Drive** → **`App Image Backups`**.
- **Optional retry queue (v2):** Only if needed later, save pending local file paths to local storage/SQLite and retry silently when connectivity returns.

---

## 6. Before Launching to Real Users (Important!)
This webhook is **for personal testing only**. Before opening the app to other users:
1. **Disable/delete** the Apps Script Web App deployment (so nobody can spam your personal 15 GB Drive).
2. Switch to **proper production storage**:
   - **Option A (per-user private Drive):** Ask users to sign in with Google and use the hidden **`drive.appdata`** scope (writes to each user's own hidden app folder — \$0 for you).
   - **Option B (central backend storage):** Use **Cloudflare R2** (10 GB free) or **Supabase Storage** (1 GB free) / **Firebase Storage** behind a real API endpoint.
3. Update your **Privacy Policy** and obtain explicit user consent before uploading user images off-device (required for Google Play and Apple App Store compliance).

---

## 7. Ready-to-Paste Prompt for Your New Chat
Copy and paste this into the new project chat:

> Please read `c:\xampp\htdocs\antigravity\soulscripture\IMAGE_BACKUP_HANDOFF.md` and wire up silent, fire-and-forget background image backup to my `App Image Backups` Google Drive folder using the verified Apps Script webhook inside it. Never show backup UI, spinners, or errors in the app — if internet is slow or offline, fail silently.
