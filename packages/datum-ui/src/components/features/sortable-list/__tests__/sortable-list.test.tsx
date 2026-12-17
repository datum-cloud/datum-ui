/// <reference types="@testing-library/jest-dom/vitest" />
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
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

  describe('dragging with the keyboard', () => {
    const ROW_HEIGHT = 40

    // jsdom has no layout. Give each row a box stacked by its position in the
    // list, so dnd-kit can measure where the next row is.
    const rowBox = (element: Element): DOMRect => {
      const row = element.closest('[role="listitem"]')
      const index = row?.parentElement ? [...row.parentElement.children].indexOf(row) : 0
      const top = Math.max(index, 0) * ROW_HEIGHT
      return {
        x: 0,
        y: top,
        top,
        left: 0,
        right: 300,
        bottom: top + ROW_HEIGHT,
        width: 300,
        height: ROW_HEIGHT,
        toJSON: () => ({}),
      } as DOMRect
    }

    beforeEach(() => {
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
        this: Element,
      ) {
        return rowBox(this)
      })
    })

    afterEach(() => {
      vi.restoreAllMocks()
    })

    const press = async (element: Element, code: string) => {
      await act(async () => {
        fireEvent.keyDown(element, { code, key: code === 'Space' ? ' ' : code })
        await new Promise(resolve => setTimeout(resolve, 0))
      })
    }

    it('moves an item down one place: Space, ArrowDown, Space', async () => {
      const onMove = vi.fn()
      renderList({ onMove })

      const handle = screen.getByRole('button', { name: 'Drag Compute' })
      handle.focus()
      await press(handle, 'Space')
      await press(document.activeElement ?? handle, 'ArrowDown')
      await press(document.activeElement ?? handle, 'Space')

      expect(onMove).toHaveBeenCalledTimes(1)
      expect(onMove).toHaveBeenCalledWith(0, 1)
    })

    it('announces the pick-up and the drop by the item\'s name', async () => {
      renderList()

      const handle = screen.getByRole('button', { name: 'Drag Compute' })
      handle.focus()
      await press(handle, 'Space')
      await waitFor(() =>
        expect(screen.getByRole('status')).toHaveTextContent('Picked up Compute, position 1 of 3.'),
      )

      await press(document.activeElement ?? handle, 'ArrowDown')
      await press(document.activeElement ?? handle, 'Space')
      await waitFor(() =>
        expect(screen.getByRole('status')).toHaveTextContent('Compute dropped at position 2 of 3.'),
      )
    })

    it('moves nothing when cancelled with Escape', async () => {
      const onMove = vi.fn()
      renderList({ onMove })

      const handle = screen.getByRole('button', { name: 'Drag Compute' })
      handle.focus()
      await press(handle, 'Space')
      await press(document.activeElement ?? handle, 'ArrowDown')
      await press(document.activeElement ?? handle, 'Escape')

      expect(onMove).not.toHaveBeenCalled()
      await waitFor(() =>
        expect(screen.getByRole('status')).toHaveTextContent('Moving Compute cancelled.'),
      )
    })
  })
})
