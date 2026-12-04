// Single definition of the Content Security Policy for the build and the server header (ADR-001, ADR-003).

const directives: readonly (readonly [string, string])[] = [
  ['default-src', "'none'"],
  // WebAssembly of the barcode reader, only from the own server; never 'unsafe-eval' (ADR-026).
  ['script-src', "'self' 'wasm-unsafe-eval'"],
  ['style-src', "'self'"],
  ['img-src', "'self'"],
  ['font-src', "'self'"],
  ['connect-src', "'self'"],
  ['manifest-src', "'self'"],
  ['worker-src', "'self'"],
  ['base-uri', "'none'"],
  ['form-action', "'none'"],
];

/** Policy for the `<meta>` tag of the production build. */
export const contentSecurityPolicy = directives
  .map(([name, value]) => `${name} ${value}`)
  .join('; ');

/** Policy for the HTTP header; `frame-ancestors` is not allowed in `<meta>`. */
export const contentSecurityPolicyHeader = `${contentSecurityPolicy}; frame-ancestors 'none'`;
