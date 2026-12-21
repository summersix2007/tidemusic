import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  RefreshCw, Sparkles, Compass, Play, ChevronDown, ChevronUp, Radio, Music2, ArrowRight,
} from 'lucide-react';
import { Cover, TrackRow, Spinner } from './common';
import { buildTodayFeed, todayKey, TODAY_WEIGHTS } from '../lib/today';
import { greetingByHour } from '../lib/format';

const norm = s => String(s || '').trim().toLowerCase();
const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

function dateLabel(key) {
  const [y, m, d] = String(key || '').split('-').map(Number);
  if (!y || !m || !d) return '';
  const dt = new Date(y, m - 1, d);
  return `${y} 年 ${m} 月 ${d} 日 · 星期${WEEKDAYS[dt.getDay()]}`;
}

function dailyKey(track) {
  return `${norm(track?.title)}|${norm(track?.artists?.[0]?.name || track?.artistText)}`;
}

export default function TodayView({
  state, library, todayData, setTodayData,
  nowPlaying, isPlaying, onPlayTracks, onToggleFavorite, onLogin,
}) {
  const today = todayKey();
  const feed = todayData && todayData.date === today ? todayData : null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [activePackId, setActivePackId] = useState(null);
  const [dailyExpanded, setDailyExpanded] = useState(false);
  const triedRef = useRef(false);
  const detailRef = useRef(null);

  const run = useCallback(async (opts = {}) => {
    setBusy(true);
    setError(null);
    try {
      const next = await buildTodayFeed(library, { allowColdStart: true, ...opts });
      setTodayData(next);
      setActivePackId(null);
      setDailyExpanded(false);
    } catch (e) {
      setError(e?.message || String(e));
    } finally {
      setBusy(false);
    }
  }, [library, setTodayData]);

  useEffect(() => {
    if (feed || triedRef.current) return;
    triedRef.current = true;
    run();
  }, [feed, run]);

  useEffect(() => {
    if (activePackId) detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [activePackId]);

  useEffect(() => {
    const c = typeof document !== 'undefined' ? document.querySelector('main.content') : null;
    if (c) c.scrollLeft = 0;
  }, [feed?.seed]);

  const favoriteIds = useMemo(() => new Set((library.favorites || []).map(t => t.id)), [library.favorites]);

  const dailyList = useMemo(() => {
    if (!feed) return [];
    const out = [];
    const seen = new Set();
    for (const t of [...(feed.daily?.netease?.items || []), ...(feed.daily?.qq?.items || [])]) {
      const k = dailyKey(t);
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(t);
    }
    return out;
  }, [feed]);

  const dailyVisible = dailyExpanded ? dailyList : dailyList.slice(0, 8);
  const activePack = feed?.playlists?.find(p => p.id === activePackId) || null;

  if (!feed) {
    return (
      <div className="view today-view">
        <section className="today-hero">
          <div className="today-hero-copy">
            <div className="eyebrow"><span className="eyebrow-pulse" /> TODAY'S TIDE · {dateLabel(today)}</div>
            <h1>今日想听</h1>
            <p className="today-lead">小潮正在翻你的口味侧写，也去你没去过的新海域找歌…</p>
          </div>
        </section>
        <div className="today-loading">
          {busy ? <><Spinner size={20} /><span>正在织今天的歌单…</span></> : <span>今天的歌单还没准备好。</span>}
        </div>
        {error && (
          <div className="today-error-banner">
            <div><strong>今天没织出来</strong><p>{error}</p></div>
            <button type="button" className="ghost-btn small" onClick={() => run()} disabled={busy}>再试一次</button>
          </div>
        )}
      </div>
    );
  }

  const nowKey = nowPlaying?.id;
  const tasteCount = feed.recommendedSongs.filter(t => t.lane === 'taste').length;
  const exploreCount = feed.recommendedSongs.filter(t => t.lane === 'explore').length;
  const nickname = state?.sources?.qq?.profile?.nickname || state?.sources?.netease?.profile?.nickname || '听潮的人';
  const greeting = greetingByHour();
  const neDaily = feed.daily?.netease?.items?.length || 0;
  const qqDaily = feed.daily?.qq?.items?.length || 0;
  const anyConnected = !!state?.sources?.netease?.connected || !!state?.sources?.qq?.connected;
  const w = TODAY_WEIGHTS;

  function refresh() {
    if (busy) return;
    const exclude = new Set();
    for (const t of feed.recommendedSongs || []) exclude.add(t.id);
    for (const p of feed.playlists || []) {
      if (p.tone === 'taste' || p.tone === 'explore') for (const t of p.tracks || []) exclude.add(t.id);
    }
    run({ seed: Date.now(), excludeIds: [...exclude] });
  }

  function playPack(pack) {
    if (pack?.tracks?.length) onPlayTracks(pack.tracks, 0);
  }

  return (
    <div className="view today-view">
      <section className="today-hero">
        <div className="today-hero-copy">
          <div className="eyebrow"><span className="eyebrow-pulse" /> TODAY'S TIDE · {dateLabel(feed.date)}</div>
          <h1>今日想听</h1>
          <p className="today-lead">
            {greeting}，{nickname}。今天小潮把 <strong>{tasteCount} 首同频新歌</strong> 和 <strong>{exploreCount} 首新海域</strong> 织在一起：
            既接住你最近的口味，也留了一个位置给没听过的作者、曲风和小语种。
          </p>
          <div className="today-hero-tags">
            <span className="today-tag"><Sparkles size={13} /> 同频新歌 · {tasteCount}</span>
            <span className="today-tag is-explore"><Compass size={13} /> 新海域 · {exploreCount}</span>
            <span className="today-tag is-daily"><Radio size={13} /> 今日日推 · {dailyList.length}</span>
          </div>
          <p className="today-weights">
            今日配方：作者 {Math.round(w.artist * 100)}% · 语言 {Math.round(w.language * 100)}% · 曲风 {Math.round(w.genre * 100)}% · 新鲜度 {Math.round(w.novelty * 100)}% · 平台推荐 {Math.round(w.recommendation * 100)}% · 年代 {Math.round(w.era * 100)}%
          </p>
        </div>
        <button type="button" className="ghost-btn today-refresh" onClick={refresh} disabled={busy}>
          <RefreshCw size={15} /> {busy ? '正在重织…' : '换一批'}
        </button>
      </section>

      {error && (
        <div className="today-error-banner">
          <div><strong>换一批没有成功，上一批还在</strong><p>{error}</p></div>
          <button type="button" className="ghost-btn small" onClick={() => run()} disabled={busy}>再试一次</button>
        </div>
      )}
      {!!feed.warnings?.length && (
        <p className="today-warning">小潮提示：{feed.warnings.join('；')}</p>
      )}

      <section className="section today-daily-section">
        <div className="section-head">
          <div>
            <span className="section-kicker">DAILY RECOMMEND · 每日推荐</span>
            <h2>今日日推</h2>
          </div>
          {dailyList.length > 0 && (
            <div className="today-head-actions">
              <button type="button" className="text-btn" onClick={() => onPlayTracks(dailyList, 0)}>
                <Play size={13} /> 播放全部
              </button>
              {dailyList.length > 8 && (
                <button type="button" className="text-btn" onClick={() => setDailyExpanded(v => !v)}>
                  {dailyExpanded ? <><ChevronUp size={14} /> 收起</> : <><ChevronDown size={14} /> 展开全部 {dailyList.length} 首</>}
                </button>
              )}
            </div>
          )}
        </div>
        {dailyList.length > 0 ? (
          <>
            <div className="today-daily-list">
              {dailyVisible.map((t, i) => (
                <TrackRow
                  key={`${t.source}-${t.id}`}
                  track={t}
                  index={i}
                  active={nowKey === t.id}
                  playing={nowKey === t.id && isPlaying}
                  isFavorite={favoriteIds.has(t.id)}
                  onPlay={() => onPlayTracks(dailyList, i)}
                  onToggleFavorite={onToggleFavorite}
                  showAlbum={false}
                />
              ))}
            </div>
            <p className="today-daily-hint">
              账号每日推荐：网易云 {neDaily} 首{qqDaily ? ` · QQ 音乐 ${qqDaily} 首` : ''}。这些都是平台按你的账号生成的日推，小潮把它们原样放在最上面。
            </p>
          </>
        ) : (
          <div className="today-daily-empty">
            <div className="today-daily-empty-icon"><Radio size={22} /></div>
            <div className="today-daily-empty-text">
              <strong>还没有今日日推</strong>
              <p>{anyConnected ? '已连接但暂时没拉到每日推荐，点「换一批」或稍后再试一次。' : '连接网易云音乐 / QQ 音乐后，这里会出现像网易云日推一样、按你账号生成的每日歌曲。'}</p>
            </div>
            {!anyConnected && (
              <div className="today-daily-empty-actions">
                {!state?.sources?.netease?.connected && <button type="button" className="ghost-btn small" onClick={() => onLogin('netease')}>连接网易云</button>}
                {!state?.sources?.qq?.connected && <button type="button" className="ghost-btn small" onClick={() => onLogin('qq')}>连接 QQ 音乐</button>}
              </div>
            )}
          </div>
        )}
      </section>

      <section className="section today-recommend-section">
        <div className="section-head">
          <div>
            <span className="section-kicker">XIAOCHAO'S DAILY PICKS · 小潮推荐</span>
            <h2>小潮推荐歌曲</h2>
          </div>
          <span className="section-note">同频 {tasteCount} 首 · 新海域 {exploreCount} 首</span>
        </div>
        <div className="today-song-grid">
          {feed.recommendedSongs.map((t, i) => (
            <button
              type="button"
              key={t.id}
              className={`today-song-card lane-${t.lane} ${nowKey === t.id ? 'is-active' : ''}`}
              onClick={() => onPlayTracks(feed.recommendedSongs, i)}
              aria-label={`播放 ${t.title} - ${t.artistText}`}
            >
              <Cover src={t.cover} size={58} rounded={15} alt="" />
              <span className="today-song-main">
                <span className="today-song-topline">
                  <span className={`today-lane-badge ${t.lane}`}>{t.lane === 'explore' ? '新海域' : '同频'}</span>
                  <span className="today-song-title">{t.title}</span>
                </span>
                <span className="today-song-artist">{t.artistText}</span>
                <span className="today-song-reason">{t.reason}</span>
              </span>
              <span className="today-song-play"><Play size={15} /></span>
            </button>
          ))}
        </div>
        <p className="today-explore-note">
          今日探索方向：{feed.exploration?.genres?.length ? feed.exploration.genres.join(' / ') : '新作者'}
          {feed.exploration?.languages?.length ? ` × ${feed.exploration.languages.join(' / ')}` : ''}
          {feed.explorationNewArtists?.length ? ` · 新作者：${feed.explorationNewArtists.slice(0, 4).join('、')}` : ''}
        </p>
      </section>

      <section className="section today-pack-section">
        <div className="section-head">
          <div>
            <span className="section-kicker">TODAY'S PLAYLISTS · 小潮手作</span>
            <h2>今日推荐歌单</h2>
          </div>
          <span className="section-note">点开卡片看完整歌单</span>
        </div>
        <div className="today-pack-grid">
          {feed.playlists.map(p => (
            <button
              type="button"
              key={p.id}
              className={`today-pack-card tone-${p.tone} ${activePackId === p.id ? 'is-open' : ''}`}
              onClick={() => setActivePackId(prev => (prev === p.id ? null : p.id))}
              aria-expanded={activePackId === p.id}
              aria-label={`打开歌单 ${p.title}`}
            >
              <span className="today-pack-mosaic">
                {p.tracks.slice(0, 4).map((t, i) => <Cover key={`${t.id}-${i}`} src={t.cover} size={56} rounded={11} alt="" />)}
              </span>
              <span className="today-pack-info">
                <span className="today-pack-eyebrow">{p.eyebrow}</span>
                <span className="today-pack-title">{p.title}</span>
                <span className="today-pack-note">{p.note}</span>
                <span className="today-pack-meta">
                  {p.tracks.length} 首 {activePackId === p.id ? '· 已展开' : <><ArrowRight size={12} /> 查看歌单</>}
                </span>
              </span>
            </button>
          ))}
        </div>

        {activePack && (
          <div className="today-pack-detail" ref={detailRef}>
            <div className="today-pack-detail-head">
              <div>
                <span className="section-kicker">{activePack.eyebrow}</span>
                <h3>{activePack.title}</h3>
                <p>{activePack.note}</p>
              </div>
              <div className="today-pack-detail-actions">
                {activePack.tracks.length > 0 && (
                  <button type="button" className="primary-btn small" onClick={() => playPack(activePack)}>
                    <Play size={14} /> 播放全部
                  </button>
                )}
                <button type="button" className="text-btn" onClick={() => setActivePackId(null)}>收起</button>
              </div>
            </div>
            {activePack.tracks.length === 0
              ? <div className="today-pack-detail-empty"><Music2 size={20} /> 这张歌单今天还没有歌，先点「换一批」。</div>
              : activePack.tracks.map((t, i) => (
                <TrackRow
                  key={`${activePack.id}-${t.source}-${t.id}-${i}`}
                  track={t}
                  index={i}
                  active={nowKey === t.id}
                  playing={nowKey === t.id && isPlaying}
                  isFavorite={favoriteIds.has(t.id)}
                  onPlay={() => onPlayTracks(activePack.tracks, i)}
                  onToggleFavorite={onToggleFavorite}
                  reason={t.reason || ''}
                  showAlbum={false}
                />
              ))}
          </div>
        )}
      </section>
    </div>
  );
}
