import { describe, expect, test } from 'bun:test';
import { join } from 'node:path';
import { engineGlobals } from '@inixiative/globals';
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

  test('ESM and CommonJS consumers of the built package typecheck its settings', () => {
    const run = (...command: string[]) => {
      const { exitCode, stdout } = Bun.spawnSync(['bunx', ...command], {
        cwd: join(import.meta.dir, '..'),
      });
      return { exitCode, stdout: stdout.toString() };
    };
    expect(run('tsup').exitCode).toBe(0);
    expect(run('tsc', '--noEmit', '-p', 'test/consumer')).toEqual({ exitCode: 0, stdout: '' });
  }, 120_000);
});
