import { describe, expect, test } from 'bun:test';
import type { Condition, LensFieldMap, SourceValues } from '@inixiative/json-rules';
import {
  type ArrayNode,
  buildRoot,
  type GroupNode,
  type LeafNode,
} from '../src/builder/buildNodes';
import { stripMeta } from '../src/core/decorate';
import { type Decoration, describeFacets, withFacetsFirst } from '../src/schema/decoration';
import {
  describeScopeFields,
  type RuleBuilderSource,
  resolve,
  viewRoot,
} from '../src/schema/surface';

const id = { kind: 'scalar', type: 'String', isId: true } as const;
const text = { kind: 'scalar', type: 'String' } as const;
const toOne = (type: string, key: string) =>
  ({ kind: 'object', type, fromFields: [key], toFields: ['id'] }) as const;

const map: LensFieldMap = {
  models: {
    Member: {
      fields: {
        id,
        role: text,
        team: toOne('Team', 'teamId'),
        user: toOne('User', 'userId'),
        badges: { kind: 'object', type: 'MemberBadge', isList: true },
      },
    },
    MemberBadge: { fields: { badge: toOne('Badge', 'badgeId') } },
    Badge: { fields: { id, name: text } },
    Team: { fields: { id, name: text } },
    User: { fields: { id, name: text } },
  },
};
const named = { picks: ['id', 'name'], sources: { id: { label: 'name' } } };
const source: RuleBuilderSource = {
  maps: { app: map },
  mapName: 'app',
  model: 'Member',
  narrowing: {
    root: {
      picks: ['role'],
      relations: {
        team: named,
        user: { picks: ['id', 'name'] },
        badges: { relations: { badge: named } },
      },
    },
  },
};
const optionsAt = (path: string, model: string, values: [string, string][]): SourceValues => ({
  mapName: 'app',
  path,
  model,
  field: 'id',
  options: values.map(([value, label]) => ({ value, label })),
});
const sourceValues = [
  optionsAt('Member.team', 'Team', [
    ['t1', 'Support'],
    ['t2', 'Sales'],
  ]),
  optionsAt('Member.badges.badge', 'Badge', [['b1', 'Founder']]),
];

const session = (start: Condition, decoration?: Decoration, values = sourceValues) => {
  const view = resolve(source, { sourceValues: values });
  const surfaceOpts = { labels: decoration?.labels };
  const facets = decoration ? describeFacets(viewRoot(view), decoration, surfaceOpts) : [];
  const fields = withFacetsFirst(facets, describeScopeFields(viewRoot(view), surfaceOpts));
  let rule = start;
  const root = () =>
    buildRoot(
      rule,
      view,
      fields,
      4,
      (next) => {
        rule = next;
      },
      { decoration, surfaceOpts },
    );
  return { root, rule: () => stripMeta(rule) };
};
const row: Condition = { all: [{ field: 'role', operator: 'equals', value: 'lead' }] };
const firstLeaf = (root: unknown) => (root as GroupNode).children[0] as LeafNode;
const offered = (leaf: LeafNode) => leaf.field?.options.map(({ value, label }) => [value, label]);

describe('a to-one relation whose key has a source', () => {
  test('is offered as that key, under the name of the relation', () => {
    expect(offered(firstLeaf(session(row).root()))).toEqual([
      ['role', 'role'],
      ['team.id', 'team'],
      ['badges', 'badges'],
    ]);
  });

  test('writes a plain rule on the key, its value picked from the source', () => {
    const { root, rule } = session(row);
    firstLeaf(root()).field?.set('team.id');
    expect(firstLeaf(root()).value.options).toEqual([
      { value: 't1', label: 'Support' },
      { value: 't2', label: 'Sales' },
    ]);
    firstLeaf(root()).value.set('t2');
    expect(rule()).toEqual({ all: [{ field: 'team.id', operator: 'equals', value: 't2' }] });
  });

  test('is offered in the condition on a list, where a new rule starts on it', () => {
    const { root } = session({ field: 'badges', arrayOperator: 'any', condition: { all: [] } });
    const condition = () => (root() as ArrayNode).condition as GroupNode;
    condition().addRule();
    const leaf = firstLeaf(condition());
    expect(offered(leaf)).toEqual([['badge.id', 'badge']]);
    expect(leaf.field?.value).toBe('badge.id');
  });

  test('takes the label the decoration gives the relation, or its model', () => {
    const labels = { models: { 'Member.team': { label: 'Works in' } } };
    expect(offered(firstLeaf(session(row, { facets: [], labels }).root()))).toContainEqual([
      'team.id',
      'Works in',
    ]);
  });

  test('is not offered again beside a facet for its key, or for the relation', () => {
    const names = (facets: Decoration['facets']) =>
      offered(firstLeaf(session(row, { facets }).root()))?.map(([name]) => name);
    expect(names([{ path: 'team.id', label: 'Team' }])).toEqual(['team.id', 'role', 'badges']);
    expect(names([{ path: 'team', label: 'Team' }])).toEqual(['team', 'role', 'badges']);
  });

  test('is not offered without a source, or before its values are fetched', () => {
    const names = offered(firstLeaf(session(row, undefined, []).root()))?.map(([name]) => name);
    expect(names).toEqual(['role', 'badges']);
  });
});
