// Tests the layer rule itself; the cases follow `layerRanks` and `onlyFrom`, so they stay valid when the layers change (ARCHITECTURE.md §5, ADR-001, ADR-003).
import { RuleTester } from 'eslint';
import { describe, it } from 'vitest';
import { layerRanks, layersRule, onlyFrom } from './layers.js';

RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester();
const file = (layer: string): string => `/project/src/${layer}/file.ts`;
const importOf = (layer: string): string => `import x from '../${layer}/thing.ts';`;

const layers = Object.entries(layerRanks);
const restriction = (from: string): readonly string[] | undefined =>
  Object.hasOwn(onlyFrom, from) ? onlyFrom[from as keyof typeof onlyFrom] : undefined;
const pairs = layers.flatMap(([from, fromRank]) =>
  layers
    .filter(([to]) => to !== from)
    .map(([to, toRank]) => {
      const listed = restriction(from);
      const restricted = listed !== undefined && !listed.includes(to);
      return { from, to, allowed: toRank < fromRank && !restricted, restricted };
    }),
);

tester.run('layers', layersRule, {
  valid: [
    ...pairs
      .filter((pair) => pair.allowed)
      .map((pair) => ({ filename: file(pair.from), code: importOf(pair.to) })),
    { filename: file('domain'), code: "import { z } from 'zod';" },
    { filename: '/project/src/domain/model/schema.ts', code: "import { z } from 'zod';" },
    { filename: file('domain'), code: "import x from './solid.ts';" },
    { filename: file('domain'), code: "import x from './nested/deeper/thing.ts';" },
    { filename: file('ui'), code: "import { mount } from 'svelte';" },
    { filename: '/project/src/domain/rng.test.ts', code: "import { it } from 'vitest';" },
    { filename: '/project/src/main.ts', code: "import App from './ui/App.svelte';" },
  ],
  invalid: [
    ...pairs
      .filter((pair) => !pair.allowed)
      .map((pair) => ({
        filename: file(pair.from),
        code: importOf(pair.to),
        errors: [{ messageId: pair.restricted ? ('onlyFrom' as const) : ('direction' as const) }],
      })),
    {
      filename: file('domain'),
      code: "import * as lib from 'some-package';",
      errors: [{ messageId: 'pureDomain' }],
    },
    {
      filename: file('domain'),
      code: "import { z } from 'zod/mini';",
      errors: [{ messageId: 'pureDomain' }],
    },
    {
      filename: file('ui'),
      code: "export * from '../app/thing.ts';",
      errors: [
        {
          messageId: 'onlyFrom',
          data: { from: 'ui', to: 'app', allowed: "'domain'" },
        },
      ],
    },
    {
      filename: file('domain'),
      code: "import fs from 'node:fs';",
      errors: [{ messageId: 'pureDomain' }],
    },
    {
      filename: file('domain'),
      code: "import { it } from 'vitest';",
      errors: [{ messageId: 'pureDomain' }],
    },
    {
      filename: '/project/src/domain/rng.test.ts',
      code: "import fs from 'node:fs';",
      errors: [{ messageId: 'pureDomain' }],
    },
    {
      filename: file('storage'),
      code: "export * from '../ui/screen.ts';",
      errors: [{ messageId: 'direction' }],
    },
    {
      filename: file('app'),
      code: "const m = import('../ui/screen.ts');",
      errors: [{ messageId: 'direction' }],
    },
  ],
});
