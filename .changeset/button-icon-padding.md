---
'@datum-cloud/datum-ui': patch
---

Buttons with an icon now use less padding on the icon's side, so the icon no longer looks pushed in from the edge. The icon side goes from 10px to 8px on `xs`, 12px to 10px on `small`, 16px to 12px on `default` and 32px to 24px on `large`; the text side is unchanged. This applies to `Button` and `LinkButton`, and to the start side while a button shows its loading spinner. A `className` that sets horizontal padding still wins.

Icon-only `small` buttons are now square (36px by 36px). They were 32px wide and 36px tall.
