import { afterEach, describe, expect, test } from 'bun:test';
import type { Condition, FieldMap } from '@inixiative/json-rules';
import { act, cleanup, renderHook } from '@testing-library/react';
import type { ArrayNode, GroupNode, LeafNode } from '../src/builder/buildNodes';
import { useRuleBuilder } from '../src/builder/useRuleBuilder';
import { type Decoration, validateDecoration } from '../src/schema/decoration';
import { resolve, withAllRelations } from '../src/schema/surface';

afterEach(cleanup);

// An EAV row keeps one column per type: `value` (text), `valueNumber`, `valueDate`.
// The field a row belongs to is picked through a selector, and that field's declared
// type decides which column a comparison must read: "amount greater than 50" on
// `value` compares text, so 9 beats 50. The type rides on the selector's option as a
// partition key, and `leafBy` maps it to the column.

const map: FieldMap = {
  models: {
    User: {
      fields: {
        attributes: { kind: 'object', type: 'Attribute', isList: true },
      },
    },
    Attribute: {
      fields: {
        value: { kind: 'scalar', type: 'String' },
        valueNumber: { kind: 'scalar', type: 'Decimal' },
        valueDate: { kind: 'scalar', type: 'DateTime' },
        updatedAt: { kind: 'scalar', type: 'DateTime' },
        definition: { kind: 'object', type: 'Definition' },
      },
    },
    Definition: {
      fields: {
        uuid: {
          kind: 'scalar',
          type: 'String',
          groupBy: ['valueType'],
          options: [
            { value: 'tier', label: 'Tier', groups: ['string'] },
            { value: 'amount', label: 'Amount', groups: ['number'] },
            { value: 'renewal', label: 'Renewal', groups: ['date'] },
          ],
        },
        valueType: { kind: 'scalar', type: 'String' },
      },
    },
  },
};
const source = withAllRelations({ maps: { app: map }, mapName: 'app', model: 'User' });

const view: Decoration = {
  facets: [
    {
      path: 'attributes.value',
      label: 'Custom field',
      selectors: [
        {
          field: 'definition.uuid',
          label: 'Field',
          anyLabel: 'Any field',
          leafBy: { axis: 'valueType', leaves: { number: 'valueNumber', date: 'valueDate' } },
        },
      ],
    },
  ],
};

const pick = (value: string): Condition =>
  ({ field: 'definition.uuid', operator: 'equals', value }) as Condition;
const saved = (condition: Condition): Condition =>
  ({ all: [{ field: 'attributes', arrayOperator: 'any', condition } as Condition] }) as Condition;

const facetNode = (r: { root: unknown }) => (r.root as GroupNode).children[0] as ArrayNode;
const savedCondition = (r: { value: unknown }) =>
  ((r.value as { all: Condition[] }).all[0] as { condition: Condition }).condition;
const rowFields = (condition: Condition): unknown[] => {
  const out: unknown[] = [];
  const walk = (c: Condition) => {
    const rec = c as { all?: Condition[]; any?: Condition[]; field?: unknown };
    const kids = rec.all ?? rec.any;
    if (kids) kids.forEach(walk);
    else out.push(rec.field);
  };
  walk(condition);
  return out;
};

describe('selector leafBy — the picked field chooses the column its rows compare', () => {
  test('picking a number field moves the row onto valueNumber and clears the text comparison', () => {
    const { result } = renderHook(() =>
      useRuleBuilder({
        source,
        decoration: view,
        defaultValue: saved({
          all: [{ field: 'value', operator: 'equals', value: 'gold' } as Condition],
        } as Condition),
      }),
    );
    act(() => facetNode(result.current).setSelectorClause?.('definition.uuid', 'amount'));
    const condition = savedCondition(result.current);
    expect(rowFields(condition)).toEqual(['definition.uuid', 'valueNumber']);
    const row =
      (facetNode(result.current).condition?.children[0] as LeafNode | undefined) ?? undefined;
    expect(row?.field?.value).toBe('valueNumber');
    expect(row?.value?.current).not.toBe('gold');
  });

  test('a date field picks valueDate; going back to a text field returns the row to value', () => {
    const { result } = renderHook(() =>
      useRuleBuilder({
        source,
        decoration: view,
        defaultValue: saved({
          all: [{ field: 'value', operator: 'equals', value: 'gold' } as Condition],
        } as Condition),
      }),
    );
    act(() => facetNode(result.current).setSelectorClause?.('definition.uuid', 'renewal'));
    expect(rowFields(savedCondition(result.current))).toEqual(['definition.uuid', 'valueDate']);
    act(() => facetNode(result.current).setSelectorClause?.('definition.uuid', 'tier'));
    expect(rowFields(savedCondition(result.current))).toEqual(['definition.uuid', 'value']);
  });

  test('clearing the pick (Any field) returns the rows to the path leaf', () => {
    const { result } = renderHook(() =>
      useRuleBuilder({
        source,
        decoration: view,
        defaultValue: saved({
          all: [
            pick('amount'),
            { all: [{ field: 'valueNumber', operator: 'gt', value: 50 } as Condition] },
          ],
        } as Condition),
      }),
    );
    act(() => facetNode(result.current).setSelectorClause?.('definition.uuid', null));
    expect(rowFields(savedCondition(result.current))).toEqual(['value']);
  });

  test('a row added under a number field is seeded on valueNumber', () => {
    const { result } = renderHook(() =>
      useRuleBuilder({
        source,
        decoration: view,
        defaultValue: saved({ all: [pick('amount'), { all: [] }] } as Condition),
      }),
    );
    // The rows group is the facet's editable surface: its `condition` node.
    act(() => facetNode(result.current).condition?.addRule());
    expect(rowFields(savedCondition(result.current))).toEqual(['definition.uuid', 'valueNumber']);
  });

  test('a saved typed rule reloads as the facet, its row on valueNumber, and is left as saved', () => {
    const defaultValue = saved({
      all: [
        pick('amount'),
        { all: [{ field: 'valueNumber', operator: 'gt', value: 50 } as Condition] },
      ],
    } as Condition);
    const { result } = renderHook(() => useRuleBuilder({ source, decoration: view, defaultValue }));
    const node = facetNode(result.current);
    expect(node.hoist?.label).toBe('Custom field');
    expect(node.selectorClauses?.[0]?.value?.current).toBe('amount');
    expect(rowFields(savedCondition(result.current))).toEqual(['definition.uuid', 'valueNumber']);
  });

  test('a row on another column of the element is never retargeted', () => {
    const { result } = renderHook(() =>
      useRuleBuilder({
        source,
        decoration: view,
        defaultValue: saved({
          all: [
            { field: 'value', operator: 'equals', value: 'gold' } as Condition,
            { field: 'updatedAt', operator: 'after', value: '2026-01-01' } as Condition,
          ],
        } as Condition),
      }),
    );
    act(() => facetNode(result.current).setSelectorClause?.('definition.uuid', 'amount'));
    expect(rowFields(savedCondition(result.current))).toEqual([
      'definition.uuid',
      'valueNumber',
      'updatedAt',
    ]);
  });

  test('without leafBy a pick leaves the rows where they are', () => {
    const plain: Decoration = {
      facets: [
        {
          path: 'attributes.value',
          label: 'Custom field',
          selectors: [{ field: 'definition.uuid', label: 'Field' }],
        },
      ],
    };
    const { result } = renderHook(() =>
      useRuleBuilder({
        source,
        decoration: plain,
        defaultValue: saved({
          all: [{ field: 'value', operator: 'equals', value: 'gold' } as Condition],
        } as Condition),
      }),
    );
    act(() => facetNode(result.current).setSelectorClause?.('definition.uuid', 'amount'));
    expect(savedCondition(result.current)).toEqual({
      all: [
        expect.objectContaining(pick('amount')),
        { all: [expect.objectContaining({ field: 'value', operator: 'equals', value: 'gold' })] },
      ],
    });
  });
});

describe('validateDecoration — leafBy', () => {
  test('a leaf the elements do not have is a violation', () => {
    const bad: Decoration = {
      facets: [
        {
          path: 'attributes.value',
          selectors: [
            {
              field: 'definition.uuid',
              leafBy: { axis: 'valueType', leaves: { number: 'valueNum' } },
            },
          ],
        },
      ],
    };
    expect(validateDecoration(resolve(source), bad)).toEqual([
      "facet 'attributes.value' selector 'definition.uuid' leafBy names 'valueNum', which is not a field of its elements",
    ]);
    expect(validateDecoration(resolve(source), view)).toEqual([]);
  });
});
