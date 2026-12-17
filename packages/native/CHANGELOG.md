# @datum-cloud/datum-ui-native

## 0.3.1

### Patch Changes

- 958e6ef: The "Thought for Ns" row in the assistant now shows Curious Patch instead of the brain icon, on web and native. On web the mark still pulses while the reasoning streams.

## 0.3.0

### Minor Changes

- c132330: Patch, the assistant's character, on web and React Native.
  
  `@datum-cloud/datum-ui/patch` is a new entry with 19 pose components (`PatchHelpful`, `PatchCurious` and the rest) and three animated loaders: `PatchLoaderCurious`, `PatchLoaderBlissful` and `PatchLoaderSleeping`. The loaders respect reduced motion. The art and motion data are generated from the design SVGs and live in `@datum-cloud/datum-ui-assistant-core`, together with the pure motion helpers both platforms share. `@datum-cloud/datum-ui-native` ships the same poses and loaders on React Native.
  
  What changes in the assistant UI: the empty state now shows `PatchHelpful` in place of the brain glyph, on web and native. The compact avatar is Curious Patch (`PatchCurious`), bigger and centred on the reply's first line. It plays the Curious loader for the whole streaming turn and settles back to the still pose when the reply ends. In the wide layout, a "thinking" wait shows the Curious loader instead of three dots. In compact mode the tool row shows its label as shimmering text instead of dots; the wide layout keeps the dots, and `LoadingDots` is unchanged.
  
  `PatchArt` in `@datum-cloud/datum-ui-assistant-core` gains a required `bounds` field, the box around each figure's visible art.
  
  `BrainGlyph` is deprecated in both packages. Use `PatchHelpful` from `@datum-cloud/datum-ui/patch` (or the native package's `PatchHelpful`). It still renders.

### Patch Changes

- Updated dependencies [c132330]
  - @datum-cloud/datum-ui-assistant-core@0.3.0

## 0.2.0

### Minor Changes

- 4cafc46: Assistant replies load images only from origins listed in the new `imageOrigins` config option; other images show as a link or as text. On native, SVG images always show as a link, since an SVG can load images from other origins. Links written `//host` or `/\host` now open as external links, and `UserMessage` sanitizes its `html` itself. Hosts that want images in replies must list their origins.

### Patch Changes

- Updated dependencies [4cafc46]
  - @datum-cloud/datum-ui-assistant-core@0.2.0

## 0.1.1

### Patch Changes

- 202d9f4: Keep `Button` announcing its disabled and busy state when a caller passes its own `accessibilityState`, by merging the two instead of letting the caller's value replace them.
- 202d9f4: Give `Button` a default `hitSlop` that grows its touch area to 44pt, vertically for every size and on both axes for icon-only buttons, without changing how it looks; pass `hitSlop` to override it or `null` to turn it off.
- Updated dependencies [202d9f4]
  - @datum-cloud/datum-ui-tokens@0.1.1

## 0.1.0

### Minor Changes

- ff0fe8c: Add `@datum-cloud/datum-ui-assistant-core`, the platform-free core of the assistant ("Patch"): the shared types, `DEFAULT_ASSISTANT_CONFIG` data, the message and tool derivations, an event → `UIMessage` reducer, transcript mapping, an SSE parser over any `ReadableStream`, an A2A stream adapter, and a chat transport (`sendStreaming` / `cancel` / `getTask` / `rename` plus the history helpers) with `fetch`, base URL and token injected. `@datum-cloud/datum-ui-native` gains the assistant components built on it (thread, messages with markdown, composer, suggestions, empty state, thinking block, loading dots, conversation rows). The web assistant in `@datum-cloud/datum-ui` now takes its helpers and types from the core, with no change in behaviour.
- d296271: Add React Native support. `@datum-cloud/datum-ui-tokens` publishes the datum-ui design tokens (palette, light/dark semantic colours, spacing, radius, type scale, fonts, motion) as plain TypeScript generated from the CSS, with a `check:tokens` drift check in CI. `@datum-cloud/datum-ui-native` adds React Native components that keep the web prop names and variant unions: Text, Title, Button, Badge, StatusBadge, Card, Alert, Skeleton, Spinner, Separator, Avatar, the Logo family and EmptyContent, plus `DatumThemeProvider` / `useDatumTheme` and the bundled Alliance No.1 and Canela Text fonts.

### Patch Changes

- Updated dependencies [ff0fe8c]
- Updated dependencies [d296271]
  - @datum-cloud/datum-ui-assistant-core@0.1.0
  - @datum-cloud/datum-ui-tokens@0.1.0
