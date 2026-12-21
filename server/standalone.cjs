/* Standalone local backend for the Edge app-window edition (and for development tests). */
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// Node's compile cache makes the (otherwise ~1.5-2.9s) music SDK require much
// faster on subsequent starts. First run writes the cache; later runs reuse it.
try {
  const mod = require('node:module');
  if (typeof mod.enableCompileCache === 'function') {
    const cacheDir = process.env.TIDE_NODE_COMPILE_CACHE || path.join(__dirname, '..', '.tidemusic-node-cache');
    fs.mkdirSync(cacheDir, { recursive: true });
    mod.enableCompileCache(cacheDir);
  }
} catch {}

const { startServer } = require('./index.cjs');

const dataDir = process.env.TIDE_DATA_DIR || path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'TideMusic', 'data');
const port = Number(process.env.TIDE_PORT || 45800);

(async () => {
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    const s = await startServer({ dataDir, port });
    console.log(`[TideMusic] READY http://127.0.0.1:${s.port} (qq:${s.qqPort})`);
    // Keep running while the app window is open. The UI sends /api/ping; when no
    // window has checked in for 5 minutes we close our local process.
    if (process.env.TIDE_IDLE_EXIT !== '0') {
      const timer = setInterval(() => {
        if (Date.now() - s.getLastPing() > 5 * 60 * 1000) {
          clearInterval(timer);
          console.log('[TideMusic] idle for 5 minutes; shutting down.');
          try { s.server.close(); } catch {}
          process.exit(0);
        }
      }, 30 * 1000);
    }
  } catch (e) {
    console.error('[TideMusic] server start failed:', e);
    process.exit(1);
  }
})();
