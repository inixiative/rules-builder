import { describe, expect, test } from 'bun:test';
import type { ScalarType } from '@inixiative/field-map';
import type { Condition, LensFieldMap, ValueExpression } from '@inixiative/json-rules';
import { type ArrayNode, buildRoot, type GroupNode, type LeafNode } from '../src/builder';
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
import { type AggregateValueNode, buildValueExpressionRoot } from '../src/values';

const scalar = (type: ScalarType, isList = false) => ({ kind: 'scalar', type, isList }) as const;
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

  test('is an option of its field, as is one no picker offers under `positive`', () => {
    const optionsOf = (field: string, opts: SurfaceOptions = {}) =>
      values((build({ field, operator: 'exists' }, view, opts) as LeafNode).field?.options);
    expect(optionsOf('id')).toEqual(['id', 'kind', 'tier', 'tags', 'meta', 'orders']);
    expect(optionsOf('account.age')).toEqual([...(optionsOf('id') ?? []), 'account.age']);
    expect(optionsOf('tags', { positive: 'strict' })).toEqual([
      'id',
      'kind',
      'tier',
      'tags',
      'meta',
    ]);
  });

  test('is an option once where an enclosing scope offers it', () => {
    const inOrders = (field: string) =>
      build({
        field: 'orders',
        arrayOperator: 'any',
        condition: { all: [{ field, operator: 'exists' }] },
      } as Condition) as ArrayNode;
    const leafOf = (node: ArrayNode) => (node.condition?.children as LeafNode[])[0];
    const offered = leafOf(inOrders('$$.tier'));
    expect(values(offered.field?.options)).toEqual(['id', 'total']);
    expect(values(offered.scopes?.[0].options)).toContain('$$.tier');
    expect(values(leafOf(inOrders('$$.account.age')).field?.options)).toContain('$$.account.age');
  });

  test('is an option of the column an aggregate reads', () => {
    const node = build({
      field: 'account.orders',
      aggregate: { mode: 'sum', field: 'account.balance' },
      operator: 'greaterThan',
      value: 1,
    } as Condition) as ArrayNode;
    expect(values(node.aggregate?.field.options)).toEqual(['total', 'account.balance']);
  });

  test('is invalid where the lens does not show the column, or a list is on the way', () => {
    for (const field of ['account.nope', 'orders.total', 'account.orders.total']) {
      const node = build({ field, operator: 'equals', value: 3 }) as LeafNode;
      expect(node.field?.valid).toBe(false);
      expect(node.operator?.options).toEqual([]);
    }
  });

  test('has no elements where it is an array rule on a single row', () => {
    const condition = { all: [{ field: 'id', operator: 'exists' }] } as Condition;
    const rule = { field: 'account', arrayOperator: 'any', condition } as Condition;
    expect((build(rule) as ArrayNode).condition).toBeUndefined();
  });
});

describe('a saved rule that names its path in brackets', () => {
  test('shows its column', () => {
    const node = build({ field: 'account["age"]', operator: 'equals', value: 3 }) as LeafNode;
    expect(node.field).toMatchObject({ value: 'account["age"]', valid: true });
    expect(node.value?.input).toBe('number');
  });

  test('shows its column where the first name is in brackets', () => {
    for (const field of ['["account"].age', '["account"]["age"]']) {
      const node = build({ field, operator: 'equals', value: 3 }) as LeafNode;
      expect(node.field).toMatchObject({ value: field, valid: true });
      expect(node.value?.input).toBe('number');
    }
    const below = build({ field: '["meta"].color', operator: 'equals', value: 'x' }) as LeafNode;
    expect(below.field).toMatchObject({ value: '["meta"]', subPath: 'color', valid: true });
    expect((build({ field: '["orders"]', arrayOperator: 'any' }) as ArrayNode).relation).toEqual({
      mapName: 'app',
      modelName: 'Order',
    });
  });

  test('keeps the input of a key while its bracket is typed', () => {
    for (const subPath of ['[', '["a', '["a.b"', 'a.'])
      expect(
        (
          build({
            field: `meta${subPath.startsWith('[') ? '' : '.'}${subPath}`,
            operator: 'exists',
          }) as LeafNode
        ).field,
      ).toMatchObject({ value: 'meta', subPath });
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

describe('a list named in brackets', () => {
  test('has the columns of its elements in a value', () => {
    const value = { field: 'account["orders"]', aggregate: { mode: 'sum', field: 'total' } };
    const node = buildValueExpressionRoot(value as ValueExpression, {
      view,
      fields: describeScopeFields(viewRoot(view)),
      commit: () => {},
    });
    expect(values((node as AggregateValueNode).field?.options)).toEqual(['id', 'total']);
  });

  test("holds a preset's default to the fetched values of its elements", () => {
    const fetched = resolve(withAllRelations(source), {
      sourceValues: [
        {
          path: 'User.account.orders',
          mapName: 'app',
          model: 'Order',
          field: 'id',
          options: [{ value: 'first' }],
        },
      ],
    });
    const presetOver = (field: string): Decoration => ({
      facets: [
        {
          label: 'By order',
          condition: {
            field,
            arrayOperator: 'any',
            condition: {
              all: [{ field: 'id', operator: 'equals', variable: { default: 'nobody' } }],
            },
          },
        },
      ],
    });
    const dotted = validateDecoration(fetched, presetOver('account.orders'));
    expect(dotted).toHaveLength(1);
    expect(validateDecoration(fetched, presetOver('account["orders"]'))).toEqual(dotted);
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
    expect(offered({ positive: 'strict' })).toEqual(['id', 'kind', 'tier', 'meta']);
  });

  test('start no rule, though one is the first column', () => {
    const maps = {
      app: { models: { User: { fields: { tags: scalar('String', true), id: scalar('String') } } } },
    };
    let next: Condition | undefined;
    const added = (opts: SurfaceOptions) => {
      const root = build({ all: [] }, rawView({ ...source, maps }), opts, (committed) => {
        next = committed;
      }) as GroupNode;
      root.addRule();
      return (next as { all: Condition[] }).all[0];
    };
    expect(added({})).toMatchObject({ field: 'tags' });
    expect(added({ positive: 'strict' })).toMatchObject({ field: 'id' });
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

describe('a grouped field of a related row', () => {
  const tierOf = (path: string, options: { value: string; label: string; groups: string[] }[]) => ({
    path,
    mapName: 'app',
    model: path === 'User' ? 'User' : 'Account',
    field: 'tier',
    options,
  });
  const maps = structuredClone({ app });
  Object.assign(maps.app.models.Account.fields, {
    kind: scalar('String'),
    tier: scalar('String'),
  });
  const grouped = resolve(
    {
      ...source,
      maps,
      narrowing: {
        root: { relations: { account: { sources: { tier: { groupBy: 'kind' } } } } },
      },
    },
    {
      sourceValues: [
        tierOf('User.account', [
          { value: '1', label: 'Gold', groups: ['shop'] },
          { value: '2', label: 'Late', groups: ['post'] },
        ]),
      ],
    },
  );
  const tierBeside = (clause: Condition, field: string) => {
    const rule = { all: [clause, { field, operator: 'equals', value: '1' }] } as Condition;
    return (build(rule, grouped) as { children: LeafNode[] }).children[1].value;
  };

  test('is cut by its own row, however either is spelled', () => {
    const own = { operator: 'equals', value: 'shop' };
    for (const field of ['account.tier', 'account["tier"]', '["account"].tier'])
      for (const axis of ['account.kind', 'account["kind"]']) {
        const value = tierBeside({ field: axis, ...own } as Condition, field);
        expect(value?.options?.map((o) => o.label)).toEqual(['Gold']);
      }
  });

  test('is not cut by a column of the same name on the row above', () => {
    const above = { field: 'kind', operator: 'equals', value: 'post' } as Condition;
    expect(tierBeside(above, 'account["tier"]')).toMatchObject({ valid: true });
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
