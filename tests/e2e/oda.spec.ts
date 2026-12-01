import { expect, test } from '@playwright/test'
import { MEMBERS, expectTab, openTab, reset, resetFakeBasket, seed, signIn } from './helpers'

test.beforeEach(async () => {
  await reset()
  await seed()
  await resetFakeBasket()
})

// Against the fake Oda (tests/e2e/fake-oda.mjs), whose Basket holds 4 items.
test('a Family Member links Oda from the Oda tab and sees the Basket', async ({ page }) => {
  await signIn(page, MEMBERS[0])
  await openTab(page, 'Oda')
  await page.getByRole('button', { name: 'Koble til Oda' }).click()

  // Back from oda.com, on Oda, with the link gone from the URL.
  await expect(page.getByRole('link', { name: 'Oda: 4 varer i handlekurven' })).toBeVisible()
  await expectTab(page, 'Oda')
  await expect(page).not.toHaveURL(/oda=/)

  // The link stays: Oda shows the Basket next time it opens.
  await page.reload()
  await openTab(page, 'Oda')
  await expect(page.getByRole('link', { name: 'Oda: 4 varer i handlekurven' })).toBeVisible()
})

test("an Oda Link is the Family Member's own", async ({ page, browser }) => {
  await signIn(page, MEMBERS[0])
  await openTab(page, 'Oda')
  await page.getByRole('button', { name: 'Koble til Oda' }).click()
  await expect(page.getByRole('link', { name: 'Oda: 4 varer i handlekurven' })).toBeVisible()

  const other = await (await browser.newContext()).newPage()
  await signIn(other, MEMBERS[1])
  await openTab(other, 'Oda')
  await expect(other.getByRole('button', { name: 'Koble til Oda' })).toBeVisible()
})
