import { describe, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { engineGlobals } from '@inixiative/json-rules';
import { filterStringMatch } from '../src/engineGlobals';

describe('rules-builder engineGlobals registration & declaration contract', () => {
  test('registers rulesBuilder.filter defaults at import time and honors overrides', () => {
    engineGlobals.reset();
    expect(engineGlobals.get('rulesBuilder.filter.caseInsensitive')).toBe(true);
    expect(engineGlobals.get('rulesBuilder.filter.fuzzy')).toEqual({
      maxRatio: 0.2,
      maxDistance: 1,
    });
    expect(filterStringMatch({})).toEqual({
      caseInsensitive: true,
      fuzzy: { maxRatio: 0.2, maxDistance: 1 },
    });
    expect(filterStringMatch({ caseInsensitive: false, fuzzy: false })).toEqual({
      caseInsensitive: false,
      fuzzy: false,
    });
  });

  test('built dist/index.d.ts and dist/index.d.cts retain the EngineGlobalValues module augmentation', () => {
    const distDir = join(import.meta.dir, '../dist');
    for (const file of ['index.d.ts', 'index.d.cts']) {
      const fullPath = join(distDir, file);
      if (!existsSync(fullPath)) continue;
      const dts = readFileSync(fullPath, 'utf8');
      expect(dts).toContain("declare module '@inixiative/json-rules'");
      expect(dts).toContain("'rulesBuilder.filter.caseInsensitive'");
      expect(dts).toContain("'rulesBuilder.filter.fuzzy'");
      expect(dts).toContain('RulesBuilderEngineGlobals');
    }
  });
});
