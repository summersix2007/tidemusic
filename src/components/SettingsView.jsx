import React, { useEffect, useState } from 'react';
import {
  ShieldCheck, LogOut, QrCode, Sparkles, Trash2, Music2, Disc3, LockKeyhole,
  HeartPulse, HardDrive, Info, ExternalLink, AudioLines, Smartphone, Gauge, Palette,
} from 'lucide-react';
import { initials } from '../lib/format';
import { QUALITY_OPTIONS, qualityById, actualQualityLabel } from '../lib/format';
import { api } from '../lib/api';
import { THEMES, readImageFile } from '../mobile/appearance';

const LYRIC_PRESETS = [
  { name: '海蓝', primary: '#70E4FF', next: '#B5DFEE' },
  { name: '薄荷', primary: '#7BF2BD', next: '#B9EDD5' },
  { name: '樱花', primary: '#FF9BC2', next: '#F4C7DA' },
  { name: '暖金', primary: '#FFC66D', next: '#EAD2A8' },
  { name: '极光紫', primary: '#C4A7FF', next: '#D3C5F2' },
];

function localDataBytes() {
  let total = 0;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i) || '';
      total += (k.length + (localStorage.getItem(k) || '').length) * 2;
    }
  } catch {}
  return total;
}

function fmtBytes(n) {
  if (!Number.isFinite(n) || n < 0) return '—';
  if (n < 1024) return `${Math.round(n)} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

export default function SettingsView({
  state, library, heartData, onLogout, onLogin, onClearLocalData, onClearHeart, onNavigate,
  quality, onQualityChange, aiConfig, onAiConfigChange, lyricsStyle, onLyricsStyleChange,
  appearance, onAppearanceChange, onPreviewSplash,
}) {
  const sources = state?.sources || {};
  const historyCount = (library.history || []).length;
  const hasLocal = library.favorites.length || historyCount || library.imported.length || heartData;
  const previewAvatar = (appearance && appearance.avatar) || sources.netease?.profile?.avatarUrl || sources.qq?.profile?.avatarUrl || '';
  const [aiBaseUrl, setAiBaseUrl] = useState(aiConfig?.baseUrl || 'https://api.deepseek.com/v1');
  const [aiModel, setAiModel] = useState(aiConfig?.model || 'deepseek-chat');
  const [aiKey, setAiKey] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiMsg, setAiMsg] = useState(null);
  const [appearanceMsg, setAppearanceMsg] = useState('');
  const [storageInfo, setStorageInfo] = useState(null);
  const [storageBusy, setStorageBusy] = useState('');
  const [storageMsg, setStorageMsg] = useState('');
  const [storageTick, setStorageTick] = useState(0);

  useEffect(() => {
    let alive = true;
    const wv = typeof window !== 'undefined' && window.chrome && window.chrome.webview;
    (async () => {
      let si = { compileBytes: 0, tempBytes: 0 };
      try { si = await api.storageInfo(); } catch {}
      if (!alive) return;
      setStorageInfo(prev => ({
        localBytes: localDataBytes(),
        webViewBytes: prev && typeof prev.webViewBytes === 'number' ? prev.webViewBytes : null,
        compileBytes: si.compileBytes || 0,
        tempBytes: si.tempBytes || 0,
      }));
    })();
    const onNative = (e) => {
      const m = e.data || {};
      if (m.type === 'storage.info') {
        const bytes = Number(m.webViewBytes) || 0;
        setStorageInfo(prev => prev ? { ...prev, webViewBytes: bytes, localBytes: localDataBytes() }
          : { localBytes: localDataBytes(), webViewBytes: bytes, compileBytes: 0, tempBytes: 0 });
      } else if (m.type === 'storage.cleared') {
        setStorageBusy('');
        if (m.ok) {
          setStorageMsg('WebView 缓存已清理（登录状态和本地数据保留）');
          if (typeof m.webViewBytes === 'number') setStorageInfo(prev => prev ? { ...prev, webViewBytes: m.webViewBytes } : prev);
        } else {
          setStorageMsg(m.error || 'WebView 缓存清理失败');
        }
      }
    };
    try {
      wv && wv.addEventListener('message', onNative);
      wv && wv.postMessage({ type: 'storage.info' });
    } catch {}
    return () => { alive = false; try { wv && wv.removeEventListener('message', onNative); } catch {} };
  }, [storageTick]);

  async function handleAvatarFile(e) {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      const data = await readImageFile(f, 360, 0.88);
      onAppearanceChange && onAppearanceChange({ avatar: data });
      setAppearanceMsg('头像已更新');
      setStorageTick(t => t + 1);
    } catch (err) { setAppearanceMsg(err.message || '头像处理失败'); }
  }
  async function handleSplashFile(e) {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      const data = await readImageFile(f, 1200, 0.8);
      onAppearanceChange && onAppearanceChange({ splashImage: data });
      setAppearanceMsg('开机背景已更新');
      setStorageTick(t => t + 1);
    } catch (err) { setAppearanceMsg(err.message || '图片处理失败'); }
  }
  function clearWebViewCache() {
    const wv = typeof window !== 'undefined' && window.chrome && window.chrome.webview;
    if (!wv) { setStorageMsg('当前环境不支持清理 WebView 缓存'); return; }
    setStorageBusy('webview'); setStorageMsg('');
    try { wv.postMessage({ type: 'storage.clearWebView' }); } catch { setStorageBusy(''); setStorageMsg('清理请求发送失败'); return; }
    window.setTimeout(() => setStorageBusy(b => (b === 'webview' ? '' : b)), 8000);
  }
  async function clearNodeCache() {
    if (storageBusy) return;
    setStorageBusy('compile'); setStorageMsg('');
    try {
      const r = await api.clearStorage('compile');
      setStorageInfo(prev => prev ? { ...prev, compileBytes: r.compileBytes || 0, tempBytes: r.tempBytes || 0 } : prev);
      setStorageMsg('Node 编译缓存已清理');
      setStorageTick(t => t + 1);
    } catch (e) { setStorageMsg(e.message || '清理运行缓存失败'); }
    finally { setStorageBusy(''); }
  }
  const [mobileInfo, setMobileInfo] = useState(null);
  const [mobileBusy, setMobileBusy] = useState(false);
  const [mobileMsg, setMobileMsg] = useState(null);
  const [mobileQrs, setMobileQrs] = useState({});
  const [renderMode, setRenderMode] = useState('quality');
  const [renderBusy, setRenderBusy] = useState(false);
  const [renderMsg, setRenderMsg] = useState(null);

  useEffect(() => {
    if (!aiConfig) return;
    setAiBaseUrl(aiConfig.baseUrl || 'https://api.deepseek.com/v1');
    setAiModel(aiConfig.model || 'deepseek-chat');
  }, [aiConfig]);

  useEffect(() => {
    let alive = true;
    fetch('/api/mobile/info').then(r => r.json()).then(j => { if (alive) setMobileInfo(j); }).catch(() => {});
    return () => { alive = false; };
  }, []);

  const mobileUrlsKey = (mobileInfo?.urls || []).join('|');
  useEffect(() => {
    const urls = mobileInfo?.enabled ? (mobileInfo.urls || []) : [];
    if (!urls.length) { setMobileQrs({}); return undefined; }
    let alive = true;
    (async () => {
      try {
        const QRCode = await import('qrcode');
        const entries = await Promise.all(urls.map(async u => {
          try {
            const data = await QRCode.toDataURL(u, { width: 220, margin: 1, errorCorrectionLevel: 'M', color: { dark: '#062e40', light: '#ffffff' } });
            return [u, data];
          } catch { return [u, '']; }
        }));
        if (alive) setMobileQrs(Object.fromEntries(entries));
      } catch { if (alive) setMobileQrs({}); }
    })();
    return () => { alive = false; };
  }, [mobileInfo?.enabled, mobileUrlsKey]);

  useEffect(() => {
    fetch('/api/render-mode').then(r => r.json()).then(j => { if (j && j.mode) setRenderMode(j.mode); }).catch(() => {});
  }, []);

  const aiOnlineActive = aiConfig?.mode === 'api' && !!aiConfig?.hasKey;
  const lyricPrimary = lyricsStyle?.primary || '#70E4FF';
  const lyricNext = lyricsStyle?.next || '#B5DFEE';

  function setLyricColor(key, value) {
    if (!onLyricsStyleChange) return;
    onLyricsStyleChange({ ...(lyricsStyle || {}), [key]: value });
  }

  async function saveAi(mode) {
    if (aiBusy) return;
    const nextKey = aiKey.trim();
    if (mode === 'api' && !nextKey && !aiConfig?.hasKey) {
      setAiMsg({ tone: 'err', text: '联网 Agent 需要先填写 API Key（OpenAI 兼容接口）。' });
      return;
    }
    setAiBusy(true);
    setAiMsg(null);
    try {
      const c = await api.aiSaveConfig({
        mode,
        baseUrl: aiBaseUrl.trim(),
        model: aiModel.trim(),
        ...(nextKey ? { apiKey: nextKey } : {}),
      });
      onAiConfigChange && onAiConfigChange(c);
      setAiKey('');
      setAiMsg({
        tone: 'ok',
        text: mode === 'api'
          ? `已切换到联网 Agent（${c.model}）。生成心动歌单时会调用你的 API。`
          : '已切回本地算法：离线运行，不联网，也不需要 API。',
      });
    } catch (e) {
      setAiMsg({ tone: 'err', text: e.message || '保存 API 配置失败' });
    } finally { setAiBusy(false); }
  }

  async function testAi() {
    if (aiBusy) return;
    const nextKey = aiKey.trim();
    if (!nextKey && !aiConfig?.hasKey) {
      setAiMsg({ tone: 'err', text: '请先填写 API Key 再测试连接。' });
      return;
    }
    setAiBusy(true);
    setAiMsg(null);
    try {
      const r = await api.aiTest({
        baseUrl: aiBaseUrl.trim(),
        model: aiModel.trim(),
        ...(nextKey ? { apiKey: nextKey } : {}),
      });
      setAiMsg({ tone: 'ok', text: `连接成功：${r.message || 'OK'}` });
    } catch (e) {
      setAiMsg({ tone: 'err', text: e.message || '连接失败' });
    } finally { setAiBusy(false); }
  }

  async function toggleMobile(enabled) {
    if (mobileBusy) return;
    setMobileBusy(true);
    setMobileMsg(null);
    try {
      const r = await fetch('/api/mobile/toggle', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled }),
      });
      const j = await r.json();
      if (!r.ok || j.ok === false) throw new Error(j.error || '手机访问开关失败');
      setMobileInfo(j);
      setMobileMsg({ tone: 'ok', text: enabled ? '手机访问已开启：用手机打开下面的链接（需同一 Wi‑Fi）。' : '已关闭手机访问。' });
    } catch (e) {
      setMobileMsg({ tone: 'err', text: e.message || '手机访问开关失败' });
    } finally { setMobileBusy(false); }
  }

  async function saveRenderMode(mode) {
    if (renderBusy) return;
    setRenderBusy(true);
    setRenderMsg(null);
    try {
      const r = await fetch('/api/render-mode', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode }),
      });
      const j = await r.json();
      if (!r.ok || j.ok === false) throw new Error(j.error || '保存性能模式失败');
      setRenderMode(j.mode);
      setRenderMsg({ tone: 'ok', text: j.mode === 'quality'
        ? '已设为流畅优先（GPU）。请退出并重新打开听潮后生效。'
        : '已设为省内存（软件渲染）。请退出并重新打开听潮后生效。' });
    } catch (e) {
      setRenderMsg({ tone: 'err', text: e.message || '保存性能模式失败' });
    } finally { setRenderBusy(false); }
  }

  return (
    <div className="view settings-view">
      <div className="page-heading">
        <div>
          <div className="eyebrow"><span className="eyebrow-pulse" /> SETTINGS · 本机设置</div>
          <h1>设置与隐私<em>你的音乐，只属于你。</em></h1>
        </div>
      </div>

      {appearance && (
        <section className="settings-card">
          <div className="settings-card-head">
            <div className="settings-icon"><Palette size={20} /></div>
            <div><h2>颜色风格与启动画面</h2><p>选一套配色，界面、歌词页和弹窗一起换；桌面端也能预览开机画面。</p></div>
          </div>
          <div className="desktop-theme-grid">
            {THEMES.map(t => (
              <button
                key={t.id}
                type="button"
                className={`desktop-theme-chip ${appearance.theme === t.id ? 'is-active' : ''}`}
                onClick={() => onAppearanceChange && onAppearanceChange({ theme: t.id })}
              >
                <i style={{ background: `linear-gradient(135deg, ${t.bg}, ${t.accent})` }} />
                <span>{t.name}</span>
              </button>
            ))}
          </div>
          <div className="desktop-appearance-block">
            <h3>界面渐变与透明度</h3>
            <div className="desktop-appearance-line"><span>渐变度</span><b>{Number(appearance.gradient) || 0}%</b></div>
            <input type="range" className="desktop-splash-range desktop-ui-range" min="0" max="100" step="1" value={Number(appearance.gradient) || 0} onChange={e => onAppearanceChange && onAppearanceChange({ gradient: Number(e.target.value) })} aria-label="界面渐变度" />
            <div className="desktop-appearance-line"><span>透明度</span><b>{Number(appearance.transparency) || 0}%</b></div>
            <input type="range" className="desktop-splash-range desktop-ui-range" min="0" max="100" step="1" value={Number(appearance.transparency) || 0} onChange={e => onAppearanceChange && onAppearanceChange({ transparency: Number(e.target.value) })} aria-label="界面透明度" />
            <p className="settings-hint">渐变度 0 / 透明度 0 = 原来的界面。电脑端透明度越高，整个窗口越透明，能直接看到后面的桌面（不是玻璃假效果）。</p>
            <div className="settings-actions desktop-inline-actions">
              <button type="button" className="ghost-btn small" onClick={() => { onAppearanceChange && onAppearanceChange({ gradient: 0, transparency: 0 }); setAppearanceMsg('已恢复原界面（渐变 0 / 透明 0）'); }}>恢复原界面（0 / 0）</button>
            </div>
          </div>
          <div className="desktop-appearance-block">
            <h3>头像</h3>
            <div className="desktop-avatar-row">
              <span className="desktop-avatar-preview">
                {previewAvatar ? <img src={previewAvatar} alt="" referrerPolicy="no-referrer" /> : <span>听</span>}
              </span>
              <div>
                <p className="settings-hint">显示在顶栏，也用于开机画面。未上传时优先用账号头像，否则用听潮图标。</p>
                <div className="settings-actions desktop-inline-actions">
                  <label className="ghost-btn small desktop-file-btn">上传头像<input type="file" accept="image/*" onChange={handleAvatarFile} /></label>
                  {appearance.avatar ? <button type="button" className="ghost-btn small" onClick={() => { onAppearanceChange && onAppearanceChange({ avatar: '' }); setAppearanceMsg('头像已恢复为默认'); }}>恢复默认</button> : null}
                </div>
              </div>
            </div>
          </div>
          <div className="desktop-appearance-block">
            <div className="desktop-appearance-title">
              <h3>开机画面</h3>
              <button type="button" className={`desktop-toggle ${appearance.splashEnabled ? 'is-on' : ''}`} onClick={() => onAppearanceChange && onAppearanceChange({ splashEnabled: !appearance.splashEnabled })} aria-pressed={appearance.splashEnabled}>{appearance.splashEnabled ? '开启' : '关闭'}</button>
            </div>
            <p className="settings-hint">全屏背景图/主题渐变 + 品牌文字 + 右下角「跳过」，每次启动播放一次（原生启动后显示）。</p>
            <div className="desktop-appearance-line"><span>展示时长</span><b>{Number(appearance.splashSeconds || 2.2).toFixed(1)} 秒</b></div>
            <input type="range" className="desktop-splash-range" min="0.8" max="4" step="0.1" value={appearance.splashSeconds || 2.2} onChange={e => onAppearanceChange && onAppearanceChange({ splashSeconds: Number(e.target.value) })} aria-label="开机画面时长" />
            <label className="desktop-splash-text">开场文字
              <input type="text" value={appearance.splashText || ''} maxLength={28} onChange={e => onAppearanceChange && onAppearanceChange({ splashText: e.target.value })} placeholder="把耳朵交给海风" />
            </label>
            <div className="settings-actions desktop-inline-actions">
              <label className="ghost-btn small desktop-file-btn">上传背景图<input type="file" accept="image/*" onChange={handleSplashFile} /></label>
              {appearance.splashImage ? <button type="button" className="ghost-btn small" onClick={() => onAppearanceChange && onAppearanceChange({ splashImage: '' })}>用主题渐变</button> : null}
              <button type="button" className="ghost-btn small" onClick={() => onPreviewSplash && onPreviewSplash()}>预览开机画面</button>
            </div>
          </div>
          {appearanceMsg && <p className="settings-hint">{appearanceMsg}</p>}
        </section>
      )}

      <section className="settings-card">
        <div className="settings-card-head">
          <div className="settings-icon"><HardDrive size={20} /></div>
          <div><h2>存储与缓存</h2><p>歌曲不落盘。这里显示界面数据、WebView 缓存、Node 编译缓存和临时文件；清缓存不会退出登录。</p></div>
        </div>
        {storageInfo ? (
          <div className="desktop-storage-grid">
            <div><small>本机数据</small><strong>{fmtBytes(storageInfo.localBytes)}</strong><span>收藏 / 统计 / 设置</span></div>
            <div><small>WebView 缓存</small><strong>{fmtBytes(storageInfo.webViewBytes)}</strong><span>Chromium 缓存</span></div>
            <div><small>Node 编译缓存</small><strong>{fmtBytes(storageInfo.compileBytes)}</strong><span>加快下次启动</span></div>
            <div><small>临时文件</small><strong>{fmtBytes(storageInfo.tempBytes)}</strong><span>运行临时目录</span></div>
          </div>
        ) : <p className="settings-hint">正在读取缓存占用…</p>}
        <div className="settings-actions">
          <button type="button" className="ghost-btn small" onClick={clearWebViewCache} disabled={!!storageBusy}>{storageBusy === 'webview' ? '清理中…' : '清 WebView 缓存'}</button>
          <button type="button" className="ghost-btn small" onClick={clearNodeCache} disabled={!!storageBusy}>{storageBusy === 'compile' ? '清理中…' : '清 Node 编译缓存'}</button>
        </div>
        {storageMsg && <p className="settings-hint">{storageMsg}</p>}
        <p className="settings-hint">清缓存不会退出登录（登录凭据在 Node 的 data/auth.json，不属于缓存）；歌词内存缓存上限 60 首，统计按最近一年裁剪。</p>
      </section>

      <section className="settings-card">
        <div className="settings-card-head">
          <div className="settings-icon"><Music2 size={20} /></div>
          <div><h2>音乐账号</h2><p>你的每个账号都独立扫码连接；切换账号时先退出当前账号再重新扫码。</p></div>
        </div>
        <div className="account-rows">
          {['netease', 'qq'].map(id => {
            const s = sources[id] || {};
            const connected = !!s.connected;
            const profile = s.profile || {};
            return (
              <div className="account-row" key={id}>
                <div className={`account-avatar ${id}`}>
                  {profile.avatarUrl
                    ? <img src={profile.avatarUrl} alt="" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
                    : initials(profile.nickname || (id === 'netease' ? '网易云' : 'QQ'))}
                </div>
                <div className="account-main">
                  <strong>{id === 'netease' ? '网易云音乐' : 'QQ 音乐'}</strong>
                  <span>{connected ? `已连接 · ${profile.nickname || '音乐用户'}` : '尚未连接'}</span>
                </div>
                {connected ? (
                  <button type="button" className="ghost-btn danger small" onClick={() => onLogout(id)}>
                    <LogOut size={14} /> 断开
                  </button>
                ) : (
                  <button type="button" className="primary-btn small" onClick={() => onLogin(id)}>
                    <QrCode size={14} /> 扫码连接
                  </button>
                )}
              </div>
            );
          })}
        </div>
        <div className="settings-note"><LockKeyhole size={14} /> 网易云的 Cookie 与 QQ 音乐的会话令牌只保存在本机应用数据目录；我们不会把它们上传到任何额外服务器。</div>
      </section>

      <section className="settings-card">
        <div className="settings-card-head">
          <div className="settings-icon"><Palette size={20} /></div>
          <div><h2>桌面歌词外观</h2><p>自定义桌面歌词的颜色；修改立即生效，下次打开也会沿用。</p></div>
        </div>
        <div className="lyrics-style-preview">
          <strong style={{ color: lyricPrimary, textShadow: '0 2px 12px rgba(0, 20, 32, .28)' }}>夜色温柔，海风正好。</strong>
          <span style={{ color: lyricNext }}>下一句 · 沿着海岸线慢慢走</span>
        </div>
        <div className="lyrics-style-grid">
          <label className="lyrics-color-field">
            <span>当前句主色</span>
            <input type="color" value={lyricPrimary} onChange={e => setLyricColor('primary', e.target.value)} />
            <code>{lyricPrimary}</code>
          </label>
          <label className="lyrics-color-field">
            <span>下一句颜色</span>
            <input type="color" value={lyricNext} onChange={e => setLyricColor('next', e.target.value)} />
            <code>{lyricNext}</code>
          </label>
        </div>
        <div className="lyrics-presets">
          {LYRIC_PRESETS.map(p => (
            <button
              key={p.name}
              type="button"
              className={`lyric-preset ${lyricPrimary.toLowerCase() === p.primary.toLowerCase() && lyricNext.toLowerCase() === p.next.toLowerCase() ? 'is-active' : ''}`}
              onClick={() => onLyricsStyleChange && onLyricsStyleChange({ primary: p.primary, next: p.next })}
            >
              <i style={{ background: `linear-gradient(90deg, ${p.primary}, ${p.next})` }} /> {p.name}
            </button>
          ))}
          <button type="button" className="text-btn" onClick={() => onLyricsStyleChange && onLyricsStyleChange({ primary: '#70E4FF', next: '#B5DFEE' })}>恢复默认</button>
        </div>
        <p className="settings-hint">当前句使用「白 → 主色 → 深主色」渐变；下一句与翻译用副色。修改立即同步到桌面歌词窗。</p>
      </section>

      <section className="settings-card">
        <div className="settings-card-head">
          <div className="settings-icon"><Gauge size={20} /></div>
          <div><h2>性能模式</h2><p>默认流畅优先（GPU 加速）；更在意内存时可切到省内存（软件渲染）。切换后需要重启听潮生效。</p></div>
        </div>
        <div className="render-mode-options">
          <button type="button" className={`render-mode-option ${renderMode === 'quality' ? 'is-active' : ''}`} onClick={() => saveRenderMode('quality')} disabled={renderBusy}>
            <strong>流畅优先 <em>默认</em></strong>
            <span>GPU 加速 · 滚动顺滑 · 内存较高（约 1.3–1.5GB）</span>
          </button>
          <button type="button" className={`render-mode-option ${renderMode === 'memory' ? 'is-active' : ''}`} onClick={() => saveRenderMode('memory')} disabled={renderBusy}>
            <strong>省内存</strong>
            <span>软件渲染 · 内存约 1.1GB · 滚动会慢一些（约 30fps）</span>
          </button>
        </div>
        <p className="settings-hint">当前：{renderMode === 'quality' ? '流畅优先（GPU）' : '省内存（软件渲染）'}。切换后请右键托盘图标 →「退出听潮」，再重新打开。</p>
        {renderMsg && <div className={`agent-api-msg ${renderMsg.tone === 'err' ? 'is-err' : 'is-ok'}`}>{renderMsg.text}</div>}
      </section>

      <section className="settings-card">
        <div className="settings-card-head">
          <div className="settings-icon"><Smartphone size={20} /></div>
          <div><h2>手机端（同一 Wi‑Fi）</h2><p>手机版页面已内置：今日想听、搜索、歌单、播放、歌词与听歌数据。开启后，用手机浏览器扫码，或打开链接，即可共用这台电脑的登录。</p></div>
        </div>
        {mobileInfo?.enabled ? (
          <>
            <div className="mobile-urls">
              {(mobileInfo.urls || []).length
                ? mobileInfo.urls.map((u, i) => (
                  <div className="mobile-url-row" key={u}>
                    <div className="mobile-qr-box">
                      {mobileQrs[u]
                        ? <img src={mobileQrs[u]} alt={`手机访问二维码 ${i + 1}`} />
                        : <span className="mobile-qr-pending">…</span>}
                    </div>
                    <div className="mobile-url-main">
                      <span>用手机相机 / 微信扫一扫</span>
                      <code>{u}</code>
                    </div>
                  </div>
                ))
                : <span className="settings-hint">没有检测到局域网 IPv4 地址，请确认电脑已连接 Wi‑Fi/局域网。</span>}
            </div>
            <p className="settings-hint">有多个网卡时会显示多张二维码；扫一张打不开就换一张。链接含配对码（本次运行有效）。不要发到公共网络或群里；不要在公共 Wi‑Fi 开启。关闭后手机立即失去访问。首次开启可能需要 Windows 防火墙允许 Node.js 访问专用网络。</p>
            <div className="settings-actions">
              <button type="button" className="ghost-btn small" onClick={() => toggleMobile(false)} disabled={mobileBusy}>关闭手机访问</button>
            </div>
          </>
        ) : (
          <>
            <p className="settings-hint">当前只监听本机 127.0.0.1。开启后会在 45801 端口提供手机访问（带配对 cookie），手机和电脑需要在同一 Wi‑Fi。</p>
            <div className="settings-actions">
              <button type="button" className="ghost-btn small" onClick={() => toggleMobile(true)} disabled={mobileBusy}>
                <Smartphone size={15} /> {mobileBusy ? '正在开启…' : '开启手机访问'}
              </button>
            </div>
          </>
        )}
        {mobileMsg && <div className={`agent-api-msg ${mobileMsg.tone === 'err' ? 'is-err' : 'is-ok'}`}>{mobileMsg.text}</div>}
      </section>

      <section className="settings-card">
        <div className="settings-card-head">
          <div className="settings-icon"><AudioLines size={20} /></div>
          <div><h2>播放音质</h2><p>选你偏好的音质；优先按你的选择请求，能拿到哪一档由账号权限、歌曲版本与平台决定。</p></div>
        </div>
        <div className="quality-settings-grid">
          {QUALITY_OPTIONS.map(q => (
            <button
              key={q.id}
              type="button"
              className={`quality-setting-option ${quality === q.id ? 'is-active' : ''}`}
              onClick={() => onQualityChange && onQualityChange(q.id)}
            >
              <strong>{q.label}<small>{q.short}</small></strong>
              <span>{q.hint}</span>
            </button>
          ))}
        </div>
        <div className="settings-note">
          <LockKeyhole size={14} />
          当前偏好：{qualityById(quality).label} {qualityById(quality).short}。没有无损权限的账号，歌曲会按官方规则回落到 320K / 192K / 128K 或试听片段——播放条会显示实际到手音质。
        </div>
      </section>

      <details className="settings-legacy-ai">
        <summary><Sparkles size={15} /> AI 辅助 · 标签识别（旧心动歌单）<span>按需展开</span></summary>
      <section className="settings-card">
        <div className="settings-card-head">
          <div className="settings-icon"><Sparkles size={20} /></div>
          <div><h2>AI 辅助 · 标签识别</h2><p>用于自由探索给曲风 / 语言 / 地区 / 情绪打标签；也保留旧心动歌单的联网 Agent 能力。你不在这里填也能用自由探索里可由接口确定的歌手、年代。</p></div>
        </div>
        <div className="settings-grid">
          <div className="settings-info-tile">
            <strong>它看什么</strong>
            <p>你点过的红心、最近播放（越近权重越高）、导入的歌单。它把你的数据整理成常听歌手、语种占比、常听时段。</p>
          </div>
          <div className="settings-info-tile">
            <strong>它怎么推荐</strong>
            <p>候选来自常听歌手、主语言/曲风搜索和两边每日推荐；本地按作者 30%、语言 20%、曲风 22%、新鲜度 12%、平台推荐 10%、年代 6% 加权，并限同作者最多 2 首、语言 ≤8、曲风 ≤6。联网 Agent 用同一批多因子候选，由你的 API 模型挑选。</p>
          </div>
          <div className="settings-info-tile">
            <strong>它不做什么</strong>
            <p>本地算法不上传你的口味；只有切到联网 Agent 时，才会把口味摘要和候选歌名发给你配置的 API。心动指数只是匹配度，不是官方榜单分数。</p>
          </div>
          <div className="settings-info-tile">
            <strong>想让小潮更懂你</strong>
            <p>多听歌、多给喜欢的歌点红心，或者导入歌单；回到心动歌单页点「重新生成心动歌单」即可。</p>
          </div>
        </div>
        <div className="agent-api-box">
          <div className="agent-api-current">
            <span className={`agent-mode-pill ${aiOnlineActive ? 'is-api' : 'is-local'}`}>
              {aiOnlineActive ? `联网 Agent · ${aiConfig?.model || 'API'}` : '本地算法 · 离线'}
            </span>
            <span className="settings-hint">联网模式使用 OpenAI 兼容的 <code>/chat/completions</code> 接口（DeepSeek、OpenAI 等）。API Key 只保存在本机。</span>
          </div>
          <div className="agent-api-grid">
            <label className="agent-api-field">
              <span>API Base URL</span>
              <input className="agent-api-input" value={aiBaseUrl} onChange={e => setAiBaseUrl(e.target.value)} placeholder="https://api.deepseek.com/v1" spellCheck="false" />
            </label>
            <label className="agent-api-field">
              <span>模型 Model</span>
              <input className="agent-api-input" value={aiModel} onChange={e => setAiModel(e.target.value)} placeholder="deepseek-chat" spellCheck="false" />
            </label>
            <label className="agent-api-field agent-api-field-wide">
              <span>API Key</span>
              <input className="agent-api-input" type="password" value={aiKey} onChange={e => setAiKey(e.target.value)} autoComplete="off" placeholder={aiConfig?.hasKey ? '已保存 · 留空则保持原 Key 不变' : 'sk-…（只保存在本机 ai-config.json）'} />
            </label>
          </div>
          <div className="agent-api-actions">
            <button type="button" className="ghost-btn small" onClick={testAi} disabled={aiBusy}>
              {aiBusy ? '请稍候…' : '测试连接'}
            </button>
            <button type="button" className="ghost-btn small" onClick={() => saveAi('api')} disabled={aiBusy}>
              保存并启用联网 Agent
            </button>
            {aiOnlineActive && (
              <button type="button" className="text-btn" onClick={() => saveAi('local')} disabled={aiBusy}>
                切回本地算法（离线）
              </button>
            )}
          </div>
          {aiMsg && <div className={`agent-api-msg ${aiMsg.tone === 'err' ? 'is-err' : 'is-ok'}`}>{aiMsg.text}</div>}
          <div className="settings-hint">联网模式下，API 会收到你的口味摘要与候选歌曲信息（歌名/歌手/来源）；本地数据不会自动同步。API 出错时会自动回退本地算法并在心动歌单里提示。API Key 不会通过 GET 接口返回，也不会写进日志。</div>
        </div>
        <div className="settings-actions">
          {heartData && <button type="button" className="ghost-btn small" onClick={onClearHeart}><Trash2 size={14} /> 清除上次心动歌单</button>}
          <button type="button" className="text-btn" onClick={() => onNavigate('heart')}><HeartPulse size={14} /> 去心动歌单</button>
        </div>
      </section>
      </details>

      <section className="settings-card">
        <div className="settings-card-head">
          <div className="settings-icon"><HardDrive size={20} /></div>
          <div><h2>本机数据</h2><p>这些资料保存在这台电脑的应用本地存储里，不会同步到云端。</p></div>
        </div>
        <div className="data-count-row">
          <div><strong>{library.favorites.length}</strong><span>红心</span></div>
          <div><strong>{historyCount}</strong><span>播放记录</span></div>
          <div><strong>{library.imported.length}</strong><span>已导入歌单</span></div>
          <div><strong>{heartData?.tracks?.length || 0}</strong><span>上次心动曲目</span></div>
        </div>
        <div className="settings-actions">
          <button
            type="button"
            className="ghost-btn danger"
            disabled={!hasLocal}
            onClick={onClearLocalData}
          ><Trash2 size={15} /> 清除本地资料（红心/历史/导入/心动）</button>
          <span className="settings-hint">不会删除你的网易云/QQ 音乐账号里的任何内容</span>
        </div>
      </section>

      <section className="settings-card about-card">
        <div className="settings-card-head">
          <div className="settings-icon"><Info size={20} /></div>
          <div><h2>关于听潮 TideMusic</h2><p>一款本地优先的双源音乐播放器 · v2.4.01「调音实验室版」</p></div>
        </div>
        <p className="about-text">
          听潮把网易云音乐和 QQ 音乐的歌放在同一个播放队列里，同时保留各自的来源标签与权益规则。
          它不提供盗版下载、不绕过 VIP / 版权保护：能不能听、能听多高音质，由你自己的账号权限与官方接口决定。
        </p>
        <div className="about-links">
          <span><ShieldCheck size={14} /> 非官方客户端 · 仅供个人学习使用</span>
          <span><LockKeyhole size={14} /> 无统计、无遥测、无额外云端</span>
        </div>
        <p className="settings-hint">快捷键：Space 播放/暂停 · ←/→ 快退/快进 5 秒 · ↑/↓ 音量 · L 歌词（输入框内不触发）。</p>
      </section>
    </div>
  );
}
