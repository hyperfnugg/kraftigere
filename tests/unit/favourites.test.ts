import { describe, expect, test } from 'vitest'
import type { Recipe } from '../../src/days'
import { type Favourite, differsFrom, matchingFavourites, namedLike } from '../../src/favourites'

const favourite = (name: string, uses = 0): Favourite => ({
  id: name.toLowerCase(),
  name,
  servings: 4,
  steps: [{ ingredients: [{ text: 'løk', grams: 200, measure: '2' }], instructions: ['Stek.'] }],
  uses,
})

describe('Favourites', () => {
  // As useFavourites gives them: most used first.
  const favourites = [favourite('Kyllingsuppe', 5), favourite('Taco', 3), favourite('Suppe', 1), favourite('Lasagne')]

  test('typing lists the Favourites with it in their name, those starting with it first', () => {
    expect(matchingFavourites(favourites, ' SUPPE').map((f) => f.name)).toEqual(['Suppe', 'Kyllingsuppe'])
    expect(matchingFavourites(favourites, 'a').map((f) => f.name)).toEqual(['Taco', 'Lasagne'])
    expect(matchingFavourites(favourites, ' ')).toEqual([])
  })

  test('a Recipe differs from its Favourite by name, servings or Steps, not by key order', () => {
    const f = favourite('Taco')
    const recipe: Recipe = {
      course: 'Taco',
      servings: 4,
      steps: [{ instructions: ['Stek.'], ingredients: [{ measure: '2', grams: 200, text: 'løk' }] }],
    }
    expect(differsFrom(recipe, f)).toBe(false)
    expect(differsFrom({ ...recipe, servings: 6 }, f)).toBe(true)
    expect(differsFrom({ ...recipe, steps: [] }, f)).toBe(true)
    expect(differsFrom({ ...recipe, course: 'Fredagstaco' }, f)).toBe(true)
  })

  test('a name is taken by another Favourite in any spelling', () => {
    expect(namedLike(favourites, ' taco ')?.name).toBe('Taco')
    expect(namedLike(favourites, 'Taco', 'taco')).toBeUndefined()
    expect(namedLike(favourites, 'Tacos')).toBeUndefined()
  })
})
