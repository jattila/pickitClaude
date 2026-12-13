/**
 * Where error reports go. A DSN is not a secret: it only allows sending
 * events to the project, and it ships inside every build anyway.
 *
 * Kept in JS rather than in app.json on purpose. App config feeds the
 * fingerprint runtime version, so a value there could only change with a new
 * native build; here an OTA update can change it.
 *
 * Empty turns reporting off entirely (Sentry.init's `enabled`), which is also
 * what a fresh checkout without a Sentry project gets.
 */
export const SENTRY_DSN: string =
  'https://99825cbcf28db67251b2744d135ab7a1@o4511563959762944.ingest.de.sentry.io/4512573746905168';
