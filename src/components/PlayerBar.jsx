import React, { useEffect, useRef, useState } from 'react';
import {
  Play, Pause, SkipBack, SkipForward, Shuffle, Repeat, Repeat1,
  Volume2, VolumeX, Heart, AudioLines, Disc3, ChevronDown, ScrollText, Check, PictureInPicture2, Moon, MessageCircle, ListMusic,
} from 'lucide-react';
import { Cover, SourceBadge } from './common';
import { formatTime, trackSubLine, QUALITY_OPTIONS, qualityById, actualQualityLabel, isFreeSource } from '../lib/format';

export default function PlayerBar({
  player, isFavorite, onToggleFavorite, quality, onQualityChange, onOpenLyrics,
  onOpenDesktopLyrics, desktopLyricsOpen, desktopLyricsLocked, onOpenArtist, onOpenComments, onOpenQueue,
}) {
  const {
    currentTrack, playing, loading, progress, duration, volume,
    shuffle, repeat, nowInfo, playQueue, queue,
  } = player;
  const max = Number.isFinite(duration) && duration > 0 ? duration : 0;
  const shown = Math.min(progress || 0, max || 0);
  const pct = max > 0 ? Math.min(100, (shown / max) * 100) : 0;
  const volPct = Math.round(volume * 100);
  const playMode = shuffle ? 'shuffle' : (repeat === 'one' ? 'one' : 'all');
  const playModeLabel = playMode === 'one' ? '单曲循环' : playMode === 'shuffle' ? '随机播放' : '列表循环';
  const nextPlayModeLabel = playMode === 'one' ? '列表循环' : playMode === 'all' ? '随机播放' : '单曲循环';
  const [qualityOpen, setQualityOpen] = useState(false);
  const [sleepOpen, setSleepOpen] = useState(false);
  const [sleepEndsAt, setSleepEndsAt] = useState(0);
  const [sleepLeft, setSleepLeft] = useState(0);
  const [sleepDraft, setSleepDraft] = useState(30);
  const sleepMinutes = sleepEndsAt ? Math.max(0, Math.min(60, Math.round(sleepLeft / 60000))) : sleepDraft;
  const qualityWrapRef = useRef(null);
  const sleepWrapRef = useRef(null);
  const playerRef = useRef(null);
  playerRef.current = player;

  useEffect(() => {
    if (!qualityOpen) return;
    const onDown = (e) => {
      if (qualityWrapRef.current && !qualityWrapRef.current.contains(e.target)) setQualityOpen(false);
    };
    const onKey = (e) => { if (e.key === 'Escape') setQualityOpen(false); };
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [qualityOpen]);

  useEffect(() => {
    if (!sleepOpen) return;
    const onDown = (e) => {
      if (sleepWrapRef.current && !sleepWrapRef.current.contains(e.target)) setSleepOpen(false);
    };
    const onKey = (e) => { if (e.key === 'Escape') setSleepOpen(false); };
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [sleepOpen]);

  useEffect(() => {
    if (!sleepEndsAt) { setSleepLeft(0); return undefined; }
    let fired = false;
    const tick = () => {
      const left = sleepEndsAt - Date.now();
      if (left <= 0) {
        if (fired) return;
        fired = true;
        setSleepEndsAt(0);
        setSleepLeft(0);
        const p = playerRef.current;
        if (p && p.playing) p.togglePlay();
        return;
      }
      setSleepLeft(left);
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [sleepEndsAt]);

  const onProgress = (e) => { player.seek(Number(e.target.value)); };
  const onVolume = (e) => { player.setVolume(Number(e.target.value)); };

  return (
    <footer className="player-bar">
      <div className="pb-left">
        {currentTrack ? (
          <button
            type="button"
            className="pb-cover-btn"
            title="查看歌词"
            aria-label="查看歌词"
            onClick={onOpenLyrics}
          >
            <Cover src={currentTrack.cover} size={60} rounded={14} alt={currentTrack.title} />
          </button>
        ) : (
          <div className="pb-cover-empty"><Disc3 size={26} /></div>
        )}
        <div className="pb-info">
          {currentTrack ? (
            <>
              <div className="pb-title-line">
                <span className="pb-title" title={currentTrack.title}>{currentTrack.title}</span>
                <SourceBadge source={currentTrack.source} mini />
                {currentTrack.vip && <span className="vip-tag">VIP</span>}
                {nowInfo?.trial && <span className="trial-tag">试听</span>}
              </div>
              <div className="pb-artist" title={trackSubLine(currentTrack)}>
                {((currentTrack.artists && currentTrack.artists.length)
                  ? currentTrack.artists
                  : [{ name: currentTrack.artistText }]).map((a, i, arr) => (
                    <React.Fragment key={`${a.name}-${i}`}>
                      <button
                        type="button"
                        className="artist-link"
                        onClick={(e) => { e.stopPropagation(); if (onOpenArtist) onOpenArtist(a, currentTrack.source); }}
                        title={`查看 ${a.name} 的歌手详情`}
                      >{a.name}</button>
                      {i < arr.length - 1 && <span className="artist-link-sep"> / </span>}
                    </React.Fragment>
                  ))}
                {currentTrack.album && <span className="pb-album"> · {currentTrack.album}</span>}
              </div>
            </>
          ) : (
            <>
              <div className="pb-title is-idle">还没有在播放</div>
              <div className="pb-artist">从歌单或搜索里挑一首，海风就起来了</div>
            </>
          )}
        </div>
        {currentTrack && onToggleFavorite && (
          <button
            type="button"
            className={`icon-btn pb-heart ${isFavorite ? 'is-liked' : ''}`}
            onClick={() => onToggleFavorite(currentTrack)}
            aria-label={isFavorite ? '取消喜欢' : '喜欢'}
            title={isFavorite ? '取消喜欢' : '喜欢'}
          >
            <Heart size={18} fill={isFavorite ? 'currentColor' : 'none'} />
          </button>
        )}
        {currentTrack && onOpenComments && !isFreeSource(currentTrack.source) && (
          <button
            type="button"
            className="icon-btn pb-comment"
            onClick={() => onOpenComments(currentTrack)}
            aria-label="查看评论"
            title="查看评论"
          >
            <MessageCircle size={18} />
          </button>
        )}
      </div>

      <div className="pb-center">
        <div className="pb-controls">
          <button type="button" className="icon-btn skip" onClick={player.prev} disabled={!currentTrack} aria-label="上一首">
            <SkipBack size={20} fill="currentColor" />
          </button>
          <button
            type="button"
            className="play-main"
            onClick={player.togglePlay}
            disabled={!currentTrack}
            aria-label={playing ? '暂停' : '播放'}
          >
            {loading ? <span className="mini-loader light" /> : playing ? <Pause size={22} fill="currentColor" /> : <Play size={22} fill="currentColor" style={{ marginLeft: 2 }} />}
          </button>
          <button type="button" className="icon-btn skip" onClick={player.next} disabled={!currentTrack} aria-label="下一首">
            <SkipForward size={20} fill="currentColor" />
          </button>
          <button
            type="button"
            className="icon-btn is-on"
            onClick={player.cyclePlayMode}
            title={`当前：${playModeLabel} · 点击切换到${nextPlayModeLabel}`}
            aria-label={`当前${playModeLabel}，点击切换到${nextPlayModeLabel}`}
          >
            {playMode === 'one' ? <Repeat1 size={17} /> : playMode === 'shuffle' ? <Shuffle size={17} /> : <Repeat size={17} />}
          </button>
        </div>
        <div className="pb-progress-line">
          <span className="pb-time">{formatTime(shown)}</span>
          <input
            className="range progress-range"
            type="range"
            min={0}
            max={max || 0.01}
            step={0.1}
            value={shown}
            onChange={onProgress}
            disabled={!currentTrack || max <= 0}
            style={{ '--fill': `${pct}%` }}
            aria-label="播放进度"
          />
          <span className="pb-time">{formatTime(max)}</span>
        </div>
      </div>

      <div className="pb-right">
        {currentTrack && (
          <button
            type="button"
            className="lyrics-btn"
            onClick={onOpenLyrics}
            title="查看歌词"
            aria-label="查看歌词"
          >
            <ScrollText size={16} /> <span>歌词</span>
          </button>
        )}
        {currentTrack && (
          <button
            type="button"
            className={`lyrics-btn desktop-lyrics-btn ${desktopLyricsOpen ? 'is-active' : ''}`}
            onClick={onOpenDesktopLyrics}
            title={desktopLyricsLocked ? '桌面歌词已锁定 · 右键托盘图标可解锁' : desktopLyricsOpen ? '桌面歌词已打开 · 点击隐藏' : '显示桌面歌词（透明置顶）'}
            aria-label="桌面歌词"
          >
            <PictureInPicture2 size={16} /> <span>桌面歌词</span>
          </button>
        )}
        {currentTrack && onOpenQueue && (
          <button
            type="button"
            className="lyrics-btn queue-btn"
            onClick={onOpenQueue}
            title={`播放队列${queue?.length ? ` · ${queue.length} 首` : ''}`}
            aria-label="打开播放队列"
          >
            <ListMusic size={16} /> <span>队列{queue?.length ? ` · ${queue.length}` : ''}</span>
          </button>
        )}
        <div className="quality-wrap" ref={qualityWrapRef}>
          <button
            type="button"
            className="pb-source-hint quality-btn"
            title="播放音质（点击切换）"
            aria-haspopup="menu"
            aria-expanded={qualityOpen}
            onClick={() => setQualityOpen(v => !v)}
          >
            <AudioLines size={14} />
            <span className="pb-btn-label">{nowInfo?.quality ? actualQualityLabel(nowInfo.quality) : qualityById(quality).label}</span>
            <ChevronDown size={12} />
          </button>
          {qualityOpen && (
            <div className="quality-menu" role="menu" aria-label="播放音质">
              <div className="quality-menu-title">播放音质</div>
              {QUALITY_OPTIONS.map(q => {
                const active = q.id === quality;
                return (
                  <button
                    key={q.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={active}
                    className={`quality-option ${active ? 'is-active' : ''}`}
                    onClick={() => { setQualityOpen(false); onQualityChange && onQualityChange(q.id); }}
                  >
                    <span className="quality-check">{active && <Check size={13} />}</span>
                    <span className="quality-option-main">
                      <strong>{q.label}<small>{q.short}</small></strong>
                      <em>{q.hint}</em>
                    </span>
                  </button>
                );
              })}
              <div className="quality-menu-foot">
                {nowInfo?.quality ? `当前歌曲实际：${actualQualityLabel(nowInfo.quality)}` : '实际音质取决于账号权限、歌曲版本与平台'}
              </div>
            </div>
          )}
        </div>
        <div className="quality-wrap sleep-wrap" ref={sleepWrapRef}>
          <button
            type="button"
            className={`pb-source-hint quality-btn sleep-btn ${sleepEndsAt ? 'is-active' : ''}`}
            title={sleepEndsAt ? `睡眠定时：约 ${Math.max(1, Math.ceil(sleepLeft / 60000))} 分钟后暂停` : '睡眠定时'}
            aria-haspopup="menu"
            aria-expanded={sleepOpen}
            onClick={() => setSleepOpen(v => !v)}
          >
            <Moon size={14} />
            <span className="pb-btn-label">{sleepEndsAt ? `${Math.max(1, Math.ceil(sleepLeft / 60000))} 分钟` : '睡眠定时'}</span>
            <ChevronDown size={12} />
          </button>
          {sleepOpen && (
            <div className="quality-menu sleep-menu" role="menu" aria-label="睡眠定时">
              <div className="quality-menu-title">睡眠定时</div>
              <div className="sleep-slider-box">
                <div className="sleep-slider-head"><span>多久后暂停</span><strong>{sleepMinutes} 分钟</strong></div>
                <input
                  type="range"
                  className="sleep-range"
                  min="0" max="60" step="1"
                  value={sleepMinutes}
                  onChange={e => {
                    const v = Number(e.target.value);
                    setSleepDraft(v);
                    if (sleepEndsAt) { setSleepEndsAt(Date.now() + v * 60000); setSleepLeft(v * 60000); }
                  }}
                  aria-label="睡眠定时分钟数"
                />
                <div className="sleep-range-ends"><span>关闭</span><span>30 分钟</span><span>60 分钟</span></div>
                <button
                  type="button"
                  className="sleep-start-btn"
                  onClick={() => {
                    if (sleepMinutes <= 0) { setSleepEndsAt(0); setSleepLeft(0); setSleepOpen(false); return; }
                    setSleepEndsAt(Date.now() + sleepMinutes * 60000);
                    setSleepLeft(sleepMinutes * 60000);
                    setSleepOpen(false);
                  }}
                >{sleepMinutes <= 0 ? '关闭睡眠定时' : sleepEndsAt ? '更新定时' : `开始定时 · ${sleepMinutes} 分钟`}</button>
              </div>
              {sleepEndsAt > 0 && (
                <button type="button" className="sleep-cancel" onClick={() => { setSleepEndsAt(0); setSleepLeft(0); setSleepOpen(false); }}>
                  取消定时
                </button>
              )}
              <div className="quality-menu-foot">到点后只暂停播放，不会退出听潮。</div>
            </div>
          )}
        </div>
        <button
          type="button"
          className="icon-btn"
          title={volume > 0 ? '静音' : '恢复音量'}
          aria-label={volume > 0 ? '静音' : '恢复音量'}
          onClick={() => player.setVolume(volume > 0 ? 0 : 0.82)}
        >
          {volume > 0 ? <Volume2 size={19} /> : <VolumeX size={19} />}
        </button>
        <input
          className="range volume-range"
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={volume}
          onChange={onVolume}
          style={{ '--fill': `${volPct}%` }}
          aria-label="音量"
        />
      </div>
    </footer>
  );
}
