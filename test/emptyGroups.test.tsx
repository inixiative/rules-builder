import { afterEach, describe, expect, mock, test } from 'bun:test';
import {
  type Categorization,
  type Condition,
  categorize,
  check,
  evaluateValue,
  type FieldMap,
  Operator,
  type ValueExpression,
} from '@inixiative/json-rules';
import { act, cleanup, renderHook } from '@testing-library/react';
import {
  type ArrayNode,
  buildRoot,
  type GroupNode,
  type IfNode,
  type LeafNode,
} from '../src/builder/buildNodes';
import { useFilteredCollection } from '../src/builder/useFilteredCollection';
import { useRuleBuilder } from '../src/builder/useRuleBuilder';
import { trimEmptyGroups } from '../src/core/decorate';
import { describeScopeFields, resolve, viewRoot, withAllRelations } from '../src/schema/surface';
import {
  type AggregateValueNode,
  buildCategorizationRoot,
  buildValueExpressionRoot,
  cleanCategorization,
  cleanValue,
  type IfValueNode,
  useCategorizationBuilder,
  useValueExpressionBuilder,
} from '../src/values';

afterEach(cleanup);

const memberMap: FieldMap = {
  models: {
    Member: {
      fields: {
        active: { kind: 'scalar', type: 'Boolean' },
        points: { kind: 'scalar', type: 'Int' },
        tier: { kind: 'scalar', type: 'String', values: ['gold', 'silver'] },
        orders: { kind: 'object', type: 'Order', isList: true },
      },
    },
    Order: {
      fields: {
        total: { kind: 'scalar', type: 'Float' },
        status: { kind: 'scalar', type: 'String' },
      },
    },
  },
};

const memberSource = withAllRelations({
  maps: { app: memberMap },
  mapName: 'app',
  model: 'Member',
});
const memberView = resolve(memberSource);

const expectNoMeta = (value: unknown) => {
  expect(JSON.stringify(value)).not.toMatch(/"_[^"]*"\s*:/);
};

describe('semantic empty groups — imported empty groups across sibling edits', () => {
  test('editing a sibling of an imported empty any group preserves { any: [] } and evaluator meaning', () => {
    const points: Condition = { field: 'points', operator: 'greaterThanEquals', value: 10 };
    const saved: Condition = { all: [points, { any: [] }] };
    const changes: Condition[] = [];

    const { result } = renderHook(() =>
      useRuleBuilder({
        source: memberSource,
        defaultValue: saved,
        onChange: (v) => changes.push(v),
      }),
    );

    expect(changes).toHaveLength(0);
    const row = { points: 15 };
    expect(check(saved, row) === true).toBe(false);
    expect(check(result.current.value, row) === true).toBe(false);

    const threshold = (result.current.root as GroupNode).children[0] as LeafNode;
    act(() => threshold.value?.set(12));

    expect(changes).toHaveLength(1);
    const expected: Condition = {
      all: [
        { field: 'points', operator: 'greaterThanEquals', value: 12, coerceType: 'Int' },
        { any: [] },
      ],
    };
    expect(changes[0]).toEqual(expected);
    expect(result.current.value).toEqual(expected);
    expect(check(changes[0], row) === true).toBe(check(expected, row) === true);
    expect(check(changes[0], row) === true).toBe(false);
    expectNoMeta(changes[0]);
  });

  test('standalone imported { any: [] } does not collapse to { all: [] }', () => {
    const onChange = mock<(c: Condition) => void>();
    const { result } = renderHook(() =>
      useRuleBuilder({
        source: memberSource,
        defaultValue: { any: [] },
        onChange,
      }),
    );

    expect(onChange).not.toHaveBeenCalled();
    expect(result.current.value).toEqual({ any: [] });
    expect(check(result.current.value, { points: 15 }) === true).toBe(false);
    expectNoMeta(result.current.value);

    // Switching root operator all <-> any emits the exact operator.
    act(() => (result.current.root as GroupNode).operator.set('all'));
    expect(result.current.value).toEqual({ all: [] });
    expect(check(result.current.value, { points: 15 }) === true).toBe(true);

    act(() => (result.current.root as GroupNode).operator.set('any'));
    expect(result.current.value).toEqual({ any: [] });
    expect(check(result.current.value, { points: 15 }) === true).toBe(false);
  });
});

describe('semantic empty groups — nested groups and boolean duals', () => {
  test('nested { all: [{ any: [] }] } stays false and never collapses to { all: [] }', () => {
    const saved: Condition = { all: [{ any: [] }] };
    const { result } = renderHook(() =>
      useRuleBuilder({ source: memberSource, defaultValue: saved }),
    );
    expect(result.current.value).toEqual({ all: [{ any: [] }] });
    expect(check(result.current.value, { points: 15 }) === true).toBe(false);
  });

  test('deeply nested { all: [points>=10, { all: [{ any: [] }] }] } preserves meaning across sibling edits', () => {
    const saved: Condition = {
      all: [{ field: 'points', operator: 'greaterThanEquals', value: 10 }, { all: [{ any: [] }] }],
    };
    const changes: Condition[] = [];
    const { result } = renderHook(() =>
      useRuleBuilder({
        source: memberSource,
        defaultValue: saved,
        onChange: (v) => changes.push(v),
      }),
    );

    act(() => ((result.current.root as GroupNode).children[0] as LeafNode).value?.set(12));
    expect(changes).toHaveLength(1);
    expect(changes[0]).toEqual({
      all: [
        { field: 'points', operator: 'greaterThanEquals', value: 12, coerceType: 'Int' },
        { all: [{ any: [] }] },
      ],
    });
    expect(check(changes[0], { points: 15 }) === true).toBe(false);
    expectNoMeta(changes[0]);
  });

  test('imported { any: [points<10, { all: [] }] } preserves { all: [] } (tautology) across sibling edits', () => {
    const saved: Condition = {
      any: [{ field: 'points', operator: 'lessThan', value: 10 }, { all: [] }],
    };
    const changes: Condition[] = [];
    const { result } = renderHook(() =>
      useRuleBuilder({
        source: memberSource,
        defaultValue: saved,
        onChange: (v) => changes.push(v),
      }),
    );

    const row = { points: 15 };
    expect(check(saved, row) === true).toBe(true);
    expect(check(result.current.value, row) === true).toBe(true);

    act(() => ((result.current.root as GroupNode).children[0] as LeafNode).value?.set(12));
    expect(changes).toHaveLength(1);
    expect(changes[0]).toEqual({
      any: [{ field: 'points', operator: 'lessThan', value: 12, coerceType: 'Int' }, { all: [] }],
    });
    expect(check(changes[0], row) === true).toBe(true);
    expectNoMeta(changes[0]);
  });

  test('redundant identity empty groups still trim losslessly (all:[] in all, any:[] in any)', () => {
    expect(
      trimEmptyGroups({
        all: [{ field: 'points', operator: 'equals', value: 1 }, { all: [] }],
      }),
    ).toEqual({ all: [{ field: 'points', operator: 'equals', value: 1 }] });

    expect(
      trimEmptyGroups({
        any: [{ field: 'points', operator: 'equals', value: 1 }, { any: [] }],
      }),
    ).toEqual({ any: [{ field: 'points', operator: 'equals', value: 1 }] });

    expect(trimEmptyGroups({ any: [{ any: [] }] })).toEqual({ any: [] });
    expect(trimEmptyGroups({ all: [{ all: [] }] })).toBeUndefined();
    expect(trimEmptyGroups({ any: [] })).toEqual({ any: [] });
  });
});

describe('transient empty groups', () => {
  test('addGroup() inside an all group stays trimmed while empty, even if toggled to any or nested, until a rule is added', () => {
    const saved: Condition = {
      all: [{ field: 'points', operator: 'greaterThanEquals', value: 10 }],
    };
    const { result } = renderHook(() =>
      useRuleBuilder({ source: memberSource, defaultValue: saved }),
    );
    const row = { points: 15 };

    // Add a transient empty group.
    act(() => (result.current.root as GroupNode).addGroup());
    expect((result.current.root as GroupNode).children).toHaveLength(2);
    expect(result.current.value).toEqual({
      all: [{ field: 'points', operator: 'greaterThanEquals', value: 10, coerceType: 'Int' }],
    });
    expect(check(result.current.value, row) === true).toBe(true);
    expectNoMeta(result.current.value);

    // Flip the still-empty transient group from all -> any before adding a rule.
    act(() => ((result.current.root as GroupNode).children[1] as GroupNode).operator.set('any'));
    expect(result.current.value).toEqual({
      all: [{ field: 'points', operator: 'greaterThanEquals', value: 10, coerceType: 'Int' }],
    });
    expect(check(result.current.value, row) === true).toBe(true);
    expectNoMeta(result.current.value);

    // Add a nested transient empty group inside it — still trimmed.
    act(() => ((result.current.root as GroupNode).children[1] as GroupNode).addGroup());
    expect(result.current.value).toEqual({
      all: [{ field: 'points', operator: 'greaterThanEquals', value: 10, coerceType: 'Int' }],
    });
    expect(check(result.current.value, row) === true).toBe(true);

    // Once a real rule is added inside, the group emits cleanly.
    act(() =>
      (
        ((result.current.root as GroupNode).children[1] as GroupNode).children[0] as GroupNode
      ).addRule(),
    );
    const emitted = result.current.value as { all: Condition[] };
    expect(emitted.all).toHaveLength(2);
    expect(emitted.all[1]).toHaveProperty('any');
    expectNoMeta(result.current.value);
  });

  test('addGroup() inside an any group stays trimmed while empty and when re-emptied after adding a rule', () => {
    const saved: Condition = {
      any: [{ field: 'points', operator: 'lessThan', value: 10 }],
    };
    const { result } = renderHook(() =>
      useRuleBuilder({ source: memberSource, defaultValue: saved }),
    );
    const row = { points: 15 };
    expect(check(result.current.value, row) === true).toBe(false);

    act(() => (result.current.root as GroupNode).addGroup());
    expect((result.current.root as GroupNode).children).toHaveLength(2);
    expect(result.current.value).toEqual({
      any: [{ field: 'points', operator: 'lessThan', value: 10, coerceType: 'Int' }],
    });
    expect(check(result.current.value, row) === true).toBe(false);
    expectNoMeta(result.current.value);

    // Editing the sibling while the transient empty group is still empty keeps it trimmed.
    act(() => ((result.current.root as GroupNode).children[0] as LeafNode).value?.set(12));
    expect(result.current.value).toEqual({
      any: [{ field: 'points', operator: 'lessThan', value: 12, coerceType: 'Int' }],
    });
    expect(check(result.current.value, row) === true).toBe(false);

    // Populating the transient empty group emits it.
    act(() => ((result.current.root as GroupNode).children[1] as GroupNode).addRule());
    expect((result.current.value as { any: Condition[] }).any).toHaveLength(2);
    expectNoMeta(result.current.value);

    // Removing that rule re-empties the transient empty group so it trims again instead of
    // turning into a tautology that matches every row.
    act(() =>
      (
        ((result.current.root as GroupNode).children[1] as GroupNode).children[0] as LeafNode
      ).remove(),
    );
    expect(result.current.value).toEqual({
      any: [{ field: 'points', operator: 'lessThan', value: 12, coerceType: 'Int' }],
    });
    expect(check(result.current.value, row) === true).toBe(false);
    expectNoMeta(result.current.value);
  });

  test('empty scaffold { any: [{ all: [] }, leaf] } trims the untouched transient branch on mount, re-empty, and setCondition(undefined)', () => {
    const scaffold: Condition = {
      any: [{ all: [] }, { field: 'tier', operator: 'in', value: [] }],
    };
    const { result } = renderHook(() => useRuleBuilder({ source: memberSource, empty: scaffold }));

    expect((result.current.root as GroupNode).children).toHaveLength(2);
    expect(result.current.value).toEqual({
      any: [{ field: 'tier', operator: 'in', value: [], coerceType: 'String' }],
    });

    // Picking a hand-picked tier must not match every member.
    act(() => ((result.current.root as GroupNode).children[1] as LeafNode).value?.set(['gold']));
    expect(check(result.current.value, { tier: 'gold' }) === true).toBe(true);
    expect(check(result.current.value, { tier: 'silver' }) === true).toBe(false);
    expectNoMeta(result.current.value);

    // Adding a rule to the first branch emits both branches; removing it trims it again.
    act(() => ((result.current.root as GroupNode).children[0] as GroupNode).addRule());
    expect((result.current.value as { any: Condition[] }).any).toHaveLength(2);
    expectNoMeta(result.current.value);

    act(() =>
      (
        ((result.current.root as GroupNode).children[0] as GroupNode).children[0] as LeafNode
      ).remove(),
    );
    expect(check(result.current.value, { tier: 'gold' }) === true).toBe(true);
    expect(check(result.current.value, { tier: 'silver' }) === true).toBe(false);

    // setCondition(undefined) reseeds from `empty` with its transient branch trimmed.
    act(() =>
      result.current.setCondition({
        all: [{ field: 'points', operator: 'greaterThanEquals', value: 10 }, { any: [] }],
      }),
    );
    expect(check(result.current.value, { points: 15 }) === true).toBe(false);
    act(() => result.current.setCondition(undefined));
    expect((result.current.root as GroupNode).children).toHaveLength(2);
    expect(result.current.value).toEqual({
      any: [{ field: 'tier', operator: 'in', value: [], coerceType: 'String' }],
    });
  });

  test('empty scaffold preserves semantic { any: [] } rather than marking it transient', () => {
    const scaffold: Condition = {
      all: [{ field: 'points', operator: 'greaterThanEquals', value: 10 }, { any: [] }],
    };
    const { result } = renderHook(() => useRuleBuilder({ source: memberSource, empty: scaffold }));
    expect(result.current.value).toEqual({
      all: [
        { field: 'points', operator: 'greaterThanEquals', value: 10, coerceType: 'Int' },
        { any: [] },
      ],
    });
    expect(check(result.current.value, { points: 15 }) === true).toBe(false);
  });

  test('empty scaffold wrapping empty all groups inside any never synthesizes a semantic { any: [] } contradiction', () => {
    const nestedInAll: Condition = {
      all: [{ any: [{ all: [] }] }, { field: 'points', operator: 'greaterThan', value: 10 }],
    };
    const h1 = renderHook(() => useRuleBuilder({ source: memberSource, empty: nestedInAll }));
    expect(h1.result.current.value).toEqual({
      all: [{ field: 'points', operator: 'greaterThan', value: 10, coerceType: 'Int' }],
    });
    expect(check(h1.result.current.value, { points: 15 }) === true).toBe(true);

    const nestedInIf: Condition = {
      if: { any: [{ all: [] }] },
      then: { field: 'points', operator: 'greaterThan', value: 10 },
    };
    const h2 = renderHook(() => useRuleBuilder({ source: memberSource, empty: nestedInIf }));
    expect(h2.result.current.value).toEqual({
      if: { all: [] },
      then: { field: 'points', operator: 'greaterThan', value: 10, coerceType: 'Int' },
    });
    expect(check(h2.result.current.value, { points: 5 }) === true).toBe(false);

    const rootWrapper: Condition = { any: [{ all: [] }] };
    const h3 = renderHook(() => useRuleBuilder({ source: memberSource, empty: rootWrapper }));
    expect(h3.result.current.value).toEqual({ all: [] });
    expect(check(h3.result.current.value, { points: 15 }) === true).toBe(true);
  });

  test('public buildRoot, buildValueExpressionRoot, and buildCategorizationRoot emit no metadata by default', () => {
    const fields = describeScopeFields(viewRoot(memberView));

    let committedCondition: Condition | undefined;
    const root = buildRoot({ all: [] }, memberView, fields, 4, (next) => {
      committedCondition = next;
    }) as GroupNode;
    root.addGroup();
    expect(committedCondition).toEqual({ all: [{ all: [] }] });
    expectNoMeta(committedCondition);

    const ifRoot = buildRoot(
      { if: { all: [] }, then: { all: [] } },
      memberView,
      fields,
      4,
      (next) => {
        committedCondition = next;
      },
    ) as IfNode;
    ifRoot.addElse?.();
    expect(committedCondition).toEqual({ if: { all: [] }, then: { all: [] }, else: { all: [] } });
    expectNoMeta(committedCondition);

    const arrRoot = buildRoot(
      { field: 'orders', arrayOperator: 'notEmpty' },
      memberView,
      fields,
      4,
      (next) => {
        committedCondition = next;
      },
    ) as ArrayNode;
    arrRoot.filter?.operator.set('any');
    expect(committedCondition).toEqual({
      field: 'orders',
      arrayOperator: 'notEmpty',
      filter: { any: [] },
    });
    expectNoMeta(committedCondition);

    let committedValue: ValueExpression | undefined;
    const valueRoot = buildValueExpressionRoot(
      { if: { any: [] }, then: 'a' },
      {
        view: memberView,
        fields,
        commit: (next) => {
          committedValue = next;
        },
      },
    ) as IfValueNode;
    (valueRoot.if as GroupNode).addGroup();
    expect(committedValue).toEqual({ if: { any: [{ all: [] }] }, then: 'a' });
    expectNoMeta(committedValue);

    let committedCat: Categorization | undefined;
    const catRoot = buildCategorizationRoot(
      { cases: [{ if: { any: [] }, then: 'a' }] },
      {
        view: memberView,
        fields,
        commit: (next) => {
          committedCat = next;
        },
      },
    );
    (catRoot.cases[0].if as GroupNode).addGroup();
    expect(committedCat).toEqual({ cases: [{ if: { any: [{ all: [] }] }, then: 'a' }] });
    expectNoMeta(committedCat);
  });
});

describe('semantic empty groups — array and aggregate scopes', () => {
  const withOrders = { orders: [{ total: 50, status: 'paid' }] };
  const withoutOrders = { orders: [] };

  test('array rule preserves required condition: { all: [] } and { any: [] } and stays valid', () => {
    const condAll: Condition = {
      all: [{ field: 'orders', arrayOperator: 'any', condition: { all: [] } }],
    };
    const hAll = renderHook(() => useRuleBuilder({ source: memberSource, defaultValue: condAll }));
    expect(hAll.result.current.value).toEqual(condAll);
    expect(hAll.result.current.validate('check').ok).toBe(true);
    expect(check(hAll.result.current.value, withOrders) === true).toBe(true);
    expect(check(hAll.result.current.value, withoutOrders) === true).toBe(false);

    const condAny: Condition = {
      all: [{ field: 'orders', arrayOperator: 'any', condition: { any: [] } }],
    };
    const hAny = renderHook(() => useRuleBuilder({ source: memberSource, defaultValue: condAny }));
    expect(hAny.result.current.value).toEqual(condAny);
    expect(hAny.result.current.validate('check').ok).toBe(true);
    expect(check(hAny.result.current.value, withOrders) === true).toBe(false);
  });

  test('array rule preserves { any: [] } in nested condition and filter across unrelated edits', () => {
    const saved: Condition = {
      all: [
        {
          field: 'orders',
          arrayOperator: 'any',
          condition: {
            all: [{ field: 'total', operator: 'greaterThan', value: 10 }, { any: [] }],
          },
          filter: { any: [] },
        },
      ],
    };
    const changes: Condition[] = [];
    const { result } = renderHook(() =>
      useRuleBuilder({
        source: memberSource,
        defaultValue: saved,
        onChange: (v) => changes.push(v),
      }),
    );

    const arr = (result.current.root as GroupNode).children[0] as ArrayNode;
    act(() => (arr.condition?.children[0] as LeafNode).value?.set(20));

    expect(changes).toHaveLength(1);
    expect(changes[0]).toEqual({
      all: [
        {
          field: 'orders',
          arrayOperator: 'any',
          condition: {
            all: [
              { field: 'total', operator: 'greaterThan', value: 20, coerceType: 'Float' },
              { any: [] },
            ],
          },
          filter: { any: [] },
        },
      ],
    });
    expect(check(changes[0], withOrders) === true).toBe(false);
    expectNoMeta(changes[0]);
  });

  test('notEmpty array rule preserves filter: { any: [] } while dropping redundant empty filter: { all: [] }', () => {
    const withAnyFilter: Condition = {
      field: 'orders',
      arrayOperator: 'notEmpty',
      filter: { any: [] },
    };
    const h1 = renderHook(() =>
      useRuleBuilder({ source: memberSource, defaultValue: withAnyFilter }),
    );
    expect(h1.result.current.value).toEqual(withAnyFilter);
    expect(check(h1.result.current.value, withOrders) === true).toBe(false);

    const withAllFilter: Condition = {
      field: 'orders',
      arrayOperator: 'notEmpty',
      filter: { all: [] },
    };
    const h2 = renderHook(() =>
      useRuleBuilder({ source: memberSource, defaultValue: withAllFilter }),
    );
    expect(h2.result.current.value).toEqual({ field: 'orders', arrayOperator: 'notEmpty' });
    expect(check(h2.result.current.value, withOrders) === true).toBe(true);
  });

  test('aggregate rule preserves condition: { any: [] } and filter: { any: [] } across sibling edits', () => {
    const saved: Condition = {
      all: [
        {
          field: 'orders',
          aggregate: { mode: 'sum', field: 'total' },
          condition: { any: [] },
          filter: { any: [] },
          operator: 'equals',
          value: 0,
        },
      ],
    };
    const changes: Condition[] = [];
    const { result } = renderHook(() =>
      useRuleBuilder({
        source: memberSource,
        defaultValue: saved,
        onChange: (v) => changes.push(v),
      }),
    );

    expect(check(result.current.value, withOrders) === true).toBe(true);
    const agg = (result.current.root as GroupNode).children[0] as ArrayNode;
    act(() => agg.aggregate?.value?.set(50));

    expect(changes).toHaveLength(1);
    expect(changes[0]).toEqual({
      all: [
        {
          field: 'orders',
          aggregate: { mode: 'sum', field: 'total' },
          condition: { any: [] },
          filter: { any: [] },
          operator: 'equals',
          value: 50,
        },
      ],
    });
    // Because condition/filter are { any: [] }, sum is 0, NOT 50!
    expect(check(changes[0], withOrders) === true).toBe(false);
    expectNoMeta(changes[0]);
  });
});

describe('semantic empty groups — if/then/else conditions', () => {
  test('preserves { any: [] } in if/then/else across unrelated edits while trimming transient addElse()', () => {
    const saved: Condition = {
      if: { any: [] },
      then: { field: 'points', operator: 'greaterThan', value: 10 },
      else: { any: [] },
    };
    const changes: Condition[] = [];
    const { result } = renderHook(() =>
      useRuleBuilder({
        source: memberSource,
        defaultValue: saved,
        onChange: (v) => changes.push(v),
      }),
    );

    expect(check(result.current.value, { points: 15 }) === true).toBe(false);
    act(() => ((result.current.root as IfNode).then as LeafNode).value?.set(12));
    expect(changes).toHaveLength(1);
    expect(changes[0]).toEqual({
      if: { any: [] },
      then: { field: 'points', operator: 'greaterThan', value: 12, coerceType: 'Int' },
      else: { any: [] },
    });
    expect(check(changes[0], { points: 15 }) === true).toBe(false);
    expectNoMeta(changes[0]);

    // Removing else and clicking addElse() produces a transient empty group that trims cleanly.
    const noElse: Condition = {
      if: { any: [] },
      then: { field: 'points', operator: 'greaterThan', value: 10 },
    };
    const h2 = renderHook(() => useRuleBuilder({ source: memberSource, defaultValue: noElse }));
    act(() => (h2.result.current.root as IfNode).addElse?.());
    expect((h2.result.current.root as IfNode).else).toBeDefined();
    expect(h2.result.current.value).toEqual({
      if: { any: [] },
      then: { field: 'points', operator: 'greaterThan', value: 10, coerceType: 'Int' },
    });
    expect(check(h2.result.current.value, { points: 15 }) === true).toBe(true);
  });
});

describe('semantic empty groups — shared value, categorization, and filtered collection paths', () => {
  test('cleanValue preserves { any: [] } in if conditions and aggregate condition/filter', () => {
    const row = { points: 15, orders: [{ total: 50 }] };

    const standaloneIf: ValueExpression = { if: { any: [] }, then: 'A', else: 'B' };
    const cleanedStandalone = cleanValue(standaloneIf, memberView.lens);
    expect(cleanedStandalone).toEqual({ if: { any: [] }, then: 'A', else: 'B' });
    expect(evaluateValue(cleanedStandalone, row)).toBe('B');

    const compoundIf: ValueExpression = {
      if: {
        all: [{ field: 'points', operator: Operator.greaterThanEquals, value: 10 }, { any: [] }],
      },
      then: 'A',
      else: 'B',
    };
    const cleanedCompound = cleanValue(compoundIf, memberView.lens);
    expect(cleanedCompound).toEqual({
      if: {
        all: [
          { field: 'points', operator: Operator.greaterThanEquals, value: 10, coerceType: 'Int' },
          { any: [] },
        ],
      },
      then: 'A',
      else: 'B',
    });
    expect(evaluateValue(cleanedCompound, row)).toBe('B');

    const aggWithAny: ValueExpression = {
      field: 'orders',
      aggregate: { mode: 'sum', field: 'total' },
      condition: { any: [] },
    };
    const cleanedAgg = cleanValue(aggWithAny, memberView.lens);
    expect(cleanedAgg).toEqual(aggWithAny);
    expect(evaluateValue(cleanedAgg, row)).toBe(0);
  });

  test('cleanCategorization preserves { any: [] } in case conditions', () => {
    const cat: Categorization = {
      cases: [
        {
          if: {
            all: [
              { field: 'points', operator: Operator.greaterThanEquals, value: 10 },
              { any: [] },
            ],
          },
          then: 'matched',
        },
        { if: { any: [] }, then: 'never' },
      ],
      default: 'fallback',
    };
    const cleaned = cleanCategorization(cat, memberView.lens);
    expect(categorize(cleaned, { points: 15 })).toBe('fallback');
    expect(cleaned.cases[1].if).toEqual({ any: [] });
  });

  test('useValueExpressionBuilder preserves imported { any: [] } on sibling edit and trims transient UI addGroup()', () => {
    const initial: ValueExpression = {
      if: {
        all: [{ field: 'points', operator: Operator.greaterThanEquals, value: 10 }, { any: [] }],
      },
      then: 'yes',
      else: 'no',
    };
    const changes: ValueExpression[] = [];
    const { result } = renderHook(() =>
      useValueExpressionBuilder({
        source: memberSource,
        defaultValue: initial,
        onChange: (v) => changes.push(v),
      }),
    );

    const ifNode = result.current.root as IfValueNode;
    act(() => ((ifNode.if as GroupNode).children[0] as LeafNode).value?.set(12));
    expect(changes).toHaveLength(1);
    expect(evaluateValue(changes[0], { points: 15 })).toBe('no');
    expectNoMeta(changes[0]);

    // Transient UI addGroup inside an `any` condition in useValueExpressionBuilder stays trimmed.
    const anyInitial: ValueExpression = {
      if: { any: [{ field: 'points', operator: Operator.lessThan, value: 10 }] },
      then: 'low',
      else: 'high',
    };
    const h2 = renderHook(() =>
      useValueExpressionBuilder({ source: memberSource, defaultValue: anyInitial }),
    );
    act(() => ((h2.result.current.root as IfValueNode).if as GroupNode).addGroup());
    expect(evaluateValue(h2.result.current.value, { points: 15 })).toBe('high');
    expectNoMeta(h2.result.current.value);

    // Aggregate condition transient empty group stays trimmed across operator toggle until populated.
    const aggInitial: ValueExpression = {
      field: 'orders',
      aggregate: { mode: 'sum', field: 'total' },
    };
    const h3 = renderHook(() =>
      useValueExpressionBuilder({ source: memberSource, defaultValue: aggInitial }),
    );
    act(() => (h3.result.current.root as AggregateValueNode).list.condition?.addGroup());
    act(() =>
      (
        (h3.result.current.root as AggregateValueNode).list.condition?.children[0] as GroupNode
      ).operator.set('any'),
    );
    expect(evaluateValue(h3.result.current.value, { orders: [{ total: 50 }] })).toBe(50);
    expectNoMeta(h3.result.current.value);

    act(() =>
      (
        (h3.result.current.root as AggregateValueNode).list.condition?.children[0] as GroupNode
      ).addRule(),
    );
    expect(h3.result.current.value).toHaveProperty('condition');
    expectNoMeta(h3.result.current.value);
  });

  test('useCategorizationBuilder preserves imported { any: [] } across sibling edits', () => {
    const initial: Categorization = {
      cases: [
        {
          if: {
            all: [
              { field: 'points', operator: Operator.greaterThanEquals, value: 10 },
              { any: [] },
            ],
          },
          then: 'matched',
        },
      ],
      default: 'fallback',
    };
    const changes: Categorization[] = [];
    const { result } = renderHook(() =>
      useCategorizationBuilder({
        source: memberSource,
        defaultValue: initial,
        onChange: (v) => changes.push(v),
      }),
    );

    act(() =>
      ((result.current.root.cases[0].if as GroupNode).children[0] as LeafNode).value?.set(12),
    );
    expect(changes).toHaveLength(1);
    expect(categorize(changes[0], { points: 15 })).toBe('fallback');
    expectNoMeta(changes[0]);
  });

  test('useFilteredCollection preserves { any: [] } on sibling edit and keeps transient addGroup() filtered', () => {
    const rows = [{ points: 5 }, { points: 15 }];
    const saved: Condition = {
      all: [{ field: 'points', operator: 'greaterThanEquals', value: 10 }, { any: [] }],
    };
    const { result } = renderHook(() =>
      useFilteredCollection({ source: memberSource, rows, defaultValue: saved }),
    );
    expect(result.current.data).toEqual([]);

    act(() => ((result.current.root as GroupNode).children[0] as LeafNode).value?.set(12));
    expect(result.current.data).toEqual([]);

    const anySaved: Condition = {
      any: [{ field: 'points', operator: 'lessThan', value: 10 }],
    };
    const h2 = renderHook(() =>
      useFilteredCollection({ source: memberSource, rows, defaultValue: anySaved }),
    );
    expect(h2.result.current.data).toEqual([{ points: 5 }]);
    act(() => (h2.result.current.root as GroupNode).addGroup());
    expect(h2.result.current.data).toEqual([{ points: 5 }]);
  });
});
