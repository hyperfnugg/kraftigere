# Priority for Tasks

**Status:** ready-for-agent · enhancement

The second step of [the Tasks vision](../../docs/vision/tasks.md): each category of Task has an order the Family sets by dragging on Handling, new Tasks go on top, and "Ny" marks those nobody has prioritized yet. It doesn't cover Reminders or Personal, which come next.

## Scope

- **Order.** A Task may have an `order`, a number, lowest on top, within its category. Adding a Task, or moving an Entry to a category of Task, puts it on top. Tasks from before this have no `order` and go by when they were added, newest on top, so nothing needs migrating.
- **Dragging.** Tasks on Handling get the Grip that Groceries have, with one category chosen or all shown. A drag stays within its category.
- **"Ny".** A Task without `prioritized` is marked "Ny" on Handling. Dragging it, or tapping its Row, sets `prioritized: true` and clears the mark; it never clears with time. Moving to another category marks it again, since nobody has prioritized it there. Tasks already in production start as "Ny", which is true of them.
- **Tapping a Row marked "Ny"** outside its Box only clears the mark. The Box checks it off, as does a tap anywhere once the mark is gone.

## Out of scope

- Reminders, Personal, and Tasks above Groceries on Home.
- "Ny" on Home, or on Groceries.
- Priority across categories.

## Steps

- [x] **Rules.** `order` allowed on a new Task, optional so an outdated app can still add; `order` and `prioritized` set on a Task alone; a move to a Task may set `order` and drops `prioritized`, and a move to Groceries drops both. Rules tests for each.
- [x] **Order and "Ny" in `src/entries.ts`**, with unit tests for the order and for what a drop writes.
- [x] **Handling.** The dragging in `Store` becomes a component that Groceries and Tasks share; Tasks get the Grip and "Ny".
- [x] **Try it on the dev server**, iterating on feedback: how "Ny" looks, and whether tapping a Row marked "Ny" should only clear the mark. Skipped in AFK mode. *(user)*
- [x] **Tests.** `tests/e2e/tasks.spec.ts`: a new Task on top marked "Ny", dragging clears the mark and holds after a reload, a tap clears it without checking off, a move marks it again. Then `npx tsc -b`, `npm run lint`, `npm run test:unit`, `npm run test:rules` and the full e2e run.
- [x] **Commit: priority for Tasks.** *(manual)* — security rules and user-visible behaviour.
- [x] **Docs.** `CONTEXT.md`: Task's priority and Handling's order. `DESIGN.md`: the Grip on Tasks, and "Ny". `ROADMAP.md`: this leaves Now. The vision marks step 2 done.
- [x] **Commit: docs for Task priority.** *(auto)*
- [x] **Move plan to `plans/done/`.** `git mv plans/active/XX-task-priority.md plans/done/XX-task-priority.md`.
- [x] **Commit: complete task-priority milestone.** *(auto)*
- [ ] **Number the plan** when it merges into `main`: `git mv` it to the next number across `plans/active/` and `plans/done/` there, and update links to it. Skip if already numbered.

## Done when

- A Task added on Home is on top of its category on Handling, marked "Ny".
- Dragging a Task changes its place for the whole Family, and clears its "Ny".
- Groceries are dragged and checked off exactly as before.
- The rules refuse `order` or `prioritized` on Groceries.
- `npm run test:unit`, `npm run test:rules` and the e2e suite pass.

## Notes

- 2027-01-02: `prioritized` is set when the mark is cleared, rather than a `new` field that is removed. Missing then means "Ny", so Tasks from before this, and those an outdated app adds, need nothing.
- 2027-01-02: Approved on the dev server: a tap beside the Box of a Task marked "Ny" only clears the mark, and the next one checks off.
