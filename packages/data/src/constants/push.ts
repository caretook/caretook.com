// The app's id and how its devices are reached, here so the schema
// (push_subscription), the pure domain (pushDeviceRules), the push senders and
// the web app (`@caretook/data/push`, which imports nothing) share one copy.

/**
 * The store apps' bundle id and Android package, which is also their URL
 * scheme and the APNs topic. capacitor.config.ts and the native projects name
 * it for their own tools.
 */
export const APP_BUNDLE_ID = "com.caretook.app";

/**
 * The Android channel reminders arrive under, which the app makes and names at
 * start (ReminderChannel.kt). A phone keeps what the person set by this id, so
 * it never changes.
 */
export const ANDROID_REMINDERS_CHANNEL = "reminders";

/** How a device is reached: web push, Firebase Cloud Messaging or Apple's push service. */
export const PUSH_DEVICE_KINDS = ["web", "fcm", "apns"] as const;
export type PushDeviceKind = (typeof PUSH_DEVICE_KINDS)[number];

/**
 * Which of Apple's two push hosts an iPhone's token belongs to, as the app
 * reports it: `sandbox` for a build from Xcode, `production` for TestFlight and
 * the store. One server reaches both.
 */
export const APNS_ENVIRONMENTS = ["sandbox", "production"] as const;
export type ApnsEnvironment = (typeof APNS_ENVIRONMENTS)[number];
