import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type WriteBatch,
} from 'firebase/firestore'
import { useEffect, useState } from 'react'
import type { DayDoc, Recipe, Step } from './days'
import { wareId } from './entries'
import { db } from './firebase'

// A copy of a Recipe the Family likes, kept apart from any week. No two share a name, which
// the app keeps to: names are compared normalized, like a Ware's. uses counts Confirms of
// Meals placed from it.
export type Favourite = { id: string; name: string; servings: number; steps: Step[]; uses: number }

const nameKey = (name: string) => wareId(name)

// The Favourite with this name, if any, other than the one given.
export const namedLike = (favourites: Favourite[], name: string, other?: string) =>
  favourites.find((f) => f.id !== other && nameKey(f.name) === nameKey(name))

const favouriteRef = (id: string) => doc(db, 'favourites', id)
const dayRef = (date: string) => doc(db, 'days', date)

// The Family's Favourites, most used first.
export function useFavourites() {
  const [favourites, setFavourites] = useState<Favourite[]>([])
  useEffect(
    () =>
      onSnapshot(collection(db, 'favourites'), (snap) =>
        setFavourites(
          snap.docs
            .map((d) => ({ id: d.id, ...d.data() }) as Favourite)
            .sort((a, b) => b.uses - a.uses || a.name.localeCompare(b.name, 'nb')),
        ),
      ),
    [],
  )
  return favourites
}

// The Favourites whose name has what's typed in it, those starting with it first, each most
// used first as the list comes.
export function matchingFavourites(favourites: Favourite[], text: string) {
  const t = nameKey(text)
  if (!t) return []
  const keyed = favourites.map((f) => ({ f, key: nameKey(f.name) }))
  const starting = keyed.filter(({ key }) => key.startsWith(t)).map(({ f }) => f)
  const containing = keyed.filter(({ key }) => !key.startsWith(t) && key.includes(t)).map(({ f }) => f)
  return [...starting, ...containing].slice(0, 5)
}

// ☆: copies the day's Recipe into a Favourite, which the day's Recipe is then from. A
// Favourite of the same name (existing) has its contents replaced and keeps its uses, and
// its planned days follow.
export async function makeFavourite(date: string, recipe: Recipe, existing?: Favourite) {
  const ref = existing ? favouriteRef(existing.id) : doc(collection(db, 'favourites'))
  const batch = writeBatch(db)
  if (existing) await updateFavourite(batch, existing.id, recipe)
  else batch.set(ref, { ...contentsOf(recipe), uses: 0 })
  batch.update(dayRef(date), { favourite: ref.id })
  return batch.commit()
}

// The Favourite's contents replaced by the Recipe's, and with them the Recipe of each day
// placed from it that isn't Confirmed yet: planned days follow their Favourite, while
// Confirmed ones keep the Recipe their Groceries came from. A Locked day's dish is renamed
// with it.
async function updateFavourite(batch: WriteBatch, id: string, recipe: Recipe) {
  const contents = contentsOf(recipe)
  batch.update(favouriteRef(id), contents)
  const days = await getDocs(query(collection(db, 'days'), where('favourite', '==', id)))
  const synced = { course: contents.name, servings: contents.servings, steps: contents.steps }
  for (const d of days.docs) {
    const day = d.data() as DayDoc
    if (day.confirmedAt) continue
    batch.update(d.ref, { recipe: synced, ...(!day.withoutRecipe && { dish: contents.name }) })
  }
}

// ★: the Favourite goes. Recipes placed from it stay as they are.
export function removeFavourite(id: string) {
  return deleteDoc(favouriteRef(id))
}

const contentsOf = (recipe: Recipe) => ({ name: recipe.course, servings: recipe.servings, steps: recipe.steps })

// "Oppdater favoritten": a Recipe placed from a Favourite and changed by hand, copied over
// it and its planned days. Renamed like another Favourite (other), that one goes, so no two
// share a name.
export async function saveToFavourite(id: string, recipe: Recipe, other?: Favourite) {
  const batch = writeBatch(db)
  await updateFavourite(batch, id, recipe)
  if (other) batch.delete(favouriteRef(other.id))
  return batch.commit()
}

// "Bare denne dagen": a Recipe placed from a Favourite and changed by hand becomes the day's
// own, no longer from the Favourite.
export function splitFromFavourite(date: string) {
  return updateDoc(dayRef(date), { favourite: deleteField() })
}

// Puts a Favourite on a day as it is, without the AI: its name as the Meal, and its Recipe,
// which Locks the day. Stamped together, so the Recipe isn't Outdated by its own Meal.
export function placeFavourite(date: string, favourite: Favourite) {
  const { id, name, servings, steps } = favourite
  return setDoc(
    dayRef(date),
    {
      dish: name,
      dishAt: serverTimestamp(),
      recipe: { course: name, servings, steps },
      madeAt: serverTimestamp(),
      favourite: id,
      withoutRecipe: deleteField(),
    },
    { merge: true },
  )
}

// Whether a Recipe's name, servings or Steps differ from its Favourite's. Keys are compared
// sorted, as Firestore may give a map's keys in another order than they were written.
export function differsFrom(recipe: Recipe, favourite: Favourite) {
  return (
    recipe.course !== favourite.name ||
    recipe.servings !== favourite.servings ||
    canonical(recipe.steps) !== canonical(favourite.steps)
  )
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (value && typeof value === 'object') {
    const entries = Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1))
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`
  }
  return JSON.stringify(value)
}
