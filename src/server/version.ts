// The version of Smutje the server names to the outside, e.g. in the user agent at Open Food Facts (ADR-027).
// Vite puts the version from package.json into the build and into Vitest (`define`, ADR-066); `pnpm dev` and
// `pnpm cli` run the server without Vite, where the constant does not exist, so they name the workshop version.
export const APP_VERSION: string = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0';
