import type { Condition } from '@inixiative/json-rules';
import { asGroupRoot, normalizeGroups } from '../../core/tree';

// A rehydrated node carries metadata the authored `where` never has (coerceType
// from coerceRule, `_`-prefixed editor keys like __id/__groupId — the same
// prefix stripMeta strips). Drop it and sort keys so the leading-block comparison
// is order- and coercion-insensitive.
const isMetaKey = (key: string): boolean => key === 'coerceType' || key.startsWith('_');

/** The one comparator behind ids, `where` matching, and preset recognition. It
 *  compares the builder's shape ({@link normalizeGroups} — `X` and `{ all: [X] }`
 *  are one rule), and on a rule node erases a variable's body
 *  (default/options/range) to the bare marker: it is editable, so — like
 *  `defaultWhere` — it never folds into identity. Below a rule's `value` there is
 *  only data: a `variable` key there is a Json literal, and stays one. */
const STRUCTURAL_KEYS = new Set(['all', 'any', 'condition', 'filter', 'if', 'then', 'else']);

export const canonical = (value: unknown, structural = true): unknown => {
  if (Array.isArray(value)) return value.map((v) => canonical(v, structural));
  if (value && typeof value === 'object') {
    const rec = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(rec).sort()) {
      if (isMetaKey(key)) continue;
      if (structural && key === 'variable') out[key] = {};
      else if (structural && (key === 'condition' || key === 'filter'))
        out[key] = canonical(normalizeGroups(asGroupRoot(rec[key] as Condition)), true);
      else out[key] = canonical(rec[key], structural && STRUCTURAL_KEYS.has(key));
    }
    return out;
  }
  return value;
};

export const sameConditions = (a: Condition[], b: Condition[]): boolean =>
  JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));

/** True when `lead` is a leading prefix of `conds` (both canonicalized). An empty
 *  `lead` (a facet with no fixed `where`) is a prefix of everything — which is why
 *  a no-`where` facet collides with any `where` facet on the same target. */
export const isLeadingPrefix = (lead: Condition[], conds: Condition[]): boolean =>
  lead.length <= conds.length && sameConditions(lead, conds.slice(0, lead.length));

/** Every `lead` clause appears somewhere in `conds` (order-tolerant identity).
 *  Multiset containment over canonicalized clauses — an AI- or hand-authored
 *  block that carries the identity clauses in any order still matches. */
export const isSubset = (lead: Condition[], conds: Condition[]): boolean => {
  if (lead.length > conds.length) return false;
  const pool = conds.map((c) => JSON.stringify(canonical(c)));
  for (const clause of lead) {
    const key = JSON.stringify(canonical(clause));
    const at = pool.indexOf(key);
    if (at < 0) return false;
    pool.splice(at, 1);
  }
  return true;
};
