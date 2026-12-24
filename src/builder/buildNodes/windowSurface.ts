import type { Condition } from '@inixiative/json-rules';
import { omit } from 'es-toolkit';
import { buildSortControl } from '../buildSortControl';
import { labelledOptions } from '../labelledOptions';
import { isAggregateNode } from '../nodes';
import { buildGroup } from './buildGroup';
import type { Rec } from './context';
import type { WindowControl } from './controls';
import { clearSyntheticEmpty } from './emptyGroup';
import { fitAggregate } from './fitAggregate';
import { targetIssues } from './issues';
import { type NodeSite, replaceNode } from './nodeSite';
import type { ArrayNode } from './nodeTypes';
import type { AggregateList } from './readAggregate';
import type { Scope } from './scope';
import { subSite } from './subSite';

/** An element rule always takes a window. An aggregate takes one where every target does
 *  (json-rules decides), and keeps one already authored. */
const takesWindow = (site: NodeSite): boolean => {
  const rec = site.node as Rec;
  if (!isAggregateNode(site.node) || rec.filter !== undefined) return true;
  const filtered = { ...rec, filter: { all: [] } } as Rec as Condition;
  return !targetIssues(site, filtered).some((issue) => issue.code.endsWith('_window'));
};

const windowControl = (site: NodeSite, elements: Scope, list: AggregateList): WindowControl => {
  const rec = site.node as Rec;
  const edited = (key: 'orderBy' | 'take' | 'skip', value: unknown): Rec =>
    value === undefined ? omit(rec, [key]) : { ...rec, [key]: value };
  return {
    ...buildSortControl(
      (rec.orderBy as WindowControl['orderBy'] | undefined) ?? [],
      elements.fields
        .filter((f) => !f.relation && !f.isList)
        .map((f) => ({ value: f.name, label: f.label })),
      labelledOptions(site.ctx.controlLabels, 'sortDirection'),
      (orderBy) => replaceNode(site, edited('orderBy', orderBy.length ? orderBy : undefined)),
    ),
    take: rec.take as number | undefined,
    // `take` decides whether a pick is one value or a list.
    setTake: (take) => {
      const next = edited('take', take);
      replaceNode(site, isAggregateNode(site.node) ? fitAggregate(rec, next, list) : next);
    },
    skip: rec.skip as number | undefined,
    setSkip: (skip) => replaceNode(site, edited('skip', skip)),
  };
};

/** Which elements an array rule reads: a filter, an order, and how many to skip and take. */
export const windowSurface = (
  site: NodeSite,
  elements: Scope,
  list: AggregateList,
): Pick<ArrayNode, 'filter' | 'removeFilter' | 'window'> => {
  if (!takesWindow(site)) return {};
  const rec = site.node as Rec;
  const filter = buildGroup(subSite(site, 'filter', { ...elements, decoration: undefined }));
  return {
    filter: clearSyntheticEmpty(rec.filter, filter),
    removeFilter: () => replaceNode(site, omit(rec, ['filter'])),
    window: windowControl(site, elements, list),
  };
};
