import { expect, test, type Page } from '@playwright/test'
import { MEMBERS, addEntry, chip, entry, listDocs, names, openTab, readDoc, reset, seed, signIn, writeDoc } from './helpers'

test.beforeEach(async () => {
  await reset()
  await seed()
})

const field = (page: Page) => page.getByRole('textbox', { name: 'Navn', exact: true })
const note = (page: Page) => page.getByRole('textbox', { name: 'Notat' })

async function startRename(page: Page, name: string) {
  await entry(page, name).getByText(name, { exact: true }).click()
  await page.getByRole('button', { name: 'Endre navn' }).click()
  await expect(field(page)).toBeFocused()
  await expect(field(page)).toHaveValue(name)
}

const wareNames = async () => (await listDocs('wares')).map((w: { name: { stringValue: string } }) => w.name.stringValue).toSorted()

test('a change of case keeps one Ware and shows on Home and Handling', async ({ page }) => {
  await signIn(page, MEMBERS[0])
  await addEntry(page, 'melk')
  await startRename(page, 'melk')
  // All selected, so typing replaces it.
  await page.keyboard.type('Melk')
  await page.keyboard.press('Enter')
  await expect(names(page)).toHaveText(['Melk'])
  await expect(names(page).first()).toBeFocused()
  await expect(note(page)).toHaveCount(0)
  await openTab(page, 'Handling')
  await expect(entry(page, 'Melk')).toBeVisible()
  await expect.poll(wareNames).toEqual(['Melk'])
})

test('a new name moves the Ware with its Note, Store Order, Oda Product, count and matches', async ({ page }) => {
  await writeDoc('wares/løk', {
    name: { stringValue: 'løk' },
    addCount: { integerValue: '4' },
    lastAddedAt: { timestampValue: '2026-11-01T12:00:00Z' },
    order: { integerValue: '1500' },
    usuallyAtHome: { booleanValue: true },
    oda: { mapValue: { fields: { id: { integerValue: '7' }, name: { stringValue: 'Gul løk' }, packText: { stringValue: '1 kg' } } } },
  })
  await writeDoc('matches/kepaløk', { wording: { stringValue: 'kepaløk' }, ware: { stringValue: 'løk' } })
  await signIn(page, MEMBERS[0])
  // Once the Ware has loaded: adding before then would give it a new Store Order, which is refused.
  await page.getByPlaceholder('Hva trenger vi?').fill('løk')
  await expect(chip(page, 'løk')).toBeVisible()
  await addEntry(page, 'løk')
  await entry(page, 'løk').getByText('løk').click()
  await note(page).fill('to')
  await note(page).press('Enter')
  await expect.poll(async () => (await readDoc('wares/løk')).addCount.integerValue).toBe('5')
  const before = await readDoc('wares/løk')

  await entry(page, 'løk').getByText('løk · to').click()
  await page.getByRole('button', { name: 'Endre navn' }).click()
  await field(page).fill('løk, gul')
  // A tap outside saves and closes.
  await page.getByPlaceholder('Hva trenger vi?').click()
  await expect(field(page)).toHaveCount(0)
  await expect(note(page)).toHaveCount(0)
  await expect(names(page)).toHaveText(['løk, gul · to'])

  await expect.poll(wareNames).toEqual(['løk, gul'])
  expect(await readDoc('wares/løk, gul')).toEqual({
    ...before,
    name: { stringValue: 'løk, gul' },
    renamedFrom: { stringValue: 'løk' },
  })
  expect((await readDoc('matches/kepaløk')).ware.stringValue).toBe('løk, gul')
  const [moved] = await listDocs('entries')
  expect(moved.ware.stringValue).toBe('løk, gul')
  expect(moved.note.stringValue).toBe('to')
})

test('a name another Ware has is refused, naming it, until another is given', async ({ page }) => {
  await writeDoc('wares/løk, gul', { name: { stringValue: 'Løk, gul' }, addCount: { integerValue: '0' } })
  await signIn(page, MEMBERS[0])
  for (const text of ['ost', 'løk']) await addEntry(page, text)
  await startRename(page, 'løk')
  await field(page).fill('LØK,  gul')
  await field(page).press('Enter')
  const error = page.getByText('Det finnes allerede en vare som heter «Løk, gul»')
  await expect(error).toBeVisible()
  await expect(field(page)).toHaveValue('LØK,  gul')

  // An empty name isn't saved either.
  await field(page).fill(' ')
  await expect(error).toHaveCount(0)
  await field(page).press('Enter')
  await expect(page.getByText('Skriv et navn')).toBeVisible()

  // With a good name, a tap on another Row saves it and opens that one.
  await field(page).fill('purre')
  await entry(page, 'ost').getByText('ost').click()
  await expect(names(page)).toHaveText(['purre', 'ost'])
  await expect(entry(page, 'ost').getByRole('textbox', { name: 'Notat' })).toBeVisible()
  await expect.poll(wareNames).toEqual(['Løk, gul', 'ost', 'purre'])
})

test('a tap outside with a taken name shows why, and another drops the name', async ({ page }) => {
  await writeDoc('wares/purre', { name: { stringValue: 'purre' }, addCount: { integerValue: '0' } })
  await signIn(page, MEMBERS[0])
  for (const text of ['ost', 'løk']) await addEntry(page, text)
  await startRename(page, 'løk')
  await field(page).fill('purre')
  const outside = page.getByPlaceholder('Hva trenger vi?')
  await outside.click()
  await expect(page.getByText('Det finnes allerede en vare som heter «purre»')).toBeVisible()
  await expect(field(page)).toHaveValue('purre')
  await outside.click()
  await expect(field(page)).toHaveCount(0)
  await expect(note(page)).toHaveCount(0)
  await expect(names(page)).toHaveText(['løk', 'ost'])

  // On another Row, the second tap opens that one.
  await startRename(page, 'løk')
  await field(page).fill('purre')
  await entry(page, 'ost').getByText('ost').click()
  await expect(field(page)).toHaveValue('purre')
  await entry(page, 'ost').getByText('ost').click()
  await expect(entry(page, 'ost').getByRole('textbox', { name: 'Notat' })).toBeVisible()
  await expect(note(page)).toHaveCount(1)
  expect(await wareNames()).toEqual(['løk', 'ost', 'purre'])
})

test('a Ware not yet on the server is saved before it is renamed', async ({ page, context }) => {
  await signIn(page, MEMBERS[0])
  await context.setOffline(true)
  await addEntry(page, 'løk')
  await startRename(page, 'løk')
  await field(page).fill('purre')
  await context.setOffline(false)
  await expect(page.getByText('Frakoblet')).toHaveCount(0)
  await field(page).press('Enter')
  await expect(names(page)).toHaveText(['purre'])
  await expect.poll(wareNames).toEqual(['purre'])
})

test('a tap on another tab saves the new name', async ({ page }) => {
  await signIn(page, MEMBERS[0])
  await addEntry(page, 'løk')
  await startRename(page, 'løk')
  await field(page).fill('purre')
  await page.getByRole('button', { name: 'Handling', exact: true }).click()
  await expect(entry(page, 'purre')).toBeVisible()
})

test('Esc puts the old name back and leaves the Row open, and again closes it', async ({ page }) => {
  await signIn(page, MEMBERS[0])
  await addEntry(page, 'løk')
  await startRename(page, 'løk')
  await field(page).fill('purre')
  await field(page).press('Escape')
  await expect(field(page)).toHaveCount(0)
  await expect(note(page)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Endre navn' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(note(page)).toHaveCount(0)
  await expect(names(page)).toHaveText(['løk'])
  expect(await wareNames()).toEqual(['løk'])
})

test('offline, a new name is refused and a new spelling is saved later', async ({ page, context }) => {
  await signIn(page, MEMBERS[0])
  await addEntry(page, 'løk')
  await expect.poll(wareNames).toEqual(['løk'])
  await context.setOffline(true)
  await startRename(page, 'løk')
  await field(page).fill('purre')
  await field(page).press('Enter')
  await expect(page.getByText('Et nytt navn trenger nett')).toBeVisible()
  await field(page).fill('Løk')
  await field(page).press('Enter')
  await expect(names(page)).toHaveText(['Løk'])
  await context.setOffline(false)
  await expect.poll(wareNames).toEqual(['Løk'])
})
