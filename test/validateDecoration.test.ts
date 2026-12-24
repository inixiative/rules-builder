import { describe, expect, test } from 'bun:test';
import type { Condition, FieldMap } from '@inixiative/json-rules';
import { difference } from 'es-toolkit';
import { buildRoot, type GroupNode } from '../src/builder/buildNodes';
import {
  consumedTopFields,
  type Decoration,
  describeFacets,
  type Facet,
  facetElementLeaf,
  modelFacets,
  validateDecoration,
} from '../src/schema/decoration';
import { describeScopeFields, resolve, viewRoot, withAllRelations } from '../src/schema/surface';

const text = { kind: 'scalar', type: 'String' } as const;
const to = (type: string, isList = false) => ({ kind: 'object', type, isList }) as const;
const map: FieldMap = {
  models: {
    User: { fields: { name: text, account: to('Account'), orders: to('Order', true) } },
    Account: { fields: { tier: text, name: text, contracts: to('Contract', true) } },
    Contract: { fields: { status: text } },
    Order: {
      fields: {
        code: text,
        status: text,
        tags: { ...text, isList: true },
        meta: { kind: 'scalar', type: 'Json' },
        region: to('Region'),
        items: to('Item', true),
      },
    },
    Item: { fields: { sku: text, status: text } },
    Region: { fields: { code: text } },
  },
};
const source = withAllRelations({ maps: { app: map }, mapName: 'app', model: 'User' });
const lens = resolve(source);
const is = (field: string, value: unknown) => ({ field, operator: 'equals', value }) as Condition;
const violationsOf = (...facets: Facet[]) => validateDecoration(lens, { facets });

describe('a path over a list', () => {
  test('ends on a value of the elements', () => {
    const paths = [
      'orders',
      'orders.code',
      'orders.region.code',
      'orders.items',
      'orders.items.sku',
    ];
    expect(violationsOf(...paths.map((path) => ({ path })))).toEqual([]);
  });

  test.each([
    'orders.ghost',
    'orders.region',
    'orders.tags',
    'orders.meta.color',
    'orders.items.ghost',
  ])('%s leads to none, so it is reported and not offered', (path) => {
    expect(violationsOf({ path })).toEqual([`facet '${path}' does not resolve against the lens`]);
    expect(describeFacets(viewRoot(lens), { facets: [{ path }] })).toEqual([]);
  });

  test('is not offered where the lens hides that value', () => {
    const narrowing = { root: { relations: { orders: { omits: ['code'] } } } };
    const narrowed = resolve({ ...source, narrowing });
    expect(describeFacets(viewRoot(narrowed), { facets: [{ path: 'orders.code' }] })).toEqual([]);
  });
});

test("a facet's kind offers no operator its column refuses", () => {
  const operatorsOf = (kind?: Facet['kind']) =>
    facetElementLeaf(viewRoot(lens), { path: 'orders.code', kind })?.operators;
  const stored = operatorsOf();
  for (const kind of ['Int', 'DateTime', 'Json'] as const) {
    const { field, date } = operatorsOf(kind) ?? { field: [], date: [] };
    expect(field.length).toBeGreaterThan(0);
    expect(difference(field, stored?.field ?? [])).toEqual([]);
    expect(difference(date, stored?.date ?? [])).toEqual([]);
  }
});

test("a facet's kind has all its operators on a Json column, which holds any", () => {
  const operatorsOf = (kind: Facet['kind']) =>
    facetElementLeaf(viewRoot(lens), { path: 'orders.meta', kind })?.operators;
  expect(operatorsOf('Int')?.field).toContain('greaterThan');
  expect(operatorsOf('DateTime')?.date).toContain('before');
});

describe('what goes with a path is a rule the lens admits', () => {
  test('a selector is on a value field, a Json one included', () => {
    const selectors = ['code', 'region.code', 'meta.color'].map((field) => ({ field }));
    expect(violationsOf({ path: 'orders', selectors })).toEqual([]);
    expect(violationsOf({ path: 'account', selectors: [{ field: 'account.tier' }] })).toEqual([]);
  });

  test.each([
    ['orders', 'ghost'],
    ['orders', 'region'],
    ['orders', 'items.sku'],
    ['account', 'tier'],
    ['account', 'name'],
    ['account', 'account.contracts.status'],
  ])('for %s, a selector on %s is reported', (path, field) => {
    expect(violationsOf({ path, selectors: [{ field }] })).toEqual([
      `facet '${path}' has a selector on '${field}', which is not a value field it can read`,
    ]);
  });

  test('a fixed where the lens refuses is reported', () => {
    expect(violationsOf({ path: 'orders.code', where: is('ghost', 'x') })).toEqual([
      "facet 'orders.code' has a 'where' that is not a valid rule against the lens",
    ]);
    expect(violationsOf({ path: 'account', where: is('account.ghost', 'x') })).toEqual([
      "facet 'account' has a 'where' that is not a valid rule against the lens",
    ]);
    expect(violationsOf({ path: 'account', where: is('account.tier', 'gold') })).toEqual([]);
  });

  test.each([
    { field: 'name', operator: 'like', value: 'Ann' },
    { field: 'name', operator: 'between', value: 'Ann' },
    { field: 'orders', arrayOperator: 'notEmpty', condition: { all: [] } },
  ])('a preset json-rules refuses is reported: %j', (rule) => {
    const condition = rule as Facet['condition'];
    expect(violationsOf({ label: 'P', condition })).toEqual([
      "preset 'P' is not a valid rule against the lens",
    ]);
  });

  test('a fixed where json-rules refuses is reported', () => {
    const where: Condition = { field: 'status', operator: 'between', value: 'paid' };
    expect(violationsOf({ path: 'orders.code', where })).toHaveLength(1);
  });

  test('an operator that compares nothing in the elements is reported', () => {
    for (const operator of ['empty', 'notEmpty', 'atLeast'] as const)
      expect(violationsOf({ path: 'orders.code', defaultWhere: [operator] })).toHaveLength(1);
    expect(violationsOf({ path: 'orders.code', defaultWhere: ['none'] })).toEqual([]);
  });
});

test('facets collide by the clauses of their where, in whatever order they are written', () => {
  const [paid, eu] = [is('status', 'paid'), is('region.code', 'EU')];
  const facet = (label: string, ...all: Condition[]): Facet => ({
    path: 'orders.code',
    label,
    where: { all },
  });
  expect(violationsOf(facet('Paid EU', paid, eu), facet('EU paid', eu, paid))).toHaveLength(2);
  expect(violationsOf(facet('EU', eu), facet('Paid EU', paid, eu))).toEqual([
    "facets on 'orders' collide: every 'where' clause of 'EU' is also one of 'Paid EU' — a saved rule could be either",
  ]);
  expect(violationsOf(facet('EU', eu), facet('Paid', paid))).toEqual([]);
  // Its clauses are on the items, not on the orders.
  const paidItems = { path: 'orders.items.sku', label: 'Paid items', where: paid };
  expect(violationsOf(facet('Paid', paid), paidItems)).toEqual([]);
});

describe('a preset with a path, which is not read', () => {
  const preset: Facet = {
    label: 'Named',
    path: 'account',
    condition: { all: [{ field: 'name', operator: 'equals', variable: { default: 'x' } }] },
  };

  test('shows its variables as one without', () => {
    const scope = viewRoot(lens);
    const labels = [preset, { ...preset, path: undefined }].map((facet) => {
      const decoration: Decoration = { facets: [facet] };
      const saved: Condition = { all: [{ all: [is('name', 'y')] }] };
      const root = buildRoot(saved, lens, describeScopeFields(scope), 4, () => {}, { decoration });
      return ((root as GroupNode).children[0] as GroupNode).variables?.map(({ label }) => label);
    });
    expect(labels).toEqual([['name'], ['name']]);
  });

  test('takes no field out of the picker', () => {
    expect(consumedTopFields({ facets: [preset] })).toEqual(new Set());
  });
});

test('a typed value column is one value of an element', () => {
  const typedValue = { keyBy: 'type', types: { text: 'code', texts: 'tags' } };
  expect(
    violationsOf({ path: 'orders.code', selectors: [{ field: 'status' }], typedValue }),
  ).toEqual([
    "facet 'orders.code' 'typedValue' maps 'texts' to 'tags', which is not a value field of its elements",
  ]);
});

test('each value of a list option is one the field offers', () => {
  const fetched = resolve(source, {
    sourceValues: [
      {
        path: 'User',
        mapName: 'app',
        model: 'User',
        field: 'name',
        options: [{ value: 'Ann' }, { value: 'Bob' }],
      },
    ],
  });
  const preset = (...names: string[]): Facet => ({
    label: 'Named',
    condition: { field: 'name', operator: 'in', variable: { options: [names] } },
  });
  expect(validateDecoration(fetched, { facets: [preset('Ann', 'Bob')] })).toEqual([]);
  expect(validateDecoration(fetched, { facets: [preset('Ann', 'nobody')] })).toHaveLength(1);
});

test("a model's facets are checked where they are offered, not where map:Model's take their place", () => {
  const twoMaps = resolve(
    withAllRelations({
      maps: {
        app: map,
        crm: { models: { Order: { fields: { crmOnly: text } } } },
      },
      mapName: 'app',
      model: 'User',
    }),
  );
  const models = { 'app:Order': [{ path: 'code' }], Order: [{ path: 'crmOnly' }] };
  expect(validateDecoration(twoMaps, { facets: [], models })).toEqual([
    "models['Order'] does not bind to any model in the lens",
  ]);
});

test('models are looked up by the keys a decoration has', () => {
  expect(modelFacets({ facets: [], models: {} }, 'app', 'constructor')).toEqual([]);
  const models = { 'app:Order:x': [{ path: 'code' }] };
  expect(validateDecoration(lens, { facets: [], models })).toEqual([
    "models['app:Order:x'] does not bind to any model in the lens",
  ]);
});

test('a facet list two models share is checked for each', () => {
  const shared: Facet[] = [{ path: 'code' }];
  const models = { Order: shared, Item: shared, Ghost: shared };
  expect(validateDecoration(lens, { facets: [], models })).toEqual([
    "models['Item'] @ app:Item (User.orders.items): facet 'code' does not resolve against the lens",
    "models['Ghost'] does not bind to any model in the lens",
  ]);
});

describe('an option of a preset is one its column offers', () => {
  const fetched = resolve(source, {
    sourceValues: [
      { path: 'User', mapName: 'app', model: 'User', field: 'name', options: [{ value: 'Ann' }] },
      ...['code', 'meta'].map((field) => ({
        path: 'User.orders',
        mapName: 'app',
        model: 'Order',
        field,
        options: [{ value: 'Ann' }],
      })),
    ],
  });
  const rule = (field: string, option: string) => ({
    field,
    operator: 'equals',
    variable: { options: [option] },
  });
  const someOrder = (condition: object) => ({ field: 'orders', arrayOperator: 'any', condition });
  const picked = (option: string) => ({
    ...rule('orders', option),
    aggregate: { mode: 'pick', field: 'code' },
    take: 1,
  });

  test.each([
    ['of the rule itself', (option: string) => rule('$.name', option)],
    ["of the list's elements", (option: string) => someOrder(rule('code', option))],
    [
      "of the elements a list's window keeps",
      (option: string) => ({ ...someOrder({ all: [] }), filter: rule('code', option) }),
    ],
    ['of the elements, by scope', (option: string) => someOrder(rule('$.code', option))],
    ['of the scope around the list', (option: string) => someOrder(rule('$$.name', option))],
    ['of the element an aggregate picks', picked],
  ])('%s', (_, conditionOf) => {
    const validate = (option: string) => {
      const condition = conditionOf(option) as Facet['condition'];
      return validateDecoration(fetched, { facets: [{ label: 'P', condition }] });
    };
    expect(validate('Ann')).toEqual([]);
    expect(validate('nobody')).toHaveLength(1);
  });

  test('and so is its default', () => {
    const named = (value: string): Facet => ({
      label: 'P',
      condition: { field: 'name', operator: 'equals', variable: { default: value } },
    });
    expect(validateDecoration(fetched, { facets: [named('Ann')] })).toEqual([]);
    expect(validateDecoration(fetched, { facets: [named('nobody')] })).toEqual([
      `preset 'P' default "nobody" at 'name' is not allowed by the lens`,
    ]);
  });

  test('unless it is compared with a pick read as another type, which is none of them', () => {
    const condition = { ...picked('2026-01-15'), coerceType: 'DateTime' } as Facet['condition'];
    expect(validateDecoration(fetched, { facets: [{ label: 'P', condition }] })).toEqual([]);
  });
});
