---
name: Content Engine template variable contracts
description: Keeping .variables.json, SAMPLE_VARIABLES, and template HTML tokens in sync
---

# Template variable contract consistency

For each Content Engine template there are three places variables are declared and
they must agree:
1. The HTML handlebars tokens (`{{TOKEN}}`, plus `{{#each ROOT}}` / `{{#if ROOT}}`).
2. `templates/<folder>/<file>.variables.json` (optional metadata; drives the admin
   template editor field list when present).
3. `SAMPLE_VARIABLES` in `lib/templates/samples.ts` (drives previews + render fallback).

**Why:** The admin editor builds input fields from `.variables.json` when it exists,
but the render path consumes whatever keys the HTML references (falling back to
SAMPLE_VARIABLES). If the metadata key differs from the HTML key (e.g. metadata says
`PERKS` but HTML iterates `{{#each BENEFITS}}`), user edits to that field silently do
nothing — the render still reads the original key.

**How to apply:** When authoring/validating a template, extract tokens INCLUDING the
loop/conditional root variable, not just simple `{{TOKEN}}`. A naive grep like
`\{\{[#/]?[A-Za-z0-9_.]+` captures `#each` / `#if` but NOT the variable after the
space — use `\{\{#(each|if) [A-Za-z0-9_.]+` to catch the root. Cross-check all three
sources; remove declarations for tokens the HTML never consumes (stale metadata is
misleading in the editor).
