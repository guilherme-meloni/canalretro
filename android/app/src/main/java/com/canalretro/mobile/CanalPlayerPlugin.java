package com.canalretro.mobile;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.net.URI;
import java.net.URISyntaxException;
import java.util.Locale;

@CapacitorPlugin(name = "CanalPlayer")
public class CanalPlayerPlugin extends Plugin {
    private static final String SERVER_KEY = "serverUrl";

    private SharedPreferences preferences() {
        return getContext().getSharedPreferences("canalretro", Context.MODE_PRIVATE);
    }

    @PluginMethod
    public void savedServer(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            JSObject result = new JSObject();
            result.put("url", preferences().getString(SERVER_KEY, ""));
            result.put("autoOpen", ((MainActivity) getActivity()).allowAutoOpen());
            call.resolve(result);
        });
    }

    @PluginMethod
    public void open(PluginCall call) {
        String address = call.getString("address", "").trim();
        URI server;
        try {
            server = serverUrl(address);
        } catch (IllegalArgumentException | URISyntaxException exception) {
            call.reject("Informe o IP ou nome Tailscale do servidor, com ou sem a porta 3000.");
            return;
        }

        getActivity().runOnUiThread(() -> {
            String url = server.toASCIIString();
            preferences().edit().putString(SERVER_KEY, url).apply();
            ((MainActivity) getActivity()).serverOpened();
            Intent intent = new Intent(getActivity(), PlayerActivity.class);
            intent.putExtra(PlayerActivity.SERVER_URL, url);
            getActivity().startActivity(intent);
            JSObject result = new JSObject();
            result.put("url", url);
            call.resolve(result);
        });
    }

    static URI serverUrl(String address) throws URISyntaxException {
        URI input = new URI(address.contains("://") ? address : "http://" + address);
        String scheme = input.getScheme().toLowerCase(Locale.ROOT);
        String path = input.getRawPath();
        int port = input.getPort();
        if ((!scheme.equals("http") && !scheme.equals("https")) || input.getHost() == null ||
            input.getRawUserInfo() != null || input.getRawQuery() != null || input.getRawFragment() != null ||
            (!path.isEmpty() && !path.equals("/")) || port == 0 || port > 65535) {
            throw new IllegalArgumentException("Invalid server origin");
        }
        if (port == -1 && scheme.equals("http")) port = 3000;
        return new URI(scheme, null, input.getHost(), port, "/", null, null);
    }
}
