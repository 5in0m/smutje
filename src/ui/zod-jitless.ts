// Turns off zod's eval probe in the browser; imported first by src/main.ts, before any schema is built (ARCHITECTURE.md §11).
// zod checks `new Function` when an object schema is created; the strict CSP reports that as a violation.
import { z } from 'zod';

z.config({ jitless: true });
