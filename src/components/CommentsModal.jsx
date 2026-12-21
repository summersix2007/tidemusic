import React, { useCallback, useEffect, useRef, useState } from 'react';
import { X, MessageCircle, Send, RefreshCw, Heart, LockKeyhole } from 'lucide-react';
import { api } from '../lib/api';

function fmtCommentTime(c) {
  if (c.timeStr) return c.timeStr;
  const t = Number(c.time) || 0;
  if (!t) return '';
  try {
    const d = new Date(t > 1e12 ? t : t * 1000);
    return `${d.getMonth() + 1}月${d.getDate()}日`;
  } catch { return ''; }
}

export default function CommentsModal({ track, state, onClose, onOpenAuth }) {
  const [sort, setSort] = useState('new');
  const [comments, setComments] = useState([]);
  const [total, setTotal] = useState(0);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [pageBusy, setPageBusy] = useState(false);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState('');
  const [loadFailed, setLoadFailed] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const aliveRef = useRef(true);
  const offsetRef = useRef(0);
  const postRetryRef = useRef({ text: '', left: 0 });
  const noticeTimer = useRef(null);

  function flash(msg) {
    setNotice(msg || '');
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    if (msg) noticeTimer.current = setTimeout(() => setNotice(''), 4000);
  }

  const isNe = track?.source === 'netease';
  const connectedNe = !!state?.sources?.netease?.connected;
  const connectedQq = !!state?.sources?.qq?.connected;
  const blockedQQ = !isNe && !connectedQq;

  useEffect(() => {
    aliveRef.current = true;
    return () => { aliveRef.current = false; if (noticeTimer.current) clearTimeout(noticeTimer.current); };
  }, []);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose && onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    if (!track) return;
    if (blockedQQ) { setLoading(false); setComments([]); setTotal(0); setMore(false); return; }
    let alive = true;
    setLoading(true); setError(''); setComments([]); setTotal(0); setMore(false); setLoadFailed(false);
    offsetRef.current = 0;
    api.comments(track, sort, 0, 20).then(r => {
      if (!alive) return;
      if (postRetryRef.current.left > 0) {
        const want = postRetryRef.current.text;
        const found = (r.comments || []).some(c => String(c.content || '').includes(want));
        if (found) postRetryRef.current.left = 0;
        else {
          postRetryRef.current.left -= 1;
          if (postRetryRef.current.left > 0) window.setTimeout(() => { if (alive) setReloadKey(n => n + 1); }, 900);
        }
      }
      setComments(r.comments || []);
      setTotal(Number(r.total) || 0);
      setMore(!!r.more);
      offsetRef.current = (r.comments || []).length;
      setLoading(false);
    }).catch(e => {
      if (!alive) return;
      setError(e.message || '评论加载失败');
      setLoading(false);
    });
    return () => { alive = false; };
  }, [track, sort, blockedQQ, reloadKey]);

  const loadMore = useCallback(async () => {
    if (pageBusy || !more || !track) return;
    setPageBusy(true);
    try {
      const offset = offsetRef.current;
      const r = await api.comments(track, sort, offset, 20);
      const incomingRaw = r.comments || [];
      offsetRef.current = offset + incomingRaw.length;
      const seen = new Set(comments.map(c => c.id));
      const add = incomingRaw.filter(c => !seen.has(c.id));
      setComments(prev => {
        const have = new Set(prev.map(c => c.id));
        return [...prev, ...incomingRaw.filter(c => !have.has(c.id))];
      });
      setTotal(Number(r.total) || total);
      setMore(!!r.more && add.length > 0);
      setLoadFailed(false);
    } catch (e) {
      flash(e.message || '加载更多评论失败');
      setLoadFailed(true);
    } finally { setPageBusy(false); }
  }, [track, sort, comments.length, total, more, pageBusy]);

  useEffect(() => {
    if (loading || error || !more || pageBusy || loadFailed) return undefined;
    const timer = window.setTimeout(() => { loadMore(); }, 480);
    return () => window.clearTimeout(timer);
  }, [loading, error, more, pageBusy, loadFailed, comments.length, sort, loadMore]);

  async function send() {
    const content = text.trim();
    if (!content || sending || !track) return;
    setSending(true); setNotice('');
    try {
      await api.addComment(track, content);
      postRetryRef.current = { text: content, left: 4 };
      setText('');
      setSort('new');
      flash('评论已发布 · 正在展示最新评论');
      setReloadKey(n => n + 1);
    } catch (e) {
      flash(e.message || '评论发送失败');
    } finally { setSending(false); }
  }

  if (!track) return null;

  return (
    <div
      className="comments-backdrop"
      role="presentation"
      onMouseDown={e => { if (e.target === e.currentTarget) onClose && onClose(); }}
    >
      <section className="comments-modal" role="dialog" aria-modal="true" aria-label="歌曲评论">
        <header className="comments-head">
          <div className="comments-head-copy">
            <span className="eyebrow"><span className="eyebrow-pulse" /> COMMENTS · 网易云评论</span>
            <h2>评论{total > 0 ? ` · ${total}` : ''}</h2>
            <p>{track.title}{track.artistText ? ` · ${track.artistText}` : ''}</p>
          </div>
          <button type="button" className="comments-close" onClick={onClose} aria-label="关闭评论"><X size={20} /></button>
        </header>

        {blockedQQ ? (
          <div className="comments-gate">
            <LockKeyhole size={34} />
            <h3>登录 QQ 音乐后查看评论</h3>
            <p>QQ 音乐评论仅在连接 QQ 音乐账号后可查看；当前版本只读，不能发评论。</p>
            <button type="button" className="primary-btn" onClick={() => onOpenAuth && onOpenAuth('qq')}>去登录 QQ 音乐</button>
          </div>
        ) : (
          <>
            <div className="comments-tabs">
              <button type="button" className={sort === 'hot' ? 'is-active' : ''} onClick={() => setSort('hot')}>最热</button>
              <button type="button" className={sort === 'new' ? 'is-active' : ''} onClick={() => setSort('new')}>最新</button>
              <span>{isNe ? '网易云音乐' : 'QQ 音乐 · 只读'}</span>
            </div>

            {notice && <div className="comments-notice">{notice}</div>}

            <div className="comments-scroll">
              {loading && <div className="comments-empty"><span className="mini-loader" /> 正在加载评论…</div>}
              {!loading && error && (
                <div className="comments-empty">
                  {error}
                  <button type="button" className="inline-link" onClick={() => setReloadKey(n => n + 1)}><RefreshCw size={12} /> 重试</button>
                </div>
              )}
              {!loading && !error && comments.length === 0 && (
                <div className="comments-empty"><MessageCircle size={28} /> 还没有评论{isNe ? '，来抢沙发吧' : ''}</div>
              )}
              {!loading && !error && comments.map(c => (
                <article className="comments-item" key={c.id}>
                  <div className="comments-avatar">
                    {c.avatar ? <img src={c.avatar} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <span>{(c.nickname || '评')[0]}</span>}
                  </div>
                  <div className="comments-body">
                    <div className="comments-meta-head">
                      <strong>{c.nickname || '云村村民'}</strong>
                      <span>{fmtCommentTime(c)}</span>
                    </div>
                    {c.beReplied && c.beReplied.length > 0 && (
                      <div className="comments-quote">回复 @{c.beReplied[0].nickname || ''}：{c.beReplied[0].content || ''}</div>
                    )}
                    <p className="comments-content">{c.content}</p>
                    <div className="comments-meta">
                      {c.location ? <span>{c.location}</span> : null}
                      <span><Heart size={12} /> {c.likedCount || 0}</span>
                      {c.replyCount > 0 ? <span>回复 {c.replyCount}</span> : null}
                    </div>
                  </div>
                </article>
              ))}
              {!loading && !error && more && (
                <button type="button" className="comments-more" onClick={() => { if (loadFailed) setLoadFailed(false); loadMore(); }} disabled={pageBusy}>
                  {pageBusy ? '正在加载…' : loadFailed ? '重试继续加载' : '继续加载评论'}
                </button>
              )}
            </div>

            {isNe ? (
              connectedNe ? (
                <div className="comments-compose">
                  <textarea
                    value={text}
                    onChange={e => setText(e.target.value)}
                    placeholder="说点什么…（网易云音乐评论）"
                    maxLength={1400}
                    rows={2}
                  />
                  <button type="button" className="primary-btn comments-send" onClick={send} disabled={sending || !text.trim()}>
                    <Send size={15} /> {sending ? '发送中…' : '发送'}
                  </button>
                </div>
              ) : (
                <div className="comments-login">
                  登录网易云音乐后可以发表评论
                  <button type="button" className="inline-link" onClick={() => onOpenAuth && onOpenAuth('netease')}>去登录</button>
                </div>
              )
            ) : (
              <div className="comments-login">QQ 音乐评论仅支持查看，当前版本不支持发评论。</div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
