import { Timestamp } from 'firebase/firestore'
import { describe, expect, test } from 'vitest'
import {
  type Groceries,
  type Task,
  type TaskKind,
  type TaskName,
  type Ware,
  changesId,
  dropOrders,
  dropTask,
  inOrder,
  kindOf,
  reorder,
  storeOrder,
  suggest,
  taskOrder,
  topOrder,
  typedName,
} from '../../src/entries'

const taskName = (text: string, kind: TaskKind, at: number): TaskName => ({
  id: text.toLowerCase(),
  text,
  kind,
  at: Timestamp.fromMillis(at),
})

describe('typedName', () => {
  test('drops punctuation and spaces at the ends', () => {
    expect(typedName('  melk. ')).toBe('melk')
    expect(typedName('brød,')).toBe('brød')
    expect(typedName('- egg!?')).toBe('egg')
    expect(typedName('...')).toBe('')
  })

  test('keeps punctuation inside, and % or brackets at the ends', () => {
    expect(typedName('Coca-Cola')).toBe('Coca-Cola')
    expect(typedName('Lettmelk 0,5%')).toBe('Lettmelk 0,5%')
    expect(typedName('Egg (store)')).toBe('Egg (store)')
    expect(typedName('crème  fraîche')).toBe('crème fraîche')
  })
})

describe('changesId', () => {
  const ware: Ware = { id: 'løk', name: 'løk', addCount: 1 }

  test('a change of case or spacing is the same Ware', () => {
    expect(changesId(ware, 'Løk')).toBe(false)
    expect(changesId(ware, ' LØK ')).toBe(false)
    expect(changesId({ id: 'løk, gul', name: 'løk, gul', addCount: 1 }, 'Løk,  gul')).toBe(false)
  })

  test('any other name moves it', () => {
    expect(changesId(ware, 'løk, gul')).toBe(true)
    expect(changesId(ware, 'lok')).toBe(true)
  })
})

describe('suggest', () => {
  const ware = (name: string, addCount: number): Ware => ({ id: name.toLowerCase(), name, addCount })
  const wares = [ware('Melk', 5), ware('Mel', 2), ware('Smør', 9), ware('Hjemmelaget', 1), ware('Mango', 0)]
  const names = (s: { name: string }[]) => s.map((x) => x.name)

  test('with nothing typed, the most added Staples', () => {
    expect(names(suggest(wares, [], ''))).toEqual(['Smør', 'Melk', 'Mel', 'Hjemmelaget'])
  })

  test('names starting with the text first, then names containing it', () => {
    expect(names(suggest(wares, [], 'mel'))).toEqual(['Melk', 'Mel', 'Hjemmelaget'])
  })

  test('Task names come after Staples that match as well, most recent first, each with its kind', () => {
    const taskNames = [taskName('Melde flytting', 'admin', 100), taskName('Mellomgang', 'chore', 200), taskName('Male', 'chore', 300)]
    expect(suggest(wares, taskNames, 'mel').map((x) => [x.name, x.kind])).toEqual([
      ['Melk', 'groceries'],
      ['Mel', 'groceries'],
      ['Mellomgang', 'chore'],
      ['Melde flytting', 'admin'],
      ['Hjemmelaget', 'groceries'],
    ])
  })

  test('text that is both a Ware and a Task name is suggested once, where it went last', () => {
    const vask = { ...ware('Vask', 3), lastAddedAt: Timestamp.fromMillis(100) }
    expect(suggest([vask], [taskName('Vask', 'chore', 200)], 'va').map((x) => [x.name, x.kind])).toEqual([['Vask', 'chore']])
    expect(suggest([vask], [taskName('Vask', 'chore', 50)], 'va').map((x) => [x.name, x.kind])).toEqual([['Vask', 'groceries']])
  })
})

describe('kindOf', () => {
  const ware = (name: string, at?: number): Ware => ({
    id: name.toLowerCase(),
    name,
    addCount: at === undefined ? 0 : 1,
    ...(at !== undefined && { lastAddedAt: Timestamp.fromMillis(at) }),
  })

  test('new text goes to Groceries', () => {
    expect(kindOf('rense sluk', [ware('melk', 1)], [])).toBe('groceries')
  })

  test('text known as a Task goes to its category, however it is written', () => {
    expect(kindOf('Rense  sluk', [], [taskName('rense sluk', 'chore', 1)])).toBe('chore')
    expect(kindOf('betale faktura', [], [taskName('Betale faktura', 'admin', 1)])).toBe('admin')
  })

  test('text that is both a Ware and a Task name goes where it was added or moved last', () => {
    expect(kindOf('vask', [ware('vask', 100)], [taskName('vask', 'chore', 200)])).toBe('chore')
    expect(kindOf('vask', [ware('vask', 300)], [taskName('vask', 'chore', 200)])).toBe('groceries')
    // A Ware Iverksett made, never added by hand, has no time: the Task name wins.
    expect(kindOf('vask', [ware('vask')], [taskName('vask', 'chore', 200)])).toBe('chore')
  })

  test('a Task name not yet stamped by the server counts as just now', () => {
    expect(kindOf('vask', [ware('vask', 300)], [{ id: 'vask', text: 'vask', kind: 'chore', at: null }])).toBe('chore')
  })
})

describe('storeOrder', () => {
  const entry = (ware: string, createdAt: number | null): Groceries => ({
    kind: 'groceries',
    id: ware,
    text: ware,
    ware,
    checked: false,
    createdAt: createdAt === null ? null : Timestamp.fromMillis(createdAt),
  })
  const wares: Ware[] = [{ id: 'melk', name: 'melk', addCount: 1, order: 500 }, { id: 'brød', name: 'brød', addCount: 1 }]

  test("is the Ware's order", () => {
    expect(storeOrder(entry('melk', 9000), wares)).toBe(500)
  })

  test("is when the Entry was added for a Ware without one, or last if it isn't timed yet", () => {
    expect(storeOrder(entry('brød', 9000), wares)).toBe(9000)
    expect(storeOrder(entry('brød', null), wares)).toBe(Infinity)
  })

  test('sorts by it, ties broken by id', () => {
    const entries = [entry('c', 1), entry('a', 1), entry('b', 0)]
    expect(inOrder(entries, (e) => e.createdAt!.toMillis()).map((e) => e.id)).toEqual(['b', 'a', 'c'])
  })
})

describe('reorder', () => {
  test('puts the moved Ware midway between its neighbours, writing only it', () => {
    expect(reorder([1000, 2000, 3000], 1)).toEqual([[1, 1500]])
  })

  test('first and last go 1000 beyond the end', () => {
    expect(reorder([1000, 2000], 0)).toEqual([[0, 0]])
    expect(reorder([1000, 2000], 2)).toEqual([[2, 3000]])
    expect(reorder([], 0)).toEqual([[0, 0]])
  })

  test('between tied neighbours, as from one Iverksett, pushes on only those in the way', () => {
    // From [5, 5, 5, 9]: the moved one lands after the first 5.
    expect(reorder([5, 5, 5, 9], 1)).toEqual([
      [1, 6],
      [2, 7],
      [3, 8],
    ])
  })

  test('between neighbours closer than 2, makes room', () => {
    expect(reorder([10, 11, 20], 1)).toEqual([
      [1, 11],
      [2, 12],
    ])
  })
})

describe('dropOrders', () => {
  const ware = (id: string, order?: number): Ware => ({ id, name: id, addCount: 1, order })
  const entry = (id: string): Groceries => ({ kind: 'groceries', id, text: id, ware: id, checked: false, createdAt: null })
  const wares = [ware('a', 5), ware('b', 5), ware('c', 100), ware('h', 6), ware('old')]
  const order = (e: Groceries) => wares.find((w) => w.id === e.ware)!.order!

  test('between neighbours with room, writes only the moved Ware', () => {
    expect(dropOrders([entry('a'), entry('c')], entry('b'), 1, [ware('a', 10), ware('b', 50), ware('c', 30)], (e) => ({ a: 10, c: 30 })[e.ware]!)).toEqual([['b', 20]])
  })

  test('pushing on tied neighbours also pushes a Ware without an Entry, keeping its place', () => {
    // On the List: a (5), b (5). Off it: h (6). c lands between a and b.
    expect(dropOrders([entry('a'), entry('b')], entry('c'), 1, wares, order)).toEqual([
      ['c', 6],
      ['b', 7],
      ['h', 8],
    ])
  })

  test('to the top lands right before the top Entry, after Wares off the List above it', () => {
    expect(dropOrders([entry('h'), entry('c')], entry('b'), 0, [ware('a', 1), ware('h', 6), ware('c', 100), ware('b', 200)], (e) => ({ h: 6, c: 100 })[e.ware]!)).toEqual([['b', 3.5]])
  })

  test('to the bottom of a List of one', () => {
    expect(dropOrders([entry('a')], entry('c'), 1, [ware('a', 5), ware('c', 100)], () => 5)).toEqual([['c', 1005]])
  })
})

describe('the order of Tasks', () => {
  const task = (id: string, createdAt: number, order?: number, kind: TaskKind = 'chore'): Task => ({
    kind,
    id,
    text: id,
    checked: false,
    createdAt: Timestamp.fromMillis(createdAt),
    ...(order !== undefined && { order }),
  })
  const ids = (tasks: Task[]) => inOrder(tasks, taskOrder).map((t) => t.id)

  test('without an order, newest on top, among those with one', () => {
    expect(ids([task('old', 1000), task('new', 3000), task('dragged', 500, -2000)])).toEqual(['new', 'dragged', 'old'])
  })

  test('a new one goes on top, also of one dragged above the time', () => {
    expect(topOrder([], 'chore', 5000)).toBe(-5000)
    expect(topOrder([task('a', 1000)], 'chore', 5000)).toBe(-5000)
    expect(topOrder([task('a', 1000, -9000)], 'chore', 5000)).toBe(-9001)
    // Another category's order doesn't count.
    expect(topOrder([task('a', 1000, -9000, 'admin')], 'chore', 5000)).toBe(-5000)
  })

  test('a drop writes only the dropped one where there is room, and pushes on those in its way', () => {
    const [a, b, c] = [task('a', 0, 10), task('b', 0, 11), task('c', 0, 50)]
    expect(dropTask([b, c], a, 1, taskOrder)).toEqual([['a', 30.5]])
    expect(dropTask([a, b], c, 1, taskOrder)).toEqual([
      ['c', 11],
      ['b', 12],
    ])
  })
})
