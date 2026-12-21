import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  SlidersHorizontal, Headphones, HardDrive, Link2, Palette, Play, Trash2, Upload,
  Music2, Download, Check, AlertTriangle, RefreshCw, PlugZap, Volume2, FileAudio,
  Sparkles, Loader2, X, ListMusic, ChevronRight, FolderOpen,
} from 'lucide-react';
import { api } from '../lib/api';
import {
  EQ_TYPE_OPTIONS, EQ_PRESETS, normalizeEq, computeEqResponse, presetEqFilters, defaultEqFilters,
} from '../lib/audioFx';
import { listAudioOutputs, pickAudioOutput, outputSupported } from '../lib/audioOutput';
import { listLocalTracks, importLocalFiles, deleteLocalTrack, revealFolder } from '../lib/localMusic';
import { useDownloads, downloadTrack } from '../lib/downloads';
import { LYRIC_FONTS, lyricFontInfo } from '../mobile/appearance';
import { formatDuration } from '../lib/format';
import './audioLab.css';

const TABS = [
  { id: 'eq', label: '均衡器', icon: SlidersHorizontal },
  { id: 'local', label: '本地音乐', icon: HardDrive },
  { id: 'free', label: '免费源', icon: Sparkles },
  { id: 'api', label: '自接 API', icon: PlugZap },
  { id: 'look', label: '外观', icon: Palette },
];

function fmtSize(n) {
  if (!Number.isFinite(n) || n <= 0) return '';
  return n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
}

export default function AudioLabView({
  mobile = false, eq, onEqChange, outputDeviceId, onOutputDeviceChange,
  appearance, onAppearanceChange, notify, currentTrack, quality = 'lossless', onPlayTracks, initialTab = 'eq',
}) {
  const [tab, setTab] = useState(initialTab || 'eq');
  useEffect(() => { if (initialTab) setTab(initialTab); }, [initialTab]);
  const eqn = useMemo(() => normalizeEq(eq), [eq]);
  const downloads = useDownloads();
  const [devices, setDevices] = useState([]);
  const [devBusy, setDevBusy] = useState(false);
  const [devMsg, setDevMsg] = useState('');
  const [localTracks, setLocalTracks] = useState([]);
  const [localLoading, setLocalLoading] = useState(true);
  const [localError, setLocalError] = useState('');
  const [importing, setImporting] = useState(null);
  const fileRef = useRef(null);
  const dragRef = useRef(false);

  const commitEq = (patch) => onEqChange(normalizeEq({ ...eqn, ...patch }));

  const refreshDevices = useCallback(async () => {
    setDevBusy(true);
    try { const list = await listAudioOutputs(); setDevices(list); }
    catch (e) { setDevMsg(e.message || '读取输出设备失败'); }
    finally { setDevBusy(false); }
  }, []);
  useEffect(() => {
    if (!outputSupported()) return undefined;
    refreshDevices();
    const onChange = () => refreshDevices();
    if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) navigator.mediaDevices.addEventListener('devicechange', onChange);
    return () => { if (navigator.mediaDevices && navigator.mediaDevices.removeEventListener) navigator.mediaDevices.removeEventListener('devicechange', onChange); };
  }, [refreshDevices]);

  const refreshLocal = useCallback(async () => {
    setLocalLoading(true); setLocalError('');
    try { setLocalTracks(await listLocalTracks()); }
    catch (e) { setLocalError(e.message || '读取本地音乐失败'); }
    finally { setLocalLoading(false); }
  }, []);
  useEffect(() => { refreshLocal(); }, [refreshLocal]);
  useEffect(() => {
    const onLocalChanged = () => refreshLocal();
    window.addEventListener('tide:local-changed', onLocalChanged);
    return () => window.removeEventListener('tide:local-changed', onLocalChanged);
  }, [refreshLocal]);

  async function doImport(files) {
    if (!files || !files.length || importing) return;
    setLocalError(''); setImporting({ index: 0, total: files.length, name: files[0].name });
    try {
      const res = await importLocalFiles(files, p => setImporting(p));
      await refreshLocal();
      if (res.tracks.length) {
        notify && notify(`已导入 ${res.tracks.length} 首本地音乐`, 'success');
      }
      if (res.errors.length) {
        setLocalError(`有 ${res.errors.length} 个文件失败：${res.errors.map(x => `${x.name}（${x.error}）`).join('；').slice(0, 300)}`);
      }
    } catch (e) {
      setLocalError(e.message || '导入失败');
    } finally { setImporting(null); if (fileRef.current) fileRef.current.value = ''; }
  }
  async function removeLocal(trackToDelete) {
    if (!trackToDelete) return;
    if (!window.confirm(`从本地音乐库移除《${trackToDelete.title}》？\n音频文件会从听潮的本地库中删除。`)) return;
    try { await deleteLocalTrack(trackToDelete.id); await refreshLocal(); notify && notify('已移除本地音乐'); }
    catch (e) { notify && notify(e.message || '移除失败'); }
  }

  const currentLocal = currentTrack && currentTrack.source === 'local';
  const downloadDir = (localTracks.find(t => t && t.dirPath) || {}).dirPath || '';
  const hasDesktopBridge = typeof window !== 'undefined' && !!(window.chrome && window.chrome.webview);
  function openFolder(dir) {
    if (!dir) return;
    const ok = revealFolder(dir);
    if (ok) { notify && notify('正在打开音乐文件夹…', 'info'); return; }
    try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(dir).catch(() => {}); } catch {}
    notify && notify(`音乐文件夹：${dir}`, 'info');
  }
  const exampleFont = lyricFontInfo(appearance?.lyricFont);

  return (
    <div className={`lab-view ${mobile ? 'is-mobile' : ''}`}>
      <header className="lab-head">
        <div>
          <span className="lab-kicker">SOUND LAB · 播放工具</span>
          <h1>调音与扩展</h1>
          <p>按需开启，所有偏好只保存在这台设备上。</p>
        </div>
        <div className="lab-tabs" role="tablist" aria-label="播放工具分类">
          {TABS.map(t => {
            const Icon = t.icon;
            return (
              <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'is-active' : ''} onClick={() => setTab(t.id)}>
                <Icon size={14} /> {t.label}
              </button>
            );
          })}
        </div>
      </header>

      {tab === 'eq' && (
        <div className="lab-pane">
          <ParametricEqPanel eqn={eqn} commitEq={commitEq} />

          <section className="lab-card">
            <div className="lab-card-head">
              <div>
                <span className="lab-card-kicker">OUTPUT ROUTING</span>
                <h2>音频输出设备</h2>
                <p>浏览器/WebView 支持时，用 setSinkId 把当前播放切到指定设备。</p>
              </div>
              <HeartphonesIcon />
            </div>
            {!outputSupported() ? (
              <div className="lab-note lab-note-warn"><AlertTriangle size={15} /><span>当前内核不支持切换输出设备，将由系统决定（手机可在系统蓝牙/音频路由里切换）。</span></div>
            ) : (
              <>
                <label className="lab-field lab-select-field">
                  <span>当前输出</span>
                  <select value={outputDeviceId || ''} onChange={e => { onOutputDeviceChange(e.target.value); setDevMsg(e.target.value ? '已选择设备，下一帧开始切换。' : '已恢复系统默认输出。'); }}>
                    <option value="">系统默认（跟随系统）</option>
                    {devices.map((d, i) => <option key={`${d.deviceId}-${i}`} value={d.deviceId}>{d.label}</option>)}
                  </select>
                </label>
                <div className="lab-inline-actions">
                  <button type="button" className="lab-btn" onClick={refreshDevices} disabled={devBusy}><RefreshCw size={13} /> 刷新设备</button>
                  <button type="button" className="lab-btn lab-btn-primary" onClick={async () => {
                    try { const d = await pickAudioOutput(); onOutputDeviceChange(d.deviceId); setDevMsg(`已选择：${d.label}`); refreshDevices(); }
                    catch (e) { if (e && e.name !== 'AbortError' && e.name !== 'NotAllowedError') setDevMsg(e.message || '无法打开选择器'); }
                  }}><Volume2 size={14} /> 选择设备…</button>
                </div>
                {devices.length === 0 && !devBusy && <p className="lab-hint">没有读到带名字的设备。可先点「选择设备…」授权；或在系统设置里切换默认输出。</p>}
                {devMsg && <p className="lab-hint">{devMsg}</p>}
              </>
            )}
          </section>
        </div>
      )}

      {tab === 'local' && (
        <div className="lab-pane">
          <section className="lab-card lab-local-card">
            <div className="lab-card-head">
              <div>
                <span className="lab-card-kicker">LOCAL LIBRARY</span>
                <h2>本地音乐</h2>
                <p>导入的音频保存在本机 IndexedDB，不上传。下载的歌曲会直接收进这里——不会弹浏览器下载页。读得到 ID3 的标题/歌手/专辑/封面；读不到就按文件名。</p>
              </div>
              <FileAudio size={22} />
            </div>
            <div className="lab-local-toolbar">
              <button
                type="button"
                className="lab-btn lab-btn-primary lab-wide-btn"
                disabled={!currentTrack || !!currentLocal}
                onClick={() => currentTrack && downloadTrack(currentTrack, quality, m => notify && notify(m, 'info'))}
              >
                <Download size={15} /> {currentTrack ? (currentLocal ? '当前歌曲已在本地音乐' : `下载当前播放到本地音乐 · ${currentTrack.title.length > 18 ? currentTrack.title.slice(0, 17) + '…' : currentTrack.title}`) : '先播放一首歌再下载'}
              </button>
              {hasDesktopBridge && downloadDir && <button type="button" className="lab-btn" onClick={() => openFolder(downloadDir)}><FolderOpen size={14} /> 打开音乐文件夹</button>}
            </div>
            {downloads.items.length > 0 && (
              <div className="lab-download-tasks">
                {downloads.items.slice(0, 6).map(d => (
                  <div className={`lab-download-row is-${d.status}`} key={d.id}>
                    <span className="lab-download-ico">{d.status === 'downloading' ? <Loader2 size={15} /> : <AlertTriangle size={15} />}</span>
                    <span className="lab-download-copy">
                      <strong>{d.title}</strong>
                      <small>{d.status === 'downloading' ? `正在下载并放入本地音乐${d.progress ? ` · ${d.progress}%` : ''}` : (d.error || '')}</small>
                      {d.status === 'downloading' && <i className="lab-progress"><b style={{ width: `${d.progress || 0}%` }} /></i>}
                    </span>
                    {d.status !== 'downloading' && <button type="button" className="lab-icon-btn" onClick={() => downloads.clearItem(d.id)} aria-label="移除下载错误"><X size={13} /></button>}
                  </div>
                ))}
                <button type="button" className="lab-task-clear" onClick={downloads.clearFinished}>清除失败的下载</button>
              </div>
            )}
            <div
              className="lab-drop" role="button" tabIndex={0}
              onClick={() => fileRef.current && fileRef.current.click()}
              onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileRef.current && fileRef.current.click(); } }}
              onDragOver={e => { e.preventDefault(); dragRef.current = true; }}
              onDragLeave={() => { dragRef.current = false; }}
              onDrop={e => { e.preventDefault(); dragRef.current = false; doImport(e.dataTransfer.files); }}
            >
              <Upload size={19} />
              <span>{importing ? `正在导入 ${Math.min(importing.index + 1, importing.total)} / ${importing.total}：${importing.name}` : '导入音频文件（可多选）'}</span>
              <small>MP3 / FLAC / M4A / WAV / OGG / OPUS · 点击选择或把文件拖到这里</small>
            </div>
            <input ref={fileRef} className="lab-file-input" type="file" accept="audio/*,.mp3,.flac,.m4a,.wav,.ogg,.opus,.aac,.wma" multiple onChange={e => doImport(e.target.files)} />
            {localError && <div className="lab-note lab-note-warn"><AlertTriangle size={15} /><span>{localError}</span></div>}
            {localLoading ? <div className="lab-loading"><Loader2 size={16} /> 正在读取本地音乐库…</div> : localTracks.length === 0 ? (
              <p className="lab-empty">本地音乐库还没歌。导入音频，或在播放时点「下载当前播放到本地音乐」。</p>
            ) : (
              <div className="lab-track-list">
                {localTracks.map((t, i) => (
                  <div className="lab-track-row" key={t.id}>
                    <span className="lab-track-cover">{t.cover ? <img src={t.cover} alt="" /> : <Music2 size={18} />}</span>
                    <span className="lab-track-copy"><strong>{t.title}{t.origin === 'download' && <em className="lab-origin">下载</em>}</strong><small>{t.artistText}{t.album ? ` · ${t.album}` : ''} · {formatDuration(t.durationMs)} · {fmtSize(t.size)}</small></span>
                    {t.dirPath && <button type="button" className="lab-icon-btn" onClick={() => openFolder(t.dirPath)} aria-label={`打开 ${t.title} 所在文件夹`} title="打开所在文件夹"><FolderOpen size={14} /></button>}
                    <button type="button" className="lab-icon-btn" onClick={() => onPlayTracks && onPlayTracks(localTracks, i)} aria-label={`播放本地音乐 ${t.title}`} title="播放"><Play size={15} /></button>
                    <button type="button" className="lab-icon-btn is-danger" onClick={() => removeLocal(t)} aria-label={`移除本地音乐 ${t.title}`} title="移除"><Trash2 size={14} /></button>
                  </div>
                ))}
              </div>
            )}
            <p className="lab-hint">{downloadDir ? <>下载的文件位置：<code>{downloadDir}</code>；完成后会自动切到本地音乐板块。</> : '下载的歌曲会直接收进本地音乐，不再经过浏览器下载页面。'}</p>
          </section>
        </div>
      )}

      {tab === 'free' && <FreeSourcePane notify={notify} />}
      {tab === 'api' && <CustomApiPane notify={notify} />}

      {tab === 'look' && (
        <div className="lab-pane">
          <section className="lab-card">
            <div className="lab-card-head">
              <div>
                <span className="lab-card-kicker">LYRIC TYPOGRAPHY</span>
                <h2>歌词字体</h2>
                <p>选择会立即应用到正在显示的歌词。字体来自系统可用字体；缺失时自动回退。</p>
              </div>
              <Sparkles size={22} />
            </div>
            <div className="lab-font-grid">
              {LYRIC_FONTS.map(f => (
                <button type="button" key={f.id} className={`lab-font-card ${exampleFont.id === f.id ? 'is-active' : ''}`} onClick={() => onAppearanceChange && onAppearanceChange({ lyricFont: f.id })} style={{ fontFamily: f.stack }}>
                  <span className="lab-font-sample">让歌词像海风一样流动</span>
                  <span className="lab-font-name"><strong>{f.name}</strong><small>{f.sub}</small></span>
                  {exampleFont.id === f.id && <Check size={15} />}
                </button>
              ))}
            </div>
          </section>

          <section className="lab-card">
            <div className="lab-card-head">
              <div>
                <span className="lab-card-kicker">FLOWING LIGHT</span>
                <h2>流动光效</h2>
                <p>两个径向光团缓慢移动；无 blur、无逐帧 JS。会在「减少动态效果」时自动停下。</p>
              </div>
              <button type="button" role="switch" aria-checked={!!appearance?.flowLight} className={`lab-switch ${appearance?.flowLight ? 'is-on' : ''}`} onClick={() => onAppearanceChange && onAppearanceChange({ flowLight: !appearance?.flowLight })}>
                <span /> {appearance?.flowLight ? '开' : '关'}
              </button>
            </div>
            <div className={`lab-flow-preview ${appearance?.flowLight ? 'is-on' : ''}`} aria-hidden="true"><i /><b /></div>
            <p className="lab-hint">{appearance?.flowLight ? '关闭后可进一步降低 GPU/电量占用。' : '已关闭，界面保持静态。'}</p>
          </section>
        </div>
      )}
    </div>
  );
}

function fmtHz(f) {
  const n = Number(f) || 0;
  return n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(/\.0$/, '')} kHz` : `${Math.round(n)} Hz`;
}
function eqSafeDb(v) { return v > 0 ? `+${v}` : String(v); }
const EQ_FREQ_TICKS = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];
const EQ_DB_TICKS = [12, 6, 0, -6, -12];

function EqResponseGraph({ eq }) {
  const points = useMemo(() => computeEqResponse(eq, 161), [eq]);
  const W = 820, H = 226, L = 38, R = 26, T = 10, B = 25;
  const pw = W - L - R, ph = H - T - B;
  const xFor = f => L + (Math.log10(Math.max(20, f) / 20) / Math.log10(1000)) * pw;
  const yFor = db => T + ((14 - Math.max(-14, Math.min(14, db))) / 28) * ph;
  let line = '';
  for (let i = 0; i < points.length; i++) {
    line += `${i ? 'L' : 'M'}${xFor(points[i].freq).toFixed(1)} ${yFor(points[i].db).toFixed(1)} `;
  }
  const area = `${line}L${xFor(20000).toFixed(1)} ${yFor(0).toFixed(1)} L${xFor(20).toFixed(1)} ${yFor(0).toFixed(1)} Z`;
  return (
    <div className="lab-eq-graph">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="均衡器频率响应曲线">
        <defs>
          <linearGradient id="labEqFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--theme-accent, var(--cyan, #0b9cc9))" stopOpacity=".22" />
            <stop offset="100%" stopColor="var(--theme-accent, var(--cyan, #0b9cc9))" stopOpacity="0" />
          </linearGradient>
        </defs>
        {EQ_DB_TICKS.map(db => (
          <g key={db}>
            <line x1={L} x2={W - R} y1={yFor(db)} y2={yFor(db)} className={db === 0 ? 'eq-grid eq-zero' : 'eq-grid'} />
            <text x={L - 7} y={yFor(db) + 3} textAnchor="end" className="eq-axis-text">{db > 0 ? `+${db}` : db}</text>
          </g>
        ))}
        {EQ_FREQ_TICKS.map(f => (
          <g key={f}>
            <line x1={xFor(f)} x2={xFor(f)} y1={T} y2={H - B} className="eq-grid eq-vgrid" />
            <text x={xFor(f)} y={H - 7} textAnchor="middle" className="eq-axis-text">{f >= 1000 ? `${f / 1000}k` : f}</text>
          </g>
        ))}
        <text x={L - 7} y={T + 2} textAnchor="end" className="eq-axis-text">dB</text>
        <path d={area} fill="url(#labEqFill)" />
        <path d={line.trim()} className="eq-response-line" />
      </svg>
    </div>
  );
}

function ParametricEqPanel({ eqn, commitEq }) {
  const filters = eqn.filters;
  const setFilter = (i, patch) => {
    const next = filters.map((f, j) => (j === i ? { ...f, ...patch } : f));
    commitEq({ filters: next, preset: 'custom' });
  };
  const resetBand = i => setFilter(i, defaultEqFilters()[i]);
  const applyPreset = p => commitEq({ preset: p.id, filters: presetEqFilters(p.id), enabled: true });
  const resetAll = () => commitEq({ preset: 'flat', filters: presetEqFilters('flat'), preamp: 0, enabled: true });
  return (
    <section className="lab-card lab-eq-card">
      <div className="lab-card-head">
        <div>
          <span className="lab-card-kicker">10-BAND PARAMETRIC EQ</span>
          <h2>参数均衡器</h2>
          <p>曲线来自 Biquad 的实际频率响应。每段可调类型、频率、增益、Q；改 EQ 不会重启歌曲，也不会新建 AudioContext。</p>
        </div>
        <button type="button" role="switch" aria-checked={eqn.enabled} className={`lab-switch ${eqn.enabled ? 'is-on' : ''}`} onClick={() => commitEq({ enabled: !eqn.enabled })}>
          <span /> {eqn.enabled ? 'EQ 开' : 'EQ 关'}
        </button>
      </div>
      <div className="lab-eq-master">
        <span className="lab-eq-master-title">频率响应</span>
        <label className="lab-preamp">
          <span>预增益</span>
          <input type="range" min={-12} max={12} step={0.5} value={eqn.preamp} onChange={e => commitEq({ preamp: Number(e.target.value) })} aria-label="预增益" />
          <b>{eqSafeDb(eqn.preamp)} dB</b>
        </label>
      </div>
      <div className={eqn.enabled ? '' : 'lab-eq-dim'}><EqResponseGraph eq={eqn} /></div>
      <div className="lab-eq-graph-note"><span>20 Hz — 20 kHz · 对数坐标</span><span>{eqn.enabled ? '实时生效' : 'EQ 已旁通 · 曲线预览'}</span></div>
      <div className="lab-presets" aria-label="均衡器预设">
        {EQ_PRESETS.map(p => (
          <button key={p.id} type="button" className={eqn.preset === p.id && eqn.enabled ? 'is-active' : ''} onClick={() => applyPreset(p)}>{p.label}</button>
        ))}
        {eqn.preset === 'custom' && <span className="lab-preset-custom">自定义</span>}
        <button type="button" className="lab-reset" onClick={resetAll}><RefreshCw size={12} /> 重置</button>
      </div>
      <div className="lab-band-rack" aria-label="参数均衡器频段（可横向滚动）">
        {filters.map((f, i) => {
          const noGain = f.type === 'lowpass' || f.type === 'highpass' || f.type === 'notch';
          const pos = Math.round(Math.log(f.freq / 20) / Math.log(1000) * 1000);
          return (
            <article className={`lab-band-card ${f.enabled ? '' : 'is-off'}`} key={i}>
              <header><span>BAND {String(i + 1).padStart(2, '0')}</span><button type="button" role="switch" aria-checked={f.enabled} aria-label={`启用第 ${i + 1} 段`} className={`lab-mini-switch ${f.enabled ? 'is-on' : ''}`} onClick={() => setFilter(i, { enabled: !f.enabled })}><i /></button></header>
              <label className="lab-band-type"><span>类型</span><select value={f.type} onChange={e => setFilter(i, { type: e.target.value })}>{EQ_TYPE_OPTIONS.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}</select></label>
              <label className="lab-band-param"><span>频率 <b>{fmtHz(f.freq)}</b></span><input type="range" min={0} max={1000} step={1} value={pos} onChange={e => setFilter(i, { freq: Math.round(20 * Math.pow(1000, Number(e.target.value) / 1000)) })} aria-label={`第 ${i + 1} 段频率`} /></label>
              <label className={`lab-band-param ${noGain ? 'is-muted' : ''}`}><span>增益 <b>{eqSafeDb(f.gain)} dB</b></span><input type="range" min={-15} max={15} step={0.5} value={f.gain} disabled={noGain} onChange={e => setFilter(i, { gain: Number(e.target.value) })} aria-label={`第 ${i + 1} 段增益`} /></label>
              <label className="lab-band-param"><span>Q <b>{f.q.toFixed(2)}</b></span><input type="range" min={0.2} max={18} step={0.1} value={f.q} onChange={e => setFilter(i, { q: Number(e.target.value) })} aria-label={`第 ${i + 1} 段 Q`} /></label>
              <button type="button" className="lab-band-reset" onClick={() => resetBand(i)}>重置 B{String(i + 1).padStart(2, '0')}</button>
            </article>
          );
        })}
      </div>
      <div className="lab-eq-foot"><span>低音</span><span>中频</span><span>高音</span><em>← 频段卡可横向滚动 · 参数自动记忆</em></div>
    </section>
  );
}

function HeartphonesIcon() { return <Headphones size={22} />; }

function FreeSourcePane({ notify }) {
  const [cfg, setCfg] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [testQ, setTestQ] = useState('lofi');
  const [testing, setTesting] = useState(false);
  const [testMsg, setTestMsg] = useState(null);

  useEffect(() => {
    let alive = true;
    api.freeSourcesConfig()
      .then(r => { if (alive) setCfg(r); })
      .catch(e => { if (alive) setLoadError(e.message || '读取免费源配置失败'); });
    return () => { alive = false; };
  }, []);

  function patch(p) { setCfg(prev => ({ ...(prev || {}), ...p })); setMsg(null); }

  async function save() {
    if (!cfg || busy) return;
    setBusy(true); setMsg(null);
    try {
      const r = await api.freeSourcesSave({
        audius: !!cfg.audius,
        openverse: !!cfg.openverse,
        jamendoClientId: cfg.jamendoClientId || '',
      });
      setCfg(r);
      const names = (r.enabled || []).map(id => id === 'audius' ? 'Audius' : id === 'openverse' ? 'Openverse' : 'Jamendo');
      setMsg({ tone: 'success', text: names.length ? `已保存，已启用：${names.join(' / ')}。下一次搜索起参与“全部”搜索。` : '已保存；当前没有启用任何免费源。' });
      notify && notify('免费音乐源配置已保存', 'success');
    } catch (e) {
      setMsg({ tone: 'error', text: e.message || '保存失败' });
    } finally { setBusy(false); }
  }

  async function runTest() {
    if (testing) return;
    setTesting(true); setTestMsg(null);
    try {
      const r = await api.freeSourcesTest(testQ);
      const sample = r.sample && r.sample.length ? '：' + r.sample.map(x => `${x.title} — ${x.artistText}（${x.source}）`).join(' / ') : '';
      const warnings = r.warnings && r.warnings.length ? '；' + r.warnings.map(w => `${w.source}: ${w.error}`).join('；') : '';
      setTestMsg({ tone: (r.warnings && r.warnings.length) || !r.count ? 'error' : 'success', text: `${r.message || '测试完成'}${sample}${warnings}` });
    } catch (e) {
      setTestMsg({ tone: 'error', text: e.message || '测试失败' });
    } finally { setTesting(false); }
  }

  if (loadError) return <div className="lab-pane"><div className="lab-card"><div className="lab-note lab-note-warn"><AlertTriangle size={15} /><span>{loadError}</span></div></div></div>;
  if (!cfg) return <div className="lab-pane"><div className="lab-card"><div className="lab-loading"><Loader2 size={16} /> 正在读取配置…</div></div></div>;
  const hasSource = !!cfg.audius || !!cfg.openverse || !!(cfg.jamendoClientId || '').trim();

  return (
    <div className="lab-pane">
      <section className="lab-card">
        <div className="lab-card-head">
          <div>
            <span className="lab-card-kicker">FREE &amp; OPEN SOURCES</span>
            <h2>免费音乐源</h2>
            <p>把 Audius、Openverse 和 Jamendo 接进搜索。Audius 无需 key；Openverse 是 CC 音频聚合；Jamendo 填上你自己的免费 client_id 后启用。</p>
          </div>
          <Sparkles size={22} />
        </div>
        <div className="lab-note"><AlertTriangle size={15} /><span><b>免费不等于 VIP 破解</b>：这些是各自独立的曲库。网易云 / QQ 的会员与版权限制不变；Audius 的许可见每首歌的 license（可能是 All rights reserved），Openverse 结果带 CC 许可，Jamendo 需要你的免费 client_id。</span></div>
        <div className="lab-api-top">
          <label className="lab-field lab-field-inline"><input type="checkbox" checked={!!cfg.audius} onChange={e => patch({ audius: e.target.checked })} /> <span>启用 Audius <em>（默认开 · 无需 key）</em></span></label>
          <label className="lab-field lab-field-inline"><input type="checkbox" checked={!!cfg.openverse} onChange={e => patch({ openverse: e.target.checked })} /> <span>启用 Openverse <em>（CC 聚合 · 当前网络可能超时）</em></span></label>
        </div>
        <div className="lab-form-grid">
          <label className="lab-field lab-span-2"><span>Jamendo client_id <em>留空不启用 · 在 devportal.jamendo.com 免费申请</em></span><input value={cfg.jamendoClientId || ''} onChange={e => patch({ jamendoClientId: e.target.value })} placeholder="粘贴免费 Client ID" spellCheck="false" autoComplete="off" /></label>
        </div>
        <p className="lab-hint">启用后，这些源会参与“全部”搜索；在搜索结果里可按 Audius / Openverse / Jamendo 单独筛选。Openverse 默认关闭，避免当前网络超时拖慢每次搜索。Jamendo 只有填了 client_id 才会启用。</p>
        <div className="lab-inline-actions">
          <button type="button" className="lab-btn lab-btn-primary" onClick={save} disabled={busy}>{busy ? <Loader2 size={14} /> : <Check size={14} />} 保存免费源配置</button>
          <button type="button" className="lab-btn" onClick={async () => { try { setCfg(await api.freeSourcesConfig()); setMsg({ tone: 'success', text: '已重新读取配置。' }); } catch {} }}><RefreshCw size={13} /> 重读</button>
        </div>
        {msg && <div className={`lab-note ${msg.tone === 'error' ? 'lab-note-warn' : 'lab-note-ok'}`}><span>{msg.text}</span></div>}
        <div className="lab-api-test">
          <label className="lab-field lab-field-inline"><span>测试搜索词</span><input value={testQ} onChange={e => setTestQ(e.target.value)} /></label>
          <button type="button" className="lab-btn" onClick={runTest} disabled={testing || !hasSource}>{testing ? <Loader2 size={13} /> : <PlugZap size={14} />} 测试已启用源</button>
        </div>
        {testMsg && <div className={`lab-note ${testMsg.tone === 'error' ? 'lab-note-warn' : 'lab-note-ok'}`}><span>{testMsg.text}</span></div>}
      </section>
    </div>
  );
}

function CustomApiPane({ notify }) {
  const [cfg, setCfg] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [headersText, setHeadersText] = useState('');
  const [clearHeaders, setClearHeaders] = useState(false);
  const [testQ, setTestQ] = useState('周杰伦');
  const [testing, setTesting] = useState(false);
  const [testMsg, setTestMsg] = useState(null);

  useEffect(() => {
    let alive = true;
    api.customApiConfig().then(r => { if (alive) setCfg(r); }).catch(e => { if (alive) setLoadError(e.message || '读取配置失败'); });
    return () => { alive = false; };
  }, []);

  function patch(p) { setCfg(prev => ({ ...(prev || {}), ...p })); setMsg(null); }

  async function save() {
    if (!cfg || busy) return;
    let headers;
    if (headersText.trim()) {
      try { headers = JSON.parse(headersText); if (!headers || typeof headers !== 'object' || Array.isArray(headers)) throw new Error('必须是 JSON 对象'); }
      catch (e) { setMsg({ tone: 'error', text: '请求头 JSON 格式不对：' + (e.message || '') }); return; }
    }
    setBusy(true); setMsg(null);
    try {
      const r = await api.customApiSave({
        enabled: !!cfg.enabled, name: cfg.name || '', baseUrl: cfg.baseUrl || '',
        searchPath: cfg.searchPath || '', songPath: cfg.songPath || '', lyricPath: cfg.lyricPath || '',
        headers, clearHeaders,
      });
      setCfg(r); setHeadersText(''); setClearHeaders(false);
      setMsg({ tone: 'success', text: r.active ? '已保存并启用；下一次搜索就会把它算进去。' : '已保存。启用后才会参与搜索。' });
      notify && notify(r.active ? '自定义音乐 API 已启用' : '自定义音乐 API 配置已保存', 'success');
    } catch (e) { setMsg({ tone: 'error', text: e.message || '保存失败' }); }
    finally { setBusy(false); }
  }
  async function runTest() {
    if (testing) return;
    setTesting(true); setTestMsg(null);
    try { const r = await api.customApiTest(testQ); setTestMsg({ tone: 'success', text: `${r.message || '连接成功'}${r.sample && r.sample.length ? '：' + r.sample.map(x => `${x.title} — ${x.artistText}`).join(' / ') : ''}` }); }
    catch (e) { setTestMsg({ tone: 'error', text: e.message || '测试失败' }); }
    finally { setTesting(false); }
  }
  function fillNeteasePreset() {
    patch({ name: cfg?.name || '我的网易云 API', baseUrl: cfg?.baseUrl || 'http://127.0.0.1:3000', searchPath: '/search?keywords={q}&limit={limit}&offset={offset}', songPath: '/song/url/v1?id={id}&level={level}', lyricPath: '/lyric?id={id}' });
  }

  if (loadError) return <div className="lab-pane"><div className="lab-card"><div className="lab-note lab-note-warn"><AlertTriangle size={15} /><span>{loadError}</span></div></div></div>;
  if (!cfg) return <div className="lab-pane"><div className="lab-card"><div className="lab-loading"><Loader2 size={16} /> 正在读取配置…</div></div></div>;

  return (
    <div className="lab-pane">
      <section className="lab-card">
        <div className="lab-card-head">
          <div>
            <span className="lab-card-kicker">BRING YOUR OWN API</span>
            <h2>自接音乐 API</h2>
            <p>把你自己的 JSON 音乐接口接到听潮。填 URL 模板即可，歌曲会带着「自接」来源进入搜索、播放、歌词和下载。</p>
          </div>
          <Link2 size={22} />
        </div>
        {!cfg.active && <div className="lab-note"><AlertTriangle size={15} /><span>还未启用。其它已启用的源照常；启用后 <b>全部搜索</b>也会包含它。</span></div>}
        <div className="lab-api-top">
          <label className="lab-field lab-field-inline"><input type="checkbox" checked={!!cfg.enabled} onChange={e => patch({ enabled: e.target.checked })} /> <span>启用这个源（参与全部搜索）</span></label>
          <button type="button" className="lab-btn" onClick={fillNeteasePreset}><Sparkles size={13} /> 填入 NeteaseCloudMusicApi 路径</button>
        </div>
        <div className="lab-form-grid">
          <label className="lab-field"><span>名称</span><input value={cfg.name || ''} onChange={e => patch({ name: e.target.value })} placeholder="我的音乐 API" /></label>
          <label className="lab-field lab-span-2"><span>API 地址（Base URL）</span><input value={cfg.baseUrl || ''} onChange={e => patch({ baseUrl: e.target.value })} placeholder="http://127.0.0.1:3000" spellCheck="false" /></label>
          <label className="lab-field lab-span-2"><span>搜索路径模板 <em>必须含 {'{q}'}</em></span><input value={cfg.searchPath || ''} onChange={e => patch({ searchPath: e.target.value })} spellCheck="false" /></label>
          <label className="lab-field lab-span-2"><span>取播放链接路径 <em>必须含 {'{id}'}</em></span><input value={cfg.songPath || ''} onChange={e => patch({ songPath: e.target.value })} spellCheck="false" /></label>
          <label className="lab-field lab-span-2"><span>歌词路径 <em>可留空</em></span><input value={cfg.lyricPath || ''} onChange={e => patch({ lyricPath: e.target.value })} placeholder="/lyric?id={id}" spellCheck="false" /></label>
          <label className="lab-field lab-span-2"><span>请求头 JSON <em>只写 Authorization / Cookie 等，可留空</em></span><textarea rows={2} value={headersText} onChange={e => setHeadersText(e.target.value)} placeholder={cfg.hasHeaders ? '已保存请求头（不回显）。填写新的对象会替换它；留空保持不变。' : '{"Authorization":"Bearer ..."}'} spellCheck="false" /></label>
        </div>
        {cfg.hasHeaders && <label className="lab-field lab-field-inline lab-small-check"><input type="checkbox" checked={clearHeaders} onChange={e => setClearHeaders(e.target.checked)} /> <span>清除已保存的请求头</span></label>}
        <div className="lab-inline-actions">
          <button type="button" className="lab-btn lab-btn-primary" onClick={save} disabled={busy}>{busy ? <Loader2 size={14} /> : <Check size={14} />} 保存{cfg.enabled ? '并启用' : ''}</button>
          <button type="button" className="lab-btn" onClick={async () => { try { const r = await api.customApiConfig(); setCfg(r); setMsg({ tone: 'success', text: '已重新读取配置。' }); } catch {} }}><RefreshCw size={13} /> 重读</button>
        </div>
        {msg && <div className={`lab-note ${msg.tone === 'error' ? 'lab-note-warn' : 'lab-note-ok'}`}><span>{msg.text}</span></div>}
        <div className="lab-api-test">
          <label className="lab-field lab-field-inline"><span>测试搜索词</span><input value={testQ} onChange={e => setTestQ(e.target.value)} /></label>
          <button type="button" className="lab-btn" onClick={runTest} disabled={testing || !cfg.active}>{testing ? <Loader2 size={13} /> : <PlugZap size={14} />} 测试连接</button>
        </div>
        {testMsg && <div className={`lab-note ${testMsg.tone === 'error' ? 'lab-note-warn' : 'lab-note-ok'}`}><span>{testMsg.text}</span></div>}
        <details className="lab-api-help">
          <summary>接口约定与占位符（点开）</summary>
          <p>模板占位符：<code>{'{q}'}</code> 搜索词、<code>{'{limit}'}</code> 数量、<code>{'{page}'}</code> / <code>{'{offset}'}</code> 分页、<code>{'{id}'}</code> 歌曲 ID、<code>{'{level}'}</code> 音质。相对路径会拼到 API 地址后。</p>
          <p>搜索响应会被自动识别为：<code>items / results / songs / list / data / result.songs</code> 等数组。歌曲字段：<code>id / title|name / artist(s)|artistName / album / cover|picUrl / duration|dt</code>。</p>
          <p>取链接响应：<code>{'{ "url": "https://…" }'}</code>、<code>{'{ "data": [{ "url": "…" }] }'}</code> 都可以。歌词响应：<code>{'{ "lrc": { "lyric": "[00:00.00]…" }, "tlyric": { "lyric": "…" } }'}</code> 或平铺 <code>lrc/lyric</code>。</p>
          <p>安全：请求头只保存在本机配置文件，GET 不回显具体值。小心不要接入不可信来源的脚本/接口。</p>
        </details>
      </section>
    </div>
  );
}
