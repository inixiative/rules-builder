import { describe, expect, test } from 'bun:test';
import type { Condition, FieldMap } from '@inixiative/json-rules';
import {
  type ArrayNode,
  buildRoot,
  type GroupNode,
  type IfNode,
  type LeafNode,
} from '../src/builder/buildNodes';
import { normalizeGroups } from '../src/core/tree';
import {
  type Decoration,
  describeFacets,
  type Facet,
  stampFacetIds,
  validateDecoration,
} from '../src/schema/decoration';
import { describeScopeFields, resolve, viewRoot, withAllRelations } from '../src/schema/surface';

const text = { kind: 'scalar', type: 'String' } as const;
const number = { kind: 'scalar', type: 'Float' } as const;
const to = (type: string, isList = false) => ({ kind: 'object', type, isList }) as const;
const map: FieldMap = {
  models: {
    User: { fields: { name: text, account: to('Account'), orders: to('Order', true) } },
    Account: { fields: { name: text, tier: text, contracts: to('Contract', true) } },
    Contract: { fields: { amount: number, status: text, orders: to('Order', true) } },
    Order: {
      fields: { total: number, status: text, buyer: to('Account'), items: to('Item', true) },
    },
    Item: { fields: { quantity: number, status: text } },
  },
};
const lens = resolve(withAllRelations({ maps: { app: map }, mapName: 'app', model: 'User' }));

const paid = { field: 'status', operator: 'equals', value: 'paid' } as const;
const over5 = { field: 'total', operator: 'greaterThan', value: 5 } as const;
const some = (field: string, ...rules: Condition[]) =>
  ({ field, arrayOperator: 'any', condition: { all: rules } }) as Condition;

/** What the builder shows of a saved rule once it is loaded. */
const load = (saved: Condition, decoration: Decoration) => {
  const stamped = stampFacetIds(saved, viewRoot(lens), decoration);
  const fields = [
    ...describeFacets(viewRoot(lens), decoration),
    ...describeScopeFields(viewRoot(lens)),
  ];
  return buildRoot(stamped, lens, fields, 4, () => {}, { decoration });
};

const rowFieldsOf = (list: ArrayNode) =>
  list.condition?.children.map((row) => (row as LeafNode).field?.value);

describe('a preset that holds what another facet stands for', () => {
  const paidTotal = { path: 'orders.total', label: 'Paid total', where: paid };

  test('is still the preset once it is loaded', () => {
    const rule = { all: [some('orders', over5, paid), { ...paid, field: 'name' }] } as Condition;
    const decoration: Decoration = {
      facets: [{ label: 'Good buyer', condition: rule }, paidTotal],
    };
    const { children } = load({ all: [rule] }, decoration) as GroupNode;
    expect((children[0] as GroupNode).hoist?.label).toBe('Good buyer');
  });

  test("over a list, is still the preset beside that list's own facets", () => {
    const rule = some('orders', some('items', { ...over5, field: 'quantity' }, paid));
    const decoration: Decoration = {
      facets: [{ label: 'Bulk buyer', condition: rule as Decoration['facets'][0]['condition'] }],
      models: { Order: [{ path: 'items.quantity', label: 'Paid quantity', where: paid }] },
    };
    const { children } = load({ all: [rule] }, decoration) as GroupNode;
    expect((children[0] as ArrayNode).hoist?.label).toBe('Bulk buyer');
    expect(normalizeGroups(rule)).toEqual(rule);
  });
});

describe('a preset holding a rule in the shape of another facet', () => {
  const paidTotal = { path: 'orders.total', label: 'Paid total', where: paid };
  /** `over5` with its value as `source` gives it, in the shape a load puts the facet's rule in. */
  const inShape = (field: string, source: object) =>
    some(field, paid, {
      all: [{ field: 'total', operator: 'greaterThan', ...source } as Condition],
    });
  const presetOf = (condition: object) => ({ label: 'Big buyer', condition }) as Facet;
  const named = { ...paid, field: 'name' };

  test.each([
    ['a group', (source: object) => ({ all: [inShape('orders', source), named] })],
    ['an array rule', (source: object) => some('account.contracts', inShape('orders', source))],
    ['an if', (source: object) => ({ if: named, then: inShape('orders', source) })],
  ])('that is %s shows the variable in it', (_, ruleOf) => {
    const preset = presetOf(ruleOf({ variable: { default: 5 } }));
    const decoration = {
      facets: [preset, paidTotal],
      models: { Contract: [paidTotal] },
    };
    const { children } = load(
      { all: [ruleOf({ value: 7 }) as Condition] },
      decoration,
    ) as GroupNode;
    const node = children[0] as GroupNode;
    expect(node.hoist?.label).toBe('Big buyer');
    expect(node.atomic).toBe(true);
    expect(node.variables?.map(({ value }) => value.current)).toEqual([7]);
  });

  test('shows it whatever `where` it was given, which is not read', () => {
    const preset = { ...presetOf(inShape('orders', { variable: {} })), where: paid };
    const saved = { all: [inShape('orders', { value: 7 })] };
    const node = (load(saved, { facets: [preset] }) as GroupNode).children[0] as ArrayNode;
    expect(node.hoist?.label).toBe('Big buyer');
    expect(node.variables?.map(({ value }) => value.current)).toEqual([7]);
  });

  test("leaves the facets inside to be found where it is also what the list's facet holds", () => {
    const rule = some('orders', paid, {
      all: [some('items', { ...over5, field: 'quantity' }, paid)],
    });
    const condition = (rule as unknown as { condition: Condition }).condition;
    const paidItems = { path: 'items.quantity', label: 'Paid quantity', where: paid };
    const decoration: Decoration = {
      facets: [paidTotal],
      models: { Order: [{ label: 'Order preset', condition }, paidItems] },
    };
    const list = (load({ all: [rule] }, decoration) as GroupNode).children[0] as ArrayNode;
    expect(list.hoist?.label).toBe('Paid total');
    const items = list.condition?.children[0] as ArrayNode;
    expect(items.hoist?.label).toBe('Paid quantity');
    expect(rowFieldsOf(items)).toEqual(['quantity']);
  });
});

describe('a saved facet with its fixed clause among the rows', () => {
  const paidItems = { path: 'items.quantity', label: 'Paid quantity', where: paid };
  const saved = some('items', { ...over5, field: 'quantity' }, paid);

  test('hides the clause in every slot of an if', () => {
    const paidTotal = { path: 'orders.total', label: 'Paid total', where: paid };
    const slot = { all: [some('orders', over5, paid)] };
    const root = load({ if: slot, then: slot, else: slot }, { facets: [paidTotal] }) as IfNode;
    for (const group of [root.if, root.then, root.else] as GroupNode[]) {
      const list = group.children[0] as ArrayNode;
      expect(list.hoist?.label).toBe('Paid total');
      expect(rowFieldsOf(list)).toEqual(['total']);
    }
  });

  test('hides it below a list whose model has no facets of its own', () => {
    const rule = some('account.contracts', some('orders', saved));
    const decoration: Decoration = { facets: [], models: { Order: [paidItems] } };
    const { children } = load({ all: [rule] }, decoration) as GroupNode;
    const orders = (children[0] as ArrayNode).condition?.children[0] as ArrayNode;
    const items = orders.condition?.children[0] as ArrayNode;
    expect(items.hoist?.label).toBe('Paid quantity');
    expect(rowFieldsOf(items)).toEqual(['quantity']);
  });

  test.each(['$.orders', '$$.orders'])('hides it below a list named %s', (named) => {
    const outer = named === '$.orders' ? saved : some(named, saved);
    const rule = named === '$.orders' ? some(named, outer) : some('orders', outer);
    const decoration: Decoration = { facets: [], models: { Order: [paidItems] } };
    let list = (load({ all: [rule] }, decoration) as GroupNode).children[0] as ArrayNode;
    while (list.field.value !== 'items') list = list.condition?.children[0] as ArrayNode;
    expect(list.hoist?.label).toBe('Paid quantity');
    expect(rowFieldsOf(list)).toEqual(['quantity']);
  });

  test('hides it in an array rule inside a filter or an aggregate', () => {
    const nested = { all: [some('orders', saved)] };
    const decoration: Decoration = { facets: [], models: { Order: [paidItems] } };
    const { children } = load(
      {
        all: [
          { ...some('account.contracts'), filter: nested } as Condition,
          {
            field: 'account.contracts',
            aggregate: { mode: 'sum', field: 'amount' },
            operator: 'greaterThan',
            value: 1,
            condition: nested,
          } as Condition,
        ],
      },
      decoration,
    ) as GroupNode;
    const [filtered, summed] = children as ArrayNode[];
    for (const group of [filtered.filter, summed.condition]) {
      const items = (group?.children[0] as ArrayNode).condition?.children[0] as ArrayNode;
      expect(items.hoist?.label).toBe('Paid quantity');
      expect(rowFieldsOf(items)).toEqual(['quantity']);
    }
  });
});

describe('a saved facet with picked selectors', () => {
  const facet = {
    path: 'orders.total',
    label: 'Paid total',
    where: paid,
    selectors: [{ field: 'buyer.tier' }, { field: 'buyer.name' }],
  };
  const tier = { field: 'buyer.tier', operator: 'equals', value: 'gold' } as const;
  const name = { field: 'buyer.name', operator: 'equals', value: 'Acme' } as const;
  const loaded = (...rules: Condition[]) => {
    const { children } = load(
      { all: [some('orders', ...rules)] },
      { facets: [facet] },
    ) as GroupNode;
    return children[0] as ArrayNode;
  };

  test('shows them in the order of its selectors', () => {
    const { selectorClauses } = loaded(name, over5, paid, tier);
    const fields = selectorClauses?.map((clause) => (clause as LeafNode).field?.value);
    expect(fields).toEqual(['buyer.tier', 'buyer.name']);
  });

  test("keeps its rows as saved, though they are what a facet of the list's model stands for", () => {
    const gold = { path: 'buyer', label: 'Gold buyer', where: tier };
    const rows = { all: [tier, name] };
    const rule = some('orders', paid, rows);
    const decoration = { facets: [{ ...facet, selectors: undefined }], models: { Order: [gold] } };
    const list = (load({ all: [rule] }, decoration) as GroupNode).children[0] as ArrayNode;
    expect(list.hoist?.label).toBe('Paid total');
    expect(rowFieldsOf(list)).toEqual(['buyer.tier', 'buyer.name']);
  });

  test("shows a pick as itself, though it is a preset of the list's model", () => {
    const decoration = { facets: [facet], models: { Order: [{ label: 'Gold', condition: tier }] } };
    const rule = some('orders', paid, tier, over5);
    const list = (load({ all: [rule] }, decoration) as GroupNode).children[0] as ArrayNode;
    const [pick] = list.selectorClauses as LeafNode[];
    expect(pick.hoist).toBeUndefined();
    expect(pick.field?.value).toBe('buyer.tier');
  });

  test('reads a group that is last beside the fixed clause as its rows', () => {
    const tiers = { any: [tier, { ...tier, value: 'silver' }] };
    for (const list of [loaded(paid, tiers), loaded(tiers, paid)]) {
      expect(list.selectorClauses).toBeUndefined();
      expect(rowFieldsOf(list)).toEqual(['buyer.tier', 'buyer.tier']);
    }
  });
});

describe('a node the builder never shows as a facet', () => {
  const gold = { field: 'account.tier', operator: 'equals', value: 'gold' } as const;
  const named = { field: 'account.name', operator: 'equals', value: 'Acme' } as const;
  const goldAccount = { path: 'account', label: 'Gold account', where: gold };

  test('keeps its shape at the root, where a group is no branch', () => {
    const saved: Condition = { all: [gold, named] };
    expect(stampFacetIds(saved, viewRoot(lens), { facets: [goldAccount] })).toEqual(saved);
  });

  test('keeps its shape at the root of a list, where a group is no branch either', () => {
    const saved = some(
      'orders',
      { ...gold, field: 'buyer.tier' },
      { ...named, field: 'buyer.name' },
    );
    const buyer = { path: 'buyer', label: 'Gold buyer', where: { ...gold, field: 'buyer.tier' } };
    const decoration: Decoration = { facets: [], models: { Order: [buyer] } };
    expect(stampFacetIds(saved, viewRoot(lens), decoration)).toEqual(saved);
  });

  test('keeps its shape inside a branch, whose rows are its own fields', () => {
    const contracts = some('account.contracts', { ...over5, field: 'amount' }, paid);
    const decoration: Decoration = {
      facets: [
        { path: 'account', label: 'Account' },
        { path: 'account.contracts.amount', label: 'Paid contract', where: paid },
      ],
    };
    const { children } = load({ all: [{ all: [named, contracts] }] }, decoration) as GroupNode;
    const branch = children[0] as GroupNode;
    expect(branch.hoist?.label).toBe('Account');
    const list = branch.children[1] as ArrayNode;
    expect(list.hoist).toBeUndefined();
    expect(rowFieldsOf(list)).toEqual(['amount', 'status']);
  });
});

test.each([
  ['a list', 'orders.total', 'total', (...rules: Condition[]) => some('orders', ...rules)],
  ['a branch', 'account', 'account.name', (...all: Condition[]) => ({ all })],
])("%s keeps a fixed clause that is also a facet of a model's own", (_, path, field, ruleOf) => {
  const bulk = some('items', { ...over5, field: 'quantity' }, paid);
  const where = path === 'account' ? some('account.contracts', some('orders', bulk)) : bulk;
  const decoration: Decoration = {
    facets: [{ path, label: 'Bulk', where }],
    models: { Order: [{ path: 'items.quantity', label: 'Paid quantity', where: paid }] },
  };
  expect(validateDecoration(lens, decoration)).toEqual([]);
  const saved = ruleOf({ ...paid, field }, where);
  const node = (load({ all: [saved] }, decoration) as GroupNode).children[0];
  expect((node as ArrayNode).hoist?.label).toBe('Bulk');
});

test("a list in a branch still has its model's facets", () => {
  const items = some('items', { ...over5, field: 'quantity' }, paid);
  const contracts = some('account.contracts', some('orders', items));
  const decoration: Decoration = {
    facets: [{ path: 'account', label: 'Account' }],
    models: { Order: [{ path: 'items.quantity', label: 'Paid quantity', where: paid }] },
  };
  const { children } = load({ all: [{ all: [contracts] }] }, decoration) as GroupNode;
  const inContracts = (children[0] as GroupNode).children[0] as ArrayNode;
  const inOrders = inContracts.condition?.children[0] as ArrayNode;
  const list = inOrders.condition?.children[0] as ArrayNode;
  expect(list.hoist?.label).toBe('Paid quantity');
  expect(rowFieldsOf(list)).toEqual(['quantity']);
});

test("a variable is called what the facets of its rule's list call its field", () => {
  const rule = (source: object) =>
    some('orders', { field: 'buyer.tier', operator: 'equals', ...source } as Condition);
  const decoration: Decoration = {
    facets: [{ label: 'Tier', condition: rule({ variable: {} }) as Facet['condition'] }],
    models: { Order: [{ path: 'buyer.tier', label: 'Buyer tier' }] },
  };
  const { children } = load({ all: [rule({ value: 'gold' })] }, decoration) as GroupNode;
  expect((children[0] as ArrayNode).variables?.map(({ label }) => label)).toEqual(['Buyer tier']);
});

test('a rule that is only `true` is loaded as it is, though a preset is too', () => {
  const always: Facet = { label: 'Always', condition: true };
  expect(stampFacetIds({ all: [true] }, viewRoot(lens), { facets: [always] })).toEqual({
    all: [true],
  });
});
