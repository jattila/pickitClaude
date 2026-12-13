// Sentry's wrapper around Expo's default Metro config: it stamps a Debug ID
// into every bundle and its source map, which is how Sentry matches a stack
// trace to the right source map — for EAS Update bundles too, where there is no
// release to match on.
const { getSentryExpoConfig } = require('@sentry/react-native/metro');

module.exports = getSentryExpoConfig(__dirname);
