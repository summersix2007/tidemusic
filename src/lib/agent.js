import { api } from './api';

/**
 * 本地“听潮 Agent” —— 不依赖任何大模型或云端 key。
 * It reads only the local library (favorites, recent plays, imported playlists),
 * distills a taste profile, asks both catalogs for candidates, then ranks/scubles locally.
 */

const norm = s => String(s || '').trim().toLowerCase();

const TIME_BUCKETS = [
  { name: '深夜', hint: '0–6 点', start: 0, end: 6 },
  { name: '清晨', hint: '6–10 点', start: 6, end: 10 },
  { name: '白天', hint: '10–18 点', start: 10, end: 18 },
  { name: '夜晚', hint: '18–24 点', start: 18, end: 24 },
];

export function languageOf(track) {
  const s = `${track?.title || ''} ${track?.artistText || (track?.artists || []).map(a => a.name).join(' ')}`;
  if (/[\u3040-\u30ff]/.test(s)) return '日语';
  if (/[\uac00-\ud7af]/.test(s)) return '韩语';
  if (/[\u4e00-\u9fff]/.test(s)) return '华语';
  if (/[A-Za-z]/.test(s)) return '欧美';
  return '纯音乐';
}

const GENRE_RULES = [
  ['电子', /(电子|electro|edm|house|techno|synth|合成器|\bdj\b|remix|dance|club|disco|trance|dubstep|drum.?and.?bass|\bdnb\b)/i],
  ['说唱', /(说唱|嘻哈|hip.?hop|\brap\b|trap|drill|\bbeat\b)/i],
  ['摇滚', /(摇滚|rock|metal|金属|punk|朋克|grunge|britpop|英伦|shoegaze)/i],
  ['民谣', /(民谣|folk|acoustic|木吉他|singer.?songwriter)/i],
  ['爵士/R&B', /(爵士|jazz|blues|蓝调|bossa|swing|soul|放克|funk|r&b|rnb|节奏布鲁斯)/i],
  ['古典/器乐', /(古典|classical|交响|symphony|钢琴|piano|小提琴|violin|大提琴|cello|协奏|concerto|奏鸣|sonata|纯音乐|instrumental|原声|\bost\b|soundtrack|轻音乐|白噪音|lo.?fi|器乐)/i],
  ['国风', /(国风|古风|民乐|古筝|琵琶|二胡|戏腔|戏曲|chinese.?traditional|wuxia)/i],
  ['ACG/动漫', /(动漫|动画|二次元|\bacg\b|anime|游戏音乐|vocaloid|初音|galgame|\bop\b|\bed\b)/i],
];

// A tiny popularity/style prior for well-known artists whose track titles do
// not contain genre words. Text rules below still work for everyone else.
const ARTIST_GENRE_HINTS = [
  [/jamiroquai/i, '爵士/R&B'],
  [/^(mili|h△g|hδg|ヨルシカ|yorushika|orangestar|n-buna|ヨルシカ|花譜|ずっと真夜中でいいのに。|binaria|binaria|dusterbox|chouchou)$/i, 'ACG/动漫'],
  [/^(laura shigihara|binary haze interactive|塞壬唱片|米哈游|hoyo-mix)$/i, 'ACG/动漫'],
  [/^(陈粒|房东的猫|好妹妹|宋冬野|马頔|赵雷|朴树|许巍)$/i, '民谣'],
  [/^(two feet|billie eilish|fkj|odesza|flume|daft punk|justice|bonobo|boards of canada)$/i, '电子'],
  [/^(radiohead|coldplay|muse|green day|linkin park|queen|pink floyd|涅槃|新裤子|万能青年旅店)$/i, '摇滚'],
  [/^(kendrick lamar|kanye west|eminem|drake|childish gambino|jay-z|migos|热狗|gai|派克特)$/i, '说唱'],
  [/^(周杰伦|林俊杰|陈奕迅|陶喆|王力宏|邓紫棋|华晨宇|五月天|s.h.e|she)$/i, '流行'],
];

const GENRE_SEARCH_TERMS = {
  '电子': '电子 音乐', '说唱': '说唱 嘻哈', '摇滚': '摇滚 乐队', '民谣': '民谣',
  '爵士/R&B': 'R&B 爵士', '古典/器乐': '钢琴 纯音乐', '国风': '国风 古风', 'ACG/动漫': '动漫 主题曲',
};

/** Best-effort tag-free genre guess from the track's own text metadata. */
export function genreOf(track) {
  const artistNames = (track?.artists || []).map(a => a.name || '').filter(Boolean);
  if (artistNames.length) {
    for (const [re, g] of ARTIST_GENRE_HINTS) if (artistNames.some(n => re.test(n))) return g;
  } else if (track?.artistText) {
    for (const [re, g] of ARTIST_GENRE_HINTS) if (re.test(track.artistText)) return g;
  }
  const s = [track?.title, track?.album, ...(track?.artists || []).map(a => a.name)].join(' ');
  for (const [name, re] of GENRE_RULES) if (re.test(s)) return name;
  return '流行';
}

export const HEART_WEIGHTS = Object.freeze({
  artist: 0.30,
  language: 0.20,
  genre: 0.22,
  novelty: 0.12,
  recommendation: 0.10,
  era: 0.06,
});

function seededRandom(seed) {
  let a = (Number(seed) || Date.now()) >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleInPlace(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** Distill the local library into a readable taste profile. */
export function analyzeLibrary(library) {
  const lib = library || {};
  const favorites = Array.isArray(lib.favorites) ? lib.favorites : [];
  const history = Array.isArray(lib.history) ? lib.history : [];
  const imported = Array.isArray(lib.imported) ? lib.imported : [];

  const weighted = new Map(); // track id -> { track, weight }
  const add = (track, weight) => {
    if (!track || !track.id || !(weight > 0)) return;
    const prev = weighted.get(track.id);
    if (prev) prev.weight += weight;
    else weighted.set(track.id, { track, weight });
  };

  favorites.forEach(t => add(t, 3));
  const now = Date.now();
  history.slice(0, 300).forEach(h => {
    if (!h || !h.track) return;
    const days = Math.max(0, (now - (h.at || now)) / 86400000);
    if (days > 90) return;
    const decay = Math.max(0.15, Math.exp(-days / 25));
    add(h.track, 0.55 * decay + 0.05);
  });
  imported.forEach(pl => (pl.tracks || []).forEach(t => add(t, 0.12)));

  const trackList = [...weighted.values()];
  const totalWeight = trackList.reduce((n, x) => n + x.weight, 0);

  const artistMap = new Map();
  for (const { track, weight } of trackList) {
    const names = (track.artists || []).map(a => a.name).filter(Boolean);
    for (const rawName of names) {
      const k = norm(rawName);
      const cur = artistMap.get(k) || { name: rawName.trim(), weight: 0 };
      cur.weight += weight;
      artistMap.set(k, cur);
    }
  }
  const topArtists = [...artistMap.values()]
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 6)
    .map(a => ({ ...a, share: totalWeight ? Math.round((a.weight / Math.max(totalWeight, 0.001)) * 100) : 0 }));

  const langMap = new Map();
  for (const { track, weight } of trackList) {
    const lang = languageOf(track);
    langMap.set(lang, (langMap.get(lang) || 0) + weight);
  }
  const langTotal = [...langMap.values()].reduce((a, b) => a + b, 0) || 1;
  const languages = [...langMap.entries()]
    .map(([name, value]) => ({ name, value, percent: Math.round((value / langTotal) * 100) }))
    .sort((a, b) => b.value - a.value);

  const genreMap = new Map();
  for (const { track, weight } of trackList) {
    const g = genreOf(track);
    genreMap.set(g, (genreMap.get(g) || 0) + weight);
  }
  const genreTotal = [...genreMap.values()].reduce((a, b) => a + b, 0) || 1;
  const genres = [...genreMap.entries()]
    .map(([name, value]) => ({ name, value, percent: Math.round((value / genreTotal) * 100) }))
    .sort((a, b) => b.value - a.value);
  let yearSum = 0, yearWeight = 0;
  for (const { track, weight } of trackList) {
    const y = Number(track.year);
    if (y >= 1900 && y <= 2100) { yearSum += y * weight; yearWeight += weight; }
  }
  const avgYear = yearWeight > 0 ? Math.round(yearSum / yearWeight) : null;

  // Listening-time habits from local history only.
  const timeMap = new Map(TIME_BUCKETS.map(b => [b.name, 0]));
  for (const h of history) {
    if (!h || !h.at) continue;
    const hour = new Date(h.at).getHours();
    const bucket = TIME_BUCKETS.find(b => hour >= b.start && hour < b.end);
    if (bucket) timeMap.set(bucket.name, (timeMap.get(bucket.name) || 0) + 1);
  }
  const timeTotal = [...timeMap.values()].reduce((a, b) => a + b, 0);
  const topTimeName = [...timeMap.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  const topTime = timeTotal >= 3 ? TIME_BUCKETS.find(b => b.name === topTimeName) || null : null;

  const sampleCount = weighted.size;
  const enough = sampleCount >= 2 || favorites.length > 0;

  const labels = [];
  if (languages[0] && languages[0].percent >= 40) labels.push(languages[0].name);
  if (genres[0] && genres[0].name !== '流行' && genres[0].percent >= 30) labels.push(`${genres[0].name}耳朵`);
  if (topArtists[0]) labels.push(`常听 ${topArtists[0].name}`);
  if (topTime) labels.push(topTime.name === '深夜' ? '夜航选手' : topTime.name === '夜晚' ? '晚风听众' : topTime.name === '清晨' ? '晨光听众' : '日光浴听众');
  if (favorites.length) labels.push('红心收藏家');

  return {
    enough,
    sampleCount,
    totalWeight,
    topArtists,
    languages,
    genres,
    avgYear,
    weights: HEART_WEIGHTS,
    timeHabits: TIME_BUCKETS.map(b => ({ ...b, value: timeMap.get(b.name) || 0 })),
    topTime,
    stats: {
      favorites: favorites.length,
      history: history.length,
      imported: imported.length,
      artists: artistMap.size,
    },
    labels,
  };
}

function makeNote(analysis) {
  const names = analysis.topArtists.slice(0, 3).map(a => `「${a.name}」`).join('、');
  const lang = analysis.languages[0];
  const genre = analysis.genres?.[0];
  const bits = [];
  if (names) bits.push(`我把你最近的循环翻了一遍：${names}出现得最频繁`);
  if (lang) bits.push(`${lang.name}是这片海域的主色调（${lang.percent}%）`);
  if (genre && genre.name !== '流行' && genre.percent >= 25) bits.push(`曲风偏${genre.name}（${genre.percent}%）`);
  if (analysis.topTime) bits.push(`你最常在${analysis.topTime.name}（${analysis.topTime.hint}）按下播放键`);
  const intro = bits.length ? bits.join('，') + '。' : '我从这片小小的曲库里，读到了你的口味。';
  return `${intro}这次不是只听一个歌手：我按作者 30%、语言 20%、曲风 22%、新鲜度 12%、平台推荐 10%、年代 6% 加权，并给每位作者限额，从两边曲库找了些不同声线的新声音。海风正好，戴上耳机吧。`;
}

function coverCandidateMediaKey(track) {
  return `${norm(track.title)}|${norm(track.artists?.[0]?.name || track.artistText)}`;
}

function makeReasonForArtist(artistName) {
  return `因为你最近常听「${artistName}」，这是从它的声音邻里捞到的`;
}

/**
 * Generate a "心动歌单" locally with weighted taste factors and diversity.
 * Weights: artist 30% · language 20% · genre 22% · novelty 12% · rec 10% · era 6%.
 * A hard per-artist cap (2) keeps one beloved vocalist from owning the playlist.
 * @param {object} library local favorites/history/imports
 * @param {{seed?: number, excludeIds?: string[]}} opts
 */
export async function generateHeartPlaylist(library, opts = {}) {
  const analysis = analyzeLibrary(library);
  if (!analysis.enough) {
    throw new Error('本地口味样本还不够：先去听几首歌、点几个红心，或者导入一张歌单吧。');
  }

  const seed = opts.seed || Date.now();
  const rng = seededRandom(seed);
  const excludeIds = new Set(opts.excludeIds || []);
  const lib = library || {};

  const knownIds = new Set();
  const knownKeys = new Set();
  const knownTracks = [
    ...(lib.favorites || []),
    ...(lib.history || []).map(h => h?.track).filter(Boolean),
    ...((lib.imported || []).flatMap(p => p.tracks || [])),
  ];
  for (const t of knownTracks) {
    if (!t) continue;
    if (t.id) knownIds.add(t.id);
    knownKeys.add(coverCandidateMediaKey(t));
  }

  // ---- candidate gathering -------------------------------------------------
  const warnings = [];
  const topArtists = analysis.topArtists.slice(0, 4);
  const artistSearchPromises = topArtists.map(a =>
    api.search(a.name, 'all', 20, 1)
      .then(r => ({ kind: 'artist', artist: a.name, ...r }))
      .catch(e => ({ kind: 'artist', artist: a.name, error: e.message, items: [] }))
  );
  const topLang = analysis.languages?.[0]?.name || '华语';
  const topGenre = analysis.genres?.[0]?.name || '流行';
  const moodQueries = [
    topLang === '日语' ? '日语 流行'
      : topLang === '欧美' ? 'indie pop'
      : topLang === '韩语' ? 'K-POP'
      : topLang === '纯音乐' ? '纯音乐 钢琴'
      : '华语 流行',
  ];
  if (topGenre && topGenre !== '流行') moodQueries.push(GENRE_SEARCH_TERMS[topGenre] || topGenre);
  const uniqueMoodQueries = [...new Set(moodQueries)].slice(0, 2);
  const tasteSearchPromises = uniqueMoodQueries.map(q =>
    api.search(q, 'all', 15, 1)
      .then(r => ({ kind: 'taste', q, ...r }))
      .catch(e => ({ kind: 'taste', q, error: e.message, items: [] }))
  );
  const recPromises = [
    api.sourceRecs('netease').catch(e => ({ error: e.message, items: [] })),
    api.sourceRecs('qq').catch(e => ({ error: e.message, items: [] })),
  ];
  const [artistSearchResults, tasteSearchResults, recResults] = await Promise.all([
    Promise.all(artistSearchPromises),
    Promise.all(tasteSearchPromises),
    Promise.all(recPromises),
  ]);
  for (const r of [...artistSearchResults, ...tasteSearchResults]) {
    if (r.error) warnings.push(`${r.artist || r.q || '搜索'}：${r.error}`);
    (r.warnings || []).forEach(w => warnings.push(w.error || w));
  }
  recResults.forEach(r => {
    if (r.error) warnings.push(r.error);
    (r.warnings || []).forEach(w => warnings.push(w));
  });

  const candidates = new Map();
  const addCandidate = (track, origin) => {
    if (!track || !track.id) return;
    if (knownIds.has(track.id) || excludeIds.has(track.id)) return;
    if (knownKeys.has(coverCandidateMediaKey(track))) return;
    let c = candidates.get(track.id);
    if (!c) { c = { track, fromArtist: false, fromTaste: false, fromRec: false }; candidates.set(track.id, c); }
    c[origin] = true;
  };
  for (const r of artistSearchResults) for (const t of r.items || []) addCandidate(t, 'fromArtist');
  for (const r of tasteSearchResults) for (const t of r.items || []) addCandidate(t, 'fromTaste');
  for (const r of recResults) for (const t of r.items || []) addCandidate(t, 'fromRec');

  if (candidates.size < 8) {
    const lang = analysis.languages?.[0]?.name || '华语';
    const seedWord = lang === '日语' ? '日语 流行'
      : lang === '欧美' ? 'indie pop'
      : lang === '韩语' ? 'K-POP'
      : '华语 流行';
    try {
      const fb = await api.search(seedWord, 'all', 20, 1);
      for (const track of fb.items || []) addCandidate(track, 'fromTaste');
    } catch (e) { warnings.push(e.message); }
  }
  if (!candidates.size) {
    throw new Error('能读懂你的口味，但两边曲库暂时没有找到可用的新歌。可能是网络或接口波动，稍后再试一次。');
  }

  // ---- weighted scoring -----------------------------------------------------
  const artistPct = new Map(analysis.topArtists.map(a => [norm(a.name), a.share || 0]));
  const langPct = new Map(analysis.languages.map(l => [l.name, l.percent || 0]));
  const genrePct = new Map((analysis.genres || []).map(g => [g.name, g.percent || 0]));
  const topArtistPct = Math.max(1, ...analysis.topArtists.map(a => a.share || 0));
  const topLangPct = Math.max(1, ...analysis.languages.map(l => l.percent || 0));
  const topGenrePct = Math.max(1, ...(analysis.genres || []).map(g => g.percent || 0));

  const artistNamesOf = t => (Array.isArray(t.artists) && t.artists.length
    ? t.artists.map(a => a.name)
    : String(t.artistText || '').split(/\s*[/、,&]\s*/)).filter(Boolean);

  const scored = [...candidates.values()].map(c => {
    const t = c.track;
    const names = artistNamesOf(t);
    const artist = names[0] || '';
    const artistAff = Math.min(1, Math.max(0, ...names.map(n => artistPct.get(norm(n)) || 0)) / topArtistPct);
    const lang = languageOf(t);
    const languageAff = Math.min(1, (langPct.get(lang) || 0) / topLangPct);
    const genre = genreOf(t);
    const genreAff = Math.min(1, (genrePct.get(genre) || 0) / topGenrePct);
    const novelty = artistAff > 0 ? 0.30 : 1;
    const recAff = c.fromRec ? 1 : c.fromTaste ? 0.70 : 0.45;
    const y = Number(t.year) || 0;
    const era = analysis.avgYear && y ? Math.max(0, 1 - Math.abs(y - analysis.avgYear) / 20) : 0.5;
    const base = 100 * (
      HEART_WEIGHTS.artist * artistAff
      + HEART_WEIGHTS.language * languageAff
      + HEART_WEIGHTS.genre * genreAff
      + HEART_WEIGHTS.novelty * novelty
      + HEART_WEIGHTS.recommendation * recAff
      + HEART_WEIGHTS.era * era
    );
    return {
      c, base, artist, artistKey: norm(artist), lang, genre,
      f: { artist: artistAff, language: languageAff, genre: genreAff, novelty, recommendation: recAff, era },
      jitter: (rng() - 0.5) * 5,
    };
  });

  // ---- diversity-constrained greedy selection ------------------------------
  const target = Math.min(12, scored.length);
  const picked = [];
  const used = new Set();
  const aCount = new Map(), lCount = new Map(), gCount = new Map(), sCount = new Map();
  const bump = (m, k) => m.set(k, (m.get(k) || 0) + 1);

  function pickWithCaps(maxArtist, maxLang, maxGenre) {
    while (picked.length < target) {
      let best = null, bestVal = -Infinity;
      for (const sc of scored) {
        const id = sc.c.track.id;
        if (used.has(id)) continue;
        const src = sc.c.track.source || 'netease';
        if (maxArtist && (aCount.get(sc.artistKey) || 0) >= maxArtist) continue;
        if (maxLang && (lCount.get(sc.lang) || 0) >= maxLang) continue;
        if (maxGenre && (gCount.get(sc.genre) || 0) >= maxGenre) continue;
        const penalty = (aCount.get(sc.artistKey) || 0) * 16
          + (lCount.get(sc.lang) || 0) * 2.4
          + (gCount.get(sc.genre) || 0) * 1.2
          + (sCount.get(src) || 0) * 1.5;
        const val = sc.base + sc.jitter - penalty;
        if (val > bestVal) { bestVal = val; best = sc; }
      }
      if (!best) break;
      used.add(best.c.track.id);
      picked.push(best);
      bump(aCount, best.artistKey);
      bump(lCount, best.lang);
      bump(gCount, best.genre);
      bump(sCount, best.c.track.source || 'netease');
    }
  }

  const langCap = Math.max(3, Math.round(target * 0.7));
  const genreCap = Math.max(3, Math.round(target * 0.5));
  pickWithCaps(2, langCap, genreCap);
  if (picked.length < target) pickWithCaps(2, target, target); // relax language/genre, keep artist cap
  if (picked.length < target) pickWithCaps(target, target, target); // last resort

  function makeReason(sc) {
    if (sc.f.artist >= 0.5 && sc.artist) return `常听的「${sc.artist}」——这次从 TA 的另一种声线里捞到这首`;
    if (sc.c.fromRec) return `来自每日推荐，和你最近的${sc.lang}主色调同频`;
    if (sc.genre !== '流行' && sc.f.genre >= 0.35) return `你偏爱的${sc.genre}，换一位音乐人听听`;
    if (sc.f.language >= 0.15) return `延续你的${sc.lang}主色调，换个声音`;
    return '从两座曲库捞起的一枚新鲜贝壳';
  }

  const tracks = picked.map(sc => ({
    ...sc.c.track,
    reason: makeReason(sc),
    pulse: Math.max(78, Math.min(99, Math.round(78 + sc.base * 0.21))),
  }));

  return {
    id: `heart-${Date.now()}`,
    createdAt: Date.now(),
    seed,
    note: makeNote(analysis),
    analysis,
    tracks,
    warnings: [...new Set(warnings)].slice(0, 5),
    sourceRecCount: [...candidates.values()].filter(c => c.fromRec).length,
    weights: HEART_WEIGHTS,
  };
}

function parseAiRecommendation(text) {
  let s = String(text || '').trim();
  s = s.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '');
  const i = s.indexOf('{');
  const j = s.lastIndexOf('}');
  if (i >= 0 && j > i) s = s.slice(i, j + 1);
  return JSON.parse(s);
}

/**
 * Two-mode Agent:
 *  - local (default): original fully-offline algorithm.
 *  - api: the locally-built candidate list is sent to the user's
 *    OpenAI-compatible endpoint for curation + explanations.
 * If the API call fails, fall back to local with a visible warning.
 */
export async function generateHeartPlaylistSmart(library, aiConfig, opts = {}) {
  const local = await generateHeartPlaylist(library, opts);
  if (!aiConfig || aiConfig.mode !== 'api' || !aiConfig.hasKey) {
    return { ...local, agentMode: 'local' };
  }

  const a = local.analysis;
  const taste = {
    topArtists: (a.topArtists || []).slice(0, 8).map(x => ({ name: x.name, share: x.share })),
    languages: (a.languages || []).slice(0, 5),
    genres: (a.genres || []).slice(0, 4),
    avgYear: a.avgYear || null,
    weights: a.weights || HEART_WEIGHTS,
    topTime: a.topTime ? { name: a.topTime.name, hint: a.topTime.hint } : null,
    labels: a.labels || [],
    stats: a.stats,
  };
  const candidates = local.tracks.map((t, i) => ({
    index: i,
    title: t.title,
    artist: t.artistText || (t.artists || []).map(x => x.name).join(' / '),
    album: t.album || '',
    source: t.source,
  }));
  const system = [
    '你是听潮 TideMusic 的聆听 Agent「小潮」，说话简短、温柔、不夸张。',
    '你会收到用户的本地口味摘要和 12 首候选歌曲（带 index）。请从候选中选出 8–12 首组成一张「心动歌单」，可以调整顺序。',
    '必须综合作者、语言、曲风、新鲜度、推荐来源与年代；同一作者最多选 2 首，不要推荐成同一个歌手的专辑列表。',
    '每首必须用对应的 index，不得编造候选以外的歌曲。写出具体的中文推荐理由（每首 ≤ 38 字），并结合口味摘要写一段 60–110 字的 note。',
    'pulse 是 78–99 的心动指数，可据偏好给出。',
    '只输出一个严格 JSON 对象，不要 markdown，不要解释：{"note":"...","picks":[{"index":0,"reason":"...","pulse":92}]}',
  ].join('\n');
  const user = JSON.stringify({ taste, candidates }, null, 0);

  try {
    const r = await api.aiChat({
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      temperature: 0.65,
      maxTokens: 1200,
    });
    const data = parseAiRecommendation(r.content);
    if (!data || !Array.isArray(data.picks)) throw new Error('API 没有返回有效的 picks');
    const seen = new Set();
    const picks = [];
    const apiArtistCount = new Map();
    const overflow = [];
    for (const p of data.picks) {
      const idx = Number(p && (p.index ?? p.i));
      if (!Number.isInteger(idx) || idx < 0 || idx >= local.tracks.length || seen.has(idx)) continue;
      seen.add(idx);
      const base = local.tracks[idx];
      const artistKey = norm((base.artists || [])[0]?.name || base.artistText || '');
      if ((apiArtistCount.get(artistKey) || 0) >= 2) { overflow.push(idx); continue; }
      apiArtistCount.set(artistKey, (apiArtistCount.get(artistKey) || 0) + 1);
      const pulse = Number(p.pulse);
      picks.push({
        ...base,
        reason: String(p.reason || base.reason).trim().slice(0, 120),
        pulse: Number.isFinite(pulse) ? Math.max(78, Math.min(99, Math.round(pulse))) : base.pulse,
      });
    }
    if (picks.length < 6) throw new Error('API 返回的有效推荐太少（' + picks.length + ' 首）');
    // Keep 12 slots: append any local picks the model left out.
    for (let i = 0; i < local.tracks.length && picks.length < local.tracks.length; i++) {
      if (!seen.has(i)) picks.push(local.tracks[i]);
    }
    const note = typeof data.note === 'string' && data.note.trim()
      ? data.note.trim().slice(0, 600)
      : local.note;
    return {
      ...local,
      note,
      tracks: picks,
      agentMode: 'api',
      agentModel: r.model || aiConfig.model || '',
      warnings: local.warnings,
    };
  } catch (e) {
    const msg = e && e.message ? e.message : String(e);
    return {
      ...local,
      agentMode: 'local',
      aiFallbackFrom: 'api',
      aiError: msg,
      warnings: [...new Set([...(local.warnings || []), '联网 Agent 失败，已自动回退本地算法：' + msg])].slice(0, 5),
    };
  }
}
