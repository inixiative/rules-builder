import { omit } from 'es-toolkit';
import { knownValueShape } from '../../schema/surface';
import type { Rec } from './context';
import type { ListColumn } from './listColumn';
import { type NodeSite, replaceNode } from './nodeSite';
import type { ArrayNode } from './nodeTypes';
import { operatorOptions } from './operatorOptions';

type ArrayOperatorClass = 'presence' | 'count' | 'predicate';

/** What an array operator asks of the elements: whether there are any, how many, or which. */
export const arrayOperatorClass = (operator: string | undefined): ArrayOperatorClass => {
  const shape = knownValueShape(operator ?? '', 'array');
  return shape === 'count' || shape === 'predicate' ? shape : 'presence';
};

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
      const next = arrayOperatorClass(operator);
      const dropped = [
        ...(next === 'presence' ? ['condition'] : []),
        ...(next === 'count' ? [] : ['count']),
      ];
      replaceNode(site, { ...omit(rec, dropped), arrayOperator: operator });
    },
  };
};
