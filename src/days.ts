import {
  type Timestamp,
  collection,
  deleteField,
  doc,
  documentId,
  getDocs,
  getDocsFromCache,
  getDoc,
  getDocFromCache,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { parseDateId, weekDateIds } from './dates'
import { db } from './firebase'

export const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const
export type Day = (typeof DAYS)[number]
export const DAY_NAMES: Record<Day, string> = {
  mon: 'Mandag',
  tue: 'Tirsdag',
  wed: 'Onsdag',
  thu: 'Torsdag',
  fri: 'Fredag',
  sat: 'Lørdag',
  sun: 'Søndag',
}
export const DAY_SHORT: Record<Day, string> = {
  mon: 'man',
  tue: 'tir',
  wed: 'ons',
  thu: 'tor',
  fri: 'fre',
  sat: 'lør',
  sun: 'søn',
}

// The weekday of a day's id.
export const dayOf = (dateId: string): Day => DAYS[(parseDateId(dateId).getDay() + 6) % 7]

// What a step needs, in grams, with a free-text kitchen measure ("2 dl", "en klype", "etter
// smak"). A measure that's a count ("2 stk", or just "2") is pieces. Grams and pieces add up
// at Confirm.
export type Ingredient = { text: string; grams: number | null; measure: string }

// One step of a Recipe, as in Modernist Cuisine: Ingredients used together, and short
// instructions for them, numbered across the Recipe.
export type Step = { ingredients: Ingredient[]; instructions: string[] }

// course is the dish the Recipe was made for.
export type Recipe = {
  course: string
  servings: number
  steps: Step[]
}

// The rules allow 30 steps. A step's Ingredients and instructions are capped here.
export const MAX_STEPS = 30
export const MAX_STEP_INGREDIENTS = 20
export const MAX_STEP_INSTRUCTIONS = 20

// One day of Middag, stored by its date like 2026-11-30 once anything is set on it.
export type DayDoc = {
  // The Meal's one dish, and when it last changed. Empty is no dinner.
  dish?: string
  dishAt?: Timestamp
  // The Day Note, and when it last changed.
  note?: string
  noteAt?: Timestamp
  // Without Recipe: the Meal needs none, and a Recipe the day has is hidden.
  withoutRecipe?: boolean
  // The Recipe, and when the AI last made it; hand edits leave madeAt alone.
  recipe?: Recipe
  madeAt?: Timestamp
  // The Favourite (by id) the Recipe was placed from, or made into. Remade by the AI, it's
  // no longer from it.
  favourite?: string
  // When the day was Confirmed. It happens once.
  confirmedAt?: Timestamp
}

// A day as shown: its date, whether it's stored, and what's stored.
export type MealDay = DayDoc & { date: string; stored: boolean }

// A Recipe shown and used: there, and not hidden by Without Recipe.
export const shownRecipe = (d: DayDoc) => (d.withoutRecipe ? undefined : d.recipe)
// Locked: the day has a Recipe, so its Meal and Day Note stay as they are.
export const isLocked = (d: DayDoc) => !!shownRecipe(d)
// A day that wants its Recipe made: a dish, not Without Recipe, no Recipe yet.
export const wantsRecipe = (d: DayDoc) => !!d.dish && !d.withoutRecipe && !d.recipe && !d.confirmedAt
// A day ready for Confirm: Locked and not Confirmed yet.
export const readyToConfirm = (d: DayDoc) => isLocked(d) && !d.confirmedAt

// A day before today without a Recipe is done with: no dinner, or one Without Recipe, and
// read-only.
export const isPast = (d: MealDay, today: string) => d.date < today && !shownRecipe(d)

// The week's one action: "Lag oppskrifter" for the days from today on that want a Recipe,
// then, once none do, Iverksett for every Locked day not yet Confirmed. None when the week
// has nothing left to do.
export function weekAction(days: MealDay[], today: string): { kind: 'make' | 'confirm'; dates: string[] } | null {
  const unmade = days.filter((d) => d.date >= today && wantsRecipe(d)).map((d) => d.date)
  if (unmade.length > 0) return { kind: 'make', dates: unmade }
  const ready = days.filter(readyToConfirm).map((d) => d.date)
  return ready.length > 0 ? { kind: 'confirm', dates: ready } : null
}

export type Guidelines = { text: string; updatedAt?: Timestamp }

// The latest of the given times, ignoring missing ones.
function latest(...times: (Timestamp | undefined | null)[]) {
  return times.reduce<Timestamp | undefined>(
    (a, t) => (t && (!a || t.toMillis() > a.toMillis()) ? t : a),
    undefined,
  )
}

// When what the day's Recipe was made from (Guidelines, Day Note and dish) last changed,
// if after it was made. A Recipe from a Favourite wasn't made from the Guidelines or the
// Day Note, so only its dish counts.
export function recipeOutdatedSince(day: DayDoc, guidelines: Guidelines) {
  const changed = day.favourite ? day.dishAt : latest(guidelines.updatedAt, day.noteAt, day.dishAt)
  return day.madeAt && changed && changed.toMillis() > day.madeAt.toMillis() ? changed : undefined
}

// Pending server times are estimated, so a change made offline counts at once.
const estimate = { serverTimestamps: 'estimate' } as const

const daysRef = collection(db, 'days')
const dayRef = (date: string) => doc(db, 'days', date)

export function useGuidelines() {
  const [guidelines, setGuidelines] = useState<Guidelines>({ text: '' })
  useEffect(
    () =>
      onSnapshot(doc(db, 'config/guidelines'), (snap) =>
        setGuidelines((snap.data(estimate) as Guidelines | undefined) ?? { text: '' }),
      ),
    [],
  )
  return guidelines
}

function weekQuery(weekId: string) {
  const dates = weekDateIds(weekId)
  return query(daysRef, where(documentId(), '>=', dates[0]), where(documentId(), '<=', dates[6]))
}

function weekDays(weekId: string, docs: { id: string; data: () => DayDoc }[]): MealDay[] {
  const stored = new Map(docs.map((d) => [d.id, d.data()]))
  return weekDateIds(weekId).map((date) => ({ ...stored.get(date), date, stored: stored.has(date) }))
}

// The week's seven days, and whether they've been heard from the server: until then a day
// missing may just not be in the cache.
export function useWeekDays(weekId: string) {
  type Result = { weekId: string; days: MealDay[]; synced: boolean }
  const [result, setResult] = useState<Result | null>(null)
  useEffect(
    () =>
      onSnapshot(weekQuery(weekId), { includeMetadataChanges: true }, (snap) =>
        setResult((r) => ({
          weekId,
          days: weekDays(weekId, snap.docs.map((d) => ({ id: d.id, data: () => d.data(estimate) as DayDoc }))),
          synced: (r?.weekId === weekId && r.synced) || !snap.metadata.fromCache,
        })),
      ),
    [weekId],
  )
  return result?.weekId === weekId ? result : null
}

// The earliest stored day, if any: how far back Middag goes. Until it's synced, an earlier one
// may just not be in the cache.
export function useFirstStoredDay() {
  const [result, setResult] = useState<{ first?: string; synced: boolean }>({ synced: false })
  useEffect(
    () =>
      onSnapshot(query(daysRef, orderBy(documentId()), limit(1)), { includeMetadataChanges: true }, (snap) =>
        setResult((r) => ({ first: snap.docs[0]?.id, synced: r.synced || !snap.metadata.fromCache })),
      ),
    [],
  )
  return result
}

// The latest Guidelines and week, including edits saved a moment ago (as you leave a field
// to tap a button), for sending to the AI.
export async function readLatest(weekId: string) {
  const g = doc(db, 'config/guidelines')
  const q = weekQuery(weekId)
  const [guidelines, days] = await Promise.all([
    getDocFromCache(g).catch(() => getDoc(g)),
    getDocsFromCache(q).catch(() => getDocs(q)),
  ])
  return {
    guidelines: (guidelines.data(estimate) as Guidelines | undefined) ?? { text: '' },
    days: weekDays(weekId, days.docs.map((d) => ({ id: d.id, data: () => d.data(estimate) as DayDoc }))),
  }
}

export function setGuidelines(text: string) {
  return setDoc(doc(db, 'config/guidelines'), { text: text.trim(), updatedAt: serverTimestamp() })
}

// A dish, stamped so a Recipe becomes Outdated.
function dishFields(dish: string) {
  return { dish, dishAt: serverTimestamp() }
}

// The day edited by hand, in one write: a Day Note and dish, stamped so the Recipe becomes
// Outdated, and Without Recipe. Clearing the dish makes the day Without Recipe.
export function editDay(date: string, edit: { note?: string; dish?: string; withoutRecipe?: boolean }) {
  return setDoc(
    dayRef(date),
    {
      ...(edit.withoutRecipe !== undefined && { withoutRecipe: edit.withoutRecipe }),
      ...(edit.note !== undefined && { note: edit.note, noteAt: serverTimestamp() }),
      ...(edit.dish !== undefined && dishFields(edit.dish)),
      ...(edit.dish === '' && { withoutRecipe: true }),
    },
    { merge: true },
  )
}

// Dishes the AI made for some days. A day the AI gives no dinner is Without Recipe, like a
// dish cleared by hand.
export function setMadeDishes(dishes: Record<string, string>) {
  const batch = writeBatch(db)
  for (const [date, dish] of Object.entries(dishes)) {
    batch.set(dayRef(date), { ...dishFields(dish), ...(!dish && { withoutRecipe: true }) }, { merge: true })
  }
  return batch.commit()
}

// A Recipe the AI made, which Locks the day. It's no longer from a Favourite.
export function setMadeRecipe(date: string, recipe: Recipe) {
  return setDoc(dayRef(date), { recipe, madeAt: serverTimestamp(), favourite: deleteField() }, { merge: true })
}

// A Recipe edited by hand: only the fields that changed, so two people editing different
// fields both keep their edit.
export function updateRecipe(date: string, fields: Partial<Recipe>) {
  return updateDoc(dayRef(date), Object.fromEntries(Object.entries(fields).map(([k, v]) => [`recipe.${k}`, v])))
}

// A Recipe renamed by hand, with its day's dish, which doesn't make it Outdated: what it was
// made from hasn't changed.
export function renameRecipe(date: string, name: string) {
  return updateDoc(dayRef(date), { dish: name, 'recipe.course': name })
}

// "Nullstill dag": drops the Recipe, which unlocks the day.
export function resetDay(date: string) {
  return updateDoc(dayRef(date), { recipe: deleteField(), madeAt: deleteField(), favourite: deleteField() })
}
