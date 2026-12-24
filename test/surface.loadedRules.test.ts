import { describe, expect, test } from 'bun:test';
import type { Condition, LensFieldMap } from '@inixiative/json-rules';
import { type ArrayNode, buildRoot, type LeafNode } from '../src/builder';
import { type Decoration, describeFacets, validateDecoration } from '../src/schema';
import {
  type BuilderField,
  composeNarrowed,
  describeScopeFields,
  type LensView,
  rawView,
  resolve,
  type SurfaceOptions,
  viewRoot,
  withAllRelations,
} from '../src/schema/surface';

const scalar = (type: string, isList = false) => ({ kind: 'scalar', type, isList }) as const;
const relationTo = (type: string, isList = false) => ({ kind: 'object', type, isList }) as const;

const app: LensFieldMap = {
  models: {
    User: {
      fields: {
        id: scalar('String'),
        kind: scalar('String'),
        tier: scalar('String'),
        tags: scalar('String', true),
        meta: scalar('Json'),
        account: relationTo('Account'),
        orders: relationTo('Order', true),
      },
    },
    Account: {
      fields: {
        id: scalar('String'),
        age: scalar('Int'),
        joinedAt: scalar('DateTime'),
        meta: scalar('Json'),
        orders: relationTo('Order', true),
      },
    },
    Order: { fields: { id: scalar('String'), total: scalar('Int') } },
  },
};

const source = { maps: { app }, mapName: 'app', model: 'User' };
const view = rawView(source);

const build = (
  rule: Condition,
  at: LensView = view,
  surfaceOpts: SurfaceOptions = {},
  onCommit: (next: Condition) => void = () => {},
) => {
  const fields: BuilderField[] = describeScopeFields(viewRoot(at), surfaceOpts);
  return buildRoot(rule, at, fields, 4, onCommit, { surfaceOpts });
};
const values = (options: readonly { value: string }[] | undefined) => options?.map((o) => o.value);

describe('a saved rule on a column of a related row, where no facet offers it', () => {
  test('shows the operators and the input its column takes', () => {
    const node = build({ field: 'account.age', operator: 'equals', value: 3 }) as LeafNode;
    expect(node.field).toMatchObject({ value: 'account.age', valid: true });
    expect(values(node.operator?.options)).toContain('greaterThan');
    expect(node.value?.input).toBe('number');
  });

  test('keeps a date column a date', () => {
    const node = build({
      field: 'account.joinedAt',
      dateOperator: 'before',
      value: '2020-01-01',
    }) as LeafNode;
    expect(values(node.operator?.options)).toContain('within');
  });

  test('reads a key below its Json column as one below its own', () => {
    for (const field of ['meta', 'account.meta']) {
      const rule = { field: `${field}.color`, operator: 'equals', value: 'red' } as Condition;
      let next: Condition | undefined;
      const node = build(rule, view, {}, (committed) => {
        next = committed;
      }) as LeafNode;
      expect(node.field).toMatchObject({ value: field, subPath: 'color', valid: true });
      expect(values(node.operator?.options)).toContain('contains');
      node.field?.setSubPath?.('size');
      expect(next).toMatchObject({ field: `${field}.size` });
    }
  });

  test('is still invalid where the lens does not show the column', () => {
    const node = build({ field: 'account.nope', operator: 'equals', value: 3 }) as LeafNode;
    expect(node.field?.valid).toBe(false);
  });
});

describe('a saved rule that names its path in brackets', () => {
  test('shows its column', () => {
    const node = build({ field: 'account["age"]', operator: 'equals', value: 3 }) as LeafNode;
    expect(node.field).toMatchObject({ value: 'account["age"]', valid: true });
    expect(node.value?.input).toBe('number');
  });

  test('shows its key below a Json column, and keeps the brackets when it is edited', () => {
    let next: Condition | undefined;
    const rule = { field: 'meta["a.b"]', operator: 'equals', value: 'red' } as Condition;
    const node = build(rule, view, {}, (committed) => {
      next = committed;
    }) as LeafNode;
    expect(node.field).toMatchObject({ value: 'meta', subPath: '["a.b"]', valid: true });
    node.field?.setSubPath?.('["c.d"]');
    expect(next).toMatchObject({ field: 'meta["c.d"]' });
  });

  test('shows its list, with the condition on its elements', () => {
    const condition = { all: [{ field: 'total', operator: 'equals', value: 1 }] } as Condition;
    const node = build({
      field: 'account["orders"]',
      arrayOperator: 'any',
      condition,
    } as Condition) as ArrayNode;
    expect(node.relation).toEqual({ mapName: 'app', modelName: 'Order' });
    expect(node.condition).toBeDefined();
  });
});

describe('a list of plain values', () => {
  test('offers the two operators that read no element', () => {
    const node = build({ field: 'tags', arrayOperator: 'notEmpty' }) as ArrayNode;
    expect(values(node.arrayOperator?.options)).toEqual(['empty', 'notEmpty']);
  });
});

describe('lists under `positive`', () => {
  test('are not offered: every rule a pick of one starts is refused', () => {
    const rule = { field: 'id', operator: 'equals', value: 'x' } as Condition;
    const offered = (opts: SurfaceOptions) =>
      values((build(rule, view, opts) as LeafNode).field?.options);
    expect(offered({})).toEqual(expect.arrayContaining(['tags', 'orders']));
    expect(offered({ positive: true })).toEqual(['id', 'kind', 'tier', 'meta']);
  });
});

describe('one value under two partitions', () => {
  const grouped = resolve(
    {
      ...source,
      narrowing: { root: { sources: { tier: { groupBy: 'kind' } } } },
    },
    {
      sourceValues: [
        {
          path: 'User',
          mapName: 'app',
          model: 'User',
          field: 'tier',
          options: [
            { value: '1', label: 'Gold', groups: ['shop'] },
            { value: '1', label: 'Late', groups: ['post'] },
          ],
        },
      ],
    },
  );
  const labelsIn = (kind: string, opts: SurfaceOptions = {}) => {
    const rule = {
      all: [
        { field: 'kind', operator: 'equals', value: kind },
        { field: 'tier', operator: 'equals', value: '1' },
      ],
    } as Condition;
    const node = build(rule, grouped, opts) as { children?: LeafNode[] };
    return node.children?.[1].value?.options?.map((o) => o.label);
  };

  test('is labelled as its own partition labels it', () => {
    expect(labelsIn('shop')).toEqual(['Gold']);
    expect(labelsIn('post')).toEqual(['Late']);
  });

  test('takes the label the decoration gives it in each', () => {
    const labels = { models: { 'User.tier': { values: { '1': { label: 'First' } } } } };
    expect(labelsIn('shop', { labels })).toEqual(['First']);
  });
});

describe('a facet path that ends on a dot', () => {
  const decoration: Decoration = { facets: [{ path: 'account.orders.' }] };

  test('is reported and not offered', () => {
    expect(validateDecoration(view, decoration)).not.toEqual([]);
    expect(describeFacets(viewRoot(view), decoration)).toEqual([]);
  });
});

describe('withAllRelations', () => {
  test('turns on a relation named as an Object method that a later layer spells', () => {
    const maps = {
      app: {
        models: {
          User: { fields: { id: scalar('String'), account: relationTo('Account') } },
          Account: { fields: { id: scalar('String'), constructor: relationTo('Builder') } },
          Builder: { fields: { id: scalar('String') } },
        },
      } as unknown as LensFieldMap,
    };
    const later = { root: { relations: { account: { relations: { constructor: {} } } } } };
    const opened = withAllRelations({ ...source, maps, narrowing: [{}, later] });
    const saved = JSON.parse(JSON.stringify(opened));
    expect(saved).toEqual(opened);
    expect(composeNarrowed(saved)).toBeDefined();
    expect(saved.narrowing[0].root.relations.account.relations).toHaveProperty('constructor', {});
  });
});
