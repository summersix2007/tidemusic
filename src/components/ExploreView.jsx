import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Search, Music2, Play, RefreshCw, ListMusic, Waves, ArrowLeft, RotateCcw,
  Languages, UserRound, CalendarDays, Globe, Smile, Plus, Minus,
} from 'lucide-react';
import { api } from '../lib/api';
import './explore.css';

// Session memory: switching tabs / views keeps the whole archipelago.
let exploreMemory = { nodes: [], activeId: '', visits: [] };

const EMPTY_TAGS = { genres: [], languages: [], regions: [], moods: [] };
const BRANCH_ICONS = { genre: Music2, language: Languages, artist: UserRound, decade: CalendarDays, region: Globe, mood: Smile };

function decadeOf(year) {
  const y = Number(year);
  if (!Number.isFinite(y) || y < 1900) return '';
  return `${Math.floor(y / 10) * 10}s`;
}
function trackSub(track) {
  return track?.artistText || (track?.artists || []).map(a => a && a.name).filter(Boolean).join(' / ') || '未知歌手';
}
function shortTitle(s, n = 18) {
  const x = String(s || '');
  return x.length > n ? x.slice(0, n - 1) + '…' : x;
}
function makeRoot(track) {
  return { id: track.id, track, x: 0, y: 0, parentId: null, batchId: 'root', order: 0 };
}
function buoysFrom(track, tags) {
  if (!track) return [];
  const out = [];
  const firstArtist = (track.artists || [])[0]?.name || String(track.artistText || '').split(/\s*[/、,&]\s*/)[0];
  const g = (tags?.genres || [])[0];
  const l = (tags?.languages || [])[0];
  const r = (tags?.regions || [])[0];
  const m = (tags?.moods || [])[0];
  const decade = decadeOf(track.year);
  if (g) out.push({ kind: 'genre', value: g, title: '同曲风', valueLabel: g });
  if (l) out.push({ kind: 'language', value: l, title: '同语言', valueLabel: l });
  if (firstArtist) out.push({ kind: 'artist', value: firstArtist, title: '同歌手 / 乐队', valueLabel: firstArtist });
  if (decade) out.push({ kind: 'decade', value: decade, title: '同年代', valueLabel: decade });
  if (r) out.push({ kind: 'region', value: r, title: '同地区', valueLabel: r });
  if (m) out.push({ kind: 'mood', value: m, title: '同情绪', valueLabel: m });
  return out.map(b => ({ ...b, key: `${b.kind}:${b.value}` }));
}

export default function ExploreView({
  current, library, onPlayQueue, notify, onOpenQueue, queueCount = 0, mobile = false,
}) {
  const [nodes, setNodes] = useState(() => {
    if (Array.isArray(exploreMemory.nodes) && exploreMemory.nodes.length) return exploreMemory.nodes;
    return current ? [makeRoot(current)] : [];
  });
  const [activeId, setActiveId] = useState(() => {
    if (Array.isArray(exploreMemory.nodes) && exploreMemory.nodes.length) return exploreMemory.activeId || exploreMemory.nodes[0].id;
    return current ? current.id : '';
  });
  const [visits, setVisits] = useState(() => {
    if (Array.isArray(exploreMemory.nodes) && exploreMemory.nodes.length) {
      return Array.isArray(exploreMemory.visits) && exploreMemory.visits.length ? exploreMemory.visits : [exploreMemory.activeId || exploreMemory.nodes[0].id];
    }
    return current ? [current.id] : [];
  });
  const [showAttrs, setShowAttrs] = useState(true);
  const [tags, setTags] = useState(null);
  const [tagWarning, setTagWarning] = useState('');
  const [tagsLoading, setTagsLoading] = useState(false);
  const [branch, setBranch] = useState(null);
  const [branchLoading, setBranchLoading] = useState(false);
  const [branchError, setBranchError] = useState('');
  const [branchAdded, setBranchAdded] = useState(0);
  const [zoomPct, setZoomPct] = useState(100);
  const [seedQuery, setSeedQuery] = useState('');
  const [seedResults, setSeedResults] = useState([]);
  const [seedLoading, setSeedLoading] = useState(false);
  const [seedError, setSeedError] = useState('');

  const nodesRef = useRef(nodes); nodesRef.current = nodes;
  const activeIdRef = useRef(activeId); activeIdRef.current = activeId;
  const seqRef = useRef(0);
  const canvasRef = useRef(null);
  const worldRef = useRef(null);
  const camRef = useRef({ x: 0, y: 0, k: 1 });
  const camRaf = useRef(0);
  const panRef = useRef(null);
  const suppressClickRef = useRef(false);
  const panMovedRef = useRef(false);

  const activeNode = nodes.find(n => n.id === activeId) || nodes[0] || null;
  exploreMemory = { nodes, activeId: activeNode ? activeNode.id : '', visits };
  const branches = useMemo(() => buoysFrom(activeNode?.track, tags), [activeNode?.id, tags]);
  const visitsView = useMemo(() => visits.map(id => nodes.find(n => n.id === id)).filter(Boolean), [visits, nodes]);
  const hasCurrentDiff = !!current && !!activeNode && current.id !== activeNode.track.id;

  const applyCam = useCallback((announce = false) => {
    const c = camRef.current;
    if (worldRef.current) worldRef.current.style.transform = `translate3d(${c.x}px, ${c.y}px, 0) scale(${c.k})`;
    if (announce) setZoomPct(Math.round(c.k * 100));
  }, []);
  const cancelCamAnim = useCallback(() => {
    if (camRaf.current) { cancelAnimationFrame(camRaf.current); camRaf.current = 0; }
  }, []);
  const animateCam = useCallback((tx, ty, tk = camRef.current.k, dur = 320) => {
    cancelCamAnim();
    const from = { ...camRef.current };
    const t0 = performance.now();
    const step = (now) => {
      const p = Math.min(1, (now - t0) / dur);
      const e = 1 - Math.pow(1 - p, 3);
      camRef.current = { x: from.x + (tx - from.x) * e, y: from.y + (ty - from.y) * e, k: from.k + (tk - from.k) * e };
      applyCam(false);
      if (p < 1) camRaf.current = requestAnimationFrame(step);
      else { camRaf.current = 0; setZoomPct(Math.round(tk * 100)); }
    };
    camRaf.current = requestAnimationFrame(step);
  }, [applyCam, cancelCamAnim]);
  const centerOn = useCallback((x, y, k = camRef.current.k, animate = true) => {
    const tx = -x * k; const ty = -y * k;
    if (animate) animateCam(tx, ty, k, 320);
    else { camRef.current = { x: tx, y: ty, k }; applyCam(true); }
  }, [animateCam, applyCam]);

  // Mount: put the active buoy in the middle of the view.
  useEffect(() => {
    if (activeNode) camRef.current = { x: -activeNode.x, y: -activeNode.y, k: 1 };
    applyCam(true);
    return () => cancelAnimationFrame(camRaf.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!nodes.length && current) {
      const n = makeRoot(current);
      setNodes([n]); setActiveId(n.id); setVisits([n.id]);
    }
  }, [current?.id, nodes.length]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    seqRef.current += 1;
    setBranch(null); setBranchError(''); setBranchAdded(0); setBranchLoading(false);
  }, [activeNode?.id]);

  useEffect(() => {
    if (!activeNode) { setTags(null); setTagWarning(''); return undefined; }
    let alive = true;
    setTags(null); setTagWarning(''); setTagsLoading(true);
    api.exploreTags(activeNode.track).then(r => {
      if (!alive) return;
      setTags(r.tags || EMPTY_TAGS); setTagWarning(r.warning || ''); setTagsLoading(false);
    }).catch(e => {
      if (!alive) return;
      setTags(EMPTY_TAGS); setTagWarning(e.message || '标签暂时不可用'); setTagsLoading(false);
    });
    return () => { alive = false; };
  }, [activeNode?.id]);

  // Wheel zoom needs non-passive listener so the page does not scroll while the camera zooms.
  useEffect(() => {
    const el = canvasRef.current; if (!el) return undefined;
    const onWheel = (e) => {
      e.preventDefault();
      cancelCamAnim();
      const r = el.getBoundingClientRect();
      const px = e.clientX - (r.left + r.width / 2);
      const py = e.clientY - (r.top + r.height / 2);
      const old = camRef.current.k;
      const nk = Math.max(0.3, Math.min(2.4, old * Math.exp(-e.deltaY * 0.0012)));
      if (Math.abs(nk - old) < 0.0001) return;
      camRef.current = { k: nk, x: px - (px - camRef.current.x) * (nk / old), y: py - (py - camRef.current.y) * (nk / old) };
      applyCam(true);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [applyCam, cancelCamAnim]);

  function navByDirection(dir) {
    if (!activeNode || nodes.length < 2) return false;
    let best = null; let bestScore = Infinity;
    for (const n of nodes) {
      if (n.id === activeNode.id) continue;
      const dx = n.x - activeNode.x, dy = n.y - activeNode.y;
      let along = 0, off = 0;
      if (dir === 'left') { along = -dx; off = Math.abs(dy); }
      else if (dir === 'right') { along = dx; off = Math.abs(dy); }
      else if (dir === 'up') { along = -dy; off = Math.abs(dx); }
      else { along = dy; off = Math.abs(dx); }
      if (along <= 2) continue;
      const score = along + off * 2.4;
      if (score < bestScore) { bestScore = score; best = n; }
    }
    if (!best) return false;
    setActiveId(best.id); setShowAttrs(true); setBranch(null); setBranchError(''); setBranchAdded(0);
    pushVisit(best.id);
    centerOn(best.x, best.y, camRef.current.k, true);
    return true;
  }
  function playActiveNode() {
    if (!activeNode) return;
    const g = groupOf(activeNode);
    const idx = Math.max(0, g.findIndex(n => n.id === activeNode.id));
    if (onPlayQueue) onPlayQueue(g.map(n => n.track), idx);
    pushVisit(activeNode.id);
  }
  function escapeExplore() {
    if (branch) closeBranch();
    else if (showAttrs) setShowAttrs(false);
  }

  useEffect(() => {
    const onKey = (e) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      const tag = (e.target && e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.key === 'Enter') {
        if (tag === 'button' || tag === 'a') return;
        e.preventDefault();
        if (!showAttrs) setShowAttrs(true); else playActiveNode();
        return;
      }
      if (e.key === 'Escape') { e.preventDefault(); escapeExplore(); return; }
      const dirs = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };
      if (dirs[e.key]) {
        if (e.shiftKey) {
          const step = 96;
          if (e.key === 'ArrowLeft') camRef.current.x += step;
          else if (e.key === 'ArrowRight') camRef.current.x -= step;
          else if (e.key === 'ArrowUp') camRef.current.y += step;
          else camRef.current.y -= step;
          cancelCamAnim(); applyCam(true);
        } else {
          navByDirection(dirs[e.key]);
          if (e.target && e.target.blur) e.target.blur();
        }
        e.preventDefault();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeNode, nodes, showAttrs, branch, tags, onPlayQueue]); // eslint-disable-line react-hooks/exhaustive-deps

  function zoomBy(f) {
    cancelCamAnim();
    const k0 = camRef.current.k;
    const k1 = Math.max(0.3, Math.min(2.4, k0 * f));
    if (k1 === k0) return;
    const r = k1 / k0;
    camRef.current = { x: camRef.current.x * r, y: camRef.current.y * r, k: k1 };
    applyCam(true);
  }
  function frameNodes(list) {
    if (!list.length || !canvasRef.current) return;
    const r = canvasRef.current.getBoundingClientRect();
    const pad = window.innerWidth < 700 ? 70 : 150;
    const xs = list.map(n => n.x); const ys = list.map(n => n.y);
    const minX = Math.min(...xs) - pad, maxX = Math.max(...xs) + pad;
    const minY = Math.min(...ys) - pad, maxY = Math.max(...ys) + pad;
    const k = Math.max(0.3, Math.min(1.25, Math.min(r.width / Math.max(1, maxX - minX), r.height / Math.max(1, maxY - minY)) * 0.92));
    animateCam(-((minX + maxX) / 2) * k, -((minY + maxY) / 2) * k, k, 380);
  }
  function fitAll() { frameNodes(nodes); }

  function onCanvasPointerDown(e) {
    if (e.button !== 0) return;
    panMovedRef.current = false;
    if (e.target.closest && e.target.closest('button')) return;
    cancelCamAnim();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
    panRef.current = { id: e.pointerId, startX: e.clientX, startY: e.clientY, lastX: e.clientX, lastY: e.clientY, lastT: performance.now(), moved: false, vx: 0, vy: 0 };
  }
  function onCanvasPointerMove(e) {
    const p = panRef.current;
    if (!p || p.id !== e.pointerId) return;
    if (!p.moved && Math.hypot(e.clientX - p.startX, e.clientY - p.startY) < 5) return;
    p.moved = true;
    panMovedRef.current = true;
    const dx = e.clientX - p.lastX, dy = e.clientY - p.lastY;
    const now = performance.now(); const dt = Math.max(1, now - p.lastT);
    p.vx = dx / dt * 16; p.vy = dy / dt * 16;
    p.lastX = e.clientX; p.lastY = e.clientY; p.lastT = now;
    camRef.current.x += dx; camRef.current.y += dy;
    applyCam(false);
  }
  function finishCanvasPan(e) {
    const p = panRef.current;
    if (!p || p.id !== e.pointerId) return;
    panRef.current = null;
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch {}
    if (!p.moved) return;
    if (Math.hypot(p.vx, p.vy) > 0.5) {
      const speed = Math.hypot(p.vx, p.vy);
      const cap = 18;
      let vx = p.vx * Math.min(1, cap / speed), vy = p.vy * Math.min(1, cap / speed);
      let last = performance.now();
      const step = (now) => {
        const dt = Math.min(32, now - last); last = now;
        camRef.current.x += vx * dt / 16; camRef.current.y += vy * dt / 16;
        applyCam(false);
        vx *= Math.pow(0.92, dt / 16); vy *= Math.pow(0.92, dt / 16);
        if (Math.hypot(vx, vy) > 0.3) camRaf.current = requestAnimationFrame(step);
        else camRaf.current = 0;
      };
      camRaf.current = requestAnimationFrame(step);
    }
  }
  function cancelCanvasPan() { panRef.current = null; }

  function onCanvasClick(e) {
    if (e.target.closest && e.target.closest('button')) return;
    if (panMovedRef.current) { panMovedRef.current = false; return; }
    setShowAttrs(false); setBranch(null); setBranchError(''); setBranchAdded(0);
  }

  function pushVisit(id) {
    setVisits(prev => prev[prev.length - 1] === id ? prev : [...prev, id]);
  }
  function groupOf(node) {
    return nodesRef.current.filter(n => n.batchId === node.batchId).sort((a, b) => a.order - b.order);
  }
  function activateNode(node, { play = false, center = true } = {}) {
    setActiveId(node.id);
    setShowAttrs(true); setBranch(null); setBranchError(''); setBranchAdded(0);
    if (play) {
      const g = groupOf(node);
      const idx = Math.max(0, g.findIndex(n => n.id === node.id));
      if (onPlayQueue) onPlayQueue(g.map(n => n.track), idx);
    }
    if (center) centerOn(node.x, node.y, camRef.current.k, true);
  }
  function handleNodeClick(node) {
    if (node.id === activeNode?.id && current?.id === node.track.id) {
      if (showAttrs && !branch) setShowAttrs(false);
      else { setShowAttrs(true); setBranch(null); setBranchError(''); setBranchAdded(0); centerOn(node.x, node.y, camRef.current.k, true); }
      return;
    }
    activateNode(node, { play: true });
    pushVisit(node.id);
  }

  function placeCandidates(parent, items) {
    const compact = window.innerWidth < 700;
    const spread = compact ? 128 : 222;
    const occupied = nodesRef.current.slice();
    const batchId = `b${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`;
    const newNodes = [];
    for (const t of items) {
      if (!t || !t.id || occupied.some(n => n.track.id === t.id)) continue;
      let pos = null;
      for (let ring = 0; ring < 4 && !pos; ring++) {
        const r = spread + ring * spread * 0.85;
        for (let j = 0; j < 6; j++) {
          const ang = ((-90 + j * 60 + ring * 17) * Math.PI) / 180;
          const x = parent.x + Math.cos(ang) * r, y = parent.y + Math.sin(ang) * r;
          if (occupied.every(n => Math.hypot(n.x - x, n.y - y) > (compact ? 82 : 205))) { pos = { x, y }; break; }
        }
      }
      if (!pos) pos = { x: parent.x + (newNodes.length - 2.5) * 150, y: parent.y + (compact ? 240 : 390) };
      const node = { id: t.id, track: t, x: pos.x, y: pos.y, parentId: parent.id, batchId, order: newNodes.length };
      newNodes.push(node); occupied.push(node);
    }
    return newNodes;
  }

  async function loadBranch(b) {
    if (branchLoading || !activeNode) return;
    const seq = ++seqRef.current;
    const parent = activeNode;
    setBranch(b); setBranchLoading(true); setBranchError(''); setBranchAdded(0); setShowAttrs(false);
    try {
      const r = await api.exploreBranch({
        track: parent.track, kind: b.kind, value: b.value, limit: 6, seed: Date.now(),
        exclude: nodesRef.current.map(n => n.track.id),
      });
      if (seq !== seqRef.current) return;
      const items = r.items || [];
      const fresh = placeCandidates(parent, items);
      if (fresh.length) {
        const all = [...nodesRef.current, ...fresh];
        setNodes(all); setBranchAdded(fresh.length);
        if (all.length > 7) frameNodes(all);
        else centerOn(parent.x, parent.y, Math.min(camRef.current.k, 1), true);
      }
      if (r.warning) setTagWarning(r.warning);
      if (!fresh.length) setBranchError(items.length ? '这些浮标已经在这片海上了' : '这片海暂时没有新的同类浮标了');
    } catch (e) {
      if (seq === seqRef.current) setBranchError(e.message || '没有找到新的浮标');
    } finally {
      if (seq === seqRef.current) setBranchLoading(false);
    }
  }
  function closeBranch() {
    setBranch(null); setBranchError(''); setBranchAdded(0);
    setShowAttrs(true);
    if (activeNode) centerOn(activeNode.x, activeNode.y, camRef.current.k, true);
  }

  function followCurrent() {
    if (!current) return;
    let node = nodesRef.current.find(n => n.track.id === current.id);
    if (!node) {
      const parent = activeNode || nodesRef.current[0];
      if (!parent) {
        node = makeRoot(current); setNodes([node]); setVisits([node.id]);
      } else {
        const fresh = placeCandidates(parent, [current]);
        node = fresh[0]; if (node) setNodes(prev => [...prev, node]);
      }
    }
    if (!node) return;
    setActiveId(node.id); setShowAttrs(true); setBranch(null); setBranchError(''); setBranchAdded(0);
    pushVisit(node.id);
    centerOn(node.x, node.y, camRef.current.k, true);
  }
  function goBack() {
    if (visits.length < 2) return;
    const rest = visits.slice(0, -1);
    const target = nodesRef.current.find(n => n.id === rest[rest.length - 1]);
    setVisits(rest);
    if (!target) return;
    setActiveId(target.id); setShowAttrs(true); setBranch(null); setBranchError(''); setBranchAdded(0);
    centerOn(target.x, target.y, camRef.current.k, true);
  }
  function goStart() {
    if (visits.length < 2) return;
    const target = nodesRef.current.find(n => n.id === visits[0]);
    if (!target) return;
    setVisits([target.id]); setActiveId(target.id); setShowAttrs(true); setBranch(null); setBranchError(''); setBranchAdded(0);
    centerOn(target.x, target.y, camRef.current.k, true);
  }
  function jumpVisit(id, i) {
    const target = nodesRef.current.find(n => n.id === id);
    if (!target) return;
    setVisits(visits.slice(0, i + 1)); setActiveId(target.id); setShowAttrs(true); setBranch(null); setBranchError(''); setBranchAdded(0);
    centerOn(target.x, target.y, camRef.current.k, true);
  }

  async function runSeedSearch() {
    const q = seedQuery.trim();
    if (!q || seedLoading) return;
    setSeedLoading(true); setSeedError(''); setSeedResults([]);
    try {
      const r = await api.search(q, 'all', 10, 1);
      setSeedResults(r.items || []);
      if (!(r.items || []).length) setSeedError('两个曲库都暂时没有找到，换个关键词试试。');
    } catch (e) { setSeedError(e.message || '搜索失败'); }
    finally { setSeedLoading(false); }
  }
  function pickSeed(track) {
    if (!track) return;
    const n = makeRoot(track);
    setNodes([n]); setActiveId(n.id); setVisits([n.id]); setShowAttrs(true); setBranch(null); setBranchError('');
    camRef.current = { x: 0, y: 0, k: 1 }; applyCam(true);
    if (onPlayQueue) onPlayQueue([track], 0);
  }

  const favorites = Array.isArray(library?.favorites) ? library.favorites.slice(0, 8) : [];

  if (!nodes.length) {
    return (
      <div className={`explore-view ${mobile ? 'is-mobile' : ''}`}>
        <header className="explore-top">
          <div className="explore-wordmark"><span className="explore-kicker">FREE DRIFT · 自由探索</span><h1>自由探索</h1></div>
        </header>
        <section className="explore-empty">
          <div className="explore-empty-buoy"><Waves size={28} /></div>
          <h2>海面还没有浮标</h2>
          <p>放一首歌进海面。之后可以拖着整片海漫游、缩放，点浮标就展开它的同曲风、同语言、同歌手、同年代… 浮标会一直留在海上。</p>
          <form className="explore-seed-search" onSubmit={e => { e.preventDefault(); runSeedSearch(); }}>
            <Search size={16} />
            <input value={seedQuery} onChange={e => setSeedQuery(e.target.value)} placeholder="搜索歌名或歌手，放进海面…" aria-label="搜索起点歌曲" />
            <button type="submit" disabled={seedLoading}>{seedLoading ? '搜索中…' : '放置浮标'}</button>
          </form>
          {seedError && <p className="explore-error">{seedError}</p>}
          {seedResults.length > 0 && (
            <div className="explore-seed-results">
              {seedResults.map(t => (
                <button type="button" key={t.id} onClick={() => pickSeed(t)} title={`${t.title} · ${trackSub(t)}`}>
                  {t.cover ? <img src={t.cover} alt="" /> : <span className="explore-seed-noimg"><Music2 size={16} /></span>}
                  <span><strong>{shortTitle(t.title, 18)}</strong><small>{shortTitle(trackSub(t), 20)}</small></span>
                </button>
              ))}
            </div>
          )}
          {favorites.length > 0 && (
            <div className="explore-seed-favorites">
              <span className="explore-seed-label">或者从喜欢的歌里挑一颗</span>
              <div>
                {favorites.map(t => (
                  <button type="button" key={t.id} onClick={() => pickSeed(t)} title={`${t.title} · ${trackSub(t)}`}>
                    {t.cover ? <img src={t.cover} alt="" /> : <Music2 size={16} />}{shortTitle(t.title, 12)}
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    );
  }

  return (
    <div className={`explore-view ${mobile ? 'is-mobile' : ''}`}>
      <header className="explore-top">
        <div className="explore-wordmark">
          <span className="explore-kicker">FREE DRIFT · 自由探索</span>
          <h1>自由探索<span>{nodes.length} 枚浮标</span></h1>
        </div>
        <div className="explore-actions">
          <button type="button" onClick={goBack} disabled={visits.length < 2}><ArrowLeft size={13} /> 上一步</button>
          <button type="button" onClick={goStart} disabled={visits.length < 2}><RotateCcw size={13} /> 起点</button>
          {hasCurrentDiff && <button type="button" onClick={followCurrent}><Play size={13} /> 跟随播放</button>}
          {onOpenQueue && <button type="button" onClick={onOpenQueue}><ListMusic size={14} /> 队列{queueCount > 0 ? ` · ${queueCount}` : ''}</button>}
        </div>
      </header>

      <section
        ref={canvasRef}
        className="explore-canvas"
        onPointerDown={onCanvasPointerDown}
        onPointerMove={onCanvasPointerMove}
        onPointerUp={finishCanvasPan}
        onPointerCancel={cancelCanvasPan}
        onClick={onCanvasClick}
        onDragStart={e => e.preventDefault()}
      >
        <div className="explore-sea" aria-hidden="true">
          {activeNode?.track?.cover && <img className="explore-sea-art" src={activeNode.track.cover} alt="" referrerPolicy="no-referrer" />}
          <i className="explore-wave w1" /><i className="explore-wave w2" />
          <i className="explore-glow g1" />
        </div>

        <div className="explore-hud explore-hud-top">
          <div className="explore-visits" aria-label="探索历史">
            <span>航迹</span>
            {visitsView.slice(-10).map((n, i) => (
              <button key={`${n.id}-${i}`} type="button" className={n.id === activeNode?.id ? 'is-current' : ''} onClick={() => jumpVisit(n.id, visits.indexOf(n.id))} title={n.track.title}>{shortTitle(n.track.title, 10)}</button>
            ))}
          </div>
        </div>

        <div ref={worldRef} className="explore-world">
          <svg className="explore-links" aria-hidden="true">
            {nodes.filter(n => n.parentId).map(n => {
              const p = nodes.find(x => x.id === n.parentId);
              return p ? <line key={n.id} x1={p.x} y1={p.y} x2={n.x} y2={n.y} /> : null;
            })}
          </svg>

          {nodes.map(n => {
            const isActive = n.id === activeNode?.id;
            const isPlaying = current?.id === n.track.id;
            return (
              <button
                type="button"
                key={n.id}
                className={`explore-node ${isActive ? 'is-active' : ''} ${isPlaying ? 'is-playing' : ''}`}
                style={{ left: n.x, top: n.y }}
                onClick={e => { if (e.currentTarget && e.currentTarget.blur) e.currentTarget.blur(); handleNodeClick(n); }}
                title={`${n.track.title} · ${trackSub(n.track)}`}
                aria-label={`浮标：${n.track.title}，${isActive ? '点击收起或展开探索' : '点击播放并展开探索'}`}
              >
                <span className="explore-node-disc">
                  {n.track.cover ? <img src={n.track.cover} alt="" loading="lazy" draggable={false} referrerPolicy="no-referrer" /> : <Music2 size={22} />}
                  {isPlaying && <span className="explore-node-live" aria-hidden="true"><i /><i /><i /></span>}
                </span>
                <span className="explore-node-copy">
                  <strong>{shortTitle(n.track.title, 18)}</strong>
                  <small>{shortTitle(trackSub(n.track), 20)}</small>
                </span>
              </button>
            );
          })}

          {showAttrs && activeNode && branches.map((b, i) => {
            const n = Math.max(branches.length, 1);
            const angle = -90 + (360 / n) * i;
            const Icon = BRANCH_ICONS[b.kind] || Music2;
            return (
              <div className="explore-orbit explore-branch-orbit" key={b.key} style={{ left: activeNode.x, top: activeNode.y, '--a': `${angle}deg`, '--r': 'var(--ex-branch-r)' }}>
                <button type="button" className="explore-branch" onClick={() => loadBranch(b)} aria-label={`${b.title}：${b.valueLabel}`}>
                  <span className="explore-branch-icon"><Icon size={15} /></span>
                  <small>{b.title}</small>
                  <strong>{shortTitle(b.valueLabel, 11)}</strong>
                </button>
              </div>
            );
          })}
          {showAttrs && activeNode && tagsLoading && (
            <div className="explore-orbit explore-tag-loading" style={{ left: activeNode.x, top: activeNode.y, '--a': '-90deg', '--r': 'var(--ex-branch-r)' }}>
              <span>正在识别曲风 / 情绪…</span>
            </div>
          )}
        </div>

        <div className="explore-zoombar" aria-label="画布缩放">
          <button type="button" onClick={() => zoomBy(0.84)} aria-label="缩小"><Minus size={14} /></button>
          <span>{zoomPct}%</span>
          <button type="button" onClick={() => zoomBy(1.19)} aria-label="放大"><Plus size={14} /></button>
          <i />
          <button type="button" className="explore-fit-btn" onClick={fitAll}>看全图</button>
        </div>

        {!branch && <div className="explore-hint">{mobile ? '拖动空白处漫游 · 点浮标展开 · 按钮缩放' : '拖动空白处漫游 · 滚轮缩放 · 方向键选浮标 · Enter 播放'}</div>}

        {branch && (
          <div className="explore-branch-panel">
            <div className="explore-branch-copy">
              <small>正在探索</small>
              <strong>{branch.title} · {branch.valueLabel}</strong>
              <span>{branchLoading ? '正在这片海里找同类浮标…' : branchAdded > 0 ? `海面新浮起 ${branchAdded} 枚浮标` : (branchError || '没有新的浮标')}</span>
            </div>
            <button type="button" onClick={() => loadBranch(branch)} disabled={branchLoading}><RefreshCw size={13} /> 换一批</button>
            <button type="button" onClick={closeBranch} disabled={branchLoading}>收起</button>
          </div>
        )}

        {tagWarning && <div className="explore-tag-warning">{tagWarning}</div>}
      </section>
    </div>
  );
}
