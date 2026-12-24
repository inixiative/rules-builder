import type { DateOperator } from '@inixiative/json-rules';
import { type BuilderField, genericOperators } from '../../schema/surface';
import type { Ctx, Rec } from './context';
import type { OperatorControl } from './controls';
import type { LeafColumn } from './leafColumn';
import { commitNode, type NodeSite } from './nodeSite';
import { operatorOptions } from './operatorOptions';
import { operatorAndFamilyOf, withOperator } from './ruleOperator';

const operatorsOffered = ({ subPath, field }: LeafColumn, ctx: Ctx): BuilderField['operators'] => {
  const { targets, positive } = ctx.surfaceOpts;
  if (subPath !== undefined) return genericOperators(targets, positive && 'strict');
  return field?.operators ?? { field: [], date: [], array: [] };
};

export const leafOperatorControl = (site: NodeSite, column: LeafColumn): OperatorControl => {
  const rec = site.node as Rec;
  const { field, date } = operatorsOffered(column, site.ctx);
  return {
    value: operatorAndFamilyOf(rec).operator,
    options: operatorOptions([...new Set([...field, ...date])], site.ctx),
    set: (operator) => {
      const family = date.includes(operator as DateOperator) ? 'date' : 'field';
      commitNode(site, withOperator(rec, operator, family));
    },
  };
};
