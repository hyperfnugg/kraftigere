# Enter adds, with inline autocomplete

**Status:** ready-for-agent · enhancement

Hjem's field made Enter never add (plan 32), which turned out counter-intuitive. Now the field completes what's typed to the first Staple starting with it, with the completed part selected so typing goes on over it, and Enter adds what the field shows. It doesn't cover the Staple picker behind + or the Oda search.

## Scope

- **Inline completion.** What's typed is completed to the first Suggestion whose name starts with it, the rest selected. Typing over it goes on; Backspace or Delete drops the completion until the next character is typed; Esc drops it, and Esc again clears the field.
- **Enter adds what the field shows**: the completed Staple, or what's typed as a new Ware when nothing starts with it. A highlighted chip still wins. With the field empty, Enter goes to the List as before. + beside the field does the same as Enter.
- **The field completes to waiting Staples too**, and Enter then opens its Entry on the List instead of adding it again. Chips still leave them out, since they're on the List below.
- **The dish field on Middag shares it.** It completes to the first Favourite starting with what's typed; Enter picks the completed or typed-out Favourite, else saves the dish as typed. Leaving the field saves only what's typed. One hook, `useCompletion` in `src/completion.ts`, serves both fields.

## Out of scope

- Completion in the Oda search.
- Changing how Suggestions are ranked.

## Steps

- [x] **Inline completion, Enter adds, waiting Staples suggested.** `Home` in `src/App.tsx`, `suggest` in `src/entries.ts`.
- [x] **Commit: Enter adds, completing to the first Staple.** *(auto)*
- [x] **Try it on the dev server**, iterating on feedback, on a phone too: inline completion with a selection can behave oddly with Android keyboards. *(user)*
- [x] **Tests.** Unit test for `suggest` with waiting Staples; e2e in `hjem.spec.ts` replacing "Enter never adds" with completion, Backspace, Esc and Enter on a waiting Staple.
- [x] **Commit: tests for Enter adds.** *(auto)*
- [x] **DESIGN.md**: the Add Field's completion and Enter. CONTEXT.md's Staple ("Autocomplete suggests Staples") still holds.
- [x] **Completion for the dish field's Favourites** *(user asked on the dev server)*, sharing `useCompletion` with Hjem, and its e2e in `favourites.spec.ts`.
- [x] **Commit: the dish completes to Favourites.** *(auto)*
- [x] **Move plan to `plans/done/`.** `git mv plans/active/42-enter-adds-autocomplete.md plans/done/42-enter-adds-autocomplete.md`.
- [x] **Commit: complete Enter adds milestone.** *(auto)*
- [x] **Number the plan** when it merges into `main`: `git mv` it to the next number across `plans/active/` and `plans/done/` there, and update links to it. Skip if already numbered.

## Done when

- Typing "me" with Staple "Melk" shows "melk" with "lk" selected, and Enter adds Melk.
- Typing a name no Staple starts with and pressing Enter adds it as a new Ware.
- Enter on a waiting Staple opens its Entry.
- `npx tsc -b`, `npm run lint`, `npm run test:unit` and the Hjem and Staples e2e specs pass.

## Notes

- 2026-12-07: Written and tested before the dev-server try, as a background job; the full e2e suite passes. Enter and + both add what the field shows, so + is no longer "as typed" while a completion is showing: Backspace or Esc drops it first.
- 2026-12-09: On the dev server a waiting Staple's chip sat beside its row and did nothing when tapped: the tap opened the Entry, and the same click closed it as a tap outside. Chips leave waiting Staples out again; only the completion reaches them.
- 2026-12-09: Typing the one letter left of a completion leaves the field's value unchanged, so React's onChange skipped it and the chips stayed on the shorter text. The fields listen to input instead.
