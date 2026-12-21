export type AutoSplitMode = "stanza" | "1" | "2" | "3" | "4";

const SLIDE_TAG_RE = /<slide>/i;
const BR_TAG_RE = /<br\s*\/?>/gi;
const STANZA_HEADER_LINE_RE =
  /^\[?\s*(?:verse|chorus|pre-?chorus|bridge|tag|outro|intro|stanza|pallavi|anupallavi|charanam|ending|interlude)\s*(?:\d+|[ivx]+)?\s*\]?\s*:?$/i;
const STANZA_INLINE_HEADER_RE =
  /^\[?\s*(verse|chorus|pre-?chorus|bridge|tag|outro|intro|stanza|pallavi|anupallavi|charanam|ending|interlude)(?:\s+(\d+|[ivx]+))?\s*\]?\s*[:\-–—]\s+\S/i;
const NUMBERED_LINE_START_RE = /^(\d+)[.)]\s+\S/;
const STANZA_PREFIX_RE = /^(?:\d+[.)]\s*|-?[0-9]*\.?[0-9]+\s*)/;

export interface ExtractedSongMetadata {
  title: string;
  title2: string;
  songNumber: string;
  key: string;
  author: string;
  primaryFont: string | null;
  secondaryFont: string | null;
  cleanedLyrics: string;
  cleanedSecondary: string;
  titleSource: "header" | "first_line" | "none";
  title2Source: "header" | "first_line" | "none";
}

function normalizeLines(raw: string): string {
  return raw.replace(/\r\n?/g, "\n").replace(BR_TAG_RE, "\n");
}

function formatStanzaLabel(rawLabel: string): string {
  const cleaned = rawLabel
    .trim()
    .replace(/^\[+/, "")
    .replace(/\]+$/, "")
    .replace(/[:\-–—]+$/, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "";
  return cleaned
    .split(" ")
    .map((word) => {
      if (/^[ivx]+$/i.test(word) && !/^(?:i|in)$/i.test(word)) {
        return word.toUpperCase();
      }
      if (word.includes("-")) {
        return word
          .split("-")
          .map((p) => (p ? p[0].toUpperCase() + p.slice(1).toLowerCase() : ""))
          .join("-");
      }
      return word[0].toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(" ");
}

/** Extracts a displayable stanza badge label (e.g. `Verse 1`, `Chorus`) from a raw slide block. */
export function extractStanzaLabelFromSlide(raw: string): string | null {
  const normalized = normalizeLines(raw).trim();
  if (!normalized || normalized.toLowerCase() === "null") return null;
  const firstLine = normalized
    .split("\n")
    .map((l) => l.trim())
    .find((l) => l.length > 0);
  if (!firstLine) return null;

  if (STANZA_HEADER_LINE_RE.test(firstLine)) {
    const label = formatStanzaLabel(firstLine);
    return label || null;
  }
  const inlineMatch = firstLine.match(STANZA_INLINE_HEADER_RE);
  if (inlineMatch) {
    const label = formatStanzaLabel(
      `${inlineMatch[1]}${inlineMatch[2] ? ` ${inlineMatch[2]}` : ""}`
    );
    return label || null;
  }
  const numMatch = firstLine.match(NUMBERED_LINE_START_RE);
  if (numMatch) {
    return `Verse ${numMatch[1]}`;
  }
  return null;
}

/** Detects primary Unicode script font for worship lyrics. */
export function detectScriptFont(text: string): string | null {
  const sample = text.trim();
  if (!sample) return null;
  if (/[\u0B80-\u0BFF]/.test(sample)) return "Baloo Thambi";
  if (/[\u0D00-\u0D7F]/.test(sample)) return "Baloo Chettan 2";
  if (/[\u0900-\u097F]/.test(sample)) return "Noto Sans Devanagari";
  if (/[\u0C00-\u0C7F]/.test(sample)) return "Noto Sans Telugu";
  if (/[\u0C80-\u0CFF]/.test(sample)) return "Noto Sans Kannada";
  if (/[\u0600-\u06FF]/.test(sample)) return "Noto Sans Arabic";
  return "Cabin";
}

function cleanPromotedTitle(raw: string): string {
  let t = raw
    .trim()
    .replace(
      /^\[?\s*(?:verse|chorus|pre-?chorus|bridge|tag|outro|intro|stanza|pallavi|anupallavi|charanam|ending|interlude)(?:\s+(?:\d+|[ivx]+))?\s*\]?\s*[:\-–—]\s*/i,
      ""
    )
    .replace(/^#\s*\d+[a-z]?\s*(?:[-–—:.]\s*)?/i, "")
    .replace(/^(?:\d+[.)]\s*)+/, "")
    .replace(/^[-–—•*]+\s*/, "")
    .replace(/[,;:\s]+$/, "")
    .trim();
  if (t.length > 84) {
    const slice = t.slice(0, 80);
    const lastSpace = slice.lastIndexOf(" ");
    t = (lastSpace > 40 ? slice.slice(0, lastSpace) : slice).replace(/[,;:\s]+$/, "").trim();
  }
  return t;
}

interface ParsedMetaLines {
  title: string;
  title2: string;
  songNumber: string;
  key: string;
  author: string;
  cleaned: string;
  hasExplicitTitle: boolean;
}

const META_TITLE_RE = /^(?:song\s*)?(?:title|name)\s*[:\-–—]\s*(.+)$/i;
const META_TITLE2_RE = /^(?:title\s*2|subtitle|secondary\s*title|transliteration)\s*[:\-–—]\s*(.+)$/i;
const META_SONG_NUM_RE =
  /^(?:song\s*(?:#|no\.?|number)|hymn\s*(?:#|no\.?|number)|number)\s*[:\-–—]?\s*#?\s*([a-z0-9-]+)\s*$/i;
const META_KEY_RE = /^(?:song\s*)?(?:key|scale)\s*[:\-–—]\s*([a-g][#b]?(?:\s*(?:maj|min|m|major|minor))?(?:\s*\/\s*[a-g][#b]?)?|[a-g][#b]?m?)\s*$/i;
const META_KEY_FREE_RE = /^(?:song\s*)?(?:key|scale)\s*[:\-–—]\s*(.+)$/i;
const META_AUTHOR_RE =
  /^(?:author|lyrics(?:\s*by)?|writer|words(?:\s*by)?|composer|copy(?:right)?)\s*[:\-–—]\s*(.+)$/i;
const BANNER_SONG_NUM_RE =
  /^(?:song|hymn|track|geetham|paadal)\s*(?:#|no\.?)?\s*(\d+[a-z]?)(?:\s*[-–—:|.]\s*(.*))?$/i;
const HASH_SONG_NUM_RE = /^#\s*(\d+[a-z]?)(?:\s*[-–—:.]\s*(.+)|\s+(.+))?$/;

function splitInlineSongNumAndTitle(val: string): { songNumber: string; title: string } {
  const banner = val.trim().match(BANNER_SONG_NUM_RE);
  if (banner) {
    return {
      songNumber: banner[1].trim(),
      title: (banner[2] ?? "").trim(),
    };
  }
  const hash = val.trim().match(HASH_SONG_NUM_RE);
  if (hash) {
    return {
      songNumber: hash[1].trim(),
      title: (hash[2] ?? hash[3] ?? "").trim(),
    };
  }
  return { songNumber: "", title: val.trim() };
}

function stripAndExtractMetadataBlock(raw: string): ParsedMetaLines {
  const normalized = normalizeLines(raw);
  const lines = normalized.split("\n");
  let title = "";
  let title2 = "";
  let songNumber = "";
  let key = "";
  let author = "";
  let hasExplicitTitle = false;

  const kept: string[] = [];
  let inHeaderZone = true;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      if (!inHeaderZone && kept.length > 0) {
        kept.push(line);
      }
      continue;
    }

    if (inHeaderZone) {
      let m: RegExpMatchArray | null;
      if ((m = trimmed.match(META_TITLE_RE))) {
        const parsed = splitInlineSongNumAndTitle(m[1]);
        if (parsed.songNumber && !songNumber) songNumber = parsed.songNumber;
        title = parsed.title || m[1].trim();
        hasExplicitTitle = Boolean(title);
        continue;
      }
      if ((m = trimmed.match(META_TITLE2_RE))) {
        title2 = m[1].trim();
        continue;
      }
      if ((m = trimmed.match(META_SONG_NUM_RE))) {
        songNumber = m[1].trim();
        continue;
      }
      if ((m = trimmed.match(META_KEY_RE) || trimmed.match(META_KEY_FREE_RE))) {
        key = m[1].trim();
        continue;
      }
      if ((m = trimmed.match(META_AUTHOR_RE))) {
        author = m[1].trim();
        continue;
      }

      // Check leading song banner like "Song 45 - Amazing Grace" or "#42 Amazing Grace"
      if ((m = trimmed.match(BANNER_SONG_NUM_RE))) {
        songNumber = m[1].trim();
        const rest = (m[2] ?? "").trim();
        const hasMoreContent = lines.slice(i + 1).some((l) => l.trim().length > 0);
        if (rest && !title) {
          title = cleanPromotedTitle(rest);
          hasExplicitTitle = true;
        }
        if (hasMoreContent) {
          inHeaderZone = false;
          continue;
        }
      }

      if ((m = trimmed.match(HASH_SONG_NUM_RE))) {
        songNumber = m[1].trim();
        const restAfterSep = (m[2] ?? "").trim();
        const restAfterSpace = (m[3] ?? "").trim();
        const rest = restAfterSep || restAfterSpace;
        const nextNonEmpty = lines.slice(i + 1).find((l) => l.trim().length > 0)?.trim() ?? "";
        const nextLineIsBlank = i + 1 < lines.length && lines[i + 1].trim() === "";
        const nextIsHeader = STANZA_HEADER_LINE_RE.test(nextNonEmpty);

        if (!rest) {
          // Bare "#12" on its own line
          continue;
        }
        if (nextLineIsBlank || nextIsHeader || Boolean(restAfterSep)) {
          // Banner line like "#12 - Amazing Grace\n\n[Verse 1]" or "#12 Amazing Grace\n\n..."
          if (!title) {
            title = cleanPromotedTitle(rest);
            hasExplicitTitle = Boolean(title);
          }
          if (lines.slice(i + 1).some((l) => l.trim().length > 0)) {
            inHeaderZone = false;
            continue;
          }
        }
        // "#12 Amazing grace how sweet the sound\nThat saved a wretch like me" -> strip "#12 " prefix from line
        inHeaderZone = false;
        kept.push(rest);
        continue;
      }

      inHeaderZone = false;
    }

    // Also strip trailing explicit metadata lines (Key:/Author:/Copy:) at the end of lyrics
    const remainingNonEmpty = lines.slice(i + 1).some((l) => l.trim().length > 0);
    if (!remainingNonEmpty || lines.slice(i + 1).every((l) => !l.trim() || META_KEY_FREE_RE.test(l.trim()) || META_AUTHOR_RE.test(l.trim()))) {
      let m: RegExpMatchArray | null;
      if ((m = trimmed.match(META_AUTHOR_RE))) {
        if (!author) author = m[1].trim();
        continue;
      }
      if ((m = trimmed.match(META_KEY_RE))) {
        if (!key) key = m[1].trim();
        continue;
      }
    }

    kept.push(line);
  }

  while (kept.length > 0 && !kept[0].trim()) kept.shift();
  while (kept.length > 0 && !kept[kept.length - 1].trim()) kept.pop();

  let cleaned = kept.join("\n");
  if (!title) {
    const firstSung = kept.find((l) => {
      const tr = l.trim();
      if (!tr) return false;
      if (STANZA_HEADER_LINE_RE.test(tr)) return false;
      if (/^\d+[.)]?$/.test(tr)) return false;
      return true;
    });
    if (firstSung) {
      title = cleanPromotedTitle(firstSung);
    }
  }

  // Handle degenerate single-line banner without remaining lyrics
  if (!cleaned && title) {
    cleaned = title;
  }

  return {
    title,
    title2,
    songNumber,
    key,
    author,
    cleaned,
    hasExplicitTitle,
  };
}

/**
 * Extracts explicit metadata headers (`Title:`, `Key:`, `Author:`, `Song #:`),
 * leading song numbers (`#42`, `Song 45 - ...`), first-sung-line title fallback,
 * secondary title (`title2`), and Unicode script font recommendations from pasted lyrics.
 */
export function extractSongMetadataFromLyrics(
  rawPrimary: string,
  rawSecondary = ""
): ExtractedSongMetadata {
  const primary = stripAndExtractMetadataBlock(rawPrimary);
  const secondary = rawSecondary.trim()
    ? stripAndExtractMetadataBlock(rawSecondary)
    : {
        title: "",
        title2: "",
        songNumber: "",
        key: "",
        author: "",
        cleaned: "",
        hasExplicitTitle: false,
      };

  const title = primary.title;
  const title2 = primary.title2 || secondary.title2 || secondary.title;
  const songNumber = primary.songNumber || secondary.songNumber;
  const key = primary.key || secondary.key;
  const author = primary.author || secondary.author;
  const primaryFont = detectScriptFont(primary.cleaned || title);
  const secondaryFont = detectScriptFont(secondary.cleaned || title2);
  const titleSource: ExtractedSongMetadata["titleSource"] = !title
    ? "none"
    : primary.hasExplicitTitle
      ? "header"
      : "first_line";
  const title2Source: ExtractedSongMetadata["title2Source"] = !title2
    ? "none"
    : primary.title2 || secondary.title2 || secondary.hasExplicitTitle
      ? "header"
      : "first_line";

  return {
    title,
    title2,
    songNumber,
    key,
    author,
    primaryFont,
    secondaryFont,
    cleanedLyrics: primary.cleaned,
    cleanedSecondary: secondary.cleaned,
    titleSource,
    title2Source,
  };
}

function splitBlockByHeaders(block: string): string[] {
  const lines = block.split("\n");
  if (lines.length <= 1) return [block];
  const out: string[] = [];
  let curr: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    const hasContent = curr.some((l) => l.trim().length > 0);
    const isBoundary =
      STANZA_HEADER_LINE_RE.test(trimmed) || NUMBERED_LINE_START_RE.test(trimmed);
    if (hasContent && isBoundary) {
      out.push(curr.join("\n"));
      curr = [];
    }
    curr.push(line);
  }
  if (curr.length > 0) out.push(curr.join("\n"));
  return out;
}

/**
 * Splits raw lyrics input (supporting `<slide>`, double/triple blank lines,
 * or standalone section headings like `[Chorus]` / `Verse 1`) stanza-wise.
 */
export function splitStanzasFromInput(raw: string): string[] {
  if (SLIDE_TAG_RE.test(raw)) {
    const parts = raw.split(SLIDE_TAG_RE).map((s) => normalizeLines(s).trim());
    while (parts.length > 0 && !parts[parts.length - 1]) parts.pop();
    return parts;
  }

  const normalized = normalizeLines(raw).trim();
  if (!normalized) return [];

  const out: string[] = [];
  for (const block of normalized.split(/\n[ \t]*\n+/)) {
    if (!block.trim()) continue;
    for (const sub of splitBlockByHeaders(block)) {
      const cleaned = sub.trim();
      if (cleaned) out.push(cleaned);
    }
  }
  return out;
}

/** Converts `<BR>` / `<slide>` markup back into readable stanza-separated bulk text. */
export function decodeVvMarkupToText(raw: string): string {
  const stanzas = splitStanzasFromInput(raw);
  return stanzas.join("\n\n");
}

export function cleanStanzaDisplay(slide: string, hideStanzaHeaders: boolean): string {
  const normalized = normalizeLines(slide).trim();
  if (!normalized || normalized.toLowerCase() === "null") return "";
  if (!hideStanzaHeaders) return normalized;
  const lines = normalized.split("\n").map((l) => l.trim());
  while (lines.length > 1 && STANZA_HEADER_LINE_RE.test(lines[0])) {
    lines.shift();
  }
  return lines.join("\n").trim().replace(STANZA_PREFIX_RE, "").trim();
}

/** Splits lyrics stanza-wise and optionally chunks each stanza every N lines. */
export function autoSplitLyricsToSlides(
  raw: string,
  mode: AutoSplitMode,
  hideStanzaHeaders = false
): string[] {
  const stanzas = splitStanzasFromInput(raw);
  const perSlide = mode === "stanza" ? 0 : Number(mode);
  const out: string[] = [];
  for (const stanza of stanzas) {
    const body = cleanStanzaDisplay(stanza, hideStanzaHeaders);
    if (!body) continue;
    if (!perSlide || perSlide <= 0) {
      out.push(body);
      continue;
    }
    const lines = body
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    for (let i = 0; i < lines.length; i += perSlide) {
      out.push(lines.slice(i, i + perSlide).join("\n"));
    }
  }
  return out;
}

/** Encodes slide array cleanly for SQLite & XML (`<BR>` lines, `<slide>` breaks). */
export function encodeSlidesToVvMarkup(slides: string[]): string {
  const cleaned = slides.map((s) =>
    normalizeLines(s)
      .split("\n")
      .map((l) => l.trimEnd())
      .join("\n")
      .trim()
  );
  while (cleaned.length > 0 && !cleaned[cleaned.length - 1]) {
    cleaned.pop();
  }
  if (cleaned.length === 0) return "";
  return cleaned.map((s) => s.replace(/\n/g, "<BR>")).join("<slide>");
}

const TAMIL_CHAR_RE = /[\u0B80-\u0BFF]/;
const TAMIL_VOWEL_SIGN_OR_PULLI = new Set([
  "்",
  "ா",
  "ி",
  "ீ",
  "ு",
  "ூ",
  "ெ",
  "ே",
  "ை",
  "ொ",
  "ோ",
  "ௌ",
]);

const TAMIL_CLUSTERS: Record<string, string> = {
  ச்ச: "chch",
  ஞ்ச: "nj",
  ங்க: "ng",
  ண்ட: "nd",
  ந்த: "nth",
  ம்ப: "mb",
  ற்ற: "ttr",
  ன்ற: "ndr",
  ட்ட: "tt",
  ப்ப: "pp",
  த்த: "thth",
  க்க: "kk",
};

const TAMIL_CONSONANTS: Record<string, string> = {
  க: "k",
  ங: "ng",
  ச: "s",
  ஞ: "nj",
  ட: "d",
  ண: "n",
  த: "th",
  ந: "n",
  ப: "p",
  ம: "m",
  ய: "y",
  ர: "r",
  ல: "l",
  வ: "v",
  ழ: "zh",
  ள: "l",
  ற: "r",
  ன: "n",
  ஜ: "j",
  ஷ: "sh",
  ஸ: "s",
  ஹ: "h",
};

const TAMIL_VOWELS: Record<string, string> = {
  அ: "a",
  ஆ: "aa",
  "ா": "aa",
  இ: "i",
  "ி": "i",
  ஈ: "ee",
  "ீ": "ee",
  உ: "u",
  "ு": "u",
  ஊ: "oo",
  "ூ": "oo",
  எ: "e",
  "ெ": "e",
  ஏ: "ae",
  "ே": "ae",
  ஐ: "ai",
  "ை": "ai",
  ஒ: "o",
  "ொ": "o",
  ஓ: "oo",
  "ோ": "oo",
  ஔ: "au",
  "ௌ": "au",
  "்": "",
  ஃ: "kh",
};

export function hasTamilScript(input: string): boolean {
  return TAMIL_CHAR_RE.test(input);
}

export function tamilToTanglish(input: string): string {
  const chars = Array.from(input);
  let out = "";
  let i = 0;

  while (i < chars.length) {
    const ch = chars[i];
    const next = chars[i + 1];
    const next2 = chars[i + 2];
    const next3 = chars[i + 3];

    if (ch === "ஸ" && next === "்" && next2 === "ர" && next3 === "ீ") {
      out += "sri";
      i += 4;
      continue;
    }

    if (ch === "க" && next === "்" && next2 === "ஷ") {
      out += "ksh";
      if (!next3 || !TAMIL_VOWEL_SIGN_OR_PULLI.has(next3)) {
        out += "a";
      }
      i += 3;
      continue;
    }

    if (next === "்" && next2 && TAMIL_CLUSTERS[ch + next2]) {
      out += TAMIL_CLUSTERS[ch + next2];
      if (!next3 || !TAMIL_VOWEL_SIGN_OR_PULLI.has(next3)) {
        out += "a";
      }
      i += 3;
      continue;
    }

    const cons = TAMIL_CONSONANTS[ch];
    if (cons) {
      out += cons;
      if (!next || !TAMIL_VOWEL_SIGN_OR_PULLI.has(next)) {
        out += "a";
      }
      i += 1;
      continue;
    }

    const vowel = TAMIL_VOWELS[ch];
    if (vowel !== undefined) {
      out += vowel;
      i += 1;
      continue;
    }

    out += ch;
    i += 1;
  }

  return out;
}

export function toTanglishTitleCase(input: string): string {
  return input
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

/**
 * Ensures Tamil song titles become Tanglish in primary `title` while
 * preserving the original Tamil script in `title2`.
 */
export function resolveTanglishSongTitles(
  rawTitle: string,
  rawTitle2: string
): { title: string; title2: string } {
  const t1 = rawTitle.trim();
  const t2 = rawTitle2.trim();
  if (!t1 || !hasTamilScript(t1)) {
    return { title: t1, title2: t2 };
  }
  const tanglish =
    t2 && !hasTamilScript(t2) ? t2 : toTanglishTitleCase(tamilToTanglish(t1));
  return {
    title: tanglish,
    title2: t1,
  };
}
