import React, { useEffect } from 'react';
import { X, ListMusic, Music2, Download, Loader2 } from 'lucide-react';
import { useDownloads } from '../lib/downloads';
import './queue.css';

export default function QueueDrawer({ open, queue = [], index = -1, onClose, onPlayAt, onRemove, quality = 'lossless' }) {
  const { items: downloadItems, downloadTrack } = useDownloads();
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose && onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="queue-backdrop"
      role="presentation"
      onMouseDown={e => { if (e.target === e.currentTarget) onClose && onClose(); }}
    >
      <aside className="queue-drawer" role="dialog" aria-modal="true" aria-label="播放队列">
        <header className="queue-head">
          <div>
            <span className="queue-eyebrow"><ListMusic size={13} /> PLAY QUEUE</span>
            <h2>播放队列 <em>{queue.length} 首</em></h2>
          </div>
          <button type="button" className="queue-close" onClick={onClose} aria-label="关闭播放队列"><X size={20} /></button>
        </header>
        <p className="queue-hint">点击任意条目切换播放。↓ 下载到本机；× 只从本次队列删除，不会删除收藏或歌单。</p>
        <div className="queue-list">
          {queue.length === 0 && (
            <div className="queue-empty"><ListMusic size={28} /><span>队列是空的。播一首歌，或者去「自由探索」让浮标带路。</span></div>
          )}
          {queue.map((t, i) => {
            const dl = downloadItems.find(x => x.trackId === t.id && (x.status === 'downloading' || x.status === 'pending'));
            return (
            <div className={`queue-item ${i === index ? 'is-current' : ''}`} key={`${t.id}-${i}`}>
              <button type="button" className="queue-main" onClick={() => onPlayAt && onPlayAt(i)} title={`播放 ${t.title}`}>
                <span className="queue-number">{i === index ? <span className="queue-eq"><i /><i /><i /></span> : String(i + 1).padStart(2, '0')}</span>
                {t.cover
                  ? <img className="queue-cover" src={t.cover} alt="" loading="lazy" referrerPolicy="no-referrer" />
                  : <span className="queue-cover queue-cover-empty"><Music2 size={20} /></span>}
                <span className="queue-copy">
                  <strong>{t.title || '未知歌曲'}</strong>
                  <small>{t.artistText || (t.artists || []).map(a => a.name).filter(Boolean).join(' / ') || '未知歌手'}{t.album ? ` · ${t.album}` : ''}</small>
                </span>
              </button>
              <button type="button" className="queue-download" onClick={() => downloadTrack(t, quality)} disabled={!!dl} aria-label={`下载 ${t.title}`} title={dl ? '正在下载…' : `下载 ${t.title}`}>
                {dl ? <Loader2 size={15} className="queue-spin" /> : <Download size={15} />}
              </button>
              <button type="button" className="queue-remove" onClick={() => onRemove && onRemove(i)} aria-label={`从播放队列移除 ${t.title}`} title="从播放队列移除"><X size={15} /></button>
            </div>
            );
          })}
        </div>
      </aside>
    </div>
  );
}
