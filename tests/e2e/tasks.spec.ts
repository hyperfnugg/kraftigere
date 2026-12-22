import { expect, test, type Page } from '@playwright/test'
import { MEMBERS, addEntry, chip, entry, listDocs, names, openTab, readDoc, reset, seed, signIn } from './helpers'

test.beforeEach(async () => {
  await reset()
  await seed()
})

const field = (page: Page) => page.getByPlaceholder('Hva trenger vi?')
const kindButton = (page: Page, text: string, kind: string) => entry(page, text).getByRole('button', { name: kind, exact: true })
const filter = (page: Page, kind: string) => page.getByRole('button', { name: kind, exact: true })
// A Ware, or null if there is none.
const wareDoc = (id: string) => readDoc(`wares/${encodeURIComponent(id)}`).catch(() => null)
// The kind of each Entry with this text.
const kinds = async (text: string) =>
  (await listDocs('entries'))
    .filter((e: { text: { stringValue: string } }) => e.text.stringValue === text)
    .map((e: { kind: { stringValue: string } }) => e.kind.stringValue)

test('new text moved to Fiks loses its Ware, is checked off on Handling, and goes straight to Fiks next time', async ({ page }) => {
  await signIn(page, MEMBERS[0])
  await addEntry(page, 'rense sluk')
  await expect.poll(() => wareDoc('rense sluk')).not.toBeNull()

  // New text offers the categories; moving keeps the Row in place, offering the others.
  await kindButton(page, 'rense sluk', 'Fiks').click()
  await expect(kindButton(page, 'rense sluk', 'Varer')).toBeVisible()
  await expect(kindButton(page, 'rense sluk', 'Fiks')).toHaveCount(0)
  await expect(entry(page, 'rense sluk')).toHaveClass(/bg-chore-pale/)
  await expect.poll(() => kinds('rense sluk')).toEqual(['chore'])
  // The Ware its add created is gone, so it's no Staple and never in an Oda Order.
  await expect.poll(() => wareDoc('rense sluk')).toBeNull()

  // Handling opens on Varer, where Tasks aren't; Fiks has it, checked off with one tap.
  await openTab(page, 'Handling')
  await expect(filter(page, 'Varer')).toHaveAttribute('aria-pressed', 'true')
  await expect(entry(page, 'rense sluk')).toHaveCount(0)
  await filter(page, 'Fiks').click()
  await entry(page, 'rense sluk').getByRole('checkbox').click()
  await expect(entry(page, 'rense sluk').getByRole('checkbox')).toBeChecked()

  // A Task isn't on Home once it's left. Typed again, it's suggested as a Chore, and goes to
  // Fiks without buttons, replacing the checked one.
  await openTab(page, 'Hjem')
  await expect(entry(page, 'rense sluk')).toHaveCount(0)
  await field(page).fill('rense')
  await expect(chip(page, 'rense sluk')).toHaveClass(/bg-chore-pale/)
  await field(page).press('Enter')
  await expect(names(page)).toHaveText(['rense sluk'])
  await expect(entry(page, 'rense sluk').getByRole('button', { name: /^(Varer|Fiks|Admin)$/ })).toHaveCount(0)
  await expect.poll(() => kinds('rense sluk')).toEqual(['chore'])
  expect(await wareDoc('rense sluk')).toBeNull()
})

test('a Task added again while waiting goes on top, closed, and the field keeps focus', async ({ page }) => {
  await signIn(page, MEMBERS[0])
  await addEntry(page, 'betale strøm')
  await kindButton(page, 'betale strøm', 'Admin').click()
  await expect.poll(() => kinds('betale strøm')).toEqual(['admin'])
  await addEntry(page, 'melk')
  await expect(names(page)).toHaveText(['melk', 'betale strøm'])

  await field(page).fill('betale strøm')
  await field(page).press('Enter')
  await expect(names(page)).toHaveText(['betale strøm', 'melk'])
  await expect(page.getByRole('textbox', { name: 'Notat' })).toHaveCount(0)
  await expect(field(page)).toBeFocused()
  await expect.poll(() => kinds('betale strøm')).toEqual(['admin'])
})

test('an opened Row moves to another category and back to Varer, staying in place', async ({ page }) => {
  await signIn(page, MEMBERS[0])
  for (const text of ['ost', 'vaske bil', 'brød']) await addEntry(page, text)
  await openTab(page, 'Handling')
  await openTab(page, 'Hjem')
  await expect(names(page)).toHaveText(['brød', 'ost', 'vaske bil'])

  // Known now, so its Row offers nothing until opened.
  await entry(page, 'vaske bil').getByText('vaske bil').click()
  await kindButton(page, 'vaske bil', 'Fiks').click()
  await expect.poll(() => kinds('vaske bil')).toEqual(['chore'])
  await expect(names(page)).toHaveText(['brød', 'ost', 'vaske bil'])
  // A known Ware moved from its opened Row keeps its Ware.
  expect(await wareDoc('vaske bil')).not.toBeNull()

  await kindButton(page, 'vaske bil', 'Varer').click()
  await expect.poll(() => kinds('vaske bil')).toEqual(['groceries'])
  await expect(names(page)).toHaveText(['brød', 'ost', 'vaske bil'])
  await expect.poll(async () => (await wareDoc('vaske bil'))?.addCount.integerValue).toBe('2')
})

test('Handling filters by category, and shows everything grouped when none is chosen', async ({ page }) => {
  await signIn(page, MEMBERS[0])
  for (const [text, kind] of [
    ['male gjerde', 'Fiks'],
    ['søke barnehage', 'Admin'],
  ]) {
    await addEntry(page, text)
    await kindButton(page, text, kind).click()
  }
  await addEntry(page, 'melk')

  await openTab(page, 'Handling')
  await expect(page.getByRole('listitem')).toHaveCount(1)
  await expect(entry(page, 'melk')).toBeVisible()
  await filter(page, 'Admin').click()
  await expect(page.getByRole('listitem')).toHaveText(['søke barnehage'])
  await expect(entry(page, 'søke barnehage')).toHaveClass(/bg-admin-pale/)

  // The chosen one again: everything, under a heading per category.
  await filter(page, 'Admin').click()
  await expect(filter(page, 'Admin')).toHaveAttribute('aria-pressed', 'false')
  await expect(page.getByRole('heading')).toHaveText(['Varer', 'Fiks', 'Admin'])
  await expect(page.getByRole('listitem')).toHaveText(['melk', 'male gjerde', 'søke barnehage'])

  // Kept while another tab is open.
  await openTab(page, 'Hjem')
  await openTab(page, 'Handling')
  await expect(page.getByRole('heading')).toHaveText(['Varer', 'Fiks', 'Admin'])
})

test('known text adds as before, with no buttons', async ({ page }) => {
  await signIn(page, MEMBERS[0])
  await addEntry(page, 'melk')
  await openTab(page, 'Handling')
  await entry(page, 'melk').getByRole('checkbox').click()
  await openTab(page, 'Hjem')
  await addEntry(page, 'melk')
  await expect(entry(page, 'melk').getByRole('button', { name: /^(Varer|Fiks|Admin)$/ })).toHaveCount(0)
  await expect.poll(() => kinds('melk')).toEqual(['groceries'])
})
