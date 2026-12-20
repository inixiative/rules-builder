import {
  type EngineGlobalDefaults,
  engineGlobals,
  registerEngineGlobals,
} from '@inixiative/globals';

export type StringMatch = EngineGlobalDefaults<'jsonRules.string'>;

declare module '@inixiative/globals' {
  interface EngineGlobalValues {
    /** Client search's string match: on by default, unlike the engine's own `jsonRules.string.*`. */
    'rulesBuilder.filter.caseInsensitive': StringMatch['caseInsensitive'];
    'rulesBuilder.filter.fuzzy': StringMatch['fuzzy'];
  }
}

registerEngineGlobals('rulesBuilder', {
  'filter.caseInsensitive': true,
  'filter.fuzzy': { maxRatio: 0.2, maxDistance: 1 },
});

export const filterStringMatch = (overrides: Partial<StringMatch>): StringMatch => ({
  caseInsensitive:
    overrides.caseInsensitive ?? engineGlobals.get('rulesBuilder.filter.caseInsensitive'),
  fuzzy: overrides.fuzzy ?? engineGlobals.get('rulesBuilder.filter.fuzzy'),
});
