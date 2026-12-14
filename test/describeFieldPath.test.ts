import { describe, expect, test } from 'bun:test';
import type { Bridge, FieldMap } from '@inixiative/json-rules';
import {
  type ArrayNode,
  buildRoot,
  type GroupNode,
  type LeafNode,
} from '../src/builder/buildNodes';
import type { DecorationLabels } from '../src/schema/decor';
import { type Decoration, describeFacets, validateDecoration } from '../src/schema/decoration';
import { lensScopeSurface } from '../src/schema/lensScopeSurface';
import {
  composeNarrowed,
  createView,
  describeFieldPath,
  describeScopeFields,
  viewAt,
  viewRoot,
} from '../src/schema/surface';
import {
  buildValueExpressionRoot,
  type SourceValueNode,
} from '../src/values/buildValueExpressionRoot';

const appMap: FieldMap = {
  models: {
    User: {
      fields: {
        name: { kind: 'scalar', type: 'String' },
        crmId: { kind: 'scalar', type: 'String' },
        meta: { kind: 'scalar', type: 'Json' },
        manager: { kind: 'object', type: 'User' },
        account: { kind: 'object', type: 'Account' },
        orders: { kind: 'object', type: 'Order', isList: true },
        notes: { kind: 'object', type: 'Note', isList: true },
      },
    },
    Account: {
      fields: {
        name: { kind: 'scalar', type: 'String' },
        crmId: { kind: 'scalar', type: 'String' },
        industry: { kind: 'scalar', type: 'String', values: ['tech', 'finance'] },
      },
    },
    Order: {
      fields: {
        total: { kind: 'scalar', type: 'Int' },
        status: { kind: 'scalar', type: 'String', values: ['paid', 'pending'] },
        meta: { kind: 'scalar', type: 'Json' },
        account: { kind: 'object', type: 'Account' },
      },
    },
    Note: { fields: { body: { kind: 'scalar', type: 'String' } } },
  },
};

const salesforceMap: FieldMap = {
  models: {
    Contact: {
      fields: {
        id: { kind: 'scalar', type: 'String' },
        arr: { kind: 'scalar', type: 'Int' },
      },
    },
  },
};

const bridges: Bridge[] = [
  {
    endpoints: [
      { fieldMap: 'salesforce', model: 'Contact', on: 'id' },
      { fieldMap: 'app', model: 'User', on: 'crmId' },
    ],
    cardinality: 'oneToMany',
  },
  {
    endpoints: [
      { fieldMap: 'salesforce', model: 'Contact', on: 'id' },
      { fieldMap: 'app', model: 'Account', on: 'crmId' },
    ],
    cardinality: 'oneToMany',
  },
];

// `notes` stays off: omitted from the lens at the root and below it.
const view = createView(
  composeNarrowed({
    maps: { app: appMap, salesforce: salesforceMap },
    bridges,
    mapName: 'app',
    model: 'User',
    narrowing: {
      root: {
        relations: {
          manager: { relations: { manager: {} } },
          account: { relations: { 'salesforce:Contact': {} } },
          orders: { relations: { account: {} } },
          'salesforce:Contact': {},
        },
      },
    },
  }),
);
const root = viewRoot(view);

const labels: DecorationLabels = {
  models: {
    Order: { label: 'Orders', icon: '📦' },
    Account: { label: 'Company', icon: '🏢' },
    'salesforce:Contact': { label: 'CRM Contact', icon: '☁️' },
  },
  fields: {
    'User.name': { label: 'User name' },
    'User.meta': { label: 'Metadata' },
    'Account.name': { label: 'Name' },
    'Account.industry': {
      label: 'Sector',
      icon: '🏢',
      values: { tech: { label: 'Technology' }, finance: { label: 'Finance' } },
    },
    'Order.total': { label: 'Generic total', icon: '💵' },
    'app:Order.total': { label: 'Order total' },
    'salesforce:Contact.arr': { label: 'Annual revenue', icon: '💰' },
  },
  paths: {
    name: { label: 'Customer name' },
    meta: { label: 'User metadata' },
    orders: { label: 'Purchases' },
    'account.industry': {
      label: 'Industry',
      icon: '🏭',
      values: { tech: { label: 'Software & Tech' } },
    },
    'orders.account.name': { label: 'Billed account' },
    'salesforce:Contact.arr': { label: 'Customer revenue' },
  },
};

describe('describeFieldPath', () => {
  test('a root field: paths beats fields, undecorated leaves hop.label undefined', () => {
    const name = describeFieldPath(root, 'name', labels);
    expect(name?.labels).toEqual(['Customer name']);
    expect(name?.hops[0]).toMatchObject({
      scope: root,
      mapName: 'app',
      model: 'User',
      field: 'name',
      anchorPath: 'name',
      label: 'Customer name',
    });

    const crmId = describeFieldPath(root, 'crmId', labels);
    expect(crmId?.labels).toEqual(['crmId']);
    expect(crmId?.hops[0].label).toBeUndefined();
    expect(crmId?.jsonSubPath).toEqual([]);
  });

  test('full breadcrumb chain preserves decorated ancestor hops alongside terminal path overrides', () => {
    const description = describeFieldPath(root, 'orders.account.name', labels);
    expect(description?.labels).toEqual(['Purchases', 'Company', 'Billed account']);
    expect(description?.hops.map((h) => h.anchorPath)).toEqual([
      'orders',
      'orders.account',
      'orders.account.name',
    ]);
    expect(description?.hops.map((h) => h.label)).toEqual([
      'Purchases',
      'Company',
      'Billed account',
    ]);
    expect(description?.hops[0].icon).toBe('📦'); // inherited from models.Order when paths.orders only set label
    expect(description?.hops[0].relation).toEqual({ mapName: 'app', modelName: 'Order' });
    expect(description?.hops[2].relation).toBeUndefined();

    // Without labels, undecorated hops carry `label: undefined` and `labels` preserves every segment
    const raw = describeFieldPath(root, 'orders.account.name');
    expect(raw?.hops.every((h) => h.label === undefined)).toBe(true);
    expect(raw?.labels).toEqual(['orders', 'account', 'name']);
  });

  test('a scope below the anchor returns hops from that scope while matching anchor-rooted paths', () => {
    const orders = viewAt(root, 'orders');
    const nested = describeFieldPath(orders, 'account.name', labels);
    expect(nested?.labels).toEqual(['Company', 'Billed account']);
    expect(nested?.hops.map((h) => h.anchorPath)).toEqual([
      'orders.account',
      'orders.account.name',
    ]);
    expect(nested?.hops[0].scope).toEqual(orders);
    expect(nested?.hops[1].scope).toEqual(viewAt(orders, 'account'));

    // map:Model.field beats Model.field while inheriting bare Model.field's icon
    const total = describeFieldPath(orders, 'total', labels);
    expect(total?.labels).toEqual(['Order total']);
    expect(total?.hops[0].anchorPath).toBe('orders.total');
    expect(total?.hops[0].icon).toBe('💵');
  });

  test('self-relations resolve anchorPath and nested scopes cleanly', () => {
    const selfLabels: DecorationLabels = {
      fields: { 'User.name': { label: 'Person' }, 'User.manager': { label: 'Manager' } },
      paths: { 'manager.manager.name': { label: 'Skip-level' } },
    };
    const fromRoot = describeFieldPath(root, 'manager.manager.name', selfLabels);
    expect(fromRoot?.labels).toEqual(['Manager', 'Manager', 'Skip-level']);
    expect(fromRoot?.hops.map((h) => h.anchorPath)).toEqual([
      'manager',
      'manager.manager',
      'manager.manager.name',
    ]);

    const fromManager = describeFieldPath(viewAt(root, 'manager'), 'manager.name', selfLabels);
    expect(fromManager?.labels).toEqual(['Manager', 'Skip-level']);
    expect(fromManager?.hops.map((h) => h.anchorPath)).toEqual([
      'manager.manager',
      'manager.manager.name',
    ]);
  });

  test('paths vs fields disambiguates a bridge at the anchor from a nested bridge to the same model', () => {
    const direct = describeFieldPath(root, 'salesforce:Contact.arr', labels);
    expect(direct?.labels).toEqual(['CRM Contact', 'Customer revenue']);
    expect(direct?.hops[1].icon).toBe('💰'); // inherited from fields['salesforce:Contact.arr']

    const fromBridge = describeFieldPath(viewAt(root, 'salesforce:Contact'), 'arr', labels);
    expect(fromBridge?.labels).toEqual(['Customer revenue']);
    expect(fromBridge?.hops[0].anchorPath).toBe('salesforce:Contact.arr');

    const nested = describeFieldPath(root, 'account.salesforce:Contact.arr', labels);
    expect(nested?.labels).toEqual(['Company', 'CRM Contact', 'Annual revenue']);
    expect(nested?.hops[2].anchorPath).toBe('account.salesforce:Contact.arr');
  });

  test('Json columns and sub-paths resolve at the column and preserve jsonSubPath', () => {
    const bare = describeFieldPath(root, 'meta', labels);
    expect(bare?.hops).toHaveLength(1);
    expect(bare?.jsonSubPath).toEqual([]);
    expect(bare?.labels).toEqual(['User metadata']);

    const dotted = describeFieldPath(root, 'meta.plan.tier', labels);
    expect(dotted?.hops).toHaveLength(1);
    expect(dotted?.hops[0].field).toBe('meta');
    expect(dotted?.jsonSubPath).toEqual(['plan', 'tier']);
    expect(dotted?.labels).toEqual(['User metadata', 'plan', 'tier']);

    const bracketed = describeFieldPath(root, 'meta["a.b"].c[0]', labels);
    expect(bracketed?.jsonSubPath).toEqual(['a.b', 'c', '0']);
    expect(bracketed?.labels).toEqual(['User metadata', 'a.b', 'c', '0']);

    const nested = describeFieldPath(viewAt(root, 'orders'), 'meta.source', labels);
    expect(nested?.hops.map((h) => h.anchorPath)).toEqual(['orders.meta']);
    expect(nested?.jsonSubPath).toEqual(['source']);
    expect(nested?.labels).toEqual(['meta', 'source']);
  });

  test('relation precedence: paths > fields > models (map:Model > Model)', () => {
    const relationLabels: DecorationLabels = {
      models: {
        Order: { label: 'Any order', icon: '📦' },
        'app:Order': { label: 'App order' },
      },
      fields: {
        'User.orders': { label: 'User orders' },
      },
    };
    expect(describeFieldPath(root, 'orders', relationLabels)?.hops[0]).toMatchObject({
      label: 'User orders',
      icon: '📦',
    });

    // Without fields['User.orders'], qualified map:Model beats bare Model while inheriting bare icon
    const modelOnly: DecorationLabels = { models: relationLabels.models };
    expect(describeFieldPath(root, 'orders', modelOnly)?.hops[0]).toMatchObject({
      label: 'App order',
      icon: '📦',
    });

    // With paths.orders, path beats fields
    const withPath: DecorationLabels = {
      ...relationLabels,
      paths: { orders: { label: 'Purchases' } },
    };
    expect(describeFieldPath(root, 'orders', withPath)?.hops[0].label).toBe('Purchases');
  });

  test('hidden, unknown, malformed, past-scalar, and invalid-scope paths return undefined', () => {
    expect(describeFieldPath(root, 'nope', labels)).toBeUndefined();
    expect(describeFieldPath(root, 'account.nope', labels)).toBeUndefined();
    expect(describeFieldPath(root, 'notes', labels)).toBeUndefined();
    expect(describeFieldPath(root, 'notes.body', labels)).toBeUndefined();
    expect(describeFieldPath(root, 'name.first', labels)).toBeUndefined();
    expect(describeFieldPath(root, '', labels)).toBeUndefined();
    expect(describeFieldPath(root, '.name', labels)).toBeUndefined();
    expect(describeFieldPath(root, 'orders.', labels)).toBeUndefined();
    expect(describeFieldPath(root, 'orders..total', labels)).toBeUndefined();
    expect(describeFieldPath(root, 'meta[]', labels)).toBeUndefined();
    expect(describeFieldPath(root, 'meta[foo]', labels)).toBeUndefined();
    expect(describeFieldPath(root, '[0]', labels)).toBeUndefined();
    expect(describeFieldPath(root, 'meta["a"]b', labels)).toBeUndefined();
    expect(describeFieldPath(root, 'meta["a\nb"]', labels)).toBeUndefined();
    expect(describeFieldPath(root, undefined as unknown as string, labels)).toBeUndefined();
    expect(describeFieldPath(viewAt(root, 'notes'), 'body', labels)).toBeUndefined();
    expect(describeFieldPath(viewAt(root, 'orders.'), 'total', labels)).toBeUndefined();
    expect(describeFieldPath({ view, at: 'Other.orders' }, 'total', labels)).toBeUndefined();
  });

  test('undefined entries fall through, empty string stays a label, and null sub-maps do not throw', () => {
    const sparse: DecorationLabels = {
      paths: { 'account.industry': { label: undefined } },
      fields: { 'Account.industry': { label: 'Sector' }, 'Account.name': { label: '' } },
    };
    expect(describeFieldPath(root, 'account.industry', sparse)?.hops[1].label).toBe('Sector');
    expect(describeFieldPath(root, 'account.name', sparse)?.hops[1].label).toBe('');
    expect(describeFieldPath(root, 'account.name', sparse)?.labels).toEqual(['account', '']);

    const withNulls = {
      models: null,
      fields: null,
      paths: null,
    } as unknown as DecorationLabels;
    expect(describeFieldPath(root, 'orders.total', withNulls)?.labels).toEqual(['orders', 'total']);
  });

  test('Object.prototype names never resolve as fields or labels and __proto__ value labels stay safe', () => {
    expect(describeFieldPath(root, 'constructor', labels)).toBeUndefined();
    expect(describeFieldPath(root, 'account.toString', labels)).toBeUndefined();

    const protoMap: FieldMap = {
      models: {
        Item: { fields: { toString: { kind: 'scalar', type: 'String' } } },
      },
    };
    const protoView = createView(
      composeNarrowed({ maps: { app: protoMap }, mapName: 'app', model: 'Item' }),
    );
    const protoRoot = viewRoot(protoView);
    const protoValues = JSON.parse('{"__proto__":{"label":"Proto label"}}');
    const described = describeScopeFields(protoRoot, {
      labels: { fields: { 'Item.toString': { values: protoValues } }, paths: {} },
    })[0];
    expect(described.label).toBe('toString');
    expect(Object.hasOwn(described.enumLabels ?? {}, '__proto__')).toBe(true);
    expect(Object.getPrototypeOf(described.enumLabels)).toBe(Object.prototype);
  });
});

describe('unified decor across describeScopeFields, describeFacets, lensScopeSurface, values, and buildRoot', () => {
  test('describeScopeFields agrees with describeFieldPath at every scope and merges value labels', () => {
    const scopes = ['', 'account', 'orders', 'orders.account'];
    for (const at of scopes) {
      const scope = viewAt(root, at);
      for (const field of describeScopeFields(scope, { labels })) {
        const path = at ? `${at}.${field.name}` : field.name;
        const hop = describeFieldPath(root, path, labels)?.hops.at(-1);
        expect(field.label).toBe(hop?.label ?? field.name);
        expect(field.icon).toBe(hop?.icon);
      }
    }

    // Per-value merge: paths['account.industry'].values overrides `tech`, inherits `finance` from fields
    const industry = describeScopeFields(viewAt(root, 'account'), { labels }).find(
      (f) => f.name === 'industry',
    );
    expect(industry?.enumLabels).toEqual({ tech: 'Software & Tech', finance: 'Finance' });
  });

  test('describeFacets uses the same anchor-rooted decor for root and nested model facets', () => {
    const decoration: Decoration = {
      facets: [{ path: 'name' }, { path: 'account.name' }],
      models: { Order: [{ path: 'account.name' }] },
      labels,
    };

    const rootFacets = describeFacets(root, decoration);
    expect(rootFacets.find((f) => f.name === 'name')?.label).toBe('Customer name');
    expect(rootFacets.find((f) => f.name === 'account.name')?.label).toBe('Name');

    // Nested Order scope: relative facet path `account.name` resolves to anchor path `orders.account.name`
    const orderFacets = describeFacets(viewAt(root, 'orders'), {
      facets: decoration.models?.Order ?? [],
      labels,
    });
    expect(orderFacets.find((f) => f.name === 'account.name')?.label).toBe('Billed account');
  });

  test('rehydrated facet badges inherit field decor without leaking onto presets or filtered collections', () => {
    const decoration: Decoration = {
      facets: [
        { path: 'account.industry' },
        { path: 'account' },
        { path: 'orders' },
        { path: 'orders', where: { field: 'status', operator: 'equals', value: 'paid' } },
        {
          label: 'Named customer',
          condition: { field: 'name', operator: 'equals', value: 'Ada' },
        },
        {
          label: 'Big buyer',
          condition: {
            field: 'orders',
            arrayOperator: 'any',
            condition: { all: [{ field: 'total', operator: 'greaterThan', value: 100 }] },
          },
        },
      ],
      labels,
    };
    const fields = [...describeFacets(root, decoration), ...describeScopeFields(root, { labels })];
    const tree = buildRoot(
      {
        all: [
          { field: 'account.industry', operator: 'equals', value: 'tech' },
          { all: [{ field: 'account.name', operator: 'equals', value: 'Acme' }] },
          {
            field: 'orders',
            arrayOperator: 'any',
            condition: { all: [{ field: 'total', operator: 'greaterThan', value: 10 }] },
          },
          {
            field: 'orders',
            arrayOperator: 'any',
            condition: {
              all: [
                { field: 'status', operator: 'equals', value: 'paid' },
                { all: [{ field: 'total', operator: 'greaterThan', value: 10 }] },
              ],
            },
          },
          { field: 'name', operator: 'equals', value: 'Ada' },
          {
            field: 'orders',
            arrayOperator: 'any',
            condition: { all: [{ field: 'total', operator: 'greaterThan', value: 100 }] },
          },
        ],
      },
      view,
      fields,
      4,
      () => {},
      { decoration },
    ) as GroupNode;

    const leaf = tree.children[0] as LeafNode;
    const branch = tree.children[1] as GroupNode;
    const wholeCollection = tree.children[2] as ArrayNode;
    const filteredCollection = tree.children[3] as ArrayNode;
    const leafPreset = tree.children[4] as LeafNode;
    const arrayPreset = tree.children[5] as ArrayNode;

    expect(leaf.hoist).toMatchObject({ label: 'Industry', icon: '🏭' });
    expect(branch.hoist).toMatchObject({ label: 'Company', icon: '🏢' });
    expect(wholeCollection.hoist).toMatchObject({ label: 'Purchases', icon: '📦' });
    // Filtered collection and presets do NOT leak the parent `orders` relation's `📦` icon
    expect(filteredCollection.hoist?.icon).toBeUndefined();
    expect(leafPreset.hoist).toMatchObject({ label: 'Named customer' });
    expect(leafPreset.hoist?.icon).toBeUndefined();
    expect(arrayPreset.hoist).toMatchObject({ label: 'Big buyer' });
    expect(arrayPreset.hoist?.icon).toBeUndefined();
  });

  test('lensScopeSurface and buildValueExpressionRoot use the same DecorationLabels resolver', () => {
    const surface = lensScopeSurface(view.lens, { labels });
    expect(surface.values.find((v) => v.path === 'name')?.label).toBe('Customer name');
    expect(surface.values.find((v) => v.path === 'account.industry')?.label).toBe('Industry');
    expect(surface.loops.find((l) => l.path === 'orders')?.label).toBe('Purchases');

    const insideOrders = lensScopeSurface(view.lens, { at: 'orders', labels });
    expect(insideOrders.values.find((v) => v.path === 'account.name')?.label).toBe(
      'Billed account',
    );

    const valueNode = buildValueExpressionRoot(
      { path: 'account.industry' },
      {
        view,
        fields: describeScopeFields(root, { labels }),
        commit: () => {},
        surfaceOpts: { labels },
      },
    ) as SourceValueNode;
    expect(valueNode.sourcePath.options.find((o) => o.value === 'account.industry')?.label).toBe(
      'Industry',
    );
  });

  test('validateDecoration validates labels.paths against the lens and requires canonical dotted form', () => {
    expect(validateDecoration(view, { facets: [], labels })).toEqual([]);
    const violations = validateDecoration(view, {
      facets: [],
      labels: {
        paths: {
          'notes.body': { label: 'Hidden relation' },
          'account.ghost': { label: 'Missing field' },
          'meta.plan': { label: 'Json tail' },
          'orders.': { label: 'Trailing dot' },
          'orders["total"]': { label: 'Non-canonical bracket key' },
        },
      },
    });
    expect(violations).toHaveLength(5);
    expect(violations[0]).toContain("'notes.body'");
    expect(violations[1]).toContain("'account.ghost'");
    expect(violations[2]).toContain("'meta.plan'");
    expect(violations[3]).toContain("'orders.'");
    expect(violations[4]).toContain('canonical dotted form');
  });
});
