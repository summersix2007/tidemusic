import React, { useCallback, useEffect, useRef, useState } from 'react';
import { X, MessageCircle, Send, RefreshCw, Heart, LockKeyhole } from 'lucide-react';
import { api } from '../lib/api';

const PAGE_SIZE = 20;

function fmtCommentTime(c) {
  if (c.timeStr) return c.timeStr;
  const t = Number(c.time) || 0;
  if (!t) return '';
  try {
    const ms = t > 1e12 ? t : t * 1000;
    const d = new Date(ms);
    return `${d.getMonth() + 1}月${d.getDate()}日`;
  } catch { return ''; }
}

function readMode() {
  try { return localStorage.getItem('tide.comments.view.v1') === 'list' ? 'list' : 'swipe'; }
  catch { return 'swipe'; }
}

export default function MobileComments({ track, session, onClose, onOpenAuth, onTotal }) {
  const [sort, setSort] = useState('new');
  const [mode, setModeState] = useState(readMode);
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
  const scrollRef = useRef(null);
  const offsetRef = useRef(0);
  const noticeTimer = useRef(null);
  const postRetryRef = useRef({ text: '', left: 0 });
  const onTotalRef = useRef(onTotal);
  onTotalRef.current = onTotal;
  const flash = useCallback((msg) => {
    setNotice(msg || '');
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    if (msg) noticeTimer.current = setTimeout(() => setNotice(''), 4000);
  }, []);

  const isNe = track.source === 'netease';
  const connectedNe = !!session?.sources?.netease?.connected;
  const connectedQq = !!session?.sources?.qq?.connected;
  const blockedQQ = !isNe && !connectedQq;

  function setMode(v) {
    setModeState(v);
    try { localStorage.setItem('tide.comments.view.v1', v); } catch {}
  }

  useEffect(() => {
    aliveRef.current = true;
    return () => { aliveRef.current = false; if (noticeTimer.current) clearTimeout(noticeTimer.current); };
  }, []);

  useEffect(() => {
    if (blockedQQ) { setLoading(false); setComments([]); setTotal(0); setMore(false); return; }
    let alive = true;
    setLoading(true); setError(''); setComments([]); setTotal(0); setMore(false); setPageBusy(false); setLoadFailed(false);
    offsetRef.current = 0;
    api.comments(track, sort, 0, PAGE_SIZE).then(r => {
      if (!alive) return;
      const n = Number(r.total) || 0;
      if (postRetryRef.current.left > 0) {
        const want = postRetryRef.current.text;
        const found = (r.comments || []).some(c => String(c.content || '').includes(want));
        if (found) {
          postRetryRef.current.left = 0;
        } else {
          postRetryRef.current.left -= 1;
          if (postRetryRef.current.left > 0) {
            window.setTimeout(() => { if (alive) setReloadKey(n => n + 1); }, 900);
          }
        }
      }
      setComments(r.comments || []);
      setTotal(n);
      setMore(!!r.more);
      offsetRef.current = (r.comments || []).length;
      setLoading(false);
      onTotalRef.current && onTotalRef.current(n);
    }).catch(e => {
      if (!alive) return;
      setError(e.message || '评论加载失败');
      setLoading(false);
    });
    return () => { alive = false; };
  }, [track, sort, blockedQQ, reloadKey]);

  useEffect(() => {
    try { scrollRef.current && scrollRef.current.scrollTo({ top: 0 }); } catch {}
  }, [sort, reloadKey, mode]);

  const loadMore = useCallback(async () => {
    if (pageBusy || !more || !track) return;
    setPageBusy(true);
    try {
      const offset = offsetRef.current;
      const r = await api.comments(track, sort, offset, PAGE_SIZE);
      const incomingRaw = r.comments || [];
      offsetRef.current = offset + incomingRaw.length;
      const seen = new Set(comments.map(c => c.id));
      const add = incomingRaw.filter(c => !seen.has(c.id));
      const nextTotal = Number(r.total) || total;
      setComments(prev => {
        const have = new Set(prev.map(c => c.id));
        return [...prev, ...incomingRaw.filter(c => !have.has(c.id))];
      });
      setTotal(nextTotal);
      // If a page adds nothing, stop auto-loading instead of looping forever.
      setMore(!!r.more && add.length > 0);
      setLoadFailed(false);
      onTotalRef.current && onTotalRef.current(nextTotal);
    } catch (e) {
      flash(e.message || '加载更多评论失败');
      setLoadFailed(true);
    } finally { setPageBusy(false); }
  }, [track, sort, comments, total, more, pageBusy]);

  // Keep filling in the background: no need to scroll to the bottom just to fetch a page.
  useEffect(() => {
    if (loading || error || !more || pageBusy || loadFailed) return undefined;
    const timer = window.setTimeout(() => { loadMore(); }, 480);
    return () => window.clearTimeout(timer);
  }, [loading, error, more, pageBusy, loadFailed, comments.length, sort, loadMore]);

  async function send() {
    const content = text.trim();
    if (!content || sending) return;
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

  function changeSort(next) {
    if (next === sort) return;
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    setNotice('');
    setSort(next);
  }

  const shownTotal = total > 0 ? total : comments.length;
  const allLoaded = !loading && !error && !more && comments.length > 0;
  const displayArtist = track.artistText || (track.artists || []).map(a => a && a.name).filter(Boolean).join(' / ') || '';

  return (
    <section className={`m-comments ${mode === 'swipe' ? 'is-swipe-mode' : ''}`} aria-label="歌曲评论">
      <header className="m-comments-top">
        <button type="button" className="m-icon-btn" onClick={onClose} aria-label="关闭评论"><X size={20} /></button>
        <div className="m-comments-title">
          <span className="m-kicker">COMMENTS · 听友共鸣</span>
          <strong>{total > 0 ? `${total} 条评论` : '评论'}</strong>
        </div>
        <span className="m-comments-hero-mark"><Heart size={14} /></span>
      </header>

      <div className="m-comments-trackcard">
        {track.cover
          ? <img src={track.cover} alt="" referrerPolicy="no-referrer" />
          : <span className="m-comments-track-cover"><MessageCircle size={20} /></span>}
        <div className="m-comments-track-copy">
          <small>NOW LISTENING</small>
          <strong>{track.title}</strong>
          {displayArtist ? <span>{displayArtist}</span> : null}
        </div>
        <span className="m-comments-view-badge">{mode === 'swipe' ? '刷评' : '列表'}</span>
      </div>

      {blockedQQ ? (
        <div className="m-comments-gate">
          <LockKeyhole size={28} />
          <h2>登录 QQ 音乐后查看评论</h2>
          <p>QQ 音乐评论仅在连接 QQ 音乐账号后可查看；当前版本只读，不能发评论。</p>
          <button type="button" className="m-today-refresh" onClick={() => onOpenAuth('qq')}>去登录 QQ 音乐</button>
        </div>
      ) : (
        <>
          <div className="m-comments-tabs">
            <button type="button" className={sort === 'hot' ? 'is-active' : ''} onClick={() => changeSort('hot')}>最热</button>
            <button type="button" className={sort === 'new' ? 'is-active' : ''} onClick={() => changeSort('new')}>最新</button>
            <div className="m-comments-mode-switch" aria-label="评论展示方式">
              <button type="button" className={mode === 'list' ? 'is-active' : ''} onClick={() => setMode('list')}>列表</button>
              <button type="button" className={mode === 'swipe' ? 'is-active' : ''} onClick={() => setMode('swipe')}>刷评</button>
            </div>
          </div>

          <div className="m-comments-sortline">
            <span>{isNe ? '网易云音乐' : 'QQ 音乐 · 只读'}</span>
            <span>{comments.length > 0 ? `已加载 ${comments.length} / ${shownTotal}` : (more ? '自动加载中…' : '')}</span>
          </div>

          {notice && <div className="m-comments-notice">{notice}</div>}

          <div ref={scrollRef} className={`m-comments-scroll ${mode === 'swipe' ? 'is-swipe' : ''}`}>
            {loading && (
              <div className="m-comments-loading">
                {[0, 1, 2].map(i => (
                  <div className="m-comment-skeleton" key={i}>
                    <i /><div><b /><span /><span /></div>
                  </div>
                ))}
              </div>
            )}
            {!loading && error && (
              <div className="m-comments-empty">
                {error}
                <button type="button" className="m-link" onClick={() => setReloadKey(n => n + 1)}><RefreshCw size={12} /> 重试</button>
              </div>
            )}
            {!loading && !error && comments.length === 0 && (
              <div className="m-comments-empty"><MessageCircle size={26} /> 还没有评论{isNe ? '，来抢沙发吧' : ''}</div>
            )}
            {!loading && !error && comments.map((c, i) => (
              <article className={`m-comment ${mode === 'swipe' ? 'is-card' : ''}`} key={c.id}>
                {mode === 'swipe' && (
                  <span className="m-comment-index">NO. {String(i + 1).padStart(2, '0')}<i> / {shownTotal || '…'}</i></span>
                )}
                <div className="m-comment-avatar">
                  {c.avatar ? <img src={c.avatar} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <span>{(c.nickname || '评')[0]}</span>}
                </div>
                <div className="m-comment-body">
                  <div className="m-comment-head">
                    <strong>{c.nickname || '云村村民'}</strong>
                    <span>{fmtCommentTime(c)}</span>
                  </div>
                  {c.beReplied && c.beReplied.length > 0 && (
                    <div className="m-comment-quote">回复 @{c.beReplied[0].nickname || ''}：{c.beReplied[0].content || ''}</div>
                  )}
                  <p className="m-comment-content">{c.content}</p>
                  <div className="m-comment-meta">
                    {c.location ? <span>{c.location}</span> : null}
                    <span><Heart size={11} /> {c.likedCount || 0}</span>
                    {c.replyCount > 0 ? <span>回复 {c.replyCount}</span> : null}
                  </div>
                </div>
                {mode === 'swipe' && i === 0 && comments.length > 1 && <span className="m-swipe-hint">上滑，看下一条 ↑</span>}
              </article>
            ))}
            {allLoaded && (total <= 0 || comments.length >= total) && (
              <div className="m-comments-complete">已看完全部 {comments.length} 条评论</div>
            )}
            {allLoaded && total > 0 && comments.length < total && (
              <div className="m-comments-incomplete">
                <span>已显示 {comments.length} / {total} 条{sort === 'hot' ? ' · 热度榜到此为止' : ''}</span>
                {sort !== 'new' && (
                  <button type="button" className="m-link" onClick={() => changeSort('new')}>看最新全部 →</button>
                )}
              </div>
            )}
            {!loading && !error && more && (
              <button type="button" className="m-comments-more" onClick={() => { if (loadFailed) setLoadFailed(false); loadMore(); }} disabled={pageBusy}>
                {pageBusy ? '正在加载下一批…' : loadFailed ? '重试继续加载' : '继续加载评论'}
              </button>
            )}
          </div>

          {isNe ? (
            connectedNe ? (
              <div className="m-comment-compose">
                <textarea
                  value={text}
                  onChange={e => setText(e.target.value)}
                  placeholder="说点什么…（网易云音乐评论）"
                  maxLength={1400}
                  rows={2}
                />
                <button type="button" className="m-comment-send" onClick={send} disabled={sending || !text.trim()}>
                  <Send size={15} /> {sending ? '发送中…' : '发送'}
                </button>
              </div>
            ) : (
              <div className="m-comment-login">
                登录网易云音乐后可以发表评论
                <button type="button" className="m-link" onClick={() => onOpenAuth('netease')}>去登录</button>
              </div>
            )
          ) : (
            <div className="m-comment-login">QQ 音乐评论仅支持查看，当前版本不支持发评论。</div>
          )}
        </>
      )}
    </section>
  );
}
