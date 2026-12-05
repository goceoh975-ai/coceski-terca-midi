package com.coceski.tercamidi;

import android.annotation.SuppressLint;
import android.content.Context;
import android.content.pm.PackageManager;
import android.media.midi.MidiDevice;
import android.media.midi.MidiDeviceInfo;
import android.media.midi.MidiInputPort;
import android.media.midi.MidiManager;
import android.media.midi.MidiOutputPort;
import android.media.midi.MidiReceiver;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.appcompat.app.AppCompatActivity;
import androidx.webkit.WebViewAssetLoader;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.IOException;
import java.util.HashMap;
import java.util.Map;

public class MainActivity extends AppCompatActivity {

    private static final String FALLBACK_URL = "https://pa5x-harmony-studio.lovable.app";

    private WebView webView;
    private MidiManager midiManager;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final Map<Integer, MidiDevice> openedDevices = new HashMap<>();
    private MidiOutputPort activeOutputPort = null;
    private MidiInputPort activeInputPort = null;
    private int selectedInputId = -1;
    private int selectedOutputId = -1;

    private final MidiReceiver midiReceiver = new MidiReceiver() {
        @Override
        public void onSend(byte[] msg, int offset, int count, long timestamp) {
            int i = 0;
            while (i < count) {
                int status = msg[offset + i] & 0xFF;
                if (status >= 0xF0) {
                    i++;
                    continue;
                }
                int cmd = status & 0xF0;
                int msgLen = (cmd == 0xC0 || cmd == 0xD0) ? 2 : 3;
                if (i + msgLen > count) break;

                final int s = status;
                final int d1 = msg[offset + i + 1] & 0xFF;
                final int d2 = msgLen > 2 ? (msg[offset + i + 2] & 0xFF) : 0;

                mainHandler.post(() -> {
                    if (webView != null) {
                        webView.evaluateJavascript(
                            "window.__onAndroidMidi && window.__onAndroidMidi(" + s + "," + d1 + "," + d2 + ");",
                            null
                        );
                    }
                });
                i += msgLen;
            }
        }
    };

    private final MidiManager.DeviceCallback deviceCallback = new MidiManager.DeviceCallback() {
        @Override
        public void onDeviceAdded(MidiDeviceInfo device) {
            notifyDevicesChanged();
        }

        @Override
        public void onDeviceRemoved(MidiDeviceInfo device) {
            openedDevices.remove(device.getId());
            if (device.getId() == selectedInputId) {
                closeOutputPort();
                selectedInputId = -1;
            }
            if (device.getId() == selectedOutputId) {
                closeInputPort();
                selectedOutputId = -1;
            }
            notifyDevicesChanged();
        }
    };

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        webView = new WebView(this);
        setContentView(webView);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(true);

        final WebViewAssetLoader assetLoader = new WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
            .build();

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return assetLoader.shouldInterceptRequest(request.getUrl());
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                runOnUiThread(() -> request.grant(request.getResources()));
            }
        });

        if (getPackageManager().hasSystemFeature(PackageManager.FEATURE_MIDI)) {
            midiManager = (MidiManager) getSystemService(Context.MIDI_SERVICE);
            if (midiManager != null) {
                midiManager.registerDeviceCallback(deviceCallback, mainHandler);
            }
        }

        webView.addJavascriptInterface(new AndroidMidiBridge(), "AndroidMidi");

        boolean hasBundledApp = false;
        try {
            String[] list = getAssets().list("public");
            if (list != null && list.length > 0) {
                hasBundledApp = true;
            }
        } catch (IOException ignored) {
        }

        if (hasBundledApp) {
            webView.loadUrl("https://appassets.androidplatform.net/assets/public/index.html");
        } else {
            webView.loadUrl(Uri.parse(FALLBACK_URL).toString());
        }
    }

    private void notifyDevicesChanged() {
        mainHandler.post(() -> {
            if (webView != null) {
                webView.evaluateJavascript("window.__onAndroidMidiDevices && window.__onAndroidMidiDevices();", null);
            }
        });
    }

    private void closeOutputPort() {
        if (activeOutputPort != null) {
            try {
                activeOutputPort.disconnect(midiReceiver);
                activeOutputPort.close();
            } catch (IOException ignored) {
            }
            activeOutputPort = null;
        }
    }

    private void closeInputPort() {
        if (activeInputPort != null) {
            try {
                activeInputPort.close();
            } catch (IOException ignored) {
            }
            activeInputPort = null;
        }
    }

    @SuppressWarnings("deprecation")
    private MidiDeviceInfo findDeviceById(int id) {
        if (midiManager == null) return null;
        for (MidiDeviceInfo info : midiManager.getDevices()) {
            if (info.getId() == id) return info;
        }
        return null;
    }

    private class AndroidMidiBridge {
        @JavascriptInterface
        public boolean isSupported() {
            return midiManager != null;
        }

        @JavascriptInterface
        @SuppressWarnings("deprecation")
        public String getDevicesJson() {
            JSONObject root = new JSONObject();
            JSONArray inputs = new JSONArray();
            JSONArray outputs = new JSONArray();
            try {
                if (midiManager != null) {
                    for (MidiDeviceInfo info : midiManager.getDevices()) {
                        String name = info.getProperties().getString(MidiDeviceInfo.PROPERTY_NAME);
                        if (name == null || name.isEmpty()) {
                            String product = info.getProperties().getString(MidiDeviceInfo.PROPERTY_PRODUCT);
                            name = (product != null && !product.isEmpty()) ? product : ("MIDI #" + info.getId());
                        }
                        if (info.getOutputPortCount() > 0) {
                            JSONObject obj = new JSONObject();
                            obj.put("id", String.valueOf(info.getId()));
                            obj.put("name", name);
                            inputs.put(obj);
                        }
                        if (info.getInputPortCount() > 0) {
                            JSONObject obj = new JSONObject();
                            obj.put("id", String.valueOf(info.getId()));
                            obj.put("name", name);
                            outputs.put(obj);
                        }
                    }
                }
                root.put("inputs", inputs);
                root.put("outputs", outputs);
            } catch (Exception ignored) {
            }
            return root.toString();
        }

        @JavascriptInterface
        public void selectInput(String idStr) {
            if (midiManager == null) return;
            try {
                int id = Integer.parseInt(idStr);
                selectedInputId = id;
                closeOutputPort();
                MidiDeviceInfo info = findDeviceById(id);
                if (info == null) return;
                midiManager.openDevice(info, device -> {
                    if (device != null) {
                        openedDevices.put(id, device);
                        if (selectedInputId == id) {
                            activeOutputPort = device.openOutputPort(0);
                            if (activeOutputPort != null) {
                                activeOutputPort.connect(midiReceiver);
                            }
                        }
                    }
                }, mainHandler);
            } catch (Exception ignored) {
            }
        }

        @JavascriptInterface
        public void selectOutput(String idStr) {
            if (midiManager == null) return;
            try {
                int id = Integer.parseInt(idStr);
                selectedOutputId = id;
                closeInputPort();
                MidiDeviceInfo info = findDeviceById(id);
                if (info == null) return;
                midiManager.openDevice(info, device -> {
                    if (device != null) {
                        openedDevices.put(id, device);
                        if (selectedOutputId == id) {
                            activeInputPort = device.openInputPort(0);
                        }
                    }
                }, mainHandler);
            } catch (Exception ignored) {
            }
        }

        @JavascriptInterface
        public void sendMidi(int status, int d1, int d2) {
            if (activeInputPort == null) return;
            try {
                int cmd = status & 0xF0;
                byte[] buffer;
                if (cmd == 0xC0 || cmd == 0xD0) {
                    buffer = new byte[]{(byte) status, (byte) d1};
                } else {
                    buffer = new byte[]{(byte) status, (byte) d1, (byte) d2};
                }
                activeInputPort.send(buffer, 0, buffer.length);
            } catch (IOException ignored) {
            }
        }
    }

    @Override
    protected void onDestroy() {
        closeOutputPort();
        closeInputPort();
        for (MidiDevice d : openedDevices.values()) {
            try {
                d.close();
            } catch (IOException ignored) {
            }
        }
        openedDevices.clear();
        if (midiManager != null) {
            midiManager.unregisterDeviceCallback(deviceCallback);
        }
        super.onDestroy();
    }
}
