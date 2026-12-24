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
const someOrder = (...rules: Condition[]) =>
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

  test('two patterns', () => {
    const matching = (value: RegExp | string): Facet => ({
      condition: { field: 'name', operator: 'match', value },
    });
    expect(facetId(matching(/a/))).not.toBe(facetId(matching(/b/)));
    expect(facetId(matching(/a/))).not.toBe(facetId(matching(/a/i)));
    expect(facetId(matching(/a/))).not.toBe(facetId(matching('/a/')));
  });
});

test('a preset holding a date is still it once the date is saved as text', () => {
  const condition = { field: 'joinedAt', dateOperator: 'after', value: new Date('2020-01-01') };
  const preset = { label: 'Joined in the twenties', condition } as Facet;
  const saved = JSON.parse(JSON.stringify(condition));
  expect(labelOf([preset], saved)).toBe('Joined in the twenties');
});

test('a preset with a key set to undefined is the one without it', () => {
  const preset: Facet = {
    label: 'Has orders',
    condition: { field: 'orders', arrayOperator: 'notEmpty', condition: undefined },
  };
  expect(labelOf([preset], { field: 'orders', arrayOperator: 'notEmpty' })).toBe('Has orders');
});

describe("a rule holding a facet's fixed where", () => {
  const whole: Facet = { path: 'account', label: 'Account' };
  const gold: Facet = { path: 'account', label: 'Gold', where: is('account.tier', 'gold') };
  const goldAcme: Facet = {
    path: 'account',
    label: 'Gold Acme',
    where: { all: [is('account.tier', 'gold'), is('account.name', 'Acme')] },
  };

  test('is the branch with the most of it, whichever is listed first', () => {
    const node = { all: [is('account.tier', 'gold'), is('account.name', 'Acme')] };
    expect(labelOf([whole, gold, goldAcme], node)).toBe('Gold Acme');
    expect(labelOf([goldAcme, gold, whole], node)).toBe('Gold Acme');
  });

  test('is the branch or the collection in whatever order its clauses stand', () => {
    const node = {
      all: [
        is('account.region.code', 'EU'),
        is('account.name', 'Acme'),
        is('account.tier', 'gold'),
      ],
    };
    expect(labelOf([goldAcme], node)).toBe('Gold Acme');
    const paid: Facet = { path: 'orders.code', label: 'Paid', where: is('status', 'paid') };
    expect(labelOf([paid], someOrder(is('code', 'x'), is('status', 'paid')))).toBe('Paid');
  });
});

describe('a value column one relation past the list', () => {
  const regional: Facet = { path: 'orders.region.code', label: 'Order region' };

  test('is recognized by its whole path', () => {
    expect(labelOf([regional], seedOf(regional))).toBe('Order region');
    expect(labelOf([regional], someOrder(is('region.code', 'EU')))).toBe('Order region');
  });

  test('is not another column of the same name', () => {
    expect(labelOf([regional], someOrder(is('code', 'x')))).toBeUndefined();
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
  expect(labelOf([meta], someOrder(is('meta.color', 'red')))).toBe('Order meta');
  expect(labelOf([meta], someOrder(is('meta["color"]', 'red')))).toBe('Order meta');
});

describe('a branch without a fixed where', () => {
  const account: Facet = {
    path: 'account',
    label: 'Account',
    selectors: [{ field: 'account.tier' }],
  };
  const tiers = { any: [is('account.tier', 'gold'), is('account.tier', 'silver')] };

  test('is still it once a load has put its rows in a group', () => {
    const saved = { all: [tiers, is('account.name', 'Acme')] };
    const loaded = stampFacetIds({ all: [saved] }, scope, { facets: [account] }) as {
      all: Condition[];
    };
    const [first] = loaded.all as { all: Condition[] }[];
    expect(first.all).toEqual([tiers, { all: [is('account.name', 'Acme')] }]);
    expect(labelOf([account], saved)).toBe('Account');
    expect(labelOf([account], { all: first.all })).toBe('Account');
  });

  test('is none where a rule in any of its groups is on another field', () => {
    const mixed = { all: [is('account.tier', 'gold'), { any: [is('name', 'Ann')] }] };
    expect(labelOf([account], mixed)).toBeUndefined();
  });

  test('is none for a group that only holds other groups', () => {
    expect(labelOf([account], { all: [tiers, tiers] })).toBe('Account');
    const named = { any: [is('account.name', 'Acme'), is('account.tier', 'gold')] };
    expect(labelOf([account], { all: [named, named] })).toBeUndefined();
  });
});

describe('of the facets a rule could be, it is the closest', () => {
  const labelsOf = (facets: Facet[], node: Condition) =>
    [facets, [...facets].reverse()].map((listed) => labelOf(listed, node));

  test('a relation of a relation, where every rule is on that one', () => {
    const facets = [
      { path: 'account', label: 'Account' },
      { path: 'account.region', label: 'Region' },
    ];
    expect(labelsOf(facets, { all: [is('account.region.code', 'EU')] })).toEqual([
      'Region',
      'Region',
    ]);
  });

  test('a value of a list, where the rule has a row on it', () => {
    const facets = [
      { path: 'orders', label: 'Orders' },
      { path: 'orders.code', label: 'Code' },
    ];
    expect(labelsOf(facets, someOrder(is('code', 'x')))).toEqual(['Code', 'Code']);
    expect(labelsOf(facets, someOrder(is('status', 'paid')))).toEqual(['Orders', 'Orders']);
  });

  test('the value its rows are on, where a picked selector could be any of theirs', () => {
    const selectors = [{ field: 'status' }];
    const facets = [
      { path: 'orders.code', label: 'Code', selectors },
      { path: 'orders.meta', label: 'Meta', selectors },
    ];
    const picked = someOrder(is('status', 'paid'), { all: [is('code', 'x')] });
    expect(labelsOf(facets, picked)).toEqual(['Code', 'Code']);
  });
});

describe('a value facet of a list', () => {
  const code: Facet = { path: 'orders.code', label: 'Code' };

  test('is found by a row on its column in any group', () => {
    const nested = { any: [{ all: [is('code', 'x'), is('status', 'paid')] }, is('status', 'new')] };
    expect(labelOf([code], someOrder(nested, is('status', 'open')))).toBe('Code');
  });

  test('is found in a condition saved without a group', () => {
    const bare = { field: 'orders', arrayOperator: 'any', condition: is('code', 'x') } as Condition;
    expect(labelOf([code], bare)).toBe('Code');
  });
});

test('a rule whose field is no text is no facet', () => {
  const broken = { all: [{ field: 7, operator: 'equals', value: 1 } as unknown as Condition] };
  expect(labelOf([{ path: 'account', label: 'Account' }], broken)).toBeUndefined();
});

describe('a rule inside an if', () => {
  const beside = (field: string) =>
    ({
      all: [is('account.tier', 'gold'), { if: is(field, 'x'), then: is(field, 'y') }],
    }) as Condition;

  test('is one of the rules a branch is told by', () => {
    const account: Facet = { path: 'account', label: 'Account' };
    expect(labelOf([account], beside('account.name'))).toBe('Account');
    expect(labelOf([account], beside('name'))).toBeUndefined();
  });

  test('is one of the rows a value facet of a list is found by', () => {
    const rule = { if: is('status', 'paid'), then: is('code', 'x') } as Condition;
    expect(labelOf([{ path: 'orders.code', label: 'Code' }], someOrder(rule))).toBe('Code');
  });
});

test('a branch with a fixed where is none beside a rule on another field', () => {
  const gold: Facet = { path: 'account', label: 'Gold', where: is('account.tier', 'gold') };
  const beside = (field: string) => ({ all: [is('account.tier', 'gold'), is(field, 'x')] });
  expect(labelOf([gold], beside('account.name'))).toBe('Gold');
  expect(labelOf([gold], beside('$.account.name'))).toBe('Gold');
  expect(labelOf([gold], beside('name'))).toBeUndefined();
});

test('a fixed where of a branch may itself be on another field', () => {
  const ann: Facet = { path: 'account', label: "Ann's", where: is('name', 'Ann') };
  expect(labelOf([ann], { all: [is('name', 'Ann'), is('account.tier', 'gold')] })).toBe("Ann's");
});

test('an array rule without a condition reads no value, though its list has the name of one', () => {
  const nested: FieldMap = {
    models: {
      User: { fields: { notes: to('Note', true) } },
      Note: { fields: { notes: text } },
    },
  };
  const at = viewRoot(
    resolve(withAllRelations({ maps: { app: nested }, mapName: 'app', model: 'User' })),
  );
  const facets = [{ path: 'notes.notes', label: 'Text' }];
  const node = { field: 'notes', arrayOperator: 'notEmpty' } as Condition;
  expect(matchFacet(at, { facets }, node)).toBeUndefined();
});

test('the stamp says which facet a node is where it could be several', () => {
  const facets: Facet[] = [
    { path: 'account', label: 'Account' },
    { path: 'account.region', label: 'Region' },
  ];
  const node = { all: [is('account.region.code', 'EU')], __facetId: 'app:User/account' };
  expect(labelOf(facets, node)).toBe('Account');
  expect(labelOf(facets, { ...node, __facetId: undefined } as Condition)).toBe('Region');
});
