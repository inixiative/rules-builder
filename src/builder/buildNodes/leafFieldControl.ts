import { commitRuleForField } from './commitRuleForField';
import type { Rec } from './context';
import type { FieldControl, PickOption } from './controls';
import type { LeafColumn } from './leafColumn';
import { commitNode, type NodeSite } from './nodeSite';

export const leafFieldControl = (
  site: NodeSite,
  { name, subPath, field }: LeafColumn,
  options: PickOption[],
): FieldControl => {
  return {
    value: name,
    options,
    set: (picked) => commitRuleForField(site, picked),
    valid: field !== undefined,
    acceptsSubPath: field?.acceptsSubPath,
    subPath,
    setSubPath: field?.acceptsSubPath
      ? (sub) => {
          const separator = !sub || sub.startsWith('[') ? '' : '.';
          commitNode(site, { ...(site.node as Rec), field: `${name}${separator}${sub}` });
        }
      : undefined,
  };
};
