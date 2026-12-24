import { describe, expect, test } from 'bun:test';
import type { Condition, FieldMap } from '@inixiative/json-rules';
import { type ArrayNode, buildRoot, type GroupNode } from '../src/builder/buildNodes';
import { normalizeGroups } from '../src/core/tree';
import { type Decoration, describeFacets, stampFacetIds } from '../src/schema/decoration';
import { describeScopeFields, resolve, viewRoot, withAllRelations } from '../src/schema/surface';

const text = { kind: 'scalar', type: 'String' } as const;
const number = { kind: 'scalar', type: 'Float' } as const;
const to = (type: string, isList = false) => ({ kind: 'object', type, isList }) as const;
const map: FieldMap = {
  models: {
    User: { fields: { name: text, account: to('Account'), orders: to('Order', true) } },
    Account: { fields: { name: text, tier: text, contracts: to('Contract', true) } },
    Contract: { fields: { amount: number, status: text } },
    Order: { fields: { total: number, status: text, items: to('Item', true) } },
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
