import { afterEach, expect, test } from 'bun:test';
import type { FieldMap } from '@inixiative/field-map';
import { type Condition, Operator, validateRule } from '@inixiative/json-rules';
import { act, cleanup, renderHook } from '@testing-library/react';
import type { BuilderNode, LeafNode } from '../src/builder/buildNodes';
import { useRuleBuilder } from '../src/builder/useRuleBuilder';
import { withAllRelations } from '../src/schema/surface';

afterEach(cleanup);

const map: FieldMap = {
  models: {
    Account: {
      fields: {
        tier: { kind: 'scalar', type: 'String' },
        meta: { kind: 'scalar', type: 'Json' },
        org: { kind: 'object', type: 'Org' },
      },
    },
    Org: { fields: { name: { kind: 'scalar', type: 'String' } } },
  },
};
const source = withAllRelations({ maps: { app: map }, mapName: 'app', model: 'Account' });
const positive = 'guardedExclusions';
const decoration = { facets: [{ path: 'org.name', label: 'Organization name' }] };
const excluding = (field: string): Condition => ({
  all: [
    { field, operator: Operator.exists },
    { field, operator: Operator.notEquals, value: 'gold' },
  ],
});

const leavesOf = (node: BuilderNode): LeafNode[] =>
  node.kind === 'group' ? node.children.flatMap(leavesOf) : [node as LeafNode];

test('json-rules accepts the exclusion the builder saves, and it reloads as valid', () => {
  let saved: Condition | undefined;
  const { result } = renderHook(() =>
    useRuleBuilder({
      source,
      positive,
      defaultValue: excluding('tier'),
      onChange: (next) => {
        saved = next;
      },
    }),
  );
  act(() => leavesOf(result.current.root)[1]?.value.set?.('silver'));
  expect(saved).toEqual({
    all: [
      { field: 'tier', operator: Operator.exists, coerceType: 'String' },
      { field: 'tier', operator: Operator.notEquals, value: 'silver', coerceType: 'String' },
    ],
  });
  expect(validateRule(saved, { positive }).errors).toEqual([]);
  const reloaded = renderHook(() => useRuleBuilder({ source, positive, defaultValue: saved }));
  expect(leavesOf(reloaded.result.current.root).map((leaf) => leaf.valid)).toEqual([true, true]);
});

test("offers an exclusion on the row's own columns only", () => {
  const offered = (field: string) => {
    const { result } = renderHook(() =>
      useRuleBuilder({ source, positive, decoration, defaultValue: excluding(field) }),
    );
    const leaf = leavesOf(result.current.root)[1];
    return leaf?.operator?.options.map((option) => option.value) ?? [];
  };
  expect(offered('tier')).toContain(Operator.notEquals);
  for (const field of ['org.name', 'meta.color']) {
    expect(offered(field)).toContain(Operator.equals);
    expect(offered(field)).not.toContain(Operator.notEquals);
    expect(offered(field)).not.toContain(Operator.notIn);
  }
});

test('validate refuses what the builder shows as invalid', () => {
  const unguarded: Condition = { field: 'tier', operator: Operator.notEquals, value: 'gold' };
  const { result } = renderHook(() =>
    useRuleBuilder({ source, positive, defaultValue: { all: [unguarded] } }),
  );
  expect(leavesOf(result.current.root)[0]?.valid).toBe(false);
  expect(result.current.validate('check').ok).toBe(false);
  act(() => result.current.setCondition(excluding('tier')));
  expect(result.current.validate('check').ok).toBe(true);
});
