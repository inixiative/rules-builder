import type { RulePath } from '../../core/tree';
import { type Facet, type FacetCondition, variableSlots } from '../../schema/decoration';
import type { VariableControl } from './controls';
import type { BuilderNode } from './nodeTypes';

/** The built descriptor at a slot `path` (paths address the builder's own shape —
 *  {@link normalizeGroups}). */
export const descend = (built: BuilderNode, path: RulePath): BuilderNode | undefined => {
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
export const presetVariables = (facet: Facet, built: BuilderNode): VariableControl[] => {
  const out: VariableControl[] = [];
  for (const slot of variableSlots(facet.condition as FacetCondition)) {
    const target = descend(built, slot.path);
    const value =
      target?.kind === 'leaf'
        ? target.value
        : target?.kind === 'array'
          ? target.aggregate?.value
          : undefined;
    if (!target || !value) continue;
    const picker =
      target.kind === 'leaf'
        ? target.field
        : target.kind === 'array'
          ? target.aggregate?.field
          : undefined;
    const field = picker?.value;
    // Prose for an option is whatever the slot's own control already calls that
    // value — the leaf's enum/sourced set carries the resolved value decor.
    const named = target.kind === 'leaf' ? target.value?.options : undefined;
    out.push({
      path: slot.path,
      field,
      label: picker?.options.find((o) => o.value === field)?.label,
      variable: slot.variable,
      options: slot.variable.options?.map((option) => {
        const key = typeof option === 'string' ? option : JSON.stringify(option);
        return { value: option, label: named?.find((o) => o.value === key)?.label ?? key };
      }),
      value,
    });
  }
  return out;
};
