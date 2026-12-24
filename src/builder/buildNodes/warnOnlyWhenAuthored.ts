import type { Condition } from '@inixiative/json-rules';
import { isGroupNode } from '../../core/nodes';
import type { BuilderNode } from './nodeTypes';

/** A blank group standing in for a condition the rule left out is no authored empty group, so it
 *  warns of nothing. */
export const warnOnlyWhenAuthored = <T extends BuilderNode>(authored: unknown, built: T): T =>
  built.kind === 'group' && !isGroupNode(authored as Condition)
    ? { ...built, warnWhenEmpty: false }
    : built;
