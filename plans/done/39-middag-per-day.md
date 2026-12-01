# Middag per day

**Status:** ready-for-agent · enhancement

Middag works one week at a time: the AI makes the whole Menu, "Lag oppskrifter" makes every Recipe at once and locks the week, and Confirm happens once per week. That makes changing or sending one day expensive. This plan makes the day the unit of state: each day moves through dish → Recipe → sent to Groceries on its own, and the week is a 7-day window with batch actions over its days. Days can also be left out of Recipes. It does not change Recipes, Favourites, matching or Groceries.

## Scope

**Storage.** One Firestore document per date (`2026-11-30`), with its Recipe beside it. A week is a query for 7 dates, starting Monday, labelled "Uke 44 · …" as today. All existing Middag data is wiped; no migration.

**A day's life.** never stored → dish → Recipe made (locked) → sent to Groceries (final).
- *Locked:* the dish isn't edited from the Menu, and the Day Note is frozen. The Recipe can be hand-edited or remade (↻). "Nullstill dag", only in the Recipe view and only before the day is sent, drops the Recipe and unlocks the day.
- *Sent:* final. Hand edits still allowed, never sent again, no undo. Favourite use counts come from sends.
- Placing a Favourite locks the day, like an AI-made Recipe.

**"Uten oppskrift".** A toggle in the day's edit on the Menu, available until the day is sent.
- With a name it's a dinner without a Recipe ("Rester"). With no name it's no dinner, which is also what clearing a dish does.
- Marking hides an existing Recipe and unmarking brings the same one back, without the AI.
- While marked, the dish name is editable. Unmarking after a rename brings the old Recipe back as "utdatert" (its Meal changed).
- The AI never gives a marked day a dish, batch actions skip it, it counts as done, and ↻, "utdatert" and ★ are hidden on it.

**The AI.** Auto-fill gives dishes only to days from today on that have never been stored, with the week's other dishes as context. ↻ asks for a new dish, per day. The Menu-level "Utdatert" goes; only a Recipe can be Outdated.

**Batch and Iverksett.**
- The week's one action is the first that applies:
  - ☰ "Lag oppskrifter", while a day from today on has a dish, isn't marked, and has no Recipe. It makes those Recipes and locks each day.
  - ✓ Iverksett, once all of those have Recipes and some day with a Recipe isn't sent. It opens Iverksett for every such day.
  - Nothing, when the week is done.
- ✓ on a day sends just that day, whenever it has a Recipe and isn't sent.
- One Iverksett screen takes a set of days. Matching and "Til handlelisten" are unchanged.
- Days before today are skipped by auto-fill and batch actions and never block the week, but can be edited by hand.

## Out of scope

- A configurable first day of the week and Føringer as a modal (in `ROADMAP.md`).
- Migrating old weeks: the data is wiped.
- Changes to Recipes, Favourites, Ingredient matching or Groceries.

## Steps

- [x] **CONTEXT.md:** rewrite Day Note, Menu, Meal, Confirm, Outdated and Meals for per-day state, and add "Uten oppskrift" (a term for a day left out of Recipes) and the day's lock and "Nullstill dag".
- [x] **Commit: per-day Middag terms** *(auto)*
- [x] **Data model and rules:** `src/days.ts` (was `src/weeks.ts`) stores one document per date in `days/`, with its Recipe in it; the rules check one day at a time (Locked, Confirmed, Without Recipe, stamps) and `weeks` is gone. Rules tests rewritten.
- [x] **AI per day:** auto-fill of never-stored days from today on, ↻ per day, and batch "Lag oppskrifter" over the open days (`src/ai.ts`, `src/Meals.tsx`). A day the AI gives no dinner, or whose dish is cleared by hand, is Without Recipe. ↻ asks for a dish other than the day's current one.
- [x] **Middag UI:** per-day state on the Menu, the "Uten oppskrift" toggle in the day's edit, "Nullstill dag" in the Recipe view, ✓ per day, and the week's one action in the Top Bar. The Menu-level "Utdatert" is gone. Tapping a day's name edits it; tapping its dish opens the Recipe. `DESIGN.md` updated.
- [x] **Iverksett over a set of days** (`src/Confirm.tsx`, `src/matching.ts`), marking each day Confirmed. An Entry's dishes point to their day by date.
- [x] **Wipe script** `scripts/wipe-weeks.mjs`: removes `weeks/` with their Recipes and the dishes on Entries that pointed to them.
- [x] **Commit: Middag works per day** *(manual)*, since it changes security rules and user-visible behaviour. The steps above landed as one change: the data model can't change without the screens that use it.
- [x] **Try it on the dev server**, iterating on feedback. *(user)* What changed from it: each day's next step is a Glyph Button beside it, the Pot ("Lag oppskrift") then ✓, and none while the day is edited; the editor opens on the dish, selected, with ↻ beside it and a Pot "Lag oppskrift" button; it stays open when the window loses focus. The Recipe has "✓ Til handlelisten" and ✎ to rename it (dish too, not Outdated) instead of ↻. Past days without a Recipe are read-only "Ingen middag". ‹ steps back a week at a time to the first stored day, as Firestore can't scan document ids descending.
- [x] **Wipe the old week data in production** with `node scripts/wipe-weeks.mjs kraftigere`, before or as this deploys. *(user)*
- [x] **Tests:** `tests/unit/days.test.ts` for the date helpers, a day's state, Outdated, the week's one action (`weekAction`, moved out of Middag for it) and Iverksett lines over days; the `week`, `menu`, `outdated` and `confirm` e2e specs rewritten for days, and the dishes seeded in `pack-counts` and `substitutes` given dates. `openMiddag` pins the browser's clock to this week's Monday, since Middag plans from today on.
- [x] **Commit: per-day Middag tests** *(manual)*, since it closes out user-visible behaviour.
- [x] **Move plan to `plans/done/`.** `git mv plans/active/XX-middag-per-day.md plans/done/XX-middag-per-day.md (now 39)`.
- [x] **Commit: complete middag-per-day milestone.** *(auto)*
- [x] **Number the plan** when it merges into `main`: `git mv` it to the next number across `plans/active/` and `plans/done/` there, and update links to it. Skip if already numbered.

## Done when

- A day's Recipe can be made, remade, reset and sent to Groceries without changing any other day.
- "Lag oppskrifter" and the week's ✓ batch over the right days, skipping marked and past days.
- A day marked "Uten oppskrift" gets no AI dish, sends nothing, and brings its hidden Recipe back when unmarked.
- `npx tsc -b`, `npm run lint`, `npm run test:unit`, `npm run test:rules` and the e2e suite pass.

## Notes

2026-11-30: Design settled in a grilling session with the user. The decisions are in Scope. The week stays the screen. The start day stays Monday until the roadmap item lands; with day documents that's only a change to the window.
