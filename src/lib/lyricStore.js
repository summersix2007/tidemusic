import { api } from './api';

const cache = new Map();
const pending = new Map();
const MAX_CACHE = 60;

function remember(key, rec) {
  cache.set(key, rec);
  while (cache.size > MAX_CACHE) {
    const first = cache.keys().next().value;
    if (first === undefined) break;
    cache.delete(first);
  }
}

export function lyricKey(track) {
  return track ? `${track.source}:${track.id}` : '';
}

export function getCachedLyrics(track) {
  if (!track) return null;
  const k = lyricKey(track);
  if (cache.has(k)) return cache.get(k);
  return null;
}

export function loadLyrics(track) {
  if (!track) return Promise.resolve({ lrc: '', translated: '' });
  const k = lyricKey(track);
  if (cache.has(k)) return Promise.resolve(cache.get(k));
  if (pending.has(k)) return pending.get(k);
  const p = api.lyric(track).then(r => {
    const rec = { lrc: r.lrc || '', translated: r.translated || '' };
    remember(k, rec);
    pending.delete(k);
    return rec;
  }).catch(e => {
    pending.delete(k);
    throw e;
  });
  pending.set(k, p);
  return p;
}
