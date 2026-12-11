/// <reference types="@testing-library/jest-dom/vitest" />
import type { FilterBuilderProps, FilterField, FilterRule, FilterRuleSet } from '../types'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { FilterBuilder } from '../filter-builder'
import { parseRuleSet, serializeRuleSet } from '../utils/serialize'

interface Row {
  name: string
  status: string
  score: number
}

const rows: Row[] = [
  { name: 'Ada', status: 'Pending', score: 1 },
  { name: 'Bo', status: 'Approved', score: 2 },
  { name: 'Cy', status: 'Approved', score: 3 },
]

const fields: FilterField<Row>[] = [
  { id: 'name', label: 'Name', type: 'text' },
  {
    id: 'status',
    label: 'Status',
    type: 'enum',
    options: [
      { value: 'Pending', label: 'Pending' },
      { value: 'Approved', label: 'Approved' },
    ],
  },
  { id: 'score', label: 'Score', type: 'number' },
  { id: 'created', label: 'Created', type: 'date' },
]

const rule = (id: string, field: string, op: FilterRule['op'], value: FilterRule['value']): FilterRule => ({ id, field, op, value })

function Harness({
  initial = { conjunction: 'and', rules: [] },
  onChange,
  ...props
}: Partial<FilterBuilderProps<Row>> & { initial?: FilterRuleSet }) {
  const [value, setValue] = useState<FilterRuleSet>(initial)
  return (
    <FilterBuilder
      fields={fields}
      {...props}
      value={value}
      onChange={(next) => {
        setValue(next)
        onChange?.(next)
      }}
    />
  )
}

const trigger = () => screen.getByRole('button', { name: /^Filter/ })
const ruleRows = () => screen.queryAllByRole('group', { name: /^Filter \d+$/ })
const last = (mock: ReturnType<typeof vi.fn>) => mock.mock.lastCall?.[0] as FilterRuleSet

async function choose(user: ReturnType<typeof userEvent.setup>, row: HTMLElement, control: string, option: string) {
  await user.click(within(row).getByRole('combobox', { name: control }))
  await user.click(await screen.findByRole('option', { name: option }))
}

describe('filter builder', () => {
  it('opens on a blank row for the first field and adds more', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    expect(trigger()).toHaveAccessibleName('Filter')

    await user.click(trigger())
    await waitFor(() => expect(ruleRows()).toHaveLength(1))
    const [first] = ruleRows()
    expect(within(first!).getByText('Where')).toBeInTheDocument()
    expect(within(first!).getByRole('combobox', { name: 'Field' })).toHaveTextContent('Name')
    expect(within(first!).getByRole('combobox', { name: 'Operator' })).toHaveTextContent('contains')
    expect(within(first!).getByRole('textbox', { name: 'Value' })).toHaveValue('')

    await user.click(screen.getByRole('button', { name: 'Add filter' }))
    expect(ruleRows()).toHaveLength(2)
    // Rows with no value yet are the editor's own: nothing filters, so nothing is reported.
    expect(onChange).not.toHaveBeenCalled()

    await user.type(within(ruleRows()[1]!).getByRole('textbox', { name: 'Value' }), 'b')
    expect(last(onChange).rules).toEqual([rule('r1', 'name', 'contains', 'b')])
  })

  it('sizes the trigger and its clear button: 28px by default, 36px with size="small"', () => {
    const applied: FilterRuleSet = { conjunction: 'and', rules: [rule('r1', 'name', 'contains', 'a')] }
    const clearButton = () => screen.getByRole('button', { name: 'Clear filters' })
    const { unmount } = render(<Harness initial={applied} />)
    expect(trigger()).toHaveClass('h-7')
    expect(clearButton()).toHaveClass('size-7')
    unmount()

    render(<Harness initial={applied} size="small" />)
    expect(trigger()).toHaveClass('h-9')
    expect(trigger()).not.toHaveClass('h-7')
    expect(clearButton()).toHaveClass('size-9')
    expect(clearButton()).not.toHaveClass('size-7')
  })

  it('counts only complete rules on the button', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(trigger())
    await user.type(await screen.findByRole('textbox', { name: 'Value' }), 'ada')
    expect(trigger()).toHaveAccessibleName('Filter 1')
    await user.click(screen.getByRole('button', { name: 'Add filter' }))
    // The new row has no value yet.
    expect(trigger()).toHaveAccessibleName('Filter 1')
  })

  it('removes one rule', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(
      <Harness
        onChange={onChange}
        initial={{ conjunction: 'and', rules: [rule('a', 'name', 'contains', 'ada'), rule('b', 'score', 'gt', '1')] }}
      />,
    )
    await user.click(trigger())
    await waitFor(() => expect(ruleRows()).toHaveLength(2))
    await user.click(within(ruleRows()[0]!).getByRole('button', { name: 'Remove filter' }))
    expect(ruleRows()).toHaveLength(1)
    expect(last(onChange).rules).toEqual([rule('b', 'score', 'gt', '1')])
  })

  it('clears every rule from the editor and from the × on the button', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const initial: FilterRuleSet = { conjunction: 'or', rules: [rule('a', 'name', 'contains', 'ada'), rule('b', 'score', 'gt', '1')] }
    const { unmount } = render(<Harness onChange={onChange} initial={initial} />)
    await user.click(trigger())
    await user.click(await screen.findByRole('button', { name: 'Clear all filters' }))
    // Clearing also closes the editor.
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(last(onChange)).toEqual({ conjunction: 'or', rules: [] })
    expect(trigger()).toHaveAccessibleName('Filter')
    unmount()

    render(<Harness onChange={onChange} initial={initial} />)
    expect(trigger()).toHaveAccessibleName('Filter 2')
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(last(onChange)).toEqual({ conjunction: 'or', rules: [] })
    expect(trigger()).toHaveAccessibleName('Filter')
    expect(screen.queryByRole('button', { name: 'Clear filters' })).toBeNull()
  })

  it('resets the operator and value when the field changes, and keeps the value across like operators', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Harness onChange={onChange} initial={{ conjunction: 'and', rules: [rule('a', 'name', 'contains', 'ada')] }} />)
    await user.click(trigger())
    const row = () => ruleRows()[0]!
    await waitFor(() => expect(ruleRows()).toHaveLength(1))

    // contains → is: the same text input, so the text stays.
    await choose(user, row(), 'Operator', 'is')
    expect(last(onChange).rules[0]).toEqual(rule('a', 'name', 'is', 'ada'))
    // is → is empty: no input at all.
    await choose(user, row(), 'Operator', 'is empty')
    expect(last(onChange).rules[0]).toEqual(rule('a', 'name', 'isEmpty', ''))
    expect(within(row()).queryByRole('textbox')).toBeNull()

    // A new field starts over: its first operator and no value, so nothing filters.
    await choose(user, row(), 'Field', 'Status')
    expect(last(onChange).rules).toEqual([])
    expect(within(row()).getByRole('combobox', { name: 'Operator' })).toHaveTextContent('is any of')
    expect(within(row()).getByRole('button', { name: 'Value' })).toHaveTextContent('Select…')

    await choose(user, row(), 'Field', 'Score')
    expect(within(row()).getByRole('combobox', { name: 'Operator' })).toHaveTextContent('equals')
    expect(within(row()).getByRole('spinbutton', { name: 'Value' })).toHaveValue(null)
    await user.type(within(row()).getByRole('spinbutton', { name: 'Value' }), '2')
    expect(last(onChange).rules).toEqual([rule('a', 'score', 'eq', '2')])
  })

  it('drops unfinished rules when the editor closes', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Harness onChange={onChange} initial={{ conjunction: 'and', rules: [rule('a', 'name', 'contains', 'ada')] }} />)
    await user.click(trigger())
    await user.click(await screen.findByRole('button', { name: 'Add filter' }))
    expect(ruleRows()).toHaveLength(2)
    await user.keyboard('{Escape}')
    await waitFor(() => expect(ruleRows()).toHaveLength(0))
    // The value never held the unfinished row, so closing reports nothing.
    expect(onChange).not.toHaveBeenCalled()
    expect(trigger()).toHaveAccessibleName('Filter 1')
    await user.click(trigger())
    await waitFor(() => expect(ruleRows()).toHaveLength(1))
  })

  it('lets the second row switch the conjunction, and later rows echo it', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const rules = [rule('a', 'name', 'contains', 'a'), rule('b', 'name', 'contains', 'b'), rule('c', 'name', 'contains', 'c')]
    render(<Harness onChange={onChange} initial={{ conjunction: 'and', rules }} />)
    await user.click(trigger())
    await waitFor(() => expect(ruleRows()).toHaveLength(3))
    expect(within(ruleRows()[2]!).getByText('and')).toBeInTheDocument()
    await choose(user, ruleRows()[1]!, 'Conjunction', 'or')
    expect(last(onChange).conjunction).toBe('or')
    expect(within(ruleRows()[2]!).getByText('or')).toBeInTheDocument()
  })

  it('hides the conjunction picker when only one is allowed, and always writes that one', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const rules = [rule('a', 'name', 'contains', 'a'), rule('b', 'name', 'contains', 'b')]
    render(<Harness onChange={onChange} conjunctions={['and']} initial={{ conjunction: 'or', rules }} />)
    await user.click(trigger())
    await waitFor(() => expect(ruleRows()).toHaveLength(2))
    expect(screen.queryByRole('combobox', { name: 'Conjunction' })).toBeNull()
    expect(within(ruleRows()[1]!).getByText('and')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Add filter' }))
    expect(last(onChange).conjunction).toBe('and')
  })

  it('offers only the operators a field allows', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const restricted: FilterField<Row>[] = [
      { id: 'status', label: 'Status', type: 'enum', operators: ['noneOf'], options: [{ value: 'Pending', label: 'Pending' }] },
    ]
    render(<Harness fields={restricted} onChange={onChange} />)
    await user.click(trigger())
    await waitFor(() => expect(ruleRows()).toHaveLength(1))
    expect(within(ruleRows()[0]!).getByRole('combobox', { name: 'Operator' })).toHaveTextContent('is none of')
    await user.click(within(ruleRows()[0]!).getByRole('combobox', { name: 'Operator' }))
    expect((await screen.findAllByRole('option')).map(o => o.textContent)).toEqual(['is none of'])
  })

  it('picks enum values, pins the picked ones first and names them on the trigger', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Harness onChange={onChange} initial={{ conjunction: 'and', rules: [rule('a', 'status', 'anyOf', [])] }} />)
    await user.click(trigger())
    await user.click(await screen.findByRole('button', { name: 'Value' }))
    const options = () => screen.getAllByRole('option')
    expect(options().map(o => o.textContent)).toEqual(['Pending', 'Approved'])

    await user.click(screen.getByRole('option', { name: 'Approved' }))
    expect(last(onChange).rules[0]?.value).toEqual(['Approved'])
    expect(options().map(o => o.textContent)).toEqual(['Approved', 'Pending'])
    expect(screen.getByRole('option', { name: 'Approved' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('option', { name: 'Pending' })).toHaveAttribute('aria-checked', 'false')

    await user.click(screen.getByRole('option', { name: 'Pending' }))
    expect(last(onChange).rules[0]?.value).toEqual(['Approved', 'Pending'])
    const value = screen.getByRole('button', { name: 'Value: Approved, Pending', hidden: true })
    expect(value).toHaveTextContent('Approved+1')

    await user.click(screen.getByRole('option', { name: 'Approved' }))
    expect(last(onChange).rules[0]?.value).toEqual(['Pending'])
  })

  it('narrows enum options by search text and description', async () => {
    const user = userEvent.setup()
    const people: FilterField<Row>[] = [{
      id: 'owner',
      label: 'Owner',
      type: 'enum',
      options: [
        { value: 'u1', label: <b>Ada Lovelace</b>, searchText: 'Ada Lovelace', description: 'ada@example.com' },
        { value: 'u2', label: 'Bo Diddley', description: 'bo@example.com' },
      ],
    }]
    render(<Harness fields={people} />)
    await user.click(trigger())
    await user.click(await screen.findByRole('button', { name: 'Value' }))
    const search = screen.getByRole('combobox', { name: 'Search…' })
    await user.type(search, 'lovel')
    expect(screen.getAllByRole('option').map(o => o.textContent)).toEqual(['Ada Lovelaceada@example.com'])
    await user.clear(search)
    await user.type(search, 'bo@')
    expect(screen.getAllByRole('option').map(o => o.textContent)).toEqual(['Bo Diddleybo@example.com'])
    await user.clear(search)
    await user.type(search, 'zzz')
    expect(screen.queryAllByRole('option')).toHaveLength(0)
    expect(screen.getByText('No results.')).toBeInTheDocument()
  })

  it('shows counts from the options, else from data, else none', async () => {
    const user = userEvent.setup()
    const openPicker = async () => {
      await user.click(trigger())
      await user.click(await screen.findByRole('button', { name: 'Value' }))
      return screen.getAllByRole('option').map(o => o.textContent)
    }
    const initial: FilterRuleSet = { conjunction: 'and', rules: [rule('a', 'status', 'anyOf', [])] }

    // Neither: no count.
    const none = render(<Harness initial={initial} />)
    expect(await openPicker()).toEqual(['Pending', 'Approved'])
    none.unmount()

    // From the rows.
    const derived = render(<Harness initial={initial} data={rows} />)
    expect(await openPicker()).toEqual(['Pending1', 'Approved2'])
    derived.unmount()

    // An option's own count wins over the rows; the other option still counts them.
    const counted: FilterField<Row>[] = [{
      id: 'status',
      label: 'Status',
      type: 'enum',
      options: [
        { value: 'Pending', label: 'Pending', count: 41 },
        { value: 'Approved', label: 'Approved' },
      ],
    }]
    const own = render(<Harness fields={counted} initial={initial} data={rows} />)
    expect(await openPicker()).toEqual(['Pending41', 'Approved2'])
    own.unmount()

    render(<Harness fields={counted} initial={initial} />)
    expect(await openPicker()).toEqual(['Pending41', 'Approved'])
  })

  it('debounces async search and shows the searching and hint states', async () => {
    const user = userEvent.setup()
    const onSearchChange = vi.fn()
    const asyncField = (extra: object): FilterField<Row>[] => [{
      id: 'org',
      label: 'Organization',
      type: 'enum',
      options: [],
      onSearchChange,
      emptyHint: 'Type to search organizations',
      ...extra,
    }]
    const { rerender } = render(<Harness fields={asyncField({})} />)
    await user.click(trigger())
    await user.click(await screen.findByRole('button', { name: 'Value' }))
    expect(screen.getByText('Type to search organizations')).toBeInTheDocument()
    await user.type(screen.getByRole('combobox', { name: 'Search…' }), 'acme')
    await waitFor(() => expect(onSearchChange).toHaveBeenLastCalledWith('acme'))
    // One call for the settled text, not one per keystroke.
    expect(onSearchChange.mock.calls.filter(([q]) => q !== '' && q !== 'acme')).toHaveLength(0)
    rerender(<Harness fields={asyncField({ isSearching: true })} />)
    expect(screen.getByText('Searching…')).toBeInTheDocument()
    // With results already listed, the search still says it is working.
    rerender(<Harness fields={asyncField({ isSearching: true, options: [{ value: 'o1', label: 'Acme Labs' }] })} />)
    expect(screen.getByRole('option', { name: 'Acme Labs' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Searching…')
    rerender(<Harness fields={asyncField({ options: [{ value: 'o1', label: 'Acme Labs' }] })} />)
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('takes every string from labels', async () => {
    const user = userEvent.setup()
    render(
      <Harness
        initial={{ conjunction: 'and', rules: [rule('a', 'name', 'contains', 'ada'), rule('b', 'status', 'anyOf', [])] }}
        labels={{
          filter: 'Filtrer',
          where: 'Où',
          and: 'et',
          addFilter: 'Ajouter un filtre',
          clearAll: 'Tout effacer',
          clearFilters: 'Effacer les filtres',
          removeFilter: 'Retirer le filtre',
          select: 'Choisir…',
          field: 'Champ',
          rule: index => `Filtre ${index}`,
          operators: { contains: 'contient' },
        }}
      />,
    )
    await user.click(screen.getByRole('button', { name: 'Filtrer 1' }))
    const [first, second] = await screen.findAllByRole('group', { name: /^Filtre \d$/ })
    expect(within(first!).getByText('Où')).toBeInTheDocument()
    expect(within(first!).getByRole('combobox', { name: 'Champ' })).toBeInTheDocument()
    // Overridden, and one left at its default.
    expect(within(first!).getByRole('combobox', { name: 'Operator' })).toHaveTextContent('contient')
    expect(within(second!).getByText('Choisir…')).toBeInTheDocument()
    expect(within(second!).getByRole('button', { name: 'Retirer le filtre' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ajouter un filtre' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tout effacer' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Effacer les filtres', hidden: true })).toBeInTheDocument()
  })

  it('holds its own state from defaultValue when uncontrolled', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(
      <FilterBuilder
        fields={fields}
        defaultValue={{ conjunction: 'and', rules: [rule('a', 'name', 'contains', 'ada')] }}
        onChange={onChange}
      />,
    )
    expect(trigger()).toHaveAccessibleName('Filter 1')
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(trigger()).toHaveAccessibleName('Filter')
    expect(onChange).toHaveBeenLastCalledWith({ conjunction: 'and', rules: [] })
  })

  describe('an open editor always has a row', () => {
    const blankRow = () => {
      expect(ruleRows()).toHaveLength(1)
      const [row] = ruleRows()
      expect(within(row!).getByText('Where')).toBeInTheDocument()
      expect(within(row!).getByRole('combobox', { name: 'Field' })).toHaveTextContent('Name')
      expect(within(row!).getByRole('textbox', { name: 'Value' })).toHaveValue('')
    }

    it('seeds a blank row for defaultOpen with no rules', async () => {
      const onChange = vi.fn()
      render(<FilterBuilder fields={fields} defaultOpen onChange={onChange} />)
      await waitFor(blankRow)
      expect(onChange).not.toHaveBeenCalled()
      // A blank starter row is nothing to clear.
      expect(screen.getByRole('button', { name: 'Add filter' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Clear all filters' })).toBeNull()
    })

    it('seeds a blank row when a host opens it through the open prop', async () => {
      const { rerender } = render(<FilterBuilder fields={fields} open={false} value={{ conjunction: 'and', rules: [] }} />)
      rerender(<FilterBuilder fields={fields} open value={{ conjunction: 'and', rules: [] }} />)
      await waitFor(blankRow)
    })

    it('keeps the blank row when the host passes a fresh, equal value on every render', async () => {
      const user = userEvent.setup()
      // A new object each render, and it never echoes back what onChange reports.
      const view = (tick: number) => (
        <FilterBuilder fields={fields} value={{ conjunction: 'and', rules: [] }} className={`tick-${tick}`} />
      )
      const { rerender } = render(view(0))
      await user.click(trigger())
      await waitFor(blankRow)
      for (let tick = 1; tick <= 3; tick++)
        rerender(view(tick))
      blankRow()
      await user.click(screen.getByRole('button', { name: 'Add filter' }))
      rerender(view(4))
      expect(ruleRows()).toHaveLength(2)
    })

    it('works for a host that keeps only the serialised rules', async () => {
      const user = userEvent.setup()
      // What a URL-backed host does: unfinished rows don't survive the round trip.
      function UrlBacked() {
        const [text, setText] = useState('')
        return (
          <>
            <output data-testid="text">{text}</output>
            <FilterBuilder fields={fields} value={parseRuleSet(text, fields)} onChange={next => setText(serializeRuleSet(next))} />
          </>
        )
      }
      render(<UrlBacked />)
      await user.click(trigger())
      await waitFor(blankRow)
      await user.type(screen.getByRole('textbox', { name: 'Value' }), 'ada')
      expect(screen.getByTestId('text')).toHaveTextContent('and;name:contains:ada')
      expect(screen.getByRole('textbox', { name: 'Value' })).toHaveValue('ada')

      await user.click(screen.getByRole('button', { name: 'Add filter' }))
      expect(ruleRows()).toHaveLength(2)
      // Emptying the first row leaves two unfinished rows and nothing in the URL.
      await user.clear(within(ruleRows()[0]!).getByRole('textbox', { name: 'Value' }))
      expect(screen.getByTestId('text')).toHaveTextContent('')
      expect(ruleRows()).toHaveLength(2)
      await user.type(within(ruleRows()[1]!).getByRole('textbox', { name: 'Value' }), 'bo')
      expect(screen.getByTestId('text')).toHaveTextContent('and;name:contains:bo')
      expect(ruleRows()).toHaveLength(2)
    })

    it('reconciles finished rows with an outside change and leaves unfinished ones alone', async () => {
      const user = userEvent.setup()
      function Host() {
        const [value, setValue] = useState<FilterRuleSet>(() => ({
          conjunction: 'and',
          rules: [rule('a', 'name', 'contains', 'ada'), rule('b', 'score', 'gt', '1')],
        }))
        return (
          <>
            <button type="button" onClick={() => setValue({ conjunction: 'and', rules: [rule('b', 'score', 'gt', '5'), rule('c', 'name', 'is', 'cy')] })}>Elsewhere</button>
            <button type="button" onClick={() => setValue({ conjunction: 'and', rules: [] })}>Emptied</button>
            <FilterBuilder fields={fields} value={value} onChange={setValue} />
          </>
        )
      }
      render(<Host />)
      await user.click(trigger())
      await waitFor(() => expect(ruleRows()).toHaveLength(2))
      await user.click(screen.getByRole('button', { name: 'Add filter' }))
      expect(ruleRows()).toHaveLength(3)

      // Rule a is gone, b changed, c is new; the row being written stays put.
      fireEvent.click(screen.getByRole('button', { name: 'Elsewhere', hidden: true }))
      await waitFor(() => expect(ruleRows()).toHaveLength(3))
      expect(within(ruleRows()[0]!).getByRole('spinbutton', { name: 'Value' })).toHaveValue(5)
      expect(within(ruleRows()[1]!).getByRole('textbox', { name: 'Value' })).toHaveValue('')
      expect(within(ruleRows()[2]!).getByRole('textbox', { name: 'Value' })).toHaveValue('cy')

      // Every rule removed outside: the unfinished row is what remains.
      fireEvent.click(screen.getByRole('button', { name: 'Emptied', hidden: true }))
      await waitFor(() => expect(ruleRows()).toHaveLength(1))
      expect(within(ruleRows()[0]!).getByRole('textbox', { name: 'Value' })).toHaveValue('')
    })

    it('falls back to a blank row when an outside change removes the only rows', async () => {
      const user = userEvent.setup()
      function Host() {
        const [value, setValue] = useState<FilterRuleSet>(() => ({ conjunction: 'and', rules: [rule('a', 'score', 'gt', '1')] }))
        return (
          <>
            <button type="button" onClick={() => setValue({ conjunction: 'and', rules: [] })}>Emptied</button>
            <FilterBuilder fields={fields} value={value} onChange={setValue} />
          </>
        )
      }
      render(<Host />)
      await user.click(trigger())
      await waitFor(() => expect(ruleRows()).toHaveLength(1))
      fireEvent.click(screen.getByRole('button', { name: 'Emptied', hidden: true }))
      await waitFor(blankRow)
    })

    it('closes when its last row is removed, clearing that rule, and reopens on a blank row', async () => {
      const user = userEvent.setup()
      const onChange = vi.fn()
      render(<Harness onChange={onChange} initial={{ conjunction: 'and', rules: [rule('a', 'score', 'gt', '1')] }} />)
      await user.click(trigger())
      await waitFor(() => expect(ruleRows()).toHaveLength(1))
      await user.click(screen.getByRole('button', { name: 'Remove filter' }))
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
      expect(last(onChange)).toEqual({ conjunction: 'and', rules: [] })
      expect(trigger()).toHaveAccessibleName('Filter')

      await user.click(trigger())
      await waitFor(blankRow)
      // Removing the blank row closes too, and there is nothing to report.
      onChange.mockClear()
      await user.click(screen.getByRole('button', { name: 'Remove filter' }))
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
      expect(onChange).not.toHaveBeenCalled()
      await user.click(trigger())
      await waitFor(blankRow)
    })

    it('offers "Clear all filters" only when there is something to clear', async () => {
      const user = userEvent.setup()
      render(<Harness />)
      await user.click(trigger())
      await waitFor(blankRow)
      expect(screen.queryByRole('button', { name: 'Clear all filters' })).toBeNull()
      await user.type(screen.getByRole('textbox', { name: 'Value' }), 'a')
      expect(screen.getByRole('button', { name: 'Clear all filters' })).toBeInTheDocument()
      await user.clear(screen.getByRole('textbox', { name: 'Value' }))
      expect(screen.queryByRole('button', { name: 'Clear all filters' })).toBeNull()
      // Two rows, even blank ones, are worth clearing.
      await user.click(screen.getByRole('button', { name: 'Add filter' }))
      await user.click(screen.getByRole('button', { name: 'Clear all filters' }))
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    })
  })

  it('is disabled without fields, and when asked', () => {
    const { rerender } = render(<FilterBuilder fields={[]} />)
    expect(trigger()).toBeDisabled()
    rerender(<FilterBuilder fields={fields} disabled />)
    expect(trigger()).toBeDisabled()
  })
})
