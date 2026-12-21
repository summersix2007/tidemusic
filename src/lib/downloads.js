import { useSyncExternalStore } from 'react';
import { api, apiBase } from './api';
import { addDownloadedLocalTrack } from './localMusic';

const KEY = 'tide.downloads.v1';
function read() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!Array.isArray(raw)) return { items: [] };
    return { items: raw.filter(x => x && x.id).map(x => (x.status === 'downloading' || x.status === 'pending' ? { ...x, status: 'error', error: '上次下载已中断' } : x)).slice(0, 30) };
  } catch { return { items: [] }; }
}
let _state = read();
let _seq = 0;
const listeners = new Set();
function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(_state.items.slice(0, 30))); } catch {}
}
function setItems(items) {
  _state = { items: items.slice(0, 30) };
  persist();
  listeners.forEach(fn => { try { fn(); } catch {} });
}
function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function patch(id, patchObj) { setItems(_state.items.map(x => x.id === id ? { ...x, ...patchObj } : x)); }

export function useDownloads() {
  const s = useSyncExternalStore(subscribe, () => _state, () => _state);
  return { items: s.items, downloadTrack, clearItem, clearFinished };
}
export function clearItem(id) { setItems(_state.items.filter(x => x.id !== id)); }
export function clearFinished() { setItems(_state.items.filter(x => x.status === 'downloading' || x.status === 'pending')); }

function isNativeAndroid() {
  try { return !!(window.Capacitor && typeof window.Capacitor.getPlatform === 'function' && window.Capacitor.getPlatform() === 'android'); } catch { return false; }
}
function safeName(s) {
  return String(s || '听潮音乐').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/[. ]+$/g, '').slice(0, 100) || '听潮音乐';
}
function guessExt(res, contentType = '') {
  const t = `${res && res.type || ''} ${res && res.codec || ''} ${contentType || ''}`.toLowerCase();
  if (t.includes('flac')) return 'flac';
  if (t.includes('wav')) return 'wav';
  if (t.includes('m4a') || t.includes('mp4') || t.includes('aac')) return 'm4a';
  if (t.includes('ogg') || t.includes('opus')) return 'ogg';
  return 'mp3';
}
function leaveToLocal() {
  try { window.dispatchEvent(new CustomEvent('tide:open-local')); } catch {}
}

export async function downloadTrack(track, quality = 'lossless', onMessage) {
  if (!track || !track.id) return null;
  if (track.source === 'local') {
    if (onMessage) onMessage('这首歌已经在本地音乐里了。');
    leaveToLocal();
    return null;
  }
  const existing = _state.items.find(x => x.trackId === track.id && (x.status === 'downloading' || x.status === 'pending'));
  if (existing) { if (onMessage) onMessage('这首歌正在下载中。'); return existing.id; }
  const id = `dl-${Date.now().toString(36)}-${(_seq++).toString(36)}`;
  const baseName = safeName(`${track.artistText ? `${track.artistText} - ` : ''}${track.title || '未知歌曲'}`);
  const item = {
    id, trackId: track.id, title: track.title || '未知歌曲', artist: track.artistText || '',
    source: track.source || '', status: 'downloading', progress: 0, addedAt: Date.now(), fileName: `${baseName}.mp3`,
  };
  setItems([item, ..._state.items]);
  try {
    const res = await api.songUrl(track, quality);
    if (!res || !res.url) throw new Error('没有拿到可下载的音频链接');
    const proxyUrl = `${apiBase}/api/audio-proxy?u=${encodeURIComponent(res.url)}`;
    const response = await fetch(proxyUrl);
    if (!response.ok) throw new Error(`下载连接失败（${response.status}）`);
    const type = response.headers.get('content-type') || 'audio/mpeg';
    const ext = guessExt(res, type);
    const filename = `${baseName}.${ext}`;
    const total = Number(response.headers.get('content-length') || 0);
    patch(id, { fileName: filename, total });
    const reader = response.body && response.body.getReader ? response.body.getReader() : null;
    let blob;
    if (reader) {
      const chunks = []; let received = 0; let last = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value); received += value.byteLength || 0;
        const now = Date.now();
        if (now - last > 140) {
          last = now;
          patch(id, { progress: total ? Math.min(95, Math.round(received / total * 95)) : 0, received });
        }
      }
      blob = new Blob(chunks, { type });
    } else {
      blob = await response.blob();
    }

    if (isNativeAndroid()) {
      await addDownloadedLocalTrack(track, { blob, fileName: filename, size: blob.size, mime: type });
    } else {
      const saveRes = await fetch(`${apiBase}/api/local-files/save?name=${encodeURIComponent(filename)}`, {
        method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: blob,
      });
      let saved = null; try { saved = await saveRes.json(); } catch {}
      if (!saveRes.ok || !saved || !saved.ok) throw new Error((saved && saved.error) || '保存到本地音乐失败');
      await addDownloadedLocalTrack(track, {
        fileName: saved.fileName, size: saved.size || blob.size, mime: type,
        dirPath: saved.dirPath || '', diskName: saved.fileName || filename, durationMs: track.durationMs,
      });
    }
    setItems(_state.items.filter(x => x.id !== id));
    try { window.dispatchEvent(new CustomEvent('tide:local-changed')); } catch {}
    if (onMessage) onMessage(`已加入本地音乐：${track.title || '未知歌曲'}`);
    leaveToLocal();
    return id;
  } catch (e) {
    patch(id, { status: 'error', error: e && e.message ? e.message : '下载失败' });
    if (onMessage) onMessage(e && e.message ? e.message : '下载失败');
    return id;
  }
}
