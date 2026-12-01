import { expect, test, type Page } from '@playwright/test'
import { dishes, openMiddag, reset, seed } from './helpers'

test.beforeEach(async () => {
  await reset()
  await seed()
})

const outdatedRecipes = (page: Page) => dishes(page).getByText('utdatert')

test('editing Føringer marks every Recipe, beside its dish and its name, and a change from the AI clears it', async ({
  page,
}) => {
  await openMiddag(page, { recipes: true })
  await expect(outdatedRecipes(page)).toHaveCount(0)
  await page.getByRole('button', { name: 'Føringer' }).click()
  const guidelines = page.getByRole('textbox', { name: 'Føringer' })
  await guidelines.fill('Fredag er taco.')
  await guidelines.blur()
  await expect(outdatedRecipes(page)).toHaveCount(6)

  await page.getByRole('button', { name: 'Taco', exact: true }).click()
  const view = page.getByRole('dialog', { name: 'Taco' })
  await expect(view.getByText('utdatert')).toBeVisible()
  await view.getByRole('textbox', { name: 'Endring i oppskriften Taco' }).fill('Mindre salt')
  await view.getByRole('button', { name: 'Endre', exact: true }).click()
  await expect(view.getByText('utdatert')).toHaveCount(0)
  await view.getByRole('button', { name: '‹ Meny' }).click()
  await expect(outdatedRecipes(page)).toHaveCount(5)
})

test('a changed Day Note marks only its own day', async ({ page }) => {
  await openMiddag(page, { recipes: true })
  // A Locked day's Note is read-only, so the Recipe goes first.
  await page.getByRole('button', { name: 'Taco', exact: true }).click()
  page.once('dialog', (d) => d.accept())
  await page.getByRole('dialog', { name: 'Taco' }).getByRole('button', { name: 'Nullstill dag' }).click()
  await page.getByRole('button', { name: 'Lag oppskrift tirsdag' }).click()
  await expect(page.getByRole('button', { name: 'Taco', exact: true })).toBeVisible()
  await expect(outdatedRecipes(page)).toHaveCount(0)

  // Uten oppskrift unlocks it for a moment, so the Note can change, and the Recipe comes back.
  await page.getByRole('button', { name: 'Endre tirsdag' }).click()
  await page.getByRole('checkbox', { name: 'Uten oppskrift' }).check()
  await page.getByRole('heading').first().click()
  await page.getByRole('button', { name: 'Endre tirsdag' }).click()
  await page.getByRole('textbox', { name: 'Notat' }).fill('Gjester.')
  await page.getByRole('checkbox', { name: 'Uten oppskrift' }).uncheck()
  await page.getByRole('heading').first().click()
  await expect(outdatedRecipes(page)).toHaveCount(1)
  await expect(page.getByRole('group', { name: 'Oppskrift Taco', exact: true })).toContainText('utdatert')
})
