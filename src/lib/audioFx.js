/**
 * One Web Audio graph per <audio> element.
 * Audio is played through our same-origin /api/audio-proxy relay so the
 * AnalyserNode can read frequency data without cross-origin silence.
 *
 * Graph: MediaElementSource -> preamp Gain -> 10 Biquad parametric bands -> Analyser -> destination.
 * The graph is built lazily; EQ settings live at module level so a graph
 * created later (e.g. after the first play) already has the chosen curve.
 */
export const EQ_BAND_FREQS = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
export const EQ_TYPE_OPTIONS = [
  { id: 'peaking', label: '峰值' }, { id: 'lowshelf', label: '低架' }, { id: 'highshelf', label: '高架' },
  { id: 'lowpass', label: '低通' }, { id: 'highpass', label: '高通' }, { id: 'notch', label: '陷波' },
];
const EQ_TYPE_IDS = new Set(EQ_TYPE_OPTIONS.map(t => t.id));
export const EQ_PRESETS = [
  { id: 'flat', label: '原声', gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { id: 'pop', label: '流行', gains: [-1, 1, 3, 4, 2, 0, -1, -1, 1, 2] },
  { id: 'rock', label: '摇滚', gains: [4, 3, 2, 0, -1, 1, 2, 3, 4, 4] },
  { id: 'vocal', label: '人声', gains: [-2, -1, 0, 2, 4, 5, 4, 2, 0, -1] },
  { id: 'bass', label: '低音', gains: [6, 5, 4, 2, 0, 0, 0, 0, 0, 0] },
  { id: 'classical', label: '古典', gains: [3, 2, 1, 0, 0, 0, -1, -2, -3, -3] },
  { id: 'night', label: '夜间', gains: [-3, -2, -1, 0, 1, 2, 2, 1, 0, -2] },
];

function clampNumber(v, min, max, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
}
function defaultBand(i, gain = 0) {
  return {
    enabled: true,
    type: i === 0 ? 'lowshelf' : i === EQ_BAND_FREQS.length - 1 ? 'highshelf' : 'peaking',
    freq: EQ_BAND_FREQS[i], gain: clampNumber(gain, -15, 15, 0),
    q: (i === 0 || i === EQ_BAND_FREQS.length - 1) ? 0.7 : 1.1,
  };
}
export function defaultEqFilters(gains) {
  return EQ_BAND_FREQS.map((_, i) => defaultBand(i, gains && gains[i] != null ? gains[i] : 0));
}
export function presetEqFilters(presetId) {
  const p = EQ_PRESETS.find(x => x.id === presetId) || EQ_PRESETS[0];
  return defaultEqFilters(p.gains);
}
export const DEFAULT_EQ = { enabled: true, preset: 'flat', preamp: 0, filters: defaultEqFilters() };

export function normalizeEq(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  let filters;
  if (Array.isArray(src.filters) && src.filters.length) {
    filters = defaultEqFilters().map((d, i) => {
      const f = src.filters[i] && typeof src.filters[i] === 'object' ? src.filters[i] : {};
      return {
        enabled: f.enabled !== false,
        type: EQ_TYPE_IDS.has(f.type) ? f.type : d.type,
        freq: clampNumber(f.freq, 20, 20000, d.freq),
        gain: clampNumber(f.gain, -15, 15, d.gain),
        q: clampNumber(f.q, 0.1, 30, d.q),
      };
    });
  } else if (Array.isArray(src.bands) && src.bands.length) {
    // v2.4 early model (10 gains) -> parametric bands; keeps old saved settings usable.
    filters = defaultEqFilters(src.bands);
  } else {
    filters = defaultEqFilters();
  }
  const preset = EQ_PRESETS.some(p => p.id === src.preset) ? src.preset : 'custom';
  return {
    enabled: src.enabled !== false,
    preset: preset === 'custom' && filters.every(f => !f.enabled || f.gain === 0) ? 'flat' : preset,
    preamp: clampNumber(src.preamp, -12, 12, 0),
    filters,
  };
}

const graphs = new WeakMap();
const allGraphs = new Set();
let eqState = normalizeEq(DEFAULT_EQ);

function applyEqToGraph(graph) {
  if (!graph) return;
  const s = eqState;
  try {
    graph.preamp.gain.value = s.enabled ? Math.pow(10, s.preamp / 20) : 1;
    graph.filters.forEach((f, i) => {
      const b = s.filters[i];
      try {
        if (s.enabled && b && b.enabled) {
          f.type = b.type;
          f.frequency.value = b.freq;
          f.Q.value = b.q;
          f.gain.value = b.gain;
        } else {
          // A zero-gain peaking filter is an exact bypass (gain is ignored by
          // lowpass/highpass/notch, so switching those off must change type).
          f.type = 'peaking';
          f.gain.value = 0;
        }
      } catch {}
    });
  } catch {}
}

/** Configure EQ for existing graphs and all graphs created later. Never creates an audio context. */
export function configureAudioFx(next) {
  eqState = normalizeEq(next);
  for (const graph of allGraphs) applyEqToGraph(graph);
}

export function getAudioGraph(audio) {
  if (!audio) return null;
  const cached = graphs.get(audio);
  if (cached) return cached;
  const Ctor = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
  if (!Ctor) return null;
  let ctx;
  try {
    ctx = new Ctor();
    const source = ctx.createMediaElementSource(audio);
    const preamp = ctx.createGain();
    preamp.gain.value = 1;
    const filters = EQ_BAND_FREQS.map((freq, i) => {
      const f = ctx.createBiquadFilter();
      f.type = i === 0 ? 'lowshelf' : i === EQ_BAND_FREQS.length - 1 ? 'highshelf' : 'peaking';
      f.frequency.value = freq;
      f.Q.value = 1.05;
      f.gain.value = 0;
      return f;
    });
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.82;
    analyser.minDecibels = -82;
    analyser.maxDecibels = -12;
    source.connect(preamp);
    let prev = preamp;
    for (const f of filters) { prev.connect(f); prev = f; }
    prev.connect(analyser);
    analyser.connect(ctx.destination);
    const graph = { ctx, source, preamp, filters, analyser };
    applyEqToGraph(graph);
    graphs.set(audio, graph);
    allGraphs.add(graph);
    return graph;
  } catch {
    try { ctx?.close?.(); } catch {}
    return null;
  }
}

/** Call from a user gesture: creates the graph and resumes a suspended context. */
export function primeAudioGraph(audio) {
  try {
    const graph = getAudioGraph(audio);
    if (graph && graph.ctx.state === 'suspended') graph.ctx.resume().catch(() => {});
    return graph;
  } catch {
    return null;
  }
}

export function recordAudioSample(analyser, out) {
  if (!analyser || !out) return false;
  try { analyser.getByteFrequencyData(out); return true; } catch { return false; }
}

/**
 * Real frequency response (dB) for the curve viewer — uses OfflineAudioContext's
 * Biquad getFrequencyResponse, so the drawn curve matches the DSP coefficients.
 * This is UI-only and only runs when the EQ page is open.
 */
let responseCtx = null;
export function computeEqResponse(eq, count = 161) {
  const s = normalizeEq(eq);
  const freqs = new Float32Array(count);
  for (let i = 0; i < count; i++) freqs[i] = 20 * Math.pow(1000, i / (count - 1));
  let total = new Float32Array(count); total.fill(1);
  let ctx = null;
  try {
    if (!responseCtx) {
      const Offline = typeof window !== 'undefined' && (window.OfflineAudioContext || window.webkitOfflineAudioContext);
      if (Offline) responseCtx = new Offline(1, 1, 44100);
    }
    ctx = responseCtx;
  } catch {}
  if (ctx) {
    for (const b of s.filters) {
      if (!b.enabled) continue;
      try {
        const f = ctx.createBiquadFilter();
        f.type = b.type; f.frequency.value = b.freq; f.Q.value = b.q; f.gain.value = b.gain;
        const mag = new Float32Array(count), phase = new Float32Array(count);
        f.getFrequencyResponse(freqs, mag, phase);
        for (let i = 0; i < count; i++) total[i] *= mag[i];
      } catch {}
    }
  }
  const master = s.enabled ? Math.pow(10, s.preamp / 20) : 1;
  const points = [];
  for (let i = 0; i < count; i++) {
    const db = 20 * Math.log10(Math.max(1e-7, total[i] * master));
    points.push({ freq: freqs[i], db: Math.max(-18, Math.min(18, db)) });
  }
  return points;
}
