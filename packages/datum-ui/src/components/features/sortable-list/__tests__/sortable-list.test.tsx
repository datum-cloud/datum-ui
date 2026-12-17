/// <reference types="@testing-library/jest-dom/vitest" />
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { SortableList } from '../sortable-list'

interface Section {
  name: string
  title: string
}

const sections: Section[] = [
  { name: 'compute', title: 'Compute' },
  { name: 'networking', title: 'Networking' },
  { name: 'ai', title: 'AI assistant' },
]

function renderList(props: { disabled?: boolean, onMove?: (from: number, to: number) => void } = {}) {
  return render(
    <SortableList
      aria-label="Sections"
      items={sections}
      getId={section => section.name}
      getLabel={section => section.title}
      onMove={props.onMove ?? vi.fn()}
      disabled={props.disabled}
      renderItem={(section, { index, handle }) => (
        <div>
          {handle}
          <span>{`${index + 1}. ${section.title}`}</span>
        </div>
      )}
    />,
  )
}

describe('sortableList', () => {
  it('renders every item in order, with its index', () => {
    renderList()

    const items = within(screen.getByRole('list', { name: 'Sections' })).getAllByRole('listitem')
    expect(items.map(item => item.textContent)).toEqual([
      '1. Compute',
      '2. Networking',
      '3. AI assistant',
    ])
  })

  it('gives each item a drag handle named after it', () => {
    renderList()

    expect(screen.getByRole('button', { name: 'Drag Compute' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Drag Networking' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Drag AI assistant' })).toBeInTheDocument()
  })

  it('describes how to drag with the keyboard', () => {
    renderList()

    const handle = screen.getByRole('button', { name: 'Drag Compute' })
    const describedBy = handle.getAttribute('aria-describedby')
    expect(describedBy).toBeTruthy()
    expect(document.getElementById(describedBy as string)).toHaveTextContent(
      'Use the arrow keys to move it',
    )
  })

  it('disables the handles while disabled', () => {
    renderList({ disabled: true })

    for (const handle of screen.getAllByRole('button', { name: /^Drag / }))
      expect(handle).toBeDisabled()
  })

  it('does not move anything on render', () => {
    const onMove = vi.fn()
    renderList({ onMove })

    expect(onMove).not.toHaveBeenCalled()
  })
})
