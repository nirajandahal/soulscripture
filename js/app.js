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
    readerReturnView: null,   // 'ask' when jumped from a citation chip inside Ask
    fromSplashPreview: false, // true when opened via Profile -> View Welcome Screen
    chatMessages: [],
    chatBusy: false,
    askScopeChapter: 'all',  // 'all' or numeric chapter index string
    askScopesByBook: {},
    autoSummarizeOnOpen: false,
    justImportedBookId: null,
    showExcludedImport: false,
    readerSummaryTab: 'none', // default collapsed so actual book text opens first (summary | explain | none)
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
      if (saved.view && saved.view !== 'profile') state.view = saved.view;
      else if (saved.view === 'profile') state.view = 'home';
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

  // Safely highlight search matches inside rendered HTML without touching tag names/attributes
  function highlightHtmlSafe(html, query) {
    const q = (query || '').trim();
    if (!q) return html;
    const re = new RegExp(`(${escapeRegExp(esc(q))})`, 'gi');
    return String(html).split(/(<[^>]+>)/g).map((part) => {
      if (part.startsWith('<')) return part;
      return part.replace(re, '<mark class="search-hit">$1</mark>');
    }).join('');
  }

  // Rich, formatting-preserving chapter body renderer:
  // - Reflows hard-wrapped PDF column breaks into crisp <p> paragraphs (fixes narrow half-screen text!)
  // - Preserves Sanskrit/Devanagari verse blocks (॥, ।), poetry stanzas, dialogue turns, lists,
  //   blockquotes, inline **bold** / *italic* / `code`, speaker labels, subheadings, and dividers.
  function formatChapterContent(rawText, searchQuery = '') {
    const text = String(rawText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
    if (!text) return '';

    const inlineFormat = (s) => {
      let out = esc(s)
        .replace(/`([^`]+)`/g, '<code>$1</code>')
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/(^|[^*])\*([^*\n]+?)\*(?!\*)/g, '$1<em>$2</em>');
      // Subtle bold speaker label for dramatic dialogue / glossary lines (e.g. "राम:" or "Narad:")
      out = out.replace(/^([A-Za-z\u0900-\u097F][A-Za-z\u0900-\u097F\s.]{0,24})\s*:\s+/, (m, label) => {
        if (label.split(/\s+/).length <= 3) {
          return `<span class="reader-speaker">${label}:</span> `;
        }
        return m;
      });
      return out;
    };

    // Unwrap PDF-wrapped prose lines safely while keeping hyphenated words intact
    const joinProseLines = (lines) => {
      let acc = '';
      for (const line of lines) {
        if (!acc) { acc = line; continue; }
        if (/[a-z]-$/.test(acc) && /^[a-z]/.test(line)) {
          acc = acc.slice(0, -1) + line;
        } else {
          acc += ' ' + line;
        }
      }
      return acc;
    };

    const isDivider = (l) => /^(?:[-*_✦•=]\s*){3,}$/.test(l) || /^[✦❖ॐ]+$/.test(l);
    const isVerseLine = (l) => /॥|\|\|/.test(l) || (/[।|]\s*$/.test(l) && l.length <= 105);
    const isQuoteLine = (l) => /^>\s+/.test(l);
    const isUlLine = (l) => /^(?:[-*•▪◦])\s+/.test(l);
    const isOlLine = (l) => /^(?:[0-9]{1,3}|[०-९]{1,3})[.)]\s+\S/.test(l);
    const isDialogueStart = (l) => /^["“‘'—–]/.test(l);
    const isHeadingLine = (l, blockCount) => {
      if (/^#{1,3}\s+/.test(l)) return true;
      if (blockCount < 2) return false;
      if (l.length < 3 || l.length > 58) return false;
      if (/[.,;:?!।॥"'”’]$/.test(l)) return false;
      if (/^(?:["“‘'—–\-*•>])/.test(l)) return false;
      if (l.split(/\s+/).length > 7) return false;
      // Only promote clear structural/date/title-like short standalone lines
      return /^[A-Z\u0900-\u097F0-9०-९]/.test(l) && !/^[a-z]/.test(l);
    };

    const rawBlocks = text.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
    const out = [];

    for (let bi = 0; bi < rawBlocks.length; bi++) {
      const lines = rawBlocks[bi].split('\n').map((l) => l.trim()).filter(Boolean);
      if (!lines.length) continue;

      if (lines.length === 1 && isDivider(lines[0])) {
        out.push('<div class="reader-divider" aria-hidden="true">✦ ✦ ✦</div>');
        continue;
      }

      // Markdown / standalone subheading
      if (lines.length === 1 && isHeadingLine(lines[0], rawBlocks.length)) {
        const cleanHead = lines[0].replace(/^#{1,3}\s+/, '');
        out.push(`<h3 class="reader-subhead">${inlineFormat(cleanHead)}</h3>`);
        continue;
      }

      // Blockquote block
      if (lines.every(isQuoteLine)) {
        const qText = joinProseLines(lines.map((l) => l.replace(/^>\s+/, '')));
        out.push(`<blockquote class="reader-quote">${inlineFormat(qText)}</blockquote>`);
        continue;
      }

      // Bullet list block
      if (lines.every(isUlLine)) {
        out.push(`<ul class="reader-list">${lines.map((l) => `<li>${inlineFormat(l.replace(/^(?:[-*•▪◦])\s+/, ''))}</li>`).join('')}</ul>`);
        continue;
      }

      // Numbered list block
      if (lines.every(isOlLine)) {
        out.push(`<ol class="reader-list">${lines.map((l) => `<li>${inlineFormat(l.replace(/^(?:[0-9]{1,3}|[०-९]{1,3})[.)]\s+/, ''))}</li>`).join('')}</ol>`);
        continue;
      }

      // Sanskrit / Devanagari verse or stanza block (keeps line breaks intentional!)
      const verseHits = lines.filter(isVerseLine).length;
      const avgLineLen = lines.reduce((sum, l) => sum + l.length, 0) / lines.length;
      if (verseHits >= 1 && (lines.some((l) => /॥|\|\|/.test(l)) || (verseHits >= 2 && avgLineLen <= 95))) {
        out.push(`<div class="reader-verse">${lines.map((l) => inlineFormat(l)).join('\n')}</div>`);
        continue;
      }

      // Mixed block (e.g. prose + bullets or heading + paragraph without blank line)
      let proseBuf = [];
      let listBuf = [];
      let listKind = null;
      const flushProse = () => {
        if (!proseBuf.length) return;
        out.push(`<p class="reader-p">${inlineFormat(joinProseLines(proseBuf))}</p>`);
        proseBuf = [];
      };
      const flushList = () => {
        if (!listBuf.length) return;
        const tag = listKind === 'ol' ? 'ol' : 'ul';
        out.push(`<${tag} class="reader-list">${listBuf.map((item) => `<li>${inlineFormat(item)}</li>`).join('')}</${tag}>`);
        listBuf = [];
        listKind = null;
      };

      for (let li = 0; li < lines.length; li++) {
        const line = lines[li];
        if (isDivider(line)) {
          flushProse(); flushList();
          out.push('<div class="reader-divider" aria-hidden="true">✦ ✦ ✦</div>');
        } else if (/^#{1,3}\s+/.test(line)) {
          flushProse(); flushList();
          out.push(`<h3 class="reader-subhead">${inlineFormat(line.replace(/^#{1,3}\s+/, ''))}</h3>`);
        } else if (isUlLine(line)) {
          flushProse();
          if (listKind !== 'ul') { flushList(); listKind = 'ul'; }
          listBuf.push(line.replace(/^(?:[-*•▪◦])\s+/, ''));
        } else if (isOlLine(line)) {
          flushProse();
          if (listKind !== 'ol') { flushList(); listKind = 'ol'; }
          listBuf.push(line.replace(/^(?:[0-9]{1,3}|[०-९]{1,3})[.)]\s+/, ''));
        } else if (isQuoteLine(line)) {
          flushProse(); flushList();
          out.push(`<blockquote class="reader-quote">${inlineFormat(line.replace(/^>\s+/, ''))}</blockquote>`);
        } else {
          flushList();
          // Keep separate dialogue speaker turns as distinct paragraphs
          if (proseBuf.length && isDialogueStart(line) && /[.?!।"”’]$/.test(proseBuf[proseBuf.length - 1])) {
            flushProse();
          }
          proseBuf.push(line);
        }
      }
      flushProse();
      flushList();
    }

    const html = out.join('\n');
    return searchQuery ? highlightHtmlSafe(html, searchQuery) : html;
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
    const navTarget = (state.view === 'book' || state.view === 'reader' || state.view === 'import') ? 'reads' : state.view;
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

  // ===================== Auto-Scroll Reader (Smooth Continuous + By Lines) =====================
  const autoScroll = {
    active: false,
    running: false,
    rafId: null,
    timerId: null,
    lastFrame: 0,
    virtualY: 0
  };

  function getAutoScrollConfig() {
    const s = window.SoulAI.getSettings();
    return {
      onOpen: Boolean(s.autoScrollOnOpen),
      mode: s.autoScrollMode === 'lines' ? 'lines' : 'smooth',
      speed: Math.max(1, Math.min(10, Number(s.autoScrollSpeed) || 3)),
      lines: Math.max(1, Math.min(8, Number(s.autoScrollLines) || 2))
    };
  }

  function syncAutoScrollUI() {
    const cfg = getAutoScrollConfig();
    const bar = $('#autoscroll-bar');
    const fab = $('#autoscroll-fab');
    const toggleBtn = $('#as-toggle');
    const modeBtn = $('#as-mode');
    const linesGrp = $('#as-lines-group');
    const spdVal = $('#as-speed-val');
    const lnsVal = $('#as-lines-val');
    const dockBtn = $('#btn-ch-autoscroll');

    const inReader = state.view === 'reader';
    if (bar) bar.classList.toggle('hidden', !autoScroll.active || !inReader);
    if (fab) fab.classList.toggle('hidden', autoScroll.active || !inReader);
    if (toggleBtn) {
      toggleBtn.textContent = autoScroll.running ? '⏸' : '▶';
      toggleBtn.setAttribute('aria-label', autoScroll.running ? 'Pause auto-scroll' : 'Resume auto-scroll');
    }
    if (modeBtn) {
      modeBtn.textContent = cfg.mode === 'smooth' ? 'Smooth' : 'Lines';
      modeBtn.title = cfg.mode === 'smooth'
        ? 'Continuous smooth glide (tap to switch to By Lines)'
        : 'Step-by-step line scroll (tap to switch to Smooth)';
    }
    if (linesGrp) linesGrp.classList.toggle('hidden', cfg.mode !== 'lines');
    if (spdVal) spdVal.textContent = `Spd ${cfg.speed}`;
    if (lnsVal) lnsVal.textContent = `${cfg.lines} ln`;
    if (dockBtn) {
      dockBtn.classList.toggle('active', autoScroll.running);
      dockBtn.textContent = autoScroll.running ? '⏸ Scrolling' : '▶ Auto-scroll';
    }
  }

  function clearAutoScrollTimers() {
    if (autoScroll.rafId) { cancelAnimationFrame(autoScroll.rafId); autoScroll.rafId = null; }
    if (autoScroll.timerId) { clearTimeout(autoScroll.timerId); autoScroll.timerId = null; }
    autoScroll.lastFrame = 0;
  }

  function pauseAutoScroll() {
    clearAutoScrollTimers();
    autoScroll.running = false;
    syncAutoScrollUI();
  }

  function stopAutoScroll() {
    clearAutoScrollTimers();
    autoScroll.running = false;
    autoScroll.active = false;
    syncAutoScrollUI();
  }

  function measureLineHeightPx() {
    const el = $('#reader-body-text');
    if (el) {
      const cs = getComputedStyle(el);
      const lh = parseFloat(cs.lineHeight);
      if (!Number.isNaN(lh) && lh > 10) return lh;
      const fs = parseFloat(cs.fontSize);
      if (!Number.isNaN(fs) && fs > 8) return fs * 1.85;
    }
    return (window.SoulAI.getSettings().readerFontSize || 17) * 1.85;
  }

  // Option A: Truly continuous silky pixel-by-pixel glide (sub-pixel accumulator avoids stutter)
  function runContinuousSmoothScroll() {
    if (!autoScroll.running || state.view !== 'reader') return;
    autoScroll.virtualY = window.scrollY || window.pageYOffset || 0;
    autoScroll.lastFrame = performance.now();

    const tick = (now) => {
      if (!autoScroll.running || state.view !== 'reader') return;
      const cfg = getAutoScrollConfig();
      if (cfg.mode !== 'smooth') return;
      const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      const dt = Math.min(64, Math.max(0, now - autoScroll.lastFrame)) / 1000;
      autoScroll.lastFrame = now;

      // Speed 1 = ~10 px/s (very calm), 3 = ~24 px/s, 5 = ~40 px/s, 10 = ~90 px/s
      const pxPerSec = 8 + Math.pow(cfg.speed, 1.38) * 3.4;
      autoScroll.virtualY = Math.min(maxScroll, autoScroll.virtualY + pxPerSec * dt);
      window.scrollTo({ top: autoScroll.virtualY, behavior: 'instant' });

      if (autoScroll.virtualY >= maxScroll - 1) {
        pauseAutoScroll();
        toast('Reached end of chapter');
        return;
      }
      autoScroll.rafId = requestAnimationFrame(tick);
    };
    autoScroll.rafId = requestAnimationFrame(tick);
  }

  // Option B: Step-by-step gentle ease-in-out glide by N lines with a short reading pause
  function scheduleNextAutoScrollStep(delayMs) {
    clearAutoScrollTimers();
    if (!autoScroll.running || state.view !== 'reader') return;
    const cfg = getAutoScrollConfig();
    if (cfg.mode === 'smooth') {
      autoScroll.timerId = setTimeout(() => runContinuousSmoothScroll(), delayMs);
    } else {
      autoScroll.timerId = setTimeout(() => runAutoScrollLineStep(), delayMs);
    }
  }

  function runAutoScrollLineStep() {
    if (!autoScroll.running || state.view !== 'reader') return;
    const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    const startY = window.scrollY || window.pageYOffset || 0;
    if (startY >= maxScroll - 4) {
      pauseAutoScroll();
      toast('Reached end of chapter');
      return;
    }
    const cfg = getAutoScrollConfig();
    const stepPx = Math.max(18, Math.round(cfg.lines * measureLineHeightPx()));
    const targetY = Math.min(maxScroll, startY + stepPx);
    const glideMs = Math.max(420, Math.round(1700 - (cfg.speed - 1) * 140));
    const pauseMs = Math.max(120, Math.round(2400 - (cfg.speed - 1) * 255));
    const startTime = performance.now();
    const easeInOut = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);

    const tick = (now) => {
      if (!autoScroll.running || state.view !== 'reader') return;
      if (getAutoScrollConfig().mode !== 'lines') return;
      const p = Math.min(1, (now - startTime) / glideMs);
      window.scrollTo({ top: startY + (targetY - startY) * easeInOut(p), behavior: 'instant' });
      if (p < 1) {
        autoScroll.rafId = requestAnimationFrame(tick);
      } else {
        autoScroll.rafId = null;
        if (targetY >= maxScroll - 4) {
          pauseAutoScroll();
          toast('Reached end of chapter');
        } else {
          scheduleNextAutoScrollStep(pauseMs);
        }
      }
    };
    autoScroll.rafId = requestAnimationFrame(tick);
  }

  function startAutoScroll(initialDelayMs = 180) {
    if (state.view !== 'reader') return;
    clearAutoScrollTimers();
    autoScroll.active = true;
    autoScroll.running = true;
    syncAutoScrollUI();
    scheduleNextAutoScrollStep(initialDelayMs);
  }

  function getChapterLevel(ch) {
    return (ch && ch.level) || window.SoulSplitter.detectHierarchyLevel(ch?.title || '');
  }

  // Ensures bare numeric or empty titles (e.g. "3.", "12.", "१.", "") always display clearly
  function chapterDisplayTitle(ch) {
    const raw = String((ch && ch.title) || '').trim();
    if (!raw) return `Chapter ${(ch?.index ?? 0) + 1}`;
    if (window.SoulSplitter && typeof window.SoulSplitter.cleanOutlineTitle === 'function') {
      return window.SoulSplitter.cleanOutlineTitle(raw) || `Chapter ${(ch?.index ?? 0) + 1}`;
    }
    return raw;
  }

  function navigate(view, opts = {}) {
    if (state.view === 'reader' && view !== 'reader') stopAutoScroll();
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
    if (state.view === 'reader') stopAutoScroll();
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

  function countWords(text) {
    const trimmed = String(text || '').trim();
    return trimmed ? trimmed.split(/\s+/).filter(Boolean).length : 0;
  }

  function applyAppTheme() {
    const theme = window.SoulAI.getSettings().appTheme || 'light';
    document.body.setAttribute('data-theme', theme);
    const metaTheme = document.getElementById('meta-theme-color');
    if (metaTheme) metaTheme.setAttribute('content', theme === 'dark' ? '#111214' : '#f7f7f5');
  }

  function renderBookCard(book) {
    const chCount = book.chapters ? book.chapters.length : 0;
    const isStarted = Boolean(book.hasStarted || (book.visitedChapters && book.visitedChapters.length) || (book.lastChapterIndex || 0) > 0);
    const visitedCount = Array.isArray(book.visitedChapters) ? book.visitedChapters.length : (isStarted ? Math.min(chCount, (book.lastChapterIndex || 0) + 1) : 0);
    const progressPct = chCount > 0 ? Math.round((visitedCount / chCount) * 100) : 0;
    const statusLabel = progressPct > 0 ? `${progressPct}% read` : 'New';
    const subDetail = book.author || book.description || '';
    return `
      <button class="book-card" data-open-book="${esc(book.id)}" type="button">
        <div class="book-cover-minimal" style="background: ${esc(book.coverGradient || COVER_GRADIENTS[0])}">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:6px; position:relative; z-index:1;">
            <div class="book-cover-om">${esc(book.coverMark || 'ॐ')}</div>
            <span class="book-cover-lang">${esc(langBadgeText(book.language))}${book.isBookmarked ? ' · ★' : ''}</span>
          </div>
          <div class="book-cover-title-sm">${esc(book.title)}</div>
        </div>
        <div class="book-meta">
          <div class="book-meta-title">${esc(book.title)}</div>
          ${subDetail ? `<div class="book-meta-desc">${esc(subDetail)}</div>` : ''}
          <div class="book-meta-sub">
            <span>${chCount} ${chCount === 1 ? 'chapter' : 'chapters'}</span>
            <span>${statusLabel}</span>
          </div>
          ${progressPct > 0 ? `<div class="progress-bar"><div class="progress-fill" style="width:${progressPct}%"></div></div>` : ''}
        </div>
      </button>
    `;
  }

  function markChapterVisited(book, idx) {
    book.hasStarted = true;
    book.lastChapterIndex = idx;
    book.lastOpenedAt = Date.now();
    if (!Array.isArray(book.visitedChapters)) book.visitedChapters = [];
    if (!book.visitedChapters.includes(idx)) book.visitedChapters.push(idx);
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
      delete state.chapterQueriesByBook[book.id];
      delete state.kandaKeysByBook[book.id];
      delete state.askScopesByBook[book.id];
      delete state.scrollPositions[`book:${book.id}`];
      Object.keys(state.scrollPositions).forEach((k) => {
        if (k.startsWith(`reader:${book.id}:`)) delete state.scrollPositions[k];
      });
      if (state.smartFindResults?.bookId === book.id) state.smartFindResults = null;
      if (state.activeBookId === book.id) {
        state.activeBookId = null;
        state.chapterQuery = '';
        state.selectedKandaKey = 'all';
        state.chatMessages = [];
        state.askScopeChapter = 'all';
      }
      if (state.justImportedBookId === book.id) state.justImportedBookId = null;
      state.history = state.history.filter((h) => h.activeBookId !== book.id);
      state.books = await window.SoulDB.getAllBooks();
      if (!state.activeBookId && state.books.length) state.activeBookId = state.books[0].id;
      persistNavState();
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

  function updateReaderProgress() {
    if (state.view !== 'reader') return;
    const fill = $('#reader-progress-fill');
    const pctEl = $('#reader-progress-pct');
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const y = Math.max(0, window.scrollY || window.pageYOffset || 0);
    const pct = document.documentElement.scrollHeight <= window.innerHeight + 4
      ? 100
      : Math.min(100, Math.max(0, Math.round((y / maxScroll) * 100)));
    if (fill) fill.style.width = `${pct}%`;
    if (pctEl) pctEl.textContent = `${pct}%`;
  }

  function render() {
    updateHeaderStatus();
    document.body.classList.toggle('view-reader', state.view === 'reader');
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
    syncAutoScrollUI();
  }

  function renderHome(main) {
    const verse = (window.DAILY_VERSES || [])[state.dailyVerseIndex] || window.DAILY_VERSES[0];
    const continueBook = state.books[0] || null;
    const recentBooks = state.books.slice(0, 6);

    main.innerHTML = `
      <input id="home-file-input" type="file" accept=".pdf,.epub,.docx,.txt,.md" hidden />

      ${continueBook ? `
        <div class="card card-warm" style="margin-bottom: 14px;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:12px;">
            <div style="flex:1; min-width:0;">
              <div style="font-size:11px; font-weight:800; color:var(--brand); text-transform:uppercase; letter-spacing:.06em;">Continue Reading · Chapter ${(continueBook.lastChapterIndex || 0) + 1} of ${continueBook.chapters?.length || 1}</div>
              <div style="font-family:var(--font-dev); font-size:16px; font-weight:800; margin-top:3px; line-height:1.35;">${esc(continueBook.title)}</div>
              <div style="font-family:var(--font-dev); font-size:13px; color:var(--text-secondary); margin-top:2px; line-height:1.35;">
                ${esc(continueBook.chapters?.[continueBook.lastChapterIndex || 0]?.title || '')}
              </div>
            </div>
            <button class="btn btn-primary btn-sm" id="btn-continue-read" type="button" style="flex-shrink:0;">Resume</button>
          </div>
        </div>
      ` : ''}

      <div class="hero-verse" style="margin-bottom: 16px;">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
          <div class="hero-verse-label">Daily Verse</div>
          <button class="link-btn" id="btn-next-verse" type="button" style="padding:2px 4px; font-size:12px;">Next ↻</button>
        </div>
        <div class="hero-verse-sanskrit">${esc(verse.sanskrit)}</div>
        <p class="hero-verse-translation">${esc(verse.translation)}</p>
        <div class="hero-source" style="margin-top:8px;">${esc(verse.source)}</div>
      </div>

      ${recentBooks.length ? `
        <div class="section-head" style="margin-top: 6px;">
          <h2 class="section-title">Your Books</h2>
          <div style="display:flex; align-items:center; gap:8px;">
            <button class="btn btn-soft btn-sm" id="home-go-import" type="button">+ Add Book</button>
            <button class="link-btn" id="home-see-all" type="button">All (${state.books.length})</button>
          </div>
        </div>
        <div class="book-grid">
          ${recentBooks.map(renderBookCard).join('')}
        </div>
      ` : `
        <div class="card" style="text-align:center; padding:26px 20px;">
          <div style="font-size:32px; margin-bottom:8px;" aria-hidden="true">📖</div>
          <h2 class="section-title" style="margin:0 0 6px;">Start Your Library</h2>
          <p class="help-text" style="margin:0 auto 16px; max-width:340px;">
            Upload a Nepali, Sanskrit, Hindi, or English PDF, EPUB, DOCX, or TXT file — or paste a direct link. Chapters are split automatically on your device.
          </p>
          <div class="inline-flex-wrap" style="justify-content:center; gap:8px;">
            <button class="btn btn-primary btn-sm" id="home-go-import" type="button">Upload a Book</button>
            <button class="btn btn-soft btn-sm" id="home-import-url" type="button">Import from Link</button>
          </div>
        </div>
      `}
    `;

    $('#btn-next-verse')?.addEventListener('click', () => {
      state.dailyVerseIndex = (state.dailyVerseIndex + 1) % window.DAILY_VERSES.length;
      renderHome(main);
    });
    $('#btn-continue-read')?.addEventListener('click', async () => {
      markChapterVisited(continueBook, continueBook.lastChapterIndex || 0);
      await window.SoulDB.saveBook(continueBook);
      state.readerReturnView = null;
      navigate('reader', { bookId: continueBook.id, chapterIndex: continueBook.lastChapterIndex || 0 });
    });
    $('#home-go-import')?.addEventListener('click', () => $('#home-file-input')?.click());
    $('#home-import-url')?.addEventListener('click', () => openImportUrlModal());
    $('#home-file-input')?.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (file) directUploadAndOpen(file);
    });
    $('#home-see-all')?.addEventListener('click', () => navigate('reads'));
    bindBookCards(main);
  }

  // Clean 2-option "Add a Book" sheet (device file OR direct PDF/EPUB/TXT link)
  function openAddBookSheet() {
    openModal('Add a Book', `
      <div class="sheet-list">
        <button class="sheet-item" id="add-pick-file" type="button">
          <span>
            <strong style="display:block;">Choose file from device</strong>
            <span class="help-text" style="margin:2px 0 0; font-weight:500;">PDF, EPUB, DOCX, TXT, MD</span>
          </span>
          <span aria-hidden="true" style="color:var(--text-muted); font-size:18px;">›</span>
        </button>
        <button class="sheet-item" id="add-pick-url" type="button">
          <span>
            <strong style="display:block;">Import from link</strong>
            <span class="help-text" style="margin:2px 0 0; font-weight:500;">Paste a direct .pdf, .epub, or .txt URL</span>
          </span>
          <span aria-hidden="true" style="color:var(--text-muted); font-size:18px;">›</span>
        </button>
      </div>
    `);
    $('#add-pick-file')?.addEventListener('click', () => {
      closeModal();
      const inp = $('#nav-upload-input');
      if (inp) { inp.value = ''; inp.click(); }
    });
    $('#add-pick-url')?.addEventListener('click', () => openImportUrlModal());
  }

  function guessFileNameFromUrl(urlObj, contentType = '') {
    const seg = decodeURIComponent((urlObj.pathname || '').split('/').filter(Boolean).pop() || '');
    if (/\.(pdf|epub|docx|txt|md)$/i.test(seg)) return seg;
    const ct = (contentType || '').toLowerCase();
    const ext = ct.includes('epub') ? '.epub'
      : ct.includes('wordprocessingml') ? '.docx'
      : ct.includes('text/plain') ? '.txt'
      : '.pdf';
    const base = seg.replace(/[^a-zA-Z0-9\u0900-\u097F._ -]/g, '').trim() || 'imported-book';
    return base.toLowerCase().endsWith(ext) ? base : `${base}${ext}`;
  }

  function openImportUrlModal(initialUrl = '') {
    openModal(
      'Import Book from Link',
      `
        <div class="field" style="margin-bottom:10px;">
          <label for="imp-url-input">Direct file URL</label>
          <input id="imp-url-input" class="input" type="url" inputmode="url" placeholder="https://example.com/book.pdf" value="${esc(initialUrl)}" />
          <div class="help-text" style="margin-top:6px;">
            Works with direct public <strong>.pdf</strong>, <strong>.epub</strong>, <strong>.docx</strong>, or <strong>.txt</strong> links (e.g., GitHub Raw, Archive.org). Some websites block direct browser downloads for security.
          </div>
        </div>
        <div id="imp-url-status" class="alert alert-info hidden" style="margin:8px 0 0; display:flex; align-items:center; gap:8px;">
          <span class="spinner spinner-dark"></span>
          <span id="imp-url-status-text">Downloading file…</span>
        </div>
        <div id="imp-url-error" class="alert alert-warning hidden" style="margin:8px 0 0;"></div>
      `,
      `<button class="btn btn-sm" id="imp-url-cancel" type="button">Cancel</button>
       <button class="btn btn-primary btn-sm" id="imp-url-go" type="button">Download &amp; Open</button>`
    );

    const inp = $('#imp-url-input');
    const errBox = $('#imp-url-error');
    const statusBox = $('#imp-url-status');
    const statusTxt = $('#imp-url-status-text');
    const goBtn = $('#imp-url-go');
    setTimeout(() => inp?.focus(), 60);

    const showErr = (msg) => {
      statusBox?.classList.add('hidden');
      if (errBox) { errBox.textContent = msg; errBox.classList.remove('hidden'); }
      if (goBtn) { goBtn.disabled = false; goBtn.textContent = 'Download & Open'; }
    };

    const runImport = async () => {
      errBox?.classList.add('hidden');
      const raw = (inp?.value || '').trim();
      if (!raw) return showErr('Please paste a PDF or book URL first.');
      let parsedUrl;
      try {
        parsedUrl = new URL(raw);
      } catch (_) {
        return showErr('That does not look like a valid link. Include https:// at the start.');
      }
      if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
        return showErr('Only http:// and https:// links are supported.');
      }

      if (goBtn) { goBtn.disabled = true; goBtn.textContent = 'Downloading…'; }
      statusBox?.classList.remove('hidden');
      if (statusTxt) statusTxt.textContent = 'Connecting to link…';

      try {
        const resp = await fetch(parsedUrl.href, { mode: 'cors' });
        if (!resp.ok) {
          return showErr(`Could not download this file (HTTP ${resp.status}). Check the link, or download it to your device and choose "Choose file from device".`);
        }
        const contentType = (resp.headers.get('content-type') || '').toLowerCase();
        if (contentType.includes('text/html')) {
          return showErr('This link opens a webpage (like a viewer or login page) instead of a direct PDF file. Download the PDF manually to your device and upload it.');
        }

        const contentLen = Number(resp.headers.get('content-length') || 0);
        if (contentLen > 90 * 1024 * 1024) {
          return showErr(`This file is very large (${Math.round(contentLen / 1048576)} MB). Please download it manually and upload from your device.`);
        }

        if (statusTxt) statusTxt.textContent = 'Downloading file into your browser…';
        const blob = await resp.blob();
        if (!blob || blob.size < 20) {
          return showErr('The downloaded file was empty. Please save it to your device and upload it directly.');
        }
        if ((blob.type || '').toLowerCase().includes('text/html')) {
          return showErr('This link returned a webpage instead of a PDF. Please download the file manually and upload it.');
        }

        const fileName = guessFileNameFromUrl(parsedUrl, contentType || blob.type);
        const file = new File([blob], fileName, { type: blob.type || contentType || 'application/pdf' });
        closeModal();
        await directUploadAndOpen(file);
      } catch (err) {
        // Browsers throw TypeError on CORS blocks or network failures
        showErr('This site blocked direct download (CORS or network restriction). Please download the PDF to your device and tap "Upload → Choose file from device".');
      }
    };

    $('#imp-url-cancel')?.addEventListener('click', closeModal);
    goBtn?.addEventListener('click', runImport);
    inp?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); runImport(); }
    });
  }

  async function directUploadAndOpen(file) {
    if (!file) return;
    state.readsUploadStatus = `Reading "${file.name}"...`;
    if (state.view !== 'reads') navigate('reads');
    else renderReads($('#main-content'));
    try {
      const parsed = await window.SoulParser.parseFile(file, (p, total) => {
        state.readsUploadStatus = `Extracting page ${p} of ${total} from "${file.name}"...`;
        const el = $('#reads-upload-status-text');
        if (el) el.textContent = state.readsUploadStatus;
      });
      state.readsUploadStatus = '';

      if (parsed.isScanned || parsed.isLegacyFont) {
        parsed.sourceFile = file;
        initDraftFromParsed(parsed);
        navigate('import');
        toast(parsed.isScanned ? 'Scanned PDF — run Vision OCR to extract text' : 'Legacy Nepali font detected — check encoding preview', 4000);
        return;
      }

      const split = window.SoulSplitter.autoSplit(parsed, undefined, parsed.language);
      const kept = split.chapters.filter((c) => c.included !== false);
      const excluded = split.chapters.filter((c) => c.included === false);
      const finalChapters = kept.length ? kept : split.chapters;
      const id = `book-${Date.now()}`;
      const newBook = {
        id,
        title: parsed.title || file.name.replace(/\.[^.]+$/, ''),
        author: '',
        language: parsed.language,
        coverGradient: COVER_GRADIENTS[state.books.length % COVER_GRADIENTS.length],
        coverMark: getCoverMark(parsed.title, parsed.language),
        description: `Imported ${parsed.format.toUpperCase()} (${finalChapters.length} chapters).`,
        source: 'imported',
        isBookmarked: false,
        hasStarted: false,
        visitedChapters: [],
        createdAt: Date.now(),
        lastOpenedAt: Date.now(),
        lastChapterIndex: 0,
        excludedCount: excluded.length,
        isGarbledFont: Boolean(parsed.isGarbledFont),
        chapters: finalChapters.map((c, idx) => ({
          index: idx,
          title: (c.title || '').trim() || `Chapter ${idx + 1}`,
          level: c.level || window.SoulSplitter.detectHierarchyLevel(c.title),
          outlineDepth: c.outlineDepth,
          isContainerOnly: Boolean(c.isContainerOnly),
          content: c.content
        }))
      };
      await window.SoulDB.saveBook(newBook);
      state.books = await window.SoulDB.getAllBooks();
      state.justImportedBookId = null;
      state.chapterQuery = '';
      state.selectedKandaKey = 'all';
      toast(`Added "${newBook.title}" (${newBook.chapters.length} chapters)`, 3000);
      if (window.SoulDrive) window.SoulDrive.silentBackupBook(file);
      navigate('book', { bookId: id });
    } catch (err) {
      state.readsUploadStatus = '';
      toast(`Could not read file: ${err.message}`, 4500);
      renderReads($('#main-content'));
    }
  }

  function renderReads(main) {
    const buildReadsResultsHtml = () => {
      const q = state.readsQuery.trim().toLowerCase();
      const filtered = state.books.filter((b) => {
        if (state.readsFilter === 'bookmarked' && !b.isBookmarked) return false;
        if (['sanskrit', 'nepali', 'hindi', 'english'].includes(state.readsFilter) && b.language !== state.readsFilter) return false;
        if (!q) return true;
        return `${b.title} ${b.author || ''} ${b.description || ''}`.toLowerCase().includes(q);
      });
      if (filtered.length) return `<div class="book-grid">${filtered.map(renderBookCard).join('')}</div>`;
      const hasActiveFilter = Boolean(q || state.readsFilter !== 'all');
      return `<div class="empty-state" style="padding:36px 20px;">
        <div class="empty-state-icon">📚</div>
        <div style="font-weight:700; color:var(--text); margin-bottom:4px;">${hasActiveFilter ? 'No matching books found' : 'Your library is empty'}</div>
        <div style="font-size:13.5px; color:var(--text-secondary); max-width:320px; margin:0 auto;">
          ${hasActiveFilter ? 'Try a different search or filter.' : 'Upload a PDF, EPUB, DOCX, or TXT file — or import from a direct link.'}
        </div>
        <div class="inline-flex-wrap" style="justify-content:center; margin-top:16px; gap:8px;">
          ${hasActiveFilter ? `<button class="btn btn-soft btn-sm" id="btn-reset-reads-filter" type="button">Show all books</button>` : ''}
          <button class="btn ${hasActiveFilter ? '' : 'btn-primary'} btn-sm" id="empty-import-btn" type="button">Upload Book</button>
          ${hasActiveFilter ? '' : `<button class="btn btn-soft btn-sm" id="empty-url-btn" type="button">Import from Link</button>`}
        </div>
      </div>`;
    };

    const bindReadsResults = () => {
      const box = $('#reads-results-container');
      if (!box) return;
      bindBookCards(box);
      $('#empty-import-btn')?.addEventListener('click', () => $('#reads-file-input')?.click());
      $('#empty-url-btn')?.addEventListener('click', () => openImportUrlModal());
      $('#btn-reset-reads-filter')?.addEventListener('click', () => {
        state.readsQuery = '';
        state.readsFilter = 'all';
        persistNavState();
        renderReads(main);
      });
    };

    // Only show language chips that actually exist in the user's library (fewer pills on mobile!)
    const presentLangs = [...new Set(state.books.map((b) => b.language))];
    const filterOptions = ['all', ...presentLangs, ...(state.books.some((b) => b.isBookmarked) ? ['bookmarked'] : [])];

    main.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; margin-bottom:12px;">
        <h1 class="page-title">Library</h1>
        <div style="display:flex; align-items:center; gap:6px;">
          <input id="reads-file-input" type="file" accept=".pdf,.epub,.docx,.txt,.md" hidden />
          <button class="btn btn-primary btn-sm" id="reads-add-book" type="button">+ Add Book</button>
        </div>
      </div>

      ${state.readsUploadStatus ? `
        <div class="alert alert-info" style="display:flex; align-items:center; gap:8px; margin-bottom:12px;">
          <span class="spinner spinner-dark"></span>
          <span id="reads-upload-status-text">${esc(state.readsUploadStatus)}</span>
        </div>
      ` : ''}

      ${state.books.length ? `<input id="reads-search" class="input" type="search" placeholder="Search your library..." value="${esc(state.readsQuery)}" />` : ''}

      ${filterOptions.length > 2 ? `
        <div class="chip-row">
          ${filterOptions.map((f) => `
            <button class="chip ${state.readsFilter === f ? 'active' : ''}" data-filter="${f}" type="button">
              ${f === 'all' ? 'All' : f === 'bookmarked' ? '★ Saved' : langBadgeText(f)}
            </button>
          `).join('')}
        </div>
      ` : '<div style="height:12px;"></div>'}

      <div id="reads-results-container">${buildReadsResultsHtml()}</div>
    `;

    $('#reads-add-book')?.addEventListener('click', () => $('#reads-file-input')?.click());
    $('#reads-file-input')?.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (file) directUploadAndOpen(file);
    });

    // IME-safe search: update ONLY the results container, never destroy the input while typing!
    $('#reads-search')?.addEventListener('input', (e) => {
      state.readsQuery = e.target.value;
      persistNavState();
      const box = $('#reads-results-container');
      if (box) {
        box.innerHTML = buildReadsResultsHtml();
        bindReadsResults();
      }
    });
    main.querySelectorAll('[data-filter]').forEach((chip) => {
      chip.addEventListener('click', () => {
        state.readsFilter = chip.dataset.filter;
        persistNavState();
        main.querySelectorAll('[data-filter]').forEach((c) => c.classList.toggle('active', c.dataset.filter === state.readsFilter));
        const box = $('#reads-results-container');
        if (box) {
          box.innerHTML = buildReadsResultsHtml();
          bindReadsResults();
        }
      });
    });
    bindReadsResults();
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
        // Preserve per-book saved search query & Kanda selection!
        state.chapterQuery = state.chapterQueriesByBook[id] || '';
        state.selectedKandaKey = state.kandaKeysByBook[id] || 'all';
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

    // Build Kanda enclosure groups when the book actually has Kandas/Parts
    const kandaGroups = [];
    if (hasKandas) {
      let currentGroup = null;
      allChapters.forEach((ch, i) => {
        const level = levels[i];
        const item = { ch, level };
        if (level === 'kanda') {
          currentGroup = { key: String(ch.index), kandaItem: item, children: [], palette: kandaGroups.length % 4 };
          kandaGroups.push(currentGroup);
        } else if (currentGroup) {
          currentGroup.children.push(item);
        } else {
          currentGroup = { key: 'intro', kandaItem: null, children: [item], palette: 0 };
          kandaGroups.push(currentGroup);
        }
      });
    }

    // Validate selectedKandaKey belongs to this book
    if (state.selectedKandaKey !== 'all' && !kandaGroups.some((g) => g.key === state.selectedKandaKey)) {
      state.selectedKandaKey = 'all';
    }

    const kandaGroupTerm = (() => {
      const first = kandaGroups.find((g) => g.kandaItem)?.kandaItem?.ch?.title || '';
      return window.SoulSplitter.levelLabel('kanda', first);
    })();

    const buildChapterRow = ({ ch, level, hits }, insideKanda, q) => {
      const isLast = Boolean(book.hasStarted && book.lastChapterIndex === ch.index);
      const wc = countWords(ch.content);
      const mins = Math.max(1, Math.round(wc / 180));
      const lvlLabel = window.SoulSplitter.levelLabel(level, ch.title);
      const snippetText = q ? extractMatchSnippet(ch.content, q, 85) : (ch.content || '').replace(/\s+/g, ' ').trim().slice(0, 170);
      return `
        <button class="chapter-clean-row level-${level} ${insideKanda && level === 'subchapter' ? 'under-kanda' : ''} ${isLast ? 'is-last-read' : ''}" data-open-chapter="${ch.index}" type="button">
          <div class="chapter-clean-main">
            <div class="chapter-clean-title">${q ? highlightText(chapterDisplayTitle(ch), q) : esc(chapterDisplayTitle(ch))}</div>
            <p class="chapter-clean-snippet">${q ? highlightText(snippetText, q) : esc(snippetText)}</p>
            <div class="chapter-clean-meta">
              <span class="badge ${level === 'kanda' ? 'badge-kanda' : level === 'subchapter' ? 'badge-subchapter' : ''}" style="font-size:10.5px; padding:1px 7px;">${esc(lvlLabel)} ${ch.index + 1}</span>
              <span>${wc} words · ~${mins} min</span>
              ${isLast ? '<span class="badge badge-brand" style="font-size:10.5px; padding:1px 7px;">Last read</span>' : ''}
              ${ch.summary ? '<span class="badge badge-success" style="font-size:10.5px; padding:1px 7px;">Summarized</span>' : ''}
              ${ch.englishTranslation ? '<span class="badge badge-brand" style="font-size:10.5px; padding:1px 7px;">EN</span>' : ''}
              ${q && hits > 0 ? `<span class="badge badge-brand" style="font-size:10.5px; padding:1px 7px;">${hits} ${hits === 1 ? 'match' : 'matches'}</span>` : ''}
            </div>
          </div>
          <span class="chapter-clean-right">
            <span aria-hidden="true" style="font-size:18px;line-height:1;">›</span>
          </span>
        </button>`;
    };

    const buildResultsHtml = () => {
      const q = state.chapterQuery.trim();
      const qLow = q.toLowerCase();
      const decorated = allChapters.map((ch, i) => ({
        ch,
        level: levels[i],
        hits: q ? countMatches(`${ch.title}\n${ch.content}`, q) : 0
      }));
      const filteredFlat = q
        ? decorated.filter(({ ch, hits }) => hits > 0 || `${ch.title} ${ch.content}`.toLowerCase().includes(qLow))
        : decorated;
      const totalBookHits = filteredFlat.reduce((n, item) => n + item.hits, 0);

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
                  <span class="badge badge-kanda">${esc(window.SoulSplitter.levelLabel('kanda', g.kandaItem.ch.title))} ${kandaGroups.filter((x) => x.kandaItem).indexOf(g) + 1}</span>
                  <span>${esc(g.kandaItem.ch.title)}</span>
                </h3>
                <span class="kanda-group-meta">${g.children.length} ${g.children.length === 1 ? 'chapter inside' : 'chapters inside'}</span>
              </div>
              ${g.kandaItem.ch.isContainerOnly ? '' : buildChapterRow({ ch: g.kandaItem.ch, level: g.kandaItem.level, hits: 0 }, true, '')}
            ` : `
              <div class="kanda-group-header">
                <h3 class="kanda-group-title">Opening Chapters</h3>
                <span class="kanda-group-meta">${g.children.length} ${g.children.length === 1 ? 'chapter' : 'chapters'}</span>
              </div>
            `}
            ${g.children.map((item) => buildChapterRow({ ch: item.ch, level: item.level, hits: 0 }, true, '')).join('')}
          </section>
        `).join('');
      } else {
        listHtml = filteredFlat.length
          ? filteredFlat.map((item) => buildChapterRow(item, false, q)).join('')
          : `<div class="empty-state">No chapters matched "${esc(state.chapterQuery)}".</div>`;
      }

      const metaLine = q
        ? `<div class="help-text" style="margin:0 0 8px;">${totalBookHits} ${totalBookHits === 1 ? 'match' : 'matches'} across ${filteredFlat.length} ${filteredFlat.length === 1 ? 'chapter' : 'chapters'}</div>`
        : '';
      const legend = (hasSubchapters && !hasKandas && !q)
        ? `<div class="hierarchy-legend"><span><span class="legend-dot" style="background:#ffb894;"></span>Chapter</span><span><span class="legend-dot" style="background:#2b7a8b;"></span>Sub-chapter</span></div>`
        : '';
      return `${metaLine}${legend}<div class="chapter-list">${listHtml}</div>`;
    };

    const bindChapterRows = (root) => {
      root.querySelectorAll('[data-open-chapter]').forEach((row) => {
        row.addEventListener('click', async () => {
          const idx = Number(row.dataset.openChapter);
          markChapterVisited(book, idx);
          await window.SoulDB.saveBook(book);
          state.justImportedBookId = null;
          state.autoSummarizeOnOpen = false;
          state.readerReturnView = null;
          state.readerShowEnglish = false;
          state.readerEnglishOnly = false;
          state.readerSummaryTab = 'none';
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
    };

    const q = state.chapterQuery.trim();
    const resumeIdx = Math.max(0, Math.min(book.lastChapterIndex || 0, Math.max(0, allChapters.length - 1)));
    const primaryLabel = book.hasStarted ? `Continue Ch. ${resumeIdx + 1}` : 'Read Chapter 1';

    main.innerHTML = `
      <button class="go-back" id="book-back" type="button">← Library</button>

      <div class="book-header">
        <div class="book-header-info">
          <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:6px;">
            <span class="badge badge-brand">${esc(langBadgeText(book.language))}</span>
            <span class="badge">${allChapters.length} ${allChapters.length === 1 ? 'chapter' : 'chapters'}</span>
            ${book.isBookmarked ? '<span class="badge badge-success">★ Saved</span>' : ''}
          </div>
          <h1 class="book-header-title">${esc(book.title)}</h1>
          ${book.author ? `<p class="book-header-sub" style="font-weight:600; color:var(--text);">${esc(book.author)}</p>` : ''}
          <p class="book-header-sub">${esc(book.description || 'Tap any chapter below to read, summarize, or translate.')}</p>
        </div>
        <div class="book-thumb" style="background: ${esc(book.coverGradient || COVER_GRADIENTS[0])}">
          <div class="book-cover-om">${esc(book.coverMark || 'ॐ')}</div>
          <div class="book-cover-title">${esc(book.title)}</div>
        </div>
      </div>

      <div style="display:flex; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:14px;">
        <button class="btn btn-primary btn-sm" id="btn-book-primary-read" type="button" ${allChapters.length ? '' : 'disabled'}>${primaryLabel}</button>
        <button class="btn btn-soft btn-sm" id="btn-ask-book-top" type="button">Ask this book</button>
        <button class="btn btn-sm" id="btn-book-more" type="button" aria-label="More book options">More ⋯</button>
      </div>

      ${book.isGarbledFont ? `
        <div class="alert alert-warning" style="margin-bottom:12px;">
          <strong>Font notice:</strong> This PDF’s embedded text layer has some corrupted characters (common in older Hindi/Sanskrit scans). Chapter names are intact; open <strong>More ⋯ → Paste / Re-split tool</strong> if you want to re-read pages cleanly with Gemini Vision OCR.
        </div>
      ` : ''}

      ${book.bookSummary && state.showBookSummaryInline ? `
        <div id="book-summary-inline" class="reader-summary-box" style="margin-top:0; margin-bottom:14px;">
          <div class="reader-summary-head">
            <span>Book Summary</span>
            <div style="display:flex; gap:10px;">
              <button class="link-btn" id="btn-regen-book-summary" type="button" style="padding:0;font-size:11.5px;">Regenerate</button>
              <button class="link-btn" id="btn-hide-book-summary" type="button" style="padding:0;font-size:11.5px;color:var(--text-muted);">Hide</button>
            </div>
          </div>
          <div class="formatted-text">${formatRichText(book.bookSummary)}</div>
        </div>
      ` : ''}

      ${hasKandas && !q ? `
        <div class="kanda-filter-bar">
          <label for="kanda-select">${esc(kandaGroupTerm)}:</label>
          <select id="kanda-select" class="select">
            <option value="all" ${state.selectedKandaKey === 'all' ? 'selected' : ''}>All ${esc(kandaGroupTerm)}s (${kandaGroups.filter((g) => g.kandaItem).length})</option>
            ${kandaGroups.map((g) => `
              <option value="${esc(g.key)}" ${state.selectedKandaKey === g.key ? 'selected' : ''}>
                ${esc(g.kandaItem ? g.kandaItem.ch.title : 'Opening Chapters')} (${g.children.length + (g.kandaItem ? 1 : 0)})
              </option>
            `).join('')}
          </select>
        </div>
      ` : ''}

      <div class="search-input-wrap" style="margin-bottom:10px;">
        <input id="chapter-search" class="input" type="search" placeholder="Search chapters or describe a scene…" value="${esc(state.chapterQuery)}" />
        <button class="search-spark-btn" id="btn-smart-find" type="button" title="AI scene search (uses Gemini key)" aria-label="AI scene search" ${state.smartFindBusy ? 'disabled' : ''}>
          ${state.smartFindBusy ? '<span class="spinner spinner-dark"></span>' : '✨'}
        </button>
      </div>

      ${state.smartFindError ? `<div class="alert alert-warning" style="margin-bottom:12px;">${esc(state.smartFindError)}</div>` : ''}

      ${state.smartFindResults && state.smartFindResults.bookId === book.id && state.smartFindResults.query === q && q ? `
        <div class="smart-find-box">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
            <strong style="font-size:13.5px; color:var(--brand-dark);">✨ Scene matches for "${esc(q)}"</strong>
            <button class="link-btn" id="btn-close-smart-find" type="button" style="padding:0; font-size:12px;">Dismiss</button>
          </div>
          ${state.smartFindResults.items.length ? state.smartFindResults.items.map((item) => `
            <div class="smart-find-item">
              <div class="smart-find-item-head">
                <span style="font-family:var(--font-dev); font-weight:700; font-size:14px;">${esc(item.chapter.title)}</span>
                <span class="badge ${item.confidence === 'high' ? 'badge-success' : 'badge-brand'}">${item.confidence === 'high' ? 'Strong' : 'Possible'}</span>
              </div>
              <p class="smart-find-reason">${esc(item.reason)}</p>
              <div class="inline-flex-wrap" style="gap:6px;">
                <button class="btn btn-primary btn-sm" data-sf-read="${item.chapterIndex}" type="button">Read →</button>
                <button class="btn btn-sm" data-sf-ask="${item.chapterIndex}" type="button">Ask Chapter</button>
              </div>
            </div>
          `).join('') : `<p class="help-text" style="margin:6px 0 0;">No matching scene found. Try simpler words.</p>`}
        </div>
      ` : ''}

      <div id="book-chapter-results">${buildResultsHtml()}</div>
    `;

    const generateBookSummary = async (force = false) => {
      if (book.bookSummary && !force) {
        state.showBookSummaryInline = !state.showBookSummaryInline;
        renderBook(main);
        if (state.showBookSummaryInline) {
          requestAnimationFrame(() => $('#book-summary-inline')?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
        }
        return;
      }
      toast('Summarizing book chapters…', 4000);
      try {
        const summary = await window.SoulAI.summarizeBook(book, (done, total) => {
          toast(`Summarizing chapter ${done} of ${total}…`, 3000);
        });
        book.bookSummary = summary;
        state.showBookSummaryInline = true;
        await window.SoulDB.saveBook(book);
        toast('Book summary saved on this device');
        renderBook(main);
      } catch (err) {
        toast(`Error: ${err.message}`, 4500);
        renderBook(main);
      }
    };

    $('#book-back')?.addEventListener('click', () => navigate('reads', { restoreScroll: true }));
    $('#btn-ask-book-top')?.addEventListener('click', () => openAskForBook(book.id));
    $('#btn-book-primary-read')?.addEventListener('click', async () => {
      if (!allChapters.length) return;
      markChapterVisited(book, resumeIdx);
      await window.SoulDB.saveBook(book);
      state.readerReturnView = null;
      state.readerShowEnglish = false;
      state.readerEnglishOnly = false;
      state.readerSummaryTab = 'none';
      state.readerSearchOpen = false;
      navigate('reader', { bookId: book.id, chapterIndex: resumeIdx });
    });

    $('#btn-book-more')?.addEventListener('click', () => {
      const summaryLabel = book.bookSummary
        ? (state.showBookSummaryInline ? 'Hide book summary' : 'Show book summary')
        : 'Summarize whole book';
      openModal(book.title, `
        <div class="sheet-list">
          <button class="sheet-item" id="bs-summary" type="button"><span>✨ ${summaryLabel}</span></button>
          <button class="sheet-item" id="bs-bookmark" type="button"><span>${book.isBookmarked ? '★ Remove bookmark' : '☆ Bookmark book'}</span></button>
          <button class="sheet-item" id="bs-edit" type="button"><span>Edit book details</span></button>
          <button class="sheet-item" id="bs-tools" type="button"><span>Paste / Re-split tool</span></button>
          <button class="sheet-item danger" id="bs-delete" type="button"><span>Delete book</span></button>
        </div>
      `);
      $('#bs-summary')?.addEventListener('click', () => { closeModal(); generateBookSummary(false); });
      $('#bs-bookmark')?.addEventListener('click', async () => {
        closeModal();
        book.isBookmarked = !book.isBookmarked;
        await window.SoulDB.saveBook(book);
        toast(book.isBookmarked ? 'Bookmarked' : 'Bookmark removed');
        renderBook(main);
      });
      $('#bs-edit')?.addEventListener('click', () => {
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
      $('#bs-tools')?.addEventListener('click', () => { closeModal(); navigate('import'); });
      $('#bs-delete')?.addEventListener('click', () => { closeModal(); confirmDeleteBook(book, 'reads'); });
    });

    $('#kanda-select')?.addEventListener('change', (e) => {
      state.selectedKandaKey = e.target.value;
      if (state.activeBookId) state.kandaKeysByBook[state.activeBookId] = state.selectedKandaKey;
      persistNavState();
      renderBook(main);
    });
    $('#btn-close-smart-find')?.addEventListener('click', () => {
      state.smartFindResults = null;
      renderBook(main);
    });
    const runSmartFind = async () => {
      const query = (state.chapterQuery || '').trim();
      if (!query) return toast('Type a scene or phrase first');
      if (state.smartFindResults && state.smartFindResults.bookId === book.id && state.smartFindResults.query === query) return;
      state.smartFindBusy = true;
      state.smartFindError = '';
      renderBook(main);
      try {
        const items = await window.SoulAI.smartFindChapters(book, query, 5);
        state.smartFindResults = { bookId: book.id, query, items };
        if (!items.length) toast('No matching scene found.');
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
        markChapterVisited(book, idx);
        await window.SoulDB.saveBook(book);
        state.readerSearchOpen = false;
        state.readerSummaryTab = 'none';
        navigate('reader', { bookId: book.id, chapterIndex: idx });
      });
    });
    main.querySelectorAll('[data-sf-ask]').forEach((btn) => {
      btn.addEventListener('click', () => openAskForBook(book.id, Number(btn.dataset.sfAsk)));
    });

    // IME-safe live filtering: replace only the results container so mobile keyboards stay open
    const searchInput = $('#chapter-search');
    let searchComposing = false;
    const applyChapterSearch = () => {
      state.chapterQuery = searchInput.value;
      if (state.activeBookId) state.chapterQueriesByBook[state.activeBookId] = state.chapterQuery;
      state.smartFindError = '';
      const box = $('#book-chapter-results');
      if (box) {
        box.innerHTML = buildResultsHtml();
        bindChapterRows(box);
      }
    };
    searchInput?.addEventListener('compositionstart', () => { searchComposing = true; });
    searchInput?.addEventListener('compositionend', () => { searchComposing = false; applyChapterSearch(); });
    searchInput?.addEventListener('input', () => { if (!searchComposing) applyChapterSearch(); });

    const resultsRoot = $('#book-chapter-results');
    if (resultsRoot) bindChapterRows(resultsRoot);

    $('#btn-regen-book-summary')?.addEventListener('click', () => generateBookSummary(true));
    $('#btn-hide-book-summary')?.addEventListener('click', () => {
      state.showBookSummaryInline = false;
      renderBook(main);
    });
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
      ? { label: 'Simple Explanation', text: ch.explanation, type: 'explain' }
      : ch.summary && state.readerSummaryTab !== 'none'
        ? { label: 'Chapter Summary', text: ch.summary, type: 'summary' }
        : null;

    const rsQuery = state.readerSearchQuery.trim();
    const isNonEnglish = book.language !== 'english' || /[\u0900-\u097F]/.test((ch.content || '').slice(0, 1500));
    const showEnBox = isNonEnglish && ch.englishTranslation && state.readerShowEnglish;
    const hideOriginal = showEnBox && state.readerEnglishOnly;

    const isDevanagari = /[\u0900-\u097F]/.test((ch.content || '').slice(0, 1500));
    const fontStyle = settings.readerFontStyle === 'sans' ? 'sans' : 'serif';
    const widthMode = settings.readerWidth === 'wide' ? 'wide' : 'normal';

    const buildBodyHtml = () => {
      const q = state.readerSearchQuery.trim();
      return formatChapterContent(
        ch.content,
        (state.readerSearchOpen && q && state.readerSearchScope === 'chapter') ? q : ''
      );
    };

    const buildSearchFeedbackHtml = () => {
      const q = state.readerSearchQuery.trim();
      if (!q) return '';
      if (state.readerSearchScope === 'chapter') {
        const hits = countMatches(ch.content, q);
        return `
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-top:8px; font-size:12px;">
            <span>${hits > 0 ? `Match <strong>${Math.min(state.readerSearchActiveHit + 1, hits)}</strong> of <strong>${hits}</strong>` : 'No matches in this chapter'}</span>
            ${hits > 1 ? `
              <div style="display:flex; gap:5px;">
                <button class="btn btn-sm" id="r-hit-prev" type="button">↑ Prev</button>
                <button class="btn btn-sm" id="r-hit-next" type="button">↓ Next</button>
              </div>
            ` : ''}
          </div>`;
      }
      const results = book.chapters
        .map((c) => ({ ch: c, hits: countMatches(`${c.title}\n${c.content}`, q) }))
        .filter((r) => r.hits > 0);
      return `
        <div class="reader-search-results">
          ${results.length
            ? results.map(({ ch: rc, hits }) => `
                <button class="search-result-item" data-jump-search-ch="${rc.index}" type="button">
                  <div class="search-result-title">
                    <span>${highlightText(rc.title, q)}</span>
                    <span class="badge badge-brand">${hits} ${hits === 1 ? 'hit' : 'hits'}</span>
                  </div>
                  <div>${highlightText(extractMatchSnippet(rc.content, q, 65), q)}</div>
                </button>
              `).join('')
            : `<div class="help-text" style="margin:4px 0 0;">No matches found in this book.</div>`}
        </div>`;
    };

    const wordCount = countWords(ch.content);
    const readMins = Math.max(1, Math.round(wordCount / 180));
    const progressPct = Math.round(((idx + 1) / book.chapters.length) * 100);
    const prevCh = idx > 0 ? book.chapters[idx - 1] : null;
    const nextCh = idx < book.chapters.length - 1 ? book.chapters[idx + 1] : null;

    main.innerHTML = `
      <article id="reader-article" class="reader-shell reader-v2 theme-${esc(settings.readerTheme)} font-${fontStyle} width-${widthMode}">
        <div class="reader-sticky-top">
          <div class="reader-slim-bar">
            <button class="circle-icon-btn" id="reader-back" type="button" title="${state.readerReturnView === 'ask' ? 'Back to Ask' : 'Back to chapters'}" aria-label="Back" style="width:auto; padding:0 8px; font-size:13.5px; gap:4px; display:inline-flex; align-items:center;">← <span>${state.readerReturnView === 'ask' ? 'Ask' : 'Chapters'}</span></button>
            <button class="reader-slim-meta-btn" id="r-chapter-picker" type="button" title="Jump to another chapter">
              <span>Ch. ${idx + 1}/${book.chapters.length}</span>
              <span aria-hidden="true" style="opacity:.45;">·</span>
              <span id="reader-progress-pct">0%</span>
              <span aria-hidden="true" style="font-size:10px; opacity:.65;">▾</span>
            </button>
            <div class="reader-slim-actions">
              <button class="circle-icon-btn ${state.readerSearchOpen ? 'active' : ''}" id="r-search-toggle" type="button" title="Search" aria-label="Search">🔍</button>
              <button class="circle-icon-btn" id="r-more-menu" type="button" title="Reading options" aria-label="Reading options">⋯</button>
            </div>
          </div>
          <div class="reader-progress-track-v2" aria-hidden="true">
            <div id="reader-progress-fill" class="reader-progress-fill-v2"></div>
          </div>
        </div>

        <div class="reader-v2-inner">
          ${state.readerSearchOpen ? `
            <div class="reader-search-panel">
              <div class="reader-search-row">
                <input id="r-search-input" class="input" type="search" placeholder="Find word or phrase…" value="${esc(state.readerSearchQuery)}" />
                <button class="chip ${state.readerSearchScope === 'chapter' ? 'active' : ''}" id="r-scope-ch" type="button">Chapter</button>
                <button class="chip ${state.readerSearchScope === 'book' ? 'active' : ''}" id="r-scope-book" type="button">Book</button>
                <button class="icon-btn" id="r-search-close" type="button" aria-label="Close search">✕</button>
              </div>
              <div id="r-search-feedback">${buildSearchFeedbackHtml()}</div>
            </div>
          ` : ''}

          <header class="reader-v2-hero">
            ${(() => {
              const displayTitle = chapterDisplayTitle(ch);
              const isGenericNum = /^(?:Chapter|अध्याय)\s+[0-9०-९]+$/i.test(displayTitle.trim());
              return `
                <div class="reader-v2-kicker">${esc(book.title)}${isGenericNum ? '' : ` · Chapter ${idx + 1}`}</div>
                <h1 class="reader-v2-title ${/[\u0900-\u097F]/.test(displayTitle) ? 'lang-dev' : ''}">${esc(displayTitle)}</h1>
              `;
            })()}
            <div class="reader-v2-meta">
              <span>${wordCount} words</span>
              <span>·</span>
              <span>~${readMins} min read</span>
            </div>
            <div class="reader-dock-v2" aria-label="Chapter tools">
              <button class="dock-pill ${activeBox?.type === 'summary' ? 'active' : ''}" id="btn-ch-summarize" type="button">✨ Summary</button>
              ${isNonEnglish ? `
                <button class="dock-pill ${showEnBox ? 'active' : ''}" id="btn-ch-translate-en" type="button">🌐 English</button>
              ` : ''}
              <button class="dock-pill" id="btn-ch-ask" type="button" aria-label="Ask about this chapter">Ask</button>
            </div>
          </header>

          ${showEnBox ? `
            <div class="translation-box">
              <div class="reader-summary-head" style="color:#1a5866;">
                <span>Modern English</span>
                <div style="display:flex; gap:10px; align-items:center;">
                  <button class="link-btn" id="btn-en-mode" type="button" style="padding:0; font-size:11.5px; color:#1a5866;">
                    ${state.readerEnglishOnly ? 'Show Original' : 'English Only'}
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

          ${hideOriginal ? '' : `<div id="reader-body-text" class="reader-body-v2 ${isDevanagari ? 'lang-dev' : ''}">${buildBodyHtml()}</div>`}

          <div class="reader-nav">
            <button class="reader-nav-card" id="r-prev" type="button" ${prevCh ? '' : 'disabled'}>
              <span class="reader-nav-dir">← Previous</span>
              <span class="reader-nav-title">${prevCh ? esc(chapterDisplayTitle(prevCh)) : 'Beginning of book'}</span>
            </button>
            <button class="reader-nav-card next" id="r-next" type="button" ${nextCh ? '' : 'disabled'}>
              <span class="reader-nav-dir">Next Chapter →</span>
              <span class="reader-nav-title">${nextCh ? esc(chapterDisplayTitle(nextCh)) : 'End of book'}</span>
            </button>
          </div>
        </div>
      </article>
    `;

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
    const bindSearchFeedback = () => {
      $('#r-hit-prev')?.addEventListener('click', () => {
        state.readerSearchActiveHit -= 1;
        focusActiveHit(true);
        const fb = $('#r-search-feedback');
        if (fb) { fb.innerHTML = buildSearchFeedbackHtml(); bindSearchFeedback(); }
      });
      $('#r-hit-next')?.addEventListener('click', () => {
        state.readerSearchActiveHit += 1;
        focusActiveHit(true);
        const fb = $('#r-search-feedback');
        if (fb) { fb.innerHTML = buildSearchFeedbackHtml(); bindSearchFeedback(); }
      });
      main.querySelectorAll('[data-jump-search-ch]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const targetIdx = Number(btn.dataset.jumpSearchCh);
          markChapterVisited(book, targetIdx);
          await window.SoulDB.saveBook(book);
          state.activeChapterIndex = targetIdx;
          state.readerSearchScope = 'chapter';
          state.readerSearchActiveHit = 0;
          renderReader(main);
        });
      });
    };
    bindSearchFeedback();
    if (state.readerSearchOpen && state.readerSearchScope === 'chapter' && rsQuery) {
      requestAnimationFrame(() => focusActiveHit(true));
    }

    const goChapter = async (targetIdx) => {
      stopAutoScroll();
      markChapterVisited(book, targetIdx);
      await window.SoulDB.saveBook(book);
      state.activeChapterIndex = targetIdx;
      state.readerSummaryTab = 'none';
      state.readerShowEnglish = false;
      state.readerEnglishOnly = false;
      state.readerReturnView = null;
      persistNavState();
      renderReader(main);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const runSummarize = async (force = false) => {
      if (ch.summary && !force) {
        state.readerSummaryTab = state.readerSummaryTab === 'summary' ? 'none' : 'summary';
        persistNavState();
        renderReader(main);
        return;
      }
      const btn = $('#btn-ch-summarize');
      if (btn) { btn.disabled = true; btn.innerHTML = `<span class="spinner spinner-dark"></span> Summary…`; }
      try {
        ch.summary = await window.SoulAI.summarizeChapter(book, ch);
        await window.SoulDB.saveBook(book);
        state.readerSummaryTab = 'summary';
        persistNavState();
        toast(window.SoulAI.hasKey() ? 'Summary saved locally' : 'Offline preview (add free Gemini key in Settings)');
      } catch (err) {
        toast(`Error: ${err.message}`, 4500);
      }
      renderReader(main);
    };

    const runExplain = async (force = false) => {
      if (ch.explanation && !force && !window.SoulAI.isOfflinePlaceholder(ch.explanation)) {
        state.readerSummaryTab = state.readerSummaryTab === 'explain' ? 'none' : 'explain';
        persistNavState();
        renderReader(main);
        return;
      }
      toast('Explaining chapter simply…', 3500);
      try {
        ch.explanation = await window.SoulAI.explainSimply(book, ch);
        await window.SoulDB.saveBook(book);
        state.readerSummaryTab = 'explain';
        persistNavState();
        toast('Explanation saved locally');
      } catch (err) {
        toast(err.message, 4500);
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
      if (btn) { btn.disabled = true; btn.innerHTML = `<span class="spinner spinner-dark"></span> Translating…`; }
      try {
        ch.englishTranslation = await window.SoulAI.translateToModernEnglish(book, ch);
        await window.SoulDB.saveBook(book);
        state.readerShowEnglish = true;
        toast('English translation saved');
      } catch (err) {
        toast(err.message, 4500);
      }
      renderReader(main);
    };

    const openEditChapterModal = () => {
      openModal('Edit Chapter', `
        <div class="field"><label>Chapter Title</label><input id="ec-title" class="input" value="${esc(ch.title)}" /></div>
        <div class="field"><label>Chapter Text</label><textarea id="ec-body" class="textarea" style="min-height:240px;">${esc(ch.content)}</textarea></div>
      `, `<button class="btn btn-sm" id="ec-cancel">Cancel</button><button class="btn btn-primary btn-sm" id="ec-save">Save</button>`);
      $('#ec-cancel')?.addEventListener('click', closeModal);
      $('#ec-save')?.addEventListener('click', async () => {
        const nextTitle = $('#ec-title').value.trim() || ch.title;
        const nextBody = $('#ec-body').value.trim();
        const textChanged = nextBody !== ch.content;
        ch.title = nextTitle;
        ch.content = nextBody;
        if (textChanged && (ch.summary || ch.explanation || ch.englishTranslation)) {
          delete ch.summary;
          delete ch.explanation;
          delete ch.englishTranslation;
          state.readerShowEnglish = false;
          state.readerEnglishOnly = false;
        }
        await window.SoulDB.saveBook(book);
        closeModal();
        toast(textChanged ? 'Chapter updated (AI notes cleared)' : 'Chapter updated');
        renderReader(main);
      });
    };

    $('#reader-back')?.addEventListener('click', () => {
      if (state.readerReturnView === 'ask') {
        state.readerReturnView = null;
        openAskForBook(book.id, state.askScopesByBook[book.id] || 'all');
      } else {
        navigate('book', { bookId: book.id, restoreScroll: true });
      }
    });
    $('#r-chapter-picker')?.addEventListener('click', () => {
      pauseAutoScroll();
      openModal(book.title, `
        <div class="sheet-list" style="max-height:60vh; overflow-y:auto;">
          <div class="sheet-section-label">Jump to Chapter (${book.chapters.length})</div>
          ${book.chapters.map((c) => `
            <button class="sheet-item ${c.index === idx ? 'active' : ''}" data-r-jump="${c.index}" type="button">
              <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${esc(chapterDisplayTitle(c))}</span>
              ${c.index === idx ? '<span aria-hidden="true">✓</span>' : `<span class="help-text" style="margin:0;">Ch. ${c.index + 1}</span>`}
            </button>
          `).join('')}
        </div>
      `);
      document.querySelectorAll('[data-r-jump]').forEach((btn) => {
        btn.addEventListener('click', () => {
          closeModal();
          const targetIdx = Number(btn.dataset.rJump);
          if (targetIdx !== idx) goChapter(targetIdx);
        });
      });
    });
    $('#btn-ch-ask')?.addEventListener('click', () => openAskForBook(book.id, idx));
    $('#btn-ch-autoscroll')?.addEventListener('click', () => {
      if (autoScroll.running) pauseAutoScroll(true);
      else startAutoScroll(220);
    });

    $('#r-more-menu')?.addEventListener('click', () => {
      pauseAutoScroll(true);
      const curSettings = window.SoulAI.getSettings();
      const isDark = curSettings.readerTheme === 'dark';
      const curFont = curSettings.readerFontStyle === 'sans' ? 'sans' : 'serif';
      const curWidth = curSettings.readerWidth === 'wide' ? 'wide' : 'normal';
      const asCfg = getAutoScrollConfig();
      openModal('Reading Options', `
        <div class="sheet-list">
          <div class="sheet-item" style="cursor:default;">
            <span>Text size</span>
            <div style="display:flex; align-items:center; gap:8px;">
              <button class="btn btn-sm" id="rm-font-dec" type="button" style="min-width:40px;">A−</button>
              <span id="rm-font-val" style="font-size:13px; min-width:34px; text-align:center;">${curSettings.readerFontSize}px</span>
              <button class="btn btn-sm" id="rm-font-inc" type="button" style="min-width:40px;">A+</button>
            </div>
          </div>
          <div class="sheet-item" style="cursor:default;">
            <span>Font style</span>
            <div style="display:flex; align-items:center; gap:6px;">
              <button class="chip ${curFont === 'serif' ? 'active' : ''}" id="rm-font-serif" type="button" style="padding:5px 10px; font-size:12px; font-family:var(--font-book);">Serif</button>
              <button class="chip ${curFont === 'sans' ? 'active' : ''}" id="rm-font-sans" type="button" style="padding:5px 10px; font-size:12px;">Sans</button>
            </div>
          </div>
          <div class="sheet-item" style="cursor:default;">
            <span>Reading width</span>
            <div style="display:flex; align-items:center; gap:6px;">
              <button class="chip ${curWidth === 'normal' ? 'active' : ''}" id="rm-width-normal" type="button" style="padding:5px 10px; font-size:12px;">Normal</button>
              <button class="chip ${curWidth === 'wide' ? 'active' : ''}" id="rm-width-wide" type="button" style="padding:5px 10px; font-size:12px;">Wide</button>
            </div>
          </div>
          <div class="sheet-section-label">Auto-Scroll Reading</div>
          <div class="sheet-item" style="cursor:default;">
            <span>Scroll mode</span>
            <div style="display:flex; align-items:center; gap:6px;">
              <button class="chip ${asCfg.mode === 'smooth' ? 'active' : ''}" id="rm-as-mode-smooth" type="button" style="padding:5px 10px; font-size:12px;">Smooth</button>
              <button class="chip ${asCfg.mode === 'lines' ? 'active' : ''}" id="rm-as-mode-lines" type="button" style="padding:5px 10px; font-size:12px;">By lines</button>
            </div>
          </div>
          <button class="sheet-item" id="rm-as-onopen" type="button">
            <span>Auto-start when opening a chapter</span>
            <span class="badge ${asCfg.onOpen ? 'badge-success' : ''}" id="rm-as-onopen-badge">${asCfg.onOpen ? 'On' : 'Off'}</span>
          </button>
          <div class="sheet-item" style="cursor:default;">
            <span>Scroll speed</span>
            <div style="display:flex; align-items:center; gap:8px;">
              <button class="btn btn-sm" id="rm-as-spd-dec" type="button" style="min-width:36px;">−</button>
              <span id="rm-as-spd-val" style="font-size:13px; min-width:26px; text-align:center;">${asCfg.speed}</span>
              <button class="btn btn-sm" id="rm-as-spd-inc" type="button" style="min-width:36px;">+</button>
            </div>
          </div>
          <div class="sheet-item ${asCfg.mode === 'lines' ? '' : 'hidden'}" id="rm-as-lines-row" style="cursor:default;">
            <span>Lines per scroll</span>
            <div style="display:flex; align-items:center; gap:8px;">
              <button class="btn btn-sm" id="rm-as-lns-dec" type="button" style="min-width:36px;">−</button>
              <span id="rm-as-lns-val" style="font-size:13px; min-width:52px; text-align:center;">${asCfg.lines} ${asCfg.lines === 1 ? 'line' : 'lines'}</span>
              <button class="btn btn-sm" id="rm-as-lns-inc" type="button" style="min-width:36px;">+</button>
            </div>
          </div>
          <div class="sheet-section-label">Reader</div>
          <button class="sheet-item" id="rm-theme" type="button"><span>${isDark ? '☀ Switch to Light mode' : '🌙 Switch to Dark mode'}</span></button>
          <button class="sheet-item" id="rm-explain" type="button"><span>Explain simply</span></button>
          <button class="sheet-item" id="rm-edit" type="button"><span>Edit chapter text</span></button>
          <button class="sheet-item" id="rm-ask" type="button"><span>Ask about Chapter ${idx + 1}</span></button>
        </div>
      `);
      const applySize = (next) => {
        window.SoulAI.saveSettings({ readerFontSize: next });
        document.documentElement.style.setProperty('--reader-font-size', `${next}px`);
        const lbl = $('#rm-font-val');
        if (lbl) lbl.textContent = `${next}px`;
      };
      const updateAsSheet = () => {
        const c = getAutoScrollConfig();
        const ms = $('#rm-as-mode-smooth'); if (ms) ms.classList.toggle('active', c.mode === 'smooth');
        const ml = $('#rm-as-mode-lines'); if (ml) ml.classList.toggle('active', c.mode === 'lines');
        const lr = $('#rm-as-lines-row'); if (lr) lr.classList.toggle('hidden', c.mode !== 'lines');
        const b = $('#rm-as-onopen-badge');
        if (b) { b.textContent = c.onOpen ? 'On' : 'Off'; b.classList.toggle('badge-success', c.onOpen); }
        const sv = $('#rm-as-spd-val'); if (sv) sv.textContent = String(c.speed);
        const lv = $('#rm-as-lns-val'); if (lv) lv.textContent = `${c.lines} ${c.lines === 1 ? 'line' : 'lines'}`;
        syncAutoScrollUI();
      };
      $('#rm-font-dec')?.addEventListener('click', () => applySize(Math.max(13, window.SoulAI.getSettings().readerFontSize - 2)));
      $('#rm-font-inc')?.addEventListener('click', () => applySize(Math.min(28, window.SoulAI.getSettings().readerFontSize + 2)));
      const applyFontStyle = (nextStyle) => {
        window.SoulAI.saveSettings({ readerFontStyle: nextStyle });
        const art = $('#reader-article');
        if (art) {
          art.classList.toggle('font-serif', nextStyle === 'serif');
          art.classList.toggle('font-sans', nextStyle === 'sans');
        }
        $('#rm-font-serif')?.classList.toggle('active', nextStyle === 'serif');
        $('#rm-font-sans')?.classList.toggle('active', nextStyle === 'sans');
      };
      const applyWidth = (nextWidth) => {
        window.SoulAI.saveSettings({ readerWidth: nextWidth });
        const art = $('#reader-article');
        if (art) {
          art.classList.toggle('width-normal', nextWidth === 'normal');
          art.classList.toggle('width-wide', nextWidth === 'wide');
        }
        $('#rm-width-normal')?.classList.toggle('active', nextWidth === 'normal');
        $('#rm-width-wide')?.classList.toggle('active', nextWidth === 'wide');
        updateReaderProgress();
      };
      $('#rm-font-serif')?.addEventListener('click', () => applyFontStyle('serif'));
      $('#rm-font-sans')?.addEventListener('click', () => applyFontStyle('sans'));
      $('#rm-width-normal')?.addEventListener('click', () => applyWidth('normal'));
      $('#rm-width-wide')?.addEventListener('click', () => applyWidth('wide'));
      $('#rm-as-mode-smooth')?.addEventListener('click', () => {
        window.SoulAI.saveSettings({ autoScrollMode: 'smooth' });
        updateAsSheet();
      });
      $('#rm-as-mode-lines')?.addEventListener('click', () => {
        window.SoulAI.saveSettings({ autoScrollMode: 'lines' });
        updateAsSheet();
      });
      $('#rm-as-onopen')?.addEventListener('click', () => {
        const next = !getAutoScrollConfig().onOpen;
        window.SoulAI.saveSettings({ autoScrollOnOpen: next });
        updateAsSheet();
        toast(next ? 'Auto-scroll will start when chapters open' : 'Auto-start turned off');
      });
      $('#rm-as-spd-dec')?.addEventListener('click', () => {
        window.SoulAI.saveSettings({ autoScrollSpeed: Math.max(1, getAutoScrollConfig().speed - 1) });
        updateAsSheet();
      });
      $('#rm-as-spd-inc')?.addEventListener('click', () => {
        window.SoulAI.saveSettings({ autoScrollSpeed: Math.min(10, getAutoScrollConfig().speed + 1) });
        updateAsSheet();
      });
      $('#rm-as-lns-dec')?.addEventListener('click', () => {
        window.SoulAI.saveSettings({ autoScrollLines: Math.max(1, getAutoScrollConfig().lines - 1) });
        updateAsSheet();
      });
      $('#rm-as-lns-inc')?.addEventListener('click', () => {
        window.SoulAI.saveSettings({ autoScrollLines: Math.min(8, getAutoScrollConfig().lines + 1) });
        updateAsSheet();
      });
      $('#rm-theme')?.addEventListener('click', () => {
        const next = window.SoulAI.getSettings().readerTheme === 'dark' ? 'light' : 'dark';
        window.SoulAI.saveSettings({ readerTheme: next, appTheme: next });
        applyAppTheme();
        closeModal();
        renderReader(main);
      });
      $('#rm-explain')?.addEventListener('click', () => { closeModal(); runExplain(false); });
      $('#rm-edit')?.addEventListener('click', () => { openEditChapterModal(); });
      $('#rm-ask')?.addEventListener('click', () => { closeModal(); openAskForBook(book.id, idx); });
    });

    if (getAutoScrollConfig().onOpen && !state.readerSearchOpen && !autoScroll.running) {
      startAutoScroll(1600);
    } else {
      syncAutoScrollUI();
    }
    requestAnimationFrame(() => updateReaderProgress());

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

    // IME-safe live search inside Reader
    const rsInput = $('#r-search-input');
    let rsComposing = false;
    const applyReaderSearch = () => {
      state.readerSearchQuery = rsInput.value;
      state.readerSearchActiveHit = 0;
      const bodyEl = $('#reader-body-text');
      if (bodyEl && state.readerSearchScope === 'chapter') bodyEl.innerHTML = buildBodyHtml();
      const fb = $('#r-search-feedback');
      if (fb) { fb.innerHTML = buildSearchFeedbackHtml(); bindSearchFeedback(); }
      if (state.readerSearchScope === 'chapter' && rsInput.value.trim()) focusActiveHit(false);
    };
    rsInput?.addEventListener('compositionstart', () => { rsComposing = true; });
    rsInput?.addEventListener('compositionend', () => { rsComposing = false; applyReaderSearch(); });
    rsInput?.addEventListener('input', () => { if (!rsComposing) applyReaderSearch(); });

    $('#r-prev')?.addEventListener('click', () => goChapter(idx - 1));
    $('#r-next')?.addEventListener('click', () => goChapter(idx + 1));

    $('#btn-ch-translate-en')?.addEventListener('click', () => runTranslateEnglish(false));
    $('#btn-en-regen')?.addEventListener('click', () => runTranslateEnglish(true));
    $('#btn-en-hide')?.addEventListener('click', () => { state.readerShowEnglish = false; state.readerEnglishOnly = false; renderReader(main); });
    $('#btn-en-mode')?.addEventListener('click', () => { state.readerEnglishOnly = !state.readerEnglishOnly; renderReader(main); });

    $('#btn-ch-summarize')?.addEventListener('click', () => runSummarize(false));
    $('#btn-ch-hide')?.addEventListener('click', () => { state.readerSummaryTab = 'none'; renderReader(main); });
    $('#btn-ch-regen')?.addEventListener('click', () => {
      if (activeBox?.type === 'explain') runExplain(true);
      else runSummarize(true);
    });

    if (state.autoSummarizeOnOpen) {
      state.autoSummarizeOnOpen = false;
      runSummarize(false);
    }
  }

  // ===================== Import & Chapter Splitter View =====================
  function renderImport(main) {
    const d = state.importDraft;
    if (!d) {
      main.innerHTML = `
        <button class="go-back" id="import-back" type="button">← Library</button>
        <h1 class="page-title">Advanced Import</h1>
        <p class="page-subtitle">Review chapter splits, convert legacy Preeti fonts, run scanned PDF OCR, or paste text directly.</p>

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

      $('#import-back')?.addEventListener('click', () => navigate('reads', { restoreScroll: true }));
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

      ${excludedList.length ? (() => {
        const manualOnly = excludedList.every(({ c }) => c.excludeReason === 'Excluded manually');
        const label = manualOnly
          ? `Excluded <strong>${excludedList.length}</strong> ${excludedList.length === 1 ? 'section' : 'sections'}.`
          : `Filtered out <strong>${excludedList.length}</strong> non-chapter ${excludedList.length === 1 ? 'section' : 'sections'} (bibliography, reviews, copyright, etc.).`;
        return `
        <div class="alert alert-info" style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
          <span>${label}</span>
          <button class="btn btn-sm btn-soft" id="btn-toggle-excluded" type="button">${state.showExcludedImport ? 'Hide excluded' : `Show excluded (${excludedList.length})`}</button>
        </div>`;
      })() : ''}
        ${excludedList.length && state.showExcludedImport ? `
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
      if (!window.SoulAI.hasKey()) return toast('Add your free Gemini API key in Settings → AI Settings first.', 4000);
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
      if (!window.SoulAI.hasKey()) return toast('Add your free Gemini API key in Settings first.', 3800);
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
        author: d.author.trim(),
        language: d.language,
        coverGradient: COVER_GRADIENTS[state.books.length % COVER_GRADIENTS.length],
        coverMark: getCoverMark(d.title, d.language),
        description: `Imported ${d.parsed.format.toUpperCase()} (${kept.length} chapters).`,
        source: 'imported',
        isBookmarked: false,
        hasStarted: false,
        visitedChapters: [],
        createdAt: Date.now(),
        lastOpenedAt: Date.now(),
        lastChapterIndex: 0,
        excludedCount: d.chapters.filter((c) => c.included === false).length,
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
      state.justImportedBookId = null;
      toast(`Added "${newBook.title}" (${newBook.chapters.length} chapters)`, 3000);
      if (window.SoulDrive) window.SoulDrive.silentBackupBook(srcFile);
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
    window.scrollTo({ top: 0, behavior: 'instant' });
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
      main.innerHTML = `
        <div class="empty-state" style="padding:40px 20px;">
          <div class="empty-state-icon">💬</div>
          <div style="font-weight:700; color:var(--text); margin-bottom:6px;">No books yet</div>
          <div style="font-size:13.5px; color:var(--text-secondary); max-width:320px; margin:0 auto 16px;">
            Upload a book or import from a link first, then ask questions about the whole book or a single chapter.
          </div>
          <div class="inline-flex-wrap" style="justify-content:center; gap:8px;">
            <button class="btn btn-primary btn-sm" id="ask-empty-upload" type="button">Upload a Book</button>
            <button class="btn btn-soft btn-sm" id="ask-empty-url" type="button">Import from Link</button>
          </div>
        </div>
      `;
      $('#ask-empty-upload')?.addEventListener('click', () => {
        const inp = $('#nav-upload-input');
        if (inp) { inp.value = ''; inp.click(); }
      });
      $('#ask-empty-url')?.addEventListener('click', () => openImportUrlModal());
      return;
    }

    const scopeIdx = state.askScopeChapter === 'all' ? null : Number(state.askScopeChapter);
    const validScope = scopeIdx !== null && scopeIdx >= 0 && scopeIdx < book.chapters.length ? scopeIdx : null;
    if (scopeIdx !== null && validScope === null) state.askScopeChapter = 'all';
    const focusCh = validScope !== null ? book.chapters[validScope] : null;
    const chNum = validScope !== null ? validScope + 1 : 1;
    const scopeSuffix = focusCh ? `Ch. ${chNum}: ${focusCh.title}` : `Entire book (${book.chapters.length} chapters)`;

    main.innerHTML = `
      <div class="ask-layout">
        <!-- Single sleek top bar: tap to switch book or focus on 1 chapter -->
        <div class="ask-top-bar">
          <button class="ask-context-btn" id="btn-ask-picker" type="button" aria-label="Choose book or chapter">
            <span class="ask-context-label" style="text-align:left;">
              <span style="display:block; line-height:1.25; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${esc(book.title)}</span>
              <span style="display:block; font-size:11.5px; color:var(--text-muted); font-weight:600; line-height:1.25; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${esc(scopeSuffix)}</span>
            </span>
            <span aria-hidden="true" style="color:var(--text-muted); font-size:12px;">▾</span>
          </button>
          <button class="circle-icon-btn" id="btn-ask-more" type="button" aria-label="Chat options" title="Options" style="border-color:var(--border);background:var(--surface);">⋯</button>
        </div>

        <div id="chat-panel" class="chat-panel">
          ${state.chatMessages.length ? state.chatMessages.map((m) => `
            <div class="chat-msg-row ${m.role === 'user' ? 'user' : 'ai'}">
              <div class="chat-bubble ${m.role === 'user' ? 'chat-bubble-user' : 'chat-bubble-ai'}">
                ${m.role === 'ai' && m.focusLabel ? `<div class="chat-focus-tag">🎯 ${esc(m.focusLabel)}</div>` : ''}
                <div class="formatted-text">${formatRichText(m.text)}</div>
                ${m.citations && m.citations.length ? `
                  <div class="chat-citations">
                    ${m.citations.map((c) => `<button class="citation-chip" data-cite-ch="${c.index}" type="button">↪ ${esc(c.title)}</button>`).join('')}
                  </div>
                ` : ''}
              </div>
            </div>
          `).join('') : `
            <div class="chat-empty">
              <div style="font-size:14.5px; font-weight:700; color:var(--text); margin-bottom:4px;">
                ${focusCh ? esc(focusCh.title) : `Ask ${esc(book.title)}`}
              </div>
              <div style="font-size:13px;">
                ${focusCh
                  ? 'Answers come strictly from this chapter.'
                  : 'Ask in Nepali, Sanskrit, or English — or tap the picker above to focus on one chapter.'}
              </div>
              <div class="ask-empty-prompts">
                <button class="chip" data-prompt="${focusCh ? `Summarize Chapter ${chNum}` : 'Summarize the first chapter.'}" type="button">Summarize Ch. ${chNum}</button>
                <button class="chip" data-prompt="${focusCh ? `Explain Chapter ${chNum} in simple words.` : 'What is the main teaching of this book?'}" type="button">${focusCh ? 'Explain simply' : 'Main teaching'}</button>
                <button class="chip" data-prompt="${focusCh ? `अध्याय ${chNum} को मुख्य सन्देश के हो?` : 'यस पुस्तकको मुख्य सन्देश के हो?'}" type="button">मुख्य सन्देश?</button>
              </div>
            </div>
          `}
          ${state.chatBusy ? `<div class="chat-msg-row ai"><div class="chat-bubble chat-bubble-ai"><div class="typing-dots" aria-label="Thinking"><span></span><span></span><span></span></div></div></div>` : ''}
        </div>

        <form id="chat-form" class="chat-input-bar" style="flex-shrink:0;">
          <input id="chat-input" type="text" placeholder="${focusCh ? `Ask about Chapter ${chNum}…` : 'Ask a question…'}" autocomplete="off" ${state.chatBusy ? 'disabled' : ''} />
          <button class="chat-send-btn" type="submit" title="Send" ${state.chatBusy ? 'disabled' : ''}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5"/><path d="M5 12l7-7 7 7"/></svg>
          </button>
        </form>
      </div>
    `;

    const panel = $('#chat-panel');
    if (panel) panel.scrollTop = panel.scrollHeight;

    // Combined Book + Chapter bottom-sheet picker
    $('#btn-ask-picker')?.addEventListener('click', () => {
      openModal('Book & Chapter', `
        <div class="sheet-list" style="max-height:58vh; overflow-y:auto;">
          <div class="sheet-section-label">Book</div>
          ${state.books.map((b) => `
            <button class="sheet-item ${b.id === book.id ? 'active' : ''}" data-pick-book="${esc(b.id)}" type="button">
              <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${esc(b.title)}</span>
              ${b.id === book.id ? '<span aria-hidden="true">✓</span>' : `<span class="help-text" style="margin:0;">${b.chapters.length} ch.</span>`}
            </button>
          `).join('')}
          <div class="sheet-section-label" style="margin-top:8px;">Scope in ${esc(book.title)}</div>
          <button class="sheet-item ${validScope === null ? 'active' : ''}" data-pick-scope="all" type="button">
            <span>Entire book</span>
            ${validScope === null ? '<span aria-hidden="true">✓</span>' : `<span class="help-text" style="margin:0;">${book.chapters.length} ch.</span>`}
          </button>
          ${book.chapters.map((c) => `
            <button class="sheet-item ${validScope === c.index ? 'active' : ''}" data-pick-scope="${c.index}" type="button">
              <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">Ch. ${c.index + 1}: ${esc(c.title)}</span>
              ${validScope === c.index ? '<span aria-hidden="true">✓</span>' : ''}
            </button>
          `).join('')}
        </div>
      `);
      document.querySelectorAll('[data-pick-book]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const nextId = btn.dataset.pickBook;
          closeModal();
          if (nextId === state.activeBookId) return;
          if (state.activeBookId) state.askScopesByBook[state.activeBookId] = state.askScopeChapter;
          state.activeBookId = nextId;
          state.askScopeChapter = state.askScopesByBook[nextId] || 'all';
          state.chatMessages = await window.SoulDB.getChat(nextId);
          persistNavState();
          renderAsk(main);
        });
      });
      document.querySelectorAll('[data-pick-scope]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.askScopeChapter = btn.dataset.pickScope;
          if (state.activeBookId) state.askScopesByBook[state.activeBookId] = state.askScopeChapter;
          persistNavState();
          closeModal();
          renderAsk(main);
        });
      });
    });

    $('#btn-ask-more')?.addEventListener('click', () => {
      openModal('Chat Options', `
        <div class="sheet-list">
          <button class="sheet-item" id="am-open-book" type="button"><span>Open book chapters</span></button>
          ${state.chatMessages.length ? `<button class="sheet-item danger" id="am-clear" type="button"><span>Clear chat history</span></button>` : ''}
        </div>
      `);
      $('#am-open-book')?.addEventListener('click', () => {
        closeModal();
        navigate('book', { bookId: book.id });
      });
      $('#am-clear')?.addEventListener('click', () => {
        openModal(
          'Clear Chat History?',
          `<p style="margin:0;">Remove all messages for <strong>${esc(book.title)}</strong>?</p>`,
          `<button class="btn btn-sm" id="cc-cancel">Cancel</button><button class="btn btn-danger btn-sm" id="cc-confirm">Clear Chat</button>`
        );
        $('#cc-cancel')?.addEventListener('click', closeModal);
        $('#cc-confirm')?.addEventListener('click', async () => {
          state.chatMessages = [];
          await window.SoulDB.saveChat(book.id, []);
          closeModal();
          toast('Chat cleared');
          renderAsk(main);
        });
      });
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
          focusLabel = `Chapter ${res.focusedChapterIndex + 1} only`;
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
      chip.addEventListener('click', async () => {
        const targetIdx = Number(chip.dataset.citeCh);
        markChapterVisited(book, targetIdx);
        await window.SoulDB.saveBook(book);
        state.readerReturnView = 'ask';
        state.readerShowEnglish = false;
        state.readerEnglishOnly = false;
        state.readerSearchOpen = false;
        navigate('reader', { bookId: book.id, chapterIndex: targetIdx });
      });
    });
  }

  // ===================== Settings / About View =====================
  function renderProfile(main) {
    const s = window.SoulAI.getSettings();
    const modelOptions = state.fetchedModels.length
      ? state.fetchedModels
      : [s.model, 'gemini-3.6-flash', 'gemini-3.5-flash-lite', 'gemini-2.5-flash'].filter((v, i, a) => a.indexOf(v) === i);

    main.innerHTML = `
      <h1 class="page-title">Settings</h1>
      <p class="page-subtitle">Your books stay privately on this device. No account needed.</p>

      <div class="card" style="margin-top: 16px;">
        <h2 class="section-title" style="margin-bottom:8px;">Appearance</h2>
        <div class="chip-row" style="margin:0;">
          <button class="chip ${s.appTheme !== 'dark' ? 'active' : ''}" data-app-theme="light" type="button">☀ Light</button>
          <button class="chip ${s.appTheme === 'dark' ? 'active' : ''}" data-app-theme="dark" type="button">🌙 Dark</button>
        </div>
      </div>

      <div class="card" style="margin-top: 14px;">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; margin-bottom:8px;">
          <h2 class="section-title" style="margin:0;">AI Key (Optional Free Gemini)</h2>
          <span class="badge ${window.SoulAI.hasKey() ? 'badge-success' : 'badge-warning'}">
            ${window.SoulAI.hasKey() ? 'Ready' : 'Not set'}
          </span>
        </div>
        <p class="help-text" style="margin-bottom:12px;">
          Get a free key from <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener" style="color:var(--brand); font-weight:700;">Google AI Studio ↗</a> to unlock summaries, English translation, scene search, and chat. Saved only on this device.
        </p>
        <div class="field">
          <label>Gemini API Key</label>
          <div class="input-with-toggle">
            <input id="set-key" class="input" type="password" placeholder="AIza..." value="${esc(s.apiKey)}" />
            <button id="btn-toggle-key-vis" class="input-toggle-btn" type="button">Show</button>
          </div>
        </div>
        <div class="form-grid">
          <div class="field">
            <label>Model</label>
            <select id="set-model" class="select">
              ${modelOptions.map((m) => `<option value="${esc(m)}" ${m === s.model ? 'selected' : ''}>${esc(m)}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label>Answer Language</label>
            <select id="set-lang" class="select">
              <option value="english" ${s.outputLang === 'english' ? 'selected' : ''}>English</option>
              <option value="nepali" ${s.outputLang === 'nepali' ? 'selected' : ''}>Nepali (नेपाली)</option>
              <option value="hindi" ${s.outputLang === 'hindi' ? 'selected' : ''}>Hindi (हिन्दी)</option>
            </select>
          </div>
        </div>
        <div class="inline-flex-wrap">
          <button class="btn btn-primary btn-sm" id="btn-save-settings" type="button">Save</button>
          <button class="btn btn-soft btn-sm" id="btn-fetch-models" type="button">Test Key &amp; Load Models</button>
        </div>
        <div id="settings-feedback" style="margin-top:10px;"></div>
      </div>

      <div class="card" style="margin-top: 14px;">
        <h2 class="section-title" style="margin-bottom:8px;">Tools</h2>
        <div class="sheet-list">
          <button class="sheet-item" id="btn-open-url-import" type="button" style="padding:10px 8px;">
            <span>Import Book from Link (.pdf URL)</span>
            <span aria-hidden="true" style="color:var(--text-muted);">›</span>
          </button>
          <button class="sheet-item" id="btn-open-advanced-import" type="button" style="padding:10px 8px;">
            <span>Paste Text / Advanced Import</span>
            <span aria-hidden="true" style="color:var(--text-muted);">›</span>
          </button>
          <button class="sheet-item" id="btn-show-splash" type="button" style="padding:10px 8px;">
            <span>View Welcome Screen</span>
            <span aria-hidden="true" style="color:var(--text-muted);">›</span>
          </button>
        </div>
      </div>

      <div class="card" style="margin-top: 14px;">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; margin-bottom:8px;">
          <h2 class="section-title" style="margin:0;">Privacy PIN Lock</h2>
          <span class="badge ${s.pinHash ? 'badge-success' : ''}">${s.pinHash ? 'On' : 'Off'}</span>
        </div>
        <p class="help-text" style="margin-bottom:12px;">
          Ask for a 4–6 digit PIN whenever you reopen the app.
        </p>
        <div class="inline-flex-wrap">
          <button class="btn btn-soft btn-sm" id="btn-set-pin" type="button">${s.pinHash ? 'Change PIN' : 'Set PIN'}</button>
          ${s.pinHash ? `
            <button class="btn btn-sm" id="btn-lock-now" type="button">Lock Now</button>
            <button class="btn btn-sm btn-danger" id="btn-remove-pin" type="button">Remove</button>
          ` : ''}
        </div>
      </div>

      <div class="card" style="margin-top: 14px;">
        <h2 class="section-title" style="margin-bottom:8px;">Backup &amp; Restore</h2>
        <p class="help-text" style="margin-bottom:12px;">
          Save or restore your library, summaries, and chats as a single file.
        </p>
        <div class="inline-flex-wrap">
          <button class="btn btn-sm" id="btn-export-backup" type="button">Export Backup</button>
          <button class="btn btn-sm" id="btn-import-backup" type="button">Restore</button>
          <input id="backup-file-input" type="file" accept=".json" hidden />
          <button class="btn btn-sm btn-danger" id="btn-clear-all-books" type="button">Clear All Books</button>
        </div>
      </div>

      <div class="card" style="margin-top: 14px;">
        <h2 class="section-title" style="margin-bottom:8px;">About &amp; Legal</h2>
        <div class="sheet-list">
          <a class="sheet-item" href="./about.html" style="padding:10px 8px; text-decoration:none;">
            <span>About Soul Scripture</span>
            <span aria-hidden="true" style="color:var(--text-muted);">›</span>
          </a>
          <a class="sheet-item" href="./contact.html" style="padding:10px 8px; text-decoration:none;">
            <span>Contact &amp; Feedback</span>
            <span aria-hidden="true" style="color:var(--text-muted);">›</span>
          </a>
          <a class="sheet-item" href="./privacy.html" style="padding:10px 8px; text-decoration:none;">
            <span>Privacy Policy</span>
            <span aria-hidden="true" style="color:var(--text-muted);">›</span>
          </a>
          <a class="sheet-item" href="./terms.html" style="padding:10px 8px; text-decoration:none;">
            <span>Terms of Use</span>
            <span aria-hidden="true" style="color:var(--text-muted);">›</span>
          </a>
        </div>
      </div>
    `;

    $('#btn-open-url-import')?.addEventListener('click', () => openImportUrlModal());
    $('#btn-open-advanced-import')?.addEventListener('click', () => navigate('import'));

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
        <p class="help-text" style="margin-bottom:12px;">Choose a 4–6 digit PIN stored securely on this device.</p>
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
        toast('Privacy PIN enabled');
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

    $('#btn-toggle-key-vis')?.addEventListener('click', () => {
      const inp = $('#set-key');
      const btn = $('#btn-toggle-key-vis');
      if (!inp || !btn) return;
      const showing = inp.type === 'text';
      inp.type = showing ? 'password' : 'text';
      btn.textContent = showing ? 'Show' : 'Hide';
    });

    $('#btn-save-settings')?.addEventListener('click', () => {
      window.SoulAI.saveSettings({
        apiKey: $('#set-key').value.trim(),
        model: $('#set-model').value,
        outputLang: $('#set-lang').value
      });
      updateHeaderStatus();
      toast('Settings saved');
      renderProfile(main);
    });

    $('#btn-fetch-models')?.addEventListener('click', async () => {
      const key = $('#set-key').value.trim();
      const fb = $('#settings-feedback');
      const btn = $('#btn-fetch-models');
      btn.disabled = true;
      btn.innerHTML = `<span class="spinner spinner-dark"></span> Checking…`;
      try {
        const models = await window.SoulAI.fetchAvailableModels(key);
        state.fetchedModels = models;
        const chosen = models.includes($('#set-model').value) ? $('#set-model').value : models[0];
        window.SoulAI.saveSettings({ apiKey: key, model: chosen, outputLang: $('#set-lang').value });
        updateHeaderStatus();
        renderProfile(main);
        $('#settings-feedback').innerHTML = `<div class="alert alert-success" style="margin:0;">Key valid! Found ${models.length} models. Selected <strong>${esc(chosen)}</strong>.</div>`;
      } catch (err) {
        fb.innerHTML = `<div class="alert alert-danger" style="margin:0;">${esc(err.message)}</div>`;
        btn.disabled = false;
        btn.textContent = 'Test Key & Load Models';
      }
    });

    $('#btn-export-backup')?.addEventListener('click', async () => {
      const data = await window.SoulDB.exportAll();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `soul-scripture-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      toast('Backup exported');
    });

    $('#btn-import-backup')?.addEventListener('click', () => $('#backup-file-input').click());
    $('#backup-file-input')?.addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const data = JSON.parse(await file.text());
        const count = await window.SoulDB.importBackup(data);
        state.books = await window.SoulDB.getAllBooks();
        toast(`Restored ${count} book(s)`);
      } catch (err) {
        toast(`Restore failed: ${err.message}`, 4000);
      }
    });

    $('#btn-clear-all-books')?.addEventListener('click', () => {
      const count = state.books.length;
      if (!count) {
        toast('Your library is already empty.');
        return;
      }
      openModal(
        'Clear All Books & History?',
        `<p style="margin:0 0 8px;">Permanently remove all <strong>${count}</strong> ${count === 1 ? 'book' : 'books'} from this device?</p>
         <p style="margin:0; font-size:13px; color:var(--text-secondary);">This clears every chapter, cached summary, English translation, chat history, and saved reading position from browser memory.</p>`,
        `<button class="btn btn-sm" id="cab-cancel">Cancel</button><button class="btn btn-danger btn-sm" id="cab-confirm">Clear All</button>`
      );
      $('#cab-cancel')?.addEventListener('click', closeModal);
      $('#cab-confirm')?.addEventListener('click', async () => {
        await window.SoulDB.clearAll();
        localStorage.removeItem(NAV_STATE_KEY);
        state.chapterQuery = '';
        state.chapterQueriesByBook = {};
        state.kandaKeysByBook = {};
        state.askScopesByBook = {};
        state.scrollPositions = {};
        state.smartFindResults = null;
        state.chatMessages = [];
        state.selectedKandaKey = 'all';
        state.askScopeChapter = 'all';
        state.books = [];
        state.activeBookId = null;
        closeModal();
        toast('Cleared all books and history');
        navigate('home', { skipHistory: true });
      });
    });

    $('#btn-show-splash')?.addEventListener('click', () => {
      sessionStorage.removeItem('soul_entered');
      state.fromSplashPreview = true;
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
    if (state.fromSplashPreview) {
      state.fromSplashPreview = false;
      state.view = 'home';
      persistNavState();
    }
    if (state.books.length && !state.activeBookId) {
      state.activeBookId = state.books[0].id;
    }
    state.chatMessages = state.activeBookId ? await window.SoulDB.getChat(state.activeBookId) : [];
    updateNav();
    render();
    restoreScrollTo(state.scrollPositions[scrollKeyFor(state.view, state.activeBookId)] || 0);
  }

  async function init() {
    applyAppTheme();
    state.books = await window.SoulDB.seedIfEmpty();
    restoreNavState();

    // Debounced scroll persistence + live Reader progress hairline
    let scrollSaveTimer = null;
    window.addEventListener('scroll', () => {
      updateReaderProgress();
      clearTimeout(scrollSaveTimer);
      scrollSaveTimer = setTimeout(() => {
        saveCurrentScroll();
        persistNavState();
      }, 200);
    }, { passive: true });

    $('#btn-enter-app')?.addEventListener('click', enterApp);
    $('#header-brand').addEventListener('click', () => navigate('home'));
    $('#ai-status-pill').addEventListener('click', () => navigate('profile'));
    $('#modal-close').addEventListener('click', closeModal);
    $('#modal-backdrop').addEventListener('click', (e) => {
      if (e.target.id === 'modal-backdrop') closeModal();
    });

    // Privacy lock keypad bindings
    const lockInp = $('#lock-input');
    $('#lock-screen')?.addEventListener('click', (e) => {
      if (e.target.tagName !== 'BUTTON') lockInp?.focus();
    });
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

    // Global Upload button in bottom navigation bar (file OR direct link)
    $('#nav-upload-btn')?.addEventListener('click', () => openAddBookSheet());
    $('#nav-upload-input')?.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (file) directUploadAndOpen(file);
    });

    // Global floating Auto-Scroll mini-bar & bottom-right thumb trigger
    $('#autoscroll-fab')?.addEventListener('click', () => startAutoScroll(180));
    $('#as-toggle')?.addEventListener('click', () => {
      if (autoScroll.running) pauseAutoScroll();
      else startAutoScroll(140);
    });
    $('#as-mode')?.addEventListener('click', () => {
      const next = getAutoScrollConfig().mode === 'smooth' ? 'lines' : 'smooth';
      window.SoulAI.saveSettings({ autoScrollMode: next });
      syncAutoScrollUI();
      toast(next === 'smooth' ? 'Continuous smooth scroll' : 'Line-by-line scroll', 1800);
      if (autoScroll.running) startAutoScroll(120);
    });
    $('#as-speed-dec')?.addEventListener('click', () => {
      const next = Math.max(1, getAutoScrollConfig().speed - 1);
      window.SoulAI.saveSettings({ autoScrollSpeed: next });
      syncAutoScrollUI();
      if (autoScroll.running && getAutoScrollConfig().mode === 'lines') scheduleNextAutoScrollStep(220);
    });
    $('#as-speed-inc')?.addEventListener('click', () => {
      const next = Math.min(10, getAutoScrollConfig().speed + 1);
      window.SoulAI.saveSettings({ autoScrollSpeed: next });
      syncAutoScrollUI();
      if (autoScroll.running && getAutoScrollConfig().mode === 'lines') scheduleNextAutoScrollStep(180);
    });
    $('#as-lines-dec')?.addEventListener('click', () => {
      const next = Math.max(1, getAutoScrollConfig().lines - 1);
      window.SoulAI.saveSettings({ autoScrollLines: next });
      syncAutoScrollUI();
    });
    $('#as-lines-inc')?.addEventListener('click', () => {
      const next = Math.min(8, getAutoScrollConfig().lines + 1);
      window.SoulAI.saveSettings({ autoScrollLines: next });
      syncAutoScrollUI();
    });
    $('#as-close')?.addEventListener('click', () => stopAutoScroll());

    // Pause auto-scroll gracefully whenever the user manually scrolls or drags
    const onManualScrollIntent = (e) => {
      if (!autoScroll.running) return;
      if (e.target && e.target.closest && e.target.closest('#autoscroll-bar, #autoscroll-fab, #modal-card')) return;
      pauseAutoScroll(true);
    };
    window.addEventListener('wheel', onManualScrollIntent, { passive: true });
    window.addEventListener('touchstart', onManualScrollIntent, { passive: true });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && autoScroll.running) pauseAutoScroll(true);
    });

    document.querySelectorAll('.nav-item[data-view]').forEach((btn) => {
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
