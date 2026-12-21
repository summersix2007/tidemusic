/**
 * Local audio library — IndexedDB (blob) + a small ID3v2 reader.
 * Only imported files touch the parser; playback gets a lazily-created Blob URL.
 */
import { apiBase } from './api';
const DB_NAME = 'tidemusic-local-v1';
const STORE = 'tracks';
let dbPromise = null;
const urlCache = new Map();

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('此环境不支持本地音乐库')); return; }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('无法打开本地音乐库'));
  });
  return dbPromise;
}

function reqPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('本地音乐库操作失败'));
  });
}
async function idbGet(key) {
  const db = await openDb();
  return reqPromise(db.transaction(STORE, 'readonly').objectStore(STORE).get(key));
}
async function idbPut(rec) {
  const db = await openDb();
  const tx = db.transaction(STORE, 'readwrite');
  tx.objectStore(STORE).put(rec);
  await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error); });
}
async function idbDelete(key) {
  const db = await openDb();
  const tx = db.transaction(STORE, 'readwrite');
  tx.objectStore(STORE).delete(key);
  await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error); });
}

function toTrack(rec) {
  if (!rec) return null;
  const { blob, ...track } = rec;
  return track;
}

export async function listLocalTracks() {
  const db = await openDb();
  const recs = await reqPromise(db.transaction(STORE, 'readonly').objectStore(STORE).getAll());
  return (recs || []).sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0)).map(toTrack).filter(Boolean);
}

export async function deleteLocalTrack(id) {
  const old = urlCache.get(id);
  if (old) { try { URL.revokeObjectURL(old); } catch {} urlCache.delete(id); }
  try {
    const rec = await idbGet(id);
    if (rec && rec.diskName) await fetch(`${apiBase}/api/local-files/delete?name=${encodeURIComponent(rec.diskName)}`, { method: 'DELETE' }).catch(() => {});
  } catch {}
  await idbDelete(id);
}

export async function getLocalBlob(id) {
  const rec = await idbGet(id);
  return rec && rec.blob ? rec.blob : null;
}

export async function getLocalPlaybackUrl(id) {
  if (urlCache.has(id)) return urlCache.get(id);
  const rec = await idbGet(id);
  if (!rec) throw new Error('本地音频文件已不在音乐库中，请重新导入。');
  let url;
  if (rec.diskName) url = `${apiBase}/api/local-files/stream?name=${encodeURIComponent(rec.diskName)}`;
  else if (rec.blob) url = URL.createObjectURL(rec.blob);
  else throw new Error('本地音频文件已不在音乐库中，请重新导入。');
  urlCache.set(id, url);
  return url;
}

/** Add a downloaded track to the same local library. Desktop uses a disk file
 * (diskName) so Explorer can reveal it; Android keeps the blob in IndexedDB. */
export async function addDownloadedLocalTrack(track, opts = {}) {
  if (!track) throw new Error('缺少歌曲信息');
  const { blob = null, fileName = '', size = 0, mime = 'audio/mpeg', dirPath = '', diskName = '', durationMs } = opts;
  const artistText = track.artistText || (track.artists || []).map(a => a && a.name).filter(Boolean).join(' / ') || '未知歌手';
  const id = `local:dl:${Date.now().toString(36)}:${Math.random().toString(36).slice(2, 7)}`;
  const record = {
    id, source: 'local', nativeId: id, title: track.title || '未知歌曲', artists: track.artists || [],
    artistText, album: track.album || '', cover: track.cover || '',
    durationMs: durationMs != null ? durationMs : (track.durationMs || 0), year: track.year,
    addedAt: Date.now(), fileName, size, mime, origin: 'download',
    ...(blob ? { blob } : {}), ...(diskName ? { diskName, dirPath } : {}),
  };
  await idbPut(record);
  return toTrack(record);
}

/** Ask the native Windows host to reveal a folder in Explorer. */
export function revealFolder(dirPath) {
  if (!dirPath) return false;
  try {
    const wv = window.chrome && window.chrome.webview;
    if (wv) { wv.postMessage({ type: 'shell.reveal', path: dirPath }); return true; }
  } catch {}
  return false;
}

function strHash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}
function syncsafe(buf, p) {
  return ((buf[p] & 0x7f) << 21) | ((buf[p + 1] & 0x7f) << 14) | ((buf[p + 2] & 0x7f) << 7) | (buf[p + 3] & 0x7f);
}
function readU32(buf, p) {
  return ((buf[p] << 24) | (buf[p + 1] << 16) | (buf[p + 2] << 8) | buf[p + 3]) >>> 0;
}
function decodeTagText(bytes, enc) {
  if (!bytes || !bytes.length) return '';
  try {
    let label = 'utf-8';
    if (enc === 0) label = 'windows-1252';
    else if (enc === 2) label = 'utf-16be';
    else if (enc === 1) label = (bytes[0] === 0xfe && bytes[1] === 0xff) ? 'utf-16be' : 'utf-16le';
    return new TextDecoder(label).decode(bytes).replace(/^\ufeff/, '').replace(/\0+$/g, '').trim();
  } catch { return ''; }
}
function textEnd(buf, start, enc) {
  if (enc === 1 || enc === 2) {
    for (let i = start; i + 1 < buf.length; i += 2) if (buf[i] === 0 && buf[i + 1] === 0) return i;
  } else {
    for (let i = start; i < buf.length; i++) if (buf[i] === 0) return i;
  }
  return -1;
}

/** Minimal ID3v2.3/2.4 text + APIC reader. Returns null if nothing useful. */
function parseId3(buffer) {
  const b = new Uint8Array(buffer);
  if (b.length < 10 || b[0] !== 0x49 || b[1] !== 0x44 || b[2] !== 0x33) return null;
  const ver = b[3];
  if (ver !== 3 && ver !== 4) return null;
  const flags = b[5];
  const tagSize = syncsafe(b, 6);
  const end = Math.min(b.length, 10 + tagSize);
  let pos = 10;
  if (flags & 0x40) { // extended header
    if (pos + 4 > end) return null;
    const ext = ver === 4 ? syncsafe(b, pos) : readU32(b, pos) + 4;
    pos += Math.max(4, ext);
  }
  const seek = want => {
    for (let p = pos; p + 6 <= end;) {
      if (b[p] === 0) break;
      const isV2 = ver === 2;
      const id = String.fromCharCode(b[p], b[p + 1], b[p + 2], isV2 ? 0 : b[p + 3]);
      const rawSize = isV2 ? ((b[p + 3] << 16) | (b[p + 4] << 8) | b[p + 5]) : (ver === 4 ? syncsafe(b, p + 4) : readU32(b, p + 4));
      const head = isV2 ? 6 : 10;
      if (!rawSize || p + head + rawSize > end) break;
      if (id === want) return { start: p + head, len: rawSize };
      p += head + rawSize;
    }
    return null;
  };
  const readText = id => {
    const hit = seek(id);
    if (!hit) return '';
    const enc = b[hit.start];
    return decodeTagText(b.subarray(hit.start + 1, hit.start + hit.len), enc);
  };
  const meta = {
    title: readText('TIT2'), artist: readText('TPE1'), album: readText('TALB'),
    year: readText(ver === 4 ? 'TDRC' : 'TYER'),
  };
  const pic = seek('APIC');
  if (pic) {
    const s = pic.start; const enc = b[s];
    let p = s + 1;
    let mimeEnd = -1;
    for (let i = p; i < s + pic.len; i++) if (b[i] === 0) { mimeEnd = i; break; }
    if (mimeEnd > p) {
      const mime = String.fromCharCode(...b.subarray(p, mimeEnd)) || 'image/jpeg';
      p = mimeEnd + 1;
      p += 1; // picture type
      const de = textEnd(b.subarray(0, s + pic.len), p, enc);
      if (de >= 0) {
        p = de + ((enc === 1 || enc === 2) ? 2 : 1);
        if (p < s + pic.len) meta.coverBytes = b.slice(p, s + pic.len);
      }
      if (mime.toLowerCase().startsWith('image/')) meta.coverMime = mime;
    }
  }
  return meta.title || meta.artist || meta.album || meta.coverBytes ? meta : null;
}

function readDuration(blob) {
  return new Promise(resolve => {
    let done = false;
    const a = document.createElement('audio');
    const url = URL.createObjectURL(blob);
    const finish = () => {
      if (done) return; done = true;
      try { clearTimeout(timer); } catch {}
      const ms = Number.isFinite(a.duration) && a.duration > 0 ? Math.round(a.duration * 1000) : 0;
      try { a.removeAttribute('src'); a.load(); } catch {}
      try { URL.revokeObjectURL(url); } catch {}
      resolve(ms);
    };
    const timer = setTimeout(finish, 5000);
    a.preload = 'metadata';
    a.onloadedmetadata = finish;
    a.onerror = finish;
    a.src = url;
  });
}

async function createRecord(file) {
  const id = `local:${file.lastModified.toString(36)}:${file.size.toString(36)}:${strHash(file.name + file.type)}`;
  let meta = null;
  try {
    const buf = await file.slice(0, Math.min(file.size, 2 * 1024 * 1024)).arrayBuffer();
    meta = parseId3(buf);
  } catch {}
  let cover = '';
  if (meta && meta.coverBytes && meta.coverBytes.length) {
    try {
      const blob = new Blob([meta.coverBytes], { type: meta.coverMime || 'image/jpeg' });
      cover = await new Promise(resolve => {
        const r = new FileReader(); r.onload = () => resolve(String(r.result || '')); r.onerror = () => resolve('');
        r.readAsDataURL(blob);
      });
    } catch {}
  }
  const plain = file.name.replace(/\.[^.]+$/, '').replace(/^\s*\d+[\s._\-、]+/, '').trim();
  let fallbackArtist = '本地音乐', fallbackTitle = plain || file.name;
  const m = plain.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  if (m) { fallbackArtist = m[1].trim(); fallbackTitle = m[2].trim(); }
  const title = (meta && meta.title) || fallbackTitle;
  const artist = (meta && meta.artist) || fallbackArtist;
  const artists = artist ? [{ id: '', name: artist }] : [];
  const durationMs = await readDuration(file);
  return {
    id, source: 'local', nativeId: id, title, artists, artistText: artist,
    album: (meta && meta.album) || '', cover, durationMs,
    year: meta && meta.year ? Number(String(meta.year).slice(0, 4)) || undefined : undefined,
    addedAt: Date.now(), fileName: file.name, mime: file.type || 'audio/mpeg', size: file.size,
    blob: file,
  };
}

export async function importLocalFiles(files, onProgress) {
  const list = Array.from(files || []).filter(f => f && (String(f.type || '').startsWith('audio/') || /\.(mp3|flac|m4a|wav|ogg|opus|aac|wma)$/i.test(f.name || '')));
  const tracks = []; const errors = [];
  for (let i = 0; i < list.length; i++) {
    const file = list[i];
    if (onProgress) onProgress({ index: i, total: list.length, name: file.name });
    try {
      const rec = await createRecord(file);
      await idbPut(rec);
      const old = urlCache.get(rec.id); if (old) { try { URL.revokeObjectURL(old); } catch {} urlCache.delete(rec.id); }
      tracks.push(toTrack(rec));
    } catch (e) {
      errors.push({ name: file.name, error: e && e.message ? e.message : '导入失败' });
    }
  }
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch {}
  return { tracks, errors, total: list.length };
}
