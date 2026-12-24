import type { SortDir } from '@inixiative/json-rules';
import type { PickOption } from './buildNodes';
import { withNamedOption } from './withNamedOption';

type Sort = { field: string; dir: SortDir };

/** Single-field editors change the primary sort without discarding hidden tie breakers. */
export const buildSortControl = (
  orderBy: Sort[],
  columns: PickOption[],
  directionOptions: PickOption<SortDir>[],
  setOrderBy: (orderBy: Sort[]) => void,
) => {
  const orderByOptions = orderBy.reduce(
    (options, { field }) => withNamedOption(options, field),
    columns,
  );
  const first = orderBy.at(0);
  const tail = orderBy.slice(1);
  const set = (field: string) => {
    if (!field) return setOrderBy([]);
    const primary = { field, dir: first?.dir ?? 'asc' };
    setOrderBy([primary, ...tail.filter((entry) => entry.field !== field)]);
  };
  const direction = first && {
    value: first.dir,
    options: directionOptions,
    set: (dir: SortDir) => setOrderBy([{ field: first.field, dir }, ...tail]),
  };
  return {
    orderBy,
    orderByOptions,
    directionOptions,
    setOrderBy,
    primarySort: { value: first?.field ?? '', options: orderByOptions, set, direction },
  };
};
