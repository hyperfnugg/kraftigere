# Roadmap

Where Kraft is heading. It changes often. Ideas are one line each, cheap to add and delete, in no particular order. When work on an idea starts, it becomes a plan in `plans/active/` and moves to **Now**. Terms follow `CONTEXT.md`.

## Now

## Next

Tasks, in this order. See [the vision](docs/vision/tasks.md).

- Chores and Admin next to Groceries: moving an Entry after adding it, tinted Rows, and Handle becoming Handling with a filter per category. The sign-in refusal stops saying "admin", which is now a category.
- Priority for Tasks: dragging, new ones on top and marked "Ny".
- Personal Entries, then Reminders, with the top two on Home.

Other:

- Pasting a link to a recipe as a Meal's dish name in Middag: Kraft reads the page and makes the Recipe from it, with the dish's title as the name.

## Ideas

- A configurable first day of Middag's week, set in Føringer, which becomes a modal.
- Rescaling a Recipe's amounts when its servings change.
- A list of Favourites: their names and use counts, and removing one without finding a week it was used.
- Several Lists: create, name and switch between Lists of a List Kind.
- Categorized shopping Lists, such as kids' clothes and IKEA.
- Templates, such as packing for a trip.
- Calendar integration.
- Firestore backups, now that Blaze makes them possible (ADR 0004).
- Icons instead of text glyphs: hand-drawn SVGs in `src/ui.tsx` (no library), like the Pot and Grip, since font glyphs (⌂, ⚙, ⋮, ↻ …) size and centre differently per device; `GlyphButton` becomes `IconButton`, Glyph Box becomes `<Button icon>`, and `DESIGN.md` and `/design.html` follow.
- A test that every Oda callable refuses an account not on the allowlist (`requireFamily`), so a new callable can't forget it.

### Duplicate Wares

- Renaming and merging Wares on Home: a new name, with autocomplete over all Wares, moves the Ware, and a name already in use merges the two, with their Entries, counts and matches.
- Aliases: a Ware's other names, kept in `matches`, listed on the Ware and removable, used when typing on Home and given to the AI at Iverksett.
- Autocomplete over all Wares when changing a line's Ware at Iverksett.
- "Ny vare" on Iverksett lines that would create a Ware, with the AI's closest existing Ware one tap away.
- Offering a merge in the choosing when a Ware gets an Oda Product another Ware has: "Slå sammen" or "Behold begge".
- Tidying Wares: the AI proposes likely duplicates among all Wares and their Oda Products, each answered yes or no, with a no remembered.
- Shop sorted by name, so "salt" and "salt, natriumklorid" sit together before leaving the shelf.
