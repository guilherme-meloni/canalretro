package com.canalretro.mobile;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertThrows;

import org.junit.Test;

public class CanalPlayerPluginTest {
    @Test
    public void acceptsTailscaleAddresses() throws Exception {
        assertEquals("http://100.64.0.1:3000/", CanalPlayerPlugin.serverUrl("100.64.0.1").toString());
        assertEquals("http://media.example.ts.net:3000/", CanalPlayerPlugin.serverUrl("media.example.ts.net:3000").toString());
        assertEquals("http://[fd7a:115c:a1e0::1]:3000/", CanalPlayerPlugin.serverUrl("[fd7a:115c:a1e0::1]").toString());
        assertEquals("https://media.example.ts.net/", CanalPlayerPlugin.serverUrl("https://media.example.ts.net").toString());
    }

    @Test
    public void rejectsInputsThatAreNotServerOrigins() {
        for (String address : new String[] {
            "", "file:///tmp/example", "http://user@server", "http://server/stream",
            "http://server?test=1", "http://server/#test", "http://server:0", "http://server:65536"
        }) {
            assertThrows(address, Exception.class, () -> CanalPlayerPlugin.serverUrl(address));
        }
    }
}
