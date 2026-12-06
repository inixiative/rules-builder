import { describe, expect, test } from 'bun:test';
import type { FieldMap } from '@inixiative/json-rules';
import { buildRoot, type GroupNode, type LeafNode } from '../src/builder/buildNodes';
import { decorationSurfaceOptions } from '../src/schema/decoration';
import { OPERATOR_LABELS } from '../src/schema/operatorLabels';
import {
  describeScopeFields,
  resolve,
  type SurfaceOptions,
  viewRoot,
  withAllRelations,
} from '../src/schema/surface';

const map: FieldMap = {
  models: {
    User: {
      fields: {
        joinedAt: { kind: 'scalar', type: 'DateTime' },
        tier: { kind: 'scalar', type: 'String' },
      },
    },
  },
};

const lens = resolve(withAllRelations({ maps: { app: map }, mapName: 'app', model: 'User' }));

const leafOn = (field: string, surfaceOpts: SurfaceOptions = {}): LeafNode => {
  const root = buildRoot(
    { all: [{ field, operator: 'equals', value: null }] },
    lens,
    describeScopeFields(viewRoot(lens), surfaceOpts),
    4,
    () => {},
    { surfaceOpts },
  ) as GroupNode;
  return root.children[0] as LeafNode;
};

describe('operator options', () => {
  test('carry the English label of each operator', () => {
    const options = leafOn('tier').operator?.options ?? [];
    expect(options.find((o) => o.value === 'notIn')?.label).toBe(OPERATOR_LABELS.notIn);
    expect(options.some((o) => /[A-Z]/.test(o.label))).toBe(false);
  });

  test('take a caller override per operator', () => {
    const options = leafOn('tier', { operatorLabels: { equals: 'est' } }).operator?.options ?? [];
    expect(options.find((o) => o.value === 'equals')?.label).toBe('est');
    expect(options.find((o) => o.value === 'notEquals')?.label).toBe(OPERATOR_LABELS.notEquals);
  });

  test('list each operator once on a date field', () => {
    const values = (leafOn('joinedAt').operator?.options ?? []).map((o) => o.value);
    expect(values.length).toBe(new Set(values).size);
    expect(values).toContain('between');
  });
});

describe('field icons from a decoration', () => {
  test('reach the field options', () => {
    const surfaceOpts = decorationSurfaceOptions({
      labels: { fields: { 'User.tier': { label: 'Plan', icon: 'lucide:star' } } },
    });
    const tier = describeScopeFields(viewRoot(lens), surfaceOpts).find((f) => f.name === 'tier');
    expect([tier?.label, tier?.icon]).toEqual(['Plan', 'lucide:star']);
  });
});
