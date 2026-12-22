import { describe, expect, test } from 'vitest'
import { type Place, parsePlace, placePath } from '../../src/places'

// A Wednesday in week 51.
const now = new Date(2026, 11, 16, 12)
const thisWeek = { tab: 'Meals', weekId: '2026-W51' }

describe('places', () => {
  test.each<[string, Place]>([
    ['/', { tab: 'Home' }],
    ['/handling', { tab: 'Handling' }],
    ['/oda', { tab: 'Oda' }],
    ['/meals', { tab: 'Meals', weekId: '2026-W51' }],
    ['/meals/2026-W52', { tab: 'Meals', weekId: '2026-W52' }],
    ['/meals/2026-W53', { tab: 'Meals', weekId: '2026-W53' }],
    ['/meals/2026-12-16', { tab: 'Meals', weekId: '2026-W51', date: '2026-12-16' }],
    // 1 January 2027 is in the last ISO week of 2026.
    ['/meals/2027-01-01', { tab: 'Meals', weekId: '2026-W53', date: '2027-01-01' }],
  ])('%s is a place and back', (path, place) => {
    expect(parsePlace(path, now)).toEqual(place)
    expect(placePath(place, now)).toBe(path)
  })

  test('this week is written without its number', () => {
    expect(placePath(parsePlace('/meals/2026-W51', now), now)).toBe('/meals')
  })

  test.each(['/meals/2026-W60', '/meals/2026-W00', '/meals/2027-W53', '/meals/2026-02-31', '/meals/taco'])(
    '%s is this week',
    (path) => expect(parsePlace(path, now)).toEqual(thisWeek),
  )

  test('/shop, what Handling was called before, opens Handling', () => {
    expect(parsePlace('/shop', now)).toEqual({ tab: 'Handling' })
  })

  test.each(['/clearly-not-present', '/shop/2', '/meals/2026-W52/3', '/index.html'])('%s is Home', (path) =>
    expect(parsePlace(path, now)).toEqual({ tab: 'Home' }),
  )

  test('a slash at the end makes no difference', () => {
    expect(parsePlace('/handling/', now)).toEqual({ tab: 'Handling' })
  })
})
