// Version and source link at the bottom of the settings page: development state for 0.0.0, only https links (AGPL §13, ADR-066).
import { de } from './i18n/de.ts';

/** Text of the version and the link to the source code, or `undefined` without a safe address. */
export function about(
  version: string,
  sourceUrl: string,
): { version: string; sourceUrl: string | undefined } {
  return {
    version: version === '0.0.0' ? de.settings.devVersion : de.settings.version(version),
    sourceUrl: sourceUrl.startsWith('https://') ? sourceUrl : undefined,
  };
}

/** Version and source link of this build, from package.json via vite.config.ts. */
export function buildAbout(): { version: string; sourceUrl: string | undefined } {
  return about(__APP_VERSION__, __SOURCE_URL__);
}
