// One-off migration for the Chores and Admin plan: gives every Entry without a `kind` the kind
// `groceries`, which every Entry before Tasks was. Firestore can't query for a missing field, so
// it reads them all. Entries with a kind are skipped, so it can be run again. See
// docs/adr/0003-data-shape-changes.md.
//
// Emulator:   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node scripts/migrate-46-entry-kind.mjs demo-kraftigere
// Production: gcloud auth application-default login
//             node scripts/migrate-46-entry-kind.mjs kraftigere
import { initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'

const projectId = process.argv[2]
if (!projectId) throw new Error('usage: node scripts/migrate-46-entry-kind.mjs <project-id>')

const db = getFirestore(initializeApp({ projectId }))

const entries = (await db.collection('entries').get()).docs.filter((e) => e.get('kind') === undefined)
const writer = db.bulkWriter()
for (const entry of entries) {
  writer.update(entry.ref, { kind: 'groceries' })
  console.log(`${entry.id}: ${entry.get('text')}`)
}
await writer.close()
console.log(`Done: ${entries.length} Entries.`)
