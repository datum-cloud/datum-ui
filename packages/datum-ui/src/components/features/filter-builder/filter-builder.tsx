'use client'

import type { ChangeEvent } from 'react'
import type {
  EnumFilterField,
  FilterBuilderLabels,
  FilterBuilderProps,
  FilterConjunction,
  FilterField,
  FilterOperator,
  FilterOption,
  FilterRule,
  FilterRuleSet,
} from './types'
import { ChevronDown, ListFilter, Plus, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { cn } from '../../../utils/cn'
import { Button } from '../../base/button'
import { Checkbox } from '../../base/checkbox'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '../../base/command'
import { useControllableState } from '../../base/hooks'
import { Input } from '../../base/input'
import { Popover, PopoverContent, PopoverTrigger } from '../../base/popover'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../base/select'
import { Text } from '../../base/typography'
import { Icon } from '../../icons/icon-wrapper'
import { resolveFilterBuilderLabels } from './labels'
import {
  blankRule,
  EMPTY_RULE_SET,
  emptyValue,
  enumOptionCounts,
  fieldOperators,
  isRuleComplete,
  reconcileRules,
  rulesSignature,
  seedRules,
  VALUE_KIND,
} from './utils/rules'

/**
 * Rule-based filtering: `Where [field] [operator] [value]` rows joined by one
 * AND / OR switch, edited in a popover behind a `Filter (n) ×` button. Rules
 * can repeat a field and use operators, which a one-value-per-column filter
 * can't express. The builder only edits the rule set: apply it to client
 * rows with `applyRules`, or translate it into a server query.
 */

// One look for every control in a rule row. SelectTrigger (min-h-10, filled)
// and Input (h-10, rounded-lg) are sized for forms.
const controlClassName
  = 'border-input-border h-8 min-h-8 rounded-md bg-transparent px-2.5 py-0 text-sm font-normal shadow-none'

const ALL_CONJUNCTIONS: readonly FilterConjunction[] = ['and', 'or']

/** Options shown at once; typing narrows the rest (some fields carry thousands). */
const MAX_VISIBLE_OPTIONS = 50
const SEARCH_DEBOUNCE_MS = 300

/** Plain text of an option: what search matches and what a screen reader hears. */
function optionSearchText(option: FilterOption): string {
  if (option.searchText)
    return option.searchText
  if (typeof option.label === 'string')
    return option.label
  return option.value
}

function FilterOptionRow({ option, count }: { option: FilterOption, count: number | undefined }) {
  return (
    <>
      {option.icon && <span className="flex shrink-0 items-center [&_svg]:size-4">{option.icon}</span>}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate">{option.label}</span>
        {option.description && (
          <Text as="span" size="xs" textColor="muted" className="truncate">{option.description}</Text>
        )}
      </span>
      {typeof count === 'number' && (
        <Text as="span" size="xs" textColor="muted" className="shrink-0 tabular-nums">{count}</Text>
      )}
    </>
  )
}

/** Toolbar control: `Filter (n)` opens the rule editor; `×` clears every rule. */
export function FilterBuilder<TData = unknown>({
  fields,
  value: valueProp,
  defaultValue,
  onChange,
  data,
  conjunctions,
  labels: labelOverrides,
  disabled = false,
  theme = 'borderless',
  size = 'xs',
  align = 'end',
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  className,
}: FilterBuilderProps<TData>) {
  const labels = useMemo(() => resolveFilterBuilderLabels(labelOverrides), [labelOverrides])
  const allowed = conjunctions?.length ? conjunctions : ALL_CONJUNCTIONS
  const [stored, setStored] = useControllableState<FilterRuleSet>(
    valueProp,
    defaultValue ?? { ...EMPTY_RULE_SET, conjunction: allowed[0]! },
    onChange,
  )
  const [open, setOpen] = useControllableState(openProp, defaultOpen, onOpenChange)

  // A set carrying a conjunction that isn't allowed reads as the first allowed one.
  const conjunction = allowed.includes(stored.conjunction) ? stored.conjunction : allowed[0]!
  const firstField = fields[0]
  const activeCount = stored.rules.filter(isRuleComplete).length
  const outlined = theme === 'outline'

  // The editor's rows are its own state, not the value: the value holds the
  // rules that filter, the rows also hold the ones still being written. So a
  // host whose value can't carry an unfinished rule (one kept in the URL, or
  // derived from another model) still gets a working editor, and an open
  // editor always has at least one row.
  const [rows, setRows] = useState<FilterRule[]>(() => (open ? seedRules(stored.rules, firstField) : []))
  const [wasOpen, setWasOpen] = useState(open)
  const valueSignature = rulesSignature(stored.rules)
  const [seenSignature, setSeenSignature] = useState(valueSignature)
  // What the value holds as far as the editor knows: what it last saw, or
  // last asked for. An edit that doesn't change it (a new blank row) is not
  // reported.
  const [sentSignature, setSentSignature] = useState(valueSignature)
  if (open !== wasOpen) {
    // Opened, however that happened (a click, `open`, `defaultOpen`).
    setWasOpen(open)
    if (open)
      setRows(seedRules(stored.rules, firstField))
  }
  if (valueSignature !== seenSignature) {
    setSeenSignature(valueSignature)
    setSentSignature(valueSignature)
    // The value changed under the open editor, and not to what the rows say.
    if (open && wasOpen && rulesSignature(rows) !== valueSignature)
      setRows(seedRules(reconcileRules(rows, stored.rules), firstField))
  }

  /** Report the rules that filter, when they differ from what the value holds. */
  const commit = (nextRows: readonly FilterRule[], nextConjunction: FilterConjunction = conjunction) => {
    const signature = rulesSignature(nextRows)
    if (signature === sentSignature && nextConjunction === stored.conjunction)
      return
    setSentSignature(signature)
    setStored({ conjunction: nextConjunction, rules: nextRows.filter(isRuleComplete) })
  }
  const edit = (nextRows: FilterRule[]) => {
    setRows(nextRows)
    commit(nextRows)
  }
  /** Drop every rule and close: the rows stay as they are while the panel fades out. */
  const clear = () => {
    commit([])
    if (open)
      setOpen(false)
  }
  const removeRow = (id: string) => {
    const next = rows.filter(row => row.id !== id)
    // Removing the last row closes the editor rather than leaving it empty.
    if (next.length === 0)
      clear()
    else
      edit(next)
  }
  const ruleSet: FilterRuleSet = { conjunction, rules: rows }
  // Nothing to clear while the only row is the blank one.
  const canClear = rows.length > 1 || rows.some(isRuleComplete)

  return (
    // Joined `Filter n | ×` pill once rules apply.
    <div
      data-slot="filter-builder"
      className={cn(
        'flex shrink-0 items-center',
        outlined ? 'rounded-lg' : 'rounded-md',
        activeCount > 0 && 'bg-muted',
        className,
      )}
    >
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="secondary"
            theme={theme}
            size={size}
            disabled={disabled || !firstField}
            className={cn(outlined && 'gap-1.5 font-normal', activeCount > 0 && 'rounded-r-none')}
            icon={<Icon icon={ListFilter} size={14} aria-hidden />}
            data-slot="filter-builder-trigger"
          >
            {labels.filter}
            {/* Unrendered in a flex row; keeps the accessible name "Filter 2", not "Filter2". */}
            {activeCount > 0 && ' '}
            {activeCount > 0 && (
              <Text
                as="span"
                size="xs"
                weight="medium"
                className="bg-background flex h-4 min-w-4 items-center justify-center rounded-full px-1 tabular-nums"
                data-slot="filter-builder-count"
              >
                {activeCount}
              </Text>
            )}
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align={align}
          aria-label={labels.filter}
          className="w-[min(44rem,calc(100vw-2rem))] p-3"
          // Focus the panel, not its first select: no focus ring on every
          // open, and Tab still starts at the first control. A blank row's
          // input has already taken focus (autoFocus); leave it there.
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            const panel = event.target
            if (panel instanceof HTMLElement && !panel.contains(document.activeElement))
              panel.focus()
          }}
        >
          <div className="flex flex-col gap-2">
            {rows.map((rule, index) => (
              <RuleRow
                key={rule.id}
                rule={rule}
                index={index}
                fields={fields}
                data={data}
                ruleSet={ruleSet}
                conjunctions={allowed}
                labels={labels}
                onConjunctionChange={next => commit(rows, next)}
                onChange={patch => edit(rows.map(row => (row.id === rule.id ? { ...row, ...patch } : row)))}
                onRemove={() => removeRow(rule.id)}
              />
            ))}
          </div>
          <div className="mt-3 flex items-center justify-between gap-2">
            <Button
              type="secondary"
              theme="borderless"
              size="xs"
              icon={<Icon icon={Plus} size={14} aria-hidden />}
              onClick={() => {
                if (firstField)
                  edit([...rows, blankRule(firstField, rows)])
              }}
            >
              {labels.addFilter}
            </Button>
            {canClear && (
              <Button type="secondary" theme="borderless" size="xs" onClick={clear}>
                {labels.clearAll}
              </Button>
            )}
          </div>
        </PopoverContent>
      </Popover>
      {activeCount > 0 && (
        <Button
          type="secondary"
          theme={theme}
          size="icon"
          disabled={disabled}
          aria-label={labels.clearFilters}
          className={cn(size === 'small' ? 'size-9' : 'size-7', 'rounded-l-none', outlined ? 'border-l-0' : 'border-background border-l')}
          icon={<Icon icon={X} size={14} aria-hidden />}
          onClick={clear}
          data-slot="filter-builder-clear"
        />
      )}
    </div>
  )
}

interface RuleRowProps<TData> {
  rule: FilterRule
  index: number
  fields: readonly FilterField<TData>[]
  data: readonly TData[] | undefined
  ruleSet: FilterRuleSet
  conjunctions: readonly FilterConjunction[]
  labels: FilterBuilderLabels
  onConjunctionChange: (conjunction: FilterConjunction) => void
  onChange: (patch: Partial<FilterRule>) => void
  onRemove: () => void
}

function RuleRow<TData>({
  rule,
  index,
  fields,
  data,
  ruleSet,
  conjunctions,
  labels,
  onConjunctionChange,
  onChange,
  onRemove,
}: RuleRowProps<TData>) {
  const field = fields.find(f => f.id === rule.field) ?? fields[0]
  if (!field)
    return null

  let lead = <Text size="sm" textColor="muted" className="pl-2">{labels[ruleSet.conjunction]}</Text>
  if (index === 0) {
    lead = <Text size="sm" textColor="muted" className="pl-2">{labels.where}</Text>
  }
  else if (index === 1 && conjunctions.length > 1) {
    // Only the second row edits the conjunction; later rows echo it.
    lead = (
      <Select value={ruleSet.conjunction} onValueChange={v => onConjunctionChange(v as FilterConjunction)}>
        <SelectTrigger aria-label={labels.conjunction} className={cn(controlClassName, 'w-full gap-1 px-2')}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {conjunctions.map(c => <SelectItem key={c} value={c}>{labels[c]}</SelectItem>)}
        </SelectContent>
      </Select>
    )
  }

  return (
    <div
      role="group"
      aria-label={labels.rule(index + 1)}
      data-slot="filter-builder-rule"
      className="flex flex-wrap items-center gap-2"
    >
      {/* Wide enough for "and" beside the select's chevron. */}
      <div className="w-18 shrink-0">{lead}</div>
      <Select
        value={field.id}
        onValueChange={(id) => {
          const next = fields.find(f => f.id === id)
          if (!next)
            return
          const op = fieldOperators(next)[0]!
          onChange({ field: next.id, op, value: emptyValue(op) })
        }}
      >
        <SelectTrigger aria-label={labels.field} className={cn(controlClassName, 'w-40')}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {fields.map(f => <SelectItem key={f.id} value={f.id}>{f.label}</SelectItem>)}
        </SelectContent>
      </Select>
      <Select
        value={rule.op}
        onValueChange={(v) => {
          const op = v as FilterOperator
          // Keep the value when the input stays the same shape (contains → is).
          onChange(VALUE_KIND[op] === VALUE_KIND[rule.op] ? { op } : { op, value: emptyValue(op) })
        }}
      >
        <SelectTrigger aria-label={labels.operator} className={cn(controlClassName, 'w-40')}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {fieldOperators(field).map(op => <SelectItem key={op} value={op}>{labels.operators[op]}</SelectItem>)}
        </SelectContent>
      </Select>
      {/* The narrow minimum keeps the row's × beside the value when the row wraps on a phone. */}
      <div className="flex min-w-24 flex-1 items-center gap-2">
        <RuleValueInput
          rule={rule}
          field={field}
          fields={fields}
          data={data}
          ruleSet={ruleSet}
          labels={labels}
          onChange={value => onChange({ value })}
        />
      </div>
      <Button
        type="secondary"
        theme="borderless"
        size="icon"
        aria-label={labels.removeFilter}
        className="size-7 shrink-0"
        icon={<Icon icon={X} size={14} aria-hidden />}
        onClick={onRemove}
      />
    </div>
  )
}

interface RuleValueInputProps<TData> {
  rule: FilterRule
  field: FilterField<TData>
  fields: readonly FilterField<TData>[]
  data: readonly TData[] | undefined
  ruleSet: FilterRuleSet
  labels: FilterBuilderLabels
  onChange: (value: string | string[]) => void
}

function RuleValueInput<TData>({ rule, field, fields, data, ruleSet, labels, onChange }: RuleValueInputProps<TData>) {
  const kind = VALUE_KIND[rule.op]
  if (kind === 'none')
    return null
  if (kind === 'list') {
    return field.type === 'enum'
      ? (
          <EnumValuePicker
            selected={Array.isArray(rule.value) ? rule.value : []}
            ruleId={rule.id}
            field={field}
            fields={fields}
            data={data}
            ruleSet={ruleSet}
            labels={labels}
            onChange={onChange}
          />
        )
      : null
  }

  const text = typeof rule.value === 'string' ? rule.value : ''
  const common = {
    'value': text,
    'aria-label': labels.value,
    'onChange': (event: ChangeEvent<HTMLInputElement>) => onChange(event.target.value),
  }
  switch (kind) {
    case 'number':
      return <Input {...common} type="number" className={cn(controlClassName, 'w-28')} autoFocus />
    case 'days':
      return (
        <>
          <Input {...common} type="number" min={1} className={cn(controlClassName, 'w-20')} autoFocus />
          <Text size="sm" textColor="muted">{labels.days}</Text>
        </>
      )
    case 'date':
      return <Input {...common} type="date" className={controlClassName} />
    default:
      return <Input {...common} placeholder={field.label} className={controlClassName} autoFocus />
  }
}

interface EnumValuePickerProps<TData> {
  selected: string[]
  ruleId: string
  field: EnumFilterField<TData>
  fields: readonly FilterField<TData>[]
  data: readonly TData[] | undefined
  ruleSet: FilterRuleSet
  labels: FilterBuilderLabels
  onChange: (value: string[]) => void
}

/** Multi-select over an enum field's options, with counts when there is a source for them. */
function EnumValuePicker<TData>({
  selected,
  ruleId,
  field,
  fields,
  data,
  ruleSet,
  labels,
  onChange,
}: EnumValuePickerProps<TData>) {
  const [query, setQuery] = useState('')
  const optionsByValue = useMemo(() => new Map(field.options.map(o => [o.value, o])), [field.options])
  const picked = selected.map(v => optionsByValue.get(v) ?? { value: v, label: v })

  const { onSearchChange } = field
  useEffect(() => {
    if (!onSearchChange)
      return
    const timer = setTimeout(() => onSearchChange(query.trim()), SEARCH_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [query, onSearchChange])

  // An option's own count (from the server) wins; otherwise count the rows.
  const derived = useMemo(
    () => (data ? enumOptionCounts(data, ruleSet, ruleId, fields, field) : undefined),
    [data, ruleSet, ruleId, fields, field],
  )
  const countOf = (option: FilterOption) => option.count ?? derived?.get(option.value)

  // Selected values first (even ones whose option hasn't loaded), then matches.
  const q = query.trim().toLowerCase()
  const rest = field.options.filter(
    o => !selected.includes(o.value) && `${optionSearchText(o)} ${o.description ?? ''}`.toLowerCase().includes(q),
  )
  const visible = [...picked, ...rest.slice(0, MAX_VISIBLE_OPTIONS)]

  const toggle = (value: string) =>
    onChange(selected.includes(value) ? selected.filter(v => v !== value) : [...selected, value])

  const summary = picked.map(optionSearchText).join(', ')
  let empty = labels.noResults
  if (field.isSearching)
    empty = labels.searching
  else if (!query && field.emptyHint)
    empty = field.emptyHint

  return (
    <Popover onOpenChange={next => !next && setQuery('')}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={summary ? `${labels.value}: ${summary}` : labels.value}
          className={cn(
            controlClassName,
            'hover:bg-muted/50 focus-visible:border-input-focus-border flex w-full min-w-0 cursor-pointer items-center gap-1.5 border text-left transition-colors outline-none focus-visible:shadow-(--input-focus-shadow)',
          )}
        >
          {picked.length > 0
            ? (
                <>
                  <span className="min-w-0 truncate">{picked[0]!.label}</span>
                  {picked.length > 1 && (
                    <Text as="span" size="sm" textColor="muted">
                      +
                      {picked.length - 1}
                    </Text>
                  )}
                </>
              )
            : <Text as="span" size="sm" textColor="muted">{labels.select}</Text>}
          <Icon icon={ChevronDown} size={14} aria-hidden className="text-muted-foreground ml-auto shrink-0" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" aria-label={field.label} className="w-64 p-0">
        {/* Filtering is ours (cap + async options), not cmdk's. `label` names the search input. */}
        <Command shouldFilter={false} label={labels.search}>
          <CommandInput placeholder={labels.search} value={query} onValueChange={setQuery} />
          <CommandList label={field.label}>
            <CommandEmpty>{empty}</CommandEmpty>
            <CommandGroup>
              {visible.map((option) => {
                const checked = selected.includes(option.value)
                return (
                  <CommandItem
                    key={option.value}
                    value={option.value}
                    aria-checked={checked}
                    onSelect={() => toggle(option.value)}
                  >
                    {/* The option carries the state (`aria-checked`); the box is its picture.
                        CommandItem greys any svg without a text-* class, which would tint
                        the tick muted, so pin it back to the checked colour. */}
                    <Checkbox
                      checked={checked}
                      tabIndex={-1}
                      aria-hidden
                      className="[&_svg]:!text-primary-foreground pointer-events-none shrink-0"
                    />
                    <FilterOptionRow option={option} count={countOf(option)} />
                  </CommandItem>
                )
              })}
            </CommandGroup>
          </CommandList>
          {/* With options on screen the empty state can't say it: more results are on their way. */}
          {field.isSearching && visible.length > 0 && (
            <div role="status" className="text-muted-foreground border-t px-3 py-1.5 text-xs" data-slot="filter-builder-searching">
              {labels.searching}
            </div>
          )}
        </Command>
      </PopoverContent>
    </Popover>
  )
}
