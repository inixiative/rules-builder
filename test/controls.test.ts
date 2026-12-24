import { describe, expect, test } from 'bun:test';
import type { Condition, FieldMap } from '@inixiative/json-rules';
import { buildRoot, type LeafNode } from '../src/builder/buildNodes';
import {
  type BuilderField,
  describeScopeFields,
  resolve,
  viewRoot,
  withAllRelations,
} from '../src/schema/surface';

const map: FieldMap = {
  models: {
    User: {
      fields: {
        role: { kind: 'enum', type: 'UserRole' },
        tier: { kind: 'scalar', type: 'String' },
      },
    },
  },
  enums: { UserRole: ['admin', 'member'] },
};

const lens = resolve(withAllRelations({ maps: { app: map }, mapName: 'app', model: 'User' }));
const build = (c: Condition, fields = describeScopeFields(viewRoot(lens))) =>
  buildRoot(c, lens, fields, 4, () => {});

const leafOf = (c: Condition, fields?: BuilderField[]) => build(c, fields).children[0] as LeafNode;

describe('enum-option labels', () => {
  test('describeScopeFields carries value labels onto the field', () => {
    const fields = describeScopeFields(viewRoot(lens), {
      labels: {
        paths: {
          role: { values: { admin: { label: 'Administrator' }, member: { label: 'Member' } } },
        },
      },
    });
    expect(fields.find((f) => f.name === 'role')?.enumLabels).toEqual({
      admin: 'Administrator',
      member: 'Member',
    });
  });

  test('the leaf value control renders labelled options (falling back to the raw value)', () => {
    const fields = describeScopeFields(viewRoot(lens), {
      labels: { models: { 'User.role': { values: { admin: { label: 'Administrator' } } } } },
    });
    const leaf = leafOf({ all: [{ field: 'role', operator: 'equals', value: 'admin' }] }, fields);
    expect(leaf.value.options).toEqual([
      { value: 'admin', label: 'Administrator' },
      { value: 'member', label: 'member' }, // unlabelled → raw value
    ]);
  });
});

test('a value named like an object method keeps its own name', () => {
  const tier = { ...describeScopeFields(viewRoot(lens))[1], enumLabels: {} };
  const named = { value: 'constructor', label: 'constructor' };
  const cond: Condition = { all: [{ field: 'tier', operator: 'equals', value: 'constructor' }] };
  expect(leafOf(cond, [{ ...tier, enumValues: ['constructor'] }]).value.options).toEqual([named]);
  const options = [{ value: 'constructor' }];
  expect(leafOf(cond, [{ ...tier, options }]).value.options).toEqual([named]);
});

describe('per-control validity', () => {
  test('field.valid is false when the field does not resolve in the surface', () => {
    const leaf = leafOf({
      all: [{ field: 'nope', operator: 'equals', value: 'x' }],
    });
    expect(leaf.field.valid).toBe(false);
    expect(leaf.valid).toBe(false);
  });

  test('value.valid is false when the value is outside the allowed enum set', () => {
    const bad = leafOf({
      all: [{ field: 'role', operator: 'equals', value: 'ceo' }],
    });
    expect(bad.field.valid).toBe(true); // the field is fine
    expect(bad.value.valid).toBe(false); // the value is not
    const ok = leafOf({
      all: [{ field: 'role', operator: 'equals', value: 'admin' }],
    });
    expect(ok.value.valid).toBe(true);
  });

  test('an unconstrained scalar value is always control-valid', () => {
    const leaf = leafOf({
      all: [{ field: 'tier', operator: 'equals', value: 'anything' }],
    });
    expect(leaf.field.valid).toBe(true);
    expect(leaf.value.valid).toBe(true);
  });
});
