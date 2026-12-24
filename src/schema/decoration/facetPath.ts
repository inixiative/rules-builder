import { own } from '@inixiative/field-map';
import { type FieldMapEntry, relationTargetOf } from '@inixiative/json-rules';
import { type ViewAt, viewAt, visitOf } from '../surface';
import { isPreset } from './preset';
import type { Facet } from './types';

export type Model = { mapName: string; modelName: string };

/** One field a path names, and for a relation the model and the visit it leads to. */
type Hop = {
  name: string;
  at: ViewAt;
  entry: FieldMapEntry;
  relation?: { target: Model; at: ViewAt };
};

type LeafResolved = { kind: 'leaf'; path: string; entry: FieldMapEntry };

export type CollectionResolved = {
  kind: 'collection';
  listField: string;
  listPath: string;
  target: Model;
  /** The visit the list's elements are read at. */
  targetAt: ViewAt;
  /** The value its rows compare, dotted from the elements. */
  elementLeaf?: string;
  /** What `elementLeaf` is where it crosses another list. Such a facet only seeds a rule: its inner
   *  list is recognized by the facets of the model it sits on. */
  inner?: CollectionResolved;
};

export type BranchResolved = { kind: 'branch'; prefix: string; targetAt: ViewAt };

type Resolved = LeafResolved | CollectionResolved | BranchResolved;

/** The fields a dotted path names, for as long as the lens shows them. */
export const hopsOf = (scope: ViewAt, path: string | undefined): Hop[] => {
  const hops: Hop[] = [];
  let at: ViewAt | undefined = scope;
  for (const name of path ? path.split('.') : []) {
    const visit = at && visitOf(at);
    const entry = visit && own(visit.fields, name);
    if (!at || !visit || !entry) break;
    const target = relationTargetOf(entry, visit.mapName) ?? undefined;
    const hop: Hop = { name, entry, at, relation: target && { target, at: viewAt(at, name) } };
    hops.push(hop);
    at = hop.relation?.at;
  }
  return hops;
};

/** What a facet path names: a value, a relation's own fields (a branch), or, once it crosses a list,
 *  that list's elements. `undefined` for a path the lens doesn't show, for a list of values, and for
 *  a path over a list that ends on a relation, which no row can compare. */
export const resolvePath = (scope: ViewAt, path: string | undefined): Resolved | undefined => {
  if (!path) return undefined;
  const names = path.split('.');
  const hops = hopsOf(scope, path);
  const listIndex = hops.findIndex(({ entry }) => entry.isList);
  if (listIndex >= 0) {
    const { name, relation } = hops[listIndex];
    if (!relation) return undefined;
    const elementLeaf = names.slice(listIndex + 1).join('.') || undefined;
    const element = resolvePath(relation.at, elementLeaf);
    if (elementLeaf && (!element || element.kind === 'branch')) return undefined;
    return {
      kind: 'collection',
      listField: name,
      listPath: names.slice(0, listIndex + 1).join('.'),
      target: relation.target,
      targetAt: relation.at,
      elementLeaf,
      inner: element?.kind === 'collection' ? element : undefined,
    };
  }
  if (hops.length < names.length) return undefined;
  const { entry, relation } = hops[hops.length - 1];
  return relation
    ? { kind: 'branch', prefix: path, targetAt: relation.at }
    : { kind: 'leaf', path, entry };
};

/** What a facet's path names. `undefined` for a preset, whose path is not read. */
export const resolveFacet = (scope: ViewAt, facet: Facet): Resolved | undefined =>
  isPreset(facet) ? undefined : resolvePath(scope, facet.path);

/** A collection over one list whose rows compare a column of the elements themselves. */
export const isDirectCollection = (
  resolved: Resolved | undefined,
): resolved is CollectionResolved =>
  resolved?.kind === 'collection' && !resolved.inner && !resolved.elementLeaf?.includes('.');
