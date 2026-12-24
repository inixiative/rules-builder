import { describe, expect, test } from 'bun:test';
import type { Condition, FieldMap } from '@inixiative/json-rules';
import {
  type ArrayNode,
  buildRoot,
  type GroupNode,
  type LeafNode,
} from '../src/builder/buildNodes';
import {
  type Decoration,
  describeFacets,
  type Facet,
  facetId,
  matchFacet,
  stampFacetIds,
} from '../src/schema/decoration';
import { describeScopeFields, resolve, viewRoot, withAllRelations } from '../src/schema/surface';

const text = { kind: 'scalar', type: 'String' } as const;
const to = (type: string, isList = false) => ({ kind: 'object', type, isList }) as const;
const map: FieldMap = {
  models: {
    User: {
      fields: {
        joinedAt: { kind: 'scalar', type: 'DateTime' },
        name: text,
        account: to('Account'),
        orders: to('Order', true),
      },
    },
    Account: { fields: { name: text, tier: text, region: to('Region') } },
    Region: { fields: { code: text } },
    Order: {
      fields: {
        code: text,
        status: text,
        meta: { kind: 'scalar', type: 'Json' },
        region: to('Region'),
      },
    },
  },
};
const lens = resolve(withAllRelations({ maps: { app: map }, mapName: 'app', model: 'User' }));
const scope = viewRoot(lens);
const is = (field: string, value: unknown) => ({ field, operator: 'equals', value }) as Condition;
const anyOrder = (...rules: Condition[]) =>
  ({ field: 'orders', arrayOperator: 'any', condition: { all: rules } }) as Condition;
const labelOf = (facets: Facet[], node: Condition) => matchFacet(scope, { facets }, node)?.label;
const seedOf = (facet: Facet) => describeFacets(scope, { facets: [facet] })[0].seed as Condition;

describe('a preset is told from another by its values', () => {
  const joinedAfter = (value: unknown): Facet => ({
    label: `Joined after ${value}`,
    condition: { field: 'joinedAt', dateOperator: 'after', value } as Facet['condition'],
  });

  test('two dates', () => {
    const [early, late] = [new Date('2020-01-01'), new Date('2025-01-01')].map(joinedAfter);
    expect(facetId(early)).not.toBe(facetId(late));
    expect(labelOf([early], late.condition as Condition)).toBeUndefined();
  });

  test('a date, and the text it is saved as', () => {
    const preset = joinedAfter(new Date('2020-01-01'));
    const saved = JSON.parse(JSON.stringify(preset.condition));
    expect(labelOf([preset], saved)).toBe(preset.label as string);
  });

  test('two patterns', () => {
    const matching = (value: RegExp): Facet => ({
      condition: { field: 'name', operator: 'match', value },
    });
    expect(facetId(matching(/a/))).not.toBe(facetId(matching(/b/)));
    expect(facetId(matching(/a/))).not.toBe(facetId(matching(/a/i)));
  });
});

test('a preset with a key set to undefined is the one without it', () => {
  const preset: Facet = {
    label: 'Has orders',
    condition: { field: 'orders', arrayOperator: 'notEmpty', condition: undefined },
  };
  expect(labelOf([preset], { field: 'orders', arrayOperator: 'notEmpty' })).toBe('Has orders');
});

describe("a facet's fixed where", () => {
  const whole: Facet = { path: 'account', label: 'Account' };
  const gold: Facet = { path: 'account', label: 'Gold', where: is('account.tier', 'gold') };
  const goldAcme: Facet = {
    path: 'account',
    label: 'Gold Acme',
    where: { all: [is('account.tier', 'gold'), is('account.name', 'Acme')] },
  };

  test('goes to the branch that says the most, whichever is listed first', () => {
    const node = { all: [is('account.tier', 'gold'), is('account.name', 'Acme')] };
    expect(labelOf([whole, gold, goldAcme], node)).toBe('Gold Acme');
    expect(labelOf([goldAcme, gold, whole], node)).toBe('Gold Acme');
  });

  test('is a branch in any order, as it is a collection', () => {
    const node = {
      all: [
        is('account.region.code', 'EU'),
        is('account.name', 'Acme'),
        is('account.tier', 'gold'),
      ],
    };
    expect(labelOf([goldAcme], node)).toBe('Gold Acme');
    const paid: Facet = { path: 'orders.code', label: 'Paid', where: is('status', 'paid') };
    expect(labelOf([paid], anyOrder(is('code', 'x'), is('status', 'paid')))).toBe('Paid');
  });
});

describe('a value column one relation past the list', () => {
  const regional: Facet = { path: 'orders.region.code', label: 'Order region' };

  test('is recognized by its whole path', () => {
    expect(labelOf([regional], seedOf(regional))).toBe('Order region');
    expect(labelOf([regional], anyOrder(is('region.code', 'EU')))).toBe('Order region');
  });

  test('is not another column of the same name', () => {
    expect(labelOf([regional], anyOrder(is('code', 'x')))).toBeUndefined();
  });

  test('is the field its rows pick', () => {
    const decoration: Decoration = { facets: [regional] };
    const fields = [...describeFacets(scope, decoration), ...describeScopeFields(scope)];
    const saved = stampFacetIds({ all: [seedOf(regional)] }, scope, decoration);
    const root = buildRoot(saved, lens, fields, 4, () => {}, { decoration }) as GroupNode;
    const row = (root.children[0] as ArrayNode).condition?.children[0] as LeafNode;
    expect(row.field?.value).toBe('region.code');
    expect(row.field?.options.map(({ value }) => value)).toContain('region.code');
    expect(row.operator?.options.length).toBeGreaterThan(0);
  });
});

test('a Json value column is recognized below a bracket as below a dot', () => {
  const meta: Facet = { path: 'orders.meta', label: 'Order meta' };
  expect(labelOf([meta], anyOrder(is('meta.color', 'red')))).toBe('Order meta');
  expect(labelOf([meta], anyOrder(is('meta["color"]', 'red')))).toBe('Order meta');
});
