import { Capacitor, registerPlugin } from '@capacitor/core';

const TideUsage = registerPlugin('TideUsage');

export function isLocalAndroid() {
  try { return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android'; } catch { return false; }
}

export async function getTideUsage() {
  if (!isLocalAndroid()) return null;
  try { return await TideUsage.getUsage(); } catch { return null; }
}

export async function openTideBatterySettings() {
  try { return await TideUsage.openBatterySettings(); } catch { return null; }
}

export async function requestTideIgnoreBatteryOptimization() {
  try { return await TideUsage.requestIgnoreBatteryOptimization(); } catch { return null; }
}

export async function getTideCacheInfo() {
  if (!isLocalAndroid()) return null;
  try { return await TideUsage.getCacheInfo(); } catch { return null; }
}

export async function clearTideWebViewCache() {
  if (!isLocalAndroid()) return false;
  try { await TideUsage.clearWebViewCache(); return true; } catch { return false; }
}
