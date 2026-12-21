import { type User } from 'firebase/auth'
import {
  type FirestoreDataConverter,
  type QueryDocumentSnapshot,
  type SnapshotOptions,
  type Timestamp,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocFromCache,
  getDocFromServer,
  increment,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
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
export type Task = EntryBase & { kind: TaskKind }

export type Entry = Groceries | Task

export const isGroceries = (e: Entry): e is Groceries => e.kind === 'groceries'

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

// Entries in Store Order, ties (one Iverksett's Entries before Store Order) broken by id.
export function inStoreOrder<E extends Entry>(entries: E[], order: (e: E) => number) {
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

// The Store Orders a drop on Handle writes, as [wareId, order] pairs. `list` is the List's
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

// Up to 5 Staples for what's typed, waiting on the List or not: names starting with it first, then names containing it, each ordered by how often they're added. With
// nothing typed, the most added.
export function suggest(wares: Ware[], text: string) {
  const staples = wares.filter(isStaple)
  const byCount = (a: Ware, b: Ware) => b.addCount - a.addCount
  const t = wareId(text)
  if (!t) return staples.sort(byCount).slice(0, 5)
  const starting = staples.filter((s) => s.id.startsWith(t)).sort(byCount)
  const containing = staples.filter((s) => !s.id.startsWith(t) && s.id.includes(t)).sort(byCount)
  return [...starting, ...containing].slice(0, 5)
}

// Adds an Entry for the Ware with this name, creating the Ware or counting the add. A Ware
// is on the List once: one that's waiting isn't added again, and its Entry is returned
// instead. A Checked Entry for it is replaced. A new Ware, or one from before Store Order,
// gets the time as its Store Order, which is where its new Entry would sort anyway.
export function addEntry(name: string, entries: Entry[], wares: Ware[]) {
  const ware = wareId(name)
  const same = entries.filter(isGroceries).filter((e) => e.ware === ware)
  const waiting = same.find((e) => !e.checked)
  if (waiting) return waiting
  const batch = writeBatch(db)
  for (const e of same) batch.delete(doc(db, 'entries', e.id))
  batch.set(doc(collection(db, 'entries')), {
    kind: 'groceries',
    text: name,
    ware,
    checked: false,
    createdAt: serverTimestamp(),
  })
  batch.set(
    doc(db, 'wares', ware),
    {
      name,
      addCount: increment(1),
      lastAddedAt: serverTimestamp(),
      ...(wares.find((w) => w.id === ware)?.order === undefined && { order: Date.now() }),
    },
    { merge: true },
  )
  batch.commit().catch(console.error)
  return null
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
