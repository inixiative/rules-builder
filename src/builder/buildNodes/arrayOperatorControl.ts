import type { ValueShape } from '@inixiative/json-rules';
import { omit } from 'es-toolkit';
import { knownValueShape } from '../../schema/surface';
import type { Rec } from './context';
import type { ListColumn } from './listColumn';
import { type NodeSite, replaceNode } from './nodeSite';
import type { ArrayNode } from './nodeTypes';
import { operatorOptions } from './operatorOptions';

/** What an array operator reads of the elements, as json-rules' catalog says: `none`, a `predicate`
 *  or a `count`. */
export const arrayShapeOf = (operator: string | undefined): ValueShape =>
  knownValueShape(operator ?? '', 'array') ?? 'none';

export const arrayOperatorControl = (
  site: NodeSite,
  { field }: ListColumn,
  isHoisted: boolean,
): ArrayNode['arrayOperator'] => {
  const rec = site.node as Rec;
  return {
    value: rec.arrayOperator as string | undefined,
    options: operatorOptions(field?.operators.array ?? [], site.ctx),
    hidden: isHoisted ? true : undefined,
    // The condition goes with an operator that reads no elements, the count with one that counts none.
    set: (operator) => {
      const next = arrayShapeOf(operator);
      const dropped = [
        ...(next === 'none' ? ['condition'] : []),
        ...(next === 'count' ? [] : ['count']),
      ];
      replaceNode(site, { ...omit(rec, dropped), arrayOperator: operator });
    },
  };
};
