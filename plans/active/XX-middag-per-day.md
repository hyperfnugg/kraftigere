# Middag per day

**Status:** needs-info · enhancement

Middag works one week at a time: the AI makes the whole Menu, "Lag oppskrifter" makes every Recipe at once, and Confirm happens once per week (`menuAt`, `confirmedAt` on the Week). That makes every change to a single day expensive, so after the Recipes are made the week is edited by hand only and Confirm is all or nothing. This plan makes the day the unit of state: each day moves through dish → Recipe → Confirmed independently, and the week is only how days are grouped on screen. It simplifies before new Middag features build on the week model. It does not change Recipes, Favourites or Groceries.

## Scope

Each day of a Menu carries its own state. A day's Recipe can be made, remade and Confirmed without touching the other days. The week keeps only what really belongs to it, if anything. `CONTEXT.md` (Menu, Meal, Confirm, Middag), `DESIGN.md` and the Firestore rules follow.

## Out of scope

- Leaving the ISO week as the way Middag groups and labels days.
- Changing the shape of Recipes, Favourites or Entries' dishes.
- Migrating old weeks beyond reading them. Older weeks stay viewable as they are.

## Steps

- [ ] **Decide the day model** with the user: see the open questions in Notes. Update `CONTEXT.md` (Menu, Meal, Confirm, Middag) to match before any code. *(user)*
- [ ] **Commit: per-day terms in CONTEXT.md** *(auto)*
- [ ] **Data model:** per-day state (Meal, made-at, Confirmed-at) in `src/weeks.ts`, and the Firestore rules for it. Old weeks' `menuAt`/`confirmedAt` are read as applying to every day.
- [ ] **Commit: per-day state and rules** *(manual)*, since it touches security rules.
- [ ] **AI per day:** make or remake one day's dish and one day's Recipe (`src/ai.ts`, `functions/src/index.ts`), with the other days' dishes as context so the week stays varied.
- [ ] **Confirm per day:** Confirm sends one day's Ingredients to Groceries (`src/Confirm.tsx`, `src/entries.ts`).
- [ ] **Middag UI:** each day shows its own state and next action; drop the week-wide "Lag oppskrifter" and week Confirm, or keep them as "all days still waiting" shortcuts (`src/Meals.tsx`). Update `DESIGN.md`.
- [ ] **Try it on the dev server**, iterating on feedback. Skipped in AFK mode. *(user)*
- [ ] **Tests:** unit tests for the day state, rules tests, and the Middag/Confirm e2e specs updated (`tests/e2e/week.spec.ts`, `tests/e2e/confirm.spec.ts`, `tests/e2e/menu.spec.ts`).
- [ ] **Commit: Middag works per day** *(manual)*, since it changes user-visible behaviour.
- [ ] **Move plan to `plans/done/`.** `git mv plans/active/XX-middag-per-day.md plans/done/XX-middag-per-day.md`.
- [ ] **Commit: complete middag-per-day milestone.** *(auto)*
- [ ] **Number the plan** when it merges into `main`: `git mv` it to the next number across `plans/active/` and `plans/done/` there, and update links to it. Skip if already numbered.

## Done when

- A Recipe can be made, remade and Confirmed for one day without changing any other day.
- Confirming one day sends only that day's Ingredients to Groceries, and a day can't be Confirmed twice.
- Older weeks still open and read as before.
- `npx tsc -b`, `npm run lint`, `npm run test:unit`, `npm run test:rules` and the e2e suite pass.

## Notes

2026-11-30: Open questions for the user before the model is fixed:

- Does the AI still make a whole week's dishes in one go when a week opens, or only on demand per day?
- Are Day Notes and the Guidelines still the input, unchanged?
- Can a Confirmed day still be edited by hand, as a Confirmed week can today, and can it be un-Confirmed?
- Does Middag still show a week at a time, or a rolling list of days?
