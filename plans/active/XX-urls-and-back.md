# URLs and Back

**Status:** ready-for-agent · enhancement

Every tab, week and Recipe gets its own URL, and the browser's and phone's Back goes to where you were. Today which tab, week and Recipe is open lives only in React state: the URL is always `/`, Back leaves the app, and a reload lands on Hjem. Half-finished work (Iverksett's choices, an Oda Order) gets no URL, but Back steps out of it.

## Scope

**Places.** These have a URL, and survive a reload:

| Place | URL |
|---|---|
| Home | `/` |
| Shop | `/shop` |
| Meals, this week | `/meals` |
| Meals, another week | `/meals/2026-W52` |
| A day's Recipe | `/meals/2026-12-16` |
| Oda | `/oda` |

**Layers.** These add a Back step but have no URL of their own: Iverksett, the Oda Order's Pack Counts and handover page, and the Dialogs (an Entry's dishes, the Staples picker). Everything else that opens in place adds no Back step: More, an Entry's Note, a day's editor, Føringer, the Oda search.

**Moving around:**

- Back goes to where you were: Handle → a dish → its Recipe → Back is Handle again.
- A ‹ with a word goes up a level. "‹ Meny" on a Recipe opens its week's Menu, also when you came from Handle, and the Menu takes the Recipe's place in the history.
- ‹ › in the Week Switcher change the URL without adding Back steps.
- A tab opens where it was left: Middag on the week or Recipe, with Iverksett if it was open, and Oda on its step, with ticks, products and Pack Counts as they were. Back from there steps out of those Layers in turn. What the AI is making goes on regardless.
- Tapping the tab that's open opens it at its start: Middag on this week's Menu, Oda on step 1.
- Filling the Basket clears those for every step, instead of "Ferdig" doing it. A failed fill, or one with nothing to fill, keeps them; Off Sale drops only those Wares' products, as today.
- Back never returns to something finished: a sent Iverksett, or the Pack Counts of a filled Basket.
- Back may leave a changed Recipe from a Favourite before "Oppdater favoritten" or "Bare denne dagen" is chosen. The choice is there when the Recipe is opened again. "‹ Meny" still waits for it.
- A URL that leads nowhere opens the closest place there is, with the URL corrected and no error: a day without a Recipe its week's Menu, a week ‹ › can't reach this week, anything else Home. There is no 404 page.

## Out of scope

- A router library.
- URLs for Iverksett, the Oda Order's steps, or an Entry.
- Keeping an Oda Order's ticks and Pack Counts across a reload.
- A browser title per place; it stays "Kraft".

## Steps

- [x] **Decisions in the docs.** URLs in English in `CONTEXT.md`; Back and ‹ in `DESIGN.md`. From the grilling on 2026-12-16.
- [x] **Commit: plan and docs for URLs and Back.** *(auto)*
- [x] **Hosting serves the app at every path.** In `firebase.json`:
  - A rewrite to `/index.html` for everything except `/assets/**`, so a missing asset is still a 404.
  - The `no-cache` header also covers the new paths. Its regex only matches `/` and three files today, so `/shop` would get Hosting's default caching and could serve an old `index.html` after a deploy. Any path without a dot will do.
- [x] **Commit: Hosting serves the app at every path.** *(manual)* — production hosting.
- [x] **`src/places.ts`**, the `Place` type, parsing a path to a Place and writing one back, and **`src/navigation.ts`**, a hook over the History API. Unit tests for parsing and writing, including invalid weeks and dates, and this week written as `/meals`.
  - Going to the place you're already at adds no Back step.
  - Leaving through Back blurs the field being edited first, since fields save when they're left.
  - Each history entry remembers the place before it. "‹ Meny" goes back if that is the Menu it leads to, and otherwise replaces the entry, so no Back step does nothing.
- [x] **Commit: places and their URLs.** *(auto)*
- [x] **Tabs, weeks and Recipes follow the URL.** `tab`, `recipeLink` and `links` in `List`, `weekId` in `MealsTab` and `openRecipe` in `MenuSection` give way to the Place.
  - `MealsTab` stays mounted once opened, without `key={links}`, so AI jobs go on.
  - A URL is corrected only once the day, or the first stored week, has loaded and synced, so a slow network doesn't throw anyone out of a Recipe.
  - Resetting a day, here or on another phone, while its Recipe is open falls back to the Menu the same way.
  - Returning from linking Oda still lands on `/?oda=…`; the client replaces it with `/oda`. No change in the functions.
  - A URL opened while signed out is still there after signing in.
- [x] **Layers.** Iverksett, the Pack Counts, the handover page and both Dialogs each push an entry with the same URL, and their ✕, Esc, "‹ Tilbake" and "Ferdig" go back through it.
  - A dish tapped in the dishes Dialog replaces the Dialog's entry with the Recipe, so Back goes straight to the List.
  - Back closes the Staples picker the way its ✕ does.
  - The handover page replaces the Pack Counts' entry, so Back from it is step 1.
  - A layer with nothing left to show, after a reload or on Forward, shows the place under it.
  - Pressing Back while the Basket is being filled doesn't stop the filling. Its outcome still clears or keeps the choices, and shows on step 1.
- [x] **The Oda Order is cleared when the Basket is filled**, not at "Ferdig".
- [x] **Commit: tabs, weeks and Recipes have URLs, and Back steps out of what covers them.** *(auto)*
- [ ] **Try it on the dev server**, iterating on feedback, on a phone or as an installed app too: the Back gesture, Handle → dish → Recipe → Back, "‹ Meny" after that, Middag and Oda tapped from elsewhere, reloads, and whether Handle is scrolled to where it was. Skipped in AFK mode. *(user)*
- [ ] **Tests.** A new `tests/e2e/navigation.spec.ts` for the rules under "Moving around", and existing specs that expect "Ferdig" to clear the Oda Order updated. `pwa.spec.ts` also opens a deep URL offline.
- [ ] **Commit: e2e for URLs and Back.** *(manual)* — user-visible behaviour.
- [ ] **Move plan to `plans/done/`**, and take it off **Now** in `ROADMAP.md`.
- [ ] **Commit: complete URLs and Back.** *(auto)*
- [ ] **Number the plan** when it merges into `main`: `git mv` it to the next number across `plans/active/` and `plans/done/` there, and update links to it. Skip if already numbered.
- [ ] **Check production** after the deploy: `/shop` opens directly with `Cache-Control: no-cache`, and a made-up file under `/assets/` is a 404.

## Done when

- Each URL in the table opens its place directly, after a reload, and offline in the installed app.
- Back and "‹ Meny" follow the rules under "Moving around", and no Back step does nothing in ordinary use.
- An Oda Order keeps its choices across Back and tabs until the Basket is filled, and then starts over however it is left.
- `npx tsc -b`, `npm run lint`, `npm run test:unit` and the e2e suite pass.

## Notes

2026-12-17: Tabs open where they were left, reversing "Middag always opens this week's Menu" from the grilling: starting fresh felt inconsistent beside the Oda Order and Iverksett keeping their choices.

2026-12-16: Our own router rather than a library: there are five kinds of URL, and the harder parts (layers, Middag staying mounted) are Kraft's own. The URLs would survive a later switch, so no ADR. No 404 page, though public sites should have one: Kraft is private to a Family, and stale links have a sensible parent to open.
