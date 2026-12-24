import { type Condition, readScopeRef } from '@inixiative/json-rules';
import { modelDecor } from '../../schema/decor';
import type { Decoration } from '../../schema/decoration';
import { type BuilderField, type ViewAt, visitOf } from '../../schema/surface';
import type { Ctx } from './context';

/** What a node sees: the visit it sits on + its selectable fields. On descent into an
 *  array node's elements, this swaps to the relation's own visit (the fields the lens
 *  shows on that path); the scopes it descended through stay reachable as `ancestors`
 *  (root first), and `via` names the array field that opened this scope. */
export type Scope = {
  at: ViewAt;
  fields: BuilderField[];
  decoration?: Decoration;
  ancestors: Scope[];
  via?: string;
};

/** Where a (possibly `$`-prefixed) field name resolves: the scope it names, the name within it, and
 *  the field that scope has under it. Undefined when the prefix reaches past the root. */
export const locate = (name: string | undefined, scope: Scope) => {
  if (name === undefined) return undefined;
  const target = readScopeRef(name, [...scope.ancestors, scope]);
  if ('outOfBounds' in target) return undefined;
  const { scope: frame, path } = target;
  return { frame, name: path, field: frame.fields.find((f) => f.name === path) };
};

/** The node as the engine will meet it: wrapped in the array rules that descended
 *  to this scope, so the lens gate resolves scope refs against the same stack. */
export const enclose = (scope: Scope, node: Condition): Condition => {
  let out = node;
  for (let s: Scope | undefined = scope; s?.via; s = s.ancestors[s.ancestors.length - 1]) {
    out = { field: s.via, arrayOperator: 'any', condition: out } as Condition;
  }
  return out;
};

export const rootLabel = (scope: Scope, ctx: Ctx): string | undefined => {
  const visit = visitOf(scope.at);
  return visit ? modelDecor(ctx.surfaceOpts.labels, visit.mapName, visit.model).label : undefined;
};

export const scopeLabel = (scope: Scope, ctx: Ctx): string =>
  rootLabel(scope, ctx) ?? visitOf(scope.at)?.model ?? scope.at.at;
