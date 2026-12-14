import {
  type FieldKind,
  type FieldMapEntry,
  type Lens,
  type LensNarrowing,
  relationTargetOf,
} from '@inixiative/json-rules';
import { useMemo } from 'react';
import { type DecorationLabels, hopDecor, type PathHop } from './decor';
import {
  anchorHopsOf,
  anchorPathOf,
  createView,
  fieldKindOf,
  type ViewAt,
  viewAt,
  viewRoot,
  visitOf,
} from './surface';

/** One pickable value-location in a lens. `path` is dotted from the start model
 *  (e.g. `tier`, `account.industry`). The shared atom behind a rule's `field`
 *  (LHS) and `path` (RHS reference), and reusable downstream (permissions, email, the value
 *  editor). */
export type LensValueOption = {
  path: string;
  field: string;
  kind: FieldKind;
  label: string;
  isList: boolean;
  values?: readonly string[];
  /** A `Json` column has no declared sub-fields, but the kernel resolves a dotted
   *  sub-path into it (`check`/`toPrisma`/`toSql`). When set, a renderer may let the
   *  user append a freeform sub-path to `path` (e.g. `metadata` → `metadata.theme`). */
  acceptsSubPath?: boolean;
};

const leafOption = (
  name: string,
  entry: FieldMapEntry,
  path: string,
  label?: string,
): LensValueOption => {
  const kind = fieldKindOf(entry);
  return {
    path,
    field: name,
    kind,
    label: label ?? name,
    isList: entry.isList === true,
    values: entry.values,
    acceptsSubPath: kind === 'Json',
  };
};

/** A to-many relation reached on the way to a scope's flat values — a loop portal.
 *  `path` is dotted from the scope's start (e.g. `account.opportunities`); a consumer
 *  renders it as a loop entry point (`{{#each path as=binding}}`) and gets the surface
 *  inside the loop by calling {@link lensScopeSurface} again with `{ at: loop.at }` —
 *  the loop's dotted path from the lens anchor, so the nested scope is the visit the
 *  lens shows there. */
export type LensLoopOption = {
  path: string;
  /** The loop's dotted relation path from the lens anchor. */
  at: string;
  field: string;
  label: string;
  relation: { mapName: string; modelName: string };
};

/** One scope: the values usable as single tokens here, and the loops that open a
 *  nested scope. Every leaf below a loop lives in that nested scope, never here. */
export type LensScope = {
  values: LensValueOption[];
  loops: LensLoopOption[];
};

export type LensScopeSurfaceOptions = {
  /** Where the scope starts: a dotted relation path from the lens anchor — a loop's `at`.
   *  The anchor by default. */
  at?: string;
  /** Structured decoration labels (`paths` and `models`) — resolved by the same
   *  precedence as {@link describeScopeFields} and {@link describeFieldPath}. */
  labels?: DecorationLabels;
};

/**
 * Split what a lens shows at one scope into flat `values` and `loops`.
 *
 * The lens is the depth: the to-one relations it turns on are traversed — it ends every
 * path (model defaults grow a tree, each model at its nearest reach) — because every leaf below them is still a single value on the
 * scope's row. A to-many relation is not a value and is not traversed — it is emitted
 * in `loops`, and its own scope comes from calling this again with `{ at: loop.at }`.
 * Each visit reads what the lens shows on that path. A scalar list column stays a value
 * (`isList: true`). Pure.
 */
export const lensScopeSurface = (
  lensOrNarrowing: Lens | LensNarrowing,
  opts: LensScopeSurfaceOptions = {},
): LensScope => {
  const start = viewAt(viewRoot(createView(lensOrNarrowing)), opts.at ?? '');
  const values: LensValueOption[] = [];
  const loops: LensLoopOption[] = [];

  const anchorHops: PathHop[] | undefined = opts.labels ? [...anchorHopsOf(start)] : undefined;

  const walk = (scope: ViewAt, relativePrefix: string): void => {
    const visit = visitOf(scope);
    if (!visit) return;
    const scopeAnchorPath = anchorPathOf(scope);

    for (const [name, entry] of Object.entries(visit.fields)) {
      const path = relativePrefix ? `${relativePrefix}.${name}` : name;
      const relation = relationTargetOf(entry, visit.mapName) ?? undefined;
      if (anchorHops) {
        anchorHops.push({ mapName: visit.mapName, model: visit.model, field: name });
      }
      if (relation) {
        if (entry.isList === true) {
          const anchorPath = scopeAnchorPath ? `${scopeAnchorPath}.${name}` : name;
          const label =
            anchorHops && opts.labels
              ? hopDecor(opts.labels, anchorHops, anchorHops.length - 1, relation).label
              : undefined;
          loops.push({
            path,
            at: anchorPath,
            field: name,
            label: label ?? name,
            relation,
          });
        } else {
          walk(viewAt(scope, name), path);
        }
      } else {
        const label =
          anchorHops && opts.labels
            ? hopDecor(opts.labels, anchorHops, anchorHops.length - 1).label
            : undefined;
        values.push(leafOption(name, entry, path, label));
      }
      if (anchorHops) anchorHops.pop();
    }
  };

  walk(start, '');
  return { values, loops };
};

/** Memoized hook form of {@link lensScopeSurface}. */
export const useLensScopeSurface = (
  lensOrNarrowing: Lens | LensNarrowing,
  opts: LensScopeSurfaceOptions = {},
): LensScope =>
  // biome-ignore lint/correctness/useExhaustiveDependencies: depend on option fields, not opts identity, so inline literals don't re-run the walk
  useMemo(() => lensScopeSurface(lensOrNarrowing, opts), [lensOrNarrowing, opts.at, opts.labels]);
