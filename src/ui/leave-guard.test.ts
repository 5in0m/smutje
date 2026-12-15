// Tests the guard against losing unsaved changes (ADR-070).
import { afterEach, expect, it } from 'vitest';
import {
  askLeave,
  hasLeaveGuard,
  isDirty,
  mayLeave,
  setLeaveGuard,
  setLeavePrompt,
} from './leave-guard.ts';

afterEach(() => {
  setLeaveGuard(undefined);
  setLeavePrompt(undefined);
});

it('asks the registered question', async () => {
  expect(await askLeave()).toBe(true);
  setLeavePrompt(() => Promise.resolve(false));
  expect(await askLeave()).toBe(false);
});

it('compares plain data', () => {
  expect(isDirty({ title: 'Suppe', tags: ['a'] }, { title: 'Suppe', tags: ['a'] })).toBe(false);
  expect(isDirty({ title: 'Suppe' }, { title: 'Suppe!' })).toBe(true);
  expect(isDirty(undefined, undefined)).toBe(false);
  expect(isDirty(undefined, { title: '' })).toBe(true);
});

it('lets go without a guard', async () => {
  expect(hasLeaveGuard()).toBe(false);
  expect(await mayLeave()).toBe(true);
});

it('asks the guard and follows its answer', async () => {
  setLeaveGuard(() => Promise.resolve(false));
  expect(hasLeaveGuard()).toBe(true);
  expect(await mayLeave()).toBe(false);
  setLeaveGuard(() => Promise.resolve(true));
  expect(await mayLeave()).toBe(true);
});

it('removes the guard', async () => {
  setLeaveGuard(() => Promise.resolve(false));
  setLeaveGuard(undefined);
  expect(hasLeaveGuard()).toBe(false);
  expect(await mayLeave()).toBe(true);
});
