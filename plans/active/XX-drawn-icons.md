# Drawn icons

**Status:** ready-for-agent · enhancement

Font glyphs (⌂, ⚙, ⋮, ↻ …) size and centre differently per device. They become hand-drawn SVGs in `src/ui.tsx`, like the Pot and the Grip already are, so every icon looks the same on every phone. No icon library, and no change to what any button does.

## Scope

Every glyph used as a picture in the app: ⌂ ⋮ + − ✕ × ✓ ‹ › ↻ ⚙ ☆ ★ ↕ and the Folds' ▸ and ▾. `GlyphButton` becomes `IconButton`, a Glyph Box becomes an Icon Box (`<Button icon>`), and `DESIGN.md` and `/design.html` follow.

## Out of scope

- The app icons in `public/icons`.
- New icons where there are words today.
- Glyphs as shorthand in code comments and in `CONTEXT.md`: they still say what the drawing looks like.

## Steps

- [x] **Plan**, and the idea moved to Now in `ROADMAP.md`.
- [x] **Commit: plan** *(auto)*
- [x] **Draw the icons** in `src/ui.tsx` on one `Icon` base, sized by the text around them. Rename `GlyphButton` and `glyph`, and replace every glyph in the app.
- [x] **`DESIGN.md` and `/design.html`** follow, with every icon shown.
- [x] **Update e2e names** that contain a glyph ("‹ Meny" becomes "Meny").
- [x] **Commit: drawn icons** *(auto)*
- [ ] **Try it on the dev server**, iterating on feedback. *(user)*
- [ ] **Run the e2e tests.**
- [ ] **Commit: what feedback and tests changed** *(auto)*
- [ ] **Move plan to `plans/done/`** and take it out of `ROADMAP.md`.
- [ ] **Commit: complete drawn icons.** *(auto)*
- [ ] **Number the plan** when it merges into `main`.

## Done when

- No text glyph is drawn as a picture anywhere in `src/`.
- Every icon is centred in its button, on the phone too.
- `tsc`, lint, unit and e2e tests pass.
