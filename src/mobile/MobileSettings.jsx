import React, { useCallback, useEffect, useRef, useState } from 'react';
import { UserRound, ChevronRight, AudioLines, Trash2, Info, ShieldCheck, Settings as SettingsIcon, Check, Activity, BatteryCharging, HardDrive, Palette, SlidersHorizontal } from 'lucide-react';
import { QUALITY_OPTIONS } from '../lib/format';
import { api } from '../lib/api';
import { getTideUsage, openTideBatterySettings, requestTideIgnoreBatteryOptimization, getTideCacheInfo, clearTideWebViewCache } from '../lib/nativeUsage';
import { THEMES, readImageFile, normalizeAppearance } from './appearance';

function localDataBytes() {
  let total = 0;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i) || '';
      const v = localStorage.getItem(k) || '';
      total += (k.length + v.length) * 2;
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
function fmtSpeed(n) {
  const s = fmtBytes(n);
  return s === '—' ? '—' : `${s}/s`;
}
function fmtUptime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '—';
  const m = Math.floor(sec / 60);
  if (m < 1) return `${Math.floor(sec)} 秒`;
  if (m < 60) return `${m} 分钟`;
  return `${Math.floor(m / 60)} 小时 ${m % 60} 分`;
}

export default function MobileSettings({
  session, quality, onQualityChange, onOpenAccount, onClearLocalData,
  appearance, onAppearanceChange, onPreviewSplash, onOpenLab,
}) {
  const ne = session?.sources?.netease || {};
  const qq = session?.sources?.qq || {};
  const ap = normalizeAppearance(appearance);
  const accountAvatar = ne.profile?.avatarUrl || qq.profile?.avatarUrl || '';
  const previewAvatar = ap.avatar || accountAvatar;
  const [appearanceMsg, setAppearanceMsg] = useState('');
  const rows = [
    { id: 'netease', label: '网易云音乐', connected: !!ne.connected, nick: ne.profile?.nickname || '' },
    { id: 'qq', label: 'QQ 音乐', connected: !!qq.connected, nick: qq.profile?.nickname || qq.profile?.nick || '' },
  ];
  const [usage, setUsage] = useState(null);
  const [netSpeed, setNetSpeed] = useState(null);
  const lastUsageRef = useRef(null);
  const [storage, setStorage] = useState(null);
  const [storageBusy, setStorageBusy] = useState('');
  const [storageMsg, setStorageMsg] = useState('');

  const refreshStorage = useCallback(async () => {
    let compileBytes = 0, tempBytes = 0, webViewBytes = 0;
    try { const s = await api.storageInfo(); compileBytes = s.compileBytes || 0; tempBytes = s.tempBytes || 0; } catch {}
    try { const c = await getTideCacheInfo(); if (c) webViewBytes = c.webViewBytes || 0; } catch {}
    setStorage({ localBytes: localDataBytes(), webViewBytes, compileBytes, tempBytes });
  }, []);
  useEffect(() => { refreshStorage(); }, [refreshStorage]);

  useEffect(() => {
    let alive = true;
    async function tick() {
      const u = await getTideUsage();
      if (!alive) return;
      if (!u) { setUsage(null); return; }
      const now = Date.now();
      const prev = lastUsageRef.current;
      if (prev) {
        const dt = Math.max(0.5, (now - prev.at) / 1000);
        const rx = Math.max(0, (u.rxBytes || 0) - (prev.rxBytes || 0)) / dt;
        const tx = Math.max(0, (u.txBytes || 0) - (prev.txBytes || 0)) / dt;
        setNetSpeed({ rx, tx, total: rx + tx });
      }
      lastUsageRef.current = { at: now, rxBytes: u.rxBytes || 0, txBytes: u.txBytes || 0 };
      setUsage(u);
    }
    tick();
    const id = window.setInterval(tick, 2000);
    return () => { alive = false; window.clearInterval(id); };
  }, []);

  async function clearWebView() {
    if (storageBusy) return;
    setStorageBusy('webview'); setStorageMsg('');
    const ok = await clearTideWebViewCache();
    await refreshStorage();
    setStorageMsg(ok ? 'WebView 缓存已清理（登录和本地听歌数据保留）' : '当前环境不支持清理 WebView 缓存');
    setStorageBusy('');
  }
  async function clearRuntime() {
    if (storageBusy) return;
    setStorageBusy('compile'); setStorageMsg('');
    try { await api.clearStorage('compile'); await refreshStorage(); setStorageMsg('Node 编译缓存已清理'); }
    catch (e) { setStorageMsg(e.message || '清理运行缓存失败'); }
    finally { setStorageBusy(''); }
  }
  async function handleAvatarFile(e) {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      const data = await readImageFile(f, 360, 0.88);
      onAppearanceChange && onAppearanceChange({ avatar: data });
      setAppearanceMsg('头像已更新');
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
    } catch (err) { setAppearanceMsg(err.message || '图片处理失败'); }
  }

  return (
    <section className="m-settings">
      <div className="m-eyebrow">SETTINGS · 本机设置</div>
      <h1>设置</h1>
      <p className="m-today-lead">音质、账号与本机数据都在这里。手机版没有桌面歌词。</p>
      {onOpenLab && (
        <button type="button" className="m-lab-entry" onClick={onOpenLab}>
          <span className="m-lab-entry-icon"><SlidersHorizontal size={18} /></span>
          <span className="m-lab-entry-copy"><strong>播放工具</strong><small>均衡器 · 本地音乐 · 下载 · 自接 API · 歌词字体</small></span>
          <ChevronRight size={16} />
        </button>
      )}

      <div className="m-set-card m-appearance-card">
        <div className="m-set-head">
          <span className="m-set-icon"><Palette size={17} /></span>
          <div><h3>外观与个性化</h3><p>主题、头像、开机画面立即生效；只保存在这台手机。</p></div>
        </div>

        <div className="m-appearance-block">
          <h4>界面渐变与透明度</h4>
          <div className="m-ui-slider-head"><span>渐变度</span><b>{ap.gradient}%</b></div>
          <input
            type="range" className="m-sleep-range m-ui-range" min="0" max="100" step="1"
            value={ap.gradient}
            onChange={e => onAppearanceChange && onAppearanceChange({ gradient: Number(e.target.value) })}
            aria-label="界面渐变度"
          />
          <div className="m-ui-slider-head"><span>透明度</span><b>{ap.transparency}%</b></div>
          <input
            type="range" className="m-sleep-range m-ui-range" min="0" max="100" step="1"
            value={ap.transparency}
            onChange={e => onAppearanceChange && onAppearanceChange({ transparency: Number(e.target.value) })}
            aria-label="界面透明度"
          />
          <p className="m-set-note">渐变度 0、透明度 0 就是原来的界面。手机越透明越像玻璃（透明卡片 + 模糊）；电脑越透明整窗越能看到后面的桌面。</p>
          <button
            type="button"
            className="m-mini-btn is-ghost"
            onClick={() => { onAppearanceChange && onAppearanceChange({ gradient: 0, transparency: 0 }); setAppearanceMsg('已恢复原界面（渐变 0 / 透明 0）'); }}
          >恢复原界面（0 / 0）</button>
        </div>

        <div className="m-appearance-block">
          <h4>颜色风格</h4>
          <div className="m-theme-grid">
            {THEMES.map(t => (
              <button
                type="button"
                key={t.id}
                className={`m-theme-chip ${ap.theme === t.id ? 'is-active' : ''}`}
                onClick={() => onAppearanceChange && onAppearanceChange({ theme: t.id })}
                style={{ '--sw-bg': t.bg, '--sw-accent': t.accent, '--sw-ink': t.ink }}
              >
                <i className="m-theme-dot" />
                <span>{t.name}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="m-appearance-block">
          <h4>头像</h4>
          <div className="m-avatar-edit">
            <span className="m-avatar-preview">
              {previewAvatar ? <img src={previewAvatar} alt="" referrerPolicy="no-referrer" /> : <span>听</span>}
            </span>
            <div>
              <p className="m-set-note">显示在首页右上角账号按钮与开机画面。未上传时优先用账号头像，否则用听潮图标。</p>
              <div className="m-inline-actions">
                <label className="m-mini-btn">上传头像<input type="file" accept="image/*" onChange={handleAvatarFile} /></label>
                {ap.avatar ? <button type="button" className="m-mini-btn is-ghost" onClick={() => { onAppearanceChange && onAppearanceChange({ avatar: '' }); setAppearanceMsg('头像已恢复为默认'); }}>恢复默认</button> : null}
              </div>
            </div>
          </div>
        </div>

        <div className="m-appearance-block">
          <div className="m-appearance-title">
            <h4>开机画面</h4>
            <button
              type="button"
              className={`m-toggle ${ap.splashEnabled ? 'is-on' : ''}`}
              onClick={() => onAppearanceChange && onAppearanceChange({ splashEnabled: !ap.splashEnabled })}
              aria-pressed={ap.splashEnabled}
            >{ap.splashEnabled ? '开启' : '关闭'}</button>
          </div>
          <p className="m-set-note">全屏背景图 + 品牌文字 + 右下角「跳过」，每次启动播放一次（原生启动后显示）。</p>
          <div className="m-appearance-line"><span>展示时长</span><b>{ap.splashSeconds.toFixed(1)} 秒</b></div>
          <input
            type="range"
            className="m-sleep-range m-appearance-range"
            min="0.8" max="4" step="0.1"
            value={ap.splashSeconds}
            onChange={e => onAppearanceChange && onAppearanceChange({ splashSeconds: Number(e.target.value) })}
            aria-label="开机画面时长"
          />
          <label className="m-splash-text-label">开场文字
            <input
              type="text"
              value={ap.splashText}
              maxLength={28}
              onChange={e => onAppearanceChange && onAppearanceChange({ splashText: e.target.value })}
              placeholder="把耳朵交给海风"
            />
          </label>
          <div className="m-inline-actions">
            <label className="m-mini-btn">上传背景图<input type="file" accept="image/*" onChange={handleSplashFile} /></label>
            {ap.splashImage ? <button type="button" className="m-mini-btn is-ghost" onClick={() => onAppearanceChange && onAppearanceChange({ splashImage: '' })}>用主题渐变</button> : null}
            <button type="button" className="m-mini-btn is-primary" onClick={() => onPreviewSplash && onPreviewSplash()}>预览开机画面</button>
          </div>
        </div>
        {appearanceMsg && <p className="m-set-note">{appearanceMsg}</p>}
      </div>

      <div className="m-set-card">
        <div className="m-set-head">
          <span className="m-set-icon"><UserRound size={17} /></span>
          <div><h3>音乐账号</h3><p>扫码登录后会同步歌单、红心与每日推荐。</p></div>
        </div>
        <div className="m-acct-list">
          {rows.map(r => (
            <div className="m-acct-row" key={r.id}>
              <span className={`m-auth-dot ${r.connected ? 'is-on' : ''}`} />
              <div><strong>{r.label}</strong><small>{r.connected ? (r.nick || '已连接') : '未连接'}</small></div>
              <em className={r.connected ? 'is-on' : ''}>{r.connected ? '已连接' : '未连接'}</em>
            </div>
          ))}
        </div>
        <button type="button" className="m-set-btn" onClick={onOpenAccount}>
          管理账号 / 扫码登录 <ChevronRight size={15} />
        </button>
      </div>

      <div className="m-set-card">
        <div className="m-set-head">
          <span className="m-set-icon"><AudioLines size={17} /></span>
          <div><h3>播放音质</h3><p>优先按你的选择请求，结束后会显示实际到手音质。</p></div>
        </div>
        <div className="m-set-quality-grid">
          {QUALITY_OPTIONS.map(q => (
            <button
              key={q.id}
              type="button"
              className={`m-set-q ${quality === q.id ? 'is-active' : ''}`}
              onClick={() => onQualityChange(q.id)}
            >
              <strong>{q.label}<small>{q.short}</small></strong>
              <span>{q.hint}</span>
              {quality === q.id && <i><Check size={11} /></i>}
            </button>
          ))}
        </div>
        <p className="m-set-note">无损 / Hi‑Res 需要账号对应权限；拿不到时自动回落。换音质会重新载入当前歌曲并尽量保留进度。</p>
      </div>

      <div className="m-set-card">
        <div className="m-set-head">
          <span className="m-set-icon"><Activity size={17} /></span>
          <div><h3>流量与电量</h3><p>只看听潮自己：流量来自 Android TrafficStats，电量来自电池服务。</p></div>
        </div>
        {usage ? (
          <>
            <div className="m-usage-grid">
              <div className="m-usage-cell">
                <small>开机以来流量</small>
                <strong>{fmtBytes((usage.rxBytes || 0) + (usage.txBytes || 0))}</strong>
                <span>↓ {fmtBytes(usage.rxBytes)} · ↑ {fmtBytes(usage.txBytes)}</span>
              </div>
              <div className="m-usage-cell">
                <small>实时网速</small>
                <strong>{netSpeed ? fmtSpeed(netSpeed.total) : '—'}</strong>
                <span>↓ {netSpeed ? fmtSpeed(netSpeed.rx) : '—'} · ↑ {netSpeed ? fmtSpeed(netSpeed.tx) : '—'}</span>
              </div>
              <div className="m-usage-cell">
                <small>当前电量</small>
                <strong><BatteryCharging size={16} /> {Number.isFinite(usage.batteryLevel) && usage.batteryLevel >= 0 ? `${usage.batteryLevel}%` : '—'}</strong>
                <span>{usage.isCharging ? '充电中' : '未充电'}{usage.temperatureC >= 0 ? ` · ${usage.temperatureC.toFixed(1)}°C` : ''}</span>
              </div>
              <div className="m-usage-cell">
                <small>电池优化</small>
                <strong>{usage.ignoringBatteryOptimizations ? '已忽略' : '未忽略'}</strong>
                <span>{usage.powerSaveMode ? '省电模式开' : '省电模式关'} · 运行 {fmtUptime(usage.uptimeSeconds)}</span>
              </div>
            </div>
            <div className="m-usage-actions">
              {!usage.ignoringBatteryOptimizations && (
                <button type="button" className="m-set-btn m-usage-btn" onClick={() => requestTideIgnoreBatteryOptimization()}>
                  申请忽略电池优化
                </button>
              )}
              <button type="button" className="m-set-btn m-usage-btn" onClick={() => openTideBatterySettings()}>
                查看系统电量使用
              </button>
            </div>
            <p className="m-set-note">流量是该 App UID 自开机以来的网络收发，网速每 2 秒采样。系统不向普通 App 开放逐应用耗电明细，所以这里显示当前电量、充电 / 温度与电池优化状态；点「查看系统电量使用」可看厂商的听潮耗电排行。</p>
          </>
        ) : (
          <p className="m-set-note">流量与电量监测仅在 Android 独立版可用。</p>
        )}
      </div>

      <div className="m-set-card">
        <div className="m-set-head">
          <span className="m-set-icon"><HardDrive size={17} /></span>
          <div><h3>存储与缓存</h3><p>歌曲不落盘；这里只统计缓存和本机小数据。</p></div>
        </div>
        {storage ? (
          <div className="m-usage-grid">
            <div className="m-usage-cell">
              <small>本机数据</small>
              <strong>{fmtBytes(storage.localBytes)}</strong>
              <span>收藏 / 统计 / 今日想听</span>
            </div>
            <div className="m-usage-cell">
              <small>WebView 缓存</small>
              <strong>{fmtBytes(storage.webViewBytes)}</strong>
              <span>网页资源 / 脚本缓存</span>
            </div>
            <div className="m-usage-cell">
              <small>Node 编译缓存</small>
              <strong>{fmtBytes(storage.compileBytes)}</strong>
              <span>加快下次启动</span>
            </div>
            <div className="m-usage-cell">
              <small>临时文件</small>
              <strong>{fmtBytes(storage.tempBytes)}</strong>
              <span>anonymous token 等</span>
            </div>
          </div>
        ) : <p className="m-set-note">正在读取缓存占用…</p>}
        <div className="m-usage-actions">
          <button type="button" className="m-set-btn m-usage-btn" onClick={clearWebView} disabled={!!storageBusy}>
            {storageBusy === 'webview' ? '清理中…' : '清 WebView 缓存'}
          </button>
          <button type="button" className="m-set-btn m-usage-btn" onClick={clearRuntime} disabled={!!storageBusy}>
            {storageBusy === 'compile' ? '清理中…' : '清 Node 编译缓存'}
          </button>
        </div>
        {storageMsg && <p className="m-set-note">{storageMsg}</p>}
        <p className="m-set-note">清缓存不会退出登录（登录凭据在 data/auth.json，不属于缓存）；听歌数据 / 收藏的清理在下面「本机数据」卡片。歌词内存缓存每次最多保留 60 首，统计按最近一年裁剪。</p>
      </div>

      <div className="m-set-card">
        <div className="m-set-head">
          <span className="m-set-icon"><ShieldCheck size={17} /></span>
          <div><h3>本机数据</h3><p>听歌数据、收藏、历史和账号凭据只保存在这台手机，不上传。</p></div>
        </div>
        <button type="button" className="m-set-danger" onClick={onClearLocalData}>
          <Trash2 size={14} /> 清空本机听歌数据 / 收藏
        </button>
        <p className="m-set-note">不会退出账号，也不会删除账号里的云端歌单；会清空这台手机的口味、历史、收藏和听歌统计。</p>
      </div>

      <div className="m-set-card">
        <div className="m-set-head">
          <span className="m-set-icon"><Info size={17} /></span>
          <div><h3>关于听潮 TideMusic</h3><p>独立手机版 · v2.4.01「调音实验室版」</p></div>
        </div>
        <p className="m-set-note">内嵌 Node 24 手机运行时与完整后端，不需要电脑、不需要同一个 Wi‑Fi，也不需要配对链接。手机和电脑的听歌数据分开记录。首次打开会申请通知权限，用于通知栏 / 控制中心的媒体控制；拒绝不影响播放。</p>
      </div>
      <div className="m-set-foot"><SettingsIcon size={12} /> 听潮 TideMusic · 手机版设置</div>
    </section>
  );
}
