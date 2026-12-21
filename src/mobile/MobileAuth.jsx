import React, { useCallback, useEffect, useRef, useState } from 'react';
import { X, RefreshCw, ScanLine, CheckCircle2, ShieldCheck, LogOut } from 'lucide-react';
import { api } from '../lib/api';

const QQ_CHANNELS = [
  { id: 'qqmusic', label: 'QQ 音乐', hint: '打开 QQ 音乐 App 扫一扫，使用它当前登录的账号' },
  { id: 'qq', label: '手机 QQ', hint: '打开手机 QQ 扫一扫' },
  { id: 'wechat', label: '微信', hint: '打开微信扫一扫' },
];

const SOURCES = [
  { id: 'netease', label: '网易云音乐' },
  { id: 'qq', label: 'QQ 音乐' },
];

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

export default function MobileAuth({ session, onClose, onAuthorized, onLoggedOut, initialSource = 'netease' }) {
  const [source, setSource] = useState(initialSource === 'qq' ? 'qq' : 'netease');
  const [channel, setChannel] = useState('qqmusic');
  const [qr, setQr] = useState(null);
  const [status, setStatus] = useState('loading');
  const [message, setMessage] = useState('正在准备二维码…');
  const [reload, setReload] = useState(0);
  const [logoutBusy, setLogoutBusy] = useState(false);
  const [logoutError, setLogoutError] = useState('');
  const authFired = useRef(false);

  const isNe = source === 'netease';
  const sourceName = isNe ? '网易云音乐' : 'QQ 音乐';
  const src = session?.sources?.[source] || {};
  const connected = !!src.connected;
  const profile = src.profile || {};

  useEffect(() => {
    if (connected) { setQr(null); return undefined; }
    let cancelled = false;
    authFired.current = false;
    setQr(null);
    setStatus('loading');
    setMessage('正在生成二维码…');
    api.createQr(source, channel).then(r => {
      if (cancelled) return;
      setQr(r);
      setStatus('waiting');
      setMessage(isNe ? '打开网易云音乐 App → 扫一扫' : '用对应的 App 扫一扫');
    }).catch(e => {
      if (cancelled) return;
      setStatus('error');
      setMessage(e.message || '二维码生成失败');
    });
    return () => { cancelled = true; };
  }, [source, channel, reload, connected, isNe]);

  useEffect(() => {
    if (connected || !qr?.key) return undefined;
    let cancelled = false;
    (async () => {
      while (!cancelled) {
        await sleep(1600);
        if (cancelled) return;
        try {
          const r = await api.checkQr(source, qr.key);
          if (cancelled) return;
          if (r.status === 'authorized') {
            setStatus('authorized');
            setMessage('连接成功，正在同步你的歌单…');
            if (!authFired.current) {
              authFired.current = true;
              await sleep(650);
              if (!cancelled) onAuthorized(source);
            }
            return;
          }
          if (r.status === 'scanned') {
            setStatus('scanned');
            setMessage('已扫码，请在手机上确认登录');
          } else if (r.status === 'expired') {
            setStatus('expired');
            setMessage(r.message || '二维码已过期');
            return;
          } else {
            setStatus('waiting');
            setMessage(r.message || (isNe ? '打开网易云音乐 App → 扫一扫' : '用对应的 App 扫一扫'));
          }
        } catch (e) {
          if (cancelled) return;
          setStatus('error');
          setMessage(e.message || '检查扫码状态时出错了');
          return;
        }
      }
    })();
    return () => { cancelled = true; };
  }, [qr, source, connected, onAuthorized, isNe]);

  const refreshQr = useCallback(() => setReload(n => n + 1), []);

  async function logout() {
    if (logoutBusy) return;
    setLogoutBusy(true); setLogoutError('');
    try {
      await api.logout(source);
      onLoggedOut(source);
    } catch (e) {
      setLogoutError(e.message || '退出登录失败');
      setLogoutBusy(false);
    }
  }

  const dead = status === 'expired' || status === 'error';

  return (
    <div className="m-auth-backdrop" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="m-auth" role="dialog" aria-modal="true" aria-label="连接音乐账号">
        <header className="m-auth-top">
          <div>
            <span className="m-kicker">CONNECT · ON THIS PHONE</span>
            <h2>连接音乐账号</h2>
          </div>
          <button type="button" className="m-icon-btn" onClick={onClose} aria-label="关闭登录面板"><X size={20} /></button>
        </header>

        <div className="m-auth-sources">
          {SOURCES.map(s => (
            <button
              key={s.id}
              type="button"
              className={`m-auth-source ${source === s.id ? 'is-active' : ''}`}
              onClick={() => { if (source !== s.id) { setSource(s.id); if (s.id === 'qq') setChannel('qqmusic'); } }}
            >
              <span className={`m-auth-dot ${session?.sources?.[s.id]?.connected ? 'is-on' : ''}`} />
              {s.label}
            </button>
          ))}
        </div>

        {connected ? (
          <div className="m-auth-connected">
            <div className="m-auth-check"><CheckCircle2 size={30} /></div>
            <span className="m-kicker">{isNe ? 'NETEASE' : 'QQ MUSIC'} · CONNECTED</span>
            <h3>{profile.nickname || profile.nick || '已连接'}</h3>
            <p>你的歌单、每日推荐和红心会同步到这台手机上的听潮。</p>
            {logoutError && <div className="m-auth-logout-error">{logoutError}</div>}
            <button type="button" className="m-auth-logout" onClick={logout} disabled={logoutBusy}>
              <LogOut size={15} /> {logoutBusy ? '正在退出…' : `退出 ${sourceName} 登录`}
            </button>
          </div>
        ) : (
          <>
            {!isNe && (
              <>
                <div className="m-auth-channels" role="tablist" aria-label="QQ 扫码方式">
                  {QQ_CHANNELS.map(c => (
                    <button key={c.id} type="button" role="tab" aria-selected={channel === c.id}
                      className={channel === c.id ? 'is-active' : ''}
                      onClick={() => { if (channel !== c.id) setChannel(c.id); }}>{c.label}</button>
                  ))}
                </div>
                <p className="m-auth-channel-hint">{QQ_CHANNELS.find(c => c.id === channel)?.hint}</p>
              </>
            )}

            <div className="m-auth-qr-wrap">
              <div className={`m-auth-qr ${dead ? 'is-dead' : ''}`}>
                {qr?.img
                  ? <img src={qr.img} alt={`${sourceName}登录二维码`} draggable="false" />
                  : <div className="m-auth-qr-placeholder">
                    <ScanLine size={34} />
                    <span>{status === 'loading' ? '生成中…' : '二维码暂不可用'}</span>
                  </div>}
                {dead && (
                  <div className="m-auth-qr-dead">
                    <span>{status === 'expired' ? '二维码已过期' : '加载失败'}</span>
                    <button type="button" onClick={refreshQr}><RefreshCw size={13} /> 换一张</button>
                  </div>
                )}
              </div>
              <div className={`m-auth-status ${status}`}>
                {status === 'authorized' && <CheckCircle2 size={14} />}
                <span>{message}</span>
              </div>
              <button type="button" className="m-auth-refresh" onClick={refreshQr} disabled={status === 'authorized'}>
                <RefreshCw size={13} /> 刷新二维码
              </button>
            </div>

            <p className="m-auth-tip">
              {isNe ? '打开手机上的网易云音乐 → 扫一扫' : '用上面的 App 扫一扫'}
              <br /><span>扫码后请在手机上点「确认登录」</span>
            </p>
            <div className="m-auth-notes">
              <div><ShieldCheck size={13} /> 不保存密码，登录凭据只存在这台手机</div>
              <div><ShieldCheck size={13} /> VIP 权限按你的账号与平台官方规则生效</div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
