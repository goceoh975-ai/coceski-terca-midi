import JSZip from 'jszip';

/**
 * Generates and downloads a complete self-contained Android Studio / Gradle project (.apk builder)
 * for Coceski TERCA MIDI, including WebViewAssetLoader for offline ES modules and a native
 * Android MidiManager (android.media.midi) USB OTG MIDI bridge.
 */
export async function downloadAndroidApkZip(appUrl: string): Promise<void> {
  const zip = new JSZip();
  const targetUrl = appUrl || 'https://pa5x-harmony-studio.lovable.app';

  const settingsGradle = `pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}
rootProject.name = "CoceskiTercaMidi"
include(":app")
`;

  const rootBuildGradle = `plugins {
    id 'com.android.application' version '8.7.2' apply false
}

allprojects {
    configurations.all {
        resolutionStrategy {
            force 'org.jetbrains.kotlin:kotlin-stdlib:1.8.22'
            force 'org.jetbrains.kotlin:kotlin-stdlib-jdk7:1.8.22'
            force 'org.jetbrains.kotlin:kotlin-stdlib-jdk8:1.8.22'
        }
    }
}
`;

  const gradleProperties = `org.gradle.jvmargs=-Xmx2048m -Dfile.encoding=UTF-8
android.useAndroidX=true
android.nonTransitiveRClass=true
`;

  const gradleWrapperProps = `distributionBase=GRADLE_USER_HOME
distributionPath=wrapper/dists
distributionUrl=https\\://services.gradle.org/distributions/gradle-8.9-bin.zip
networkTimeout=10000
validateDistributionUrl=true
zipStoreBase=GRADLE_USER_HOME
zipStorePath=wrapper/dists
`;

  const appBuildGradle = `plugins {
    id 'com.android.application'
}

android {
    namespace 'com.coceski.tercamidi'
    compileSdk 35

    defaultConfig {
        applicationId "com.coceski.tercamidi"
        minSdk 24
        targetSdk 35
        versionCode 1
        versionName "1.0.0"
    }

    buildTypes {
        release {
            minifyEnabled false
            proguardFiles getDefaultProguardFile('proguard-android-optimize.txt'), 'proguard-rules.pro'
        }
    }

    compileOptions {
        sourceCompatibility JavaVersion.VERSION_17
        targetCompatibility JavaVersion.VERSION_17
    }
}

dependencies {
    implementation platform('org.jetbrains.kotlin:kotlin-bom:1.8.22')
    implementation 'org.jetbrains.kotlin:kotlin-stdlib:1.8.22'
    implementation 'org.jetbrains.kotlin:kotlin-stdlib-jdk8:1.8.22'
    implementation 'androidx.appcompat:appcompat:1.7.0'
    implementation 'androidx.webkit:webkit:1.12.1'
}
`;

  const manifestXml = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">

    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />

    <uses-feature
        android:name="android.software.midi"
        android:required="false" />
    <uses-feature
        android:name="android.hardware.usb.host"
        android:required="false" />

    <application
        android:allowBackup="true"
        android:icon="@mipmap/ic_launcher"
        android:roundIcon="@mipmap/ic_launcher"
        android:label="@string/app_name"
        android:supportsRtl="true"
        android:theme="@style/Theme.CoceskiTerca"
        android:hardwareAccelerated="true">

        <activity
            android:name=".MainActivity"
            android:exported="true"
            android:configChanges="orientation|screenSize|keyboardHidden|keyboard"
            android:screenOrientation="unspecified">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>
`;

  const stringsXml = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="app_name">Coceski TERCA MIDI</string>
</resources>
`;

  const stylesXml = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="Theme.CoceskiTerca" parent="Theme.AppCompat.NoActionBar">
        <item name="android:windowBackground">@android:color/black</item>
        <item name="android:statusBarColor">#151515</item>
        <item name="android:navigationBarColor">#151515</item>
    </style>
</resources>
`;

  const mainActivityJava = `package com.coceski.tercamidi;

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
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.atomic.AtomicBoolean;

public class MainActivity extends AppCompatActivity {

    private static final String FALLBACK_URL = ${JSON.stringify(targetUrl)};

    private WebView webView;
    private MidiManager midiManager;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final Map<Integer, MidiDevice> openedDevices = new HashMap<>();
    private MidiOutputPort activeOutputPort = null;
    private MidiInputPort activeInputPort = null;
    private int selectedInputId = -1;
    private int selectedOutputId = -1;
    private final Object midiOutLock = new Object();
    private final ConcurrentLinkedQueue<int[]> incomingMidiQueue = new ConcurrentLinkedQueue<>();
    private final AtomicBoolean midiDrainScheduled = new AtomicBoolean(false);

    private void drainIncomingMidiQueue() {
        midiDrainScheduled.set(false);
        if (webView == null) {
            incomingMidiQueue.clear();
            return;
        }
        StringBuilder sb = new StringBuilder("[");
        int count = 0;
        int[] item;
        while (count < 128 && (item = incomingMidiQueue.poll()) != null) {
            if (count > 0) sb.append(',');
            sb.append('[').append(item[0]).append(',').append(item[1]).append(',').append(item[2]).append(']');
            count++;
        }
        sb.append(']');

        if (count > 0) {
            final String payload = sb.toString();
            webView.evaluateJavascript(
                "window.__onAndroidMidiBatch && window.__onAndroidMidiBatch(" + payload + ");",
                null
            );
        }

        if (!incomingMidiQueue.isEmpty() && midiDrainScheduled.compareAndSet(false, true)) {
            mainHandler.post(this::drainIncomingMidiQueue);
        }
    }

    private final MidiReceiver midiReceiver = new MidiReceiver() {
        private int runningStatus = 0;
        private boolean inSysEx = false;

        @Override
        public void onSend(byte[] msg, int offset, int count, long timestamp) {
            int i = 0;
            boolean enqueued = false;

            while (i < count) {
                int b = msg[offset + i] & 0xFF;
                if (b >= 0xF8) {
                    i++;
                    continue;
                }
                if (b == 0xF0) {
                    inSysEx = true;
                    runningStatus = 0;
                    i++;
                    continue;
                }
                if (b == 0xF7) {
                    inSysEx = false;
                    runningStatus = 0;
                    i++;
                    continue;
                }
                if (b >= 0xF1 && b <= 0xF6) {
                    inSysEx = false;
                    runningStatus = 0;
                    if (b == 0xF1 || b == 0xF3) {
                        i += 2;
                    } else if (b == 0xF2) {
                        i += 3;
                    } else {
                        i++;
                    }
                    continue;
                }
                if (inSysEx) {
                    i++;
                    continue;
                }
                if ((b & 0x80) != 0) {
                    runningStatus = b;
                    i++;
                }
                if (runningStatus < 0x80 || runningStatus >= 0xF0) {
                    i++;
                    continue;
                }
                int cmd = runningStatus & 0xF0;
                int dataNeeded = (cmd == 0xC0 || cmd == 0xD0) ? 1 : 2;
                if (i + dataNeeded > count) {
                    break;
                }
                int d1 = msg[offset + i] & 0xFF;
                if ((d1 & 0x80) != 0) {
                    continue;
                }
                int d2 = 0;
                if (dataNeeded == 2) {
                    d2 = msg[offset + i + 1] & 0xFF;
                    if ((d2 & 0x80) != 0) {
                        i++;
                        continue;
                    }
                }
                i += dataNeeded;
                if ((cmd == 0x90) || (cmd == 0x80) || (cmd == 0xB0 && d1 == 64)) {
                    incomingMidiQueue.offer(new int[]{runningStatus, d1, d2});
                    enqueued = true;
                }
            }

            if (enqueued && midiDrainScheduled.compareAndSet(false, true)) {
                mainHandler.post(MainActivity.this::drainIncomingMidiQueue);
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

    @Override
    protected void onResume() {
        super.onResume();
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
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
        synchronized (midiOutLock) {
            if (activeInputPort != null) {
                try {
                    activeInputPort.close();
                } catch (IOException ignored) {
                }
                activeInputPort = null;
            }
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
                            synchronized (midiOutLock) {
                                activeInputPort = device.openInputPort(0);
                            }
                        }
                    }
                }, mainHandler);
            } catch (Exception ignored) {
            }
        }

        @JavascriptInterface
        public void sendMidi(int status, int d1, int d2) {
            synchronized (midiOutLock) {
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
`;

  const githubActionYml = `name: Build Coceski TERCA MIDI APK

on:
  workflow_dispatch:
  push:
    branches: [ main, master ]

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Set up JDK 17
        uses: actions/setup-java@v4
        with:
          java-version: '17'
          distribution: 'temurin'
      - name: Setup Gradle
        uses: gradle/actions/setup-gradle@v4
        with:
          gradle-version: '8.9'
      - name: Build Debug APK
        run: gradle assembleDebug
      - name: Upload APK
        uses: actions/upload-artifact@v4
        with:
          name: Coceski-TERCA-MIDI-APK
          path: app/build/outputs/apk/debug/app-debug.apk
`;

  const buildBat = `@echo off
title Coceski TERCA MIDI - Android .APK Builder
echo ==========================================================
echo   Coceski TERCA MIDI - Kreiranje na Android .APK
echo ==========================================================
echo.
where gradle >nul 2>nul
if %errorlevel% neq 0 (
  echo [INFO] Gradle ne e najden vo PATH.
  echo Otvorete go ovoj folder direktno vo Android Studio:
  echo   File -^> Open -^> Build -^> Build App Bundle(s) / APK(s) -^> Build APK(s)
  echo Ili kacete go na GitHub za avtomatski .APK build preku GitHub Actions.
  pause
  exit /b 1
)
call gradle assembleDebug
if %errorlevel% neq 0 (
  echo [GRESKA] Build ne uspea. Proverete Android SDK (ANDROID_HOME).
  pause
  exit /b 1
)
echo.
echo GOTOVO! Vasiot APK fajl e vo:
echo   app\\build\\outputs\\apk\\debug\\app-debug.apk
start "" "app\\build\\outputs\\apk\\debug"
pause
`;

  const readmeAndroid = `Coceski TERCA MIDI — Android (.APK) Upatstvo
===========================================

Ovoj paket ja sodrzi celosnata Android aplikacija so vgraden USB OTG MIDI (android.media.midi) za Korg Pa5X i MIDI klavijaturi.

NAJBRZ NACIN (bez instalacija na PC):
1. Otvorete ja aplikacijata vo Chrome na vasiot Android telefon/tablet.
2. Kliknete "Android .APK" -> "Instaliraj na Android" (ili Chrome meni -> Add to Home screen / Install app).
3. Aplikacijata ke raboti kako celosna Android aplikacija bez Chrome lenta i so celosen USB OTG MIDI!

KOMPAJLIRANJE NA .APK FAJL (2 nacina):
Nacin A — Android Studio (na Windows/Mac):
1. Otpakuvajte go ovoj ZIP folder.
2. Vo Android Studio izberete: File -> Open -> izberete go ovoj folder.
3. Kliknete: Build -> Build Bundle(s) / APK(s) -> Build APK(s).
4. Gotoviot .APK e vo: app/build/outputs/apk/debug/app-debug.apk

Nacin B — GitHub Actions (besplatno vo Cloud, bez Android Studio):
1. Kacete go ovoj folder vo nov privaten ili javen GitHub repository.
2. Odete vo tabot "Actions" -> pustete "Build Coceski TERCA MIDI APK".
3. Za ~2 minuti prezemete go gotoviot Coceski-TERCA-MIDI-APK (.apk).
`;

  zip.file('settings.gradle', settingsGradle);
  zip.file('build.gradle', rootBuildGradle);
  zip.file('gradle.properties', gradleProperties);
  zip.file('gradle/wrapper/gradle-wrapper.properties', gradleWrapperProps);
  zip.file('app/build.gradle', appBuildGradle);
  zip.file('app/proguard-rules.pro', '');
  zip.file('app/src/main/AndroidManifest.xml', manifestXml);
  zip.file('app/src/main/res/values/strings.xml', stringsXml);
  zip.file('app/src/main/res/values/styles.xml', stylesXml);
  zip.file('app/src/main/java/com/coceski/tercamidi/MainActivity.java', mainActivityJava);
  zip.file('.github/workflows/build-apk.yml', githubActionYml);
  zip.file('build-android-apk.bat', buildBat);
  zip.file('README-ANDROID.txt', readmeAndroid);

  // Copy launcher icon if present
  try {
    const iconRes = await fetch('/pwa-512x512.png');
    if (iconRes.ok) {
      const iconBuf = await iconRes.arrayBuffer();
      zip.file('app/src/main/res/mipmap-xxxhdpi/ic_launcher.png', iconBuf);
    }
    const icon192 = await fetch('/pwa-192x192.png');
    if (icon192.ok) {
      const buf192 = await icon192.arrayBuffer();
      zip.file('app/src/main/res/mipmap-xhdpi/ic_launcher.png', buf192);
    }
  } catch {
    // ignore optional icon copy
  }

  // Embed offline Vite production bundle into app/src/main/assets/public/
  try {
    const assetLinks = Array.from(
      document.querySelectorAll('script[src^="/assets/"], link[href^="/assets/"]')
    );
    if (assetLinks.length > 0) {
      const htmlRes = await fetch('/index.html');
      if (htmlRes.ok) {
        let htmlText = await htmlRes.text();
        htmlText = htmlText.replace(/(src|href)="\/assets\//g, '$1="./assets/');
        zip.file('app/src/main/assets/public/index.html', htmlText);

        await Promise.all(
          assetLinks.map(async (el) => {
            const rawUrl = el.getAttribute('src') || el.getAttribute('href');
            if (!rawUrl) return;
            const assetRes = await fetch(rawUrl);
            if (assetRes.ok) {
              const buf = await assetRes.arrayBuffer();
              const relPath = rawUrl.replace(/^\//, '');
              zip.file(`app/src/main/assets/public/${relPath}`, buf);
            }
          })
        );
      }
    }
  } catch {
    // Fallback to FALLBACK_URL inside MainActivity.java
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'Coceski-TERCA-MIDI-Android-APK.zip';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
