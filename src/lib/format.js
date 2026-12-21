export function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatDuration(ms) {
  return formatTime((Number(ms) || 0) / 1000);
}

export function sourceLabel(source) {
  return source === 'netease' ? '网易云音乐' : source === 'qq' ? 'QQ 音乐' : source === 'local' ? '本地音乐' : source === 'custom' ? '自接 API' : '音乐';
}

export function sourceShort(source) {
  return source === 'netease' ? '网易云' : source === 'qq' ? 'QQ 音乐' : source === 'local' ? '本地' : source === 'custom' ? '自接' : '';
}

export function sourceHue(source) {
  return source === 'netease' ? 'coral' : 'gold';
}

export function greetingByHour(date = new Date()) {
  const h = date.getHours();
  if (h < 6) return '夜深了';
  if (h < 11) return '早上好';
  if (h < 14) return '中午好';
  if (h < 18) return '下午好';
  return '晚上好';
}

export function timeAgo(ts) {
  if (!ts) return '';
  const sec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (sec < 60) return '刚刚';
  if (sec < 3600) return `${Math.floor(sec / 60)} 分钟前`;
  if (sec < 86400) return `${Math.floor(sec / 3600)} 小时前`;
  if (sec < 86400 * 30) return `${Math.floor(sec / 86400)} 天前`;
  return new Date(ts).toLocaleDateString('zh-CN');
}

export function shortDate(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日`;
}

export function trackSubLine(track) {
  if (!track) return '';
  return [track.artistText, track.album].filter(Boolean).join(' · ');
}

export function sameTrack(a, b) {
  if (!a || !b) return false;
  if (a.id && b.id) return a.id === b.id;
  return a.source === b.source && a.nativeId === b.nativeId;
}

export function initials(name) {
  if (!name) return '听';
  const s = String(name).trim();
  const cjk = s.match(/[\u4e00-\u9fff]/);
  if (cjk) return cjk[0];
  return s.slice(0, 2).toUpperCase();
}

export const QUALITY_OPTIONS = [
  { id: 'standard', label: '标准', short: '128K', hint: '省流 · 基础音质' },
  { id: 'higher', label: '较高', short: '192K', hint: '比标准更细腻' },
  { id: 'exhigh', label: '极高', short: '320K', hint: '高品质 MP3' },
  { id: 'lossless', label: '无损', short: 'FLAC', hint: '无损原声 · 需账号权限' },
  { id: 'hires', label: 'Hi-Res', short: '高解析', hint: '最高可用 · 依歌曲而定' },
];

export function qualityById(id) {
  return QUALITY_OPTIONS.find(q => q.id === id) || QUALITY_OPTIONS[3];
}

/** What the server actually handed us (Netease level name or QQ quality code). */
export function actualQualityLabel(q) {
  const s = String(q || '').toLowerCase();
  if (!s) return '';
  if (/hires|master|jyeffect|sky|ape/.test(s)) return 'Hi-Res';
  if (/lossless|flac/.test(s)) return '无损 FLAC';
  if (/exhigh|320/.test(s)) return '320K';
  if (/higher|192/.test(s)) return '192K';
  if (/standard|128/.test(s)) return '128K';
  return String(q);
}
