import type { Condition } from '@inixiative/json-rules';
import type { RulePath } from '../../core/tree';
import type { BuilderField } from '../../schema/surface';
import { isGroupNode } from '../nodes';
import type { Rec } from './context';
import type { PickOption } from './controls';
import type { BuilderNode, GroupNode } from './nodeTypes';

export const clearSyntheticEmpty = <T extends BuilderNode>(raw: unknown, built: T): T =>
  built.kind === 'group' && !isGroupNode(raw as Condition)
    ? { ...built, warnWhenEmpty: false }
    : built;

export const facetWarnWhenEmpty = (inner: GroupNode): boolean =>
  inner.warnWhenEmpty && inner.operator.value === 'any';

export const nodeId = (node: Condition, path: RulePath): string => {
  const rec = node as Rec;
  return (rec.__groupId as string) ?? (rec.__id as string) ?? String(path[path.length - 1] ?? 0);
};

// The constrained set a field's value is picked from: its sourced options, else its enum.
export const valueOptionsOf = (field: BuilderField | undefined): PickOption[] | undefined =>
  field?.options
    ? field.options.map((o) => ({
        value: o.value,
        label: field.enumLabels?.[o.value] ?? o.label ?? o.value,
        groups: o.groups,
      }))
    : field?.enumValues?.map((v) => ({ value: v, label: field.enumLabels?.[v] ?? v }));
