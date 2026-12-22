import { expect, test } from '@playwright/test'
import {
  MEMBERS,
  OUTSIDER,
  addEntry,
  completeGooglePopup,
  entry,
  expectTab,
  openTab,
  reset,
  seed,
  setMembers,
  signIn,
} from './helpers'

test.beforeEach(async () => {
  await reset()
  await seed()
})

// The other tests sign in without the popup (signIn in helpers.ts).
test('a Family Member signs in and sees the List', async ({ page }) => {
  await completeGooglePopup(page, MEMBERS[0])
  await expect(page.getByPlaceholder('Hva trenger vi?')).toBeVisible()
})

test("who's signed in and Logg ut are behind the initials in the ⋮ menu", async ({ page }) => {
  await signIn(page, MEMBERS[0])
  await expect(page.getByRole('button', { name: 'Logg ut' })).toHaveCount(0)

  await page.getByRole('button', { name: 'Mer' }).click()
  const account = page.getByRole('button', { name: /^Konto: / })
  await expect(account).toHaveAttribute('aria-expanded', 'false')
  await account.click()
  await expect(page.getByText(MEMBERS[0])).toBeVisible()
  await page.getByRole('button', { name: 'Logg ut' }).click()
  await expect(page.getByRole('button', { name: 'Logg inn med Google' })).toBeVisible()
})

test('the tab open last from behind ⋮ sits beside it in the bar, also after Back and a reload', async ({ page }) => {
  await signIn(page, MEMBERS[0])
  const bar = page.getByRole('navigation')
  await expect(bar.getByRole('button', { name: 'Handling', exact: true })).toBeVisible()

  await openTab(page, 'Oda')
  await expect(bar.getByRole('button', { name: 'Handling', exact: true })).toHaveCount(0)
  await openTab(page, 'Hjem')
  await expect(bar.getByRole('button', { name: 'Oda', exact: true })).toHaveAttribute('aria-pressed', 'false')

  await page.reload()
  await bar.getByRole('button', { name: 'Oda', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Koble til Oda' })).toBeVisible()

  await openTab(page, 'Handling')
  await page.goBack()
  await expectTab(page, 'Oda')
  await expect(bar.getByRole('button', { name: 'Handling', exact: true })).toHaveCount(0)
})

test('a non-member sees the not-authorized screen', async ({ page }) => {
  await completeGooglePopup(page, OUTSIDER)
  await expect(page.getByText('Ingen tilgang')).toBeVisible()
  await expect(page.getByPlaceholder('Hva trenger vi?')).toHaveCount(0)
})

test('a Family Member removed by the Maintainer ends on Not authorized, despite the cached List', async ({ page }) => {
  await signIn(page, MEMBERS[0])
  await addEntry(page, 'milk')
  await setMembers([MEMBERS[1]])
  await page.reload()
  await expect(page.getByText('Ingen tilgang')).toBeVisible()
  await expect(entry(page, 'milk')).toHaveCount(0)
})

test('add on Home, check off and uncheck on Handling, remove on Home', async ({ page }) => {
  await signIn(page, MEMBERS[0])
  await addEntry(page, 'milk')

  await openTab(page, 'Handling')
  const checkbox = entry(page, 'milk').getByRole('checkbox')
  // The checkbox is controlled by Firestore, so it flips after the write, not on click.
  await checkbox.click()
  await expect(checkbox).toBeChecked()
  await checkbox.click()
  await expect(checkbox).not.toBeChecked()

  await openTab(page, 'Hjem')
  await entry(page, 'milk').getByText('milk').click()
  await entry(page, 'milk').getByRole('button', { name: 'Fjern' }).click()
  await expect(entry(page, 'milk')).toHaveCount(0)
})

test('Home removes in two taps and never checks off', async ({ page }) => {
  await signIn(page, MEMBERS[0])
  await addEntry(page, 'milk')
  await expect(entry(page, 'milk').getByRole('button', { name: 'Fjern' })).toHaveCount(0)
  await expect(entry(page, 'milk').getByRole('checkbox')).toHaveCount(0)

  await entry(page, 'milk').getByText('milk').click()
  await expect(entry(page, 'milk').getByRole('button', { name: /kryss/i })).toHaveCount(0)
  await entry(page, 'milk').getByRole('button', { name: 'Fjern' }).click()
  await expect(entry(page, 'milk')).toHaveCount(0)
})

test('Handling folds Checked Entries away under Avkrysset once Handling is left', async ({ page }) => {
  await signIn(page, MEMBERS[0])
  for (const text of ['milk', 'eggs', 'bread']) await addEntry(page, text)
  await openTab(page, 'Handling')
  await entry(page, 'milk').getByRole('checkbox').click()
  await expect(page.getByRole('listitem')).toHaveText(['milk', 'eggs', 'bread'])
  await openTab(page, 'Hjem')
  await openTab(page, 'Handling')
  await expect(page.getByRole('listitem')).toHaveText(['eggs', 'bread'])
  await page.getByText('Avkrysset (1)').click()
  await expect(page.getByRole('listitem')).toHaveText(['eggs', 'bread', 'milk'])
})

test('an Entry added in one browser appears in another', async ({ browser }) => {
  const alice = await (await browser.newContext()).newPage()
  const bob = await (await browser.newContext()).newPage()
  await signIn(alice, MEMBERS[0])
  await signIn(bob, MEMBERS[1])

  await addEntry(alice, 'bread')
  await expect(entry(bob, 'bread')).toBeVisible()
})
