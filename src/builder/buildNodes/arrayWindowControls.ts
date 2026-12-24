import type { Condition } from '@inixiative/json-rules';
import { isAggregateNode } from '../../core/nodes';
import { isValueColumn } from '../../schema/surface';
import { buildSortControl } from '../buildSortControl';
import { labelledOptions } from '../labelledOptions';
import type { AggregateList } from './aggregateReading';
import { buildGroup } from './buildGroup';
import type { Rec } from './context';
import type { WindowControl } from './controls';
import { enclosedPath } from './encloseInArrayRules';
import { fieldOptions } from './fieldOptions';
import { fitAggregateComparison } from './fitAggregateComparison';
import { targetIssues } from './issues';
import { commitNode, type NodeSite } from './nodeSite';
import type { ArrayNode } from './nodeTypes';
import type { Scope } from './scope';
import { subConditionSite } from './subConditionSite';
import { warnOnlyWhenAuthored } from './warnOnlyWhenAuthored';
import { withKey } from './withKey';

const refusesWindow = (site: NodeSite, rule: Rec): boolean =>
  targetIssues(site, rule as Condition).some(
    ({ path, code }) => path === enclosedPath(site.scope) && code.endsWith('_window'),
  );

/** Shown where every target takes a `filter` (json-rules decides), and where one refuses the
 *  authored window, to be dropped. */
const showsWindow = (site: NodeSite): boolean => {
  const rec = site.node as Rec;
  return refusesWindow(site, rec) || !refusesWindow(site, { ...rec, filter: { all: [] } });
};

const windowControl = (site: NodeSite, elements: Scope, list: AggregateList): WindowControl => {
  const rec = site.node as Rec;
  return {
    ...buildSortControl(
      (rec.orderBy as WindowControl['orderBy'] | undefined) ?? [],
      fieldOptions(elements.fields.filter(isValueColumn)),
      labelledOptions(site.ctx.controlLabels, 'sortDirection'),
      (orderBy) => commitNode(site, withKey(rec, 'orderBy', orderBy.length ? orderBy : undefined)),
    ),
    take: rec.take as number | undefined,
    // `take` decides whether a pick is one value or a list.
    setTake: (take) => {
      const next = withKey(rec, 'take', take);
      commitNode(
        site,
        isAggregateNode(site.node) ? fitAggregateComparison(site, next, list) : next,
      );
    },
    skip: rec.skip as number | undefined,
    setSkip: (skip) => commitNode(site, withKey(rec, 'skip', skip)),
  };
};

/** Which elements an array rule reads: a filter, an order, and how many to skip and take. */
export const arrayWindowControls = (
  site: NodeSite,
  list: AggregateList,
): Pick<ArrayNode, 'filter' | 'removeFilter' | 'window'> => {
  const { elements } = list;
  if (!elements || !showsWindow(site)) return {};
  const rec = site.node as Rec;
  const filter = buildGroup(subConditionSite(site, 'filter', elements));
  return {
    filter: warnOnlyWhenAuthored(rec.filter, filter),
    removeFilter: () => commitNode(site, withKey(rec, 'filter', undefined)),
    window: windowControl(site, elements, list),
  };
};
