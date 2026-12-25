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
  builderSource,
  composeNarrowed,
  describeScopeFields,
  type RuleBuilderSource,
  resolve,
  viewRoot,
  withSourcedRelations,
} from '../src/schema/surface';

const id = { kind: 'scalar', type: 'String', isId: true } as const;
const text = { kind: 'scalar', type: 'String' } as const;
const toOne = (type: string, fromFields: string[], toFields = ['id']) =>
  ({ kind: 'object', type, fromFields, toFields }) as const;

const map: LensFieldMap = {
  models: {
    Member: {
      fields: {
        id,
        role: text,
        team: toOne('Team', ['teamId']),
        user: toOne('User', ['userId']),
        region: toOne('Region', ['regionCode'], ['code']),
        badges: { kind: 'object', type: 'MemberBadge', isList: true },
        spaces: { kind: 'object', type: 'MemberSpace', isList: true },
      },
    },
    MemberBadge: { fields: { badge: toOne('Badge', ['badgeId']) } },
    MemberSpace: {
      fields: {
        role: text,
        space: toOne('Space', ['organizationId', 'spaceId'], ['organizationId', 'id']),
        partner: toOne('Partner', ['partnerKind', 'partnerId'], ['kind', 'id']),
      },
    },
    Space: { fields: { id, organizationId: text, name: text } },
    Badge: { fields: { id, name: text } },
    Partner: {
      fields: {
        id,
        name: text,
        kind: { kind: 'enum', type: 'Kind', values: ['agency', 'vendor'] },
      },
    },
    Region: { fields: { code: { kind: 'enum', type: 'RegionCode', values: ['US', 'EU'] } } },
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
        region: { picks: ['code'] },
        badges: { relations: { badge: named } },
        spaces: {
          picks: ['role'],
          relations: { space: named, partner: { ...named, picks: ['id', 'kind', 'name'] } },
        },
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
  optionsAt('Member.spaces.space', 'Space', [['s1', 'Studio']]),
  optionsAt('Member.spaces.partner', 'Partner', [['p1', 'Acme']]),
];

const fieldsOf = (at: string) => resolve(source, { sourceValues }).visit(at)?.fields ?? {};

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
      ['badges', 'badges'],
      ['spaces', 'spaces'],
      ['team.id', 'team'],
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

  const newRowIn = (list: string) => {
    const { root } = session({ field: list, arrayOperator: 'any', condition: { all: [] } });
    const condition = () => (root() as ArrayNode).condition as GroupNode;
    condition().addRule();
    return firstLeaf(condition());
  };

  test('is offered in the condition on a list, where a new rule starts on it if no column comes first', () => {
    const badge = newRowIn('badges');
    expect(offered(badge)).toEqual([['badge.id', 'badge']]);
    expect(badge.field?.value).toBe('badge.id');
    expect(newRowIn('spaces').field?.value).toBe('role');
  });

  test('is the one key with a source, of a relation joined on several', () => {
    expect(offered(newRowIn('spaces'))).toEqual([
      ['role', 'role'],
      ['space.id', 'space'],
      ['partner.id', 'partner'],
    ]);
  });

  test('is not a column to order by, to aggregate or to compare with', () => {
    const { root } = session({
      field: 'spaces',
      aggregate: { mode: 'pick', field: 'role' },
      take: 1,
      operator: 'equals',
      value: 'lead',
    });
    const list = root() as ArrayNode;
    const names = (options: { value: string }[] = []) => options.map(({ value }) => value);
    expect(names(list.window?.orderByOptions)).toEqual(['role']);
    expect(names(list.aggregate?.field?.options)).toEqual(['role']);

    const leaf = firstLeaf(
      session({ all: [{ field: 'role', operator: 'equals', path: '$.role' }] }).root(),
    );
    expect(leaf.value.path?.scopes.map(({ options }) => names(options))).toEqual([['$.role']]);
  });

  test('takes the label the decoration gives the relation, its model, or the key itself', () => {
    const labelOf = (labels: Decoration['labels']) =>
      offered(firstLeaf(session(row, { facets: [], labels }).root()))?.at(-1);
    expect(labelOf({ models: { 'Member.team': { label: 'Works in' } } })).toEqual([
      'team.id',
      'Works in',
    ]);
    expect(labelOf({ models: { Team: { label: 'Crew' } } })).toEqual(['team.id', 'Crew']);
    expect(labelOf({ paths: { 'team.id': { label: 'Home team' } } })).toEqual([
      'team.id',
      'Home team',
    ]);
  });

  test('is not offered again beside a facet for its key, or for the relation', () => {
    const names = (facets: Decoration['facets']) =>
      offered(firstLeaf(session(row, { facets }).root()))?.map(([name]) => name);
    expect(names([{ path: 'team.id', label: 'Team' }])).toEqual([
      'team.id',
      'role',
      'badges',
      'spaces',
    ]);
    expect(names([{ path: 'team', label: 'Team' }])).toEqual(['team', 'role', 'badges', 'spaces']);
  });

  test('is not offered without a source, or before its values are fetched', () => {
    const names = offered(firstLeaf(session(row, undefined, []).root()))?.map(([name]) => name);
    expect(names).toEqual(['role', 'badges', 'spaces']);
  });

  test('is offered by a source its values are folded onto', () => {
    const folded = resolve(builderSource(composeNarrowed(source), { sourceValues }));
    const names = withSourcedRelations(viewRoot(folded), describeScopeFields(viewRoot(folded))).map(
      ({ name }) => name,
    );
    expect(names).toContain('team.id');
    expect(names).not.toContain('region.code');
  });

  test('is not offered for the values an enum key has of its own', () => {
    const values = fieldsOf('Member.region').code.options?.map(({ value }) => value);
    expect(values).toEqual(['US', 'EU']);
    expect(offered(firstLeaf(session(row).root()))?.map(([name]) => name)).not.toContain(
      'region.code',
    );
  });
});
