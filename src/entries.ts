import { type User } from 'firebase/auth'
import {
  type FirestoreDataConverter,
  type QueryDocumentSnapshot,
  type SnapshotOptions,
  type Timestamp,
  type WriteBatch,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocFromCache,
  getDocFromServer,
  getDocsFromServer,
  increment,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  waitForPendingWrites,
  where,
  writeBatch,
} from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { db } from './firebase'

// One dish Iverksett added an Entry for: its day, by date, and what its Recipe needs.
export type Dish = { date: string; course: string; grams: number | null; pieces: number | null }

// What every kind of Entry has: checking off, a Note and removal are shared.
type EntryBase = {
  id: string
  text: string
  checked: boolean
  note?: string
  // Missing on Entries checked off before checkedAt existed.
  checkedAt?: Timestamp
  createdAt: Timestamp | null
}

// An Entry for a Ware: its text is the Ware's name, and ware its id.
export type Groceries = EntryBase & { kind: 'groceries'; ware: string; dishes?: Dish[] }

// A Chore (Fiks) or Admin: text, and no Ware.
export type TaskKind = 'chore' | 'admin'
export type Task = EntryBase & {
  kind: TaskKind
  // Its priority within its category, lowest on top. Missing on Tasks from before priority.
  order?: number
  // Missing until someone has dragged it or tapped its Row: until then it's "Ny".
  prioritized?: true
}

export type Entry = Groceries | Task

export type Kind = Entry['kind']

export const isGroceries = (e: Entry): e is Groceries => e.kind === 'groceries'

// A Task name: the text and kind of the Task last added or moved with this text, and when,
// keyed like Wares. `at` is null until the server has stamped it.
export type TaskName = { id: string; text: string; kind: TaskKind; at: Timestamp | null }

// Where added text goes: to the kind it went to last. Text that is both a Ware and a Task name
// goes by the later of the Ware's last hand add and the Task name's time.
export function kindOf(name: string, wares: Ware[], taskNames: TaskName[]): Kind {
  const id = wareId(name)
  const task = taskNames.find((t) => t.id === id)
  if (!task) return 'groceries'
  const added = wares.find((w) => w.id === id)?.lastAddedAt?.toMillis() ?? -Infinity
  return (task.at?.toMillis() ?? Infinity) >= added ? task.kind : 'groceries'
}

// Entries as read, with their id. The rules hold every Entry to one of the kinds' shapes.
// Writes name their fields themselves, without it.
export const entryConverter: FirestoreDataConverter<Entry> = {
  toFirestore: () => {
    throw new Error('Entries are written without the converter')
  },
  fromFirestore: (snap: QueryDocumentSnapshot, options?: SnapshotOptions) => ({ id: snap.id, ...snap.data(options) }) as Entry,
}

// How a Ware's name is written: trimmed, inner whitespace collapsed.
export function wareName(text: string) {
  return text.trim().replace(/\s+/g, ' ')
}

// What's typed, without stray punctuation and spaces at the ends ("melk.", " brød,"), which
// are typos rather than part of a name. Inside the name, and % or brackets at the ends, stay.
export function typedName(text: string) {
  return wareName(text).replace(/^[\s.,;:!?…\-–—_*'"`´]+|[\s.,;:!?…\-–—_*'"`´]+$/g, '')
}

// A Ware's id is its normalized name, so "Melk" and "melk " are the same Ware.
// Ids can't contain "/" or be "." or "..", or look like __reserved__.
export function wareId(name: string) {
  const id = wareName(name).toLowerCase().replaceAll('/', '∕')
  return /^\.\.?$|^__.*__$/.test(id) ? `~${id}` : id
}

// Anything the Family buys. One they've added by hand (addCount 1 or more) is a Staple.
export type Ware = {
  id: string
  name: string
  addCount: number
  // When it was last added by hand; missing on a Ware Iverksett made.
  lastAddedAt?: Timestamp
  usuallyAtHome?: boolean
  oda?: OdaProduct
  // Never from Oda: kept out of every Oda Order.
  neverOda?: boolean
  // Store Order: where it sits in the store, as a number on the scale of epoch millis. Set
  // when the Ware is created; Wares from before Store Order have none until dragged.
  order?: number
}

// The Oda Product a Ware points to, with its name and pack text as Oda gave them when chosen,
// and its Pack Size once the AI has read it.
export type OdaProduct = { id: number; name: string; packText: string; packGrams?: number; packPieces?: number }

export const isStaple = (w: Ware) => w.addCount > 0

// Sets, replaces or (with null) removes the Ware's Oda Product.
export function setOdaProduct(wareId: string, oda: OdaProduct | null) {
  return updateDoc(doc(db, 'wares', wareId), { oda: oda ?? deleteField() })
}

// Sets the Oda Products of several Wares at once, as [wareId, product] pairs.
export function setOdaProducts(links: [string, OdaProduct][]) {
  const batch = writeBatch(db)
  for (const [wareId, oda] of links) batch.update(doc(db, 'wares', wareId), { oda })
  return batch.commit()
}

// The Store Order of an Entry's Ware. A Ware from before Store Order goes by when its
// Entry was added, the same scale, and an Entry not yet timed goes last.
export function storeOrder(entry: Groceries, wares: Ware[]) {
  return wares.find((w) => w.id === entry.ware)?.order ?? entry.createdAt?.toMillis() ?? Infinity
}

// A Task's order. One from before priority goes by when it was added, newest on top.
export const taskOrder = (task: Task) => task.order ?? -(task.createdAt?.toMillis() ?? 0)

// The order that puts a Task on top of a category. By the time, so Tasks added offline on two
// phones also come newest first, and always above what's been dragged to the top.
export const topOrder = (entries: Entry[], kind: TaskKind, now = Date.now()) =>
  Math.min(-now, ...entries.flatMap((e) => (e.kind === kind ? [taskOrder(e) - 1] : [])))

// The orders a drop of a Task writes, as [Entry id, order] pairs. `others` is its category in
// order without it, which lands at `to`.
export function dropTask(others: Task[], moved: Task, to: number, order: (t: Task) => number) {
  const placed = others.toSpliced(to, 0, moved)
  return reorder(others.map(order), to).map(([i, o]): [string, number] => [placed[i].id, o])
}

// Saves a drop: the orders it wrote, and that the dropped Task is prioritized.
export function prioritizeAt(id: string, orders: [string, number][]) {
  const batch = writeBatch(db)
  for (const [entryId, order] of orders) {
    batch.update(doc(db, 'entries', entryId), entryId === id ? { order, prioritized: true } : { order })
  }
  return batch.commit()
}

// Clears a Task's "Ny", leaving it where it is.
export function prioritize(id: string) {
  return updateDoc(doc(db, 'entries', id), { prioritized: true })
}

// Entries in their order, ties (one Iverksett's Entries before Store Order) broken by id.
export function inOrder<E extends Entry>(entries: E[], order: (e: E) => number) {
  return entries.toSorted((a, b) => order(a) - order(b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}

// The orders a drop writes, as [index in the new list, order] pairs. `others` are the
// orders of the list without the moved item, which lands at `to`. It goes midway between its
// neighbours. When they're less than 2 apart, it goes 1 after the one before, and those
// after are pushed on just as far as needed to stay at least 1 apart.
export function reorder(others: number[], to: number): [number, number][] {
  const prev = others[to - 1]
  const next = others[to]
  if (prev === undefined) return [[to, next === undefined ? 0 : next - 1000]]
  if (next === undefined) return [[to, prev + 1000]]
  if (next - prev >= 2) return [[to, (prev + next) / 2]]
  const writes: [number, number][] = [[to, prev + 1]]
  for (let j = to; j < others.length && others[j] < prev + 1 + (j - to + 1); j++) writes.push([j + 1, prev + 1 + (j - to + 1)])
  return writes
}

// The Store Orders a drop on Handling writes, as [wareId, order] pairs. `list` is the List's
// Entries in Store Order without the moved one, which lands at `to`. It works over every
// Ware with a Store Order, not just those on the List, so that pushing on tied neighbours
// also pushes any Ware without an Entry in the way, and none of them changes place.
export function dropOrders(list: Groceries[], moved: Groceries, to: number, wares: Ware[], order: (e: Groceries) => number) {
  const listed = new Set([...list.map((e) => e.ware), moved.ware])
  const all = [
    ...list.map((e) => ({ ware: e.ware, order: order(e), tie: e.id })),
    ...wares.flatMap((w) => (w.order === undefined || listed.has(w.id) ? [] : [{ ware: w.id, order: w.order, tie: w.id }])),
  ].sort((a, b) => a.order - b.order || (a.tie < b.tie ? -1 : a.tie > b.tie ? 1 : 0))
  // Right after its new neighbour above, or right before the top one.
  const at = (ware: string) => all.findIndex((x) => x.ware === ware)
  const i = to > 0 ? at(list[to - 1].ware) + 1 : list.length > 0 ? at(list[0].ware) : 0
  const placed = all.toSpliced(i, 0, { ware: moved.ware, order: 0, tie: moved.id })
  return reorder(
    all.map((x) => x.order),
    i,
  ).map(([j, o]): [string, number] => [placed[j].ware, o])
}

// Sets the Store Order of several Wares at once, as [wareId, order] pairs.
export function setOrders(orders: [string, number][]) {
  const batch = writeBatch(db)
  for (const [wareId, order] of orders) batch.update(doc(db, 'wares', wareId), { order })
  return batch.commit()
}

// Marks the Ware never from Oda, or (with false) clears it.
export function setNeverOda(wareId: string, never: boolean) {
  return updateDoc(doc(db, 'wares', wareId), { neverOda: never || deleteField() })
}

// All the Family's Wares. The persistent cache makes them available at once and keeps
// them fresh, so autocomplete needs no lookups.
export function useWares() {
  const [wares, setWares] = useState<Ware[]>([])

  useEffect(
    () =>
      onSnapshot(collection(db, 'wares'), (snap) => {
        setWares(
          snap.docs.map((d) => ({
            id: d.id,
            name: d.get('name'),
            addCount: d.get('addCount'),
            // Estimated while pending, so a move back to Groceries wins over the Task name at once.
            lastAddedAt: d.get('lastAddedAt', { serverTimestamps: 'estimate' }),
            usuallyAtHome: d.get('usuallyAtHome'),
            oda: d.get('oda'),
            neverOda: d.get('neverOda'),
            order: d.get('order'),
          })),
        )
      }),
    [],
  )

  return wares
}

// A Staple or Task name offered for what's typed, with the kind it would be added as.
export type Suggestion = { id: string; name: string; kind: Kind }

// Up to 5 Staples and Task names for what's typed, waiting or not: names starting with it
// first, then names containing it. In each, Staples by how often they're added, then Task names
// by how recently. Text that is both is offered once, as the kind it would be added as. With
// nothing typed, the most added Staples.
export function suggest(wares: Ware[], taskNames: TaskName[], text: string): Suggestion[] {
  const staples = wares.filter(isStaple).sort((a, b) => b.addCount - a.addCount)
  const recent = taskNames.toSorted((a, b) => (b.at?.toMillis() ?? Infinity) - (a.at?.toMillis() ?? Infinity))
  const all = [
    ...staples.map((w) => ({ id: w.id, name: w.name })),
    ...recent.filter((t) => !staples.some((w) => w.id === t.id)).map((t) => ({ id: t.id, name: t.text })),
  ].map((x) => ({ ...x, kind: kindOf(x.name, wares, taskNames) }))
  const t = wareId(text)
  if (!t) return all.filter((x) => staples.some((w) => w.id === x.id)).slice(0, 5)
  const starting = all.filter((x) => x.id.startsWith(t))
  const containing = all.filter((x) => !x.id.startsWith(t) && x.id.includes(t))
  return [...starting, ...containing].slice(0, 5)
}

// The Task names, kept fresh by the persistent cache like Wares.
export function useTaskNames() {
  const [names, setNames] = useState<TaskName[]>([])
  useEffect(
    () =>
      onSnapshot(collection(db, 'taskNames'), (snap) =>
        setNames(snap.docs.map((d) => ({ id: d.id, ...(d.data({ serverTimestamps: 'estimate' }) as Omit<TaskName, 'id'>) }))),
      ),
    [],
  )
  return names
}

// What adding did: opened an Entry already waiting, or added one, of a kind, as new text (known
// as neither a Ware nor a Task name), and whether it created a Ware.
export type Added = { waiting: Entry } | { id: string; kind: Kind; fresh: boolean; newWare: boolean }

// Adds an Entry for this text, of the kind it went to last (see kindOf). Text is on the List
// once: an Entry for it that's waiting isn't added again, and is returned instead. A Checked
// one is replaced. Groceries create their Ware or count the add, and a new Ware, or one from
// before Store Order, gets the time as its Store Order, which is where its new Entry would sort
// anyway. A Task goes on top of its category and stamps its Task name.
export function addEntry(name: string, entries: Entry[], wares: Ware[], taskNames: TaskName[]): Added {
  const id = wareId(name)
  const kind = kindOf(name, wares, taskNames)
  const same = entries.filter((e) => (e.kind === 'groceries') === (kind === 'groceries') && wareId(e.text) === id)
  const waiting = same.find((e) => !e.checked)
  if (waiting) return { waiting }
  const ware = wares.find((w) => w.id === id)
  const fresh = !ware && !taskNames.some((t) => t.id === id)
  const batch = writeBatch(db)
  for (const e of same) batch.delete(doc(db, 'entries', e.id))
  const entry = doc(collection(db, 'entries'))
  if (kind === 'groceries') {
    batch.set(entry, { kind, text: name, ware: id, checked: false, createdAt: serverTimestamp() })
    countAdd(batch, id, name, ware)
  } else {
    batch.set(entry, { kind, text: name, checked: false, createdAt: serverTimestamp(), order: topOrder(entries, kind) })
    batch.set(doc(db, 'taskNames', id), { text: name, kind, at: serverTimestamp() })
  }
  batch.commit().catch(console.error)
  return { id: entry.id, kind, fresh, newWare: kind === 'groceries' && !ware }
}

// Creates the Ware or counts a hand add, giving one without a Store Order the time as its own.
function countAdd(batch: WriteBatch, id: string, name: string, ware?: Ware) {
  batch.set(
    doc(db, 'wares', id),
    {
      name,
      addCount: increment(1),
      lastAddedAt: serverTimestamp(),
      ...(ware?.order === undefined && { order: Date.now() }),
    },
    { merge: true },
  )
}

// Moves an Entry to another kind, keeping its id. A Task goes on top of its new category, "Ny"
// there. Its Task name remembers where it went, so
// the text goes there next time. Leaving Groceries drops the Ware and dishes, and with `dropWare`
// deletes the Ware, which only the add that created it may. Back in Groceries, its Ware is
// created or counted, so it's added there next time.
export function moveEntry(entry: Entry, kind: Kind, entries: Entry[], wares: Ware[], dropWare = false) {
  const id = wareId(entry.text)
  const ref = doc(db, 'entries', entry.id)
  const batch = writeBatch(db)
  if (kind === 'groceries') {
    batch.update(ref, { kind, ware: id, order: deleteField(), prioritized: deleteField() })
    countAdd(batch, id, entry.text, wares.find((w) => w.id === id))
  } else {
    const order = topOrder(entries, kind)
    batch.update(
      ref,
      entry.kind === 'groceries'
        ? { kind, order, ware: deleteField(), dishes: deleteField() }
        : { kind, order, prioritized: deleteField() },
    )
    batch.set(doc(db, 'taskNames', id), { text: entry.text, kind, at: serverTimestamp() })
    if (dropWare && entry.kind === 'groceries') batch.delete(doc(db, 'wares', entry.ware))
  }
  return batch.commit()
}

// Whether a new name gives the Ware another id. If not, it's only spelt differently.
export const changesId = (ware: Ware, name: string) => wareId(name) !== ware.id

// Another Ware has the name already. `existing` is how that one is spelt.
export class NameTaken extends Error {
  existing: string
  constructor(existing: string) {
    super(`Name taken: ${existing}`)
    this.existing = existing
  }
}

// Renames a Ware, and its Entries with it. A new spelling is saved offline like other changes. A
// name with another id moves the Ware, its Entries and its matches there, which needs the network,
// and throws NameTaken if a Ware has that id.
export async function renameWare(ware: Ware, name: string, entries: Entry[]) {
  const from = doc(db, 'wares', ware.id)
  if (!changesId(ware, name)) {
    const batch = writeBatch(db)
    batch.update(from, { name })
    for (const e of entries) if (isGroceries(e) && e.ware === ware.id) batch.update(doc(db, 'entries', e.id), { text: name })
    return batch.commit()
  }
  const id = wareId(name)
  const to = doc(db, 'wares', id)
  // What this phone just wrote, such as the Ware itself, has to reach the server first. The wait
  // never ends without the network, but the read then fails.
  await Promise.all([waitForPendingWrites(db), getDocFromServer(from)])
  // A transaction can't query, so what points to the Ware is found first and read again in it.
  const [entryDocs, matchDocs] = await Promise.all(
    ['entries', 'matches'].map(async (c) => (await getDocsFromServer(query(collection(db, c), where('ware', '==', ware.id)))).docs),
  )
  return runTransaction(db, async (tx) => {
    const [old, taken, ...pointing] = await Promise.all([from, to, ...[...entryDocs, ...matchDocs].map((d) => d.ref)].map((ref) => tx.get(ref)))
    if (taken.exists()) throw new NameTaken(taken.get('name'))
    if (!old.exists()) throw new Error(`No Ware ${ware.id}`)
    tx.set(to, { ...old.data(), name, renamedFrom: ware.id })
    tx.set(doc(db, 'renames', ware.id), { to: id })
    tx.delete(from)
    for (const d of pointing) {
      if (d.get('ware') === ware.id) tx.update(d.ref, d.ref.parent.id === 'entries' ? { ware: id, text: name } : { ware: id })
    }
  })
}

// Checking off records when, so Checked Entries can be removed after shopping.
export function toggleEntry(id: string, checked: boolean) {
  return updateDoc(
    doc(db, 'entries', id),
    checked ? { checked, checkedAt: serverTimestamp() } : { checked, checkedAt: deleteField() },
  )
}

// An empty Note removes it.
export function setNote(id: string, note: string) {
  const n = note.trim()
  return updateDoc(doc(db, 'entries', id), { note: n || deleteField() })
}

export function removeEntry(id: string) {
  return deleteDoc(doc(db, 'entries', id))
}

export function removeEntries(entries: Entry[]) {
  const batch = writeBatch(db)
  for (const e of entries) batch.delete(doc(db, 'entries', e.id))
  return batch.commit()
}

const SHOPPING_OVER_MS = 15 * 60_000

// Removes all Checked Entries once 15 minutes have passed since the most recent check-off.
// Runs while the app is open, so with no app open it happens on the next open.
export function useRemoveCheckedAfterShopping(entries: Entry[]) {
  useEffect(() => {
    const checked = entries.filter((e) => e.checked)
    if (checked.length === 0) return
    const newest = Math.max(...checked.map((e) => e.checkedAt?.toMillis() ?? 0))
    const check = () => {
      if (Date.now() - newest > SHOPPING_OVER_MS) removeEntries(checked)
    }
    check()
    const timer = setInterval(check, 30_000)
    return () => clearInterval(timer)
  }, [entries])
}

export function useEntries() {
  const [entries, setEntries] = useState<Entry[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const q = query(collection(db, 'entries'), orderBy('createdAt', 'asc')).withConverter(entryConverter)
    return onSnapshot(q, (snap) => {
      // Estimate pending server times, so a check-off made offline has a time at once.
      setEntries(snap.docs.map((d) => d.data({ serverTimestamps: 'estimate' })))
      setLoading(false)
    })
  }, [])

  return { entries, loading }
}

// 'unreachable' means the check failed for another reason than being denied, e.g. offline
// with nothing cached.
export type Access = 'authorized' | 'unauthorized' | 'unreachable'

export function useAccess(user: User | null) {
  const [result, setResult] = useState<{ user: User; access: Access } | null>(null)

  useEffect(() => {
    if (!user) return
    let cancelled = false
    const family = doc(db, 'config/family')
    const set = (access: Access) => {
      if (!cancelled) setResult({ user, access })
    }
    getDocFromCache(family).then(
      () => {
        // Seen before on this device: show the List now and confirm in the background.
        // Only a denial overrides the cached answer; being offline doesn't.
        set('authorized')
        getDocFromServer(family).catch((e: { code?: string }) => {
          if (e.code === 'permission-denied') set('unauthorized')
        })
      },
      () =>
        getDoc(family).then(
          () => set('authorized'),
          (e: { code?: string }) => set(e.code === 'permission-denied' ? 'unauthorized' : 'unreachable'),
        ),
    )
    return () => {
      cancelled = true
    }
  }, [user])

  const access = user && result?.user === user ? result.access : null
  return { access, loading: !!user && access === null }
}
