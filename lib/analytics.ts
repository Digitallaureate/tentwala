import {
  initializeAnalytics,
  isSupported,
  logEvent,
  type Analytics,
} from "firebase/analytics";
import app from "@/lib/firebase";

// Off in local development unless explicitly switched on for testing.
const isDebug = process.env.NEXT_PUBLIC_ANALYTICS_DEBUG === "true";
const isEnabled = process.env.NODE_ENV === "production" || isDebug;

let analyticsPromise: Promise<Analytics | null> | null = null;

export function getAnalyticsClient() {
  if (
    typeof window === "undefined" ||
    !isEnabled ||
    !app.options.measurementId
  ) {
    return Promise.resolve(null);
  }

  analyticsPromise ??= isSupported()
    .then((supported) =>
      supported
        ? initializeAnalytics(app, {
            config: isDebug ? { debug_mode: true } : {},
          })
        : null
    )
    .catch(() => null);

  return analyticsPromise;
}

// Records one event in Google Analytics. Never pass personal data
// (name, phone, email, address, notes) as a parameter.
export function track(
  eventName: string,
  params: Record<string, unknown> = {}
) {
  void getAnalyticsClient().then((analytics) => {
    if (analytics) {
      logEvent(analytics, eventName, params);
    }
  });
}
