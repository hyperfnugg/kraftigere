// Removes Middag's old week data (plan "Middag per day"): every week with its Recipes, and the
// dishes on Entries, which point to them. Days are stored by date now, and the rules no longer
// allow weeks. Entries, Wares and matches stay. Run it again and it finds nothing to do.
//
// Emulator:   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node scripts/wipe-weeks.mjs demo-kraftigere
// Production: gcloud auth application-default login
//             node scripts/wipe-weeks.mjs kraftigere
import { initializeApp } from 'firebase-admin/app'
import { FieldValue, getFirestore } from 'firebase-admin/firestore'

const projectId = process.argv[2]
if (!projectId) throw new Error('usage: node scripts/wipe-weeks.mjs <project-id>')

const db = getFirestore(initializeApp({ projectId }))

const weeks = await db.collection('weeks').listDocuments()
for (const week of weeks) {
  await db.recursiveDelete(week)
  console.log(`weeks/${week.id}: removed`)
}

const entries = await db.collection('entries').where('dishes', '!=', null).get()
const batch = db.batch()
for (const entry of entries.docs) batch.update(entry.ref, { dishes: FieldValue.delete() })
await batch.commit()
console.log(`Done: ${weeks.length} weeks removed, dishes taken off ${entries.size} Entries.`)
