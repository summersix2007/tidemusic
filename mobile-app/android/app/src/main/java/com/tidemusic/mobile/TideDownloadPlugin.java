package com.tidemusic.mobile;

import android.app.DownloadManager;
import android.content.Context;
import android.net.Uri;
import android.os.Environment;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Hands an already-authorized local-proxy URL to Android's system DownloadManager. */
@CapacitorPlugin(name = "TideDownload")
public class TideDownloadPlugin extends Plugin {

    @PluginMethod
    public void download(PluginCall call) {
        String url = call.getString("url");
        String filename = call.getString("filename");
        if (url == null || url.trim().isEmpty()) {
            call.reject("缺少下载地址");
            return;
        }
        if (filename == null || filename.trim().isEmpty()) filename = "tidemusic-download.mp3";
        filename = filename.replaceAll("[\\\\/:*?\"<>|]", "_").trim();
        if (filename.isEmpty()) filename = "tidemusic-download.mp3";
        try {
            DownloadManager dm = (DownloadManager) getContext().getSystemService(Context.DOWNLOAD_SERVICE);
            if (dm == null) { call.reject("系统下载服务不可用"); return; }
            DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url));
            req.setTitle(filename);
            req.setDescription("听潮 TideMusic 音乐下载");
            String mime = call.getString("mime");
            req.setMimeType(mime != null ? mime : "audio/mpeg");
            req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            req.setAllowedOverMetered(true);
            req.setAllowedOverRoaming(false);
            req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, filename);
            long id = dm.enqueue(req);
            JSObject ret = new JSObject();
            ret.put("id", String.valueOf(id));
            ret.put("filename", filename);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("加入系统下载失败：" + e.getMessage(), e);
        }
    }
}
