// Entry point: mounts the Svelte interface (ADR-001).
// Must stay the first import: no schema may be built before zod is switched to jitless.
import './ui/zod-jitless.ts';
import { mount } from 'svelte';
import './ui/theme.css';
import { applyColorChoice, readColorChoice } from './ui/color-scheme.ts';
import App from './ui/App.svelte';

const target = document.getElementById('app');
if (!target) throw new Error('Missing #app element.');

applyColorChoice(readColorChoice(), false);
mount(App, { target });
