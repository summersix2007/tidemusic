import React, { useCallback, useEffect, useRef, useState } from 'react';
import { X, RefreshCw, ShieldCheck, ScanLine, CheckCircle2, Smartphone } from 'lucide-react';
import { api } from '../lib/api';

const QQ_CHANNELS = [
  { id: 'qqmusic', label: 'QQ 音乐 App', hint: '使用 QQ 音乐 App 当前登录的账号（推荐）' },
  { id: 'qq', label: '手机 QQ', hint: '打开手机 QQ 扫一扫' },
  { id: 'wechat', label: '微信', hint: '打开微信扫一扫' },
];

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

export default function LoginModal({ source, onClose, onAuthorized }) {
  const [channel, setChannel] = useState('qqmusic');
  const [qr, setQr] = useState(null);
  const [status, setStatus] = useState('loading');
  const [message, setMessage] = useState('正在准备二维码…');
  const [reload, setReload] = useState(0);
  const authFired = useRef(false);

  const isNe = source === 'netease';
  const sourceName = isNe ? '网易云音乐' : 'QQ 音乐';

  useEffect(() => {
    let cancelled = false;
    setQr(null);
    setStatus('loading');
    setMessage('正在生成二维码…');
    authFired.current = false;
    api.createQr(source, channel).then(r => {
      if (cancelled) return;
      setQr(r);
      setStatus('waiting');
      setMessage(isNe ? '打开网易云音乐 App → 扫一扫' : '使用对应的 App 扫一扫');
    }).catch(e => {
      if (cancelled) return;
      setStatus('error');
      setMessage(e.message || '二维码生成失败');
    });
    return () => { cancelled = true; };
  }, [source, channel, reload, isNe]);

  useEffect(() => {
    if (!qr || !qr.key) return;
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
  }, [qr, source, onAuthorized]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const refresh = useCallback(() => setReload(n => n + 1), []);

  const statusIcon = status === 'scanned' ? <Smartphone size={16} />
    : status === 'authorized' ? <CheckCircle2 size={16} /> : <ScanLine size={16} />;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={`连接${sourceName}`} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`login-modal source-${source}`}>
        <button type="button" className="modal-close" onClick={onClose} aria-label="关闭">
          <X size={19} />
        </button>

        <div className="login-left">
          <div className="login-kicker"><span className="kicker-dot" /> CONNECT · {isNe ? 'NETEASE' : 'QQ MUSIC'}</div>
          <h2>连接{sourceName}</h2>
          <p className="login-lead">
            扫一扫，把你的歌单、红心和喜欢带进听潮。
          </p>

          {!isNe && (
            <div className="channel-tabs" role="tablist" aria-label="扫码方式">
              {QQ_CHANNELS.map(c => (
                <button
                  key={c.id}
                  type="button"
                  role="tab"
                  aria-selected={channel === c.id}
                  className={channel === c.id ? 'is-active' : ''}
                  onClick={() => { if (channel !== c.id) setChannel(c.id); }}
                >{c.label}</button>
              ))}
            </div>
          )}
          {!isNe && (
            <p className="channel-hint">
              {QQ_CHANNELS.find(c => c.id === channel)?.hint}
            </p>
          )}

          <div className="login-notes">
            <div><ShieldCheck size={15} /> 不保存你的密码，登录凭据只存在本机</div>
            <div><ShieldCheck size={15} /> 每个人登录自己的账号，VIP 权限按官方规则生效</div>
          </div>
        </div>

        <div className="login-right">
          <div className={`qr-frame ${status === 'expired' || status === 'error' ? 'is-dead' : ''}`}>
            {qr?.img
              ? <img src={qr.img} alt={`${sourceName} 登录二维码`} draggable="false" />
              : (status === 'loading'
                ? <div className="qr-placeholder"><span className="spinner big" /><span>生成中…</span></div>
                : <div className="qr-placeholder"><ScanLine size={40} /><span>二维码暂不可用</span></div>)}
            {(status === 'expired' || status === 'error') && (
              <div className="qr-dead-cover">
                <span>{status === 'expired' ? '二维码已过期' : '加载失败'}</span>
                <button type="button" onClick={refresh}><RefreshCw size={14} /> 换一张</button>
              </div>
            )}
          </div>

          <div className={`qr-status ${status}`}>
            {status === 'loading' ? <span className="mini-loader" /> : statusIcon}
            <span>{message}</span>
            {status === 'expired' && <button type="button" className="inline-link" onClick={refresh}>刷新二维码</button>}
            {status === 'error' && <button type="button" className="inline-link" onClick={refresh}>重试</button>}
          </div>

          <p className="qr-tip">
            {isNe ? '打开手机上的网易云音乐 → 右上角扫一扫' : '二维码过期了，点“换一张”即可'}
            <br />
            <span>扫码后请在手机上点「确认登录」</span>
          </p>
        </div>
      </div>
    </div>
  );
}
