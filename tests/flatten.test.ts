import { describe, expect, it } from 'vitest';
import { flatten, unflatten, unionKeys } from '../src/lib/flatten';

describe('flatten', () => {
  it('uses dot paths for nested objects', () => {
    expect(flatten({ name: 'Ada', address: { city: 'London', geo: { lat: 51.5 } } })).toEqual({
      name: 'Ada',
      'address.city': 'London',
      'address.geo.lat': 51.5,
    });
  });

  it('keeps arrays and nulls as values', () => {
    expect(flatten({ tags: ['a', 'b'], missing: null })).toEqual({ tags: ['a', 'b'], missing: null });
  });

  it('keeps empty objects visible', () => {
    expect(flatten({ meta: {} })).toEqual({ meta: '{}' });
  });
});

describe('unflatten', () => {
  it('rebuilds nested objects', () => {
    expect(unflatten({ name: 'Ada', 'address.city': 'London', 'address.geo.lat': 51.5 })).toEqual({
      name: 'Ada',
      address: { city: 'London', geo: { lat: 51.5 } },
    });
  });

  it('is the inverse of flatten', () => {
    const value = { a: 1, b: { c: true, d: { e: null, f: [1, { g: 2 }] } }, h: 'x' };
    expect(unflatten(flatten(value))).toEqual(value);
  });

  it('does not overwrite data when paths conflict', () => {
    expect(unflatten({ a: 1, 'a.b': 2 })).toEqual({ a: 1, 'a.b': 2 });
    expect(unflatten({ 'a.b': 2, a: 1 })).toEqual({ 'a.b': 2, a: 1 });
    expect(unflatten({ 'x.y.z': 1, 'x.y': 2, 'x.w': 3 })).toEqual({ 'x.y.z': 1, 'x.y': 2, x: { w: 3 } });
  });

  it('keeps keys with empty path segments verbatim', () => {
    expect(unflatten({ 'a..b': 1, '.x': 2, 'y.': 3 })).toEqual({ 'a..b': 1, '.x': 2, 'y.': 3 });
  });
});

describe('unionKeys', () => {
  it('returns all keys in first-seen order', () => {
    expect(unionKeys([{ a: 1, b: 2 }, { c: 3, a: 4 }, { d: 5 }])).toEqual(['a', 'b', 'c', 'd']);
  });
});
