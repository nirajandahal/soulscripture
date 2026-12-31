// Smart Nepali, Sanskrit & English Chapter Splitter
// Strategy order:
// 1. Pre-split EPUB spine chapters
// 2. PDF bookmarks / outline (when available)
// 3. Devanagari & English chapter heading regexes
// 4. Optional fallback chunking (every ~5,000 chars at paragraph break)
window.SoulSplitter = (function () {
  // NOTE: JS `\b` only works for ASCII letters — NEVER for Devanagari!
  // Always use Unicode-safe boundaries: (?=$|[\s:.\-—–।॥,()\]])
  const U_END = '(?=$|[\\s:.\\-—–।॥,()\\]])';

  const CHAPTER_PATTERNS = [
    // Major Sanskrit / Nepali Kandas & nested sub-chapters (Unicode-safe)
    new RegExp(`^(?:बालकाण्ड|अयोध्याकाण्ड|अरण्यकाण्ड|किष्किन्धाकाण्ड|सुन्दरकाण्ड|युद्धकाण्ड|उत्तरकाण्ड|लंकाकाण्ड)${U_END}.{0,70}$`, 'i'),
    new RegExp(`^(?:उप[\\s\\-]*अध्याय|उप[\\s\\-]*परिच्छेद|उप[\\s\\-]*भाग|उप[\\s\\-]*खण्ड|sub[\\s\\-]*chapter|sub[\\s\\-]*section)${U_END}.{0,80}$`, 'i'),
    /^(?:[0-9]+\.[0-9]+(?:\.[0-9]+)?|[०-९]+\.[०-९]+(?:\.[०-९]+)?)\s+\S.{1,75}$/,
    // Sanskrit / Nepali Devanagari structural headings
    new RegExp(`^(?:(?:प्रथम|द्वितीय|तृतीय|चतुर्थ|पञ्चम|षष्ठ|सप्तम|अष्टम|नवम|दशम|पहिलो|दोस्रो|तेस्रो|चौथो|पाँचौं|छैटौं|सातौं|आठौं|नवौं|दशौं)\\s+)?(?:अध्याय|अध्यायः|मण्डल|मण्डलम्|सर्ग|सर्गः|काण्ड|काण्डम्|पर्व|परिच्छेद|खण्ड|खण्डः|अङ्क|भाग|पाठ|सूक्त|सूक्तम्|प्रकरण|स्कन्ध|अधिकार|तरङ्ग)${U_END}.{0,80}$`, 'i'),
    // Devanagari number marker headings: "अध्याय १", "अध्याय - १", "॥ १ ॥"
    /^(?:॥\s*)?(?:अध्याय|मण्डल|सर्ग|काण्ड|पर्व|परिच्छेद|खण्ड|भाग|पाठ|सूक्त|स्कन्ध|अङ्क)\s*[-:.–—]?\s*[०-९0-9]+.*$/,
    /^॥\s*[०-९0-9]+\s*॥$/,
    // English structural headings (digits, Roman numerals, or written-out numbers)
    /^(chapter|chap\.?|part|section|book|canto|mandala|sarga|kanda|parva|adhyaya|sukta|lesson)\s*[-:.–—]?\s*([0-9]+|[ivxlcdm]+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)\b.{0,80}$/i
  ];

  // Front-matter / back-matter sections (bibliography, reviews, index, copyright, etc.)
  // Detected and excluded by default during import so users see actual chapters first.
  const NON_CHAPTER_RULES = [
    { reason: 'Bibliography / References', re: new RegExp(`^(bibliography|references|works cited|further reading|selected reading|sources|सन्दर्भ\\s*सूची|सन्दर्भ\\s*ग्रन्थ|सन्दर्भग्रन्थ|सन्दर्भ|ग्रन्थसूची|सहायक\\s*पुस्तक)${U_END}`, 'i') },
    { reason: 'Reviews / Praise', re: new RegExp(`^(reviews?|praise(\\s+for)?|endorsements?|acclaim|testimonials?|blurbs?|what readers say|समीक्षा|प्रशंसा|पाठक\\s*प्रतिक्रिया|मन्तव्य|शुभकामना)${U_END}`, 'i') },
    { reason: 'Index / Glossary', re: new RegExp(`^(index|subject index|author index|glossary|vocabulary|word\\s*list|key terms|अनुक्रमणिका|शब्दावली|शब्दार्थ|कठिन\\s*शब्द)${U_END}`, 'i') },
    { reason: 'Table of Contents', re: new RegExp(`^(table of contents|contents|toc|विषय\\s*-?\\s*सूची|सूची|अनुक्रम)${U_END}`, 'i') },
    { reason: 'Copyright / Publisher', re: new RegExp(`^(copyright|all rights reserved|publication details|published by|colophon|isbn|title page|cover|half title|शीर्षक|कॉपीराइट|प्रकाशन|प्रकाशकीय|सर्वाधिकार|मुद्रक|संस्करण|मूल्य)${U_END}`, 'i') },
    { reason: 'Acknowledgements / Dedication', re: new RegExp(`^(acknowledg(e)?ments?|dedication|epigraph|thanks|आभार|धन्यवाद|समर्पण|कृतज्ञता)${U_END}`, 'i') },
    { reason: 'Author Bio / Back Matter', re: new RegExp(`^(about the author|about the book|author('s)?\\s+(note|bio|biography)|also by|other books by|appendix|addendum|afterword|notes|endnotes|footnotes|लेखक\\s*(को\\s*बारेमा|परिचय)|परिशिष्ट|टिप्पणी|पादानोट)${U_END}`, 'i') },
    { reason: 'Front Matter / Preface', re: new RegExp(`^(preface|foreword|prologue|list of characters|cast of characters|note on the narrative|नम्र\\s*निवेदन|भूमिका|प्राक्कथन|प्रस्तावना|परिचय)${U_END}`, 'i') }
  ];

  function classifySection(title, content) {
    const t = (title || '').trim().replace(/^[\s\-—•*:|०-९0-9.)]+/, '').trim();
    const low = t.toLowerCase();
    for (const rule of NON_CHAPTER_RULES) {
      if (rule.re.test(t) || rule.re.test(low)) {
        return { isChapter: false, reason: rule.reason };
      }
    }
    // Check very short copyright/ISBN-only pages
    const c = (content || '').trim();
    if (c.length < 360 && /\b(isbn|copyright|all rights reserved|©)\b/i.test(c)) {
      return { isChapter: false, reason: 'Copyright / Publisher' };
    }
    return { isChapter: true, reason: '' };
  }

  // True scripture macro-divisions (always Kanda-style headings when chapters exist)
  function isTrueKandaTitle(title) {
    const t = (title || '').trim();
    const re = new RegExp(`^(?:॥\\s*)?(?:काण्ड|काण्डम्|मण्डल|मण्डलम्|पर्व|स्कन्ध|बालकाण्ड|अयोध्याकाण्ड|अरण्यकाण्ड|किष्किन्धाकाण्ड|सुन्दरकाण्ड|युद्धकाण्ड|उत्तरकाण्ड|लंकाकाण्ड|kanda|mandala|parva|skandha)${U_END}`, 'i');
    if (re.test(t)) return true;
    return /(?:काण्ड|मण्डल|पर्व|स्कन्ध)(?:म्|ः)?(?=$|[\s:.\-—–।॥,()\]])/.test(t) && !/अध्याय|परिच्छेद|सर्ग|chapter/i.test(t);
  }

  // Generic container titles ("Part 1", "Part 2", "Book 1", "भाग १", "खण्ड १")
  // Only treated as Kanda/Part containers if the book ALSO contains child Chapters under them!
  function isGenericPartTitle(title) {
    const t = (title || '').trim();
    const re = new RegExp(`^(?:॥\\s*)?(?:खण्ड|खण्डः|भाग|अधिकार|प्रकरण|part|book|volume|canto)${U_END}`, 'i');
    if (re.test(t)) return true;
    return /(?:खण्ड|भाग)(?:ः)?(?=$|[\s:.\-—–।॥,()\]])/.test(t) && !/अध्याय|परिच्छेद|सर्ग|chapter/i.test(t);
  }

  // Single-title level detector (used as initial hint before whole-book normalization)
  function detectHierarchyLevel(title) {
    const t = (title || '').trim();
    if (!t) return 'chapter';

    // Level 3: explicit sub-chapters, nested decimals (1.1, १.२, 2.3.1), or fine-grained sections
    const subRe = new RegExp(`^(?:sub[\\s\\-]*chapter|sub[\\s\\-]*section|section|lesson|topic|subsection|उप[\\s\\-]*अध्याय|उप[\\s\\-]*परिच्छेद|उप[\\s\\-]*भाग|उप[\\s\\-]*खण्ड|अनुच्छेद|प्रसंग|शीर्षक|टिप्पणी|[0-9]+(?:\\.[0-9]+)+|[०-९]+(?:\\.[०-९]+)+)${U_END}`, 'i');
    if (subRe.test(t)) return 'subchapter';
    if (/(?:सूक्त|sukta)\s*[0-9०-९]+\.[0-9०-९]+/i.test(t)) return 'subchapter';

    if (isTrueKandaTitle(t)) return 'kanda';
    return 'chapter';
  }

  // Normalize bare numeric bookmark titles ("1.", "12.", "१.") so users see clear chapter names
  function cleanOutlineTitle(rawTitle) {
    const t = String(rawTitle || '').trim();
    if (/^[0-9]{1,3}\s*[.:)\-—]?$/.test(t)) {
      return `Chapter ${t.replace(/[^0-9]/g, '')}`;
    }
    if (/^[०-९]{1,3}\s*[.:)\-—]?$/.test(t)) {
      return `अध्याय ${t.replace(/[^०-९]/g, '')}`;
    }
    return t;
  }

  function isExplicitChildChapterTitle(title) {
    const t = String(title || '').trim();
    return /^(?:chapter|chap\.?|lesson|section|canto|sarga|sukta|अध्याय|सर्ग|परिच्छेद|पाठ|सूक्त)\b/i.test(t) ||
      /^(?:[0-9]{1,3}|[०-९]{1,3})\s*[.):\-—\s]+\S/.test(t);
  }

  // Unified whole-book hierarchy categorization:
  // ONLY true scripture macro-divisions (Kanda / Mandala / Parva / Skandha) become grouped containers,
  // and ONLY when they actually wrap child chapters underneath them.
  // Generic English/novel titles ("Part One", "Part Two", "Book 1") are NEVER labeled as "Kanda".
  function normalizeBookHierarchy(chapters) {
    const included = chapters.filter((c) => c.included !== false);
    const hasDepthInfo = included.some((c) => typeof c.outlineDepth === 'number');
    const hasNestedDepthChildren = hasDepthInfo && included.some((c) => c.outlineDepth >= 1);
    const hasTrueKanda = included.some((c) => isTrueKandaTitle(c.title));

    chapters.forEach((c) => {
      if (c.levelManual) return;
      const t = (c.title || '').trim();
      const subRe = new RegExp(`^(?:sub[\\s\\-]*chapter|sub[\\s\\-]*section|section|lesson|topic|subsection|उप[\\s\\-]*अध्याय|उप[\\s\\-]*परिच्छेद|उप[\\s\\-]*भाग|उप[\\s\\-]*खण्ड|अनुच्छेद|प्रसंग|शीर्षक|टिप्पणी|[0-9]+(?:\\.[0-9]+)+|[०-९]+(?:\\.[०-९]+)+)${U_END}`, 'i');
      const isTopChapterTitle = /^(?:अध्याय|chapter|परिच्छेद|सर्ग|पाठ)\b|^(?:अध्याय|परिच्छेद|सर्ग|पाठ)[\s\-:]/i.test(t);
      if (!isTopChapterTitle && (subRe.test(t) || /(?:सूक्त|sukta)\s*[0-9०-९]+\.[0-9०-९]+/i.test(t))) {
        c.level = 'subchapter';
      } else if (hasTrueKanda && isTrueKandaTitle(t)) {
        c.level = 'kanda';
      } else {
        c.level = 'chapter';
      }
    });

    // Safety check: demote orphaned leading sub-chapters that have NO parent chapter/kanda before them
    // (e.g., Rigveda "Agni Sukta 1.1" as the very first entry)
    let seenParent = false;
    included.forEach((c) => {
      if (c.level === 'kanda' || c.level === 'chapter') {
        seenParent = true;
      } else if (c.level === 'subchapter' && !seenParent && !c.levelManual) {
        c.level = 'chapter';
        seenParent = true;
      }
    });

    // Strict validation: keep Kanda/Mandala/Parva/Skandha groups ONLY if they truly enclose child chapters
    const kandaPositions = included
      .map((c, idx) => ({ c, idx }))
      .filter(({ c }) => c.level === 'kanda');

    if (kandaPositions.length > 0) {
      let validHierarchy = false;
      if (hasNestedDepthChildren) {
        // Real nested PDF outline (e.g., Valmiki Ramayana: depth 0 Kanda → depth 1 Sargas)
        validHierarchy = kandaPositions.some(({ idx }, k) => {
          const end = k + 1 < kandaPositions.length ? kandaPositions[k + 1].idx : included.length;
          return included.slice(idx + 1, end).some((child) => (child.outlineDepth || 0) >= 1);
        });
      } else {
        // True scripture Kandas (e.g., pasted/regex Ramayana): keep if at least one encloses a chapter
        validHierarchy = kandaPositions.some(({ idx }, k) => {
          const end = k + 1 < kandaPositions.length ? kandaPositions[k + 1].idx : included.length;
          return end - idx > 1;
        });
      }

      if (!validHierarchy) {
        chapters.forEach((c) => {
          if (!c.levelManual && c.level === 'kanda') c.level = 'chapter';
        });
      }
    }
    return chapters;
  }

  function levelLabel(level, title) {
    if (level === 'kanda') {
      const t = String(title || '');
      if (/मण्डल|mandala/i.test(t)) return 'Mandala';
      if (/पर्व|parva/i.test(t)) return 'Parva';
      if (/स्कन्ध|skandha/i.test(t)) return 'Skandha';
      return 'Kanda';
    }
    if (level === 'subchapter') return 'Sub-chapter';
    return 'Chapter';
  }

  function tagChapters(chapters, language) {
    const tagged = chapters.map((ch, idx) => {
      const cls = classifySection(ch.title, ch.content);
      return {
        ...ch,
        index: idx,
        included: ch.included !== undefined ? ch.included : cls.isChapter,
        excludeReason: ch.excludeReason !== undefined ? ch.excludeReason : cls.reason
      };
    });
    // Safety net: if every single section got excluded, keep them all included
    if (tagged.length > 0 && !tagged.some((c) => c.included)) {
      tagged.forEach((c) => { c.included = true; c.excludeReason = ''; });
    }
    return normalizeBookHierarchy(tagged, language);
  }

  function isChapterHeading(line) {
    const t = line.trim();
    if (!t || t.length < 3 || t.length > 95) return false;
    // Skip lines that look like normal full prose sentences ending with multiple clauses
    if ((t.match(/[,;]/g) || []).length >= 3) return false;
    // Skip Devanagari prose sentences ending in danda (e.g. "अयोध्याकाण्ड में वनवास की कथा है।")
    if (/।$/.test(t)) return false;
    // Match Iteration 1's proven chapter/Kanda heading patterns
    if (CHAPTER_PATTERNS.some((re) => re.test(t))) return true;
    // Also isolate standalone front/back-matter headings (short heading lines only)
    if (t.length <= 55 && !/[.।]$/.test(t) && t.split(/\s+/).length <= 5) {
      const cleaned = t.replace(/^[\s\-—•*:|०-९0-9.)]+/, '').trim();
      if (cleaned && NON_CHAPTER_RULES.some((rule) => rule.re.test(cleaned))) {
        return true;
      }
    }
    return false;
  }

  function splitByOutline(pages, outline) {
    if (!pages || !pages.length || !outline || outline.length < 2) return null;
    const chapters = [];
    for (let i = 0; i < outline.length; i++) {
      const cur = outline[i];
      const next = i + 1 < outline.length ? outline[i + 1] : null;
      const startPage = Math.max(1, cur.page);
      const cleanTitle = cleanOutlineTitle(cur.title || `अध्याय ${chapters.length + 1}`);
      const sharesPageWithNext = Boolean(next && next.page === startPage);
      const isGenericPart = isGenericPartTitle(cur.title) && !isTrueKandaTitle(cur.title);
      const isTrueKanda = isTrueKandaTitle(cur.title);

      // If a generic "Part One" / "Part Two" bookmark sits on the exact same page as Chapter 1,
      // skip the duplicate wrapper so the book shows clean flat chapters with zero duplicated text.
      if (isGenericPart && sharesPageWithNext) {
        continue;
      }

      const endPage = next
        ? (sharesPageWithNext ? startPage : Math.max(startPage, next.page - 1))
        : pages.length;

      let content = pages
        .filter((p) => p.page >= startPage && p.page <= endPage)
        .map((p) => p.text)
        .join('\n\n')
        .trim();

      // For a true Kanda header sharing the opening page with its first Sarga/chapter
      // (e.g., Valmiki Ramayana "१. बालकाण्ड" + Sarga 1 both on page 103), keep the Kanda
      // group container without duplicating the full first Sarga text inside it.
      if (isTrueKanda && sharesPageWithNext) {
        content = cleanTitle;
      }

      // Skip bare divider pages for generic Parts when there is almost no body text
      if (isGenericPart && content.length < 180 && next && !isGenericPartTitle(next.title)) {
        continue;
      }

      if (content.length > 20 || (isTrueKanda && sharesPageWithNext)) {
        chapters.push({
          index: chapters.length,
          title: cleanTitle,
          outlineDepth: typeof cur.depth === 'number' ? cur.depth : undefined,
          isContainerOnly: Boolean(isTrueKanda && sharesPageWithNext),
          content
        });
      }
    }
    return chapters.length >= 2 ? chapters : null;
  }

  function splitByRegex(text) {
    const lines = (text || '').split('\n');
    const chapters = [];
    let currentTitle = 'भूमिका / Opening';
    let buffer = [];

    function pushCurrent() {
      const body = buffer.join('\n').replace(/\n{3,}/g, '\n\n').trim();
      if (body.length > 10) {
        chapters.push({ index: chapters.length, title: currentTitle, content: body });
      }
      buffer = [];
    }

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (isChapterHeading(line)) {
        // Only split if current buffer already has meaningful text (or this is the first real heading)
        const currentLen = buffer.join('\n').trim().length;
        if (currentLen > 15) {
          pushCurrent();
          currentTitle = line.trim().replace(/^॥\s*|\s*॥$/g, '') || `Chapter ${chapters.length + 1}`;
        } else {
          // Merge tiny preamble or set heading title directly
          if (currentLen < 15 && chapters.length === 0) {
            currentTitle = line.trim().replace(/^॥\s*|\s*॥$/g, '');
          } else {
            pushCurrent();
            currentTitle = line.trim().replace(/^॥\s*|\s*॥$/g, '');
          }
        }
        continue;
      }
      buffer.push(line);
    }
    pushCurrent();
    return chapters;
  }

  function splitBySize(text, targetChars = 5500, labelPrefix = 'Section') {
    const paras = (text || '').split(/\n{2,}/);
    const chapters = [];
    let buf = [];
    let len = 0;

    for (const p of paras) {
      const trimmed = p.trim();
      if (!trimmed) continue;
      if (len > 0 && len + trimmed.length > targetChars) {
        chapters.push({
          index: chapters.length,
          title: `${labelPrefix} ${chapters.length + 1}`,
          content: buf.join('\n\n')
        });
        buf = [];
        len = 0;
      }
      buf.push(trimmed);
      len += trimmed.length;
    }
    if (buf.length) {
      chapters.push({
        index: chapters.length,
        title: `${labelPrefix} ${chapters.length + 1}`,
        content: buf.join('\n\n')
      });
    }
    return chapters;
  }

  function splitByCustomMarker(text, marker) {
    if (!marker || !marker.trim()) return splitByRegex(text);
    let re;
    try {
      re = new RegExp(`^.*${marker.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}.*$`, 'gm');
    } catch (_) {
      return splitByRegex(text);
    }
    const matches = [...text.matchAll(re)];
    if (!matches.length) return [];
    const chapters = [];
    if (matches[0].index > 80) {
      chapters.push({
        index: 0,
        title: 'Opening',
        content: text.slice(0, matches[0].index).trim()
      });
    }
    for (let i = 0; i < matches.length; i++) {
      const start = matches[i].index;
      const end = i + 1 < matches.length ? matches[i + 1].index : text.length;
      const heading = matches[i][0].trim().slice(0, 80);
      const body = text.slice(start + matches[i][0].length, end).trim();
      chapters.push({
        index: chapters.length,
        title: heading || `Chapter ${chapters.length + 1}`,
        content: body || heading
      });
    }
    return chapters;
  }

  // Fallback heading pass specifically for books whose chapters use numbered lines like "1. The Beginning"
  // or standalone Roman numerals ("I.", "II.") / "CHAPTER" followed by number on next line.
  function splitByNumberedHeadings(text) {
    const lines = (text || '').split('\n');
    const chapters = [];
    let currentTitle = 'Opening';
    let buffer = [];
    const numberedRe = /^(?:([0-9]{1,3}|[०-९]{1,3}|[IVXLC]{1,6})\s*[.):\-—]\s+([A-Z\u0900-\u097F][^\n]{2,70})|(?:CHAPTER|PART|BOOK)\s*[-:.]?\s*([0-9]+|[IVXLC]+))$/;

    function push() {
      const body = buffer.join('\n').replace(/\n{3,}/g, '\n\n').trim();
      if (body.length > 40) {
        chapters.push({ index: chapters.length, title: currentTitle, content: body });
      }
      buffer = [];
    }

    for (let i = 0; i < lines.length; i++) {
      const t = lines[i].trim();
      const prevBlank = i === 0 || !lines[i - 1].trim();
      const nextLine = (lines[i + 1] || '').trim();
      // Catch "CHAPTER" on one line and "1" / "ONE" on the next
      if (prevBlank && /^(CHAPTER|अध्याय)$/i.test(t) && /^([0-9०-९]+|[IVXLC]+|one|two|three|four|five|six|seven|eight|nine|ten)\b/i.test(nextLine)) {
        if (buffer.join('\n').trim().length > 40) push();
        currentTitle = `${t} ${nextLine}`.slice(0, 80);
        i += 1;
        continue;
      }
      if (prevBlank && t.length >= 4 && t.length <= 75 && !/[.।,;:]$/.test(t) && numberedRe.test(t)) {
        if (buffer.join('\n').trim().length > 40) push();
        currentTitle = t;
        continue;
      }
      buffer.push(lines[i]);
    }
    push();
    return chapters;
  }

  // Auto-split using Iteration 1's proven priority order:
  // 1. Pre-split EPUB spine chapters
  // 2. PDF bookmarks / Table of Contents (depth <= 1)
  // 3. Devanagari / English chapter heading regexes (with fallback numbered headings)
  // 4. Fixed reading-size sections for long books without headings
  function autoSplit(parsed, textOverride, languageOverride) {
    const text = textOverride !== undefined ? textOverride : (parsed.text || '');
    const lang = (languageOverride || parsed.language || '').toLowerCase();

    if (!textOverride && parsed.preSplitChapters && parsed.preSplitChapters.length >= 2) {
      return {
        method: 'EPUB chapter structure',
        chapters: tagChapters(parsed.preSplitChapters, lang)
      };
    }

    if (!textOverride && parsed.outline && parsed.outline.length >= 2) {
      const byOutline = splitByOutline(parsed.pages, parsed.outline);
      if (byOutline) {
        return { method: 'PDF bookmarks / Table of Contents', chapters: tagChapters(byOutline, lang) };
      }
    }

    const byRegex = splitByRegex(text);
    if (byRegex.length >= 2) {
      return { method: 'Devanagari / English chapter markers', chapters: tagChapters(byRegex, lang) };
    }

    const byNumbered = splitByNumberedHeadings(text);
    if (byNumbered.length >= 2) {
      return { method: 'Numbered chapter headings', chapters: tagChapters(byNumbered, lang) };
    }

    if (text.length > 7500) {
      const prefix = /[\u0900-\u097F]/.test(text.slice(0, 1000)) ? 'भाग' : 'Section';
      return { method: 'Auto-divided reading sections (no headings found)', chapters: tagChapters(splitBySize(text, 5500, prefix), lang) };
    }

    return {
      method: 'Single chapter',
      chapters: tagChapters([{ index: 0, title: parsed.title || 'Chapter 1', content: text.trim() }], lang)
    };
  }

  return {
    autoSplit,
    splitByRegex,
    splitBySize,
    splitByCustomMarker,
    isChapterHeading,
    classifySection,
    detectHierarchyLevel,
    normalizeBookHierarchy,
    levelLabel,
    cleanOutlineTitle,
    tagChapters
  };
})();
