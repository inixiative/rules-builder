import { describe, expect, test } from 'bun:test';
import type { Condition, FieldMap } from '@inixiative/json-rules';
import {
  type ArrayNode,
  buildRoot,
  type GroupNode,
  type LeafNode,
} from '../src/builder/buildNodes';
import { stripMeta } from '../src/core/decorate';
import {
  type Decoration,
  describeFacets,
  type Facet,
  facetId,
  stampFacetIds,
} from '../src/schema/decoration';
import { describeScopeFields, resolve, viewRoot, withAllRelations } from '../src/schema/surface';

const text = { kind: 'scalar', type: 'String' } as const;
const number = { kind: 'scalar', type: 'Float' } as const;
const to = (type: string, isList = false) => ({ kind: 'object', type, isList }) as const;
const map: FieldMap = {
  models: {
    User: {
      fields: {
        age: number,
        account: to('Account'),
        orders: to('Order', true),
        baskets: to('Basket', true),
      },
    },
    Basket: { fields: { orders: to('Order', true) } },
    Account: { fields: { owner: to('Owner'), region: to('Region'), name: text, tier: text } },
    Owner: { fields: { name: text, email: text } },
    Region: { fields: { shops: to('Item', true), code: text, name: text } },
    Order: { fields: { code: text, status: text, buyer: to('Account'), items: to('Item', true) } },
    Item: { fields: { sku: text, status: text } },
  },
};
const lens = resolve(withAllRelations({ maps: { app: map }, mapName: 'app', model: 'User' }));
const scope = viewRoot(lens);
const is = (field: string, value: unknown) => ({ field, operator: 'equals', value }) as Condition;
const someOrder = (...rules: Condition[]) =>
  ({ field: 'orders', arrayOperator: 'any', condition: { all: rules } }) as Condition;

/** A builder over a loaded rule, whose edits show in the next `node()`. */
const open = (decoration: Decoration, ...saved: Condition[]) => {
  const fields = [...describeFacets(scope, decoration), ...describeScopeFields(scope)];
  let root = stampFacetIds({ all: saved }, scope, decoration);
  const commit = (next: Condition) => {
    root = next;
  };
  const top = () => buildRoot(root, lens, fields, 6, commit, { decoration }) as GroupNode;
  return {
    top,
    node: <T = GroupNode>() => top().children[0] as T,
    root: () => root,
    reload: () => {
      root = stampFacetIds(stripMeta(root), scope, decoration);
    },
    saved: () => (stripMeta(root) as { all: Condition[] }).all[0],
  };
};
const labelOf = (node: unknown) => (node as GroupNode).hoist?.label;

describe('a branch without a fixed where', () => {
  const owner: Facet = {
    path: 'account.owner',
    label: 'Owner',
    selectors: [{ field: 'account.owner.name' }],
  };
  const [ann, bob, email] = [
    is('account.owner.name', 'Ann'),
    is('account.owner.name', 'Bob'),
    is('account.owner.email', 'x'),
  ];

  test('stays it once its dropdown is cleared, and keeps the other row on that field', () => {
    const rule = open({ facets: [owner] }, { all: [ann, bob, email] });
    rule.node().setSelectorClause?.('account.owner.name', null);
    expect(labelOf(rule.node())).toBe('Owner');
    rule.node().setSelectorClause?.('account.owner.name', 'Cid');
    expect(labelOf(rule.node())).toBe('Owner');
    expect(rule.saved()).toEqual({
      all: [is('account.owner.name', 'Cid'), { all: [bob, email] }],
    });
  });

  test('is not the plain group a user puts around it', () => {
    const grouped = { all: [{ all: [email] }] };
    const { children } = open({ facets: [owner] }, grouped).node();
    expect(labelOf(children[0])).toBe('Owner');
    expect(labelOf(open({ facets: [owner] }, grouped).node())).toBeUndefined();
  });

  test('is none once its last rule is removed', () => {
    const rule = open({ facets: [owner] }, { all: [email] });
    rule.node().children[0].remove?.();
    expect(labelOf(rule.node())).toBeUndefined();
  });

  test('stays it with a row on the scope around its list, which it offers', () => {
    const buyer: Facet = { path: 'buyer', label: 'Buyer' };
    const rows = { all: [is('buyer.name', 'Acme'), is('$$.age', 5)] };
    const list = open(
      { facets: [], models: { Order: [buyer] } },
      someOrder(rows),
    ).node<ArrayNode>();
    expect(labelOf(list.condition?.children[0])).toBe('Buyer');
  });

  test('stays it when its only row moves to that scope', () => {
    const buyer: Facet = { path: 'buyer', label: 'Buyer' };
    const rule = open(
      { facets: [], models: { Order: [buyer] } },
      someOrder({ all: [is('buyer.name', 'Acme')] }),
    );
    const inner = () => rule.node<ArrayNode>().condition?.children[0] as GroupNode;
    (inner().children[0] as LeafNode).field?.set('$$.age');
    expect(labelOf(inner())).toBe('Buyer');
  });

  test('starts on a field that has no dropdown, where its row would be the pick', () => {
    const rule = open({ facets: [owner] }, is('age', 5));
    rule.node<LeafNode>().field?.set('account.owner');
    expect(rule.node().selectorClauses).toBeUndefined();
    expect((rule.node().children[0] as LeafNode).field?.value).toBe('account.owner.email');
  });

  test('starts as a pick where every column has a dropdown, not on a list', () => {
    const selectors = [{ field: 'account.region.code' }, { field: 'account.region.name' }];
    const region: Facet = { path: 'account.region', label: 'Region', selectors };
    const rule = open({ facets: [region] }, is('age', 5));
    rule.node<LeafNode>().field?.set('account.region');
    expect(labelOf(rule.node())).toBe('Region');
    rule.node().setSelectorClause?.('account.region.code', 'EU');
    expect(labelOf(rule.node())).toBe('Region');
    expect(rule.saved()).toEqual({ all: [is('account.region.code', 'EU'), { all: [] }] });
  });
});

test.each<[string, Facet, string, Condition]>([
  [
    'a branch',
    {
      path: 'account.region',
      selectors: [{ field: 'account.region.code' }, { field: 'account.region.name' }],
    },
    'account.region.name',
    { all: [is('account.region.name', 'West'), { all: [] }] },
  ],
  [
    'a list',
    { path: 'orders.code', selectors: [{ field: 'code' }, { field: 'status' }] },
    'status',
    someOrder(is('status', 'West'), { all: [] }),
  ],
])('%s that starts on a dropdown nothing is picked in asks nothing of it once another is', (...row) => {
  const [, facet, field, picked] = row;
  const rule = open({ facets: [facet] }, is('age', 5));
  rule.node<LeafNode>().field?.set(facetId(facet));
  rule.node().setSelectorClause?.(field, 'West');
  expect(rule.saved()).toEqual(picked);
});

const paid = is('status', 'paid');
test.each<[string, Facet, string, Condition]>([
  [
    'a branch',
    {
      path: 'account.owner',
      where: is('account.tier', 'gold'),
      selectors: [{ field: 'account.owner.name' }, { field: 'account.owner.email' }],
    },
    'account.owner.name',
    { all: [is('account.tier', 'gold'), is('account.owner.name', 'Ann'), { all: [] }] },
  ],
  [
    'a list',
    { path: 'orders.code', where: paid, selectors: [{ field: 'code' }] },
    'code',
    someOrder(paid, is('code', 'Ann'), { all: [] }),
  ],
])('%s with a fixed where leaves no blank row beside a pick on the same column', (...row) => {
  const [, facet, field, picked] = row;
  const rule = open({ facets: [facet] }, is('age', 5));
  rule.node<LeafNode>().field?.set(facetId(facet));
  rule.node().setSelectorClause?.(field, 'Ann');
  expect(rule.saved()).toEqual(picked);
});

test('a facet attached again stays that one when its rows move to where another is', () => {
  const facets: Facet[] = [
    { path: 'account.owner', label: 'Owner' },
    { path: 'account', label: 'Account' },
  ];
  const rule = open({ facets }, { all: [is('account.name', 'Acme')] });
  rule.node().facetMode?.set('raw');
  expect(labelOf(rule.node())).toBeUndefined();
  rule.node().facetMode?.set('faceted');
  (rule.node().children[0] as LeafNode).field?.set('account.owner.name');
  expect(labelOf(rule.node())).toBe('Account');
});

describe('a pick beside rows of which any may hold', () => {
  const account: Facet = {
    path: 'account',
    label: 'Account',
    selectors: [{ field: 'account.region.code' }],
  };
  const region: Facet = { path: 'account.region', label: 'Region' };

  test('leaves the node the facet it was', () => {
    const rows = { any: [is('account.name', 'Acme'), is('account.region.name', 'West')] };
    const rule = open({ facets: [account, region] }, rows);
    rule.node().children[0].remove?.();
    rule.node().setSelectorClause?.('account.region.code', 'EU');
    expect(labelOf(rule.node())).toBe('Account');
    expect(rule.saved()).toEqual({
      all: [is('account.region.code', 'EU'), { any: [is('account.region.name', 'West')] }],
    });
  });
});

describe('a facet picked from the field picker', () => {
  const account: Facet = { path: 'account', label: 'Account' };
  const owner: Facet = { path: 'account.owner', label: 'Owner' };
  const orders: Facet = { path: 'orders', label: 'Orders' };
  const code: Facet = { path: 'orders.code', label: 'Code' };

  test('is that one, though the row it starts with could be another', () => {
    const rule = open({ facets: [owner, account] }, is('age', 5));
    rule.node<LeafNode>().field?.set('account');
    expect(labelOf(rule.node())).toBe('Account');
    const [row] = rule.node().children as LeafNode[];
    row.field?.set('account.owner.name');
    expect(labelOf(rule.node())).toBe('Account');
  });

  test('is that one for a list too', () => {
    const rule = open({ facets: [code, orders] }, is('age', 5));
    rule.node<LeafNode>().field?.set('orders');
    rule.node<ArrayNode>().condition?.addRule();
    const [row] = rule.node<ArrayNode>().condition?.children as LeafNode[];
    expect(row.field?.value).toBe('code');
    expect(labelOf(rule.node())).toBe('Orders');
  });

  test.each<[string, Condition[], (basket: GroupNode) => void]>([
    ['added to a group', [], (basket) => basket.addRule()],
    [
      'in place of a literal',
      [true],
      ({ children }) => (children[0] as LeafNode).setLeafKind('field'),
    ],
  ])('is that one for the rule %s, which starts on the first', (_, saved, start) => {
    const baskets = { field: 'baskets', arrayOperator: 'any', condition: { all: saved } };
    const rule = open({ facets: [], models: { Basket: [orders, code] } }, baskets as Condition);
    const basket = () => rule.node<ArrayNode>().condition as GroupNode;
    const list = () => basket().children[0] as ArrayNode;
    start(basket());
    list().condition?.addRule();
    expect((list().condition?.children[0] as LeafNode).field?.value).toBe('code');
    expect(labelOf(list())).toBe('Orders');
  });

  const facets: Facet[] = [
    account,
    { path: 'account.tier', label: 'Tier' },
    { path: 'account', label: 'Gold', where: is('account.tier', 'gold') },
    orders,
    code,
    { path: 'orders.code', label: 'Paid', where: is('status', 'paid') },
    { path: 'orders.items.sku', label: 'Sku' },
    { label: 'Adult', condition: { field: 'age', operator: 'greaterThan', value: 18 } },
  ];
  const models = {
    Order: [
      { path: 'items.status', label: 'Item status' },
      { path: 'items.sku', label: 'Item sku' },
      { path: 'code', label: 'Order code' },
    ],
  };

  test.each(
    facets.map((facet) => [facet.label, facet] as const),
  )('%s is stamped, with all it holds, as a load stamps it', (_, facet) => {
    const rule = open({ facets, models }, is('age', 5));
    rule.node<LeafNode>().field?.set(facetId(facet));
    const picked = rule.root();
    rule.reload();
    expect(picked).toEqual(rule.root());
  });

  test("over two lists, leaves the inner list the facet of its own model's", () => {
    const rule = open({ facets, models }, is('age', 5));
    rule.node<LeafNode>().field?.set('orders.items.sku');
    const items = () => rule.node<ArrayNode>().condition?.children[0] as ArrayNode;
    items().condition?.addRule();
    (items().condition?.children[1] as LeafNode).field?.set('status');
    expect(labelOf(items())).toBe('Item sku');
  });
});

test.each([
  ['the whole list', { path: 'orders', label: 'Orders' }],
  ['a column of it, beside the whole list', { path: 'orders.code', label: 'Code' }],
])('the operator of a facet on %s can be changed', (_, facet) => {
  const rule = open(
    { facets: [facet, { path: 'orders', label: 'All' }] },
    someOrder(is('code', 'x')),
  );
  expect(labelOf(rule.node())).toBe(facet.label);
  expect(rule.node<ArrayNode>().arrayOperator?.options.map(({ value }) => value)).toContain('none');
});

test('a preset that is one rule stays it when its variable is set to what another is fixed at', () => {
  const aged = (source: object) =>
    ({ field: 'age', operator: 'equals', ...source }) as Facet['condition'];
  const facets: Facet[] = [
    { label: 'Aged', condition: aged({ variable: { default: 1 } }) },
    { label: 'Adult', condition: aged({ value: 18 }) },
  ];
  const rule = open({ facets }, is('age', 5));
  rule.node<LeafNode>().variables?.[0].value.set(18);
  expect(labelOf(rule.node())).toBe('Aged');
  expect(rule.node<LeafNode>().variables).toHaveLength(1);
});
