import React, { useEffect, useRef } from 'react';
import { Search, X, LockKeyhole, Command } from 'lucide-react';

export default function Topbar({ query, onChange, onSubmit, state, searching, avatar }) {
  const inputRef = useRef(null);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
      if (e.key === 'Escape' && document.activeElement === inputRef.current) {
        inputRef.current?.blur();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const connected = (state?.sources?.netease?.connected ? 1 : 0) + (state?.sources?.qq?.connected ? 1 : 0);

  return (
    <header className="topbar">
      <form
        className="search-box"
        role="search"
        onSubmit={(e) => { e.preventDefault(); onSubmit(query); }}
      >
        <Search size={18} className="search-box-icon" />
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => onChange(e.target.value)}
          placeholder="搜遍网易云、QQ 与免费音乐源：歌名、歌手、专辑…"
          aria-label="搜索歌曲"
          spellCheck={false}
          autoComplete="off"
        />
        {query ? (
          <button type="button" className="search-clear" onClick={() => onChange('')} aria-label="清空搜索">
            <X size={15} />
          </button>
        ) : (
          <span className="search-kbd"><Command size={11} /> K</span>
        )}
        {searching && <span className="search-loading"><span className="mini-loader" /></span>}
      </form>

      <div className="topbar-right">
        {avatar ? <img className="topbar-avatar" src={avatar} alt="" referrerPolicy="no-referrer" /> : null}
        <div className="privacy-pill" title="登录态与播放记录只保存在这台电脑">
          <LockKeyhole size={13} />
          <span>本地 · 私密</span>
        </div>
        <div className="sources-pill" title="已连接的音乐源">
          <span className={`tiny-dot ${state?.sources?.netease?.connected ? 'on ne' : ''}`} />
          <span className={`tiny-dot ${state?.sources?.qq?.connected ? 'on qq' : ''}`} />
          <span>{connected}/2 已连接</span>
        </div>
      </div>
    </header>
  );
}
