import { dateId, isoWeekId, parseDateId, weekMonday } from './dates'

// Somewhere in the app with a URL of its own. On Meals, date is the day whose Recipe is open.
export type Place = { tab: 'Home' } | { tab: 'Handling' } | { tab: 'Oda' } | { tab: 'Meals'; weekId: string; date?: string }
export type Tab = Place['tab']

// This week's Menu, what Middag opens on.
export const thisWeeksMenu = (now = new Date()): Place => ({ tab: 'Meals', weekId: isoWeekId(now) })

// The Place of a day's Recipe.
export const recipePlace = (date: string): Place => ({ tab: 'Meals', weekId: isoWeekId(parseDateId(date)), date })

// The Place a path leads to, or the closest there is. Whether the week can be reached and the day
// has a Recipe is for Middag to find out.
export function parsePlace(path: string, now = new Date()): Place {
  const [tab, at, ...rest] = path.split('/').filter(Boolean)
  if (rest.length === 0) {
    // /shop is what Handling was called before.
    if ((tab === 'handling' || tab === 'shop') && !at) return { tab: 'Handling' }
    if (tab === 'oda' && !at) return { tab: 'Oda' }
    if (tab === 'meals') {
      if (!at) return thisWeeksMenu(now)
      // Read and written back, so week 60 or 31 February isn't taken for another one.
      if (/^\d{4}-W\d\d$/.test(at)) return isoWeekId(weekMonday(at)) === at ? { tab: 'Meals', weekId: at } : thisWeeksMenu(now)
      if (/^\d{4}-\d\d-\d\d$/.test(at) && dateId(parseDateId(at)) === at) return recipePlace(at)
      return thisWeeksMenu(now)
    }
  }
  return { tab: 'Home' }
}

// The Place's path. This week is /meals, so a bookmark of it stays this week.
export function placePath(place: Place, now = new Date()) {
  if (place.tab === 'Home') return '/'
  if (place.tab !== 'Meals') return `/${place.tab.toLowerCase()}`
  if (place.date) return `/meals/${place.date}`
  return place.weekId === isoWeekId(now) ? '/meals' : `/meals/${place.weekId}`
}
