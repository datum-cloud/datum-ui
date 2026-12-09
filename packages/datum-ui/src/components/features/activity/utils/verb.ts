/**
 * Verbs. Activities carry no verb field: the policy template writes it into
 * the summary ("alice created HTTPProxy api"). A small lexicon of past-tense
 * words is recognised.
 *
 * Client side (row badge AND the live-stream matcher) uses one tolerant
 * tokenizer: whitespace-separated words, surrounding punctuation stripped,
 * case-insensitive. The badge shows the first verb found; the matcher accepts
 * a summary containing any word of the verb.
 *
 * Server side, the activity CEL dialect has only case-sensitive
 * startsWith/endsWith/contains (no matches() or lowerAscii(); see
 * internal/cel/cel.go), so `verbCel` approximates the tokenizer with
 * alternatives: the word between spaces, at the start or end, or followed by
 * common punctuation, in lower and Capitalised case. All-caps or words
 * wrapped in brackets are matched client-side only.
 */
import type { FilterableVerb } from '../types'
import { celString } from './cel'

export type NormalizedVerb = FilterableVerb | 'other'

/** Verbs a user can filter by. */
export const FILTERABLE_VERBS: readonly FilterableVerb[] = ['create', 'update', 'delete']

export const VERB_WORDS: Record<FilterableVerb, readonly string[]> = {
  create: ['created', 'added'],
  update: ['updated', 'changed', 'modified', 'patched', 'edited', 'renamed', 'scaled'],
  delete: ['deleted', 'removed'],
}

export const VERB_LABELS: Record<NormalizedVerb, string> = {
  create: 'Created',
  update: 'Updated',
  delete: 'Deleted',
  other: 'Changed',
}

/** datum-ui Badge `type` per verb (semantic colour). */
export const VERB_BADGE_TYPE = {
  create: 'success',
  update: 'info',
  delete: 'danger',
  other: 'muted',
} as const satisfies Record<NormalizedVerb, string>

const WORD_TO_VERB = new Map<string, FilterableVerb>(
  FILTERABLE_VERBS.flatMap(verb => VERB_WORDS[verb].map(word => [word, verb] as const)),
)

export interface DetectedVerb {
  verb: NormalizedVerb
  /** The word as written in the summary, when one was recognised. */
  word?: string
}

export function isFilterableVerb(value: string): value is FilterableVerb {
  return (FILTERABLE_VERBS as readonly string[]).includes(value)
}

/** Summary words, punctuation stripped, lower-cased. */
function words(summary: string): string[] {
  return summary
    .split(/\s+/)
    .map(w => w.replace(/^\P{L}+|\P{L}+$/gu, '').toLowerCase())
    .filter(Boolean)
}

/** The first recognised verb word in a summary (drives the badge). */
export function detectVerb(summary: string | undefined): DetectedVerb {
  if (!summary)
    return { verb: 'other' }
  for (const word of words(summary)) {
    const verb = WORD_TO_VERB.get(word)
    if (verb)
      return { verb, word }
  }
  return { verb: 'other' }
}

/** Whether the summary mentions the verb anywhere (client-side filter). */
export function summaryHasVerb(summary: string | undefined, verb: FilterableVerb): boolean {
  if (!summary)
    return false
  return words(summary).some(word => WORD_TO_VERB.get(word) === verb)
}

const FOLLOWING_PUNCTUATION = [':', ',', '.', ';']

/**
 * CEL alternatives approximating `summaryHasVerb` server-side: per word, the
 * lower-case and Capitalised forms between spaces / at the start / at the
 * end, plus the lower-case form followed by punctuation (10 per word).
 */
export function verbCel(verb: FilterableVerb): string[] {
  const field = 'spec.summary'
  // Own-property guard: never index with an unvalidated key (e.g. 'toString').
  if (!Object.hasOwn(VERB_WORDS, verb))
    return []
  return VERB_WORDS[verb].flatMap((word) => {
    const cap = word.charAt(0).toUpperCase() + word.slice(1)
    return [
      ...[word, cap].flatMap(w => [
        `${field}.contains(${celString(` ${w} `)})`,
        `${field}.startsWith(${celString(`${w} `)})`,
        `${field}.endsWith(${celString(` ${w}`)})`,
      ]),
      ...FOLLOWING_PUNCTUATION.map(p => `${field}.contains(${celString(` ${word}${p}`)})`),
    ]
  })
}
