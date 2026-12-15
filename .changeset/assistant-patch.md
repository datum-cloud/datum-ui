---
"@datum-cloud/datum-ui": minor
"@datum-cloud/datum-ui-native": minor
"@datum-cloud/datum-ui-assistant-core": minor
---

Patch, the assistant's character, on web and React Native.

`@datum-cloud/datum-ui/patch` is a new entry with 19 pose components (`PatchHelpful`, `PatchCurious` and the rest) and three animated loaders: `PatchLoaderCurious`, `PatchLoaderBlissful` and `PatchLoaderSleeping`. The loaders respect reduced motion. The art and motion data are generated from the design SVGs and live in `@datum-cloud/datum-ui-assistant-core`, together with the pure motion helpers both platforms share. `@datum-cloud/datum-ui-native` ships the same poses and loaders on React Native.

What changes in the assistant UI: the empty state now shows `PatchHelpful` in place of the brain glyph, on web and native. The compact avatar is Curious Patch (`PatchCurious`), bigger and centred on the reply's first line. It plays the Curious loader for the whole streaming turn and settles back to the still pose when the reply ends. In the wide layout, a "thinking" wait shows the Curious loader instead of three dots. In compact mode the tool row shows its label as shimmering text instead of dots; the wide layout keeps the dots, and `LoadingDots` is unchanged.

`PatchArt` in `@datum-cloud/datum-ui-assistant-core` gains a required `bounds` field, the box around each figure's visible art.

`BrainGlyph` is deprecated in both packages. Use `PatchHelpful` from `@datum-cloud/datum-ui/patch` (or the native package's `PatchHelpful`). It still renders.
