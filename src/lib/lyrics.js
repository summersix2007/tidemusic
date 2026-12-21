const TIME_RE = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;

function toSeconds(match) {
  const m = Number(match[1]) || 0;
  const s = Number(match[2]) || 0;
  const fracRaw = match[3] || '';
  let frac = 0;
  if (fracRaw.length === 1) frac = Number(fracRaw) / 10;
  else if (fracRaw.length === 2) frac = Number(fracRaw) / 100;
  else if (fracRaw.length === 3) frac = Number(fracRaw) / 1000;
  return m * 60 + s + frac;
}

function readTimedLines(text) {
  const out = [];
  if (!text) return out;
  for (const rawLine of String(text).split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const times = [];
    TIME_RE.lastIndex = 0;
    let m;
    while ((m = TIME_RE.exec(line)) !== null) times.push(toSeconds(m));
    if (!times.length) continue;
    const clean = line.replace(TIME_RE, '').replace(/\s+/g, ' ').trim();
    if (!clean) continue;
    for (const time of times) out.push({ time, text: clean });
  }
  out.sort((a, b) => a.time - b.time);
  return out;
}

/**
 * Parse an LRC lyric + optional translated LRC into lines with aligned translations.
 * If the text has no timestamps at all, it falls back to plain lines (time = -1).
 */
export function parseLyrics(lrc, translated = '') {
  const raw = String(lrc || '').trim();
  if (!raw) return { lines: [], timed: false, hasTranslation: false };
  let base = readTimedLines(raw);
  const timed = base.length > 0;
  if (!timed) {
    // Plain text fallback (e.g. some legacy responses)
    const lines = raw.split(/\r?\n/).map(t => t.trim()).filter(Boolean);
    if (!lines.length) return { lines: [], timed: false, hasTranslation: false };
    base = lines.map((text, i) => ({ time: -1, text }));
  }
  const trans = readTimedLines(translated || '');
  const hasTranslation = trans.length > 0;
  if (timed && hasTranslation) {
    const map = new Map();
    for (const t of trans) map.set(Math.round(t.time * 100), t.text);
    base = base.map(l => ({ ...l, translation: map.get(Math.round(l.time * 100)) || '' }));
  }
  return { lines: base, timed, hasTranslation };
}

/** Return the index of the line active at the given second, or -1 before first line. */
export function activeLyricIndex(lines, seconds) {
  if (!Array.isArray(lines) || !lines.length) return -1;
  if (!lines[0] || lines[0].time < 0) return -1;
  const t = Math.max(0, Number(seconds) || 0) + 0.15;
  let lo = 0, hi = lines.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].time <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return ans;
}
