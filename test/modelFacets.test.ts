import { describe, expect, test } from 'bun:test';
import type { Condition, FieldMap } from '@inixiative/json-rules';
import {
  type ArrayNode,
  type BuilderNode,
  buildRoot,
  type GroupNode,
  type LeafNode,
} from '../src/builder/buildNodes';
import type { Decoration } from '../src/schema/decoration';
import { describeScopeFields, resolve, viewRoot, withAllRelations } from '../src/schema/surface';

const map: FieldMap = {
  models: {
    User: { fields: { orders: { kind: 'object', type: 'Order', isList: true } } },
    Order: {
      fields: {
        total: { kind: 'scalar', type: 'Float' },
        status: { kind: 'scalar', type: 'String' },
        account: { kind: 'object', type: 'Account' },
        items: { kind: 'object', type: 'Item', isList: true },
      },
    },
    Item: { fields: { sku: { kind: 'scalar', type: 'String' } } },
    Account: { fields: { name: { kind: 'scalar', type: 'String' } } },
  },
};
const lens = resolve(withAllRelations({ maps: { app: map }, mapName: 'app', model: 'User' }));
const decoration: Decoration = {
  facets: [],
  models: {
    Order: [
      { label: 'Big', condition: { field: 'total', operator: 'greaterThan', value: 100 } },
      { path: 'account', label: 'Account' },
      { path: 'items', label: 'Items' },
      { path: 'status', label: 'Order status' },
    ],
  },
};
const build = (rule: Condition): ArrayNode =>
  buildRoot(rule, lens, describeScopeFields(viewRoot(lens)), 4, () => {}, {
    decoration,
  }) as ArrayNode;
const leaf: Condition = { field: 'total', operator: 'greaterThan', value: 1 };
const namesIn = (group: BuilderNode | undefined) =>
  ((group as GroupNode).children[0] as LeafNode).field?.options.map((o) => o.value);

describe("a related model's own facets", () => {
  test("lead the picker of an element rule's rows", () => {
    const { condition } = build({
      field: 'orders',
      arrayOperator: 'any',
      condition: { all: [leaf] },
    });
    expect(namesIn(condition)).toEqual([
      expect.stringMatching(/^#preset/),
      'account',
      'items',
      'status',
      'total',
    ]);
  });

  test('are not offered in a filter or a sort, which recognise none', () => {
    const { filter, window } = build({
      field: 'orders',
      arrayOperator: 'any',
      condition: { all: [leaf] },
      filter: { all: [leaf] },
      orderBy: [{ field: 'total', dir: 'desc' }],
    });
    expect(namesIn(filter)).toEqual(['status', 'total', 'items']);
    expect(window?.orderByOptions).toEqual([
      { value: 'status', label: 'Order status' },
      { value: 'total', label: 'total' },
    ]);
  });

  test('are not offered in what an aggregate reads', () => {
    const { aggregate, condition } = build({
      field: 'orders',
      aggregate: { mode: 'pick', field: 'total' },
      operator: 'contains',
      value: 1,
      condition: { all: [leaf] },
    } as Condition);
    expect(aggregate?.field.options.map((o) => o.value)).toEqual(['status', 'total']);
    expect(namesIn(condition)).toEqual(['status', 'total', 'items']);
  });
});
