// Tests reading the JSON out of a pasted chat answer (Z4).
import { describe, expect, it } from 'vitest';
import { extractProposalJson, PASTE_MAX_CHARS } from './paste.ts';

const object = '{"format":"smutje.plan-proposal","version":1}';

describe('extractProposalJson', () => {
  it('takes the json block with text before and after', () => {
    const pasted = `Gern, hier ist der Plan:\n\`\`\`json\n${object}\n\`\`\`\nGuten Appetit {sic}!`;
    expect(extractProposalJson(pasted)).toEqual({
      ok: true,
      value: { format: 'smutje.plan-proposal', version: 1 },
    });
  });

  it('takes a block without a language', () => {
    expect(extractProposalJson(`\`\`\`\n${object}\n\`\`\``).ok).toBe(true);
  });

  it('takes a bare object, also with text around it', () => {
    expect(extractProposalJson(object).ok).toBe(true);
    expect(extractProposalJson(`Hier: ${object} Fertig.`).ok).toBe(true);
  });

  it('answers no-json without a brace', () => {
    expect(extractProposalJson('Leider keine Idee.')).toEqual({ ok: false, code: 'no-json' });
  });

  it('answers bad-json for a broken object', () => {
    expect(extractProposalJson('{ "a": }')).toEqual({ ok: false, code: 'bad-json' });
    expect(extractProposalJson('```json\n{ "a": }\n```')).toEqual({ ok: false, code: 'bad-json' });
  });

  it('answers too-large over 65 536 characters, also without looking inside', () => {
    expect(extractProposalJson('x'.repeat(PASTE_MAX_CHARS + 1))).toEqual({
      ok: false,
      code: 'too-large',
    });
    expect(extractProposalJson(`${object}${' '.repeat(PASTE_MAX_CHARS - object.length)}`).ok).toBe(
      true,
    );
  });
});
