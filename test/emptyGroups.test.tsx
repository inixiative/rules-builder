import { afterEach, describe, expect, mock, test } from 'bun:test';
import type { FieldMap } from '@inixiative/field-map';
import {
  type Categorization,
  type Condition,
  categorize,
  check,
  describeValue,
  evaluateValue,
  Operator,
  type ValueExpression,
} from '@inixiative/json-rules';
import { act, cleanup, renderHook } from '@testing-library/react';
import type { ArrayNode, GroupNode, IfNode, LeafNode } from '../src/builder/buildNodes';
import { useFilteredCollection } from '../src/builder/useFilteredCollection';
import { useRuleBuilder } from '../src/builder/useRuleBuilder';
import { trimEmptyGroups } from '../src/core/decorate';
import type { Decoration } from '../src/schema/decoration';
import { resolve, withAllRelations } from '../src/schema/surface';
import {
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
        profile: { kind: 'object', type: 'Profile' },
      },
    },
    Order: {
      fields: {
        total: { kind: 'scalar', type: 'Float' },
        status: { kind: 'scalar', type: 'String' },
      },
    },
    Profile: {
      fields: {
        kind: { kind: 'scalar', type: 'String' },
        label: { kind: 'scalar', type: 'String' },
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

describe('empty groups — preserved on emit and surfaced via GroupNode.warnWhenEmpty', () => {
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

    const root = result.current.root as GroupNode;
    expect(root.warnWhenEmpty).toBe(false);
    expect((root.children[1] as GroupNode).warnWhenEmpty).toBe(true);
    expect((root.children[1] as GroupNode).operator.value).toBe('any');

    act(() => (root.children[0] as LeafNode).value?.set(12));

    expect(changes).toHaveLength(1);
    const expected: Condition = {
      all: [
        { field: 'points', operator: 'greaterThanEquals', value: 12, coerceType: 'Int' },
        { any: [] },
      ],
    };
    expect(changes[0]).toEqual(expected);
    expect(result.current.value).toEqual(expected);
    expect(check(changes[0], row) === true).toBe(false);
    expectNoMeta(changes[0]);
  });

  test('standalone { any: [] } and { all: [] } emit as authored and report warnWhenEmpty', () => {
    const onChange = mock<(c: Condition) => void>();
    const { result } = renderHook(() =>
      useRuleBuilder({ source: memberSource, defaultValue: { any: [] }, onChange }),
    );

    expect(onChange).not.toHaveBeenCalled();
    expect(result.current.value).toEqual({ any: [] });
    expect((result.current.root as GroupNode).warnWhenEmpty).toBe(true);
    expect((result.current.root as GroupNode).operator.value).toBe('any');
    expect(check(result.current.value, { points: 15 }) === true).toBe(false);

    act(() => (result.current.root as GroupNode).operator.set('all'));
    expect(result.current.value).toEqual({ all: [] });
    expect((result.current.root as GroupNode).warnWhenEmpty).toBe(true);
    expect((result.current.root as GroupNode).operator.value).toBe('all');
    expect(check(result.current.value, { points: 15 }) === true).toBe(true);
    expectNoMeta(result.current.value);
  });

  test('nested empty groups preserve meaning across sibling edits', () => {
    const nestedFalse: Condition = {
      all: [{ field: 'points', operator: 'greaterThanEquals', value: 10 }, { all: [{ any: [] }] }],
    };
    const hFalse = renderHook(() =>
      useRuleBuilder({ source: memberSource, defaultValue: nestedFalse }),
    );
    act(() => ((hFalse.result.current.root as GroupNode).children[0] as LeafNode).value?.set(12));
    expect(check(hFalse.result.current.value, { points: 15 }) === true).toBe(false);

    const nestedTrue: Condition = {
      any: [{ field: 'points', operator: 'lessThan', value: 10 }, { all: [] }],
    };
    const hTrue = renderHook(() =>
      useRuleBuilder({ source: memberSource, defaultValue: nestedTrue }),
    );
    expect(((hTrue.result.current.root as GroupNode).children[1] as GroupNode).warnWhenEmpty).toBe(
      true,
    );
    act(() => ((hTrue.result.current.root as GroupNode).children[0] as LeafNode).value?.set(12));
    expect(hTrue.result.current.value).toEqual({
      any: [{ field: 'points', operator: 'lessThan', value: 12, coerceType: 'Int' }, { all: [] }],
    });
    expect(check(hTrue.result.current.value, { points: 15 }) === true).toBe(true);
  });

  test('addGroup() inserts { all: [] } with warnWhenEmpty: true and never introduces hidden provenance', () => {
    const { result } = renderHook(() =>
      useRuleBuilder({
        source: memberSource,
        defaultValue: { all: [{ field: 'points', operator: 'greaterThanEquals', value: 10 }] },
      }),
    );

    act(() => (result.current.root as GroupNode).addGroup());
    const added = (result.current.root as GroupNode).children[1] as GroupNode;
    expect(added.operator.value).toBe('all');
    expect(added.warnWhenEmpty).toBe(true);
    expect(result.current.value).toEqual({
      all: [
        { field: 'points', operator: 'greaterThanEquals', value: 10, coerceType: 'Int' },
        { all: [] },
      ],
    });
    expectNoMeta(result.current.value);

    // Toggling the added empty group to `any` matches an imported `{ any: [] }` identically.
    act(() => added.operator.set('any'));
    const toggled = (result.current.root as GroupNode).children[1] as GroupNode;
    expect(toggled.warnWhenEmpty).toBe(true);
    expect(toggled.operator.value).toBe('any');
    expect(check(result.current.value, { points: 15 }) === true).toBe(false);
  });

  test('faceted groups with hidden identity clauses do not falsely set warnWhenEmpty: true', () => {
    const decoration: Decoration = {
      facets: [
        {
          path: 'profile',
          label: 'Primary profile',
          where: { field: 'profile.kind', operator: 'equals', value: 'primary' },
        },
        {
          path: 'orders',
          label: 'Paid orders',
          where: { field: 'status', operator: 'equals', value: 'paid' },
        },
      ],
    };

    const branchWithAllTail: Condition = {
      all: [
        {
          all: [{ field: 'profile.kind', operator: 'equals', value: 'primary' }, { all: [] }],
        },
      ],
    };
    const hBranch = renderHook(() =>
      useRuleBuilder({ source: memberSource, decoration, defaultValue: branchWithAllTail }),
    );
    const branchNode = (hBranch.result.current.root as GroupNode).children[0] as GroupNode;
    expect(branchNode.hoist?.label).toBe('Primary profile');
    expect(branchNode.children).toEqual([]);
    expect(branchNode.warnWhenEmpty).toBe(false);

    // Flipping the facet's empty rows group to `any` forces the whole facet to false → warnWhenEmpty is true.
    act(() => branchNode.operator.set('any'));
    const branchAny = (hBranch.result.current.root as GroupNode).children[0] as GroupNode;
    expect(branchAny.warnWhenEmpty).toBe(true);
    expect(branchAny.operator.value).toBe('any');

    const collectionWithAllTail: Condition = {
      all: [
        {
          field: 'orders',
          arrayOperator: 'any',
          condition: {
            all: [{ field: 'status', operator: 'equals', value: 'paid' }, { all: [] }],
          },
        },
      ],
    };
    const hColl = renderHook(() =>
      useRuleBuilder({ source: memberSource, decoration, defaultValue: collectionWithAllTail }),
    );
    const collNode = (hColl.result.current.root as GroupNode).children[0] as ArrayNode;
    expect(collNode.hoist?.label).toBe('Paid orders');
    expect(collNode.condition?.children).toEqual([]);
    expect(collNode.condition?.warnWhenEmpty).toBe(false);
  });
});

describe('empty groups — array, aggregate, if/then/else, value, categorization, and collection paths', () => {
  const withOrders = { orders: [{ total: 50, status: 'paid' }] };

  test('absent filter and missing array condition do not fabricate warnWhenEmpty: true', () => {
    const { result } = renderHook(() =>
      useRuleBuilder({
        source: memberSource,
        defaultValue: { all: [{ field: 'orders', arrayOperator: 'notEmpty' }] },
      }),
    );
    const arr = (result.current.root as GroupNode).children[0] as ArrayNode;
    expect(arr.filter?.warnWhenEmpty).toBe(false);

    // Switching notEmpty → any leaves no `condition` key yet; warnWhenEmpty stays false.
    act(() => arr.arrayOperator?.set('any'));
    const switched = (result.current.root as GroupNode).children[0] as ArrayNode;
    expect(switched.condition?.warnWhenEmpty).toBe(false);
    expect(switched.filter?.warnWhenEmpty).toBe(false);

    // Invalid `null` filter/condition does not fabricate warnWhenEmpty: true while failing validation.
    const hNullArray = renderHook(() =>
      useRuleBuilder({
        source: memberSource,
        defaultValue: {
          all: [{ field: 'orders', arrayOperator: 'any', filter: null, condition: null }],
        } as unknown as Condition,
      }),
    );
    const nullArr = (hNullArray.result.current.root as GroupNode).children[0] as ArrayNode;
    expect(nullArr.filter?.warnWhenEmpty).toBe(false);
    expect(nullArr.condition?.warnWhenEmpty).toBe(false);
    expect(hNullArray.result.current.validate('check').ok).toBe(false);

    const hNullAgg = renderHook(() =>
      useRuleBuilder({
        source: memberSource,
        defaultValue: {
          all: [
            {
              field: 'orders',
              aggregate: { mode: 'sum', field: 'total' },
              operator: 'greaterThan',
              value: 0,
              filter: null,
              condition: null,
            },
          ],
        } as unknown as Condition,
      }),
    );
    const nullAgg = (hNullAgg.result.current.root as GroupNode).children[0] as ArrayNode;
    expect(nullAgg.filter?.warnWhenEmpty).toBe(false);
    expect(nullAgg.condition?.warnWhenEmpty).toBe(false);
    expect(hNullAgg.result.current.validate('check').ok).toBe(false);

    // Absent/null `if`/`then`/`else` slots on rules, value expressions, and categorizations do not
    // fabricate warnWhenEmpty, preserve input until edited, and remain repairable via addRule/addGroup.
    for (const [slotKey, seed] of [
      ['if', { if: undefined, then: true }],
      ['if', { if: null, then: true }],
      ['then', { if: true, then: null }],
      ['else', { if: true, then: true, else: null }],
    ] as const) {
      const hRule = renderHook(() =>
        useRuleBuilder({ source: memberSource, defaultValue: seed as unknown as Condition }),
      );
      const slotBefore = (hRule.result.current.root as IfNode)[slotKey] as GroupNode;
      expect(slotBefore.warnWhenEmpty).toBe(false);
      expect(hRule.result.current.value).toEqual(seed as unknown as Condition);

      act(() => slotBefore.addRule());
      expect(((hRule.result.current.root as IfNode)[slotKey] as GroupNode).children.length).toBe(1);

      const hGroup = renderHook(() =>
        useRuleBuilder({ source: memberSource, defaultValue: seed as unknown as Condition }),
      );
      const groupSlot = (hGroup.result.current.root as IfNode)[slotKey] as GroupNode;
      act(() => groupSlot.addGroup());
      expect(((hGroup.result.current.root as IfNode)[slotKey] as GroupNode).children.length).toBe(
        1,
      );
    }

    const hNullValIf = renderHook(() =>
      useValueExpressionBuilder({
        source: memberSource,
        defaultValue: { if: null, then: 'x', else: 'y' } as unknown as ValueExpression,
      }),
    );
    expect(((hNullValIf.result.current.root as IfValueNode).if as GroupNode).warnWhenEmpty).toBe(
      false,
    );
    expect(
      describeValue(hNullValIf.result.current.value, memberView.lens).errors.some(
        (i) => i.code === 'invalid_condition',
      ),
    ).toBe(true);

    const hNullCatIf = renderHook(() =>
      useCategorizationBuilder({
        source: memberSource,
        defaultValue: { cases: [{ if: null, then: 'x' }] } as unknown as Categorization,
      }),
    );
    expect((hNullCatIf.result.current.root.cases[0].if as GroupNode).warnWhenEmpty).toBe(false);
  });

  test('emptying an optional filter or aggregate condition drops that key so the rule stays valid', () => {
    const hFilter = renderHook(() =>
      useRuleBuilder({
        source: memberSource,
        defaultValue: { all: [{ field: 'orders', arrayOperator: 'notEmpty' }] },
      }),
    );
    act(() =>
      ((hFilter.result.current.root as GroupNode).children[0] as ArrayNode).filter?.addRule(),
    );
    act(() =>
      (
        ((hFilter.result.current.root as GroupNode).children[0] as ArrayNode).filter
          ?.children[0] as LeafNode
      ).remove(),
    );
    expect(hFilter.result.current.value).toEqual({
      all: [{ field: 'orders', arrayOperator: 'notEmpty' }],
    });
    expect(hFilter.result.current.validate('toPrisma').ok).toBe(true);

    const hAgg = renderHook(() =>
      useRuleBuilder({
        source: memberSource,
        defaultValue: {
          all: [
            {
              field: 'orders',
              aggregate: { mode: 'sum', field: 'total' },
              operator: 'greaterThan',
              value: 0,
            },
          ],
        },
      }),
    );
    act(() =>
      ((hAgg.result.current.root as GroupNode).children[0] as ArrayNode).condition?.addRule(),
    );
    act(() =>
      (
        ((hAgg.result.current.root as GroupNode).children[0] as ArrayNode).condition
          ?.children[0] as LeafNode
      ).remove(),
    );
    expect(hAgg.result.current.value).toEqual({
      all: [
        {
          field: 'orders',
          aggregate: { mode: 'sum', field: 'total' },
          operator: 'greaterThan',
          value: 0,
        },
      ],
    });
    expect(hAgg.result.current.validate('check').ok).toBe(true);
  });

  test('array and aggregate rules preserve empty condition and filter across edits and stay valid', () => {
    const arrCond: Condition = {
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
    const hArr = renderHook(() => useRuleBuilder({ source: memberSource, defaultValue: arrCond }));
    const arr = (hArr.result.current.root as GroupNode).children[0] as ArrayNode;
    expect(arr.filter?.warnWhenEmpty).toBe(true);
    expect(arr.filter?.operator.value).toBe('any');
    act(() => (arr.condition?.children[0] as LeafNode).value?.set(20));
    expect(hArr.result.current.validate('check').ok).toBe(true);
    expect(check(hArr.result.current.value, withOrders) === true).toBe(false);

    const bareArr: Condition = {
      all: [{ field: 'orders', arrayOperator: 'any', condition: { all: [] } }],
    };
    const hBare = renderHook(() => useRuleBuilder({ source: memberSource, defaultValue: bareArr }));
    expect(hBare.result.current.validate('check').ok).toBe(true);
    expect(check(hBare.result.current.value, withOrders) === true).toBe(true);
    expect(
      ((hBare.result.current.root as GroupNode).children[0] as ArrayNode).condition?.warnWhenEmpty,
    ).toBe(true);

    const agg: Condition = {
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
    const hAgg = renderHook(() => useRuleBuilder({ source: memberSource, defaultValue: agg }));
    expect(check(hAgg.result.current.value, withOrders) === true).toBe(true);
    act(() =>
      ((hAgg.result.current.root as GroupNode).children[0] as ArrayNode).aggregate?.value?.set(50),
    );
    expect(check(hAgg.result.current.value, withOrders) === true).toBe(false);
  });

  test('if/then/else conditions preserve empty groups across sibling edits', () => {
    const saved: Condition = {
      if: { any: [] },
      then: { field: 'points', operator: 'greaterThan', value: 10 },
      else: { any: [] },
    };
    const { result } = renderHook(() =>
      useRuleBuilder({ source: memberSource, defaultValue: saved }),
    );
    expect(((result.current.root as IfNode).if as GroupNode).warnWhenEmpty).toBe(true);
    expect(((result.current.root as IfNode).else as GroupNode).warnWhenEmpty).toBe(true);

    act(() => ((result.current.root as IfNode).then as LeafNode).value?.set(12));
    expect(result.current.value).toEqual({
      if: { any: [] },
      then: { field: 'points', operator: 'greaterThan', value: 12, coerceType: 'Int' },
      else: { any: [] },
    });
    expect(check(result.current.value, { points: 15 }) === true).toBe(false);
  });

  test('cleanValue, cleanCategorization, value/categorization builders, and useFilteredCollection preserve empty groups', () => {
    const row = { points: 15, orders: [{ total: 50 }] };

    const standaloneIf: ValueExpression = { if: { any: [] }, then: 'A', else: 'B' };
    const cleanedIf = cleanValue(standaloneIf, memberView.lens);
    expect(cleanedIf).toEqual(standaloneIf);
    expect(evaluateValue(cleanedIf, row)).toBe('B');

    const aggAny: ValueExpression = {
      field: 'orders',
      aggregate: { mode: 'sum', field: 'total' },
      condition: { any: [] },
    };
    expect(evaluateValue(cleanValue(aggAny, memberView.lens), row)).toBe(0);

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
    const cleanedCat = cleanCategorization(cat, memberView.lens);
    expect(categorize(cleanedCat, row)).toBe('fallback');
    expect(cleanedCat.cases[1].if).toEqual({ any: [] });

    const hVal = renderHook(() =>
      useValueExpressionBuilder({
        source: memberSource,
        defaultValue: {
          if: {
            all: [
              { field: 'points', operator: Operator.greaterThanEquals, value: 10 },
              { any: [] },
            ],
          },
          then: 'yes',
          else: 'no',
        },
      }),
    );
    act(() =>
      (
        ((hVal.result.current.root as IfValueNode).if as GroupNode).children[0] as LeafNode
      ).value?.set(12),
    );
    expect(evaluateValue(hVal.result.current.value, row)).toBe('no');

    const hCat = renderHook(() =>
      useCategorizationBuilder({ source: memberSource, defaultValue: cat }),
    );
    act(() =>
      ((hCat.result.current.root.cases[0].if as GroupNode).children[0] as LeafNode).value?.set(12),
    );
    expect(categorize(hCat.result.current.value, row)).toBe('fallback');

    const hCol = renderHook(() =>
      useFilteredCollection({
        source: memberSource,
        rows: [{ points: 5 }, { points: 15 }],
        defaultValue: {
          all: [{ field: 'points', operator: 'greaterThanEquals', value: 10 }, { any: [] }],
        },
      }),
    );
    expect(hCol.result.current.data).toEqual([]);
    act(() => ((hCol.result.current.root as GroupNode).children[0] as LeafNode).value?.set(12));
    expect(hCol.result.current.data).toEqual([]);
  });
});

describe('trimEmptyGroups — drops redundant empty groups while preserving evaluator meaning', () => {
  test('drops only redundant empty groups across all/any, if/then/else, and aggregate scopes', () => {
    expect(
      trimEmptyGroups({
        any: [{ field: 'points', operator: 'equals', value: 1 }, { any: [] }],
      }),
    ).toEqual({ any: [{ field: 'points', operator: 'equals', value: 1 }] });

    expect(trimEmptyGroups({ any: [{ any: [] }] })).toEqual({ any: [] });

    expect(
      trimEmptyGroups({
        any: [{ field: 'points', operator: 'lessThan', value: 10 }, { all: [] }],
      }),
    ).toEqual({
      any: [{ field: 'points', operator: 'lessThan', value: 10 }, { all: [] }],
    });

    expect(
      trimEmptyGroups({
        if: { all: [] },
        then: { any: [] },
        else: { all: [] },
      }),
    ).toEqual({
      if: { all: [] },
      then: { any: [] },
    });

    expect(
      trimEmptyGroups({
        if: { any: [] },
        then: { all: [] },
        else: { any: [] },
      }),
    ).toEqual({
      if: { any: [] },
      then: { all: [] },
      else: { any: [] },
    });

    expect(
      trimEmptyGroups({
        field: 'orders',
        aggregate: { mode: 'sum', field: 'total' },
        condition: { all: [] },
        filter: { any: [] },
        operator: 'equals',
        value: 0,
      }),
    ).toEqual({
      field: 'orders',
      aggregate: { mode: 'sum', field: 'total' },
      filter: { any: [] },
      operator: 'equals',
      value: 0,
    });
  });
});
