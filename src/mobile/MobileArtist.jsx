import React from 'react';
import { ChevronLeft, Play, Music2, Mic2, RefreshCw } from 'lucide-react';

function ArtistCover({ cover, name }) {
  return (
    <span className="m-artist-avatar">
      {cover ? <img src={cover} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <span>{String(name || '音')[0]}</span>}
      <i><Mic2 size={13} /></i>
    </span>
  );
}

export default function MobileArtist({
  state, onBack, onRetry, onLoadMore, onPlayQueue, current, isPlaying,
}) {
  const info = state.info || {};
  const items = state.items || [];
  const cover = info.cover || state.cover || (items.find(t => t.cover) || {}).cover || '';
  const name = info.name || state.name || '音乐人';
  const totals = state.totals || {};
  const counts = state.counts || {};
  const aliases = Array.isArray(info.alias) ? info.alias.filter(Boolean) : [];

  return (
    <section className="m-artist-page">
      <button type="button" className="m-back" onClick={onBack}><ChevronLeft size={16} /> 返回搜索</button>

      <div className="m-artist-hero">
        <ArtistCover cover={cover} name={name} />
        <div className="m-artist-hero-copy">
          <span className="m-kicker">ARTIST · 歌手</span>
          <h1>{name}</h1>
          {aliases.length > 0 && <p className="m-artist-alias">{aliases.slice(0, 3).join(' / ')}</p>}
          <div className="m-artist-stats">
            {info.musicSize ? <span><b>{info.musicSize}</b> 首歌曲</span> : null}
            {info.albumSize ? <span><b>{info.albumSize}</b> 张专辑</span> : null}
            {totals.netease ? <span>网易云 <b>{totals.netease}</b></span> : null}
            {totals.qq ? <span>QQ 音乐 <b>{totals.qq}</b></span> : null}
          </div>
        </div>
      </div>

      {info.desc ? (
        <details className="m-artist-bio">
          <summary>歌手简介</summary>
          <p>{info.desc}</p>
        </details>
      ) : null}

      <div className="m-artist-actions">
        <button type="button" className="m-artist-play" onClick={() => onPlayQueue(items, 0)} disabled={!items.length}>
          <Play size={16} fill="currentColor" /> 播放全部
        </button>
        <span>{items.length} 首已载入{counts.netease ? ` · 网易云 ${counts.netease}` : ''}{counts.qq ? ` · QQ ${counts.qq}` : ''}</span>
      </div>

      {state.loading && <div className="m-empty">正在找 {name} 的作品…</div>}
      {state.error && (
        <div className="m-empty">
          没能打开歌手详情：{state.error}
          <button type="button" className="m-link" onClick={onRetry}><RefreshCw size={12} /> 重试</button>
        </div>
      )}
      {!state.loading && !state.error && items.length === 0 && <div className="m-empty">暂时没找到 {name} 的作品。</div>}

      {!state.loading && !state.error && items.length > 0 && (
        <div className="m-tracklist m-artist-tracks">
          {items.map((t, i) => {
            const active = current && String(current.id) === String(t.id);
            return (
              <button
                key={`${t.id}-${i}`}
                type="button"
                className={`m-track ${active ? 'is-active' : ''}`}
                onClick={() => onPlayQueue(items, i)}
              >
                <span className="m-cover m-cover-row">
                  {t.cover ? <img src={t.cover} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <Music2 size={18} />}
                </span>
                <span className="m-track-meta">
                  <strong>{t.title}</strong>
                  <small>{t.artistText || ''}{t.album ? ` · ${t.album}` : ''}</small>
                </span>
                <span className={`m-src ${t.source === 'qq' ? 'is-qq' : ''}`}>{t.source === 'qq' ? 'QQ' : '网易云'}</span>
                {active && isPlaying ? <span className="m-playing-bars" aria-label="正在播放"><i /><i /><i /></span> : null}
              </button>
            );
          })}
          {(state.more?.netease || state.more?.qq) && onLoadMore && (
            <button type="button" className="m-comments-more" onClick={onLoadMore} disabled={!!state.loadingMore}>
              {state.loadingMore ? '正在加载…' : '加载更多作品'}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
