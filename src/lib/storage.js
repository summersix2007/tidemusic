import { useEffect, useState } from 'react';

export function loadLocal(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (raw == null) return fallback;
    const parsed = JSON.parse(raw);
    return parsed == null ? fallback : parsed;
  } catch {
    return fallback;
  }
}

export function usePersistentState(key, initial) {
  const [value, setValue] = useState(() => {
    const fallback = typeof initial === 'function' ? initial() : initial;
    return loadLocal(key, fallback);
  });
  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
  }, [key, value]);
  return [value, setValue];
}

export const LIBRARY_KEY = 'tide.library.v1';
export const HEART_KEY = 'tide.heart.v1';
export const emptyLibrary = () => ({ favorites: [], history: [], imported: [] });

export function normalizeLibrary(lib) {
  const base = emptyLibrary();
  if (!lib || typeof lib !== 'object') return base;
  return {
    favorites: Array.isArray(lib.favorites) ? lib.favorites.filter(t => t && t.id) : [],
    history: Array.isArray(lib.history) ? lib.history.filter(h => h && h.track && h.track.id) : [],
    imported: Array.isArray(lib.imported) ? lib.imported.filter(p => p && p.key) : [],
  };
}
