import { collection, doc, getDocs, increment, serverTimestamp, writeBatch } from 'firebase/firestore'
import { type Dish, type Groceries, type Ware, entryConverter, isGroceries, wareId } from './entries'
import { piecesOf, sumKnown } from './amounts'
import { db } from './firebase'
import type { Recipe } from './days'

// A remembered match: the Ware, by id, an Ingredient wording went to last.
export type MatchDoc = { wording: string; ware: string }

// One wording of an Ingredient, as it appears in the days' Recipes.
export type Wording = { key: string; text: string }

// One line of the Iverksett screen: everything the days' Ingredients matched to one Ware,
// with the wordings that went to it, the day (by date) and amount of each, and the days
// they serve, in order.
export type Line = {
  key: string
  name: string
  wordings: Wording[]
  amounts: { date: string; course: string; grams: number | null; pieces: number | null }[]
  days: string[]
}

// The Family's Wares, remembered matches and Entries, and which Favourites exist, read once
// for Iverksett.
export async function readFamilyMatches() {
  const [[wares, matches, favourites], entries] = await Promise.all([
    Promise.all(['wares', 'matches', 'favourites'].map((c) => getDocs(collection(db, c)))),
    getDocs(collection(db, 'entries').withConverter(entryConverter)),
  ])
  return {
    favourites: favourites.docs.map((d) => d.id),
    wares: wares.docs.map((d) => ({ id: d.id, ...d.data() }) as Ware),
    matches: Object.fromEntries(matches.docs.map((d) => [d.id, d.data() as MatchDoc])),
    // Iverksett only ever touches Groceries.
    entries: entries.docs.map((d) => d.data()).filter(isGroceries),
  }
}

// The Entry waiting on the List for a line's Ware, if any. Its line isn't shown at
// Iverksett: the dishes are just added to it.
export function waitingEntry(line: Line, entries: Groceries[]) {
  return entries.find((e) => e.ware === line.key && !e.checked)
}

// The days' Ingredients, from every step of each day's Recipe, with the day each serves.
// Wordings are keyed like Wares, so "Løk" and "løk " are one wording.
export function dayIngredients(days: { date: string; recipe: Recipe }[]) {
  return days.flatMap(({ date, recipe }) =>
    recipe.steps.flatMap((s) =>
      s.ingredients.map((ing) => ({ ...ing, date, course: recipe.course, key: wareId(ing.text) })),
    ),
  )
}

// A remembered match, by the name of its Ware.
export function rememberedMatch(m: MatchDoc, wares: Ware[]) {
  return wares.find((w) => w.id === m.ware)?.name ?? m.ware
}

// The lines for the days' Ingredients, given the Ware name each wording matches.
export function makeLines(
  ingredients: ReturnType<typeof dayIngredients>,
  matches: Record<string, string>,
  wares: Ware[],
) {
  const lines = new Map<string, Line>()
  for (const ing of ingredients) {
    const match = matches[ing.key]
    if (!match) continue
    const key = wareId(match)
    const name = wares.find((w) => w.id === key)?.name ?? match
    const line = lines.get(key) ?? { key, name, wordings: [], amounts: [], days: [] }
    if (!line.wordings.some((w) => w.key === ing.key)) line.wordings.push({ key: ing.key, text: ing.text })
    line.amounts.push({ date: ing.date, course: ing.course, grams: ing.grams, pieces: piecesOf(ing.measure) })
    if (!line.days.includes(ing.date)) line.days.push(ing.date)
    lines.set(key, line)
  }
  return [...lines.values()]
    .map((l) => ({ ...l, days: l.days.toSorted() }))
    .sort((a, b) => a.name.localeCompare(b.name, 'nb'))
}

// Whether a line starts ticked: everything but a Ware the Family usually has at home.
export function startsTicked(line: Line, wares: Ware[]) {
  return !wares.find((w) => w.id === line.key)?.usuallyAtHome
}

// A line's dishes: one per day in order, with what that day's Recipe needs added up.
export function dishesOf(line: Line): Dish[] {
  return line.days.map((date) => {
    const amounts = line.amounts.filter((a) => a.date === date)
    return {
      date,
      course: amounts[0].course,
      grams: sumKnown(amounts.map((a) => a.grams)),
      pieces: sumKnown(amounts.map((a) => a.pieces)),
    }
  })
}

// Iverksetts the days in one batch: the dishes added to each waiting Entry, an Entry for
// each other ticked line replacing a Checked one, new Wares, remembered matches that
// changed, usuallyAtHome where it changed, each day's confirmedAt, and a use of each
// Favourite for each day placed from it.
export function confirmDays(
  days: { date: string; favourite?: string }[],
  lines: (Line & { ticked: boolean })[],
  family: Awaited<ReturnType<typeof readFamilyMatches>>,
) {
  const batch = writeBatch(db)
  // New Wares get consecutive Store Orders, in the order of the lines.
  let order = Date.now()
  for (const line of lines) {
    for (const w of line.wordings) {
      if (family.matches[w.key]?.ware !== line.key) batch.set(doc(db, 'matches', w.key), { wording: w.text, ware: line.key })
    }
    const waiting = waitingEntry(line, family.entries)
    if (waiting) {
      batch.update(doc(db, 'entries', waiting.id), {
        dishes: [...(waiting.dishes ?? []), ...dishesOf(line)].slice(-50),
      })
      continue
    }
    const ware = family.wares.find((w) => w.id === line.key)
    const atHome = !line.ticked
    if (!ware) batch.set(doc(db, 'wares', line.key), { name: line.name, addCount: 0, usuallyAtHome: atHome, order: order++ })
    else if (!!ware.usuallyAtHome !== atHome) batch.update(doc(db, 'wares', line.key), { usuallyAtHome: atHome })
    if (line.ticked) {
      for (const e of family.entries) if (e.ware === line.key) batch.delete(doc(db, 'entries', e.id))
      batch.set(doc(collection(db, 'entries')), {
        kind: 'groceries',
        text: line.name,
        ware: line.key,
        dishes: dishesOf(line),
        checked: false,
        createdAt: serverTimestamp(),
      })
    }
  }
  const uses = new Map<string, number>()
  for (const { date, favourite } of days) {
    batch.update(doc(db, 'days', date), { confirmedAt: serverTimestamp() })
    if (favourite && family.favourites.includes(favourite)) uses.set(favourite, (uses.get(favourite) ?? 0) + 1)
  }
  for (const [id, n] of uses) batch.update(doc(db, 'favourites', id), { uses: increment(n) })
  return batch.commit()
}
