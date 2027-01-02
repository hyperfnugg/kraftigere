import { readFileSync } from 'node:fs'
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing'
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  increment,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
  type Firestore,
} from 'firebase/firestore'
import { afterAll, beforeAll, beforeEach, describe, test } from 'vitest'

const MEMBER = 'alice@example.com'
const OUTSIDER = 'eve@example.com'

let env: RulesTestEnvironment

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-kraftigere-rules',
    // On the emulator emulators:exec started, found by FIRESTORE_EMULATOR_HOST.
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  })
})

beforeEach(async () => {
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'config/family'), { members: [MEMBER] })
    await setDoc(doc(ctx.firestore(), 'wares/milk'), { name: 'milk', addCount: 1, lastAddedAt: Timestamp.now() })
    await setDoc(doc(ctx.firestore(), 'entries/e1'), { kind: 'groceries', text: 'milk', ware: 'milk', checked: false, createdAt: Timestamp.now() })
  })
})

afterAll(() => env.cleanup())

// A time chosen by the client. Fixed in the past: on the local emulator, Timestamp.now()
// can coincide with request.time and be accepted.
const clientTime = Timestamp.fromMillis(0)

const member = () => env.authenticatedContext('alice', { email: MEMBER }).firestore()
const outsider = () => env.authenticatedContext('eve', { email: OUTSIDER }).firestore()
const anon = () => env.unauthenticatedContext().firestore()

// What the app's addEntry writes: the Entry, and its Ware created or counted in the same batch.
const newEntry = (fields: object = {}) => ({
  kind: 'groceries',
  text: 'eggs',
  ware: 'eggs',
  checked: false,
  createdAt: serverTimestamp(),
  ...fields,
})
const countedWare = (name = 'eggs') => ({ name, addCount: increment(1), lastAddedAt: serverTimestamp() })

let n = 0
// A fresh Entry id each time, so every Entry write is a create rather than an update.
function add(db: Firestore, entry: object = newEntry(), ware: object | null = countedWare(), wareId = 'eggs') {
  const batch = writeBatch(db)
  batch.set(doc(db, `entries/new${n++}`), entry)
  if (ware) batch.set(doc(db, `wares/${wareId}`), ware, { merge: true })
  return batch.commit()
}

describe('Oda Links', () => {
  test("no client can read or write Kraft's Oda client or an Oda Link, not even the Family Member's own", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'config/odaClient'), { clientId: 'c' })
      await setDoc(doc(ctx.firestore(), `odaLinks/${MEMBER}`), { tokens: { accessToken: 'a', refreshToken: 'r', expiresAt: 0 } })
    })
    for (const db of [member(), outsider(), anon()]) {
      for (const path of ['config/odaClient', `odaLinks/${MEMBER}`]) {
        await assertFails(getDoc(doc(db, path)))
        await assertFails(setDoc(doc(db, path), { tokens: {} }))
        await assertFails(updateDoc(doc(db, path), { tokens: {} }))
        await assertFails(deleteDoc(doc(db, path)))
      }
    }
  })
})

describe('/entries', () => {
  test('a Family Member can read and write', async () => {
    const db = member()
    await assertSucceeds(getDocs(collection(db, 'entries')))
    await assertSucceeds(add(db))
    await assertSucceeds(deleteDoc(doc(db, 'entries/e1')))
  })

  test('a signed-in non-member cannot read or write', async () => {
    const db = outsider()
    await assertFails(getDocs(collection(db, 'entries')))
    await assertFails(add(db))
  })

  test('a signed-out user cannot read or write', async () => {
    const db = anon()
    await assertFails(getDocs(collection(db, 'entries')))
    await assertFails(add(db))
  })
})

describe('/entries shape', () => {
  const create = (entry: object, ware: object | null = countedWare()) => add(member(), entry, ware)

  test('a new Entry for a new Ware is accepted', async () => {
    await assertSucceeds(create(newEntry()))
  })

  test('a new Entry for an existing Ware is accepted', async () => {
    await assertSucceeds(add(member(), newEntry({ text: 'milk', ware: 'milk' }), countedWare('milk'), 'milk'))
  })

  test('a new Entry with an extra or missing field is refused', async () => {
    await assertFails(create(newEntry({ quantity: 2 })))
    await assertFails(create({ text: 'eggs', checked: false, createdAt: serverTimestamp() }))
    await assertFails(create({ ware: 'eggs', checked: false, createdAt: serverTimestamp() }))
    await assertFails(create(newEntry({ staple: 'eggs' })))
  })

  test('a new Entry without a kind, or with an unknown one, is refused', async () => {
    await assertFails(create({ text: 'eggs', ware: 'eggs', checked: false, createdAt: serverTimestamp() }))
    await assertFails(create(newEntry({ kind: 'reminder' })))
    await assertFails(create(newEntry({ kind: 1 })))
  })

  test('a new Entry without its Ware, or with other text than the Ware name, is refused', async () => {
    await assertFails(create(newEntry(), null))
    await assertFails(create(newEntry({ text: 'Eggs' })))
    await assertFails(create(newEntry({ ware: 'nope' })))
  })

  test('a new Entry that is already Checked or has a client-chosen time is refused', async () => {
    await assertFails(create(newEntry({ checked: true })))
    await assertFails(create(newEntry({ createdAt: clientTime })))
  })

  test('checking off records the server time, unchecking removes it', async () => {
    const e1 = doc(member(), 'entries/e1')
    await assertSucceeds(updateDoc(e1, { checked: true, checkedAt: serverTimestamp() }))
    await assertSucceeds(updateDoc(e1, { checked: false, checkedAt: deleteField() }))
  })

  test('checking off without the server time, or unchecking without removing it, is refused', async () => {
    const e1 = doc(member(), 'entries/e1')
    await assertFails(updateDoc(e1, { checked: true }))
    await assertFails(updateDoc(e1, { checked: true, checkedAt: clientTime }))
    await assertSucceeds(updateDoc(e1, { checked: true, checkedAt: serverTimestamp() }))
    await assertFails(updateDoc(e1, { checked: false }))
    await assertFails(updateDoc(e1, { checked: 'yes', checkedAt: serverTimestamp() }))
  })

  test('an update may not change anything else', async () => {
    const e1 = doc(member(), 'entries/e1')
    await assertFails(updateDoc(e1, { text: 'oat milk' }))
    await assertFails(updateDoc(e1, { quantity: 2 }))
    await assertFails(updateDoc(e1, { ware: 'eggs' }))
  })
})

// A Task: a Chore or Admin Entry, with text and maybe a Note, but no Ware or dishes.
const newTask = (fields: object = {}) => ({
  kind: 'chore',
  text: 'rense sluk',
  checked: false,
  createdAt: serverTimestamp(),
  ...fields,
})

describe('/entries that are Tasks', () => {
  const create = (entry: object) => setDoc(doc(member(), `entries/task${n++}`), entry)

  test('a Chore or Admin Entry has text, and may have a Note', async () => {
    await assertSucceeds(create(newTask()))
    await assertSucceeds(create(newTask({ kind: 'admin', text: 'betale faktura', note: 'innen fredag' })))
    await assertSucceeds(create(newTask({ text: 'x'.repeat(100) })))
  })

  test('a Task with a Ware, dishes, bad text or an extra field is refused', async () => {
    await assertFails(create(newTask({ ware: 'rense sluk' })))
    await assertFails(create(newTask({ dishes: [{ course: 'Taco' }] })))
    await assertFails(create(newTask({ text: '' })))
    await assertFails(create(newTask({ text: 'x'.repeat(101) })))
    await assertFails(create(newTask({ due: 'fredag' })))
    await assertFails(create(newTask({ checked: true })))
    await assertFails(create(newTask({ createdAt: clientTime })))
    await assertFails(create({ kind: 'chore', checked: false, createdAt: serverTimestamp() }))
  })

  test('a Task is checked off, gets a Note and is removed like any Entry', async () => {
    const t = doc(member(), 'entries/task-x')
    await assertSucceeds(setDoc(t, newTask()))
    await assertSucceeds(updateDoc(t, { checked: true, checkedAt: serverTimestamp() }))
    await assertSucceeds(updateDoc(t, { note: 'med eddik' }))
    await assertFails(updateDoc(t, { dishes: [{ course: 'Taco' }] }))
    await assertFails(updateDoc(t, { text: 'vaske sluk' }))
    await assertSucceeds(deleteDoc(t))
  })

  test('a Task may be added with an order, but not prioritized', async () => {
    await assertSucceeds(create(newTask({ order: -1.5 })))
    await assertFails(create(newTask({ order: 'top' })))
    await assertFails(create(newTask({ prioritized: true })))
  })

  test('a Task is given an order and marked prioritized, for good', async () => {
    const t = doc(member(), 'entries/task-y')
    await assertSucceeds(setDoc(t, newTask()))
    await assertSucceeds(updateDoc(t, { order: 5 }))
    await assertSucceeds(updateDoc(t, { prioritized: true }))
    await assertSucceeds(updateDoc(t, { order: 6, prioritized: true }))
    await assertFails(updateDoc(t, { order: 'top' }))
    await assertFails(updateDoc(t, { order: deleteField() }))
    await assertFails(updateDoc(t, { prioritized: false }))
    await assertFails(updateDoc(t, { prioritized: deleteField() }))
    await assertFails(updateDoc(t, { order: 7, text: 'vaske sluk' }))
    await assertFails(updateDoc(doc(outsider(), 'entries/task-y'), { order: 7 }))
  })

  test('Groceries have no order of their own and are never prioritized', async () => {
    await assertFails(updateDoc(doc(member(), 'entries/e1'), { order: 5 }))
    await assertFails(updateDoc(doc(member(), 'entries/e1'), { prioritized: true }))
  })
})

// A move changes an Entry's kind in one update, so it keeps its id. The Ware goes when it
// leaves Groceries and comes back, created or counted in the same batch, when it returns.
describe('/entries moved between kinds', () => {
  const e1 = () => doc(member(), 'entries/e1')
  const toTask = (kind = 'chore') => ({ kind, ware: deleteField(), dishes: deleteField() })
  // Back to Groceries, with its Ware counted as a hand add.
  function toGroceries(db: Firestore, ware: object | null = countedWare('rense sluk'), wareId = 'rense sluk') {
    const batch = writeBatch(db)
    batch.update(doc(db, 'entries/t1'), { kind: 'groceries', ware: wareId })
    if (ware) batch.set(doc(db, `wares/${wareId}`), ware, { merge: true })
    return batch.commit()
  }

  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'entries/t1'), { kind: 'chore', text: 'rense sluk', checked: false, createdAt: Timestamp.now() })
    })
  })

  test('Groceries become a Chore or Admin, losing the Ware and dishes', async () => {
    await assertSucceeds(updateDoc(e1(), { dishes: [{ course: 'Taco' }] }))
    await assertSucceeds(updateDoc(e1(), toTask()))
    await assertSucceeds(updateDoc(e1(), { kind: 'admin' }))
  })

  test('a moved Entry gets an order in its new category, and is not prioritized there', async () => {
    await assertSucceeds(updateDoc(e1(), { ...toTask(), order: -1 }))
    await assertSucceeds(updateDoc(e1(), { prioritized: true }))
    await assertFails(updateDoc(e1(), { kind: 'admin', order: -2 }))
    await assertFails(updateDoc(e1(), { kind: 'admin', order: 'top', prioritized: deleteField() }))
    await assertSucceeds(updateDoc(e1(), { kind: 'admin', order: -2, prioritized: deleteField() }))
  })

  test('a Task back in Groceries leaves its order behind', async () => {
    const t1 = doc(member(), 'entries/t1')
    await assertSucceeds(updateDoc(t1, { order: 5, prioritized: true }))
    await assertFails(toGroceries(member()))
    const batch = writeBatch(t1.firestore)
    batch.update(t1, { kind: 'groceries', ware: 'rense sluk', order: deleteField(), prioritized: deleteField() })
    batch.set(doc(t1.firestore, 'wares/rense sluk'), countedWare('rense sluk'), { merge: true })
    await assertSucceeds(batch.commit())
  })

  test('a Task back in Groceries gets its Ware in the same batch', async () => {
    await assertSucceeds(toGroceries(member()))
    await assertSucceeds(updateDoc(doc(member(), 'entries/t1'), { note: 'med eddik' }))
  })

  test('a Task back in Groceries without its Ware counted, or with another, is refused', async () => {
    await assertFails(toGroceries(member(), null))
    await assertFails(toGroceries(member(), countedWare('milk'), 'milk'))
    // Its Ware exists, but the move doesn't count an add.
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'wares/rense sluk'), { name: 'rense sluk', addCount: 1, lastAddedAt: Timestamp.now() })
    })
    await assertFails(toGroceries(member(), null))
  })

  // What moving new text does: the Entry becomes a Task, the Ware its add created goes, and the
  // Task name remembers where it went.
  function moveNew(db: Firestore, wareId = 'milk', taskName: object | null = { text: 'milk', kind: 'chore', at: serverTimestamp() }) {
    const batch = writeBatch(db)
    batch.update(doc(db, 'entries/e1'), toTask())
    batch.delete(doc(db, `wares/${wareId}`))
    if (taskName) batch.set(doc(db, `taskNames/${wareId}`), taskName)
    return batch.commit()
  }

  test('moving new text deletes the Ware its add created', async () => {
    await assertSucceeds(moveNew(member()))
  })

  test('a move deletes no Ware added more than once, with an Oda Product, or without setting the Task name', async () => {
    await assertFails(moveNew(member(), 'milk', null))
    await assertFails(moveNew(member(), 'milk', { text: 'milk', kind: 'chore', at: clientTime }))
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'wares/bread'), { name: 'bread', addCount: 2, lastAddedAt: Timestamp.now() })
      await setDoc(doc(ctx.firestore(), 'wares/oat'), {
        name: 'oat',
        addCount: 1,
        lastAddedAt: Timestamp.now(),
        oda: { id: 1, name: 'Havre', packText: '' },
      })
    })
    await assertFails(moveNew(member(), 'bread', { text: 'bread', kind: 'chore', at: serverTimestamp() }))
    await assertFails(moveNew(member(), 'oat', { text: 'oat', kind: 'chore', at: serverTimestamp() }))
  })

  test('a Task keeping a Ware, an unknown kind, or a move that changes anything else is refused', async () => {
    await assertFails(updateDoc(e1(), { kind: 'chore' }))
    await assertFails(updateDoc(e1(), { kind: 'chore', dishes: [{ course: 'Taco' }], ware: deleteField() }))
    await assertFails(updateDoc(e1(), { ...toTask('reminder') }))
    await assertFails(updateDoc(e1(), { ...toTask(), text: 'rense sluk' }))
    await assertFails(updateDoc(e1(), { ...toTask(), checked: true, checkedAt: serverTimestamp() }))
    await assertFails(updateDoc(doc(member(), 'entries/t1'), { kind: 'admin', ware: 'rense sluk' }))
  })
})

describe('/taskNames', () => {
  const name = (id = 'rense sluk') => doc(member(), `taskNames/${id}`)
  const taskName = (fields: object = {}) => ({ text: 'rense sluk', kind: 'chore', at: serverTimestamp(), ...fields })

  test('a Family Member can read and write a Task name, a non-member cannot', async () => {
    await assertSucceeds(setDoc(name(), taskName()))
    await assertSucceeds(setDoc(name(), taskName({ text: 'Rense sluk', kind: 'admin' })))
    await assertSucceeds(getDocs(collection(member(), 'taskNames')))
    await assertFails(getDocs(collection(outsider(), 'taskNames')))
    await assertFails(setDoc(doc(outsider(), 'taskNames/x'), taskName()))
  })

  test('a Task name in the wrong shape, or with a client time, is refused', async () => {
    await assertFails(setDoc(name(), taskName({ kind: 'groceries' })))
    await assertFails(setDoc(name(), taskName({ text: '' })))
    await assertFails(setDoc(name(), taskName({ text: 'x'.repeat(101) })))
    await assertFails(setDoc(name(), taskName({ at: clientTime })))
    await assertFails(setDoc(name(), taskName({ count: 1 })))
    await assertFails(setDoc(name(), { text: 'rense sluk', kind: 'chore' }))
  })

  test('a Task name cannot be deleted', async () => {
    await assertSucceeds(setDoc(name(), taskName()))
    await assertFails(deleteDoc(name()))
  })
})

// Before ADR 0008 an Oda Order put a basket on its Entries and locked them. The clean-up removes
// any left in production; until then they don't lock anything.
describe('/entries with a basket left from an earlier Oda Order', () => {
  const basket = { productId: 430, quantity: 1 }

  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'entries/e2'), { kind: 'groceries', text: 'milk', ware: 'milk', checked: false, createdAt: Timestamp.now(), basket })
    })
  })

  test('no client writes basket', async () => {
    await assertFails(add(member(), newEntry({ basket })))
    await assertFails(updateDoc(doc(member(), 'entries/e1'), { basket }))
    await assertFails(updateDoc(doc(member(), 'entries/e2'), { basket: deleteField() }))
  })

  test('the Entry can be checked off, changed and removed', async () => {
    const e2 = doc(member(), 'entries/e2')
    await assertSucceeds(updateDoc(e2, { checked: true, checkedAt: serverTimestamp() }))
    await assertSucceeds(updateDoc(e2, { note: 'lots' }))
    await assertSucceeds(deleteDoc(e2))
  })
})

describe('/entries note', () => {
  test('a new Entry may have a Note of 1 to 200 characters', async () => {
    await assertSucceeds(add(member(), newEntry({ note: 'lots' })))
    await assertSucceeds(add(member(), newEntry({ note: 'x'.repeat(200) })))
    await assertFails(add(member(), newEntry({ note: '' })))
    await assertFails(add(member(), newEntry({ note: 'x'.repeat(201) })))
    await assertFails(add(member(), newEntry({ note: 12 })))
    await assertFails(add(member(), newEntry({ amount: 'lots' })))
  })

  test('an update may set, change or remove the Note', async () => {
    const e1 = doc(member(), 'entries/e1')
    await assertSucceeds(updateDoc(e1, { note: '12' }))
    await assertSucceeds(updateDoc(e1, { note: 'the lactose-free one' }))
    await assertSucceeds(updateDoc(e1, { note: deleteField() }))
    await assertFails(updateDoc(e1, { note: '' }))
    await assertFails(updateDoc(e1, { note: 'x'.repeat(201) }))
    await assertFails(updateDoc(e1, { amount: 'lots' }))
  })

  test('the Note of a Checked Entry can change without touching its check-off', async () => {
    const e1 = doc(member(), 'entries/e1')
    await assertSucceeds(updateDoc(e1, { checked: true, checkedAt: serverTimestamp() }))
    await assertSucceeds(updateDoc(e1, { note: '2' }))
    await assertFails(updateDoc(e1, { note: '3', checkedAt: clientTime }))
    await assertFails(updateDoc(e1, { checkedAt: clientTime }))
  })
})

describe('/wares', () => {
  const ware = (id = 'eggs') => doc(member(), `wares/${id}`)

  test('a Family Member can read, a non-member cannot', async () => {
    await assertSucceeds(getDocs(collection(member(), 'wares')))
    await assertFails(getDocs(collection(outsider(), 'wares')))
    await assertFails(getDocs(collection(anon(), 'wares')))
  })

  test('a hand-added Ware has a name, an add count of 1 and server time', async () => {
    await assertSucceeds(setDoc(ware(), countedWare()))
    await assertSucceeds(setDoc(ware('long'), countedWare('x'.repeat(100))))
  })

  test('a new Ware with a bad name, count, time or extra field is refused', async () => {
    await assertFails(setDoc(ware(), countedWare('')))
    await assertFails(setDoc(ware(), countedWare('x'.repeat(101))))
    await assertFails(setDoc(ware(), { name: 'eggs', addCount: 2, lastAddedAt: serverTimestamp() }))
    await assertFails(setDoc(ware(), { name: 'eggs', addCount: 1, lastAddedAt: clientTime }))
    await assertFails(setDoc(ware(), { ...countedWare(), price: 10 }))
    await assertFails(setDoc(ware(), { name: 'eggs', addCount: 1 }))
    await assertFails(setDoc(ware(), { name: 'eggs' }))
  })

  test('an add counts once and may respell the name', async () => {
    await assertSucceeds(setDoc(ware('milk'), countedWare('milk'), { merge: true }))
    await assertSucceeds(setDoc(ware('milk'), countedWare('Milk'), { merge: true }))
  })

  test('an update that counts more than once, sets the time or adds a field is refused', async () => {
    const milk = ware('milk')
    await assertFails(updateDoc(milk, { addCount: increment(2), lastAddedAt: serverTimestamp() }))
    await assertFails(updateDoc(milk, { addCount: 5, lastAddedAt: serverTimestamp() }))
    await assertFails(updateDoc(milk, { addCount: increment(1), lastAddedAt: clientTime }))
    await assertFails(updateDoc(milk, { name: 'oat milk' }))
    await assertFails(updateDoc(milk, { addCount: increment(1), lastAddedAt: serverTimestamp(), price: 10 }))
  })

  test('a Ware cannot be deleted on its own', async () => {
    await assertFails(deleteDoc(ware('milk')))
  })

  test('Iverksett can create a Ware without counting an add, and remember it as usually at home', async () => {
    await assertSucceeds(setDoc(ware('salt'), { name: 'salt', addCount: 0 }))
    await assertSucceeds(setDoc(ware('oil'), { name: 'oil', addCount: 0, usuallyAtHome: true }))
    await assertFails(setDoc(ware('pepper'), { name: 'pepper', addCount: 0, lastAddedAt: serverTimestamp() }))
    await assertFails(setDoc(ware('pepper'), { name: 'pepper', addCount: 0, usuallyAtHome: 'yes' }))
    // A Ware made by Iverksett counts its first hand add like any other.
    await assertSucceeds(setDoc(ware('salt'), countedWare('salt'), { merge: true }))
  })

  test('usuallyAtHome can change on its own, but not with anything else', async () => {
    await assertSucceeds(updateDoc(ware('milk'), { usuallyAtHome: true }))
    await assertSucceeds(updateDoc(ware('milk'), { usuallyAtHome: false }))
    await assertFails(updateDoc(ware('milk'), { usuallyAtHome: 'no' }))
    await assertFails(updateDoc(ware('milk'), { usuallyAtHome: true, name: 'Milk' }))
  })

  test('its Oda Product can be set, replaced and removed on its own', async () => {
    const oda = { id: 430, name: 'Tine Lettmelk 1% fett', packText: '1% fett, 1 l' }
    await assertSucceeds(updateDoc(ware('milk'), { oda }))
    await assertSucceeds(updateDoc(ware('milk'), { oda: { id: 7, name: 'Q Lettmelk', packText: '' } }))
    await assertSucceeds(updateDoc(ware('milk'), { oda: deleteField() }))
    await assertFails(updateDoc(ware('milk'), { oda, usuallyAtHome: true }))
    await assertFails(updateDoc(ware('milk'), { oda: { ...oda, id: '430' } }))
    await assertFails(updateDoc(ware('milk'), { oda: { ...oda, price: 21.9 } }))
    await assertFails(updateDoc(ware('milk'), { oda: { id: 430, name: 'Tine Lettmelk 1% fett' } }))
    await assertFails(updateDoc(ware('milk'), { oda: { ...oda, name: '' } }))
    await assertFails(updateDoc(ware('milk'), { oda: null }))
  })

  test('its Oda Product can hold a Pack Size, with positive grams and whole pieces', async () => {
    const oda = { id: 430, name: 'Tine Lettmelk 1% fett', packText: '1% fett, 1 l' }
    await assertSucceeds(updateDoc(ware('milk'), { oda: { ...oda, packGrams: 1030 } }))
    await assertSucceeds(updateDoc(ware('milk'), { oda: { ...oda, packGrams: 717.5, packPieces: 12 } }))
    await assertFails(updateDoc(ware('milk'), { oda: { ...oda, packGrams: 0 } }))
    await assertFails(updateDoc(ware('milk'), { oda: { ...oda, packGrams: -1 } }))
    await assertFails(updateDoc(ware('milk'), { oda: { ...oda, packGrams: '1030' } }))
    await assertFails(updateDoc(ware('milk'), { oda: { ...oda, packPieces: 0 } }))
    await assertFails(updateDoc(ware('milk'), { oda: { ...oda, packPieces: 0.5 } }))
    await assertFails(updateDoc(ware('milk'), { oda: { ...oda, packPieces: '12' } }))
  })

  test('never from Oda can be set and cleared on its own', async () => {
    await assertSucceeds(updateDoc(ware('milk'), { neverOda: true }))
    await assertSucceeds(updateDoc(ware('milk'), { neverOda: deleteField() }))
    await assertFails(updateDoc(ware('milk'), { neverOda: false }))
    await assertFails(updateDoc(ware('milk'), { neverOda: 'yes' }))
    await assertFails(updateDoc(ware('milk'), { neverOda: true, usuallyAtHome: true }))
    await assertFails(updateDoc(ware('milk'), { neverOda: true, oda: { id: 430, name: 'Tine Lettmelk 1% fett', packText: '' } }))
    await assertFails(setDoc(ware(), { ...countedWare(), neverOda: true }))
  })

  test('a new Ware may have a numeric Store Order', async () => {
    await assertSucceeds(setDoc(ware(), { ...countedWare(), order: 1794259068480 }))
    await assertSucceeds(setDoc(ware('salt'), { name: 'salt', addCount: 0, order: 1794259068481 }))
    await assertFails(setDoc(ware('pepper'), { name: 'pepper', addCount: 0, order: 'first' }))
  })

  test('a hand add gives a Ware without a Store Order one, but never changes it', async () => {
    await assertSucceeds(setDoc(ware('milk'), { ...countedWare('milk'), order: 1000 }, { merge: true }))
    await assertFails(setDoc(ware('milk'), { ...countedWare('milk'), order: 2000 }, { merge: true }))
    await assertFails(setDoc(ware('bread'), { ...countedWare('bread'), order: 'first' }, { merge: true }))
  })

  test('the Store Order can change on its own, as a number', async () => {
    await assertSucceeds(updateDoc(ware('milk'), { order: 1500 }))
    await assertSucceeds(updateDoc(ware('milk'), { order: 1500.25 }))
    await assertFails(updateDoc(ware('milk'), { order: '1500' }))
    await assertFails(updateDoc(ware('milk'), { order: 1500, usuallyAtHome: true }))
    await assertFails(updateDoc(ware('milk'), { order: deleteField() }))
  })

  test('Staples are gone', async () => {
    await assertFails(getDocs(collection(member(), 'staples')))
    await assertFails(setDoc(doc(member(), 'staples/eggs'), countedWare()))
  })
})

describe('renaming a Ware', () => {
  const old = { name: 'løk', addCount: 3, lastAddedAt: Timestamp.fromMillis(1000), order: 1500, usuallyAtHome: true, neverOda: true, oda: { id: 1, name: 'Gul løk', packText: '' } }

  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'wares/løk'), old)
      await setDoc(doc(ctx.firestore(), 'entries/l1'), { kind: 'groceries', text: 'løk', ware: 'løk', checked: false, createdAt: Timestamp.now(), note: 'to' })
      await setDoc(doc(ctx.firestore(), 'matches/kepaløk'), { wording: 'kepaløk', ware: 'løk' })
    })
  })

  // What renameWare writes when the id changes. Each part can be changed, or left out with null.
  function move({
    from = 'løk',
    to = 'løk, gul',
    ware = { ...old, name: to, renamedFrom: from } as object | null,
    trace = { to } as object | null,
    remove = true,
    entry = { ware: to, text: to } as object | null,
  } = {}) {
    const db = member()
    const batch = writeBatch(db)
    if (ware) batch.set(doc(db, `wares/${to}`), ware)
    if (trace) batch.set(doc(db, `renames/${from}`), trace)
    if (remove) batch.delete(doc(db, `wares/${from}`))
    if (entry) batch.update(doc(db, 'entries/l1'), entry)
    return batch.commit()
  }

  function respell(name: string, text = name) {
    const db = member()
    const batch = writeBatch(db)
    batch.update(doc(db, 'wares/løk'), { name })
    batch.update(doc(db, 'entries/l1'), { text })
    return batch.commit()
  }

  test('a new spelling changes the name and the text of its Entries', async () => {
    await assertSucceeds(respell('Løk'))
    await assertSucceeds(respell('LØK'))
  })

  test('a new spelling with another id, or an Entry with other text, is refused', async () => {
    await assertFails(respell('løk, gul'))
    await assertFails(respell(''))
    await assertFails(respell('Løk', 'LØK'))
    await assertFails(updateDoc(doc(member(), 'wares/løk'), { name: 'Løk', order: 1 }))
    await assertFails(updateDoc(doc(member(), 'entries/l1'), { text: 'Løk' }))
  })

  test('a move copies the Ware and repoints its Entries and matches', async () => {
    const db = member()
    const batch = writeBatch(db)
    batch.set(doc(db, 'wares/løk, gul'), { ...old, name: 'Løk, gul', renamedFrom: 'løk' })
    batch.set(doc(db, 'renames/løk'), { to: 'løk, gul' })
    batch.delete(doc(db, 'wares/løk'))
    batch.update(doc(db, 'entries/l1'), { ware: 'løk, gul', text: 'Løk, gul' })
    batch.update(doc(db, 'matches/kepaløk'), { ware: 'løk, gul' })
    await assertSucceeds(batch.commit())
  })

  test('a moved Ware can be used, and moved on and back', async () => {
    await assertSucceeds(move())
    await assertSucceeds(updateDoc(doc(member(), 'wares/løk, gul'), { order: 2000 }))
    await assertSucceeds(move({ from: 'løk, gul', to: 'løk', ware: { ...old, order: 2000, renamedFrom: 'løk, gul' } }))
    await assertSucceeds(move({ ware: { ...old, order: 2000, name: 'løk, gul', renamedFrom: 'løk' } }))
  })

  test('a name with a slash moves to its id', async () => {
    await assertSucceeds(move({ to: 'løk∕purre', ware: { ...old, name: 'Løk/purre', renamedFrom: 'løk' }, entry: { ware: 'løk∕purre', text: 'Løk/purre' } }))
  })

  test('a move onto a taken id is refused', async () => {
    await assertFails(move({ to: 'milk' }))
  })

  test("a create that doesn't copy the old Ware, or has another id than its name, is refused", async () => {
    await assertFails(move({ ware: { ...old, name: 'løk, gul', renamedFrom: 'løk', addCount: 4 } }))
    await assertFails(move({ ware: { name: 'løk, gul', renamedFrom: 'løk', addCount: 3 } }))
    await assertFails(move({ ware: { ...old, name: 'løk, gul', renamedFrom: 'løk', price: 10 } }))
    await assertFails(move({ ware: { ...old, name: 'purre', renamedFrom: 'løk' }, entry: { ware: 'løk, gul', text: 'purre' } }))
    await assertFails(move({ ware: { ...old, name: 'løk, gul', renamedFrom: 'nope' } }))
  })

  test('no part of a move passes without the others', async () => {
    await assertFails(move({ remove: false }))
    await assertFails(move({ trace: null }))
    await assertFails(move({ ware: null, entry: null }))
    await assertFails(move({ ware: null, trace: null, entry: null }))
    await assertFails(move({ ware: null, remove: false, entry: null }))
    await assertFails(move({ trace: { to: 'milk' } }))
  })

  test('a Ware added again with the old name cannot be deleted on its own', async () => {
    await assertSucceeds(move())
    await assertSucceeds(setDoc(doc(member(), 'wares/løk'), countedWare('løk')))
    await assertFails(deleteDoc(doc(member(), 'wares/løk')))
    await assertFails(move({ ware: null, entry: null }))
  })

  test("an Entry pointed at a Ware that doesn't exist, or with other text than its name, is refused", async () => {
    await assertFails(updateDoc(doc(member(), 'entries/l1'), { ware: 'nope', text: 'nope' }))
    await assertFails(move({ entry: { ware: 'løk, gul', text: 'løk' } }))
    await assertFails(move({ entry: { ware: 'løk, gul', text: 'løk, gul', note: 'tre' } }))
  })

  test('a non-member cannot rename or read renames, and a rename stays', async () => {
    await assertFails(updateDoc(doc(outsider(), 'wares/løk'), { name: 'Løk' }))
    await assertFails(getDocs(collection(outsider(), 'renames')))
    await assertSucceeds(move())
    await assertSucceeds(getDoc(doc(member(), 'renames/løk')))
    await assertFails(deleteDoc(doc(member(), 'renames/løk')))
  })
})

describe('/matches', () => {
  test('a Family Member can read and write a remembered match, a non-member cannot', async () => {
    await assertSucceeds(setDoc(doc(member(), 'matches/helmelk'), { wording: 'helmelk', ware: 'milk' }))
    await assertSucceeds(setDoc(doc(member(), 'matches/helmelk'), { wording: 'Helmelk', ware: 'helmelk' }))
    await assertSucceeds(getDocs(collection(member(), 'matches')))
    await assertFails(getDocs(collection(outsider(), 'matches')))
    await assertFails(setDoc(doc(outsider(), 'matches/helmelk'), { wording: 'helmelk', ware: 'milk' }))
  })

  test('a match in the wrong shape is refused', async () => {
    await assertFails(setDoc(doc(member(), 'matches/x'), { wording: 'x' }))
    await assertFails(setDoc(doc(member(), 'matches/x'), { wording: 'x', staple: 'x' }))
    await assertFails(setDoc(doc(member(), 'matches/x'), { wording: 'x', ware: 'x', staple: 'x' }))
    await assertFails(setDoc(doc(member(), 'matches/x'), { wording: '', ware: 'x' }))
    await assertFails(setDoc(doc(member(), 'matches/x'), { wording: 'x', ware: '' }))
  })

  test('a match cannot be deleted', async () => {
    await assertFails(deleteDoc(doc(member(), 'matches/helmelk')))
  })
})

describe('/entries made by Iverksett', () => {
  const dish = { week: '2026-W44', recipe: 'mon-0', course: 'Taco', grams: 200, pieces: 2 }
  const iverksatt = (fields: object = {}) => ({
    kind: 'groceries',
    text: 'løk',
    ware: 'løk',
    dishes: [dish],
    checked: false,
    createdAt: serverTimestamp(),
    ...fields,
  })
  const create = (entry: object) => setDoc(doc(member(), `entries/menu${n++}`), entry)

  test('an Entry with dishes is made without counting its Ware', async () => {
    await assertSucceeds(create(iverksatt()))
    await assertSucceeds(create(iverksatt({ dishes: Array(50).fill(dish) })))
  })

  test('an Entry with dishes in the wrong shape is refused', async () => {
    await assertFails(create(iverksatt({ ware: '' })))
    await assertFails(create(iverksatt({ dishes: [] })))
    await assertFails(create(iverksatt({ dishes: Array(51).fill(dish) })))
    await assertFails(create(iverksatt({ dishes: dish })))
    await assertFails(create(iverksatt({ days: ['mon'] })))
    await assertFails(create(iverksatt({ checked: true })))
    await assertFails(create(iverksatt({ createdAt: clientTime })))
  })

  test('dishes can be added to a waiting Entry, which can also get a Note', async () => {
    const e = doc(member(), 'entries/menu-x')
    await assertSucceeds(setDoc(e, iverksatt()))
    await assertSucceeds(updateDoc(e, { dishes: [dish, { ...dish, recipe: 'fri-0' }] }))
    await assertSucceeds(updateDoc(e, { note: 'de store' }))
    await assertSucceeds(updateDoc(doc(member(), 'entries/e1'), { dishes: [dish] }))
    await assertFails(updateDoc(e, { dishes: [] }))
    await assertFails(updateDoc(e, { dishes: 'Taco' }))
    await assertSucceeds(updateDoc(e, { checked: true, checkedAt: serverTimestamp() }))
    await assertSucceeds(deleteDoc(e))
  })
})

describe('/favourites', () => {
  const favourite = (db: Firestore, id = 'taco') => doc(db, `favourites/${id}`)
  const contents = (fields: object = {}) => ({
    name: 'Taco',
    servings: 4,
    steps: [{ ingredients: [{ text: 'kjøttdeig', grams: 400, measure: '' }], instructions: ['Stek kjøttet.'] }],
    ...fields,
  })
  const made = (fields: object = {}) => ({ ...contents(), uses: 0, ...fields })

  test('a Family Member can read, make and remove a Favourite, a non-member cannot', async () => {
    await assertSucceeds(setDoc(favourite(member()), made()))
    await assertSucceeds(getDocs(collection(member(), 'favourites')))
    await assertFails(getDocs(collection(outsider(), 'favourites')))
    await assertFails(setDoc(favourite(outsider(), 'suppe'), made({ name: 'Suppe' })))
    await assertFails(deleteDoc(favourite(outsider())))
    await assertSucceeds(deleteDoc(favourite(member())))
  })

  test('a Favourite in the wrong shape, or made with uses, is refused', async () => {
    await assertFails(setDoc(favourite(member()), made({ name: '' })))
    await assertFails(setDoc(favourite(member()), made({ servings: 0 })))
    await assertFails(setDoc(favourite(member()), made({ servings: 2.5 })))
    await assertFails(setDoc(favourite(member()), made({ steps: 'Stek kjøttet.' })))
    await assertFails(setDoc(favourite(member()), made({ steps: Array(31).fill({ ingredients: [], instructions: [] }) })))
    await assertFails(setDoc(favourite(member()), made({ uses: 3 })))
    await assertFails(setDoc(favourite(member()), made({ rating: 5 })))
    await assertFails(setDoc(favourite(member()), contents()))
  })

  test('its contents can be replaced, keeping its uses', async () => {
    await assertSucceeds(setDoc(favourite(member()), made()))
    await assertSucceeds(updateDoc(favourite(member()), contents({ name: 'taco', servings: 6 })))
    await assertSucceeds(updateDoc(favourite(member()), { servings: 2, steps: [] }))
    await assertFails(updateDoc(favourite(member()), { servings: 0 }))
    await assertFails(updateDoc(favourite(member()), { ...contents(), rating: 5 }))
    // Made again, its uses would start over.
    await assertSucceeds(updateDoc(favourite(member()), { uses: increment(1) }))
    await assertFails(setDoc(favourite(member()), made()))
  })

  test('uses only go up, by at most a week of days, and on their own', async () => {
    await assertSucceeds(setDoc(favourite(member()), made()))
    await assertSucceeds(updateDoc(favourite(member()), { uses: increment(1) }))
    await assertSucceeds(updateDoc(favourite(member()), { uses: increment(7) }))
    await assertFails(updateDoc(favourite(member()), { uses: increment(8) }))
    await assertFails(updateDoc(favourite(member()), { uses: increment(-1) }))
    await assertFails(updateDoc(favourite(member()), { uses: increment(1), servings: 2 }))
  })
})

describe('config/family', () => {
  test('a Family Member can read but not write', async () => {
    const db = member()
    await assertSucceeds(getDoc(doc(db, 'config/family')))
    await assertFails(setDoc(doc(db, 'config/family'), { members: [MEMBER, OUTSIDER] }))
  })

  test('a non-member cannot read', async () => {
    await assertFails(getDoc(doc(outsider(), 'config/family')))
  })
})

describe('config/guidelines', () => {
  const guidelines = (db: Firestore) => doc(db, 'config/guidelines')

  test('a Family Member can read and write the text, stamped now', async () => {
    await assertSucceeds(setDoc(guidelines(member()), { text: 'Fredag er taco.', updatedAt: serverTimestamp() }))
    await assertSucceeds(setDoc(guidelines(member()), { text: '', updatedAt: serverTimestamp() }))
    await assertSucceeds(getDoc(guidelines(member())))
  })

  test('a non-member cannot read or write', async () => {
    await assertFails(getDoc(guidelines(outsider())))
    await assertFails(setDoc(guidelines(outsider()), { text: 'x', updatedAt: serverTimestamp() }))
  })

  test('a long text, a client time or an extra field is refused', async () => {
    await assertFails(setDoc(guidelines(member()), { text: 'x'.repeat(5001), updatedAt: serverTimestamp() }))
    await assertFails(setDoc(guidelines(member()), { text: 'x', updatedAt: clientTime }))
    await assertFails(setDoc(guidelines(member()), { text: 'x' }))
    await assertFails(setDoc(guidelines(member()), { text: 'x', updatedAt: serverTimestamp(), by: 'alice' }))
  })
})

describe('/days', () => {
  const day = (db: Firestore, id = '2026-11-30') => doc(db, `days/${id}`)
  const recipe = (fields: object = {}) => ({
    course: 'Taco',
    servings: 4,
    steps: [{ ingredients: [{ text: 'kjøttdeig', grams: 400, measure: '' }], instructions: ['Stek kjøttet.'] }],
    ...fields,
  })
  // What the app writes: editDay and setMadeDishes, setMadeRecipe, resetDay and Confirm.
  const dish = (name: string, at: unknown = serverTimestamp()) => ({ dish: name, dishAt: at })
  const note = (text: string, at: unknown = serverTimestamp()) => ({ note: text, noteAt: at })
  const made = (fields: object = {}) => ({ recipe: recipe(fields), madeAt: serverTimestamp() })
  const reset = { recipe: deleteField(), madeAt: deleteField() }
  const confirm = { confirmedAt: serverTimestamp() }

  // A day with a dish and a Recipe: Locked.
  async function locked(db: Firestore) {
    await assertSucceeds(setDoc(day(db), { ...dish('Taco'), ...note('Gjester.') }))
    await assertSucceeds(setDoc(day(db), made(), { merge: true }))
  }

  test('a Family Member can write a dish and a Day Note, each stamped now, and read days', async () => {
    await assertSucceeds(setDoc(day(member()), dish('Taco'), { merge: true }))
    await assertSucceeds(setDoc(day(member()), note('Gjester.'), { merge: true }))
    await assertSucceeds(setDoc(day(member()), { ...dish(''), withoutRecipe: true }, { merge: true }))
    await assertSucceeds(getDoc(day(member())))
    await assertSucceeds(getDocs(collection(member(), 'days')))
  })

  test('a non-member cannot read or write', async () => {
    await assertFails(getDoc(day(outsider())))
    await assertFails(getDocs(collection(outsider(), 'days')))
    await assertFails(setDoc(day(outsider()), dish('Taco')))
  })

  test('a day id that is not a date is refused', async () => {
    await assertFails(setDoc(day(member(), '2026-W44'), dish('Taco')))
    await assertFails(setDoc(day(member(), 'tue'), dish('Taco')))
  })

  test('a dish or Day Note that is too long, unstamped, stamped by the client or with an extra field is refused', async () => {
    await assertFails(setDoc(day(member()), dish('x'.repeat(201))))
    await assertFails(setDoc(day(member()), note('x'.repeat(5001))))
    await assertFails(setDoc(day(member()), { dish: 'Taco' }))
    await assertFails(setDoc(day(member()), dish('Taco', clientTime)))
    await assertFails(setDoc(day(member()), note('x', clientTime)))
    await assertFails(setDoc(day(member()), { ...dish('Taco'), guests: 2 }))
    await assertFails(setDoc(day(member()), { ...dish('Taco'), withoutRecipe: 'ja' }))
    await assertSucceeds(setDoc(day(member()), dish('Taco')))
    await assertFails(updateDoc(day(member()), { dish: 'Suppe' }))
    await assertFails(updateDoc(day(member()), { dishAt: clientTime }))
  })

  test('a Recipe is made now and edited by hand without moving madeAt', async () => {
    await assertSucceeds(setDoc(day(member()), dish('Taco')))
    await assertSucceeds(setDoc(day(member()), made(), { merge: true }))
    await assertSucceeds(updateDoc(day(member()), { 'recipe.servings': 6 }))
    await assertSucceeds(updateDoc(day(member()), { 'recipe.steps': [] }))
    await assertFails(updateDoc(day(member()), { madeAt: clientTime }))
    await assertFails(setDoc(day(member(), '2026-12-01'), { recipe: recipe() }))
    await assertFails(setDoc(day(member(), '2026-12-01'), { recipe: recipe(), madeAt: clientTime }))
  })

  test('a Recipe in the wrong shape is refused', async () => {
    const bad = (fields: object) => setDoc(day(member()), made(fields))
    await assertFails(bad({ course: '' }))
    await assertFails(bad({ servings: 0 }))
    await assertFails(bad({ servings: 2.5 }))
    await assertFails(bad({ steps: 'Stek kjøttet.' }))
    await assertFails(bad({ steps: Array(31).fill({ ingredients: [], instructions: ['x'] }) }))
    await assertFails(bad({ rating: 5 }))
  })

  test('a Locked day keeps its dish and Day Note, but its Recipe can be remade, edited or reset', async () => {
    await locked(member())
    await assertFails(setDoc(day(member()), dish('Suppe'), { merge: true }))
    await assertFails(setDoc(day(member()), note('Ingen gjester.'), { merge: true }))
    await assertSucceeds(setDoc(day(member()), made({ servings: 2 }), { merge: true }))
    await assertSucceeds(updateDoc(day(member()), { 'recipe.servings': 6 }))
    await assertSucceeds(updateDoc(day(member()), reset))
    // Reset: unlocked again.
    await assertSucceeds(setDoc(day(member()), dish('Suppe'), { merge: true }))
  })

  test('Without Recipe hides the Recipe, so the dish can change, and unmarking Locks the day again', async () => {
    await locked(member())
    await assertFails(setDoc(day(member()), { withoutRecipe: true, ...dish('Rester') }, { merge: true }))
    await assertSucceeds(setDoc(day(member()), { withoutRecipe: true }, { merge: true }))
    await assertSucceeds(setDoc(day(member()), dish('Rester'), { merge: true }))
    await assertSucceeds(setDoc(day(member()), { withoutRecipe: false }, { merge: true }))
    await assertFails(setDoc(day(member()), dish('Taco'), { merge: true }))
  })

  test('Confirm stamps a Locked day once, and after that only its Recipe changes, by hand', async () => {
    await assertSucceeds(setDoc(day(member()), dish('Taco')))
    await assertFails(updateDoc(day(member()), confirm))
    await assertSucceeds(setDoc(day(member()), made(), { merge: true }))
    await assertFails(updateDoc(day(member()), { confirmedAt: clientTime }))
    await assertSucceeds(updateDoc(day(member()), confirm))
    await assertFails(updateDoc(day(member()), confirm))
    await assertFails(updateDoc(day(member()), { confirmedAt: deleteField() }))
    await assertSucceeds(updateDoc(day(member()), { 'recipe.servings': 6 }))
    await assertFails(updateDoc(day(member()), reset))
    await assertFails(setDoc(day(member()), made(), { merge: true }))
    await assertFails(setDoc(day(member()), { withoutRecipe: true }, { merge: true }))
  })

  test('a Locked or Confirmed day renames its Recipe and dish together, unstamped', async () => {
    await locked(member())
    const rename = (name: string, fields: object = {}) =>
      updateDoc(day(member()), { dish: name, 'recipe.course': name, ...fields })
    await assertSucceeds(rename('Tacos'))
    await assertFails(updateDoc(day(member()), { dish: 'Suppe' }))
    await assertFails(updateDoc(day(member()), { dish: 'Suppe', 'recipe.course': 'Grøt' }))
    await assertFails(rename('Suppe', { dishAt: serverTimestamp() }))
    await assertSucceeds(updateDoc(day(member()), confirm))
    await assertSucceeds(rename('Fredagstaco'))
    await assertFails(updateDoc(day(member()), { dish: 'Suppe' }))
  })

  test('a day Without Recipe cannot be Confirmed', async () => {
    await locked(member())
    await assertSucceeds(setDoc(day(member()), { withoutRecipe: true }, { merge: true }))
    await assertFails(updateDoc(day(member()), confirm))
  })

  test('a Recipe placed from a Favourite is stamped like a made one and names the Favourite', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'favourites/taco'), { name: 'Taco', servings: 4, steps: [], uses: 0 })
    })
    const place = (fields: object = {}) =>
      setDoc(day(member()), { ...dish('Taco'), ...made(), favourite: 'taco', ...fields }, { merge: true })
    await assertFails(place({ favourite: 'lasagne' }))
    await assertFails(place({ favourite: 7 }))
    await assertFails(setDoc(day(member()), { ...dish('Taco'), favourite: 'taco' }))
    await assertSucceeds(place())
    // ↻ unlinks it, and so does a reset.
    await assertSucceeds(setDoc(day(member()), { ...made(), favourite: deleteField() }, { merge: true }))
    await assertSucceeds(updateDoc(day(member()), { favourite: 'taco' }))
    await assertSucceeds(updateDoc(day(member()), { ...reset, favourite: deleteField() }))
    await assertFails(updateDoc(day(member()), { favourite: 'taco' }))
  })

  test('☆ makes a Favourite and links the day to it in one batch, also once Confirmed', async () => {
    await locked(member())
    await assertSucceeds(updateDoc(day(member()), confirm))
    const db = member()
    const batch = writeBatch(db)
    batch.set(doc(db, 'favourites/taco'), { name: 'Taco', servings: 4, steps: [], uses: 0 })
    batch.update(day(db), { favourite: 'taco' })
    await assertSucceeds(batch.commit())
    // A Favourite that's gone may still be named by a day, which keeps changing by hand.
    await assertSucceeds(deleteDoc(doc(member(), 'favourites/taco')))
    await assertSucceeds(updateDoc(day(member()), { 'recipe.servings': 6 }))
  })

  test('a planned day follows its Favourite, renamed with it unstamped, and can split off from it', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'favourites/f1'), { name: 'Taco', servings: 4, steps: [], uses: 0 })
    })
    await assertSucceeds(setDoc(day(member()), { ...dish('Taco'), ...made(), favourite: 'f1' }))
    await assertSucceeds(updateDoc(day(member()), { dish: 'Fredagstaco', recipe: recipe({ course: 'Fredagstaco', servings: 6 }) }))
    await assertFails(updateDoc(day(member()), { dish: 'Suppe', recipe: recipe({ course: 'Grøt' }) }))
    await assertSucceeds(updateDoc(day(member()), confirm))
    await assertSucceeds(updateDoc(day(member()), { favourite: deleteField() }))
  })

  test('a day cannot be deleted', async () => {
    await assertSucceeds(setDoc(day(member()), dish('Taco')))
    await assertFails(deleteDoc(day(member())))
  })

  test('weeks are gone', async () => {
    await assertFails(getDoc(doc(member(), 'weeks/2026-W44')))
    await assertFails(setDoc(doc(member(), 'weeks/2026-W44'), { menu: {} }))
  })
})
