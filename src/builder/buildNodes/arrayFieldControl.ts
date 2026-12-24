import { pick } from 'es-toolkit';
import { comparisonOf } from '../../core/comparison';
import { isAggregateNode } from '../nodes';
import type { Rec } from './context';
import type { FieldControl } from './controls';
import { scopeFieldOptions } from './fieldOptions';
import { fitAggregate } from './fitAggregate';
import type { ListColumn } from './listColumn';
import { type NodeSite, replaceNode } from './nodeSite';
import { pickField } from './pickField';
import type { AggregateList } from './readAggregate';
import { locate } from './scope';

export const arrayFieldControl = (
  site: NodeSite,
  { name, field }: ListColumn,
  list: AggregateList,
): FieldControl => {
  const rec = site.node as Rec;
  return {
    value: name,
    options: scopeFieldOptions(site.scope),
    set: (picked) => {
      const next = locate(picked, site.scope)?.field;
      if (!isAggregateNode(site.node) || !next?.isList || !next.relation)
        return pickField(site, picked);
      // Another relation's elements have other columns: the aggregate stays with its comparison,
      // and its column, window and condition go with the old list.
      const kept = { ...pick(rec, ['aggregate', 'operator', '__id']), ...comparisonOf(rec) };
      replaceNode(site, fitAggregate(site, { ...kept, field: picked }, list, { columns: [] }));
    },
    valid: field !== undefined,
  };
};
