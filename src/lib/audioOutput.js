export function outputSupported() {
  return typeof HTMLMediaElement !== 'undefined' && 'setSinkId' in HTMLMediaElement.prototype;
}

export async function listAudioOutputs() {
  if (!outputSupported()) return [];
  if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return [];
  let all;
  try { all = await navigator.mediaDevices.enumerateDevices(); } catch { return []; }
  const seen = new Set();
  const out = [];
  for (const d of all) {
    if (!d || d.kind !== 'audiooutput' || !d.deviceId) continue;
    if (seen.has(d.deviceId)) continue;
    seen.add(d.deviceId);
    out.push({ deviceId: d.deviceId, label: d.label || '' });
  }
  return out.map((d, i) => ({
    ...d,
    label: d.label || (d.deviceId === 'default' ? '系统默认输出' : `音频输出 ${i + 1}`),
  }));
}

export async function pickAudioOutput() {
  if (!navigator.mediaDevices || typeof navigator.mediaDevices.selectAudioOutput !== 'function') {
    throw new Error('当前 WebView 不支持系统选择器，请从设备列表中选。');
  }
  const d = await navigator.mediaDevices.selectAudioOutput();
  return { deviceId: d.deviceId, label: d.label || '音频输出' };
}
