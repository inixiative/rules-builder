import { type Condition, readScopeRef } from '@inixiative/json-rules';
import { modelDecor } from '../../schema/decor';
import type { Decoration } from '../../schema/decoration';
import { type BuilderField, type ViewAt, visitOf } from '../../schema/surface';
import type { Ctx } from './context';
import type { PickOption, ScopeOption } from './controls';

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

export type Located = { frame: Scope; name: string; prefix: string };

/** Where a (possibly `$`-prefixed) field name resolves: the scope it names and the
 *  name within it. Undefined when the prefix reaches past the root. */
export const locate = (name: string, scope: Scope): Located | undefined => {
  const target = readScopeRef(name, [...scope.ancestors, scope]);
  if ('outOfBounds' in target) return undefined;
  return {
    frame: target.scope,
    name: target.path,
    prefix: name.slice(0, name.length - target.path.length),
  };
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

export const prefixedOptions = (fields: BuilderField[], prefix: string): PickOption[] =>
  fields.map((f) => ({ value: `${prefix}${f.name}`, label: f.label, icon: f.icon }));

/** Enclosing scopes a prefixed `field` may name, nearest first. A hoisted facet
 *  seeds a whole bare-field node, so it is never offered under a prefix. */
export const enclosingScopes = (scope: Scope, ctx: Ctx): ScopeOption[] | undefined => {
  if (scope.ancestors.length === 0) return undefined;
  return [...scope.ancestors].reverse().map((frame, i) => {
    const prefix = `${'$'.repeat(i + 2)}.`;
    const fields = selectableFields(frame.fields).filter((f) => !f.seed);
    return { prefix, label: scopeLabel(frame, ctx), options: prefixedOptions(fields, prefix) };
  });
};

/** The declared type a field carries in its frame's visit (an enum's type name). */
export const entryType = (frame: Scope, name: string): string | undefined => {
  const visit = visitOf(frame.at);
  return visit && Object.hasOwn(visit.fields, name) ? visit.fields[name].type : undefined;
};

/** Scalars, enums, json, and list relations are directly rule-able; a to-one
 *  relation is not (you traverse it via a dotted path or its own array node). */
export const selectableFields = (fields: BuilderField[]): BuilderField[] =>
  fields.filter((f) => f.selectable !== false && (f.isList || !f.relation));
