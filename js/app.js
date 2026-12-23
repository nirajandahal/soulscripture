// Soul Scripture — Main UI & Application Controller (pure HTML/CSS/JS prototype)
(function () {
  const NAV_STATE_KEY = 'soul_scripture_nav_state_v1';

  const state = {
    view: 'home',          // home | reads | book | reader | import | ask | profile
    history: [],
    books: [],
    activeBookId: null,
    activeChapterIndex: 0,
    readsFilter: 'all',    // all | sanskrit | nepali | hindi | english | bookmarked
    readsQuery: '',
    readsUploadStatus: '',
    chapterQuery: '',
    chapterQueriesByBook: {},
    smartFindResults: null,   // { bookId, query, items: [...] }
    smartFindBusy: false,
    smartFindError: '',
    showBookSummaryInline: true,
    selectedKandaKey: 'all', // 'all' or index of the Kanda header chapter
    kandaKeysByBook: {},
    readerShowEnglish: false,
    readerEnglishOnly: false,
    scrollPositions: {},   // view/book scroll offset cache so "Go Back" returns to exact position
    readerSearchOpen: false,
    readerSearchScope: 'chapter', // 'chapter' | 'book'
    readerSearchQuery: '',
    readerSearchActiveHit: 0,
    chatMessages: [],
    chatBusy: false,
    askScopeChapter: 'all',  // 'all' or numeric chapter index string
    askScopesByBook: {},
    autoSummarizeOnOpen: false,
    justImportedBookId: null,
    showExcludedImport: false,
    readerSummaryTab: 'summary', // summary | explain | none
    importDraft: null,     // { title, author, language, parsed, encodingMode, rawText, method, chapters, ocrRunning }
    fetchedModels: [],
    dailyVerseIndex: new Date().getDate() % (window.DAILY_VERSES?.length || 1)
  };

  function persistNavState() {
    try {
      const payload = {
        view: state.view === 'import' ? 'reads' : state.view,
        activeBookId: state.activeBookId,
        activeChapterIndex: state.activeChapterIndex,
        readsFilter: state.readsFilter,
        readsQuery: state.readsQuery,
        chapterQueriesByBook: state.chapterQueriesByBook,
        kandaKeysByBook: state.kandaKeysByBook,
        askScopesByBook: state.askScopesByBook,
        scrollPositions: state.scrollPositions,
        readerShowEnglish: state.readerShowEnglish,
        readerEnglishOnly: state.readerEnglishOnly,
        readerSummaryTab: state.readerSummaryTab
      };
      localStorage.setItem(NAV_STATE_KEY, JSON.stringify(payload));
    } catch (_) { /* ignore storage quota issues */ }
  }

  function restoreNavState() {
    try {
      const saved = JSON.parse(localStorage.getItem(NAV_STATE_KEY) || '{}');
      if (!saved || typeof saved !== 'object') return;
      if (saved.view) state.view = saved.view;
      if (saved.activeBookId) state.activeBookId = saved.activeBookId;
      if (typeof saved.activeChapterIndex === 'number') state.activeChapterIndex = saved.activeChapterIndex;
      if (saved.readsFilter) state.readsFilter = saved.readsFilter;
      if (typeof saved.readsQuery === 'string') state.readsQuery = saved.readsQuery;
      if (saved.chapterQueriesByBook) state.chapterQueriesByBook = saved.chapterQueriesByBook;
      if (saved.kandaKeysByBook) state.kandaKeysByBook = saved.kandaKeysByBook;
      if (saved.askScopesByBook) state.askScopesByBook = saved.askScopesByBook;
      if (saved.scrollPositions) state.scrollPositions = saved.scrollPositions;
      if (typeof saved.readerShowEnglish === 'boolean') state.readerShowEnglish = saved.readerShowEnglish;
      if (typeof saved.readerEnglishOnly === 'boolean') state.readerEnglishOnly = saved.readerEnglishOnly;
      if (saved.readerSummaryTab) state.readerSummaryTab = saved.readerSummaryTab;
      if (state.activeBookId) {
        state.chapterQuery = state.chapterQueriesByBook[state.activeBookId] || '';
        state.selectedKandaKey = state.kandaKeysByBook[state.activeBookId] || 'all';
        state.askScopeChapter = state.askScopesByBook[state.activeBookId] || 'all';
      }
    } catch (_) { /* ignore corrupt state */ }
  }

  const COVER_GRADIENTS = [
    'linear-gradient(155deg, #4b1d08 0%, #8f3709 55%, #c95817 100%)',
    'linear-gradient(155deg, #c74720 0%, #ea783f 55%, #f4b278 100%)',
    'linear-gradient(155deg, #2d3e50 0%, #4b6b82 58%, #e07b39 100%)',
    'linear-gradient(155deg, #5c2a42 0%, #9b3d5c 58%, #e07a5f 100%)',
    'linear-gradient(155deg, #2e4a3d 0%, #4e7d62 58%, #c98a3c 100%)',
    'linear-gradient(155deg, #6e3b00 0%, #b5651d 55%, #f0a850 100%)'
  ];

  // ===================== Helpers =====================
  const $ = (sel) => document.querySelector(sel);
  const esc = (str) => String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  function formatRichText(text) {
    const inline = (s) => esc(s)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.+?)\*/g, '<em>$1</em>');

    const lines = String(text || '').split('\n');
    const out = [];
    let listType = null; // 'ul' | 'ol' | null

    const closeList = () => {
      if (listType) { out.push(`</${listType}>`); listType = null; }
    };

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) {
        closeList();
        continue;
      }
      const ulMatch = line.match(/^(?:[-*•])\s+(.+)$/);
      const olMatch = line.match(/^\d+[.)]\s+(.+)$/);
      if (ulMatch) {
        if (listType !== 'ul') { closeList(); out.push('<ul>'); listType = 'ul'; }
        out.push(`<li>${inline(ulMatch[1])}</li>`);
      } else if (olMatch) {
        if (listType !== 'ol') { closeList(); out.push('<ol>'); listType = 'ol'; }
        out.push(`<li>${inline(olMatch[1])}</li>`);
      } else {
        closeList();
        out.push(`<p>${inline(line)}</p>`);
      }
    }
    closeList();
    return out.join('');
  }

  let toastTimer = null;
  function toast(msg, ms = 2800) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), ms);
  }

  function openModal(title, bodyHtml, footerHtml = '') {
    $('#modal-title').textContent = title;
    $('#modal-body').innerHTML = bodyHtml;
    const footer = $('#modal-footer');
    if (footerHtml) {
      footer.innerHTML = footerHtml;
      footer.classList.remove('hidden');
    } else {
      footer.innerHTML = '';
      footer.classList.add('hidden');
    }
    $('#modal-backdrop').classList.remove('hidden');
  }

  function closeModal() {
    $('#modal-backdrop').classList.add('hidden');
  }

  function getActiveBook() {
    return state.books.find((b) => b.id === state.activeBookId) || null;
  }

  function updateHeaderStatus() {
    const pill = $('#ai-status-pill');
    const txt = $('#ai-status-text');
    if (window.SoulAI.hasKey()) {
      const m = window.SoulAI.getSettings().model.replace(/^gemini-/, '');
      pill.classList.add('status-online');
      pill.classList.remove('status-offline');
      txt.textContent = `AI ready · ${m}`;
    } else {
      pill.classList.remove('status-online');
      pill.classList.add('status-offline');
      txt.textContent = 'Offline mode';
    }
  }

  function updateNav() {
    const navTarget = (state.view === 'book' || state.view === 'reader') ? 'reads' : state.view;
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === navTarget);
    });
  }

  function escapeRegExp(str) {
    return String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function highlightText(rawText, query) {
    const q = (query || '').trim();
    const safe = esc(rawText || '');
    if (!q || q.length < 1) return safe;
    const re = new RegExp(`(${escapeRegExp(esc(q))})`, 'gi');
    return safe.replace(re, '<mark class="search-hit">$1</mark>');
  }

  function countMatches(rawText, query) {
    const q = (query || '').trim();
    if (!q) return 0;
    const re = new RegExp(escapeRegExp(q), 'gi');
    return ((rawText || '').match(re) || []).length;
  }

  function extractMatchSnippet(rawText, query, radius = 85) {
    const text = (rawText || '').replace(/\s+/g, ' ').trim();
    const q = (query || '').trim();
    if (!q) return text.slice(0, 190);
    const idx = text.toLowerCase().indexOf(q.toLowerCase());
    if (idx === -1) return text.slice(0, 190);
    const start = Math.max(0, idx - radius);
    const end = Math.min(text.length, idx + q.length + radius);
    const prefix = start > 0 ? '…' : '';
    const suffix = end < text.length ? '…' : '';
    return prefix + text.slice(start, end) + suffix;
  }

  function scrollKeyFor(view, bookId) {
    if (view === 'book' && bookId) return `book:${bookId}`;
    if (view === 'reader' && bookId) return `reader:${bookId}:${state.activeChapterIndex}`;
    return view;
  }

  function saveCurrentScroll() {
    const key = scrollKeyFor(state.view, state.activeBookId);
    state.scrollPositions[key] = window.scrollY || window.pageYOffset || 0;
  }

  function restoreScrollTo(y) {
    const target = Math.max(0, y || 0);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        window.scrollTo({ top: target, behavior: 'instant' });
      });
    });
  }

  function getChapterLevel(ch) {
    return (ch && ch.level) || window.SoulSplitter.detectHierarchyLevel(ch?.title || '');
  }

  function navigate(view, opts = {}) {
    saveCurrentScroll();
    // Save per-book transient state before leaving
    if (state.activeBookId) {
      state.chapterQueriesByBook[state.activeBookId] = state.chapterQuery;
      state.kandaKeysByBook[state.activeBookId] = state.selectedKandaKey;
      state.askScopesByBook[state.activeBookId] = state.askScopeChapter;
    }
    if (!opts.skipHistory && state.view !== view) {
      state.history.push({ view: state.view, activeBookId: state.activeBookId, activeChapterIndex: state.activeChapterIndex });
      if (state.history.length > 20) state.history.shift();
    }
    state.view = view;
    if (opts.bookId !== undefined) {
      const bookChanged = opts.bookId !== state.activeBookId;
      state.activeBookId = opts.bookId;
      if (bookChanged && state.activeBookId) {
        state.chapterQuery = state.chapterQueriesByBook[state.activeBookId] || '';
        state.selectedKandaKey = state.kandaKeysByBook[state.activeBookId] || 'all';
        state.askScopeChapter = state.askScopesByBook[state.activeBookId] || 'all';
      }
    }
    if (opts.chapterIndex !== undefined) state.activeChapterIndex = opts.chapterIndex;
    persistNavState();
    updateNav();
    render();
    if (opts.restoreScroll) {
      const key = scrollKeyFor(state.view, state.activeBookId);
      restoreScrollTo(state.scrollPositions[key] || 0);
    } else {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }

  function goBack(fallback = 'home') {
    saveCurrentScroll();
    const prev = state.history.pop();
    if (prev) {
      state.view = prev.view;
      state.activeBookId = prev.activeBookId;
      state.activeChapterIndex = prev.activeChapterIndex;
    } else {
      state.view = fallback;
    }
    updateNav();
    render();
    const key = scrollKeyFor(state.view, state.activeBookId);
    restoreScrollTo(state.scrollPositions[key] || 0);
  }

  function langBadgeText(lang) {
    if (lang === 'sanskrit') return 'Sanskrit';
    if (lang === 'nepali') return 'Nepali';
    if (lang === 'hindi') return 'Hindi';
    return 'English';
  }

  function applyAppTheme() {
    const theme = window.SoulAI.getSettings().appTheme || 'light';
    document.body.setAttribute('data-theme', theme);
  }

  function renderBookCard(book) {
    const chCount = book.chapters ? book.chapters.length : 0;
    const progressPct = chCount > 0 ? Math.round((((book.lastChapterIndex || 0) + 1) / chCount) * 100) : 0;
    return `
      <div class="book-card-wrap">
        <button class="book-del-btn" data-delete-book="${esc(book.id)}" type="button" title="Remove book & clear its history" aria-label="Remove ${esc(book.title)}">🗑</button>
        <button class="book-card" data-open-book="${esc(book.id)}" type="button">
          <div class="book-cover" style="background: ${esc(book.coverGradient || COVER_GRADIENTS[0])}">
            <div class="book-cover-om">${esc(book.coverMark || 'ॐ')}</div>
            <div class="book-cover-title">${esc(book.title)}</div>
            <span class="book-cover-lang">${esc(langBadgeText(book.language))}</span>
          </div>
          <div class="book-meta">
            <div class="book-meta-title">${esc(book.title)}</div>
            <div class="book-meta-sub">
              <span>${chCount} ${chCount === 1 ? 'chapter' : 'chapters'}</span>
              <span>${book.isBookmarked ? '★ Saved' : `${progressPct}%`}</span>
            </div>
            <div class="progress-bar"><div class="progress-fill" style="width:${progressPct}%"></div></div>
          </div>
        </button>
      </div>
    `;
  }

  function confirmDeleteBook(book, afterView = null) {
    if (!book) return;
    openModal(
      'Remove Book & Clear History?',
      `<p style="margin:0 0 8px;">Remove <strong>${esc(book.title)}</strong> from your device?</p>
       <p style="margin:0; font-size:13px; color:var(--text-secondary);">This permanently cleans up the book, all chapter text, cached summaries/explanations, and its entire chat history from browser memory.</p>`,
      `<button class="btn btn-sm" id="db-cancel">Cancel</button><button class="btn btn-danger btn-sm" id="db-confirm">Remove &amp; Clean Up</button>`
    );
    $('#db-cancel')?.addEventListener('click', closeModal);
    $('#db-confirm')?.addEventListener('click', async () => {
      await window.SoulDB.deleteBook(book.id);
      if (state.activeBookId === book.id) {
        state.activeBookId = null;
        state.chatMessages = [];
        state.askScopeChapter = 'all';
      }
      if (state.justImportedBookId === book.id) state.justImportedBookId = null;
      state.history = state.history.filter((h) => h.activeBookId !== book.id);
      state.books = await window.SoulDB.getAllBooks();
      if (!state.activeBookId && state.books.length) state.activeBookId = state.books[0].id;
      closeModal();
      toast('Removed book, summaries & chat history');
      if (afterView) {
        navigate(afterView, { bookId: state.activeBookId, skipHistory: true });
      } else {
        render();
      }
    });
  }

  // ===================== View Renderers =====================
  function getCoverMark(title, lang) {
    const clean = (title || '').trim();
    if (clean) {
      try {
        if (typeof Intl !== 'undefined' && Intl.Segmenter) {
          const seg = new Intl.Segmenter(lang === 'english' ? 'en' : 'hi', { granularity: 'grapheme' });
          const first = [...seg.segment(clean)][0]?.segment;
          if (first) return first.toUpperCase();
        }
      } catch (_) { /* ignore */ }
      return Array.from(clean)[0];
    }
    return lang === 'sanskrit' ? 'ॐ' : lang === 'nepali' ? 'पु' : 'B';
  }

  function render() {
    updateHeaderStatus();
    const main = $('#main-content');
    main.classList.toggle('main-ask', state.view === 'ask');
    switch (state.view) {
      case 'home': renderHome(main); break;
      case 'reads': renderReads(main); break;
      case 'book': renderBook(main); break;
      case 'reader': renderReader(main); break;
      case 'import': renderImport(main); break;
      case 'ask': renderAsk(main); break;
      case 'profile': renderProfile(main); break;
      default: renderHome(main);
    }
  }

  function renderHome(main) {
    const verse = (window.DAILY_VERSES || [])[state.dailyVerseIndex] || window.DAILY_VERSES[0];
    const totalChapters = state.books.reduce((n, b) => n + (b.chapters?.length || 0), 0);
    const totalSummaries = state.books.reduce((n, b) => n + (b.chapters?.filter((c) => c.summary)?.length || 0) + (b.bookSummary ? 1 : 0), 0);
    const continueBook = state.books[0] || null;
    const recentBooks = state.books.slice(0, 6);

    main.innerHTML = `
      <div class="hero-verse">
        <div class="hero-verse-label">Daily Reflection</div>
        <div class="hero-verse-sanskrit">${esc(verse.sanskrit)}</div>
        <p class="hero-verse-translation">${esc(verse.translation)}</p>
        <div class="hero-verse-footer">
          <span class="hero-source">${esc(verse.source)}</span>
          <button class="btn btn-sm btn-soft" id="btn-next-verse" type="button">Next verse ↻</button>
        </div>
      </div>

      <div class="stats-row">
        <div class="stat-card">
          <div class="stat-value">${state.books.length}</div>
          <div class="stat-label">Books</div>
        </div>
        <div class="stat-card">
          <div class="stat-value">${totalChapters}</div>
          <div class="stat-label">Chapters</div>
        </div>
        <div class="stat-card">
          <div class="stat-value">${totalSummaries}</div>
          <div class="stat-label">Summaries</div>
        </div>
      </div>

      ${continueBook ? `
        <div class="card card-warm" style="margin-bottom: 16px;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap;">
            <div style="flex:1; min-width:180px;">
              <div style="font-size:11px; font-weight:800; color:var(--brand-dark); text-transform:uppercase; letter-spacing:.06em;">Continue Reading</div>
              <div style="font-family:var(--font-dev); font-size:16px; font-weight:800; margin-top:3px;">${esc(continueBook.title)}</div>
              <div style="font-family:var(--font-dev); font-size:12.5px; color:var(--text-secondary); margin-top:2px;">
                ${esc(continueBook.chapters?.[continueBook.lastChapterIndex || 0]?.title || '')}
              </div>
            </div>
            <button class="btn btn-primary btn-sm" id="btn-continue-read" type="button">Resume →</button>
          </div>
        </div>
      ` : ''}

      <div class="inline-flex-wrap" style="margin-bottom: 6px;">
        <button class="btn btn-soft" id="home-go-import" type="button" style="flex:1;">+ Import Nepali / Sanskrit Book</button>
        <button class="btn" id="home-go-ask" type="button">Ask a Book</button>
      </div>

      <div class="section-head">
        <h2 class="section-title">Your Library</h2>
        <button class="link-btn" id="home-see-all" type="button">See all (${state.books.length})</button>
      </div>
      <div class="book-grid">
        ${recentBooks.map(renderBookCard).join('')}
      </div>
    `;

    $('#btn-next-verse')?.addEventListener('click', () => {
      state.dailyVerseIndex = (state.dailyVerseIndex + 1) % window.DAILY_VERSES.length;
      renderHome(main);
    });
    $('#btn-continue-read')?.addEventListener('click', () => {
      navigate('reader', { bookId: continueBook.id, chapterIndex: continueBook.lastChapterIndex || 0 });
    });
    $('#home-go-import')?.addEventListener('click', () => navigate('import'));
    $('#home-go-ask')?.addEventListener('click', () => navigate('ask', { bookId: continueBook?.id || null }));
    $('#home-see-all')?.addEventListener('click', () => navigate('reads'));
    bindBookCards(main);
  }

  function renderReads(main) {
    const q = state.readsQuery.trim().toLowerCase();
    const filtered = state.books.filter((b) => {
      if (state.readsFilter === 'bookmarked' && !b.isBookmarked) return false;
      if (['sanskrit', 'nepali', 'hindi', 'english'].includes(state.readsFilter) && b.language !== state.readsFilter) return false;
      if (!q) return true;
      return `${b.title} ${b.author || ''} ${b.description || ''}`.toLowerCase().includes(q);
    });

    main.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px; flex-wrap:wrap; margin-bottom:12px;">
        <div>
          <h1 class="page-title">Reads</h1>
          <p class="page-subtitle">All your books stored privately on this device (${state.books.length} total).</p>
        </div>
        <div class="inline-flex-wrap" style="gap:6px;">
          <input id="reads-file-input" type="file" accept=".pdf,.epub,.docx,.txt,.md" hidden />
          <button class="btn btn-primary btn-sm" id="reads-add-book" type="button">+ Import Book</button>
          <button class="btn btn-sm" id="reads-paste-tool" type="button" title="Paste text, OCR, or adjust splits">Paste / Tools</button>
        </div>
      </div>

      ${state.readsUploadStatus ? `
        <div class="alert alert-info" style="display:flex; align-items:center; gap:8px; margin-bottom:12px;">
          <span class="spinner spinner-dark"></span>
          <span>${esc(state.readsUploadStatus)}</span>
        </div>
      ` : ''}

      <input id="reads-search" class="input" type="search" placeholder="Search books by title or author..." value="${esc(state.readsQuery)}" />

      <div class="chip-row">
        ${['all', 'sanskrit', 'nepali', 'hindi', 'english', 'bookmarked'].map((f) => `
          <button class="chip ${state.readsFilter === f ? 'active' : ''}" data-filter="${f}" type="button">
            ${f === 'all' ? 'All' : f === 'bookmarked' ? '★ Saved' : langBadgeText(f)}
          </button>
        `).join('')}
      </div>

      ${filtered.length
        ? `<div class="book-grid">${filtered.map(renderBookCard).join('')}</div>`
        : `<div class="empty-state">
            <div class="empty-state-icon">📚</div>
            <div>No books match this filter yet.</div>
            <button class="btn btn-soft btn-sm" style="margin-top:12px;" id="empty-import-btn" type="button">Upload PDF / EPUB / DOCX</button>
          </div>`
      }
    `;

    // Direct upload right inside Reads — auto-saves and opens the book immediately!
    const triggerDirectUpload = () => $('#reads-file-input')?.click();
    $('#reads-add-book')?.addEventListener('click', triggerDirectUpload);
    $('#empty-import-btn')?.addEventListener('click', triggerDirectUpload);
    $('#reads-paste-tool')?.addEventListener('click', () => navigate('import'));

    $('#reads-file-input')?.addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      state.readsUploadStatus = `Reading "${file.name}"...`;
      renderReads(main);
      try {
        const parsed = await window.SoulParser.parseFile(file, (p, total) => {
          state.readsUploadStatus = `Extracting page ${p} of ${total} from "${file.name}"...`;
          renderReads(main);
        });
        state.readsUploadStatus = '';

        // If scanned PDF or legacy Preeti font, smoothly hand off to Import review screen for OCR/encoding
        if (parsed.isScanned || parsed.isLegacyFont) {
          initDraftFromParsed(parsed);
          navigate('import');
          toast(parsed.isScanned ? 'Scanned PDF — run Vision OCR to extract text' : 'Legacy Nepali font detected — check encoding preview', 4000);
          return;
        }

        // Standard digital book: auto-split, auto-save straight to library, and open immediately!
        const split = window.SoulSplitter.autoSplit(parsed, undefined, parsed.language);
        const kept = split.chapters.filter((c) => c.included !== false);
        const excluded = split.chapters.filter((c) => c.included === false);
        const finalChapters = kept.length ? kept : split.chapters;
        const id = `book-${Date.now()}`;
        const newBook = {
          id,
          title: parsed.title || file.name.replace(/\.[^.]+$/, ''),
          author: 'Personal Library',
          language: parsed.language,
          coverGradient: COVER_GRADIENTS[state.books.length % COVER_GRADIENTS.length],
          coverMark: getCoverMark(parsed.title, parsed.language),
          description: `Imported ${parsed.format.toUpperCase()} (${finalChapters.length} chapters).`,
          source: 'imported',
          isBookmarked: false,
          createdAt: Date.now(),
          lastOpenedAt: Date.now(),
          lastChapterIndex: 0,
          excludedCount: excluded.length,
          chapters: finalChapters.map((c, idx) => ({
            index: idx,
            title: (c.title || '').trim() || `Chapter ${idx + 1}`,
            level: c.level || window.SoulSplitter.detectHierarchyLevel(c.title),
            content: c.content
          }))
        };
        await window.SoulDB.saveBook(newBook);
        state.books = await window.SoulDB.getAllBooks();
        state.justImportedBookId = id;
        state.chapterQuery = '';
        state.selectedKandaKey = 'all';
        toast(`Added "${newBook.title}" (${newBook.chapters.length} chapters) to your library!`, 3600);
        // Optional silent Google Drive backup (original file + library JSON) when connected
        if (window.SoulDrive && window.SoulDrive.isConnected() && window.SoulDrive.getConfig().autoSync) {
          (async () => {
            try {
              await window.SoulDrive.uploadOriginalBookFile(file);
              await window.SoulDrive.syncLibraryToDrive();
              toast(`Synced "${file.name}" to Google Drive`);
            } catch (err) {
              toast(`Drive sync skipped: ${err.message}`, 4000);
            }
          })();
        }
        navigate('book', { bookId: id });
      } catch (err) {
        state.readsUploadStatus = '';
        toast(`Could not read file: ${err.message}`, 4500);
        renderReads(main);
      }
    });

    $('#reads-search')?.addEventListener('input', (e) => {
      state.readsQuery = e.target.value;
      persistNavState();
      renderReads(main);
      const inp = $('#reads-search');
      if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    });
    main.querySelectorAll('[data-filter]').forEach((chip) => {
      chip.addEventListener('click', () => {
        state.readsFilter = chip.dataset.filter;
        persistNavState();
        renderReads(main);
      });
    });
    bindBookCards(main);
  }

  function bindBookCards(container) {
    container.querySelectorAll('[data-open-book]').forEach((card) => {
      card.addEventListener('click', async () => {
        const id = card.dataset.openBook;
        const book = state.books.find((b) => b.id === id);
        if (book) {
          book.lastOpenedAt = Date.now();
          await window.SoulDB.saveBook(book);
        }
        state.chapterQuery = '';
        state.selectedKandaKey = 'all';
        navigate('book', { bookId: id });
      });
    });
    container.querySelectorAll('[data-delete-book]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const book = state.books.find((b) => b.id === btn.dataset.deleteBook);
        confirmDeleteBook(book);
      });
    });
  }

  function renderBook(main) {
    const book = getActiveBook();
    if (!book) {
      navigate('reads', { skipHistory: true });
      return;
    }

    const q = state.chapterQuery.trim();
    const qLow = q.toLowerCase();
    const allChapters = book.chapters || [];
    // Unified hierarchy categorization across all books (shows Kanda groups when present,
    // or a clean flat alternating-tint list when a book has only chapters)
    const normalizedLevels = window.SoulSplitter.normalizeBookHierarchy(
      allChapters.map((c) => ({ ...c })),
      book.language
    );
    const levels = normalizedLevels.map((c) => c.level || 'chapter');
    const hasKandas = levels.includes('kanda');
    const hasSubchapters = levels.includes('subchapter');

    // Helper to render one chapter card row
    const renderChapterRow = ({ ch, level, hits }, insideKanda = false) => `
      <div class="chapter-row-card level-${level} ${insideKanda && level === 'subchapter' ? 'under-kanda' : ''}">
        <button class="chapter-row-main" data-open-chapter="${ch.index}" type="button">
          <div class="chapter-row-top">
            <span class="chapter-row-title">${q ? highlightText(ch.title, q) : esc(ch.title)}</span>
            <span class="chapter-row-badges">
              ${level === 'kanda' ? '<span class="badge badge-kanda">Kanda / Part</span>' : ''}
              ${level === 'subchapter' ? '<span class="badge badge-subchapter">Sub-chapter</span>' : ''}
              ${q && hits > 0 ? `<span class="badge badge-brand">${hits} ${hits === 1 ? 'match' : 'matches'}</span>` : ''}
              ${ch.summary ? '<span class="badge badge-success">Summarized</span>' : ''}
              ${ch.englishTranslation ? '<span class="badge badge-brand">EN</span>' : ''}
              ${book.lastChapterIndex === ch.index ? '<span class="badge badge-brand">Last read</span>' : ''}
            </span>
          </div>
          ${q
            ? `<p class="search-snippet">${highlightText(extractMatchSnippet(ch.content, q), q)}</p>`
            : `<p class="chapter-row-snippet">${esc((ch.content || '').replace(/\s+/g, ' ').slice(0, 190))}</p>`}
        </button>
        <div class="chapter-row-footer">
          <span class="help-text" style="margin:0;">${window.SoulSplitter.levelLabel(level)} ${ch.index + 1} · ~${Math.max(1, Math.round((ch.content || '').length / 6))} words</span>
          <div class="inline-flex-wrap" style="gap:6px;">
            <button class="btn btn-sm" data-open-chapter="${ch.index}" type="button">Read</button>
            <button class="btn btn-soft btn-sm" data-summarize-chapter="${ch.index}" type="button">${ch.summary ? 'View Summary' : '✨ Summarize'}</button>
          </div>
        </div>
      </div>
    `;

    // Build Kanda enclosure groups when the book actually has Kandas/Parts
    const kandaGroups = [];
    if (hasKandas) {
      let currentGroup = null;
      allChapters.forEach((ch, i) => {
        const level = levels[i];
        const hits = q ? countMatches(`${ch.title}\n${ch.content}`, q) : 0;
        const item = { ch, level, hits };
        if (level === 'kanda') {
          currentGroup = { key: String(ch.index), kandaItem: item, children: [], palette: kandaGroups.length % 4 };
          kandaGroups.push(currentGroup);
        } else if (currentGroup) {
          currentGroup.children.push(item);
        } else {
          // Chapters appearing before the first Kanda
          currentGroup = { key: 'intro', kandaItem: null, children: [item], palette: 0 };
          kandaGroups.push(currentGroup);
        }
      });
    }

    // Validate selectedKandaKey belongs to this book
    if (state.selectedKandaKey !== 'all' && !kandaGroups.some((g) => g.key === state.selectedKandaKey)) {
      state.selectedKandaKey = 'all';
    }

    const decorated = allChapters.map((ch, i) => ({
      ch,
      level: levels[i],
      hits: q ? countMatches(`${ch.title}\n${ch.content}`, q) : 0
    }));
    const filteredFlat = q
      ? decorated.filter(({ ch, hits }) => hits > 0 || `${ch.title} ${ch.content}`.toLowerCase().includes(qLow))
      : decorated;
    const totalBookHits = filteredFlat.reduce((n, item) => n + item.hits, 0);

    // Determine what list HTML to render
    let listHtml = '';
    if (hasKandas && !q) {
      const visibleGroups = state.selectedKandaKey === 'all'
        ? kandaGroups
        : kandaGroups.filter((g) => g.key === state.selectedKandaKey);

      listHtml = visibleGroups.map((g) => `
        <section class="kanda-group kanda-palette-${g.palette}">
          ${g.kandaItem ? `
            <div class="kanda-group-header">
              <h3 class="kanda-group-title">
                <span class="badge badge-kanda">Kanda ${kandaGroups.filter((x) => x.kandaItem).indexOf(g) + 1}</span>
                <span>${esc(g.kandaItem.ch.title)}</span>
              </h3>
              <span class="kanda-group-meta">${g.children.length} ${g.children.length === 1 ? 'chapter' : 'chapters'} inside</span>
            </div>
            ${renderChapterRow(g.kandaItem, true)}
          ` : `
            <div class="kanda-group-header">
              <h3 class="kanda-group-title">Opening Chapters</h3>
              <span class="kanda-group-meta">${g.children.length} ${g.children.length === 1 ? 'chapter' : 'chapters'}</span>
            </div>
          `}
          ${g.children.map((item) => renderChapterRow(item, true)).join('')}
        </section>
      `).join('');
    } else {
      // Book with ONLY chapters (or active search results): clean flat list!
      listHtml = filteredFlat.length
        ? filteredFlat.map((item) => renderChapterRow(item, false)).join('')
        : `<div class="empty-state">No chapters matched "${esc(state.chapterQuery)}".</div>`;
    }

    main.innerHTML = `
      <button class="go-back" id="book-back" type="button">← Go Back</button>

      <div class="book-header">
        <div class="book-header-info">
          <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:6px;">
            <span class="badge badge-brand">${esc(langBadgeText(book.language))}</span>
            <span class="badge">${book.chapters.length} ${hasKandas ? 'sections' : 'chapters'}</span>
            ${book.source === 'imported' ? '<span class="badge badge-success">Imported</span>' : '<span class="badge">Sample</span>'}
          </div>
          <h1 class="book-header-title">${esc(book.title)}</h1>
          <p class="book-header-sub">Select a chapter to read, or tap <strong>Ask this book</strong> below.</p>
        </div>
        <div class="book-thumb" style="background: ${esc(book.coverGradient || COVER_GRADIENTS[0])}">
          <div class="book-cover-om">${esc(book.coverMark || 'ॐ')}</div>
          <div class="book-cover-title">${esc(book.title)}</div>
        </div>
      </div>

      <div class="inline-flex-wrap" style="margin-bottom: 14px;">
        <button class="btn btn-soft btn-sm" id="btn-book-summary" type="button">
          ${book.bookSummary ? (state.showBookSummaryInline ? 'Hide Book Summary' : 'View Book Summary') : 'Summarize Whole Book'}
        </button>
        <button class="btn btn-sm" id="btn-bookmark-book" type="button">
          ${book.isBookmarked ? '★ Bookmarked' : '☆ Bookmark'}
        </button>
        <button class="btn btn-sm" id="btn-edit-book-meta" type="button">Edit Details</button>
        <button class="btn btn-sm btn-danger" id="btn-delete-book" type="button">Delete</button>
      </div>

      ${book.bookSummary && state.showBookSummaryInline ? `
        <div id="book-summary-inline" class="reader-summary-box" style="margin-top:0;">
          <div class="reader-summary-head">
            <span>Whole Book Summary (Cached)</span>
            <div style="display:flex; gap:10px;">
              <button class="link-btn" id="btn-regen-book-summary" type="button" style="padding:0;font-size:11.5px;">Regenerate</button>
              <button class="link-btn" id="btn-hide-book-summary" type="button" style="padding:0;font-size:11.5px;color:var(--text-muted);">Hide</button>
            </div>
          </div>
          <div class="formatted-text">${formatRichText(book.bookSummary)}</div>
        </div>
      ` : ''}

      ${state.justImportedBookId === book.id ? `
        <div class="alert alert-success" style="margin-bottom:14px;">
          <strong>Book saved with ${book.chapters.length} chapters!</strong> Tap <strong>Read</strong> or <strong>✨ Summarize</strong> on any chapter below to try it out right away.
        </div>
      ` : ''}

      ${hasKandas && !q ? `
        <div class="kanda-filter-bar">
          <label for="kanda-select">Kanda:</label>
          <select id="kanda-select" class="select">
            <option value="all" ${state.selectedKandaKey === 'all' ? 'selected' : ''}>All Kandas (${kandaGroups.filter((g) => g.kandaItem).length})</option>
            ${kandaGroups.map((g) => `
              <option value="${esc(g.key)}" ${state.selectedKandaKey === g.key ? 'selected' : ''}>
                ${esc(g.kandaItem ? g.kandaItem.ch.title : 'Opening Chapters')} (${g.children.length + (g.kandaItem ? 1 : 0)})
              </option>
            `).join('')}
          </select>
        </div>
      ` : ''}

      <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap; margin-bottom:6px;">
        <input id="chapter-search" class="input" type="search" style="flex:1; min-width:200px;" placeholder="🔍 Exact word OR describe a scene (e.g. supernakha talking to raavan)..." value="${esc(state.chapterQuery)}" />
        <button class="btn btn-soft btn-sm" id="btn-smart-find" type="button" style="white-space:nowrap;" ${state.smartFindBusy ? 'disabled' : ''}>
          ${state.smartFindBusy ? '<span class="spinner spinner-dark"></span> Finding...' : '✨ Smart Find'}
        </button>
        ${q ? `<button class="btn btn-sm" id="btn-clear-book-search" type="button">Clear</button>` : ''}
      </div>
      <div class="help-text" style="margin:0 0 10px;">
        Typing filters exact words locally (<strong>0 tokens</strong>). Tap <strong>✨ Smart Find</strong> for AI scene/cross-language search (1 small call on your free tier).
      </div>

      ${state.smartFindError ? `<div class="alert alert-warning" style="margin-bottom:12px;">${esc(state.smartFindError)}</div>` : ''}

      ${state.smartFindResults && state.smartFindResults.bookId === book.id && state.smartFindResults.query === q && q ? `
        <div class="smart-find-box">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
            <strong style="font-size:13.5px; color:var(--brand-dark);">✨ Smart Find matches for "${esc(q)}"</strong>
            <button class="link-btn" id="btn-close-smart-find" type="button" style="padding:0; font-size:12px;">Dismiss</button>
          </div>
          ${state.smartFindResults.items.length ? state.smartFindResults.items.map((item) => `
            <div class="smart-find-item">
              <div class="smart-find-item-head">
                <span style="font-family:var(--font-dev); font-weight:800; font-size:14px;">${esc(item.chapter.title)}</span>
                <span class="badge ${item.confidence === 'high' ? 'badge-success' : 'badge-brand'}">${item.confidence === 'high' ? 'Strong match' : 'Possible match'}</span>
              </div>
              <p class="smart-find-reason">${esc(item.reason)}</p>
              <div class="inline-flex-wrap" style="gap:6px;">
                <button class="btn btn-primary btn-sm" data-sf-read="${item.chapterIndex}" type="button">Read Chapter →</button>
                <button class="btn btn-sm" data-sf-ask="${item.chapterIndex}" type="button">Ask This Chapter</button>
              </div>
            </div>
          `).join('') : `<p class="help-text" style="margin:6px 0 0;">No matching scene found in this book. Try simpler keywords or summarizing chapters first.</p>`}
        </div>
      ` : ''}

      ${q ? `<div class="help-text" style="margin:0 0 10px;">Exact word search: <strong>${totalBookHits}</strong> ${totalBookHits === 1 ? 'match' : 'matches'} across <strong>${filteredFlat.length}</strong> ${filteredFlat.length === 1 ? 'chapter' : 'chapters'}.</div>` : ''}

      ${hasSubchapters && !hasKandas && !q ? `
        <div class="hierarchy-legend">
          <span><span class="legend-dot" style="background:#ffb894;"></span>Chapter</span>
          <span><span class="legend-dot" style="background:#2b7a8b;"></span>Sub-chapter</span>
        </div>
      ` : ''}

      <div class="chapter-list">
        ${listHtml}
      </div>

      <div class="fab-bar">
        <button class="fab-btn" id="fab-ask-book" type="button">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 12a8 8 0 01-8 8H6l-3 2v-6a8 8 0 1118-4z"/></svg>
          Read whole book / Ask
        </button>
      </div>
    `;

    $('#book-back')?.addEventListener('click', () => navigate('reads', { restoreScroll: true }));
    $('#fab-ask-book')?.addEventListener('click', () => openAskForBook(book.id));
    $('#kanda-select')?.addEventListener('change', (e) => {
      state.selectedKandaKey = e.target.value;
      if (state.activeBookId) state.kandaKeysByBook[state.activeBookId] = state.selectedKandaKey;
      persistNavState();
      renderBook(main);
    });
    $('#btn-clear-book-search')?.addEventListener('click', () => {
      state.chapterQuery = '';
      state.smartFindError = '';
      state.smartFindResults = null;
      renderBook(main);
    });
    $('#btn-close-smart-find')?.addEventListener('click', () => {
      state.smartFindResults = null;
      renderBook(main);
    });
    const runSmartFind = async () => {
      const query = (state.chapterQuery || '').trim();
      if (!query) return toast('Type a scene or question first (e.g. "supernakha talking to raavan").');
      // Return cached in-memory result to avoid spending extra tokens
      if (state.smartFindResults && state.smartFindResults.bookId === book.id && state.smartFindResults.query === query) {
        return;
      }
      state.smartFindBusy = true;
      state.smartFindError = '';
      renderBook(main);
      try {
        const items = await window.SoulAI.smartFindChapters(book, query, 5);
        state.smartFindResults = { bookId: book.id, query, items };
        if (!items.length) toast('No matching scene found in this book.');
      } catch (err) {
        state.smartFindError = err.message;
      }
      state.smartFindBusy = false;
      renderBook(main);
    };
    $('#btn-smart-find')?.addEventListener('click', runSmartFind);
    $('#chapter-search')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && state.chapterQuery.trim()) {
        e.preventDefault();
        runSmartFind();
      }
    });
    main.querySelectorAll('[data-sf-read]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const idx = Number(btn.dataset.sfRead);
        book.lastChapterIndex = idx;
        book.lastOpenedAt = Date.now();
        await window.SoulDB.saveBook(book);
        state.readerSearchOpen = false;
        state.readerSummaryTab = 'summary';
        navigate('reader', { bookId: book.id, chapterIndex: idx });
      });
    });
    main.querySelectorAll('[data-sf-ask]').forEach((btn) => {
      btn.addEventListener('click', () => openAskForBook(book.id, Number(btn.dataset.sfAsk)));
    });
    $('#chapter-search')?.addEventListener('input', (e) => {
      state.chapterQuery = e.target.value;
      state.smartFindError = '';
      renderBook(main);
      const inp = $('#chapter-search');
      if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    });
    main.querySelectorAll('[data-open-chapter]').forEach((row) => {
      row.addEventListener('click', async () => {
        const idx = Number(row.dataset.openChapter);
        book.lastChapterIndex = idx;
        book.lastOpenedAt = Date.now();
        await window.SoulDB.saveBook(book);
        state.justImportedBookId = null;
        state.autoSummarizeOnOpen = false;
        state.readerSummaryTab = 'summary';
        if (state.chapterQuery.trim()) {
          state.readerSearchOpen = true;
          state.readerSearchScope = 'chapter';
          state.readerSearchQuery = state.chapterQuery.trim();
          state.readerSearchActiveHit = 0;
        } else {
          state.readerSearchOpen = false;
          state.readerSearchQuery = '';
        }
        navigate('reader', { bookId: book.id, chapterIndex: idx });
      });
    });
    main.querySelectorAll('[data-summarize-chapter]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const idx = Number(btn.dataset.summarizeChapter);
        book.lastChapterIndex = idx;
        book.lastOpenedAt = Date.now();
        await window.SoulDB.saveBook(book);
        state.justImportedBookId = null;
        state.autoSummarizeOnOpen = true;
        state.readerSummaryTab = 'summary';
        state.readerSearchOpen = false;
        navigate('reader', { bookId: book.id, chapterIndex: idx });
      });
    });

    const generateBookSummary = async (force = false) => {
      // Never pop a modal over the reading page — toggle & scroll smoothly inline instead!
      if (book.bookSummary && !force) {
        state.showBookSummaryInline = !state.showBookSummaryInline;
        renderBook(main);
        if (state.showBookSummaryInline) {
          requestAnimationFrame(() => $('#book-summary-inline')?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
        }
        return;
      }
      const btn = $('#btn-book-summary');
      if (btn) { btn.disabled = true; btn.innerHTML = `<span class="spinner spinner-dark"></span> Summarizing...`; }
      try {
        const summary = await window.SoulAI.summarizeBook(book, (done, total) => {
          if (btn) btn.innerHTML = `<span class="spinner spinner-dark"></span> Ch. ${done}/${total}...`;
        });
        book.bookSummary = summary;
        state.showBookSummaryInline = true;
        await window.SoulDB.saveBook(book);
        toast('Book summary saved on this device!');
        renderBook(main);
      } catch (err) {
        toast(`Error: ${err.message}`, 4500);
        renderBook(main);
      }
    };

    $('#btn-book-summary')?.addEventListener('click', () => generateBookSummary(false));
    $('#btn-regen-book-summary')?.addEventListener('click', () => generateBookSummary(true));
    $('#btn-hide-book-summary')?.addEventListener('click', () => {
      state.showBookSummaryInline = false;
      renderBook(main);
    });

    $('#btn-bookmark-book')?.addEventListener('click', async () => {
      book.isBookmarked = !book.isBookmarked;
      await window.SoulDB.saveBook(book);
      toast(book.isBookmarked ? 'Added to saved books' : 'Removed bookmark');
      renderBook(main);
    });

    $('#btn-edit-book-meta')?.addEventListener('click', () => {
      openModal('Edit Book Details', `
        <div class="field"><label>Title</label><input id="eb-title" class="input" value="${esc(book.title)}" /></div>
        <div class="field"><label>Author</label><input id="eb-author" class="input" value="${esc(book.author || '')}" /></div>
        <div class="field"><label>Language</label>
          <select id="eb-lang" class="select">
            <option value="nepali" ${book.language === 'nepali' ? 'selected' : ''}>Nepali (नेपाली)</option>
            <option value="sanskrit" ${book.language === 'sanskrit' ? 'selected' : ''}>Sanskrit (संस्कृत)</option>
            <option value="hindi" ${book.language === 'hindi' ? 'selected' : ''}>Hindi (हिन्दी)</option>
            <option value="english" ${book.language === 'english' ? 'selected' : ''}>English</option>
          </select>
        </div>
      `, `<button class="btn btn-sm" id="eb-cancel">Cancel</button><button class="btn btn-primary btn-sm" id="eb-save">Save Changes</button>`);
      $('#eb-cancel')?.addEventListener('click', closeModal);
      $('#eb-save')?.addEventListener('click', async () => {
        book.title = $('#eb-title').value.trim() || book.title;
        book.author = $('#eb-author').value.trim();
        book.language = $('#eb-lang').value;
        await window.SoulDB.saveBook(book);
        closeModal();
        toast('Book updated');
        renderBook(main);
      });
    });

    $('#btn-delete-book')?.addEventListener('click', () => confirmDeleteBook(book, 'reads'));
  }

  function renderReader(main) {
    const book = getActiveBook();
    if (!book || !book.chapters.length) {
      navigate('reads', { skipHistory: true });
      return;
    }
    const idx = Math.max(0, Math.min(state.activeChapterIndex, book.chapters.length - 1));
    const ch = book.chapters[idx];
    const settings = window.SoulAI.getSettings();
    document.documentElement.style.setProperty('--reader-font-size', `${settings.readerFontSize}px`);

    const activeBox = state.readerSummaryTab === 'explain' && ch.explanation
      ? { label: 'Simple Explanation (Cached)', text: ch.explanation, type: 'explain' }
      : ch.summary && state.readerSummaryTab !== 'none'
        ? { label: 'Chapter Summary (Cached)', text: ch.summary, type: 'summary' }
        : null;

    const rsQuery = state.readerSearchQuery.trim();
    const chLevel = getChapterLevel(ch);
    const chHitCount = rsQuery ? countMatches(ch.content, rsQuery) : 0;
    const bookSearchResults = (state.readerSearchOpen && state.readerSearchScope === 'book' && rsQuery)
      ? book.chapters
          .map((c) => ({ ch: c, hits: countMatches(`${c.title}\n${c.content}`, rsQuery) }))
          .filter((r) => r.hits > 0)
      : [];

    const isNonEnglish = book.language !== 'english' || /[\u0900-\u097F]/.test((ch.content || '').slice(0, 1500));
    const showEnBox = isNonEnglish && ch.englishTranslation && state.readerShowEnglish;
    const hideOriginal = showEnBox && state.readerEnglishOnly;

    const renderedBody = (state.readerSearchOpen && rsQuery && state.readerSearchScope === 'chapter')
      ? highlightText(ch.content, rsQuery)
      : esc(ch.content);

    const wordCount = Math.max(1, (ch.content || '').trim().split(/\s+/).filter(Boolean).length);
    const readMins = Math.max(1, Math.round(wordCount / 180));
    const progressPct = Math.round(((idx + 1) / book.chapters.length) * 100);
    const prevCh = idx > 0 ? book.chapters[idx - 1] : null;
    const nextCh = idx < book.chapters.length - 1 ? book.chapters[idx + 1] : null;

    main.innerHTML = `
      <button class="go-back" id="reader-back" type="button">← Back to ${esc(book.title)}</button>

      <article class="reader-shell theme-${esc(settings.readerTheme)}">
        <div class="reader-progress-track" aria-hidden="true">
          <div class="reader-progress-fill" style="width:${progressPct}%"></div>
        </div>

        <div class="reader-inner">
          <div class="reader-toolbar">
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <span class="reader-eyebrow">${esc(window.SoulSplitter.levelLabel(chLevel))} ${idx + 1} of ${book.chapters.length}</span>
              ${chLevel === 'kanda' ? '<span class="badge badge-kanda">Kanda / Part</span>' : ''}
              ${chLevel === 'subchapter' ? '<span class="badge badge-subchapter">Sub-chapter</span>' : ''}
            </div>
            <div class="reader-tool-group">
              <button class="reader-tool-btn ${state.readerSearchOpen ? 'active' : ''}" id="r-search-toggle" type="button" title="Search in chapter or whole book">🔍</button>
              <button class="reader-tool-btn" id="r-font-dec" type="button" title="Smaller text">A−</button>
              <button class="reader-tool-btn" id="r-font-inc" type="button" title="Larger text">A+</button>
              <button class="reader-tool-btn" id="r-theme" type="button" title="Switch Light / Dark mode">
                ${settings.readerTheme === 'dark' ? '🌙 Dark' : '☀ Light'}
              </button>
              <button class="reader-tool-btn" id="r-edit-ch" type="button" title="Edit chapter text">Edit</button>
            </div>
          </div>

          ${state.readerSearchOpen ? `
            <div class="reader-search-panel">
              <div class="reader-search-row">
                <input id="r-search-input" class="input" type="search" placeholder="Find word, verse, or phrase..." value="${esc(state.readerSearchQuery)}" />
                <button class="chip ${state.readerSearchScope === 'chapter' ? 'active' : ''}" id="r-scope-ch" type="button">This chapter</button>
                <button class="chip ${state.readerSearchScope === 'book' ? 'active' : ''}" id="r-scope-book" type="button">Whole book</button>
                <button class="icon-btn" id="r-search-close" type="button" title="Close search">✕</button>
              </div>
              ${state.readerSearchScope === 'chapter' && rsQuery ? `
                <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-top:8px; font-size:12px;">
                  <span>${chHitCount > 0 ? `Match <strong>${Math.min(state.readerSearchActiveHit + 1, chHitCount)}</strong> of <strong>${chHitCount}</strong> in this chapter` : 'No matches in this chapter'}</span>
                  ${chHitCount > 1 ? `
                    <div style="display:flex; gap:5px;">
                      <button class="btn btn-sm" id="r-hit-prev" type="button">↑ Prev</button>
                      <button class="btn btn-sm" id="r-hit-next" type="button">↓ Next</button>
                    </div>
                  ` : ''}
                </div>
              ` : ''}
              ${state.readerSearchScope === 'book' && rsQuery ? `
                <div class="reader-search-results">
                  ${bookSearchResults.length
                    ? bookSearchResults.map(({ ch: rc, hits }) => `
                        <button class="search-result-item" data-jump-search-ch="${rc.index}" type="button">
                          <div class="search-result-title">
                            <span>${highlightText(rc.title, rsQuery)}</span>
                            <span class="badge badge-brand">${hits} ${hits === 1 ? 'hit' : 'hits'}</span>
                          </div>
                          <div>${highlightText(extractMatchSnippet(rc.content, rsQuery, 65), rsQuery)}</div>
                        </button>
                      `).join('')
                    : `<div class="help-text" style="margin:4px 0 0;">No matches found anywhere in this book.</div>`}
                </div>
              ` : ''}
            </div>
          ` : ''}

          <div class="reader-hero">
            <h1 class="reader-title">${esc(ch.title)}</h1>
            <div class="reader-meta-line">
              <span>${esc(book.title)}</span>
              <span>·</span>
              <span>${wordCount} words</span>
              <span>·</span>
              <span>~${readMins} min read</span>
            </div>
          </div>

          <div class="reader-ai-bar">
            <button class="btn btn-primary btn-sm" id="btn-ch-summarize" type="button">✨ Summary</button>
            ${isNonEnglish ? `
              <button class="btn btn-soft btn-sm" id="btn-ch-translate-en" type="button">
                ${ch.englishTranslation ? '🌐 English' : '🌐 Convert to English'}
              </button>
            ` : ''}
            <button class="btn btn-sm" id="btn-ch-explain" type="button">Explain</button>
            <button class="btn btn-sm" id="btn-ch-ask" type="button">💬 Ask Ch. ${idx + 1}</button>
          </div>

          ${showEnBox ? `
            <div class="translation-box">
              <div class="reader-summary-head" style="color:#1a5866;">
                <span>🌐 Modern English Translation (Cached)</span>
                <div style="display:flex; gap:10px; align-items:center;">
                  <button class="link-btn" id="btn-en-mode" type="button" style="padding:0; font-size:11.5px; color:#1a5866;">
                    ${state.readerEnglishOnly ? 'Show Original Too' : 'English Only'}
                  </button>
                  <button class="link-btn" id="btn-en-regen" type="button" style="padding:0; font-size:11.5px;">Regenerate</button>
                  <button class="link-btn" id="btn-en-hide" type="button" style="padding:0; font-size:11.5px; color:var(--text-muted);">Hide</button>
                </div>
              </div>
              <div class="formatted-text">${formatRichText(ch.englishTranslation)}</div>
            </div>
          ` : ''}

          ${activeBox ? `
            <div class="reader-summary-box">
              <div class="reader-summary-head">
                <span>${esc(activeBox.label)}</span>
                <div style="display:flex; gap:10px;">
                  <button class="link-btn" id="btn-ch-regen" type="button" style="padding:0; font-size:11.5px;">Regenerate</button>
                  <button class="link-btn" id="btn-ch-hide" type="button" style="padding:0; font-size:11.5px; color:var(--text-muted);">Hide</button>
                </div>
              </div>
              <div class="formatted-text">${formatRichText(activeBox.text)}</div>
            </div>
          ` : ''}

          <div class="reader-ornament" aria-hidden="true">✦</div>

          ${hideOriginal ? '' : `<div id="reader-body-text" class="reader-body">${renderedBody}</div>`}

          <div class="reader-nav">
            <button class="reader-nav-card" id="r-prev" type="button" ${prevCh ? '' : 'disabled'}>
              <span class="reader-nav-dir">← Previous</span>
              <span class="reader-nav-title">${prevCh ? esc(prevCh.title) : 'Beginning of book'}</span>
            </button>
            <button class="reader-nav-card next" id="r-next" type="button" ${nextCh ? '' : 'disabled'}>
              <span class="reader-nav-dir">Next →</span>
              <span class="reader-nav-title">${nextCh ? esc(nextCh.title) : 'End of book'}</span>
            </button>
          </div>
        </div>
      </article>
    `;

    // Highlight & scroll to active match inside chapter when searching
    const focusActiveHit = (shouldScroll = true) => {
      const marks = Array.from(main.querySelectorAll('#reader-body-text mark.search-hit'));
      if (!marks.length) return;
      const safeIdx = ((state.readerSearchActiveHit % marks.length) + marks.length) % marks.length;
      state.readerSearchActiveHit = safeIdx;
      marks.forEach((m, i) => m.classList.toggle('active-hit', i === safeIdx));
      if (shouldScroll) {
        marks[safeIdx].scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    };
    if (state.readerSearchOpen && state.readerSearchScope === 'chapter' && rsQuery) {
      requestAnimationFrame(() => focusActiveHit(true));
    }

    // Restore exact previous scroll position in the chapter list when clicking Back!
    $('#reader-back')?.addEventListener('click', () => navigate('book', { bookId: book.id, restoreScroll: true }));
    $('#fab-reader-ask')?.addEventListener('click', () => openAskForBook(book.id, idx));
    $('#btn-ch-ask')?.addEventListener('click', () => openAskForBook(book.id, idx));

    $('#r-search-toggle')?.addEventListener('click', () => {
      state.readerSearchOpen = !state.readerSearchOpen;
      state.readerSearchActiveHit = 0;
      renderReader(main);
      if (state.readerSearchOpen) $('#r-search-input')?.focus();
    });
    $('#r-search-close')?.addEventListener('click', () => {
      state.readerSearchOpen = false;
      state.readerSearchQuery = '';
      renderReader(main);
    });
    $('#r-scope-ch')?.addEventListener('click', () => {
      state.readerSearchScope = 'chapter';
      state.readerSearchActiveHit = 0;
      renderReader(main);
      $('#r-search-input')?.focus();
    });
    $('#r-scope-book')?.addEventListener('click', () => {
      state.readerSearchScope = 'book';
      renderReader(main);
      $('#r-search-input')?.focus();
    });
    $('#r-search-input')?.addEventListener('input', (e) => {
      state.readerSearchQuery = e.target.value;
      state.readerSearchActiveHit = 0;
      renderReader(main);
      const inp = $('#r-search-input');
      if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    });
    $('#r-hit-prev')?.addEventListener('click', () => {
      state.readerSearchActiveHit -= 1;
      renderReader(main);
    });
    $('#r-hit-next')?.addEventListener('click', () => {
      state.readerSearchActiveHit += 1;
      renderReader(main);
    });
    main.querySelectorAll('[data-jump-search-ch]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const targetIdx = Number(btn.dataset.jumpSearchCh);
        book.lastChapterIndex = targetIdx;
        book.lastOpenedAt = Date.now();
        await window.SoulDB.saveBook(book);
        state.activeChapterIndex = targetIdx;
        state.readerSearchScope = 'chapter';
        state.readerSearchActiveHit = 0;
        renderReader(main);
      });
    });

    $('#r-font-dec')?.addEventListener('click', () => {
      const next = Math.max(13, window.SoulAI.getSettings().readerFontSize - 2);
      window.SoulAI.saveSettings({ readerFontSize: next });
      renderReader(main);
    });
    $('#r-font-inc')?.addEventListener('click', () => {
      const next = Math.min(28, window.SoulAI.getSettings().readerFontSize + 2);
      window.SoulAI.saveSettings({ readerFontSize: next });
      renderReader(main);
    });
    $('#r-theme')?.addEventListener('click', () => {
      const cur = window.SoulAI.getSettings().readerTheme;
      const next = cur === 'dark' ? 'light' : 'dark';
      window.SoulAI.saveSettings({ readerTheme: next, appTheme: next });
      applyAppTheme();
      renderReader(main);
    });

    const goChapter = async (targetIdx) => {
      book.lastChapterIndex = targetIdx;
      book.lastOpenedAt = Date.now();
      await window.SoulDB.saveBook(book);
      state.activeChapterIndex = targetIdx;
      state.readerSummaryTab = 'summary';
      renderReader(main);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    $('#r-prev')?.addEventListener('click', () => goChapter(idx - 1));
    $('#r-next')?.addEventListener('click', () => goChapter(idx + 1));

    const runSummarize = async (force = false) => {
      if (ch.summary && !force) {
        state.readerSummaryTab = 'summary';
        renderReader(main);
        return;
      }
      const btn = $('#btn-ch-summarize');
      if (btn) { btn.disabled = true; btn.innerHTML = `<span class="spinner"></span> Summarizing...`; }
      try {
        ch.summary = await window.SoulAI.summarizeChapter(book, ch);
        await window.SoulDB.saveBook(book);
        state.readerSummaryTab = 'summary';
        toast('Chapter summary saved locally!');
      } catch (err) {
        toast(`Error: ${err.message}`, 4500);
      }
      renderReader(main);
    };

    const runExplain = async (force = false) => {
      if (ch.explanation && !force) {
        state.readerSummaryTab = 'explain';
        renderReader(main);
        return;
      }
      const btn = $('#btn-ch-explain');
      if (btn) { btn.disabled = true; btn.innerHTML = `<span class="spinner spinner-dark"></span> Explaining...`; }
      try {
        ch.explanation = await window.SoulAI.explainSimply(book, ch);
        await window.SoulDB.saveBook(book);
        state.readerSummaryTab = 'explain';
        toast('Explanation saved locally!');
      } catch (err) {
        toast(`Error: ${err.message}`, 4500);
      }
      renderReader(main);
    };

    const runTranslateEnglish = async (force = false) => {
      if (ch.englishTranslation && !force) {
        state.readerShowEnglish = !state.readerShowEnglish;
        renderReader(main);
        return;
      }
      const btn = $('#btn-ch-translate-en');
      if (btn) { btn.disabled = true; btn.innerHTML = `<span class="spinner spinner-dark"></span> Translating...`; }
      try {
        ch.englishTranslation = await window.SoulAI.translateToModernEnglish(book, ch);
        await window.SoulDB.saveBook(book);
        state.readerShowEnglish = true;
        toast('Modern English translation saved!');
      } catch (err) {
        toast(err.message, 4500);
      }
      renderReader(main);
    };

    $('#btn-ch-translate-en')?.addEventListener('click', () => runTranslateEnglish(false));
    $('#btn-en-regen')?.addEventListener('click', () => runTranslateEnglish(true));
    $('#btn-en-hide')?.addEventListener('click', () => { state.readerShowEnglish = false; state.readerEnglishOnly = false; renderReader(main); });
    $('#btn-en-mode')?.addEventListener('click', () => { state.readerEnglishOnly = !state.readerEnglishOnly; renderReader(main); });

    $('#btn-ch-summarize')?.addEventListener('click', () => runSummarize(false));
    $('#btn-ch-explain')?.addEventListener('click', () => runExplain(false));
    $('#btn-ch-hide')?.addEventListener('click', () => { state.readerSummaryTab = 'none'; renderReader(main); });
    $('#btn-ch-regen')?.addEventListener('click', () => {
      if (activeBox?.type === 'explain') runExplain(true);
      else runSummarize(true);
    });

    if (state.autoSummarizeOnOpen) {
      state.autoSummarizeOnOpen = false;
      runSummarize(false);
    }

    $('#r-edit-ch')?.addEventListener('click', () => {
      openModal('Edit Chapter', `
        <div class="field"><label>Chapter Title</label><input id="ec-title" class="input" value="${esc(ch.title)}" /></div>
        <div class="field"><label>Chapter Text</label><textarea id="ec-body" class="textarea" style="min-height:240px;">${esc(ch.content)}</textarea></div>
      `, `<button class="btn btn-sm" id="ec-cancel">Cancel</button><button class="btn btn-primary btn-sm" id="ec-save">Save</button>`);
      $('#ec-cancel')?.addEventListener('click', closeModal);
      $('#ec-save')?.addEventListener('click', async () => {
        ch.title = $('#ec-title').value.trim() || ch.title;
        ch.content = $('#ec-body').value.trim();
        await window.SoulDB.saveBook(book);
        closeModal();
        toast('Chapter updated');
        renderReader(main);
      });
    });
  }

  // ===================== Import & Chapter Splitter View =====================
  function renderImport(main) {
    const d = state.importDraft;
    if (!d) {
      main.innerHTML = `
        <h1 class="page-title">Import a Book</h1>
        <p class="page-subtitle">Upload a Nepali, Sanskrit, or English book. Everything is extracted and split privately in your browser.</p>

        <div id="dropzone" class="dropzone" style="margin-top: 16px;">
          <input id="file-input" type="file" accept=".pdf,.epub,.docx,.txt,.md" hidden />
          <div class="dropzone-icon">📖</div>
          <p class="dropzone-title">Drop your book here, or click to choose</p>
          <p class="dropzone-sub">Supports <strong>PDF</strong> (digital &amp; scanned), <strong>EPUB</strong>, <strong>DOCX</strong>, <strong>TXT</strong>, <strong>MD</strong></p>
        </div>

        <div id="import-loading" class="alert alert-info hidden" style="margin-top: 14px;">
          <span class="spinner spinner-dark" style="vertical-align:middle; margin-right:8px;"></span>
          <span id="import-loading-text">Reading file...</span>
        </div>

        <div class="divider"></div>

        <div class="card">
          <div style="font-weight:800; margin-bottom:8px;">Or paste text directly to test chapter splitting</div>
          <div class="field">
            <input id="paste-title" class="input" placeholder="Book title (e.g. भगवद्गीता नमुना)" />
          </div>
          <div class="field">
            <textarea id="paste-text" class="textarea" placeholder="Paste Nepali, Sanskrit, or English text here...&#10;&#10;अध्याय १&#10;...&#10;&#10;अध्याय २&#10;..."></textarea>
          </div>
          <button class="btn btn-soft btn-block" id="btn-process-paste" type="button">Auto-Split Pasted Text →</button>
        </div>
      `;

      const dz = $('#dropzone');
      const fi = $('#file-input');
      dz.addEventListener('click', () => fi.click());
      dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('dragover'); });
      dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
      dz.addEventListener('drop', (e) => {
        e.preventDefault();
        dz.classList.remove('dragover');
        if (e.dataTransfer.files[0]) handleImportFile(e.dataTransfer.files[0]);
      });
      fi.addEventListener('change', (e) => {
        if (e.target.files[0]) handleImportFile(e.target.files[0]);
      });

      $('#btn-process-paste')?.addEventListener('click', () => {
        const text = $('#paste-text').value.trim();
        if (!text) return toast('Please paste some book text first.');
        const title = $('#paste-title').value.trim() || 'Pasted Book';
        const parsed = {
          title,
          format: 'txt',
          totalPages: 1,
          pages: [],
          outline: [],
          text,
          isScanned: false,
          isLegacyFont: window.SoulParser.looksLikePreeti(text),
          language: window.SoulParser.detectLanguage(text)
        };
        initDraftFromParsed(parsed);
      });
      return;
    }

    // Step 2: Review Encoding, OCR (if scanned), & Split Chapters
    const previewSample = (d.rawText || '').slice(0, 280);
      const includedList = d.chapters.map((c, idx) => ({ c, idx })).filter(({ c }) => c.included !== false);
      const excludedList = d.chapters.map((c, idx) => ({ c, idx })).filter(({ c }) => c.included === false);

      const chaptersSectionHtml = `
      <div class="section-head">
        <h2 class="section-title">Chapters to Save (${includedList.length})</h2>
        <button class="btn btn-primary btn-sm" id="btn-save-book" type="button" ${includedList.length ? '' : 'disabled'}>Save to My Library →</button>
      </div>

      ${includedList.length <= 2 && (d.rawText || '').length > 10000 ? `
        <div class="alert alert-warning" style="margin-bottom:12px;">
          <strong>Only ${includedList.length} ${includedList.length === 1 ? 'section' : 'sections'} detected in a long book.</strong>
          If this book has more chapters inside, try <strong>Split by marker</strong> (type the exact heading word like <code>Chapter</code> or <code>1.</code>), <strong>✨ AI Smart Split</strong>, or <strong>Split by Reading Size</strong> above.
        </div>
      ` : ''}

      ${excludedList.length ? `
        <div class="alert alert-info" style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
          <span>Filtered out <strong>${excludedList.length}</strong> non-chapter ${excludedList.length === 1 ? 'section' : 'sections'} (bibliography, reviews, copyright, etc.).</span>
          <button class="btn btn-sm btn-soft" id="btn-toggle-excluded" type="button">${state.showExcludedImport ? 'Hide excluded' : `Show excluded (${excludedList.length})`}</button>
        </div>
        ${state.showExcludedImport ? `
          <div style="margin-bottom:14px;">
            ${excludedList.map(({ c, idx }) => `
              <div class="excluded-section-item">
                <div style="min-width:0; flex:1;">
                  <div style="font-family:var(--font-dev); font-weight:700; font-size:13.5px;">${esc(c.title)}</div>
                  <div class="help-text" style="margin:2px 0 0;">Excluded: ${esc(c.excludeReason || 'Non-chapter section')}</div>
                </div>
                <button class="btn btn-sm" data-ch-include="${idx}" type="button">+ Include</button>
              </div>
            `).join('')}
          </div>
        ` : ''}
      ` : ''}

      <div>
        ${includedList.map(({ c: ch, idx: i }, pos) => {
          const lvl = ch.level || window.SoulSplitter.detectHierarchyLevel(ch.title);
          return `
          <div class="split-chapter-item level-${lvl}">
            <div class="split-chapter-head">
              <span class="badge ${lvl === 'kanda' ? 'badge-kanda' : lvl === 'subchapter' ? 'badge-subchapter' : ''}">${pos + 1}</span>
              <input type="text" data-ch-title="${i}" value="${esc(ch.title)}" />
              <span class="badge">${Math.max(1, Math.round((ch.content || '').length / 6))} words</span>
            </div>
            <div class="split-chapter-snippet">${esc((ch.content || '').replace(/\s+/g, ' ').slice(0, 150))}</div>
            <div class="split-chapter-actions">
              <button class="btn btn-sm btn-soft" data-ch-level="${i}" type="button" title="Click to switch hierarchy color">Level: ${esc(window.SoulSplitter.levelLabel(lvl))} ↻</button>
              <button class="btn btn-sm" data-ch-preview="${i}" type="button">Preview / Edit</button>
              ${pos > 0 ? `<button class="btn btn-sm" data-ch-merge="${i}" type="button">↑ Merge with previous</button>` : ''}
              ${includedList.length > 1 ? `<button class="btn btn-sm" data-ch-exclude="${i}" type="button">Exclude</button>` : ''}
              ${includedList.length > 1 ? `<button class="btn btn-sm btn-danger" data-ch-del="${i}" type="button">Remove</button>` : ''}
            </div>
          </div>`;
        }).join('')}
      </div>`;

    main.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; margin-bottom:10px;">
        <button class="go-back" id="imp-reset" type="button" style="margin:0;">← Choose different file</button>
        <span class="badge badge-brand">${esc(d.parsed.format.toUpperCase())} · ${d.parsed.totalPages} ${d.parsed.format === 'pdf' ? (d.parsed.totalPages === 1 ? 'page' : 'pages') : (d.parsed.totalPages === 1 ? 'section' : 'sections')}</span>
      </div>

      <h1 class="page-title" style="font-size:21px;">Review &amp; Split Chapters</h1>
      <p class="page-subtitle">Detected via: <strong>${esc(d.method)}</strong></p>

      ${d.parsed.isScanned ? `
        <div class="alert alert-warning" style="margin-top:12px;">
          <strong>Scanned PDF detected!</strong> Almost no selectable text was found inside this PDF (common for older Nepali/Sanskrit scans).
          You can transcribe pages using your free Gemini Vision API key right here:
          <div class="form-grid" style="margin-top:10px;">
            <div class="field" style="margin:0;">
              <label>From page</label>
              <input id="ocr-from" class="input" type="number" min="1" max="${d.parsed.totalPages}" value="1" />
            </div>
            <div class="field" style="margin:0;">
              <label>To page</label>
              <input id="ocr-to" class="input" type="number" min="1" max="${d.parsed.totalPages}" value="${Math.min(10, d.parsed.totalPages)}" />
            </div>
          </div>
          <div style="margin-top:10px;">
            <button class="btn btn-primary btn-sm" id="btn-run-ocr" type="button" ${d.ocrRunning ? 'disabled' : ''}>
              ${d.ocrRunning ? '<span class="spinner"></span> Transcribing...' : 'Run Gemini Vision OCR'}
            </button>
          </div>
          ${d.ocrProgressText ? `<div class="help-text" style="color:var(--warning); margin-top:6px;">${esc(d.ocrProgressText)}</div>` : ''}
          ${d.ocrPct ? `<div class="ocr-progress"><div style="width:${d.ocrPct}%"></div></div>` : ''}
        </div>
      ` : ''}

      ${d.parsed.isLegacyFont ? `
        <div class="alert alert-warning" style="margin-top:12px;">
          <strong>Legacy non-Unicode font detected</strong> (looks like Preeti / Kantipur). Switch encoding to <strong>Preeti → Unicode</strong> below and check the preview!
        </div>
      ` : ''}

      <div class="card" style="margin-top:14px;">
        <div class="form-grid">
          <div class="field">
            <label>Book Title</label>
            <input id="draft-title" class="input" value="${esc(d.title)}" />
          </div>
          <div class="field">
            <label>Author (optional)</label>
            <input id="draft-author" class="input" value="${esc(d.author)}" placeholder="e.g. वेदव्यास / लेखक" />
          </div>
          <div class="field">
            <label>Book Language</label>
            <select id="draft-lang" class="select">
              <option value="nepali" ${d.language === 'nepali' ? 'selected' : ''}>Nepali (नेपाली)</option>
              <option value="sanskrit" ${d.language === 'sanskrit' ? 'selected' : ''}>Sanskrit (संस्कृत)</option>
              <option value="hindi" ${d.language === 'hindi' ? 'selected' : ''}>Hindi (हिन्दी)</option>
              <option value="english" ${d.language === 'english' ? 'selected' : ''}>English</option>
            </select>
          </div>
          <div class="field">
            <label>Text Encoding</label>
            <select id="draft-encoding" class="select">
              <option value="unicode" ${d.encodingMode === 'unicode' ? 'selected' : ''}>Standard Unicode</option>
              <option value="preeti" ${d.encodingMode === 'preeti' ? 'selected' : ''}>Preeti → Unicode (legacy Nepali)</option>
            </select>
          </div>
        </div>
        <div class="field" style="margin-bottom:0;">
          <label>Extracted text preview (check Devanagari clarity)</label>
          <div class="encoding-preview">${esc(previewSample || '(No text extracted yet — try OCR if this is a scanned PDF.)')}</div>
        </div>
      </div>

      <div class="card" style="margin-top:14px;">
        <div style="font-weight:800; margin-bottom:8px;">Chapter Split Tools</div>
        <div class="inline-flex-wrap">
          <button class="btn btn-sm btn-soft" id="btn-resplit-auto" type="button">Auto-Detect</button>
          <button class="btn btn-sm" id="btn-resplit-ai" type="button">✨ AI Smart Split</button>
          <button class="btn btn-sm" id="btn-resplit-size" type="button">Split by Reading Size</button>
        </div>
        <div style="display:flex; gap:8px; margin-top:10px;">
          <input id="custom-marker" class="input" placeholder="Custom marker (e.g. अध्याय, सर्ग, ॥, Chapter)" />
          <button class="btn btn-sm" id="btn-resplit-marker" type="button" style="white-space:nowrap;">Split by marker</button>
        </div>
      </div>

      ${chaptersSectionHtml}
    `;

    $('#imp-reset')?.addEventListener('click', () => { state.importDraft = null; renderImport(main); });
    $('#draft-title')?.addEventListener('input', (e) => d.title = e.target.value);
    $('#draft-author')?.addEventListener('input', (e) => d.author = e.target.value);
    $('#draft-lang')?.addEventListener('change', (e) => {
      d.language = e.target.value;
      window.SoulSplitter.normalizeBookHierarchy(d.chapters, d.language);
      renderImport(main);
    });
    $('#draft-encoding')?.addEventListener('change', (e) => {
      d.encodingMode = e.target.value;
      const converted = d.encodingMode === 'preeti' ? window.SoulParser.preetiToUnicode(d.parsed.text) : d.parsed.text;
      d.rawText = converted;
      const res = window.SoulSplitter.autoSplit(d.parsed, converted, d.language);
      d.method = d.encodingMode === 'preeti' ? `Preeti→Unicode + ${res.method}` : res.method;
      d.chapters = res.chapters;
      renderImport(main);
    });

    $('#btn-run-ocr')?.addEventListener('click', async () => {
      if (!window.SoulAI.hasKey()) return toast('Add your free Gemini API key in Profile → AI Settings first.', 4000);
      const from = Math.max(1, Number($('#ocr-from').value) || 1);
      const to = Math.min(d.parsed.totalPages, Number($('#ocr-to').value) || from);
      if (to < from) return toast('Check page range.');
      d.ocrRunning = true;
      d.ocrPct = 5;
      d.ocrProgressText = `Starting OCR for pages ${from}–${to}...`;
      renderImport(main);
      try {
        const ocrTexts = [];
        const count = to - from + 1;
        for (let p = from; p <= to; p++) {
          d.ocrProgressText = `Transcribing page ${p} of ${to} with Gemini Vision...`;
          d.ocrPct = Math.round(((p - from) / count) * 100);
          renderImport(main);
          const b64 = await window.SoulParser.renderPDFPageToBase64(d.parsed.rawBuffer, p);
          const text = await window.SoulAI.ocrImagePage(b64, d.language);
          ocrTexts.push(text);
          if (p < to) await new Promise((r) => setTimeout(r, 700));
        }
        d.rawText = ocrTexts.join('\n\n');
        d.parsed.text = d.rawText;
        d.parsed.isScanned = false;
        d.language = window.SoulParser.detectLanguage(d.rawText);
        const res = window.SoulSplitter.autoSplit(d.parsed, d.rawText);
        d.method = `Gemini Vision OCR + ${res.method}`;
        d.chapters = res.chapters;
        toast(`Transcribed ${count} page(s)!`);
      } catch (err) {
        toast(`OCR Error: ${err.message}`, 5000);
      }
      d.ocrRunning = false;
      d.ocrPct = 0;
      d.ocrProgressText = '';
      renderImport(main);
    });

    $('#btn-resplit-auto')?.addEventListener('click', () => {
      const res = window.SoulSplitter.autoSplit(d.parsed, d.rawText, d.language);
      d.method = res.method;
      d.chapters = res.chapters;
      toast(`Split into ${d.chapters.length} chapters`);
      renderImport(main);
    });

    $('#btn-resplit-size')?.addEventListener('click', () => {
      const prefix = /[\u0900-\u097F]/.test(d.rawText.slice(0, 1000)) ? 'भाग' : 'Section';
      d.chapters = window.SoulSplitter.tagChapters(window.SoulSplitter.splitBySize(d.rawText, 5500, prefix), d.language);
      d.method = 'Fixed reading-size sections';
      toast(`Split into ${d.chapters.length} sections`);
      renderImport(main);
    });

    $('#btn-resplit-marker')?.addEventListener('click', () => {
      const marker = $('#custom-marker').value.trim();
      if (!marker) return toast('Enter a marker word or symbol first.');
      const res = window.SoulSplitter.splitByCustomMarker(d.rawText, marker);
      if (!res.length) return toast(`Marker "${marker}" was not found.`);
      d.chapters = window.SoulSplitter.tagChapters(res, d.language);
      d.method = `Custom marker: "${marker}"`;
      toast(`Split into ${res.length} chapters`);
      renderImport(main);
    });

    $('#btn-resplit-ai')?.addEventListener('click', async () => {
      if (!window.SoulAI.hasKey()) return toast('Add your free Gemini API key in Profile first.', 3800);
      const btn = $('#btn-resplit-ai');
      btn.disabled = true;
      btn.innerHTML = `<span class="spinner spinner-dark"></span> Analyzing...`;
      try {
        const markers = await window.SoulAI.suggestChapterSplits(d.rawText);
        const lines = d.rawText.split('\n');
        const sorted = markers
          .filter((m) => typeof m.line === 'number' && m.line >= 0 && m.line < lines.length)
          .sort((a, b) => a.line - b.line);
        if (sorted.length < 2) throw new Error('Too few chapter headings returned.');
        const chapters = [];
        if (sorted[0].line > 4) {
          const intro = lines.slice(0, sorted[0].line).join('\n').trim();
          if (intro.length > 60) chapters.push({ index: 0, title: 'भूमिका / Opening', content: intro });
        }
        for (let i = 0; i < sorted.length; i++) {
          const end = i + 1 < sorted.length ? sorted[i + 1].line : lines.length;
          const body = lines.slice(sorted[i].line + 1, end).join('\n').trim();
          if (body.length > 20) {
            chapters.push({ index: chapters.length, title: sorted[i].title || `Chapter ${chapters.length + 1}`, content: body });
          }
        }
        d.chapters = window.SoulSplitter.tagChapters(chapters, d.language);
        d.method = '✨ AI Smart Split';
        toast(`AI found ${chapters.length} chapters!`);
      } catch (err) {
        toast(`AI Split error: ${err.message}`, 4500);
      }
      renderImport(main);
    });

    $('#btn-toggle-excluded')?.addEventListener('click', () => {
      state.showExcludedImport = !state.showExcludedImport;
      renderImport(main);
    });
    main.querySelectorAll('[data-ch-include]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ch = d.chapters[Number(btn.dataset.chInclude)];
        ch.included = true;
        ch.excludeReason = '';
        renderImport(main);
      });
    });
    main.querySelectorAll('[data-ch-exclude]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ch = d.chapters[Number(btn.dataset.chExclude)];
        ch.included = false;
        ch.excludeReason = 'Excluded manually';
        renderImport(main);
      });
    });
    main.querySelectorAll('[data-ch-level]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ch = d.chapters[Number(btn.dataset.chLevel)];
        const order = ['kanda', 'chapter', 'subchapter'];
        const cur = ch.level || window.SoulSplitter.detectHierarchyLevel(ch.title);
        ch.level = order[(order.indexOf(cur) + 1) % order.length];
        ch.levelManual = true;
        renderImport(main);
      });
    });
    main.querySelectorAll('[data-ch-title]').forEach((inp) => {
      inp.addEventListener('input', (e) => {
        d.chapters[Number(inp.dataset.chTitle)].title = e.target.value;
      });
    });
    main.querySelectorAll('[data-ch-merge]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const i = Number(btn.dataset.chMerge);
        let prev = i - 1;
        while (prev >= 0 && d.chapters[prev].included === false) prev--;
        if (prev < 0) return;
        d.chapters[prev].content += `\n\n${d.chapters[i].title}\n\n${d.chapters[i].content}`;
        d.chapters.splice(i, 1);
        d.chapters.forEach((c, idx) => c.index = idx);
        renderImport(main);
      });
    });
    main.querySelectorAll('[data-ch-del]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const i = Number(btn.dataset.chDel);
        d.chapters.splice(i, 1);
        d.chapters.forEach((c, idx) => c.index = idx);
        renderImport(main);
      });
    });
    main.querySelectorAll('[data-ch-preview]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const i = Number(btn.dataset.chPreview);
        const ch = d.chapters[i];
        openModal(`Edit Chapter ${i + 1}`, `
          <div class="field"><label>Title</label><input id="pc-t" class="input" value="${esc(ch.title)}" /></div>
          <div class="field"><label>Content</label><textarea id="pc-b" class="textarea" style="min-height:240px;">${esc(ch.content)}</textarea></div>
        `, `<button class="btn btn-sm" id="pc-c">Cancel</button><button class="btn btn-primary btn-sm" id="pc-s">Apply</button>`);
        $('#pc-c')?.addEventListener('click', closeModal);
        $('#pc-s')?.addEventListener('click', () => {
          ch.title = $('#pc-t').value.trim() || ch.title;
          ch.content = $('#pc-b').value.trim();
          closeModal();
          renderImport(main);
        });
      });
    });

    $('#btn-save-book')?.addEventListener('click', async () => {
      const kept = d.chapters.filter((c) => c.included !== false);
      const id = `book-${Date.now()}`;
      const newBook = {
        id,
        title: d.title.trim() || 'Untitled Book',
        author: d.author.trim() || 'Personal Library',
        language: d.language,
        coverGradient: COVER_GRADIENTS[state.books.length % COVER_GRADIENTS.length],
        coverMark: getCoverMark(d.title, d.language),
        description: `Imported ${d.parsed.format.toUpperCase()} (${kept.length} chapters).`,
        source: 'imported',
        isBookmarked: false,
        createdAt: Date.now(),
        lastOpenedAt: Date.now(),
        lastChapterIndex: 0,
        chapters: window.SoulSplitter.normalizeBookHierarchy(kept, d.language).map((c, idx) => ({
          index: idx,
          title: c.title.trim() || `Chapter ${idx + 1}`,
          level: c.level || (d.language === 'english' ? 'chapter' : window.SoulSplitter.detectHierarchyLevel(c.title)),
          levelManual: Boolean(c.levelManual),
          content: c.content
        }))
      };
      await window.SoulDB.saveBook(newBook);
      const srcFile = d.parsed?.sourceFile || null;
      state.books = await window.SoulDB.getAllBooks();
      state.importDraft = null;
      state.showExcludedImport = false;
      state.justImportedBookId = id;
      toast(`Saved "${newBook.title}" with ${newBook.chapters.length} chapters!`);
      if (window.SoulDrive && window.SoulDrive.isConnected() && window.SoulDrive.getConfig().autoSync) {
        (async () => {
          try {
            if (srcFile) await window.SoulDrive.uploadOriginalBookFile(srcFile);
            await window.SoulDrive.syncLibraryToDrive();
            toast('Synced book to Google Drive');
          } catch (err) {
            toast(`Drive sync skipped: ${err.message}`, 4000);
          }
        })();
      }
      navigate('book', { bookId: id });
    });
  }

  async function handleImportFile(file) {
    const loadBox = $('#import-loading');
    const loadTxt = $('#import-loading-text');
    if (loadBox) loadBox.classList.remove('hidden');
    try {
      const parsed = await window.SoulParser.parseFile(file, (p, total) => {
        if (loadTxt) loadTxt.textContent = `Extracting page ${p} of ${total}...`;
      });
      parsed.sourceFile = file;
      initDraftFromParsed(parsed);
    } catch (err) {
      toast(`Could not read file: ${err.message}`, 4500);
      if (loadBox) loadBox.classList.add('hidden');
    }
  }

  function initDraftFromParsed(parsed) {
    const usePreeti = parsed.isLegacyFont;
    const rawText = usePreeti ? window.SoulParser.preetiToUnicode(parsed.text) : parsed.text;
    const split = window.SoulSplitter.autoSplit(parsed, usePreeti ? rawText : undefined, parsed.language);
    state.importDraft = {
      title: parsed.title,
      author: '',
      language: parsed.language,
      parsed,
      encodingMode: usePreeti ? 'preeti' : 'unicode',
      rawText,
      method: usePreeti ? `Preeti→Unicode + ${split.method}` : split.method,
      chapters: split.chapters,
      ocrRunning: false,
      ocrPct: 0,
      ocrProgressText: ''
    };
    renderImport($('#main-content'));
  }

  // ===================== Ask / Chat View =====================
  async function openAskForBook(bookId, chapterScope = 'all') {
    state.activeBookId = bookId;
    state.askScopeChapter = String(chapterScope);
    state.chatMessages = bookId ? await window.SoulDB.getChat(bookId) : [];
    navigate('ask', { bookId });
  }

  function renderAsk(main) {
    if (!state.activeBookId && state.books.length) {
      state.activeBookId = state.books[0].id;
    }
    const book = getActiveBook();
    if (!book) {
      main.innerHTML = `<div class="empty-state"><div class="empty-state-icon">💬</div>Import a book first to chat with it.</div>`;
      return;
    }

    const scopeIdx = state.askScopeChapter === 'all' ? null : Number(state.askScopeChapter);
    const validScope = scopeIdx !== null && scopeIdx >= 0 && scopeIdx < book.chapters.length ? scopeIdx : null;
    if (scopeIdx !== null && validScope === null) state.askScopeChapter = 'all';
    const focusCh = validScope !== null ? book.chapters[validScope] : null;
    const chNumForPill = validScope !== null ? validScope + 1 : 1;
    const importedCount = state.books.filter((b) => b.source === 'imported').length;

    main.innerHTML = `
      <div class="ask-layout">
        <!-- Switch among all uploaded & sample books -->
        <div class="ask-book-strip" aria-label="Switch book">
          ${state.books.map((b) => `
            <button class="ask-book-pill ${b.id === book.id ? 'active' : ''}" data-switch-book="${esc(b.id)}" type="button" title="${esc(b.title)}">
              <span>${b.source === 'imported' ? '📘' : 'ॐ'}</span>
              <span>${esc(b.title)}</span>
            </button>
          `).join('')}
        </div>

        <!-- Chapter Scope Selector -->
        <div class="ask-scope-bar">
          <select id="ask-scope-select" class="select" title="Choose whether to search the whole book or focus strictly on one chapter">
            <option value="all" ${validScope === null ? 'selected' : ''}>Scope: Entire book (${book.chapters.length} ch.)</option>
            ${book.chapters.map((c) => `
              <option value="${c.index}" ${validScope === c.index ? 'selected' : ''}>Only Ch. ${c.index + 1}: ${esc(c.title.slice(0, 38))}</option>
            `).join('')}
          </select>
          ${focusCh
            ? `<span class="badge badge-brand">🎯 Ch. ${validScope + 1} only</span>`
            : `<span class="badge">${importedCount} uploaded · ${state.books.length} total</span>`}
        </div>

        <!-- Quick Starter Prompts (click to run immediately) -->
        <div class="ask-chips-row">
          <div class="chip-row" style="margin:0; gap:6px;">
            <span class="quick-label">Quick:</span>
            <button class="chip" data-prompt="${focusCh ? `Summarize Chapter ${chNumForPill}` : 'Summarize the first chapter.'}" type="button">Summarize Ch. ${chNumForPill}</button>
            <button class="chip" data-prompt="${focusCh ? `Explain Chapter ${chNumForPill} in simple words.` : 'What is the main teaching of this book?'}" type="button">${focusCh ? `Explain Ch. ${chNumForPill}` : 'Main teaching'}</button>
            <button class="chip" data-prompt="${focusCh ? `अध्याय ${chNumForPill} को मुख्य सन्देश के हो?` : 'यस पुस्तकको मुख्य सन्देश के हो?'}" type="button">मुख्य सन्देश?</button>
            <button class="chip" data-prompt="${focusCh ? `List the key verses or quotes in Chapter ${chNumForPill}.` : 'What are the key themes in this book?'}" type="button">${focusCh ? 'Key quotes' : 'Key themes'}</button>
          </div>
          ${state.chatMessages.length ? `<button class="link-btn" id="btn-clear-chat" type="button" style="padding:2px 6px;">Clear</button>` : ''}
        </div>

        <div id="chat-panel" class="chat-panel">
          ${state.chatMessages.length ? state.chatMessages.map((m) => `
            <div class="chat-msg-row ${m.role === 'user' ? 'user' : 'ai'}">
              <div class="chat-bubble ${m.role === 'user' ? 'chat-bubble-user' : 'chat-bubble-ai'}">
                ${m.role === 'ai' && m.focusLabel ? `<div class="chat-focus-tag">🎯 ${esc(m.focusLabel)}</div>` : ''}
                <div class="formatted-text">${formatRichText(m.text)}</div>
                ${m.citations && m.citations.length ? `
                  <div class="chat-citations">
                    ${m.citations.map((c) => `<button class="citation-chip" data-cite-ch="${c.index}" type="button">↪ ${esc(c.title.slice(0, 32))}</button>`).join('')}
                  </div>
                ` : ''}
              </div>
            </div>
          `).join('') : `
            <div class="chat-empty">
              ${focusCh
                ? `Focused strictly on <strong>${esc(focusCh.title)}</strong>.<br/>Ask anything about this chapter — other chapters will be ignored.`
                : `Ask anything about <strong>${esc(book.title)}</strong>.<br/><span style="font-size:12.5px;">Tip: Mention a chapter (e.g. <em>"Chapter 2"</em> or <em>"अध्याय २"</em>) or pick one above to answer strictly from that chapter only.</span>`}
            </div>
          `}
          ${state.chatBusy ? `<div class="chat-msg-row ai"><div class="chat-bubble chat-bubble-ai"><div class="typing-dots" aria-label="Thinking"><span></span><span></span><span></span></div></div></div>` : ''}
        </div>

        <form id="chat-form" class="chat-input-bar" style="flex-shrink:0;">
          <input id="chat-input" type="text" placeholder="${focusCh ? `Ask about Chapter ${validScope + 1} only...` : 'Ask in Nepali, Sanskrit, or English...'}" autocomplete="off" ${state.chatBusy ? 'disabled' : ''} />
          <button class="chat-send-btn" type="submit" title="Send" ${state.chatBusy ? 'disabled' : ''}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5"/><path d="M5 12l7-7 7 7"/></svg>
          </button>
        </form>
      </div>
    `;

    const panel = $('#chat-panel');
    if (panel) panel.scrollTop = panel.scrollHeight;

    main.querySelectorAll('[data-switch-book]').forEach((pill) => {
      pill.addEventListener('click', async () => {
        const nextId = pill.dataset.switchBook;
        if (nextId === state.activeBookId) return;
        state.activeBookId = nextId;
        state.askScopeChapter = 'all';
        state.chatMessages = await window.SoulDB.getChat(nextId);
        renderAsk(main);
      });
    });

    $('#ask-scope-select')?.addEventListener('change', (e) => {
      state.askScopeChapter = e.target.value;
      if (state.activeBookId) state.askScopesByBook[state.activeBookId] = state.askScopeChapter;
      persistNavState();
      renderAsk(main);
    });

    $('#btn-clear-chat')?.addEventListener('click', async () => {
      state.chatMessages = [];
      await window.SoulDB.saveChat(book.id, []);
      renderAsk(main);
    });

    const submitQuestion = async (text) => {
      const q = (text || '').trim();
      if (!q || state.chatBusy) return;
      state.chatMessages.push({ role: 'user', text: q });
      state.chatBusy = true;
      renderAsk(main);
      try {
        const forced = state.askScopeChapter === 'all' ? null : Number(state.askScopeChapter);
        const res = await window.SoulAI.askBook(book, q, state.chatMessages.slice(0, -1), forced);
        let focusLabel = '';
        if (res.focusedChapterIndex !== null && res.focusedChapterIndex !== undefined) {
          focusLabel = res.focusSource === 'auto'
            ? `Auto-focused strictly on Chapter ${res.focusedChapterIndex + 1} only`
            : `Focused strictly on Chapter ${res.focusedChapterIndex + 1} only`;
        }
        state.chatMessages.push({ role: 'ai', text: res.answer, citations: res.citations, focusLabel });
        await window.SoulDB.saveChat(book.id, state.chatMessages);
      } catch (err) {
        state.chatMessages.push({ role: 'ai', text: `Sorry, could not answer right now: ${err.message}` });
      }
      state.chatBusy = false;
      renderAsk(main);
    };

    $('#chat-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      submitQuestion($('#chat-input').value);
    });
    main.querySelectorAll('[data-prompt]').forEach((chip) => {
      chip.addEventListener('click', () => submitQuestion(chip.dataset.prompt));
    });
    main.querySelectorAll('[data-cite-ch]').forEach((chip) => {
      chip.addEventListener('click', () => {
        navigate('reader', { bookId: book.id, chapterIndex: Number(chip.dataset.citeCh) });
      });
    });
  }

  // ===================== Profile / Settings / About View =====================
  function renderProfile(main) {
    const s = window.SoulAI.getSettings();
    const modelOptions = state.fetchedModels.length
      ? state.fetchedModels
      : [s.model, 'gemini-3.6-flash', 'gemini-3.5-flash-lite', 'gemini-2.5-flash'].filter((v, i, a) => a.indexOf(v) === i);

    main.innerHTML = `
      <h1 class="page-title">Profile &amp; Settings</h1>
      <p class="page-subtitle">Everything stays privately on this device. No account or backend needed.</p>

      <div class="card" style="margin-top: 16px;">
        <h2 class="section-title" style="margin-bottom:8px;">Appearance</h2>
        <p class="help-text" style="margin-bottom:10px;">Choose Light or Dark mode for the entire app and reader.</p>
        <div class="chip-row" style="margin:0;">
          <button class="chip ${s.appTheme !== 'dark' ? 'active' : ''}" data-app-theme="light" type="button">☀ Light</button>
          <button class="chip ${s.appTheme === 'dark' ? 'active' : ''}" data-app-theme="dark" type="button">🌙 Dark</button>
        </div>
      </div>

      <div class="card" style="margin-top: 14px;">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; margin-bottom:8px;">
          <h2 class="section-title" style="margin:0;">Privacy App Lock PIN</h2>
          <span class="badge ${s.pinHash ? 'badge-success' : ''}">${s.pinHash ? '🔒 Enabled' : 'Off'}</span>
        </div>
        <p class="help-text" style="margin-bottom:12px;">
          Optional privacy password — no account or profile needed. When enabled, a 4–6 digit PIN is asked whenever you reopen the app.
        </p>
        <div class="inline-flex-wrap">
          <button class="btn btn-soft btn-sm" id="btn-set-pin" type="button">${s.pinHash ? 'Change PIN' : 'Set Privacy PIN'}</button>
          ${s.pinHash ? `
            <button class="btn btn-sm" id="btn-lock-now" type="button">🔒 Lock Now</button>
            <button class="btn btn-sm btn-danger" id="btn-remove-pin" type="button">Remove PIN</button>
          ` : ''}
        </div>
      </div>

      <div class="card" style="margin-top: 14px;">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; margin-bottom:10px;">
          <h2 class="section-title" style="margin:0;">AI Settings (Optional Free Gemini Key)</h2>
          <span class="badge ${window.SoulAI.hasKey() ? 'badge-success' : 'badge-warning'}">
            ${window.SoulAI.hasKey() ? 'Connected' : 'Not set'}
          </span>
        </div>
        <p class="help-text" style="margin-bottom:12px;">
          Get a free key from <strong>Google AI Studio</strong> (no credit card needed). Your key is stored only in this browser's <code>localStorage</code> and sent directly to Google's API.
        </p>
        <div class="field">
          <label>Gemini API Key</label>
          <input id="set-key" class="input" type="password" placeholder="AIza..." value="${esc(s.apiKey)}" />
        </div>
        <div class="form-grid">
          <div class="field">
            <label>Model</label>
            <select id="set-model" class="select">
              ${modelOptions.map((m) => `<option value="${esc(m)}" ${m === s.model ? 'selected' : ''}>${esc(m)}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label>Default Summary / Chat Language</label>
            <select id="set-lang" class="select">
              <option value="english" ${s.outputLang === 'english' ? 'selected' : ''}>English</option>
              <option value="nepali" ${s.outputLang === 'nepali' ? 'selected' : ''}>Nepali (नेपाली)</option>
              <option value="hindi" ${s.outputLang === 'hindi' ? 'selected' : ''}>Hindi (हिन्दी)</option>
            </select>
          </div>
        </div>
        <div class="inline-flex-wrap">
          <button class="btn btn-primary btn-sm" id="btn-save-settings" type="button">Save Settings</button>
          <button class="btn btn-soft btn-sm" id="btn-fetch-models" type="button">Fetch My Models &amp; Test Key</button>
        </div>
        <div id="settings-feedback" style="margin-top:10px;"></div>
      </div>

      <div class="card" style="margin-top: 14px;">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; margin-bottom:8px;">
          <h2 class="section-title" style="margin:0;">Google Drive Sync</h2>
          <span class="badge ${window.SoulDrive?.isConnected() ? 'badge-success' : ''}">
            ${window.SoulDrive?.isConnected() ? 'Connected' : 'Not connected'}
          </span>
        </div>
        <p class="help-text" style="margin-bottom:10px;">
          Saves your uploaded books &amp; full library backup inside a private <strong>Soul Scripture Library</strong> folder in your own Google Drive (free 15 GB, zero backend). Uses the minimal <code>drive.file</code> permission.
        </p>
        ${(() => {
          const dc = window.SoulDrive ? window.SoulDrive.getConfig() : {};
          const connected = window.SoulDrive && window.SoulDrive.isConnected();
          const lastText = dc.lastSyncedAt ? new Date(dc.lastSyncedAt).toLocaleString() : 'Never';
          return `
            ${dc.userEmail && connected ? `<div class="help-text" style="margin-bottom:8px; color:var(--text-secondary);">Account: <strong>${esc(dc.userEmail)}</strong> · Last synced: ${esc(lastText)}</div>` : ''}
            <label style="display:flex; align-items:center; gap:8px; font-size:13px; color:var(--text-secondary); margin-bottom:12px; cursor:pointer;">
              <input id="drive-auto-sync" type="checkbox" ${dc.autoSync ? 'checked' : ''} />
              Auto-backup newly uploaded books &amp; library to Drive
            </label>
            <div class="inline-flex-wrap">
              ${connected ? `
                <button class="btn btn-primary btn-sm" id="btn-drive-sync" type="button">Backup Library Now</button>
                <button class="btn btn-soft btn-sm" id="btn-drive-restore" type="button">Restore from Drive</button>
                <button class="btn btn-sm" id="btn-drive-list" type="button">View Drive Files</button>
                <button class="btn btn-sm btn-danger" id="btn-drive-disconnect" type="button">Disconnect</button>
              ` : `
                <button class="btn btn-primary btn-sm" id="btn-drive-connect" type="button">Connect Google Drive</button>
              `}
            </div>
            <div id="drive-feedback" style="margin-top:10px;"></div>
            <div id="drive-files-box" class="hidden" style="margin-top:10px;"></div>
            <details style="margin-top:12px;">
              <summary class="help-text" style="cursor:pointer; font-weight:600;">Advanced: OAuth Client ID</summary>
              <div style="display:flex; gap:8px; margin-top:8px;">
                <input id="drive-client-id" class="input" type="text" value="${esc(dc.clientId || '')}" style="font-size:12.5px;" />
                <button class="btn btn-sm" id="btn-drive-save-cid" type="button">Save</button>
              </div>
            </details>
          `;
        })()}
      </div>

      <div class="card" style="margin-top: 14px;">
        <h2 class="section-title" style="margin-bottom:8px;">Library Backup &amp; Restore</h2>
        <p class="help-text" style="margin-bottom:12px;">
          Export all imported books, chapter splits, cached summaries, and chat histories to a single JSON backup file.
        </p>
        <div class="inline-flex-wrap">
          <button class="btn btn-sm" id="btn-export-backup" type="button">Export Backup (.json)</button>
          <button class="btn btn-sm" id="btn-import-backup" type="button">Restore Backup</button>
          <input id="backup-file-input" type="file" accept=".json" hidden />
          <button class="btn btn-sm btn-danger" id="btn-reset-samples" type="button">Reset to Sample Books</button>
        </div>
      </div>

      <div class="card" style="margin-top: 14px;">
        <h2 class="section-title" style="margin-bottom:6px;">About Soul Scripture</h2>
        <p style="font-size:13.5px; color:var(--text-secondary); margin:0 0 10px; line-height:1.6;">
          Soul Scripture is your calm, personal reader for Nepali, Sanskrit, and world scriptures.
          This HTML prototype lets you test chapter splitting, Preeti→Unicode conversion, scanned PDF OCR, on-demand AI summaries, and grounded book Q&amp;A before building the full app.
        </p>
        <button class="btn btn-sm" id="btn-show-splash" type="button">View Welcome Screen</button>
      </div>
    `;

    main.querySelectorAll('[data-app-theme]').forEach((chip) => {
      chip.addEventListener('click', () => {
        const chosen = chip.dataset.appTheme === 'dark' ? 'dark' : 'light';
        window.SoulAI.saveSettings({
          appTheme: chosen,
          readerTheme: chosen
        });
        applyAppTheme();
        toast(`Switched to ${chosen} mode`);
        renderProfile(main);
      });
    });

    $('#btn-set-pin')?.addEventListener('click', () => {
      openModal(s.pinHash ? 'Change Privacy PIN' : 'Set Privacy PIN', `
        <p class="help-text" style="margin-bottom:12px;">Enter a 4–6 digit numeric PIN. It is hashed locally with SHA-256 on this device.</p>
        <div class="field"><label>New PIN (4–6 digits)</label><input id="pin-new" class="input" type="password" inputmode="numeric" maxlength="6" placeholder="e.g. 1234" /></div>
        <div class="field"><label>Confirm PIN</label><input id="pin-confirm" class="input" type="password" inputmode="numeric" maxlength="6" placeholder="Repeat PIN" /></div>
        <div id="pin-modal-err" class="alert alert-danger hidden" style="margin:0;"></div>
      `, `<button class="btn btn-sm" id="pin-cancel">Cancel</button><button class="btn btn-primary btn-sm" id="pin-save">Save PIN</button>`);
      $('#pin-cancel')?.addEventListener('click', closeModal);
      $('#pin-save')?.addEventListener('click', async () => {
        const p1 = ($('#pin-new').value || '').trim();
        const p2 = ($('#pin-confirm').value || '').trim();
        const errEl = $('#pin-modal-err');
        if (!/^\d{4,6}$/.test(p1)) {
          errEl.textContent = 'PIN must be 4 to 6 digits.';
          errEl.classList.remove('hidden');
          return;
        }
        if (p1 !== p2) {
          errEl.textContent = 'PINs do not match.';
          errEl.classList.remove('hidden');
          return;
        }
        const hash = await window.SoulAI.hashPin(p1);
        window.SoulAI.saveSettings({ pinHash: hash, pinLength: p1.length });
        sessionStorage.setItem('soul_unlocked', '1');
        closeModal();
        toast('Privacy PIN enabled!');
        renderProfile(main);
      });
    });

    $('#btn-lock-now')?.addEventListener('click', () => {
      sessionStorage.removeItem('soul_unlocked');
      showLockScreen();
    });

    $('#btn-remove-pin')?.addEventListener('click', () => {
      openModal('Remove Privacy PIN?', '<p>Your app will open directly without asking for a PIN.</p>',
        `<button class="btn btn-sm" id="rp-cancel">Cancel</button><button class="btn btn-danger btn-sm" id="rp-confirm">Remove PIN</button>`);
      $('#rp-cancel')?.addEventListener('click', closeModal);
      $('#rp-confirm')?.addEventListener('click', () => {
        window.SoulAI.saveSettings({ pinHash: '' });
        sessionStorage.removeItem('soul_unlocked');
        closeModal();
        toast('Privacy PIN removed');
        renderProfile(main);
      });
    });

    $('#btn-save-settings')?.addEventListener('click', () => {
      window.SoulAI.saveSettings({
        apiKey: $('#set-key').value.trim(),
        model: $('#set-model').value,
        outputLang: $('#set-lang').value
      });
      updateHeaderStatus();
      toast('Settings saved locally!');
      renderProfile(main);
    });

    $('#btn-fetch-models')?.addEventListener('click', async () => {
      const key = $('#set-key').value.trim();
      const fb = $('#settings-feedback');
      const btn = $('#btn-fetch-models');
      btn.disabled = true;
      btn.innerHTML = `<span class="spinner spinner-dark"></span> Checking...`;
      try {
        const models = await window.SoulAI.fetchAvailableModels(key);
        state.fetchedModels = models;
        const chosen = models.includes($('#set-model').value) ? $('#set-model').value : models[0];
        window.SoulAI.saveSettings({ apiKey: key, model: chosen, outputLang: $('#set-lang').value });
        fb.innerHTML = `<div class="alert alert-success" style="margin:0;">Key valid! Found ${models.length} Gemini models. Selected <strong>${esc(chosen)}</strong>.</div>`;
        updateHeaderStatus();
        renderProfile(main);
        $('#settings-feedback').innerHTML = `<div class="alert alert-success" style="margin:0;">Key valid! Found ${models.length} models. Selected <strong>${esc(chosen)}</strong>.</div>`;
      } catch (err) {
        fb.innerHTML = `<div class="alert alert-danger" style="margin:0;">${esc(err.message)}</div>`;
        btn.disabled = false;
        btn.textContent = 'Fetch My Models & Test Key';
      }
    });

    // Google Drive Sync bindings
    $('#drive-auto-sync')?.addEventListener('change', (e) => {
      window.SoulDrive?.saveConfig({ autoSync: e.target.checked });
      toast(e.target.checked ? 'Auto-backup to Drive enabled' : 'Auto-backup paused');
    });
    $('#btn-drive-save-cid')?.addEventListener('click', () => {
      const cid = ($('#drive-client-id').value || '').trim();
      if (!cid) return toast('Enter a valid Google OAuth Client ID.');
      window.SoulDrive?.saveConfig({ clientId: cid });
      toast('Client ID saved');
    });
    $('#btn-drive-connect')?.addEventListener('click', async () => {
      const fb = $('#drive-feedback');
      const btn = $('#btn-drive-connect');
      btn.disabled = true;
      btn.innerHTML = `<span class="spinner"></span> Connecting...`;
      try {
        const res = await window.SoulDrive.connect();
        toast(`Connected Google Drive${res.email ? ` (${res.email})` : ''}!`);
        renderProfile(main);
      } catch (err) {
        if (fb) fb.innerHTML = `<div class="alert alert-danger" style="margin:0;">${esc(err.message)}</div>`;
        btn.disabled = false;
        btn.textContent = 'Connect Google Drive';
      }
    });
    $('#btn-drive-disconnect')?.addEventListener('click', () => {
      window.SoulDrive?.disconnect();
      toast('Disconnected Google Drive');
      renderProfile(main);
    });
    $('#btn-drive-sync')?.addEventListener('click', async () => {
      const fb = $('#drive-feedback');
      const btn = $('#btn-drive-sync');
      btn.disabled = true;
      btn.innerHTML = `<span class="spinner"></span> Syncing...`;
      try {
        const res = await window.SoulDrive.syncLibraryToDrive();
        toast(`Backed up ${res.bookCount} book(s) to Google Drive!`);
        renderProfile(main);
        $('#drive-feedback').innerHTML = `<div class="alert alert-success" style="margin:0;">Synced ${res.bookCount} book(s) to <strong>Soul Scripture Library</strong> in Google Drive.</div>`;
      } catch (err) {
        if (fb) fb.innerHTML = `<div class="alert alert-danger" style="margin:0;">${esc(err.message)}</div>`;
        btn.disabled = false;
        btn.textContent = 'Backup Library Now';
      }
    });
    $('#btn-drive-restore')?.addEventListener('click', async () => {
      const fb = $('#drive-feedback');
      const btn = $('#btn-drive-restore');
      btn.disabled = true;
      btn.innerHTML = `<span class="spinner spinner-dark"></span> Restoring...`;
      try {
        const count = await window.SoulDrive.restoreLibraryFromDrive();
        state.books = await window.SoulDB.getAllBooks();
        toast(`Restored ${count} book(s) from Google Drive!`);
        if (fb) fb.innerHTML = `<div class="alert alert-success" style="margin:0;">Restored ${count} book(s) from Google Drive.</div>`;
      } catch (err) {
        if (fb) fb.innerHTML = `<div class="alert alert-danger" style="margin:0;">${esc(err.message)}</div>`;
      }
      btn.disabled = false;
      btn.textContent = 'Restore from Drive';
    });
    $('#btn-drive-list')?.addEventListener('click', async () => {
      const box = $('#drive-files-box');
      const btn = $('#btn-drive-list');
      btn.disabled = true;
      btn.textContent = 'Loading...';
      try {
        const files = await window.SoulDrive.listDriveFiles();
        box.classList.remove('hidden');
        box.innerHTML = files.length
          ? `<div style="border:1px solid var(--border); border-radius:10px; overflow:hidden;">
              ${files.map((f) => {
                const kb = f.size ? `${Math.max(1, Math.round(Number(f.size) / 1024))} KB` : '';
                return `<div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding:8px 10px; border-bottom:1px solid var(--border); font-size:12.5px;">
                  <span style="min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${esc(f.name)}</span>
                  <span style="display:flex; align-items:center; gap:8px; flex-shrink:0;">
                    <span class="help-text" style="margin:0;">${esc(kb)}</span>
                    ${f.webViewLink ? `<a href="${esc(f.webViewLink)}" target="_blank" rel="noopener" style="color:var(--brand); font-weight:700; text-decoration:none;">Open ↗</a>` : ''}
                  </span>
                </div>`;
              }).join('')}
            </div>`
          : `<div class="help-text">No files stored in your Soul Scripture Library folder yet.</div>`;
      } catch (err) {
        box.classList.remove('hidden');
        box.innerHTML = `<div class="alert alert-danger" style="margin:0;">${esc(err.message)}</div>`;
      }
      btn.disabled = false;
      btn.textContent = 'View Drive Files';
    });

    $('#btn-export-backup')?.addEventListener('click', async () => {
      const data = await window.SoulDB.exportAll();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `soul-scripture-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      toast('Backup exported!');
    });

    $('#btn-import-backup')?.addEventListener('click', () => $('#backup-file-input').click());
    $('#backup-file-input')?.addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const data = JSON.parse(await file.text());
        const count = await window.SoulDB.importBackup(data);
        state.books = await window.SoulDB.getAllBooks();
        toast(`Restored ${count} book(s)!`);
      } catch (err) {
        toast(`Restore failed: ${err.message}`, 4000);
      }
    });

    $('#btn-reset-samples')?.addEventListener('click', () => {
      openModal('Reset Library?', '<p>This clears all imported books and restores the 3 sample books.</p>',
        `<button class="btn btn-sm" id="rs-c">Cancel</button><button class="btn btn-danger btn-sm" id="rs-y">Reset</button>`);
      $('#rs-c')?.addEventListener('click', closeModal);
      $('#rs-y')?.addEventListener('click', async () => {
        await window.SoulDB.clearAll();
        state.books = await window.SoulDB.seedIfEmpty();
        state.activeBookId = null;
        closeModal();
        toast('Sample library restored.');
        navigate('home', { skipHistory: true });
      });
    });

    $('#btn-show-splash')?.addEventListener('click', () => {
      sessionStorage.removeItem('soul_entered');
      $('#app-shell').classList.add('hidden');
      $('#splash-screen').classList.remove('hidden');
    });
  }

  // ===================== Privacy Lock Screen =====================
  function updateLockDots(len) {
    const s = window.SoulAI.getSettings();
    const target = s.pinLength || 4;
    const dots = $('#lock-dots');
    if (!dots) return;
    dots.innerHTML = Array.from({ length: Math.max(target, len) }, (_, i) =>
      `<span class="${i < len ? 'filled' : ''}"></span>`
    ).join('');
  }

  function showLockScreen() {
    const screen = $('#lock-screen');
    const inp = $('#lock-input');
    const err = $('#lock-error');
    if (!screen) return;
    inp.value = '';
    err.classList.add('hidden');
    updateLockDots(0);
    screen.classList.remove('hidden');
    setTimeout(() => inp.focus(), 80);
  }

  async function tryUnlock() {
    const inp = $('#lock-input');
    const err = $('#lock-error');
    const val = (inp.value || '').trim();
    const s = window.SoulAI.getSettings();
    const hash = await window.SoulAI.hashPin(val);
    if (hash === s.pinHash) {
      sessionStorage.setItem('soul_unlocked', '1');
      $('#lock-screen').classList.add('hidden');
      err.classList.add('hidden');
      inp.value = '';
      toast('Unlocked');
    } else {
      err.classList.remove('hidden');
      inp.value = '';
      updateLockDots(0);
    }
  }

  // ===================== Bootstrap =====================
  async function enterApp() {
    sessionStorage.setItem('soul_entered', '1');
    $('#splash-screen').classList.add('hidden');
    $('#app-shell').classList.remove('hidden');
    if (state.books.length && !state.activeBookId) {
      state.activeBookId = state.books[0].id;
    }
    state.chatMessages = state.activeBookId ? await window.SoulDB.getChat(state.activeBookId) : [];
    updateNav();
    render();
  }

  async function init() {
    applyAppTheme();
    state.books = await window.SoulDB.seedIfEmpty();
    restoreNavState();

    // Debounced scroll persistence so jumping between tabs or reloading keeps your place
    let scrollSaveTimer = null;
    window.addEventListener('scroll', () => {
      clearTimeout(scrollSaveTimer);
      scrollSaveTimer = setTimeout(() => {
        saveCurrentScroll();
        persistNavState();
      }, 200);
    }, { passive: true });

    $('#btn-enter-app').addEventListener('click', enterApp);
    $('#btn-skip-login').addEventListener('click', enterApp);
    $('#header-brand').addEventListener('click', () => navigate('home'));
    $('#ai-status-pill').addEventListener('click', () => navigate('profile'));
    $('#modal-close').addEventListener('click', closeModal);
    $('#modal-backdrop').addEventListener('click', (e) => {
      if (e.target.id === 'modal-backdrop') closeModal();
    });

    // Privacy lock keypad bindings
    const lockInp = $('#lock-input');
    lockInp?.addEventListener('input', () => {
      lockInp.value = lockInp.value.replace(/\D/g, '').slice(0, 6);
      updateLockDots(lockInp.value.length);
      $('#lock-error').classList.add('hidden');
    });
    lockInp?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') tryUnlock();
    });
    $('#lock-unlock-btn')?.addEventListener('click', tryUnlock);
    $('#lock-keypad')?.querySelectorAll('button').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.key;
        if (key === 'clear') lockInp.value = '';
        else if (key === 'back') lockInp.value = lockInp.value.slice(0, -1);
        else if (lockInp.value.length < 6) lockInp.value += key;
        updateLockDots(lockInp.value.length);
        $('#lock-error').classList.add('hidden');
        const targetLen = window.SoulAI.getSettings().pinLength || 4;
        if (lockInp.value.length === targetLen) tryUnlock();
      });
    });

    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const view = btn.dataset.view;
        if (view === 'ask' && state.activeBookId) {
          state.chatMessages = await window.SoulDB.getChat(state.activeBookId);
        }
        navigate(view);
      });
    });

    if (sessionStorage.getItem('soul_entered') === '1') {
      enterApp();
    }

    const s = window.SoulAI.getSettings();
    if (s.pinHash && sessionStorage.getItem('soul_unlocked') !== '1') {
      showLockScreen();
    }
  }

  init();
})();
