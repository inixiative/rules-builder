import { type FieldMapEntry, relationTargetOf } from '@inixiative/json-rules';
import { type ViewAt, viewAt, visitOf } from '../surface';
import type { Facet } from './types';

type Model = { mapName: string; modelName: string };

export type LeafResolved = { kind: 'leaf'; field: string; owner: ViewAt };

type CollectionResolved = {
  kind: 'collection';
  /** The visit the list relation sits on. */
  listOwner: ViewAt;
  listField: string;
  listPath: string;
  target: Model;
  /** The visit the list relation leads to — its elements. */
  targetAt: ViewAt;
  elementLeaf?: string;
};

export type BranchResolved = { kind: 'branch'; prefix: string; targetAt: ViewAt };

type Resolved = LeafResolved | CollectionResolved | BranchResolved;

/** One field of a scope's visit, and — for a relation the lens shows there — the visit it
 *  leads to. `undefined` for a field the lens doesn't show on this path. */
type Hop = { entry: FieldMapEntry; target?: Model; next?: ViewAt };

export const hopAt = (scope: ViewAt, name: string): Hop | undefined => {
  const visit = visitOf(scope);
  if (!visit || !Object.hasOwn(visit.fields, name)) return undefined;
  const entry = visit.fields[name];
  const target = relationTargetOf(entry, visit.mapName) ?? undefined;
  return {
    entry,
    target,
    next: target ? viewAt(scope, name) : undefined,
  };
};

/**
 * Classify a facet path against the visits the lens shows from `scope`. To-one hops are
 * traversed freely; the first *list* relation makes it a collection anchored there, with
 * the remainder as the element leaf. Returns `undefined` — the facet is dropped — for a
 * path the lens doesn't show (a relation it doesn't turn on there included) or a bare
 * relation leaf (not a value).
 */
export const resolvePath = (scope: ViewAt, path: string | undefined): Resolved | undefined => {
  if (!path) return undefined;
  const segments = path.split('.');
  let at = scope;
  for (let i = 0; i < segments.length; i++) {
    const hop = hopAt(at, segments[i]);
    if (!hop) return undefined;
    if (hop.entry.isList) {
      if (!hop.target || !hop.next) return undefined;
      return {
        kind: 'collection',
        listOwner: at,
        listField: segments[i],
        listPath: segments.slice(0, i + 1).join('.'),
        target: hop.target,
        targetAt: hop.next,
        elementLeaf: segments.slice(i + 1).join('.') || undefined,
      };
    }
    if (i === segments.length - 1) {
      // a bare to-one relation → a branch (a scoped group of its `prefix.field` conditions).
      if (hop.target)
        return hop.next ? { kind: 'branch', prefix: path, targetAt: hop.next } : undefined;
      return {
        kind: 'leaf',
        field: segments[i],
        owner: at,
      };
    }
    if (!hop.next) return undefined;
    at = hop.next;
  }
  return undefined;
};

/** Zero inner hops (the element leaf crosses no further list). Multi-hop
 *  facets are picker seeds only — the inner block belongs to the model scope. */
export const collectionSingleHop = (resolved: CollectionResolved): boolean => {
  let at = resolved.targetAt;
  for (const seg of resolved.elementLeaf?.split('.') ?? []) {
    const hop = hopAt(at, seg);
    if (!hop) return true; // a Json sub-path tail — no list left to cross
    if (hop.entry.isList) return false;
    if (!hop.next) return true;
    at = hop.next;
  }
  return true;
};

/** Whether a path from `scope` crosses a list relation. */
export const pathHasList = (scope: ViewAt, segments: string[]): boolean => {
  let at = scope;
  for (const seg of segments) {
    const hop = hopAt(at, seg);
    if (!hop) return false;
    if (hop.entry.isList) return true;
    if (!hop.next) return false;
    at = hop.next;
  }
  return false;
};

/** How many array boundaries a path crosses — the number of traversal operators
 *  it needs (see {@link validateDecoration}). */
export const arrayTraversalCount = (scope: ViewAt, path: string | undefined): number => {
  if (!path) return 0;
  let at = scope;
  let count = 0;
  for (const seg of path.split('.')) {
    const hop = hopAt(at, seg);
    if (!hop) break;
    if (hop.entry.isList) count++;
    if (!hop.next) break;
    at = hop.next;
  }
  return count;
};

/** The target a facet's fixed `where` is matched under — the array field for a
 *  collection, the field path for a leaf. Facets sharing a target must have
 *  prefix-free fixed `where`s (see {@link validateDecoration}). */
export const facetTarget = (scope: ViewAt, facet: Facet): string | undefined => {
  const resolved = resolvePath(scope, facet.path);
  if (!resolved) return undefined;
  return resolved.kind === 'collection' ? resolved.listPath : facet.path;
};
