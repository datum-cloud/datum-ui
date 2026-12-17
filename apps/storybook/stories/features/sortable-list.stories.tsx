import type { Meta, StoryObj } from 'storybook-react-rsbuild'
import { moveItem, SortableList } from '@datum-cloud/datum-ui/sortable-list'
import { useState } from 'react'

interface Item {
  name: string
  title: string
}

interface Section extends Item {
  items: Item[]
}

const SECTIONS: Section[] = [
  {
    name: 'compute',
    title: 'Compute',
    items: [
      { name: 'vcpu', title: 'vCPU' },
      { name: 'memory', title: 'Memory' },
    ],
  },
  {
    name: 'networking',
    title: 'Networking',
    items: [
      { name: 'egress', title: 'Egress' },
      { name: 'requests', title: 'Requests' },
      { name: 'ipv4', title: 'Public IPv4 address' },
    ],
  },
  {
    name: 'ai',
    title: 'AI assistant',
    items: [
      { name: 'input', title: 'Input tokens' },
      { name: 'output', title: 'Output tokens' },
    ],
  },
]

const byName = (item: Item) => item.name
const byTitle = (item: Item) => item.title

function BasicStory({ disabled }: { disabled?: boolean }) {
  const [items, setItems] = useState(SECTIONS)
  return (
    <div className="w-96">
      <SortableList
        aria-label="Sections"
        items={items}
        getId={byName}
        getLabel={byTitle}
        disabled={disabled}
        onMove={(from, to) => setItems(current => moveItem(current, from, to))}
        className="divide-border bg-card divide-y rounded-lg border"
        itemClassName="bg-card data-[dragging]:shadow-md"
        renderItem={(item, { handle }) => (
          <div className="flex items-center gap-2 px-2 py-2">
            {handle}
            <span className="text-sm">{item.title}</span>
          </div>
        )}
      />
    </div>
  )
}

function NestedStory() {
  const [sections, setSections] = useState(SECTIONS)
  const moveItemWithin = (sectionIndex: number, from: number, to: number) =>
    setSections(current =>
      current.map((section, index) =>
        index === sectionIndex ? { ...section, items: moveItem(section.items, from, to) } : section,
      ),
    )

  return (
    <div className="w-[28rem]">
      <SortableList
        aria-label="Sections"
        items={sections}
        getId={byName}
        getLabel={byTitle}
        onMove={(from, to) => setSections(current => moveItem(current, from, to))}
        className="flex flex-col gap-3"
        itemClassName="data-[dragging]:shadow-md rounded-lg"
        renderItem={(section, { handle, index: sectionIndex }) => (
          <div className="bg-card overflow-hidden rounded-lg border">
            <div className="bg-muted/50 flex items-center gap-2 border-b px-2 py-2">
              {handle}
              <span className="text-sm font-medium">{section.title}</span>
            </div>
            <SortableList
              aria-label={`${section.title} items`}
              items={section.items}
              getId={byName}
              getLabel={byTitle}
              onMove={(from, to) => moveItemWithin(sectionIndex, from, to)}
              className="divide-border divide-y"
              itemClassName="bg-card"
              renderItem={(item, { handle: itemHandle }) => (
                <div className="flex items-center gap-2 py-1.5 pr-2 pl-6">
                  {itemHandle}
                  <span className="text-sm">{item.title}</span>
                </div>
              )}
            />
          </div>
        )}
      />
    </div>
  )
}

const meta: Meta<typeof SortableList> = {
  title: 'Features/SortableList',
  component: SortableList,
  parameters: {
    docs: {
      description: {
        component:
          'A vertical list the user reorders by dragging each item\'s handle.\n\n'
          + 'Works with the pointer, touch, and the keyboard: focus a handle, press Space to pick the '
          + 'item up, move it with the arrow keys, and press Space to drop it or Escape to cancel. '
          + 'Screen readers hear each step. The list stays controlled: `onMove(from, to)` reports the '
          + 'move and the caller reorders its own items, e.g. with `moveItem`. Each list is its own '
          + 'drag area, so lists can nest (sections, each with its own items) without items moving '
          + 'between them. Needs the optional peers `@dnd-kit/core` and `@dnd-kit/sortable`.',
      },
    },
  },
}

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  render: () => <BasicStory />,
}

export const Nested: Story = {
  render: () => <NestedStory />,
}

export const Disabled: Story = {
  render: () => <BasicStory disabled />,
}
