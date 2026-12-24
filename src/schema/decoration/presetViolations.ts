import { type AggregateRule, type Condition, readScopeRef } from '@inixiative/json-rules';
import { combinations, compact, isEqual, isSubsetWith } from 'es-toolkit';
import { isRawPick } from '../../core/nodes';
import { getNode, type RulePath } from '../../core/tree';
import { isOffered } from '../isOffered';
import { builderFieldAt, listElementsAt, type ViewAt, viewAt } from '../surface';
import { canonicalKey } from './canonical';
import { facetId } from './facetId';
import { isAdmittedAt } from './isAdmittedAt';
import { fillSlots, fillSlotsFrom, templateOf, variableSlots } from './preset';
import type { Facet } from './types';

const ruleAt = (template: Condition, path: RulePath) =>
  getNode(template, path) as Partial<AggregateRule>;

/** The scope of the elements a rule reads, named from those around it. A `Json` column's and a list of
 *  plain values' show no fields. */
const elementsOf = (
  { field = '' }: Partial<AggregateRule>,
  around: ViewAt[],
): ViewAt | undefined => {
  const named = readScopeRef(field, around);
  if ('outOfBounds' in named) return undefined;
  const { scope, path } = named;
  return listElementsAt(scope, path)?.elementsAt ?? viewAt(scope, path);
};

/** The values offered by the column the rule at `path` compares, its fetched ones included, which the
 *  lens does not know. `undefined` where it offers any. */
const offeredAt = (
  scope: ViewAt,
  template: Condition,
  path: RulePath,
): readonly string[] | undefined => {
  const scopes = path.reduce<ViewAt[]>(
    (around, segment, i) => {
      if (segment !== 'condition' && segment !== 'filter') return around;
      return around.concat(elementsOf(ruleAt(template, path.slice(0, i)), around) ?? []);
    },
    [scope],
  );
  const rule = ruleAt(template, path);
  if (rule.aggregate && !isRawPick(rule)) return undefined;
  const aggregated = rule.aggregate?.field;
  if (aggregated) {
    const elements = elementsOf(rule, scopes);
    return elements && builderFieldAt(elements, aggregated)?.enumValues;
  }
  const named = readScopeRef(rule.field ?? '', scopes);
  return 'scope' in named ? builderFieldAt(named.scope, named.path)?.enumValues : undefined;
};

export const nameOf = (facet: Facet): string => facet.label ?? facetId(facet);

/** What a variable compares with while another is checked: a value to come, which any rule takes. */
const OPEN = { bind: 'variable' };

/** What is wrong with one preset: it must be a rule the lens admits, and still be with the default
 *  and each option of each variable. */
export const presetViolations = (scope: ViewAt, preset: Facet): string[] => {
  const name = nameOf(preset);
  const violations: string[] = [];
  const carried = [preset.selectors?.length && 'selectors', preset.typedValue && 'typedValue'];
  for (const key of compact(carried))
    violations.push(`preset '${name}' cannot carry '${key}' — its editable slots are variables`);
  const template = templateOf(preset);
  const body = fillSlots(template, () => OPEN);
  if (!isAdmittedAt(scope, body))
    violations.push(`preset '${name}' is not a valid rule against the lens`);

  for (const { path, variable } of variableSlots(template)) {
    const offered = offeredAt(scope, template, path);
    const { field } = ruleAt(template, path);
    const isAllowed = (value: unknown): boolean => {
      const rule = fillSlots(template, (slot) => (isEqual(slot.path, path) ? { value } : OPEN));
      return isOffered(value, offered) && isAdmittedAt(scope, rule);
    };
    if (variable.default !== undefined && !isAllowed(variable.default))
      violations.push(
        `preset '${name}' default ${JSON.stringify(variable.default)} at '${field}' is not allowed by the lens`,
      );
    for (const option of variable.options ?? [])
      if (!isAllowed(option))
        violations.push(
          `preset '${name}' option ${JSON.stringify(option)} at '${field}' is not allowed by the lens`,
        );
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
  const rule = fillSlotsFrom(templateOf(one), templateOf(other));
  return canonicalKey(fillSlotsFrom(templateOf(other), rule)) === canonicalKey(rule);
};

export const ambiguousPresetViolations = (presets: Facet[]): string[] =>
  combinations(presets, 2)
    .filter(isAmbiguous)
    .map(
      ([one, other]) =>
        `presets '${nameOf(one)}' and '${nameOf(other)}' are ambiguous: one body, crossing variable slots — a saved rule would match both`,
    );
