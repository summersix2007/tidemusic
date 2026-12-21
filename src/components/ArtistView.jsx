import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft, Play, Shuffle, Mic2, Music2, Disc3, Sparkles, Plus,
} from 'lucide-react';
import { TrackRow, EmptyState, Spinner } from './common';
import { sourceLabel, initials } from '../lib/format';

export default function ArtistView({
  artistState, onBack, onPlayTracks, onToggleFavorite, favoriteIds,
  nowPlaying, isPlaying, onRetry, onLoadMore,
}) {
  const data = artistState || {};
  const name = data.name || data.artist?.name || '音乐人';
  const items = data.items || [];
  const counts = data.counts || {};
  const totals = data.totals || {};
  const warnings = data.warnings || [];
  const info = data.info || {};
  const infoCover = info.cover || '';
  const [filter, setFilter] = useState('all');

  useEffect(() => { setFilter('all'); }, [name]);

  const filtered = useMemo(
    () => (filter === 'all' ? items : items.filter(t => t.source === filter)),
    [items, filter],
  );

  const avatarTrack = items.find(t => t.cover) || null;
  const avatarSrc = infoCover || (avatarTrack ? avatarTrack.cover : '');
  const totalShown = filtered.length;
  const totalNe = counts.netease || 0;
  const totalQq = counts.qq || 0;
  const loadingMore = data.loadingMore || '';
  const canMore = (src) => {
    const loaded = counts[src] || 0;
    const total = totals[src];
    return !loadingMore && (data.more?.[src] || (typeof total === 'number' && total > loaded));
  };
  const sourceChoices = filter === 'all' ? ['netease', 'qq'] : [filter];
  const moreSources = sourceChoices.filter(canMore);

  return (
    <div className="view artist-view">
      <div className="playlist-back-row">
        <button type="button" className="back-btn" onClick={onBack}><ArrowLeft size={16} /> 返回</button>
        <span className="playlist-crumb">歌手 / {name}</span>
      </div>

      <section className="artist-hero">
        <div className="artist-avatar-wrap">
          <div className="artist-avatar-halo" />
          {avatarSrc
            ? <img className="artist-avatar-img" src={avatarSrc} alt="" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
            : <span className="artist-avatar-initial">{initials(name)}</span>}
          <span className="artist-mic-badge"><Mic2 size={19} /></span>
        </div>
        <div className="artist-hero-copy">
          <div className="eyebrow"><span className="eyebrow-pulse" /> ARTIST · 音乐人</div>
          <h1>{name}</h1>
          {Array.isArray(info.alias) && info.alias.length > 0 && (
            <p className="artist-alias">{info.alias.filter(Boolean).join(' / ')}</p>
          )}
          {info.desc ? (
            <details className="artist-bio">
              <summary>歌手简介{info.musicSize ? ` · ${info.musicSize} 首歌曲` : ''}{info.albumSize ? ` · ${info.albumSize} 张专辑` : ''}</summary>
              <p>{info.desc}</p>
            </details>
          ) : (
            <p className="artist-desc">
              在网易云音乐与 QQ 音乐里，已找到这个声音的 {items.length} 首作品；可以继续翻页，把两边的歌都看完。
            </p>
          )}
          <div className="artist-stat-row">
            <span><strong>{totalNe}</strong> 网易云</span>
            <i />
            <span><strong>{totalQq}</strong> QQ 音乐</span>
            {data.source && <><i /><span className="artist-origin">从{sourceLabel(data.source)}歌曲进入</span></>}
          </div>
          <div className="artist-actions">
            <button type="button" className="primary-btn big" onClick={() => onPlayTracks(filtered, 0)} disabled={!filtered.length}>
              <Play size={17} fill="currentColor" /> 播放全部
            </button>
            <button
              type="button" className="ghost-btn big"
              onClick={() => onPlayTracks(filtered, Math.floor(Math.random() * Math.max(1, filtered.length)))}
              disabled={!filtered.length}
            ><Shuffle size={16} /> 随机播放</button>
          </div>
        </div>
      </section>

      {data.loading && (
        <div className="library-loading"><Spinner size={22} /> 正在找 {name} 的歌…</div>
      )}

      {!data.loading && data.error && (
        <div className="error-banner">
          <span>没能打开歌手详情：{data.error}</span>
          <button type="button" className="inline-link" onClick={onRetry}>重试</button>
        </div>
      )}

      {!data.loading && !data.error && items.length === 0 && (
        <EmptyState icon="music" title={`暂时没找到 ${name} 的歌`}>
          可能平台接口这次没有回应，或者这位歌手的作品在当前区域不可见。
        </EmptyState>
      )}

      {!data.loading && !data.error && items.length > 0 && (
        <>
          <div className="artist-list-toolbar">
            <div className="segmented">
              <button type="button" className={filter === 'all' ? 'is-active' : ''} onClick={() => setFilter('all')}>全部 <b>{items.length}</b></button>
              <button type="button" className={filter === 'netease' ? 'is-active' : ''} onClick={() => setFilter('netease')}><i className="legend-dot ne" /> 网易云 <b>{totalNe}</b></button>
              <button type="button" className={filter === 'qq' ? 'is-active' : ''} onClick={() => setFilter('qq')}><i className="legend-dot qq" /> QQ 音乐 <b>{totalQq}</b></button>
            </div>
            <span className="artist-count-note">
              {totalShown === items.length ? `${items.length} 首` : `${totalShown} / ${items.length} 首`}
              {filter === 'qq' && totals.qq > totalQq ? ` · 平台热门前 ${totalQq} 首` : ''}
            </span>
          </div>

          {warnings.length > 0 && (
            <div className="soft-warning">
              {warnings.join('；')}
              <button type="button" className="inline-link" onClick={onRetry}>重试</button>
            </div>
          )}

          <div className="track-list artist-track-list">
            {filtered.map((track, i) => (
              <TrackRow
                key={`${track.id}-${i}`}
                track={track}
                index={i}
                active={nowPlaying?.id === track.id}
                playing={isPlaying}
                isFavorite={favoriteIds.has(track.id)}
                onPlay={() => onPlayTracks(filtered, i)}
                onToggleFavorite={() => onToggleFavorite(track)}
              />
            ))}
          </div>

          {moreSources.length > 0 && (
            <div className="artist-more-row">
              {moreSources.map(src => (
                <button
                  key={src}
                  type="button"
                  className="ghost-btn"
                  onClick={() => onLoadMore && onLoadMore(src)}
                  disabled={!!loadingMore}
                >
                  {loadingMore === src ? <><Spinner size={14} /> 正在加载…</> : <><Plus size={15} /> 加载更多{sourceLabel(src)}</>}
                </button>
              ))}
              <span className="artist-more-note">
                已加载 {items.length} 首{typeof totals.netease === 'number' || typeof totals.qq === 'number'
                  ? ` · 平台显示 ${typeof totals.netease === 'number' ? `网易云 ${totals.netease}` : ''}${typeof totals.netease === 'number' && typeof totals.qq === 'number' ? ' / ' : ''}${typeof totals.qq === 'number' ? `QQ ${totals.qq}` : ''}`
                  : ''}
              </span>
            </div>
          )}

          <div className="playlist-footnote">
            <Sparkles size={13} /> 曲目来自平台歌手页/搜索接口，按平台返回顺序展示。点击「加载更多」可继续翻页直到平台数据结束；不同地区/账号可看到的曲目可能略有差异。
          </div>
        </>
      )}
    </div>
  );
}
