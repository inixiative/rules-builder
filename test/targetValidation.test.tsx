import { afterEach, describe, expect, test } from 'bun:test';
import type { Condition, FieldMap, RuleTarget } from '@inixiative/json-rules';
import { cleanup, renderHook } from '@testing-library/react';
import {
  type ArrayNode,
  buildRoot,
  type GroupNode,
  type LeafNode,
} from '../src/builder/buildNodes';
import { useRuleBuilder } from '../src/builder/useRuleBuilder';
import {
  describeScopeFields,
  type RuleBuilderSource,
  resolve,
  viewRoot,
  withAllRelations,
} from '../src/schema/surface';

afterEach(cleanup);

const map: FieldMap = {
  models: {
    User: {
      fields: {
        name: { kind: 'scalar', type: 'String' },
        nick: { kind: 'scalar', type: 'String' },
        age: { kind: 'scalar', type: 'Int' },
        tags: { kind: 'scalar', type: 'String', isList: true },
        creditLimit: { kind: 'scalar', type: 'Float' },
        role: { kind: 'enum', type: 'Role' },
        orders: { kind: 'object', type: 'Order', isList: true },
        account: { kind: 'object', type: 'Account' },
      },
    },
    Order: {
      fields: {
        id: { kind: 'scalar', type: 'Int' },
        userId: { kind: 'scalar', type: 'Int' },
        total: { kind: 'scalar', type: 'Float' },
        cap: { kind: 'scalar', type: 'Float' },
        label: { kind: 'scalar', type: 'String' },
        lines: { kind: 'object', type: 'Line', isList: true },
        user: {
          kind: 'object',
          type: 'User',
          fromFields: ['userId'],
          toFields: ['id'],
        },
      },
    },
    Line: { fields: { quantity: { kind: 'scalar', type: 'Int' } } },
    Account: {
      fields: {
        name: { kind: 'scalar', type: 'String' },
        parent: { kind: 'object', type: 'Account' },
      },
    },
  },
  enums: { Role: ['admin', 'member'] },
};

const source: RuleBuilderSource = withAllRelations({
  maps: { app: map },
  mapName: 'app',
  model: 'User',
});
const view = resolve(source);
const fields = describeScopeFields(viewRoot(view));

const build = (c: Condition, targets?: RuleTarget[]): GroupNode =>
  buildRoot({ all: [c] }, view, fields, 4, () => {}, { surfaceOpts: { targets } }) as GroupNode;

const inOrders = (leaf: Condition): Condition => ({
  field: 'orders',
  arrayOperator: 'any',
  condition: { all: [leaf] },
});
const orderLeaf = (g: GroupNode): LeafNode =>
  (g.children[0] as ArrayNode).condition?.children[0] as LeafNode;

describe('useRuleBuilder().validate — the schema rides along (A1)', () => {
  test('a same-type column compare validates for toPrisma, as describe() says', () => {
    const { result } = renderHook(() =>
      useRuleBuilder({
        source,
        defaultValue: { field: 'name', operator: 'equals', path: 'nick' },
      }),
    );
    expect(result.current.validate('toPrisma')).toEqual({ ok: true, errors: [] });
    expect(result.current.describe().supportedTargets).toContain('toPrisma');
  });
});

describe('column refs are gated by the builder targets (A2)', () => {
  test('a leaf comparing two columns of different types is invalid for toPrisma', () => {
    const leaf = build({ field: 'name', operator: 'equals', path: 'age' }, ['toPrisma'])
      .children[0] as LeafNode;
    expect(leaf.valid).toBe(false);
  });

  test('a leaf reading an enclosing scope is invalid for toPrisma, valid for check', () => {
    const rule = inOrders({ field: 'total', operator: 'lessThan', path: '$$.age' });
    expect(orderLeaf(build(rule, ['toPrisma'])).valid).toBe(false);
    expect(orderLeaf(build(rule)).valid).toBe(true);
  });

  test('a rule inside an array rule is judged inside that rule', () => {
    const overCap = { all: [{ field: 'total', operator: 'lessThan', path: '$.cap' }] };
    const inside = (rule: Record<string, unknown>, targets: RuleTarget[]) =>
      build({ field: 'orders', condition: overCap, ...rule } as Condition, targets)
        .children[0] as ArrayNode;
    // toPrisma compares two columns of a row in `any`, not in the group it counts.
    expect(orderLeaf(build(inOrders(overCap.all[0]), ['toPrisma'])).valid).toBe(true);
    const counted = inside({ arrayOperator: 'atLeast', count: 3 }, ['toPrisma']);
    const leaf = counted.condition?.children[0] as LeafNode;
    expect([counted.valid, leaf.valid, leaf.value.path?.scopes]).toEqual([false, false, []]);

    // toSql refuses the array rule itself, or its having a condition, whatever its elements are asked.
    const aggregate = { mode: 'sum', field: 'total' };
    for (const rule of [{ arrayOperator: 'any' }, { aggregate, operator: 'equals', value: 1 }]) {
      const refused = inside(rule, ['toSql']);
      expect([refused.valid, refused.condition?.children[0].valid]).toEqual([false, true]);
    }
  });

  test("a rule in an array rule's `condition` is not marked for what is refused in its `filter`", () => {
    const elements = (name: string) => ({ all: [{ field: name, operator: 'equals', value: 1 }] });
    const array = build({
      field: 'orders',
      arrayOperator: 'any',
      condition: elements('total'),
      filter: elements('nope'),
    } as Condition).children[0] as ArrayNode;
    expect([
      array.valid,
      array.condition?.children[0].valid,
      array.filter?.children[0].valid,
    ]).toEqual([false, true, false]);
  });

  test('a window is offered on an element rule where every target takes a filter', () => {
    const present = (rule: Record<string, unknown>, targets?: RuleTarget[]) =>
      build({ field: 'orders', arrayOperator: 'notEmpty', ...rule } as Condition, targets)
        .children[0] as ArrayNode;
    expect(present({}).window).toBeDefined();
    expect(present({}, ['toSql']).window).toBeUndefined();
    expect(present({ take: 1 }, ['toSql']).window?.take).toBe(1);

    // The refused window is the inner rule's, so only the inner rule shows one to drop.
    const inner = { field: 'lines', arrayOperator: 'notEmpty', take: 1 } as Condition;
    const outer = build(inOrders(inner), ['toSql']).children[0] as ArrayNode;
    const nested = outer.condition?.children[0] as ArrayNode;
    expect([outer.window, nested.window?.take]).toEqual([undefined, 1]);
  });

  test('SQL reads a list column but never a related list, so only the column is offered', () => {
    const { result } = renderHook(() =>
      useRuleBuilder({
        source,
        targets: ['toSql'],
        defaultValue: { all: [{ field: 'tags', arrayOperator: 'notEmpty' }] },
      }),
    );
    const tags = (result.current.root as GroupNode).children[0] as ArrayNode;
    expect(tags.arrayOperator.options.map((option) => option.value)).toEqual(['empty', 'notEmpty']);
    const offered = tags.field.options.map((option) => option.value);
    expect(offered).toContain('tags');
    expect(offered).not.toContain('orders');
  });

  test('a facet over a related list is not offered under toSql', () => {
    const offeredUnder = (targets: RuleTarget[]) => {
      const { result } = renderHook(() =>
        useRuleBuilder({
          source,
          targets,
          decoration: { facets: [{ path: 'orders.total', label: 'Order total' }] },
          defaultValue: { all: [{ field: 'name', operator: 'equals', value: 'x' }] },
        }),
      );
      const leaf = (result.current.root as GroupNode).children[0] as LeafNode;
      return leaf.field.options.map((option) => option.label);
    };
    expect(offeredUnder(['toPrisma'])).toContain('Order total');
    expect(offeredUnder(['toSql'])).not.toContain('Order total');
  });

  test('a saved rule on a related list keeps its field and operator, and is invalid', () => {
    const { result } = renderHook(() =>
      useRuleBuilder({
        source,
        targets: ['toSql'],
        defaultValue: { all: [{ field: 'orders', arrayOperator: 'notEmpty' }] },
      }),
    );
    const orders = (result.current.root as GroupNode).children[0] as ArrayNode;
    expect(orders.field.options.map((option) => option.value)).toContain('orders');
    expect(orders.arrayOperator.options.map((option) => option.value)).toEqual(['notEmpty']);
    expect(orders.valid).toBe(false);
  });

  test('the path picker offers only same-type refs', () => {
    const leaf = build({ field: 'name', operator: 'equals', path: '' }).children[0] as LeafNode;
    const scopes = leaf.value?.path?.scopes ?? [];
    expect(scopes.map((s) => s.prefix)).toEqual(['$.']);
    expect(scopes[0].options.map((o) => o.value).sort()).toEqual(['$.name', '$.nick']);
  });

  test('an enum ref is offered only against an enum of its own type', () => {
    const leaf = build({ field: 'role', operator: 'equals', path: '' }).children[0] as LeafNode;
    expect(leaf.value?.path?.scopes[0].options.map((o) => o.value)).toEqual(['$.role']);
  });

  test('under toPrisma the picker drops enclosing scopes; under check it offers them', () => {
    const rule = inOrders({ field: 'total', operator: 'lessThan', path: '' });
    const prisma = orderLeaf(build(rule, ['toPrisma'])).value?.path?.scopes ?? [];
    expect(prisma.map((s) => s.prefix)).toEqual(['$.']);
    expect(prisma[0].options.map((o) => o.value).sort()).toEqual(['$.cap', '$.total']);
    const check = orderLeaf(build(rule)).value?.path?.scopes ?? [];
    expect(check.map((s) => s.prefix)).toEqual(['$.', '$$.']);
    expect(check[1].options.map((o) => o.value)).toEqual(['$$.creditLimit']);
  });
});

describe('aggregates defer to json-rules (A3)', () => {
  const agg = (over: Record<string, unknown> = {}): Condition =>
    ({
      field: 'orders',
      aggregate: { mode: 'sum', field: 'total' },
      operator: 'greaterThan',
      value: 100,
      ...over,
    }) as Condition;
  const filter = { all: [{ field: 'label', operator: 'equals', value: 'x' }] };

  test('a filter on an aggregate is valid where json-rules accepts it', () => {
    const plain = build(agg({ filter })).children[0] as ArrayNode;
    expect(plain.valid).toBe(true);
    expect(plain.filter?.children).toHaveLength(1);
    const prisma = build(agg({ filter }), ['toPrisma']).children[0] as ArrayNode;
    expect(prisma.valid).toBe(true);
  });

  test('toSql refuses a window: invalid, and no filter offered on a fresh aggregate', () => {
    expect((build(agg({ filter }), ['toSql']).children[0] as ArrayNode).valid).toBe(false);
    expect((build(agg(), ['toSql']).children[0] as ArrayNode).filter).toBeUndefined();
    expect((build(agg(), ['toPrisma']).children[0] as ArrayNode).filter).toBeDefined();
  });

  test('toSql refuses a condition: offered on an aggregate only to drop the authored one', () => {
    const condition = { all: [{ field: 'label', operator: 'equals', value: 'x' }] };
    const built = (rule: Condition, targets?: RuleTarget[]) =>
      build(rule, targets).children[0] as ArrayNode;
    expect(built(agg()).condition).toBeDefined();
    expect(built(agg(), ['toPrisma']).condition).toBeDefined();
    expect(built(agg(), ['toSql']).condition).toBeUndefined();
    const authored = built(agg({ condition }), ['toSql']);
    expect([authored.valid, authored.condition?.children.length]).toEqual([false, 1]);
    expect(built(agg({ condition: null }), ['toSql']).condition).toBeDefined();

    const summed = { field: 'lines', aggregate: { mode: 'sum', field: 'quantity' } } as Condition;
    const nested = built(inOrders(summed), ['toSql']).condition?.children[0] as ArrayNode;
    expect(nested.condition).toBeUndefined();
    const uncounted = { field: 'orders', arrayOperator: 'atLeast' } as Condition;
    expect(built(uncounted, ['toSql']).condition).toBeDefined();
  });

  test('an ordered window on an aggregate is refused by toPrisma, accepted by check', () => {
    const take = agg({ orderBy: [{ field: 'total', dir: 'desc' }], take: 1 });
    expect((build(take, ['toPrisma']).children[0] as ArrayNode).valid).toBe(false);
    expect((build(take).children[0] as ArrayNode).valid).toBe(true);
  });
});
