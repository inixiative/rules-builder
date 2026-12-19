import {
  type EngineGlobalsState,
  type EngineGlobalValues,
  engineGlobals,
  registerEngineGlobals,
} from '@inixiative/json-rules';

declare module '@inixiative/json-rules' {
  interface EngineGlobalValues {
    /** Client search's string match: on by default, unlike the engine's own `string.*`. */
    'rulesBuilder.filter.caseInsensitive': EngineGlobalsState['string']['caseInsensitive'];
    'rulesBuilder.filter.fuzzy': EngineGlobalsState['string']['fuzzy'];
  }
}

/**
 * The engine settings this package registers, under the `rulesBuilder.` namespace in
 * `engineGlobals`. Exported so the d.ts bundle keeps the augmentation above: a consumer's
 * `engineGlobals.set('rulesBuilder.filter.fuzzy', false)` typechecks without redeclaring it.
 */
export type RulesBuilderEngineGlobals = Pick<
  EngineGlobalValues,
  'rulesBuilder.filter.caseInsensitive' | 'rulesBuilder.filter.fuzzy'
>;

registerEngineGlobals('rulesBuilder', {
  'filter.caseInsensitive': true,
  'filter.fuzzy': { maxRatio: 0.2, maxDistance: 1 },
});

export const filterStringMatch = (
  overrides: Partial<EngineGlobalsState['string']>,
): EngineGlobalsState['string'] => ({
  caseInsensitive:
    overrides.caseInsensitive ?? engineGlobals.get('rulesBuilder.filter.caseInsensitive'),
  fuzzy: overrides.fuzzy ?? engineGlobals.get('rulesBuilder.filter.fuzzy'),
});
