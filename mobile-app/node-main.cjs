/* TideMusic stand-alone Android backend entry (Capacitor Node.js plugin).
 * Runs inside the embedded Node.js for Mobile Apps runtime. */
'use strict';

const path = require('node:path');
const fs = require('node:fs');

let bridge = null;
try { bridge = require('bridge'); } catch (e) {}

let dataDir = process.env.TIDE_DATA_DIR || '';
if (!dataDir && bridge && bridge.app && typeof bridge.app.datadir === 'function') {
  dataDir = path.join(bridge.app.datadir(), 'tide-data');
}
if (!dataDir) dataDir = path.join(__dirname, 'data');
fs.mkdirSync(dataDir, { recursive: true });
// Android has no writable /tmp. Netease's generateConfig writes
// anonymous_token / xeapi_public_key into os.tmpdir(), so point every temp
// API at a directory inside our app-private data dir.
const tmpDir = path.join(dataDir, 'tmp');
fs.mkdirSync(tmpDir, { recursive: true });
process.env.TMPDIR = tmpDir;
process.env.TMP = tmpDir;
process.env.TEMP = tmpDir;
try {
  const os = require('node:os');
  os.tmpdir = () => tmpDir;
} catch {}

process.env.TIDE_DATA_DIR = dataDir;
process.env.TIDE_IDLE_EXIT = '0';
process.env.TIDE_MOBILE_EMBEDDED = '1';
process.env.TIDE_NODE_COMPILE_CACHE = path.join(dataDir, 'node-compile-cache');

console.log('[TideMusic mobile] node entry, dataDir=', dataDir);
try {
  if (bridge && bridge.channel && typeof bridge.channel.post === 'function') {
    bridge.channel.post('tide-status', { phase: 'starting', dataDir });
  }
} catch {}

require('./server/standalone.cjs');
