# Renaming Wares on Home

**Status:** ready-for-agent · enhancement

A Ware's name can be changed from its opened Row on Home, for the rare typo or a name that should have been "løk, gul". The first half of the Duplicate Wares idea in `ROADMAP.md`: a name already in use is refused with an Error Line for now, rather than merging the two Wares.

## Scope

- **Where.** In an opened Row on Home, the Name becomes a Text Button labelled "Endre navn", underlined so it shows it does something. Tapping it swaps the Name for a field holding the name, all selected, with focus; the Note field is still there but loses focus. Enter or a tap outside the Row saves; Esc puts the old name back and leaves the Row open. The open Row no longer closes on a tap on its Name; a tap outside and Esc still close it.
- **Same id.** A new name with the same `wareId` as the old ("melk" → "Melk") only changes the spelling: the Ware's `name` and the `text` of its Entries, in one batch. Never a collision.
- **New id.** A new name with another `wareId` ("løk" → "løk, gul") moves the Ware, in one transaction: refused if `wares/<new id>` exists; otherwise the new Ware is created with every field of the old one (`addCount`, `lastAddedAt`, `order`, `oda`, `neverOda`, `usuallyAtHome`) and the new name, the old one is deleted, and every Entry (`ware` and `text`) and every `matches` document pointing to it is repointed. The check inside the transaction also refuses two phones taking the same name at once.
- **Collision.** An Error Line under the field: "Det finnes allerede en vare som heter «<existing name>»", naming the Ware as it is spelt, since a Ware made at Iverksett isn't a Staple and so was never suggested. Nothing is saved, the field keeps what was typed, and the Error Line clears on the next try. An empty name, or one over 100 characters, isn't saved either.
- **Offline.** The transaction needs the network. Offline, saving shows an Error Line saying a new name needs the network, and nothing is saved. A change of spelling only is a plain batch and is saved when the network is back, as other changes are.

## Out of scope

- Merging two Wares when the name is taken (the rest of the `ROADMAP.md` idea): the Error Line stands in for it.
- Autocomplete over all Wares in the rename field.
- Renaming from Handle, Oda or Iverksett.
- Renaming Tasks from [Chores and Admin](46-chores-and-admin.md). If that plan lands first, the Name of a Task Row is not a rename button yet, and a Ware rename isn't checked against Task names.
- Keeping the old name as an alias (Aliases in `ROADMAP.md`).

## Steps

- [x] **Rules.** In `firestore.rules`: a Ware update that changes only `name`, to a name with the same id; an Entry update that changes only `text` to its Ware's name after the batch (`getAfter`, as `isNewEntry` does); an Entry update that changes `ware` and `text` together, to a Ware that exists after the batch with that name. A moved Ware: rules can't learn the other id on their own, so a move writes three documents in one transaction. The new Ware carries `renamedFrom: <old id>`; its create requires that Ware to exist before the batch and not after it, with every other field the same (`get` and `existsAfter`). A `renames/<old id>` document `{ to: <new id> }` says where the Ware went; its create or update requires the Ware at `to` to exist after the batch with `renamedFrom` equal to its own id. The old Ware's delete requires `getAfter` of its `renames` document to point to such a Ware, one that didn't exist before the batch, so a leftover `renames` document doesn't allow a lone delete later. So neither half passes alone. The `renames` documents stay, as a trace for Aliases later. Plan 46 adds a Ware delete too; whichever lands second keeps both cases narrow. `matches` already allows repointing. Rules tests in `tests/rules/firestore.test.ts`: spelling change, move, a move onto a taken id, a create that doesn't copy, a lone delete, an Entry pointed at a Ware that doesn't exist.
- [x] **Commit: rules for renaming Wares.** *(manual)* — security rules, and a new delete on Wares.
- [x] **Renaming.** `renameWare(ware, newName, entries)` in `src/entries.ts`: the spelling batch, or the move transaction reading the new id, the old Ware, and the `matches` pointing to it, and writing the new Ware, its `renames` document and the delete, throwing a collision error with the existing name. `matches` and Entries are found with a query on `ware` just before the transaction, as the web SDK can't query inside one, and each is read again in it.
- [x] **Home.** The Name in an opened Row as the "Endre navn" Text Button, the field in its place, saving, Esc, the Error Lines, focus going back to the Row after saving. `DESIGN.md`: the opened Row's Name renames, and a tap on it no longer closes the Row.
- [ ] **Try it on the dev server**, iterating on feedback: how the Name shows it can be tapped, where the field sits next to Fjern and the Note, and the Error Line's wording. Skipped in AFK mode. *(user)* Left open when the plan moved to done: to try from the pull request, before merging.
- [x] **Tests.** Unit tests for when a rename is a spelling change and when it moves (`tests/unit/`). A new `tests/e2e/rename.spec.ts`: a change of case, a move that keeps the Note, Store Order and Oda Product, a move onto a taken name refused with the Error Line, Esc keeping the old name, and the Row closing on a tap outside. Update `hjem.spec.ts` and `note.spec.ts` where they tap the Name to close a Row. Then `npx tsc -b`, `npm run lint`, `npm run test:unit`, `npm run test:rules` and the full e2e run.
- [x] **Commit: renaming Wares on Home.** *(manual)* — user-visible behaviour, and moves of Firestore documents.
- [x] **Docs.** `CONTEXT.md`: a Ware can be renamed, and a taken name is refused. `ROADMAP.md`: this plan leaves Now.
- [x] **Commit: docs for renaming Wares.** *(auto)*
- [ ] **Move plan to `plans/done/`.** `git mv plans/active/47-rename-wares.md plans/done/47-rename-wares.md`.
- [ ] **Commit: complete rename-wares milestone.** *(auto)*
- [ ] **Number the plan** when it merges into `main`: `git mv` it to the next number across `plans/active/` and `plans/done/` there, and update links to it. Skip if already numbered.

## Done when

- "melk" renamed to "Melk" on Home shows as "Melk" on Home, Handle and in an Oda Order, and stays one Ware.
- "løk" renamed to "løk, gul" keeps its waiting Entry with its Note, its Store Order on Handle, its Oda Product and its add count, and Iverksett matches the old wordings to "løk, gul".
- Renaming to a name another Ware has, in any case or spacing, is refused with an Error Line naming that Ware, and both Wares are as they were.
- The rules refuse a Ware delete or create that isn't one half of a move, and an Entry pointed at a Ware that doesn't exist.
- `npm run test:unit`, `npm run test:rules` and the e2e suite pass.

## Notes

- 2026-12-21: Decided: a taken name is an error that blocks saving, not a merge, for now. Merging comes later with the rest of Duplicate Wares and replaces the Error Line.
- 2026-12-21: Decided: renaming starts from a tap on the Name of an opened Row, since renaming is rare and the opened Row's buttons are filling up (Fjern, and plan 46's Varer, Fiks and Admin). That tap closed the Row before; a tap outside and Esc still do.
- 2026-12-21: A Ware's id is its normalized name (`wareId` in `src/entries.ts`), so a change of case or spacing keeps the id, and any other rename moves the document.
- 2027-01-02: `lower()` in the rules only lowers A to Z, so Æ, Ø, Å, Ä, Ö, Ü, É and È are replaced by hand there. A name with another capital outside A to Z is refused.
