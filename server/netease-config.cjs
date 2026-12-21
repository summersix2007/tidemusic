// Refresh NeteaseCloudMusicApiEnhanced's anonymous token + xeapi public key in os.tmpdir().
// Run as a child process before requiring the API module.
const generateConfig = require('@neteasecloudmusicapienhanced/api/generateConfig.js');

(async () => {
  try {
    await generateConfig();
  } catch (e) {
    console.error('[netease-config]', e && (e.message || e));
  } finally {
    setTimeout(() => process.exit(0), 300);
  }
})();
