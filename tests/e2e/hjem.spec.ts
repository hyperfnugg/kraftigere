import { expect, test, type Page } from '@playwright/test'
import { MEMBERS, addEntry, chip, entry, names, openTab, plus, readDoc, reset, seed, signIn, writeDoc } from './helpers'

test.beforeEach(async () => {
  await reset()
  await seed()
})

const field = (page: Page) => page.getByPlaceholder('Hva trenger vi?')
const row = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

// A Ware as the REST API takes it, added by hand `count` times.
const ware = (name: string, count: number) => ({ name: { stringValue: name }, addCount: { integerValue: String(count) } })

test('what is added goes on top, newest first, until Home is left; the List is alphabetical, and what is typed filters it until Esc or × clears it', async ({ page }) => {
  await signIn(page, MEMBERS[0])
  for (const text of ['Melk', 'Ost', 'Brød']) await addEntry(page, text)
  await expect(names(page)).toHaveText(['Brød', 'Ost', 'Melk'])
  await openTab(page, 'Handling')
  await openTab(page, 'Hjem')
  await expect(page.getByRole('listitem')).toHaveText(['Brød', 'Melk', 'Ost'])

  await field(page).fill('me')
  await expect(page.getByRole('listitem')).toHaveText(['Melk'])
  // The first Esc drops the completion, the second clears.
  await expect(field(page)).toHaveValue('melk')
  await field(page).press('Escape')
  await expect(field(page)).toHaveValue('me')
  await field(page).press('Escape')
  await expect(field(page)).toHaveValue('')
  await expect(page.getByRole('listitem')).toHaveCount(3)

  // Punctuation at the ends doesn't count.
  await field(page).fill('ost,')
  await expect(page.getByRole('listitem')).toHaveText(['Ost'])
  await page.getByRole('button', { name: 'Tøm' }).click()
  await expect(page.getByRole('listitem')).toHaveCount(3)
  await expect(field(page)).toBeFocused()
})

// What the field holds, and the part of it selected.
const selection = (page: Page) =>
  field(page).evaluate((el: HTMLInputElement) => [el.value, el.value.slice(el.selectionStart!, el.selectionEnd!)])

test('the field completes to the first Staple starting with what is typed, and Enter adds it', async ({ page }) => {
  await writeDoc('wares/melk', ware('Melk', 3))
  await writeDoc('wares/mel', ware('Mel', 1))
  await signIn(page, MEMBERS[0])
  // The Wares' chips come once they load.
  await field(page).fill('mel')
  await expect(chip(page, 'Melk')).toBeVisible()
  await field(page).fill('')

  // The completion is selected, so typing goes on over it.
  await field(page).pressSequentially('me')
  await expect.poll(() => selection(page)).toEqual(['melk', 'lk'])
  await field(page).pressSequentially('l')
  await expect.poll(() => selection(page)).toEqual(['melk', 'k'])
  // Typing the last letter of the completion counts as typed, though the field looks the same.
  await expect(chip(page, 'Mel')).toBeVisible()
  await field(page).pressSequentially('k')
  await expect(chip(page, 'Mel')).toHaveCount(0)
  await expect.poll(() => selection(page)).toEqual(['melk', ''])
  await field(page).press('Enter')
  await expect(page.getByRole('listitem')).toHaveText(['Melk'])
  await expect(field(page)).toHaveValue('')
  await expect.poll(async () => (await readDoc('wares/melk')).addCount.integerValue).toBe('4')

  // Backspace drops the completion, so Enter adds what's typed: here the Staple Mel.
  await field(page).pressSequentially('mel')
  await expect.poll(() => selection(page)).toEqual(['melk', 'k'])
  await field(page).press('Backspace')
  await expect.poll(() => selection(page)).toEqual(['mel', ''])
  await field(page).press('Enter')
  await expect(page.getByRole('listitem')).toHaveText(['Mel', 'Melk'])
  await expect.poll(async () => (await readDoc('wares/mel')).addCount.integerValue).toBe('2')
})

test('Enter adds what is typed as a new Ware when no Staple starts with it, and + does as Enter', async ({ page }) => {
  await writeDoc('wares/melk', ware('Melk', 3))
  await signIn(page, MEMBERS[0])
  // No chips until something is typed.
  await expect(page.getByRole('option')).toHaveCount(0)
  await field(page).fill(' Ost. ')
  await field(page).press('Enter')
  await expect(names(page)).toHaveText(['Ost'])
  await expect(field(page)).toHaveValue('')
  await expect.poll(async () => (await readDoc('wares/ost').catch(() => null))?.name.stringValue).toBe('Ost')

  // + adds what the field shows, completion included.
  await field(page).fill('me')
  await expect(field(page)).toHaveValue('melk')
  await plus(page).click()
  await expect(names(page)).toHaveText(['Melk', 'Ost'])

  // From the keyboard too.
  await field(page).fill('Brød')
  await plus(page).focus()
  await page.keyboard.press('Enter')
  await expect(names(page)).toHaveText(['Brød', 'Melk', 'Ost'])
})

test('with nothing typed, + picks several of the most added Staples, added on closing', async ({ page }) => {
  for (const [id, count] of [
    ['milk', 4],
    ['eggs', 2],
    ['bread', 1],
    ['eggplant', 0],
  ] as const) {
    await writeDoc(`wares/${id}`, ware(id, count))
  }
  await signIn(page, MEMBERS[0])
  // The picker takes the Staples there are when it opens: wait for them by typing.
  await field(page).fill('bread')
  await expect(chip(page, 'bread')).toBeVisible()
  await field(page).fill('')
  await plus(page).click()
  const picker = page.getByRole('dialog', { name: 'Legg til fra basisvarer' })
  await expect(picker.getByRole('checkbox')).toHaveCount(3)
  await expect(picker.getByRole('listitem')).toHaveText(['milk', 'eggs', 'bread'])
  await expect(picker.getByRole('button')).toHaveText('Lukk')

  await picker.getByRole('checkbox', { name: 'milk' }).check()
  await picker.getByRole('checkbox', { name: 'bread' }).check()
  await picker.getByRole('button', { name: 'Legg til 2' }).click()
  await expect(picker).toHaveCount(0)
  await expect(page.getByRole('listitem')).toHaveText(['milk', 'bread'])

  // Those waiting aren't offered again. Esc closes, adding what's ticked.
  await plus(page).click()
  await expect(picker.getByRole('listitem')).toHaveText(['eggs'])
  await picker.getByRole('checkbox', { name: 'eggs' }).check()
  await page.keyboard.press('Escape')
  await expect(picker).toHaveCount(0)
  await expect(page.getByRole('listitem')).toHaveText(['eggs', 'milk', 'bread'])
})

test('the field has focus when the page opens', async ({ page, context }) => {
  await signIn(page, MEMBERS[0])
  await expect(field(page)).toBeFocused()
  const fresh = await context.newPage()
  await fresh.goto('/')
  await expect(field(fresh)).toBeFocused()
})

test('⌂ focuses the field, from another tab and on Home itself', async ({ page }) => {
  await signIn(page, MEMBERS[0])
  const home = page.getByRole('button', { name: 'Hjem', exact: true })
  await page.getByRole('button', { name: 'Handling', exact: true }).click()
  await expect(field(page)).toHaveCount(0)
  await home.click()
  await expect(field(page)).toBeFocused()

  await field(page).blur()
  await expect(field(page)).not.toBeFocused()
  await home.click()
  await expect(field(page)).toBeFocused()
})

test('the List works from the keyboard', async ({ page }) => {
  await signIn(page, MEMBERS[0])
  for (const text of ['Ost', 'Melk', 'Brød']) await addEntry(page, text)

  // Enter in the field goes to the List, and the arrows move in it.
  await field(page).focus()
  await field(page).press('Enter')
  await expect(row(page, 'Brød')).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(row(page, 'Melk')).toBeFocused()
  await page.keyboard.press('End')
  await expect(row(page, 'Ost')).toBeFocused()
  await page.keyboard.press('ArrowUp')

  // Enter opens the row at its Note, and Esc goes back to the row.
  await page.keyboard.press('Enter')
  const note = page.getByRole('textbox', { name: 'Notat' })
  await expect(note).toBeFocused()
  await note.fill('lett')
  await note.press('Escape')
  await expect(note).toHaveCount(0)
  await expect(row(page, 'Melk · lett')).toBeFocused()

  // The List is one Tab stop, after + beside the field.
  await field(page).focus()
  await page.keyboard.press('Tab')
  await expect(plus(page)).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(row(page, 'Melk · lett')).toBeFocused()

  // Typing on a row goes back to the field.
  await page.keyboard.press('o')
  await expect(field(page)).toBeFocused()
  // Completed to the Staple Ost.
  await expect(field(page)).toHaveValue('ost')
  await expect(names(page)).toHaveText(['Ost'])
})

test('an open Entry closes on a tap outside, keeping its Note, and a tap on another row opens that one', async ({ page }) => {
  await signIn(page, MEMBERS[0])
  for (const text of ['Ost', 'Brød']) await addEntry(page, text)
  const note = page.getByRole('textbox', { name: 'Notat' })

  await entry(page, 'Brød').getByText('Brød').click()
  await note.fill('grovt')
  await field(page).click()
  await expect(note).toHaveCount(0)
  await expect(row(page, 'Brød · grovt')).toBeVisible()

  // Closing the row above moves the one below, and the tap still lands on it.
  await entry(page, 'Brød').getByText('Brød').click()
  await entry(page, 'Ost').getByText('Ost').click()
  await expect(entry(page, 'Ost').getByRole('textbox', { name: 'Notat' })).toBeVisible()
  await expect(note).toHaveCount(1)

  // Fjern is on the open row's title line.
  await entry(page, 'Ost').getByRole('button', { name: 'Fjern' }).click()
  await expect(names(page)).toHaveText(['Brød · grovt'])
})

test('chips that do not fit in one row are left out', async ({ page }) => {
  for (const name of ['kaaa aaaa aaaa', 'kbbb bbbb bbbb', 'kccc cccc cccc', 'kddd dddd dddd', 'keee eeee eeee'])
    await writeDoc(`wares/${name}`, ware(name, 1))
  await page.setViewportSize({ width: 360, height: 700 })
  await signIn(page, MEMBERS[0])
  const shown = page.locator('[role=option]:not([aria-hidden])')
  // The Wares' chips come once they load.
  await field(page).fill('k')
  await expect.poll(() => shown.count()).toBeGreaterThan(1)
  expect(await shown.count()).toBeLessThan(6)
  const tops = await shown.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().top))
  expect(new Set(tops).size).toBe(1)

  // Down stops at the last chip shown.
  await field(page).focus()
  for (let i = 0; i < 6; i++) await field(page).press('ArrowDown')
  await expect(field(page)).toHaveAttribute('aria-activedescendant', (await shown.last().getAttribute('id'))!)
})

test('a staple chip added from the keyboard', async ({ page }) => {
  await writeDoc('wares/melk', ware('Melk', 3))
  await signIn(page, MEMBERS[0])
  await field(page).fill('me')
  await expect(chip(page, 'Melk')).toBeVisible()
  await field(page).press('ArrowDown')
  await field(page).press('Enter')
  await expect(page.getByRole('listitem')).toHaveText(['Melk'])
})
