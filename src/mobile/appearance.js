export const THEMES = [
  { id: 'sea', name: '海风蓝', bg: '#c7e8fb', accent: '#0b9cc9', ink: '#0a3148' },
  { id: 'sakura', name: '樱花粉', bg: '#f8d8e8', accent: '#d36a95', ink: '#402234' },
  { id: 'mint', name: '薄荷青', bg: '#cfeee0', accent: '#17977a', ink: '#103d34' },
  { id: 'sunset', name: '晚霞橙', bg: '#ffe0cf', accent: '#d87845', ink: '#432b24' },
  { id: 'starlight', name: '星夜紫', bg: '#e2dcff', accent: '#8064e2', ink: '#2c2550' },
];

export const LYRIC_FONTS = [
  { id: 'sans', name: '无衬线', sub: 'Manrope · 思源黑体', stack: "'Manrope Variable', 'Noto Sans SC Variable', 'Microsoft YaHei UI', 'Segoe UI', sans-serif" },
  { id: 'serif', name: '宋体', sub: '书卷 · 衬线', stack: "'Songti SC', 'STSong', 'SimSun', 'Noto Serif SC', 'Noto Serif CJK SC', serif" },
  { id: 'kai', name: '楷体', sub: '手写感', stack: "'KaiTi', 'STKaiti', 'Kaiti SC', 'AR PL UKai CN', 'Noto Serif SC', serif" },
  { id: 'round', name: '圆体', sub: '柔和圆润', stack: "'YouYuan', 'Yuanti SC', 'Quicksand', 'Manrope Variable', 'Noto Sans SC Variable', sans-serif" },
];
export function lyricFontInfo(id) {
  return LYRIC_FONTS.find(f => f.id === id) || LYRIC_FONTS[0];
}

export const DEFAULT_APPEARANCE = {
  theme: 'sea',
  avatar: '',
  splashEnabled: true,
  splashSeconds: 2.2,
  splashImage: '',
  splashText: '把耳朵交给海风',
  gradient: 0,
  transparency: 0,
  lyricFont: 'sans',
  flowLight: true,
};

export function normalizeAppearance(raw) {
  const a = raw && typeof raw === 'object' ? raw : {};
  const theme = THEMES.some(t => t.id === a.theme) ? a.theme : 'sea';
  const sec = Number(a.splashSeconds);
  const pct = v => (Number.isFinite(Number(v)) ? Math.max(0, Math.min(100, Number(v))) : 0);
  return {
    ...DEFAULT_APPEARANCE,
    ...a,
    theme,
    avatar: typeof a.avatar === 'string' ? a.avatar : '',
    splashImage: typeof a.splashImage === 'string' ? a.splashImage : '',
    splashText: String(a.splashText == null ? DEFAULT_APPEARANCE.splashText : a.splashText).slice(0, 28) || DEFAULT_APPEARANCE.splashText,
    splashSeconds: Number.isFinite(sec) ? Math.max(0.8, Math.min(4, sec)) : DEFAULT_APPEARANCE.splashSeconds,
    splashEnabled: a.splashEnabled !== false,
    gradient: pct(a.gradient),
    transparency: pct(a.transparency),
    lyricFont: LYRIC_FONTS.some(f => f.id === a.lyricFont) ? a.lyricFont : 'sans',
    flowLight: a.flowLight !== false,
  };
}

export function themeInfo(id) {
  return THEMES.find(t => t.id === id) || THEMES[0];
}

/** Compress a picked image into a data URL that fits comfortably in localStorage. */
export function readImageFile(file, maxSize = 1200, quality = 0.82) {
  return new Promise((resolve, reject) => {
    if (!file || !/^image\//.test(file.type)) { reject(new Error('请选择图片文件')); return; }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('图片读取失败'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('这张图片无法读取'));
      img.onload = () => {
        try {
          const scale = Math.min(1, maxSize / Math.max(img.width || 1, img.height || 1));
          const w = Math.max(1, Math.round((img.width || 1) * scale));
          const h = Math.max(1, Math.round((img.height || 1) * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w; canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', quality));
        } catch (e) { reject(new Error('图片处理失败')); }
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}
