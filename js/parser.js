// Client-side file parsers for PDF, EPUB, DOCX, and TXT/MD
// Includes scanned-PDF detection, PDF outline reading, Vision OCR page rendering,
// and a legacy Preeti/Kantipur Nepali font detector + best-effort converter.
window.SoulParser = (function () {
  if (window.pdfjsLib) {
    window.pdfjsLib.GlobalWorkerOptions.workerSrc =
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  }

  function detectLanguage(text) {
    const sample = (text || '').slice(0, 6000);
    const devMatches = (sample.match(/[\u0900-\u097F]/g) || []).length;
    const latinMatches = (sample.match(/[A-Za-z]/g) || []).length;
    if (devMatches > 25 && devMatches >= latinMatches * 0.25) {
      // Distinguish Nepali, Hindi, and Sanskrit heuristically
      const nepaliMarkers = /(छ|छन्|थियो|थिए|हुन्छ|गर्न|गर्ने|लाई|बाट|माथि|अनि|भएको|गरिएको|नेपाली|हामी|उनले|गर्छन्|थिएन|भनेर)/g;
      const hindiMarkers = /(है|हैं|था|थी|थे|किया|गया|होता|होती|करने|लिए|नहीं|और|लेकिन|क्योंकि|उनके|इसमें|उन्होंने)/g;
      const sanskritMarkers = /(॥|इति|अथ|उवाच|नमः|स्वाहा|एवं|चेति|तस्मात्|भवति|अस्ति|यथा|तथापि|ब्रह्म|मन्त्र|श्लोक)/g;
      const nepCount = (sample.match(nepaliMarkers) || []).length;
      const hinCount = (sample.match(hindiMarkers) || []).length;
      const sanCount = (sample.match(sanskritMarkers) || []).length;
      if (sanCount >= nepCount && sanCount >= hinCount && sanCount > 0) return 'sanskrit';
      if (hinCount > nepCount) return 'hindi';
      return 'nepali';
    }
    return 'english';
  }

  // Detect common legacy Preeti / Kantipur ASCII-mapped Nepali font output
  function looksLikePreeti(text) {
    const sample = (text || '').slice(0, 4000);
    if (!sample || /[\u0900-\u097F]/.test(sample) && (sample.match(/[\u0900-\u097F]/g) || []).length > 40) {
      return false;
    }
    // Preeti frequently has sequences like g]kfn, sf, k|, /f, t\, df, sf], . or ; followed by ASCII letters
    const markers = [
      /[a-zA-Z]\]/g,
      /[a-zA-Z]\\[a-zA-Z]/g,
      /\bsf|\bkm|\bk\||\/f|g\]|rf/g,
      /[;<>'{}]{2,}/g,
      /k|t|n|m|s|d|h|g/g
    ];
    let score = 0;
    if ((sample.match(markers[0]) || []).length > 6) score += 2;
    if ((sample.match(markers[1]) || []).length > 4) score += 2;
    if ((sample.match(markers[2]) || []).length > 8) score += 3;
    if ((sample.match(markers[3]) || []).length > 4) score += 1;
    // Penalize normal English words
    const engWords = (sample.match(/\b(the|and|that|with|from|this|have|which|their|chapter)\b/gi) || []).length;
    if (engWords > 6) score -= 4;
    return score >= 4;
  }

  // Standard best-effort Preeti → Unicode mapping (handy quick preview for legacy Nepali PDFs)
  function preetiToUnicode(input) {
    if (!input) return '';
    let s = input;
    const preMap = [
      ['q', 'त्र'], ['Q', 'त्त'], ['R', 'च्'], ['T', 'त्'], ['Y', 'य'], ['U', 'उ'],
      ['I', 'क्ष्'], ['O', 'इ'], ['P', 'ए'], ['A', 'ब्'], ['S', 'क्'], ['D', 'म्'],
      ['F', 'ँ'], ['G', 'न्'], ['H', 'ज्'], ['J', 'व्'], ['K', 'प्'], ['L', 'ी'],
      ['Z', 'श्'], ['X', 'ह्'], ['C', 'ऋ'], ['V', 'ख्'], ['B', 'द्य'], ['N', 'ल्'],
      ['M', 'ः'], ['a', 'ब'], ['b', 'द'], ['c', 'अ'], ['d', 'म'], ['e', 'भ'],
      ['f', 'ा'], ['g', 'न'], ['h', 'ज'], ['i', 'ष्'], ['j', 'व'], ['k', 'प'],
      ['l', 'ि'], ['m', 'फ'], ['n', 'ल'], ['o', 'य'], ['p', 'उ'], ['r', 'च'],
      ['s', 'क'], ['t', 'त'], ['u', 'ग'], ['v', 'ख'], ['w', 'ध'], ['x', 'ह'],
      ['y', 'थ'], ['z', 'श'], ['`', 'ञ'], ['~', 'ञ्'], [',', ','], ['.', '।'],
      ['/', 'र'], [';', 'स'], ["'", 'ु'], ['"', 'ू'], ['[', 'ृ'], ['{', 'र्'],
      [']', 'े'], ['}', 'ै'], ['\\', '्'], ['|', '्र'], ['=', 'ृ'], ['+', 'ं'],
      ['0', '०'], ['1', '१'], ['2', '२'], ['3', '३'], ['4', '४'],
      ['5', '५'], ['6', '६'], ['7', '७'], ['8', '८'], ['9', '९'],
      ['<', 'ङ्'], ['>', 'श्र'], ['?', 'रु'], ['_', ')'], ['(', 'द्ध']
    ];
    // Multi-char Preeti ligatures first
    const combos = [
      ['k|', 'प्र'], ['s|', 'क्र'], ['u|', 'ग्र'], ['b|', 'द्र'], ['j|', 'व्र'],
      ['t|', 'त्र'], ['d|', 'म्र'], ['c]', 'ओ'], ['cf', 'आ'], ['cf]', 'ओ'],
      ['cf}', 'औ'], ['p]', 'ऊ'], ['O{', 'ई'], ['P]', 'ऐ'], ['k\\m', 'फ्'],
      ['s\\m', 'क्']
    ];
    for (const [k, v] of combos) s = s.split(k).join(v);
    let out = '';
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      const found = preMap.find(([k]) => k === ch);
      out += found ? found[1] : ch;
    }
    // Reorder short i matra (ि) after the following consonant cluster
    out = out.replace(/ि([क-हक़-य़](?:्[क-हक़-य़])*)/g, '$1ि');
    // Fix common vowel combinations
    out = out.replace(/ाे/g, 'ो').replace(/ाै/g, 'ौ').replace(/अा/g, 'आ').replace(/एे/g, 'ऐ');
    return out;
  }

  async function extractOutline(pdf) {
    try {
      const outline = await pdf.getOutline();
      if (!outline || !outline.length) return [];
      const items = [];
      async function walk(list, depth) {
        for (const node of list) {
          let pageNum = null;
          try {
            if (node.dest) {
              const dest = typeof node.dest === 'string'
                ? await pdf.getDestination(node.dest)
                : node.dest;
              if (dest && dest[0]) {
                const idx = await pdf.getPageIndex(dest[0]);
                pageNum = idx + 1;
              }
            }
          } catch (_) { /* ignore broken bookmark */ }
          if (node.title && pageNum && depth <= 1) {
            items.push({ title: node.title.trim(), page: pageNum, depth });
          }
          if (node.items && node.items.length && depth < 1) {
            await walk(node.items, depth + 1);
          }
        }
      }
      await walk(outline, 0);
      // Preserve reading order for bookmarks on the same page (depth 0 parent before depth 1 child)
      return items.sort((a, b) => (a.page - b.page) || (a.depth - b.depth));
    } catch (_) {
      return [];
    }
  }

  async function parsePDF(file, onProgress) {
    if (!window.pdfjsLib) throw new Error('PDF.js failed to load. Check your internet connection.');
    const buf = await file.arrayBuffer();
    const pdf = await window.pdfjsLib.getDocument({ data: buf.slice(0) }).promise;
    const totalPages = pdf.numPages;
    const pages = [];
    let totalChars = 0;

    for (let p = 1; p <= totalPages; p++) {
      const page = await pdf.getPage(p);
      const tc = await page.getTextContent();
      // Preserve line breaks using vertical coordinate jumps
      let lastY = null;
      let pageText = '';
      for (const item of tc.items) {
        const str = item.str || '';
        const y = item.transform ? item.transform[5] : null;
        if (lastY !== null && y !== null && Math.abs(y - lastY) > 6) {
          pageText += '\n';
        } else if (pageText && !pageText.endsWith(' ') && !pageText.endsWith('\n') && str && !str.startsWith(' ')) {
          pageText += ' ';
        }
        pageText += str;
        if (y !== null) lastY = y;
      }
      const rawPage = pageText.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
      pages.push({ page: p, text: rawPage });
      totalChars += rawPage.length;
      if (onProgress) onProgress(p, totalPages);
    }

    const outline = await extractOutline(pdf);
    const rawFullText = pages.map((x) => x.text).join('\n\n').trim();
    // Detect corrupted Devanagari PDF text layers (common in older Gita Press / scanned-OCR PDFs
    // where conjunct ligatures emit \u0000 null bytes or \uFFFD replacement chars).
    const sampleForCorrupt = rawFullText.slice(0, 25000);
    const nullCount = (sampleForCorrupt.match(/[\u0000\uFFFD]/g) || []).length;
    const isGarbledFont = sampleForCorrupt.length > 200 && (nullCount >= 12 || (nullCount / sampleForCorrupt.length) > 0.008);
    // Clean null bytes from page text & fullText so UI never displays broken control glyphs
    if (nullCount > 0) {
      pages.forEach((p) => { p.text = p.text.replace(/[\u0000\uFFFD]+/g, ' ').replace(/[ \t]{2,}/g, ' ').trim(); });
    }
    const fullText = pages.map((x) => x.text).join('\n\n').trim();
    const avgCharsPerPage = totalPages ? totalChars / totalPages : 0;
    const isScanned = avgCharsPerPage < 45;
    const isLegacyFont = !isScanned && !isGarbledFont && looksLikePreeti(fullText);

    return {
      title: file.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim(),
      format: 'pdf',
      totalPages,
      pages,
      outline,
      text: fullText,
      isScanned,
      isLegacyFont,
      isGarbledFont,
      language: isLegacyFont ? 'nepali' : detectLanguage(fullText),
      rawBuffer: buf
    };
  }

  async function renderPDFPageToBase64(rawBuffer, pageNum, scale = 1.6) {
    const pdf = await window.pdfjsLib.getDocument({ data: rawBuffer.slice(0) }).promise;
    const page = await pdf.getPage(pageNum);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    const ctx = canvas.getContext('2d');
    await page.render({ canvasContext: ctx, viewport }).promise;
    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    return dataUrl.split(',')[1];
  }

  async function parseEPUB(file) {
    if (!window.JSZip) throw new Error('JSZip failed to load.');
    const zip = await window.JSZip.loadAsync(await file.arrayBuffer());
    const parser = new DOMParser();
    const chapters = [];
    let title = file.name.replace(/\.epub$/i, '').replace(/[_-]+/g, ' ').trim();

    // Locate OPF path from container.xml
    const containerFile = zip.file('META-INF/container.xml');
    let opfPath = null;
    if (containerFile) {
      const containerXml = parser.parseFromString(await containerFile.async('text'), 'text/xml');
      const rootfile = containerXml.querySelector('rootfile');
      if (rootfile) opfPath = rootfile.getAttribute('full-path');
    }

    let orderedPaths = [];
    if (opfPath && zip.file(opfPath)) {
      const baseDir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : '';
      const opfXml = parser.parseFromString(await zip.file(opfPath).async('text'), 'text/xml');
      const titleEl = opfXml.querySelector('metadata > title, dc\\:title');
      if (titleEl && titleEl.textContent.trim()) title = titleEl.textContent.trim();
      const manifest = {};
      opfXml.querySelectorAll('manifest > item').forEach((item) => {
        manifest[item.getAttribute('id')] = decodeURIComponent(item.getAttribute('href') || '');
      });
      opfXml.querySelectorAll('spine > itemref').forEach((ref) => {
        const href = manifest[ref.getAttribute('idref')];
        if (href) orderedPaths.push(baseDir + href);
      });
    }

    if (!orderedPaths.length) {
      orderedPaths = Object.keys(zip.files)
        .filter((k) => /\.(xhtml|html|htm)$/i.test(k))
        .sort();
    }

    for (const p of orderedPaths) {
      const f = zip.file(p);
      if (!f) continue;
      const html = await f.async('text');
      const doc = parser.parseFromString(html, 'text/html');
      doc.querySelectorAll('script, style, nav').forEach((el) => el.remove());
      const heading = doc.querySelector('h1, h2, h3, title');
      const text = (doc.body ? doc.body.innerText || doc.body.textContent : '')
        .replace(/\n{3,}/g, '\n\n').trim();
      if (text.length > 60) {
        chapters.push({
          title: (heading && heading.textContent.trim()) || `Chapter ${chapters.length + 1}`,
          content: text
        });
      }
    }

    const fullText = chapters.map((c) => `${c.title}\n\n${c.content}`).join('\n\n');
    return {
      title,
      format: 'epub',
      totalPages: chapters.length,
      pages: [],
      outline: [],
      preSplitChapters: chapters.length > 1 ? chapters : null,
      text: fullText,
      isScanned: false,
      isLegacyFont: looksLikePreeti(fullText),
      language: detectLanguage(fullText)
    };
  }

  async function parseDOCX(file) {
    if (!window.JSZip) throw new Error('JSZip failed to load.');
    const zip = await window.JSZip.loadAsync(await file.arrayBuffer());
    const docFile = zip.file('word/document.xml');
    if (!docFile) throw new Error('Could not find document.xml inside DOCX file.');
    const xml = new DOMParser().parseFromString(await docFile.async('text'), 'text/xml');
    const paras = Array.from(xml.getElementsByTagName('w:p'));
    const lines = paras.map((p) => {
      const texts = Array.from(p.getElementsByTagName('w:t')).map((t) => t.textContent).join('');
      return texts.trim();
    }).filter(Boolean);
    const fullText = lines.join('\n\n');
    const isLegacyFont = looksLikePreeti(fullText);
    return {
      title: file.name.replace(/\.docx$/i, '').replace(/[_-]+/g, ' ').trim(),
      format: 'docx',
      totalPages: Math.max(1, Math.round(fullText.length / 2000)),
      pages: [],
      outline: [],
      text: fullText,
      isScanned: false,
      isLegacyFont,
      language: isLegacyFont ? 'nepali' : detectLanguage(fullText)
    };
  }

  async function parseTXT(file) {
    const fullText = (await file.text()).replace(/\r\n/g, '\n').trim();
    const isLegacyFont = looksLikePreeti(fullText);
    return {
      title: file.name.replace(/\.(txt|md)$/i, '').replace(/[_-]+/g, ' ').trim(),
      format: 'txt',
      totalPages: Math.max(1, Math.round(fullText.length / 2000)),
      pages: [],
      outline: [],
      text: fullText,
      isScanned: false,
      isLegacyFont,
      language: isLegacyFont ? 'nepali' : detectLanguage(fullText)
    };
  }

  async function parseFile(file, onProgress) {
    const name = file.name.toLowerCase();
    if (name.endsWith('.pdf')) return parsePDF(file, onProgress);
    if (name.endsWith('.epub')) return parseEPUB(file);
    if (name.endsWith('.docx')) return parseDOCX(file);
    if (name.endsWith('.txt') || name.endsWith('.md')) return parseTXT(file);
    throw new Error('Supported formats: PDF, EPUB, DOCX, TXT, MD');
  }

  return {
    parseFile,
    renderPDFPageToBase64,
    detectLanguage,
    looksLikePreeti,
    preetiToUnicode
  };
})();
