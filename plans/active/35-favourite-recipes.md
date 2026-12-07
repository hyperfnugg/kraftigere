# Favourite recipes

**Status:** ready-for-agent · enhancement

The Family keeps the Recipes it likes as Favourites and puts them on a day of a Menu again, without the AI. A Favourite is a copy, so it keeps the version that was liked whatever happens to the week it came from. Terms follow the **Favourite** entry in `CONTEXT.md`, which records the decisions from grilling. Not covered: a screen listing the Favourites, the AI suggesting them when making a Menu, and rescaling servings.

## Scope

- **Favourite.** Shared by the Family: a name, servings and Steps, and a count of uses. No two share a name.
- **☆ / ★ on the Recipe.** In the Recipe view, in any week, past ones included. ☆ copies the Recipe into a Favourite; on a name a Favourite already has, it asks "Erstatt favoritten?" and replaces its contents, keeping its uses. ★ shows on a Recipe placed from a Favourite that still exists (or just made into one); tapping it removes the Favourite after a confirm. The week's Recipe stays.
- **★ on the Menu.** Next to a dish placed from a Favourite. Display only.
- **Combobox on the dish name.** Typing a Meal's dish name on the Menu lists matching Favourites, most used first. Picking one sets the Meal and copies its Recipe onto that day at once, no AI. "Lag oppskrifter" skips days that have a Recipe, as now. Free text works as today.
- **Never Outdated by Guidelines or a Day Note.** A Recipe placed from a Favourite. Changing the Meal's name still replaces it, and ↻ still remakes it with the AI, after which it is no longer from the Favourite.
- **"Oppdater favoritten" or "Bare denne dagen".** A Recipe placed from a Favourite and changed by hand (name, servings or Steps) must, once editing ends, either update the Favourite, and with it every day placed from it not yet Confirmed, or become the day's own, no longer from the Favourite. ‹ Meny and Iverksett wait for the choice. Confirmed days keep their Recipe, so their Groceries make sense. Renamed like another Favourite, updating asks "Erstatt favoritten?" and that one goes.
- **Uses counted at Confirm.** Once for each Meal of the week placed from a Favourite.

## Out of scope

- A list of Favourites (on `ROADMAP.md` as an idea).
- The AI offering Favourites when it makes a Menu.
- Rescaling a Favourite's servings for the day it's put on.
- Recipes from a pasted link (its own roadmap item); such a Recipe can be ☆'d like any other.

## Steps

- [x] **Data and rules.** A `favourites` collection (name, servings, steps, uses), with names unique by the app (compared normalized, like Wares), readable and writable by the Family, shaped like `isRecipe`. Uses only go up, by at most 7 (a week's days at one Confirm). A day may carry `favourite` (the Favourite's id) beside its Recipe, set only to a Favourite that exists. Functions in a new `src/favourites.ts`: `useFavourites`, `makeFavourite` (or replace by name), `removeFavourite`, `saveToFavourite` (also the planned days from it), `splitFromFavourite`, and `placeFavourite`, which in one write sets the day's dish (stamping `dishAt`) and the Recipe with `favourite` and `madeAt`. `setMadeRecipe` and `resetDay` remove `favourite`, so ↻ unlinks.
- [x] **Rules tests** in `tests/rules/` for `favourites` and the `favourite` field on a Recipe.
- [x] **Commit: Favourites in Firestore.** *(manual)* — security rules.
- [x] **Not Outdated.** `recipeOutdatedSince` in `src/days.ts` ignores Guidelines and Day Notes for a Recipe with `favourite`. Unit test.
- [x] **☆ / ★ and the update-or-split choice in `RecipeView`**, and ★ next to the dish in `MenuSection`, in `src/Meals.tsx`. The choice shows when the Recipe's name, servings or Steps differ from its Favourite's.
- [x] **Combobox in `DayEditor`.** Matching Favourites under the field, most used first, picking one calls `placeFavourite`. Keyboard like Hjem's chips (Up/Down with focus kept in the field, Enter picks a highlighted one).
- [x] **Uses at Confirm.** In the Confirm batch in `src/matching.ts`, +1 on each Favourite (still there) for each day Confirmed that was placed from it.
- [x] **Try it on the dev server**, iterating on feedback. Skipped in AFK mode. *(user)*
- [x] **e2e** in a new `tests/e2e/favourites.spec.ts`: ☆ makes one, the combobox places it with no AI call, ★ on the Menu, a Day Note doesn't make it Outdated, a hand edit updating the Favourite and its planned days or staying on its day, Iverksatt days untouched, ★ removes it, replacing by name, and uses counted at Confirm (ordering in the combobox).
- [x] **Commit: favourite recipes.** *(manual)* — user-visible.
- [ ] **Move plan to `plans/done/`.** `git mv plans/active/35-favourite-recipes.md plans/done/35-favourite-recipes.md`.
- [ ] **Commit: complete favourite recipes milestone.** *(auto)*
- [x] **Number the plan** when it merges into `main`: `git mv` it to the next number across `plans/active/` and `plans/done/` there, and update the link in `ROADMAP.md`.

## Done when

- A Recipe ☆'d in one week can be picked by name on another week's day and appears there at once, without the AI.
- That Recipe stays un-Outdated through Guidelines and Day Note changes, and shows ★ on the Recipe and the Menu.
- A hand edit to it either updates the Favourite and its planned days or splits the day off, and the Favourite can be removed with ★.
- Confirming a week raises the uses of its Favourites, and the combobox orders by them.
- `npx tsc -b`, `npm run lint`, `npm run test:unit`, `npm run test:rules` and the full e2e suite pass.

## Notes

- 2026-12-07: The Recipe's name moved from ✎ beside the heading into "Rediger" as a "Navn" field, so every hand change is made there and the Favourite choice always comes at Ferdig. The heading is read-only.
- 2026-12-07: On the dev server, a Favourite's change didn't reach other planned days placed from it. Planned days now follow their Favourite: after a hand change the user picks "Oppdater favoritten" (the Favourite and its unconfirmed days) or "Bare denne dagen" (the day splits off), replacing "Lagre". Days still store a copy, kept in step, so Locking, Iverksett and a removed Favourite work as before; Confirmed days are history and never change.
- 2026-12-07: On the dev server, a Recipe renamed with ✎ and saved with "Lagre" kept the Favourite's old name. Favourites keyed by name couldn't be renamed (a new doc, and the rules don't let uses move), so they now have generated ids and the app keeps names unique; "Lagre" saves the name too.
- 2026-12-02: Built on plan 39's per-day Middag, so `favourite` sits on the day doc beside `recipe` rather than inside it: a key inside `recipe` would survive `setMadeRecipe`'s merge and ↻ wouldn't unlink. ☆ also links the day to the new Favourite, so a ☆'d Recipe shows ★ and is no longer Outdated by Guidelines or Day Notes. Removing a Favourite leaves days naming it; ★ shows only while it exists. Uses may rise by up to 7 at once, since one Iverksett can Confirm several days placed from the same Favourite. Picking a Favourite clears Uten oppskrift. The dish field is now a combobox, so `menu.spec.ts` finds it by that role.
- 2026-11-10: Grilled. A Favourite is a copy rather than a link to the week's Recipe, since that one can be remade, edited or go Outdated. Shared by the Family. ★ follows where a Recipe came from, not its name, so an AI-made "Lasagne" isn't shown as the Favourite "Lasagne". Uses count at Confirm rather than on picking, so a pick changed later doesn't count. "Lagre" chosen over a menu on ★ for saving an edit back.
