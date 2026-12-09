/**
 * `record[key]` only when `key` is the record's own property. Lookup tables
 * keyed by server-supplied strings (interface types, actor names) must not
 * resolve `constructor`, `__proto__` or `toString` to something on the
 * prototype chain, which would crash rendering.
 */
export function ownValue<T>(record: Readonly<Record<string, T>>, key: string | undefined): T | undefined {
  return key !== undefined && Object.hasOwn(record, key) ? record[key] : undefined
}
