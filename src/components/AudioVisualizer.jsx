import React, { useEffect, useRef } from 'react';
import { getAudioGraph, primeAudioGraph } from '../lib/audioFx';

const BARS = 44;

/**
 * Real-time spectrum for the in-app lyrics page. Audio is relayed through our
 * same-origin /api/audio-proxy, so the AnalyserNode sees the actual signal.
 * If a browser cannot provide Web Audio, a gentle time-based fallback keeps
 * the visual alive.
 */
export default function AudioVisualizer({ audio, isPlaying, active = true }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    if (!active || !audio) return undefined;
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    let graph = getAudioGraph(audio);
    if (isPlaying) graph = primeAudioGraph(audio) || graph;
    const analyser = graph?.analyser || null;
    const freq = analyser ? new Uint8Array(analyser.frequencyBinCount) : null;
    const smooth = new Float32Array(BARS);
    let raf = 0;
    let phase = 0;
    let last = 0;
    let zeroFrames = 0;
    let alive = true;

    function fit() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
      const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return { w: Math.max(1, canvas.clientWidth), h: Math.max(1, canvas.clientHeight) };
    }

    function barPath(x, y, w, h, radius) {
      const r = Math.min(radius, w / 2, h / 2);
      if (typeof ctx.roundRect === 'function') {
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, r);
        ctx.fill();
      } else {
        ctx.fillRect(x, y, w, h);
      }
    }

    function paint(values, { bright = true } = {}) {
      const { w, h } = fit();
      ctx.clearRect(0, 0, w, h);
      const gap = 3;
      const bw = Math.max(2, (w - gap * (BARS - 1)) / BARS);
      const gradient = ctx.createLinearGradient(0, h, 0, 0);
      gradient.addColorStop(0, bright ? 'rgba(70,188,236,.42)' : 'rgba(104,185,224,.22)');
      gradient.addColorStop(0.5, bright ? 'rgba(128,232,255,.8)' : 'rgba(128,232,255,.4)');
      gradient.addColorStop(1, bright ? 'rgba(245,254,255,.98)' : 'rgba(245,254,255,.55)');
      ctx.fillStyle = gradient;
      for (let i = 0; i < BARS; i++) {
        const v = Math.max(0.035, Math.min(1, values[i] || 0));
        const bh = 3 + v * (h - 8);
        const x = i * (bw + gap);
        barPath(x, h - bh, bw, bh, bw / 2);
      }
      // A thin luminous crest on top gives the spectrum a "liquid" silhouette.
      ctx.beginPath();
      for (let i = 0; i < BARS; i++) {
        const v = Math.max(0.035, Math.min(1, values[i] || 0));
        const x = i * (bw + gap) + bw / 2;
        const y = h - (3 + v * (h - 8)) - 2;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = bright ? 'rgba(255,255,255,.5)' : 'rgba(255,255,255,.22)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    function idle() {
      const vals = new Float32Array(BARS);
      for (let i = 0; i < BARS; i++) vals[i] = 0.1 + 0.07 * Math.sin(i * 0.42) ** 2;
      smooth.set(vals);
      paint(vals, { bright: false });
    }

    function synthetic(ts) {
      for (let i = 0; i < BARS; i++) {
        const target = 0.2 + 0.22 * Math.abs(Math.sin(phase * 1.15 + i * 0.37)) + 0.09 * Math.abs(Math.sin(phase * 2.3 + i * 0.17));
        smooth[i] += (target - smooth[i]) * 0.18;
      }
      paint(smooth, { bright: true });
    }

    function frame(ts) {
      if (!alive) return;
      const dt = last ? Math.min(0.05, (ts - last) / 1000) : 0;
      last = ts;
      phase += dt;
      if (analyser && freq) {
        try {
          analyser.getByteFrequencyData(freq);
          let max = 0;
          for (let i = 0; i < freq.length; i++) if (freq[i] > max) max = freq[i];
          if (max < 2) zeroFrames += 1; else zeroFrames = 0;
          if (zeroFrames > 28) {
            synthetic(ts);
          } else {
            const used = Math.floor(freq.length * 0.74);
            for (let i = 0; i < BARS; i++) {
              const idx = Math.min(freq.length - 1, Math.floor(Math.pow(i / BARS, 1.65) * used));
              const target = Math.pow((freq[idx] || 0) / 255, 1.25);
              smooth[i] += (target - smooth[i]) * 0.34;
            }
            paint(smooth, { bright: true });
          }
        } catch {
          synthetic(ts);
        }
      } else {
        synthetic(ts);
      }
      raf = requestAnimationFrame(frame);
    }

    if (isPlaying) {
      last = 0; zeroFrames = 0; phase = 0;
      raf = requestAnimationFrame(frame);
    } else {
      idle();
    }

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
    };
  }, [audio, isPlaying, active]);

  return (
    <div className="lyrics-viz" aria-label="音频可视化">
      <canvas ref={canvasRef} aria-hidden="true" />
      <span className="lyrics-viz-tag"><i /> {isPlaying ? 'LIVE SPECTRUM' : 'AUDIO IDLE'}</span>
    </div>
  );
}
