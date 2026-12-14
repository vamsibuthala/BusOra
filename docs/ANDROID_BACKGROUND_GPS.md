# Native Android Background GPS Guide (Locked Screen & Minimized App)

## Why Browser PWAs Pause When Locked
Standard web browsers (Chrome on Android, Safari on iOS) suspend `navigator.geolocation.watchPosition` and JavaScript timers when the device screen is locked or the browser is minimized. No website or Service Worker can override this OS security policy from a browser tab alone.

In browser mode, BUSORA automatically:
- Acquires the **Screen Wake Lock** while driving to prevent auto-sleep.
- Recovers GPS and flushes offline queued points when returning to the tab.
- Provides a manual **Pause GPS / Resume GPS** button and automatic GPS shutoff on **END TRIP**.

## Building the Native Android Driver APK (Continuous Locked-Screen GPS)

BUSORA includes a Capacitor background-location adapter (`src/services/backgroundLocation.ts` and `capacitor.config.ts`) that automatically switches to a native Android Foreground Service when packaged as an Android app:

1. **Install Capacitor & Background Geolocation dependencies** (on a machine with Android Studio / Android SDK + JDK 17+):
   ```bash
   npm install @capacitor/core @capacitor/cli @capacitor/android @capacitor-community/background-geolocation
   npm run build
   npx cap add android
   ```
2. **Add Foreground Location permissions** in `android/app/src/main/AndroidManifest.xml`:
   ```xml
   <uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />
   <uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />
   <uses-permission android:name="android.permission.ACCESS_BACKGROUND_LOCATION" />
   <uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
   <uses-permission android:name="android.permission.FOREGROUND_SERVICE_LOCATION" />
   ```
3. **Sync & Build APK**:
   ```bash
   npx cap sync android
   npx cap open android
   ```
   Build/sign the release APK in Android Studio (`Build -> Build Bundle(s) / APK(s)`). When drivers tap **START TRIP** inside the Android app, an ongoing notification keeps GPS streaming continuously even when the screen is locked or minimized until **END TRIP** or **Pause GPS** is tapped.
