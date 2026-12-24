import { own } from '@inixiative/field-map';
import { type FieldMapEntry, relationTargetOf } from '@inixiative/json-rules';
import { type ViewAt, viewAt, visitOf } from '../surface';
import { isPreset } from './preset';
import type { Facet } from './types';

type LeafResolved = { kind: 'leaf'; path: string; entry: FieldMapEntry };

export type CollectionResolved = {
  kind: 'collection';
  listField: string;
  listPath: string;
  /** The model its elements belong to, and the visit they are read at. */
  target: { mapName: string; modelName: string };
  targetAt: ViewAt;
  /** The value its rows compare, dotted from the elements. */
  elementLeaf?: string;
  /** What `elementLeaf` is where it crosses another list. Such a facet only seeds a rule: its inner
   *  list is recognized by the facets of the model it sits on. */
  inner?: CollectionResolved;
};

export type BranchResolved = { kind: 'branch'; prefix: string; targetAt: ViewAt };

type Resolved = LeafResolved | CollectionResolved | BranchResolved;

/** What a facet path names: a value, a relation's own fields (a branch), or, once it crosses a list,
 *  that list's elements. `undefined` for a path the lens doesn't show, for a list of values, and for
 *  a path over a list that ends on a to-one relation, which no row can compare. */
export const resolvePath = (scope: ViewAt, path: string | undefined): Resolved | undefined => {
  if (!path) return undefined;
  const names = path.split('.');
  let at = scope;
  for (const [i, name] of names.entries()) {
    const visit = visitOf(at);
    const entry = visit && own(visit.fields, name);
    if (!entry) return undefined;
    const target = relationTargetOf(entry, visit.mapName);
    const isEnd = i === names.length - 1;
    if (!target) return isEnd && !entry.isList ? { kind: 'leaf', path, entry } : undefined;
    at = viewAt(at, name);
    if (!entry.isList) continue;
    const elementLeaf = names.slice(i + 1).join('.') || undefined;
    const element = resolvePath(at, elementLeaf);
    if (elementLeaf && (!element || element.kind === 'branch')) return undefined;
    return {
      kind: 'collection',
      listField: name,
      listPath: names.slice(0, i + 1).join('.'),
      target,
      targetAt: at,
      elementLeaf,
      inner: element?.kind === 'collection' ? element : undefined,
    };
  }
  return { kind: 'branch', prefix: path, targetAt: at };
};

/** What a facet's path names. `undefined` for a preset, whose path is not read. */
export const resolveFacet = (scope: ViewAt, facet: Facet): Resolved | undefined =>
  isPreset(facet) ? undefined : resolvePath(scope, facet.path);

/** A collection over one list, for a path that ends on it or on a column of its own elements. */
export const isDirectCollection = (
  resolved: Resolved | undefined,
): resolved is CollectionResolved =>
  resolved?.kind === 'collection' && !resolved.inner && !resolved.elementLeaf?.includes('.');

/** One for each list a path crosses, outermost first. */
export const collectionsOf = (resolved: Resolved | undefined): CollectionResolved[] =>
  resolved?.kind === 'collection' ? [resolved, ...collectionsOf(resolved.inner)] : [];

/** The list a path ends on. `undefined` where it ends on anything else. */
export const listAt = (scope: ViewAt, path: string | undefined): CollectionResolved | undefined => {
  const lists = collectionsOf(resolvePath(scope, path));
  const pathOfLists = lists.map(({ listPath }) => listPath).join('.');
  return pathOfLists === path ? lists.at(-1) : undefined;
};
