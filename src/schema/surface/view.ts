import {
  type FieldMapEntry,
  type Lens,
  type LensNarrowing,
  walkLensPath,
} from '@inixiative/json-rules';
import type { PathHop } from '../decor';

/** One visit a view shows: the model it sits on and its fields as the lens exposes them
 *  there — a relation only where it is turned on. */
export type ViewVisit = { mapName: string; model: string; fields: Record<string, FieldMapEntry> };

/**
 * A narrowed lens as the builder reads it. `lens` is the gate: every rule is validated,
 * coerced and described against it, never against a projected surface (a surface is a bare
 * lens, which turns no relation on). `visit(at)` is the visit at a dotted path from the
 * anchor model (`User`, `User.orders`), `undefined` where the lens shows none — so a field
 * list read off a visit is exactly what the lens shows on that path.
 */
export type LensView = {
  lens: Lens | LensNarrowing;
  mapName: string;
  model: string;
  visit: (at: string) => ViewVisit | undefined;
};

/** A scope of a view: the visit at `at`, a key of `view.visit`. */
export type ViewAt = { view: LensView; at: string };

/** The anchor's scope. */
export const viewRoot = (view: LensView): ViewAt => ({ view, at: view.model });

/** The scope `path` (dotted relation names) below `scope`. */
export const viewAt = (scope: ViewAt, path: string): ViewAt =>
  path ? { view: scope.view, at: `${scope.at}.${path}` } : scope;

/** The visit a scope sits on, `undefined` where the lens shows none. */
export const visitOf = (scope: ViewAt): ViewVisit | undefined => scope.view.visit(scope.at);

/** The scope's dotted path below the lens anchor (`''` at the anchor): `User.orders` → `orders`. */
export const anchorPathOf = ({ view, at }: ViewAt): string => at.slice(view.model.length + 1);

/** The relation hops from the lens anchor down to `scope` (`[]` at the anchor). */
export const anchorHopsOf = (scope: ViewAt): readonly PathHop[] =>
  walkLensPath(scope.view.lens, anchorPathOf(scope)).hops;
