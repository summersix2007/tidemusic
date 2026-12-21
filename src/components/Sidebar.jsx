import React from 'react';
import {
  Waves, Sparkles, LibraryBig, Settings2, QrCode, Check, LogOut, Compass, BarChart3, SlidersHorizontal,
} from 'lucide-react';
import { initials } from '../lib/format';

function BrandMark() {
  return (
    <div className="brand-mark" aria-hidden="true">
      <svg viewBox="0 0 44 44" width="44" height="44">
        <defs>
          <linearGradient id="tideLogoGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#a6f6ff" />
            <stop offset="52%" stopColor="#52c9ff" />
            <stop offset="100%" stopColor="#3c8cff" />
          </linearGradient>
        </defs>
        <path d="M4 23c5-8 9-8 14 0s9 8 14 0 6-6 8-4" fill="none" stroke="url(#tideLogoGrad)" strokeWidth="3.2" strokeLinecap="round" />
        <path d="M6 31c4-5 8-5 12 0s8 5 12 0 5-5 8-3" fill="none" stroke="rgba(125,229,255,.4)" strokeWidth="2.2" strokeLinecap="round" />
        <circle cx="31.5" cy="12.5" r="3.2" fill="#f4fdff" />
      </svg>
    </div>
  );
}

function SourceCard({ source, name, state, onLogin, onLogout, onOpenLibrary }) {
  const connected = !!state?.connected;
  const profile = state?.profile || {};
  const isNe = source === 'netease';
  return (
    <div className={`source-card ${isNe ? 'is-ne' : 'is-qq'} ${connected ? 'is-on' : ''}`}>
      <div className="source-card-head">
        <span className="source-dot" />
        <span className="source-name">{name}</span>
        {connected && (
          <button
            className="source-logout"
            title={`断开 ${name}`}
            aria-label={`断开 ${name}`}
            onClick={(e) => { e.stopPropagation(); onLogout(source); }}
          >
            <LogOut size={13} />
          </button>
        )}
      </div>
      {connected ? (
        <button type="button" className="source-profile" onClick={() => onOpenLibrary && onOpenLibrary()}>
          <span className="source-avatar">
            {profile.avatarUrl
              ? <img src={profile.avatarUrl} alt="" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
              : initials(profile.nickname || name)}
          </span>
          <span className="source-profile-text">
            <strong>{profile.nickname || '已连接'}</strong>
            <small><Check size={11} /> 已连接 · 查看歌单</small>
          </span>
        </button>
      ) : (
        <button type="button" className="source-connect" onClick={() => onLogin(source)}>
          <QrCode size={14} />
          <span>扫码连接</span>
        </button>
      )}
    </div>
  );
}

export default function Sidebar({ view, onNavigate, state, onLogin, onLogout, favoriteCount }) {
  const items = [
    { id: 'home', label: '纯享播放', sub: 'Pure listening', icon: Waves },
    { id: 'today', label: '今日想听', sub: 'Daily picks', icon: Compass },
    { id: 'explore', label: '自由探索', sub: 'Free drift · buoys', icon: Sparkles, accent: true },
    { id: 'library', label: '我的歌单', sub: 'Your collections', icon: LibraryBig },
    { id: 'lab', label: '播放工具', sub: 'EQ · local · free · API', icon: SlidersHorizontal },
    { id: 'stats', label: '听歌数据', sub: 'Listening report', icon: BarChart3 },
  ];
  return (
    <aside className="sidebar">
      <button type="button" className="brand" onClick={() => onNavigate('home')}>
        <BrandMark />
        <span className="brand-copy">
          <strong>听潮</strong>
          <small>TIDEMUSIC</small>
        </span>
      </button>

      <div className="side-label">聆听</div>
      <nav className="side-nav" aria-label="主导航">
        {items.map(it => {
          const Icon = it.icon;
          const active = view === it.id || (it.id === 'library' && (view === 'playlist'));
          return (
            <button
              key={it.id}
              type="button"
              className={`nav-item ${active ? 'is-active' : ''} ${it.accent ? 'is-accent' : ''}`}
              onClick={() => onNavigate(it.id)}
            >
              <span className="nav-icon"><Icon size={19} /></span>
              <span className="nav-copy">
                <span>{it.label}</span>
                <small>{it.sub}</small>
              </span>
              {it.id === 'library' && favoriteCount > 0 && <span className="nav-count">{favoriteCount}</span>}
              {it.accent && <span className="nav-spark" />}
            </button>
          );
        })}
      </nav>

      <div className="side-sep" />
      <div className="side-label">音乐来源 <span className="side-label-note">LINE IN</span></div>
      <div className="source-list">
        <SourceCard
          source="netease" name="网易云音乐" state={state?.sources?.netease}
          onLogin={onLogin} onLogout={onLogout} onOpenLibrary={() => onNavigate('library')}
        />
        <SourceCard
          source="qq" name="QQ 音乐" state={state?.sources?.qq}
          onLogin={onLogin} onLogout={onLogout} onOpenLibrary={() => onNavigate('library')}
        />
      </div>

      <div className="side-grow" />

      <details className={`side-legacy ${view === 'heart' ? 'is-active' : ''}`}>
        <summary>小潮 · 旧心动歌单</summary>
        <div className="side-legacy-body">
          <button type="button" onClick={() => onNavigate('heart')}>打开旧心动歌单</button>
          <button type="button" onClick={() => onNavigate('settings')}>AI 辅助标签设置</button>
        </div>
      </details>

      <div className="side-footer">
        <button type="button" className={`side-small-link ${view === 'settings' ? 'is-active' : ''}`} onClick={() => onNavigate('settings')}>
          <Settings2 size={15} /> 设置与隐私
        </button>
              <span className="side-version">v2.5.0 · 免费源版</span>
      </div>
    </aside>
  );
}
