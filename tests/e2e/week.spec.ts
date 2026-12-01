import { expect, test } from '@playwright/test'
import { MEMBERS, dishes, onMonday, openMiddag, openTab, readDoc, reset, seed, signIn, writeDoc } from './helpers'
import { addWeeks, isoWeekId, weekDateIds, weekLabel } from '../../src/dates'

test.beforeEach(async () => {
  await reset()
  await seed()
})

test('Middag opens on this week, › goes to next week only, and ‹ back to the first week with a stored day', async ({
  page,
}) => {
  const thisWeek = isoWeekId(new Date())
  const twoAgo = addWeeks(thisWeek, -2)
  // A day two weeks ago that was "Rester", Without Recipe. Last week has nothing stored.
  await writeDoc(`days/${weekDateIds(twoAgo)[0]}`, {
    dish: { stringValue: 'Rester' },
    dishAt: { timestampValue: new Date().toISOString() },
    withoutRecipe: { booleanValue: true },
  })

  await onMonday(page)
  await signIn(page, MEMBERS[0])
  await openTab(page, 'Middag')
  const next = page.getByRole('button', { name: 'Neste uke' })
  const previous = page.getByRole('button', { name: 'Forrige uke' })
  await expect(page.getByRole('heading', { name: weekLabel(thisWeek) })).toBeVisible()
  await next.click()
  await expect(page.getByRole('heading', { name: weekLabel(addWeeks(thisWeek, 1)) })).toBeVisible()
  await expect(next).toBeDisabled()

  await previous.click()
  await previous.click()
  await expect(page.getByRole('heading', { name: weekLabel(addWeeks(thisWeek, -1)) })).toBeVisible()
  await expect(page.getByText('Ingen middag')).toHaveCount(7)
  await previous.click()
  await expect(page.getByRole('heading', { name: weekLabel(twoAgo) })).toBeVisible()
  await expect(page.getByRole('group', { name: 'Oppskrift Rester' })).toContainText('uten oppskrift')
  await expect(previous).toBeDisabled()
})

test('days before today get no dish, and without a Recipe they are read-only Ingen middag', async ({ page }) => {
  // Wednesday noon: Monday and Tuesday are gone.
  const wednesday = new Date()
  wednesday.setDate(wednesday.getDate() - ((wednesday.getDay() + 6) % 7) + 2)
  wednesday.setHours(12, 0, 0, 0)
  await page.clock.setFixedTime(wednesday)
  await signIn(page, MEMBERS[0])
  await openTab(page, 'Middag')
  // Wednesday to Sunday, Thursday with no dinner.
  await expect(dishes(page)).toHaveText(['Pasta med kjøttsaus', 'Pizza', 'Lammestek', 'Pannekaker'])
  await expect(page.getByText('Ingen middag')).toHaveCount(3)
  await expect(page.getByRole('button', { name: /^(Endre|Lag oppskrift) (mandag|tirsdag)$/ })).toHaveCount(0)
  await page.getByText('Mandag').click()
  await expect(page.getByRole('form')).toHaveCount(0)

  // Lag oppskrifter is for the days from today on.
  await page.getByRole('button', { name: 'Lag oppskrifter' }).click()
  await expect(dishes(page).getByRole('button')).toHaveCount(4)
})

test('Day Notes and Føringer stay after a reload, and each day has its own Day Note', async ({ page }) => {
  await openMiddag(page)
  const note = page.getByRole('textbox', { name: 'Notat' })

  // Enter saves and closes.
  await page.getByRole('button', { name: 'Endre mandag' }).click()
  await note.fill('Gjester.')
  await note.press('Enter')
  await expect(page.getByText('· Gjester.')).toBeVisible()
  await expect(note).toHaveCount(0)

  await page.getByRole('button', { name: 'Føringer' }).click()
  const guidelines = page.getByRole('textbox', { name: 'Føringer' })
  await guidelines.fill('Fredag er taco.')
  await guidelines.blur()

  // Leaving the editor saves and closes too.
  const nextWeek = addWeeks(isoWeekId(new Date()), 1)
  await page.getByRole('button', { name: 'Neste uke' }).click()
  await expect(dishes(page)).toHaveCount(6)
  await page.getByRole('button', { name: 'Endre mandag' }).click()
  await expect(note).toHaveValue('')
  await note.fill('Peter er borte.')
  await page.getByRole('heading', { name: weekLabel(nextWeek) }).click()
  await expect(page.getByText('· Peter er borte.')).toBeVisible()
  await expect(note).toHaveCount(0)
  // Reloading at once can lose a write the app hasn't stored yet.
  await expect
    .poll(async () => (await readDoc(`days/${weekDateIds(nextWeek)[0]}`))?.note?.stringValue)
    .toBe('Peter er borte.')

  await page.reload()
  await openTab(page, 'Middag')
  await expect(page.getByText('· Gjester.')).toBeVisible()
  await page.getByRole('button', { name: 'Føringer' }).click()
  await expect(guidelines).toHaveValue('Fredag er taco.')
  await page.getByRole('button', { name: 'Neste uke' }).click()
  await expect(page.getByText('· Peter er borte.')).toBeVisible()
})
