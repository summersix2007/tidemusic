import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Search, Play, Pause, SkipBack, SkipForward, ChevronLeft, ListMusic,
  Home, Music2, X, Heart, Sparkles, Wifi,
  Compass, BarChart3, Moon, RefreshCw, ChevronDown, ChevronUp, Clock3, Flame, Headphones,
  Repeat, Repeat1, Shuffle, Settings as SettingsIcon,
  MessageCircle,
} from 'lucide-react';
import { api } from '../lib/api';
import { usePlayer } from '../hooks/usePlayer';
import { DEFAULT_EQ, normalizeEq } from '../lib/audioFx';
import { loadLyrics } from '../lib/lyricStore';
import { parseLyrics, activeLyricIndex } from '../lib/lyrics';
import { formatTime, qualityById, actualQualityLabel, isFreeSource } from '../lib/format';
import { usePersistentState, loadLocal, LIBRARY_KEY, emptyLibrary, normalizeLibrary } from '../lib/storage';
import { buildTodayFeed, todayKey } from '../lib/today';
import {
  normalizeStats, recordListen, recordPlay, lastNDays, listeningStreak, formatListeningTime,
} from '../lib/stats';
import AudioVisualizer from '../components/AudioVisualizer';
import MobileAuth from './MobileAuth';
import MobileSettings from './MobileSettings';
import AudioLabView from '../components/AudioLabView';
import MobileComments from './MobileComments';
import MobileArtist from './MobileArtist';
import SplashScreen from './SplashScreen';
import ExploreView from '../components/ExploreView';
import QueueDrawer from '../components/QueueDrawer';
import { DEFAULT_APPEARANCE, lyricFontInfo, normalizeAppearance, themeInfo } from './appearance';
import { App as CapacitorApp } from '@capacitor/app';
import useMediaSession from '../hooks/useMediaSession';

function greeting() {
  const h = new Date().getHours();
  return h < 6 ? '夜深了' : h < 12 ? '早上好' : h < 18 ? '下午好' : '晚上好';
}

function Cover({ track, size = 'row' }) {
  return (
    <span className={`m-cover m-cover-${size}`}>
      {track?.cover ? (
        <img src={track.cover} alt="" loading="lazy" referrerPolicy="no-referrer" />
      ) : <Music2 size={18} />}
    </span>
  );
}

function sourceLabel(source) {
  if (source === 'qq') return 'QQ';
  if (source === 'netease') return '网易云';
  if (source === 'local') return '本地';
  if (source === 'custom') return '自接 API';
  if (source === 'audius') return 'Audius';
  if (source === 'openverse') return 'Openverse';
  if (source === 'jamendo') return 'Jamendo';
  return '音乐';
}

function collectArtists(items = []) {
  const map = new Map();
  for (const t of items) {
    if (isFreeSource(t.source)) continue;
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
  return [...map.values()].sort((a, b) => b.count - a.count).slice(0, 6);
}

export default function MobileApp() {
  const [session, setSession] = useState(null);
  const [tab, setTab] = useState('home');
  const [query, setQuery] = useState('');
  const [searchState, setSearchState] = useState({ loading: false, items: [], done: false, q: '', error: '' });
  const [playlists, setPlaylists] = useState({ loading: false, items: [], error: '' });
  const [shelf, setShelf] = useState(null);
  const [lyricsOpen, setLyricsOpen] = useState(false);
  const [lyrics, setLyrics] = useState({ lrc: '', translated: '', loading: false });
  const [toastMsg, setToastMsg] = useState('');
  const [authOpen, setAuthOpen] = useState(false);
  const [authInitial, setAuthInitial] = useState('netease');
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const [artistState, setArtistState] = useState(null);
  const toastTimer = useRef(null);
  const activeLineRef = useRef(null);
  const [libraryRaw, setLibraryRaw] = usePersistentState(LIBRARY_KEY, emptyLibrary());
  const library = useMemo(() => normalizeLibrary(libraryRaw), [libraryRaw]);
  const [todayData, setTodayData] = usePersistentState('tide.today.v1', null);
  const [todayBusy, setTodayBusy] = useState(false);
  const [todayError, setTodayError] = useState('');
  const [dailyExpanded, setDailyExpanded] = useState(false);
  const [statsRaw, setStatsRaw] = usePersistentState('tide.stats.v1', null);
  const stats = useMemo(() => normalizeStats(statsRaw), [statsRaw]);
  const [sleepEndsAt, setSleepEndsAt] = useState(0);
  const [sleepLeft, setSleepLeft] = useState(0);
  const [sleepOpen, setSleepOpen] = useState(false);
  const [sleepDraft, setSleepDraft] = useState(30);
  const playerRef = useRef(null);
  const [quality, setQuality] = usePersistentState('tide.mobile.quality', 'lossless');
  const [labTab, setLabTab] = useState('eq');
  const [eqRaw, setEq] = usePersistentState('tide.eq.v1', DEFAULT_EQ);
  const eq = useMemo(() => normalizeEq(eqRaw), [eqRaw]);
  const [outputDeviceId, setOutputDeviceId] = usePersistentState('tide.output.v1', '');
  const navStateRef = useRef({});
  const [appearanceRaw, setAppearance] = usePersistentState('tide.appearance.v2', DEFAULT_APPEARANCE);
  const appearance = useMemo(() => normalizeAppearance(appearanceRaw), [appearanceRaw]);
  const [showSplash, setShowSplash] = useState(() => {
    try {
      const a = normalizeAppearance(loadLocal('tide.appearance.v2', DEFAULT_APPEARANCE));
      return a.splashEnabled && sessionStorage.getItem('tide.splashSeen.v2') !== '1';
    } catch { return false; }
  });
  const [splashKey, setSplashKey] = useState(0);
  const [searchHistory, setSearchHistory] = usePersistentState('tide.search.history.v1', []);
  const [commentSeen, setCommentSeen] = usePersistentState('tide.comments.seen.v1', {});
  const [commentBadge, setCommentBadge] = useState(null);

  const notify = useCallback((message) => {
    setToastMsg(String(message || ''));
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMsg(''), 3500);
  }, []);
  const handleAuthorized = useCallback((source) => {
    setAuthOpen(false);
    notify(source === 'netease' ? '网易云音乐已连接，正在刷新…' : 'QQ 音乐已连接，正在刷新…');
    window.setTimeout(() => window.location.reload(), 300);
  }, [notify]);
  const handleLoggedOut = useCallback(() => {
    setAuthOpen(false);
    notify('已退出登录，正在刷新…');
    window.setTimeout(() => window.location.reload(), 300);
  }, [notify]);
  function openAuth(source = 'netease') {
    setAuthInitial(source);
    setAuthOpen(true);
  }
  const handleAppearanceChange = useCallback((patch) => {
    setAppearance(prev => normalizeAppearance({ ...normalizeAppearance(prev), ...patch }));
  }, [setAppearance]);
  function previewSplash() {
    setSplashKey(k => k + 1);
    setShowSplash(true);
  }
  useEffect(() => {
    try {
      const root = document.documentElement;
      root.dataset.theme = appearance.theme;
      const g = Math.max(0, Math.min(100, Number(appearance.gradient) || 0));
      const t = Math.max(0, Math.min(100, Number(appearance.transparency) || 0));
      root.style.setProperty('--ui-gradient', (g / 100 * 0.55).toFixed(3));
      root.style.setProperty('--ui-glass', (t / 100).toFixed(3));
      root.style.setProperty('--ui-glass-blur', `${Math.round((t / 100) * 26)}px`);
      if (t > 0) root.dataset.glass = '1'; else delete root.dataset.glass;
      root.style.setProperty('--lyric-font', lyricFontInfo(appearance.lyricFont).stack);
      root.dataset.flow = appearance.flowLight ? '1' : '0';
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', themeInfo(appearance.theme).bg);
    } catch {}
  }, [appearance.theme, appearance.gradient, appearance.transparency, appearance.lyricFont, appearance.flowLight]);
  useEffect(() => {
    if (showSplash) { try { sessionStorage.setItem('tide.splashSeen.v2', '1'); } catch {} }
  }, [showSplash]);
  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);

  const onTrackPlayed = useCallback((track) => {
    if (!track || !track.id) return;
    setLibraryRaw(prev => {
      const lib = normalizeLibrary(prev);
      return { ...lib, history: [{ track, at: Date.now() }, ...lib.history].slice(0, 300) };
    });
    setStatsRaw(prev => recordPlay(normalizeStats(prev), track));
  }, [setLibraryRaw, setStatsRaw]);
  const player = usePlayer({ quality, eq, outputDeviceId, onError: notify, onPlayed: onTrackPlayed });
  playerRef.current = player;
  useMediaSession(player);
  useEffect(() => {
    const onOpenLocal = () => { setQueueOpen(false); setLabTab('local'); setTab('lab'); };
    window.addEventListener('tide:open-local', onOpenLocal);
    return () => window.removeEventListener('tide:open-local', onOpenLocal);
  }, []);
  navStateRef.current = { authOpen, commentsOpen, queueOpen, sleepOpen, lyricsOpen, hasArtist: !!artistState, hasShelf: !!shelf, tab };

  useEffect(() => {
    let handle = null;
    let alive = true;
    (async () => {
      try {
        handle = await CapacitorApp.addListener('backButton', () => {
          const st = navStateRef.current;
          if (st.authOpen) { setAuthOpen(false); return; }
          if (st.commentsOpen) { setCommentsOpen(false); return; }
          if (st.queueOpen) { setQueueOpen(false); return; }
          if (st.sleepOpen) { setSleepOpen(false); return; }
          if (st.lyricsOpen) { setLyricsOpen(false); return; }
          if (st.hasArtist) { setArtistState(null); return; }
          if (st.hasShelf) { setShelf(null); return; }
          if (st.tab !== 'home') { setShelf(null); setTab('home'); return; }
          Promise.resolve(CapacitorApp.minimizeApp()).catch(() => {});
        });
        if (alive === false) { try { handle.remove(); } catch {} }
      } catch {}
    })();
    return () => { alive = false; try { if (handle) handle.remove(); } catch {} };
  }, []);
  useEffect(() => { if (tab !== 'search') setArtistState(null); }, [tab]);
  const favoriteIds = useMemo(() => new Set((library.favorites || []).map(t => t.id)), [library.favorites]);

  const toggleFavorite = useCallback((track) => {
    if (!track) return;
    const was = library.favorites.some(t => t.id === track.id);
    setLibraryRaw(prev => {
      const lib = normalizeLibrary(prev);
      const favorites = lib.favorites.some(t => t.id === track.id)
        ? lib.favorites.filter(t => t.id !== track.id)
        : [track, ...lib.favorites];
      return { ...lib, favorites };
    });
    notify(was ? `已取消喜欢：${track.title}` : `已喜欢：${track.title}`);
  }, [library.favorites, setLibraryRaw, notify]);

  const today = todayKey();
  const feed = todayData && todayData.date === today ? todayData : null;
  const loadToday = useCallback(async (opts = {}) => {
    setTodayBusy(true); setTodayError('');
    try {
      const f = await buildTodayFeed(library, { allowColdStart: true, ...opts });
      setTodayData(f);
      setDailyExpanded(false);
    } catch (e) { setTodayError(e?.message || String(e)); }
    finally { setTodayBusy(false); }
  }, [library, setTodayData]);
  useEffect(() => {
    if (tab === 'home' && !feed && !todayBusy && !todayError) loadToday();
  }, [tab, feed, todayBusy, todayError, loadToday]);
  useEffect(() => {
    const track = player.currentTrack;
    if (!track || !player.playing || player.loading) return undefined;
    let last = Date.now();
    const id = window.setInterval(() => {
      const now = Date.now();
      const dt = Math.min(15, (now - last) / 1000);
      last = now;
      if (dt > 0.2) setStatsRaw(prev => recordListen(normalizeStats(prev), track, dt));
    }, 5000);
    return () => window.clearInterval(id);
  }, [player.currentTrack?.id, player.playing, player.loading, setStatsRaw]);
  useEffect(() => {
    if (!sleepEndsAt) { setSleepLeft(0); return undefined; }
    let fired = false;
    const tick = () => {
      const left = sleepEndsAt - Date.now();
      if (left <= 0) {
        if (fired) return;
        fired = true;
        setSleepEndsAt(0); setSleepLeft(0);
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

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const s = await api.state(false);
        if (!alive) return;
        setSession(s);
        if (s.sources?.netease?.connected) {
          setPlaylists(p => ({ ...p, loading: true }));
          try {
            const r = await api.playlists('netease');
            if (alive) setPlaylists({ loading: false, items: r.items || [], error: '' });
          } catch (e) {
            if (alive) setPlaylists({ loading: false, items: [], error: e.message || '歌单加载失败' });
          }
        }
      } catch (e) {
        if (alive) notify(e.message || '无法连接听潮本地服务');
      }
    })();
    return () => { alive = false; };
  }, [notify]);

  useEffect(() => {
    const track = player.currentTrack;
    if (!track) { setLyrics({ lrc: '', translated: '', loading: false }); return undefined; }
    let cancelled = false;
    setLyrics(l => ({ ...l, loading: true }));
    loadLyrics(track).then(rec => {
      if (!cancelled) setLyrics({ lrc: rec.lrc || '', translated: rec.translated || '', loading: false });
    }).catch(() => {
      if (!cancelled) setLyrics({ lrc: '', translated: '', loading: false });
    });
    return () => { cancelled = true; };
  }, [player.currentTrack]);

  const parsedLyrics = useMemo(() => parseLyrics(lyrics.lrc, lyrics.translated), [lyrics]);
  const activeLyric = useMemo(
    () => activeLyricIndex(parsedLyrics.lines, player.progress),
    [parsedLyrics, player.progress],
  );
  useEffect(() => {
    if (lyricsOpen && activeLineRef.current) {
      activeLineRef.current.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }, [activeLyric, lyricsOpen]);

  const dailyItems = useMemo(() => {
    if (!feed) return [];
    const out = [];
    const seen = new Set();
    for (const t of [...(feed.daily?.netease?.items || []), ...(feed.daily?.qq?.items || [])]) {
      const k = `${String(t.title || '').toLowerCase()}|${String(t.artistText || '').toLowerCase()}`;
      if (seen.has(k)) continue;
      seen.add(k); out.push(t);
    }
    return out;
  }, [feed]);
  const week = useMemo(() => lastNDays(stats, 7), [stats]);
  const topStatsTracks = useMemo(() => Object.values(stats.tracks || {}).filter(x => x.track)
    .sort((a, b) => (b.seconds || 0) - (a.seconds || 0)).slice(0, 5), [stats]);
  const topStatsArtists = useMemo(() => Object.values(stats.artists || {})
    .sort((a, b) => (b.seconds || 0) - (a.seconds || 0)).slice(0, 4), [stats]);
  const weekMax = Math.max(1, ...week.map(d => d.seconds));
  const hourMax = Math.max(1, ...stats.hours);
  const hasStats = stats.totalSeconds > 0 || stats.totalPlays > 0 || topStatsTracks.length > 0;
  const streak = listeningStreak(stats);
  const topHour = Math.max(0, ...stats.hours) > 0 ? stats.hours.indexOf(Math.max(...stats.hours)) : null;
  const modeLabel = player.shuffle ? '随机播放' : player.repeat === 'one' ? '单曲循环' : '列表循环';
  const todayTaste = (feed?.recommendedSongs || []).filter(t => t.lane === 'taste').length;
  const todayExplore = (feed?.recommendedSongs || []).filter(t => t.lane === 'explore').length;
  const activeSleepLabel = sleepEndsAt ? `${Math.max(1, Math.ceil(sleepLeft / 60000))} 分钟后暂停` : '睡眠定时';
  const sleepSliderValue = sleepEndsAt ? Math.max(1, Math.min(60, Math.ceil(sleepLeft / 60000))) : sleepDraft;

  function refreshToday() {
    if (todayBusy) return;
    const exclude = new Set();
    for (const t of feed?.recommendedSongs || []) exclude.add(t.id);
    for (const p of feed?.playlists || []) {
      if (p.tone === 'taste' || p.tone === 'explore') for (const t of p.tracks || []) exclude.add(t.id);
    }
    loadToday({ seed: Date.now(), excludeIds: [...exclude] });
  }
  function openPack(pack) {
    setShelf({ title: pack.title, subtitle: pack.note || '小潮今日推荐', loading: false, error: '', tracks: pack.tracks || [] });
  }
  function startSleep(min) {
    setSleepEndsAt(Date.now() + min * 60000);
    setSleepLeft(min * 60000);
    setSleepOpen(false);
  }
  function setSleepMinutes(value) {
    const min = Math.max(0, Math.min(60, Math.round(Number(value) || 0)));
    setSleepDraft(min);
    if (min <= 0) { setSleepEndsAt(0); setSleepLeft(0); return; }
    setSleepEndsAt(Date.now() + min * 60000);
    setSleepLeft(min * 60000);
  }
  function changeQuality(id) {
    setQuality(id);
    notify(`播放音质：${qualityById(id).label}`);
  }
  function clearLocalData() {
    if (!window.confirm('确定清空这台手机上的听歌数据、历史、收藏和口味吗？\n不会退出账号，也不会改动云端歌单。')) return;
    setLibraryRaw(emptyLibrary()); setStatsRaw(null); setTodayData(null);
    notify('本机听歌数据已清空');
  }

  async function runSearch(text) {
    const q = String(text ?? query).trim();
    if (!q) return;
    setSearchHistory(prev => {
      const arr = Array.isArray(prev) ? prev : [];
      return [q, ...arr.filter(x => x !== q)].slice(0, 12);
    });
    setQuery(q);
    setTab('search');
    setShelf(null);
    setSearchState({ loading: true, items: [], artists: [], done: false, q, error: '' });
    try {
      const r = await api.search(q, 'all', 30, 1);
      const items = r.items || [];
      setSearchState({ loading: false, items, artists: collectArtists(items), done: true, q, error: '' });
    } catch (e) {
      setSearchState({ loading: false, items: [], artists: [], done: true, q, error: e.message || '搜索失败' });
    }
  }
  function submitSearch(e) { e.preventDefault(); runSearch(query); }

  async function openPlaylist(pl) {
    setShelf({ title: pl.name, subtitle: `${pl.trackCount || 0} 首 · ${pl.creator || ''}`, loading: true, tracks: [], error: '' });
    try {
      const r = await api.playlist(pl);
      setShelf(s => s && s.title === pl.name
        ? { ...s, loading: false, tracks: r.items || [] }
        : s);
    } catch (e) {
      setShelf(s => s && s.title === pl.name ? { ...s, loading: false, error: e.message || '歌单载入失败' } : s);
    }
  }

  async function openArtist(a) {
    if (!a) return;
    const key = a.key || `${a.source}:${a.id || a.name}`;
    setShelf(null);
    setArtistState({ ...a, key, loading: true, error: '', items: [], info: null, totals: {}, counts: {}, more: {} });
    let info = null;
    try { info = await api.artistInfo(a.source, a.id || '', a.name); } catch {}
    try {
      const r = await api.artist({ name: a.name, id: a.id || '' }, a.source, 0, 100, false);
      setArtistState(s => s && s.key === key ? {
        ...s, loading: false, error: '', info: info || s.info,
        items: r.items || [], totals: r.totals || {}, counts: r.counts || {},
        more: r.more || {}, warnings: r.warnings || [],
      } : s);
    } catch (e) {
      setArtistState(s => s && s.key === key ? {
        ...s, loading: false, error: e.message || '歌手详情加载失败', info: info || s.info,
      } : s);
    }
  }
  async function loadMoreArtist() {
    const a = artistState;
    if (!a || a.loadingMore) return;
    const src = a.source;
    setArtistState(s => s ? { ...s, loadingMore: true } : s);
    try {
      const r = await api.artist({ name: a.name, id: a.id || '' }, src, a.counts?.[src] || 0, 100, true);
      const list = r.items || [];
      setArtistState(s => {
        if (!s || s.key !== a.key) return s;
        const seen = new Set(s.items.map(t => t.id));
        const add = list.filter(t => !seen.has(t.id));
        return {
          ...s, loadingMore: false, items: [...s.items, ...add],
          counts: { ...s.counts, [src]: (s.counts?.[src] || 0) + list.filter(t => t.source === src).length },
          totals: { ...s.totals, ...r.totals },
          more: { ...s.more, [src]: !!(r.more && r.more[src]) },
        };
      });
    } catch (e) {
      setArtistState(s => s ? { ...s, loadingMore: false } : s);
      notify(e.message || '加载更多歌手作品失败');
    }
  }

  const connected = session?.sources?.netease?.connected;
  const nickname = session?.sources?.netease?.profile?.nickname || '';
  const accountAvatar = appearance.avatar
    || session?.sources?.netease?.profile?.avatarUrl
    || session?.sources?.qq?.profile?.avatarUrl
    || '';
  const current = player.currentTrack;
  const percent = player.duration > 0 ? Math.min(100, (player.progress / player.duration) * 100) : 0;
  const commentKey = current ? `${current.source || ''}:${current.nativeId || current.id || ''}` : '';
  const commentTotal = commentBadge && commentBadge.key === commentKey ? Number(commentBadge.total) || 0 : 0;
  const commentSeenCount = commentSeen && typeof commentSeen === 'object' ? Number(commentSeen[commentKey]) || 0 : 0;
  const commentIsNew = commentTotal > commentSeenCount;
  useEffect(() => {
    let alive = true;
    if (!current || !commentKey) { setCommentBadge(null); return undefined; }
    if (isFreeSource(current.source)) { setCommentBadge({ key: commentKey, total: 0 }); return undefined; }
    if (current.source === 'qq' && !session?.sources?.qq?.connected) { setCommentBadge({ key: commentKey, total: 0 }); return undefined; }
    setCommentBadge(prev => (prev && prev.key === commentKey && prev.total > 0) ? prev : { key: commentKey, total: 0, loading: true });
    api.comments(current, 'hot', 0, 1).then(r => {
      if (alive) setCommentBadge({ key: commentKey, total: Number(r.total) || 0, loading: false });
    }).catch(() => {
      if (alive) setCommentBadge({ key: commentKey, total: 0, loading: false, error: true });
    });
    return () => { alive = false; };
  }, [commentKey, current?.source, session?.sources?.qq?.connected]);

  function TrackList({ tracks, emptyText }) {
    if (!tracks.length) return <div className="m-empty">{emptyText || '这里还没有歌曲'}</div>;
    return (
      <div className="m-tracklist">
        {tracks.map((t, i) => {
          const active = current && String(current.id) === String(t.id);
          return (
            <button
              key={`${t.id}-${i}`}
              type="button"
              className={`m-track ${active ? 'is-active' : ''}`}
              onClick={() => player.playQueue(tracks, i)}
            >
              <Cover track={t} />
              <span className="m-track-meta">
                <strong>{t.title}</strong>
                <small>{t.artistText || (t.artists || []).map(a => a.name).join(' / ')}</small>
              </span>
              <span className={`m-src ${t.source === 'qq' ? 'is-qq' : ''}`}>{sourceLabel(t.source)}</span>
              {active && player.playing ? <span className="m-playing-bars" aria-label="正在播放"><i /><i /><i /></span> : null}
            </button>
          );
        })}
      </div>
    );
  }

  function PlaylistCards({ items, onPick }) {
    if (!items.length) return null;
    return (
      <div className="m-cards">
        {items.map(pl => (
          <button type="button" className="m-card" key={pl.key || `${pl.source}:${pl.id}`} onClick={() => onPick(pl)}>
            <span className="m-card-cover"><Cover track={{ cover: pl.cover }} size="card" /></span>
            <strong>{pl.name}</strong>
            <small>{pl.trackCount || 0} 首</small>
          </button>
        ))}
      </div>
    );
  }

  const home = (
    <>
      <section className="m-hero">
        <div className="m-eyebrow"><span className="m-dot" /> 你的私人潮汐电台</div>
        <h1>{greeting()}，<br />把耳朵交给海风。</h1>
        <p>网易云音乐与 QQ 音乐，落在同一片海里。</p>
        <form className="m-search-form" onSubmit={submitSearch}>
          <Search size={18} />
          <input value={query} onChange={e => setQuery(e.target.value)} placeholder="搜歌名、歌手、专辑…" enterKeyHint="search" />
          <button type="submit" aria-label="搜索"><ChevronLeft size={18} style={{ transform: 'rotate(180deg)' }} /></button>
        </form>
        <div className="m-chips">
          {['周杰伦', '林俊杰', 'Taylor Swift', '米津玄師'].map(w => (
            <button type="button" key={w} onClick={() => runSearch(w)}>{w}</button>
          ))}
        </div>
      </section>

      <section className="m-section">
        <div className="m-section-head">
          <div>
            <span className="m-kicker">FROM YOUR LIBRARY</span>
            <h2>从你的歌单开始</h2>
          </div>
          {playlists.items.length > 0 && <button type="button" className="m-link" onClick={() => setTab('library')}>全部</button>}
        </div>
            {!connected && <div className="m-empty">还没连接网易云。点这里 <button type="button" className="m-link" onClick={() => openAuth()}>扫码连接</button>，连接后这里就会出现你的歌单。</div>}
        {playlists.loading && <div className="m-empty">正在取歌单…</div>}
        {playlists.error && <div className="m-empty">{playlists.error}</div>}
        <PlaylistCards items={playlists.items.slice(0, 6)} onPick={openPlaylist} />
      </section>

      <section className="m-banner">
        <Sparkles size={20} />
        <div>
          <strong>小潮在听 · 你的口味</strong>
          <p>多听几首、点点喜欢，今日想听和推荐歌曲会越来越懂你。</p>
        </div>
      </section>
    </>
  );

  const todayPanel = (
    <>
      <section className="m-today-hero">
        <div className="m-eyebrow"><span className="m-dot" /> TODAY'S TIDE · {feed?.date || today}</div>
        <h1>今日想听</h1>
        <p className="m-today-lead">
          {feed?.coldStart
            ? '小潮还在认识你，先从曲库与每日推荐里织一张今日歌单；多听几首后，它会越来越懂你。'
            : `今天小潮把 ${todayTaste} 首同频新歌和 ${todayExplore} 首新海域织在一起：接住你最近的口味，也留位置给没听过的作者、曲风和小语种。`}
        </p>
        {!connected && (
          <button type="button" className="m-connect-cta" onClick={() => openAuth()}>
            <Heart size={15} />
            <span><strong>连接网易云 / QQ 音乐</strong><small>扫码后，今日日推与你的歌单都会出现</small></span>
          </button>
        )}
        {feed && (
          <div className="m-today-tags">
            <span>同频新歌 · {todayTaste}</span>
            <span className="is-explore">新海域 · {todayExplore}</span>
            <span className="is-daily">今日日推 · {dailyItems.length}</span>
          </div>
        )}
        <div className="m-today-actions">
          <button type="button" className="m-today-refresh" onClick={refreshToday} disabled={todayBusy}>
            <RefreshCw size={14} /> {todayBusy ? '正在重织…' : '换一批'}
          </button>
        </div>
      </section>

      {todayError && (
        <div className="m-empty">
          {todayError}{' '}
          <button type="button" className="m-link" onClick={() => loadToday()}>重试</button>
        </div>
      )}
      {todayBusy && !feed && <div className="m-empty">小潮正在翻你的口味，也在找新海域…</div>}

      {feed && (
        <>
          <section className="m-section">
            <div className="m-section-head">
              <div><span className="m-kicker">DAILY RECOMMEND</span><h2>今日日推</h2></div>
              {dailyItems.length > 0 && (
                <button type="button" className="m-link" onClick={() => player.playQueue(dailyItems, 0)}>播放全部</button>
              )}
            </div>
            {dailyItems.length > 0 ? (
              <>
                <TrackList tracks={dailyExpanded ? dailyItems : dailyItems.slice(0, 6)} />
                {dailyItems.length > 6 && (
                  <button type="button" className="m-link m-more-link" onClick={() => setDailyExpanded(v => !v)}>
                    {dailyExpanded ? <><ChevronUp size={14} /> 收起</> : <><ChevronDown size={14} /> 展开全部 {dailyItems.length} 首</>}
                  </button>
                )}
                <p className="m-today-note">
                  账号每日推荐：网易云 {feed.daily?.netease?.items?.length || 0} 首
                  {feed.daily?.qq?.items?.length ? ` · QQ 音乐 ${feed.daily.qq.items.length} 首` : ''}
                </p>
              </>
            ) : (
              <div className="m-empty">还没有今日日推：<button type="button" className="m-link" onClick={() => openAuth()}>连接网易云 / QQ 音乐</button> 后，这里会出现按你账号生成的每日推荐。</div>
            )}
          </section>

          <section className="m-section">
            <div className="m-section-head">
              <div><span className="m-kicker">XIAOCHAO'S DAILY PICKS</span><h2>小潮推荐歌曲</h2></div>
              <span className="m-section-sub">同频 {todayTaste} · 新海域 {todayExplore}</span>
            </div>
            <div className="m-picks">
              {feed.recommendedSongs.map((t, i) => (
                <button
                  key={`pick-${t.id}-${i}`}
                  type="button"
                  className={`m-pick ${t.lane === 'explore' ? 'is-explore' : ''} ${current && String(current.id) === String(t.id) ? 'is-active' : ''}`}
                  onClick={() => player.playQueue(feed.recommendedSongs, i)}
                >
                  <Cover track={t} />
                  <span className="m-pick-main">
                    <span className="m-pick-line">
                      <strong>{t.title}</strong>
                      <span className={`m-lane ${t.lane === 'explore' ? 'is-explore' : ''}`}>{t.lane === 'explore' ? '新海域' : '同频'}</span>
                    </span>
                    <small>{t.artistText}</small>
                    <span className="m-pick-reason">{t.reason}</span>
                  </span>
                </button>
              ))}
            </div>
            <p className="m-today-note">
              今日探索方向：{feed.exploration?.genres?.length ? feed.exploration.genres.join(' / ') : '新作者'}
              {feed.exploration?.languages?.length ? ` × ${feed.exploration.languages.join(' / ')}` : ''}
              {' · '}作者 22% · 语言 18% · 曲风 22% · 新鲜度 18%
            </p>
          </section>

          <section className="m-section">
            <div className="m-section-head">
              <div><span className="m-kicker">TODAY'S PLAYLISTS</span><h2>今日推荐歌单</h2></div>
              <span className="m-section-sub">点开看全部</span>
            </div>
            <div className="m-pack-row">
              {feed.playlists.map(p => (
                <button key={p.id} type="button" className={`m-pack tone-${p.tone}`} onClick={() => openPack(p)}>
                  <span className="m-pack-cover"><Cover track={{ cover: p.tracks?.[0]?.cover }} size="card" /></span>
                  <strong>{p.title}</strong>
                  <span className="m-pack-sub">{p.eyebrow}</span>
                  <small>{p.tracks.length} 首 · 查看</small>
                </button>
              ))}
            </div>
          </section>
        </>
      )}
    </>
  );

  const statsPanel = hasStats ? (
    <>
      <section className="m-today-hero m-stats-hero">
        <div className="m-eyebrow"><span className="m-dot" /> LISTENING REPORT · 听歌报告</div>
        <h1>你的听歌数据</h1>
        <p className="m-today-lead">每首歌留下的潮汐，都被这台手机悄悄记下来。数据只存在这里，不上传。</p>
      </section>
      <div className="m-stat-grid">
        <div className="m-stat-card is-main">
          <small>累计听歌</small><strong>{formatListeningTime(stats.totalSeconds, true)}</strong>
          <span>{Object.values(stats.days).filter(d => d.seconds > 0).length} 天有记录</span>
        </div>
        <div className="m-stat-card">
          <small>今天</small><strong>{formatListeningTime(week[week.length - 1]?.seconds || 0, true)}</strong>
          <span>今日潮汐</span>
        </div>
        <div className="m-stat-card">
          <small>连续听歌</small><strong>{streak} <i>天</i></strong><span>别让海冷下来</span>
        </div>
        <div className="m-stat-card">
          <small>播放次数</small><strong>{stats.totalPlays} <i>次</i></strong><span>{topStatsTracks.length} 首常听</span>
        </div>
      </div>

      <section className="m-section">
        <div className="m-section-head"><div><span className="m-kicker">LAST 7 DAYS</span><h2>最近 7 天</h2></div><span className="m-section-sub">分钟</span></div>
        <div className="m-week-bars">
          {week.map(d => (
            <div key={d.key} className="m-week-col" title={`${d.key} · ${formatListeningTime(d.seconds)}`}>
              <span>{d.seconds > 0 ? Math.max(1, Math.round(d.seconds / 60)) : ''}</span>
              <i style={{ height: `${d.seconds > 0 ? Math.max(8, (d.seconds / weekMax) * 100) : 0}%` }} />
              <small>{d.label}</small>
            </div>
          ))}
        </div>
        <div className="m-clock">
          <div className="m-clock-head"><strong>听歌时钟</strong><span>{topHour != null ? `${String(topHour).padStart(2, '0')}:00 前后最活跃` : ''}</span></div>
          <div className="m-clock-bars">
            {stats.hours.map((v, i) => <i key={i} style={{ height: `${v > 0 ? Math.max(8, (v / hourMax) * 100) : 0}%` }} title={`${i}:00 · ${formatListeningTime(v)}`} />)}
          </div>
          <div className="m-clock-axis"><span>0</span><span>6</span><span>12</span><span>18</span><span>23</span></div>
        </div>
      </section>

      {topStatsArtists.length > 0 && (
        <section className="m-section">
          <div className="m-section-head"><div><span className="m-kicker">TOP ARTISTS</span><h2>常听歌手</h2></div></div>
          <div className="m-artist-list">
            {topStatsArtists.map((a, i) => (
              <div key={a.name} className="m-artist-row">
                <span>{String(i + 1).padStart(2, '0')}</span>
                <div><strong>{a.name}</strong><i><b style={{ width: `${Math.max(4, (a.seconds / (topStatsArtists[0]?.seconds || 1)) * 100)}%` }} /></i></div>
                <em>{formatListeningTime(a.seconds, true)}</em>
              </div>
            ))}
          </div>
        </section>
      )}

      {topStatsTracks.length > 0 && (
        <section className="m-section">
          <div className="m-section-head"><div><span className="m-kicker">TOP TRACKS</span><h2>最常听的歌曲</h2></div><span className="m-section-sub">点击重播</span></div>
          <TrackList tracks={topStatsTracks.map(x => x.track)} />
        </section>
      )}
      <p className="m-today-note m-stats-note">听歌数据只保存在这台手机，不上传；桌面端的数据在电脑的「听歌数据」页。</p>
    </>
  ) : (
    <section className="m-stats-empty">
      <Headphones size={32} />
      <span className="m-kicker">LISTENING REPORT</span>
      <h2>还没有听歌记录</h2>
      <p>去首页放几首歌，这里就会开始记录你的听歌时长、连续天数和常听歌手。</p>
      <button type="button" className="m-today-refresh" onClick={() => setTab('home')}><Play size={14} /> 去首页听歌</button>
    </section>
  );

  const homePage = (
    <>
      {home}
      {todayPanel}
    </>
  );

  return (
    <div className="m-app">
      {appearance.flowLight && <div className="flow-aura" aria-hidden="true" />}
      <header className="m-top">
        <div className="m-brand">
          <img src="/tide-icon-256.png" alt="" />
          <div><strong>听潮</strong><span>TIDEMUSIC</span></div>
        </div>
        <button type="button" className={`m-account ${connected ? 'is-on' : ''}`} onClick={() => openAuth()} aria-label="账号与登录">
          {accountAvatar ? <img className="m-account-avatar" src={accountAvatar} alt="" referrerPolicy="no-referrer" /> : <Wifi size={12} />} {connected ? nickname || '网易云已连接' : '未登录'}
        </button>
      </header>

      <main className="m-main">
        {artistState ? (
          <MobileArtist
            state={artistState}
            onBack={() => setArtistState(null)}
            onRetry={() => openArtist(artistState)}
            onLoadMore={loadMoreArtist}
            onPlayQueue={(tracks, i) => player.playQueue(tracks, i)}
            current={current}
            isPlaying={player.playing}
          />
        ) : shelf ? (
          <section className="m-shelf">
            <button type="button" className="m-back" onClick={() => setShelf(null)}><ChevronLeft size={16} /> 返回</button>
            <span className="m-kicker">PLAYLIST</span>
            <h2>{shelf.title}</h2>
            <p className="m-sub">{shelf.subtitle}</p>
            {shelf.loading && <div className="m-empty">正在取歌单…</div>}
            {shelf.error && <div className="m-empty">{shelf.error}</div>}
            {!shelf.loading && !shelf.error && <TrackList tracks={shelf.tracks} />}
          </section>
        ) : tab === 'home' ? homePage : tab === 'explore' ? (
          <ExploreView
            current={current}
            library={library}
            onPlayQueue={(tracks, i) => player.playQueue(tracks, i)}
            notify={notify}
            onOpenQueue={() => setQueueOpen(true)}
            queueCount={player.queue?.length || 0}
            mobile
          />
        ) : tab === 'lab' ? (
          <AudioLabView
            mobile
            initialTab={labTab}
            eq={eq}
            onEqChange={(next) => setEq(normalizeEq(next))}
            outputDeviceId={outputDeviceId}
            onOutputDeviceChange={setOutputDeviceId}
            appearance={appearance}
            onAppearanceChange={handleAppearanceChange}
            notify={notify}
            currentTrack={current}
            quality={quality}
            onPlayTracks={(tracks, i) => player.playQueue(tracks, i)}
          />
        ) : tab === 'stats' ? statsPanel : tab === 'settings' ? (
          <MobileSettings
            session={session}
            quality={quality}
            onQualityChange={changeQuality}
            onOpenAccount={() => openAuth()}
            onClearLocalData={clearLocalData}
            appearance={appearance}
            onAppearanceChange={handleAppearanceChange}
            onPreviewSplash={previewSplash}
            onOpenLab={() => { setLabTab('eq'); setTab('lab'); }}
          />
        ) : tab === 'search' ? (
          <section>
            <button type="button" className="m-back" onClick={() => setTab('home')}><ChevronLeft size={16} /> 回到首页</button>
            <span className="m-kicker">SEARCH</span>
            <h2>搜索</h2>
            <form className="m-search-form m-search-form-inline" onSubmit={submitSearch}>
              <Search size={18} />
              <input value={query} onChange={e => setQuery(e.target.value)} placeholder="歌名、歌手、专辑…" enterKeyHint="search" />
              <button type="submit" aria-label="搜索"><ChevronLeft size={18} style={{ transform: 'rotate(180deg)' }} /></button>
            </form>
            {Array.isArray(searchHistory) && searchHistory.length > 0 && (
              <div className="m-chips m-search-history">
                <span className="m-search-history-label">最近搜过</span>
                {searchHistory.slice(0, 7).map(w => (
                  <button type="button" key={w} onClick={() => runSearch(w)}>{w}</button>
                ))}
                <button type="button" className="m-search-history-clear" onClick={() => setSearchHistory([])}>清空</button>
              </div>
            )}
            {searchState.loading && <div className="m-empty">正在穿过多源曲库…</div>}
            {searchState.done && searchState.error && <div className="m-empty">{searchState.error}</div>}
            {searchState.done && !searchState.loading && !searchState.error && (
              <p className="m-result-note">为你找到 {searchState.items.length} 首 · 来自网易云、QQ 与免费源</p>
            )}
            {searchState.done && !searchState.loading && !searchState.error && (searchState.artists || []).length > 0 && (
              <div className="m-artist-results">
                <div className="m-section-head">
                  <div><span className="m-kicker">ARTISTS</span><h2>歌手</h2></div>
                  <span className="m-section-sub">点头像看详情</span>
                </div>
                <div className="m-artist-cards">
                  {(searchState.artists || []).map(a => (
                    <button type="button" className="m-artist-card" key={a.key} onClick={() => openArtist(a)}>
                      <span className="m-artist-card-img">
                        {a.cover ? <img src={a.cover} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <Music2 size={20} />}
                      </span>
                      <strong>{a.name}</strong>
                      <small>{sourceLabel(a.source)} · {a.count} 首</small>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {searchState.done && <TrackList tracks={searchState.items} emptyText="这次没有搜到歌，换个关键词试试。" />}
          </section>
        ) : tab === 'library' ? (
          <section>
            <button type="button" className="m-back" onClick={() => setTab('home')}><ChevronLeft size={16} /> 回到首页</button>
            <span className="m-kicker">YOUR COLLECTIONS</span>
            <h2>我的歌单</h2>
            <section className="m-fav-block">
              <div className="m-section-head">
                <div><span className="m-kicker">YOUR FAVORITES</span><h2>我喜欢的歌曲</h2></div>
                {library.favorites.length > 0 && (
                  <button type="button" className="m-link" onClick={() => player.playQueue(library.favorites, 0)}>播放全部</button>
                )}
              </div>
              <p className="m-sub">在歌词页或底部播放条点「喜欢」，会收进这里；共 {library.favorites.length} 首。</p>
              <TrackList tracks={library.favorites} emptyText="还没有喜欢的歌，去歌词页点一下喜欢。" />
            </section>
            {playlists.loading && <div className="m-empty">正在取歌单…</div>}
            {playlists.error && <div className="m-empty">{playlists.error}</div>}
            {!connected && <div className="m-empty">还没连接网易云。<button type="button" className="m-link" onClick={() => openAuth()}>扫码连接</button> 后，这里会出现你的歌单。</div>}
            {playlists.items.length > 0 && <PlaylistCards items={playlists.items} onPick={openPlaylist} />}
          </section>
        ) : home}
      </main>

      <nav className="m-nav" aria-label="手机版导航">
        <button type="button" className={tab === 'home' && !shelf ? 'is-active' : ''} onClick={() => { setTab('home'); setShelf(null); }}>
          <Home size={18} /><span>首页</span>
        </button>
        <button type="button" className={tab === 'search' ? 'is-active' : ''} onClick={() => { setTab('search'); setShelf(null); }}>
          <Search size={18} /><span>搜索</span>
        </button>
        <button type="button" className={tab === 'explore' ? 'is-active' : ''} onClick={() => { setTab('explore'); setShelf(null); }}>
          <Compass size={18} /><span>探索</span>
        </button>
        <button type="button" className={tab === 'library' || shelf ? 'is-active' : ''} onClick={() => { setTab('library'); setShelf(null); }}>
          <ListMusic size={18} /><span>歌单</span>
        </button>
        <button type="button" className={tab === 'stats' && !shelf ? 'is-active' : ''} onClick={() => { setTab('stats'); setShelf(null); }}>
          <BarChart3 size={18} /><span>数据</span>
        </button>
        <button type="button" className={tab === 'settings' || tab === 'lab' ? 'is-active' : ''} onClick={() => { setTab('settings'); setShelf(null); }}>
          <SettingsIcon size={18} /><span>设置</span>
        </button>
      </nav>

      {current && !lyricsOpen && (
        <section className="m-player" aria-label="正在播放">
          <input
            type="range"
            className="m-player-seek"
            min="0"
            max={Math.max(1, Math.round(player.duration || 0))}
            step="1"
            value={Math.min(Math.round(player.progress || 0), Math.max(1, Math.round(player.duration || 0)))}
            onChange={e => player.seek(Number(e.target.value))}
            style={{ '--seek': `${percent}%` }}
            aria-label="播放进度"
          />
          <button type="button" className="m-player-meta" onClick={() => setLyricsOpen(true)} aria-label="打开歌词">
            <span className={`m-player-art ${player.playing ? 'is-playing' : ''}`}><Cover track={current} /></span>
            <span className="m-player-info">
              <span className="m-player-title-row">
                <strong>{current.title}</strong>
                {player.playing && <span className="m-player-eq" aria-hidden="true"><i /><i /><i /></span>}
                {player.nowInfo?.trial
                  ? <em className="m-quality-badge is-trial">试听</em>
                  : (player.nowInfo?.quality && <em className="m-quality-badge">{actualQualityLabel(player.nowInfo.quality)}</em>)}
              </span>
              <small>{current.artistText || ''}{current.album ? ` · ${current.album}` : ''}</small>
              <span className="m-player-time">{formatTime(player.progress)} / {formatTime(player.duration)}</span>
            </span>
          </button>
          <button
            type="button"
            className={`m-player-like ${favoriteIds.has(current.id) ? 'is-fav' : ''}`}
            onClick={() => toggleFavorite(current)}
            aria-label={favoriteIds.has(current.id) ? '取消喜欢' : '喜欢'}
            aria-pressed={favoriteIds.has(current.id)}
          >
            <Heart size={18} fill={favoriteIds.has(current.id) ? 'currentColor' : 'none'} />
          </button>
          <button type="button" className="m-icon-btn m-queue-btn" onClick={() => setQueueOpen(true)} aria-label="播放队列"><ListMusic size={18} /></button>
          <button type="button" className="m-icon-btn" onClick={() => player.prev()} aria-label="上一首"><SkipBack size={19} /></button>
          <button type="button" className="m-play-btn" onClick={() => player.togglePlay()} aria-label={player.playing ? '暂停' : '播放'}>
            {player.playing ? <Pause size={21} fill="currentColor" /> : <Play size={21} fill="currentColor" />}
          </button>
          <button type="button" className="m-icon-btn" onClick={() => player.next()} aria-label="下一首"><SkipForward size={19} /></button>
        </section>
      )}

      {lyricsOpen && current && (
        <section className="m-lyrics" aria-label="歌词">
          <header className="m-lyrics-top">
            <button type="button" className="m-icon-btn" onClick={() => { setLyricsOpen(false); setSleepOpen(false); setCommentsOpen(false); }} aria-label="收起歌词"><X size={20} /></button>
            <span>正在播放</span>
            <span className="m-time">{formatTime(player.progress)} / {formatTime(player.duration)}</span>
          </header>
          <div className="m-lyrics-head">
            <Cover track={current} size="hero" />
            <div>
              <strong>{current.title}</strong>
              <p>{current.artistText || ''}</p>
            </div>
          </div>
          <AudioVisualizer audio={player.audio} isPlaying={player.playing} active={lyricsOpen} />
          <div className="m-lyric-tools">
            <button type="button" className="m-tool-btn" onClick={() => player.cyclePlayMode()}>
              {player.shuffle ? <Shuffle size={14} /> : player.repeat === 'one' ? <Repeat1 size={14} /> : <Repeat size={14} />} {modeLabel}
            </button>
            <button type="button" className={`m-tool-btn ${sleepEndsAt ? 'is-active' : ''}`} onClick={() => setSleepOpen(v => !v)} aria-expanded={sleepOpen}>
              <Moon size={14} /> {activeSleepLabel}
            </button>
            {!isFreeSource(current.source) && (
              <button
                type="button"
                className="m-tool-btn m-comment-tool"
                onClick={() => setCommentsOpen(true)}
                aria-label={commentTotal > 0 ? `评论 ${commentTotal} 条${commentIsNew ? '，有新评论' : ''}` : '评论'}
              >
                <MessageCircle size={14} /> 评论
                {commentTotal > 0 && (
                  <span className={`m-comment-badge ${commentIsNew ? 'is-new' : 'is-read'}`}>{commentTotal > 999 ? '999+' : commentTotal}</span>
                )}
              </button>
            )}
            <button type="button" className={`m-tool-btn ${favoriteIds.has(current.id) ? 'is-fav' : ''}`} onClick={() => toggleFavorite(current)} aria-pressed={favoriteIds.has(current.id)}>
              <Heart size={14} fill={favoriteIds.has(current.id) ? 'currentColor' : 'none'} /> {favoriteIds.has(current.id) ? '已喜欢' : '喜欢'}
            </button>
          </div>
          {sleepOpen && (
            <div className="m-sleep-sheet">
              <div className="m-sleep-title"><span>睡眠定时</span><button type="button" onClick={() => setSleepOpen(false)}>收起</button></div>
              <div className="m-sleep-slider-row">
                <input
                  type="range"
                  className="m-sleep-range"
                  min="0"
                  max="60"
                  step="1"
                  value={sleepSliderValue}
                  onChange={e => setSleepMinutes(e.target.value)}
                  style={{ '--sleep-val': `${(sleepSliderValue / 60) * 100}%` }}
                  aria-label="睡眠定时分钟数"
                />
                <strong>{sleepSliderValue}<small> 分钟</small></strong>
              </div>
              <div className="m-sleep-scale"><span>0 · 关闭</span><span>30</span><span>60 分钟</span></div>
              <p>{sleepSliderValue > 0 ? `将在 ${sleepSliderValue} 分钟后自动暂停，不会退出听潮。` : '拖动滑块设置 1–60 分钟；0 为关闭。'}</p>
            </div>
          )}
          <div className="m-lyrics-scroll">
            {lyrics.loading && !parsedLyrics.lines.length && <div className="m-empty">正在取歌词…</div>}
            {!lyrics.loading && !parsedLyrics.lines.length && <div className="m-empty">这首歌暂时没有歌词。</div>}
            {parsedLyrics.lines.map((line, i) => (
              <button
                key={`l-${i}`}
                type="button"
                ref={i === activeLyric ? activeLineRef : undefined}
                className={`m-lyric-line ${i === activeLyric ? 'is-active' : ''}`}
                onClick={() => player.seek(line.time)}
              >
                {line.translation ? <small>{line.translation}</small> : null}
                <span>{line.text}</span>
              </button>
            ))}
          </div>
          <div className="m-lyrics-controls">
            <button type="button" className="m-icon-btn" onClick={() => player.prev()} aria-label="上一首"><SkipBack size={20} /></button>
            <button type="button" className="m-play-btn" onClick={() => player.togglePlay()} aria-label={player.playing ? '暂停' : '播放'}>
              {player.playing ? <Pause size={22} fill="currentColor" /> : <Play size={22} fill="currentColor" />}
            </button>
            <button type="button" className="m-icon-btn" onClick={() => player.next()} aria-label="下一首"><SkipForward size={20} /></button>
          </div>
        </section>
      )}

      {commentsOpen && current && (
        <MobileComments
          track={current}
          session={session}
          onClose={() => setCommentsOpen(false)}
          onOpenAuth={(source) => { setCommentsOpen(false); openAuth(source || 'netease'); }}
          onTotal={(total) => {
            const t = Number(total) || 0;
            setCommentBadge(prev => (prev && prev.key === commentKey ? { ...prev, total: t } : { key: commentKey, total: t }));
            setCommentSeen(prev => {
              const map = prev && typeof prev === 'object' ? prev : {};
              if ((Number(map[commentKey]) || 0) === t) return map;
              return { ...map, [commentKey]: t };
            });
          }}
        />
      )}

      <QueueDrawer
        open={queueOpen}
        queue={player.queue}
        index={player.index}
        onClose={() => setQueueOpen(false)}
    onPlayAt={(i) => { player.playAt(i); setQueueOpen(false); }}
    onRemove={player.removeFromQueue}
    quality={quality}
    />

      {authOpen && (
        <MobileAuth
          session={session}
          onClose={() => setAuthOpen(false)}
          onAuthorized={handleAuthorized}
          onLoggedOut={handleLoggedOut}
          initialSource={authInitial}
        />
      )}

      <div className="ui-gradient-layer" aria-hidden="true" />
      {toastMsg && <div className="m-toast">{toastMsg}</div>}
      {showSplash && <SplashScreen key={splashKey} appearance={appearance} onDone={() => setShowSplash(false)} />}
    </div>
  );
}
