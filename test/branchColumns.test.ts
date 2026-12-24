import { describe, expect, test } from 'bun:test';
import type { Condition, FieldMap } from '@inixiative/json-rules';
import { buildRoot, type GroupNode, type LeafNode } from '../src/builder/buildNodes';
import { describeScopeFields, resolve, viewRoot, withAllRelations } from '../src/schema/surface';

const map: FieldMap = {
  models: {
    User: {
      fields: {
        tier: { kind: 'enum', type: 'Tier' },
        account: { kind: 'object', type: 'Account' },
      },
    },
    Account: {
      fields: {
        tier: { kind: 'enum', type: 'Tier' },
        plan: { kind: 'enum', type: 'Plan' },
        region: { kind: 'enum', type: 'Region' },
        meta: { kind: 'scalar', type: 'Json' },
      },
    },
  },
  enums: { Tier: ['gold'], Plan: ['free'], Region: ['eu'] },
};
const lens = resolve(withAllRelations({ maps: { app: map }, mapName: 'app', model: 'User' }));

let committed: Condition | undefined;
const accountLeaf = (leaf: Condition): LeafNode => {
  const root = buildRoot(
    { all: [{ all: [leaf] }] },
    lens,
    describeScopeFields(viewRoot(lens)),
    4,
    (next) => {
      committed = next;
    },
    { decoration: { facets: [{ path: 'account', label: 'Account' }] } },
  ) as GroupNode;
  return (root.children[0] as GroupNode).children[0] as LeafNode;
};

describe("a related row's columns, read through a branch", () => {
  test('a Json one is edited below its own name', () => {
    const { field } = accountLeaf({
      field: 'account.meta.theme.color',
      operator: 'equals',
      value: 'dark',
    });
    expect(field).toMatchObject({
      value: 'account.meta',
      subPath: 'theme.color',
      acceptsSubPath: true,
      valid: true,
    });
    field?.setSubPath?.('theme.size');
    expect(committed).toEqual({
      all: [{ all: [{ field: 'account.meta.theme.size', operator: 'equals', value: 'dark' }] }],
    });
  });

  test('an enum one compares with columns of its own enum only', () => {
    const { value } = accountLeaf({
      field: 'account.plan',
      operator: 'equals',
      path: '$.account.plan',
    });
    expect(value?.path?.scopes[0].options.map((o) => o.value)).toEqual(['$.account.plan']);
  });
});
