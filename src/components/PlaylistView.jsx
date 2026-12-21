import React, { useState } from 'react';
import {
  ArrowLeft, Play, Shuffle, Heart, Download, Check, Trash2, RefreshCw,
  Music2, Disc3, Sparkles, Clock3,
} from 'lucide-react';
import { Cover, SourceBadge, TrackRow, EmptyState, Spinner } from './common';
import { formatDuration, sourceLabel } from '../lib/format';

function sumDuration(tracks) {
  return (tracks || []).reduce((n, t) => n + (Number(t.durationMs) || 0), 0);
}

export default function PlaylistView({
  selectedPlaylist, onBack, onPlayTracks, onToggleFavorite, favoriteIds,
  nowPlaying, isPlaying, onImportPlaylist, onRemoveImported, onRetry,
}) {
  const data = selectedPlaylist || {};
  const pl = data.playlist || {};
  const tracks = data.tracks || [];
  const loading = !!data.loading;
  const error = data.error;
  const [expanded, setExpanded] = useState(120);
  const totalMs = sumDuration(tracks);
  const isLocal = !!data.local;

  return (
    <div className="view playlist-view">
      <div className="playlist-back-row">
        <button type="button" className="back-btn" onClick={onBack}><ArrowLeft size={16} /> 返回我的歌单</button>
        <span className="playlist-crumb">我的歌单 / {pl.name || '歌单'}</span>
      </div>

      <section className="playlist-hero">
        {pl.cover && <div className="playlist-hero-bg" style={{ backgroundImage: `url(${pl.cover})` }} />}
        <div className="playlist-hero-overlay" />
        <div className={`playlist-hero-cover ${pl.source || ''}`}>
          <Cover src={pl.cover} size={214} rounded={22} alt={pl.name || '歌单封面'} />
        </div>
        <div className="playlist-hero-copy">
          <div className="playlist-kicker">
            <SourceBadge source={pl.source} />
            {pl.kind === 'liked' && <span className="playlist-kind">我喜欢的音乐</span>}
            {isLocal && <span className="playlist-kind local"><Check size={12} /> 已导入本地</span>}
          </div>
          <h1>{pl.name || '未命名歌单'}</h1>
          <p className="playlist-desc">{pl.description || '把这一片海的声音，装进同一个歌单。'}</p>
          <div className="playlist-meta">
            <span>{pl.creator || sourceLabel(pl.source)}</span>
            {pl.trackCount ? <span>· {pl.trackCount} 首</span> : null}
            {tracks.length ? <span>· {formatDuration(totalMs)}</span> : null}
            {isLocal && pl.importedAt ? <span>· 导入于 {new Date(pl.importedAt).toLocaleDateString('zh-CN')}</span> : null}
          </div>
          <div className="playlist-actions">
            <button type="button" className="primary-btn big" disabled={!tracks.length} onClick={() => onPlayTracks(tracks, 0)}>
              <Play size={18} fill="currentColor" /> 播放全部
            </button>
            <button type="button" className="ghost-btn big" disabled={!tracks.length} onClick={() => onPlayTracks(tracks, Math.floor(Math.random() * Math.max(1, tracks.length)))}>
              <Shuffle size={17} /> 随机播放
            </button>
            {!isLocal && (
              <button
                type="button"
                className={`ghost-btn big ${pl.imported ? 'is-imported' : ''}`}
                disabled={!tracks.length || data.imported}
                onClick={() => onImportPlaylist && onImportPlaylist(pl, tracks)}
              >
                {data.imported ? <><Check size={16} /> 已导入本地</> : <><Download size={16} /> 导入到本地</>}
              </button>
            )}
            {isLocal && onRemoveImported && (
              <button type="button" className="ghost-btn big danger" onClick={() => onRemoveImported(pl)}>
                <Trash2 size={15} /> 移除本地快照
              </button>
            )}
            <button type="button" className="ghost-btn big" onClick={onRetry} disabled={loading || isLocal}>
              <RefreshCw size={15} className={loading ? 'spin' : ''} /> 刷新曲目
            </button>
          </div>
        </div>
      </section>

      {loading && (
        <div className="library-loading"><Spinner size={22} /> 正在取出歌单里的曲目…</div>
      )}

      {error && !loading && (
        <div className="error-banner">
          <span>没能打开这个歌单：{error}</span>
          <button type="button" className="inline-link" onClick={onRetry}>重试</button>
        </div>
      )}

      {!loading && !error && tracks.length === 0 && (
        <EmptyState icon="music" title="这个歌单暂时是空的">换个歌单，或者稍后再来刷新看看。</EmptyState>
      )}

      {!loading && !error && tracks.length > 0 && (
        <>
          <div className="playlist-track-head">
            <span>#</span><span>歌曲</span><span>专辑</span><span>来源</span><span>时长</span>
          </div>
          <div className="track-list playlist-tracks">
            {tracks.slice(0, expanded).map((track, i) => (
              <TrackRow
                key={`${track.id}-${i}`}
                track={track}
                index={i}
                active={nowPlaying?.id === track.id}
                playing={isPlaying}
                isFavorite={favoriteIds.has(track.id)}
                onPlay={() => onPlayTracks(tracks, i)}
                onToggleFavorite={() => onToggleFavorite(track)}
              />
            ))}
          </div>
          {tracks.length > expanded && (
            <div className="load-more-row">
              <button type="button" className="ghost-btn" onClick={() => setExpanded(n => n + 200)}>再显示 200 首（共 {tracks.length} 首）</button>
            </div>
          )}
          <div className="playlist-footnote"><Sparkles size={13} /> 歌单内容来自 {sourceLabel(pl.source)} 账号；导入本地只是保存曲目资料快照，播放仍由官方接口决定是否可听。</div>
        </>
      )}
    </div>
  );
}
