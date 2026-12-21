import { useEffect, useRef } from 'react';
import { MediaSession } from '@capgo/capacitor-media-session';
import { apiBase } from '../lib/api';

const ignore = (p) => { try { if (p && p.catch) p.catch(() => {}); } catch {} };

const blobToDataUrl = (blob) => new Promise((resolve, reject) => {
  try {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('cover read failed'));
    reader.readAsDataURL(blob);
  } catch (e) { reject(e); }
});

/**
 * Native Android media-session bridge (Capacitor plugin). Gives the phone a
 * lock-screen / notification-shade / ColorOS media card with artwork,
 * play/pause, previous/next and seek controls, and keeps audio foregrounded.
 */
export function useMediaSession(player) {
  const playerRef = useRef(player);
  playerRef.current = player;

  useEffect(() => {
    const set = (action, handler) => {
      try { ignore(MediaSession.setActionHandler({ action }, handler)); } catch {}
    };
    set('play', () => {
      const p = playerRef.current;
      if (p && !p.playing) p.togglePlay();
    });
    set('pause', () => {
      const p = playerRef.current;
      if (p && p.playing) p.togglePlay();
    });
    set('previoustrack', () => { try { playerRef.current?.prev?.(); } catch {} });
    set('nexttrack', () => { try { playerRef.current?.next?.(); } catch {} });
    set('seekto', (details) => {
      const t = details && details.seekTime;
      if (Number.isFinite(t)) { try { playerRef.current?.seek?.(t); } catch {} }
    });
    set('seekforward', (details) => {
      const p = playerRef.current;
      if (!p) return;
      const delta = Number.isFinite(details && details.seekTime) ? details.seekTime : 10;
      try { p.seek?.(Math.min((p.duration || Infinity), (p.progress || 0) + delta)); } catch {}
    });
    set('seekbackward', (details) => {
      const p = playerRef.current;
      if (!p) return;
      const delta = Number.isFinite(details && details.seekTime) ? details.seekTime : 10;
      try { p.seek?.(Math.max(0, (p.progress || 0) - delta)); } catch {}
    });
    set('stop', () => {
      const p = playerRef.current;
      if (p && p.playing) p.togglePlay();
    });
    return () => {
      for (const action of ['play', 'pause', 'previoustrack', 'nexttrack', 'seekto', 'seekforward', 'seekbackward', 'stop']) {
        try { ignore(MediaSession.setActionHandler({ action }, null)); } catch {}
      }
    };
  }, []);

  const trackId = player.currentTrack ? String(player.currentTrack.id) : '';

  // Playback state first (starts the foreground service), metadata without
  // artwork immediately, then download artwork through our local server and
  // convert it to a data URL. The plugin's setMetadata() does a blocking,
  // timeout-less native URL fetch on its single plugin thread, which could
  // otherwise delay startForegroundService and the whole media card.
  useEffect(() => {
    const t = player.currentTrack;
    if (!t) {
      try { ignore(MediaSession.setPlaybackState({ playbackState: 'none' })); } catch {}
      return undefined;
    }
    try {
      ignore(MediaSession.setPlaybackState({ playbackState: player.playing ? 'playing' : 'paused' }));
    } catch {}
    const title = t.title || '未知歌曲';
    const artist = t.artistText || (t.artists || []).map(a => a.name).join(' / ') || '未知歌手';
    const album = t.album || '听潮 TideMusic';
    try { ignore(MediaSession.setMetadata({ title, artist, album, artwork: [] })); } catch {}

    let cancelled = false;
    (async () => {
      let src = t.cover || '';
      if (!src) { try { src = new URL('/tide-icon-512.png', location.origin).href; } catch { src = ''; } }
      if (!src) return;
      try {
        const res = await fetch(`${apiBase}/api/audio-proxy?u=${encodeURIComponent(src)}`, { cache: 'force-cache' });
        if (!res.ok) throw new Error('cover HTTP ' + res.status);
        const blob = await res.blob();
        if (!blob.size || blob.size > 2500000) throw new Error('cover size');
        const data = await blobToDataUrl(blob);
        if (cancelled) return;
        try {
          ignore(MediaSession.setMetadata({
            title, artist, album,
            artwork: [{ src: data, sizes: '512x512', type: blob.type || 'image/jpeg' }],
          }));
        } catch {}
      } catch {}
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackId]);

  useEffect(() => {
    if (!player.currentTrack) return;
    try {
      ignore(MediaSession.setPlaybackState({ playbackState: player.playing ? 'playing' : 'paused' }));
    } catch {}
  }, [trackId, player.playing]);

  const lastSecondRef = useRef(-1);
  useEffect(() => {
    if (!player.currentTrack) return;
    const duration = Number(player.duration) || 0;
    if (!(duration > 0)) return;
    const position = Math.max(0, Math.min(Number(player.progress) || 0, duration));
    const second = Math.floor(position);
    if (second === lastSecondRef.current) return;
    lastSecondRef.current = second;
    try {
      ignore(MediaSession.setPositionState({ duration, position, playbackRate: 1 }));
    } catch {}
  }, [trackId, player.progress, player.duration]);
}

export default useMediaSession;
