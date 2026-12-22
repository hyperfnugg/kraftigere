import { expect, test, type Page } from '@playwright/test'
import { addWeeks, dateId, isoWeekId } from '../../src/dates'
import { MEMBERS, addEntry, dishes, entry, expectTab, linkOda, listDocs, openMiddag, openTab, plus, reset, resetFakeBasket, seed, signIn, writeDoc } from './helpers'

test.beforeEach(async () => {
  await reset()
  await seed()
  await resetFakeBasket()
})

// openMiddag's clock stands still on this week's Monday, the day of the stub's Fiskesuppe.
const monday = () => {
  const d = new Date()
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return d
}
const recipeUrl = () => `/meals/${dateId(monday())}`
const recipe = (page: Page) => page.getByRole('dialog', { name: 'Fiskesuppe' })
const iverksett = (page: Page) => page.getByRole('dialog', { name: 'Iverksett', exact: true })
const menu = (page: Page) => recipe(page).getByRole('button', { name: 'Meny' })
const openRecipe = (page: Page) => dishes(page).getByRole('button', { name: 'Fiskesuppe' }).click()
const at = (page: Page, path: string) => expect(page).toHaveURL((url) => url.pathname + url.search === path)

// An Entry on Groceries for Monday's dish, as after Iverksett.
const putDish = () =>
  writeDoc('entries/lok', {
    text: { stringValue: 'løk' },
    kind: { stringValue: 'groceries' },
    ware: { stringValue: 'lok' },
    checked: { booleanValue: false },
    createdAt: { timestampValue: '2026-11-04T08:00:00Z' },
    dishes: {
      arrayValue: {
        values: [
          {
            mapValue: {
              fields: {
                date: { stringValue: dateId(monday()) },
                course: { stringValue: 'Fiskesuppe' },
                grams: { integerValue: '200' },
                pieces: { nullValue: null },
              },
            },
          },
        ],
      },
    },
  })

test('each tab has a URL, Back and Forward move between them, and a reload stays', async ({ page }) => {
  await signIn(page, MEMBERS[0])
  await at(page, '/')
  await openTab(page, 'Handling')
  await at(page, '/handling')
  await openTab(page, 'Middag')
  await at(page, '/meals')
  // Tapping the tab that's open adds no Back step.
  await openTab(page, 'Middag')
  await openTab(page, 'Oda')
  await at(page, '/oda')
  await page.reload()
  await expectTab(page, 'Oda')

  await page.goBack()
  await expectTab(page, 'Middag')
  await page.goBack()
  await expectTab(page, 'Handling')
  await page.goBack()
  await expectTab(page, 'Hjem')
  await page.goForward()
  await expectTab(page, 'Handling')
})

test('flipping through weeks changes the URL without Back steps', async ({ page }) => {
  await openMiddag(page)
  await page.getByRole('button', { name: 'Neste uke' }).click()
  const next = addWeeks(isoWeekId(monday()), 1)
  await at(page, `/meals/${next}`)
  await page.reload()
  await expect(page.getByRole('heading', { name: new RegExp(`^Uke ${Number(next.split('-W')[1])} `) })).toBeVisible()
  await page.goBack()
  await expectTab(page, 'Hjem')
})

test('Back from a Recipe opened on Handling is Handling, and ‹ Meny its Menu', async ({ page }) => {
  await openMiddag(page, { recipes: true })
  await putDish()
  await openTab(page, 'Handling')
  const open = async () => {
    await entry(page, 'løk').getByRole('button', { name: 'Fra middag' }).click()
    await page.getByRole('dialog', { name: 'løk fra middag' }).getByRole('button', { name: 'Fiskesuppe' }).click()
    await expect(recipe(page)).toBeVisible()
    await at(page, recipeUrl())
  }
  await open()
  await page.goBack()
  await expectTab(page, 'Handling')
  await expect(page.getByRole('dialog')).toHaveCount(0)

  // Back also closes the Dialog itself.
  await entry(page, 'løk').getByRole('button', { name: 'Fra middag' }).click()
  await expect(page.getByRole('dialog', { name: 'løk fra middag' })).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expectTab(page, 'Handling')

  await open()
  await menu(page).click()
  await expect(recipe(page)).toHaveCount(0)
  await at(page, '/meals')
  await page.goBack()
  await expectTab(page, 'Handling')
})

test('Middag opens where it was left, tapped again opens this week, and Back returns to the Recipe', async ({ page }) => {
  await openMiddag(page, { recipes: true })
  await openRecipe(page)
  await at(page, recipeUrl())
  await page.reload()
  await expect(recipe(page)).toBeVisible()

  await openTab(page, 'Handling')
  await openTab(page, 'Middag')
  await expect(recipe(page)).toBeVisible()
  await at(page, recipeUrl())
  await page.goBack()
  await expectTab(page, 'Handling')
  await page.goForward()
  await expect(recipe(page)).toBeVisible()

  await openTab(page, 'Middag')
  await expect(recipe(page)).toHaveCount(0)
  await at(page, '/meals')
  await page.goBack()
  await expect(recipe(page)).toBeVisible()
  await page.goBack()
  await expectTab(page, 'Handling')
  await page.goBack()
  await expect(recipe(page)).toBeVisible()

  // ‹ Meny to the Menu it came from is going back: one more Back is Hjem, not the Menu again.
  await menu(page).click()
  await at(page, '/meals')
  await page.goBack()
  await expectTab(page, 'Hjem')
})

test('Back steps out of Iverksett, but not into it once sent', async ({ page }) => {
  await openMiddag(page, { recipes: true })
  await openRecipe(page)
  await recipe(page).getByRole('button', { name: 'Til handlelisten' }).click()
  await expect(iverksett(page)).toBeVisible()
  await page.goBack()
  await expect(iverksett(page)).toHaveCount(0)
  await expect(recipe(page)).toBeVisible()

  await recipe(page).getByRole('button', { name: 'Til handlelisten' }).click()
  await iverksett(page).getByRole('button', { name: 'Til handlelisten' }).click()
  await expect(iverksett(page)).toHaveCount(0)
  await expect(recipe(page)).toHaveCount(0)
  await at(page, '/meals')
  await page.goBack()
  await expect(recipe(page)).toBeVisible()
  await expect(iverksett(page)).toHaveCount(0)
})

test('Back saves the field being edited', async ({ page }) => {
  await openMiddag(page, { recipes: true })
  await openRecipe(page)
  await recipe(page).getByRole('button', { name: 'Rediger' }).click()
  const servings = recipe(page).getByLabel(/porsjoner/i)
  await servings.fill('7')
  await page.goBack()
  await expect(recipe(page)).toHaveCount(0)
  await openRecipe(page)
  await expect(recipe(page).getByText('7 porsjoner')).toBeVisible()
})

test('Back closes the Staples picker, adding what is ticked', async ({ page }) => {
  await signIn(page, MEMBERS[0])
  await addEntry(page, 'Melk')
  await entry(page, 'Melk').getByText('Melk').click()
  await entry(page, 'Melk').getByRole('button', { name: 'Fjern', exact: true }).click()
  await expect(entry(page, 'Melk')).toHaveCount(0)

  await plus(page).click()
  const picker = page.getByRole('dialog', { name: 'Legg til fra basisvarer' })
  await picker.getByRole('checkbox', { name: 'Melk' }).check()
  await page.goBack()
  await expect(picker).toHaveCount(0)
  await expect(entry(page, 'Melk')).toBeVisible()
  await expect.poll(async () => (await listDocs('entries')).length).toBe(1)
})

test('an Oda Order keeps its choices across Back and tabs until the Basket is filled', async ({ page }) => {
  await signIn(page, MEMBERS[0])
  await linkOda(page)
  await at(page, '/oda')
  await openTab(page, 'Hjem')
  await addEntry(page, 'Melk')
  await openTab(page, 'Oda')
  const melk = page.getByRole('checkbox', { name: 'Melk', exact: true })
  const next = page.getByRole('button', { name: 'Neste' })
  const count = page.getByLabel('Antall pakker')
  await expect(page.getByRole('link', { name: /Lettmelk/ })).toBeVisible()
  await melk.check()
  await next.click()
  await page.getByLabel('Flere pakker').click()
  await expect(count).toHaveText('2')

  await page.goBack()
  await expect(melk).toBeChecked()
  await page.goForward()
  await expect(count).toHaveText('2')

  // Oda opens where it was left, and Back steps out of the Pack Counts to step 1.
  await openTab(page, 'Handling')
  await openTab(page, 'Oda')
  await expect(count).toHaveText('2')
  await page.goBack()
  await expect(melk).toBeChecked()
  await next.click()
  await expect(count).toHaveText('2')

  await page.getByRole('button', { name: 'Fyll handlekurven' }).click()
  await expect(page.getByText(/^Handlekurven er fylt/)).toBeVisible()
  await page.goBack()
  await expect(page.getByText(/^Handlekurven er fylt/)).toHaveCount(0)
  await expect(next).toBeDisabled()
  await expect(count).toHaveCount(0)
})

test('Back to Handling finds it scrolled to where it was', async ({ page }) => {
  for (let i = 0; i < 40; i++) {
    await writeDoc(`entries/e${i}`, {
      text: { stringValue: `vare ${i}` },
      kind: { stringValue: 'groceries' },
      ware: { stringValue: `vare-${i}` },
      checked: { booleanValue: false },
      createdAt: { timestampValue: '2026-11-04T08:00:00Z' },
    })
  }
  await signIn(page, MEMBERS[0])
  await openTab(page, 'Handling')
  await expect(page.getByRole('listitem')).toHaveCount(40)
  await page.evaluate(() => window.scrollTo(0, 600))
  await openTab(page, 'Middag')
  await expect(dishes(page).first()).toBeVisible()
  await page.goBack()
  await expectTab(page, 'Handling')
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(600)
})

test('a URL that leads nowhere opens the closest place there is', async ({ page }) => {
  await openMiddag(page)
  // No Recipe yet, a week too far ahead, one before the first stored day, and nonsense.
  for (const [path, to] of [
    [recipeUrl(), '/meals'],
    ['/meals/2099-W20', '/meals'],
    ['/meals/2020-W20', '/meals'],
    ['/meals/taco', '/meals'],
    ['/clearly-not-present', '/'],
  ]) {
    await page.goto(path)
    await at(page, to)
    await expectTab(page, to === '/' ? 'Hjem' : 'Middag')
  }
})

test('a URL opened signed out is there after signing in', async ({ page }) => {
  await page.goto('/handling')
  await expect(page.getByRole('button', { name: 'Logg inn med Google' })).toBeVisible()
  await at(page, '/handling')
})
