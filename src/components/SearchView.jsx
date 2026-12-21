import React, { useEffect, useMemo, useState } from 'react';
import { Search, Play, Heart, Music2, Disc3, SlidersHorizontal, Sparkles } from 'lucide-react';
import { TrackRow, EmptyState, Spinner } from './common';

export default function SearchView({
  searchState, onPlayTracks, onToggleFavorite, favoriteIds,
  nowPlaying, isPlaying, onRetry, onNavigate, onOpenArtist,
  searchHistory = [], onSearchAgain, onClearSearchHistory,
}) {
  const { q, items = [], warnings = [], loading, searched } = searchState || {};
  const [filter, setFilter] = useState('all');

  useEffect(() => { setFilter('all'); }, [q]);

  const neCount = useMemo(() => items.filter(t => t.source === 'netease').length, [items]);
  const qqCount = useMemo(() => items.filter(t => t.source === 'qq').length, [items]);
  const customCount = useMemo(() => items.filter(t => t.source === 'custom').length, [items]);
  const filtered = filter === 'all' ? items : items.filter(t => t.source === filter);
  const filterTracks = filtered;
  const artists = useMemo(() => {
    const map = new Map();
    for (const t of items) {
      for (const a of (t.artists || [])) {
        const name = String(a.name || '').trim();
        if (!name) continue;
        const source = t.source || '';
        const id = a.id != null ? String(a.id) : '';
        const key = `${source}:${id || name.toLowerCase()}`;
        let x = map.get(key);
        if (!x) { x = { key, name, source, id, cover: t.cover || '', count: 0 }; map.set(key, x); }
        x.count++;
        if (!x.cover) x.cover = t.cover || '';
      }
    }
    return [...map.values()].sort((a, b) => b.count - a.count).slice(0, 8);
  }, [items]);
  const artistFiltered = (filter === 'all' ? artists : artists.filter(a => a.source === filter)).filter(a => a.source !== 'custom');

  return (
    <div className="view search-view">
      <div className="page-heading">
        <div>
          <div className="eyebrow"><span className="eyebrow-pulse" /> DUAL SEARCH · 双源搜索</div>
          <h1>搜一搜<em>“{q || '…'}”</em></h1>
        </div>
        {!loading && searched && (
          <div className="search-summary">
            <span><strong>{items.length}</strong> 首歌曲</span>
            <span className="summary-ne"><i /> 网易云 {neCount}</span>
            <span className="summary-qq"><i /> QQ 音乐 {qqCount}</span>
            {customCount > 0 && <span className="summary-custom"><i /> 自接 API {customCount}</span>}
          </div>
        )}
      </div>

      {Array.isArray(searchHistory) && searchHistory.length > 0 && (
        <div className="search-history-row">
          <span className="search-history-label">最近搜过</span>
          {searchHistory.slice(0, 8).map(term => (
            <button type="button" key={term} className="search-history-chip" onClick={() => onSearchAgain && onSearchAgain(term)}>{term}</button>
          ))}
          <button type="button" className="search-history-clear" onClick={() => onClearSearchHistory && onClearSearchHistory()}>清空</button>
        </div>
      )}

      <div className="search-filter-row">
        <div className="segmented">
          <button type="button" className={filter === 'all' ? 'is-active' : ''} onClick={() => setFilter('all')}>
            <SlidersHorizontal size={14} /> 全部 <b>{items.length}</b>
          </button>
          <button type="button" className={filter === 'netease' ? 'is-active' : ''} onClick={() => setFilter('netease')}>
            <i className="legend-dot ne" /> 网易云 <b>{neCount}</b>
          </button>
          <button type="button" className={filter === 'qq' ? 'is-active' : ''} onClick={() => setFilter('qq')}>
            <i className="legend-dot qq" /> QQ 音乐 <b>{qqCount}</b>
          </button>
          {customCount > 0 && (
            <button type="button" className={filter === 'custom' ? 'is-active' : ''} onClick={() => setFilter('custom')}>
              <i className="legend-dot custom" /> 自接 API <b>{customCount}</b>
            </button>
          )}
        </div>
        {filtered.length > 0 && (
          <button type="button" className="text-btn" onClick={() => onPlayTracks(filterTracks, 0)}>
            <Play size={13} /> 播放当前筛选
          </button>
        )}
      </div>

      {loading && (
        <div className="search-loading">
          <Spinner size={26} />
          <div>
            <h3>同时问网易云和 QQ 音乐…</h3>
            <p>两边各自出发，看看谁会先带回你想要的歌。</p>
          </div>
        </div>
      )}

      {!loading && warnings.length > 0 && (
        <div className="soft-warning">
          有一个音乐源这次没有完整回应：{warnings.map(w => w.error || w).join('；')}。你仍可播放已返回的结果。
          <button type="button" className="inline-link" onClick={() => onRetry && onRetry(q)}>再搜一次</button>
        </div>
      )}

      {!loading && artistFiltered.length > 0 && (
        <section className="search-artists">
          <div className="search-list-head">
            <span>歌手</span>
            <span>点一下，进入歌手详情</span>
          </div>
          <div className="search-artist-grid">
            {artistFiltered.map(a => (
              <button
                type="button"
                key={a.key}
                className="search-artist-card"
                onClick={() => onOpenArtist && onOpenArtist(a, a.source)}
              >
                <span className="search-artist-avatar">
                  {a.cover ? <img src={a.cover} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <Music2 size={20} />}
                </span>
                <span className="search-artist-copy">
                  <strong>{a.name}</strong>
                  <small>{a.source === 'qq' ? 'QQ 音乐' : '网易云'} · {a.count} 首</small>
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {!loading && searched && items.length === 0 && (
        <EmptyState icon="music" title="两边都没有找到这首歌">
          <span>换个关键词试试，比如只搜歌名或歌手；也可以检查一下网络后重新搜索。</span>
          <div style={{ marginTop: 16 }}>
            <button type="button" className="ghost-btn" onClick={() => onRetry && onRetry(q)}>重搜一次</button>
            <button type="button" className="text-btn" onClick={() => onNavigate && onNavigate('home')}>回到首页</button>
          </div>
        </EmptyState>
      )}

      {!loading && filtered.length > 0 && (
        <>
          <div className="search-list-head">
            <span>歌曲</span>
            <span>来自你的搜索 · 点击任意一首开始播放</span>
          </div>
          <div className="track-list">
            {filtered.map((track, i) => (
              <TrackRow
                key={track.id}
                track={track}
                index={i}
                active={nowPlaying?.id === track.id}
                playing={isPlaying}
                isFavorite={favoriteIds.has(track.id)}
                onPlay={() => onPlayTracks(filterTracks, i)}
                onToggleFavorite={() => onToggleFavorite(track)}
              />
            ))}
          </div>
          <div className="search-footnote"><Sparkles size={13} /> 搜索来自网易云、QQ 音乐与你启用的自接 API；VIP / 版权限制以各自账号权限为准。</div>
        </>
      )}

      {loading && (
        <div className="search-skeleton">
          {[1, 2, 3, 4, 5, 6].map(i => <div className="skeleton-track" key={i}><span /><i /><div /></div>)}
        </div>
      )}
    </div>
  );
}
