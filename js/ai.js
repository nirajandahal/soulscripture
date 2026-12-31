// Gemini API integration (strictly browser → Google API with user's own free key)
// Plus local BM25-like passage retrieval & offline extractive fallback.
window.SoulAI = (function () {
  const SETTINGS_KEY = 'soul_scripture_settings_v1';
  const DEFAULT_SETTINGS = {
    apiKey: '',
    model: 'gemini-3.6-flash',
    outputLang: 'english', // 'english' | 'nepali' | 'hindi'
    appTheme: 'light',     // 'light' | 'dark'
    readerTheme: 'light',  // 'light' | 'dark'
    readerFontSize: 17,
    readerFontStyle: 'serif', // 'serif' (book style) | 'sans' (clean modern)
    readerWidth: 'normal',    // 'normal' (760px) | 'wide' (1040px)
    autoScrollOnOpen: false,  // automatically start smooth reading scroll when opening a chapter
    autoScrollMode: 'smooth', // 'smooth' (continuous glide) | 'lines' (step-by-step lines)
    autoScrollSpeed: 3,      // 1 (very slow) to 10 (fast)
    autoScrollLines: 2,      // 1 to 8 lines per step (only used in 'lines' mode)
    pinHash: '',             // SHA-256 hash when privacy PIN lock is enabled
    pinLength: 4
  };

  function normalizeTheme(val) {
    return val === 'dark' ? 'dark' : 'light';
  }

  async function hashPin(pin) {
    const raw = `soulscripture-pin::${String(pin)}`;
    if (window.crypto && window.crypto.subtle) {
      const buf = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
      return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
    }
    // Simple deterministic fallback if subtle crypto is unavailable
    let h = 2166136261;
    for (let i = 0; i < raw.length; i++) {
      h ^= raw.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return `fnv-${(h >>> 0).toString(16)}`;
  }

  function getSettings() {
    try {
      const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
      const merged = { ...DEFAULT_SETTINGS, ...saved };
      merged.appTheme = normalizeTheme(merged.appTheme);
      merged.readerTheme = normalizeTheme(merged.readerTheme);
      return merged;
    } catch (_) {
      return { ...DEFAULT_SETTINGS };
    }
  }

  function saveSettings(partial) {
    const next = { ...getSettings(), ...partial };
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
    return next;
  }

  function hasKey() {
    return Boolean((getSettings().apiKey || '').trim());
  }

  function langLabel(code) {
    if (code === 'nepali') return 'simple, natural Nepali (नेपाली देवनागरी)';
    if (code === 'hindi') return 'simple, clear Hindi (हिन्दी देवनागरी)';
    return 'clear, plain English';
  }

  async function fetchAvailableModels(apiKey) {
    const key = (apiKey || getSettings().apiKey || '').trim();
    if (!key) throw new Error('Please paste your Gemini API key first.');
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err?.error?.message || `HTTP ${res.status} while checking API key.`);
    }
    const data = await res.json();
    const models = (data.models || [])
      .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
      .map((m) => m.name.replace(/^models\//, ''))
      .filter((id) => /gemini/i.test(id) && !/embedding|tts|imagen|veo/i.test(id));
    // Prefer flash / flash-lite / hydrogen free-tier friendly models near top
    models.sort((a, b) => {
      const score = (id) =>
        (/flash-lite/i.test(id) ? 3 : /flash|hydrogen/i.test(id) ? 4 : 1);
      return score(b) - score(a) || b.localeCompare(a);
    });
    return models;
  }

  async function callGemini(parts, systemInstruction) {
    const { apiKey, model } = getSettings();
    const key = (apiKey || '').trim();
    if (!key) throw new Error('NO_API_KEY');
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`;
    const body = {
      contents: [{ role: 'user', parts }],
      generationConfig: { temperature: 0.3 }
    };
    if (systemInstruction) {
      body.systemInstruction = { parts: [{ text: systemInstruction }] };
    }
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      const msg = err?.error?.message || `Gemini API returned HTTP ${res.status}`;
      if (res.status === 429) {
        throw new Error('Free-tier rate limit reached (429). Wait ~30 seconds and try again.');
      }
      throw new Error(msg);
    }
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
    if (!text) throw new Error('Model returned an empty response.');
    return text.trim();
  }

  // Local extractive fallback when no API key is configured
  function offlineSummary(text) {
    const sentences = (text || '')
      .split(/(?<=[।.!?॥])\s+|\n+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 24);
    if (!sentences.length) return `- ${(text || '').slice(0, 260)}`;
    const top = sentences.slice(0, 5);
    return `*(Offline preview — add your free Gemini API key in Settings for full AI bullet summaries)*\n\n` +
      top.map((s) => `- ${s}`).join('\n');
  }

  async function summarizeChapter(book, chapter, outputLangOverride) {
    const lang = outputLangOverride || getSettings().outputLang;
    if (!hasKey()) return offlineSummary(chapter.content);

    const prompt = `Summarize the following chapter from "${book.title}" (${chapter.title}) in ${langLabel(lang)}.

Requirements:
- Return 5 to 7 concise, easy-to-scan **bullet points** (start each line with "- ").
- Start each bullet with a **short bold label** followed by a colon, then 1 clear sentence.
- Keep Sanskrit/Nepali key terms in parentheses only when genuinely helpful.
- End with a separate line: **Core Takeaway:** followed by 1 simple sentence.
- Base your summary strictly on the provided text.

CHAPTER TEXT:
${chapter.content.slice(0, 38000)}`;

    return callGemini([{ text: prompt }],
      'You are Soul Scripture, a calm, accurate scholar of Nepali, Sanskrit, and world scriptures. Always summarize in crisp bullet points faithful to the source text.');
  }

  async function translateToModernEnglish(book, chapter) {
    if (!hasKey()) {
      throw new Error('Add your free Gemini API key in Settings → AI Settings to convert Nepali/Sanskrit text into modern English.');
    }

    const prompt = `Translate the following ${book.language === 'sanskrit' ? 'Sanskrit' : 'Nepali'} chapter from "${book.title}" (${chapter.title}) into clear, natural, modern English that is easy for today's readers to enjoy and understand.

Guidelines:
- Preserve paragraph breaks and verse flow so it reads smoothly.
- Use everyday modern English (avoid stiff archaic words like "thee/thou" unless quoting a famous mantra).
- Keep important original terms in parentheses where meaning is richer (e.g., *dharma*, *karma*, *shanti*).
- Do not add commentary or skip content.

SOURCE TEXT:
${chapter.content.slice(0, 36000)}`;

    return callGemini([{ text: prompt }],
      'You are an accurate, sensitive translator rendering Nepali and Sanskrit scriptures and books into natural, easy-to-read modern English.');
  }

  function isOfflinePlaceholder(text) {
    return /^\*\(Offline preview/i.test(String(text || '').trim()) ||
      /^Add your free Gemini API key/i.test(String(text || '').trim());
  }

  async function explainSimply(book, chapter, outputLangOverride) {
    const lang = outputLangOverride || getSettings().outputLang;
    if (!hasKey()) {
      throw new Error(`Add your free Gemini API key in Settings → AI Settings to get simple explanations in ${langLabel(lang)}.`);
    }

    const prompt = `Explain the following scripture/book chapter from "${book.title}" (${chapter.title}) in ${langLabel(lang)} as if helping an everyday reader understand it deeply without needing scholarly training.

Include:
1. Simple meaning of the key verses/passages
2. Practical reflection for daily life today

TEXT:
${chapter.content.slice(0, 30000)}`;

    return callGemini([{ text: prompt }],
      'You are a respectful, clear teacher translating and explaining Sanskrit, Nepali, and spiritual texts faithfully.');
  }

  async function summarizeBook(book, onProgress) {
    if (!hasKey()) return offlineSummary(book.chapters.map((c) => c.content).join('\n\n'));
    const lang = getSettings().outputLang;
    const chSummaries = [];
    for (let i = 0; i < book.chapters.length; i++) {
      const ch = book.chapters[i];
      if (onProgress) onProgress(i + 1, book.chapters.length, ch.title);
      if (ch.summary && ch.summary.length > 40 && !isOfflinePlaceholder(ch.summary)) {
        chSummaries.push(`### ${ch.title}\n${ch.summary}`);
      } else {
        const s = await summarizeChapter(book, ch, lang);
        chSummaries.push(`### ${ch.title}\n${s}`);
      }
      // Small safety delay if summarizing many chapters on free tier
      if (book.chapters.length > 4 && i < book.chapters.length - 1) {
        await new Promise((r) => setTimeout(r, 900));
      }
    }

    const finalPrompt = `Create an overarching book summary for "${book.title}" in ${langLabel(lang)}, synthesized from these chapter summaries.

Structure:
- **Core Message** (2–3 sentences)
- **Key Themes** (4–6 bullets)
- **Suggested Reading Path** (1 short paragraph)

CHAPTER SUMMARIES:
${chSummaries.join('\n\n').slice(0, 42000)}`;

    return callGemini([{ text: finalPrompt }],
      'You are Soul Scripture, an accurate book summarizer.');
  }

  // Optional AI Smart Split for messy books (reads headings/TOC slice and returns JSON split titles)
  async function suggestChapterSplits(text) {
    if (!hasKey()) throw new Error('Add your free Gemini API key in Settings to use AI Smart Split.');
    const lines = (text || '').split('\n').map((l, idx) => `${idx}: ${l.trim()}`).filter((l) => l.length > 5 && l.length < 110);
    const sample = lines.slice(0, 350).join('\n');
    const prompt = `Below are numbered candidate lines from a book (may be Nepali, Sanskrit, or English). Identify ONLY the lines that start a real chapter, mandala, sarga, kanda, section, or part.
Return ONLY a valid JSON array of objects: [{"line": number, "title": "clean title"}]. Do not include markdown fences or commentary.

LINES:
${sample}`;

    const raw = await callGemini([{ text: prompt }]);
    const cleaned = raw.replace(/```json|```/gi, '').trim();
    const match = cleaned.match(/\[[\s\S]*\]/);
    if (!match) throw new Error('AI did not return valid chapter markers.');
    const list = JSON.parse(match[0]);
    if (!Array.isArray(list) || !list.length) throw new Error('No clear chapter headings detected by AI.');
    return list;
  }

  // OCR a single scanned PDF page image via Gemini Vision
  async function ocrImagePage(base64Jpeg, languageHint) {
    if (!hasKey()) throw new Error('Add your free Gemini API key in Settings to run Vision OCR on scanned PDFs.');
    const prompt = `Transcribe all text from this scanned book page accurately. The language is likely ${languageHint || 'Nepali/Sanskrit/Devanagari or English'}. Preserve paragraph breaks and chapter headings. Output ONLY the transcribed text, no explanations.`;
    return callGemini([
      { inlineData: { mimeType: 'image/jpeg', data: base64Jpeg } },
      { text: prompt }
    ]);
  }

  // Lightweight local search & retrieval across book chapters (supports Devanagari + English)
  function tokenize(text) {
    return (text || '')
      .toLowerCase()
      .split(/[\s,.;:!?()\[\]{}"'""''।॥\-—/\\]+/)
      .filter((t) => t.length >= 2);
  }

  function retrieveRelevantChapters(book, query, topK = 4) {
    const qTokens = tokenize(query);
    const scored = book.chapters.map((ch) => {
      const hay = `${ch.title} ${ch.summary || ''} ${ch.content}`.toLowerCase();
      let score = 0;
      for (const tok of qTokens) {
        if (hay.includes(tok)) {
          score += 1;
          if (ch.title.toLowerCase().includes(tok)) score += 3;
        }
      }
      // Also check direct substring match for short Sanskrit/Nepali phrases
      if (query.trim().length > 3 && hay.includes(query.trim().toLowerCase())) score += 5;
      return { chapter: ch, score };
    });

    const matches = scored.filter((s) => s.score > 0).sort((a, b) => b.score - a.score);
    if (matches.length) return matches.slice(0, topK).map((m) => m.chapter);
    // Fallback: include first chapters if query is general (e.g. "what is this book about?")
    return book.chapters.slice(0, Math.min(topK, book.chapters.length));
  }

  // Convert Devanagari digits (०-९) to ASCII digits (0-9)
  function normalizeDigits(str) {
    return (str || '').replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x0966));
  }

  // Detect if the user's question points specifically to ONE chapter (English, Nepali, or Sanskrit).
  // Returns the 0-based chapter index or null if the question is book-wide.
  function detectTargetChapter(book, question) {
    if (!book || !book.chapters || !book.chapters.length) return null;
    const raw = normalizeDigits(question || '');
    const low = raw.toLowerCase();
    const count = book.chapters.length;

    // 1. Explicit number references: "chapter 2", "ch. 3", "अध्याय 2", "परिच्छेद 4", "मण्डल 1", "2nd chapter"
    const numPatterns = [
      /(?:chapter|chap\.?|ch\.?|part|section|canto|mandala|sarga|kanda|adhyaya|sukta)\s*#?\s*(\d{1,3})\b/i,
      /(\d{1,3})(?:st|nd|rd|th)\s*(?:chapter|chap\.?|part|section|mandala|sarga|kanda|adhyaya)\b/i,
      /(?:अध्याय|परिच्छेद|मण्डल|सर्ग|काण्ड|खण्ड|भाग|पाठ|सूक्त|अङ्क|प्रकरण)\s*[-:.]?\s*(\d{1,3})/,
      /(\d{1,3})\s*(?:औं|अौँ|वाँ|वों)?\s*(?:अध्याय|परिच्छेद|मण्डल|सर्ग|काण्ड|खण्ड|भाग|पाठ)/
    ];
    for (const re of numPatterns) {
      const m = raw.match(re);
      if (m) {
        const n = parseInt(m[1], 10);
        if (n >= 1 && n <= count) return n - 1;
      }
    }

    // 2. Ordinal words (English, Nepali, Sanskrit)
    const ordinals = [
      { idx: 0, re: /\b(first|1st)\s+(chapter|part|section|mandala)\b|पहिलो\s*(अध्याय|परिच्छेद|मण्डल|भाग)|प्रथम\s*(अध्याय|मण्डल|सर्ग|काण्ड)/i },
      { idx: 1, re: /\b(second|2nd)\s+(chapter|part|section|mandala)\b|दोस्रो\s*(अध्याय|परिच्छेद|मण्डल|भाग)|द्वितीय\s*(अध्याय|मण्डल|सर्ग|काण्ड)/i },
      { idx: 2, re: /\b(third|3rd)\s+(chapter|part|section|mandala)\b|तेस्रो\s*(अध्याय|परिच्छेद|मण्डल|भाग)|तृतीय\s*(अध्याय|मण्डल|सर्ग|काण्ड)/i },
      { idx: 3, re: /\b(fourth|4th)\s+(chapter|part|section|mandala)\b|चौथो\s*(अध्याय|परिच्छेद|मण्डल|भाग)|चतुर्थ\s*(अध्याय|मण्डल|सर्ग|काण्ड)/i },
      { idx: 4, re: /\b(fifth|5th)\s+(chapter|part|section|mandala)\b|पाँचौं\s*(अध्याय|परिच्छेद|मण्डल|भाग)|पञ्चम\s*(अध्याय|मण्डल|सर्ग|काण्ड)/i },
      { idx: 5, re: /\b(sixth|6th)\s+(chapter|part|section|mandala)\b|छैटौं\s*(अध्याय|परिच्छेद|मण्डल|भाग)|षष्ठ\s*(अध्याय|मण्डल|सर्ग|काण्ड)/i },
      { idx: 6, re: /\b(seventh|7th)\s+(chapter|part|section|mandala)\b|सातौं\s*(अध्याय|परिच्छेद|मण्डल|भाग)|सप्तम\s*(अध्याय|मण्डल|सर्ग|काण्ड)/i },
      { idx: count - 1, re: /\b(last|final)\s+(chapter|part|section)\b|अन्तिम\s*(अध्याय|परिच्छेद|मण्डल|भाग)/i }
    ];
    for (const o of ordinals) {
      if (o.idx >= 0 && o.idx < count && o.re.test(raw)) return o.idx;
    }

    // 3. Direct chapter subtitle match (e.g. "Agni Mandala", "पृथ्वी सूक्त", "नासदीय सूक्त")
    for (let i = 0; i < count; i++) {
      const ch = book.chapters[i];
      const parts = (ch.title || '').split(/[—\-–()]/).map((p) => p.trim()).filter((p) => p.length >= 5);
      for (const p of parts) {
        if (!/^(chapter|अध्याय|मण्डल|सर्ग|काण्ड)\s*[०-९0-9]+$/i.test(p) && low.includes(normalizeDigits(p).toLowerCase())) {
          return i;
        }
      }
    }
    return null;
  }

  // Smart Scene / Cross-Language Chapter Finder (1 compact AI call)
  // Handles natural-language descriptions ("supernakha talking to raavan"), typos,
  // and cross-language queries (English / Romanized Nepali ↔ Devanagari Nepali/Sanskrit).
  async function smartFindChapters(book, query, maxResults = 5) {
    if (!hasKey()) {
      throw new Error('Add your free Gemini API key in Settings → AI Settings to use ✨ Smart Find (scene & cross-language search).');
    }
    if (!book || !book.chapters || !book.chapters.length) return [];

    // Keep index compact to minimize token usage even for 100+ chapter books
    const perChLimit = book.chapters.length > 40 ? 180 : book.chapters.length > 15 ? 280 : 420;
    const indexLines = book.chapters.map((ch) => {
      const basis = (ch.summary || ch.content || '').replace(/\s+/g, ' ').trim().slice(0, perChLimit);
      return `[${ch.index}] ${ch.title} — ${basis}`;
    }).join('\n');

    const prompt = `A reader is looking for a specific scene, character conversation, teaching, or topic in the book "${book.title}".
The reader's query may contain spelling variations (e.g., "supernakha" = "Shurpanakha" = "शूर्पणखा", "raavan" = "Ravana" = "रावण") or be written in English/Romanized Nepali while the book is in Nepali or Sanskrit (or vice versa).

Return ONLY a valid JSON array (no markdown fences, no commentary) of up to ${maxResults} best matching chapter(s), ordered most relevant first:
[{"chapterIndex": number, "confidence": "high"|"medium", "reason": "1 short clear sentence explaining why this chapter matches"}]
If nothing genuinely matches, return [].

READER QUERY: "${query}"

CHAPTER INDEX:
${indexLines.slice(0, 42000)}`;

    const raw = await callGemini([{ text: prompt }],
      'You are Soul Scripture, an accurate multilingual scene & topic finder for Nepali, Sanskrit, and English books.');
    const cleaned = raw.replace(/```json|```/gi, '').trim();
    const match = cleaned.match(/\[[\s\S]*\]/);
    if (!match) return [];
    const parsed = JSON.parse(match[0]);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((r) => typeof r.chapterIndex === 'number' && r.chapterIndex >= 0 && r.chapterIndex < book.chapters.length)
      .slice(0, maxResults)
      .map((r) => ({
        chapterIndex: r.chapterIndex,
        chapter: book.chapters[r.chapterIndex],
        confidence: r.confidence === 'high' ? 'high' : 'medium',
        reason: String(r.reason || '').trim()
      }));
  }

  async function askBook(book, question, history = [], forcedChapterIndex = null) {
    const manualLock = forcedChapterIndex !== null && forcedChapterIndex !== undefined && forcedChapterIndex >= 0 && forcedChapterIndex < book.chapters.length;
    const detectedIdx = manualLock ? null : detectTargetChapter(book, question);
    const focusedIndex = manualLock ? forcedChapterIndex : detectedIdx;
    const focusSource = manualLock ? 'manual' : (detectedIdx !== null ? 'auto' : null);

    let relevant;
    if (focusedIndex !== null) {
      // Strictly isolate to the single target chapter!
      relevant = [book.chapters[focusedIndex]];
    } else {
      relevant = retrieveRelevantChapters(book, question, 4);
      // If using Gemini on a multi-chapter book and exact keyword overlap found nothing
      // (e.g., English query against Nepali/Sanskrit text or misspelled name), use Smart Find!
      if (hasKey() && book.chapters.length > 4) {
        const qTokens = tokenize(question);
        const hasDirectHit = book.chapters.some((ch) => {
          const hay = `${ch.title} ${ch.summary || ''} ${ch.content}`.toLowerCase();
          return qTokens.some((tok) => hay.includes(tok));
        });
        if (!hasDirectHit) {
          try {
            const smart = await smartFindChapters(book, question, 3);
            if (smart.length) relevant = smart.map((s) => s.chapter);
          } catch (_) { /* fall back gracefully to local retrieval */ }
        }
      }
    }
    const citations = relevant.map((c) => ({ index: c.index, title: c.title }));

    if (!hasKey()) {
      if (focusedIndex !== null) {
        const ch = relevant[0];
        const qTokens = tokenize(question);
        const paras = (ch.content || '').split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
        const matched = paras.filter((p) => qTokens.some((tok) => p.toLowerCase().includes(tok)));
        const body = (matched.length ? matched.slice(0, 3) : paras.slice(0, 3)).join('\n\n').slice(0, 700);
        return {
          answer: `Focused strictly on **${ch.title}**:\n\n${body}${body.length >= 700 ? '...' : ''}\n\n*(Add your free Gemini API key in **Settings** for full conversational AI answers focused on this chapter.)*`,
          citations,
          focusedChapterIndex: focusedIndex,
          focusSource
        };
      }
      const excerpts = relevant.slice(0, 2).map((ch) => {
        const snippet = ch.content.slice(0, 260).replace(/\n+/g, ' ');
        return `**${ch.title}:**\n"${snippet}..."`;
      }).join('\n\n');
      return {
        answer: `Offline search found these matching sections in **${book.title}**:\n\n${excerpts}\n\n*(Add your free Gemini API key in **Settings** for full conversational AI answers in Nepali, English, or Hindi.)*`,
        citations,
        focusedChapterIndex: null,
        focusSource: null
      };
    }

    const lang = getSettings().outputLang;
    const strictNotice = focusedIndex !== null
      ? `STRICT CHAPTER SCOPE: The reader is asking ONLY about "${relevant[0].title}" (Chapter ${relevant[0].index + 1}). Base your entire answer STRICTLY on this single chapter. Do NOT pull facts or quotes from other chapters. If the question cannot be answered from this chapter alone, say so clearly.`
      : `Answer strictly using the excerpts provided below. Cite the exact chapter title(s) when referencing ideas or verses. If the answer isn't in these excerpts, say so honestly.`;

    const context = relevant.map((ch) =>
      `[CHAPTER ${ch.index + 1}: ${ch.title}]\n${ch.content.slice(0, focusedIndex !== null ? 38000 : 12000)}`
    ).join('\n\n---\n\n');

    const recentChat = focusedIndex !== null
      ? '' // Avoid bleeding answers from other chapters in previous turns
      : history.slice(-4).map((m) => `${m.role === 'user' ? 'Reader' : 'Assistant'}: ${m.text}`).join('\n');

    const prompt = `You are answering a reader's question about the book "${book.title}".
Respond in ${langLabel(lang)} (unless the user clearly asks in another language — match their language).
${strictNotice}

${recentChat ? `RECENT CONVERSATION:\n${recentChat}\n\n` : ''}EXCERPTS FROM BOOK:
${context}

READER'S QUESTION:
${question}`;

    const answer = await callGemini([{ text: prompt }],
      'You are Soul Scripture, a thoughtful, grounded scripture & book reading companion. Never hallucinate quotes or mix chapters when a specific chapter is requested.');
    return { answer, citations, focusedChapterIndex: focusedIndex, focusSource };
  }

  return {
    getSettings,
    saveSettings,
    hashPin,
    hasKey,
    isOfflinePlaceholder,
    langLabel,
    fetchAvailableModels,
    summarizeChapter,
    translateToModernEnglish,
    explainSimply,
    summarizeBook,
    suggestChapterSplits,
    ocrImagePage,
    retrieveRelevantChapters,
    detectTargetChapter,
    smartFindChapters,
    askBook
  };
})();
