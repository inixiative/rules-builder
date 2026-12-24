import {
  getLensRoot,
  type Lens,
  type LensNarrowing,
  type ValidateRuleOptions,
} from '@inixiative/json-rules';
import type { SurfaceOptions } from './surfaceOptions';

/** What `validateRule` judges a rule by, whatever its target: the narrowed lens's root, as
 *  json-rules' `describeRule` passes it, and the surface's `positive` gate. */
export const ruleContextOf = (
  lens: Lens | LensNarrowing,
  { positive, rowKey }: SurfaceOptions = {},
): Omit<ValidateRuleOptions, 'target'> => {
  const root = getLensRoot(lens);
  return { map: root, mapName: root.mapName, model: root.model, positive, rowKey };
};
