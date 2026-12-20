import {
  type EngineGlobalDefaults,
  engineGlobals,
  registerEngineGlobals,
} from '@inixiative/globals';
import type { FuzzyConfig } from '@inixiative/json-rules';

export type StringMatch = { caseInsensitive: boolean; fuzzy: boolean | FuzzyConfig };

declare module '@inixiative/globals' {
  interface EngineGlobalValues {
    /** Client search's string match: on by default, unlike the engine's own `jsonRules.string.*`. */
    'rulesBuilder.filter.caseInsensitive': StringMatch['caseInsensitive'];
    'rulesBuilder.filter.fuzzy': StringMatch['fuzzy'];
  }
}

/**
 * The engine settings this package registers, by name. Exported so the d.ts bundle keeps the
 * declaration above: a consumer's `engineGlobals.set('rulesBuilder.filter.fuzzy', false)`
 * typechecks without redeclaring it.
 */
export type RulesBuilderEngineGlobals = EngineGlobalDefaults<'rulesBuilder'>;

registerEngineGlobals('rulesBuilder', {
  'filter.caseInsensitive': true,
  'filter.fuzzy': { maxRatio: 0.2, maxDistance: 1 },
});

export const filterStringMatch = (overrides: Partial<StringMatch>): StringMatch => ({
  caseInsensitive:
    overrides.caseInsensitive ?? engineGlobals.get('rulesBuilder.filter.caseInsensitive'),
  fuzzy: overrides.fuzzy ?? engineGlobals.get('rulesBuilder.filter.fuzzy'),
});
