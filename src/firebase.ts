import { initializeApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check';
import { getRemoteConfig, fetchAndActivate, getValue } from 'firebase/remote-config';

export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

export const app = initializeApp(firebaseConfig);

// App Check is required by Firebase AI Logic.
// Local dev uses a registered debug token; the hosted build uses reCAPTCHA Enterprise.
// Direct import.meta.env references keep the debug token out of production bundles.
if (import.meta.env.DEV) {
  (self as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN: boolean | string }).FIREBASE_APPCHECK_DEBUG_TOKEN =
    import.meta.env.VITE_APPCHECK_DEBUG_TOKEN || true;
}
initializeAppCheck(app, {
  provider: new ReCaptchaEnterpriseProvider(import.meta.env.VITE_RECAPTCHA_ENTERPRISE_KEY),
  isTokenAutoRefreshEnabled: true,
});

// Remote Config: lets us tune the cloud model and coaching rubric without redeploying.
const rc = getRemoteConfig(app);
rc.settings.minimumFetchIntervalMillis = 60 * 60 * 1000;
rc.defaultConfig = {
  cloud_model: import.meta.env.VITE_CLOUD_MODEL || 'gemini-3.5-flash-lite',
  coach_extra_guidance: '',
};

let rcReady: Promise<void> | null = null;
export function remoteConfigReady(): Promise<void> {
  rcReady ??= fetchAndActivate(rc).then(
    () => undefined,
    () => undefined, // offline or not configured: defaults are fine
  );
  return rcReady;
}

export function rcString(key: 'cloud_model' | 'coach_extra_guidance'): string {
  return getValue(rc, key).asString();
}
