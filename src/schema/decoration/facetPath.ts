import { own } from '@inixiative/field-map';
import { type FieldMapEntry, relationTargetOf } from '@inixiative/json-rules';
import { type ViewAt, viewAt, visitOf } from '../surface';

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
  elementLeaf?: string;
  /** Whether `elementLeaf` crosses no further list. A facet that does only seeds a rule: its inner
   *  list is recognized by the facets of the model it sits on. */
  singleHop: boolean;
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

export const listsCrossed = (hops: Hop[]): number =>
  hops.filter(({ entry }) => entry.isList).length;

/** What a facet path names: a value, a relation's own fields (a branch), or, once it crosses a list,
 *  that list's elements. `undefined` for a path the lens doesn't show, and for a list of values. */
export const resolvePath = (scope: ViewAt, path: string | undefined): Resolved | undefined => {
  if (!path) return undefined;
  const names = path.split('.');
  const hops = hopsOf(scope, path);
  const listIndex = hops.findIndex(({ entry }) => entry.isList);
  if (listIndex >= 0) {
    const { name, relation } = hops[listIndex];
    if (!relation) return undefined;
    return {
      kind: 'collection',
      listField: name,
      listPath: names.slice(0, listIndex + 1).join('.'),
      target: relation.target,
      targetAt: relation.at,
      elementLeaf: names.slice(listIndex + 1).join('.') || undefined,
      singleHop: listsCrossed(hops) === 1,
    };
  }
  if (hops.length < names.length) return undefined;
  const { entry, relation } = hops[hops.length - 1];
  return relation
    ? { kind: 'branch', prefix: path, targetAt: relation.at }
    : { kind: 'leaf', path, entry };
};

/** A collection over one list whose rows compare a column of the elements themselves. */
export const isDirectCollection = (
  resolved: Resolved | undefined,
): resolved is CollectionResolved =>
  resolved?.kind === 'collection' && resolved.singleHop && !resolved.elementLeaf?.includes('.');
