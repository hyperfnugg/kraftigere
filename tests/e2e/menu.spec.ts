import { expect, test, type Page } from '@playwright/test'
import { dishes, openMiddag, openTab, reset, seed } from './helpers'

test.beforeEach(async () => {
  await reset()
  await seed()
})

const dish = (page: Page, name: string) => page.getByRole('group', { name: `Oppskrift ${name}`, exact: true })
// A dish's name is a button once it has a Recipe.
const withRecipe = (page: Page) => dishes(page).getByRole('button')
const editor = (page: Page, day: string) => page.getByRole('form', { name: `Endre ${day}` })
const meal = (page: Page) => page.getByRole('textbox', { name: 'Middag' })
// A tap outside the editor, which saves and closes it.
const tapOutside = (page: Page) => page.getByRole('heading').first().click()

test('Middag gives each day from today on a dish, and Lag oppskrifter makes a Recipe for each', async ({ page }) => {
  await openMiddag(page)
  await expect(dishes(page)).toHaveText(['Fiskesuppe', 'Taco', 'Pasta med kjøttsaus', 'Pizza', 'Lammestek', 'Pannekaker'])
  // The stub gives Thursday no dinner, which is Without Recipe.
  await expect(page.getByText('Ingen middag')).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Lag oppskrift torsdag' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Lag oppskrift mandag' })).toBeVisible()
  await expect(withRecipe(page)).toHaveCount(0)
  // The week's one action is its next step.
  await expect(page.getByRole('button', { name: 'Iverksett', exact: true })).toHaveCount(0)

  await page.getByRole('button', { name: 'Lag oppskrifter' }).click()
  await expect(withRecipe(page)).toHaveCount(6)
  await expect(page.getByRole('button', { name: 'Lag oppskrifter' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Iverksett', exact: true })).toBeEnabled()
  await expect(page.getByRole('button', { name: 'Iverksett mandag' })).toBeEnabled()

  await page.getByRole('button', { name: 'Neste uke' }).click()
  await expect(dishes(page)).toHaveCount(6)
  await expect(page.getByRole('button', { name: 'Lag oppskrifter' })).toBeEnabled()
})

test("a day's editor opens on its dish, selected, typing replaces it, and ↻ asks for another", async ({ page }) => {
  await openMiddag(page)
  await page.getByRole('button', { name: 'Endre tirsdag' }).click()
  await expect(meal(page)).toBeFocused()
  expect(await meal(page).evaluate((i: HTMLInputElement) => [i.selectionStart, i.selectionEnd])).toEqual([0, 4])
  await page.keyboard.type('Fiskegrateng')
  await page.keyboard.press('Enter')
  await expect(dish(page, 'Fiskegrateng')).toBeVisible()
  await expect(dish(page, 'Taco')).toHaveCount(0)

  // The stub puts the instruction in the dish. The editor stays open, and a tap outside closes it.
  await page.getByRole('button', { name: 'Endre onsdag' }).click()
  await editor(page, 'onsdag').getByRole('button', { name: 'Ny middag onsdag' }).click()
  const another = 'Stub: Lag en annen middag for onsdag enn den som står der, ut fra notatet for dagen.'
  await expect(meal(page)).toHaveValue(another)
  await expect(editor(page, 'onsdag')).toBeVisible()
  await tapOutside(page)
  await expect(editor(page, 'onsdag')).toHaveCount(0)
  await expect(dish(page, another)).toBeVisible()

  // Clearing a dish is no dinner: Without Recipe.
  await page.getByRole('button', { name: 'Endre fredag' }).click()
  await meal(page).fill('')
  await meal(page).press('Enter')
  await expect(page.getByText('Ingen middag')).toHaveCount(2)
  await page.getByRole('button', { name: 'Endre fredag' }).click()
  await expect(page.getByRole('checkbox', { name: 'Uten oppskrift' })).toBeChecked()
  await expect(page.getByRole('button', { name: 'Ny middag fredag' })).toHaveCount(0)
  await tapOutside(page)

  await page.reload()
  await openTab(page, 'Middag')
  await expect(dish(page, 'Fiskegrateng')).toBeVisible()
})

test("the editor's Lag oppskrift saves the dish as typed and makes its Recipe", async ({ page }) => {
  await openMiddag(page)
  await page.getByRole('button', { name: 'Endre onsdag' }).click()
  await page.keyboard.type('Fiskegrateng')
  await editor(page, 'onsdag').getByRole('button', { name: 'Lag oppskrift' }).click()
  await expect(editor(page, 'onsdag')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Fiskegrateng', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Iverksett onsdag' })).toBeVisible()
})

test('a Recipe Locks its day, keeping its dish and Note, until Nullstill dag', async ({ page }) => {
  await openMiddag(page)
  await page.getByRole('button', { name: 'Lag oppskrift tirsdag' }).click()
  await expect(page.getByRole('button', { name: 'Taco', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Iverksett tirsdag' })).toBeVisible()
  // Its Recipe is made, but the other days still want theirs.
  await expect(page.getByRole('button', { name: 'Lag oppskrifter' })).toBeVisible()

  await page.getByRole('button', { name: 'Endre tirsdag' }).click()
  await expect(meal(page)).toHaveAttribute('readonly')
  await expect(page.getByRole('textbox', { name: 'Notat' })).toHaveAttribute('readonly')
  await expect(page.getByRole('button', { name: 'Ny middag tirsdag' })).toHaveCount(0)
  await tapOutside(page)

  await page.getByRole('button', { name: 'Taco', exact: true }).click()
  const view = page.getByRole('dialog', { name: 'Taco' })
  page.once('dialog', (d) => d.accept())
  await view.getByRole('button', { name: 'Nullstill dag' }).click()
  await expect(view).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Taco', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Lag oppskrift tirsdag' })).toBeVisible()
  await page.getByRole('button', { name: 'Endre tirsdag' }).click()
  await expect(meal(page)).not.toHaveAttribute('readonly')
})

test('Uten oppskrift hides a Recipe, the dish can then change, and unmarking brings the Recipe back', async ({
  page,
}) => {
  await openMiddag(page, { recipes: true })
  await page.getByRole('button', { name: 'Endre tirsdag' }).click()
  // A Locked day's editor starts on the one thing to change there.
  await expect(page.getByRole('checkbox', { name: 'Uten oppskrift' })).toBeFocused()
  await page.getByRole('checkbox', { name: 'Uten oppskrift' }).check()
  await tapOutside(page)
  await expect(dish(page, 'Taco')).toContainText('uten oppskrift')
  await expect(page.getByRole('button', { name: 'Taco', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Iverksett tirsdag' })).toHaveCount(0)

  await page.getByRole('button', { name: 'Endre tirsdag' }).click()
  await meal(page).fill('Rester')
  await meal(page).press('Enter')
  await expect(dish(page, 'Rester')).toContainText('uten oppskrift')

  // Back comes the same Recipe, Outdated, since its dish changed.
  await page.getByRole('button', { name: 'Endre tirsdag' }).click()
  await page.getByRole('checkbox', { name: 'Uten oppskrift' }).uncheck()
  await tapOutside(page)
  await expect(page.getByRole('button', { name: 'Rester', exact: true })).toBeVisible()
  await expect(dish(page, 'Rester')).toContainText('utdatert')
  await expect(page.getByRole('button', { name: 'Iverksett tirsdag' })).toBeVisible()
})

test('a Recipe opens full screen from its dish, and hand edits stay', async ({ page }) => {
  await openMiddag(page, { recipes: true })
  await page.getByRole('button', { name: 'Taco', exact: true }).click()
  const view = page.getByRole('dialog', { name: 'Taco' })
  await expect(view.getByRole('heading', { name: 'Taco' })).toBeVisible()
  await view.getByRole('button', { name: 'Rediger' }).click()
  await expect(view.getByRole('textbox', { name: 'Porsjoner' })).toHaveValue('4')
  await expect(view.getByRole('textbox', { name: 'Fremgangsmåte steg 1' })).toHaveValue('Lag taco.')
  const amount = view.getByRole('group', { name: 'Ingrediens løk' }).getByRole('textbox', { name: 'Gram' })
  await amount.fill('350')
  await amount.blur()
  await expect(amount).toHaveValue('350')

  // The stub puts the instruction in the steps.
  await view.getByRole('textbox', { name: 'Endring i oppskriften Taco' }).fill('Mindre salt')
  await view.getByRole('button', { name: 'Endre', exact: true }).click()
  await expect(view.getByRole('textbox', { name: 'Fremgangsmåte steg 1' })).toHaveValue('Stub: Mindre salt')

  await view.getByRole('button', { name: '‹ Meny' }).click()
  await expect(view).toHaveCount(0)

  await page.reload()
  await openTab(page, 'Middag')
  await page.getByRole('button', { name: 'Taco', exact: true }).click()
  await view.getByRole('button', { name: 'Rediger' }).click()
  await expect(amount).toHaveValue('350')
})

test('✎ renames a Recipe and its dish, without making it Outdated', async ({ page }) => {
  await openMiddag(page, { recipes: true })
  await page.getByRole('button', { name: 'Taco', exact: true }).click()
  await page.getByRole('dialog', { name: 'Taco' }).getByRole('button', { name: 'Endre navn' }).click()
  const name = page.getByRole('textbox', { name: 'Navn' })
  await expect(name).toBeFocused()
  await name.fill('Fredagstaco')
  await name.press('Enter')
  const view = page.getByRole('dialog', { name: 'Fredagstaco' })
  await expect(view.getByRole('heading', { name: 'Fredagstaco' })).toBeVisible()
  await expect(view.getByText('utdatert')).toHaveCount(0)

  await view.getByRole('button', { name: '‹ Meny' }).click()
  await expect(page.getByRole('button', { name: 'Fredagstaco', exact: true })).toBeVisible()
  await expect(dishes(page).getByText('utdatert')).toHaveCount(0)
})

test('a Recipe step is inserted in the middle with its own Ingredients, and a step is removed', async ({ page }) => {
  await openMiddag(page, { recipes: true })
  await page.getByRole('button', { name: 'Taco', exact: true }).click()
  const view = page.getByRole('dialog', { name: 'Taco' })
  const step = (n: number) => view.getByRole('group', { name: `Steg ${n}`, exact: true })
  const text = (n: number) => view.getByRole('textbox', { name: `Fremgangsmåte steg ${n}` })
  await view.getByRole('button', { name: 'Rediger' }).click()
  await expect(view.getByRole('group', { name: /^Steg \d+$/ })).toHaveCount(2)

  await view.getByRole('button', { name: 'Nytt steg etter steg 1' }).click()
  await expect(view.getByRole('group', { name: /^Steg \d+$/ })).toHaveCount(3)
  await expect(text(2)).toHaveValue('')
  await expect(text(3)).toHaveValue('La det hvile.\nServer.')
  await text(2).fill('Hakk hvitløken.')
  await text(2).blur()

  await step(2).getByRole('button', { name: 'Legg til ingrediens' }).click()
  const ingredient = step(2).getByRole('group', { name: 'Ingrediens ny ingrediens' })
  await ingredient.getByRole('textbox', { name: 'Gram' }).fill('10')
  await ingredient.getByRole('textbox', { name: 'Mål' }).fill('2 fedd')
  await ingredient.getByRole('textbox', { name: 'Ingrediens' }).fill('hvitløk')
  await ingredient.getByRole('textbox', { name: 'Ingrediens' }).blur()
  const garlic = step(2).getByRole('group', { name: 'Ingrediens hvitløk' })
  await expect(garlic.getByRole('textbox', { name: 'Mål' })).toHaveValue('2 fedd')

  await view.getByRole('button', { name: 'Fjern steg 3' }).click()
  await expect(view.getByRole('group', { name: /^Steg \d+$/ })).toHaveCount(2)

  await page.reload()
  await openTab(page, 'Middag')
  await page.getByRole('button', { name: 'Taco', exact: true }).click()
  await view.getByRole('button', { name: 'Rediger' }).click()
  await expect(text(2)).toHaveValue('Hakk hvitløken.')
  await expect(garlic.getByRole('textbox', { name: 'Gram' })).toHaveValue('10')
})
