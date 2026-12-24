import { pathSegments, relationTargetOf, walkLensPath } from '@inixiative/json-rules';
import { type DecorationLabels, hopDecor } from '../decor';
import type { FieldPathDescription, FieldPathHop, FieldPathSpan } from './fieldPath';
import { isValidFieldPath } from './pathSyntax';
import { anchorPathOf, type ViewAt, viewAt, viewRoot, visitOf } from './view';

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
  if (!isValidFieldPath(path)) return undefined;
  if (!visitOf(scope)) return undefined;
  const scopeAnchorPath = anchorPathOf(scope);
  const anchorHopOffset = scopeAnchorPath ? pathSegments(scopeAnchorPath).length : 0;
  const pathFromAnchor = scopeAnchorPath ? `${scopeAnchorPath}.${path}` : path;
  const walked = walkLensPath(scope.view.lens, pathFromAnchor);
  if (walked.outcome !== 'resolved') return undefined;
  if (walked.hops.length <= anchorHopOffset) return undefined;

  const root = viewRoot(scope.view);
  const hops: FieldPathHop[] = [];
  const spanStartIndices: number[] = [];

  for (
    let anchorHopIndex = anchorHopOffset;
    anchorHopIndex < walked.hops.length;
    anchorHopIndex++
  ) {
    const walkedHop = walked.hops[anchorHopIndex];
    const hopScopePath = walkedHop.relPath.join('.');
    const anchorPath = hopScopePath ? `${hopScopePath}.${walkedHop.field}` : walkedHop.field;
    const hopScope = viewAt(root, hopScopePath);
    const entry = visitOf(hopScope)?.fields[walkedHop.field] ?? walkedHop.entry;
    const relation = relationTargetOf(entry, walkedHop.mapName) ?? undefined;
    const decor = labels ? hopDecor(labels, walked.hops, anchorHopIndex, relation) : undefined;
    hops.push({
      scope: hopScope,
      mapName: walkedHop.mapName,
      model: walkedHop.model,
      field: walkedHop.field,
      anchorPath,
      entry,
      ...(relation ? { relation } : {}),
      ...(decor?.label !== undefined ? { label: decor.label } : {}),
      ...(decor?.icon !== undefined ? { icon: decor.icon } : {}),
    });
    spanStartIndices.push(decor ? decor.spanStartIndex : anchorHopIndex);
  }

  const reversedSpans: FieldPathSpan[] = [];
  for (let i = hops.length - 1; i >= 0; ) {
    const hop = hops[i];
    const spanStartInScope = Math.max(spanStartIndices[i] - anchorHopOffset, 0);
    reversedSpans.push({
      hops: hops.slice(spanStartInScope, i + 1),
      ...(hop.label !== undefined ? { label: hop.label } : {}),
      ...(hop.icon !== undefined ? { icon: hop.icon } : {}),
    });
    i = spanStartInScope - 1;
  }
  const spans = reversedSpans.reverse();

  return {
    hops,
    spans,
    jsonSubPath: walked.jsonSubPath,
    labels: [...spans.map((s) => s.label ?? s.hops[0].field), ...walked.jsonSubPath],
  };
};
