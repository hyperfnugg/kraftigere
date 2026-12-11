# Simpler Oda

**Status:** ready-for-human · enhancement

The Oda Order becomes three steps on one device, ending at filling: an Oda Product for each chosen Entry's Ware, the Pack Counts, then filling the Basket, which checks those Entries off, and a handover page to oda.com. Kraft stops following the Basket after that, so the `basket` lines on Entries, the lock on Groceries, Substitutes, the Order Summary, Ordered and Cancelled all go. Each Family Member links their own Oda account and fills their own Basket. Decisions are in [ADR 0008](../../docs/adr/0008-oda-order-ends-at-filling.md); terms in `../../CONTEXT.md`'s Oda section.

## Scope

- **Step 1, Oda Products.** Today's choosing; picks of ticked Entries are saved on their Wares at "Neste". "Neste" needs every ticked Entry's Ware to have an Oda Product ("Alle varer må ha et Oda-produkt").
- **Step 2, Pack Counts.** One row per Oda Product with its Entries below and a `− n +` stepper from 0 to 20, starting at enough for the dishes, otherwise 1. Missing Pack Sizes are read by the AI when the step opens and saved on the Wares. Back keeps everything; a product already counted keeps its count, a new one gets a starting count.
- **Step 3, filling.** One callable: skip Entries already checked off, put the counts (above 0) in the Basket, and check off the rest, those at 0 included. If Oda's answer shows a product Off Sale: take out exactly what the call added, check nothing off, remove that product from its Ware, and go back to step 1 with a Notice; ticks and counts stay. A Notice names skipped Entries.
- **The handover page.** "Handlekurven er fylt. Neste steg er ditt: bestill på oda.com." with the Main Action "Gå til handlekurven" (oda.com, new tab), the skipped Notice if any, and "Ferdig" back to step 1. In memory, like the steps.
- **Personal Oda Links.** Tokens per Family Member, denied to clients; the registered Oda client stays shared. Every Oda callable uses the caller's link. "Koble til Oda" stays on the Oda tab; the ⋮ menu's personal section gets "Koble fra Oda" while linked, which forgets the tokens without asking.
- **What goes.** `basket` on Entries and its rules, the Groceries lock and `OdaOrderLink`, `odaSubstitute`, `odaSetPacks`, `odaOrdered`, `odaCancel`, the Order Summary, `SubstituteStep`, and their helpers and tests. `config/odaLink`'s tokens, and any `basket` left in production.

## Out of scope

- Showing who in the Family has linked Oda.
- Undo after filling, and following the order in Oda.
- Revoking the approval on oda.com when unlinking.

## Steps

- [x] **Glossary, ADR 0008, amendments to ADRs 0005 and 0006, and ROADMAP.** From the grilling on 2026-12-01.
- [x] **Commit: the Oda Order ends at filling, and Oda Links are personal, in the docs.** *(auto)*
- [x] **Vision and DESIGN.md.** `../../docs/vision/groceries-and-meals.md`'s Oda section and `DESIGN.md`'s Oda parts follow the glossary: three steps, the handover page, no Order Summary or Substitutes.
- [x] **Commit: vision and design follow the new Oda Order.** *(auto)*
- [x] **Personal Oda Links in the functions.** Tokens in one document per Family Member (by email, as the Auth emulator's uids change on every restart), the client registration shared, `odaLinkStart`/`odaCallback`/token refresh per caller. A callable to unlink, and one (or a field on `odaBasket`) saying whether the caller is linked. Rules deny the new documents to every client. Rules tests and unit tests.
- [x] **Commit: Oda Links are personal.** *(manual)* — tokens, functions and rules.
- [x] **Filling in one call.** `odaFill` takes Entries and counts per Oda Product: skips checked Entries, `manipulate_cart` once, Off Sale undo by negating its own operations and the Ware's product removed, otherwise checks off the Entries. Remove `odaSubstitute`, `odaSetPacks`, `odaOrdered`, `odaCancel`, `BasketLine` and their helpers; `basket` leaves the rules; the Entry type loses it with the UI, which still reads it. Unit and rules tests.
- [x] **Commit: filling checks off, and Kraft forgets the Basket.** *(manual)* — functions, rules and the real Basket.
- [x] **The three steps and the handover page** on the Oda tab, kept mounted once opened so it survives switching tabs, as Middag is. Picks are saved on their Wares at "Neste", so rows don't jump between sections while choosing. The Groceries lock and `OdaOrderLink` go from Home, Shop and Middag. "Koble fra Oda" in the ⋮ menu.
- [x] **Try it on the dev server**, iterating on feedback, with real Oda: fill, a count of 0, a skipped Entry from a second account, an Off Sale product, unlinking and linking again. *(user)* Feedback: the Notice stays in step 1's sticky Top Bar, and each step starts scrolled to the top.
- [x] **Tests.** e2e: `oda-order.spec.ts` and `pack-counts.spec.ts` rewritten for the three steps, the handover, Off Sale, a count of 0, an Entry checked off elsewhere, and Koble fra Oda; `substitutes.spec.ts` deleted. The UI landed in its own commit first, with these after.
- [x] **Commit: the Oda Order in three steps.** *(manual)* — user-visible.
- [x] **Clean up production script.** `scripts/clear-basket.mjs` becomes `../../scripts/clean-up-oda-order.mjs`: removes `basket` from Entries and deletes `config/odaLink`, per ADR 0003. Tried on an empty emulator.
- [x] **Commit: Oda e2e for the three steps, and the production clean-up script.** *(auto)* — the user said to commit at good spots.
- [x] **Run the clean-up in production** after deploy: `node scripts/clean-up-oda-order.mjs kraftigere`. Everyone links Oda again. *(user)*
- [x] **Move plan to ``.** `git mv plans/active/41-simpler-oda.md plans/done/41-simpler-oda.md`, once the clean-up has run.
- [x] **Commit: complete the simpler Oda milestone.** *(auto)*
- [x] **Number the plan**: 41, after rebasing on `main`, where 40 was the Leaner Oda placeholder this plan replaces. If something else takes 41 before the merge, renumber.

## Done when

- A Family Member links their own Oda account, picks products, sets counts, fills, and lands on the handover page; the filled Entries are checked off and nothing about the Oda Order remains in Firestore.
- An Off Sale product leaves the Basket and Groceries as they were before the fill, and step 1 asks for a new product for that Ware only.
- No Entry has a `basket`, Groceries is never locked, and no code path removes packs except the Off Sale undo.
- "Koble fra Oda" forgets the caller's tokens only.
- `npx tsc -b`, `npm run lint`, `npm run test:unit`, `npm run test:rules` and the e2e suite pass.

## Notes

2026-12-02: Replaces plan 40, Leaner Oda, which listed candidate cuts with none decided (needs-info). The grilling on 2026-12-01 decided them: Substitutes, Discontinued products as a step, Left Out, In Basket, the lock on Groceries and the lasting Oda Order all go; Pack Counts stay, set before filling. Plan 40 was removed rather than kept alongside, as both were the same milestone.
