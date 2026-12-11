/**
 * FIXTURES ONLY. A tiny evaluator for the CEL subset `buildActivityCel`
 * generates (==, !=, in, &&, ||, !, parentheses, startsWith/endsWith/contains),
 * plus numbers and <, <=, >, >= (for the audit-log fixtures' status codes),
 * so the fixture client can honour filters and tests can check client/server
 * filter parity. Not a CEL implementation.
 */
import type { Activity } from '../types'

interface Token { t: 'str' | 'id' | 'op' | 'num', v: string }

function tokenize(src: string): Token[] {
  const out: Token[] = []
  let i = 0
  while (i < src.length) {
    const c = src.charAt(i)
    if (/\s/.test(c)) {
      i++
    }
    else if (c === '\'' || c === '"') {
      let v = ''
      i++
      while (i < src.length && src.charAt(i) !== c) {
        if (src.charAt(i) === '\\')
          i++
        v += src.charAt(i++)
      }
      i++
      out.push({ t: 'str', v })
    }
    else if (/\d/.test(c)) {
      let v = ''
      while (i < src.length && /\d/.test(src.charAt(i))) v += src.charAt(i++)
      out.push({ t: 'num', v })
    }
    else if (/[A-Z_]/i.test(c)) {
      let v = ''
      while (i < src.length && /\w/.test(src.charAt(i))) v += src.charAt(i++)
      out.push(v === 'in' ? { t: 'op', v } : { t: 'id', v })
    }
    else {
      const two = src.slice(i, i + 2)
      if (['==', '!=', '&&', '||', '<=', '>='].includes(two)) {
        out.push({ t: 'op', v: two })
        i += 2
      }
      else {
        out.push({ t: 'op', v: c })
        i++
      }
    }
  }
  return out
}

export type ActivityCelEnv = Record<string, unknown>

function lookup(env: ActivityCelEnv, path: string[]): unknown {
  let cur: unknown = env
  for (const key of path) {
    if (cur == null || typeof cur !== 'object')
      return undefined
    cur = (cur as Record<string, unknown>)[key]
  }
  return cur
}

export function evaluateActivityCel(expr: string, env: ActivityCelEnv): boolean {
  const tokens = tokenize(expr)
  let pos = 0
  const peek = () => tokens[pos]
  const eat = (v?: string) => {
    const tok = tokens[pos++]
    if (!tok || (v && tok.v !== v))
      throw new Error(`expected ${v ?? 'a token'} at ${pos}`)
    return tok
  }

  function operand(): unknown {
    const tok = peek()
    if (tok?.t === 'str') {
      pos++
      return tok.v
    }
    if (tok?.t === 'num') {
      pos++
      return Number(tok.v)
    }
    if (tok?.v === '[') {
      eat('[')
      const items: unknown[] = []
      while (peek()?.v !== ']') {
        items.push(operand())
        if (peek()?.v === ',')
          eat(',')
      }
      eat(']')
      return items
    }
    if (tok?.t === 'id') {
      const path = [eat().v]
      while (peek()?.v === '.') {
        eat('.')
        const name = eat().v
        if (peek()?.v === '(') {
          eat('(')
          const arg = String(operand())
          eat(')')
          const value = String(lookup(env, path) ?? '')
          if (name === 'startsWith')
            return value.startsWith(arg)
          if (name === 'endsWith')
            return value.endsWith(arg)
          if (name === 'contains')
            return value.includes(arg)
          throw new Error(`unsupported method ${name}`)
        }
        path.push(name)
      }
      return lookup(env, path)
    }
    throw new Error(`unexpected token ${tok?.v}`)
  }

  function comparison(): boolean {
    if (peek()?.v === '(') {
      eat('(')
      const v = or()
      eat(')')
      return v
    }
    if (peek()?.v === '!') {
      eat('!')
      return !comparison()
    }
    const left = operand()
    const op = peek()?.v
    if (op === '==' || op === '!=') {
      eat()
      const right = operand()
      return op === '==' ? (left ?? '') === right : (left ?? '') !== right
    }
    if (op === '<' || op === '<=' || op === '>' || op === '>=') {
      eat()
      const l = Number(left)
      const r = Number(operand())
      if (Number.isNaN(l) || Number.isNaN(r))
        return false
      return op === '<' ? l < r : op === '<=' ? l <= r : op === '>' ? l > r : l >= r
    }
    if (op === 'in') {
      eat()
      const right = operand()
      return Array.isArray(right) && right.includes(left)
    }
    return Boolean(left)
  }

  function and(): boolean {
    let v = comparison()
    while (peek()?.v === '&&') {
      eat()
      const r = comparison()
      v = v && r
    }
    return v
  }

  function or(): boolean {
    let v = and()
    while (peek()?.v === '||') {
      eat()
      const r = and()
      v = v || r
    }
    return v
  }

  return or()
}

/** The CEL variables an activity exposes (see internal/cel/activity_filter.go). */
export function activityCelEnv(activity: Activity): ActivityCelEnv {
  const related = new Set<string>()
  if (activity.spec.resource?.uid)
    related.add(activity.spec.resource.uid)
  for (const r of activity.spec.related ?? []) {
    if (r.uid)
      related.add(r.uid)
  }
  for (const l of activity.spec.links ?? []) {
    if (l.resource?.uid)
      related.add(l.resource.uid)
  }
  return {
    spec: { ...activity.spec, relatedUIDs: [...related] },
    metadata: activity.metadata,
  }
}
