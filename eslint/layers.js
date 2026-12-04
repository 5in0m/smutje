// ESLint rule that enforces the layer order of src/ (ARCHITECTURE.md §5, ADR-001, ADR-003).
import path from 'node:path';

/**
 * Higher layers may import lower ones. Layers of equal rank may not import each other.
 * Keep this list in line with the layer order in CLAUDE.md and ADR-003; the lowest layer must be called `domain`.
 */
export const layerRanks = {
  domain: 0,
  storage: 1,
  importers: 1,
  app: 2,
  server: 3,
  ui: 3,
};

/** Packages the `domain` layer may import (exact names, no sub-paths). */
export const domainPackages = ['zod'];

/** Layers with an entry may only import from the listed layers (and their own). */
export const onlyFrom = { ui: ['domain'] };

/**
 * @param {string} file absolute file path
 * @returns {string | undefined} the layer the file belongs to
 */
function layerOf(file) {
  const parts = file.split(path.sep);
  const src = parts.lastIndexOf('src');
  const layer = src === -1 ? undefined : parts[src + 1];
  return layer !== undefined && Object.hasOwn(layerRanks, layer) ? layer : undefined;
}

/** @type {import('eslint').Rule.RuleModule} */
export const layersRule = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      direction: "Layer '{{from}}' must not import from layer '{{to}}'.",
      pureDomain: "Layer 'domain' must not import packages ('{{source}}').",
      onlyFrom: "Layer '{{from}}' may only import from {{allowed}}, not from '{{to}}'.",
    },
  },
  create(context) {
    const from = layerOf(context.filename);
    if (from === undefined) return {};

    /** @param {import('estree').Node & { source?: import('estree').Expression | null }} node */
    function check(node) {
      const source = node.source;
      if (!source || source.type !== 'Literal' || typeof source.value !== 'string') return;
      if (!source.value.startsWith('.')) {
        const testTool = source.value === 'vitest' && /\.test\.ts$/.test(context.filename);
        if (from === 'domain' && !testTool && !domainPackages.includes(source.value)) {
          context.report({ node, messageId: 'pureDomain', data: { source: source.value } });
        }
        return;
      }
      const to = layerOf(path.resolve(path.dirname(context.filename), source.value));
      if (to === undefined || to === from) return;
      const allowed = Object.hasOwn(onlyFrom, from) ? onlyFrom[from] : undefined;
      if (allowed !== undefined && !allowed.includes(to)) {
        const list = allowed.map((layer) => `'${layer}'`).join(', ');
        context.report({ node, messageId: 'onlyFrom', data: { from, to, allowed: list } });
        return;
      }
      if (layerRanks[to] >= layerRanks[from]) {
        context.report({ node, messageId: 'direction', data: { from, to } });
      }
    }

    return {
      ImportDeclaration: check,
      ExportNamedDeclaration: check,
      ExportAllDeclaration: check,
      ImportExpression: check,
    };
  },
};

export default { rules: { layers: layersRule } };
