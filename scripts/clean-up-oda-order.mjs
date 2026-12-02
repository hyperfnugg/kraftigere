// A one-off clean-up after ADR 0008, run once after deploying it: removes `basket`, left by an Oda
// Order from before, from every Entry, leaving it unchecked, and deletes the Family's old Oda Link
// (`config/odaLink`), as each Family Member now links their own. It doesn't touch the Basket on
// oda.com. Run it again and it finds nothing to do.
//
// Emulator:   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node scripts/clean-up-oda-order.mjs demo-kraftigere
// Production: gcloud auth application-default login
//             node scripts/clean-up-oda-order.mjs kraftigere
import { initializeApp } from 'firebase-admin/app'
import { FieldValue, getFirestore } from 'firebase-admin/firestore'

const projectId = process.argv[2]
if (!projectId) throw new Error('usage: node scripts/clean-up-oda-order.mjs <project-id>')

const db = getFirestore(initializeApp({ projectId }))

const entries = await db.collection('entries').where('basket', '!=', null).get()
const batch = db.batch()
for (const entry of entries.docs) {
  batch.update(entry.ref, { basket: FieldValue.delete() })
  console.log(`${entry.id}: ${entry.get('basket').name ?? entry.get('basket').productId}`)
}
const link = db.doc('config/odaLink')
const linked = (await link.get()).exists
if (linked) batch.delete(link)
await batch.commit()
console.log(`Done: ${entries.size} Entries freed, ${linked ? 'the old Oda Link deleted' : 'no old Oda Link'}.`)
