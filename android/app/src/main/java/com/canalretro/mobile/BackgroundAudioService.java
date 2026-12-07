package com.canalretro.mobile;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import androidx.core.app.NotificationCompat;

public final class BackgroundAudioService extends Service {
    static final String AUDIO_STOPPED = "com.canalretro.mobile.AUDIO_STOPPED";
    private static final String STOP = "com.canalretro.mobile.STOP_BACKGROUND_AUDIO";
    private static final String CHANNEL = "canalretro-playback";
    private static final int NOTIFICATION_ID = 42;
    private PowerManager.WakeLock playbackLock;

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && STOP.equals(intent.getAction())) {
            sendBroadcast(new Intent(AUDIO_STOPPED).setPackage(getPackageName()));
            stopSelf();
            return START_NOT_STICKY;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(CHANNEL, getString(R.string.audio_notification),
                NotificationManager.IMPORTANCE_LOW);
            getSystemService(NotificationManager.class).createNotificationChannel(channel);
        }

        Intent stopIntent = new Intent(this, BackgroundAudioService.class).setAction(STOP);
        PendingIntent stop = PendingIntent.getService(this, 0, stopIntent, PendingIntent.FLAG_IMMUTABLE);
        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(android.R.drawable.ic_media_play)
            .setContentTitle(getString(R.string.app_name))
            .setContentText(getString(R.string.audio_notification))
            .setCategory(Notification.CATEGORY_TRANSPORT)
            .setOngoing(true)
            .addAction(android.R.drawable.ic_media_pause, getString(R.string.audio_stop), stop);
        Intent launch = getPackageManager().getLaunchIntentForPackage(getPackageName());
        if (launch != null) {
            builder.setContentIntent(PendingIntent.getActivity(this, 0, launch, PendingIntent.FLAG_IMMUTABLE));
        }
        startForeground(NOTIFICATION_ID, builder.build());

        if (playbackLock == null) {
            PowerManager power = getSystemService(PowerManager.class);
            playbackLock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "CanalRetro:backgroundAudio");
            playbackLock.acquire();
        }
        return START_NOT_STICKY;
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onDestroy() {
        if (playbackLock != null && playbackLock.isHeld()) playbackLock.release();
        super.onDestroy();
    }
}
