import type { ValueShape } from '@inixiative/json-rules';
import { compact, omit, uniq } from 'es-toolkit';
import { knownValueShape } from '../../schema/surface';
import type { Rec } from './context';
import type { ListField } from './listField';
import { commitNode, type NodeSite } from './nodeSite';
import type { ArrayNode } from './nodeTypes';
import { operatorOptions } from './operatorOptions';

/** What an array operator reads of the elements, as json-rules' catalog says: `none`, a `predicate`
 *  or a `count`. */
export const arrayShapeOf = (operator: string | undefined): ValueShape =>
  knownValueShape(operator, 'array') ?? 'none';

export const arrayOperatorControl = (
  site: NodeSite,
  { field }: ListField,
  isHoisted: boolean,
): ArrayNode['arrayOperator'] => {
  const rec = site.node as Rec;
  const value = rec.arrayOperator as string | undefined;
  return {
    value,
    // A saved rule keeps its operator where the list offers none.
    options: operatorOptions(uniq(compact([...(field?.operators.array ?? []), value])), site.ctx),
    hidden: isHoisted ? true : undefined,
    // The condition goes with an operator that reads no elements, the count with one that counts none.
    set: (operator) => {
      const next = arrayShapeOf(operator);
      const dropped = [
        ...(next === 'none' ? ['condition'] : []),
        ...(next === 'count' ? [] : ['count']),
      ];
      commitNode(site, { ...omit(rec, dropped), arrayOperator: operator });
    },
  };
};
