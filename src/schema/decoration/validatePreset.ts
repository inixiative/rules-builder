import { type Condition, validateRuleInLens } from '@inixiative/json-rules';
import { combinations, isEqual, isSubsetWith } from 'es-toolkit';
import { getNode, type RulePath } from '../../core/tree';
import { anchorPathOf, listRelationScopeAt, type ViewAt, viewRoot } from '../surface';
import { canonicalKey } from './canonical';
import { columnAt } from './columnAt';
import { facetId } from './facetId';
import { resolvePath } from './facetPath';
import { fillSlots, maskAt, presetSeed, templateOf, variableSlots } from './preset';
import type { Facet } from './types';

type RuleAt = { field?: string; aggregate?: unknown };

/** `rule` as the engine meets it at `path`: inside one array rule per list on the way there. */
const encloseAt = (from: ViewAt, path: string | undefined, rule: Condition): Condition => {
  const list = resolvePath(from, path);
  if (list?.kind !== 'collection') return rule;
  const condition = encloseAt(list.targetAt, list.elementLeaf, rule);
  return { field: list.listPath, arrayOperator: 'any', condition };
};

const isAdmittedAt = (scope: ViewAt, rule: Condition): boolean =>
  validateRuleInLens(encloseAt(viewRoot(scope.view), anchorPathOf(scope), rule), scope.view.lens)
    .ok;

/** The values the field of the rule at `path` offers where that rule stands, its fetched ones
 *  included, which the lens does not know. `undefined` where it offers any. */
const offeredAt = (
  scope: ViewAt,
  template: Condition,
  path: RulePath,
): readonly string[] | undefined => {
  const at = path.reduce<ViewAt | undefined>((outer, segment, i) => {
    if (segment !== 'condition' && segment !== 'filter') return outer;
    const { field } = getNode(template, path.slice(0, i)) as RuleAt;
    return outer && listRelationScopeAt(outer, field)?.at;
  }, scope);
  const { field, aggregate } = getNode(template, path) as RuleAt;
  return at && field && aggregate === undefined ? columnAt(at, field)?.enumValues : undefined;
};

const nameOf = (preset: Facet): string => preset.label ?? facetId(preset);

/** What is wrong with one preset: it must be a rule the lens admits as it is inserted, and with each
 *  option of each variable. */
export const presetViolations = (scope: ViewAt, preset: Facet): string[] => {
  const name = nameOf(preset);
  const violations: string[] = [];
  if (preset.selectors?.length)
    violations.push(`preset '${name}' cannot carry 'selectors' — its editable slots are variables`);
  if (preset.typedValue)
    violations.push(
      `preset '${name}' cannot carry 'typedValue' — 'typedValue' applies only to single-hop collection facets`,
    );
  if (!isAdmittedAt(scope, presetSeed(preset)))
    violations.push(`preset '${name}' is not a valid rule against the lens`);

  const template = templateOf(preset);
  for (const { path, variable } of variableSlots(template)) {
    const offered = offeredAt(scope, template, path);
    for (const option of variable.options ?? []) {
      const rule = fillSlots(template, (slot) =>
        isEqual(slot.path, path) ? { value: option } : {},
      );
      const isOffered = !offered || typeof option !== 'string' || offered.includes(option);
      if (isOffered && isAdmittedAt(scope, rule)) continue;
      const { field } = getNode(template, path) as RuleAt;
      violations.push(
        `preset '${name}' option ${JSON.stringify(option)} at '${field}' is not allowed by the lens`,
      );
    }
  }
  return violations;
};

/** Whether a saved rule could be either preset with nothing to choose by: they are one rule but for
 *  their variables, and each has one where the other is fixed. Where one has all of the other's,
 *  the one with fewer is the closer match. */
const isAmbiguous = ([one, other]: Facet[]): boolean => {
  const [paths, otherPaths] = [one, other].map((preset) =>
    variableSlots(templateOf(preset)).map(({ path }) => path),
  );
  if (isSubsetWith(paths, otherPaths, isEqual) || isSubsetWith(otherPaths, paths, isEqual))
    return false;
  const either = [...paths, ...otherPaths];
  const [body, otherBody] = [one, other].map((preset) => maskAt(templateOf(preset), either));
  return canonicalKey(body) === canonicalKey(otherBody);
};

export const ambiguousPresetViolations = (presets: Facet[]): string[] =>
  combinations(presets, 2)
    .filter(isAmbiguous)
    .map(
      ([one, other]) =>
        `presets '${nameOf(one)}' and '${nameOf(other)}' are ambiguous: one body, crossing variable slots — a saved rule would match both`,
    );
