// Lint configuration: strict types, security rules and layer order (ADR-001).
import js from '@eslint/js';
import svelte from 'eslint-plugin-svelte';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import layers from './eslint/layers.js';
import svelteConfig from './svelte.config.js';

const htmlSinks = ['innerHTML', 'outerHTML', 'insertAdjacentHTML'].map((property) => ({
  property,
  message: 'Do not write HTML strings into the DOM.',
}));

export default tseslint.config(
  {
    // Git-ignored paths also belong here: ESLint does not read `.gitignore`.
    ignores: [
      'dist/',
      'dist-server/',
      'data/',
      '.data-e2e/',
      'node_modules/',
      'test-results/',
      'playwright-report/',
      'blob-report/',
      'coverage/',
      'privat/',
      '.claude/',
      '.claude/worktrees/',
    ],
  },
  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  svelte.configs.recommended,
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
        extraFileExtensions: ['.svelte'],
      },
    },
    plugins: { local: layers },
    rules: {
      'local/layers': 'error',
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      'no-restricted-properties': [
        'error',
        ...htmlSinks,
        { object: 'document', property: 'write', message: 'Do not use document.write.' },
      ],
      'svelte/no-at-html-tags': 'error',
    },
  },
  {
    files: ['**/*.svelte', '**/*.svelte.ts'],
    languageOptions: {
      parserOptions: { parser: tseslint.parser, svelteConfig },
    },
  },
  {
    files: ['src/**'],
    languageOptions: { globals: globals.browser },
    rules: {
      'no-restricted-properties': [
        'error',
        ...htmlSinks,
        { object: 'document', property: 'write', message: 'Do not use document.write.' },
        {
          object: 'Math',
          property: 'random',
          message:
            'Randomness comes in as a seeded generator or a parameter, so that results stay reproducible.',
        },
      ],
    },
  },
  {
    // Own tsconfig (lib WebWorker instead of DOM), see tsconfig.sw.json.
    files: ['src/ui/sw/**'],
    languageOptions: {
      globals: globals.serviceworker,
      parserOptions: {
        projectService: false,
        project: ['./tsconfig.sw.json'],
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    files: ['src/server/**', 'scripts/**', 'eslint/**', '*.config.js', '*.config.ts'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['**/*.js'],
    extends: [tseslint.configs.disableTypeChecked],
  },
);
