// Tests convertFor and baseUnitOf: conversion over a food's measures (P38, ADR-057).
import { describe, expect, it } from 'vitest';
import { baseUnitOf, convertFor } from './measure.ts';

describe('convertFor K10 units', () => {
  it('converts sprigs and sticks over the measures', () => {
    expect(convertFor(5, 'zweig', 'bund', { gPerUnit: { zweig: 0.5, bund: 20 } })).toBe(0.125);
    expect(convertFor(2, 'stange', 'g', { gPerUnit: { stange: 40 } })).toBe(80);
  });
});

describe('convertFor', () => {
  it('converts volume and mass over the density', () => {
    expect(convertFor(200, 'ml', 'g', { gPerMl: 1.03 })).toBe(206);
    expect(convertFor(206, 'g', 'ml', { gPerMl: 1.03 })).toBeCloseTo(200, 6);
    expect(convertFor(2, 'el', 'g', { gPerMl: 0.6 })).toBe(18);
  });

  it('converts count units over their weight', () => {
    expect(convertFor(2, 'stueck', 'g', { gPerUnit: { stueck: 80 } })).toBe(160);
    expect(convertFor(1, 'kg', 'stueck', { gPerUnit: { stueck: 250 } })).toBe(4);
    expect(convertFor(1, 'zehe', 'stueck', { gPerUnit: { zehe: 4, stueck: 50 } })).toBe(0.08);
  });

  it('gives nothing without a measure', () => {
    expect(convertFor(200, 'ml', 'g', {})).toBeUndefined();
    expect(convertFor(1, 'dose', 'g', { gPerUnit: { stueck: 100 } })).toBeUndefined();
  });

  it('converts within a family without measures', () => {
    expect(convertFor(1, 'kg', 'g', {})).toBe(1000);
  });

  it('wants both units or neither', () => {
    expect(convertFor(5, undefined, undefined, {})).toBe(5);
    expect(convertFor(5, 'g', undefined, {})).toBeUndefined();
  });
});

describe('baseUnitOf', () => {
  it('names g, ml or the unit itself', () => {
    expect(baseUnitOf('mass', 'kg')).toBe('g');
    expect(baseUnitOf('volume', 'el')).toBe('ml');
    expect(baseUnitOf('stueck', 'stueck')).toBe('stueck');
    expect(baseUnitOf('-', undefined)).toBeUndefined();
  });
});
