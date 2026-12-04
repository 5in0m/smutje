// Ambient types for Vite and Svelte files (ADR-001).
/// <reference types="svelte" />
/// <reference types="vite/client" />

/** Version from package.json, set by vite.config.ts at build time (ADR-066). */
declare const __APP_VERSION__: string;
/** Repository address from package.json (`repository.url`), set at build time (AGPL §13, ADR-066). */
declare const __SOURCE_URL__: string;
