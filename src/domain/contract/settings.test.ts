// Tests the household settings formats: only the page's fields, strict, version may be null (ADR-008).
import { describe, expect, it } from 'vitest';
import { defaultSettings } from '../model/settings.ts';
import {
  householdResponse,
  householdSettingsSchema,
  ignoredTermsResponse,
  setIgnoredTermsRequest,
  updateHouseholdRequest,
} from './settings.ts';

const { aiMonthlyBudgetEur, aiPlanning, ...household } = defaultSettings;

describe('householdSettingsSchema', () => {
  it('takes the household fields', () => {
    expect(householdSettingsSchema.parse(household)).toEqual(household);
  });

  it('rejects the AI budget', () => {
    expect(householdSettingsSchema.safeParse({ ...household, aiMonthlyBudgetEur }).success).toBe(
      false,
    );
  });

  it('rejects the switch „Planen mit KI“, which belongs to the page „KI“ (M6)', () => {
    expect(householdSettingsSchema.safeParse({ ...household, aiPlanning }).success).toBe(false);
  });
});

describe('householdResponse', () => {
  it('allows version null for the defaults', () => {
    expect(householdResponse.safeParse({ settings: household, version: null }).success).toBe(true);
    expect(householdResponse.safeParse({ settings: household, version: 0 }).success).toBe(false);
  });
});

describe('updateHouseholdRequest', () => {
  it('needs the version and nothing else besides the settings', () => {
    expect(updateHouseholdRequest.safeParse({ settings: {}, version: 2 }).success).toBe(true);
    expect(updateHouseholdRequest.safeParse({ settings: {} }).success).toBe(false);
    expect(updateHouseholdRequest.safeParse({ settings: {}, version: 1, x: 1 }).success).toBe(
      false,
    );
  });
});

describe('ignored terms', () => {
  it('reads with a version that may be null and writes strictly', () => {
    expect(ignoredTermsResponse.safeParse({ terms: ['wasser'], version: null }).success).toBe(true);
    expect(setIgnoredTermsRequest.safeParse({ terms: [' Wasser'], version: 1 }).success).toBe(true);
    expect(setIgnoredTermsRequest.safeParse({ terms: [] }).success).toBe(false);
    expect(setIgnoredTermsRequest.safeParse({ terms: [], version: 1, x: 1 }).success).toBe(false);
  });
});
