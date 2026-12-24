import type { Condition } from '@inixiative/json-rules';
import { getNode, groupChildren, normalizeGroups, type RulePath, setNode } from '../../core/tree';
import { valueSourceOf, withValueSource } from '../../core/valueSource';
import type { Facet, FacetCondition, Variable } from './types';

/** A preset facet aliases a whole pre-authored condition (atomic; no pickers). */
export const isPreset = (facet: Facet): boolean => facet.condition !== undefined;

export type VariableSlot = { path: RulePath; variable: Variable };

/** A template in the builder's own shape ({@link normalizeGroups}) — the shape
 *  slot paths address, ids fold, and recognition compares. */
export const templateOf = (facet: Facet): Condition =>
  normalizeGroups(facet.condition as Condition);

/** Every variable slot in a preset template, by builder path (the same `RulePath`
 *  `getNode` / `setNode` address the built tree with, on the builder's shape —
 *  {@link normalizeGroups}) — a slot sits ON the leaf or aggregate rule that
 *  carries `variable`. Template order, depth-first. */
export const variableSlots = (template: FacetCondition): VariableSlot[] => {
  const out: VariableSlot[] = [];
  const walk = (node: unknown, path: RulePath) => {
    if (!node || typeof node !== 'object' || Array.isArray(node)) return;
    const rec = node as Record<string, unknown>;
    if (rec.variable !== undefined) out.push({ path, variable: rec.variable as Variable });
    const kids = groupChildren(node as Condition);
    if (kids) for (const [i, kid] of kids.entries()) walk(kid, [...path, i]);
    for (const key of ['condition', 'filter', 'if', 'then', 'else'] as const)
      if (rec[key] !== undefined) walk(rec[key], [...path, key]);
  };
  walk(normalizeGroups(template as Condition), []);
  return out;
};

/** The template with each slot's `variable` replaced by `replacement(slot)` —
 *  the value-source key(s) that stand in for it, or nothing (an open slot). */
export const mapSlots = (
  template: Condition,
  slots: VariableSlot[],
  replacement: (slot: VariableSlot) => Record<string, unknown>,
): Condition =>
  slots.reduce<Condition>((acc, slot) => {
    const { variable: _v, ...rest } = getNode(acc, slot.path) as Record<string, unknown>;
    return setNode(acc, slot.path, { ...rest, ...replacement(slot) } as Condition);
  }, template);

/** The template with its slot AND value-source keys blanked at `paths` — what is
 *  left is the body two presets are compared on. A path the template has no node
 *  at is left alone (the bodies then differ structurally anyway). */
export const maskAt = (template: Condition, paths: RulePath[]): Condition =>
  paths.reduce<Condition>((acc, path) => {
    const at = getNode(acc, path);
    if (!at || typeof at !== 'object') return acc;
    const { variable: _variable, ...rest } = at as Record<string, unknown>;
    return setNode(acc, path, withValueSource(rest, {}) as Condition);
  }, template);

/** The condition a preset inserts: every slot filled with its default; an open
 *  slot inserts with no value source at all — the tree state a freshly added
 *  leaf has, so the save gate blocks until the user fills it. */
export const presetSeed = (facet: Facet): Condition => {
  const template = templateOf(facet);
  return mapSlots(template, variableSlots(template), ({ variable }) =>
    variable.default !== undefined ? { value: variable.default } : {},
  );
};

/** The template with each slot taking whatever value source `node` has at that
 *  position — so comparing the result to `node` asks "equal everywhere but the
 *  slots?". A slot the node hasn't filled stays open on both sides. Both sides
 *  are read on the builder's shape. */
export const fillVariables = (
  template: Condition,
  slots: VariableSlot[],
  node: Condition,
): Condition => {
  const shaped = normalizeGroups(node);
  return mapSlots(template, slots, ({ path }) =>
    valueSourceOf((getNode(shaped, path) ?? {}) as Record<string, unknown>),
  );
};
