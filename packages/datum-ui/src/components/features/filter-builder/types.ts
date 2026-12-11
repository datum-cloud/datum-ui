import type { ReactNode } from 'react'

/** One selectable value of an enum field. */
export interface FilterOption {
  value: string
  /** Plain text, or rich content such as a badge. */
  label: ReactNode
  /** Plain text to search by when `label` is rich content. Falls back to `value`. */
  searchText?: string
  /** Muted second line in the picker (an email behind a display name, say). Searched too. */
  description?: string
  /** Leading icon, sized to 1rem. */
  icon?: ReactNode
  /**
   * How many rows have this value, from the server (facets). It wins over
   * the count the builder derives from `data`. Leave it out, and pass no
   * `data`, to show no count.
   */
  count?: number
}

export type TextFilterOperator = 'contains' | 'notContains' | 'is' | 'isEmpty'
export type EnumFilterOperator = 'anyOf' | 'noneOf'
export type NumberFilterOperator = 'eq' | 'gt' | 'lt'
export type DateFilterOperator = 'lastDays' | 'before' | 'after'

export type FilterOperator
  = | TextFilterOperator
    | EnumFilterOperator
    | NumberFilterOperator
    | DateFilterOperator

interface FilterFieldBase<TData> {
  id: string
  label: string
  /**
   * Dot-path into the row (`spec.email`) or a getter for derived values. Only
   * `applyRules` and the counts derived from `data` read it; defaults to `id`.
   */
  accessor?: string | ((row: TData) => unknown)
}

/** Free text: contains / does not contain / is / is empty. */
export interface TextFilterField<TData = unknown> extends FilterFieldBase<TData> {
  type: 'text'
  /** Limit the operators offered, in this order. Default all four. */
  operators?: readonly TextFilterOperator[]
}

/**
 * Known values (statuses, owners): is any of / is none of. The row value may
 * be an array (linked project ids, say); it matches if any entry does.
 */
export interface EnumFilterField<TData = unknown> extends FilterFieldBase<TData> {
  type: 'enum'
  options: readonly FilterOption[]
  /** Limit the operators offered, in this order. Default both. */
  operators?: readonly EnumFilterOperator[]
  /**
   * Called 300ms after the search text settles, for loading options from a
   * server. Grow `options` to include the results.
   */
  onSearchChange?: (query: string) => void
  /** True while `onSearchChange` results are loading. */
  isSearching?: boolean
  /** Shown when the search box is empty and there is nothing to browse. */
  emptyHint?: string
}

/** Counts and scores: equals / greater than / less than. */
export interface NumberFilterField<TData = unknown> extends FilterFieldBase<TData> {
  type: 'number'
  /** Limit the operators offered, in this order. Default all three. */
  operators?: readonly NumberFilterOperator[]
}

/** Timestamps: in the last N days / before / after. */
export interface DateFilterField<TData = unknown> extends FilterFieldBase<TData> {
  type: 'date'
  /** Limit the operators offered, in this order. Default all three. */
  operators?: readonly DateFilterOperator[]
}

export type FilterField<TData = unknown>
  = | TextFilterField<TData>
    | EnumFilterField<TData>
    | NumberFilterField<TData>
    | DateFilterField<TData>

export type FilterFieldType = FilterField['type']

/** The parts of a field the rule helpers need; every `FilterField` fits. */
export interface FilterFieldShape {
  id: string
  type: FilterFieldType
  operators?: readonly FilterOperator[]
}

export type FilterConjunction = 'and' | 'or'

export interface FilterRule {
  /** Unique within its rule set. */
  id: string
  /** A field's `id`. */
  field: string
  op: FilterOperator
  /** `string[]` for anyOf / noneOf; otherwise text, a number, a day count or `YYYY-MM-DD`. */
  value: string | string[]
}

export interface FilterRuleSet {
  conjunction: FilterConjunction
  rules: FilterRule[]
}

/** What an operator's value input looks like. */
export type FilterValueKind = 'text' | 'list' | 'none' | 'number' | 'days' | 'date'

/** Every string the builder renders. */
export interface FilterBuilderLabels {
  /** The trigger button. */
  filter: string
  /** Lead-in of the first row. */
  where: string
  and: string
  or: string
  addFilter: string
  clearAll: string
  /** Enum picker placeholder. */
  select: string
  /** Enum picker search placeholder. */
  search: string
  searching: string
  noResults: string
  /** Unit after the "in the last" input. */
  days: string
  operators: Record<FilterOperator, string>
  /** Accessible name of the × joined to the trigger. */
  clearFilters: string
  /** Accessible name of a row's ×. */
  removeFilter: string
  /** Accessible name of a row (a group); `index` starts at 1. */
  rule: (index: number) => string
  /** Accessible names of a row's controls. */
  conjunction: string
  field: string
  operator: string
  value: string
}

export type FilterBuilderLabelOverrides = Partial<Omit<FilterBuilderLabels, 'operators'>> & {
  operators?: Partial<Record<FilterOperator, string>>
}

export interface FilterBuilderProps<TData = unknown> {
  /** What can be filtered, in menu order. A new row starts on the first one. */
  fields: readonly FilterField<TData>[]
  /** Controlled rule set. */
  value?: FilterRuleSet
  /** Starting rule set when uncontrolled. Default no rules, joined by the first allowed conjunction. */
  defaultValue?: FilterRuleSet
  /**
   * Called with the rules that filter whenever they change. Rows still being
   * written (no value yet) are the editor's own state and never reported, so
   * the value may live anywhere, a URL included.
   */
  onChange?: (value: FilterRuleSet) => void
  /**
   * Unfiltered rows. When given, enum options show how many rows have each
   * value (within what the other rules leave, under AND). Options that carry
   * their own `count` don't need it.
   */
  data?: readonly TData[]
  /**
   * Conjunctions the set may use. Default both. Pass one (`['and']`) to fix
   * it: the picker is hidden and the set always carries that conjunction.
   */
  conjunctions?: readonly FilterConjunction[]
  /** Strings, merged over the English defaults. */
  labels?: FilterBuilderLabelOverrides
  disabled?: boolean
  /** Trigger look. Default `borderless`, for a toolbar that draws its own frame. */
  theme?: 'borderless' | 'outline'
  /** Trigger size: `xs` (28px, the default) or `small` (36px, beside full-size controls). */
  size?: 'xs' | 'small'
  /** Which edge of the trigger the editor lines up with. Default `end`. */
  align?: 'start' | 'center' | 'end'
  /** Controlled open state of the editor. An open editor always has a row: a blank one when there are no rules. */
  open?: boolean
  defaultOpen?: boolean
  onOpenChange?: (open: boolean) => void
  className?: string
}
