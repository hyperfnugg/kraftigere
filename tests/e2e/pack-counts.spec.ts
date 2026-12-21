import { expect, test, type Page } from '@playwright/test'
import { MEMBERS, failFakeOda, fakeBasket, linkOda, openTab, readDoc, reset, resetFakeBasket, seed, signIn, writeDoc } from './helpers'

test.beforeEach(async () => {
  await reset()
  await seed()
  await resetFakeBasket()
})

// Against the fake Oda (tests/e2e/fake-oda.mjs), whose Basket starts as 3 × 430 and 1 × 7, and the
// Gemini stub, which reads a Pack Size from plain pack text and none from "pose".
const START = { 430: 3, 7: 1 }

const str = (stringValue: string) => ({ stringValue })
const int = (n: number) => ({ integerValue: String(n) })

type Oda = { id: number; packText: string; packGrams?: number }

const dishFields = (grams: number) => ({
  mapValue: { fields: { date: str('2026-11-02'), course: str('Middag'), grams: int(grams), pieces: { nullValue: null } } },
})

// A Ware with this Oda Product, named after the Ware, and a waiting Entry for it with dishes
// needing these grams.
async function put(name: string, oda: Oda, { dishes = [], note }: { dishes?: number[]; note?: string } = {}) {
  const id = name.toLowerCase()
  await writeDoc(`wares/${id}`, {
    name: str(name),
    addCount: int(1),
    oda: {
      mapValue: {
        fields: { id: int(oda.id), name: str(name), packText: str(oda.packText), ...(oda.packGrams && { packGrams: int(oda.packGrams) }) },
      },
    },
  })
  await writeDoc(`entries/${id}`, {
    text: str(name),
    kind: str('groceries'),
    ware: str(id),
    checked: { booleanValue: false },
    createdAt: { timestampValue: '2026-11-04T08:00:00Z' },
    ...(note && { note: str(note) }),
    ...(dishes.length > 0 && { dishes: { arrayValue: { values: dishes.map(dishFields) } } }),
  })
}

const product = (page: Page, name: string) =>
  page.getByRole('listitem').filter({ has: page.getByRole('link', { name: new RegExp(`^${name} · `) }) })
const count = (page: Page, name: string) => product(page, name).getByLabel('Antall pakker')
const more = (page: Page, name: string) => product(page, name).getByLabel('Flere pakker')
const fewer = (page: Page, name: string) => product(page, name).getByLabel('Færre pakker')
const check = (page: Page, name: string) => product(page, name).getByText('Sjekk antall')
const fill = (page: Page) => page.getByRole('button', { name: 'Fyll handlekurven' })
const handover = (page: Page) => page.getByText('Handlekurven er fylt. Neste steg er ditt: bestill på oda.com.')
const packGrams = async (name: string) => {
  const grams = (await readDoc(`wares/${name.toLowerCase()}`)).oda.mapValue.fields.packGrams
  return grams && Number(grams.integerValue ?? grams.doubleValue)
}

// Signed in, with the Oda Link, on the Pack Counts of every Entry put before.
async function counts(page: Page) {
  await signIn(page, MEMBERS[0])
  await linkOda(page)
  await page.getByRole('button', { name: 'Neste' }).click()
  await expect(fill(page)).toBeVisible()
}

test('starting counts come from the dishes, go from 0 to 20, and reach the Basket when filling', async ({ page }) => {
  await put('Pasta', { id: 501, packText: '500 g' }, { dishes: [600, 600] })
  await put('Melk', { id: 502, packText: '1 l' }, { note: 'mye' })
  await counts(page)

  // A Note doesn't change the count, and neither does a Ware with no amounts.
  await expect(count(page, 'Pasta')).toHaveText('3')
  await expect(count(page, 'Melk')).toHaveText('1')
  // The Pack Size read is saved on the Ware.
  await expect.poll(() => packGrams('Pasta')).toBe(500)

  await fewer(page, 'Melk').click()
  await expect(count(page, 'Melk')).toHaveText('0')
  await expect(fewer(page, 'Melk')).toBeDisabled()
  for (let i = 3; i < 20; i++) await more(page, 'Pasta').click()
  await expect(count(page, 'Pasta')).toHaveText('20')
  await expect(more(page, 'Pasta')).toBeDisabled()
  await fewer(page, 'Pasta').click()

  await fill(page).click()
  await expect(handover(page)).toBeVisible()
  await expect.poll(fakeBasket).toEqual({ ...START, 501: 19 })
})

test('Entries on one Oda Product have one count, and their dishes are added up', async ({ page }) => {
  await put('Pasta', { id: 501, packText: '1 kg' }, { dishes: [300] })
  await put('Pastasalat', { id: 501, packText: '1 kg' }, { dishes: [400] })
  await put('Melk', { id: 502, packText: '1 l' })
  await put('Kefir', { id: 502, packText: '1 l' })
  await counts(page)

  // 300 g and 400 g in packs of 1 kg is one pack. Without amounts each Entry adds one.
  await expect(page.getByRole('listitem')).toHaveCount(2)
  await expect(count(page, 'Pasta')).toHaveText('1')
  await expect(count(page, 'Kefir')).toHaveText('2')
  await expect(product(page, 'Kefir').getByText('Melk', { exact: true })).toBeVisible()

  await fewer(page, 'Kefir').click()
  await fill(page).click()
  await expect(handover(page)).toBeVisible()
  await expect.poll(fakeBasket).toEqual({ ...START, 501: 1, 502: 1 })
  for (const name of ['pasta', 'pastasalat', 'melk', 'kefir']) expect((await readDoc(`entries/${name}`)).checked.booleanValue).toBe(true)
})

test('a saved Pack Size is used without reading', async ({ page }) => {
  await put('Pasta', { id: 501, packText: 'pose', packGrams: 500 }, { dishes: [1200] })
  await counts(page)
  await expect(count(page, 'Pasta')).toHaveText('3')
  await expect(check(page, 'Pasta')).toBeHidden()
})

test('a failed read shows "Sjekk antall" and blocks nothing, until the count is set', async ({ page }) => {
  await put('Pasta', { id: 501, packText: 'pose' }, { dishes: [1200] })
  await counts(page)

  await expect(check(page, 'Pasta')).toBeVisible()
  await expect(count(page, 'Pasta')).toHaveText('1')
  await expect(fill(page)).toBeEnabled()
  await more(page, 'Pasta').click()
  await expect(count(page, 'Pasta')).toHaveText('2')
  await expect(check(page, 'Pasta')).toBeHidden()

  await fill(page).click()
  await expect(handover(page)).toBeVisible()
  await expect.poll(fakeBasket).toEqual({ ...START, 501: 2 })
})

test('Oda failing while filling says so, and changes nothing', async ({ page }) => {
  await put('Pasta', { id: 501, packText: '500 g', packGrams: 500 }, { dishes: [1200] })
  await counts(page)
  await failFakeOda(true)

  await fill(page).click()
  await expect(page.getByText('Oda svarer ikke')).toBeVisible()
  await expect(count(page, 'Pasta')).toHaveText('3')
  expect((await readDoc('entries/pasta')).checked.booleanValue).toBe(false)
  expect(await fakeBasket()).toEqual(START)
})

test('a Family Member who has not linked Oda is asked to', async ({ page }) => {
  await put('Pasta', { id: 501, packText: '500 g' })
  await signIn(page, MEMBERS[1])
  await openTab(page, 'Oda')
  await expect(page.getByRole('button', { name: 'Koble til Oda' })).toBeVisible()
})
