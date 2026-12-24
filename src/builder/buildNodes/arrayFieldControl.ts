import { pick } from 'es-toolkit';
import { valueSourceOf } from '../../core/valueSource';
import { isAggregateNode } from '../nodes';
import { commitRuleForField } from './commitRuleForField';
import type { Rec } from './context';
import type { FieldControl } from './controls';
import { scopeFieldOptions } from './fieldOptions';
import { fitAggregate } from './fitAggregate';
import type { ListField } from './listField';
import { commitNode, type NodeSite } from './nodeSite';
import type { AggregateList } from './readAggregate';
import { locateField } from './scope';

export const arrayFieldControl = (
  site: NodeSite,
  { name, field }: ListField,
  list: AggregateList,
): FieldControl => {
  const rec = site.node as Rec;
  return {
    value: name,
    options: scopeFieldOptions(site.scope),
    set: (picked) => {
      const next = locateField(picked, site.scope)?.field;
      if (!isAggregateNode(site.node) || !next?.isList || !next.relation)
        return commitRuleForField(site, picked);
      // Another relation's elements have other columns: the aggregate stays with its comparison,
      // and its column, window and condition go with the old list.
      const kept = { ...pick(rec, ['aggregate', 'operator', '__id']), ...valueSourceOf(rec) };
      commitNode(site, fitAggregate(site, { ...kept, field: picked }, list, { elementFields: [] }));
    },
    valid: field !== undefined,
  };
};
