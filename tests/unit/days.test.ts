import { Timestamp } from 'firebase/firestore'
import { describe, expect, test } from 'vitest'
import { dateId, parseDateId, weekDateIds } from '../../src/dates'
import {
  type MealDay,
  type Recipe,
  dayOf,
  isLocked,
  isPast,
  readyToConfirm,
  recipeOutdatedSince,
  shownRecipe,
  wantsRecipe,
  weekAction,
} from '../../src/days'
import { dayIngredients, dishesOf, makeLines } from '../../src/matching'

const recipe = (course = 'Taco'): Recipe => ({
  course,
  servings: 4,
  steps: [{ ingredients: [{ text: 'løk', grams: 200, measure: '2' }], instructions: ['Stek.'] }],
})
const at = (ms: number) => Timestamp.fromMillis(ms)
const day = (date: string, fields: Partial<MealDay> = {}): MealDay => ({ date, stored: true, ...fields })

// Uke 49, 2026: Monday 30 November to Sunday 6 December.
const WEEK = ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']

describe('dates', () => {
  test('a week has its seven dates, Monday first, across a month', () => {
    expect(weekDateIds('2026-W49')).toEqual(WEEK)
  })

  test('across a year', () => {
    expect(weekDateIds('2026-W53')).toEqual([
      '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03',
    ])
  })

  test('a date id is the local date, and reads back', () => {
    expect(dateId(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05')
    expect(dateId(parseDateId('2026-12-31'))).toBe('2026-12-31')
  })

  test('the weekday of a date', () => {
    expect(WEEK.map(dayOf)).toEqual(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'])
  })
})

describe("a day's state", () => {
  test('a Recipe Locks the day, unless Without Recipe hides it', () => {
    expect(isLocked(day(WEEK[0], { dish: 'Taco' }))).toBe(false)
    expect(isLocked(day(WEEK[0], { dish: 'Taco', recipe: recipe() }))).toBe(true)
    const hidden = day(WEEK[0], { dish: 'Rester', recipe: recipe(), withoutRecipe: true })
    expect(isLocked(hidden)).toBe(false)
    expect(shownRecipe(hidden)).toBeUndefined()
  })

  test('a day wants a Recipe with a dish, not Without Recipe, no Recipe and not Confirmed', () => {
    expect(wantsRecipe(day(WEEK[0], { dish: 'Taco' }))).toBe(true)
    expect(wantsRecipe(day(WEEK[0], { dish: '' }))).toBe(false)
    expect(wantsRecipe(day(WEEK[0], { dish: 'Rester', withoutRecipe: true }))).toBe(false)
    expect(wantsRecipe(day(WEEK[0], { dish: 'Taco', recipe: recipe() }))).toBe(false)
    expect(wantsRecipe({ date: WEEK[0], stored: false })).toBe(false)
  })

  test('a Locked day is ready for Iverksett until it is Confirmed', () => {
    const locked = day(WEEK[0], { dish: 'Taco', recipe: recipe() })
    expect(readyToConfirm(locked)).toBe(true)
    expect(readyToConfirm({ ...locked, confirmedAt: at(1) })).toBe(false)
    expect(readyToConfirm({ ...locked, withoutRecipe: true })).toBe(false)
  })

  test('a day before today without a Recipe is past; with one, or from today on, it is not', () => {
    const today = WEEK[2]
    expect(isPast(day(WEEK[0], { dish: 'Taco' }), today)).toBe(true)
    expect(isPast({ date: WEEK[1], stored: false }, today)).toBe(true)
    expect(isPast(day(WEEK[1], { dish: 'Rester', recipe: recipe(), withoutRecipe: true }), today)).toBe(true)
    expect(isPast(day(WEEK[1], { dish: 'Taco', recipe: recipe() }), today)).toBe(false)
    expect(isPast(day(today, { dish: 'Taco' }), today)).toBe(false)
  })
})

describe('Outdated', () => {
  const made = day(WEEK[0], { dish: 'Taco', dishAt: at(100), recipe: recipe(), madeAt: at(200) })

  test('a Recipe made after its dish, Day Note and the Guidelines is not Outdated', () => {
    expect(recipeOutdatedSince({ ...made, noteAt: at(150) }, { text: '', updatedAt: at(50) })).toBeUndefined()
  })

  test('a later dish, Day Note or Guidelines makes it Outdated, since the latest of them', () => {
    expect(recipeOutdatedSince({ ...made, dishAt: at(300) }, { text: '' })?.toMillis()).toBe(300)
    expect(recipeOutdatedSince({ ...made, noteAt: at(400) }, { text: '', updatedAt: at(300) })?.toMillis()).toBe(400)
    expect(recipeOutdatedSince(made, { text: '', updatedAt: at(250) })?.toMillis()).toBe(250)
  })

  test('a Recipe from a Favourite is never Outdated by the Guidelines or a Day Note', () => {
    const placed = { ...made, dishAt: at(200), favourite: 'taco' }
    expect(recipeOutdatedSince({ ...placed, noteAt: at(400) }, { text: '', updatedAt: at(300) })).toBeUndefined()
  })
})

describe("the week's one action", () => {
  const today = WEEK[1]

  test('Lag oppskrifter for the days from today on that want a Recipe, not past or marked ones', () => {
    const days = [
      day(WEEK[0], { dish: 'Fiskesuppe' }),
      day(WEEK[1], { dish: 'Taco' }),
      day(WEEK[2], { dish: 'Rester', withoutRecipe: true }),
      day(WEEK[3], { dish: '' }),
      day(WEEK[4], { dish: 'Pizza', recipe: recipe('Pizza') }),
      day(WEEK[5], { dish: 'Lammestek' }),
      { date: WEEK[6], stored: false },
    ]
    expect(weekAction(days, today)).toEqual({ kind: 'make', dates: [WEEK[1], WEEK[5]] })
  })

  test('then Iverksett for every Locked day not yet Confirmed, past ones too', () => {
    const days = [
      day(WEEK[0], { dish: 'Fiskesuppe', recipe: recipe('Fiskesuppe') }),
      day(WEEK[1], { dish: 'Taco', recipe: recipe(), confirmedAt: at(1) }),
      day(WEEK[2], { dish: 'Pizza', recipe: recipe('Pizza') }),
      day(WEEK[3], { dish: 'Rester', withoutRecipe: true }),
    ]
    expect(weekAction(days, today)).toEqual({ kind: 'confirm', dates: [WEEK[0], WEEK[2]] })
  })

  test('none when every day is done', () => {
    const days = [
      day(WEEK[0], { dish: 'Fiskesuppe' }),
      day(WEEK[1], { dish: 'Taco', recipe: recipe(), confirmedAt: at(1) }),
      day(WEEK[2], { dish: '', withoutRecipe: true }),
    ]
    expect(weekAction(days, today)).toBeNull()
  })
})

describe('Iverksett over days', () => {
  test("each line has the days it serves, in order, and a dish per day with that day's amounts", () => {
    const ingredients = dayIngredients([
      { date: WEEK[4], recipe: recipe('Pizza') },
      { date: WEEK[1], recipe: recipe('Taco') },
    ])
    const [line] = makeLines(ingredients, { løk: 'løk' }, [])
    expect(line.days).toEqual([WEEK[1], WEEK[4]])
    expect(dishesOf(line)).toEqual([
      { date: WEEK[1], course: 'Taco', grams: 200, pieces: 2 },
      { date: WEEK[4], course: 'Pizza', grams: 200, pieces: 2 },
    ])
  })
})
