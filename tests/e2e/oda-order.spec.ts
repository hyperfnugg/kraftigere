import { expect, test, type Page } from '@playwright/test'
import { MEMBERS, addEntry, entry, fakeBasket, linkOda, listDocs, openTab, readDoc, reset, resetFakeBasket, seed, signIn, writeDoc } from './helpers'

test.beforeEach(async () => {
  await reset()
  await seed()
  await resetFakeBasket()
})

// Against the fake Oda (tests/e2e/fake-oda.mjs): its Basket starts as 3 × 430 and 1 × 7, its
// search finds the same 7 products for every name but "ukjent", and 61999 is Off Sale.
const START = { 430: 3, 7: 1 }
const tick = (page: Page, name: string) => page.getByRole('checkbox', { name, exact: true })
// The Oda search's results, not Hjem's chips.
const results = (page: Page) => page.locator('[role=listbox]:not([aria-label="Forslag"])').getByRole('option')
const next = (page: Page) => page.getByRole('button', { name: 'Neste' })
const fill = (page: Page) => page.getByRole('button', { name: 'Fyll handlekurven' })
const handover = (page: Page) => page.getByText('Handlekurven er fylt. Neste steg er ditt: bestill på oda.com.')
const product = (page: Page, name: string) => page.getByRole('listitem').filter({ has: page.getByRole('link', { name }) })
const count = (page: Page, name: string) => product(page, name).getByLabel('Antall pakker')
const MELK = 'Tine Lettmelk 1% fett · 1% fett, 1 l'
const SMOR = 'TINE Ekte smør · 250 g'

// Whether the Entry with this text is checked off.
const checked = async (text: string) =>
  (await listDocs('entries')).find((e: { text: { stringValue: string } }) => e.text.stringValue === text)?.checked.booleanValue

const str = (stringValue: string) => ({ stringValue })
const int = (n: number) => ({ integerValue: String(n) })

// A Ware with this Oda Product and a waiting Entry for it.
async function put(name: string, oda: { id: number; name: string; packText: string }) {
  const id = name.toLowerCase()
  await writeDoc(`wares/${id}`, {
    name: str(name),
    addCount: int(1),
    oda: { mapValue: { fields: { id: int(oda.id), name: str(oda.name), packText: str(oda.packText) } } },
  })
  await writeDoc(`entries/${id}`, { kind: str('groceries'), text: str(name), ware: str(id), checked: { booleanValue: false }, createdAt: { timestampValue: '2026-11-04T08:00:00Z' } })
}

// Adds the Entries on Home, giving Smør its Oda Product there, then links Oda.
async function start(page: Page, names: string[]) {
  await signIn(page, MEMBERS[0])
  await linkOda(page)
  await openTab(page, 'Hjem')
  for (const name of names) await addEntry(page, name)
  if (names.includes('Smør')) {
    await entry(page, 'Smør').getByText('Smør').click()
    await page.getByRole('button', { name: 'Velg Oda-produkt' }).click()
    await results(page).filter({ hasText: /^TINE Ekte smør · 250 g/ }).click()
    await expect(page.getByRole('link', { name: SMOR })).toBeVisible()
  }
  await openTab(page, 'Oda')
}

test('an Oda Order goes from Oda Products to Pack Counts to filling, and hands over to oda.com', async ({ page }) => {
  await start(page, ['Melk', 'Smør', 'Sokker', 'Ukjent'])
  await expect(page.getByRole('link', { name: 'Oda: 4 varer i handlekurven' })).toBeVisible()

  // Wares without an Oda Product come first, each with the first available search hit suggested,
  // unticked. Smør, bought before, is ticked.
  const fresh = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Nye varer' }) })
  const known = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Tidligere kjøpte varer' }) })
  await expect(fresh.getByRole('checkbox')).toHaveCount(3)
  await expect(page.getByRole('link', { name: MELK })).toHaveCount(2)
  await expect(page.getByRole('link', { name: MELK }).first()).toHaveAttribute('href', 'https://oda.com/no/products/430/')
  await expect(fresh.getByRole('button', { name: 'Velg Oda-produkt' })).toBeVisible()
  await expect(tick(page, 'Melk')).not.toBeChecked()
  await expect(known.getByRole('link', { name: SMOR })).toBeVisible()
  await expect(tick(page, 'Smør')).toBeChecked()

  // Sokker is never from Oda: it folds away at the bottom, saved at once.
  await page.getByRole('listitem').filter({ has: tick(page, 'Sokker') }).getByRole('button', { name: 'Bytt Oda-produkt' }).click()
  await expect(page.getByRole('combobox', { name: 'Søk på Oda' })).toHaveValue('Sokker')
  await results(page).filter({ hasText: 'Aldri fra Oda' }).click()
  await expect(page.getByRole('button', { name: 'Utenfor Oda (1)' })).toBeVisible()
  await expect(tick(page, 'Sokker')).toBeHidden()
  await expect.poll(async () => (await readDoc('wares/sokker')).neverOda).toEqual({ booleanValue: true })

  // Every ticked Entry needs an Oda Product.
  await tick(page, 'Melk').check()
  await tick(page, 'Ukjent').check()
  await next(page).click()
  await expect(page.getByText('Alle varer må ha et Oda-produkt')).toBeVisible()

  // Neste saves the suggestion on Melk, and the Pack Counts start at one pack each.
  await tick(page, 'Ukjent').uncheck()
  await next(page).click()
  await expect(fill(page)).toBeVisible()
  await expect.poll(async () => (await readDoc('wares/melk')).oda?.mapValue.fields.id).toEqual({ integerValue: '430' })
  expect((await readDoc('wares/ukjent')).oda).toBeUndefined()
  await expect(count(page, MELK)).toHaveText('1')
  await expect(count(page, SMOR)).toHaveText('1')
  await product(page, SMOR).getByLabel('Flere pakker').click()
  await expect(count(page, SMOR)).toHaveText('2')
  // Nothing reaches the Basket before filling.
  expect(await fakeBasket()).toEqual(START)

  // Filling puts the packs in beside what was there, checks the Entries off, and hands over.
  await fill(page).click()
  await expect(handover(page)).toBeVisible()
  await expect(page.getByRole('link', { name: 'Gå til handlekurven' })).toHaveAttribute('href', 'https://oda.com/no/cart/')
  await expect.poll(fakeBasket).toEqual({ 430: 4, 7: 1, 125: 2 })
  expect(await checked('Melk')).toBe(true)
  expect(await checked('Smør')).toBe(true)
  expect(await checked('Ukjent')).toBe(false)
  for (const e of await listDocs('entries')) expect(e.basket).toBeUndefined()

  // Ferdig starts a new Oda Order with what's left.
  await page.getByRole('button', { name: 'Ferdig' }).click()
  await expect(tick(page, 'Ukjent')).toBeVisible()
  await expect(tick(page, 'Melk')).toBeHidden()
  await expect(page.getByRole('link', { name: 'Oda: 7 varer i handlekurven' })).toBeVisible()
})

test('Tilbake keeps the counts, and a count of 0 puts nothing in but still checks off', async ({ page }) => {
  await start(page, ['Melk', 'Smør'])
  await tick(page, 'Melk').check()
  await next(page).click()

  await product(page, SMOR).getByLabel('Færre pakker').click()
  await expect(count(page, SMOR)).toHaveText('0')
  await expect(product(page, SMOR).getByLabel('Færre pakker')).toBeDisabled()
  await page.getByRole('button', { name: 'Tilbake' }).click()
  await expect(tick(page, 'Melk')).toBeChecked()
  await next(page).click()
  await expect(count(page, SMOR)).toHaveText('0')

  await fill(page).click()
  await expect(handover(page)).toBeVisible()
  await expect.poll(fakeBasket).toEqual({ 430: 4, 7: 1 })
  expect(await checked('Smør')).toBe(true)
})

test('an Off Sale product undoes the fill, and the Ware chooses again', async ({ page }) => {
  await signIn(page, MEMBERS[0])
  await linkOda(page)
  await put('Brokkoli', { id: 61999, name: 'Brokkoli Norge', packText: '350 g' })
  await put('Smør', { id: 125, name: 'TINE Ekte smør', packText: '250 g' })
  await openTab(page, 'Hjem')
  await openTab(page, 'Oda')
  await next(page).click()
  await product(page, SMOR).getByLabel('Flere pakker').click()
  await fill(page).click()

  // Back on the Oda Products, with nothing filled or checked off, and Brokkoli without one.
  await expect(page.getByText('Ikke lenger tilgjengelig på Oda: Brokkoli. Velg et nytt Oda-produkt. Handlekurven er ikke endret.')).toBeVisible()
  await expect(next(page)).toBeVisible()
  await expect.poll(fakeBasket).toEqual(START)
  expect(await checked('Brokkoli')).toBe(false)
  expect(await checked('Smør')).toBe(false)
  expect((await readDoc('wares/brokkoli')).oda).toBeUndefined()

  // Nye varer holds only Brokkoli, still ticked, with a suggestion. Smør keeps its count.
  const fresh = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Nye varer' }) })
  await expect(fresh.getByRole('checkbox')).toHaveCount(1)
  await expect(tick(page, 'Brokkoli')).toBeChecked()
  await expect(fresh.getByRole('link', { name: MELK })).toBeVisible()
  await next(page).click()
  await expect(count(page, SMOR)).toHaveText('2')
  await fill(page).click()
  await expect(handover(page)).toBeVisible()
  await expect.poll(fakeBasket).toEqual({ 430: 4, 7: 1, 125: 2 })
  expect(await checked('Brokkoli')).toBe(true)
})

test('Groceries stays open during an Oda Order, and an Entry checked off elsewhere leaves it', async ({ page, browser }) => {
  await start(page, ['Melk', 'Smør'])
  await tick(page, 'Melk').check()
  await next(page).click()
  await expect(count(page, SMOR)).toHaveText('1')

  const other = await (await browser.newContext()).newPage()
  await signIn(other, MEMBERS[1])
  await expect(other.getByPlaceholder('Hva trenger vi?')).toBeVisible()
  await openTab(other, 'Handling')
  await tick(other, 'Smør').click()
  await expect.poll(() => checked('Smør')).toBe(true)

  await expect(product(page, SMOR)).toBeHidden()
  await fill(page).click()
  await expect(handover(page)).toBeVisible()
  await expect.poll(fakeBasket).toEqual({ 430: 4, 7: 1 })
})

test('the Oda Order keeps its step while other tabs are open', async ({ page }) => {
  await start(page, ['Melk', 'Smør'])
  await next(page).click()
  await product(page, SMOR).getByLabel('Flere pakker').click()
  await openTab(page, 'Hjem')
  await openTab(page, 'Oda')
  await expect(count(page, SMOR)).toHaveText('2')
})

test('Koble fra Oda in the menu forgets only this Family Member’s Oda Link', async ({ page }) => {
  await signIn(page, MEMBERS[0])
  await linkOda(page)
  await page.getByRole('button', { name: 'Mer' }).click()
  await page.getByRole('button', { name: /^Konto: / }).click()
  await page.getByRole('button', { name: 'Koble fra Oda' }).click()
  await expect(page.getByRole('button', { name: 'Koble fra Oda' })).toBeHidden()
  await page.getByRole('menuitem', { name: 'Oda' }).click()
  await expect(page.getByRole('button', { name: 'Koble til Oda' })).toBeVisible()
})
