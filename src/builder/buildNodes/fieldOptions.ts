import { arrayOperators, type BuilderField, describeFieldPath } from '../../schema/surface';
import { withNamedOption } from '../withNamedOption';
import type { Ctx } from './context';
import type { PickOption, ScopeOption } from './controls';
import type { NodeSite } from './nodeSite';
import { locateField, type Scope, scopeLabel } from './scope';

/** Scalars, enums, json, and list relations are directly rule-able; a to-one
 *  relation is not (you traverse it via a dotted path or its own array node). A list
 *  starts an array rule, so it is where one has an operator to offer; a facet's rule is in its
 *  seed, and is on a related list. */
export const isRuleable = (f: BuilderField, { surfaceOpts }: Ctx): boolean =>
  f.selectable !== false &&
  (f.isList ? (f.seed ? arrayOperators(surfaceOpts) : f.operators.array).length > 0 : !f.relation);

export const fieldOptions = (fields: BuilderField[], prefix = ''): PickOption[] =>
  fields.map((f) => ({ value: `${prefix}${f.name}`, label: f.label, icon: f.icon }));

/** The scopes a `$`-prefixed name may read, the current row's first, each with the fields `offers`
 *  keeps there. */
export const scopeOptions = (
  scope: Scope,
  ctx: Ctx,
  offers: (field: BuilderField, namedScope: Scope, prefix: string) => boolean,
): ScopeOption[] =>
  [scope, ...[...scope.ancestors].reverse()].map((namedScope, i) => {
    const prefix = `${'$'.repeat(i + 1)}.`;
    const fields = namedScope.fields.filter((f) => offers(f, namedScope, prefix));
    return { prefix, label: scopeLabel(namedScope, ctx), options: fieldOptions(fields, prefix) };
  });

/** What the decoration calls the column `name` ends on, where no picker entry says it. */
const columnLabel = (name: string | undefined, { scope, ctx }: NodeSite): string | undefined => {
  const located = locateField(name, scope);
  if (!located) return undefined;
  const { namedScope } = located;
  return describeFieldPath(namedScope.at, located.name, ctx.surfaceOpts.labels)?.hops.at(-1)?.label;
};

/** What a rule on `name` may move to: a field of its own scope, or a prefixed one of an enclosing
 *  scope, nearest first. A hoisted facet seeds a whole bare-field node, so it is never offered
 *  under a prefix. */
export const fieldChoices = (
  site: NodeSite,
  name: string | undefined,
): { options: PickOption[]; scopes?: ScopeOption[] } => {
  const { scope, ctx } = site;
  const fields = scope.fields.filter(
    (f) => isRuleable(f, ctx) || (f.name === name && f.selectable !== false),
  );
  const scopes = scope.ancestors.length
    ? scopeOptions(scope, ctx, (f) => isRuleable(f, ctx) && !f.seed).slice(1)
    : undefined;
  const options = fieldOptions(fields);
  const offered = [options, ...(scopes ?? []).map((enclosing) => enclosing.options)].flat();
  return { options: withNamedOption(options, name, offered, columnLabel(name, site)), scopes };
};
