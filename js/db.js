// IndexedDB wrapper for Soul Scripture — stores 120+ full books, chapters,
// cached AI summaries, and chat histories privately on the user's device.
window.SoulDB = (function () {
  const DB_NAME = 'SoulScriptureDB';
  const DB_VERSION = 1;
  let dbPromise = null;

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains('books')) {
          db.createObjectStore('books', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('chats')) {
          db.createObjectStore('chats', { keyPath: 'bookId' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  }

  function run(storeName, mode, fn) {
    return open().then((db) => new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      const req = fn(store);
      if (req && typeof req.onsuccess !== 'undefined') {
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      } else {
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      }
    }));
  }

  async function seedIfEmpty() {
    const existing = await getAllBooks();
    if (existing.length > 0) return existing;
    const seeds = window.SEED_BOOKS || [];
    for (const book of seeds) {
      await saveBook({ ...book, lastChapterIndex: 0 });
    }
    return getAllBooks();
  }

  async function getAllBooks() {
    const books = await run('books', 'readonly', (s) => s.getAll());
    return (books || []).sort((a, b) => (b.lastOpenedAt || b.createdAt || 0) - (a.lastOpenedAt || a.createdAt || 0));
  }

  function getBook(id) {
    return run('books', 'readonly', (s) => s.get(id));
  }

  function saveBook(book) {
    return run('books', 'readwrite', (s) => s.put(book));
  }

  function deleteBook(id) {
    return run('books', 'readwrite', (s) => s.delete(id)).then(() =>
      run('chats', 'readwrite', (s) => s.delete(id))
    );
  }

  async function getChat(bookId) {
    const record = await run('chats', 'readonly', (s) => s.get(bookId));
    return record ? record.messages : [];
  }

  function saveChat(bookId, messages) {
    return run('chats', 'readwrite', (s) => s.put({ bookId, messages, updatedAt: Date.now() }));
  }

  async function clearAll() {
    await run('books', 'readwrite', (s) => s.clear());
    await run('chats', 'readwrite', (s) => s.clear());
  }

  async function exportAll() {
    const books = await getAllBooks();
    const chats = await run('chats', 'readonly', (s) => s.getAll());
    return {
      app: 'SoulScripture',
      exportedAt: new Date().toISOString(),
      version: 1,
      books,
      chats
    };
  }

  async function importBackup(data) {
    if (!data || !Array.isArray(data.books)) {
      throw new Error('Invalid Soul Scripture backup file.');
    }
    for (const b of data.books) {
      if (b && b.id && Array.isArray(b.chapters)) {
        await saveBook(b);
      }
    }
    if (Array.isArray(data.chats)) {
      for (const c of data.chats) {
        if (c && c.bookId && Array.isArray(c.messages)) {
          await run('chats', 'readwrite', (s) => s.put(c));
        }
      }
    }
    return data.books.length;
  }

  return {
    open,
    seedIfEmpty,
    getAllBooks,
    getBook,
    saveBook,
    deleteBook,
    getChat,
    saveChat,
    clearAll,
    exportAll,
    importBackup
  };
})();
