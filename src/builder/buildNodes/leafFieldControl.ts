import type { Rec } from './context';
import type { FieldControl } from './controls';
import { scopeFieldOptions } from './fieldOptions';
import type { LeafColumn } from './leafColumn';
import { type NodeSite, replaceNode } from './nodeSite';
import { pickField } from './pickField';

export const leafFieldControl = (site: NodeSite, column: LeafColumn): FieldControl => {
  const { name, subPath, field } = column;
  return {
    value: name,
    options: scopeFieldOptions(site.scope),
    set: (picked) => pickField(site, picked),
    valid: field !== undefined,
    acceptsSubPath: field?.acceptsSubPath,
    subPath,
    setSubPath: field?.acceptsSubPath
      ? (sub) => replaceNode(site, { ...(site.node as Rec), field: sub ? `${name}.${sub}` : name })
      : undefined,
  };
};
