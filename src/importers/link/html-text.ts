// Turns fragments of foreign HTML into plain text; nothing from a page is ever kept as markup (ARCHITECTURE.md §11).

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

/** Decodes in a single pass, so `&amp;lt;` becomes `&lt;` and not `<`. */
export function decodeEntities(text: string): string {
  return text.replace(/&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));/gi, (entity, dec, hex, name) => {
    if (typeof name === 'string') return NAMED_ENTITIES[name.toLowerCase()] ?? entity;
    const code = typeof dec === 'string' ? Number(dec) : parseInt(String(hex), 16);
    if (code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return entity;
    return code === 0 ? entity : String.fromCodePoint(code);
  });
}

/** Removes comments, declarations (`<!doctype>`), scripts and styles with their content, then all tags; decodes and collapses white space. */
export function stripTags(html: string): string {
  const withoutBlocks = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<![a-z][^>]*>/gi, ' ')
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<(?:script|style)\b[\s\S]*$/i, ' ');
  const withoutTags = withoutBlocks.replace(/<\/?[a-z][^>]*>/gi, ' ');
  return decodeEntities(withoutTags).replace(/\s+/g, ' ').trim();
}
