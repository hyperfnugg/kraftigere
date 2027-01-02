import { expect, type Page } from '@playwright/test'

import { FIRESTORE_HOST, MEMBERS, PROJECT, signInWithIdp } from '../../scripts/seed.mjs'

export { FIRESTORE_HOST, MEMBERS, OUTSIDER, PROJECT, reset, seed, setMembers } from '../../scripts/seed.mjs'

// Completes the Auth emulator's fake Google popup with a seeded account.
export async function completeGooglePopup(page: Page, email: string) {
  const button = page.getByRole('button', { name: 'Logg inn med Google' })
  await page.goto('./')
  await button.waitFor()
  // About one sign-in in 150, the app never hears of the account picked in the popup, and
  // picking it again doesn't help. Then close the popup and open a new one.
  await expect(async () => {
    // A popup that was closed can still sign in late.
    if (await button.isHidden()) return
    const popupPromise = page.waitForEvent('popup')
    await button.click()
    const popup = await popupPromise
    try {
      // The seeded accounts are listed in the popup. Its click handlers come from an inline
      // script at the end of the page, after scripts and stylesheets from the web, so clicks
      // before DOMContentLoaded are dropped.
      await popup.waitForLoadState('domcontentloaded')
      await popup.getByRole('listitem').filter({ hasText: email }).click({ timeout: 2_000 })
      await expect.poll(() => popup.isClosed(), { timeout: 2_000, intervals: [50] }).toBe(true)
    } finally {
      if (!popup.isClosed()) await popup.close()
    }
  }).toPass({ intervals: [100], timeout: 20_000 })
}

// Signs in without the popup: the Auth emulator signs the seeded account in, and the page
// starts with that user where Firebase Auth keeps it. Firebase looks for a saved user in each of
// its persistences, localStorage among them, as `firebase:authUser:<apiKey>:<appName>` in the
// shape of User.toJSON(), and checks it with the emulator. Only the first load gets it, so a
// sign-out stays signed out after a reload.
export async function signIn(page: Page, email: string) {
  const { localId, idToken, refreshToken, expiresIn, displayName } = await signInWithIdp(email)
  const user = {
    uid: localId,
    email,
    emailVerified: true,
    displayName,
    isAnonymous: false,
    providerData: [{ providerId: 'google.com', uid: email, email, displayName, phoneNumber: null, photoURL: null }],
    stsTokenManager: { refreshToken, accessToken: idToken, expirationTime: Date.now() + Number(expiresIn) * 1_000 },
  }
  await page.addInitScript(
    ([key, value]) => {
      if (window !== window.top || sessionStorage.getItem('e2e-signed-in')) return
      sessionStorage.setItem('e2e-signed-in', '1')
      localStorage.setItem(key, value)
    },
    ['firebase:authUser:demo:[DEFAULT]', JSON.stringify(user)],
  )
  await page.goto('./')
  await expect(page.getByRole('button', { name: 'Mer' })).toBeVisible()
}

// Adding is + beside the field, which adds what's typed: the Staple of that name if there is one.
export async function addEntry(page: Page, text: string) {
  await page.getByPlaceholder('Hva trenger vi?').fill(text)
  await plus(page).click()
  await expect(entry(page, text)).toBeVisible()
}

export const plus = (page: Page) => page.getByRole('button', { name: 'Legg til', exact: true })

export function chip(page: Page, text: string) {
  const name = text.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return page.getByRole('option', { name: new RegExp(`^${name}$`, 'i') })
}

// The Names on Home's List, with their Notes, in order: without a Row's move buttons.
export const names = (page: Page) => page.getByRole('listitem').locator('button[aria-expanded]')

export function entry(page: Page, text: string) {
  return page.getByRole('listitem').filter({ hasText: text })
}

// Reads a document straight from the emulator, bypassing rules. Returns its fields as REST values.
export async function readDoc(path: string) {
  const res = await fetch(
    `http://${FIRESTORE_HOST}/v1/projects/${PROJECT}/databases/(default)/documents/${path}`,
    { headers: { Authorization: 'Bearer owner' } },
  )
  if (!res.ok) throw new Error(`read failed: ${path} ${res.status}`)
  return (await res.json()).fields
}

// Lists a collection straight from the emulator, bypassing rules. Returns each document's
// fields as REST values.
export async function listDocs(path: string) {
  const res = await fetch(
    `http://${FIRESTORE_HOST}/v1/projects/${PROJECT}/databases/(default)/documents/${path}`,
    { headers: { Authorization: 'Bearer owner' } },
  )
  if (!res.ok) throw new Error(`list failed: ${path} ${res.status}`)
  return ((await res.json()).documents ?? []).map((d: { fields: object }) => d.fields)
}

// Writes a document straight to the emulator, bypassing rules. Takes its fields as REST values.
export async function writeDoc(path: string, fields: object) {
  const res = await fetch(
    `http://${FIRESTORE_HOST}/v1/projects/${PROJECT}/databases/(default)/documents/${path}`,
    { method: 'PATCH', headers: { Authorization: 'Bearer owner' }, body: JSON.stringify({ fields }) },
  )
  if (!res.ok) throw new Error(`write failed: ${path} ${res.status}`)
}

type TabName = 'Hjem' | 'Middag' | 'Handling' | 'Oda'
// All but Hjem are behind ⋮, and the one open last sits beside it in the bar.
export async function openTab(page: Page, name: TabName) {
  if (name === 'Hjem') {
    await page.getByRole('button', { name, exact: true }).click()
  } else {
    await page.getByRole('button', { name: 'Mer' }).click()
    await page.getByRole('menuitem', { name }).click()
  }
  await expectTab(page, name)
}

export async function expectTab(page: Page, name: TabName) {
  await expect(page.getByRole('button', { name, exact: true })).toHaveAttribute('aria-pressed', 'true')
}

// The fake Oda's Basket (tests/e2e/fake-oda.mjs), as quantities by product id.
// The worker's own (playwright.config.ts).
const FAKE_ODA = `http://${process.env.FAKE_ODA_HOST}`
export const fakeBasket = async (): Promise<Record<string, number>> => (await fetch(`${FAKE_ODA}/basket`)).json()
export const resetFakeBasket = () => fetch(`${FAKE_ODA}/reset`, { method: 'POST' })
// Makes manipulate_cart on the fake Oda fail, or work again. resetFakeBasket also makes it work.
export const failFakeOda = (failing: boolean) => fetch(`${FAKE_ODA}/fail`, { method: 'POST', body: JSON.stringify(failing) })
// Changes the fake Basket as a Family Member would on oda.com.
export const changeFakeBasket = (operations: { productId: number; quantity: number }[]) =>
  fetch(`${FAKE_ODA}/basket`, { method: 'POST', body: JSON.stringify(operations) })

// Links the fake Oda from the Oda tab, where the app comes back to.
export async function linkOda(page: Page) {
  await openTab(page, 'Oda')
  await page.getByRole('button', { name: 'Koble til Oda' }).click()
  await expect(page.getByRole('link', { name: /^Oda: \d+ varer i handlekurven$/ })).toBeVisible()
}

// Middag plans the days from today on, so the browser's clock stands still at noon on this
// week's Monday: every day of the week is ahead.
export async function onMonday(page: Page) {
  const d = new Date()
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  d.setHours(12, 0, 0, 0)
  await page.clock.setFixedTime(d)
}

// The week's dish names (the stub gives six days a dish, Thursday none).
export const dishes = (page: Page) => page.getByRole('group', { name: /^Oppskrift / })

// Signs in, opens Middag and waits for this week's dish names. With recipes, also makes
// the Recipes and waits until Iverksett is possible.
export async function openMiddag(page: Page, { recipes = false } = {}) {
  await onMonday(page)
  await signIn(page, MEMBERS[0])
  await openTab(page, 'Middag')
  await expect(dishes(page)).toHaveCount(6)
  if (!recipes) return
  await page.getByRole('button', { name: 'Lag oppskrifter' }).click()
  await expect(page.getByRole('button', { name: 'Iverksett', exact: true })).toBeEnabled()
}

// Drags a row by its ↕ handle onto another row, in steps, as a finger would.
export async function drag(page: Page, from: string, onto: string) {
  const a = (await page.getByLabel(`Flytt ${from}`).boundingBox())!
  const b = (await entry(page, onto).boundingBox())!
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2)
  await page.mouse.down()
  const y = b.y + b.height / 2 + (b.y > a.y ? 4 : -4)
  for (let s = 1; s <= 10; s++) await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2 + ((y - a.y - a.height / 2) * s) / 10)
  await page.mouse.up()
}
