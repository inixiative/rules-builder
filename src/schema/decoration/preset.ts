import type { Condition } from '@inixiative/json-rules';
import { omit } from 'es-toolkit';
import {
  getNode,
  groupChildren,
  normalizeGroups,
  type RulePath,
  SUB_CONDITION_KEYS,
  setNode,
} from '../../core/tree';
import { valueSourceOf, withValueSource } from '../../core/valueSource';
import type { Facet, FacetCondition, Variable } from './types';

/** A preset facet aliases a whole pre-authored condition (atomic; no pickers). */
export const isPreset = (facet: Facet): boolean => facet.condition !== undefined;

export type VariableSlot = { path: RulePath; variable: Variable };

/** A preset's condition in the builder's own shape, which slot paths address. */
export const templateOf = (facet: Facet): Condition =>
  normalizeGroups(facet.condition as Condition);

/** Each rule of a preset that leaves its value to the user, by its path ({@link getNode}) in the
 *  builder's shape, depth first. */
export const variableSlots = (template: FacetCondition): VariableSlot[] => {
  const slots: VariableSlot[] = [];
  const walk = (node: unknown, path: RulePath) => {
    if (!node || typeof node !== 'object' || Array.isArray(node)) return;
    const rec = node as Record<string, unknown>;
    if (rec.variable !== undefined) slots.push({ path, variable: rec.variable as Variable });
    for (const [i, child] of (groupChildren(node as Condition) ?? []).entries())
      walk(child, [...path, i]);
    for (const key of SUB_CONDITION_KEYS) walk(rec[key], [...path, key]);
  };
  walk(normalizeGroups(template as Condition), []);
  return slots;
};

const withoutVariable = (rule: Condition | undefined): Record<string, unknown> =>
  omit(rule as Record<string, unknown>, ['variable']);

/** The template with each variable replaced by the value source `sourceOf` gives, or by none, which
 *  leaves the rule as a new one is: blank, and not to be saved until it is filled. */
export const fillSlots = (
  template: Condition,
  sourceOf: (slot: VariableSlot) => Record<string, unknown>,
): Condition =>
  variableSlots(template).reduce<Condition>(
    (filled, slot) =>
      setNode(filled, slot.path, {
        ...withoutVariable(getNode(filled, slot.path)),
        ...sourceOf(slot),
      } as Condition),
    template,
  );

/** The template with neither variables nor value sources at `paths`: what two presets with
 *  variables there are compared on. */
export const maskAt = (template: Condition, paths: RulePath[]): Condition =>
  paths.reduce<Condition>((masked, path) => {
    const rule = getNode(masked, path);
    if (!rule || typeof rule !== 'object') return masked;
    return setNode(masked, path, withValueSource(withoutVariable(rule), {}) as Condition);
  }, template);

/** The condition a preset inserts: each variable at its default. */
export const presetSeed = (facet: Facet): Condition =>
  fillSlots(templateOf(facet), ({ variable }) =>
    variable.default === undefined ? {} : { value: variable.default },
  );

/** The template with each variable given what `node` compares with there, so that a node is the
 *  preset exactly when the two are then equal. */
export const fillVariables = (template: Condition, node: Condition): Condition => {
  const shaped = normalizeGroups(node);
  return fillSlots(template, ({ path }) =>
    valueSourceOf((getNode(shaped, path) ?? {}) as Record<string, unknown>),
  );
};
