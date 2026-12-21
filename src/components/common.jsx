import React, { useEffect, useState } from 'react';
import { Heart, Play, Pause, Music2, Waves, CloudOff, Check, Plus } from 'lucide-react';
import { formatDuration, sourceLabel } from '../lib/format';

export function SourceBadge({ source, mini = false }) {
  const label = source === 'netease' ? '网易云' : source === 'qq' ? 'QQ 音乐' : source === 'local' ? '本地' : source === 'custom' ? '自接 API' : '音乐';
  return (
    <span className={`source-badge ${source} ${mini ? 'is-mini' : ''}`} title={sourceLabel(source)}>
      <i aria-hidden="true" />
      {label}
    </span>
  );
}

export function Cover({ src, size = 44, className = '', alt = '', rounded = 12 }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => { setBroken(false); }, [src]);
  const style = { width: size, height: size, borderRadius: rounded };
  if (!src || broken) {
    return (
      <div className={`cover cover-fallback ${className}`} style={style} aria-label={alt}>
        <Waves size={Math.max(16, Math.floor(size * 0.38))} strokeWidth={1.8} />
      </div>
    );
  }
  return (
    <img
      className={`cover ${className}`}
      style={style}
      src={src}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setBroken(true)}
    />
  );
}

export function EqBars() {
  return (
    <span className="eq-bars" aria-hidden="true">
      <i /><i /><i />
    </span>
  );
}

export function TrackRow({
  track,
  index = 0,
  active = false,
  playing = false,
  isFavorite = false,
  onPlay,
  onToggleFavorite,
  reason = '',
  showAlbum = true,
}) {
  const handleKey = (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onPlay && onPlay();
    }
  };
  return (
    <div
      className={`track-row ${active ? 'is-active' : ''} ${reason ? 'has-reason' : ''}`}
      role="button"
      tabIndex={0}
      onClick={() => onPlay && onPlay()}
      onKeyDown={handleKey}
      aria-label={`播放 ${track.title} - ${track.artistText}`}
    >
      <div className="track-index">
        {active ? <EqBars /> : <span>{String(index + 1).padStart(2, '0')}</span>}
      </div>
      <Cover src={track.cover} size={46} alt={track.title} />
      <div className="track-text">
        <div className="track-title-line">
          <span className="track-title">{track.title}</span>
          {track.vip && <span className="vip-tag">VIP</span>}
        </div>
        <div className="track-artist">{track.artistText || '未知歌手'}</div>
        {reason && <div className="track-reason"><span className="reason-dot" />{reason}</div>}
      </div>
      {showAlbum && <div className="track-album" title={track.album}>{track.album || '—'}</div>}
      <div className="track-badge"><SourceBadge source={track.source} /></div>
      <div className="track-duration">{formatDuration(track.durationMs)}</div>
      {onToggleFavorite && (
        <button
          type="button"
          className={`icon-btn heart-btn ${isFavorite ? 'is-liked' : ''}`}
          title={isFavorite ? '取消喜欢' : '喜欢'}
          aria-label={isFavorite ? '取消喜欢' : '喜欢'}
          onClick={(e) => { e.stopPropagation(); onToggleFavorite(); }}
        >
          <Heart size={17} fill={isFavorite ? 'currentColor' : 'none'} />
        </button>
      )}
    </div>
  );
}

export function EmptyState({ icon = 'music', title, children, action = null }) {
  return (
    <div className="empty-state">
      <div className="empty-icon">
        {icon === 'cloud' ? <CloudOff size={28} /> : icon === 'wave' ? <Waves size={28} /> : <Music2 size={28} />}
      </div>
      <h4>{title}</h4>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function Spinner({ size = 18, className = '' }) {
  return <span className={`spinner ${className}`} style={{ width: size, height: size }} aria-label="加载中" />;
}

export function PrimaryButton({ children, icon: Icon, className = '', ...rest }) {
  return (
    <button type="button" className={`primary-btn ${className}`} {...rest}>
      {Icon && <Icon size={17} />}
      {children}
    </button>
  );
}

export function GhostButton({ children, icon: Icon, className = '', ...rest }) {
  return (
    <button type="button" className={`ghost-btn ${className}`} {...rest}>
      {Icon && <Icon size={16} />}
      {children}
    </button>
  );
}

export function PlayGlyph({ playing, loading }) {
  if (loading) return <span className="mini-loader" />;
  return playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" style={{ marginLeft: 2 }} />;
}

export function PlaylistCard({ playlist, onOpen, onImport, imported = false }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => { setBroken(false); }, [playlist?.cover]);
  if (!playlist) return null;
  const isNe = playlist.source === 'netease';
  return (
    <article
      className="playlist-card"
      role="button"
      tabIndex={0}
      onClick={() => onOpen && onOpen(playlist)}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen && onOpen(playlist); } }}
      aria-label={`歌单 ${playlist.name}`}
    >
      <div className="playlist-cover-wrap">
        {playlist.cover && !broken ? (
          <img
            className="playlist-cover-img"
            src={playlist.cover}
            alt=""
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setBroken(true)}
          />
        ) : (
          <div className="playlist-cover-fallback"><Waves size={30} /></div>
        )}
        <span className={`playlist-source ${isNe ? 'ne' : 'qq'}`}>{isNe ? '网易云' : 'QQ 音乐'}</span>
        <span className="playlist-count">{playlist.trackCount ? `${playlist.trackCount} 首` : '歌单'}</span>
        {onImport && (
          <button
            type="button"
            className={`playlist-import-btn ${imported ? 'is-imported' : ''}`}
            onClick={(e) => { e.stopPropagation(); onImport(playlist); }}
            disabled={imported}
          >
            {imported ? <><Check size={13} /> 已导入</> : <><Plus size={13} /> 导入</>}
          </button>
        )}
      </div>
      <div className="playlist-card-body">
        <div className="playlist-card-title" title={playlist.name}>{playlist.name}</div>
        <div className="playlist-card-meta">{playlist.creator ? playlist.creator : (isNe ? '网易云音乐' : 'QQ 音乐')}</div>
      </div>
    </article>
  );
}
