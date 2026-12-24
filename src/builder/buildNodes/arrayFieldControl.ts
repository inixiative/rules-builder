import { pick } from 'es-toolkit';
import { isAggregateNode } from '../../core/nodes';
import { valueSourceOf } from '../../core/valueSource';
import { type AggregateList, aggregateReadingOf } from './aggregateReading';
import { commitRuleForField } from './commitRuleForField';
import type { Rec } from './context';
import type { FieldControl } from './controls';
import { scopeFieldOptions } from './fieldOptions';
import { fitAggregateComparison } from './fitAggregateComparison';
import type { ListField } from './listField';
import { commitNode, type NodeSite } from './nodeSite';
import { locateField } from './scope';

export const arrayFieldControl = (
  site: NodeSite,
  { name, field }: ListField,
  list: AggregateList,
): FieldControl => {
  const rec = site.node as Rec;
  return {
    value: name,
    options: scopeFieldOptions(site.scope, site.ctx),
    set: (picked) => {
      const next = locateField(picked, site.scope)?.field;
      if (!isAggregateNode(site.node) || !next?.isList || !next.relation)
        return commitRuleForField(site, picked);
      // Another relation's elements have other columns: the aggregate stays with its comparison,
      // and its column, window and condition go with the old list.
      const edited = {
        aggregate: { mode: aggregateReadingOf(rec, list, site.ctx.surfaceOpts).mode },
        ...pick(rec, ['operator', '__id']),
        ...valueSourceOf(rec),
        field: picked,
      };
      commitNode(site, fitAggregateComparison(site, edited, list, {}));
    },
    valid: field !== undefined,
  };
};
