# Leaner Oda

**Status:** needs-info · enhancement

The Oda Order has grown a lot of moving parts: Pack Counts worked out from Pack Sizes the AI reads, Substitutes, Discontinued products, Left Out Entries, locking Groceries while an Oda Order lasts, and an Order Summary where Pack Counts change the Basket live. Each part has its own state, callables and tests (`functions/src/oda.ts`, `functions/src/index.ts`, `src/oda.ts`, the Oda tab in `src/App.tsx`). This plan strips the Oda logic down to the parts the Family actually uses, so the code is smaller and new work isn't slowed by it. It does not touch the Oda Link or Wares' Oda Products.

## Scope

Decide which Oda Order concepts to keep, remove the rest end to end (UI, callables, Firestore fields and rules, tests), and update `CONTEXT.md` and `DESIGN.md` to match.

## Out of scope

- The Oda Link (connecting an account) and the allowlist on Oda callables.
- Choosing a Ware's Oda Product, and Wares never from Oda.
- Cleaning up old Firestore data beyond reading it safely.

## Steps

- [ ] **Decide what stays** with the user: see the candidate cuts in Notes. Update `CONTEXT.md` (the Oda section) to the kept concepts before any code. *(user)*
- [ ] **Commit: leaner Oda terms in CONTEXT.md** *(auto)*
- [ ] **Remove the cut concepts from the functions:** callables, helpers in `functions/src/oda.ts` and their unit tests.
- [ ] **Remove them from the app:** the Oda tab's steps in `src/App.tsx`, `src/oda.ts`, and Entry state in `src/entries.ts`. Update `DESIGN.md`.
- [ ] **Firestore rules:** drop fields and states that no longer exist, keeping old documents readable.
- [ ] **Try it on the dev server**, iterating on feedback. Skipped in AFK mode. *(user)*
- [ ] **Tests:** rules tests and Oda e2e specs updated to the kept flow.
- [ ] **Commit: leaner Oda Order** *(manual)*, since it touches security rules and user-visible behaviour.
- [ ] **Move plan to `plans/done/`.** `git mv plans/active/XX-leaner-oda.md plans/done/XX-leaner-oda.md`.
- [ ] **Commit: complete leaner-oda milestone.** *(auto)*
- [ ] **Number the plan** when it merges into `main`: `git mv` it to the next number across `plans/active/` and `plans/done/` there, and update links to it. Skip if already numbered.

## Done when

- The concepts chosen for removal are gone from the code, rules, tests, `CONTEXT.md` and `DESIGN.md`.
- Filling the Basket from chosen Entries and ending the Oda Order still work.
- `npx tsc -b`, `npm run lint`, `npm run test:unit`, `npm run test:rules` and the e2e suite pass.

## Notes

2026-11-30: Candidate cuts, for the user to pick from. None are decided:

- **Pack Counts and Pack Sizes:** always one pack per Oda Product, with no AI reading pack sizes and no live changes on the Order Summary.
- **Substitutes and Discontinued:** an unavailable product is simply Left Out, bought elsewhere or fixed on the Ware afterwards.
- **Locking Groceries** while an Oda Order lasts, and In Basket/Left Out as Entry states.
- **The Oda Order as a lasting thing:** "Fyll handlekurven" fills the Basket and checks off what went in, with no Ordered/Cancelled ending.
