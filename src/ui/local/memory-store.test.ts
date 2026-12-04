// Runs the cases of the device store for the memory store (ADR-017).
import { describeLocalStore } from './store-contract.ts';
import { createMemoryStore } from './memory-store.ts';

let ids = 0;
describeLocalStore(() =>
  createMemoryStore(() => {
    ids += 1;
    return `device-${String(ids)}`;
  }),
);
