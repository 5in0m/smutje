// Reads a recipe exported by Mela as Markdown into the same shape as a `.melarecipe` (ADR-010).

type MelaFields = Record<string, string>;

const NUMBERED = /^\d+[.)]\s+/;

/** `# Title`, free lines, `Quelle:`/`Portionen:`, `## Zutaten` with `###` groups, `## Anleitung`. */
export function markdownToMela(markdown: string): MelaFields {
  const result: MelaFields = {};
  const intro: string[] = [];
  const other: string[] = [];
  const ingredients: string[] = [];
  const steps: string[] = [];
  let section: 'intro' | 'ingredients' | 'steps' | 'other' = 'intro';

  for (const raw of markdown.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith('# ') && result['title'] === undefined) {
      result['title'] = line.slice(2).trim();
      continue;
    }
    if (/^##\s/.test(line)) {
      const name = line.replace(/^##\s+/, '').toLowerCase();
      if (name.startsWith('zutaten')) section = 'ingredients';
      else if (name.startsWith('anleitung') || name.startsWith('zubereitung')) section = 'steps';
      else {
        section = 'other';
        other.push(line.replace(/^##\s+/, ''));
      }
      continue;
    }
    if (line === '') continue;
    if (section === 'ingredients') {
      if (line.startsWith('###')) {
        ingredients.push(
          `# ${line
            .replace(/^#+\s*/, '')
            .replace(/:$/, '')
            .trim()}`,
        );
      } else ingredients.push(line.replace(/^[-*+]\s+/, ''));
    } else if (section === 'steps') steps.push(line.replace(NUMBERED, ''));
    else if (section === 'other') other.push(line);
    else {
      const source = /^Quelle:\s*(.*)$/.exec(line);
      const servings = /^Portionen:\s*(.*)$/.exec(line);
      if (source?.[1] !== undefined) {
        const link =
          /\((https?:\/\/[^)\s]+)\)/.exec(source[1]) ?? /(https?:\/\/\S+)/.exec(source[1]);
        if (link?.[1] !== undefined) result['link'] = link[1];
      } else if (servings?.[1] !== undefined) result['yield'] = servings[1].trim();
      else intro.push(line);
    }
  }
  result['text'] = intro.join('\n');
  result['notes'] = other.join('\n');
  result['ingredients'] = ingredients.join('\n');
  result['instructions'] = steps.join('\n');
  return result;
}
