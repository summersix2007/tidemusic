import React, { useMemo } from 'react';
import { BarChart3, Clock3, Flame, Headphones, Music2, Play, Sparkles, Waves } from 'lucide-react';
import { Cover, EmptyState } from './common';
import { analyzeLibrary } from '../lib/agent';
import {
  normalizeStats, dateKey, lastNDays, listeningStreak, formatListeningTime, totalListenedTracks,
} from '../lib/stats';

const HOUR_LABELS = ['深夜', '凌晨', '清晨', '上午', '午后', '傍晚', '夜晚'];

function hourPeriod(h) {
  if (h < 2) return '深夜';
  if (h < 6) return '凌晨';
  if (h < 10) return '清晨';
  if (h < 14) return '上午';
  if (h < 18) return '午后';
  if (h < 22) return '傍晚';
  return '夜晚';
}

function topEntries(obj, valueKey, count) {
  return Object.values(obj || {})
    .filter(x => x && (x[valueKey] || 0) > 0)
    .sort((a, b) => b[valueKey] - a[valueKey])
    .slice(0, count);
}

export default function StatsView({ stats: statsRaw, library, onPlayTracks, onNavigate }) {
  const stats = useMemo(() => normalizeStats(statsRaw), [statsRaw]);
  const week = useMemo(() => lastNDays(stats, 7), [stats]);
  const analysis = useMemo(() => analyzeLibrary(library), [library]);
  const topTracks = useMemo(() => topEntries(stats.tracks, 'seconds', 8), [stats]);
  const topArtists = useMemo(() => topEntries(stats.artists, 'seconds', 6), [stats]);
  const weekMax = Math.max(1, ...week.map(d => d.seconds));
  const hourMax = Math.max(1, ...stats.hours);
  const topHour = Math.max(0, ...stats.hours) > 0 ? stats.hours.indexOf(Math.max(...stats.hours)) : null;
  const now = new Date();
  const todayKey = dateKey(now);
  const todaySeconds = stats.days[todayKey]?.seconds || 0;
  const streak = listeningStreak(stats, now);
  const activeDays = Object.values(stats.days).filter(d => (d.seconds || 0) > 0).length;
  const listenedTracks = totalListenedTracks(stats);
  const hasData = stats.totalSeconds > 0 || stats.totalPlays > 0 || listenedTracks > 0;
  const weekSeconds = week.reduce((n, d) => n + d.seconds, 0);
  const avgPerPlay = stats.totalPlays > 0 ? stats.totalSeconds / stats.totalPlays : 0;
  const topArtistMax = Math.max(1, ...topArtists.map(a => a.seconds || 0));
  const tasteLangs = (analysis.languages || []).slice(0, 5);
  const tasteGenres = (analysis.genres || []).filter(g => g.name !== '流行').slice(0, 5);
  const weekLabel = '最近 7 天';

  return (
    <div className="view stats-view">
      <section className="stats-hero">
        <div>
          <div className="eyebrow"><span className="eyebrow-pulse" /> LISTENING REPORT · 听歌报告</div>
          <h1>你的听歌数据</h1>
          <p className="stats-lead">每首歌留下的潮汐，都被这台电脑悄悄记下来。数据只存在本机，不上传。</p>
        </div>
        <button type="button" className="ghost-btn stats-go" onClick={() => onNavigate && onNavigate('today')}>
          <Sparkles size={15} /> 去今日想听
        </button>
      </section>

      {!hasData ? (
        <div className="stats-empty">
          <EmptyState
            icon="wave"
            title="还没有听歌记录"
            action={<button type="button" className="primary-btn small" onClick={() => onNavigate && onNavigate('today')}><Play size={14} /> 去听几首歌</button>}
          >
            打开「今日想听」或任意歌单，播放几首歌后这里就会开始记录你的听歌时长、歌手和节奏。
          </EmptyState>
        </div>
      ) : (
        <>
          <div className="stats-cards">
            <article className="stats-card is-primary">
              <span className="stats-card-icon"><Headphones size={18} /></span>
              <span className="stats-card-label">累计听歌时长</span>
              <strong>{formatListeningTime(stats.totalSeconds, true)}</strong>
              <small>{activeDays} 天有听歌记录</small>
            </article>
            <article className="stats-card">
              <span className="stats-card-icon"><Clock3 size={17} /></span>
              <span className="stats-card-label">今天</span>
              <strong>{todaySeconds > 0 ? formatListeningTime(todaySeconds, true) : '—'}</strong>
              <small>{todaySeconds > 0 ? formatListeningTime(todaySeconds) : '今天还没开始听'}</small>
            </article>
            <article className="stats-card">
              <span className="stats-card-icon"><Flame size={17} /></span>
              <span className="stats-card-label">连续听歌</span>
              <strong>{streak} <em>天</em></strong>
              <small>{streak > 0 ? '别让这片海冷下来' : '今天听一首就重新点亮'}</small>
            </article>
            <article className="stats-card">
              <span className="stats-card-icon"><Play size={17} /></span>
              <span className="stats-card-label">播放次数</span>
              <strong>{stats.totalPlays} <em>次</em></strong>
              <small>{stats.totalPlays > 0 ? (avgPerPlay < 60 ? `平均每次 ${Math.round(avgPerPlay)} 秒` : `平均每次 ${Math.round(avgPerPlay / 60 * 10) / 10} 分钟`) : '还没有播放记录'}</small>
            </article>
            <article className="stats-card">
              <span className="stats-card-icon"><Music2 size={17} /></span>
              <span className="stats-card-label">已听歌曲</span>
              <strong>{listenedTracks} <em>首</em></strong>
              <small>{Object.values(stats.artists).length} 位歌手</small>
            </article>
            <article className="stats-card">
              <span className="stats-card-icon"><BarChart3 size={17} /></span>
              <span className="stats-card-label">近 7 天</span>
              <strong>{weekSeconds > 0 ? formatListeningTime(weekSeconds, true) : '—'}</strong>
              <small>本周的小潮汐</small>
            </article>
          </div>

          <div className="stats-row">
            <section className="stats-panel stats-week-panel">
              <div className="stats-panel-head">
                <h2>{weekLabel}</h2>
                <span>分钟</span>
              </div>
              <div className="stats-week-bars">
                {week.map(d => {
                  const mins = Math.max(0, Math.round(d.seconds / 60));
                  const pct = d.seconds > 0 ? Math.max(8, (d.seconds / weekMax) * 100) : 0;
                  return (
                    <div key={d.key} className="stats-week-col" title={`${d.key} · ${formatListeningTime(d.seconds)}`}>
                      <span className="stats-week-val">{d.seconds > 0 ? (d.seconds < 60 ? '<1' : mins) : ''}</span>
                      <div className="stats-week-track"><i style={{ height: `${pct}%` }} /></div>
                      <span className={`stats-week-label ${d.label === '今天' ? 'is-today' : ''}`}>{d.label}</span>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="stats-panel stats-clock-panel">
              <div className="stats-panel-head">
                <h2>听歌时钟</h2>
                <span>{topHour != null ? `${hourPeriod(topHour)} · ${topHour}:00–${String(topHour + 1).padStart(2, '0')}:00` : '还没有数据'}</span>
              </div>
              <div className="stats-clock-bars">
                {stats.hours.map((v, i) => (
                  <div key={i} className="stats-clock-col" title={`${String(i).padStart(2, '0')}:00 · ${formatListeningTime(v)}`}>
                    <i style={{ height: `${v > 0 ? Math.max(8, (v / hourMax) * 100) : 0}%` }} />
                  </div>
                ))}
              </div>
              <div className="stats-clock-axis"><span>0</span><span>6</span><span>12</span><span>18</span><span>23</span></div>
              {topHour != null && <p className="stats-clock-note">你的耳朵最活跃在 <strong>{hourPeriod(topHour)}</strong>。</p>}
            </section>
          </div>

          <div className="stats-row">
            <section className="stats-panel stats-artist-panel">
              <div className="stats-panel-head">
                <h2>最常听的歌手</h2>
                <span>听歌时长</span>
              </div>
              {topArtists.length > 0 ? (
                <div className="stats-artist-list">
                  {topArtists.map((a, i) => (
                    <div key={a.name} className="stats-artist-row">
                      <span className="stats-artist-index">{String(i + 1).padStart(2, '0')}</span>
                      <div className="stats-artist-main">
                        <div className="stats-artist-top"><strong>{a.name}</strong><span>{formatListeningTime(a.seconds, true)}</span></div>
                        <div className="stats-artist-track"><i style={{ width: `${Math.max(4, (a.seconds / topArtistMax) * 100)}%` }} /></div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : <p className="stats-none">听几首歌后这里会出现你的常听歌手。</p>}
            </section>

            <section className="stats-panel stats-tracks-panel">
              <div className="stats-panel-head">
                <h2>最常听的歌曲</h2>
                <span>点击重播</span>
              </div>
              {topTracks.length > 0 ? (
                <div className="stats-track-list">
                  {topTracks.map((entry, i) => {
                    const t = entry.track;
                    return (
                      <button
                        key={t.id || i}
                        type="button"
                        className="stats-track-row"
                        onClick={() => onPlayTracks && onPlayTracks(topTracks.map(x => x.track), i)}
                        aria-label={`播放 ${t.title} - ${t.artistText}`}
                      >
                        <span className="stats-track-index">{String(i + 1).padStart(2, '0')}</span>
                        <Cover src={t.cover} size={36} rounded={10} alt="" />
                        <span className="stats-track-main">
                          <span className="stats-track-title">{t.title}</span>
                          <span className="stats-track-artist">{t.artistText}</span>
                        </span>
                        <span className="stats-track-time">{formatListeningTime(entry.seconds, true)}</span>
                      </button>
                    );
                  })}
                </div>
              ) : <p className="stats-none">还没有最常听的歌曲。</p>}
            </section>
          </div>

          <section className="stats-panel stats-taste-panel">
            <div className="stats-panel-head">
              <h2>耳朵里的海</h2>
              <span>来自红心 / 历史 / 导入的口味侧写</span>
            </div>
            <div className="stats-taste-grid">
              <div>
                <h3>语言</h3>
                {tasteLangs.length ? tasteLangs.map(l => (
                  <div key={l.name} className="stats-taste-row">
                    <span>{l.name}</span>
                    <div><i style={{ width: `${Math.max(3, l.percent)}%` }} /></div>
                    <em>{Math.round(l.percent)}%</em>
                  </div>
                )) : <p className="stats-none">先去连接音乐源或听几首歌。</p>}
              </div>
              <div>
                <h3>曲风</h3>
                {tasteGenres.length ? tasteGenres.map(g => (
                  <div key={g.name} className="stats-taste-row is-genre">
                    <span>{g.name}</span>
                    <div><i style={{ width: `${Math.max(3, g.percent)}%` }} /></div>
                    <em>{Math.round(g.percent)}%</em>
                  </div>
                )) : <p className="stats-none">多听一些不同曲风的歌，这里会更丰富。</p>}
              </div>
            </div>
          </section>

          <p className="stats-footnote"><Waves size={12} /> 听歌数据从 v1.0.0 开始在本机记录；只存在你的电脑上，可随浏览器数据一起清除。</p>
        </>
      )}
    </div>
  );
}
