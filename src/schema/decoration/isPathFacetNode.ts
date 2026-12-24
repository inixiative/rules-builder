import { type Condition, mapCondition, readScopeRef } from '@inixiative/json-rules';
import { compact } from 'es-toolkit';
import { isAggregateNode, isArrayNode } from '../../builder/nodes';
import { groupChildren, isPathAtOrUnder } from '../../core/tree';
import type { ViewAt } from '../surface';
import { claimClauses } from './canonical';
import { blockOf, conjoinedClauses, whereConditions } from './clauses';
import { scopedFacetId } from './facetId';
import { facetParts } from './facetParts';
import { type CollectionResolved, resolvePath } from './facetPath';
import { valueColumns } from './typedValue';
import type { Facet } from './types';

const fieldOf = (rule: Condition): string | undefined => {
  const { field } = (rule ?? {}) as { field?: unknown };
  return typeof field === 'string' ? field : undefined;
};

/** The fields of the rules in a node's groups and `if`s, at any depth, without what those rules ask
 *  of a list's elements. A load moves a rule from one group to another, never out of them, so what is
 *  asked of these has one answer before it and after. */
const fieldsIn = (node: Condition): string[] => {
  const fields: string[] = [];
  mapCondition(node, {
    below: () => false,
    after: (rule) => {
      if (typeof rule.field === 'string') fields.push(rule.field);
      return rule as Condition;
    },
  });
  return fields;
};

/** A branch is a group whose rules, beside the fixed `where`, are on the branch's fields or on those
 *  of a scope around it (`$$.name`), which is what its pickers offer. */
const isBranchNode = (scope: ViewAt, facet: Facet, prefix: string, node: Condition): boolean => {
  const where = whereConditions(facet.where);
  const clauses = conjoinedClauses(node);
  const rows = where.length ? claimClauses(where, clauses)?.rest : groupChildren(node);
  if (!rows) return false;

  const isOwn = (field: string) => {
    const named = readScopeRef(field, [scope]);
    return 'path' in named && named.path.startsWith(`${prefix}.`);
  };
  const isFromAround = (field: string) => 'outOfBounds' in readScopeRef(field, [scope]);
  const fields = rows.flatMap(fieldsIn);
  if (!fields.every((field) => isOwn(field) || isFromAround(field))) return false;
  if (where.length) return true;

  const wasThis = (node as { __facetId?: unknown }).__facetId === scopedFacetId(scope, facet);
  if (wasThis) return fields.length > 0;
  // One that holds only groups may be a plain group around facets.
  const isPicked = facetParts(facet, clauses).selectorClauses.length > 0;
  return isPicked || compact(rows.map(fieldOf)).some(isOwn);
};

/** Whether what a rule over a list asks of the elements is on one of `columns`. */
const readsAnyOf = (node: Condition, columns: string[]): boolean => {
  const block = blockOf(node);
  const reads = (field: string) => columns.some((column) => isPathAtOrUnder(field, column));
  return block !== node && fieldsIn(block).some(reads);
};

/** Without a fixed `where`, a rule over the list is the facet if it reads the facet's value or a
 *  selector's field. A facet that is the whole list is any rule over it. */
const isCollectionNode = (
  facet: Facet,
  { listPath, elementLeaf, inner }: CollectionResolved,
  node: Condition,
): boolean => {
  if (fieldOf(node) !== listPath || inner) return false;
  const where = whereConditions(facet.where);
  if (where.length) return claimClauses(where, conjoinedClauses(blockOf(node))) !== undefined;
  if (!elementLeaf) return true;
  const selected = (facet.selectors ?? []).map(({ field }) => field);
  return readsAnyOf(node, [...valueColumns(facet, elementLeaf), ...selected]);
};

/** Whether a node is what a path facet stands for. An aggregate is none, though it may be over the
 *  same list. */
export const isPathFacetNode = (scope: ViewAt, facet: Facet, node: Condition): boolean => {
  const resolved = resolvePath(scope, facet.path);
  if (!resolved || isAggregateNode(node)) return false;
  if (resolved.kind === 'branch') return isBranchNode(scope, facet, resolved.prefix, node);
  if (resolved.kind === 'collection') return isCollectionNode(facet, resolved, node);
  return fieldOf(node) === resolved.path && !isArrayNode(node);
};

/** Whether a rule over a list reads the value of the facet itself, not only a selector's field. */
export const readsFacetValue = (scope: ViewAt, facet: Facet, node: Condition): boolean => {
  const resolved = resolvePath(scope, facet.path);
  if (resolved?.kind !== 'collection' || !resolved.elementLeaf) return false;
  return readsAnyOf(node, valueColumns(facet, resolved.elementLeaf));
};
