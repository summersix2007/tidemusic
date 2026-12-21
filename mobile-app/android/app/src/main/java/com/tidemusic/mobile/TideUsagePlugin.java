package com.tidemusic.mobile;

import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.net.Uri;
import android.net.TrafficStats;
import android.os.BatteryManager;
import android.os.Build;
import android.os.PowerManager;
import android.os.Process;
import android.os.SystemClock;
import android.provider.Settings;
import android.webkit.WebView;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;

/** Tiny read-only monitor for the app's own network + battery state. */
@CapacitorPlugin(name = "TideUsage")
public class TideUsagePlugin extends Plugin {

    @PluginMethod
    public void getUsage(PluginCall call) {
        JSObject ret = new JSObject();
        int uid = Process.myUid();
        long rx = TrafficStats.getUidRxBytes(uid);
        long tx = TrafficStats.getUidTxBytes(uid);
        boolean trafficSupported = rx != TrafficStats.UNSUPPORTED && tx != TrafficStats.UNSUPPORTED;
        ret.put("trafficSupported", trafficSupported);
        ret.put("rxBytes", trafficSupported ? rx : -1);
        ret.put("txBytes", trafficSupported ? tx : -1);

        Context context = getContext();
        BatteryManager bm = (BatteryManager) context.getSystemService(Context.BATTERY_SERVICE);
        if (bm != null) {
            int level = bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY);
            ret.put("batteryLevel", level);
            ret.put("isCharging", bm.isCharging());
        }
        PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
        if (pm != null) {
            ret.put("powerSaveMode", pm.isPowerSaveMode());
            try {
                ret.put("ignoringBatteryOptimizations", pm.isIgnoringBatteryOptimizations(context.getPackageName()));
            } catch (Exception ignored) {
                ret.put("ignoringBatteryOptimizations", false);
            }
        }

        double temperatureC = -1.0;
        try {
            Intent battery = context.registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
            if (battery != null) {
                int t = battery.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, Integer.MIN_VALUE);
                if (t != Integer.MIN_VALUE) temperatureC = t / 10.0;
            }
        } catch (Exception ignored) {}
        ret.put("temperatureC", temperatureC);

        try {
            long uptime = (SystemClock.elapsedRealtime() - Process.getStartElapsedRealtime()) / 1000;
            ret.put("uptimeSeconds", uptime);
        } catch (Exception ignored) {
            ret.put("uptimeSeconds", -1);
        }

        ret.put("androidSdk", Build.VERSION.SDK_INT);
        ret.put("packageName", context.getPackageName());
        call.resolve(ret);
    }

    @PluginMethod
    public void openBatterySettings(PluginCall call) {
        try {
            Context context = getContext();
            Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            intent.setData(Uri.parse("package:" + context.getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(intent);
            call.resolve();
        } catch (Exception e) {
            call.reject("无法打开系统电池设置", e);
        }
    }

    @PluginMethod
    public void requestIgnoreBatteryOptimization(PluginCall call) {
        try {
            Context context = getContext();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
                if (pm != null && pm.isIgnoringBatteryOptimizations(context.getPackageName())) {
                    JSObject ret = new JSObject();
                    ret.put("alreadyIgnoring", true);
                    call.resolve(ret);
                    return;
                }
                Intent intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
                intent.setData(Uri.parse("package:" + context.getPackageName()));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                context.startActivity(intent);
            }
            call.resolve();
        } catch (Exception e) {
            call.reject("无法申请忽略电池优化（可能需要在系统设置中手动允许）", e);
        }
    }

    private long dirBytes(File f) {
        if (f == null || !f.exists()) return 0;
        if (f.isFile()) return f.length();
        long sum = 0;
        File[] kids = f.listFiles();
        if (kids != null) for (File k : kids) sum += dirBytes(k);
        return sum;
    }

    @PluginMethod
    public void getCacheInfo(PluginCall call) {
        JSObject ret = new JSObject();
        try {
            Context context = getContext();
            File webviewDir = context.getDir("webview", Context.MODE_PRIVATE);
            ret.put("webViewBytes", dirBytes(webviewDir) + dirBytes(context.getCacheDir()));
        } catch (Exception e) {
            ret.put("webViewBytes", -1);
        }
        call.resolve(ret);
    }

    @PluginMethod
    public void clearWebViewCache(PluginCall call) {
        try {
            if (getActivity() == null || getBridge() == null || getBridge().getWebView() == null) {
                call.reject("WebView 不可用");
                return;
            }
            final WebView webView = getBridge().getWebView();
            getActivity().runOnUiThread(() -> {
                try {
                    webView.clearCache(true);
                    call.resolve();
                } catch (Exception e) {
                    call.reject("清理 WebView 缓存失败", e);
                }
            });
        } catch (Exception e) {
            call.reject("清理 WebView 缓存失败", e);
        }
    }
}
