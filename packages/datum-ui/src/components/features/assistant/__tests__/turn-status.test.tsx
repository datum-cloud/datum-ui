/// <reference types="@testing-library/jest-dom/vitest" />
import type { UIMessage } from 'ai'
import { DEFAULT_TOOL_LABEL } from '@datum-cloud/datum-ui-assistant-core'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { AssistantMessage } from '../components/message'
import { turnStatusOf } from '../types'

function reply(text: string, metadata?: unknown): UIMessage {
  return {
    id: 'm1',
    role: 'assistant',
    parts: text ? [{ type: 'text', text }] : [],
    ...(metadata === undefined ? {} : { metadata }),
  }
}

describe('turn status marker', () => {
  it('marks a stopped turn under the partial answer it kept', () => {
    render(<AssistantMessage msg={reply('Half an answer', { status: 'interrupted' })} isLastMessage status="ready" />)
    expect(screen.getByText('Half an answer')).toBeInTheDocument()
    expect(screen.getByText('Stopped')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copy message' })).toBeInTheDocument()
  })

  it('marks a failed turn even when it has no answer', () => {
    const { container } = render(<AssistantMessage msg={reply('', { status: 'failed' })} isLastMessage={false} status="ready" />)
    expect(screen.getByText('Didn’t finish')).toBeInTheDocument()
    expect(container.querySelector('[data-slot="turn-status"]')).toHaveAttribute('data-status', 'failed')
  })

  it('draws no marker on a turn with no status, as before', () => {
    const { container } = render(<AssistantMessage msg={reply('All done')} isLastMessage status="ready" />)
    expect(container.querySelector('[data-slot="turn-status"]')).toBeNull()
  })

  it('draws no marker while the turn is still streaming', () => {
    const { container } = render(<AssistantMessage msg={reply('Partial', { status: 'interrupted' })} isLastMessage status="streaming" />)
    expect(container.querySelector('[data-slot="turn-status"]')).toBeNull()
  })

  it('marks the turn in compact density too', () => {
    render(<AssistantMessage msg={reply('Partial', { status: 'interrupted' })} isLastMessage status="ready" density="compact" />)
    expect(screen.getByText('Stopped')).toBeInTheDocument()
  })

  function stoppedInTool(metadata?: unknown): UIMessage {
    return {
      id: 'm1',
      role: 'assistant',
      parts: [
        { type: 'text', text: 'Checking your workloads' },
        { type: 'dynamic-tool', toolName: 'list_workloads', toolCallId: 't1', state: 'input-available', input: {} },
      ],
      ...(metadata === undefined ? {} : { metadata }),
    } as UIMessage
  }

  it.each(['interrupted', 'failed'] as const)('shows only the badge when a turn %s mid tool call', (status) => {
    const { container } = render(<AssistantMessage msg={stoppedInTool({ status })} isLastMessage status="ready" />)
    expect(container.querySelector('[data-slot="turn-status"]')).toHaveAttribute('data-status', status)
    expect(screen.queryByText(DEFAULT_TOOL_LABEL)).toBeNull()
  })

  it('keeps the tool progress line on a turn that is still running', () => {
    render(<AssistantMessage msg={stoppedInTool()} isLastMessage status="streaming" />)
    expect(screen.getByText(DEFAULT_TOOL_LABEL)).toBeInTheDocument()
  })

  it.each([
    [undefined, 'completed'],
    [{}, 'completed'],
    [{ status: 'completed' }, 'completed'],
    [{ status: 'something-new' }, 'completed'],
    [{ status: 'interrupted' }, 'interrupted'],
    [{ status: 'failed' }, 'failed'],
  ])('reads metadata %j as %s', (metadata, want) => {
    expect(turnStatusOf({ metadata })).toBe(want)
  })
})
