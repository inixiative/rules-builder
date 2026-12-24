import type { Condition } from '@inixiative/json-rules';
import { combinations, isEqual, isSubsetWith } from 'es-toolkit';
import { getNode, type RulePath } from '../../core/tree';
import type { ViewAt } from '../surface';
import { canonicalKey } from './canonical';
import { columnAt } from './columnAt';
import { facetId } from './facetId';
import { isAdmittedAt } from './isAdmittedAt';
import { fillSlots, fillVariables, presetSeed, templateOf, variableSlots } from './preset';
import type { Facet } from './types';

const ruleAt = (template: Condition, path: RulePath) =>
  getNode(template, path) as { field?: string; aggregate?: unknown };

/** The values the field of the rule at `path` offers where that rule stands, its fetched ones
 *  included, which the lens does not know. `undefined` where it offers any. */
const offeredAt = (
  scope: ViewAt,
  template: Condition,
  path: RulePath,
): readonly string[] | undefined => {
  const lists = path.flatMap((segment, i) =>
    segment === 'condition' || segment === 'filter' ? ruleAt(template, path.slice(0, i)).field : [],
  );
  const { field, aggregate } = ruleAt(template, path);
  if (aggregate !== undefined) return undefined;
  return columnAt(scope, [...lists, field].join('.'))?.enumValues;
};

export const nameOf = (facet: Facet): string => facet.label ?? facetId(facet);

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
      const { field } = ruleAt(template, path);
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
  const rule = fillVariables(templateOf(one), templateOf(other));
  return canonicalKey(fillVariables(templateOf(other), rule)) === canonicalKey(rule);
};

export const ambiguousPresetViolations = (presets: Facet[]): string[] =>
  combinations(presets, 2)
    .filter(isAmbiguous)
    .map(
      ([one, other]) =>
        `presets '${nameOf(one)}' and '${nameOf(other)}' are ambiguous: one body, crossing variable slots — a saved rule would match both`,
    );
