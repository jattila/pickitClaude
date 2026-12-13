import * as Application from 'expo-application';
import * as Updates from 'expo-updates';

/**
 * What a tester reads out when reporting a bug: the store version and build
 * number of the binary, and when the JavaScript running on top of it was
 * published — the two can differ, since OTA updates replace only the latter.
 */
export function appVersionLabel(): string {
  const version = `Verzió ${Application.nativeApplicationVersion ?? '?'} (${Application.nativeBuildVersion ?? '?'})`;
  if (__DEV__) return `${version} · fejlesztői build`;
  if (Updates.isEmbeddedLaunch || !Updates.createdAt) return `${version} · beépített`;
  const published = Updates.createdAt.toLocaleString('hu-HU', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
  return `${version} · frissítés: ${published}`;
}
