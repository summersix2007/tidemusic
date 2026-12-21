import React, { useMemo, useState } from 'react';
import {
  Sparkles, HeartPulse, RefreshCw, Play, Shuffle, BrainCircuit, LockKeyhole,
  Headphones, Heart, Clock3, AudioLines, WandSparkles, ArrowRight, Quote,
} from 'lucide-react';
import { Cover, SourceBadge, PrimaryButton, GhostButton, Spinner } from './common';
import { analyzeLibrary, generateHeartPlaylistSmart } from '../lib/agent';
import { formatTime, timeAgo } from '../lib/format';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const STAGES = [
  '读取红心、歌单与最近播放…',
  '给小潮一点海风，分析你的音乐频率…',
  '穿过网易云与 QQ 音乐的曲库，寻找同频歌曲…',
  '正在把心动排成一张歌单…',
];

function HeartTrackRow({ track, index, active, playing, isFavorite, onPlay, onToggleFavorite }) {
  return (
    <div
      className={`heart-track ${active ? 'is-active' : ''}`}
      role="button"
      tabIndex={0}
      onClick={onPlay}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPlay(); } }}
    >
      <span className="heart-rank">{String(index + 1).padStart(2, '0')}</span>
      <Cover src={track.cover} size={54} rounded={14} alt={track.title} />
      <div className="heart-track-main">
        <div className="heart-track-title-row">
          <span className="heart-track-title">{track.title}</span>
          {track.vip && <span className="vip-tag">VIP</span>}
          <SourceBadge source={track.source} mini />
        </div>
        <div className="heart-track-artist">{track.artistText}{track.album ? ` · ${track.album}` : ''}</div>
        <div className="heart-track-reason"><span className="reason-dot" />{track.reason || '小潮觉得你会喜欢'}</div>
      </div>
      <div className="heart-pulse" title="心动指数：本地 Agent 根据你的口味匹配度计算">
        <HeartPulse size={17} />
        <span>{track.pulse}<small>%</small></span>
      </div>
      <button
        type="button"
        className={`icon-btn heart-btn ${isFavorite ? 'is-liked' : ''}`}
        onClick={(e) => { e.stopPropagation(); onToggleFavorite(track); }}
        aria-label={isFavorite ? '取消喜欢' : '喜欢'}
        title={isFavorite ? '取消喜欢' : '喜欢'}
      ><Heart size={17} fill={isFavorite ? 'currentColor' : 'none'} /></button>
      <button type="button" className="heart-play-btn" onClick={(e) => { e.stopPropagation(); onPlay(); }} aria-label={`播放 ${track.title}`}>
        <Play size={16} fill="currentColor" />
      </button>
    </div>
  );
}

export default function HeartView({
  library, heartData, setHeartData, nowPlaying, isPlaying, aiConfig,
  onPlayTracks, onToggleFavorite, onNavigate, onLogin, notify,
}) {
  const analysis = useMemo(() => analyzeLibrary(library), [library]);
  const [generating, setGenerating] = useState(false);
  const [stage, setStage] = useState('');
  const [error, setError] = useState('');
  const onlineAgentActive = aiConfig?.mode === 'api' && !!aiConfig?.hasKey;

  const favIds = new Set((library.favorites || []).map(t => t.id));
  const showAnalysis = heartData?.analysis || analysis;
  const hasTracks = !!(heartData && heartData.tracks && heartData.tracks.length);
  const sampleLabel = `${analysis.stats.favorites} 首红心 · ${analysis.stats.history} 次播放 · ${analysis.stats.imported} 张导入歌单`;

  async function runGenerate(mode = 'new') {
    if (generating) return;
    setError('');
    if (!analysis.enough) {
      setError('本地口味样本还不够：先去听几首歌、点几个红心，或者导入一张歌单吧。');
      return;
    }
    setGenerating(true);
    let i = 0;
    setStage(STAGES[0]);
    const timer = setInterval(() => { i = (i + 1) % STAGES.length; setStage(STAGES[i]); }, 850);
    try {
      const prevIds = mode === 'more' && heartData?.tracks ? heartData.tracks.map(t => t.id) : [];
      const [result] = await Promise.all([
        generateHeartPlaylistSmart(library, aiConfig, { seed: Date.now(), excludeIds: prevIds }),
        sleep(1800),
      ]);
      setHeartData(result);
      if (notify) notify(
        result.agentMode === 'api'
          ? '联网 Agent 为你生成了一份新的心动歌单'
          : result.aiFallbackFrom === 'api'
            ? '联网 Agent 失败，已自动回退本地算法'
            : '小潮为你生成了一份新的心动歌单',
        result.aiFallbackFrom === 'api' ? 'info' : 'success',
      );
    } catch (e) {
      setError(e.message || '生成心动歌单失败，请稍后再试。');
      if (notify) notify(e.message || '生成心动歌单失败', 'error');
    } finally {
      clearInterval(timer);
      setGenerating(false);
      setStage('');
    }
  }

  function playOneRandom() {
    if (!hasTracks) return;
    const i = Math.floor(Math.random() * heartData.tracks.length);
    onPlayTracks(heartData.tracks, i);
  }

  return (
    <div className="view heart-view">
      <section className="heart-hero">
        <div className="heart-hero-copy">
          <div className="eyebrow"><span className="eyebrow-pulse" /> TIDE AGENT · {onlineAgentActive ? 'ONLINE API' : 'LOCAL TASTE'}</div>
          <h1>心动歌单<em>小潮在听你。</em></h1>
          <p>
            {onlineAgentActive
              ? '小潮会先在本机整理你的口味摘要和候选曲目，再交给你配置的 API 模型挑选、排序，并写下每首歌的心动理由。'
              : '不联网“猜你喜欢”。小潮只在你的电脑上，翻开红心、播放轨迹与导入的歌单，读懂你的口味，再把两座曲库里的同频歌曲送到耳边。'}
          </p>
          <div className="heart-privacy"><LockKeyhole size={14} /> {onlineAgentActive
            ? `联网 Agent · ${aiConfig?.model || 'API'} · 口味摘要会发送到你配置的接口`
            : '本地计算 · 口味与推荐不上传 · 无需 API Key'}</div>
        </div>
        <div className="agent-orb-big" aria-hidden="true">
          <span className="agent-ring a" /><span className="agent-ring b" /><span className="agent-ring c" />
          <div className="agent-core"><Sparkles size={42} /><span>小潮</span><small>TASTE AGENT</small></div>
          <span className="agent-star s1">✦</span><span className="agent-star s2">·</span><span className="agent-star s3">✦</span>
        </div>
      </section>

      <section className="taste-card">
        <div className="taste-head">
          <div>
            <span className="section-kicker">YOUR TASTE PROFILE</span>
            <h2>你的口味侧写</h2>
          </div>
          <span className="taste-sample"><AudioLines size={14} /> {sampleLabel}</span>
        </div>

        {analysis.enough ? (
          <div className="taste-grid">
            <div className="taste-note-col">
              <div className="taste-label"><BrainCircuit size={15} /> 小潮的口味标签</div>
              <div className="taste-labels">
                {showAnalysis.labels?.length ? showAnalysis.labels.map((l, i) => <span className={`taste-label-pill p${i % 4}`} key={l}>{l}</span>)
                  : <span className="taste-label-pill">等你听歌</span>}
              </div>
              <div className="taste-weight-line">
                加权：作者 30% · 语言 20% · 曲风 22% · 新鲜度 12% · 平台推荐 10% · 年代 6% · 每位作者最多 2 首
              </div>
              <div className="taste-artists">
                <div className="taste-small-title">常听歌手</div>
                <div className="taste-artist-list">
                  {(showAnalysis.topArtists || []).slice(0, 5).map((a, i) => (
                    <div className="taste-artist" key={a.name}>
                      <span>{String(i + 1).padStart(2, '0')}</span>
                      <strong>{a.name}</strong>
                      <i><b style={{ width: `${Math.max(12, Math.min(100, a.share * 1.9))}%` }} /></i>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="taste-stats-col">
              <div className="taste-small-title">听得最多的语种</div>
              <div className="lang-bars">
                {(showAnalysis.languages || []).slice(0, 4).map((l, i) => (
                  <div className="lang-row" key={l.name}>
                    <span>{l.name}</span>
                    <i><b className={`lang-${i}`} style={{ width: `${Math.max(4, l.percent)}%` }} /></i>
                    <em>{l.percent}%</em>
                  </div>
                ))}
              </div>
              <div className="taste-habit-row">
                <div><Clock3 size={15} /> {showAnalysis.topTime ? `${showAnalysis.topTime.name} · ${showAnalysis.topTime.hint}` : '再听几首，看看你的听歌时段'}</div>
                <div><Heart size={15} /> {analysis.stats.favorites} 次红心</div>
              </div>
            </div>
          </div>
        ) : (
          <div className="taste-empty">
            <div className="taste-empty-orb"><Headphones size={28} /></div>
            <div>
              <h3>还想再多认识你一点。</h3>
              <p>小潮需要一点本地音乐样本：先在「纯享播放」听几首歌、给喜欢的歌点红心，或者从歌单页导入一张歌单。</p>
            </div>
            <div className="taste-empty-actions">
              <button type="button" className="ghost-btn" onClick={() => onNavigate('home')}><Play size={15} /> 去听歌</button>
              <button type="button" className="ghost-btn" onClick={() => onNavigate('library')}><Heart size={15} /> 导入歌单</button>
              {(analysis.stats.favorites + analysis.stats.history === 0) && <button type="button" className="text-btn" onClick={() => onLogin('netease')}>扫码连接账号 <ArrowRight size={14} /></button>}
            </div>
          </div>
        )}

        {analysis.enough && (
          <div className="taste-action-row">
            <PrimaryButton icon={Sparkles} onClick={() => runGenerate('new')} disabled={generating}>
              {generating ? '小潮正在听…' : hasTracks ? '重新生成心动歌单' : '让小潮生成心动歌单'}
            </PrimaryButton>
            <span className="taste-action-hint">{onlineAgentActive ? `联网 Agent · ${aiConfig?.model || 'API'}` : '本地采样 · 无需登录大模型'}</span>
          </div>
        )}
      </section>

      {generating && (
        <section className="agent-thinking">
          <div className="thinking-spinner"><span /><span /><span /><WandSparkles size={24} /></div>
          <div>
            <h3>小潮正在听你的音乐…</h3>
            <p>{stage}</p>
          </div>
        </section>
      )}

      {error && !generating && (
        <div className="error-banner"><HeartPulse size={16} /> {error}</div>
      )}

      {hasTracks && (
        <section className="heart-result">
          <div className="section-head">
            <div>
              <span className="section-kicker">MADE FOR YOU · {timeAgo(heartData.createdAt)}</span>
              <h2>{heartData.tracks.length} 首，刚好心动</h2>
            </div>
            <div className="section-tools">
              <button type="button" className="text-btn" onClick={() => onPlayTracks(heartData.tracks, 0)}><Play size={13} /> 全部播放</button>
              <button type="button" className="text-btn" onClick={playOneRandom}><Shuffle size={13} /> 随机抽一首</button>
              <button type="button" className="text-btn" onClick={() => runGenerate('more')} disabled={generating}><RefreshCw size={13} /> 换一批</button>
            </div>
          </div>

          {heartData.note && (
            <div className="agent-quote">
              <Quote size={18} />
              <p>{heartData.note}</p>
              <div className="agent-signature"><span className="agent-sign-orb" /> {heartData.agentMode === 'api'
                ? `小潮 · 联网 Agent${heartData.agentModel ? ' · ' + heartData.agentModel : ''}`
                : '小潮 · 本地聆听 Agent'}</div>
            </div>
          )}

          {heartData.warnings?.length > 0 && (
            <div className="soft-warning">有一边曲库这次没有完全回应，小潮用已拿到的候选完成了这次歌单：{heartData.warnings.slice(0, 2).join('；')}</div>
          )}

          <div className="heart-track-list">
            {heartData.tracks.map((track, i) => (
              <HeartTrackRow
                key={track.id}
                track={track}
                index={i}
                active={nowPlaying?.id === track.id}
                playing={isPlaying}
                isFavorite={favIds.has(track.id)}
                onPlay={() => onPlayTracks(heartData.tracks, i)}
                onToggleFavorite={onToggleFavorite}
              />
            ))}
          </div>

          <div className="heart-result-foot">
            <Sparkles size={15} />
            <span>心动指数由小潮在本地依据口味匹配度计算，不是官方榜单分数。换一批会避开上一批曲目。</span>
          </div>
        </section>
      )}

      {!hasTracks && analysis.enough && !generating && (
        <section className="agent-invite">
          <div className="agent-invite-glow" />
          <Sparkles size={22} />
          <div>
            <h3>小潮已经读懂了你的频率，还差一次心动。</h3>
            <p>点上面的「让小潮生成心动歌单」，它会从网易云和 QQ 音乐两边一起找歌，避开你已有的收藏，并给每首歌写一句理由。</p>
          </div>
        </section>
      )}
    </div>
  );
}
