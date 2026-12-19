import * as Sentry from '@sentry/react-native';
import NetInfo from '@react-native-community/netinfo';
import { getApp } from '@react-native-firebase/app';
import { getAuth } from '@react-native-firebase/auth';
import * as Updates from 'expo-updates';
import { SENTRY_DSN } from '../config/sentry';

/**
 * The one place the app talks to Sentry. Everything else goes through the
 * helpers below, so what gets sent — and what never does — is decided here.
 *
 * What is sent: errors, the app/build/update versions, the network state, the
 * Firebase uid, and breadcrumbs (screens by route shape, sign-in state, network
 * changes, Firestore listener timings). What is not: list and item names,
 * email addresses, anything typed into the app — replays are masked in full,
 * and `sendDefaultPii` stays off.
 *
 * Imported first from the root layout, but anything importing it initialises
 * it; module evaluation happens once either way.
 */
Sentry.init({
  dsn: SENTRY_DSN,
  enabled: SENTRY_DSN !== '',
  // eas.json's channels already name the build kinds (development, preview,
  // production), so issues can be filtered by them without a separate setting.
  environment: Updates.channel || (__DEV__ ? 'development' : 'production'),
  sendDefaultPii: false,
  // Twice the default: on Android 7.2.0 every breadcrumb arrives in duplicate
  // (the JS copy and the native one), which would leave room for only 50.
  maxBreadcrumbs: 200,
  integrations: [
    // Masked completely: a replay shows the layout and where the taps went,
    // never what the lists contain.
    Sentry.mobileReplayIntegration({ maskAllText: true, maskAllImages: true, maskAllVectors: true }),
  ],
  // Nothing is sent unless an error (or a bug report) happens: the free plan
  // has 50 replays a month, and these are the ones worth having. The replay
  // then starts ~30 seconds before the error and keeps recording until the
  // session ends (60 minutes at most); 7.2.0 has no way to stop it from JS.
  replaysSessionSampleRate: 0,
  replaysOnErrorSampleRate: 1.0,
  // On iOS the native SDK logs every screen with its header title, and on a
  // list that is the list's name. Native crashes do not pass through here:
  // only a scrubbing rule in the Sentry project can drop it from those.
  beforeSend(event) {
    for (const crumb of event.breadcrumbs ?? []) {
      if (crumb.category === 'ui.lifecycle' && crumb.data) delete crumb.data.title;
    }
    return event;
  },
});

export { Sentry };

/**
 * Firebase error codes that mean "no connection right now". Offline is a normal
 * state for a shopping app, and the writes these come from are retried by the
 * SDK — reporting each would bury the real problems under expected ones.
 */
const EXPECTED_CODES = new Set(['unavailable', 'deadline-exceeded', 'cancelled', 'network-request-failed']);

/** RN Firebase prefixes codes with the module: `firestore/unavailable`. */
function errorCode(error: unknown): string | undefined {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? code.slice(code.lastIndexOf('/') + 1) : undefined;
}

/**
 * Reports an error the app handles (falls back, shows a message) but that we
 * still want to know about. Expected ones — offline, or access revoked by a
 * sign-out in progress — become breadcrumbs instead, so they still show up as
 * context if a real error follows.
 */
export function reportError(error: unknown, where: string): void {
  const code = errorCode(error);
  if (__DEV__) console.warn(`[${where}] failed:`, code, (error as Error | null)?.message);

  // Listeners attached under a user lose access the moment they sign out,
  // before the listeners themselves are torn down.
  const signingOut = code === 'permission-denied' && getAuth(getApp()).currentUser === null;
  if ((code && EXPECTED_CODES.has(code)) || signingOut) {
    breadcrumb('error', `${where}: ${code}`);
    return;
  }
  Sentry.captureException(error, { tags: { where, ...(code ? { code } : {}) } });
}

/**
 * For errors whose message is already shown to the user. A plain Error with
 * no code is one of our own ("Már van ilyen nevű tétel ezen a listán.") — an
 * expected outcome, kept only as context. Firebase errors carry a code, and
 * real bugs (TypeError and the like) a different name, so both still count.
 */
export function reportShownError(error: unknown, where: string): void {
  const ownMessage = error instanceof Error && error.name === 'Error' && errorCode(error) === undefined;
  if (ownMessage) {
    breadcrumb('error', `${where}: ${error.message}`);
    return;
  }
  reportError(error, where);
}

export function breadcrumb(category: string, message: string, data?: Record<string, unknown>): void {
  Sentry.addBreadcrumb({ category, message, data, level: 'info' });
}

/** Only the uid: enough to look the account up in Firebase, nothing personal. */
export function setSentryUser(uid: string | null): void {
  Sentry.setUser(uid ? { id: uid } : null);
}

/**
 * Network changes as breadcrumbs, and the current state on every event.
 * `isInternetReachable` is the part that matters: it is what tells "Wi-Fi with
 * no internet behind it" apart from a working connection — the case where
 * Firestore believes it is online and waits for a server it cannot reach.
 */
NetInfo.addEventListener((state) => {
  const network = {
    type: state.type,
    isConnected: state.isConnected,
    isInternetReachable: state.isInternetReachable,
  };
  Sentry.setContext('network', network);
  breadcrumb('network', `${state.type} connected=${state.isConnected} internet=${state.isInternetReachable}`, network);
});

/**
 * A stand-in exception for reports that are not thrown errors. Replays are only
 * attached to events that carry an exception, and the bug report and the
 * stalled-listener warning are exactly where seeing the screen helps most.
 */
class ReportedProblem extends Error {
  constructor(name: string, message: string) {
    super(message);
    this.name = name;
  }
}

/**
 * Sends what the user wrote, tied to an event that carries the breadcrumbs,
 * the device context and the replay of the last half minute. Offline, the SDK
 * keeps both on the device and sends them once it is back online.
 */
export function sendBugReport(message: string): void {
  const eventId = Sentry.captureException(new ReportedProblem('BugReport', 'Felhasználói hibajelentés'), {
    level: 'warning',
    tags: { type: 'user-report' },
  });
  Sentry.captureFeedback({ message, associatedEventId: eventId });
}

/** Labels already reported this run: one report per listener is enough. */
const reportedStalls = new Set<string>();

/**
 * A Firestore listener that has delivered nothing at all — neither from the
 * server nor from the device's cache — long after subscribing. Offline it
 * should answer from the cache almost at once, so this is the "list vanished
 * until the connection came back" case, caught while it is happening.
 */
export function reportStalledWatch(label: string, waitedMs: number): void {
  if (reportedStalls.has(label)) return;
  reportedStalls.add(label);
  Sentry.captureException(new ReportedProblem('WatchStalled', `Firestore watch stalled: ${label}`), {
    level: 'warning',
    tags: { type: 'watch-stalled', watch: label },
    extra: { waitedMs },
    fingerprint: ['watch-stalled', label],
  });
}

/** For the development build's test button: proves the whole path end to end. */
export function sendTestError(): void {
  Sentry.captureException(new Error('Sentry teszthiba (fejlesztői build)'), { tags: { type: 'test' } });
}
