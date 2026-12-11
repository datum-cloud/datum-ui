---
"@datum-cloud/datum-ui": minor
---

New `@datum-cloud/datum-ui/filter-builder` entry: a rule-based Filter button.

`FilterBuilder` is a `Filter` button with a count of the rules that apply and a joined × that clears them. It opens an editor of rows reading `Where [field] [operator] [value]`, joined by one "and" / "or" for the whole set, with "Add filter" and "Clear all filters". Fields are `text` (contains, does not contain, is, is empty), `enum` (is any of, is none of, picked from a searchable multi-select with counts and optional async search), `number` (equals, greater than, less than) and `date` (in the last N days, before, after). Unlike one-value-per-column filters, rules can repeat a field. Rows still being written filter nothing, are never reported through `onChange` (so the value can live in a URL) and are dropped when the editor closes. An open editor always has a row: it opens on a blank one when there are no rules, and removing the last row or clearing closes it.

`size` sets the trigger's height: `xs` (28px, the default) or `small` (36px, with a matching clear button), to sit beside other 36px toolbar controls.

It is controlled (`value` / `onChange`) or uncontrolled (`defaultValue`), and only edits a `FilterRuleSet`: apply it to rows you hold with `applyRules(data, ruleSet, fields)`, or translate it into a server query. Enum values show a count from the option's own `count` (server facets), else counted from `data` when given, else none. `conjunctions={['and']}` fixes the conjunction and hides its picker; a field's `operators` limits what it offers. Every string comes from `labels`, with English defaults, and the rows and their controls are labelled for assistive technology.

Helpers: `applyRules`, `isRuleComplete`, `blankRule`, `nextRuleId`, `fieldOperators`, `emptyValue`, `OPERATORS`, `VALUE_KIND`, `EMPTY_RULE_SET`, and `serializeRuleSet` / `parseRuleSet`, which turn a rule set into a compact string for a query parameter (`and;email:contains:datum;access:anyOf:Pending,Approved`) and back. No new dependencies.
