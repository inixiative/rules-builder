import { afterEach, describe, expect, test } from 'bun:test';
import type { Condition, FieldMap } from '@inixiative/json-rules';
import { act, cleanup, renderHook } from '@testing-library/react';
import type { ArrayNode, GroupNode, LeafNode } from '../src/builder/buildNodes';
import { useRuleBuilder } from '../src/builder/useRuleBuilder';
import { type Decoration, validateDecoration } from '../src/schema/decoration';
import { resolve, withAllRelations } from '../src/schema/surface';

afterEach(cleanup);

// An EAV row stores one column per type (`value`, `valueNumber`, `valueDate`, `valueJson`).
// The custom field a row belongs to is picked through a selector, and its declared type
// decides which value field a comparison must read: "amount greater than 50" on `value`
// compares text, so 9 beats 50. `Facet.typedValue` maps the picked option's `keyBy` group
// key to the active element value field.

const map: FieldMap = {
  models: {
    User: {
      fields: {
        attributes: { kind: 'object', type: 'Attribute', isList: true },
        orders: { kind: 'object', type: 'Order', isList: true },
        profile: { kind: 'object', type: 'Profile' },
      },
    },
    Profile: {
      fields: {
        nickname: { kind: 'scalar', type: 'String' },
      },
    },
    Order: {
      fields: {
        items: { kind: 'object', type: 'Attribute', isList: true },
      },
    },
    Attribute: {
      fields: {
        // Deliberately placed before `value` to verify seeding does not rely on
        // `value` being the first field in the model's FieldMap.
        id: { kind: 'scalar', type: 'String' },
        value: { kind: 'scalar', type: 'String' },
        valueNumber: { kind: 'scalar', type: 'Decimal' },
        valueDate: { kind: 'scalar', type: 'DateTime' },
        valueJson: { kind: 'scalar', type: 'Json' },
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
            { value: 'tier', label: 'Tier', groups: ['text'] },
            { value: 'amount', label: 'Amount', groups: ['number'] },
            { value: 'score', label: 'Score', groups: ['number'] },
            { value: 'renewal', label: 'Renewal', groups: ['date'] },
            { value: 'meta', label: 'Metadata', groups: ['json'] },
            { value: 'extraMeta', label: 'Extra Metadata', groups: ['json'] },
            { value: 'protoKey', label: 'Prototype Key', groups: ['toString'] },
          ],
        },
        scopedUuid: {
          kind: 'scalar',
          type: 'String',
          groupBy: ['source', 'valueType'],
          options: [
            { value: 'shared', label: 'Shared (CRM)', groups: ['crm', 'number'] },
            { value: 'shared', label: 'Shared (Survey)', groups: ['survey', 'text'] },
          ],
        },
        source: { kind: 'scalar', type: 'String' },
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
      selectors: [{ field: 'definition.uuid', label: 'Field', anyLabel: 'Any field' }],
      typedValue: {
        keyBy: 'valueType',
        types: { number: 'valueNumber', date: 'valueDate', json: 'valueJson' },
      },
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
    const rec = c as {
      all?: Condition[];
      any?: Condition[];
      if?: Condition;
      then?: Condition;
      else?: Condition;
      field?: unknown;
    };
    const kids = rec.all ?? rec.any;
    if (kids) {
      kids.forEach(walk);
      return;
    }
    if (rec.if && rec.then) {
      walk(rec.if);
      walk(rec.then);
      if (rec.else) walk(rec.else);
      return;
    }
    out.push(rec.field);
  };
  walk(condition);
  return out;
};

describe('Facet.typedValue — the picked option chooses the active value field', () => {
  test('picking a number option moves the row onto valueNumber and clears the text comparison', () => {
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

  test('a date or json option picks its value field; going back to text returns the row to value', () => {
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
    act(() => facetNode(result.current).setSelectorClause?.('definition.uuid', 'meta'));
    expect(rowFields(savedCondition(result.current))).toEqual(['definition.uuid', 'valueJson']);
    act(() => facetNode(result.current).setSelectorClause?.('definition.uuid', 'tier'));
    expect(rowFields(savedCondition(result.current))).toEqual(['definition.uuid', 'value']);
  });

  test('switching between two options of the same type preserves the existing comparison', () => {
    const { result } = renderHook(() =>
      useRuleBuilder({
        source,
        decoration: view,
        defaultValue: saved({
          all: [
            pick('amount'),
            { all: [{ field: 'valueNumber', operator: 'greaterThan', value: 50 } as Condition] },
          ],
        } as Condition),
      }),
    );
    act(() => facetNode(result.current).setSelectorClause?.('definition.uuid', 'score'));
    expect(savedCondition(result.current)).toEqual({
      all: [
        expect.objectContaining(pick('score')),
        {
          all: [
            expect.objectContaining({
              field: 'valueNumber',
              operator: 'greaterThan',
              value: 50,
            }),
          ],
        },
      ],
    });
  });

  test('clearing the pick via setSelectorClause(null) returns rows to the path value field', () => {
    const { result } = renderHook(() =>
      useRuleBuilder({
        source,
        decoration: view,
        defaultValue: saved({
          all: [
            pick('amount'),
            { all: [{ field: 'valueNumber', operator: 'greaterThan', value: 50 } as Condition] },
          ],
        } as Condition),
      }),
    );
    act(() => facetNode(result.current).setSelectorClause?.('definition.uuid', null));
    expect(rowFields(savedCondition(result.current))).toEqual(['value']);
  });

  test('clearing the pick via selectorClauses[0].remove() also returns rows to the path value field', () => {
    const { result } = renderHook(() =>
      useRuleBuilder({
        source,
        decoration: view,
        defaultValue: saved({
          all: [
            pick('amount'),
            { all: [{ field: 'valueNumber', operator: 'greaterThan', value: 50 } as Condition] },
          ],
        } as Condition),
      }),
    );
    act(() => facetNode(result.current).selectorClauses?.[0]?.remove?.());
    expect(rowFields(savedCondition(result.current))).toEqual(['value']);
  });

  test('editing the pick through the hoisted selectorClauses leaf retargets rows too', () => {
    const { result } = renderHook(() =>
      useRuleBuilder({
        source,
        decoration: view,
        defaultValue: saved({
          all: [
            pick('tier'),
            { all: [{ field: 'value', operator: 'equals', value: 'gold' } as Condition] },
          ],
        } as Condition),
      }),
    );
    const selectorLeaf = facetNode(result.current).selectorClauses?.[0] as LeafNode | undefined;
    act(() => selectorLeaf?.value?.set('amount'));
    expect(rowFields(savedCondition(result.current))).toEqual(['definition.uuid', 'valueNumber']);
  });

  test('a multi-pick selector falls back to the path value field', () => {
    const { result } = renderHook(() =>
      useRuleBuilder({
        source,
        decoration: view,
        defaultValue: saved({
          all: [
            pick('amount'),
            { all: [{ field: 'valueNumber', operator: 'greaterThan', value: 50 } as Condition] },
          ],
        } as Condition),
      }),
    );
    act(() =>
      facetNode(result.current).setSelectorClause?.('definition.uuid', ['amount', 'score']),
    );
    expect(rowFields(savedCondition(result.current))).toEqual(['definition.uuid', 'value']);
  });

  test('clearing on an any-group or unpicked tree is a no-op and does not wipe rows', () => {
    const defaultValue = saved({
      any: [
        pick('amount'),
        { field: 'valueNumber', operator: 'greaterThan', value: 50 } as Condition,
      ],
    } as Condition);
    const { result } = renderHook(() => useRuleBuilder({ source, decoration: view, defaultValue }));
    act(() => facetNode(result.current).setSelectorClause?.('definition.uuid', null));
    expect(savedCondition(result.current)).toEqual({
      any: [
        expect.objectContaining(pick('amount')),
        expect.objectContaining({ field: 'valueNumber', operator: 'greaterThan', value: 50 }),
      ],
    });
  });

  test('new rows seed on the active value field regardless of model field order or nested model facets', () => {
    const withModelFacets: Decoration = {
      ...view,
      models: {
        Attribute: [{ path: 'definition.valueType', label: 'Type' }],
      },
    };
    const { result: numberHook } = renderHook(() =>
      useRuleBuilder({
        source,
        decoration: withModelFacets,
        defaultValue: saved({ all: [pick('amount'), { all: [] }] } as Condition),
      }),
    );
    act(() => facetNode(numberHook.current).condition?.addRule());
    expect(rowFields(savedCondition(numberHook.current))).toEqual([
      'definition.uuid',
      'valueNumber',
    ]);

    const { result: textHook } = renderHook(() =>
      useRuleBuilder({
        source,
        decoration: withModelFacets,
        defaultValue: saved({ all: [pick('tier'), { all: [] }] } as Condition),
      }),
    );
    act(() => facetNode(textHook.current).condition?.addRule());
    expect(rowFields(savedCondition(textHook.current))).toEqual(['definition.uuid', 'value']);
  });

  test('a saved typed rule reloads as the facet, its row on valueNumber, and is left as saved', () => {
    const defaultValue = saved({
      all: [
        pick('amount'),
        { all: [{ field: 'valueNumber', operator: 'greaterThan', value: 50 } as Condition] },
      ],
    } as Condition);
    const { result } = renderHook(() => useRuleBuilder({ source, decoration: view, defaultValue }));
    const node = facetNode(result.current);
    expect(node.hoist?.label).toBe('Custom field');
    expect((node.selectorClauses?.[0] as LeafNode | undefined)?.value?.current).toBe('amount');
    expect(rowFields(savedCondition(result.current))).toEqual(['definition.uuid', 'valueNumber']);
  });

  test('a saved whereless typed rule without a selector clause still reloads as the facet', () => {
    const defaultValue = saved({
      all: [{ field: 'valueNumber', operator: 'greaterThan', value: 50 } as Condition],
    } as Condition);
    const { result } = renderHook(() => useRuleBuilder({ source, decoration: view, defaultValue }));
    expect(facetNode(result.current).hoist?.label).toBe('Custom field');
    expect(rowFields(savedCondition(result.current))).toEqual(['valueNumber']);
  });

  test('dotted Json sub-path rows retarget away on type change, stay on json->json, and reload as the facet', () => {
    const subPathRule = { field: 'valueJson.plan', operator: 'equals', value: 'pro' } as Condition;
    const { result } = renderHook(() =>
      useRuleBuilder({
        source,
        decoration: view,
        defaultValue: saved({ all: [pick('meta'), { all: [subPathRule] }] } as Condition),
      }),
    );
    act(() => facetNode(result.current).setSelectorClause?.('definition.uuid', 'extraMeta'));
    expect(rowFields(savedCondition(result.current))).toEqual([
      'definition.uuid',
      'valueJson.plan',
    ]);
    act(() => facetNode(result.current).setSelectorClause?.('definition.uuid', 'amount'));
    expect(rowFields(savedCondition(result.current))).toEqual(['definition.uuid', 'valueNumber']);

    const { result: wherelessReload } = renderHook(() =>
      useRuleBuilder({
        source,
        decoration: view,
        defaultValue: saved({ all: [subPathRule] } as Condition),
      }),
    );
    expect(facetNode(wherelessReload.current).hoist?.label).toBe('Custom field');
  });

  test('fixed where clauses on a value field are never overwritten by retargeting', () => {
    const withWhere: Decoration = {
      facets: [
        {
          path: 'attributes.value',
          label: 'Non-empty custom field',
          where: { field: 'value', operator: 'isNotEmpty' } as Condition,
          selectors: [{ field: 'definition.uuid', label: 'Field' }],
          typedValue: { keyBy: 'valueType', types: { number: 'valueNumber' } },
        },
      ],
    };
    const { result } = renderHook(() =>
      useRuleBuilder({
        source,
        decoration: withWhere,
        defaultValue: saved({
          all: [
            { field: 'value', operator: 'isNotEmpty' } as Condition,
            { all: [{ field: 'value', operator: 'equals', value: 'gold' } as Condition] },
          ],
        } as Condition),
      }),
    );
    act(() => facetNode(result.current).setSelectorClause?.('definition.uuid', 'amount'));
    expect(facetNode(result.current).hoist?.label).toBe('Non-empty custom field');
    expect(savedCondition(result.current)).toEqual({
      all: [
        expect.objectContaining({ field: 'value', operator: 'isNotEmpty' }),
        expect.objectContaining(pick('amount')),
        { all: [expect.objectContaining({ field: 'valueNumber' })] },
      ],
    });
  });

  test('picking the custom field keeps a true or false row as it is', () => {
    const { result } = renderHook(() =>
      useRuleBuilder({
        source,
        decoration: view,
        defaultValue: saved({
          all: [true, { field: 'value', operator: 'equals', value: 'gold' } as Condition],
        } as Condition),
      }),
    );
    act(() => facetNode(result.current).setSelectorClause?.('definition.uuid', 'amount'));
    expect(savedCondition(result.current)).toMatchObject({
      all: [pick('amount'), { all: [true, { field: 'valueNumber' }] }],
    });
  });

  test('a prototype key on option.groups falls back safely to the path value field', () => {
    const { result } = renderHook(() =>
      useRuleBuilder({
        source,
        decoration: view,
        defaultValue: saved({
          all: [{ field: 'value', operator: 'equals', value: 'gold' } as Condition],
        } as Condition),
      }),
    );
    act(() => facetNode(result.current).setSelectorClause?.('definition.uuid', 'protoKey'));
    expect(rowFields(savedCondition(result.current))).toEqual(['definition.uuid', 'value']);
  });

  test('multi-axis groupBy resolves the option matching conjoined sibling partition clauses', () => {
    const partitioned: Decoration = {
      facets: [
        {
          path: 'attributes.value',
          label: 'Survey field',
          where: { field: 'definition.source', operator: 'equals', value: 'survey' } as Condition,
          selectors: [{ field: 'definition.scopedUuid', label: 'Field' }],
          typedValue: { keyBy: 'valueType', types: { number: 'valueNumber' } },
        },
      ],
    };
    const { result } = renderHook(() =>
      useRuleBuilder({
        source,
        decoration: partitioned,
        defaultValue: saved({
          all: [
            { field: 'definition.source', operator: 'equals', value: 'survey' } as Condition,
            { all: [{ field: 'valueNumber', operator: 'greaterThan', value: 50 } as Condition] },
          ],
        } as Condition),
      }),
    );
    act(() => facetNode(result.current).setSelectorClause?.('definition.scopedUuid', 'shared'));
    expect(rowFields(savedCondition(result.current))).toEqual([
      'definition.source',
      'definition.scopedUuid',
      'value',
    ]);
  });

  test('value rows inside if/then/else branches are retargeted too', () => {
    const { result } = renderHook(() =>
      useRuleBuilder({
        source,
        decoration: view,
        defaultValue: saved({
          all: [
            pick('tier'),
            {
              all: [
                {
                  if: { field: 'updatedAt', operator: 'after', value: '2026-01-01' },
                  then: { field: 'value', operator: 'equals', value: 'gold' },
                  else: { field: 'value', operator: 'equals', value: 'silver' },
                } as Condition,
              ],
            },
          ],
        } as Condition),
      }),
    );
    act(() => facetNode(result.current).setSelectorClause?.('definition.uuid', 'amount'));
    expect(rowFields(savedCondition(result.current))).toEqual([
      'definition.uuid',
      'updatedAt',
      'valueNumber',
      'valueNumber',
    ]);
  });

  test('a row on an unrelated element field is never retargeted', () => {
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

  test('without typedValue a pick leaves the rows where they are', () => {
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

describe('validateDecoration — typedValue', () => {
  test('a mapped value field the elements do not have (or a relation) is a violation', () => {
    const bad: Decoration = {
      facets: [
        {
          path: 'attributes.value',
          selectors: [{ field: 'definition.uuid' }],
          typedValue: { keyBy: 'valueType', types: { number: 'valueNum', rel: 'definition' } },
        },
      ],
    };
    expect(validateDecoration(resolve(source), bad)).toEqual([
      "facet 'attributes.value' 'typedValue' maps 'number' to 'valueNum', which is not a value field of its elements",
      "facet 'attributes.value' 'typedValue' maps 'rel' to 'definition', which is not a value field of its elements",
    ]);
    expect(validateDecoration(resolve(source), view)).toEqual([]);
  });

  test('explicitly listing the default text value field in types is valid', () => {
    const explicit: Decoration = {
      facets: [
        {
          path: 'attributes.value',
          selectors: [{ field: 'definition.uuid' }],
          typedValue: {
            keyBy: 'valueType',
            types: { text: 'value', number: 'valueNumber', date: 'valueDate', json: 'valueJson' },
          },
        },
      ],
    };
    expect(validateDecoration(resolve(source), explicit)).toEqual([]);
  });

  test('typedValue on non-collection, multi-hop, dotted-leaf, selector-less, or preset facets is rejected', () => {
    const bad: Decoration = {
      facets: [
        {
          path: 'profile.nickname',
          selectors: [{ field: 'nickname' }],
          typedValue: { keyBy: 'valueType', types: { number: 'valueNumber' } },
        },
        {
          path: 'orders.items.value',
          selectors: [{ field: 'definition.uuid' }],
          typedValue: { keyBy: 'valueType', types: { number: 'valueNumber' } },
        },
        {
          path: 'attributes.definition.valueType',
          selectors: [{ field: 'definition.uuid' }],
          typedValue: { keyBy: 'valueType', types: { number: 'valueNumber' } },
        },
        {
          path: 'attributes.value',
          typedValue: { keyBy: 'valueType', types: { number: 'valueNumber' } },
        },
        {
          label: 'Some preset',
          condition: { field: 'profile.nickname', operator: 'equals', value: 'a' },
          typedValue: { keyBy: 'valueType', types: { number: 'valueNumber' } },
        },
      ],
    };
    expect(validateDecoration(resolve(source), bad)).toEqual([
      "facet 'profile.nickname' 'typedValue' applies only to a path over one list that ends on it or on a column of its own elements",
      "facet 'orders.items.value' 'typedValue' applies only to a path over one list that ends on it or on a column of its own elements",
      "facet 'attributes.definition.valueType' 'typedValue' applies only to a path over one list that ends on it or on a column of its own elements",
      "facet 'attributes.value' 'typedValue' requires at least one selector",
      "preset 'Some preset' cannot carry 'typedValue' — its editable slots are variables",
    ]);
  });
});
