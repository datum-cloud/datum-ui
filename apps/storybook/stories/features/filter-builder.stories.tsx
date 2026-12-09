import type { FilterField, FilterOption, FilterRuleSet } from '@datum-cloud/datum-ui/filter-builder'
import type { Meta, StoryObj } from 'storybook-react-rsbuild'
import { Badge } from '@datum-cloud/datum-ui/badge'
import { applyRules, FilterBuilder, serializeRuleSet } from '@datum-cloud/datum-ui/filter-builder'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@datum-cloud/datum-ui/table'
import { useCallback, useMemo, useRef, useState } from 'react'

const meta: Meta = {
  title: 'Features/FilterBuilder',
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'A `Filter` button that edits rules: rows reading `Where [field] [operator] [value]`, joined by one '
          + '"and" / "or". Rules can repeat a field and use operators, which one-value-per-column filters cannot.\n\n'
          + 'The builder only edits a `FilterRuleSet` (`value` / `onChange`, or `defaultValue`). Apply it to rows '
          + 'you already hold with `applyRules(data, ruleSet, fields)`, or translate it into a server query. '
          + '`serializeRuleSet` / `parseRuleSet` turn it into a compact string for a query parameter. Every string '
          + 'comes from `labels`, with English defaults.',
      },
    },
  },
  argTypes: {
    defaultOpen: { control: 'boolean', description: 'Start with the editor open.' },
  },
  args: { defaultOpen: false },
}

export default meta
type Story = StoryObj<{ defaultOpen: boolean }>

// --- sample data ---------------------------------------------------------------

type Access = 'Pending' | 'Approved' | 'Suspended' | 'Rejected'

interface User {
  name: string
  email: string
  access: Access
  score: number
  projects: string[]
  createdAt: string
}

const DAY_MS = 86_400_000
const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS).toISOString()

const USERS: User[] = [
  { name: 'Ada Lovelace', email: 'ada@datum.net', access: 'Approved', score: 0.12, projects: ['atlas', 'beacon'], createdAt: daysAgo(2) },
  { name: 'Bo Diddley', email: 'bo@gmail.com', access: 'Pending', score: 0.81, projects: ['beacon'], createdAt: daysAgo(5) },
  { name: 'Cy Twombly', email: 'cy@studio.example', access: 'Rejected', score: 0.93, projects: [], createdAt: daysAgo(40) },
  { name: 'Dee Rees', email: 'dee@datum.net', access: 'Approved', score: 0.05, projects: ['atlas'], createdAt: daysAgo(12) },
  { name: 'Eli Whitney', email: 'eli@gin.example', access: 'Suspended', score: 0.64, projects: ['cinder'], createdAt: daysAgo(90) },
  { name: 'Fay Wray', email: '', access: 'Pending', score: 0.4, projects: ['atlas', 'cinder'], createdAt: daysAgo(1) },
  { name: 'Gus Grissom', email: 'gus@gmail.com', access: 'Approved', score: 0.22, projects: ['beacon'], createdAt: daysAgo(20) },
  { name: 'Hal Ashby', email: 'hal@studio.example', access: 'Pending', score: 0.77, projects: [], createdAt: daysAgo(8) },
]

const ACCESS_BADGE = {
  Pending: 'warning',
  Approved: 'success',
  Suspended: 'muted',
  Rejected: 'danger',
} as const

function AccessBadge({ access }: { access: Access }) {
  return <Badge type={ACCESS_BADGE[access]} theme="light">{access}</Badge>
}

const ACCESS_OPTIONS: FilterOption[] = (Object.keys(ACCESS_BADGE) as Access[]).map(access => ({
  value: access,
  // A rich label; `searchText` is what the picker's search matches.
  label: <AccessBadge access={access} />,
  searchText: access,
}))

const PROJECT_OPTIONS: FilterOption[] = ['atlas', 'beacon', 'cinder'].map(value => ({
  value,
  label: value.charAt(0).toUpperCase() + value.slice(1),
}))

const USER_FIELDS: FilterField<User>[] = [
  { id: 'name', label: 'Name', type: 'text' },
  { id: 'email', label: 'Email', type: 'text' },
  { id: 'access', label: 'Access', type: 'enum', options: ACCESS_OPTIONS },
  // An array value: the row matches when any of its projects does.
  { id: 'projects', label: 'Project', type: 'enum', options: PROJECT_OPTIONS },
  { id: 'score', label: 'Risk score', type: 'number' },
  { id: 'created', label: 'Created', type: 'date', accessor: 'createdAt' },
]

function UserTable({ users }: { users: User[] }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Name</TableHead>
          <TableHead>Email</TableHead>
          <TableHead>Access</TableHead>
          <TableHead>Projects</TableHead>
          <TableHead className="text-right">Risk score</TableHead>
          <TableHead className="text-right">Created</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {users.map(user => (
          <TableRow key={user.name}>
            <TableCell className="font-medium">{user.name}</TableCell>
            <TableCell className="text-muted-foreground">{user.email || '—'}</TableCell>
            <TableCell><AccessBadge access={user.access} /></TableCell>
            <TableCell className="text-muted-foreground">{user.projects.join(', ') || '—'}</TableCell>
            <TableCell className="text-right tabular-nums">{user.score.toFixed(2)}</TableCell>
            <TableCell className="text-muted-foreground text-right">{new Date(user.createdAt).toLocaleDateString()}</TableCell>
          </TableRow>
        ))}
        {users.length === 0 && (
          <TableRow>
            <TableCell colSpan={6} className="text-muted-foreground h-24 text-center">No users match these filters.</TableCell>
          </TableRow>
        )}
      </TableBody>
    </Table>
  )
}

/** A table card with the Filter button in its toolbar and the rule set's string beneath. */
function FilteredUsers({
  fields,
  initial,
  conjunctions,
  defaultOpen,
  counts = true,
}: {
  fields: FilterField<User>[]
  initial: FilterRuleSet
  conjunctions?: readonly ('and' | 'or')[]
  defaultOpen: boolean
  counts?: boolean
}) {
  const [ruleSet, setRuleSet] = useState<FilterRuleSet>(initial)
  const users = useMemo(() => applyRules(USERS, ruleSet, fields), [ruleSet, fields])
  const serialized = serializeRuleSet(ruleSet)
  return (
    <div className="flex max-w-5xl flex-col gap-3">
      <div className="overflow-hidden rounded-md border">
        <div className="flex items-center gap-2 border-b py-1 pr-2 pl-3">
          <span className="text-sm font-medium">Users</span>
          <span className="text-muted-foreground text-xs tabular-nums">
            {users.length}
            {' of '}
            {USERS.length}
          </span>
          <div className="ml-auto">
            <FilterBuilder
              fields={fields}
              data={counts ? USERS : undefined}
              value={ruleSet}
              onChange={setRuleSet}
              conjunctions={conjunctions}
              defaultOpen={defaultOpen}
            />
          </div>
        </div>
        <UserTable users={users} />
      </div>
      <p className="text-muted-foreground font-mono text-xs break-all">
        <span className="font-sans">serializeRuleSet: </span>
        {serialized || '(nothing filtered)'}
      </p>
    </div>
  )
}

// --- stories -------------------------------------------------------------------

export const Basic: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Text, enum, number and date fields over eight rows held in the browser, filtered with `applyRules`. '
          + 'Open Filter to edit the two starting rules, add more, or switch "and" to "or" on the second row. '
          + 'Enum values show how many rows have them (counted from `data`, within what the other rules leave). '
          + 'Unfinished rows are ignored, and dropped when the editor closes. The line under the table is the '
          + 'rule set as `serializeRuleSet` writes it.',
      },
    },
  },
  render: ({ defaultOpen }) => (
    <FilteredUsers
      fields={USER_FIELDS}
      defaultOpen={defaultOpen}
      initial={{
        conjunction: 'and',
        rules: [
          { id: 'r0', field: 'access', op: 'anyOf', value: ['Approved', 'Pending'] },
          { id: 'r1', field: 'created', op: 'lastDays', value: '30' },
        ],
      }}
    />
  ),
}

// A directory too large to list: 400 organizations, searched "on the server".
const ORGANIZATIONS: FilterOption[] = Array.from({ length: 400 }, (_, i) => {
  const words = ['Acme', 'Borealis', 'Cobalt', 'Dynamo', 'Ember', 'Fjord', 'Granite', 'Harbor']
  const kinds = ['Labs', 'Cloud', 'Systems', 'Works', 'Group']
  const name = `${words[i % words.length]} ${kinds[Math.floor(i / words.length) % kinds.length]} ${Math.floor(i / 40) + 1}`
  return { value: `org-${i}`, label: name, description: `org-${i}`, count: ((i * 37) % 90) + 1 }
})

function AsyncSearchStory({ defaultOpen }: { defaultOpen: boolean }) {
  const [options, setOptions] = useState<FilterOption[]>([])
  const [isSearching, setIsSearching] = useState(false)
  const [ruleSet, setRuleSet] = useState<FilterRuleSet>({ conjunction: 'and', rules: [] })
  const timerRef = useRef<ReturnType<typeof setTimeout>>(undefined)

  // Called by the builder 300ms after typing stops. Keep it stable.
  const onSearchChange = useCallback((query: string) => {
    clearTimeout(timerRef.current)
    if (!query) {
      setIsSearching(false)
      return
    }
    setIsSearching(true)
    timerRef.current = setTimeout(() => {
      const q = query.toLowerCase()
      const found = ORGANIZATIONS.filter(o => String(o.label).toLowerCase().includes(q)).slice(0, 20)
      // Grow the list: values picked earlier keep their labels.
      setOptions(current => [...current, ...found.filter(o => !current.some(c => c.value === o.value))])
      setIsSearching(false)
    }, 600)
  }, [])

  const fields = useMemo<FilterField[]>(() => [
    {
      id: 'organization',
      label: 'Organization',
      type: 'enum',
      options,
      onSearchChange,
      isSearching,
      emptyHint: 'Type to search 400 organizations',
    },
    { id: 'name', label: 'Name', type: 'text' },
  ], [options, onSearchChange, isSearching])

  return (
    <div className="flex max-w-3xl flex-col gap-3">
      <div className="flex items-center justify-between rounded-md border py-1 pr-2 pl-3">
        <span className="text-sm font-medium">Projects</span>
        <FilterBuilder fields={fields} value={ruleSet} onChange={setRuleSet} defaultOpen={defaultOpen} />
      </div>
      <pre className="bg-muted/40 overflow-auto rounded-md border p-3 font-mono text-xs">{JSON.stringify(ruleSet, null, 2)}</pre>
    </div>
  )
}

export const AsyncSearch: Story = {
  name: 'Async enum search',
  parameters: {
    docs: {
      description: {
        story:
          'An enum field whose values are too many to list. The picker starts empty with `emptyHint`; typing calls '
          + '`onSearchChange` once the text settles (300ms), `isSearching` shows "Searching…", and the results are '
          + 'added to `options`. Each option carries its own `count` and a `description`, as a server would return '
          + 'them, so no `data` is passed. Picked values stay pinned to the top. There are no rows here to filter: '
          + 'the panel shows the rule set a host would turn into a query.',
      },
    },
  },
  render: ({ defaultOpen }) => <AsyncSearchStory defaultOpen={defaultOpen} />,
}

const ENUM_ONLY_FIELDS: FilterField<User>[] = [
  { id: 'access', label: 'Access', type: 'enum', options: ACCESS_OPTIONS },
  // One operator: this field can only include.
  { id: 'projects', label: 'Project', type: 'enum', operators: ['anyOf'], options: PROJECT_OPTIONS },
]

export const Restricted: Story = {
  name: 'Restricted (AND only, enum only)',
  parameters: {
    docs: {
      description: {
        story:
          'For a backend that can only AND lists of values together. `conjunctions={[\'and\']}` hides the "and" / '
          + '"or" picker and every row after the first reads "and". Only enum fields are offered, and Project is '
          + 'limited to "is any of" with `operators`. No `data` and no option counts, so the values show no count.',
      },
    },
  },
  render: ({ defaultOpen }) => (
    <FilteredUsers
      fields={ENUM_ONLY_FIELDS}
      conjunctions={['and']}
      counts={false}
      defaultOpen={defaultOpen}
      initial={{
        conjunction: 'and',
        rules: [
          { id: 'r0', field: 'access', op: 'noneOf', value: ['Rejected'] },
          { id: 'r1', field: 'projects', op: 'anyOf', value: ['atlas'] },
        ],
      }}
    />
  ),
}
