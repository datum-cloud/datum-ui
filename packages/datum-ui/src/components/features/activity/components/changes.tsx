'use client'

import type { FieldChange } from '../types'
import { useState } from 'react'
import { cn } from '../../../../utils/cn'
import { changeLabel } from '../utils/change-label'
import { useActivity } from './context'

const TRUNCATE_AT = 48

/** One value; long or multi-line values truncate with a toggle. */
function Value({ value, old = false }: { value: string | undefined, old?: boolean }) {
  const [expanded, setExpanded] = useState(false)
  if (value === undefined)
    return <span className="text-muted-foreground" aria-label={old ? 'not set' : 'removed'}>—</span>
  if (value === '')
    return <span className="text-muted-foreground italic">empty</span>
  const long = value.length > TRUNCATE_AT || value.includes('\n')
  const shown = long && !expanded ? `${(value.split('\n')[0] ?? '').slice(0, TRUNCATE_AT).trimEnd()}…` : value
  return (
    <>
      <span
        className={cn(
          'font-mono text-xs break-all whitespace-pre-wrap',
          old ? 'text-muted-foreground line-through' : 'text-foreground',
        )}
      >
        {shown}
      </span>
      {long && (
        <button
          type="button"
          aria-expanded={expanded}
          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring ml-1.5 cursor-pointer rounded-sm text-xs underline underline-offset-2 focus-visible:ring-2 focus-visible:outline-none"
          onClick={() => setExpanded(v => !v)}
        >
          {expanded ? 'Less' : 'More'}
        </button>
      )}
    </>
  )
}

export interface ActivityChangesProps {
  /** Default: the open activity's `spec.changes`. */
  changes?: readonly FieldChange[]
  className?: string
}

/**
 * Field changes as a Field / Before / After table:
 *
 *   Field      Before     After
 *   Path       /          /app
 *   Hostnames  —          www.acme.dev
 *   Owner      team-web   —
 *
 * Labels are humanised from the path's leaf (`changeLabel`); the raw path
 * isn't shown (it's the label's title). Old values are muted and struck
 * through, new ones in the foreground. Renders nothing without changes.
 */
export function ActivityChanges({ changes: changesProp, className }: ActivityChangesProps) {
  const { selectedActivity } = useActivity()
  const changes = changesProp ?? selectedActivity?.spec?.changes ?? []
  if (changes.length === 0)
    return null
  return (
    <section className={cn('flex flex-col gap-2', className)} data-slot="activity-changes">
      <h4 className="text-sm font-medium">Changes</h4>
      <table className="w-full table-fixed border-collapse text-left text-sm">
        <thead>
          <tr className="text-muted-foreground border-b text-xs">
            <th scope="col" className="w-[28%] py-1.5 pr-3 font-normal">Field</th>
            <th scope="col" className="py-1.5 pr-3 font-normal">Before</th>
            <th scope="col" className="py-1.5 font-normal">After</th>
          </tr>
        </thead>
        <tbody>
          {changes.map((change, index) => (
            <tr
              // Paths can repeat (a list field changing twice); the index disambiguates.
              // eslint-disable-next-line react/no-array-index-key
              key={`${change.field}-${index}`}
              className="border-b align-top last:border-b-0"
            >
              <th scope="row" className="py-2 pr-3 font-normal break-words" title={change.field}>
                {changeLabel(change.field)}
              </th>
              <td className="py-2 pr-3"><Value value={change.old} old /></td>
              <td className="py-2"><Value value={change.new} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
