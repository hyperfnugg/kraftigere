import { expect, test, type Page } from '@playwright/test'
import { chip, dishes, listDocs, openMiddag, readDoc, reset, seed, writeDoc } from './helpers'

test.beforeEach(async () => {
  await reset()
  await seed()
})

// The stub's week: Fiskesuppe, Taco, Pasta med kjøttsaus, no dinner on Thursday, Pizza,
// Lammestek and Pannekaker. Each stub Recipe has 4 servings.

// Calls to the AI from now on.
function countAiCalls(page: Page) {
  const calls: string[] = []
  page.on('request', (r) => {
    if (r.url().includes('/generate')) calls.push(r.url())
  })
  return calls
}

// The day's dish on the Menu, by its place in the week's dishes.
const dish = (page: Page, name: string, nth = 0) => dishes(page).filter({ hasText: name }).nth(nth)
const menuStars = (page: Page) => dishes(page).getByLabel('Favoritt', { exact: true })

async function openRecipe(page: Page, name: string, nth = 0) {
  await dish(page, name, nth).getByRole('button', { name, exact: true }).click()
  return page.getByRole('dialog', { name })
}

async function star(page: Page, name: string) {
  const view = await openRecipe(page, name)
  await view.getByRole('button', { name: 'Gjør til favoritt' }).click()
  await expect(view.getByRole('button', { name: 'Fjern favoritt' })).toBeVisible()
  await view.getByRole('button', { name: '‹ Meny' }).click()
}

// Types into a day's dish, which lists the matching Favourites.
async function typeDish(page: Page, day: string, text: string) {
  await page.getByRole('button', { name: `Endre ${day}` }).click()
  await page.getByRole('combobox', { name: 'Middag' }).fill(text)
}

const favourites = (page: Page) => page.getByRole('listbox', { name: 'Favoritter' }).getByRole('option')

const int = (v: { integerValue: string }) => Number(v.integerValue)

// The Favourites' names and servings, straight from the emulator.
async function favouriteDocs() {
  type Fields = { name: { stringValue: string }; servings: { integerValue: string } }
  return (await listDocs('favourites')).map((f: Fields) => ({ name: f.name.stringValue, servings: int(f.servings) }))
}

test('☆ makes a Favourite, which is picked by name on another day and placed at once without the AI', async ({ page }) => {
  await openMiddag(page)
  await page.getByRole('button', { name: 'Lag oppskrift tirsdag' }).click()
  await expect(dish(page, 'Taco').getByRole('button', { name: 'Taco', exact: true })).toBeVisible()
  await expect(menuStars(page)).toHaveCount(0)
  await star(page, 'Taco')
  await expect(dish(page, 'Taco').getByLabel('Favoritt', { exact: true })).toBeVisible()

  const calls = countAiCalls(page)
  // Thursday has no dinner. Free text that matches none lists nothing.
  await typeDish(page, 'torsdag', 'grøt')
  await expect(favourites(page)).toHaveCount(0)
  await page.getByRole('combobox', { name: 'Middag' }).fill('ac')
  await expect(favourites(page)).toHaveText(['Taco'])
  await chip(page, 'Taco').click()
  await expect(dishes(page)).toHaveCount(7)
  await expect(menuStars(page)).toHaveCount(2)
  const view = await openRecipe(page, 'Taco', 1)
  await expect(view.getByText('Torsdag')).toBeVisible()
  await expect(view.getByText('4 porsjoner')).toBeVisible()
  await expect(view.getByRole('button', { name: 'Fjern favoritt' })).toBeVisible()
  await view.getByRole('button', { name: '‹ Meny' }).click()

  // From the keyboard: Down highlights it with focus kept in the field, and Enter picks it.
  await typeDish(page, 'fredag', 'TAC')
  const field = page.getByRole('combobox', { name: 'Middag' })
  await field.press('ArrowDown')
  await expect(chip(page, 'Taco')).toHaveAttribute('aria-selected', 'true')
  await expect(field).toBeFocused()
  await field.press('Enter')
  await expect(menuStars(page)).toHaveCount(3)
  await expect(dish(page, 'Pizza')).toHaveCount(0)

  // The dish completes to the first Favourite starting with what's typed, and Enter picks it.
  await typeDish(page, 'lørdag', 'ta')
  await expect(field).toHaveValue('taco')
  await field.press('Enter')
  await expect(menuStars(page)).toHaveCount(4)
  await expect(dish(page, 'Lammestek')).toHaveCount(0)

  // Backspace drops the completion, and Enter saves the dish as typed.
  await typeDish(page, 'søndag', 'ta')
  await expect(field).toHaveValue('taco')
  await field.press('Backspace')
  await expect(field).toHaveValue('ta')
  await field.press('Enter')
  await expect(dish(page, 'Pannekaker')).toHaveCount(0)
  await expect(menuStars(page)).toHaveCount(4)
  expect(calls).toEqual([])
  const tuesday = await readDoc('days/' + (await dayId(page, 1)))
  expect(await readDoc('days/' + (await dayId(page, 4)))).toMatchObject({ favourite: tuesday.favourite })
})

// The date of the week's nth day, from Monday as 0, as the browser's clock has it.
async function dayId(page: Page, nth: number) {
  return page.evaluate((n) => {
    const d = new Date()
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + n)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  }, nth)
}

test('a Recipe from a Favourite is not Outdated, a hand edit updates the Favourite or stays on its day, and ★ removes the Favourite', async ({
  page,
}) => {
  await openMiddag(page, { recipes: true })
  await star(page, 'Taco')
  await typeDish(page, 'torsdag', 'taco')
  await chip(page, 'Taco').click()
  await expect(menuStars(page)).toHaveCount(2)

  // Føringer mark every Recipe but the two from the Favourite.
  await page.getByRole('button', { name: 'Føringer' }).click()
  const guidelines = page.getByRole('textbox', { name: 'Føringer' })
  await guidelines.fill('Fredag er taco.')
  await guidelines.blur()
  await expect(dishes(page).getByText('utdatert')).toHaveCount(5)
  await expect(dish(page, 'Taco', 1)).not.toContainText('utdatert')

  // Nor does a Day Note, changed while Uten oppskrift unlocks the day for a moment.
  await page.getByRole('button', { name: 'Endre torsdag' }).click()
  await page.getByRole('checkbox', { name: 'Uten oppskrift' }).check()
  await page.getByRole('heading').first().click()
  await page.getByRole('button', { name: 'Endre torsdag' }).click()
  await page.getByRole('textbox', { name: 'Notat' }).fill('Gjester.')
  await page.getByRole('checkbox', { name: 'Uten oppskrift' }).uncheck()
  await page.getByRole('heading').first().click()
  await expect(page.getByText('Torsdag · Gjester.')).toBeVisible()
  await expect(dish(page, 'Taco', 1)).not.toContainText('utdatert')

  // A hand edit to Thursday's Taco waits for a choice: it updates the Favourite, and
  // Tuesday's Taco with it.
  const view = await openRecipe(page, 'Taco', 1)
  const update = view.getByRole('button', { name: 'Oppdater favoritten' })
  await expect(update).toHaveCount(0)
  await view.getByRole('button', { name: 'Rediger' }).click()
  await view.getByRole('textbox', { name: 'Porsjoner' }).fill('6')
  await view.getByRole('button', { name: 'Ferdig' }).click()
  await expect(view.getByRole('button', { name: '‹ Meny' })).toBeDisabled()
  await update.click()
  await expect(update).toHaveCount(0)
  await expect.poll(favouriteDocs).toEqual([{ name: 'Taco', servings: 6 }])
  await view.getByRole('button', { name: '‹ Meny' }).click()
  const tuesday = await openRecipe(page, 'Taco')
  await expect(tuesday.getByText('6 porsjoner')).toBeVisible()

  // So does a new name, which renames both days' dishes.
  await tuesday.getByRole('button', { name: 'Rediger' }).click()
  await tuesday.getByRole('textbox', { name: 'Navn' }).fill('Fredagstaco')
  await page.getByRole('button', { name: 'Ferdig' }).click()
  const renamed = page.getByRole('dialog', { name: 'Fredagstaco' })
  await renamed.getByRole('button', { name: 'Oppdater favoritten' }).click()
  await expect.poll(favouriteDocs).toEqual([{ name: 'Fredagstaco', servings: 6 }])
  await renamed.getByRole('button', { name: '‹ Meny' }).click()
  await expect(dishes(page).filter({ hasText: 'Fredagstaco' })).toHaveCount(2)
  await expect(menuStars(page)).toHaveCount(2)

  // Or the change stays on its day, which is no longer from the Favourite.
  const thursday = await openRecipe(page, 'Fredagstaco', 1)
  await thursday.getByRole('button', { name: 'Rediger' }).click()
  await thursday.getByRole('textbox', { name: 'Porsjoner' }).fill('2')
  await thursday.getByRole('button', { name: '‹ Meny' }).click()
  await thursday.getByRole('button', { name: 'Bare denne dagen' }).click()
  await expect(thursday.getByRole('button', { name: 'Gjør til favoritt' })).toBeVisible()
  await expect(thursday.getByText('2 porsjoner')).toBeVisible()
  await thursday.getByRole('button', { name: '‹ Meny' }).click()
  await expect(menuStars(page)).toHaveCount(1)
  expect(await favouriteDocs()).toEqual([{ name: 'Fredagstaco', servings: 6 }])

  // ★ removes it, after a confirm. The week's Recipes stay.
  const last = await openRecipe(page, 'Fredagstaco')
  page.once('dialog', (d) => d.accept())
  await last.getByRole('button', { name: 'Fjern favoritt' }).click()
  await expect(last.getByRole('button', { name: 'Gjør til favoritt' })).toBeVisible()
  await expect(last.getByText('6 porsjoner')).toBeVisible()
  await last.getByRole('button', { name: '‹ Meny' }).click()
  await expect(menuStars(page)).toHaveCount(0)
  await expect(dishes(page).filter({ hasText: 'Fredagstaco' })).toHaveCount(2)
  await expect.poll(() => listDocs('favourites')).toEqual([])
})

test('☆ on a Recipe named like a Favourite replaces it, keeping its uses, and ★ follows where a Recipe came from', async ({
  page,
}) => {
  await writeDoc('favourites/taco', {
    name: { stringValue: 'Taco' },
    servings: { integerValue: '2' },
    steps: { arrayValue: {} },
    uses: { integerValue: '3' },
  })
  await openMiddag(page)
  await page.getByRole('button', { name: 'Lag oppskrift tirsdag' }).click()
  // Made by the AI, so not from the Favourite of its name.
  const view = await openRecipe(page, 'Taco')
  await expect(view.getByText('4 porsjoner')).toBeVisible()
  await expect(menuStars(page)).toHaveCount(0)

  // Declined, nothing changes.
  page.once('dialog', (d) => {
    expect(d.message()).toBe('Erstatt favoritten?')
    d.dismiss()
  })
  await view.getByRole('button', { name: 'Gjør til favoritt' }).click()
  await expect(view.getByRole('button', { name: 'Gjør til favoritt' })).toBeVisible()
  expect(int((await readDoc('favourites/taco')).servings)).toBe(2)

  page.once('dialog', (d) => d.accept())
  await view.getByRole('button', { name: 'Gjør til favoritt' }).click()
  await expect(view.getByRole('button', { name: 'Fjern favoritt' })).toBeVisible()
  await expect.poll(async () => int((await readDoc('favourites/taco')).servings)).toBe(4)
  const favourite = await readDoc('favourites/taco')
  expect(favourite.steps.arrayValue.values).toHaveLength(2)
  expect(int(favourite.uses)).toBe(3)

  // ↻ remakes it with the AI, after which it's no longer from the Favourite.
  await view.getByRole('textbox', { name: 'Endring i oppskriften Taco' }).fill('Mindre salt')
  await view.getByRole('button', { name: 'Endre', exact: true }).click()
  await expect(view.getByRole('button', { name: 'Gjør til favoritt' })).toBeVisible()
})

test('Iverksett counts a use of each Favourite a day was placed from, and the most used come first', async ({ page }) => {
  for (const name of ['Taco', 'Tacosuppe']) {
    await writeDoc(`favourites/${name.toLowerCase()}`, {
      name: { stringValue: name },
      servings: { integerValue: '4' },
      steps: {
        arrayValue: {
          values: [
            {
              mapValue: {
                fields: {
                  ingredients: {
                    arrayValue: {
                      values: [
                        {
                          mapValue: {
                            fields: {
                              text: { stringValue: 'løk' },
                              grams: { integerValue: '200' },
                              measure: { stringValue: '2' },
                            },
                          },
                        },
                      ],
                    },
                  },
                  instructions: { arrayValue: { values: [{ stringValue: `Lag ${name.toLowerCase()}.` }] } },
                },
              },
            },
          ],
        },
      },
      uses: { integerValue: '0' },
    })
  }
  await openMiddag(page)
  await typeDish(page, 'torsdag', 'taco')
  await expect(favourites(page)).toHaveText(['Taco', 'Tacosuppe'])
  await chip(page, 'Tacosuppe').click()
  await expect(menuStars(page)).toHaveCount(1)

  await page.getByRole('button', { name: 'Iverksett torsdag' }).click()
  const screen = page.getByRole('dialog', { name: 'Iverksett', exact: true })
  await expect(screen.getByRole('group', { name: 'løk', exact: true })).toBeVisible()
  await screen.getByRole('button', { name: 'Til handlelisten' }).click()
  await expect(screen).toHaveCount(0)
  await expect.poll(async () => int((await readDoc('favourites/tacosuppe')).uses)).toBe(1)
  expect(int((await readDoc('favourites/taco')).uses)).toBe(0)

  await typeDish(page, 'fredag', 'taco')
  await expect(favourites(page)).toHaveText(['Tacosuppe', 'Taco'])

  // Updating the Favourite from a planned day leaves the Iverksatt one as it was.
  await chip(page, 'Tacosuppe').click()
  const friday = await openRecipe(page, 'Tacosuppe', 1)
  await friday.getByRole('button', { name: 'Rediger' }).click()
  await friday.getByRole('textbox', { name: 'Porsjoner' }).fill('3')
  await friday.getByRole('button', { name: 'Ferdig' }).click()
  await friday.getByRole('button', { name: 'Oppdater favoritten' }).click()
  await expect.poll(async () => int((await readDoc('favourites/tacosuppe')).servings)).toBe(3)
  const thursday = await readDoc('days/' + (await dayId(page, 3)))
  expect(int(thursday.recipe.mapValue.fields.servings)).toBe(4)
})
