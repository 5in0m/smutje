// Turns a fetched body into text using the charset from the content type, falling back to UTF-8 (ADR-030).

function decoderFor(contentType: string): TextDecoder {
  const charset = /charset\s*=\s*"?([^";\s]+)/i.exec(contentType)?.[1];
  try {
    return new TextDecoder(charset ?? 'utf-8', { fatal: false });
  } catch {
    return new TextDecoder('utf-8', { fatal: false });
  }
}

export function decodeBody(body: Uint8Array, contentType: string): string {
  return decoderFor(contentType).decode(body);
}
