/**
 * Local listening statistics. Persisted by App in localStorage under tide.stats.v1.
 * Counted from v1.0.0 onward; only this computer sees the data.
 */
export function dateKey(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);

function guessTrackId(track) {
  return track?.id || `${track?.source || ''}:${track?.title || ''}:${track?.artistText || ''}`;
}

function primaryArtist(track) {
  return (track?.artists || []).map(a => a?.name).filter(Boolean)[0]
    || String(track?.artistText || '').split(/\s*[/、,&·]\s*/).filter(Boolean)[0]
    || '未知歌手';
}

export function normalizeStats(raw) {
  const s = raw && typeof raw === 'object' ? raw : {};
  const days = {};
  if (s.days && typeof s.days === 'object') {
    for (const [k, v] of Object.entries(s.days)) {
      days[k] = { seconds: num(v?.seconds), plays: num(v?.plays) };
    }
  }
  // Keep the per-day series bounded to roughly the last year; the running
  // totalSeconds is a lifetime counter and is intentionally not reduced.
  try {
    const cutoff = new Date(); cutoff.setDate(cutoff.getDate() - 366);
    const cutoffKey = dateKey(cutoff);
    for (const k of Object.keys(days)) if (/^\d{4}-\d{2}-\d{2}$/.test(k) && k < cutoffKey) delete days[k];
  } catch {}
  const hours = Array.from({ length: 24 }, (_, i) => num(Array.isArray(s.hours) ? s.hours[i] : 0));
  const tracks = {};
  if (s.tracks && typeof s.tracks === 'object') {
    for (const [k, v] of Object.entries(s.tracks)) {
      if (!v || !v.track) continue;
      tracks[k] = { track: v.track, seconds: num(v.seconds), plays: num(v.plays), lastAt: num(v.lastAt) };
    }
  }
  const artists = {};
  if (s.artists && typeof s.artists === 'object') {
    for (const [k, v] of Object.entries(s.artists)) {
      if (!v) continue;
      artists[k] = { name: v.name || k, seconds: num(v.seconds), plays: num(v.plays) };
    }
  }
  return {
    totalSeconds: num(s.totalSeconds),
    totalPlays: num(s.totalPlays),
    days,
    hours,
    tracks,
    artists,
    updatedAt: num(s.updatedAt),
  };
}

export function recordListen(raw, track, seconds) {
  if (!track || !(seconds > 0)) return raw;
  const s = normalizeStats(raw);
  const now = Date.now();
  const dk = dateKey(new Date(now));
  const hour = new Date(now).getHours();
  const day = s.days[dk] || { seconds: 0, plays: 0 };
  const tid = guessTrackId(track);
  const oldTrack = s.tracks[tid] || { track, seconds: 0, plays: 0, lastAt: now };
  const artist = primaryArtist(track);
  const ak = artist.toLowerCase();
  const oldArtist = s.artists[ak] || { name: artist, seconds: 0, plays: 0 };

  const hours = s.hours.slice();
  hours[hour] += seconds;
  return {
    ...s,
    totalSeconds: s.totalSeconds + seconds,
    updatedAt: now,
    days: { ...s.days, [dk]: { ...day, seconds: day.seconds + seconds } },
    hours,
    tracks: {
      ...s.tracks,
      [tid]: { ...oldTrack, track: oldTrack.track || track, seconds: oldTrack.seconds + seconds, lastAt: now },
    },
    artists: { ...s.artists, [ak]: { ...oldArtist, name: artist, seconds: oldArtist.seconds + seconds } },
  };
}

export function recordPlay(raw, track) {
  if (!track) return raw;
  const s = normalizeStats(raw);
  const now = Date.now();
  const dk = dateKey(new Date(now));
  const day = s.days[dk] || { seconds: 0, plays: 0 };
  const tid = guessTrackId(track);
  const oldTrack = s.tracks[tid] || { track, seconds: 0, plays: 0, lastAt: now };
  const artist = primaryArtist(track);
  const ak = artist.toLowerCase();
  const oldArtist = s.artists[ak] || { name: artist, seconds: 0, plays: 0 };
  return {
    ...s,
    totalPlays: s.totalPlays + 1,
    updatedAt: now,
    days: { ...s.days, [dk]: { ...day, plays: day.plays + 1 } },
    tracks: {
      ...s.tracks,
      [tid]: { ...oldTrack, track: oldTrack.track || track, plays: oldTrack.plays + 1, lastAt: now },
    },
    artists: { ...s.artists, [ak]: { ...oldArtist, name: artist, plays: oldArtist.plays + 1 } },
  };
}

export function lastNDays(raw, n = 7, now = new Date()) {
  const s = normalizeStats(raw);
  const out = [];
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() - i);
    const k = dateKey(d);
    out.push({ key: k, label: i === 0 ? '今天' : `${d.getMonth() + 1}/${d.getDate()}`, seconds: s.days[k]?.seconds || 0 });
  }
  return out;
}

export function listeningStreak(raw, now = new Date()) {
  const s = normalizeStats(raw);
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let streak = 0;
  let cursor = new Date(start);
  if (!((s.days[dateKey(cursor)]?.seconds || 0) > 0)) cursor.setDate(cursor.getDate() - 1);
  while ((s.days[dateKey(cursor)]?.seconds || 0) > 0) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export function totalListenedTracks(raw) {
  return Object.keys(normalizeStats(raw).tracks).length;
}

export function formatListeningTime(seconds, compact = false) {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (compact) {
    if (h > 0) return m > 0 ? `${h}h ${m}m` : `${h}h`;
    if (m > 0) return `${m}m`;
    return s > 0 ? `${s}s` : '0m';
  }
  if (h > 0) return `${h} 小时 ${m} 分钟`;
  if (m > 0) return `${m} 分钟`;
  return s > 0 ? `${s} 秒` : '0 分钟';
}
