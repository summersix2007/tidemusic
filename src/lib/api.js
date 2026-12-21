export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

// In the standalone Android app the page is served from Capacitor's local
// origin (https://localhost) and talks to the embedded Node server on
// 127.0.0.1:45800. Desktop and LAN pages keep using same-origin /api.
export const apiBase = (typeof window !== 'undefined' && window.__TIDE_API_BASE__)
  ? String(window.__TIDE_API_BASE__).replace(/\/$/, '')
  : '';

async function request(path, options) {
  let res;
  try {
    res = await fetch(`${apiBase}/api${path}`, options);
  } catch (e) {
    throw new ApiError('无法连接到听潮本地服务，请重启应用再试。', 0);
  }
  let data = null;
  try { data = await res.json(); } catch {}
  if (!res.ok || !data || data.ok === false) {
    const message = (data && (data.error || data.message)) || `请求失败（${res.status}）`;
    throw new ApiError(message, res.status);
  }
  return data;
}

const get = (path) => request(path);
const post = (path, body) => request(path, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body || {}),
});

const qs = (params) => {
  const u = new URLSearchParams();
  Object.entries(params || {}).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') u.set(k, String(v));
  });
  return u.toString();
};

export const api = {
  state: (verify = false) => get(`/state${verify ? '?verify=1' : ''}`),

  search: (q, source = 'all', limit = 20, page = 1) =>
    get(`/search?${qs({ q, source, limit, page })}`),

  artist: (artist, source = '', offset = 0, limit = 0, skipOther = false) =>
    get(`/artist?${qs({
      name: artist.name, source, id: artist.id || '',
      offset: offset || undefined,
      limit: limit || undefined,
      skipOther: skipOther ? '1' : undefined,
    })}`),

  artistInfo: (source, id, name = '') => get(`/artist-info?${qs({ source, id, name })}`),

  playlists: (source) => get(`/playlists?${qs({ source })}`),

  playlist: (pl) => get(`/playlist?${qs({
    source: pl.source, id: pl.id, tid: pl.tid, kind: pl.kind,
  })}`),

  createQr: (source, channel = 'qqmusic') =>
    get(`/qr/${source}${source === 'qq' ? `?channel=${encodeURIComponent(channel)}` : ''}`),

  checkQr: (source, key) => get(`/qr/${source}/check?${qs({ key })}`),

  logout: (source) => post(`/logout/${source}`),

  songUrl: (track, level = 'lossless') => get(`/song-url?${qs({
    source: track.source, id: track.nativeId || track.id, level, u: track.streamUrl || undefined,
  })}`),

  lyric: (track) => get(`/lyric?${qs({ source: track.source, id: track.nativeId || track.id })}`),

  comments: (track, sort = 'hot', offset = 0, limit = 20) => get(`/comments?${qs({
    source: track.source, id: track.nativeId || track.id, sort, offset, limit,
  })}`),

  addComment: (track, content) => post('/comments', {
    source: track.source, id: track.nativeId || track.id, content,
  }),

  storageInfo: () => get('/storage-info'),
  clearStorage: (what) => post('/storage/clear', { what }),

  sourceRecs: (source) => get(`/source-recs?${qs({ source })}`),

  aiConfig: () => get('/ai/config'),
  aiSaveConfig: (cfg) => post('/ai/config', cfg),
  aiTest: (cfg) => post('/ai/test', cfg),
  aiChat: (body) => post('/ai/chat', body),

  exploreTags: (track) => post('/explore/tags', { track }),
  exploreBranch: (payload) => post('/explore/branch', payload),

  customApiConfig: () => get('/custom-api/config'),
  customApiSave: (cfg) => post('/custom-api/config', cfg),
  customApiTest: (q) => post('/custom-api/test', { q }),

  freeSourcesConfig: () => get('/free/config'),
  freeSourcesSave: (cfg) => post('/free/config', cfg),
  freeSourcesTest: (q) => post('/free/test', { q }),
};
