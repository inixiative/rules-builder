import { commitRuleForField } from './commitRuleForField';
import type { Rec } from './context';
import type { FieldControl } from './controls';
import { scopeFieldOptions } from './fieldOptions';
import type { LeafColumn } from './leafColumn';
import { commitNode, type NodeSite } from './nodeSite';

export const leafFieldControl = (site: NodeSite, column: LeafColumn): FieldControl => {
  const { name, subPath, field } = column;
  return {
    value: name,
    options: scopeFieldOptions(site.scope, site.ctx),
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
