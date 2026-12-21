import React, { useMemo, useState } from 'react';
import {
  LibraryBig, RefreshCw, QrCode, FolderHeart, Music2, Disc3, Heart, Clock3,
  Upload, Inbox, ArrowRight, Sparkles, ListMusic,
} from 'lucide-react';
import { PlaylistCard, TrackRow, EmptyState, Spinner } from './common';
import { sourceLabel } from '../lib/format';

export default function LibraryView({
  state, library, playlists, nowPlaying, isPlaying,
  onLogin, onRefreshPlaylists, onOpenPlaylist, onOpenImported,
  onImportPlaylist, onPlayTracks, onToggleFavorite, importingKey,
}) {
  const sources = state?.sources || {};
  const [tab, setTab] = useState(() => (sources.netease?.connected ? 'netease' : sources.qq?.connected ? 'qq' : 'imported'));
  const [favoritesFilter, setFavoritesFilter] = useState('favorites');
  const favIds = useMemo(() => new Set((library.favorites || []).map(t => t.id)), [library.favorites]);
  const importedKeys = new Set((library.imported || []).map(p => p.key));

  const tabs = [
    { id: 'imported', label: '已导入本地', icon: FolderHeart, count: library.imported.length },
    { id: 'netease', label: '网易云歌单', icon: Music2, count: playlists?.netease?.items?.length ?? null, connected: !!sources.netease?.connected },
    { id: 'qq', label: 'QQ 音乐歌单', icon: Disc3, count: playlists?.qq?.items?.length ?? null, connected: !!sources.qq?.connected },
    { id: 'activity', label: '喜欢与最近', icon: Heart, count: library.favorites.length + library.history.length },
  ];

  const viewSource = tab === 'netease' || tab === 'qq' ? tab : null;
  const sourceInfo = viewSource ? sources[viewSource] : null;
  const sourceState = viewSource ? (playlists?.[viewSource] || {}) : null;
  const sourceItems = sourceState?.items || [];
  const sourceName = viewSource ? sourceLabel(viewSource) : '';

  const favoriteTracks = library.favorites || [];
  const recentTracks = (library.history || []).map(h => h.track);
  const activityTracks = favoritesFilter === 'favorites' ? favoriteTracks : recentTracks;

  return (
    <div className="view library-view">
      <div className="page-heading">
        <div>
          <div className="eyebrow"><span className="eyebrow-pulse" /> YOUR COLLECTION · 收藏夹</div>
          <h1>我的歌单<em>把两边的好音乐，收进一片海。</em></h1>
        </div>
        <div className="library-metrics">
          <div><FolderHeart size={17} /><strong>{library.imported.length}</strong><span>已导入</span></div>
          <div><Heart size={17} /><strong>{library.favorites.length}</strong><span>红心</span></div>
          <div><Clock3 size={17} /><strong>{library.history.length}</strong><span>播放记录</span></div>
        </div>
      </div>

      <div className="library-tabs" role="tablist">
        {tabs.map(t => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              className={`library-tab ${tab === t.id ? 'is-active' : ''}`}
              onClick={() => setTab(t.id)}
            >
              <Icon size={16} />
              <span>{t.label}</span>
              {t.count !== null && t.count !== undefined && <b>{t.count}</b>}
              {t.connected === false && <i className="tab-dot" title="尚未连接" />}
            </button>
          );
        })}
      </div>

      {tab === 'imported' && (
        <section className="library-panel">
          {library.imported.length > 0 ? (
            <>
              <div className="section-head compact">
                <div><span className="section-kicker">LOCAL SNAPSHOTS</span><h2>已导入本地的歌单</h2></div>
                <span className="section-note">导入后即使没有网络，也能看到歌单里的曲目清单</span>
              </div>
              <div className="playlist-grid">
                {library.imported.map(pl => (
                  <PlaylistCard key={pl.key} playlist={pl} onOpen={() => onOpenImported && onOpenImported(pl)} />
                ))}
              </div>
            </>
          ) : (
            <EmptyState icon="wave" title="还没有导入任何歌单" action={
              <button type="button" className="ghost-btn" onClick={() => setTab(sources.netease?.connected ? 'netease' : sources.qq?.connected ? 'qq' : 'netease')}>
                <Upload size={15} /> 去歌单页导入
              </button>
            }>
              在「网易云歌单」或「QQ 音乐歌单」标签里，点歌单封面上的「导入」，它就会变成一个本地快照。
            </EmptyState>
          )}
        </section>
      )}

      {viewSource && (
        <section className="library-panel">
          <div className="section-head compact">
            <div>
              <span className="section-kicker">{viewSource === 'netease' ? 'NETEASE CLOUD MUSIC' : 'QQ MUSIC'}</span>
              <h2>{sourceName} · 你的歌单</h2>
            </div>
            <div className="section-tools">
              <button
                type="button"
                className="text-btn"
                disabled={!sourceInfo?.connected || sourceState?.loading}
                onClick={() => onRefreshPlaylists && onRefreshPlaylists(viewSource)}
              >
                <RefreshCw size={13} className={sourceState?.loading ? 'spin' : ''} /> 刷新歌单
              </button>
            </div>
          </div>

          {!sourceInfo?.connected ? (
            <EmptyState icon="cloud" title={`${sourceName}还没有连接`} action={
              <button type="button" className="primary-btn" onClick={() => onLogin(viewSource)}><QrCode size={16} /> 扫码连接 {sourceName}</button>
            }>
              连接你自己的账号后，这里会列出你的歌单；VIP 权益按账号权限生效。
            </EmptyState>
          ) : sourceState?.loading ? (
            <div className="library-loading">
              <Spinner size={22} /> 正在把 {sourceName} 的歌单搬过来…
            </div>
          ) : sourceState?.error ? (
            <div className="error-banner">
              <span>{sourceState.error}</span>
              <button type="button" className="inline-link" onClick={() => onRefreshPlaylists && onRefreshPlaylists(viewSource)}>重试</button>
            </div>
          ) : sourceItems.length === 0 ? (
            <EmptyState icon="music" title="这个账号里还没有歌单">
              去 {sourceName} 里收藏几张喜欢的歌单，然后点击「刷新歌单」。
            </EmptyState>
          ) : (
            <>
              <p className="library-tip"><Sparkles size={14} /> 点击封面可查看曲目；点「导入」会把歌单里的曲目复制到本地曲库，可与另一边的歌混在同一个队列里播放。</p>
              <div className="playlist-grid">
                {sourceItems.map(pl => (
                  <PlaylistCard
                    key={pl.key}
                    playlist={pl}
                    onOpen={onOpenPlaylist}
                    onImport={onImportPlaylist}
                    imported={importedKeys.has(pl.key)}
                  />
                ))}
              </div>
              {importingKey && <div className="importing-note"><Spinner size={14} /> 正在导入歌单…</div>}
            </>
          )}
        </section>
      )}

      {tab === 'activity' && (
        <section className="library-panel">
          <div className="section-head compact">
            <div>
              <span className="section-kicker">YOUR ACTIVITY</span>
              <h2>喜欢与最近</h2>
            </div>
            <div className="segmented small">
              <button type="button" className={favoritesFilter === 'favorites' ? 'is-active' : ''} onClick={() => setFavoritesFilter('favorites')}>
                <Heart size={13} /> 我喜欢 <b>{library.favorites.length}</b>
              </button>
              <button type="button" className={favoritesFilter === 'recent' ? 'is-active' : ''} onClick={() => setFavoritesFilter('recent')}>
                <Clock3 size={13} /> 最近播放 <b>{library.history.length}</b>
              </button>
            </div>
          </div>

          {activityTracks.length === 0 ? (
            <EmptyState icon="music" title={favoritesFilter === 'favorites' ? '还没有点过红心' : '还没有播放记录'}>
              在歌单或搜索结果里，点一首歌旁边的 ♥ 就能收藏；播放过的歌会出现在这里。
            </EmptyState>
          ) : (
            <>
              <div className="section-head compact">
                <div><h2 className="activity-list-title">{favoritesFilter === 'favorites' ? '我喜欢的音乐' : '最近播放'}</h2></div>
                <div className="section-tools">
                  <button type="button" className="text-btn" onClick={() => onPlayTracks(activityTracks, 0)}><ListMusic size={13} /> 播放全部</button>
                </div>
              </div>
              <div className="track-list">
                {activityTracks.slice(0, 100).map((track, i) => (
                  <TrackRow
                    key={`${track.id}-${i}`}
                    track={track}
                    index={i}
                    active={nowPlaying?.id === track.id}
                    playing={isPlaying}
                    isFavorite={favIds.has(track.id)}
                    onPlay={() => onPlayTracks(activityTracks, i)}
                    onToggleFavorite={() => onToggleFavorite(track)}
                  />
                ))}
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}
