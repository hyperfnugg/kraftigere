# Chores and Admin next to Groceries

**Status:** ready-for-human · enhancement

The first step of [the Tasks vision](../../docs/vision/tasks.md): Chores (Fiks) and Admin are added from Home's one field, moved there with one tap after adding, tinted so they're told apart without reading, and handled on Handle, which becomes Handling with a filter per category. Reminders wait for Personal (a later plan), and so does priority: Tasks are listed in the order they were added until then.

## Scope

- **Tasks are stored apart from Groceries.** A `tasks` collection holds Task Entries: text, category (`chore` or `admin`), checked, checkedAt, Note, createdAt. A `taskNames` collection, keyed like Wares on the normalized text, remembers each Task's text and its category, so known text goes where it went last time. Oda, Iverksett, Store Order and Middag keep reading `entries` and never see a Task.
- **Home adds both.** Enter and + add what the field shows. Text known as a Task goes to its category; anything else goes to Groceries as today. Autocomplete covers Staples and Task names, each suggestion tinted by its category.
- **Moving.** After adding new text, its Row shows "Fiks" and "Admin". One tap moves it: the Entry becomes a Task, and a Ware the add just created goes too. The moved Row stays on Home until something else is added or Home is left. Opening any Row shows the category buttons next to the Note, "Varer" included, so a Task can go back.
- **Adding a Task that's already waiting** opens it, as with Wares.
- **Handling.** The Handle tab is renamed Handling, with Varer, Fiks and Admin buttons on top. It opens on Varer at every app start; tapping the selected button again shows everything, grouped by category. Tasks are checked off with one tap and removed 15 minutes after the last check-off, as Groceries.
- **Colour.** Green for Chores and blue for Admin: a pale tint on Rows and suggestions with black text, full strength on the category's button. `DESIGN.md` gains the rule that a category of Task has a colour; Groceries stay uncoloured.
- **"admin" stops naming the Maintainer** in the sign-in refusal, since Admin is now a category.

## Out of scope

- Reminders (Husk), Personal, and anything on Home above Groceries: a later plan.
- Priority, dragging Tasks, new ones on top, "Ny": the next plan.
- Checklists, links or longer Notes in Admin, repeats, history, assigning: "Later" in the vision.
- Tasks in Oda, Iverksett or Middag.

## Steps

- [ ] **Data shape.** `tasks` and `taskNames` in `firestore.rules`, each shape checked like Entries and Wares. Moving between Groceries and a Task is one batch: delete one Entry and create the other, delete a Ware with `addCount` 1 that this add created (the Wares rules gain a delete for that case only), and set the Task name's category. A `src/tasks.ts` with `useTasks`, `useTaskNames`, adding, moving, checking off, Note and removal; the 15-minute removal covers Tasks. Rules tests in `tests/rules/firestore.test.ts`.
- [ ] **Commit: Tasks in Firestore.** *(manual)* — security rules, and a new delete on Wares.
- [ ] **Colours.** `--color-chore`, `--color-chore-pale`, `--color-admin`, `--color-admin-pale` in the `@theme` of `src/index.css`. `DESIGN.md`'s colour section says what they're for and drops "no colour for grouping" for categories of Task; the design page (`src/design.tsx`) shows them.
- [ ] **Home.** One add for both (`addEntry` or the Task add, by the known text); autocomplete over Staples and Task names with tints; tinted Task Rows; "Fiks" and "Admin" on the Row after adding new text; the moved Row staying until the next add or leaving Home; category buttons in an opened Row; a waiting Task opening when added again.
- [ ] **Handling.** Rename the tab and the Shop term to Handling; Varer, Fiks and Admin buttons, opening on Varer; everything grouped by category when none is selected; Tasks in order added; checking off Tasks.
- [ ] **Sign-in refusal** says who to ask without "admin", worded on the dev server, and the Maintainer's UI line in `CONTEXT.md` follows.
- [ ] **Try it on the dev server**, iterating on feedback: the shades and how far the tint goes, the move buttons' place on the Row, the grouped view on Handling, and the refusal's wording. Skipped in AFK mode. *(user)*
- [ ] **Tests.** Unit tests for where added text goes and for suggestions over Wares and Task names (`tests/unit/`). A new `tests/e2e/tasks.spec.ts`: add new text and move it to Fiks, add it again and it goes to Fiks without buttons, the Ware gone after moving, a waiting Task opening, moving back to Varer, filtering and checking off on Handling. Update `hjem.spec.ts`, `handle.spec.ts` and `app.spec.ts` for the new names. Then `npx tsc -b`, `npm run lint`, `npm run test:unit`, `npm run test:rules` and the full e2e run.
- [ ] **Commit: Chores and Admin on Home and Handling.** *(manual)* — user-visible behaviour throughout.
- [ ] **Docs.** `CONTEXT.md`: Handling replaces Shop, Home adds Tasks, Task's UI words. `DESIGN.md`: Handle becomes Handling in its parts and labels. `ROADMAP.md`: this plan leaves Now. The vision's order of work marks step 1 done.
- [ ] **Commit: docs for Chores and Admin.** *(auto)*
- [ ] **Move plan to `plans/done/`.** `git mv plans/active/XX-chores-and-admin.md plans/done/XX-chores-and-admin.md`.
- [ ] **Commit: complete chores-and-admin milestone.** *(auto)*
- [ ] **Number the plan** when it merges into `main`: `git mv` it to the next number across `plans/active/` and `plans/done/` there, and update links to it. Skip if already numbered.

## Done when

- "rense sluk" typed on Home, moved with "Fiks", checked off on Handling, and typed again goes straight to Fiks with no buttons.
- After that, "rense sluk" is not a Ware: not in Staples, not in an Oda Order.
- "melk" is added exactly as quickly as before, and Handling opens on Varer looking like Handle did.
- Chores and Admin are told apart from Groceries and each other by colour, and their buttons carry their names.
- The rules refuse a Task or Task name in the wrong shape, and a Ware delete other than the one moving allows.
- `npm run test:unit`, `npm run test:rules` and the e2e suite pass.

## Notes

- 2026-12-17: Tasks get their own collection rather than a category on `entries`, so Oda, Iverksett and Store Order need no filters, and the vision's "Oda and Middag only deal with Groceries" holds by construction. The cost is a move being a delete and a create rather than an update; an Entry's id changes when it moves, which Home must follow to keep the moved Row in sight. Confirm before the Data shape step.
- 2026-12-17: When text is both a Ware and a Task name (a known Ware moved to Fiks from its opened Row), the one added or moved most recently wins, by comparing the Ware's `lastAddedAt` with the Task name's time. Moving a known Ware doesn't delete it, since it may have Oda Products and Store Order.
- 2026-12-17: No data migration: existing Entries stay Groceries, and nothing changes shape in `entries` or `wares` beyond the new delete.
