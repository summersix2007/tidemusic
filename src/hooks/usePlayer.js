import { useCallback, useEffect, useRef, useState } from 'react';
import { api, apiBase } from '../lib/api';
import { configureAudioFx, primeAudioGraph } from '../lib/audioFx';
import { getLocalPlaybackUrl } from '../lib/localMusic';

/**
 * A small, self-contained HTMLAudio player for the dual-source queue.
 * The heavy lifting (URL lookup per source) stays on the local backend.
 */
export function usePlayer({ onPlayed, onError, quality = 'lossless', eq, outputDeviceId = '' } = {}) {
  const [audio] = useState(() => {
    const a = new Audio();
    a.preload = 'auto';
    // Cross-origin in the standalone Android WebView (Capacitor local origin
    // -> 127.0.0.1:45800); anonymous CORS keeps the Web Audio analyser readable.
    a.crossOrigin = 'anonymous';
    return a;
  });
  const [queue, setQueue] = useState([]);
  const [index, setIndex] = useState(-1);
  const [tick, setTick] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(0.82);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState('all');
  const [nowInfo, setNowInfo] = useState(null);
  const [notice, setNotice] = useState('');

  const queueRef = useRef(queue);
  const indexRef = useRef(index);
  const shuffleRef = useRef(shuffle);
  const repeatRef = useRef(repeat);
  const volumeRef = useRef(volume);
  const requestRef = useRef(0);
  const lastQualityRef = useRef(quality);
  const resumeRef = useRef(0);
  const onPlayedRef = useRef(onPlayed);
  const onErrorRef = useRef(onError);
  const endedRef = useRef(() => {});
  const playCycleStartedRef = useRef(false);

  queueRef.current = queue;
  indexRef.current = index;
  shuffleRef.current = shuffle;
  repeatRef.current = repeat;
  volumeRef.current = volume;
  onPlayedRef.current = onPlayed;
  onErrorRef.current = onError;

  // If the quality setting changes while something is loaded, remember the
  // position so the reload can resume close to where the listener was.
  if (lastQualityRef.current !== quality) {
    if (indexRef.current >= 0 && audio) {
      try { resumeRef.current = audio.currentTime || 0; } catch {}
    }
    lastQualityRef.current = quality;
  }

  const currentTrack = index >= 0 && index < queue.length ? queue[index] : null;

  const playIndexInternal = useCallback((nextIndex) => {
    setIndex(nextIndex);
    setTick(t => t + 1);
    setPlaying(true);
  }, []);

  const next = useCallback(() => {
    const q = queueRef.current;
    if (!q.length) return;
    const cur = indexRef.current;
    let nextIndex = cur + 1;
    if (shuffleRef.current) {
      nextIndex = q.length === 1 ? 0 : Math.floor(Math.random() * (q.length - 1));
      if (nextIndex >= cur) nextIndex += 1;
    } else if (nextIndex >= q.length) {
      if (repeatRef.current === 'all') nextIndex = 0;
      else { setPlaying(false); return; }
    }
    playIndexInternal(nextIndex);
  }, [playIndexInternal]);

  const prev = useCallback(() => {
    const q = queueRef.current;
    if (!q.length) return;
    if (audio.currentTime > 3) { audio.currentTime = 0; return; }
    let prevIndex = indexRef.current - 1;
    if (shuffleRef.current) {
      prevIndex = q.length === 1 ? 0 : Math.floor(Math.random() * (q.length - 1));
      if (prevIndex >= indexRef.current) prevIndex += 1;
    } else if (prevIndex < 0) {
      if (repeatRef.current === 'all') prevIndex = q.length - 1;
      else { audio.currentTime = 0; return; }
    }
    playIndexInternal(prevIndex);
  }, [audio, playIndexInternal]);

  const endedHandler = useCallback(() => {
    if (repeatRef.current === 'one') {
      try { audio.currentTime = 0; audio.play().catch(() => {}); } catch {}
      return;
    }
    next();
  }, [audio, next]);
  endedRef.current = endedHandler;

  // Attach <audio> listeners once.
  useEffect(() => {
    const a = audio;
    const onTime = () => setProgress(a.currentTime || 0);
    const onMeta = () => {
      if (Number.isFinite(a.duration) && a.duration > 0) setDuration(a.duration);
    };
    const onEnded = () => endedRef.current && endedRef.current();
    const onAudioError = () => {
      if (!a.getAttribute('src')) return;
      setPlaying(false);
      setLoading(false);
      setNotice('音频播放出错，可能链接已失效或当前账号无权播放。');
      if (onErrorRef.current) onErrorRef.current('音频播放出错，可能链接已失效或当前账号无权播放。');
    };
    a.addEventListener('timeupdate', onTime);
    a.addEventListener('loadedmetadata', onMeta);
    a.addEventListener('durationchange', onMeta);
    a.addEventListener('ended', onEnded);
    a.addEventListener('error', onAudioError);
    return () => {
      a.removeEventListener('timeupdate', onTime);
      a.removeEventListener('loadedmetadata', onMeta);
      a.removeEventListener('durationchange', onMeta);
      a.removeEventListener('ended', onEnded);
      a.removeEventListener('error', onAudioError);
      a.pause();
    };
  }, [audio]);

  useEffect(() => { audio.volume = volume; }, [audio, volume]);
  useEffect(() => { configureAudioFx(eq); }, [eq]);

  const lastOutputRef = useRef('');
  useEffect(() => {
    const a = audio;
    if (!a || typeof a.setSinkId !== 'function') return undefined;
    if (!outputDeviceId && !lastOutputRef.current) return undefined;
    lastOutputRef.current = outputDeviceId || '';
    let alive = true;
    Promise.resolve().then(() => a.setSinkId(outputDeviceId || '')).catch(err => {
      if (!alive) return;
      const msg = err && err.name === 'NotAllowedError'
        ? '切换输出设备需要在页面上点一下（允许音频设备选择）。'
        : '切换音频输出设备失败：' + (err && err.message ? err.message : '设备不可用');
      setNotice(msg);
      if (onErrorRef.current) onErrorRef.current(msg);
    });
    return () => { alive = false; };
  }, [audio, outputDeviceId]);

  // Load and play whenever the chosen queue item changes.
  useEffect(() => {
    if (!currentTrack) return;
    const track = currentTrack;
    const seq = ++requestRef.current;
    setLoading(true);
    setNotice('');
    setNowInfo(null);
    setProgress(0);
    setDuration(track.durationMs ? track.durationMs / 1000 : 0);
    setPlaying(true);
    const resumeAt = resumeRef.current || 0;
    resumeRef.current = 0;
    try { audio.pause(); audio.removeAttribute('src'); audio.load(); } catch {}

    const urlPromise = track.source === 'local'
      ? getLocalPlaybackUrl(track.id).then(url => ({ url, quality: '本地文件', br: 0 }))
      : api.songUrl(track, quality);
    urlPromise.then(res => {
      if (seq !== requestRef.current) return;
      // Same-origin relay: keeps playback intact AND lets the lyrics-page
      // AnalyserNode read real frequency data (no cross-origin silence).
      audio.src = track.source === 'local' ? res.url : `${apiBase}/api/audio-proxy?u=${encodeURIComponent(res.url)}`;
      audio.volume = volumeRef.current;
      if (resumeAt > 0) {
        const onMeta = () => {
          try {
            const max = Number.isFinite(audio.duration) && audio.duration > 0 ? Math.max(0, audio.duration - 0.5) : resumeAt;
            audio.currentTime = Math.min(resumeAt, max);
          } catch {}
        };
        audio.addEventListener('loadedmetadata', onMeta, { once: true });
      }
      const brLabel = res.br ? `${Math.round(Number(res.br) / 1000)}K` : '';
      setNowInfo({
        trial: !!res.trial,
        kind: res.kind || '',
        quality: res.quality || res.level || brLabel || (res.fee === 0 ? '免费' : ''),
        br: res.br || 0,
      });
      if (onPlayedRef.current) onPlayedRef.current(track);
      const promise = audio.play();
      if (promise && promise.then) {
        promise.then(() => {
          if (seq !== requestRef.current) return;
          setLoading(false);
          setPlaying(true);
        }).catch(err => {
          if (seq !== requestRef.current) return;
          setLoading(false);
          setPlaying(false);
          const msg = err && err.name === 'NotAllowedError'
            ? '浏览器阻止了自动播放，请再点一下播放键。'
            : '这首歌暂时无法播放。';
          setNotice(msg);
          if (onErrorRef.current) onErrorRef.current(msg);
        });
      } else {
        setLoading(false);
      }
    }).catch(e => {
      if (seq !== requestRef.current) return;
      setLoading(false);
      setPlaying(false);
      setNotice(e.message || '获取播放链接失败');
      if (onErrorRef.current) onErrorRef.current(e.message || '获取播放链接失败');
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTrack?.id, tick, quality]);

  const playQueue = useCallback((tracks, startIndex = 0) => {
    primeAudioGraph(audio);
    const arr = (tracks || []).filter(t => t && t.id);
    if (!arr.length) return;
    const idx = Math.max(0, Math.min(arr.length - 1, startIndex));
    setQueue(arr);
    setIndex(idx);
    setTick(t => t + 1);
    setPlaying(true);
  }, []);

  const playAt = useCallback((i) => {
    primeAudioGraph(audio);
    if (i < 0 || i >= queueRef.current.length) return;
    playIndexInternal(i);
  }, [playIndexInternal]);

  const removeFromQueue = useCallback((removeIndex) => {
    const q = queueRef.current;
    if (!Number.isInteger(removeIndex) || removeIndex < 0 || removeIndex >= q.length) return;
    const cur = indexRef.current;
    const nextQueue = q.filter((_, i) => i !== removeIndex);
    if (!nextQueue.length) {
      try { audio.pause(); audio.removeAttribute('src'); audio.load(); } catch {}
      setQueue([]); setIndex(-1); setPlaying(false); setLoading(false); setNowInfo(null); setNotice('');
      return;
    }
    setQueue(nextQueue);
    if (removeIndex === cur) {
      const ni = Math.min(removeIndex, nextQueue.length - 1);
      setIndex(ni);
      setTick(t => t + 1);
      setPlaying(true);
    } else if (removeIndex < cur) {
      setIndex(cur - 1);
    }
  }, [audio]);

  const togglePlay = useCallback(() => {
    primeAudioGraph(audio);
    if (!currentTrack && !queueRef.current.length) return;
    if (!audio.getAttribute('src')) {
      // nothing loaded yet: kick the loader for the current index
      if (indexRef.current >= 0) setTick(t => t + 1);
      setPlaying(true);
      return;
    }
    if (audio.paused) {
      audio.play().then(() => setPlaying(true)).catch(() => {
        setNotice('播放被阻止了，请再点一次播放键。');
        setPlaying(false);
      });
    } else {
      audio.pause();
      setPlaying(false);
    }
  }, [audio, currentTrack]);

  const seek = useCallback((seconds) => {
    try {
      const max = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : duration;
      audio.currentTime = Math.max(0, Math.min(seconds, Math.max(0, max || seconds)));
      setProgress(audio.currentTime);
    } catch {}
  }, [audio, duration]);

  const setVolume = useCallback((v) => {
    const nv = Math.max(0, Math.min(1, Number(v)));
    setVolumeState(nv);
    audio.volume = nv;
  }, [audio]);

  const cycleRepeat = useCallback(() => {
    setRepeat(r => (r === 'all' ? 'one' : r === 'one' ? 'off' : 'all'));
  }, []);

  // Single playback-mode control: 单曲循环 → 列表循环 → 随机播放 → 单曲循环
  const cyclePlayMode = useCallback(() => {
    const isShuffle = shuffleRef.current;
    const isOne = !isShuffle && repeatRef.current === 'one';
    // From the fresh default (list loop), the first click goes to single loop;
    // after that follow the natural ring: single → list → shuffle → single.
    if (!playCycleStartedRef.current) {
      playCycleStartedRef.current = true;
      setShuffle(false);
      setRepeat('one');
      return;
    }
    if (isShuffle) {
      setShuffle(false);
      setRepeat('one');
    } else if (isOne) {
      setRepeat('all');
    } else {
      setShuffle(true);
      setRepeat('all');
    }
  }, []);

  const setPlayMode = useCallback((mode) => {
    playCycleStartedRef.current = true;
    if (mode === 'shuffle') {
      setShuffle(true);
      setRepeat('all');
    } else if (mode === 'one') {
      setShuffle(false);
      setRepeat('one');
    } else {
      setShuffle(false);
      setRepeat('all');
    }
  }, []);

  const clearNotice = useCallback(() => setNotice(''), []);

  return {
    audio, queue, index, currentTrack, queueRef,
    playing, loading, progress, duration, volume, shuffle, repeat, nowInfo, notice,
    playQueue, playAt, togglePlay, next, prev, seek, setVolume,
    removeFromQueue,
    setShuffle, cycleRepeat, cyclePlayMode, setPlayMode, clearNotice,
  };
}
