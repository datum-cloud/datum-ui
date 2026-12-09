/**
 * The client-reported interface a change came through (`spec.interface`).
 * It is not verified; say so wherever it is shown (`INTERFACE_DISCLAIMER`).
 */
import type { ActivityInterface, InterfaceType } from '../types'
import { INTERFACE_TYPES } from '../types'

export const INTERFACE_LABELS: Record<InterfaceType, string> = {
  console: 'Console',
  cli: 'CLI',
  mcp: 'MCP',
  api: 'API',
  controller: 'Controller',
  terraform: 'Terraform',
  unknown: 'Unknown',
}

export const INTERFACE_DISCLAIMER = 'Reported by the client; not verified'

export function isInterfaceType(value: string): value is InterfaceType {
  return (INTERFACE_TYPES as readonly string[]).includes(value)
}

export function interfaceName(type: string): string {
  return isInterfaceType(type) ? INTERFACE_LABELS[type] : type
}

/**
 * Row meta text: "via CLI · datumctl", "via Console" (no client), nothing for
 * `unknown`, and nothing for `controller` (the bot avatar already says it).
 * `forDetail` also shows controller and drops the "via".
 */
export function interfaceLabel(iface: ActivityInterface | undefined, opts: { forDetail?: boolean } = {}): string | undefined {
  if (!iface?.type || iface.type === 'unknown')
    return undefined
  if (iface.type === 'controller' && !opts.forDetail)
    return undefined
  const name = interfaceName(iface.type)
  const client = iface.type === 'console' ? undefined : iface.client?.trim()
  const base = opts.forDetail ? name : `via ${name}`
  return client ? `${base} · ${client}` : base
}
