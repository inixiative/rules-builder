import type { ArrayOperator, Condition, FieldKind } from '@inixiative/json-rules';
import { ruleForField } from '../../builder/nodes';
import {
  type BuilderField,
  describeScopeFields,
  operatorsForKind,
  type SurfaceOptions,
  type ViewAt,
} from '../surface';
import { branchFields } from './branchFields';
import { type BranchResolved, hopAt, pathHasList } from './facetPath';
import { whereConditions } from './identity';
import type { Facet } from './types';

export const branchSeed = (
  facet: Facet,
  resolved: BranchResolved,
  opts: SurfaceOptions,
): Condition => {
  const [first] = branchFields(resolved.targetAt, resolved.prefix, opts);
  // `defaultWhere` is array-only (see its doc) — a branch takes only its fixed
  // identity `where` plus a first blank leaf, the leaf in its own rows group
  // (the canonical facet shape: identity outside every user control).
  const identity = whereConditions(facet.where);
  const rows = first ? [ruleForField(first)] : [];
  return { all: identity.length ? [...identity, { all: rows }] : rows } as Condition;
};

/** The value rule at the end of a to-one-only path within an element model. */
const leafRuleAt = (
  scope: ViewAt,
  segments: string[],
  kind: FieldKind | undefined,
  opts: SurfaceOptions,
): Condition | null => {
  let at = scope;
  for (let i = 0; i < segments.length - 1; i++) {
    const next = hopAt(at, segments[i])?.next;
    if (!next) return null;
    at = next;
  }
  const found = describeScopeFields(at, opts).find((f) => f.name === segments[segments.length - 1]);
  if (!found) return null;
  const leaf: BuilderField = {
    ...found,
    name: segments.join('.'),
    ...(kind ? { kind, operators: operatorsForKind(kind, opts.targets, opts.positive) } : {}),
  };
  return ruleForField(leaf);
};

/**
 * Build the array-node structure for a collection path. Every array boundary the
 * path crosses becomes an array node whose operator is the next entry of `ops`
 * (defaulting to `any`) — one operator per traversal. The `where` and value leaf
 * sit at the innermost element, the model the path travels to. So
 * `orders.customFields.value` with `where key=nps` and `ops [any, any]` seeds
 * `orders any ( customFields any ( key=nps AND value ) )`.
 */
const buildCollection = (
  scope: ViewAt,
  segments: string[],
  ops: ArrayOperator[],
  opIndex: { i: number },
  where: Condition | undefined,
  kind: FieldKind | undefined,
  opts: SurfaceOptions,
): Condition | null => {
  let at = scope;
  for (let i = 0; i < segments.length; i++) {
    const hop = hopAt(at, segments[i]);
    if (!hop) return null;
    if (hop.entry.isList) {
      const target = hop.next;
      if (!target) return null;
      const listField = segments.slice(0, i + 1).join('.');
      const rest = segments.slice(i + 1);
      const op = ops[opIndex.i++] ?? 'any';
      if (pathHasList(target, rest)) {
        const inner = buildCollection(target, rest, ops, opIndex, where, kind, opts);
        return {
          field: listField,
          arrayOperator: op,
          condition: { all: inner ? [inner] : [] },
        } as Condition;
      }
      const leaf = rest.length ? leafRuleAt(target, rest, kind, opts) : null;
      const identity = whereConditions(where);
      // Canonical facet shape: the user's rows live in their own group from birth —
      // the identity is a sibling, structurally outside every user control, so no
      // toggle can ever absorb it.
      return {
        field: listField,
        arrayOperator: op,
        condition: {
          all: identity.length ? [...identity, { all: leaf ? [leaf] : [] }] : leaf ? [leaf] : [],
        },
      } as Condition;
    }
    if (!hop.next) return null;
    at = hop.next;
  }
  return null;
};

export const collectionSeed = (scope: ViewAt, facet: Facet, opts: SurfaceOptions): Condition =>
  buildCollection(
    scope,
    (facet.path ?? '').split('.'),
    facet.defaultWhere ?? [],
    { i: 0 },
    facet.where,
    facet.kind,
    opts,
  ) ??
  ({
    field: facet.path,
    arrayOperator: facet.defaultWhere?.[0] ?? 'any',
    condition: { all: [] },
  } as Condition);
