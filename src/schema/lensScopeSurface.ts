import type { FieldKind, Lens, LensNarrowing } from '@inixiative/json-rules';
import { useMemo } from 'react';
import type { DecorationLabels } from './decor';
import { anchorPathOf, createView, describeRowFields, viewAt, viewRoot } from './surface';

/** One pickable value-location in a lens. `path` is dotted from the start model
 *  (e.g. `tier`, `account.industry`). A value reads one value on the scope's row (a scalar list
 *  column stays a value with `isList: true`). The shared atom behind a rule's `field` (LHS) and
 *  `path` (RHS reference), and reusable downstream (permissions, email, the value editor). */
export type LensValueOption = {
  path: string;
  field: string;
  kind: FieldKind;
  label: string;
  isList: boolean;
  enumValues?: readonly string[];
  /** A `Json` column has no declared sub-fields, but the kernel resolves a dotted
   *  sub-path into it (`check`/`toPrisma`/`toSql`). When set, a renderer may let the
   *  user append a freeform sub-path to `path` (e.g. `metadata` → `metadata.theme`). */
  acceptsSubPath?: boolean;
};

/** A to-many relation reached on the way to a scope's flat values — an array of rows with a scope
 *  of its own. `path` is dotted from the scope's start (e.g. `account.opportunities`); a consumer
 *  renders it as an iteration entry point (`{{#each path as=binding}}`) and gets the surface
 *  inside the array by calling {@link lensScopeSurface} again with `{ at: array.at }` —
 *  the array's dotted path from the lens anchor, so the nested scope is the visit the
 *  lens shows there. */
export type LensArrayOption = {
  path: string;
  /** The array's dotted relation path from the lens anchor. */
  at: string;
  field: string;
  label: string;
  relation: { mapName: string; modelName: string };
};

/** One scope: the values usable as single tokens here, and the arrays that open a
 *  nested scope. Every leaf below an array lives in that nested scope, never here. */
export type LensScope = {
  values: LensValueOption[];
  arrays: LensArrayOption[];
};

export type LensScopeSurfaceOptions = {
  /** Where the scope starts: a dotted relation path from the lens anchor — an array's `at`.
   *  The anchor by default. */
  at?: string;
  /** Structured decoration labels (`paths` and `models`) — resolved by the same
   *  precedence as {@link describeScopeFields} and {@link describeFieldPath}. */
  labels?: DecorationLabels;
};

/**
 * Split what a lens shows at one scope into flat `values` and `arrays`.
 *
 * The lens is the depth: the to-one relations it turns on are traversed — it ends every
 * path (model defaults grow a tree, each model at its nearest reach) — because every leaf
 * below them is still a single value on the scope's row. A to-many relation is not a value and is
 * not traversed — it is emitted in `arrays`, and its own scope comes from calling this again with
 * `{ at: array.at }`. Each visit reads what the lens shows on that path. A scalar list column
 * stays a value (`isList: true`). Pure.
 */
export const lensScopeSurface = (
  lensOrNarrowing: Lens | LensNarrowing,
  opts: LensScopeSurfaceOptions = {},
): LensScope => {
  const start = viewAt(viewRoot(createView(lensOrNarrowing)), opts.at ?? '');
  const values: LensValueOption[] = [];
  const arrays: LensArrayOption[] = [];
  for (const { path, field } of describeRowFields(start, { labels: opts.labels })) {
    const { name, label, relation, kind, isList, enumValues, acceptsSubPath } = field;
    if (relation) {
      arrays.push({ path, at: anchorPathOf(viewAt(start, path)), field: name, label, relation });
      continue;
    }
    values.push({ path, field: name, kind, label, isList, enumValues, acceptsSubPath });
  }
  return { values, arrays };
};

/** Memoized hook form of {@link lensScopeSurface}. */
export const useLensScopeSurface = (
  lensOrNarrowing: Lens | LensNarrowing,
  opts: LensScopeSurfaceOptions = {},
): LensScope =>
  // biome-ignore lint/correctness/useExhaustiveDependencies: depend on option fields, not opts identity, so inline literals don't re-run the walk
  useMemo(() => lensScopeSurface(lensOrNarrowing, opts), [lensOrNarrowing, opts.at, opts.labels]);
