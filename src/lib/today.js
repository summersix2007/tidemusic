import { api } from './api';
import { analyzeLibrary, languageOf, genreOf } from './agent';

/*
 * 今日想听 · 小潮日推 2.0
 * --------------------------------------------------------------------------
 * Two recommendation lanes:
 *   TASTE   60% — familiar profile (artist / language / genre / era) but fresh tracks
 *   EXPLORE 40% — deliberately leaves the comfort zone: new artists, under-heard
 *                 genres and languages. Every day picks different exploration
 *                 themes from the profile's gaps.
 */

export const TODAY_WEIGHTS = Object.freeze({
  artist: 0.22,
  language: 0.18,
  genre: 0.22,
  novelty: 0.18,
  recommendation: 0.14,
  era: 0.06,
});

export const TODAY_BALANCE = Object.freeze({ taste: 6, explore: 4 });

const ALL_GENRES = ['电子', '说唱', '摇滚', '民谣', '爵士/R&B', '古典/器乐', '国风', 'ACG/动漫'];
const ALL_LANGS = ['华语', '欧美', '日语', '韩语'];
const GENRE_QUERY = {
  '电子': '电子 音乐', '说唱': '说唱 嘻哈', '摇滚': '摇滚 乐队', '民谣': '民谣',
  '爵士/R&B': 'R&B 爵士', '古典/器乐': '钢琴 纯音乐', '国风': '国风 古风', 'ACG/动漫': '动漫 主题曲',
};
const LANG_QUERY = {
  '华语': '华语 流行', '欧美': '欧美 流行', '日语': '日语 流行', '韩语': 'K-POP',
};

const norm = s => String(s || '').trim().toLowerCase();

export function todayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function hashString(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(list, rng) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const mediaKey = t => `${norm(t?.title)}|${norm(t?.artists?.[0]?.name || t?.artistText)}`;
const artistNamesOf = t => (Array.isArray(t?.artists) && t.artists.length
  ? t.artists.map(a => a.name).filter(Boolean)
  : String(t?.artistText || '').split(/\s*[/、,&]\s*/).filter(Boolean));

function chooseExploration(analysis, rng) {
  const gp = new Map((analysis.genres || []).map(g => [g.name, g.percent || 0]));
  const lp = new Map((analysis.languages || []).map(l => [l.name, l.percent || 0]));

  // Prefer genres the profile has almost no data for. On our current profile
  // that means picking 2 from the under-25% pool, rotated by the daily seed.
  const lowGenres = ALL_GENRES.filter(g => (gp.get(g) || 0) <= 25);
  const genres = shuffle(lowGenres, rng).slice(0, 2);
  const lowLangs = ALL_LANGS.filter(l => (lp.get(l) || 0) <= 20);
  const languages = shuffle(lowLangs, rng).slice(0, 1);

  const queries = [];
  for (const g of genres) queries.push({ q: GENRE_QUERY[g] || g, kind: 'genre', label: g });
  for (const l of languages) queries.push({ q: LANG_QUERY[l] || l, kind: 'language', label: l });
  return { genres, languages, queries: queries.slice(0, 3) };
}

function langQuery(name) {
  return name === '日语' ? '日语 流行' : name === '欧美' ? 'indie pop' : name === '韩语' ? 'K-POP'
    : name === '纯音乐' ? '纯音乐 钢琴' : '华语 流行';
}

/**
 * Build the full "今日想听" feed.
 * @param {object} library local favorites/history/imports
 * @param {{seed?: number, date?: string, excludeIds?: string[]}} opts
 */
export async function buildTodayFeed(library, opts = {}) {
  const analysis = analyzeLibrary(library);
  if (!analysis.enough && !opts.allowColdStart) {
    throw new Error('本地口味样本还不够：先去听几首歌、点几个红心，或者导入一张歌单吧。');
  }
  const date = opts.date || todayKey();
  const seed = opts.seed || hashString(date) || Date.now();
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
    knownKeys.add(mediaKey(t));
  }

  const exploration = chooseExploration(analysis, rng);
  const topArtists = analysis.topArtists.slice(0, 3);
  const topLang = analysis.languages?.[0]?.name || '华语';
  const topGenre = analysis.genres?.[0]?.name || '流行';
  const warnings = [];

  const artistPromises = topArtists.map(a => api.search(a.name, 'all', 18, 1)
    .then(r => ({ kind: 'artist', key: a.name, ...r }))
    .catch(e => ({ kind: 'artist', key: a.name, error: e.message, items: [] })));
  const tasteQueries = [langQuery(topLang), topGenre !== '流行' ? (GENRE_QUERY[topGenre] || topGenre) : null].filter(Boolean);
  const tastePromises = tasteQueries.map(q => api.search(q, 'all', 12, 1)
    .then(r => ({ kind: 'taste', key: q, ...r }))
    .catch(e => ({ kind: 'taste', key: q, error: e.message, items: [] })));
  const explorePromises = exploration.queries.map(q => api.search(q.q, 'all', 12, 1)
    .then(r => ({ kind: 'explore', key: q.label, ...r }))
    .catch(e => ({ kind: 'explore', key: q.label, error: e.message, items: [] })));
  const recPromises = [
    api.sourceRecs('netease').catch(e => ({ error: e.message, items: [], warnings: [] })),
    api.sourceRecs('qq').catch(e => ({ error: e.message, items: [], warnings: [] })),
  ];

  const [artistRes, tasteRes, exploreRes, recRes] = await Promise.all([
    Promise.all(artistPromises), Promise.all(tastePromises), Promise.all(explorePromises), Promise.all(recPromises),
  ]);
  for (const r of [...artistRes, ...tasteRes, ...exploreRes]) {
    if (r.error) warnings.push(`${r.key}：${r.error}`);
    (r.warnings || []).forEach(w => warnings.push(w.error || w));
  }
  recRes.forEach(r => {
    if (r.error) warnings.push(r.error);
    (r.warnings || []).forEach(w => warnings.push(w.error || w));
  });

  const candidates = new Map();
  const add = (track, flag) => {
    if (!track || !track.id) return;
    if (knownIds.has(track.id) || excludeIds.has(track.id)) return;
    if (knownKeys.has(mediaKey(track))) return;
    let c = candidates.get(track.id);
    if (!c) { c = { track, fromArtist: false, fromTaste: false, fromExplore: false, fromRec: false }; candidates.set(track.id, c); }
    if (flag) c[flag] = true;
  };
  for (const r of artistRes) for (const t of r.items || []) add(t, 'fromArtist');
  for (const r of tasteRes) for (const t of r.items || []) add(t, 'fromTaste');
  for (const r of exploreRes) for (const t of r.items || []) add(t, 'fromExplore');
  for (const r of recRes) for (const t of r.items || []) add(t, 'fromRec');

  if (!candidates.size) {
    throw new Error('今天两边曲库暂时没有找到可用的新歌，可能是网络或登录状态波动。稍后再按「换一批」试试。');
  }

  // ---- score every candidate on both lanes --------------------------------
  const artistPct = new Map(analysis.topArtists.map(a => [norm(a.name), a.share || 0]));
  const langPct = new Map(analysis.languages.map(l => [l.name, l.percent || 0]));
  const genrePct = new Map((analysis.genres || []).map(g => [g.name, g.percent || 0]));
  const topArtistPct = Math.max(1, ...analysis.topArtists.map(a => a.share || 0));
  const topLangPct = Math.max(1, ...analysis.languages.map(l => l.percent || 0));
  const topGenrePct = Math.max(1, ...(analysis.genres || []).map(g => g.percent || 0));
  const exploreGenreSet = new Set(exploration.genres);
  const exploreLangSet = new Set(exploration.languages);

  const scored = [...candidates.values()].map(c => {
    const t = c.track;
    const names = artistNamesOf(t);
    const artist = names[0] || '';
    const artistAff = Math.min(1, Math.max(0, ...names.map(n => artistPct.get(norm(n)) || 0)) / topArtistPct);
    const lang = languageOf(t);
    const langAff = Math.min(1, (langPct.get(lang) || 0) / topLangPct);
    const genre = genreOf(t);
    const genreAff = Math.min(1, (genrePct.get(genre) || 0) / topGenrePct);
    const isNewArtist = artistAff <= 0.001;
    const novelty = isNewArtist ? 1 : 0.25;
    const recAff = c.fromRec ? 1 : c.fromTaste ? 0.70 : c.fromExplore ? 0.60 : 0.45;
    const year = Number(t.year) || 0;
    const era = analysis.avgYear && year ? Math.max(0, 1 - Math.abs(year - analysis.avgYear) / 20) : 0.5;
    const taste = 100 * (
      TODAY_WEIGHTS.artist * artistAff
      + TODAY_WEIGHTS.language * langAff
      + TODAY_WEIGHTS.genre * genreAff
      + TODAY_WEIGHTS.novelty * novelty
      + TODAY_WEIGHTS.recommendation * recAff
      + TODAY_WEIGHTS.era * era
    );
    const underGenre = 1 - genreAff;
    const underLang = 1 - langAff;
    let explore = 100 * (
      0.42 * (isNewArtist ? 1 : 0)
      + 0.26 * underGenre
      + 0.18 * underLang
      + 0.14 * rng()
    );
    if (exploreGenreSet.has(genre)) explore += 18;
    if (exploreLangSet.has(lang)) explore += 25;
    return { c, track: t, artist, artistKey: norm(artist), lang, genre, artistAff, langAff, genreAff, isNewArtist, taste, explore };
  });

  const used = new Set();

  function pick(list, count, maxArtist, maxGenre) {
    const picked = [];
    const ac = new Map(), gc = new Map();
    for (const sc of list) {
      if (picked.length >= count) break;
      const id = sc.track.id;
      if (used.has(id)) continue;
      if ((ac.get(sc.artistKey) || 0) >= maxArtist) continue;
      if ((gc.get(sc.genre) || 0) >= maxGenre) continue;
      picked.push(sc); used.add(id);
      ac.set(sc.artistKey, (ac.get(sc.artistKey) || 0) + 1);
      gc.set(sc.genre, (gc.get(sc.genre) || 0) + 1);
    }
    return picked;
  }

  const tastePool = scored.filter(s => s.taste > 0).sort((a, b) => b.taste - a.taste);
  const explorePool = scored
    .filter(s => s.isNewArtist)
    .sort((a, b) => b.explore - a.explore);
  const familiar = pick(tastePool, TODAY_BALANCE.taste, 1, 3);
  const explorePicked = pick(explorePool, TODAY_BALANCE.explore, 1, 2);
  let recommended = [...familiar, ...explorePicked];
  if (recommended.length < 8) {
    const rest = scored.filter(s => !used.has(s.track.id)).sort((a, b) => Math.max(b.taste, b.explore) - Math.max(a.taste, a.explore));
    for (const sc of rest) {
      if (recommended.length >= Math.min(10, scored.length)) break;
      recommended.push(sc); used.add(sc.track.id);
    }
  }

  function tasteReason(sc) {
    if (sc.artistAff >= 0.35 && sc.artist) return `同频 · 常听「${sc.artist}」的新发现`;
    if (sc.genreAff >= 0.55) return `同频 · 你偏爱的${sc.genre}，换一个声音`;
    if (sc.langAff >= 0.45) return `同频 · 延续你的${sc.lang}主色调`;
    return '同频 · 与最近的循环同频，但还没听过';
  }
  function exploreReason(sc) {
    const bits = [];
    if (sc.genreAff <= 0.3) bits.push(`少听的${sc.genre}`);
    if (sc.langAff <= 0.35) bits.push(`${sc.lang}新声`);
    return `新海域 · ${bits.length ? bits.join(' · ') : '新作者'} · ${sc.artist || '新声音'}`;
  }
  const makeSong = sc => ({
    ...sc.track,
    lane: sc.isNewArtist && !familiar.includes(sc) ? 'explore' : 'taste',
    reason: sc.isNewArtist && !familiar.includes(sc) ? exploreReason(sc) : tasteReason(sc),
    pulse: Math.max(78, Math.min(99, Math.round(78 + (sc.isNewArtist && !familiar.includes(sc) ? sc.explore : sc.taste) * 0.21))),
  });
  const recommendedSongs = recommended.map(makeSong);

  // ---- extra picks so playlists are not just the same short list ----------
  const extraTaste = pick(tastePool, Math.max(0, 8 - familiar.length), 2, 5);
  const extraExplore = pick(explorePool, Math.max(0, 8 - explorePicked.length), 2, 4);
  const dailyNe = recRes[0].items || [];
  const dailyQq = recRes[1].items || [];
  const dailyItems = [...dailyNe, ...dailyQq];

  const playlists = [
    {
      id: `today-mix-${date}`,
      title: '今日想听 · 小潮精选',
      eyebrow: `TODAY MIX · ${recommendedSongs.length} 首`,
      note: '6 首同频新歌 + 4 首新海域：既在你熟悉的潮汐里，也去没去过的地方。',
      tone: 'mix',
      tracks: recommendedSongs,
    },
    {
      id: `today-taste-${date}`,
      title: '同频新歌',
      eyebrow: 'TASTE · 60% 熟悉度',
      note: '沿着你的语言、曲风和年代往前走一步，但每一首都是没听过的新声音。',
      tone: 'taste',
      tracks: [...familiar, ...extraTaste].map(makeSong),
    },
    {
      id: `today-explore-${date}`,
      title: '新海域',
      eyebrow: 'EXPLORE · 40% 新领域',
      note: `离开常听名单：新作者 + 少听的${exploration.genres.join('、') || '曲风'}${exploration.languages.length ? ` + ${exploration.languages.join('、')}` : ''}。`,
      tone: 'explore',
      tracks: [...explorePicked, ...extraExplore].map(makeSong),
    },
  ];
  if (dailyItems.length) {
    playlists.push({
      id: `today-daily-${date}`,
      title: '今日日推',
      eyebrow: `DAILY · ${dailyItems.length} 首`,
      note: '网易云 / QQ 音乐每日推荐的原始池，按你登录的账号每天更新。',
      tone: 'daily',
      tracks: dailyItems.slice(0, 12),
    });
  }

  const exploreArtists = [...new Set(recommendedSongs.filter(t => t.lane === 'explore').map(t => t.artists?.[0]?.name || t.artistText).filter(Boolean))];
  return {
    date,
    seed,
    generatedAt: Date.now(),
    coldStart: !analysis.enough,
    analysis,
    weights: TODAY_WEIGHTS,
    balance: TODAY_BALANCE,
    exploration,
    daily: {
      netease: { items: dailyNe, warnings: recRes[0].warnings || [] },
      qq: { items: dailyQq, warnings: recRes[1].warnings || [] },
    },
    recommendedSongs,
    playlists,
    explorationNewArtists: exploreArtists,
    warnings: [...new Set(warnings)].slice(0, 6),
  };
}
