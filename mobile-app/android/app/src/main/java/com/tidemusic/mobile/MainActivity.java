package com.tidemusic.mobile;

import android.Manifest;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private static final int TIDE_NOTIFICATION_PERMISSION = 1001;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(TideUsagePlugin.class);
        registerPlugin(TideDownloadPlugin.class);
        super.onCreate(savedInstanceState);
        // Android 13+: ask for notification permission so the media-session card
        // can show in the notification shade / ColorOS control center.
        if (Build.VERSION.SDK_INT >= 33
                && ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) {
            ActivityCompat.requestPermissions(
                this,
                new String[]{Manifest.permission.POST_NOTIFICATIONS},
                TIDE_NOTIFICATION_PERMISSION
            );
        }
    }
}
