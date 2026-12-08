---
'@datum-cloud/datum-ui': minor
---

Assistant messages now show a "Stopped" or "Didn’t finish" marker when their `metadata.status` is `interrupted` or `failed`, even on a turn with no text. A message with no status renders as before. `turnStatusOf` and the `AssistantTurnStatus` and `AssistantMessageMetadata` types are exported.
