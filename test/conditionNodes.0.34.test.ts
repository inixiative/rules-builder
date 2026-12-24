import { beforeEach, describe, expect, test } from 'bun:test';
import type { FieldMap } from '@inixiative/field-map';
import { AGGREGATE_MODES, type Condition, Operator, type Positive } from '@inixiative/json-rules';
import {
  type ArrayNode,
  buildRoot,
  type GroupNode,
  type IfNode,
  type LeafNode,
} from '../src/builder/buildNodes';
import { withIds } from '../src/core/decorate';
import { describeScopeFields, resolve, viewRoot, withAllRelations } from '../src/schema/surface';

const map: FieldMap = {
  models: {
    Account: {
      fields: {
        tier: { kind: 'scalar', type: 'String' },
        seats: { kind: 'scalar', type: 'Int' },
        deals: { kind: 'object', type: 'Deal', isList: true },
      },
    },
    Deal: {
      fields: {
        amount: { kind: 'scalar', type: 'Float' },
        stage: { kind: 'scalar', type: 'String' },
        closedAt: { kind: 'scalar', type: 'DateTime' },
      },
    },
  },
};

const view = resolve(withAllRelations({ maps: { app: map }, mapName: 'app', model: 'Account' }));

let committed: Condition | undefined;
const build = (c: Condition, positive: Positive = false) => {
  committed = undefined;
  const surfaceOpts = { positive };
  return buildRoot(
    c,
    view,
    describeScopeFields(viewRoot(view), surfaceOpts),
    4,
    (next) => {
      committed = next;
    },
    { surfaceOpts },
  );
};

beforeEach(() => {
  committed = undefined;
});

const aggregate: Condition = {
  field: 'deals',
  aggregate: { mode: 'sum', field: 'amount' },
  operator: Operator.greaterThan,
  value: 1000,
};

describe('aggregate modes come from json-rules', () => {
  test('the mode picker offers exactly json-rules AGGREGATE_MODES', () => {
    const node = build(aggregate) as ArrayNode;
    expect(node.aggregate?.modeOptions.map((o) => o.value)).toEqual([...AGGREGATE_MODES]);
    expect(node.aggregate?.mode).toBe('sum');
  });
});

describe('the aggregate window: orderBy, skip, take beside filter', () => {
  test('ordering by a related column, then keeping the first three', () => {
    const node = build(aggregate) as ArrayNode;
    expect(node.window?.orderByOptions.map((o) => o.value).sort()).toEqual([
      'amount',
      'closedAt',
      'stage',
    ]);
    node.window?.setOrderBy([{ field: 'closedAt', dir: 'desc' }]);
    expect(committed).toMatchObject({ orderBy: [{ field: 'closedAt', dir: 'desc' }] });
    const again = build(committed as Condition) as ArrayNode;
    again.window?.setTake(3);
    expect(committed).toMatchObject({ orderBy: [{ field: 'closedAt', dir: 'desc' }], take: 3 });
  });

  test('selecting the first sort defaults to ascending and clearing removes the entire order', () => {
    const rule = { ...aggregate, skip: 1, take: 3 };
    const first = (build(rule) as ArrayNode).window?.primarySort;
    expect(first?.value).toBe('');
    expect(first?.direction).toBeUndefined();
    first?.set('amount');
    expect(committed).toEqual({ ...rule, orderBy: [{ field: 'amount', dir: 'asc' }] });
    const ordered = build({
      ...rule,
      orderBy: [
        { field: 'amount', dir: 'desc' },
        { field: 'stage', dir: 'asc' },
      ],
    }) as ArrayNode;
    ordered.window?.primarySort.set('');
    expect(committed).toEqual(rule);
  });

  test('promoting a secondary field keeps primary direction and the other tie breakers', () => {
    const stage = { field: 'stage', dir: 'asc' } as const;
    const node = build({
      ...aggregate,
      orderBy: [{ field: 'amount', dir: 'desc' }, stage, { field: 'closedAt', dir: 'asc' }],
    }) as ArrayNode;
    const primary = node.window?.primarySort;
    expect(primary?.value).toBe('amount');
    expect(primary?.options).toBe(node.window?.orderByOptions);
    expect(primary?.direction?.options).toBe(node.window?.directionOptions);
    primary?.set('closedAt');
    expect(committed).toEqual({
      ...aggregate,
      orderBy: [{ field: 'closedAt', dir: 'desc' }, stage],
    });
    const again = build(committed as Condition) as ArrayNode;
    expect(again.window?.primarySort.direction?.value).toBe('desc');
    again.window?.primarySort.direction?.set('asc');
    expect(committed).toEqual({
      ...aggregate,
      orderBy: [{ field: 'closedAt', dir: 'asc' }, stage],
    });
  });

  test('clearing a window key drops it from the rule', () => {
    const node = build({ ...aggregate, take: 2, skip: 1 } as Condition) as ArrayNode;
    expect(node.window?.take).toBe(2);
    node.window?.setSkip(undefined);
    expect(committed).not.toHaveProperty('skip');
    expect(committed).toMatchObject({ take: 2 });
  });
});

describe('an if node', () => {
  const implication: Condition = {
    if: { field: 'tier', operator: Operator.equals, value: 'gold' },
    then: { field: 'seats', operator: Operator.greaterThan, value: 10 },
  };

  test('builds its if and then as ordinary nodes, and edits commit at their slot', () => {
    const node = build(implication) as IfNode;
    expect(node.kind).toBe('if');
    expect(node.if.kind).toBe('leaf');
    expect(node.then.kind).toBe('leaf');
    expect(node.else).toBeUndefined();
    expect(node.valid).toBe(true);
    (node.then as LeafNode).value?.set(20);
    expect(committed).toMatchObject({ then: { field: 'seats', value: 20 } });
  });

  test('an else can be added and removed', () => {
    const node = build(implication) as IfNode;
    node.addElse?.();
    expect(committed).toMatchObject({ else: { all: [] } });
    const withElse = build(committed as Condition) as IfNode;
    expect(withElse.else?.kind).toBe('group');
    withElse.removeElse?.();
    expect(committed).not.toHaveProperty('else');
  });

  test('removing a rule from its if or then leaves a blank group there', () => {
    const node = build(implication) as IfNode;
    (node.if as LeafNode).remove();
    expect(committed).toEqual({ ...(implication as object), if: { all: [] } });
    (node.then as LeafNode).remove();
    expect(committed).toEqual({ ...(implication as object), then: { all: [] } });
  });

  test('a rule missing its if or then is still an if, with a blank group to fill', () => {
    const { then: _then, ...unfinished } = implication as { then: Condition };
    const node = build(unfinished as Condition) as IfNode;
    expect(node.kind).toBe('if');
    expect((node.then as GroupNode).children).toEqual([]);
    expect(node.valid).toBe(false);
    (node.then as GroupNode).addRule();
    expect(committed).toMatchObject({ ...unfinished, then: { all: [{}] } });
  });

  test('a group in an if or then has no remove, as the root group has none', () => {
    const node = build({ if: { all: [] }, then: { any: [] }, else: { all: [] } }) as IfNode;
    expect(node.if.remove).toBeUndefined();
    expect(node.then.remove).toBeUndefined();
    node.else?.remove?.();
    expect(committed).toEqual({ if: { all: [] }, then: { any: [] } });
  });

  test('keeps its id when the rule above it goes, as every other node does', () => {
    const above: Condition = { field: 'seats', operator: Operator.equals, value: 1 };
    const stamped = withIds({ all: [above, implication] });
    const before = build(stamped) as GroupNode;
    before.children[0].remove?.();
    const after = build(committed as Condition) as GroupNode;
    expect(after.children[0].kind).toBe('if');
    expect(after.children[0].id).toBe(before.children[1].id);
  });

  test('nested in a group, it is a child like any other', () => {
    const root = build({ all: [implication] });
    expect(root.kind === 'group' && root.children[0].kind).toBe('if');
  });
});

describe('the positive gate', () => {
  test('offers no operator that can hold on a missing value, and no array operator', () => {
    const root = build(
      { all: [{ field: 'tier', operator: Operator.equals, value: 'gold' }] },
      'strict',
    );
    const leaf = root.kind === 'group' ? (root.children[0] as LeafNode) : undefined;
    const ops = leaf?.operator?.options.map((o) => o.value) ?? [];
    expect(ops).toContain(Operator.equals);
    expect(ops).not.toContain(Operator.notEquals);
    expect(ops).not.toContain(Operator.isEmpty);
    const deals = describeScopeFields(viewRoot(view), { positive: 'strict' }).find(
      (f) => f.name === 'deals',
    );
    expect(deals?.operators.array).toEqual([]);
  });

  test('marks a negated rule, an array rule or an implication invalid', () => {
    const negated = build(
      { field: 'tier', operator: Operator.notEquals, value: 'x' },
      'strict',
    ) as LeafNode;
    expect(negated.valid).toBe(false);
    const list = build(
      { field: 'deals', arrayOperator: 'any', condition: { all: [] } } as Condition,
      'strict',
    ) as ArrayNode;
    expect(list.valid).toBe(false);
    const implication = build(
      { if: { field: 'tier', operator: Operator.equals, value: 'a' }, then: true },
      'strict',
    ) as IfNode;
    expect(implication.valid).toBe(false);
    expect(
      (build({ field: 'tier', operator: Operator.equals, value: 'x' }, 'strict') as LeafNode).valid,
    ).toBe(true);
  });

  test('guarded exclusions: offers notEquals and notIn, valid with an exists beside them', () => {
    const excluded = { field: 'tier', operator: Operator.notEquals, value: 'gold' };
    const leafOf = (c: Condition, index: number) => {
      const root = build(c, 'guardedExclusions');
      if (root.kind !== 'group') throw new Error('expected a group');
      return root.children[index] as LeafNode;
    };
    const guarded = leafOf({ all: [{ field: 'tier', operator: Operator.exists }, excluded] }, 1);
    const ops = guarded.operator?.options.map((o) => o.value) ?? [];
    expect(ops).toContain(Operator.notEquals);
    expect(ops).toContain(Operator.notIn);
    expect(ops).not.toContain(Operator.isEmpty);
    expect(guarded.valid).toBe(true);
    expect(leafOf({ all: [excluded] }, 0).valid).toBe(false);
  });
});

test('under positive an `if` is marked, not what stands in it', () => {
  const root = build(
    {
      if: { field: 'tier', operator: Operator.equals, value: 'gold' },
      then: { if: aggregate, then: { field: 'seats', operator: Operator.exists } },
    } as Condition,
    'strict',
  ) as IfNode;
  const inner = root.then as IfNode;
  expect([root.valid, root.if.valid, inner.valid, inner.if.valid]).toEqual([
    false,
    true,
    true,
    true,
  ]);
});

test('under positive an array rule is marked, not what stands in it', () => {
  const amount = { field: 'amount', operator: Operator.equals, value: 1 };
  const root = build(
    { all: [{ field: 'deals', arrayOperator: 'any', condition: { all: [amount] } }] } as Condition,
    'strict',
  ) as GroupNode;
  const deals = root.children[0] as ArrayNode;
  expect([deals.valid, deals.condition?.children[0].valid]).toEqual([false, true]);
});
