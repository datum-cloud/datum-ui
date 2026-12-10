---
"@datum-cloud/datum-ui": patch
---

Inputs, selects and textareas on narrow screens now render at their designed size outside iOS. The 16px rule that stops iOS Safari zooming into a focused field now applies only on iOS (`@supports (-webkit-touch-callout: none)`), at every width, so landscape iPhones and iPads are covered too; Android and narrow desktop windows no longer get 16px text in every field.

`useControllableState` (behind `GroupedTable`, `Logs`, `FilterBuilder` and other controllable components) drops a pending requested value whenever the parent renders a different value. Before, a parent that went A → B → A, or ignored a request and rendered something else, could make the next updater function build on the stale request instead of the value on screen.
