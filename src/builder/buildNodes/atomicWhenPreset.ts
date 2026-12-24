import type { RulePath } from '../../core/tree';
import { type Facet, type FacetCondition, isPreset, variableSlots } from '../../schema/decoration';
import type { VariableControl } from './controls';
import type { ArrayNode, BuilderNode, GroupNode, LeafNode } from './nodeTypes';

/** The built descriptor at a slot `path` (paths address the builder's own shape —
 *  {@link normalizeGroups}). */
const builderNodeAt = (built: BuilderNode, path: RulePath): BuilderNode | undefined => {
  let b: BuilderNode | undefined = built;
  for (const seg of path) {
    if (!b) return undefined;
    if (typeof seg === 'number') b = b.kind === 'group' ? b.children[seg] : undefined;
    else if (seg === 'condition' || seg === 'filter') b = b.kind === 'array' ? b[seg] : undefined;
    else b = b.kind === 'if' ? b[seg] : undefined;
  }
  return b;
};

/** One control per variable slot of the preset governing an atomic node: the
 *  slot's own value control, found in the already-built subtree by the slot's
 *  path — never re-derived from the catalog. */
const variableControls = (facet: Facet, built: BuilderNode): VariableControl[] =>
  variableSlots(facet.condition as FacetCondition).flatMap(({ path, variable }) => {
    const slot = builderNodeAt(built, path);
    const rule = slot?.kind === 'array' ? slot.aggregate : slot?.kind === 'leaf' ? slot : undefined;
    if (!rule?.value) return [];
    const { field, value } = rule;
    // Prose for an option is whatever the slot's own control already calls that
    // value — the field's enum/sourced set carries the resolved value decor.
    const labelOf = (key: string) => value.options?.find((o) => o.value === key)?.label ?? key;
    return {
      path,
      field: field?.value,
      label: field?.options.find((o) => o.value === field.value)?.label,
      variable,
      options: variable.options?.map((option) => ({
        value: option,
        label: labelOf(typeof option === 'string' ? option : JSON.stringify(option)),
      })),
      value,
    };
  });

/** A node a preset governs shows the preset's name and its variable slots, nothing else. */
export const atomicWhenPreset = <T extends LeafNode | GroupNode | ArrayNode>(
  built: T,
  facet: Facet | undefined,
): T =>
  facet && isPreset(facet)
    ? { ...built, atomic: true, variables: variableControls(facet, built) }
    : built;
