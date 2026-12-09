import { format } from 'date-fns'

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

export interface CompactTime {
  /** "now", "3m", "2h", "6d", or a short date ("12 Nov") after a week. */
  text: string
  /** `text` is a duration (so "ago" can follow it), not a date. */
  relative: boolean
}

/**
 * A timestamp at a glance: minutes, hours or days for the last week, then a
 * short date (with the year once it isn't this year). Future times (clock
 * skew) read as "now".
 */
export function compactTime(timestamp: string | Date | undefined, now: number = Date.now()): CompactTime | undefined {
  if (!timestamp)
    return undefined
  const date = timestamp instanceof Date ? timestamp : new Date(timestamp)
  const t = date.getTime()
  if (Number.isNaN(t))
    return undefined
  const diff = now - t
  if (diff < MINUTE)
    return { text: 'now', relative: true }
  if (diff < HOUR)
    return { text: `${Math.floor(diff / MINUTE)}m`, relative: true }
  if (diff < DAY)
    return { text: `${Math.floor(diff / HOUR)}h`, relative: true }
  if (diff < 7 * DAY)
    return { text: `${Math.floor(diff / DAY)}d`, relative: true }
  const sameYear = date.getFullYear() === new Date(now).getFullYear()
  return { text: format(date, sameYear ? 'd MMM' : 'd MMM yyyy'), relative: false }
}

/** "3m ago", "just now", or "on 12 Nov". */
export function compactTimeAgo(timestamp: string | Date | undefined, now: number = Date.now()): string | undefined {
  const time = compactTime(timestamp, now)
  if (!time)
    return undefined
  if (!time.relative)
    return `on ${time.text}`
  return time.text === 'now' ? 'just now' : `${time.text} ago`
}

/** The time of day in local time, 24-hour ("14:32"): for rows under a day header that gives the date. */
export function clockTime(timestamp: string | Date | undefined): string | undefined {
  if (!timestamp)
    return undefined
  const date = timestamp instanceof Date ? timestamp : new Date(timestamp)
  return Number.isNaN(date.getTime()) ? undefined : format(date, 'HH:mm')
}

/**
 * The exact moment in local time, with its time zone:
 * "25 Oct 2026, 18:25:34 GMT+1".
 */
export function exactTime(timestamp: string | Date | undefined): string | undefined {
  if (!timestamp)
    return undefined
  const date = timestamp instanceof Date ? timestamp : new Date(timestamp)
  if (Number.isNaN(date.getTime()))
    return undefined
  const zone = new Intl.DateTimeFormat(undefined, { timeZoneName: 'short' })
    .formatToParts(date)
    .find(part => part.type === 'timeZoneName')
    ?.value
  return [format(date, 'd MMM yyyy, HH:mm:ss'), zone].filter(Boolean).join(' ')
}
