import { groupBy, last, partition } from 'es-toolkit';
import { isPathAtOrUnder } from '../../core/tree';
import { describeFieldPath, describeScopeFields, type ViewAt } from '../surface';
import { claimClauses } from './canonical';
import { facetId } from './facetId';
import {
  type BranchResolved,
  type CollectionResolved,
  hopsOf,
  isDirectCollection,
  resolvePath,
} from './facetPath';
import { whereConditions } from './identity';
import { isAdmittedAt } from './isAdmittedAt';
import { isPreset } from './preset';
import type { Facet } from './types';
import { ambiguousPresetViolations, presetViolations } from './validatePreset';

const typedValueViolations = (scope: ViewAt, facet: Facet): string[] => {
  const { path, typedValue, selectors } = facet;
  if (!typedValue) return [];
  const resolved = resolvePath(scope, path);
  if (!isDirectCollection(resolved))
    return [
      `facet '${path}' 'typedValue' applies only to single-hop collection facets with a direct element value field`,
    ];
  const columns = describeScopeFields(resolved.targetAt).filter((field) => !field.relation);
  const unknown = Object.entries(typedValue.types).filter(
    ([, column]) => !columns.some(({ name }) => name === column),
  );
  return [
    ...(selectors?.length ? [] : [`facet '${path}' 'typedValue' requires at least one selector`]),
    ...unknown.map(
      ([type, column]) =>
        `facet '${path}' 'typedValue' maps '${type}' to '${column}', which is not a value field of its elements`,
    ),
  ];
};

const innermost = (collection: CollectionResolved): CollectionResolved =>
  collection.inner ? innermost(collection.inner) : collection;

/** A branch's clauses name their fields from its own scope, a collection's from the elements. */
const clauseViolations = (
  scope: ViewAt,
  { path = '', where, selectors = [] }: Facet,
  resolved: BranchResolved | CollectionResolved,
): string[] => {
  const isBranch = resolved.kind === 'branch';
  const at = isBranch ? scope : innermost(resolved).targetAt;
  const isReadable = (field: string): boolean => {
    const end = last(describeFieldPath(at, field)?.hops ?? []);
    return end !== undefined && !end.relation && (!isBranch || isPathAtOrUnder(field, path));
  };
  const unreadable = selectors.filter(({ field }) => !isReadable(field));
  return [
    ...(where && !isAdmittedAt(at, where)
      ? [`facet '${path}' has a 'where' that is not a valid rule against the lens`]
      : []),
    ...unreadable.map(
      ({ field }) =>
        `facet '${path}' has a selector on '${field}', which is not a value field it can read`,
    ),
  ];
};

const pathFacetViolations = (scope: ViewAt, facet: Facet): string[] => {
  const { path, where, defaultWhere } = facet;
  const resolved = resolvePath(scope, path);
  if (!resolved) return [`facet '${path}' does not resolve against the lens`];
  const violations = typedValueViolations(scope, facet);
  if (resolved.kind === 'leaf' && (where || defaultWhere))
    violations.push(
      `leaf facet '${path}' cannot carry 'where'/'defaultWhere' — those are collection concepts`,
    );
  if (resolved.kind !== 'leaf') violations.push(...clauseViolations(scope, facet, resolved));
  const crossed = hopsOf(scope, path).filter(({ entry }) => entry.isList).length;
  if (defaultWhere && defaultWhere.length !== crossed)
    violations.push(
      `facet '${path}' has ${defaultWhere.length} traversal operator(s) but the path crosses ${crossed} array boundary(ies)`,
    );
  return violations;
};

const duplicateViolations = (facets: Facet[]): string[] => {
  const ids = facets.map(facetId);
  return ids.filter((id, i) => ids.indexOf(id) < i).map((id) => `duplicate facet id '${id}'`);
};

/** Facets on one target tell their rules apart by their `where`, so none may be part of another's.
 *  One without a `where` takes what the others leave, and collides with none. */
const collisionViolations = (target: string, facets: Facet[]): string[] =>
  facets.flatMap((facet, i) => {
    const where = whereConditions(facet.where);
    const other = facets.find(
      (candidate, j) => i !== j && claimClauses(where, whereConditions(candidate.where)),
    );
    if (!where.length || !other) return [];
    const [name, otherName] = [facet, other].map(({ label, ...rest }) => label ?? facetId(rest));
    return `facets on '${target}' collide: every 'where' clause of '${name}' is also one of '${otherName}' — a saved rule could be either`;
  });

/** What is wrong with the facets offered together at `scope`. */
export const validateFacetList = (scope: ViewAt, facets: Facet[]): string[] => {
  const targetOf = ({ path = '' }: Facet) => {
    const resolved = resolvePath(scope, path);
    return resolved?.kind === 'collection' ? resolved.listPath : path;
  };
  const [presets, pathFacets] = partition(facets, isPreset);
  const shown = pathFacets.filter(({ path }) => resolvePath(scope, path));
  return [
    ...facets.flatMap((facet) =>
      isPreset(facet) ? presetViolations(scope, facet) : pathFacetViolations(scope, facet),
    ),
    ...duplicateViolations([...presets, ...shown]),
    ...ambiguousPresetViolations(presets),
    ...Object.entries(groupBy(shown, targetOf)).flatMap(([target, group]) =>
      collisionViolations(target, group),
    ),
  ];
};
