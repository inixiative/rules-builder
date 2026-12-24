import { relationTargetOf, walkLensPath } from '@inixiative/json-rules';
import { isUndefined, omitBy, pick } from 'es-toolkit';
import { type DecorationLabels, hopDecor } from '../decor';
import type { FieldPathDescription, FieldPathHop, FieldPathSpan } from './fieldPath';
import { anchorHopsOf, anchorPathOf, type ViewAt, viewAt, viewRoot, visitOf } from './view';

// Names between dots, a bridge's among them, or quoted in brackets, and an index below a Json
// column: `account.age`, `["account"]["age"]`, `meta[0]`. Anything else is refused as a typo.
const VALID_FIELD_PATH =
  /^(?:[^.[\]]+|\[(?:"[^"\r\n]*"|'[^'\r\n]*')\])(?:\.[^.[\]]+|\[(?:\d+|"[^"\r\n]*"|'[^'\r\n]*')\])*$/;

/**
 * Resolve `path` (dotted, from `scope`) through the lens via json-rules' `walkLensPath`,
 * attach each hop's display decor from `labels` (`paths` → longest model-rooted suffix in
 * `models` → target model in `models`), and compact multi-hop matches right-to-left (leaf-first)
 * into `spans` and `labels`.
 *
 * Returns `undefined` where the path is malformed or the lens doesn't show it (unknown field,
 * relation left off, segment past a non-Json scalar). Paths below a `Json` column resolve at
 * the column with the remaining keys in `jsonSubPath`. Hops start at `scope`, while each hop
 * carries its canonical `anchorPath` from the lens anchor.
 */
export const describeFieldPath = (
  scope: ViewAt,
  path: string,
  labels?: DecorationLabels,
): FieldPathDescription | undefined => {
  if (typeof path !== 'string' || !VALID_FIELD_PATH.test(path) || !visitOf(scope)) return undefined;
  const walked = walkLensPath(scope.view.lens, anchorPathOf(viewAt(scope, path)));
  if (walked.outcome !== 'resolved') return undefined;

  const hopsAbove = anchorHopsOf(scope).length;
  const described = walked.hops.slice(hopsAbove).map((walkedHop, i) => {
    const { mapName, model, field, relPath } = walkedHop;
    const hopScope = viewAt(viewRoot(scope.view), relPath.join('.'));
    const entry = visitOf(hopScope)?.fields[field] ?? walkedHop.entry;
    const relation = relationTargetOf(entry, mapName) ?? undefined;
    const hopsFromAnchor = walked.hops.slice(0, hopsAbove + i + 1);
    const { label, icon, spanStartIndex } = hopDecor(labels, hopsFromAnchor, relation);
    const hop: FieldPathHop = {
      scope: hopScope,
      mapName,
      model,
      field,
      anchorPath: [...relPath, field].join('.'),
      entry,
      ...omitBy({ relation, label, icon }, isUndefined),
    };
    return { hop, spanStart: Math.max(spanStartIndex - hopsAbove, 0) };
  });
  const hops = described.map(({ hop }) => hop);

  const spans: FieldPathSpan[] = [];
  for (let end = hops.length; end > 0; end = described[end - 1].spanStart) {
    const spanHops = hops.slice(described[end - 1].spanStart, end);
    spans.unshift({ hops: spanHops, ...pick(hops[end - 1], ['label', 'icon']) });
  }

  return {
    hops,
    spans,
    jsonSubPath: walked.jsonSubPath,
    labels: [...spans.map((span) => span.label ?? span.hops[0].field), ...walked.jsonSubPath],
  };
};
