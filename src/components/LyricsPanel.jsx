import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X, Play, Pause, SkipBack, SkipForward, Languages, Music2, Disc3, ScrollText,
} from 'lucide-react';
import { loadLyrics, getCachedLyrics } from '../lib/lyricStore';
import { Cover, SourceBadge } from './common';
import { formatTime, actualQualityLabel } from '../lib/format';
import { parseLyrics, activeLyricIndex } from '../lib/lyrics';
import AudioVisualizer from './AudioVisualizer';

export default function LyricsPanel({
  open, onClose, track, progress, duration, isPlaying, loading,
  nowInfo, onPrev, onNext, onTogglePlay, onSeek, audio,
}) {
  const [lyric, setLyric] = useState({ lrc: '', translated: '', loading: false, error: '' });
  const [showTrans, setShowTrans] = useState(true);
  const scrollRef = useRef(null);

  const trackKey = track ? `${track.source}:${track.id}` : '';

  useEffect(() => {
    if (!track) return;
    let cancelled = false;
    const cached = getCachedLyrics(track);
    if (cached) {
      setLyric({ ...cached, loading: false, error: '' });
      return;
    }
    setLyric({ lrc: '', translated: '', loading: true, error: '' });
    loadLyrics(track).then(rec => {
      if (!cancelled) setLyric({ ...rec, loading: false, error: '' });
    }).catch(e => {
      if (!cancelled) setLyric({ lrc: '', translated: '', loading: false, error: e.message || '歌词加载失败' });
    });
    return () => { cancelled = true; };
  }, [track, trackKey]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); onClose(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const parsed = useMemo(() => parseLyrics(lyric.lrc, lyric.translated), [lyric.lrc, lyric.translated]);
  const activeIndex = useMemo(
    () => (parsed.timed ? activeLyricIndex(parsed.lines, progress) : -1),
    [parsed, progress],
  );

  useEffect(() => {
    if (!open || activeIndex < 0 || !parsed.timed) return;
    const root = scrollRef.current;
    if (!root) return;
    const el = root.querySelector(`[data-lyric-index="${activeIndex}"]`);
    if (el) {
      try {
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      } catch {}
    }
  }, [open, activeIndex, parsed.timed]);

  if (!open || !track) return null;

  const max = Number.isFinite(duration) && duration > 0 ? duration : Math.max(0, track.durationMs / 1000 || 0);
  const shown = Math.min(progress || 0, max || 0);
  const pct = max > 0 ? Math.min(100, (shown / max) * 100) : 0;

  return (
    <div className="lyrics-overlay" role="dialog" aria-modal="true" aria-label="歌词与正在播放" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="lyrics-sheet">
        <button type="button" className="lyrics-close" onClick={onClose} aria-label="关闭歌词"><X size={22} /></button>

        <div className="lyrics-visual">
          <div className="lyrics-cover-wrap">
            <div className="lyrics-cover-halo" />
            <Cover src={track.cover} size={246} rounded={26} alt={track.title} className="lyrics-cover" />
            <span className="lyrics-cover-spin"><Disc3 size={22} /></span>
          </div>
          <div className="lyrics-track-info">
            <div className="lyrics-track-kicker"><SourceBadge source={track.source} /> {track.vip && <span className="vip-tag">VIP</span>} {nowInfo?.trial && <span className="trial-tag">试听</span>}</div>
            <h2>{track.title}</h2>
            <p>{track.artistText}{track.album ? ` · ${track.album}` : ''}</p>
            {nowInfo?.quality && <span className="lyrics-quality">正在播放 · {actualQualityLabel(nowInfo.quality)}</span>}
          </div>

          <AudioVisualizer audio={audio} isPlaying={isPlaying} active={open} />

          <div className="lyrics-progress">
            <span>{formatTime(shown)}</span>
            <input
              type="range" className="range progress-range" min={0} max={max || 0.01} step={0.1} value={shown}
              onChange={(e) => onSeek(Number(e.target.value))} style={{ '--fill': `${pct}%` }} aria-label="歌词面板播放进度"
            />
            <span>{formatTime(max)}</span>
          </div>

          <div className="lyrics-controls">
            <button type="button" className="icon-btn" onClick={onPrev} aria-label="上一首"><SkipBack size={22} fill="currentColor" /></button>
            <button type="button" className="lyrics-play" onClick={onTogglePlay} aria-label={isPlaying ? '暂停' : '播放'}>
              {loading ? <span className="mini-loader light" /> : isPlaying ? <Pause size={25} fill="currentColor" /> : <Play size={25} fill="currentColor" style={{ marginLeft: 2 }} />}
            </button>
            <button type="button" className="icon-btn" onClick={onNext} aria-label="下一首"><SkipForward size={22} fill="currentColor" /></button>
          </div>
        </div>

        <div className="lyrics-content">
          <div className="lyrics-head">
            <div className="lyrics-head-title"><ScrollText size={18} /> 歌词 <small>LYRICS</small></div>
            {parsed.hasTranslation && (
              <button type="button" className={`lyrics-trans-toggle ${showTrans ? 'is-on' : ''}`} onClick={() => setShowTrans(v => !v)}>
                <Languages size={14} /> 双语歌词
              </button>
            )}
          </div>

          <div className="lyrics-scroll" ref={scrollRef}>
            {lyric.loading && <div className="lyrics-state"><span className="spinner" /> 正在取歌词…</div>}
            {!lyric.loading && lyric.error && <div className="lyrics-state">没拿到歌词：{lyric.error}</div>}
            {!lyric.loading && !lyric.error && parsed.lines.length === 0 && (
              <div className="lyrics-state">
                <Music2 size={30} />
                <strong>这首歌还没有歌词</strong>
                <span>可能是一首纯音乐，或歌词暂未收录。可以安静听一会儿。</span>
              </div>
            )}
            {!lyric.loading && !lyric.error && parsed.lines.length > 0 && parsed.timed && (
              <div className="lyrics-lines">
                {parsed.lines.map((l, i) => (
                  <div
                    key={`${l.time}-${i}`}
                    data-lyric-index={i}
                    className={`lyric-line ${i === activeIndex ? 'is-active' : ''} ${i < activeIndex ? 'is-past' : ''}`}
                    onClick={() => onSeek(l.time)}
                    title="点击跳到这一句"
                  >
                    <div className="lyric-text">{l.text}</div>
                    {showTrans && l.translation && <div className="lyric-trans">{l.translation}</div>}
                  </div>
                ))}
              </div>
            )}
            {!lyric.loading && !lyric.error && parsed.lines.length > 0 && !parsed.timed && (
              <div className="lyrics-plain">
                {parsed.lines.map((l, i) => <p key={i}>{l.text}</p>)}
              </div>
            )}
          </div>

          <div className="lyrics-footnote">歌词来自歌曲版权方 / 平台接口 · 点任意一句可跳转 · Esc 关闭</div>
        </div>
      </div>
    </div>
  );
}
