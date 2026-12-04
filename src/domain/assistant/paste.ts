// Reads the answer pasted from a chat: the JSON of the first code block, else from the first „{“ to the last „}“; only `JSON.parse`, the schema check follows on the server (Z4, ADR-037).

export const PASTE_MAX_CHARS = 65_536;

export type PasteResult =
  { ok: true; value: unknown } | { ok: false; code: 'too-large' | 'no-json' | 'bad-json' };

const FENCE = /```[ \t]*(?:json)?[ \t]*\r?\n([\s\S]*?)```/i;

export function extractProposalJson(pasted: string): PasteResult {
  if (pasted.length > PASTE_MAX_CHARS) return { ok: false, code: 'too-large' };
  const fenced = FENCE.exec(pasted)?.[1];
  let candidate = fenced;
  if (candidate === undefined || !candidate.includes('{')) {
    const start = pasted.indexOf('{');
    const end = pasted.lastIndexOf('}');
    if (start === -1 || end < start) return { ok: false, code: 'no-json' };
    candidate = pasted.slice(start, end + 1);
  }
  try {
    return { ok: true, value: JSON.parse(candidate) as unknown };
  } catch {
    return { ok: false, code: 'bad-json' };
  }
}
