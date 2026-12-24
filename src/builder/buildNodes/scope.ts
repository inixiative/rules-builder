import { readScopeRef } from '@inixiative/json-rules';
import { modelDecor } from '../../schema/decor';
import type { Decoration } from '../../schema/decoration';
import {
  type BuilderField,
  builderFieldAt,
  describeFieldPath,
  type SurfaceOptions,
  type ViewAt,
  visitOf,
} from '../../schema/surface';
import type { Ctx, Rec } from './context';

/** An array rule, and which of its two sub-conditions a scope's rules stand in. */
export type EnclosingArrayRule = { rule: Rec; key: 'condition' | 'filter' };

/** What a node sees: the visit it sits on, and the facets and fields its pickers draw from. On
 *  descent into an array node's elements, this swaps to the relation's own visit; the scopes it
 *  descended through stay reachable as `ancestors` (root first), and `enclosingArrayRule` is the
 *  one that opened this scope. */
export type Scope = {
  at: ViewAt;
  fields: BuilderField[];
  decoration?: Decoration;
  /** In a preset, where facets still name the fields but no node is shown as one. */
  isInPreset?: boolean;
  ancestors: Scope[];
  enclosingArrayRule?: EnclosingArrayRule;
};

/** Where a (possibly `$`-prefixed) field name resolves: the scope it names, the name within it, and
 *  the field that scope has under it. Undefined when the prefix reaches past the root. */
export const locateField = (name: string | undefined, scope: Scope) => {
  if (name === undefined) return undefined;
  const target = readScopeRef(name, [...scope.ancestors, scope]);
  if ('outOfBounds' in target) return undefined;
  const { scope: namedScope, path } = target;
  return { namedScope, name: path, field: namedScope.fields.find((f) => f.name === path) };
};

/** The field a name reads at a scope, offered there or not (`account.age`, `account["age"]`). None
 *  past a list, whose columns only an array rule reads. */
export const fieldNamed = (
  scope: Scope,
  name: string,
  opts: SurfaceOptions,
): BuilderField | undefined => {
  const offered = scope.fields.find((f) => f.name === name);
  if (offered) return offered;
  const hopsBefore = describeFieldPath(scope.at, name)?.hops.slice(0, -1);
  if (hopsBefore?.some(({ entry }) => entry.isList)) return undefined;
  return builderFieldAt(scope.at, name, opts);
};

export const modelLabel = (scope: Scope, ctx: Ctx): string | undefined => {
  const visit = visitOf(scope.at);
  return visit ? modelDecor(ctx.surfaceOpts.labels, visit.mapName, visit.model).label : undefined;
};

export const scopeLabel = (scope: Scope, ctx: Ctx): string =>
  modelLabel(scope, ctx) ?? visitOf(scope.at)?.model ?? scope.at.at;
