/* 听潮 TideMusic — local backend for Electron
 * Runs on 127.0.0.1 only. Talks to NeteaseCloudMusicApiEnhanced and the local QQ Music API server.
 * No credentials are embedded: every user scans their own QR codes and tokens stay in the local profile.
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const net = require('node:net');
const crypto = require('node:crypto');
const express = require('express');
const { execFile } = require('node:child_process');

const PROJECT_ROOT = path.join(__dirname, '..');
const { version: APP_VERSION } = require(path.join(PROJECT_ROOT, 'package.json'));

let ncm = null;
let qqFetchImpl = null;
let qqModule = null;
let started = null;

// ---------------------------------------------------------------------------
// utilities
// ---------------------------------------------------------------------------

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const p = s.address().port;
      s.close(() => resolve(p));
    });
  });
}

function errMsg(e) {
  if (!e) return '未知错误';
  if (typeof e === 'string') return e;
  if (e.body && typeof e.body === 'object') {
    return e.body.message || e.body.msg || e.body.error || JSON.stringify(e.body).slice(0, 300);
  }
  if (e.message) return e.message;
  return JSON.stringify(e).slice(0, 300);
}

function httpsify(url) {
  if (!url) return '';
  return String(url).replace(/^http:\/\//, 'https://');
}

function neCover(url) {
  if (!url) return '';
  let u = httpsify(url);
  if (!/[?&]param=/.test(u)) u += (u.includes('?') ? '&' : '?') + 'param=400y400';
  return u;
}

function isTrue(v) {
  return v === true || v === 1 || v === '1' || v === 'true';
}

function withTimeout(promise, ms, label) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label || 'operation'} timed out after ${ms}ms`)), ms);
    if (timer.unref) timer.unref();
    Promise.resolve(promise).then(
      v => { clearTimeout(timer); resolve(v); },
      e => { clearTimeout(timer); reject(e); },
    );
  });
}

function safeJsonFile(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function atomicWrite(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(tmp, text, { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmp, file);
  } catch (e) {
    try { fs.rmSync(tmp, { force: true }); } catch {}
    throw e;
  }
}

function dirSize(dir) {
  let total = 0;
  let stack = [dir];
  while (stack.length) {
    const d = stack.pop();
    let entries = [];
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) stack.push(p);
      else if (e.isFile()) { try { total += fs.statSync(p).size; } catch {} }
    }
  }
  return total;
}

// ---------------------------------------------------------------------------
// track / playlist normalisation
// ---------------------------------------------------------------------------

function ncmArtists(song) {
  const arr = song.ar || song.artists || song.singers || [];
  if (!Array.isArray(arr)) return [];
  return arr.map(a => ({ id: a.id != null ? String(a.id) : '', name: (a.name || a.title || '').trim() })).filter(a => a.name);
}

function normalizeNetEaseSong(song) {
  if (!song || song.id == null) return null;
  const artists = ncmArtists(song);
  const album = song.al || song.album || {};
  return {
    id: `ne:${song.id}`,
    source: 'netease',
    nativeId: String(song.id),
    title: (song.name || song.title || '未知歌曲').trim(),
    artists,
    artistText: artists.map(a => a.name).join(' / ') || '未知歌手',
    album: album.name || album.title || '',
    cover: neCover(album.picUrl || album.cover || ''),
    durationMs: Number(song.dt || song.duration || 0) || 0,
    free: song.fee === 0 || song.fee === 8,
    vip: song.fee === 1 || song.fee === 4,
    year: song.publishTime ? new Date(song.publishTime).getFullYear() : (album.publishTime ? new Date(album.publishTime).getFullYear() : undefined),
  };
}

function normalizeQQSong(song) {
  if (!song) return null;
  const mid = song.mid || song.songmid || song.songMid || '';
  if (!mid) return null;
  const singer = Array.isArray(song.singer) ? song.singer : (Array.isArray(song.singers) ? song.singers : []);
  const artists = singer.map(a => ({ id: a.mid != null ? String(a.mid) : '', name: (a.name || a.title || '').trim() })).filter(a => a.name);
  const album = song.album || {};
  const albumMid = album.mid || song.albummid || song.albumMid || '';
  let cover = album.cover || album.picUrl || '';
  if (!cover && albumMid) cover = `https://y.gtimg.cn/music/photo_new/T002R300x300M000${albumMid}.jpg`;
  const pay = song.pay || {};
  return {
    id: `qq:${mid}`,
    source: 'qq',
    nativeId: String(mid),
    title: (song.name || song.title || '未知歌曲').trim(),
    artists,
    artistText: artists.map(a => a.name).join(' / ') || '未知歌手',
    album: (album.name || album.title || song.albumname || '').trim(),
    cover: httpsify(cover),
    durationMs: Math.round((Number(song.interval || song.duration || 0) || 0) * 1000),
    free: pay.pay_play === 0 && pay.pay_status === 0,
    vip: isTrue(pay.pay_play) || isTrue(pay.pay_status) || pay.pay_down === 1,
    year: song.time_public ? Number(String(song.time_public).slice(0, 4)) || undefined : undefined,
  };
}

function normalizePlaylist(source, raw) {
  if (!raw) return null;
  if (source === 'netease') {
    const id = raw.id != null ? String(raw.id) : '';
    if (!id) return null;
    return {
      key: `netease:${id}`, id, source,
      name: raw.name || '未命名歌单',
      cover: neCover(raw.coverImgUrl || raw.cover || ''),
      trackCount: Number(raw.trackCount || raw.trackCount || 0) || 0,
      creator: raw.creator ? (raw.creator.nickname || '') : '',
      kind: raw.specialType === 5 ? 'liked' : (raw.subscribed ? 'collected' : 'created'),
      description: raw.description || '',
    };
  }
  const id = raw.dissid != null ? String(raw.dissid) : (raw.tid != null ? String(raw.tid) : (raw.dirid != null ? String(raw.dirid) : (raw.id != null ? String(raw.id) : '')));
  if (!id) return null;
  return {
    key: `qq:${id}-${raw.dirid || ''}`, id,
    source: 'qq',
    name: raw.dissname || raw.name || raw.title || '未命名歌单',
    cover: httpsify(raw.logo || raw.cover || raw.pic || ''),
    trackCount: Number(raw.songnum || raw.songnum === 0 ? raw.songnum : (raw.songcount || raw.trackCount || 0)) || 0,
    creator: raw.nickname || raw.creator || raw.uin ? (raw.nickname || '') : '',
    kind: raw.tid != null ? 'qq_created' : (raw.dirid === 0 ? 'liked' : 'qq_collected'),
    dirid: raw.dirid != null ? String(raw.dirid) : '',
    tid: raw.tid != null ? String(raw.tid) : '',
    description: raw.desc || raw.description || '',
  };
}

function cookieArrayToHeader(cookies) {
  if (!cookies) return '';
  if (typeof cookies === 'string') return cookies;
  const arr = Array.isArray(cookies) ? cookies : [cookies];
  const map = new Map();
  for (const c of arr) {
    if (typeof c !== 'string') continue;
    const first = c.split(';', 1)[0];
    const i = first.indexOf('=');
    if (i > 0) map.set(first.slice(0, i).trim(), first.slice(i + 1).trim());
  }
  return [...map.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
}

function parseNeProfile(p) {
  if (!p) return null;
  return {
    uid: p.userId != null ? String(p.userId) : '',
    nickname: p.nickname || '网易云用户',
    avatarUrl: httpsify(p.avatarUrl || ''),
    vip: isTrue(p.vipType) || isTrue(p.redVipLevel) || isTrue(p.modifyTime) ? undefined : undefined,
  };
}

function parseQqProfile(p) {
  if (!p || typeof p !== 'object') return null;
  const uin = p.uin != null ? String(p.uin) : (p.uid != null ? String(p.uid) : (p.encryptedUin || p.userid || p.id || ''));
  return {
    uid: uin,
    nickname: p.nickname || p.nick || p.name || p.title || 'QQ 音乐用户',
    avatarUrl: httpsify(p.avatarUrl || p.avatar || p.headUrl || p.headurl || p.head || p.pic || ''),
    vip: undefined,
  };
}

function qqErrorText(j, fallback) {
  if (!j) return fallback || 'QQ 音乐接口没有返回内容';
  return j.message || j.msg || j.error || (j.data && (j.data.message || j.data.msg)) || fallback || 'QQ 音乐接口错误';
}

// ---------------------------------------------------------------------------
// start
// ---------------------------------------------------------------------------

async function startServer(opts = {}) {
  if (started) return started;

  const dataDir = opts.dataDir || process.env.TIDE_DATA_DIR || path.join(PROJECT_ROOT, 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  const authFile = path.join(dataDir, 'auth.json');
  let auth = safeJsonFile(authFile, {});
  if (!auth || typeof auth !== 'object') auth = {};
  if (!auth.netease) auth.netease = {};
  if (!auth.qq) auth.qq = {};

  function saveAuth() {
    atomicWrite(authFile, JSON.stringify(auth, null, 2));
  }

  // --- NetEase setup -------------------------------------------------------
  // The enhanced API needs xeapi_public_key / anonymous_token in the OS temp dir.
  // generateConfig populates them; missing key gives "xeapi public key is missing".
  async function ensureNeteaseConfig() {
    const tmp = os.tmpdir();
    const pk = path.join(tmp, 'xeapi_public_key');
    const at = path.join(tmp, 'anonymous_token');
    const needPk = !fs.existsSync(pk) || fs.statSync(pk).size < 20;
    const needAt = !fs.existsSync(at) || fs.statSync(at).size === 0;
    if (!needPk && !needAt) return;
    // In the embedded Android Node runtime there is no usable process.execPath
    // to spawn a helper, so generate the anonymous key/token in-process.
    if (process.env.TIDE_MOBILE_EMBEDDED === '1') {
      const runEmbedded = async () => {
        try {
          const generateConfig = require('@neteasecloudmusicapienhanced/api/generateConfig.js');
          await withTimeout(generateConfig(), 90000, 'netease config');
        } catch (e) {
          console.error('[tide] embedded netease config failed:', errMsg(e));
        }
      };
      await runEmbedded();
      try {
        if (fs.existsSync(at) && fs.statSync(at).size === 0) await runEmbedded();
      } catch {}
      return;
    }
    const runner = path.join(PROJECT_ROOT, 'server', 'netease-config.cjs');
    await new Promise(resolve => {
      execFile(process.execPath, [runner], {
        cwd: PROJECT_ROOT,
        env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
        timeout: 90000,
        windowsHide: true,
      }, () => resolve());
    });
    // First run can get the key and fail the anonymous registration; run again if token is still empty.
    try {
      if (fs.existsSync(at) && fs.statSync(at).size === 0) {
        await new Promise(resolve => {
          execFile(process.execPath, [runner], {
            cwd: PROJECT_ROOT,
            env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
            timeout: 90000,
            windowsHide: true,
          }, () => resolve());
        });
      }
    } catch {}
  }

  // --- Heavy music modules are loaded AFTER the HTTP server can listen ------
  // require('@neteasecloudmusicapienhanced/api') alone costs ~1.9s on this
  // machine. Loading it before app.listen() made the first paint wait ~3s.
  // Now listen() happens first; the first API request that needs these modules
  // awaits initMusicApis() via the gate middleware below.
  const pkOk = fs.existsSync(path.join(os.tmpdir(), 'xeapi_public_key'));

  // --- QQ Music local API settings ----------------------------------------
  const qqPort = opts.qqPort || await freePort();
  const qqSecretFile = path.join(dataDir, 'qq-session.secret');
  if (!fs.existsSync(qqSecretFile) || fs.readFileSync(qqSecretFile, 'utf8').trim().length < 16) {
    atomicWrite(qqSecretFile, crypto.randomBytes(32).toString('base64'));
  }
  process.env.PORT = String(qqPort);
  process.env.QQ_AUTH_SESSION_PATH = path.join(dataDir, 'qq-auth-state.json');
  process.env.QQ_SESSION_SECRET = fs.readFileSync(qqSecretFile, 'utf8').trim();
  const QQ_BASE = `http://127.0.0.1:${qqPort}`;

  let musicApisPromise = null;
  function initMusicApis() {
    if (musicApisPromise) return musicApisPromise;
    musicApisPromise = (async () => {
      const t0 = Date.now();
      try {
        if (!pkOk) await ensureNeteaseConfig();
        process.env.ENABLE_GENERAL_UNBLOCK = 'false';
        ncm = require('@neteasecloudmusicapienhanced/api');
        try {
          qqModule = require('@yakult-green-tea/qq-music-api');
        } catch (e) {
          console.error('[tide] QQ API failed to start:', errMsg(e));
          throw e;
        }
        const qqReady = await waitForHttp(`${QQ_BASE}/login/channels`, 15000);
        if (!qqReady) throw new Error('QQ 音乐本地服务启动失败');
        console.log(`[tide] music APIs ready in ${Date.now() - t0}ms`);
      } catch (e) {
        console.error('[tide] music API init failed:', errMsg(e));
        throw e;
      }
    })();
    return musicApisPromise;
  }

  function setQqTokenFromSetCookies(setCookies) {
    try {
      const arr = Array.isArray(setCookies) ? setCookies : (setCookies ? [setCookies] : []);
      for (const sc of arr) {
        if (typeof sc !== 'string') continue;
        const m = /(?:^|;\s*)qqmusic_session=([^;]+)/.exec(sc);
        if (m && m[1]) { auth.qq.token = m[1]; return true; }
      }
    } catch {}
    return false;
  }

  async function qqFetch(pathname, o = {}) {
    const headers = { Accept: 'application/json', ...(o.headers || {}) };
    if (auth.qq.token) {
      headers['x-qq-session'] = auth.qq.token;
      headers['Cookie'] = `qqmusic_session=${auth.qq.token}`;
    }
    if (o.body !== undefined) headers['Content-Type'] = 'application/json';
    const r = await fetch(`${QQ_BASE}${pathname}`, {
      method: o.method || 'GET',
      headers,
      body: o.body !== undefined ? JSON.stringify(o.body) : undefined,
    });
    let json = null;
    try { json = await r.json(); } catch {}
    let setCookies = [];
    try { setCookies = r.headers.getSetCookie ? r.headers.getSetCookie() : []; } catch {}
    if (setCookies.length && setQqTokenFromSetCookies(setCookies)) saveAuth();
    if (json && json.cookie) {
      const m = /qqmusic_session=([^;]+)/.exec(String(json.cookie));
      if (m && m[1]) { auth.qq.token = m[1]; saveAuth(); }
    }
    return { status: r.status, json, setCookies };
  }

  // --- helpers for auth/profile -------------------------------------------
  async function fetchNeProfile() {
    if (!auth.netease.cookie) return null;
    try {
      const st = await ncm.login_status({ cookie: auth.netease.cookie, timestamp: Date.now() });
      const d = st.body && st.body.data;
      if (d && d.profile) return parseNeProfile(d.profile);
    } catch (e) { console.error('[tide] ne profile:', errMsg(e)); }
    return auth.netease.profile || null;
  }

  async function fetchQqProfile() {
    if (!auth.qq.token) return null;
    try {
      const r = await qqFetch('/login/status');
      const d = r.json && r.json.data;
      const p = d && d.profile;
      if (p) return parseQqProfile(p);
    } catch (e) { console.error('[tide] qq profile:', errMsg(e)); }
    return auth.qq.profile || null;
  }

  function sourceState() {
    return {
      ok: true,
      version: APP_VERSION,
      sources: {
        netease: {
          id: 'netease', name: '网易云音乐', accent: '#ff5c6c',
          connected: !!auth.netease.cookie,
          profile: auth.netease.profile || null,
        },
        qq: {
          id: 'qq', name: 'QQ 音乐', accent: '#ffd166',
          connected: !!auth.qq.token,
          profile: auth.qq.profile || null,
        },
      },
    };
  }

  // --- Express app ---------------------------------------------------------
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));
  // The standalone Android app serves the UI from Capacitor's local origin
  // (https://localhost) and calls this loopback API cross-origin.
  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Content-Length, Accept-Ranges');
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', req.headers['access-control-request-headers'] || 'Content-Type, Range');
      res.status(204).end();
      return;
    }
    next();
  });

  // ---- optional phone access on the local network -------------------------
  // The second listener requires a pairing token (in the link -> HttpOnly
  // cookie). It is OFF until the user enables it from Settings.
  const MOBILE_PORT = 45801;
  const mobileToken = crypto.randomBytes(16).toString('hex');
  let mobileServer = null;
  let mobileStartError = '';

  function readCookie(req, name) {
    const raw = String(req.headers.cookie || '');
    for (const part of raw.split(';')) {
      const i = part.indexOf('=');
      if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
    }
    return '';
  }
  function getLanIps() {
    const out = [];
    try {
      for (const list of Object.values(os.networkInterfaces())) {
        for (const it of list || []) {
          if (it && it.family === 'IPv4' && !it.internal && it.address) out.push(it.address);
        }
      }
    } catch {}
    return [...new Set(out)];
  }
  function mobileInfo() {
    return {
      ok: true,
      enabled: !!mobileServer,
      port: MOBILE_PORT,
      urls: getLanIps().map(ip => `http://${ip}:${MOBILE_PORT}/mobile.html?t=${mobileToken}`),
      error: mobileStartError || undefined,
    };
  }
  function startMobileListener() {
    if (mobileServer) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const s = app.listen(MOBILE_PORT, '0.0.0.0', () => {
        mobileServer = s; mobileStartError = ''; resolve();
      });
      s.once('error', (e) => {
        mobileStartError = errMsg(e);
        try { s.close(); } catch {}
        reject(e);
      });
    });
  }
  function stopMobileListener() {
    if (!mobileServer) return;
    try { mobileServer.close(); } catch {}
    mobileServer = null;
  }

  // All requests arriving on the LAN listener must be paired or carry the link token.
  app.use((req, res, next) => {
    if (req.socket.localPort !== MOBILE_PORT) return next();
    if (req.path === '/mobile.html' && req.query.t === mobileToken) {
      res.setHeader('Set-Cookie', `tide_mobile=${mobileToken}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000`);
      return next();
    }
    if (readCookie(req, 'tide_mobile') === mobileToken) return next();
    if (req.path.startsWith('/api/')) return res.status(401).json({ ok: false, error: '手机配对已失效，请重新用电脑设置里的手机链接打开' });
    return res.status(403).type('text/plain; charset=utf-8').send('请用电脑上 TideMusic「设置 → 手机端」里的手机访问链接（带配对码）打开。');
  });

  app.get('/api/mobile/info', (req, res) => res.json(mobileInfo()));
  app.post('/api/mobile/toggle', async (req, res) => {
    try {
      if (req.body && req.body.enabled) await startMobileListener();
      else stopMobileListener();
      res.json(mobileInfo());
    } catch (e) {
      res.status(500).json({ ok: false, error: errMsg(e), port: MOBILE_PORT, error2: mobileStartError });
    }
  });

  const wrap = fn => (req, res) => {
    Promise.resolve(fn(req, res)).catch(e => {
      const msg = errMsg(e);
      console.error('[tide] api error:', msg);
      if (!res.headersSent) res.status(500).json({ ok: false, error: msg });
    });
  };

  app.get('/api/health', (req, res) => {
    // The Capacitor bootstrap page polls this from the Capacitor origin before
    // navigating to the embedded server's own origin.
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.json({ ok: true, version: APP_VERSION, dataDir });
  });

  // Heartbeat from the open app window; the Edge/standalone launcher uses it to
  // shut the local server down after the window has been closed for five minutes.
  let lastPing = Date.now();
  app.get('/api/ping', (req, res) => {
    lastPing = Date.now();
    res.json({ ok: true, now: lastPing });
  });

  // ---- same-origin audio relay ------------------------------------------------
  // Browsers only let Web Audio read data from a media element when the audio
  // resource is same-origin or CORS-approved. NetEase / QQ CDNs are not under
  // our control, so playback goes through this tiny Range-capable relay on
  // 127.0.0.1. It makes the analyser reliable without muting cross-origin audio.
  app.get('/api/audio-proxy', async (req, res) => {
    let target;
    try {
      target = new URL(String(req.query.u || ''));
      if (target.protocol !== 'http:' && target.protocol !== 'https:') throw new Error('bad protocol');
    } catch {
      res.status(400).json({ ok: false, error: '无效的音频地址' });
      return;
    }
    const controller = new AbortController();
    res.on('close', () => { try { controller.abort(); } catch {} });
    try {
      const headers = {
        'User-Agent': req.headers['user-agent'] || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Accept': '*/*',
        'Accept-Encoding': 'identity',
      };
      if (req.headers.range) headers.Range = req.headers.range;
      if (req.headers['if-range']) headers['If-Range'] = req.headers['if-range'];
      const upstream = await fetch(target, {
        method: req.method === 'HEAD' ? 'HEAD' : 'GET',
        headers,
        redirect: 'follow',
        signal: controller.signal,
      });
      res.status(upstream.status);
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Content-Length, Accept-Ranges');
      res.setHeader('Cache-Control', 'no-store');
      for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges', 'etag', 'last-modified']) {
        const v = upstream.headers.get(h);
        if (v) res.setHeader(h, v);
      }
      if (req.method === 'HEAD' || !upstream.body) { res.end(); return; }
      const { Readable } = require('node:stream');
      const stream = Readable.fromWeb(upstream.body);
      stream.on('error', () => { try { res.destroy(); } catch {} });
      res.on('close', () => { try { stream.destroy(); } catch {} });
      stream.pipe(res);
    } catch (e) {
      if (!res.headersSent) res.status(502).json({ ok: false, error: '音频中转失败：' + errMsg(e) });
      else { try { res.destroy(); } catch {} }
    }
  });

  // ---- optional online Agent: OpenAI-compatible chat API ------------------
  // Config lives beside auth.json. GET never returns the key, only hasKey.
  // Some hosts run the sidecar with restricted write access to AppData. If the
  // usual data dir is not writable, fall back to a project-local config file.
  function pickWritableAiConfig(candidates) {
    for (const file of candidates) {
      try {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        const probe = file + '.probe-' + process.pid;
        fs.writeFileSync(probe, 'ok');
        fs.unlinkSync(probe);
        return file;
      } catch {}
    }
    return candidates[0];
  }
  const aiConfigFile = pickWritableAiConfig([
    path.join(dataDir, 'ai-config.json'),
    path.join(PROJECT_ROOT, '.tidemusic-ai-config.json'),
  ]);
  const AI_DEFAULT_BASE = 'https://api.deepseek.com/v1';
  const AI_DEFAULT_MODEL = 'deepseek-chat';
  function loadAiConfig() {
    const raw = safeJsonFile(aiConfigFile, {});
    return {
      mode: raw && raw.mode === 'api' ? 'api' : 'local',
      baseUrl: (raw && raw.baseUrl) || AI_DEFAULT_BASE,
      model: (raw && raw.model) || AI_DEFAULT_MODEL,
      apiKey: (raw && typeof raw.apiKey === 'string') ? raw.apiKey : '',
    };
  }
  function saveAiConfig(cfg) { atomicWrite(aiConfigFile, JSON.stringify(cfg, null, 2)); }
  function publicAiConfig(cfg) {
    return { ok: true, mode: cfg.mode, baseUrl: cfg.baseUrl, model: cfg.model, hasKey: !!cfg.apiKey };
  }
  function normalizeAiBase(raw) {
    let s = String(raw || '').trim();
    if (!s) s = AI_DEFAULT_BASE;
    if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
    s = s.replace(/\/+$/, '');
    if (/\/chat\/completions$/i.test(s)) s = s.replace(/\/chat\/completions$/i, '');
    new URL(s); // throws on malformed URLs
    return s;
  }
  async function aiChat({ messages, baseUrl, apiKey, model, temperature = 0.6, maxTokens = 1200, timeoutMs = 60000 }) {
    if (!apiKey) throw new Error('还没有配置 API Key');
    let res;
    try {
      res = await fetch(normalizeAiBase(baseUrl) + '/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + apiKey },
        body: JSON.stringify({
          model: model || AI_DEFAULT_MODEL,
          messages,
          temperature,
          max_tokens: maxTokens,
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (e) {
      throw new Error('API 连接失败：' + (e.name === 'TimeoutError' ? '请求超时' : errMsg(e)));
    }
    let text = '';
    let data = null;
    try { text = await res.text(); data = JSON.parse(text); } catch {}
    if (!res.ok) {
      const m = (data && data.error && (data.error.message || data.error)) || (data && data.message) || text.slice(0, 300) || res.statusText;
      throw new Error('API 返回 ' + res.status + '：' + m);
    }
    let content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
    if (Array.isArray(content)) content = content.map(x => (x && typeof x === 'object' ? (x.text || '') : String(x || ''))).join('');
    if (typeof content !== 'string') throw new Error('API 返回格式不支持：需要 OpenAI chat/completions 兼容返回');
    return content;
  }

  app.get('/api/ai/config', (req, res) => res.json(publicAiConfig(loadAiConfig())));

  app.post('/api/ai/config', (req, res) => {
    try {
      const b = req.body || {};
      const cur = loadAiConfig();
      if (b.mode === 'api' || b.mode === 'local') cur.mode = b.mode;
      if (typeof b.baseUrl === 'string') cur.baseUrl = normalizeAiBase(b.baseUrl);
      if (typeof b.model === 'string') cur.model = b.model.trim() || AI_DEFAULT_MODEL;
      if (typeof b.apiKey === 'string' && b.apiKey.trim()) cur.apiKey = b.apiKey.trim();
      if (b.clearKey) cur.apiKey = '';
      if (cur.mode === 'api' && !cur.apiKey) {
        return res.status(400).json({ ok: false, error: '联网 Agent 需要填写 API Key' });
      }
      saveAiConfig(cur);
      res.json(publicAiConfig(cur));
    } catch (e) { res.status(400).json({ ok: false, error: 'AI 配置无效：' + errMsg(e) }); }
  });

  app.post('/api/ai/test', wrap(async (req, res) => {
    const b = req.body || {};
    const cfg = loadAiConfig();
    const baseUrl = normalizeAiBase(typeof b.baseUrl === 'string' ? b.baseUrl : cfg.baseUrl);
    const model = (typeof b.model === 'string' && b.model.trim()) ? b.model.trim() : cfg.model;
    const apiKey = (typeof b.apiKey === 'string' && b.apiKey.trim()) ? b.apiKey.trim() : cfg.apiKey;
    if (!apiKey) throw new Error('请先填写 API Key');
    const content = await aiChat({
      messages: [{ role: 'user', content: '这是连接测试。请只回复 OK。' }],
      baseUrl, apiKey, model, temperature: 0, maxTokens: 16, timeoutMs: 30000,
    });
    res.json({ ok: true, message: (content || '').trim().slice(0, 80) || '连接成功' });
  }));

  app.post('/api/ai/chat', wrap(async (req, res) => {
    const cfg = loadAiConfig();
    const b = req.body || {};
    if (!Array.isArray(b.messages) || !b.messages.length) throw new Error('缺少 messages');
    if (!cfg.apiKey) throw new Error('还没有配置 API Key；先在设置里填充并保存，或切回本地算法。');
    const content = await aiChat({
      messages: b.messages,
      baseUrl: cfg.baseUrl, apiKey: cfg.apiKey, model: cfg.model,
      temperature: Number.isFinite(b.temperature) ? b.temperature : 0.6,
      maxTokens: Number.isFinite(b.maxTokens) ? b.maxTokens : 1200,
    });
    res.json({ ok: true, content, model: cfg.model });
  }));

  // ---- 自接音乐 API (custom music provider) --------------------------------
  // Local user-owned JSON API. URL templates prove flexible for NeteaseCloudMusicApi
  // and most small music APIs; the frontend maps common response shapes here.
  // The WPF sidecar may not be allowed to write AppData; use the same writable
  // fallback pattern as the AI config (the fallback lives beside the project).
  const CUSTOM_API_FILE = pickWritableAiConfig([
    path.join(dataDir, 'custom-api.json'),
    path.join(PROJECT_ROOT, '.tidemusic-custom-api.json'),
  ]);
  const CUSTOM_API_DEFAULT = {
    enabled: false,
    name: '我的音乐 API',
    baseUrl: '',
    searchPath: '/search?keywords={q}&limit={limit}&offset={offset}',
    songPath: '/song/url/v1?id={id}&level={level}',
    lyricPath: '/lyric?id={id}',
    headers: {},
  };
  function normalizeCustomHeaders(v) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
    const out = {};
    for (const [k, val] of Object.entries(v)) {
      const key = String(k || '').trim();
      if (!key || val === undefined || val === null || val === '') continue;
      if (!/^[A-Za-z0-9_.-]+$/.test(key)) continue;
      out[key] = String(val);
    }
    return out;
  }
  function normalizeCustomApi(raw) {
    const r = raw && typeof raw === 'object' ? raw : {};
    let base = String(r.baseUrl || '').trim();
    if (base && !/^https?:\/\//i.test(base)) base = 'http://' + base;
    base = base.replace(/\/+$/, '');
    return {
      enabled: r.enabled === true,
      name: String(r.name || CUSTOM_API_DEFAULT.name).trim().slice(0, 40) || CUSTOM_API_DEFAULT.name,
      baseUrl: base,
      searchPath: String(r.searchPath || CUSTOM_API_DEFAULT.searchPath).trim() || CUSTOM_API_DEFAULT.searchPath,
      songPath: String(r.songPath || CUSTOM_API_DEFAULT.songPath).trim() || CUSTOM_API_DEFAULT.songPath,
      lyricPath: String(r.lyricPath || '').trim(),
      headers: normalizeCustomHeaders(r.headers),
    };
  }
  function loadCustomApiConfig() { return normalizeCustomApi(safeJsonFile(CUSTOM_API_FILE, {})); }
  function saveCustomApiConfig(cfg) { atomicWrite(CUSTOM_API_FILE, JSON.stringify(cfg, null, 2)); }
  function publicCustomApiConfig(cfg) {
    const active = !!(cfg.enabled && cfg.baseUrl);
    return {
      ok: true, enabled: cfg.enabled, ready: active, active,
      name: cfg.name, baseUrl: cfg.baseUrl, searchPath: cfg.searchPath, songPath: cfg.songPath,
      lyricPath: cfg.lyricPath, hasHeaders: Object.keys(cfg.headers || {}).length > 0,
    };
  }
  function customApiReady(cfg) { return !!(cfg && cfg.enabled && cfg.baseUrl && cfg.searchPath && cfg.songPath); }
  function customBuildUrl(template, vars, baseUrl) {
    const tpl = String(template || '').trim();
    let s = tpl.replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? encodeURIComponent(String(vars[k])) : m));
    if (/^https?:\/\//i.test(s)) return s;
    const base = String(baseUrl || '').replace(/\/+$/, '');
    if (!base) throw new Error('没有填写自定义 API 地址');
    return base + (s.startsWith('/') ? s : '/' + s);
  }
  async function customFetchJson(url, cfg, timeoutMs = 15000) {
    let res;
    try {
      res = await fetch(url, {
        headers: { Accept: 'application/json', 'User-Agent': 'TideMusic/2.4', ...(cfg.headers || {}) },
        signal: AbortSignal.timeout(timeoutMs), redirect: 'follow',
      });
    } catch (e) {
      throw new Error('自定义 API 连接失败：' + (e && e.name === 'TimeoutError' ? '请求超时' : errMsg(e)));
    }
    let text = ''; try { text = await res.text(); } catch {}
    let json = null; try { json = JSON.parse(text); } catch {}
    if (!res.ok) throw new Error('自定义 API 返回 ' + res.status + '：' + ((json && (json.error || json.message)) || text.slice(0, 200) || res.statusText));
    if (!json) throw new Error('自定义 API 返回的不是 JSON');
    return json;
  }
  function customFindArray(obj, depth = 0) {
    if (!obj || typeof obj !== 'object' || depth > 5) return [];
    if (Array.isArray(obj)) return obj;
    for (const k of ['items', 'results', 'songs', 'list', 'records', 'tracks', 'data']) {
      if (Array.isArray(obj[k])) return obj[k];
    }
    for (const k of ['data', 'result']) {
      const a = customFindArray(obj[k], depth + 1);
      if (a.length) return a;
    }
    return [];
  }
  function customArtistNames(raw) {
    const arr = raw.artists || raw.ar || raw.singer || raw.singers || raw.author || raw.artist;
    if (Array.isArray(arr)) return arr.map(x => (typeof x === 'string' ? x : (x && (x.name || x.title || x.nickname)))).filter(Boolean);
    if (arr && typeof arr === 'object' && arr.name) return [arr.name];
    const single = raw.artistName || raw.singerName || raw.artist_name || raw.authorName || (typeof raw.artist === 'string' ? raw.artist : '');
    return single ? [String(single)] : [];
  }
  function normalizeCustomSong(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const id = raw.id != null ? raw.id : raw.songId != null ? raw.songId : raw.songid != null ? raw.songid
      : raw.mid != null ? raw.mid : raw.songmid != null ? raw.songmid : raw.songMid != null ? raw.songMid : raw.hash;
    if (id == null || String(id) === '') return null;
    const names = customArtistNames(raw);
    const albumRaw = raw.album || raw.al || {};
    const album = typeof albumRaw === 'string' ? albumRaw : (albumRaw.name || albumRaw.title || raw.albumName || raw.albumname || '');
    const cover = raw.cover || raw.pic || raw.picUrl || raw.coverUrl || raw.pic_url || raw.picurl
      || (raw.album && raw.album.picUrl) || (raw.al && raw.al.picUrl) || (raw.album && raw.album.cover) || '';
    let dur = Number(raw.durationMs != null ? raw.durationMs : raw.duration_ms != null ? raw.duration_ms : raw.dt != null ? raw.dt : raw.duration != null ? raw.duration : raw.interval != null ? raw.interval : 0) || 0;
    if (dur > 0 && dur <= 3600) dur = Math.round(dur * 1000);
    return {
      id: 'custom:' + String(id), source: 'custom', nativeId: String(id),
      title: String(raw.title || raw.name || raw.songName || raw.songname || raw.song_name || '未知歌曲').trim(),
      artists: names.map(n => ({ id: '', name: String(n) })), artistText: names.join(' / ') || '未知歌手',
      album: String(album || ''), cover: String(cover || ''), durationMs: dur, vip: false,
    };
  }
  async function customSearch(q, page = 1, limit = 20) {
    const cfg = loadCustomApiConfig();
    if (!customApiReady(cfg)) throw new Error('还没有启用自定义音乐 API');
    const offset = (page - 1) * limit;
    const url = customBuildUrl(cfg.searchPath, { q, limit, page, offset }, cfg.baseUrl);
    const json = await customFetchJson(url, cfg);
    const list = customFindArray(json);
    return list.map(normalizeCustomSong).filter(Boolean).slice(0, limit);
  }
  function customFindAudioUrl(obj, depth = 0) {
    if (!obj || depth > 5) return '';
    if (typeof obj === 'string') return /^https?:\/\//i.test(obj) ? obj : '';
    if (Array.isArray(obj)) { for (const x of obj) { const u = customFindAudioUrl(x, depth + 1); if (u) return u; } return ''; }
    if (typeof obj === 'object') {
      for (const k of ['url', 'songUrl', 'playUrl', 'play_url', 'audioUrl', 'audio_url', 'src']) {
        if (typeof obj[k] === 'string' && /^https?:\/\//i.test(obj[k])) return obj[k];
      }
      for (const k of ['data', 'result', 'results', 'song']) {
        const u = customFindAudioUrl(obj[k], depth + 1);
        if (u) return u;
      }
    }
    return '';
  }
  async function customSongUrl(id, level) {
    const cfg = loadCustomApiConfig();
    if (!customApiReady(cfg)) throw new Error('还没有启用自定义音乐 API');
    const url = customBuildUrl(cfg.songPath, { id, level: level || 'lossless' }, cfg.baseUrl);
    const json = await customFetchJson(url, cfg);
    const out = customFindAudioUrl(json);
    if (!out) throw new Error('自定义 API 没有返回可播放的 URL');
    let meta = json && typeof json === 'object' ? json : {};
    if (Array.isArray(meta.data)) meta = meta.data[0] || {};
    else if (meta.data && typeof meta.data === 'object' && !meta.url) meta = meta.data;
    return { url: out, type: meta.type || meta.format || '', br: meta.br || meta.bitrate || 0, size: meta.size || 0, quality: meta.quality || meta.level || level || '' };
  }
  function customFindLyric(obj, depth = 0) {
    if (!obj || typeof obj !== 'object' || depth > 5) return { lrc: '', translated: '' };
    const pick = v => (typeof v === 'string' && v.includes('[') ? v : (v && typeof v === 'object' && typeof v.lyric === 'string' ? v.lyric : ''));
    const lrc = pick(obj.lrc) || pick(obj.lyric) || pick(obj.lyricText) || pick(obj.text);
    if (lrc) {
      const tr = obj.tlyric || obj.translated || obj.trans || obj.translation;
      return { lrc, translated: pick(tr) || (typeof tr === 'string' ? tr : '') };
    }
    for (const k of ['data', 'result', 'lrc', 'lyric']) {
      const got = customFindLyric(obj[k], depth + 1);
      if (got.lrc) return got;
    }
    return { lrc: '', translated: '' };
  }
  async function customLyric(id) {
    const cfg = loadCustomApiConfig();
    if (!customApiReady(cfg) || !cfg.lyricPath) return { lrc: '', translated: '' };
    const url = customBuildUrl(cfg.lyricPath, { id }, cfg.baseUrl);
    const json = await customFetchJson(url, cfg);
    return customFindLyric(json);
  }

  app.get('/api/custom-api/config', (req, res) => res.json(publicCustomApiConfig(loadCustomApiConfig())));
  app.post('/api/custom-api/config', (req, res) => {
    try {
      const b = req.body || {};
      const cur = loadCustomApiConfig();
      if (typeof b.enabled === 'boolean') cur.enabled = b.enabled;
      if (typeof b.name === 'string') cur.name = b.name.trim().slice(0, 40) || CUSTOM_API_DEFAULT.name;
      if (typeof b.baseUrl === 'string') { cur.baseUrl = b.baseUrl.trim(); if (cur.baseUrl && !/^https?:\/\//i.test(cur.baseUrl)) cur.baseUrl = 'http://' + cur.baseUrl; cur.baseUrl = cur.baseUrl.replace(/\/+$/, ''); }
      if (typeof b.searchPath === 'string') cur.searchPath = b.searchPath.trim() || cur.searchPath;
      if (typeof b.songPath === 'string') cur.songPath = b.songPath.trim() || cur.songPath;
      if (typeof b.lyricPath === 'string') cur.lyricPath = b.lyricPath.trim();
      if (b.headers && typeof b.headers === 'object') cur.headers = normalizeCustomHeaders(b.headers);
      if (b.clearHeaders) cur.headers = {};
      if (cur.enabled) {
        if (!/^https?:\/\/[^\s]+$/i.test(cur.baseUrl)) throw new Error('请填写 http(s) 开头的 API 地址');
        if (!cur.searchPath.includes('{q}')) throw new Error('搜索路径需要包含 {q} 占位符');
        if (!cur.songPath.includes('{id}')) throw new Error('取链接路径需要包含 {id} 占位符');
      }
      saveCustomApiConfig(cur);
      res.json(publicCustomApiConfig(cur));
    } catch (e) { res.status(400).json({ ok: false, error: '自定义 API 配置无效：' + errMsg(e) }); }
  });
  app.post('/api/custom-api/test', wrap(async (req, res) => {
    const cfg = loadCustomApiConfig();
    if (!customApiReady(cfg)) throw new Error('先启用并保存自定义音乐 API');
    const q = String((req.body && req.body.q) || '周杰伦').trim().slice(0, 80) || '周杰伦';
    const items = await customSearch(q, 1, 3);
    res.json({ ok: true, query: q, count: items.length, sample: items.map(t => ({ title: t.title, artistText: t.artistText, nativeId: t.nativeId })), message: items.length ? `连接成功，返回 ${items.length} 首样例` : '连接成功，但没有识别到歌曲列表（检查返回 JSON 是否包含 items/data/result）' });
  }));

  // ---- free / open music sources (tidemusic-sdk) -----------------------------
  // Audius and Openverse need no key. Jamendo needs the user's own free
  // client_id; none of these credentials are embedded in the app.
  // Openverse is opt-in because some networks (including the build machine's)
  // cannot reach it and it would otherwise slow every "all" search down.
  const FREE_SOURCE_NAMES = ['audius', 'openverse', 'jamendo'];
  const FREE_SOURCES_FILE = pickWritableAiConfig([
    path.join(dataDir, 'free-sources.json'),
    path.join(PROJECT_ROOT, '.tidemusic-free-sources.json'),
  ]);
  function normalizeFreeConfig(raw) {
    const r = raw && typeof raw === 'object' ? raw : {};
    return {
      audius: r.audius !== false,
      openverse: r.openverse === true,
      jamendoClientId: typeof r.jamendoClientId === 'string' ? r.jamendoClientId.trim().slice(0, 220) : '',
    };
  }
  function loadFreeConfig() { return normalizeFreeConfig(safeJsonFile(FREE_SOURCES_FILE, {})); }
  function saveFreeConfig(cfg) { atomicWrite(FREE_SOURCES_FILE, JSON.stringify(cfg, null, 2)); }
  function freeEnabledSources(cfg) {
    const out = [];
    if (cfg.audius) out.push('audius');
    if (cfg.openverse) out.push('openverse');
    if (cfg.jamendoClientId) out.push('jamendo');
    return out;
  }
  function publicFreeConfig(cfg) {
    return {
      ok: true,
      audius: cfg.audius,
      openverse: cfg.openverse,
      jamendoClientId: cfg.jamendoClientId,
      jamendoReady: !!cfg.jamendoClientId,
      enabled: freeEnabledSources(cfg),
    };
  }
  let freeSdkPromise = null;
  function loadFreeSdk() {
    if (!freeSdkPromise) {
      freeSdkPromise = import('tidemusic-sdk').catch((e) => {
        freeSdkPromise = null;
        throw e;
      });
    }
    return freeSdkPromise;
  }
  function makeFreeClient(sdk, cfg) {
    return new sdk.TideMusicClient({
      appName: 'TideMusic',
      jamendoClientId: cfg.jamendoClientId || '',
      timeoutMs: 12000,
    });
  }
  async function freeSearch(q, page, limit, cfg, sourcesOverride) {
    const sources = sourcesOverride && sourcesOverride.length ? sourcesOverride : freeEnabledSources(cfg);
    if (!sources.length) return { items: [], warnings: [] };
    const sdk = await loadFreeSdk();
    const got = await makeFreeClient(sdk, cfg).search(q, { sources, limit, page, timeoutMs: 12000 });
    return {
      items: got.items || [],
      warnings: (got.warnings || []).map(w => ({ source: w.source, error: w.message || String(w) })),
    };
  }
  app.get('/api/free/config', (req, res) => res.json(publicFreeConfig(loadFreeConfig())));
  app.post('/api/free/config', (req, res) => {
    try {
      const b = req.body || {};
      const cur = loadFreeConfig();
      if (typeof b.audius === 'boolean') cur.audius = b.audius;
      if (typeof b.openverse === 'boolean') cur.openverse = b.openverse;
      if (typeof b.jamendoClientId === 'string') cur.jamendoClientId = b.jamendoClientId.trim().slice(0, 220);
      saveFreeConfig(cur);
      res.json(publicFreeConfig(cur));
    } catch (e) {
      res.status(400).json({ ok: false, error: '免费音乐源配置无效：' + errMsg(e) });
    }
  });
  app.post('/api/free/test', wrap(async (req, res) => {
    const cfg = loadFreeConfig();
    if (!freeEnabledSources(cfg).length) throw new Error('还没有启用任何免费音乐源');
    const q = String((req.body && req.body.q) || 'lofi').trim().slice(0, 80) || 'lofi';
    const got = await freeSearch(q, 1, 3, cfg);
    res.json({
      ok: true,
      query: q,
      count: got.items.length,
      sample: got.items.slice(0, 3).map(t => ({ title: t.title, artistText: t.artistText, source: t.source })),
      warnings: got.warnings,
      message: got.items.length
        ? `免费源连接成功，返回 ${got.items.length} 首样例`
        : (got.warnings.length ? `接口已响应，但没有可用结果：${got.warnings.map(w => `${w.source}: ${w.error}`).join('；')}` : '连接成功，但没有返回歌曲'),
    });
  }));

  // ---- local music downloads (managed folder; no browser download UI) --------
  const _localOs = require('node:os');
  let localMusicDirMemo = '';
  function pickLocalMusicDir() {
    if (localMusicDirMemo) return localMusicDirMemo;
    const cands = [];
    const home = process.env.USERPROFILE || _localOs.homedir();
    if (home) {
      cands.push(path.join(home, 'Music', 'TideMusic'));
      cands.push(path.join(home, 'Documents', 'TideMusic'));
    }
    cands.push(path.join(PROJECT_ROOT, 'downloads'));
    for (const dir of cands) {
      try {
        fs.mkdirSync(dir, { recursive: true });
        const probe = path.join(dir, '.tide-write-test-' + process.pid);
        fs.writeFileSync(probe, 'ok');
        fs.unlinkSync(probe);
        localMusicDirMemo = dir;
        return dir;
      } catch {}
    }
    localMusicDirMemo = path.join(PROJECT_ROOT, 'downloads');
    fs.mkdirSync(localMusicDirMemo, { recursive: true });
    return localMusicDirMemo;
  }
  function localMusicMime(name) {
    const ext = path.extname(String(name || '')).toLowerCase();
    return { '.mp3': 'audio/mpeg', '.flac': 'audio/flac', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.ogg': 'audio/ogg', '.opus': 'audio/ogg' }[ext] || 'application/octet-stream';
  }
  function safeDownloadName(raw) {
    let name = path.basename(String(raw || 'music.mp3')).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[. ]+$/g, '');
    if (!name) name = 'music.mp3';
    if (!path.extname(name)) name += '.mp3';
    if (name.length > 150) { const ext = path.extname(name); name = name.slice(0, 150 - ext.length) + ext; }
    return name;
  }
  app.get('/api/local-files/dir', (req, res) => {
    try { const dir = pickLocalMusicDir(); res.json({ ok: true, dirPath: dir, dirName: path.basename(dir) }); }
    catch (e) { res.status(500).json({ ok: false, error: errMsg(e) }); }
  });
  app.post('/api/local-files/save', express.raw({ type: ['application/octet-stream', 'audio/*'], limit: '350mb' }), (req, res) => {
    try {
      if (!Buffer.isBuffer(req.body) || !req.body.length) return res.status(400).json({ ok: false, error: '空文件' });
      const dir = pickLocalMusicDir();
      const wanted = safeDownloadName(req.query.name);
      const ext = path.extname(wanted), base = path.basename(wanted, ext);
      let final = wanted, n = 1;
      while (fs.existsSync(path.join(dir, final))) final = `${base} (${n++})${ext}`;
      fs.writeFileSync(path.join(dir, final), req.body);
      res.json({ ok: true, fileName: final, dirPath: dir, size: req.body.length });
    } catch (e) { res.status(500).json({ ok: false, error: errMsg(e) }); }
  });
  app.get('/api/local-files/stream', (req, res) => {
    try {
      const name = String(req.query.name || '');
      if (!name || path.basename(name) !== name) return res.status(400).json({ ok: false, error: '无效文件名' });
      const fp = path.join(pickLocalMusicDir(), name);
      let st; try { st = fs.statSync(fp); } catch { return res.status(404).json({ ok: false, error: '本地音乐文件不存在' }); }
      if (!st.isFile()) return res.status(400).json({ ok: false, error: '不是文件' });
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Content-Type', localMusicMime(name));
      res.setHeader('Cache-Control', 'no-store');
      const range = req.headers.range;
      if (range) {
        const m = /bytes=(\d*)-(\d*)/.exec(range) || [];
        let start = m[1] ? parseInt(m[1], 10) : 0;
        let end = m[2] ? parseInt(m[2], 10) : st.size - 1;
        if (!Number.isFinite(start)) start = 0;
        if (!Number.isFinite(end) || end >= st.size) end = st.size - 1;
        if (start > end || start >= st.size) { res.status(416); res.setHeader('Content-Range', `bytes */${st.size}`); return res.end(); }
        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${end}/${st.size}`);
        res.setHeader('Content-Length', end - start + 1);
        fs.createReadStream(fp, { start, end }).pipe(res);
      } else {
        res.setHeader('Content-Length', st.size);
        fs.createReadStream(fp).pipe(res);
      }
    } catch (e) { if (!res.headersSent) res.status(500).json({ ok: false, error: errMsg(e) }); else { try { res.destroy(); } catch {} } }
  });
  app.delete('/api/local-files/delete', (req, res) => {
    try {
      const name = String(req.query.name || '');
      if (!name || path.basename(name) !== name) return res.status(400).json({ ok: false, error: '无效文件名' });
      const fp = path.join(pickLocalMusicDir(), name);
      try { fs.unlinkSync(fp); } catch {}
      res.json({ ok: true });
    } catch (e) { res.status(500).json({ ok: false, error: errMsg(e) }); }
  });

  // ---- 自由探索 (Free Explore) ---------------------------------------------
  // AI is used only as a tagger for a single song (or a small candidate batch).
  // Candidate selection itself is deterministic: same artist / decade / AI tag.
  const EXPLORE_TAG_VERSION = 2;
  const exploreTagsFile = path.join(dataDir, 'explore-tags.json');
  let exploreTagsCache = safeJsonFile(exploreTagsFile, {});
  let exploreTagsSaveTimer = null;
  function exploreSaveTagsSoon() {
    if (exploreTagsSaveTimer) return;
    exploreTagsSaveTimer = setTimeout(() => {
      exploreTagsSaveTimer = null;
      try { atomicWrite(exploreTagsFile, JSON.stringify(exploreTagsCache)); } catch {}
    }, 700);
  }
  function exploreTrackKey(track) {
    const source = track && track.source === 'qq' ? 'qq' : 'netease';
    let id = String((track && (track.nativeId || track.id)) || '');
    id = id.replace(/^(ne|qq):/i, '');
    return source + ':' + id;
  }
  function exploreCleanTrack(raw) {
    const t = raw && typeof raw === 'object' ? raw : {};
    const source = t.source === 'qq' ? 'qq' : (t.source === 'netease' ? 'netease' : '');
    let nativeId = String(t.nativeId || t.id || '').replace(/^(ne|qq):/i, '');
    if (!source || !nativeId) return null;
    const artists = Array.isArray(t.artists)
      ? t.artists.map(a => ({ id: a && a.id != null ? String(a.id) : '', name: String((a && a.name) || '').trim() })).filter(a => a.name)
      : [];
    const artistText = String(t.artistText || artists.map(a => a.name).join(' / ') || '').trim();
    const year = Number.isFinite(Number(t.year)) ? Number(t.year) : undefined;
    return {
      id: source === 'netease' ? `ne:${nativeId}` : `qq:${nativeId}`,
      source, nativeId,
      title: String(t.title || '未知歌曲').trim(),
      artists, artistText: artistText || '未知歌手',
      album: String(t.album || '').trim(),
      cover: String(t.cover || ''),
      durationMs: Number(t.durationMs) || 0,
      year,
      free: !!t.free, vip: !!t.vip,
    };
  }
  function exploreStrArr(v, max = 2) {
    const arr = Array.isArray(v) ? v : (typeof v === 'string' ? [v] : []);
    const out = [];
    for (const x of arr) {
      const s = String(x == null ? '' : x).trim();
      if (s && s.length <= 28 && !out.includes(s)) out.push(s);
      if (out.length >= max) break;
    }
    return out;
  }
  function exploreNormalizeTags(raw) {
    const r = raw && typeof raw === 'object' ? raw : {};
    const gAlias = { 'ACG/动漫':'ACG','动漫':'ACG','二次元':'ACG','动画':'ACG','anime':'ACG','Anime':'ACG','J-Pop':'流行','JPOP':'流行','JPOP':'流行','R&B':'R&B/灵魂','节奏布鲁斯':'R&B/灵魂','OST':'原声/影视','原声':'原声/影视','纯音乐':'器乐/纯音乐','轻音乐':'器乐/纯音乐' };
    const lAlias = { '中文':'华语','国语':'华语','普通话':'华语','Japanese':'日语','Korean':'韩语','English':'英语','英文':'英语','instrumental':'纯音乐','Instrumental':'纯音乐' };
    const rAlias = { 'China':'中国内地','中国':'中国内地','Japan':'日本','Korea':'韩国','South Korea':'韩国','USA':'美国','United States':'美国','UK':'英国','England':'英国','Taiwan':'中国台湾','Hong Kong':'中国香港' };
    const mAlias = { '治愈系':'治愈','兴奋':'燃','激动':'燃','放松':'平静' };
    const cv = (k, alias, max) => exploreStrArr(r[k], max + 1).map(s => alias[s] || s).filter(Boolean).slice(0, max);
    return {
      genres: cv('genres', gAlias, 2),
      languages: cv('languages', lAlias, 1),
      regions: cv('regions', rAlias, 1),
      moods: cv('moods', mAlias, 2),
    };
  }
  function exploreGuessLanguage(track) {
    const s = `${track?.title || ''} ${track?.artistText || ''}`;
    if (/[\u3040-\u30ff]/.test(s)) return '日语';
    if (/[\uac00-\ud7af]/.test(s)) return '韩语';
    if (/[\u4e00-\u9fff]/.test(s)) return '华语';
    if (/[A-Za-z]/.test(s)) return '英语';
    return '';
  }
  function exploreFallbackTags(track) {
    const l = exploreGuessLanguage(track);
    return { genres: [], languages: l ? [l] : [], regions: [], moods: [] };
  }
  function exploreDecade(year) {
    const y = Number(year);
    if (!Number.isFinite(y) || y < 1900 || y > 2100) return '';
    return `${Math.floor(y / 10) * 10}s`;
  }
  function exploreParseJson(text) {
    let s = String(text || '').trim();
    s = s.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
    const a = s.indexOf('{'); const b = s.lastIndexOf('}');
    if (a >= 0 && b > a) s = s.slice(a, b + 1);
    return JSON.parse(s);
  }
  const EXPLORE_TAG_RULES = [
    '你是「听潮 TideMusic」自由探索的标签助手。只给一首歌贴标签，绝不推荐歌曲、不生成歌单。',
    '只输出一个 JSON 对象，不要 markdown、不要解释：',
    '{"genres":["主曲风"],"languages":["主语言"],"regions":["歌手主要国家或地区"],"moods":["主要情绪"]}',
    'genres 从这些里选 1 个（确有把握可 2 个）：流行、摇滚、电子、民谣、说唱、R&B/灵魂、爵士、古典、金属、乡村、拉丁、雷鬼、ACG、原声/影视、器乐/纯音乐、其他。',
    'ACG 专指动画、漫画、游戏、二次元相关音乐，不要写“二次元”。',
    'languages 从这些里选 1 个：华语、粤语、日语、韩语、英语、小语种、纯音乐。纯音乐优先“纯音乐”。',
    'regions 选 1 个：中国内地、中国香港、中国台湾、日本、韩国、美国、英国、欧洲其他、东南亚、其他。表示歌手/乐队出身或主要活动地区；不确定就 []。',
    'moods 从这些里选 1–2 个：治愈、温暖、浪漫、快乐、燃、平静、忧郁、孤独、怀旧、暗黑、神秘。',
    '不知道或没把握的字段用 []，不要编造。只返回这四个字段。',
  ].join('\n');
  async function exploreLyricExcerpt(track) {
    try {
      let text = '';
      if (track.source === 'netease') {
        const r = await ncm.lyric({ id: track.nativeId, cookie: auth.netease.cookie || '' });
        text = ((r.body || {}).lrc || {}).lyric || '';
      } else {
        const r = await qqFetch(`/getLyric?songmid=${encodeURIComponent(track.nativeId)}&trans=0`);
        const d = (r.json && (r.json.response || r.json.data || r.json)) || {};
        text = d.lyric || d.lyrics || d.lrc || '';
      }
      return String(text).replace(/\[[^\]]*\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 420);
    } catch { return ''; }
  }
  async function exploreGetTags(track, opts = {}) {
    const key = exploreTrackKey(track);
    const hit = exploreTagsCache[key];
    if (!opts.force && hit && hit.v === EXPLORE_TAG_VERSION && hit.tags) {
      return { tags: exploreNormalizeTags(hit.tags), source: hit.source || 'ai', cached: true, model: hit.model || '' };
    }
    const cfg = loadAiConfig();
    if (!cfg.apiKey) {
      return { tags: exploreFallbackTags(track), source: 'heuristic', warning: '还没配置 AI Key：只保留歌手、年代和可判断的语言。' };
    }
    try {
      const lyricExcerpt = await exploreLyricExcerpt(track);
      const content = await aiChat({
        messages: [
          { role: 'system', content: EXPLORE_TAG_RULES },
          { role: 'user', content: JSON.stringify({ title: track.title, artists: track.artistText, album: track.album || '', year: track.year || null, lyricExcerpt }) },
        ],
        baseUrl: cfg.baseUrl, apiKey: cfg.apiKey, model: cfg.model,
        temperature: 0.1, maxTokens: 500, timeoutMs: 45000,
      });
      const raw = exploreParseJson(content);
      const tags = exploreNormalizeTags(raw);
      if (!tags.genres.length && !tags.languages.length && !tags.regions.length && !tags.moods.length) {
        throw new Error('AI 没有返回有效标签');
      }
      exploreTagsCache[key] = { v: EXPLORE_TAG_VERSION, tags, at: Date.now(), model: cfg.model, source: 'ai' };
      exploreSaveTagsSoon();
      return { tags, source: 'ai', cached: false, model: cfg.model };
    } catch (e) {
      return { tags: exploreFallbackTags(track), source: 'heuristic', warning: 'AI 标签失败：' + errMsg(e) };
    }
  }

  function exploreShuffle(list, seed) {
    const out = list.slice();
    let a = (Number(seed) || Date.now()) >>> 0;
    const rnd = () => {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }
  async function exploreSearch(source, keyword, limit = 30) {
    if (!keyword) return [];
    try {
      if (source === 'netease') {
        const r = await ncm.cloudsearch({ keywords: keyword, type: 1, limit, offset: 0, cookie: auth.netease.cookie || '' });
        return ((((r.body || {}).result) || {}).songs || []).map(normalizeNetEaseSong).filter(Boolean);
      }
      const r = await qqFetch(`/search?keyword=${encodeURIComponent(keyword)}&type=song&page=1&limit=${limit}`);
      if (r.status !== 200) return [];
      return (r.json.items || []).map(normalizeQQSong).filter(Boolean);
    } catch { return []; }
  }
  async function exploreSimiPool(track) {
    if (track.source !== 'netease') return [];
    try {
      const r = await ncm.simi_song({ id: track.nativeId, limit: 60, cookie: auth.netease.cookie || '' });
      return ((r.body || {}).songs || []).map(normalizeNetEaseSong).filter(Boolean);
    } catch { return []; }
  }
  function exploreTerms(track, kind, value, tags) {
    const lang = (tags?.languages || [])[0] || '';
    const genre = (tags?.genres || [])[0] || '';
    if (kind === 'artist') return [value];
    if (kind === 'decade') return [`${value} ${lang} ${genre}`.trim(), `${value} 歌曲`];
    if (kind === 'genre') return [`${value} ${lang}`.trim(), value === 'ACG' ? 'ACG 动画 游戏 音乐' : value];
    if (kind === 'language') return [`${value} ${genre}`.trim(), `${value} 歌曲`];
    if (kind === 'region') return [`${value} ${genre}`.trim(), `${value} 歌手`];
    if (kind === 'mood') return [`${value} ${lang} ${genre}`.trim()];
    return [];
  }
  function exploreNormalizeName(s) { return String(s || '').trim().toLowerCase(); }
  function exploreDeterministicMatch(track, kind, value) {
    if (kind === 'artist') {
      const want = exploreNormalizeName(value);
      return (track.artists || []).some(a => exploreNormalizeName(a && a.name) === want);
    }
    if (kind === 'decade') return exploreDecade(track.year) === value;
    return false;
  }
  function exploreTagMatch(tags, kind, value) {
    const want = exploreNormalizeName(value);
    const arr = kind === 'genre' ? tags?.genres : kind === 'language' ? tags?.languages : kind === 'region' ? tags?.regions : kind === 'mood' ? tags?.moods : [];
    return Array.isArray(arr) && arr.some(x => exploreNormalizeName(x) === want);
  }
  async function exploreBatchClassify(tracks) {
    const need = tracks.filter(t => {
      const h = exploreTagsCache[exploreTrackKey(t)];
      return !(h && h.v === EXPLORE_TAG_VERSION && h.tags);
    }).slice(0, 18);
    if (!need.length) return;
    const cfg = loadAiConfig();
    if (!cfg.apiKey) return;
    try {
      const content = await aiChat({
        messages: [
          { role: 'system', content: EXPLORE_TAG_RULES + '\n这次给你多首歌，请逐首独立标注。只输出 {"items":[{"index":0,"genres":[],"languages":[],"regions":[],"moods":[]},...]}，index 必须对应输入 items 的 index，覆盖全部歌曲，不要解释。' },
          { role: 'user', content: JSON.stringify({ items: need.map((t, i) => ({ index: i, title: t.title, artists: t.artistText, album: t.album || '', year: t.year || null })) }) },
        ],
        baseUrl: cfg.baseUrl, apiKey: cfg.apiKey, model: cfg.model,
        temperature: 0.1, maxTokens: Math.min(3600, 300 + need.length * 90), timeoutMs: 60000,
      });
      const obj = exploreParseJson(content);
      const arr = Array.isArray(obj.items) ? obj.items : [];
      for (const it of arr) {
        const idx = Number(it && it.index);
        if (!Number.isInteger(idx) || idx < 0 || idx >= need.length) continue;
        const tags = exploreNormalizeTags(it);
        exploreTagsCache[exploreTrackKey(need[idx])] = { v: EXPLORE_TAG_VERSION, tags, at: Date.now(), model: cfg.model, source: 'ai' };
      }
      exploreSaveTagsSoon();
    } catch {}
  }
  app.post('/api/explore/tags', wrap(async (req, res) => {
    const track = exploreCleanTrack(req.body && req.body.track);
    if (!track) return res.status(400).json({ ok: false, error: '缺少歌曲信息' });
    const r = await exploreGetTags(track, { force: !!req.body.force });
    res.json({ ok: true, tags: r.tags, source: r.source, cached: !!r.cached, warning: r.warning || '', decade: exploreDecade(track.year), model: r.model || '' });
  }));
  app.post('/api/explore/branch', wrap(async (req, res) => {
    const track = exploreCleanTrack(req.body && req.body.track);
    const kind = String((req.body && req.body.kind) || '');
    const value = String((req.body && req.body.value) || '').trim();
    const limit = Math.min(8, Math.max(1, Number(req.body && req.body.limit) || 6));
    const seed = Number(req.body && req.body.seed) || Date.now();
    if (!track || !value) return res.status(400).json({ ok: false, error: '缺少探索参数' });
    if (!['artist', 'decade', 'genre', 'language', 'region', 'mood'].includes(kind)) {
      return res.status(400).json({ ok: false, error: '未知指标' });
    }
    const tagRes = await exploreGetTags(track);
    const tags = tagRes.tags || {};
    const exclude = new Set((Array.isArray(req.body.exclude) ? req.body.exclude : []).map(String));
    exclude.add(track.id);
    const pool = [];
    const seen = new Set();
    const add = (arr) => {
      for (const t of arr || []) {
        if (!t || !t.id || seen.has(t.id) || exclude.has(t.id)) continue;
        if (t.source !== track.source) continue;
        seen.add(t.id); pool.push(t);
      }
    };
    add(await exploreSimiPool(track));
    const terms = [...new Set(exploreTerms(track, kind, value, tags).map(s => s.trim()).filter(Boolean))].slice(0, 2);
    for (const term of terms) add(await exploreSearch(track.source, term, 30));

    const shuffled = exploreShuffle(pool, seed);
    let matched = [];
    if (kind === 'artist' || kind === 'decade') {
      matched = shuffled.filter(t => exploreDeterministicMatch(t, kind, value));
    } else {
      const sample = shuffled.slice(0, 24);
      await exploreBatchClassify(sample);
      matched = shuffled.filter(t => {
        const hit = exploreTagsCache[exploreTrackKey(t)];
        return hit && hit.v === EXPLORE_TAG_VERSION && exploreTagMatch(hit.tags || exploreNormalizeTags(hit.tags), kind, value);
      });
    }
    const items = matched.slice(0, limit);
    res.json({ ok: true, items, kind, value, matched: matched.length, pool: pool.length, tags, warning: tagRes.warning || '' });
  }));

  // ---- render mode: quality (GPU default) vs memory (software rendering) ----
  const renderModeFile = path.join(PROJECT_ROOT, '.tidemusic-render-mode.json');
  function readRenderMode() {
    try {
      const r = safeJsonFile(renderModeFile, {});
      return r && r.mode === 'memory' ? 'memory' : 'quality';
    } catch { return 'quality'; }
  }
  app.get('/api/render-mode', (req, res) => res.json({ ok: true, mode: readRenderMode() }));
  app.post('/api/render-mode', (req, res) => {
    try {
      const mode = req.body && req.body.mode === 'memory' ? 'memory' : 'quality';
      atomicWrite(renderModeFile, JSON.stringify({ mode }, null, 2));
      res.json({ ok: true, mode, restartRequired: true });
    } catch (e) { res.status(500).json({ ok: false, error: errMsg(e) }); }
  });

  // The shell can render before the heavy music libraries have loaded. Only
  // API calls that actually need ncm/QQ wait for the shared init promise.
  app.use((req, res, next) => {
    if (!req.path.startsWith('/api/')) return next();
    if (req.path === '/api/state' && req.query.verify !== '1') return next();
    initMusicApis().then(() => next()).catch(e => {
      if (!res.headersSent) res.status(503).json({ ok: false, error: '音乐服务尚未就绪：' + errMsg(e) });
    });
  });

  app.get('/api/state', wrap(async (req, res) => {
    if (req.query.verify === '1') {
      if (auth.netease.cookie) {
        const p = await fetchNeProfile();
        if (p) auth.netease.profile = p;
      }
      if (auth.qq.token) {
        const p = await fetchQqProfile();
        if (p) auth.qq.profile = p;
      }
    }
    res.json(sourceState());
  }));

  // ---- NetEase QR login ---------------------------------------------------
  app.get('/api/qr/netease', wrap(async (req, res) => {
    const kr = await ncm.login_qr_key({ timestamp: Date.now() });
    if (!kr.body || kr.body.code !== 200 || !kr.body.data) throw new Error('网易云二维码 key 获取失败');
    const key = kr.body.data.unikey;
    const cr = await ncm.login_qr_create({ key, qrimg: true, timestamp: Date.now() });
    const img = cr.body && cr.body.data && cr.body.data.qrimg;
    if (!img) throw new Error('网易云二维码图片生成失败');
    res.json({ ok: true, source: 'netease', key, img, url: (cr.body.data && cr.body.data.qrurl) || '' });
  }));

  app.get('/api/qr/netease/check', wrap(async (req, res) => {
    const key = String(req.query.key || '');
    if (!key) return res.status(400).json({ ok: false, error: '缺少 key' });
    const r = await ncm.login_qr_check({ key, timestamp: Date.now() });
    const b = r.body || {};
    const code = Number(b.code);
    if (code === 803) {
      const cookie = cookieArrayToHeader(r.cookie) || String(b.cookie || '');
      if (!cookie) throw new Error('扫码成功但网易云没有返回 Cookie');
      auth.netease.cookie = cookie;
      const st = await ncm.login_status({ cookie, timestamp: Date.now() });
      const d = (st.body && st.body.data) || {};
      const profile = parseNeProfile(d.profile) || null;
      auth.netease.profile = profile;
      auth.netease.updatedAt = Date.now();
      saveAuth();
      return res.json({ ok: true, status: 'authorized', profile });
    }
    if (code === 800) return res.json({ ok: true, status: 'expired', message: b.message || '二维码已过期' });
    if (code === 802) return res.json({ ok: true, status: 'scanned', message: b.message || '已扫码，请在手机上确认' });
    if (code === 801) return res.json({ ok: true, status: 'waiting', message: b.message || '等待扫码' });
    return res.json({ ok: true, status: 'waiting', message: b.message || '处理中', code });
  }));

  // ---- QQ QR login --------------------------------------------------------
  const QQ_CHANNELS = new Set(['qqmusic', 'qq', 'wechat']);
  app.get('/api/qr/qq', wrap(async (req, res) => {
    const channel = QQ_CHANNELS.has(String(req.query.channel)) ? String(req.query.channel) : 'qqmusic';
    const kr = await qqFetch(`/login/qr/key?channel=${encodeURIComponent(channel)}`);
    if (kr.status !== 200 || !kr.json || kr.json.code !== 200 || !kr.json.data || !kr.json.data.unikey) {
      throw new Error(qqErrorText(kr.json, 'QQ 音乐二维码 key 获取失败'));
    }
    const key = kr.json.data.unikey;
    const cr = await qqFetch(`/login/qr/create?key=${encodeURIComponent(key)}`);
    if (cr.status !== 200 || !cr.json || cr.json.code !== 200 || !cr.json.data || !cr.json.data.qrimg) {
      throw new Error(qqErrorText(cr.json, 'QQ 音乐二维码图片生成失败'));
    }
    res.json({ ok: true, source: 'qq', channel, key, img: cr.json.data.qrimg, url: cr.json.data.qrurl || '' });
  }));

  app.get('/api/qr/qq/check', wrap(async (req, res) => {
    const key = String(req.query.key || '');
    if (!key) return res.status(400).json({ ok: false, error: '缺少 key' });
    const r = await qqFetch(`/login/qr/check?key=${encodeURIComponent(key)}`);
    const j = r.json || {};
    const code = Number(j.code);
    if (code === 803) {
      let token = auth.qq.token || '';
      if (!token) {
        const c = j.cookie ? /qqmusic_session=([^;]+)/.exec(String(j.cookie)) : null;
        if (c) token = c[1];
      }
      if (!token) throw new Error('QQ 音乐扫码成功但没拿到会话令牌');
      auth.qq.token = token;
      const prof = await fetchQqProfile();
      auth.qq.profile = prof || null;
      auth.qq.updatedAt = Date.now();
      saveAuth();
      return res.json({ ok: true, status: 'authorized', profile: prof });
    }
    if (code === 800) return res.json({ ok: true, status: 'expired', message: j.message || '二维码已过期', failureHint: j.failureHint || '' });
    if (code === 802) return res.json({ ok: true, status: 'scanned', message: j.message || '已扫码，请在手机上确认' });
    if (code === 801) return res.json({ ok: true, status: 'waiting', message: j.message || '等待扫码' });
    return res.json({ ok: true, status: 'waiting', message: j.message || '处理中', code });
  }));

  app.post('/api/logout/:source', wrap(async (req, res) => {
    const s = req.params.source;
    if (s === 'netease') {
      auth.netease = {};
      saveAuth();
      return res.json({ ok: true });
    }
    if (s === 'qq') {
      try { await qqFetch('/logout'); } catch {}
      auth.qq = {};
      saveAuth();
      return res.json({ ok: true });
    }
    res.status(400).json({ ok: false, error: '未知音乐源' });
  }));

  // ---- playlists ----------------------------------------------------------
  app.get('/api/playlists', wrap(async (req, res) => {
    const source = String(req.query.source || '');
    if (source === 'netease') {
      if (!auth.netease.cookie) return res.status(401).json({ ok: false, error: '请先连接网易云音乐' });
      if (!auth.netease.profile || !auth.netease.profile.uid) {
        const p = await fetchNeProfile();
        if (p) { auth.netease.profile = p; saveAuth(); }
      }
      const uid = auth.netease.profile && auth.netease.profile.uid;
      if (!uid) return res.status(401).json({ ok: false, error: '网易云登录状态已失效，请重新扫码连接' });
      const r = await ncm.user_playlist({ uid, limit: 1000, offset: 0, cookie: auth.netease.cookie });
      const list = (r.body && r.body.playlist) || [];
      return res.json({ ok: true, source: 'netease', items: list.map(p => normalizePlaylist('netease', p)).filter(Boolean) });
    }
    if (source === 'qq') {
      if (!auth.qq.token) return res.status(401).json({ ok: false, error: '请先连接 QQ 音乐' });
      const r = await qqFetch('/user/playlist?playCount=0');
      if (r.status === 401) return res.status(401).json({ ok: false, error: 'QQ 音乐登录状态已失效，请重新扫码连接' });
      if (r.status !== 200) throw new Error(qqErrorText(r.json, '获取 QQ 音乐歌单失败'));
      const raw = (r.json && (r.json.playlist || (r.json.data && (r.json.data.playlist || r.json.data.list || r.json.data)))) || [];
      const list = Array.isArray(raw) ? raw : (raw.playlist || raw.list || []);
      // Remember the raw shape for the detail route, without writing any credentials.
      const norm = list.map(p => normalizePlaylist('qq', p)).filter(Boolean);
      return res.json({ ok: true, source: 'qq', items: norm });
    }
    res.status(400).json({ ok: false, error: '未知音乐源' });
  }));

  // These extract song arrays from the varying QQ payloads.
  function qqSongsFromPayload(j) {
    if (!j) return [];
    if (Array.isArray(j)) return j;
    const candidates = [];
    if (Array.isArray(j.songs)) candidates.push(j.songs);
    if (Array.isArray(j.songlist)) candidates.push(j.songlist);
    if (j.data) {
      if (Array.isArray(j.data.songs)) candidates.push(j.data.songs);
      if (Array.isArray(j.data.songlist)) candidates.push(j.data.songlist);
      if (Array.isArray(j.data.list)) candidates.push(j.data.list);
      if (Array.isArray(j.data.songList)) candidates.push(j.data.songList);
    }
    if (j.response && Array.isArray(j.response.cdlist)) {
      for (const cd of j.response.cdlist) if (Array.isArray(cd.songlist)) candidates.push(cd.songlist);
    }
    if (j.cdlist) for (const cd of j.cdlist) if (Array.isArray(cd.songlist)) candidates.push(cd.songlist);
    return candidates.find(a => a.length) || [];
  }

  async function fetchQQPlaylistTracks(pl) {
    const tries = [];
    if (pl.kind === 'liked') tries.push('/user/liked-songs');
    if (pl.kind === 'qq_created') tries.push(`/user/playlist-detail?tid=${encodeURIComponent(pl.tid || pl.id)}`);
    if (pl.kind === 'qq_collected' || !tries.length) tries.push(`/getSongListDetail?disstid=${encodeURIComponent(pl.id)}`);
    if (pl.kind !== 'qq_collected') tries.push(`/getSongListDetail?disstid=${encodeURIComponent(pl.id)}`);
    let lastErr = null;
    for (const p of tries) {
      try {
        const r = await qqFetch(p);
        if (r.status !== 200) { lastErr = qqErrorText(r.json, '读取 QQ 歌单失败'); continue; }
        const songs = qqSongsFromPayload(r.json);
        if (songs.length) return songs;
      } catch (e) { lastErr = errMsg(e); }
    }
    if (lastErr) throw new Error(lastErr);
    return [];
  }

  app.get('/api/playlist', wrap(async (req, res) => {
    const source = String(req.query.source || '');
    const id = String(req.query.id || '');
    if (!id) return res.status(400).json({ ok: false, error: '缺少歌单 id' });
    if (source === 'netease') {
      if (!auth.netease.cookie) return res.status(401).json({ ok: false, error: '请先连接网易云音乐' });
      // Enhanced API: playlist_tracks is a WRITE operation (add/remove). Reading a
      // playlist's songs must use playlist_track_all (track ids -> batch song detail).
      const r = await ncm.playlist_track_all({ id, limit: 1000, offset: 0, cookie: auth.netease.cookie });
      if (r.body && r.body.code !== 200) throw new Error(r.body.message || '读取网易云歌单失败');
      const songs = (r.body && r.body.songs) || [];
      return res.json({ ok: true, source, items: songs.map(normalizeNetEaseSong).filter(Boolean) });
    }
    if (source === 'qq') {
      if (!auth.qq.token) return res.status(401).json({ ok: false, error: '请先连接 QQ 音乐' });
      const pl = {
        id,
        tid: String(req.query.tid || ''),
        kind: String(req.query.kind || ''),
      };
      const songs = await fetchQQPlaylistTracks(pl);
      return res.json({ ok: true, source, items: songs.map(normalizeQQSong).filter(Boolean) });
    }
    res.status(400).json({ ok: false, error: '未知音乐源' });
  }));

  // ---- search -------------------------------------------------------------
  app.get('/api/search', wrap(async (req, res) => {
    const q = String(req.query.q || '').trim();
    const src = String(req.query.source || 'all');
    const limit = Math.min(30, Math.max(1, Number(req.query.limit) || 20));
    const page = Math.max(1, Number(req.query.page) || 1);
    if (!q) return res.json({ ok: true, items: [], warnings: [] });
    const tasks = [];
    let neItems = [], qqItems = [], customItems = [], freeItems = [], freeWarnings = [];
    if (src === 'all' || src === 'netease') {
      const offset = (page - 1) * limit;
      tasks.push((async () => {
        try {
          const r = await ncm.cloudsearch({ keywords: q, type: 1, limit, offset, cookie: auth.netease.cookie || '' });
          const songs = (((r.body || {}).result) || {}).songs || [];
          neItems = songs.map(normalizeNetEaseSong).filter(Boolean);
        } catch (e) {
          return { source: 'netease', error: errMsg(e) };
        }
      })());
    }
    if (src === 'all' || src === 'qq') {
      tasks.push((async () => {
        try {
          const r = await qqFetch(`/search?keyword=${encodeURIComponent(q)}&type=song&page=${page}&limit=${limit}`);
          if (r.status !== 200) throw new Error(qqErrorText(r.json, 'QQ 音乐搜索失败'));
          qqItems = (r.json.items || []).map(normalizeQQSong).filter(Boolean);
        } catch (e) {
          return { source: 'qq', error: errMsg(e) };
        }
      })());
    }
    if (src === 'custom') {
      if (!customApiReady(loadCustomApiConfig())) return res.status(400).json({ ok: false, error: '自定义音乐 API 还没有启用' });
      tasks.push((async () => {
        try { customItems = await customSearch(q, page, limit); }
        catch (e) { return { source: 'custom', error: errMsg(e) }; }
      })());
    } else if (src === 'all' && customApiReady(loadCustomApiConfig())) {
      tasks.push((async () => {
        try { customItems = await customSearch(q, page, limit); }
        catch (e) { return { source: 'custom', error: errMsg(e) }; }
      })());
    }
    if (src === 'all' || src === 'free' || FREE_SOURCE_NAMES.includes(src)) {
      tasks.push((async () => {
        try {
          const cfg = loadFreeConfig();
          const chosen = FREE_SOURCE_NAMES.includes(src) ? [src] : freeEnabledSources(cfg);
          if (!chosen.length) return;
          const got = await freeSearch(q, page, limit, cfg, chosen);
          freeItems = got.items || [];
          freeWarnings = got.warnings || [];
        } catch (e) {
          return { source: 'free', error: errMsg(e) };
        }
      })());
    }
    const warnings = (await Promise.all(tasks)).filter(Boolean).concat(freeWarnings);
    let items;
    if (src === 'qq') items = qqItems;
    else if (src === 'netease') items = neItems;
    else if (src === 'custom') items = customItems;
    else if (src === 'free' || FREE_SOURCE_NAMES.includes(src)) items = freeItems;
    else items = [...neItems, ...qqItems, ...customItems, ...freeItems];
    res.json({ ok: true, items, warnings });
  }));

  // ---- artist detail ------------------------------------------------------
  function songsByArtistName(list, source, name) {
    const want = String(name || '').trim().toLowerCase();
    if (!want) return [];
    if (source === 'netease') {
      return list.filter(s => (s.ar || s.artists || []).some(a => String(a.name || '').trim().toLowerCase() === want));
    }
    return list.filter(s => (s.singer || s.singers || []).some(a => String(a.name || a.title || '').trim().toLowerCase() === want));
  }

  app.get('/api/artist', wrap(async (req, res) => {
    const name = String(req.query.name || '').trim();
    const source = String(req.query.source || '');
    const id = String(req.query.id || '');
    const offset = Math.max(0, Number.parseInt(String(req.query.offset || '0'), 10) || 0);
    const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit || '100'), 10) || 100));
    const firstPage = offset === 0;
    const skipOther = req.query.skipOther === '1';
    if (!name) return res.status(400).json({ ok: false, error: '缺少歌手名' });

    const out = {
      ok: true, name, source, id,
      items: [],
      counts: { netease: 0, qq: 0 },
      totals: { netease: null, qq: null },
      more: { netease: false, qq: false },
      warnings: [],
    };
    const add = (normalized) => {
      if (!normalized) return;
      out.items.push(normalized);
      out.counts[normalized.source] = (out.counts[normalized.source] || 0) + 1;
    };

    // Primary source: use the artist id we already have from the track.
    if (source === 'netease' && id) {
      try {
        const r = await ncm.artist_songs({ id, limit, offset, cookie: auth.netease.cookie || '' });
        const body = r.body || {};
        if (body.code !== 200) throw new Error(body.message || '网易云歌手详情获取失败');
        (body.songs || []).forEach(s => add(normalizeNetEaseSong(s)));
        out.totals.netease = body.total != null ? body.total : out.counts.netease;
        out.more.netease = body.more != null ? !!body.more : (out.totals.netease > offset + (body.songs || []).length);
      } catch (e) { out.warnings.push(`网易云歌手页：${errMsg(e)}`); }
    }
    if (source === 'qq' && id) {
      try {
        const qlimit = Math.min(30, limit);
        const r = await qqFetch(`/singer/songs?mid=${encodeURIComponent(id)}&offset=${offset}&limit=${qlimit}`);
        const j = r.json || {};
        if (j.code !== 200) throw new Error(qqErrorText(j, 'QQ 音乐歌手歌曲获取失败'));
        const list = j.songs || [];
        list.forEach(s => add(normalizeQQSong(s)));
        out.totals.qq = j.total != null ? j.total : list.length;
        out.more.qq = j.more != null ? !!j.more : (out.totals.qq > offset + list.length);
      } catch (e) { out.warnings.push(`QQ 音乐歌手页：${errMsg(e)}`); }
    }

    // Other source (or fallback when the primary produced nothing): name search.
    if (firstPage && !skipOther && !out.counts.netease && source !== 'netease') {
      try {
        const r = await ncm.cloudsearch({ keywords: name, type: 1, limit: 30, offset: 0, cookie: auth.netease.cookie || '' });
        const songs = ((((r.body || {}).result) || {}).songs) || [];
        const hits = songsByArtistName(songs, 'netease', name);
        hits.forEach(s => add(normalizeNetEaseSong(s)));
        if (!out.totals.netease) out.totals.netease = hits.length;
      } catch (e) { out.warnings.push(`网易云搜索：${errMsg(e)}`); }
    }
    if (firstPage && !skipOther && !out.counts.qq && source !== 'qq') {
      try {
        const r = await qqFetch(`/search?keyword=${encodeURIComponent(name)}&type=song&page=1&limit=30`);
        const songs = (r.json && r.json.items) || [];
        const hits = songsByArtistName(songs, 'qq', name);
        hits.forEach(s => add(normalizeQQSong(s)));
        if (!out.totals.qq) out.totals.qq = hits.length;
      } catch (e) { out.warnings.push(`QQ 音乐搜索：${errMsg(e)}`); }
    }

    // If the caller had no id or the id lookup produced zero, search the primary source too.
    if (firstPage && source === 'netease' && !out.counts.netease) {
      try {
        const r = await ncm.cloudsearch({ keywords: name, type: 1, limit: 30, offset: 0, cookie: auth.netease.cookie || '' });
        const songs = ((((r.body || {}).result) || {}).songs) || [];
        songsByArtistName(songs, 'netease', name).forEach(s => add(normalizeNetEaseSong(s)));
        out.totals.netease = out.totals.netease || out.counts.netease;
      } catch (e) { out.warnings.push(`网易云搜索：${errMsg(e)}`); }
    }
    if (firstPage && source === 'qq' && !out.counts.qq) {
      try {
        const r = await qqFetch(`/search?keyword=${encodeURIComponent(name)}&type=song&page=1&limit=30`);
        songsByArtistName((r.json && r.json.items) || [], 'qq', name).forEach(s => add(normalizeQQSong(s)));
        out.totals.qq = out.totals.qq || out.counts.qq;
      } catch (e) { out.warnings.push(`QQ 音乐搜索：${errMsg(e)}`); }
    }

    // De-duplicate defensively (same source id twice).
    const seen = new Set();
    out.items = out.items.filter(t => t && !seen.has(t.id) && seen.add(t.id));
    out.counts.netease = out.items.filter(t => t.source === 'netease').length;
    out.counts.qq = out.items.filter(t => t.source === 'qq').length;
    // Name-search results for the *other* source are only a starting sample;
    // allow "load more" to continue through that source's proper singer pages.
    if (firstPage) {
      if (source !== 'netease' && out.counts.netease) out.more.netease = true;
      if (source !== 'qq' && out.counts.qq) out.more.qq = true;
    }
    res.json(out);
  }));

  // ---- playback URL -------------------------------------------------------

  // ---- song comments -------------------------------------------------------
  // NetEase: read hot/new via comment_hot / comment_new. QQ: read only, and only
  // after the user has connected a QQ Music account (token present).
  function normalizeNeComment(c) {
    if (!c) return null;
    const u = c.user || {};
    const beReplied = (Array.isArray(c.beReplied) ? c.beReplied : []).slice(0, 3).map(r => ({
      nickname: (r.user && r.user.nickname) || '',
      content: r.content || '',
    }));
    const ipLocation = c.ipLocation;
    const location = ipLocation && typeof ipLocation === 'object'
      ? (ipLocation.location || ipLocation.ip || '')
      : (ipLocation || '');
    return {
      id: String(c.commentId != null ? c.commentId : (c.id != null ? c.id : '')),
      content: String(c.content || ''),
      nickname: u.nickname || '云村村民',
      userId: u.userId != null ? String(u.userId) : '',
      avatar: httpsify(u.avatarUrl || ''),
      time: Number(c.time) || 0,
      timeStr: c.timeStr || '',
      liked: !!c.liked,
      likedCount: Number(c.likedCount) || 0,
      replyCount: Number(c.replyCount) || 0,
      location,
      beReplied,
    };
  }
  function normalizeQqComment(c) {
    if (!c) return null;
    return {
      id: String(c.id != null ? c.id : ''),
      content: String(c.content || ''),
      nickname: c.nick || 'QQ 音乐用户',
      userId: '',
      avatar: httpsify(c.avatar || ''),
      time: Number(c.time) || 0,
      timeStr: '',
      liked: false,
      likedCount: Number(c.praiseCount) || 0,
      replyCount: Number(c.replyCount) || 0,
      location: c.location || '',
      beReplied: [],
    };
  }

  app.get('/api/comments', wrap(async (req, res) => {
    const source = String(req.query.source || '');
    const id = String(req.query.id || '');
    const sort = String(req.query.sort || 'hot') === 'new' ? 'new' : 'hot';
    const offset = Math.max(0, Number(req.query.offset) || 0);
    const limit = Math.min(30, Math.max(1, Number(req.query.limit) || 20));
    if (!id) return res.status(400).json({ ok: false, error: '缺少歌曲 id' });
    if (FREE_SOURCE_NAMES.includes(source)) {
      return res.json({ ok: true, source, id, sort, offset, limit, total: 0, more: false, comments: [] });
    }
    if (source === 'netease') {
      const cookie = auth.netease.cookie || '';
      if (sort === 'new') {
        // comment_music is the legacy weapi list endpoint; its offset paging
        // actually walks every comment (verified 272 unique across 14 pages),
        // whereas comment_new sortType 3 needs a cursor we do not have.
        const r = await ncm.comment_music({ id, limit, offset, cookie });
        const b = r.body || {};
        const comments = (b.comments || []).map(normalizeNeComment).filter(Boolean);
        const total = Number(b.total) || 0;
        const more = b.more != null ? !!b.more : offset + comments.length < total;
        return res.json({ ok: true, source, id, sort, offset, limit, total, more, comments });
      }
      // comment_new with sortType 2 ("按热度排序") also supports pageNo paging,
      // unlike comment_hot which only returns the top hot slice and has no next page.
      const pageNo = Math.floor(offset / limit) + 1;
      const r = await ncm.comment_new({ id, type: 0, pageSize: limit, pageNo, sortType: 2, cookie });
      const b = r.body || {};
      const d = b.data || b;
      const comments = (d.comments || []).map(normalizeNeComment).filter(Boolean);
      let total = Number(d.total) || 0;
      if (!total) {
        try {
          const tr = await ncm.comment_music({ id, limit: 1, offset: 0, cookie });
          total = Number(tr.body && tr.body.total) || 0;
        } catch {}
      }
      const more = total > 0 ? offset + comments.length < total : !!d.hasMore;
      return res.json({ ok: true, source, id, sort, offset, limit, total, more, comments });
    }
    if (source === 'qq') {
      // Deliberately gate QQ comments behind a connected QQ account.
      if (!auth.qq.token) return res.status(401).json({ ok: false, error: '请先登录 QQ 音乐后查看评论' });
      const r = await qqFetch(`/comment/${sort}?id=${encodeURIComponent(id)}&offset=${offset}&limit=${limit}`);
      if (r.status !== 200) return res.status(r.status || 500).json({ ok: false, error: qqErrorText(r.json, 'QQ 音乐评论获取失败') });
      const j = r.json || {};
      const d = j.data || j;
      const comments = (d.comments || j.comments || []).map(normalizeQqComment).filter(Boolean);
      return res.json({
        ok: true, source, id, sort, offset, limit,
        total: Number(d.total != null ? d.total : j.total) || 0,
        more: !!(d.more || j.more), comments,
      });
    }
    res.status(400).json({ ok: false, error: '未知音乐源' });
  }));

  app.post('/api/comments', wrap(async (req, res) => {
    const source = String(req.body.source || '');
    const id = String(req.body.id || '');
    const content = String(req.body.content || '').trim();
    if (source !== 'netease') return res.status(400).json({ ok: false, error: '当前仅支持在网易云音乐发表评论' });
    if (!auth.netease.cookie) return res.status(401).json({ ok: false, error: '请先登录网易云音乐，再来发评论' });
    if (!id) return res.status(400).json({ ok: false, error: '缺少歌曲 id' });
    if (!content) return res.status(400).json({ ok: false, error: '评论不能为空' });
    if (content.length > 1400) return res.status(400).json({ ok: false, error: '评论太长了（最多 1400 字）' });
    // SDK comment_add defaults to xeapi v3, which can be rejected with code 250
    // risk-control even for a valid login. The same endpoint with the older
    // eapi v2 transport works reliably (tested: code 200 in ~0.75s).
    const r = await ncm.comment_add({ id, content, type: 0, cookie: auth.netease.cookie, crypto: 'eapi', timeout: 30000 });
    const b = r.body || {};
    if (b.code !== 200) return res.status(400).json({ ok: false, error: b.message || b.msg || '评论发送失败' });
    res.json({ ok: true, commentId: b.comment?.commentId != null ? String(b.comment.commentId) : null });
  }));

  // ---- artist profile (avatar / bio) ----------------------------------------
  app.get('/api/artist-info', wrap(async (req, res) => {
    const source = String(req.query.source || '');
    const id = String(req.query.id || '');
    const name = String(req.query.name || '').trim();
    const info = { id, name, source, cover: '', desc: '', alias: [], albumSize: 0, musicSize: 0 };
    if (source === 'netease' && id) {
      try {
        const r = await ncm.artist_detail({ id });
        const a = (((r.body || {}).data) || {}).artist || {};
        info.id = String(a.id != null ? a.id : id);
        info.name = a.name || name;
        info.cover = httpsify(a.cover || a.avatar || a.img1v1Url || '');
        info.desc = a.briefDesc || '';
        info.alias = Array.isArray(a.alias) ? a.alias : [];
        info.albumSize = Number(a.albumSize) || 0;
        info.musicSize = Number(a.musicSize) || 0;
      } catch (e) {
        info.error = errMsg(e);
      }
    }
    res.json({ ok: true, ...info });
  }));

  // ---- storage / runtime cache info (login data is never removed here) ------
  const runtimeCompileDir = process.env.TIDE_NODE_COMPILE_CACHE || path.join(PROJECT_ROOT, '.tidemusic-node-cache');
  const runtimeTmpDir = process.env.TIDE_MOBILE_EMBEDDED === '1' ? path.join(dataDir, 'tmp') : '';
  function storageInfo() {
    return {
      ok: true,
      compileBytes: dirSize(runtimeCompileDir),
      tempBytes: runtimeTmpDir ? dirSize(runtimeTmpDir) : 0,
    };
  }
  app.get('/api/storage-info', (req, res) => res.json(storageInfo()));
  app.post('/api/storage/clear', wrap(async (req, res) => {
    const what = String(req.body && req.body.what || 'compile');
    if (what === 'compile') {
      try {
        fs.rmSync(runtimeCompileDir, { recursive: true, force: true });
        fs.mkdirSync(runtimeCompileDir, { recursive: true });
      } catch (e) { return res.status(500).json({ ok: false, error: '清理运行缓存失败：' + errMsg(e) }); }
    } else if (what === 'temp' && runtimeTmpDir) {
      try {
        for (const name of fs.readdirSync(runtimeTmpDir)) {
          try { fs.rmSync(path.join(runtimeTmpDir, name), { recursive: true, force: true }); } catch {}
        }
      } catch (e) { return res.status(500).json({ ok: false, error: '清理临时文件失败：' + errMsg(e) }); }
    } else {
      return res.status(400).json({ ok: false, error: '未知缓存类型' });
    }
    res.json(storageInfo());
  }));

  const NE_LEVELS = ['hires', 'lossless', 'exhigh', 'higher', 'standard'];
  const QQ_QUALITY = { standard: '128', higher: '128', exhigh: '320', lossless: 'flac', hires: 'flac' };

  app.get('/api/song-url', wrap(async (req, res) => {
    const source = String(req.query.source || '');
    const id = String(req.query.id || '');
    if (!id) return res.status(400).json({ ok: false, error: '缺少歌曲 id' });
    const requestedLevel = String(req.query.level || 'lossless').toLowerCase();
    try {
      if (FREE_SOURCE_NAMES.includes(source)) {
        try {
          let candidate = String(req.query.u || '').trim();
          if (!candidate && source === 'audius') {
            const sdk = await loadFreeSdk();
            const got = await makeFreeClient(sdk, loadFreeConfig()).getStreamUrl({ source, nativeId: id });
            candidate = (got && got.url) || '';
          }
          if (!candidate) {
            return res.json({
              ok: false,
              unavailable: true,
              error: '需要重新搜索这首歌后再点播放（免费源没有保存的播放链接）。',
            });
          }
          const parsed = new URL(candidate);
          if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('unsupported audio URL');
          return res.json({
            ok: true, source, url: parsed.href,
            type: source === 'audius' ? 'audio/mpeg' : '',
            br: 0, level: requestedLevel, quality: '免费', fee: 0,
          });
        } catch (e) {
          return res.status(502).json({ ok: false, error: '免费源取播放链接失败：' + errMsg(e) });
        }
      }
      if (source === 'custom') {
        try {
          const c = await customSongUrl(id, requestedLevel);
          return res.json({
            ok: true, source: 'custom', url: c.url, type: c.type || '', codec: c.type || '',
            br: c.br || 0, size: c.size || 0, level: c.quality || requestedLevel, quality: c.quality || requestedLevel,
          });
        } catch (e) {
          return res.status(502).json({ ok: false, error: errMsg(e) });
        }
      }
      if (source === 'netease') {
        // Try the requested level, then progressively fall back. NetEase itself
        // usually downgrades gracefully, but if an explicit "no link" comes back we
        // still want to try a lower level before giving up.
        const levels = [];
        if (NE_LEVELS.includes(requestedLevel)) {
          levels.push(requestedLevel);
          const start = NE_LEVELS.indexOf(requestedLevel);
          for (let i = start + 1; i < NE_LEVELS.length; i++) levels.push(NE_LEVELS[i]);
        } else levels.push('lossless', 'exhigh', 'standard');
        let item = {};
        let lastError = null;
        for (const level of [...new Set(levels)]) {
          try {
            const r = await ncm.song_url_v1({ id, level, cookie: auth.netease.cookie || '', timestamp: Date.now() });
            const cand = (((r.body || {}).data) || [])[0] || {};
            if (cand.url) { item = cand; break; }
            if (cand.code && cand.code !== 200) lastError = cand.message || cand.reason || null;
          } catch (e) {
            lastError = errMsg(e);
          }
        }
        if (!item.url) {
          return res.json({
            ok: false,
            error: lastError
              ? `这首歌在当前账号下没有可播放的链接（可能需要 VIP 或版权受限）：${lastError}`
              : '这首歌在当前账号下没有可播放的链接（可能需要 VIP 或版权受限）',
            unavailable: true,
          });
        }
        return res.json({
          ok: true, source, url: httpsify(item.url),
          trial: !!item.freeTrialInfo, freeTrialInfo: item.freeTrialInfo || null,
          br: item.br || 0, type: item.type || '', level: item.level || '', size: item.size || 0,
          quality: item.level || '',
          fee: item.fee != null ? item.fee : undefined,
          expiresIn: item.expi || 1200,
        });
      }
      if (source === 'qq') {
        const parseQq = (j) => {
          const data = (j && j.data) || {};
          let e = data.playUrl && data.playUrl[id];
          if (!e && data.playUrl && typeof data.playUrl === 'object') e = data.playUrl;
          if (!e && j && j.data && j.data.url) e = j.data;
          return e || null;
        };
        const qqQ = QQ_QUALITY[requestedLevel] || 'best';
        let r = await qqFetch(`/getMusicPlay/${encodeURIComponent(id)}?quality=${encodeURIComponent(qqQ)}`);
        if (r.status !== 200) return res.json({ ok: false, error: qqErrorText(r.json, 'QQ 音乐获取播放链接失败') });
        let e = parseQq(r.json);
        let url = e && e.url;
        if (!url && qqQ !== 'best') {
          // Requested quality unavailable -> use QQ's auto "best" before falling to preview.
          r = await qqFetch(`/getMusicPlay/${encodeURIComponent(id)}?quality=best`);
          if (r.status === 200) { e = parseQq(r.json); url = e && e.url; }
        }
        if (!url) {
          // Try a preview before giving up (respects a non-VIP account).
          r = await qqFetch(`/getMusicPlay/${encodeURIComponent(id)}?quality=128&preview=1`);
          if (r.status === 200) { e = parseQq(r.json); url = e && e.url; }
        }
        if (!url) {
          const hint = e && ((e.restriction && e.restriction.hint && e.restriction.hint.message) || e.error);
          return res.json({ ok: false, error: hint || '这首歌当前无法播放（可能需要 VIP 或版权受限）', unavailable: true });
        }
        const kind = e && e.source && e.source.kind;
        return res.json({
          ok: true, source, url: httpsify(url),
          trial: kind === 'preview', kind: kind || '',
          quality: e.quality || e.level || qqQ, codec: e.codec || e.type || '',
        });
      }
      res.status(400).json({ ok: false, error: '未知音乐源' });
    } catch (e) {
      res.status(500).json({ ok: false, error: errMsg(e) });
    }
  }));

  // ---- lyrics (Netease) ---------------------------------------------------
  app.get('/api/lyric', wrap(async (req, res) => {
    const source = String(req.query.source || '');
    const id = String(req.query.id || '');
    if (FREE_SOURCE_NAMES.includes(source)) {
      return res.json({ ok: true, lrc: '', translated: '', warning: '免费音乐源暂不提供歌词' });
    }
    if (source === 'custom') {
      try {
        const got = await customLyric(id);
        return res.json({ ok: true, lrc: got.lrc || '', translated: got.translated || '' });
      } catch (e) {
        return res.json({ ok: true, lrc: '', translated: '', warning: errMsg(e) });
      }
    }
    if (source === 'netease') {
      const r = await ncm.lyric({ id, cookie: auth.netease.cookie || '' });
      const lrc = ((r.body || {}).lrc || {}).lyric || '';
      const tr = (((r.body || {}).tlyric) || {}).lyric || '';
      return res.json({ ok: true, lrc, translated: tr });
    }
    if (source === 'qq') {
      // QQ's legacy lyric route wants `songmid` (not `mid`) and returns its
      // payload under `response`; trans=1 asks for a translation when available.
      const r = await qqFetch(`/getLyric?songmid=${encodeURIComponent(id)}&trans=1`);
      const d = (r.json && (r.json.response || r.json.data || r.json)) || {};
      return res.json({ ok: true, lrc: d.lyric || d.lyrics || d.lrc || '', translated: d.trans || '' });
    }
    res.json({ ok: true, lrc: '' });
  }));

  // ---- optional: source-powered recommendation pools ----------------------
  // The local taste agent may use these as a candidate pool, then ranks locally.
  app.get('/api/source-recs', wrap(async (req, res) => {
    const source = String(req.query.source || '');
    const out = { items: [], warnings: [] };
    if (source === 'netease' && auth.netease.cookie) {
      try {
        const r = await ncm.recommend_songs({ cookie: auth.netease.cookie });
        const list = (((r.body || {}).data) || {}).dailySongs || [];
        out.items = list.map(normalizeNetEaseSong).filter(Boolean);
      } catch (e) { out.warnings.push(errMsg(e)); }
    }
    if (source === 'qq' && auth.qq.token) {
      try {
        const r = await qqFetch('/user/daily-songs');
        const j = r.json || {};
        const list = qqSongsFromPayload(j);
        out.items = list.map(normalizeQQSong).filter(Boolean);
      } catch (e) { out.warnings.push(errMsg(e)); }
    }
    res.json({ ok: true, ...out });
  }));

  // Serve built frontend. (During development Vite runs separately on another port.)
  const distDir = path.join(PROJECT_ROOT, 'dist');
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir, { index: 'index.html' }));
    app.use((req, res, next) => {
      if (req.method === 'GET' && !req.path.startsWith('/api')) {
        return res.sendFile(path.join(distDir, 'index.html'));
      }
      next();
    });
  }

  // Fixed localhost port: the origin must stay stable so browser localStorage
  // (favorites, history, generated heart playlist) survives app restarts.
  const preferredPort = Number(opts.port || process.env.TIDE_PORT || 45800);
  const server = await new Promise((resolve, reject) => {
    const s = app.listen(preferredPort, '127.0.0.1', () => resolve(s));
    s.once('error', reject);
  });
  const port = server.address().port;

  started = { app, server, port, qqPort, dataDir, getLastPing: () => lastPing };
  // Do NOT warm the modules here: require(SDK) blocks the Node event loop for
  // ~1.5s. The first API call that truly needs them awaits initMusicApis() via
  // the gate; by then the shell, /api/health and cached /api/state already
  // responded, so the window can paint instead of waiting on a loading screen.
  return started;
}

function waitForHttp(url, timeoutMs) {
  const until = Date.now() + timeoutMs;
  return new Promise((resolve) => {
    const tick = async () => {
      try {
        const r = await fetch(url);
        if (r.status < 500) return resolve(true);
      } catch {}
      if (Date.now() > until) return resolve(false);
      setTimeout(tick, 250);
    };
    tick();
  });
}

module.exports = { startServer };
