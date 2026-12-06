package com.canalretro.mobile;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private boolean autoOpenAllowed;

    @Override
    protected void onCreate(Bundle state) {
        autoOpenAllowed = state == null || state.getBoolean("autoOpenAllowed");
        registerPlugin(CanalPlayerPlugin.class);
        super.onCreate(state);
    }
    boolean allowAutoOpen() {
        return autoOpenAllowed;
    }

    void serverOpened() {
        autoOpenAllowed = false;
    }

    @Override
    public void onSaveInstanceState(Bundle state) {
        state.putBoolean("autoOpenAllowed", autoOpenAllowed);
        super.onSaveInstanceState(state);
    }
}
