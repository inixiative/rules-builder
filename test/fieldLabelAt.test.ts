import { describe, expect, test } from 'bun:test';
import type { FieldMap } from '@inixiative/json-rules';
import { type Decoration, decorationSurfaceOptions } from '../src/schema/decoration';
import {
  composeNarrowed,
  createView,
  describeScopeFields,
  fieldLabelAt,
  viewAt,
  viewRoot,
} from '../src/schema/surface';

const map: FieldMap = {
  models: {
    User: {
      fields: {
        name: { kind: 'scalar', type: 'String' },
        meta: { kind: 'scalar', type: 'Json' },
        account: { kind: 'object', type: 'Account' },
        orders: { kind: 'object', type: 'Order', isList: true },
        notes: { kind: 'object', type: 'Note', isList: true },
      },
    },
    Account: {
      fields: {
        name: { kind: 'scalar', type: 'String' },
        industry: { kind: 'scalar', type: 'String' },
      },
    },
    Order: {
      fields: {
        total: { kind: 'scalar', type: 'Int' },
        account: { kind: 'object', type: 'Account' },
      },
    },
    Note: { fields: { body: { kind: 'scalar', type: 'String' } } },
  },
};

// `notes` stays off: the lens shows it at the root but turns no visit on below it.
const view = createView(
  composeNarrowed({
    maps: { app: map },
    mapName: 'app',
    model: 'User',
    narrowing: { root: { relations: { account: {}, orders: { relations: { account: {} } } } } },
  }),
);
const root = viewRoot(view);

const decoration: Decoration = {
  facets: [],
  labels: {
    fields: {
      name: { label: 'Full name' },
      'Account.name': { label: 'Account name' },
      'account.industry': { label: 'Industry' },
      'app:Order.total': { label: 'Order total' },
      'orders.account.name': { label: 'Billed account' },
    },
  },
};
const opts = decorationSurfaceOptions(decoration);

describe('fieldLabelAt', () => {
  test('a root field: its decor, else its name', () => {
    expect(fieldLabelAt(root, 'name', opts)).toBe('Full name');
    expect(fieldLabelAt(root, 'meta', opts)).toBe('meta');
    expect(fieldLabelAt(root, 'meta')).toBe('meta');
  });

  test('a field through a to-one relation, keyed structurally or by path', () => {
    expect(fieldLabelAt(root, 'account.name', opts)).toBe('Account name');
    expect(fieldLabelAt(root, 'account.industry', opts)).toBe('Industry');
  });

  test('a field through a list relation, keyed map:Model.field', () => {
    expect(fieldLabelAt(root, 'orders.total', opts)).toBe('Order total');
  });

  test('the full path from the anchor wins over the structural key', () => {
    expect(fieldLabelAt(root, 'orders.account.name', opts)).toBe('Billed account');
    expect(fieldLabelAt(root, 'account.name', opts)).toBe('Account name');
  });

  test('a scope below the anchor reads the same keys, the path still from the anchor', () => {
    const orders = viewAt(root, 'orders');
    expect(fieldLabelAt(orders, 'total', opts)).toBe('Order total');
    expect(fieldLabelAt(orders, 'account.name', opts)).toBe('Billed account');
    expect(fieldLabelAt(viewAt(root, 'account'), 'industry', opts)).toBe('Industry');
  });

  test('a path ending at a relation labels the relation field', () => {
    const relations = { labels: { 'User.orders': 'Purchases' } };
    expect(fieldLabelAt(root, 'orders', relations)).toBe('Purchases');
    expect(fieldLabelAt(root, 'account', relations)).toBe('account');
  });

  test('a path the lens does not show is undefined', () => {
    expect(fieldLabelAt(root, 'nope', opts)).toBeUndefined();
    expect(fieldLabelAt(root, 'account.nope', opts)).toBeUndefined();
    expect(fieldLabelAt(root, 'notes.body', opts)).toBeUndefined();
    expect(fieldLabelAt(root, 'meta.plan', opts)).toBeUndefined();
    expect(fieldLabelAt(root, 'name.first', opts)).toBeUndefined();
    expect(fieldLabelAt(root, '', opts)).toBeUndefined();
  });

  test('fallback labels an undecorated field, never an unresolved one', () => {
    const humanize = (field: string) => field.toUpperCase();
    expect(fieldLabelAt(root, 'meta', { ...opts, fallback: humanize })).toBe('META');
    expect(fieldLabelAt(root, 'name', { ...opts, fallback: humanize })).toBe('Full name');
    expect(fieldLabelAt(root, 'nope', { ...opts, fallback: humanize })).toBeUndefined();
  });

  test('agrees with describeScopeFields where that reads the same key', () => {
    // `industry` is decorated by its anchor path, a key describeScopeFields doesn't read.
    for (const { name, label } of describeScopeFields(root, opts))
      expect(fieldLabelAt(root, name, opts)).toBe(label);
    for (const { name, label } of describeScopeFields(viewAt(root, 'account'), opts))
      if (name !== 'industry') expect(fieldLabelAt(root, `account.${name}`, opts)).toBe(label);
  });

  test('an Object.prototype name is neither a field nor a label', () => {
    expect(fieldLabelAt(root, 'constructor', opts)).toBeUndefined();
    expect(fieldLabelAt(root, 'account.toString', opts)).toBeUndefined();
  });
});
