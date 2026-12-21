import React from 'react';
import {
  Play, Sparkles, Waves, QrCode, ArrowRight, Heart, Clock3, RefreshCw,
  Music2, Disc3, Check, ChevronRight, LibraryBig,
} from 'lucide-react';
import { PrimaryButton, GhostButton, PlaylistCard, TrackRow, EmptyState, SourceBadge } from './common';
import { greetingByHour } from '../lib/format';

function ConnectCard({ source, info, loading, error, onLogin, onLibrary }) {
  const isNe = source === 'netease';
  const connected = !!info?.connected;
  const profile = info?.profile || {};
  return (
    <div className={`connect-card ${isNe ? 'is-ne' : 'is-qq'} ${connected ? 'is-connected' : ''}`}>
      <div className="connect-card-glow" />
      <div className="connect-card-top">
        <div className="connect-icon">{isNe ? <Music2 size={24} /> : <Disc3 size={24} />}</div>
        <div className="connect-title-wrap">
          <div className="connect-name">{isNe ? '网易云音乐' : 'QQ 音乐'}</div>
          <div className="connect-state">
            {connected ? <><span className="state-dot on" /> 已连接{profile.nickname ? ` · ${profile.nickname}` : ''}</> : <><span className="state-dot" /> 尚未连接</>}
          </div>
        </div>
        {connected && <Check size={17} className="connect-check" />}
      </div>
      <p className="connect-desc">
        {isNe ? '把你在云村的歌单和红心，一起带进这片海。' : '让 QQ 音乐的歌单，也成为你今天的潮汐。'}
      </p>
      <div className="connect-card-foot">
        <span className="connect-meta">
          {loading ? '正在同步歌单…' : error ? '歌单同步失败' : connected ? '歌单已就绪' : '扫码登录 · 只需一步'}
        </span>
        {connected ? (
          <button type="button" className="connect-action" onClick={onLibrary}>查看歌单 <ArrowRight size={15} /></button>
        ) : (
          <button type="button" className="connect-action" onClick={() => onLogin(source)}><QrCode size={15} /> 扫码连接</button>
        )}
      </div>
    </div>
  );
}

export default function HomeView({
  state, library, playlists, nowPlaying, isPlaying,
  onNavigate, onLogin, onPlayTracks, onPlayTide, onToggleFavorite,
  onOpenPlaylist, onRefreshPlaylists, onOpenImported,
}) {
  const sources = state?.sources || {};
  const connectedCount = (sources.netease?.connected ? 1 : 0) + (sources.qq?.connected ? 1 : 0);
  const nickname = sources.qq?.profile?.nickname || sources.netease?.profile?.nickname || '听潮的人';
  const greeting = greetingByHour();
  const favIds = new Set((library.favorites || []).map(t => t.id));
  const recent = (library.history || []).slice(0, 5);
  const recentTracks = recent.map(h => h.track);
  const favoriteTracks = (library.favorites || []).slice(0, 5);
  const imported = library.imported || [];

  let allPlaylists = [];
  for (const src of ['netease', 'qq']) {
    const pls = playlists?.[src]?.items || [];
    allPlaylists.push(...pls);
  }
  // Keep alternating sources so the home grid feels like both worlds.
  const nePls = allPlaylists.filter(p => p.source === 'netease').slice(0, 4);
  const qqPls = allPlaylists.filter(p => p.source === 'qq').slice(0, 4);
  const featured = [];
  for (let i = 0; i < 4; i++) {
    if (nePls[i]) featured.push(nePls[i]);
    if (qqPls[i]) featured.push(qqPls[i]);
  }
  const featuredSix = featured.slice(0, 6);

  const anyLoading = playlists?.netease?.loading || playlists?.qq?.loading;
  const importBusy = null;

  return (
    <div className="view home-view">
      <section className="hero">
        <div className="hero-copy">
          <div className="eyebrow"><span className="eyebrow-pulse" /> 你的私人潮汐电台</div>
          <h1>
            <span>{greeting}，{nickname}</span>
            <em>把耳朵，交给海风。</em>
          </h1>
          <p className="hero-desc">
            网易云音乐与 QQ 音乐，落在同一片海里。歌单、红心与播放，都在一处。
          </p>
          <div className="hero-actions">
            <PrimaryButton icon={Play} onClick={onPlayTide}>从曲库听一首</PrimaryButton>
            <GhostButton icon={Sparkles} onClick={() => onNavigate('heart')}>
              {library.favorites.length + library.history.length > 0 ? '看看小潮的心动歌单' : '认识本地 Agent 小潮'}
            </GhostButton>
          </div>
          <div className="hero-facts">
            <div><strong>{connectedCount}<small>/2</small></strong><span>音乐源在线</span></div>
            <i />
            <div><strong>{library.favorites.length}</strong><span>红心收藏</span></div>
            <i />
            <div><strong>{library.imported.length}</strong><span>已导入歌单</span></div>
          </div>
        </div>

        <div className="hero-visual" aria-hidden="true">
          <div className="hero-halo hero-halo-a" />
          <div className="hero-halo hero-halo-b" />
          <div className={`hero-disc ${nowPlaying ? 'has-cover' : ''} ${isPlaying ? 'is-playing' : ''}`}>
            <div className="hero-disc-ring" />
            {nowPlaying?.cover
              ? <img src={nowPlaying.cover} alt="" className="hero-disc-cover" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
              : <div className="hero-disc-idle"><Waves size={54} strokeWidth={1.2} /><span>听 潮</span></div>}
            <div className="hero-disc-hole" />
          </div>
          <div className="hero-float hero-float-a">
            <span className="float-orb"><Sparkles size={13} /></span>
            <span><small>本地聆听 Agent</small><strong>小潮</strong></span>
          </div>
          <div className="hero-float hero-float-b">
            <span className={`float-dot ${connectedCount ? 'on' : ''}`} />
            <span>{connectedCount ? `${connectedCount} 个音源已连接` : '等待你的第一首歌'}</span>
          </div>
          <div className="hero-wave-lines">
            <svg viewBox="0 0 460 120" preserveAspectRatio="none">
              <path d="M0 62 C70 28 112 90 178 60 S292 28 350 58 S420 86 460 52" />
              <path d="M0 82 C70 48 112 110 178 80 S292 48 350 78 S420 106 460 72" />
            </svg>
          </div>
        </div>
      </section>

      <section className="connect-row">
        <ConnectCard
          source="netease" info={sources.netease} loading={playlists?.netease?.loading}
          error={playlists?.netease?.error} onLogin={onLogin} onLibrary={() => onNavigate('library')}
        />
        <ConnectCard
          source="qq" info={sources.qq} loading={playlists?.qq?.loading}
          error={playlists?.qq?.error} onLogin={onLogin} onLibrary={() => onNavigate('library')}
        />
      </section>

      {connectedCount === 0 && featuredSix.length === 0 && !library.imported.length && (
        <section className="onboarding">
          <div className="section-head">
            <div><span className="section-kicker">HOW IT WORKS</span><h2>三步，把两边音乐收进同一片海</h2></div>
          </div>
          <div className="steps-grid">
            <div className="step-card"><span className="step-no">01</span><div className="step-icon"><QrCode size={22} /></div><h3>扫码连接两座曲库</h3><p>用手机扫码登录自己的网易云 / QQ 音乐，歌单与喜欢会静静出现。VIP 权益按账号权限生效。</p></div>
            <div className="step-card"><span className="step-no">02</span><div className="step-icon"><LibraryBig size={22} /></div><h3>把歌单导入本地曲库</h3><p>两边的歌单可分开浏览，也可一键导入「我的歌单」，并在一个队列里混合播放。</p></div>
            <div className="step-card"><span className="step-no">03</span><div className="step-icon"><Sparkles size={22} /></div><h3>让小潮读懂你的口味</h3><p>听几首歌、点几个红心。本地 Agent 会分析歌手、语种与听歌时段，生成专属「心动歌单」。</p></div>
          </div>
        </section>
      )}

      {(anyLoading || featuredSix.length > 0) && (
        <section className="section">
          <div className="section-head">
            <div>
              <span className="section-kicker">YOUR PLAYLISTS</span>
              <h2>从你的歌单开始</h2>
            </div>
            <div className="section-tools">
              <button type="button" className="text-btn" onClick={() => onRefreshPlaylists && onRefreshPlaylists()} disabled={anyLoading}>
                <RefreshCw size={14} className={anyLoading ? 'spin' : ''} /> 刷新
              </button>
              <button type="button" className="text-btn" onClick={() => onNavigate('library')}>全部歌单 <ArrowRight size={14} /></button>
            </div>
          </div>
          {featuredSix.length > 0 ? (
            <div className="playlist-grid">
              {featuredSix.map(pl => (
                <PlaylistCard key={pl.key} playlist={pl} onOpen={onOpenPlaylist} />
              ))}
            </div>
          ) : (
            <div className="skeleton-row">
              {[1, 2, 3, 4, 5].map(i => <div className="skeleton-card" key={i}><div className="skeleton-cover" /><div className="skeleton-line" /></div>)}
            </div>
          )}
        </section>
      )}

      {recent.length > 0 && (
        <section className="section">
          <div className="section-head">
            <div>
              <span className="section-kicker">ON REPEAT</span>
              <h2>最近听过</h2>
            </div>
            <div className="section-tools">
              <button type="button" className="text-btn" onClick={() => onPlayTracks(recentTracks, 0)}><Play size={13} /> 播放全部</button>
            </div>
          </div>
          <div className="track-list recent-list">
            {recent.map((h, i) => (
              <TrackRow
                key={`${h.track.id}-${h.at}`}
                track={h.track}
                index={i}
                active={nowPlaying?.id === h.track.id}
                playing={isPlaying}
                isFavorite={favIds.has(h.track.id)}
                onPlay={() => onPlayTracks(recentTracks, i)}
                onToggleFavorite={() => onToggleFavorite(h.track)}
              />
            ))}
          </div>
        </section>
      )}

      {recent.length === 0 && favoriteTracks.length > 0 && (
        <section className="section">
          <div className="section-head">
            <div>
              <span className="section-kicker">YOUR HEART</span>
              <h2>你点过的心动</h2>
            </div>
            <div className="section-tools">
              <button type="button" className="text-btn" onClick={() => onPlayTracks(favoriteTracks, 0)}><Play size={13} /> 播放全部</button>
            </div>
          </div>
          <div className="track-list">
            {favoriteTracks.map((track, i) => (
              <TrackRow
                key={track.id}
                track={track}
                index={i}
                active={nowPlaying?.id === track.id}
                playing={isPlaying}
                isFavorite
                onPlay={() => onPlayTracks(favoriteTracks, i)}
                onToggleFavorite={() => onToggleFavorite(track)}
              />
            ))}
          </div>
        </section>
      )}

      {imported.length > 0 && (
        <section className="section">
          <div className="section-head">
            <div>
              <span className="section-kicker">IN YOUR LIBRARY</span>
              <h2>已导入本地</h2>
            </div>
            <div className="section-tools">
              <button type="button" className="text-btn" onClick={() => onNavigate('library')}>管理 <ArrowRight size={14} /></button>
            </div>
          </div>
          <div className="playlist-grid">
            {imported.slice(0, 6).map(pl => (
              <PlaylistCard key={pl.key} playlist={pl} onOpen={() => onOpenImported && onOpenImported(pl)} />
            ))}
          </div>
        </section>
      )}

      {connectedCount === 0 && library.imported.length === 0 && (library.history || []).length === 0 && library.favorites.length === 0 && (
        <div className="home-footnote">
          <Heart size={13} /> 听潮不会替你发帖、评论或修改账号；只在自己的电脑上安静地放歌。
        </div>
      )}
    </div>
  );
}
