---
'@datum-cloud/datum-ui': patch
---

`RichTextEditor` no longer throws when its schema is set to null while the editor is mounted. Effects now skip editor instances whose schema was nulled mid-lifecycle instead of running against them.
