---
"@datum-cloud/datum-ui": minor
---

`@datum-cloud/datum-ui/sortable-list` is a new entry: `SortableList`, a vertical list the user reorders by dragging each item's handle, with the pointer, touch or keyboard (focus the handle, Space to pick up, arrows to move, Space to drop, Escape to cancel). Screen readers hear each step, named with `getLabel`.

The list stays controlled: `onMove(from, to)` reports the move and the caller reorders its own items, for example with the exported `moveItem`. Each list is its own drag area, so lists can nest without items moving between them. It needs the optional peers `@dnd-kit/core` and `@dnd-kit/sortable`.

`Button`'s `ref` now accepts a callback ref as well as a ref object.
