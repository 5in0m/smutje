// Tests for the helpers of the avoided-groups choice (M10, ADR-059).
import { describe, expect, it } from 'vitest';
import { isExcepted, isGroupOn, toggleExcept, toggleGroup } from './avoid-groups.ts';

describe('toggleGroup', () => {
  it('switches a group on without exceptions and off again', () => {
    const on = toggleGroup([], 'milch');
    expect(on).toEqual([{ group: 'milch', except: [] }]);
    expect(isGroupOn(on, 'milch')).toBe(true);
    expect(toggleGroup(on, 'milch')).toEqual([]);
  });
  it('keeps the other groups', () => {
    const value = [{ group: 'ei' as const, except: ['x'] }];
    expect(toggleGroup(value, 'milch')).toHaveLength(2);
  });
});

describe('toggleExcept', () => {
  it('adds and removes an exception of that group only', () => {
    const value = [
      { group: 'milch' as const, except: [] },
      { group: 'ei' as const, except: [] },
    ];
    const one = toggleExcept(value, 'milch', 'butter');
    expect(one[0]).toEqual({ group: 'milch', except: ['butter'] });
    expect(one[1]).toEqual({ group: 'ei', except: [] });
    expect(isExcepted(one, 'milch', 'butter')).toBe(true);
    expect(toggleExcept(one, 'milch', 'butter')[0]?.except).toEqual([]);
  });
  it('does nothing for a group that is off', () => {
    expect(toggleExcept([], 'milch', 'butter')).toEqual([]);
  });
});
