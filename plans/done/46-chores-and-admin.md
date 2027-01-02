# Chores and Admin next to Groceries

**Status:** ready-for-agent · enhancement

The first step of [the Tasks vision](../../docs/vision/tasks.md): Chores (Fiks) and Admin are added from Home's one field, moved there with one tap after adding, tinted so they're told apart without reading, and handled on Handle, which becomes Handling with a filter per category. Reminders wait for Personal (a later plan), and so does priority: Tasks are listed in the order they were added until then.

## Scope

- **Every Entry has a kind.** Entries stay in one `entries` collection with a `kind` field: `groceries`, `chore` or `admin`, and later more. A Groceries Entry has a `ware` and may have `dishes`; a Task has neither. In TypeScript, `Entry` is a union on `kind`, so every place that needs a Ware has to check for Groceries first, and `npx tsc -b` finds the ones that don't. Checking off, Notes and the 15-minute removal stay shared. A `taskNames` collection, keyed like Wares on the normalized text, remembers each Task's text and its kind, so known text goes where it went last time.
- **Home adds both.** Enter and + add what the field shows. Text known as a Task goes to its category; anything else goes to Groceries as today. Autocomplete covers Staples and Task names, each suggestion tinted by its category.
- **Moving.** After adding new text, its Row shows "Fiks" and "Admin". One tap moves it: the Entry becomes a Task, and a Ware the add just created goes too. Everything added, or opened by adding, goes on top of Home's List as New, newest first, with the List scrolled to its top, and stays there until Home is left, so a batch of Tasks stays in view to sort. Opening any Row shows the category buttons next to the Note, "Varer" included, so a Task can go back. A Row moved there stays where it is, retinted, until Home is left.
- **Adding text that's already waiting**, a Task or a Ware, puts its Entry on top of New, closed, like a new add, and the field keeps focus.
- **Handling.** The Handle tab is renamed Handling, with Varer, Fiks and Admin buttons on top. It opens on Varer at every app start; tapping the selected button again shows everything, grouped by category. Tasks are checked off with one tap and removed 15 minutes after the last check-off, as Groceries.
- **Colour.** Green for Chores and blue for Admin: a pale tint on Rows and suggestions with black text, full strength on the category's button. `DESIGN.md` gains the rule that a category of Task has a colour; Groceries stay uncoloured.
- **"admin" stops naming the Maintainer** in the sign-in refusal, since Admin is now a category.

## Out of scope

- Reminders (Husk), Personal, and anything on Home above Groceries: a later plan.
- Priority, dragging Tasks, new ones on top, "Ny": the next plan.
- Checklists, links or longer Notes in Admin, repeats, history, assigning: "Later" in the vision.
- Tasks in Oda, Iverksett or Middag.

## Steps

- [x] **Data shape.** `kind` on Entries in `firestore.rules`: required on every Entry, with `ware`, `dishes` and the same-batch Ware check only for `groceries`. Moving changes `kind` in one update, with `ware` and `dishes` going when an Entry leaves Groceries and `ware` coming when it goes back. That batch also deletes a Ware with `addCount` 1 that this add created (the Wares rules gain a delete for that case only), and sets the Task name's kind. `taskNames` gets its own rule. `Entry` becomes a union on `kind` in `src/entries.ts`, read through a `withConverter`, and fixing what `npx tsc -b` then reports makes Oda, Iverksett, Store Order, Shop and `src/matching.ts` take Groceries only. `odaFill` in `functions/src/index.ts` refuses an Entry that isn't Groceries. Rules tests for each kind, and for moves, in `tests/rules/firestore.test.ts`.
- [x] **Migration.** `scripts/migrate-46-entry-kind.mjs` gives every Entry without `kind` the value `groceries`, as in ADR 0003. Tried against the emulator with seeded data. (`scripts/seed.mjs` writes no Entries, so it has no `kind` to write; the e2e specs that write Entries directly now do.)
- [x] **Commit: Entries have a kind.** *(manual)* — security rules, a new delete on Wares, and a migration.
- [x] **Run the migration against production**, right after this deploys. Until it has run, the deployed app can't save changes to Entries that have no `kind`. Left open when the plan moved to done, since it follows the push. Confirmed 2027-01-02: a run found 0 Entries left to migrate. *(user)*
- [x] **Colours.** `--color-chore`, `--color-chore-pale`, `--color-admin`, `--color-admin-pale` in the `@theme` of `src/index.css`. `DESIGN.md`'s colour section says what they're for and drops "no colour for grouping" for categories of Task; the design page (`src/design.tsx`) shows them.
- [x] **Home.** One add for both (`addEntry` picks the kind from the known text); autocomplete over Staples and Task names with tints; tinted Task Rows; "Fiks" and "Admin" on the Row after adding new text; New on top of the List until Home is left, newest first, scrolled to on each add, ended by a heavier rule; category buttons in an opened Row, whose Row stays in place when moved; text already waiting going on top of New, closed, when added again.
- [x] **Handling.** Rename the tab and the Shop term to Handling, behind ⋮ and in the Tab Bar's middle cell, with its URL in `src/places.ts` following the term and `/shop` still opening it; Varer, Fiks and Admin buttons, opening on Varer; everything grouped by category when none is selected; Tasks in order added; checking off Tasks.
- [x] **Sign-in refusal** says who to ask without "admin", worded on the dev server, and the Maintainer's UI line in `CONTEXT.md` follows.
- [x] **Try it on the dev server**, iterating on feedback: the shades and how far the tint goes, the move buttons' place on the Row, the grouped view on Handling, and the refusal's wording. Skipped in AFK mode. *(user)*
- [x] **Tests.** Unit tests for where added text goes and for suggestions over Wares and Task names (`tests/unit/`). A new `tests/e2e/tasks.spec.ts`: add new text and move it to Fiks, add it again and it goes to Fiks without buttons, the Ware gone after moving, a waiting Task going on top of New, closed, with focus in the field, moving back to Varer, filtering and checking off on Handling. Update `hjem.spec.ts`, `handle.spec.ts` and `app.spec.ts` for the new names. Then `npx tsc -b`, `npm run lint`, `npm run test:unit`, `npm run test:rules` and the full e2e run.
- [x] **Commit: Chores and Admin on Home and Handling.** *(manual)* — user-visible behaviour throughout.
- [x] **Docs.** `CONTEXT.md`: Handling replaces Shop, Home adds Tasks, Task's UI words. `DESIGN.md`: Handle becomes Handling in its parts and labels. `ROADMAP.md`: this plan leaves Now. The vision's order of work marks step 1 done.
- [x] **Commit: docs for Chores and Admin.** *(auto)*
- [x] **Move plan to `plans/done/`.** `git mv plans/active/46-chores-and-admin.md plans/done/46-chores-and-admin.md`.
- [x] **Commit: complete chores-and-admin milestone.** *(auto)*
- [x] **Number the plan** when it merges into `main`: `git mv` it to the next number across `plans/active/` and `plans/done/` there, and update links to it. Skip if already numbered.

## Done when

- "rense sluk" typed on Home, moved with "Fiks", checked off on Handling, and typed again goes straight to Fiks with no buttons.
- After that, "rense sluk" is not a Ware: not in Staples, not in an Oda Order.
- "melk" is added exactly as quickly as before, and Handling opens on Varer looking like Handle did.
- Chores and Admin are told apart from Groceries and each other by colour, and their buttons carry their names.
- Every Entry in production has a `kind`, and the rules refuse an Entry or Task name in the wrong shape, a Task with a Ware, and a Ware delete other than the one moving allows.
- An Oda Order and Iverksett never show or touch a Task.
- `npm run test:unit`, `npm run test:rules` and the e2e suite pass.

## Notes

- 2026-12-21: Decided: Tasks are Entries with a `kind`, in the same collection, not a `tasks` collection of their own. Listening, checking off, Notes, removal, and later priority and Personal are shared by every kind, and more kinds will come, so one place for them weighs more than keeping filters out of Oda, Iverksett and Store Order. The union type makes a missed filter a compile error. A move is an update, so the Entry keeps its id and its open Row. `CONTEXT.md` already calls a Task an Entry.
- 2026-12-21: All Entries are read in one listener and split by `kind` in the app, so no composite index is needed. Firestore can't query for a missing field, so the migration sets `kind` instead of the rules taking a missing `kind` to mean Groceries.
- 2026-12-21: The rules don't tie a new Task to its Task name, since they can't compute the normalized id from the text. A Ware delete is tied to its move instead: added once, no Oda Product, in a batch that stamps the Task name with that id now. Until the Home and Handling steps, `List` hands Home, Handle and Oda only Groceries.
- 2026-12-22: Decided on the dev server: moving an older Row from its opened Row leaves it in place until Home is left, instead of putting it in New. New stays "just added", and nothing jumps away from where it was tapped.
- 2026-12-22: Decided on the dev server: adding text that's already waiting no longer opens its Entry for the Note. With New, opening made it unpredictable whether focus stayed in the field; now every add behaves the same.
- 2026-12-22: Decided on the dev server: new Entries go on top of Home as New instead of into alphabetical order, since in a long list a new Row fell outside the screen with its move buttons. Keeping a whole batch on top until Home is left, rather than only the last add, lets several Tasks jotted at once be sorted together. A line under the field was rejected: it holds only one.
- 2026-12-21: Decided: when text is both a Ware and a Task name (a known Ware moved to Fiks from its opened Row), the one added or moved most recently wins, by comparing the Ware's `lastAddedAt` with the Task name's time. Moving a known Ware doesn't delete it, since it may have an Oda Product and a Store Order; only a Ware the same add created goes.
