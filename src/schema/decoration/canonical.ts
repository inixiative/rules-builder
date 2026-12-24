import type { Condition } from '@inixiative/json-rules';
import { isPlainObject } from 'es-toolkit';
import { isMetaKey } from '../../core/decorate';
import { asGroupRoot, SUB_CONDITION_KEYS } from '../../core/tree';

const STRUCTURAL_KEYS = new Set<string>(['all', 'any', ...SUB_CONDITION_KEYS]);

/** What a session adds to a rule: the coercion stamp and the editor's own keys. */
const isSessionKey = (key: string): boolean => key === 'coerceType' || isMetaKey(key);

/** A condition in one spelling: keys sorted, session keys dropped, a sub-condition always a group (`X` and
 *  `{ all: [X] }` are one rule), and a preset's variable a bare marker, since its default and
 *  options may change without making it another preset. Below a rule's own keys there is only data,
 *  where a `variable` key is a Json literal. */
const canonical = (value: unknown, structural = true): unknown => {
  if (Array.isArray(value)) return value.map((item) => canonical(item, structural));
  if (value instanceof RegExp) return String(value);
  if (!isPlainObject(value)) return value;
  const rec = value as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(rec).sort()) {
    if (isSessionKey(key) || rec[key] === undefined) continue;
    if (structural && key === 'variable') out[key] = {};
    else if (structural && (key === 'condition' || key === 'filter'))
      out[key] = canonical(asGroupRoot(rec[key] as Condition));
    else out[key] = canonical(rec[key], structural && STRUCTURAL_KEYS.has(key));
  }
  return out;
};

/** Equal for conditions that are one rule: what facet ids, `where` matching and preset recognition
 *  all compare by. */
export const canonicalKey = (condition: Condition | Condition[]): string =>
  JSON.stringify(canonical(condition));

/** Whether `clauses` start with `lead`. An empty `lead` starts everything. */
export const isLeadingPrefix = (lead: Condition[], clauses: Condition[]): boolean =>
  canonicalKey(lead) === canonicalKey(clauses.slice(0, lead.length));

/** `clauses` split into one match for each of `wanted`, wherever it stands, and the rest.
 *  `undefined` where one has no match. */
export const claimClauses = (
  wanted: Condition[],
  clauses: Condition[],
): { claimed: Condition[]; rest: Condition[] } | undefined => {
  const claimed: Condition[] = [];
  const rest = [...clauses];
  for (const key of wanted.map(canonicalKey)) {
    const at = rest.findIndex((clause) => canonicalKey(clause) === key);
    if (at < 0) return undefined;
    claimed.push(...rest.splice(at, 1));
  }
  return { claimed, rest };
};
