import type { Announcements, DragEndEvent, UniqueIdentifier } from '@dnd-kit/core'
import type { CSSProperties, ReactNode } from 'react'
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { GripVertical } from 'lucide-react'
import { useMemo, useRef } from 'react'
import { cn } from '../../../utils/cn'
import { Button } from '../../base/button'
import { dropMove } from './lib/reorder'

export interface SortableItemState {
  /** The item's position in the list. */
  index: number
  /** Whether this item is the one being dragged. */
  isDragging: boolean
  /** The drag handle. Place it in the row; only the handle starts a drag. */
  handle: ReactNode
}

export interface SortableListProps<T> {
  'items': readonly T[]
  /** A stable, unique id per item, e.g. its name. */
  'getId': (item: T) => UniqueIdentifier
  /** What the item is called, for the handle's label and screen readers. */
  'getLabel': (item: T) => string
  /**
   * Called on drop with the dragged item's index and where it lands. Apply it
   * with `moveItem(items, from, to)`.
   */
  'onMove': (from: number, to: number) => void
  'renderItem': (item: T, state: SortableItemState) => ReactNode
  /** Turns dragging off, e.g. while saving. The handles stay, disabled. */
  'disabled'?: boolean
  'className'?: string
  /** Classes for each item's wrapper. A dragged item also gets `data-dragging`. */
  'itemClassName'?: string
  /** Accessible name for the list, e.g. "Sections". */
  'aria-label'?: string
}

interface SortableRowProps {
  id: UniqueIdentifier
  label: string
  index: number
  disabled: boolean
  className?: string
  children: (state: SortableItemState) => ReactNode
}

function SortableRow({ id, label, index, disabled, className, children }: SortableRowProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id, disabled })

  // Vertical lists only: ignore sideways movement.
  const style: CSSProperties = {
    transform: transform ? `translate3d(0, ${Math.round(transform.y)}px, 0)` : undefined,
    transition,
  }

  const handle = (
    <Button
      ref={setActivatorNodeRef}
      type="quaternary"
      theme="borderless"
      size="icon"
      aria-label={`Drag ${label}`}
      disabled={disabled}
      className={cn(
        'size-7 touch-none',
        disabled ? 'cursor-not-allowed' : 'cursor-grab active:cursor-grabbing',
      )}
      icon={<GripVertical className="size-4" aria-hidden />}
      {...attributes}
      {...listeners}
    />
  )

  return (
    <div
      ref={setNodeRef}
      role="listitem"
      style={style}
      data-dragging={isDragging ? '' : undefined}
      className={cn('relative', isDragging && 'z-10', className)}
    >
      {children({ index, isDragging, handle })}
    </div>
  )
}

/**
 * A vertical list the user reorders by dragging each item's handle, with the
 * pointer, touch, or keyboard (focus the handle, Space to lift, arrows to
 * move, Space to drop, Escape to cancel). The list stays controlled: it reports
 * the move through `onMove`, and the caller reorders its own items.
 *
 * Each list is its own drag area, so lists can nest (e.g. sections, each with
 * its own items) without items moving between them.
 */
export function SortableList<T>({
  items,
  getId,
  getLabel,
  onMove,
  renderItem,
  disabled = false,
  className,
  itemClassName,
  'aria-label': ariaLabel,
}: SortableListProps<T>) {
  const sensors = useSensors(
    // A few pixels of movement first, so a click on the handle isn't a drag.
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const ids = useMemo(() => items.map(getId), [items, getId])

  // Where the dragged item was last announced, so a move is said once.
  const lastOverIdRef = useRef<UniqueIdentifier | null>(null)
  const announcements = useMemo<Announcements>(() => {
    const labelOf = (id: UniqueIdentifier) => {
      const index = ids.indexOf(id)
      return index === -1 ? String(id) : getLabel(items[index] as T)
    }
    const positionOf = (id: UniqueIdentifier) => `position ${ids.indexOf(id) + 1} of ${ids.length}`
    return {
      onDragStart: ({ active }) => {
        lastOverIdRef.current = active.id
        return `Picked up ${labelOf(active.id)}, ${positionOf(active.id)}.`
      },
      // dnd-kit reports the item over its own place right after the pick-up:
      // only a real change of place is news, or it talks over "Picked up".
      onDragOver: ({ active, over }) => {
        if (!over || over.id === lastOverIdRef.current)
          return undefined
        lastOverIdRef.current = over.id
        return `${labelOf(active.id)} moved to ${positionOf(over.id)}.`
      },
      onDragEnd: ({ active, over }) =>
        over
          ? `${labelOf(active.id)} dropped at ${positionOf(over.id)}.`
          : `${labelOf(active.id)} dropped.`,
      onDragCancel: ({ active }) => `Moving ${labelOf(active.id)} cancelled.`,
    }
  }, [ids, items, getLabel])

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    const move = dropMove(ids, active.id, over?.id)
    if (move)
      onMove(move.from, move.to)
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={handleDragEnd}
      accessibility={{
        announcements,
        screenReaderInstructions: {
          draggable:
            'To pick up an item, press Space or Enter. Use the arrow keys to move it, '
            + 'Space or Enter to drop it, or Escape to cancel.',
        },
      }}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy} disabled={disabled}>
        <div role="list" aria-label={ariaLabel} className={className}>
          {items.map((item, index) => {
            const id = ids[index] as UniqueIdentifier
            return (
              <SortableRow
                key={id}
                id={id}
                label={getLabel(item)}
                index={index}
                disabled={disabled}
                className={itemClassName}
              >
                {state => renderItem(item, state)}
              </SortableRow>
            )
          })}
        </div>
      </SortableContext>
    </DndContext>
  )
}
