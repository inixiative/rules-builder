import { type Facet, facetId, isPreset } from '../../schema/decoration';
import type { BuilderField } from '../../schema/surface';
import type { HoistBadge } from './controls';

export const hoistBadge = (
  facet: Facet | undefined,
  scopeFields: BuilderField[],
  fallbackLabel: string,
  fallbackField?: BuilderField,
): HoistBadge | undefined => {
  if (!facet) return undefined;
  const id = facetId(facet);
  const needsDecor = !isPreset(facet) && (facet.label === undefined || facet.icon === undefined);
  const decorField = needsDecor
    ? (scopeFields.find((f) => f.name === id) ?? fallbackField)
    : undefined;
  return {
    id,
    label: facet.label ?? decorField?.label ?? fallbackLabel,
    icon: facet.icon ?? decorField?.icon,
  };
};
