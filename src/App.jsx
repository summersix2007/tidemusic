import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Sidebar from './components/Sidebar';
import Topbar from './components/Topbar';
import HomeView from './components/HomeView';
import HeartView from './components/HeartView';
import ExploreView from './components/ExploreView';
import QueueDrawer from './components/QueueDrawer';
import TodayView from './components/TodayView';
import StatsView from './components/StatsView';
import LibraryView from './components/LibraryView';
import SearchView from './components/SearchView';
import PlaylistView from './components/PlaylistView';
import SettingsView from './components/SettingsView';
import AudioLabView from './components/AudioLabView';
import PlayerBar from './components/PlayerBar';
import LoginModal from './components/LoginModal';
import LyricsPanel from './components/LyricsPanel';
import CommentsModal from './components/CommentsModal';
import DesktopLyrics from './components/DesktopLyrics';
import ArtistView from './components/ArtistView';
import { api } from './lib/api';
import {
  LIBRARY_KEY, HEART_KEY, emptyLibrary, normalizeLibrary, usePersistentState, loadLocal,
} from './lib/storage';
import SplashScreen from './mobile/SplashScreen';
import { DEFAULT_APPEARANCE, lyricFontInfo, normalizeAppearance } from './mobile/appearance';
import { usePlayer } from './hooks/usePlayer';
import { DEFAULT_EQ, normalizeEq } from './lib/audioFx';
import { qualityById, isFreeSource } from './lib/format';
import { loadLyrics } from './lib/lyricStore';
import { parseLyrics, activeLyricIndex } from './lib/lyrics';
import { normalizeStats, recordListen, recordPlay } from './lib/stats';
import { CheckCircle2, Info, TriangleAlert, X } from 'lucide-react';

const emptyPlaylists = {
  netease: { loading: false, items: null, error: null },
  qq: { loading: false, items: null, error: null },
};

export default function App() {
  const [state, setState] = useState(null);
  const [libraryRaw, setLibraryRaw] = usePersistentState(LIBRARY_KEY, emptyLibrary());
  const library = useMemo(() => normalizeLibrary(libraryRaw), [libraryRaw]);
  const [heartData, setHeartData] = usePersistentState(HEART_KEY, null);
  const [todayData, setTodayData] = usePersistentState('tide.today.v1', null);
  const [statsRaw, setStatsRaw] = usePersistentState('tide.stats.v1', null);
  const stats = useMemo(() => normalizeStats(statsRaw), [statsRaw]);
  const [aiConfig, setAiConfig] = useState(null);
  const [quality, setQuality] = usePersistentState('tide.quality.v1', 'lossless');
  const [eqRaw, setEq] = usePersistentState('tide.eq.v1', DEFAULT_EQ);
  const eq = useMemo(() => normalizeEq(eqRaw), [eqRaw]);
  const [outputDeviceId, setOutputDeviceId] = usePersistentState('tide.output.v1', '');
  const [lyricsStyle, setLyricsStyle] = usePersistentState('tide.lyricsStyle.v1', { primary: '#70E4FF', next: '#B5DFEE' });

  const [view, setView] = useState('home');
  const [labTab, setLabTab] = useState('eq');
  const [loginSource, setLoginSource] = useState(null);
  const [lyricsOpen, setLyricsOpen] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const [lyricsLocked, setLyricsLocked] = usePersistentState('tide.pipLock.v1', false);
  const [pipWindow, setPipWindow] = useState(null);
  const pipWindowRef = useRef(null);
  const [nativeLyricsVisible, setNativeLyricsVisible] = useState(false);
  const [nativeLyricsLocked, setNativeLyricsLocked] = useState(false);
  const [nativeLyricDoc, setNativeLyricDoc] = useState({ lrc: '', translated: '', loading: false });
  const [artistState, setArtistState] = useState(null);
  const [commentsTrack, setCommentsTrack] = useState(null);
  const [artistReturnView, setArtistReturnView] = useState('home');
  const [toast, setToast] = useState(null);
  const [appearanceRaw, setAppearance] = usePersistentState('tide.appearance.v2', DEFAULT_APPEARANCE);
  const appearance = useMemo(() => normalizeAppearance(appearanceRaw), [appearanceRaw]);
  const [showSplash, setShowSplash] = useState(() => {
    try {
      const a = normalizeAppearance(loadLocal('tide.appearance.v2', DEFAULT_APPEARANCE));
      return a.splashEnabled && sessionStorage.getItem('tide.splashSeen.v2') !== '1';
    } catch { return false; }
  });
  const [splashKey, setSplashKey] = useState(0);
  useEffect(() => {
    try {
      const root = document.documentElement;
      root.dataset.theme = appearance.theme;
      const g = Math.max(0, Math.min(100, Number(appearance.gradient) || 0));
      const t = Math.max(0, Math.min(100, Number(appearance.transparency) || 0));
      root.style.setProperty('--ui-gradient', (g / 100 * 0.55).toFixed(3));
      root.style.setProperty('--ui-glass', (t / 100).toFixed(3));
      root.style.setProperty('--lyric-font', lyricFontInfo(appearance.lyricFont).stack);
      root.dataset.flow = appearance.flowLight ? '1' : '0';
      const wv = typeof window !== 'undefined' && window.chrome && window.chrome.webview;
      if (wv) {
        try { wv.postMessage({ type: 'window.opacity', value: 1 - (t / 100) * 0.8 }); } catch {}
      }
    } catch {}
  }, [appearance.theme, appearance.gradient, appearance.transparency, appearance.lyricFont, appearance.flowLight]);
  useEffect(() => {
    if (showSplash) { try { sessionStorage.setItem('tide.splashSeen.v2', '1'); } catch {} }
  }, [showSplash]);
  const toastTimer = useRef(null);
  const [query, setQuery] = useState('');
  const [searchState, setSearchState] = useState({ q: '', items: [], warnings: [], loading: false, searched: false });
  const [searchHistory, setSearchHistory] = usePersistentState('tide.search.history.v1', []);
  const [playlists, setPlaylists] = useState(emptyPlaylists);
  const [selectedPlaylist, setSelectedPlaylist] = useState(null);
  const [importingKey, setImportingKey] = useState(null);
  const contentRef = useRef(null);

  const favoriteIds = useMemo(() => new Set(library.favorites.map(t => t.id)), [library.favorites]);

  const notify = useCallback((message, tone = 'info') => {
    if (!message) return;
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({ id: Date.now(), message, tone });
    toastTimer.current = setTimeout(() => setToast(null), 4200);
  }, []);
  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);

  // Tell the local backend that the app window is still open.
  useEffect(() => {
    let alive = true;
    const ping = () => fetch('/api/ping').then(r => r.ok).catch(() => {});
    ping();
    const timer = setInterval(ping, 30000);
    return () => { alive = false; clearInterval(timer); };
  }, []);

  useEffect(() => {
    let alive = true;
    api.aiConfig().then(c => { if (alive) setAiConfig(c); }).catch(() => {});
    return () => { alive = false; };
  }, []);

  const refreshState = useCallback(async (verify = false) => {
    try {
      const s = await api.state(verify);
      setState(s);
      return s;
    } catch (e) {
      notify(e.message || '无法连接本机服务', 'error');
      return null;
    }
  }, [notify]);

  const loadPlaylists = useCallback(async (source) => {
    setPlaylists(prev => ({ ...prev, [source]: { ...(prev[source] || {}), loading: true, error: null } }));
    try {
      const r = await api.playlists(source);
      setPlaylists(prev => ({ ...prev, [source]: { loading: false, items: r.items || [], error: null } }));
    } catch (e) {
      setPlaylists(prev => ({ ...prev, [source]: { ...(prev[source] || {}), loading: false, error: e.message || '歌单加载失败' } }));
      if (e.status === 401) {
        setState(prev => prev ? {
          ...prev,
          sources: { ...prev.sources, [source]: { ...prev.sources[source], connected: false } },
        } : prev);
      }
    }
  }, []);

  useEffect(() => {
    let alive = true;
    let verifyTimer = null;
    (async () => {
      // First use the cached auth state from disk (no network / no music SDK
      // load) so the shell can paint immediately. Verify the account later.
      const s = await refreshState(false);
      if (!s || !alive) return;
      if (s.sources?.netease?.connected) loadPlaylists('netease');
      if (s.sources?.qq?.connected) loadPlaylists('qq');
      verifyTimer = window.setTimeout(() => {
        if (alive) refreshState(true);
      }, 1200);
    })();
    return () => {
      alive = false;
      if (verifyTimer) window.clearTimeout(verifyTimer);
    };
  }, [refreshState, loadPlaylists]);

  // Scroll content back to the top whenever a page changes.
  useEffect(() => {
    if (contentRef.current) contentRef.current.scrollTop = 0;
  }, [view, searchState.q]);

  const handlePlayed = useCallback((track) => {
    if (!track || !track.id) return;
    setLibraryRaw(prev => {
      const lib = normalizeLibrary(prev);
      const history = [{ track, at: Date.now() }, ...lib.history].slice(0, 300);
      return { ...lib, history };
    });
    setStatsRaw(prev => recordPlay(normalizeStats(prev), track));
  }, [setLibraryRaw, setStatsRaw]);

  const player = usePlayer({
    onPlayed: handlePlayed,
    onError: useCallback((m) => notify(m, 'error'), [notify]),
    quality, eq, outputDeviceId,
  });
  const playerRef = useRef(null);
  playerRef.current = player;
  const favoriteToggleRef = useRef(null);

  // 听歌时长：实际播放（非 loading）时每 5 秒累加一次本地统计。
  useEffect(() => {
    const track = player.currentTrack;
    if (!track || !player.playing || player.loading) return undefined;
    let last = Date.now();
    const timer = window.setInterval(() => {
      const now = Date.now();
      const dt = Math.min(15, (now - last) / 1000);
      last = now;
      if (dt > 0.2) setStatsRaw(prev => recordListen(normalizeStats(prev), track, dt));
    }, 5000);
    return () => window.clearInterval(timer);
  }, [player.currentTrack?.id, player.playing, player.loading, setStatsRaw]);

  // 键盘快捷键：Space 播放/暂停 · ←/→ 5s · ↑/↓ 音量 · L 歌词
  useEffect(() => {
    const onKey = (e) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target;
      const tag = el && el.tagName ? String(el.tagName).toLowerCase() : '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || (el && el.isContentEditable)) return;
      if (loginSource) return;
      if (view === 'explore' && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.code)) return;
      const p = playerRef.current;
      if (!p) return;
      switch (e.code) {
        case 'Space':
          if (e.repeat) return;
          e.preventDefault(); p.togglePlay(); break;
        case 'ArrowRight':
          if (!p.currentTrack) return;
          e.preventDefault(); {
            const dur = Number.isFinite(p.duration) && p.duration > 0 ? p.duration : ((p.currentTrack.durationMs || 0) / 1000);
            p.seek(Math.min(dur || Infinity, (p.progress || 0) + 5));
          }
          break;
        case 'ArrowLeft':
          if (!p.currentTrack) return;
          e.preventDefault(); p.seek(Math.max(0, (p.progress || 0) - 5)); break;
        case 'ArrowUp':
        case 'ArrowDown':
          e.preventDefault();
          p.setVolume(Math.round(Math.max(0, Math.min(1, (p.volume || 0) + (e.code === 'ArrowUp' ? 0.05 : -0.05))) * 100) / 100);
          break;
        case 'KeyL':
          if (!p.currentTrack) return;
          e.preventDefault(); setLyricsOpen(v => !v); break;
        default:
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [loginSource, view]);

  useEffect(() => {
    const onOpenLocal = () => { setQueueOpen(false); setLabTab('local'); setView('lab'); };
    window.addEventListener('tide:open-local', onOpenLocal);
    return () => window.removeEventListener('tide:open-local', onOpenLocal);
  }, []);

  // ---- Native WPF host bridge (WebView2) ----
  useEffect(() => {
    const track = player.currentTrack;
    if (!track) {
      setNativeLyricDoc({ lrc: '', translated: '', loading: false });
      return undefined;
    }
    let cancelled = false;
    setNativeLyricDoc(prev => ({ ...prev, loading: true }));
    loadLyrics(track).then(rec => {
      if (!cancelled) setNativeLyricDoc({ lrc: rec.lrc || '', translated: rec.translated || '', loading: false });
    }).catch(() => {
      if (!cancelled) setNativeLyricDoc({ lrc: '', translated: '', loading: false });
    });
    return () => { cancelled = true; };
  }, [player.currentTrack]);

  const nativeParsedLyrics = useMemo(
    () => parseLyrics(nativeLyricDoc.lrc, nativeLyricDoc.translated),
    [nativeLyricDoc],
  );
  const nativeLyricLine = useMemo(() => {
    const lines = nativeParsedLyrics.lines;
    if (!lines.length) return { current: '', translation: '', next: '' };
    if (nativeParsedLyrics.timed) {
      let i = activeLyricIndex(lines, player.progress);
      if (i < 0) i = 0;
      const cur = lines[i] || {};
      const nxt = lines[i + 1] || {};
      return { current: cur.text || '', translation: cur.translation || '', next: nxt.text || '' };
    }
    return { current: lines[0]?.text || '', translation: '', next: lines[1]?.text || '' };
  }, [nativeParsedLyrics, player.progress]);

  useEffect(() => {
    const wv = typeof window !== 'undefined' && window.chrome && window.chrome.webview;
    if (!wv) return undefined;
    const t = player.currentTrack;
    wv.postMessage({
      type: 'playerState',
      state: {
        track: t ? {
          id: t.id, title: t.title, artistText: t.artistText, album: t.album || '',
          source: t.source || '', durationMs: t.durationMs || 0, vip: !!t.vip,
        } : null,
        progress: player.progress || 0,
        duration: player.duration || 0,
        isPlaying: !!player.playing,
        loading: !!player.loading,
        hasLyrics: nativeParsedLyrics.lines.length > 0,
        lyricLoading: !!nativeLyricDoc.loading,
        timed: !!nativeParsedLyrics.timed,
        current: nativeLyricLine.current,
        translation: nativeLyricLine.translation,
        next: nativeLyricLine.next,
        quality: player.nowInfo?.quality ? String(player.nowInfo.quality) : '',
        trial: !!player.nowInfo?.trial,
        favorite: t ? favoriteIds.has(t.id) : false,
        playMode: player.shuffle ? 'shuffle' : (player.repeat === 'one' ? 'one' : 'all'),
      },
    });
    return undefined;
  }, [
    player.currentTrack, player.progress, player.duration, player.playing, player.loading,
    player.nowInfo, nativeParsedLyrics, nativeLyricLine, nativeLyricDoc.loading,
    favoriteIds, player.shuffle, player.repeat,
  ]);

  useEffect(() => {
    const wv = typeof window !== 'undefined' && window.chrome && window.chrome.webview;
    if (!wv) return undefined;
    const onNativeMessage = (e) => {
      const m = e.data || {};
      if (m.type === 'command') {
        const p = playerRef.current;
        if (!p) return;
        if (m.action === 'toggle') p.togglePlay();
        else if (m.action === 'next') p.next();
        else if (m.action === 'prev') p.prev();
        else if (m.action === 'seekBy') {
          const dur = (Number.isFinite(p.duration) && p.duration > 0) ? p.duration : ((p.currentTrack?.durationMs || 0) / 1000);
          const target = Math.max(0, Math.min(dur || Infinity, (p.progress || 0) + Number(m.value || 0)));
          p.seek(target);
        }
        else if (m.action === 'favorite') {
          if (favoriteToggleRef.current) favoriteToggleRef.current(p.currentTrack);
        }
        else if (m.action === 'setPlayMode') {
          if (typeof p.setPlayMode === 'function') p.setPlayMode(String(m.value || 'all'));
        }
        else if (m.action === 'openSettings') {
          setView('settings');
        }
      } else if (m.type === 'lyricsWindowState') {
        setNativeLyricsVisible(!!m.visible);
        setNativeLyricsLocked(!!m.locked);
      } else if (m.type === 'shell.reveal.state') {
        if (m.ok) notify('已打开音乐文件夹', 'success');
        else notify('打开文件夹失败：' + (m.error || '路径不存在'), 'error');
      }
    };
    wv.addEventListener('message', onNativeMessage);
    wv.postMessage({ type: 'hello' });
    return () => wv.removeEventListener('message', onNativeMessage);
  }, []);

  useEffect(() => {
    const wv = typeof window !== 'undefined' && window.chrome && window.chrome.webview;
    if (!wv) return;
    wv.postMessage({
      type: 'desktopLyrics.setStyle',
      style: {
        primary: lyricsStyle?.primary || '#70E4FF',
        next: lyricsStyle?.next || '#B5DFEE',
      },
    });
  }, [lyricsStyle]);

  const handleQualityChange = useCallback((next) => {
    if (!next || next === quality) return;
    setQuality(next);
    notify(`音质已切换为「${qualityById(next).label}」 · 正在用新音质重载当前歌曲`, 'success');
  }, [quality, setQuality, notify]);

  const openDesktopLyrics = useCallback(async () => {
    // Inside the real Windows host (WebView2): use the native transparent WPF lyrics window,
    // not Document Picture-in-Picture.
    if (typeof window !== 'undefined' && window.chrome && window.chrome.webview) {
      window.chrome.webview.postMessage({ type: 'desktopLyrics.toggle' });
      return;
    }
    if (!('documentPictureInPicture' in window)) {
      notify('当前环境不支持桌面歌词：请用 Edge 打开听潮。', 'error');
      return;
    }
    if (pipWindowRef.current) {
      try { pipWindowRef.current.focus(); } catch {}
      return;
    }
    try {
      const w = await window.documentPictureInPicture.requestWindow({
        width: 690, height: 196, disallowReturnToOpener: true,
      });
      w.document.title = '听潮 · 桌面歌词';
      w.document.documentElement.lang = 'zh-CN';
      pipWindowRef.current = w;
      setPipWindow(w);
      w.addEventListener('pagehide', () => {
        if (pipWindowRef.current === w) {
          pipWindowRef.current = null;
          setPipWindow(null);
        }
      }, { once: true });
    } catch (e) {
      notify(`没能打开桌面歌词：${e.message || e}`, 'error');
    }
  }, [notify]);

  const loadArtist = useCallback(async (name, source, id) => {
    setArtistState(prev => ({
      ...(prev && prev.name === name ? prev : {}),
      name, source, id: id || '', loading: true, error: null,
      items: [], counts: { netease: 0, qq: 0 }, totals: { netease: null, qq: null },
      more: { netease: false, qq: false }, offsets: { netease: 0, qq: 0 },
      info: null,
      loadingMore: null, warnings: [],
    }));
    try {
      const wantNetease = source === 'netease' && id;
      const [r, info] = await Promise.all([
        api.artist({ name, id: id || '' }, source || ''),
        wantNetease ? api.artistInfo(source, id, name).catch(() => null) : Promise.resolve(null),
      ]);
      const offsets = { netease: 0, qq: 0 };
      if (source === 'netease' || source === 'qq') {
        offsets[source] = (r.items || []).filter(t => t.source === source).length;
      }
      setArtistState({ ...r, info: info || null, loading: false, error: null, offsets, loadingMore: null });
    } catch (e) {
      setArtistState(prev => ({
        ...(prev || { name, source, id: id || '' }),
        loading: false, error: e.message || '歌手详情加载失败', items: [],
        counts: prev?.counts || { netease: 0, qq: 0 }, totals: prev?.totals || {}, warnings: prev?.warnings || [],
        more: prev?.more || { netease: false, qq: false }, offsets: prev?.offsets || { netease: 0, qq: 0 },
        loadingMore: null,
      }));
    }
  }, []);

  const loadArtistMore = useCallback(async (source) => {
    if (!artistState || artistState.loading || artistState.loadingMore || !source) return;
    const name = artistState.name;
    let id = source === artistState.source ? artistState.id : '';
    if (!id) {
      const want = String(name || '').trim().toLowerCase();
      for (const t of artistState.items || []) {
        if (t.source !== source) continue;
        const a = (t.artists || []).find(x => x.id && String(x.name || '').trim().toLowerCase() === want);
        if (a) { id = a.id; break; }
      }
    }
    if (!id) {
      notify(`暂时找不到${source === 'netease' ? '网易云' : 'QQ 音乐'}的歌手 ID，无法继续加载。`, 'info');
      return;
    }
    const offset = artistState.offsets?.[source] ?? (artistState.items || []).filter(t => t.source === source).length;
    setArtistState(prev => (prev ? { ...prev, loadingMore: source } : prev));
    try {
      const r = await api.artist({ name, id }, source, offset, source === 'qq' ? 30 : 100, true);
      setArtistState(prev => {
        if (!prev || prev.name !== name) return prev;
        const seen = new Set(prev.items.map(t => t.id));
        const incoming = (r.items || []).filter(t => !seen.has(t.id));
        const items = [...prev.items, ...incoming];
        const incomingCount = (r.items || []).filter(t => t.source === source).length;
        return {
          ...prev,
          items,
          offsets: { ...(prev.offsets || {}), [source]: offset + incomingCount },
          counts: {
            netease: items.filter(t => t.source === 'netease').length,
            qq: items.filter(t => t.source === 'qq').length,
          },
          totals: { ...prev.totals, [source]: r.totals?.[source] ?? prev.totals?.[source] },
          more: { ...prev.more, [source]: r.more?.[source] ?? false },
          warnings: [...new Set([...(prev.warnings || []), ...(r.warnings || [])])],
          loadingMore: null,
        };
      });
    } catch (e) {
      setArtistState(prev => (prev ? { ...prev, loadingMore: null } : prev));
      notify(e.message || '加载更多失败', 'error');
    }
  }, [artistState, notify]);

  const openArtist = useCallback((artist, source) => {
    if (!artist || !artist.name) return;
    if (isFreeSource(source)) { notify('这个免费源暂不支持歌手详情页。', 'info'); return; }
    setArtistReturnView(prev => (view === 'artist' ? prev : view));
    setView('artist');
    loadArtist(artist.name, source || '', artist.id || '');
  }, [view, loadArtist]);

  const toggleFavorite = useCallback((track) => {
    if (!track) return;
    const was = library.favorites.some(t => t.id === track.id);
    setLibraryRaw(prev => {
      const lib = normalizeLibrary(prev);
      const exists = lib.favorites.some(t => t.id === track.id);
      const favorites = exists
        ? lib.favorites.filter(t => t.id !== track.id)
        : [track, ...lib.favorites];
      return { ...lib, favorites };
    });
    notify(was ? `已取消喜欢：${track.title}` : `已喜欢：${track.title}`, 'success');
  }, [library.favorites, setLibraryRaw, notify]);
  favoriteToggleRef.current = toggleFavorite;

  const playTracks = useCallback((tracks, startIndex = 0) => {
    player.playQueue(tracks, startIndex);
  }, [player]);

  const playTide = useCallback(async () => {
    const pool = [];
    const seen = new Set();
    const add = (t) => { if (t && t.id && !seen.has(t.id)) { seen.add(t.id); pool.push(t); } };
    library.favorites.forEach(add);
    library.history.slice(0, 80).forEach(h => add(h.track));
    library.imported.forEach(pl => (pl.tracks || []).forEach(add));
    if (pool.length > 0) {
      const i = Math.floor(Math.random() * pool.length);
      player.playQueue(pool, i);
      notify(`潮汐电台：从你的曲库里随机放了一首「${pool[i].title}」`, 'info');
      return;
    }
    try {
      const r = await api.search('海阔天空', 'all', 20, 1);
      if (r.items && r.items.length) {
        const arr = r.items.slice(0, 10);
        const i = Math.floor(Math.random() * arr.length);
        player.playQueue(arr, i);
        notify('潮汐电台从「海」开始，随机放了一首', 'info');
      } else {
        notify('曲库还空着 —— 先扫一扫连接账号，或搜一首你喜欢的歌。', 'info');
      }
    } catch (e) {
      notify(e.message || '潮汐电台暂时起不来', 'error');
    }
  }, [library, player, notify]);

  const submitSearch = useCallback(async (term) => {
    const q = String(term ?? query).trim();
    if (!q) { notify('先输入歌名、歌手或专辑', 'info'); return; }
    setQuery(q);
    setSearchHistory(prev => {
      const arr = Array.isArray(prev) ? prev : [];
      return [q, ...arr.filter(x => x !== q)].slice(0, 12);
    });
    setView('search');
    setSearchState({ q, items: [], warnings: [], loading: true, searched: true });
    try {
      const r = await api.search(q, 'all', 30, 1);
      setSearchState({ q, items: r.items || [], warnings: r.warnings || [], loading: false, searched: true });
    } catch (e) {
      setSearchState({ q, items: [], warnings: [{ error: e.message || '搜索失败' }], loading: false, searched: true });
    }
  }, [query, notify]);

  const openPlaylist = useCallback(async (pl) => {
    if (!pl) return;
    setView('playlist');
    setSelectedPlaylist({ playlist: pl, tracks: [], loading: true, error: null, local: false, imported: library.imported.some(p => p.key === pl.key) });
    try {
      const r = await api.playlist(pl);
      setSelectedPlaylist(prev => {
        if (!prev || prev.playlist?.key !== pl.key) return prev;
        return { ...prev, tracks: r.items || [], loading: false, error: null };
      });
    } catch (e) {
      setSelectedPlaylist(prev => {
        if (!prev || prev.playlist?.key !== pl.key) return prev;
        return { ...prev, loading: false, error: e.message || '歌单加载失败' };
      });
    }
  }, [library.imported]);

  const openImported = useCallback((pl) => {
    setSelectedPlaylist({
      playlist: pl, tracks: pl.tracks || [], loading: false, error: null, local: true, imported: true,
    });
    setView('playlist');
  }, []);

  const retryPlaylist = useCallback(() => {
    if (selectedPlaylist?.playlist && !selectedPlaylist.local) openPlaylist(selectedPlaylist.playlist);
  }, [selectedPlaylist, openPlaylist]);

  const importPlaylist = useCallback(async (pl, tracksOverride) => {
    if (!pl) return;
    if (library.imported.some(p => p.key === pl.key)) { notify('这个歌单已经在本地曲库里了', 'info'); return; }
    setImportingKey(pl.key);
    try {
      let tracks = tracksOverride;
      if (!tracks || !tracks.length) {
        const r = await api.playlist(pl);
        tracks = r.items || [];
      }
      const snapshot = { ...pl, tracks, trackCount: pl.trackCount || tracks.length, importedAt: Date.now() };
      setLibraryRaw(prev => {
        const lib = normalizeLibrary(prev);
        if (lib.imported.some(p => p.key === pl.key)) return lib;
        return { ...lib, imported: [snapshot, ...lib.imported] };
      });
      notify(`已导入《${pl.name}》 · ${tracks.length} 首`, 'success');
    } catch (e) {
      notify(e.message || '导入歌单失败', 'error');
    } finally {
      setImportingKey(null);
    }
  }, [library.imported, setLibraryRaw, notify]);

  const removeImported = useCallback((pl) => {
    if (!window.confirm(`从本地曲库移除《${pl.name}》的快照吗？\n这不会影响你 ${pl.source === 'netease' ? '网易云' : 'QQ 音乐'} 账号里的原始歌单。`)) return;
    setLibraryRaw(prev => {
      const lib = normalizeLibrary(prev);
      return { ...lib, imported: lib.imported.filter(p => p.key !== pl.key) };
    });
    notify('已移除本地歌单快照', 'info');
    if (selectedPlaylist?.local && selectedPlaylist.playlist?.key === pl.key) {
      setSelectedPlaylist(null);
      setView('library');
    }
  }, [selectedPlaylist, setLibraryRaw, notify]);

  const refreshPlaylists = useCallback((source) => {
    if (!state?.sources) return;
    if (source) { loadPlaylists(source); return; }
    ['netease', 'qq'].forEach(src => { if (state.sources[src]?.connected) loadPlaylists(src); });
  }, [state, loadPlaylists]);

  const handleLogin = useCallback((source) => setLoginSource(source), []);
  const handleCloseLogin = useCallback(() => setLoginSource(null), []);

  const handleAuthorized = useCallback(async (source) => {
    setLoginSource(null);
    notify(source === 'netease' ? '网易云音乐连接成功' : 'QQ 音乐连接成功', 'success');
    const s = await refreshState(false);
    if (s) loadPlaylists(source);
  }, [notify, refreshState, loadPlaylists]);

  const handleLogout = useCallback(async (source) => {
    const name = source === 'netease' ? '网易云音乐' : 'QQ 音乐';
    if (!window.confirm(`断开 ${name} 吗？\n本地的红心、播放记录和已导入快照不会删除，仍可离线查看。`)) return;
    try {
      await api.logout(source);
      const s = await api.state(false);
      setState(s);
      setPlaylists(prev => ({ ...prev, [source]: { loading: false, items: null, error: null } }));
      notify(`已断开 ${name}`, 'info');
    } catch (e) {
      notify(e.message || '断开连接失败', 'error');
    }
  }, [notify]);

  const clearLocalData = useCallback(() => {
    if (!window.confirm('确定清空这台电脑上的听歌数据、历史、收藏和口味吗？\n不会退出账号，也不会改动云端歌单。')) return;
    setLibraryRaw(emptyLibrary());
    setHeartData(null);
    setStatsRaw(null);
    setTodayData(null);
    if (view === 'playlist' && selectedPlaylist?.local) { setSelectedPlaylist(null); setView('library'); }
    notify('已清除本机资料', 'success');
  }, [setLibraryRaw, setHeartData, setStatsRaw, setTodayData, view, selectedPlaylist, notify]);

  const clearHeart = useCallback(() => {
    if (!window.confirm('清除上次生成的心动歌单吗？')) return;
    setHeartData(null);
    notify('已清除上次心动歌单', 'info');
  }, [setHeartData, notify]);

  const go = useCallback((nextView) => {
    if (nextView === 'lab') setLabTab('eq');
    setView(nextView);
  }, []);

  const selectedForView = selectedPlaylist ? {
    ...selectedPlaylist,
    imported: library.imported.some(p => p.key === selectedPlaylist.playlist?.key),
  } : null;

  return (
    <div className="app">
      <div className="ambient-bg" aria-hidden="true">
        <i className="ambient-orb orb-one" /><i className="ambient-orb orb-two" /><i className="ambient-orb orb-three" />
        <div className="ambient-grain" />
      </div>
      {appearance.flowLight && <div className="flow-aura" aria-hidden="true" />}

      <Sidebar
        view={view}
        onNavigate={go}
        state={state}
        onLogin={handleLogin}
        onLogout={handleLogout}
        favoriteCount={library.favorites.length}
      />

      <div className="workspace">
        <Topbar
          query={query}
          onChange={setQuery}
          onSubmit={submitSearch}
          state={state}
          searching={searchState.loading}
          avatar={appearance.avatar || state?.sources?.netease?.profile?.avatarUrl || state?.sources?.qq?.profile?.avatarUrl || ''}
        />
        <main className="content" ref={contentRef}>
          {view === 'home' && (
            <HomeView
              state={state}
              library={library}
              playlists={playlists}
              nowPlaying={player.currentTrack}
              isPlaying={player.playing}
              onNavigate={go}
              onLogin={handleLogin}
              onPlayTracks={playTracks}
              onPlayTide={playTide}
              onToggleFavorite={toggleFavorite}
              onOpenPlaylist={openPlaylist}
              onOpenImported={openImported}
              onImportPlaylist={importPlaylist}
              onRefreshPlaylists={refreshPlaylists}
            />
          )}
          {view === 'today' && (
            <TodayView
              state={state}
              library={library}
              todayData={todayData}
              setTodayData={setTodayData}
              nowPlaying={player.currentTrack}
              isPlaying={player.playing}
              onPlayTracks={playTracks}
              onToggleFavorite={toggleFavorite}
              onLogin={handleLogin}
            />
          )}
          {view === 'stats' && (
            <StatsView
              stats={stats}
              library={library}
              onPlayTracks={playTracks}
              onNavigate={go}
            />
          )}
          {view === 'heart' && (
            <HeartView
              library={library}
              heartData={heartData}
              setHeartData={setHeartData}
              aiConfig={aiConfig}
              nowPlaying={player.currentTrack}
              isPlaying={player.playing}
              onPlayTracks={playTracks}
              onToggleFavorite={toggleFavorite}
              onNavigate={go}
              onLogin={handleLogin}
              notify={notify}
            />
          )}
          {view === 'explore' && (
            <ExploreView
              current={player.currentTrack}
              library={library}
              onPlayQueue={playTracks}
              notify={notify}
              onOpenQueue={() => setQueueOpen(true)}
              queueCount={player.queue?.length || 0}
            />
          )}
          {view === 'library' && (
            <LibraryView
              state={state}
              library={library}
              playlists={playlists}
              nowPlaying={player.currentTrack}
              isPlaying={player.playing}
              onLogin={handleLogin}
              onRefreshPlaylists={refreshPlaylists}
              onOpenPlaylist={openPlaylist}
              onOpenImported={openImported}
              onImportPlaylist={importPlaylist}
              onPlayTracks={playTracks}
              onToggleFavorite={toggleFavorite}
              importingKey={importingKey}
            />
          )}
          {view === 'search' && (
            <SearchView
              searchState={searchState}
              onPlayTracks={playTracks}
              onToggleFavorite={toggleFavorite}
              favoriteIds={favoriteIds}
              nowPlaying={player.currentTrack}
              isPlaying={player.playing}
              onRetry={submitSearch}
              onNavigate={go}
              onOpenArtist={openArtist}
              searchHistory={Array.isArray(searchHistory) ? searchHistory : []}
              onSearchAgain={submitSearch}
              onClearSearchHistory={() => setSearchHistory([])}
            />
          )}
          {view === 'playlist' && selectedForView && (
            <PlaylistView
              selectedPlaylist={selectedForView}
              onBack={() => go('library')}
              onPlayTracks={playTracks}
              onToggleFavorite={toggleFavorite}
              favoriteIds={favoriteIds}
              nowPlaying={player.currentTrack}
              isPlaying={player.playing}
              onImportPlaylist={importPlaylist}
              onRemoveImported={removeImported}
              onRetry={retryPlaylist}
            />
          )}
          {view === 'playlist' && !selectedForView && (
            <div className="view">
              <button type="button" className="text-btn" onClick={() => go('library')}>返回我的歌单</button>
            </div>
          )}
          {view === 'settings' && (
            <SettingsView
              state={state}
              library={library}
              heartData={heartData}
              aiConfig={aiConfig}
              onAiConfigChange={setAiConfig}
              onLogout={handleLogout}
              onLogin={handleLogin}
              onClearLocalData={clearLocalData}
              onClearHeart={clearHeart}
              onNavigate={go}
              quality={quality}
              onQualityChange={handleQualityChange}
              lyricsStyle={lyricsStyle}
              onLyricsStyleChange={setLyricsStyle}
              appearance={appearance}
              onAppearanceChange={(patch) => setAppearance(prev => normalizeAppearance({ ...normalizeAppearance(prev), ...patch }))}
              onPreviewSplash={() => { setSplashKey(k => k + 1); setShowSplash(true); }}
            />
          )}
          {view === 'lab' && (
            <AudioLabView
              initialTab={labTab}
              eq={eq}
              onEqChange={(next) => setEq(normalizeEq(next))}
              outputDeviceId={outputDeviceId}
              onOutputDeviceChange={setOutputDeviceId}
              appearance={appearance}
              onAppearanceChange={(patch) => setAppearance(prev => normalizeAppearance({ ...normalizeAppearance(prev), ...patch }))}
              notify={notify}
              currentTrack={player.currentTrack}
              quality={quality}
              onPlayTracks={(tracks, i) => player.playQueue(tracks, i)}
            />
          )}
          {view === 'artist' && artistState && (
            <ArtistView
              artistState={artistState}
              onBack={() => go(artistReturnView || 'home')}
              onPlayTracks={playTracks}
              onToggleFavorite={toggleFavorite}
              favoriteIds={favoriteIds}
              nowPlaying={player.currentTrack}
              isPlaying={player.playing}
              onRetry={() => loadArtist(artistState.name, artistState.source, artistState.id)}
              onLoadMore={loadArtistMore}
            />
          )}
        </main>
      </div>

      <PlayerBar
        player={player}
        isFavorite={player.currentTrack ? favoriteIds.has(player.currentTrack.id) : false}
        onToggleFavorite={toggleFavorite}
        quality={quality}
        onQualityChange={handleQualityChange}
        onOpenLyrics={() => { if (player.currentTrack) setLyricsOpen(true); }}
        onOpenDesktopLyrics={openDesktopLyrics}
        desktopLyricsOpen={nativeLyricsVisible || !!pipWindow}
        desktopLyricsLocked={nativeLyricsLocked}
        onOpenArtist={openArtist}
        onOpenComments={setCommentsTrack}
        onOpenQueue={() => setQueueOpen(true)}
      />

      <DesktopLyrics
        pipWindow={pipWindow}
        player={player}
        locked={lyricsLocked}
        setLocked={setLyricsLocked}
      />

      <LyricsPanel
        open={lyricsOpen && !!player.currentTrack}
        onClose={() => setLyricsOpen(false)}
        track={player.currentTrack}
        progress={player.progress}
        duration={player.duration}
        isPlaying={player.playing}
        loading={player.loading}
        audio={player.audio}
        nowInfo={player.nowInfo}
        onPrev={player.prev}
        onNext={player.next}
        onTogglePlay={player.togglePlay}
        onSeek={player.seek}
      />

      <QueueDrawer
        open={queueOpen}
        queue={player.queue}
        index={player.index}
        onClose={() => setQueueOpen(false)}
    onPlayAt={(i) => { player.playAt(i); setQueueOpen(false); }}
    onRemove={player.removeFromQueue}
    quality={quality}
    />

      {commentsTrack && (
        <CommentsModal
          track={commentsTrack}
          state={state}
          onClose={() => setCommentsTrack(null)}
          onOpenAuth={(source) => { setCommentsTrack(null); handleLogin(source); }}
        />
      )}

      {loginSource && (
        <LoginModal
          key={loginSource}
          source={loginSource}
          onClose={handleCloseLogin}
          onAuthorized={handleAuthorized}
        />
      )}

      {toast && (
        <div className={`toast toast-${toast.tone || 'info'}`} role="status">
          {toast.tone === 'success' ? <CheckCircle2 size={17} /> : toast.tone === 'error' ? <TriangleAlert size={17} /> : <Info size={17} />}
          <span>{toast.message}</span>
          <button type="button" className="toast-close" onClick={() => setToast(null)} aria-label="关闭提示"><X size={14} /></button>
        </div>
      )}
      {showSplash && <SplashScreen key={splashKey} appearance={appearance} onDone={() => setShowSplash(false)} />}
      <div className="ui-gradient-layer" aria-hidden="true" />
    </div>
  );
}
