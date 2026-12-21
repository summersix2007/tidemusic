import React, { useCallback, useEffect, useRef, useState } from 'react';

export default function SplashScreen({ appearance, onDone }) {
  const duration = Math.max(800, Math.round((Number(appearance?.splashSeconds) || 2.2) * 1000));
  const [leaving, setLeaving] = useState(false);
  const finishedRef = useRef(false);
  const finish = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    setLeaving(true);
    window.setTimeout(() => onDone && onDone(), 260);
  }, [onDone]);
  useEffect(() => {
    const t = window.setTimeout(finish, duration + 60);
    return () => window.clearTimeout(t);
  }, [finish, duration]);

  const text = appearance?.splashText || '把耳朵交给海风';
  return (
    <section className={`m-splash ${leaving ? 'is-leaving' : ''}`} aria-label="开机画面">
      {appearance?.splashImage ? (
        <img className="m-splash-bg-img" src={appearance.splashImage} alt="" />
      ) : (
        <div className="m-splash-bg" />
      )}
      <div className="m-splash-shade" />
      <div className="m-splash-glow" />

      <div className="m-splash-copy">
        <span className="m-splash-kicker">TIDEMUSIC · PRIVATE TIDE</span>
        <h1>{text}</h1>
        <p>在自己的潮汐里，好好听歌。</p>
      </div>

      <div className="m-splash-brand">
        <img src={appearance?.avatar || '/tide-icon-256.png'} alt="" />
        <div><strong>听潮 TideMusic</strong><span>ON THIS PHONE · v2.3.01</span></div>
      </div>

      <button type="button" className="m-splash-skip" onClick={finish}>跳过</button>
      <div className="m-splash-progress"><i style={{ animationDuration: `${duration}ms` }} /></div>
    </section>
  );
}
