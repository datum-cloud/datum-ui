import type { FilterBuilderLabelOverrides, FilterBuilderLabels } from './types'

/** English defaults for every string the builder renders. */
export const DEFAULT_FILTER_BUILDER_LABELS: FilterBuilderLabels = {
  filter: 'Filter',
  where: 'Where',
  and: 'and',
  or: 'or',
  addFilter: 'Add filter',
  clearAll: 'Clear all filters',
  select: 'Select…',
  search: 'Search…',
  searching: 'Searching…',
  noResults: 'No results.',
  days: 'days',
  operators: {
    contains: 'contains',
    notContains: 'does not contain',
    is: 'is',
    isEmpty: 'is empty',
    anyOf: 'is any of',
    noneOf: 'is none of',
    lastDays: 'in the last',
    before: 'is before',
    after: 'is after',
    eq: 'equals',
    gt: 'is greater than',
    lt: 'is less than',
  },
  clearFilters: 'Clear filters',
  removeFilter: 'Remove filter',
  rule: index => `Filter ${index}`,
  conjunction: 'Conjunction',
  field: 'Field',
  operator: 'Operator',
  value: 'Value',
}

export function resolveFilterBuilderLabels(overrides: FilterBuilderLabelOverrides | undefined): FilterBuilderLabels {
  if (!overrides)
    return DEFAULT_FILTER_BUILDER_LABELS
  // An override left `undefined` keeps the default.
  const given = <T extends object>(values: T | undefined) =>
    Object.fromEntries(Object.entries(values ?? {}).filter(([, v]) => v !== undefined)) as Partial<T>
  return {
    ...DEFAULT_FILTER_BUILDER_LABELS,
    ...given(overrides),
    operators: { ...DEFAULT_FILTER_BUILDER_LABELS.operators, ...given(overrides.operators) },
  }
}
