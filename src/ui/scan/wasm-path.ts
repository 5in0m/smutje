// Where the barcode reader loads its WebAssembly from: the own server, never a CDN; the build copies the file there (ADR-026).
export const ZXING_WASM_PATH = '/wasm/zxing_reader.wasm';
