---
status: accepted
---

# The Oda Order ends at filling, and Oda Links are personal

An Oda Order used to last from filling the Basket until a Family Member said Ordered or Cancelled. While it lasted, Kraft kept `basket` lines on Entries (packs, `shared`, `uncounted`, `left`, `gone`), locked all of Groceries, offered Substitutes, and changed Pack Counts in the real Basket by differences it had to be able to undo. Most of the Oda code, and most of what could go wrong, was keeping Kraft's idea of the Basket in step with Oda's.

Now an Oda Order is three steps on one device: an Oda Product for each chosen Entry's Ware, the Pack Counts, then one call that fills the Basket and checks those Entries off. After that Kraft forgets the Basket, and a handover page sends the Family Member on to oda.com. Nothing about an Oda Order is stored except what it leaves behind: the Wares' Oda Products and Pack Sizes, and the Entries checked off. Picks are saved on their Wares as they are made; ticks and Pack Counts live in memory on the device.

Each Family Member links their own Oda account and fills their own Basket. The Family's single link went with the shared Basket: a Basket that Kraft no longer follows is just a Family Member's cart, and it should be their own.

- **Filling is all or nothing.** If Oda's answer shows a product is Off Sale, the same call takes out every product it just added, whole (a large negative quantity, which stops at zero), checks nothing off, and removes that product from its Ware. The Family Member chooses another in step 1 and fills again. So the Basket and Groceries never disagree about a half-done fill. A product that was already in the Basket before the fill comes out too; that's accepted as rare and visible on oda.com.
- **What's unavailable for now is left to Oda**, which flags it in the Basket before paying.
- **A Pack Count of 0** puts nothing in the Basket and still checks its Entries off, as when they're at home.
- **Two fills at once.** Filling skips Entries already checked off, and a Notice names them. Two fills landing in the same instant can both fill an Entry. For a Family that's accepted, as closing it would need a lock across the Oda call again.
- **No undo, no Ordered.** A change of mind is made in the Basket on oda.com, and Entries are unchecked by hand.

## Considered Options

- **Keeping the Oda Order alive after filling** (today's model). Rejected: it's the shared state this replaces, and it bought "Bestilt" and "Avbryt", which a Family Member can do in Oda and on Shop.
- **Leaving the Off Sale Entry out and filling the rest.** Rejected: some Entries checked off and some not, in one Oda Order, makes the handover unclear. All or nothing keeps it one batch.
- **Taking out exactly the packs added**, so a product already in the Basket keeps its packs. Rejected as not worth the bookkeeping for something rare.
- **Storing ticks and Pack Counts** per Family Member in Firestore. Rejected: a new document, rules for it, and counts that go stale as Entries change, for state nobody else needs.

## Consequences

- Tokens move from `config/odaLink` to one document per Family Member, still denied to every client. The registered Oda client stays shared. Everyone links again; nothing is moved over.
- The `basket` field on Entries goes, with its rules, and any left in production is removed.
- Unlinking ("Koble fra Oda" in the ⋮ menu) forgets the tokens in Kraft. The approval on oda.com stays, as the MCP server has no revoke.
