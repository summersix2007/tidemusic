import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Play, Pause, SkipBack, SkipForward, FastForward, RotateCcw,
  Lock, Unlock, X, Music2,
} from 'lucide-react';
import { loadLyrics, getCachedLyrics } from '../lib/lyricStore';
import { parseLyrics, activeLyricIndex } from '../lib/lyrics';

const PIP_CSS = `
html, body { margin: 0 !important; padding: 0 !important; width: 100%; height: 100%; overflow: hidden !important; background: transparent !important; }
body { font-family: 'Microsoft YaHei UI', 'Noto Sans SC Variable', 'Segoe UI', sans-serif; -webkit-font-smoothing: antialiased; }
.pip-root, .pip-root * { box-sizing: border-box; }
.pip-root {
  --pip-ink: #082d45; --pip-sub: #346074; --pip-line: rgba(255,255,255,.55); --pip-glass: rgba(255,255,255,.28);
  position: relative; width: 100vw; height: 100vh; padding: 11px 18px 12px; overflow: hidden;
  display: flex; flex-direction: column; justify-content: center; color: var(--pip-ink);
  background: linear-gradient(135deg, rgba(226,248,255,.90) 0%, rgba(155,222,248,.83) 42%, rgba(91,183,233,.80) 100%);
  text-shadow: 0 1px 0 rgba(255,255,255,.35);
}
.pip-root::before { content: ''; position: absolute; width: 58%; height: 220%; left: -12%; top: -62%; border-radius: 50%; background: rgba(255,255,255,.38); filter: blur(26px); pointer-events: none; }
.pip-root::after { content: ''; position: absolute; inset: 0; border-radius: 18px; box-shadow: inset 0 0 0 1px rgba(255,255,255,.45), inset 0 1px 0 rgba(255,255,255,.85); pointer-events: none; }
.pip-glow { position: absolute; right: -8%; top: -40%; width: 310px; height: 250px; border-radius: 50%; background: rgba(255,255,255,.34); filter: blur(42px); pointer-events: none; }
.pip-top { position: absolute; z-index: 3; top: 8px; left: 17px; right: 13px; display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.pip-song { display: flex; align-items: center; gap: 6px; min-width: 0; font-size: 11px; font-weight: 600; color: rgba(8,45,68,.72); white-space: nowrap; }
.pip-song-dot { width: 6px; height: 6px; flex: none; border-radius: 50%; background: #079ac1; box-shadow: 0 0 0 3px rgba(255,255,255,.35); }
.pip-song-title { max-width: 210px; overflow: hidden; text-overflow: ellipsis; }
.pip-song-sep { opacity: .38; }
.pip-controls { display: flex; align-items: center; gap: 5px; flex: none; }
.pip-btn { appearance: none; border: 1px solid rgba(255,255,255,.5); background: rgba(255,255,255,.25); color: #0a3e59; height: 27px; min-width: 27px; padding: 0 7px; border-radius: 999px; display: inline-flex; align-items: center; justify-content: center; gap: 2px; font-size: 9.5px; font-weight: 650; cursor: pointer; transition: background .16s, transform .16s; }
.pip-btn:hover { background: rgba(255,255,255,.55); transform: translateY(-1px); }
.pip-btn:disabled { opacity: .32; cursor: default; transform: none; }
.pip-btn.pip-play { min-width: 36px; height: 30px; background: rgba(255,255,255,.68); border-color: rgba(255,255,255,.85); box-shadow: 0 4px 13px rgba(23,112,153,.15); }
.pip-btn.pip-lock { margin-left: 2px; }
.pip-btn.pip-close { width: 25px; padding: 0; }
.pip-main { position: relative; z-index: 2; text-align: center; padding: 22px 18px 2px; min-width: 0; }
.pip-current { margin: 0; color: #062b41; font-size: clamp(19px, 4.6vh, 29px); line-height: 1.35; font-weight: 750; letter-spacing: .012em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pip-translation { margin-top: 3px; color: rgba(8,45,68,.66); font-size: 12px; line-height: 1.35; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pip-next { margin-top: 5px; color: rgba(8,45,68,.51); font-size: 12.5px; line-height: 1.4; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pip-empty { color: rgba(8,45,68,.62); font-size: 15px; font-weight: 600; }
.pip-bottom { position: absolute; z-index: 3; left: 20px; right: 20px; bottom: 8px; display: flex; align-items: center; gap: 10px; }
.pip-time { min-width: 29px; font-size: 9px; color: rgba(8,45,68,.55); font-variant-numeric: tabular-nums; }
.pip-progress { flex: 1; height: 4px; -webkit-appearance: none; appearance: none; border: 0; outline: none; border-radius: 999px; cursor: pointer; background: linear-gradient(90deg, #0f84b4 0 var(--pip-fill, 0%), rgba(255,255,255,.58) var(--pip-fill, 0%) 100%); }
.pip-progress::-webkit-slider-thumb { -webkit-appearance: none; width: 10px; height: 10px; border-radius: 50%; border: 1px solid #fff; background: #0e91c2; box-shadow: 0 0 0 3px rgba(255,255,255,.28); opacity: 0; }
.pip-progress:hover::-webkit-slider-thumb { opacity: 1; }
.pip-root.is-locked { padding: 14px 34px; justify-content: center; cursor: default; }
.pip-root.is-locked .pip-top, .pip-root.is-locked .pip-bottom { display: none; }
.pip-root.is-locked .pip-main { pointer-events: none; padding: 6px 24px; }
.pip-root.is-locked .pip-current { font-size: clamp(21px, 5.6vh, 33px); }
.pip-root.is-locked .pip-next { font-size: 13px; margin-top: 7px; }
.pip-unlock { position: absolute; z-index: 5; top: 7px; right: 9px; width: 26px; height: 26px; padding: 0; border-radius: 50%; border: 1px solid rgba(255,255,255,.64); background: rgba(255,255,255,.36); color: #0a3e59; display: none; align-items: center; justify-content: center; cursor: pointer; opacity: .72; }
.pip-unlock:hover { opacity: 1; background: rgba(255,255,255,.66); }
.pip-root.is-locked .pip-unlock { display: flex; }
.pip-lock-note { display: none; position: absolute; top: 11px; left: 14px; font-size: 9px; letter-spacing: .08em; color: rgba(8,45,68,.45); z-index: 4; }
.pip-root.is-locked .pip-lock-note { display: block; }
.pip-spinner { display: inline-block; width: 13px; height: 13px; border-radius: 50%; border: 2px solid rgba(8,45,68,.18); border-top-color: #08465e; animation: pipSpin .8s linear infinite; }
@keyframes pipSpin { to { transform: rotate(360deg); } }
`;

export default function DesktopLyrics({ pipWindow, player, locked, setLocked }) {
  const { currentTrack, progress, duration, isPlaying, loading } = player;
  const [lyric, setLyric] = useState({ lrc: '', translated: '', loading: false, error: '' });

  useEffect(() => {
    if (!currentTrack) {
      setLyric({ lrc: '', translated: '', loading: false, error: '' });
      return undefined;
    }
    let cancelled = false;
    const cached = getCachedLyrics(currentTrack);
    if (cached) {
      setLyric({ ...cached, loading: false, error: '' });
      return undefined;
    }
    setLyric({ lrc: '', translated: '', loading: true, error: '' });
    loadLyrics(currentTrack).then(rec => {
      if (!cancelled) setLyric({ ...rec, loading: false, error: '' });
    }).catch(e => {
      if (!cancelled) setLyric({ lrc: '', translated: '', loading: false, error: e.message || '歌词加载失败' });
    });
    return () => { cancelled = true; };
  }, [currentTrack]);

  const parsed = useMemo(() => parseLyrics(lyric.lrc, lyric.translated), [lyric.lrc, lyric.translated]);
  const index = useMemo(
    () => (parsed.timed ? activeLyricIndex(parsed.lines, progress) : -1),
    [parsed, progress],
  );

  if (!pipWindow) return null;

  const max = Number.isFinite(duration) && duration > 0 ? duration : (currentTrack?.durationMs || 0) / 1000;
  const shown = Math.min(progress || 0, max || 0);
  const pct = max > 0 ? Math.min(100, (shown / max) * 100) : 0;

  let currentText = '';
  let nextText = '';
  let translation = '';
  if (parsed.lines.length > 0) {
    if (parsed.timed) {
      const pos = index >= 0 ? index : 0;
      currentText = parsed.lines[pos]?.text || '';
      translation = parsed.lines[pos]?.translation || '';
      nextText = parsed.lines[pos + 1]?.text || '';
    } else {
      currentText = parsed.lines[0]?.text || '';
      nextText = parsed.lines[1]?.text || '';
    }
  }

  const fastForward = () => {
    try { player.seek(Math.min((max || Infinity) - 0.2, (progress || 0) + 10)); } catch {}
  };
  const rewind = () => {
    try { player.seek(Math.max(0, (progress || 0) - 10)); } catch {}
  };

  return createPortal(
    <>
      <style>{PIP_CSS}</style>
      <div className={`pip-root ${locked ? 'is-locked' : ''}`}>
        <span className="pip-lock-note">已锁定 · 点击右上角解锁</span>
        <button type="button" className="pip-unlock" onClick={() => setLocked(false)} title="解锁桌面歌词" aria-label="解锁桌面歌词">
          <Unlock size={14} />
        </button>

        {!locked && (
          <div className="pip-top">
            <div className="pip-song">
              <span className="pip-song-dot" />
              <span className="pip-song-title">{currentTrack ? currentTrack.title : '听潮 · 桌面歌词'}</span>
              {currentTrack && <><span className="pip-song-sep">—</span><span>{currentTrack.artistText}</span></>}
            </div>
            <div className="pip-controls">
              <button type="button" className="pip-btn" onClick={player.prev} disabled={!currentTrack} title="上一首" aria-label="上一首"><SkipBack size={13} fill="currentColor" /></button>
              <button type="button" className="pip-btn pip-play" onClick={player.togglePlay} disabled={!currentTrack} title={isPlaying ? '暂停' : '播放'} aria-label={isPlaying ? '暂停' : '播放'}>
                {loading ? <span className="pip-spinner" /> : isPlaying ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}
              </button>
              <button type="button" className="pip-btn" onClick={player.next} disabled={!currentTrack} title="下一首" aria-label="下一首"><SkipForward size={13} fill="currentColor" /></button>
              <button type="button" className="pip-btn" onClick={rewind} disabled={!currentTrack} title="快退 10 秒" aria-label="快退 10 秒"><RotateCcw size={12} />10s</button>
              <button type="button" className="pip-btn" onClick={fastForward} disabled={!currentTrack} title="快进 10 秒" aria-label="快进 10 秒"><FastForward size={12} />10s</button>
              <button type="button" className="pip-btn pip-lock" onClick={() => setLocked(true)} title="锁定桌面歌词" aria-label="锁定桌面歌词"><Lock size={13} /></button>
              <button type="button" className="pip-btn pip-close" onClick={() => { try { pipWindow.close(); } catch {} }} title="关闭桌面歌词" aria-label="关闭桌面歌词"><X size={13} /></button>
            </div>
          </div>
        )}

        <div className="pip-main">
          {!currentTrack ? (
            <div className="pip-empty">先播放一首歌，桌面歌词就会出现在这里。</div>
          ) : lyric.loading ? (
            <div className="pip-empty">正在取歌词…</div>
          ) : lyric.error ? (
            <div className="pip-empty">歌词加载失败：{lyric.error}</div>
          ) : (parsed.lines.length === 0 && lyric.lrc === '') ? (
            <div className="pip-empty">这首歌暂时没有歌词</div>
          ) : (
            <>
              <div className="pip-current">{currentText || '…'}</div>
              {translation && <div className="pip-translation">{translation}</div>}
              <div className="pip-next">{nextText}</div>
            </>
          )}
        </div>

        {!locked && <div className="pip-bottom">
          <span className="pip-time">{Math.floor(shown / 60)}:{String(Math.floor(shown % 60)).padStart(2, '0')}</span>
          <input
            type="range" className="pip-progress" min={0} max={max || 0.01} step={0.1} value={shown}
            onChange={(e) => player.seek(Number(e.target.value))}
            style={{ '--pip-fill': `${pct}%` }}
            disabled={!currentTrack || max <= 0}
            aria-label="桌面歌词播放进度"
          />
          <span className="pip-time">{Math.floor((max || 0) / 60)}:{String(Math.floor((max || 0) % 60)).padStart(2, '0')}</span>
        </div>}
      </div>
    </>,
    pipWindow.document.body,
  );
}
