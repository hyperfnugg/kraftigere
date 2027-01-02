import {
  Fragment,
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type ReactNode,
  type RefObject,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { flushSync } from 'react-dom'
import { useCombobox } from 'downshift'
import { type User } from 'firebase/auth'
import { MealsTab } from './Meals'
import {
  Button,
  Cart,
  ChevronLeft,
  Cross,
  Dots,
  ErrorLine,
  FoldMark,
  Grip,
  House,
  IconButton,
  MainAction,
  MainActionLink,
  Minus,
  Notice,
  Plus,
  Pot,
  StatusLine,
  TextButton,
  TopBar,
  KindButton,
} from './ui'
import { KINDS, KIND_NAMES, NEW_MARK, PALE } from './kinds'
import { useCompletion } from './completion'
import { type Layer, currentSpot, goBack, goTo, goToSpot, layerOf, openLayer, replaceLayer, replaceWith, useSpot } from './navigation'
import { type Tab, recipePlace, thisWeeksMenu } from './places'
import { readPackSizes, warmUp } from './ai'
import { MAX_PACKS, type PackSize, formatAmount, hasAmounts, startingPacks } from './amounts'
import { signInWithGoogle, signOut, useOnline, useUser } from './firebase'
import {
  fillBasket,
  isLinked,
  linkOda,
  linkResult,
  odaProductUrl,
  parseOdaUrl,
  searchOda,
  suggestOda,
  useBasket,
  unlinkOda,
  type Basket,
  type OdaResult,
  type Search,
} from './oda'
import {
  addEntry,
  changesId,
  isStaple,
  moveEntry,
  NameTaken,
  renameWare,
  useTaskNames,
  type Added,
  type Entry,
  type Kind,
  removeEntries,
  removeEntry,
  dropOrders,
  dropTask,
  inOrder,
  prioritize,
  prioritizeAt,
  setNeverOda,
  setOrders,
  storeOrder,
  setNote,
  setOdaProduct,
  setOdaProducts,
  suggest,
  taskOrder,
  toggleEntry,
  typedName,
  useAccess,
  useEntries,
  useRemoveCheckedAfterShopping,
  useWares,
  wareId,
  type Dish,
  type Groceries,
  isGroceries,
  type OdaProduct,
  type Task,
  type Ware,
} from './entries'

const centerClass = 'flex min-h-screen flex-col items-center justify-center gap-4 text-xl'

export default function App() {
  const { user, loading: userLoading } = useUser()
  const { access, loading: accessLoading } = useAccess(user)

  if (userLoading) return null

  if (!user) {
    return (
      <main className={centerClass}>
        <MainAction onClick={() => signInWithGoogle()}>Logg inn med Google</MainAction>
      </main>
    )
  }

  if (accessLoading) return null

  if (access !== 'authorized') {
    return (
      <main className={centerClass}>
        <div>
          {access === 'unreachable'
            ? "Får ikke kontakt. Sjekk nettet og prøv igjen."
            : 'Ingen tilgang. Be den som har satt opp Kraft om å legge til Google-kontoen din.'}
        </div>
        <Button onClick={() => signOut()}>Logg ut</Button>
      </main>
    )
  }

  return <List user={user} />
}

// Behind ⋮, to keep the bar uncrowded. The one open last also sits between the House and ⋮.
const MORE_TABS = [
  { tab: 'Handling', name: 'Handling' },
  { tab: 'Meals', name: 'Middag' },
  { tab: 'Oda', name: 'Oda' },
] as const
type MoreTab = (typeof MORE_TABS)[number]['tab']
const isMore = (tab: Tab): tab is MoreTab => MORE_TABS.some((m) => m.tab === tab)

// Kept on this device, so the app reopens with the same tab between the House and ⋮.
const MIDDLE_KEY = 'middleTab'
function storedMiddle(): MoreTab {
  const stored = localStorage.getItem(MIDDLE_KEY)
  return MORE_TABS.find((m) => m.tab === stored)?.tab ?? 'Handling'
}

// An Entry's dishes, in a Dialog.
const showDishes = (entry: Groceries) => openLayer({ kind: 'dishes', entryId: entry.id })

function List({ user }: { user: User }) {
  const { entries: all } = useEntries()
  useRemoveCheckedAfterShopping(all)
  // Oda shows Groceries only.
  const entries = all.filter(isGroceries)
  const online = useOnline()
  const spot = useSpot()
  const tab = spot.place.tab
  const [more, setMore] = useState(false)
  const addField = useRef<HTMLInputElement>(null)
  const dishesLayer = layerOf(spot.layers, 'dishes')
  const dishesOf = dishesLayer && entries.find((e) => e.id === dishesLayer.entryId)

  // Once opened, Middag is only hidden while other tabs are open, where it was left: what the AI
  // is making goes on, and Back finds it as it was. It isn't opened before it's needed, since
  // opening it makes the week's Menu with the AI.
  const [mealsSpot, setMealsSpot] = useState(tab === 'Meals' ? spot : null)
  if (tab === 'Meals' && mealsSpot !== spot) setMealsSpot(spot)
  // Oda keeps an Oda Order under way the same way, and reads the Basket again when the Family
  // Member unlinks from the ⋮ menu.
  const [odaSpot, setOdaSpot] = useState(tab === 'Oda' ? spot : null)
  if (tab === 'Oda' && odaSpot !== spot) setOdaSpot(spot)
  const [odaLinks, setOdaLinks] = useState(0)
  // Handling's category, Varer at every app start, and kept while other tabs are open.
  const [filter, setFilter] = useState<Kind | null>('groceries')

  // A tab opens where it was left, Layers and all. Tapped while open, it opens at its start:
  // Middag on this week's Menu, and Oda on step 1.
  const openTab = (t: Tab) => {
    const left = t === 'Meals' ? mealsSpot : t === 'Oda' ? odaSpot : null
    if (t !== tab && left) goToSpot(left)
    else goTo(t === 'Meals' ? thisWeeksMenu() : { tab: t })
  }

  // However a tab behind ⋮ opens, from ⋮, Back or a link, it takes the middle of the bar.
  const [middle, setMiddle] = useState<MoreTab>(() => (isMore(tab) ? tab : storedMiddle()))
  if (isMore(tab) && tab !== middle) setMiddle(tab)
  useEffect(() => localStorage.setItem(MIDDLE_KEY, middle), [middle])
  const middleName = MORE_TABS.find((m) => m.tab === middle)!.name

  return (
    <main className="mx-auto box-border flex min-h-screen w-[min(100%,32rem)] flex-col gap-4 px-4 pt-4">
      <div className="flex flex-1 flex-col gap-4">
        {tab === 'Home' && <Home entries={all} addField={addField} picking={!!layerOf(spot.layers, 'staples')} onDishes={showDishes} />}
        {mealsSpot && (
          <div className={tab === 'Meals' ? 'contents' : 'hidden'}>
            <MealsTab spot={mealsSpot} open={tab === 'Meals'} />
          </div>
        )}
        {tab === 'Handling' && <Handling entries={all} filter={filter} setFilter={setFilter} onDishes={showDishes} />}
        {odaSpot && (
          <div className={tab === 'Oda' ? 'contents' : 'hidden'}>
            <OdaTab entries={entries} layers={odaSpot.layers} refresh={odaLinks} onDishes={showDishes} />
          </div>
        )}
      </div>
      {/* A dish's Recipe takes the Dialog's place, so Back goes to the List. */}
      {dishesOf && <Dishes entry={dishesOf} onOpen={(dish) => replaceWith(recipePlace(dish.date))} onClose={goBack} />}

      <nav className="sticky bottom-0 z-2 flex flex-col gap-2 border-t border-line bg-white py-2">
        {!online && <Notice>Frakoblet: endringer lagres når nettet er tilbake</Notice>}
        <div className="flex gap-2">
          <Button
            inverted={tab === 'Home'}
            onClick={() => {
              setMore(false)
              // Rendered at once, so the field is there to focus within the tap: iOS only
              // brings up the keyboard then.
              flushSync(() => openTab('Home'))
              addField.current?.focus()
            }}
            aria-pressed={tab === 'Home'}
            aria-label="Hjem"
            icon
            className="flex-1"
          >
            <House />
          </Button>
          <Button
            inverted={tab === middle}
            onClick={() => {
              setMore(false)
              openTab(middle)
            }}
            aria-pressed={tab === middle}
            className="flex-1"
          >
            {middleName}
          </Button>
          <Button inverted={more} onClick={() => setMore(!more)} aria-expanded={more} aria-label="Mer" icon className="flex-1">
            <Dots />
          </Button>
        </div>
        {/* A tap anywhere else closes the menu, and does nothing more. */}
        {more && <div onClick={() => setMore(false)} className="fixed inset-0" />}
        {more && (
          <div
            role="menu"
            className="absolute right-0 bottom-full flex flex-col gap-2 border border-black bg-white p-2"
          >
            <Account user={user} onUnlinked={() => setOdaLinks(odaLinks + 1)} />
            {MORE_TABS.map(({ tab: t, name }) => (
              <Button
                key={t}
                role="menuitem"
                inverted={tab === t}
                onClick={() => {
                  setMore(false)
                  openTab(t)
                }}
                className="text-left"
              >
                {name}
              </Button>
            ))}
          </div>
        )}
      </nav>
    </main>
  )
}

// A list without bullets; each use sets its gap.
const listClass = 'm-0 flex list-none flex-col p-0'

// An Entry's Note, and the pot with what its dishes need, which lists the dishes.
function Details({ entry, onDishes }: { entry: Groceries; onDishes: (entry: Groceries) => void }) {
  return (
    <>
      <Note entry={entry} />
      <DishesLink entry={entry} onDishes={onDishes} />
    </>
  )
}

function Note({ entry }: { entry: Entry }) {
  return entry.note && <span className="text-muted"> · {entry.note}</span>
}

function DishesLink({
  entry,
  onDishes,
  tabIndex,
}: {
  entry: Groceries
  onDishes: (entry: Groceries) => void
  tabIndex?: number
}) {
  return (
    <>
      {entry.dishes && (
        <>
          <span className="text-muted"> · </span>
          <TextButton
            aria-label="Fra middag"
            tabIndex={tabIndex}
            onClick={(e) => {
              // Not the line's own tap: opening it on Hjem, checking it off on Handling.
              e.preventDefault()
              e.stopPropagation()
              onDishes(entry)
            }}
            className="text-muted"
          >
            <Pot /> {formatAmount(entry.dishes)}
          </TextButton>
        </>
      )}
    </>
  )
}

// Dims the screen behind a dialog in its middle.
const overlayClass = 'fixed inset-0 z-3 flex items-center justify-center bg-black/30'
const dialogClass = 'box-border flex w-[min(100%_-_2rem,24rem)] flex-col gap-3 border border-black bg-white p-4'

// The dishes an Entry was added for at Iverksett, each opening its Recipe.
function Dishes({ entry, onOpen, onClose }: { entry: Groceries; onOpen: (dish: Dish) => void; onClose: () => void }) {
  return (
    <div
      onClick={onClose}
      className={overlayClass}
    >
      <div
        role="dialog"
        aria-label={`${entry.text} fra middag`}
        onClick={(e) => e.stopPropagation()}
        className={dialogClass}
      >
        <div className="flex items-center justify-between">
          <strong className="text-lg">{entry.text}</strong>
          <IconButton onClick={onClose} aria-label="Lukk" className="-m-2">
            <Cross />
          </IconButton>
        </div>
        <ul className={`${listClass} gap-2`}>
          {entry.dishes?.map((dish, i) => (
            <li key={i}>
              <Button onClick={() => onOpen(dish)} className="w-full text-left">
                {dish.course}
              </Button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

// A button for each kind an Entry can move to, its own left out: pale, as full colour would be
// harsh among black-and-white Rows.
// They take their Row's tabIndex, so the List stays one Tab stop.
function MoveButtons({ entry, onMove, tabIndex }: { entry: Entry; onMove: (entry: Entry, kind: Kind) => void; tabIndex?: number }) {
  return (
    <span className="flex shrink-0 gap-2">
      {KINDS.filter((k) => k !== entry.kind).map((k) => (
        <KindButton key={k} kind={k} selected={false} type="button" tabIndex={tabIndex} onClick={() => onMove(entry, k)} />
      ))}
    </span>
  )
}

// Why a new name for a Ware wasn't saved.
const takenError = (name: string) => `Det finnes allerede en vare som heter «${name}»`
const RENAME_OFFLINE = 'Et nytt navn trenger nett. Prøv igjen når du er tilkoblet.'

// "Quick, before I forget": adding Groceries and Tasks, and editing Groceries, alphabetically
// below what was just added.
// Entries are never checked off here. Removing takes two taps, to avoid misclicks.
function Home({
  entries: all,
  addField,
  picking,
  onDishes,
}: {
  entries: Entry[]
  addField: RefObject<HTMLInputElement | null>
  // Whether the Staples to pick from are open.
  picking: boolean
  onDishes: (entry: Groceries) => void
}) {
  const wares = useWares()
  const taskNames = useTaskNames()
  const entries = all.filter(isGroceries)
  // What's typed, without the completion shown after it.
  const [text, setText] = useState('')
  const [open, setOpen] = useState<{ entryId: string; note: string } | null>(null)
  // The open Row's Ware being renamed: what the field holds, and why it wasn't saved.
  const [rename, setRename] = useState<{ entryId: string; text: string; error?: string } | null>(null)
  const online = useOnline()
  // What was just added, or opened by adding, newest first: New, on top of the List, Tasks too,
  // until Home is left and they sort into place. So a batch stays in view to sort into
  // categories. New text offers to move: `fresh`. A Ware its add created goes if it's moved:
  // `newWare`.
  const [added, setAdded] = useState<{ id: string; fresh: boolean; newWare: boolean }[]>([])
  const addedOf = (id: string) => added.find((a) => a.id === id)
  // Older Rows moved to another kind here stay in place, a Task too, until Home is left.
  const [moved, setMoved] = useState<Set<string>>(new Set())

  // What's typed in the field narrows the List, matched like the Suggestions, until it's
  // cleared: by adding, Esc or ✕.
  const typed = typedName(text)
  const filter = wareId(typed)
  const matches = (e: Entry) => wareId(e.text).includes(filter)
  const newRows = added.flatMap((a) => all.find((e) => e.id === a.id) ?? []).filter(matches)
  const listed = [
    ...newRows,
    ...all
      .filter((e) => (e.kind === 'groceries' || moved.has(e.id)) && matches(e) && !addedOf(e.id))
      .toSorted((a, b) => a.text.localeCompare(b.text, 'nb')),
  ]

  // The Staples and Task names suggested for what's typed, none until something is: + beside
  // the field has the most added Staples. Chips leave out those waiting, but the field still
  // completes to them, and Enter then puts their Entry on top of New.
  const waiting = new Set(all.filter((e) => !e.checked).map((e) => wareId(e.text)))
  const hits = typed ? suggest(wares, taskNames, typed) : []
  const choices = hits.filter((h) => !waiting.has(h.id))
  // The Staples ticked in the picker, added when it closes, however it's closed, Back too.
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const addPicked = useEffectEvent(() => {
    for (const w of wares) if (picked.has(w.id)) remember(addEntry(w.name, all, wares, taskNames))
    setPicked(new Set())
  })
  useEffect(() => {
    if (picking) return () => addPicked()
  }, [picking])

  // The field completes what's typed to the first Staple starting with it.
  const { completion, value, drop, onInput } = useCompletion(addField, text, hits)

  // What the field shows, as the Staple of that name if there is one.
  const shown = typedName(value)
  const shownWare = wares.find((w) => w.id === wareId(shown))

  function type(next: string) {
    setText(next)
    setActive(-1)
  }

  // + adds what the field shows. With nothing typed, it opens the most added Staples to
  // pick several at once.
  function plus() {
    if (shown) {
      add(shownWare?.name ?? shown)
    } else {
      setActive(-1)
      openLayer({ kind: 'staples' })
    }
  }
  // The choice picked with Up and Down, while focus stays in the field. -1 is none.
  const [active, setActive] = useState(-1)
  const highlighted = choices[active]
  const listId = useId()

  // Only the choices that fit whole in one row show. The rest wrap onto a second row, which
  // is cut off, and are measured out of the keyboard's reach.
  const chipRow = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState({ count: Infinity, height: 0 })
  const fitting = Math.min(fit.count, choices.length)
  useLayoutEffect(() => {
    const row = chipRow.current
    if (!row) return
    function measure() {
      const chips = [...row!.children] as HTMLElement[]
      if (!chips[0]) return
      const count = chips.filter((c) => c.offsetTop === chips[0].offsetTop).length
      const height = chips[0].offsetHeight
      setFit((f) => (f.count === count && f.height === height ? f : { count, height }))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(row)
    return () => observer.disconnect()
  })

  function onAddKeyDown(e: ReactKeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown' && fitting > 0) {
      e.preventDefault()
      setActive(Math.min(active + 1, fitting - 1))
    } else if (e.key === 'ArrowUp' && active >= 0) {
      e.preventDefault()
      setActive(active - 1)
    } else if (e.key === 'Escape' && highlighted) {
      e.nativeEvent.stopPropagation()
      setActive(-1)
    } else if (e.key === 'Escape' && completion) {
      e.nativeEvent.stopPropagation()
      drop()
    } else if (e.key === 'Escape' && text) {
      e.nativeEvent.stopPropagation()
      setText('')
    }
  }

  // Puts what adding did on top of New, and the List in view from its top.
  function remember(a: Added) {
    const entry = 'waiting' in a ? { id: a.waiting.id, fresh: false, newWare: false } : { id: a.id, fresh: a.fresh, newWare: a.newWare }
    setAdded((all) => [entry, ...all.filter((x) => x.id !== entry.id)])
    window.scrollTo(0, 0)
  }

  // Text already waiting isn't added again: its Entry goes on top of New, closed, like a new
  // one, and the field keeps focus either way.
  function add(name: string) {
    remember(addEntry(name, all, wares, taskNames))
    type('')
  }

  // Moves an Entry to another kind, leaving its Row where it is: in New, still offering to
  // move, or in the List, so it doesn't jump or vanish from Home.
  function move(entry: Entry, kind: Kind) {
    const was = addedOf(entry.id)
    setRename(null)
    moveEntry(entry, kind, all, wares, !!was?.newWare).catch(console.error)
    if (!was) {
      setMoved((m) => new Set(m).add(entry.id))
      return
    }
    // Back in Groceries, a Ware the move creates goes again if it's moved on.
    const newWare = kind === 'groceries' && !wares.some((w) => w.id === wareId(entry.text))
    setAdded((all) => all.map((a) => (a.id === entry.id ? { ...a, newWare } : a)))
  }

  // Enter adds a highlighted choice, or else what the field shows, like +. With nothing
  // typed it goes to the List, which on a phone also puts the keyboard away.
  function onEnter(e: FormEvent) {
    e.preventDefault()
    if (highlighted) add(highlighted.name)
    else if (shown) add(shownWare?.name ?? shown)
    else if (currentId) focusRow(currentId)
    else addField.current?.blur()
  }

  // The List is one Tab stop: the row last focused, or the first. Arrows move between rows,
  // and typing goes back to the field.
  const [current, setCurrent] = useState<string | null>(null)
  const currentId = listed.some((e) => e.id === current) ? current : (listed[0]?.id ?? null)
  const rows = useRef(new Map<string, HTMLButtonElement>())

  // Right goes to a row's pot and Left back. Moving between rows stays on the pots,
  // landing on the name of a row without one.
  const onPots = useRef(false)
  const potOf = (row?: HTMLElement) =>
    row?.parentElement?.querySelector<HTMLButtonElement>('[aria-label="Fra middag"]')

  function focusRow(id: string, pot = false) {
    setCurrent(id)
    onPots.current = pot
    const row = rows.current.get(id)
    ;((pot && potOf(row)) || row)?.focus()
  }

  function onRowKeyDown(e: ReactKeyboardEvent<HTMLElement>, i: number) {
    const to = {
      ArrowDown: i + 1,
      ArrowUp: i - 1,
      Home: 0,
      End: listed.length - 1,
    }[e.key]
    const pot = potOf(rows.current.get(listed[i].id))
    if (e.key === 'ArrowRight' && pot) {
      e.preventDefault()
      focusRow(listed[i].id, true)
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault()
      focusRow(listed[i].id)
    } else if (to !== undefined) {
      e.preventDefault()
      const row = listed[Math.max(0, Math.min(to, listed.length - 1))]
      if (row) focusRow(row.id, onPots.current)
    } else if (e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault()
      type(text + e.key)
      addField.current?.focus()
    }
  }

  function saveNote() {
    if (!open) return
    const entry = all.find((e) => e.id === open.entryId)
    if (entry && (entry.note ?? '') !== open.note.trim()) setNote(entry.id, open.note)
  }

  // Saves the new name and closes the Row, or shows why not and leaves the field as it is. A move
  // refused by the server opens the Row again. Returns whether the Row closed.
  function saveRename() {
    const entry = entries.find((e) => e.id === rename?.entryId)
    const ware = wares.find((w) => w.id === entry?.ware)
    if (!rename || !entry || !ware) return false
    const name = typedName(rename.text)
    const moves = changesId(ware, name)
    const taken = moves && wares.find((w) => w.id === wareId(name))
    const error = !name
      ? 'Skriv et navn'
      : taken
        ? takenError(taken.name)
        : moves && !online
          ? RENAME_OFFLINE
          : undefined
    if (error) {
      setRename({ ...rename, error })
      return false
    }
    saveNote()
    setOpen(null)
    setRename(null)
    if (name !== ware.name) {
      renameWare(ware, name, entries).catch((e: { code?: string }) => {
        console.error(e)
        const error =
          e instanceof NameTaken
            ? takenError(e.existing)
            : e.code === 'unavailable'
              ? RENAME_OFFLINE
              : 'Kunne ikke endre navnet. Prøv igjen.'
        setOpen({ entryId: entry.id, note: open?.note ?? '' })
        setRename({ ...rename, error })
      })
    }
    return true
  }

  // A tap outside the Row saves a new name. Before the tap's own action, which may leave Home. If
  // it can't be saved, the Row stays open. Once the field shows why, another tap outside drops the
  // name and closes the Row: a phone has no Esc.
  useEffect(() => {
    if (!rename) return
    function onClick(e: MouseEvent) {
      if (openRef.current && e.composedPath().includes(openRef.current)) return
      if (!rename?.error) {
        saveRename()
        return
      }
      saveNote()
      setOpen(null)
      setRename(null)
    }
    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  })

  function toggleOpen(entry: Entry) {
    if (rename) return
    if (open?.entryId === entry.id) setOpen(null)
    else setOpen({ entryId: entry.id, note: entry.note ?? '' })
  }

  // A tap outside the open Entry, or Esc, closes it, keeping the Note. Esc goes back to its row.
  const openRef = useRef<HTMLLIElement>(null)
  useEffect(() => {
    if (!open) return
    // On click, not pointerdown: closing moves the rows below, so the tap would miss its row.
    // A tap on another row has opened that one by now, and it stays open.
    function close() {
      saveNote()
      setOpen((o) => (o?.entryId === open?.entryId ? null : o))
    }
    // The path is taken as the click happened: the button tapped may be gone by now.
    function onClick(e: MouseEvent) {
      if (!rename && (!openRef.current || !e.composedPath().includes(openRef.current))) close()
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Escape' || !open) return
      // The first Esc only puts the old name back.
      if (rename) flushSync(() => setRename(null))
      else close()
      focusRow(open.entryId)
    }
    document.addEventListener('click', onClick)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('click', onClick)
      document.removeEventListener('keydown', onKeyDown)
    }
  })

  return (
    <>
      {/* Stays at the top while the List scrolls, to filter or add from anywhere in it. */}
      <TopBar className="gap-4">
        <form onSubmit={onEnter} className="flex gap-2">
          <div className="relative flex flex-1">
            <input
              ref={addField}
              autoFocus
              value={value}
              onInput={(e) => type(onInput(e))}
              onKeyDown={onAddKeyDown}
              role="combobox"
              aria-expanded={choices.length > 0}
              enterKeyHint="done"
              aria-controls={listId}
              aria-autocomplete="both"
              aria-activedescendant={highlighted ? `${listId}-${active}` : undefined}
              maxLength={100}
              placeholder="Hva trenger vi?"
              aria-label="Hva trenger vi?"
              className="min-w-0 flex-1 p-2 pr-10 text-base"
            />
            {text && (
              <button
                type="button"
                aria-label="Tøm"
                title="Tøm"
                onClick={() => {
                  type('')
                  addField.current?.focus()
                }}
                className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-2xl"
              >
                <Cross />
              </button>
            )}
          </div>
          <Button icon type="button" onClick={plus} aria-label="Legg til" title="Legg til">
            <Plus />
          </Button>
        </form>

        {choices.length > 0 && (
          <div
            ref={chipRow}
            id={listId}
            role="listbox"
            aria-orientation="horizontal"
            aria-label="Forslag"
            // The padding keeps the highlight's outline from being clipped.
            // content-box: the measured height is the chips', with the padding around it.
            className="-mx-[3px] mt-[calc(-0.5rem_-_3px)] -mb-[3px] box-content flex flex-wrap gap-2 overflow-hidden p-[3px]"
            style={{ height: fit.height || undefined }}
          >
            {choices.map((s, i) => (
              <Button
                small
                key={s.id}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                aria-hidden={i >= fitting || undefined}
                tabIndex={-1}
                onClick={() => add(s.name)}
                // A long name is cut short rather than pushing past the row.
                className={`max-w-full shrink-0 truncate ${PALE[s.kind]} ${i === active ? 'outline-2 outline-offset-1 outline-black' : ''}`}
              >
                {s.name}
              </Button>
            ))}
          </div>
        )}
      </TopBar>

      <ul className={listClass}>
        {listed.map((entry, i) => {
          const isOpen = open?.entryId === entry.id
          const tabIndex = entry.id === currentId ? 0 : -1
          const ware = isGroceries(entry) ? wares.find((w) => w.id === entry.ware) : undefined
          // In an opened Row with a Ware, the Name renames it.
          const renames = isOpen && !!ware
          const renaming = renames && rename?.entryId === entry.id ? rename : null
          return (
            <li
              key={entry.id}
              ref={isOpen ? openRef : undefined}
              // A heavier rule ends New, so the List below reads as alphabetical again.
              className={`flex min-h-11 flex-col justify-center gap-2 py-2 text-lg ${i === newRows.length - 1 ? 'border-b-2 border-black' : 'border-b border-line'} ${entry.kind === 'groceries' ? '' : `-mx-2 px-2 ${PALE[entry.kind]}`}`}
            >
              <div className="flex items-center gap-3">
                {renaming ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault()
                      // Rendered at once, so the Row's button is there to focus.
                      if (flushSync(saveRename)) focusRow(entry.id)
                    }}
                    className="flex min-w-0 flex-1"
                  >
                    <input
                      autoFocus
                      value={renaming.text}
                      onChange={(e) => setRename({ entryId: entry.id, text: e.target.value })}
                      onFocus={(e) => e.target.select()}
                      maxLength={100}
                      enterKeyHint="done"
                      aria-label="Navn"
                      className="min-w-0 flex-1 p-1 text-lg"
                    />
                  </form>
                ) : (
                  <span
                    onClick={renames ? undefined : () => toggleOpen(entry)}
                    onKeyDown={(e) => onRowKeyDown(e, i)}
                    className={`min-w-0 flex-1 wrap-anywhere ${renames ? '' : 'cursor-pointer'} ${entry.checked ? 'line-through opacity-40' : ''}`}
                  >
                    <button
                      ref={(el) => {
                        if (el) rows.current.set(entry.id, el)
                        else rows.current.delete(entry.id)
                      }}
                      type="button"
                      tabIndex={tabIndex}
                      aria-expanded={isOpen}
                      aria-label={renames ? 'Endre navn' : undefined}
                      onClick={renames ? () => setRename({ entryId: entry.id, text: ware.name }) : undefined}
                      onFocus={() => setCurrent(entry.id)}
                      className={`text-left ${renames ? 'underline' : 'cursor-[inherit] [text-decoration:inherit]'}`}
                    >
                      {entry.text}
                      {!renames && <Note entry={entry} />}
                    </button>
                    {renames && <Note entry={entry} />}
                    {isGroceries(entry) && <DishesLink entry={entry} onDishes={onDishes} tabIndex={tabIndex} />}
                  </span>
                )}
                {!isOpen && addedOf(entry.id)?.fresh && <MoveButtons entry={entry} onMove={move} tabIndex={tabIndex} />}
                {isOpen && (
                  <Button
                    small
                    type="button"
                    onClick={() => {
                      removeEntry(entry.id)
                      setOpen(null)
                      setRename(null)
                      const next = listed[i + 1] ?? listed[i - 1]
                      if (next) focusRow(next.id)
                    }}
                  >
                    Fjern
                  </Button>
                )}
              </div>
              {renaming?.error && <ErrorLine>{renaming.error}</ErrorLine>}
              {isOpen && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    if (renaming) {
                      if (flushSync(saveRename)) focusRow(entry.id)
                      return
                    }
                    saveNote()
                    setOpen(null)
                    focusRow(entry.id)
                  }}
                  className="flex gap-2"
                >
                  <input
                    autoFocus={!renaming}
                    value={open.note}
                    onChange={(e) => setOpen({ ...open, note: e.target.value })}
                    onBlur={saveNote}
                    // Usually replaced rather than amended.
                    onFocus={(e) => e.target.select()}
                    maxLength={200}
                    placeholder="Notat"
                    aria-label="Notat"
                    className="min-w-0 flex-1 p-1 text-base"
                  />
                  <MoveButtons entry={entry} onMove={move} />
                </form>
              )}
              {isOpen && isGroceries(entry) && <OdaProductLine ware={ware} />}
            </li>
          )
        })}
      </ul>

      {picking && (
        <StaplePicker
          wares={wares}
          entries={entries}
          picked={picked}
          setPicked={setPicked}
          onClose={() => {
            // Within the tap, for iOS to bring up the keyboard.
            addField.current?.focus()
            goBack()
          }}
        />
      )}
    </>
  )
}

// The 30 most added Staples not already waiting, most added first, to tick several.
function StaplePicker({
  wares,
  entries,
  picked,
  setPicked,
  onClose,
}: {
  wares: Ware[]
  entries: Groceries[]
  picked: Set<string>
  setPicked: (picked: Set<string>) => void
  onClose: () => void
}) {
  const [staples] = useState(() => {
    const waiting = new Set(entries.filter((e) => !e.checked).map((e) => e.ware))
    return wares
      .filter((w) => isStaple(w) && !waiting.has(w.id))
      .toSorted((a, b) => b.addCount - a.addCount)
      .slice(0, 30)
  })

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  })

  function toggle(id: string) {
    const next = new Set(picked)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setPicked(next)
  }

  return (
    <div
      onClick={onClose}
      className={overlayClass}
    >
      {/* dvh: the phone's visible height, without its address bar. */}
      <div
        role="dialog"
        aria-label="Legg til fra basisvarer"
        onClick={(e) => e.stopPropagation()}
        className={`${dialogClass} max-h-[calc(100dvh_-_4rem)]`}
      >
        <strong className="text-lg">Legg til</strong>
        {staples.length === 0 ? (
          <div className="text-muted">Alle basisvarene står allerede på lista</div>
        ) : (
          // Only the list scrolls, keeping the title and button in view. min-h-0 lets it
          // shrink below its content.
          <ul className={`${listClass} min-h-0 overflow-y-auto`}>
            {staples.map((w, i) => (
              <li key={w.id} className="border-b border-line">
                <label className="flex min-h-11 cursor-pointer items-center gap-3 py-1 text-lg wrap-anywhere">
                  <input
                    type="checkbox"
                    autoFocus={i === 0}
                    checked={picked.has(w.id)}
                    onChange={() => toggle(w.id)}
                    className="size-5 shrink-0"
                  />
                  {w.name}
                </label>
              </li>
            ))}
          </ul>
        )}
        {picked.size > 0 ? <MainAction onClick={onClose}>Legg til {picked.size}</MainAction> : <Button onClick={onClose}>Lukk</Button>}
      </div>
    </div>
  )
}

// Who's signed in, as initials in the top right of the ⋮ menu, opening the full name,
// "Koble fra Oda" while they have an Oda Link of their own, and Logg ut below them. Rarely
// needed, so kept small and one tap away. Unlinking forgets the tokens without asking, as linking
// again is cheap.
function Account({ user, onUnlinked }: { user: User; onUnlinked: () => void }) {
  const [open, setOpen] = useState(false)
  const [linked, setLinked] = useState(false)
  const [unlinking, setUnlinking] = useState(false)
  const [unlinkError, setUnlinkError] = useState(false)

  useEffect(() => {
    if (!open) return
    let current = true
    isLinked().then(
      (l) => current && setLinked(l),
      () => {},
    )
    return () => {
      current = false
    }
  }, [open])

  async function unlink() {
    setUnlinking(true)
    setUnlinkError(false)
    try {
      await unlinkOda()
      setLinked(false)
      onUnlinked()
    } catch {
      setUnlinkError(true)
    } finally {
      setUnlinking(false)
    }
  }
  const ref = useRef<HTMLDivElement>(null)
  const name = user.displayName ?? user.email ?? ''
  const words = name.split(/[\s@.]+/).filter(Boolean)
  const initials = (words.length > 1 ? words[0][0] + words[words.length - 1][0] : (words[0]?.[0] ?? '?')).toUpperCase()

  useEffect(() => {
    if (!open) return
    function onPointerDown(e: PointerEvent) {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  return (
    <div ref={ref} className="flex flex-col items-end gap-2">
      <button
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-label={`Konto: ${name}`}
        title={name}
        className={`size-11 rounded-full bg-subtle font-bold ${initials.length > 1 ? 'text-sm' : 'text-lg'}`}
      >
        {initials}
      </button>
      {open && (
        <div className="flex flex-col gap-2 self-stretch border-b border-line pb-2 text-sm text-muted">
          {user.displayName && <span className="text-black">{user.displayName}</span>}
          {user.email && <span>{user.email}</span>}
          {linked && (
            <Button small onClick={unlink} disabled={unlinking} className="self-start">
              {unlinking ? 'Kobler fra Oda …' : 'Koble fra Oda'}
            </Button>
          )}
          {unlinkError && <ErrorLine>Fikk ikke koblet fra Oda</ErrorLine>}
          <Button small onClick={() => signOut()} className="self-start">
            Logg ut
          </Button>
        </div>
      )}
    </div>
  )
}

// The Ware's Oda Product, opening on oda.com, or "Aldri fra Oda". Changing it is removing it
// and choosing again, searching Oda in its place.
function OdaProductLine({ ware }: { ware?: Ware }) {
  const [searching, setSearching] = useState(false)
  if (!ware) return null

  return (
    <div className="flex flex-col gap-2 text-sm text-muted">
      {ware.neverOda ? (
        <div className="flex items-center gap-3">
          Aldri fra Oda
          <ClearButton label="Fjern Aldri fra Oda" onClick={() => setNeverOda(ware.id, false)} />
        </div>
      ) : ware.oda ? (
        <div className="flex items-center gap-3">
          <a href={odaProductUrl(ware.oda.id)} target="_blank" rel="noreferrer">
            {ware.oda.name}
            {ware.oda.packText && ` · ${ware.oda.packText}`}
          </a>
          <ClearButton label="Fjern Oda-produkt" onClick={() => setOdaProduct(ware.id, null)} />
        </div>
      ) : searching ? (
        <OdaSearch ware={ware} onClose={() => setSearching(false)} />
      ) : (
        <Button small onClick={() => setSearching(true)} className="self-start">
          Velg Oda-produkt
        </Button>
      )}
    </div>
  )
}

// Suggested or picked in the choosing, by Ware id, not yet saved.
type Picks = Record<string, OdaResult>

const toOdaProduct = (p: OdaProduct) => ({
  id: p.id,
  name: p.name,
  packText: p.packText,
})

function ClearButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    // Inside a line of text, so it overhangs the line rather than making it taller.
    <IconButton onClick={onClick} aria-label={label} title={label} className="-my-3 text-black">
      <Cross />
    </IconButton>
  )
}

// A search field over Oda with its results below it: ↑/↓ to move, Enter to pick, Esc to close
// the list and Esc again, or leaving it, to close the search. It searches as you type, starting
// with the Ware's name. A pasted link to an Oda Product picks it when the search finds that id.
// The last row marks the Ware never from Oda.
type OdaRow = OdaResult | 'more' | 'never'

// onPick takes the pick instead of saving it on the Ware.
function OdaSearch({ ware, onClose, onPick }: { ware: Ware; onClose: () => void; onPick?: (p: OdaResult) => void }) {
  const [query, setQuery] = useState(ware.name)
  // 'idle' while the text is too short to search.
  const [search, setSearch] = useState<Search | 'idle' | 'searching' | 'error'>('searching')
  const [all, setAll] = useState(false)
  const [message, setMessage] = useState('')
  const latest = useRef(0)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  function pick(p: OdaResult) {
    if (onPick) onPick(p)
    else setOdaProduct(ware.id, toOdaProduct(p))
    onClose()
  }

  async function run(q: string) {
    const n = ++latest.current
    const link = parseOdaUrl(q)
    setAll(false)
    setMessage('')
    if (link && !link.words) {
      setSearch({ linked: true, products: [] })
      setMessage('Fant ikke produktet fra lenken')
      return
    }
    setSearch('searching')
    try {
      const result = await searchOda(link ? link.words : q)
      if (n !== latest.current) return
      setSearch(result)
      if (!link || !result.linked) return
      const hit = result.products.find((p) => p.id === link.id)
      if (!hit) setMessage('Fant ikke produktet fra lenken')
      else pick(hit)
    } catch {
      if (n === latest.current) setSearch('error')
    }
  }

  // Waits for a pause in typing, except for a pasted link. Earlier results go at once, so
  // nothing in the list moves under the pointer.
  function schedule(q: string) {
    clearTimeout(timer.current)
    latest.current++
    setMessage('')
    const t = q.trim()
    if (parseOdaUrl(t)) run(t)
    else if (t.length < 2) setSearch('idle')
    else {
      setSearch('searching')
      timer.current = setTimeout(() => run(t), 400)
    }
  }

  // Searches once, when the search opens.
  useEffect(() => {
    const n = ++latest.current
    searchOda(ware.name).then(
      (result) => n === latest.current && setSearch(result),
      () => n === latest.current && setSearch('error'),
    )
    return () => clearTimeout(timer.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const products = typeof search === 'object' && search.linked ? search.products : []
  // Rows only for a finished search.
  const rows: OdaRow[] =
    typeof search === 'object' && search.linked
      ? [...(all ? products : products.slice(0, 5)), ...(!all && products.length > 5 ? ['more' as const] : []), 'never' as const]
      : []

  const { isOpen, highlightedIndex, getInputProps, getMenuProps, getItemProps } = useCombobox<OdaRow>({
    items: rows,
    inputValue: query,
    selectedItem: null,
    initialIsOpen: true,
    itemToString: (row) => (typeof row === 'object' && row ? row.name : ''),
    onInputValueChange: ({ inputValue, type }) => {
      if (type !== useCombobox.stateChangeTypes.InputChange) return
      setQuery(inputValue)
      schedule(inputValue)
    },
    onSelectedItemChange: ({ selectedItem }) => {
      if (selectedItem === 'more') setAll(true)
      else if (selectedItem === 'never') {
        setNeverOda(ware.id, true)
        onClose()
      } else if (selectedItem) pick(selectedItem)
    },
    stateReducer: (state, { type, changes }) => {
      // Leaving the field never picks, and "Flere" keeps the list open where it was.
      if (type === useCombobox.stateChangeTypes.InputBlur)
        return {
          ...changes,
          selectedItem: state.selectedItem,
          inputValue: state.inputValue,
        }
      if (changes.selectedItem === 'more')
        return {
          ...changes,
          isOpen: true,
          inputValue: state.inputValue,
          highlightedIndex: state.highlightedIndex,
        }
      return changes
    },
  })

  const listed = isOpen && rows.length > 0

  return (
    <div
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) onClose()
      }}
      // Esc is the search's own, so it doesn't also close the Entry around it.
      onKeyDown={(e) => e.key === 'Escape' && e.nativeEvent.stopPropagation()}
      className="flex flex-col gap-2"
    >
      <div className="flex flex-col">
        <input
          {...getInputProps({
            autoFocus: true,
            onFocus: (e) => e.target.select(),
            onKeyDown: (e) => {
              // Esc with the list closed closes the search.
              if (e.key === 'Escape' && !isOpen) {
                ;(e.nativeEvent as { preventDownshiftDefault?: boolean }).preventDownshiftDefault = true
                onClose()
              }
            },
          })}
          maxLength={200}
          placeholder="Søk, eller lim inn lenke fra oda.com"
          aria-label="Søk på Oda"
          className={`p-2 text-base ${listed ? 'border-b-line' : ''}`}
        />
        <ul {...getMenuProps()} className={listed ? 'border-x border-b border-black' : ''}>
          {listed &&
            rows.map((row, index) => {
              return (
                <li
                  key={typeof row === 'object' ? row.id : row}
                  {...getItemProps({ item: row, index })}
                  className={`flex min-h-11 items-center px-2 py-1 wrap-anywhere cursor-pointer text-black ${highlightedIndex === index ? 'bg-subtle' : ''}`}
                >
                  {row === 'more' ? (
                    'Flere...'
                  ) : row === 'never' ? (
                    'Aldri fra Oda'
                  ) : (
                    <>
                      {row.name}
                      {row.packText && ` · ${row.packText}`}
                      {row.price !== null && ` · ${row.price.toFixed(2).replace('.', ',')} kr`}
                      {!row.available && ' · ikke tilgjengelig'}
                    </>
                  )}
                </li>
              )
            })}
        </ul>
      </div>
      {search === 'searching' && <StatusLine>Søker …</StatusLine>}
      {search === 'error' && <ErrorLine>Oda svarer ikke</ErrorLine>}
      {typeof search === 'object' && !search.linked && (
        <Button small onClick={() => linkOda()} className="self-start">
          Koble til Oda
        </Button>
      )}
      {message && <ErrorLine>{message}</ErrorLine>}
      {typeof search === 'object' && search.linked && products.length === 0 && !message && <div className="text-muted">Ingen treff</div>}
    </div>
  )
}

const varer = (n: number) => `${n} ${n === 1 ? 'vare' : 'varer'}`

// "Doing it": Groceries in the store, and Chores and Admin, one category at a time, or with
// none chosen, all of them grouped by category.
function Handling({
  entries,
  filter,
  setFilter,
  onDishes,
}: {
  entries: Entry[]
  filter: Kind | null
  setFilter: (kind: Kind | null) => void
  onDishes: (entry: Groceries) => void
}) {
  const groceries = entries.filter(isGroceries)
  const shown = filter ? [filter] : KINDS.filter((k) => entries.some((e) => e.kind === k))
  return (
    <>
      <div className="flex gap-2">
        {KINDS.map((k) => (
          <KindButton
            key={k}
            kind={k}
            selected={filter === k}
            aria-pressed={filter === k}
            onClick={() => setFilter(filter === k ? null : k)}
            className="flex-1"
          />
        ))}
      </div>
      {shown.map((k) => (
        <section key={k} className="flex flex-col">
          {!filter && <h2 className="m-0 py-2 text-lg font-bold">{KIND_NAMES[k]}</h2>}
          {k === 'groceries' ? <Store entries={groceries} onDishes={onDishes} /> : <Tasks entries={entries.filter((e): e is Task => e.kind === k)} />}
        </section>
      ))}
    </>
  )
}

// A category of Tasks by priority, tinted, one tap to check off. Those nobody has prioritized are
// marked "Ny": a tap beside the Box only clears that, as does dragging.
function Tasks({ entries }: { entries: Task[] }) {
  // A drop's orders show at once and until Firestore has them, as in Store.
  const [dropped, setDropped] = useState<Map<string, number> | null>(null)
  const order = (t: Task) => dropped?.get(t.id) ?? taskOrder(t)
  const sorted = inOrder(entries, order)
  function drop(moved: Task, to: number) {
    const writes = dropTask(
      sorted.filter((t) => t !== moved),
      moved,
      to,
      order,
    )
    setDropped(new Map(writes))
    prioritizeAt(moved.id, writes)
      .catch(console.error)
      .finally(() => setDropped(null))
  }
  return (
    <DragList
      entries={sorted}
      onDrop={drop}
      row={(task, drag) => {
        const isNew = !task.prioritized && !task.checked
        return (
          <HandlingRow
            key={task.id}
            entry={task}
            drag={drag}
            onToggle={(on) => {
              toggleEntry(task.id, on)
              if (isNew) prioritize(task.id)
            }}
            onTap={isNew ? () => prioritize(task.id) : undefined}
            mark={isNew && <span className={`shrink-0 text-base font-bold ${NEW_MARK[task.kind]}`}>Ny</span>}
          >
            <Note entry={task} />
          </HandlingRow>
        )
      }}
    />
  )
}

// How a Row on Handling takes part in dragging: `grip` starts it, `slot` is its empty place in the
// list, and `lifted` the copy of it that follows the pointer.
type RowDrag = { grip: (e: ReactPointerEvent<HTMLElement>) => void; slot?: boolean; lifted?: CSSProperties }

// A Row on Handling: one tap anywhere but the Grip checks it off, or does `onTap` if it's given and
// the tap is beside the Box. Tinted if it's a Task.
function HandlingRow({
  entry,
  drag,
  onToggle,
  onTap,
  mark,
  children,
}: {
  entry: Entry
  drag?: RowDrag
  onToggle: (on: boolean) => void
  onTap?: () => void
  mark?: ReactNode
  children: ReactNode
}) {
  const lifted = drag?.lifted
  const look = lifted
    ? `fixed z-2 box-border outline-2 -outline-offset-2 outline-black ${PALE[entry.kind] || 'bg-white'}`
    : drag?.slot
      ? 'bg-subtle *:invisible'
      : PALE[entry.kind]
  return (
    <li
      data-entry={lifted ? undefined : entry.id}
      aria-hidden={!!lifted || undefined}
      inert={!!lifted}
      style={lifted}
      className={`flex min-h-11 items-center gap-3 border-b border-line py-2 text-lg ${entry.kind === 'groceries' ? '' : `px-2 ${lifted ? '' : '-mx-2'}`} ${entry.checked ? 'opacity-40' : ''} ${look}`}
    >
      <label
        onClick={(e) => {
          if (!onTap || e.target instanceof HTMLInputElement) return
          e.preventDefault()
          onTap()
        }}
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-3"
      >
        <input type="checkbox" checked={entry.checked} onChange={(e) => onToggle(e.target.checked)} className="size-6 shrink-0" />
        <span className={`min-w-0 flex-1 wrap-anywhere ${entry.checked ? 'line-through' : ''}`}>
          {entry.text}
          {children}
        </span>
        {mark}
      </label>
      {drag && !entry.checked && (
        <div
          aria-label={`Flytt ${entry.text}`}
          onPointerDown={drag.grip}
          className="-my-2 flex size-11 shrink-0 cursor-grab touch-none items-center justify-center text-2xl select-none"
        >
          <Grip />
        </div>
      )}
    </li>
  )
}

// A list whose Rows are dragged by their Grips. `entries` come in order, and a drop says which one
// landed where among the others.
function DragList<E extends Entry>({
  entries,
  onDrop,
  row,
}: {
  entries: E[]
  onDrop: (moved: E, to: number) => void
  row: (entry: E, drag: RowDrag) => ReactNode
}) {
  // While dragging, the dragged Entry, the index it would land at (its empty slot shows
  // there live), and where the pointer is, which the lifted Row follows.
  const [drag, setDrag] = useState<{
    id: string
    to: number
    y: number
    grab: number
    left: number
    width: number
  } | null>(null)
  const list = useRef<HTMLUListElement>(null)
  const dragged = drag && entries.find((e) => e.id === drag.id)
  const shown = dragged ? entries.filter((e) => e !== dragged).toSpliced(drag.to, 0, dragged) : entries
  const dropAt = (id: string, y: number) =>
    entries.filter((e) => {
      const r = e.id !== id && list.current?.querySelector(`[data-entry="${e.id}"]`)?.getBoundingClientRect()
      return r && r.top + r.height / 2 < y
    }).length
  // Listens on window: reordering moves the dragged row in the DOM, which would lose pointer
  // capture. The listeners reach the latest drop through a ref.
  const drop = (id: string, to: number) => {
    const moved = entries.find((e) => e.id === id)
    if (moved) onDrop(moved, to)
  }
  const dropRef = useRef(drop)
  useLayoutEffect(() => {
    dropRef.current = drop
  })
  const dragId = drag?.id
  useEffect(() => {
    if (!dragId) return
    let to = -1
    const move = (e: PointerEvent) => {
      to = dropAt(dragId, e.clientY)
      setDrag((d) => d && { ...d, to, y: e.clientY })
    }
    const up = () => {
      if (to >= 0) dropRef.current(dragId, to)
      setDrag(null)
    }
    const cancel = () => setDrag(null)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', cancel)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', cancel)
    }
    // dropAt reads only refs and the rows, which the drag doesn't change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dragId])

  const gripOf = (entry: E, i: number) => (e: ReactPointerEvent<HTMLElement>) => {
    e.preventDefault()
    const r = e.currentTarget.closest('li')!.getBoundingClientRect()
    setDrag({ id: entry.id, to: i, y: e.clientY, grab: e.clientY - r.top, left: r.left, width: r.width })
  }

  // The dragged Entry's Row stays in the list as its empty slot, and a lifted copy follows
  // the pointer.
  return (
    <ul ref={list} className={listClass}>
      {shown.map((e, i) => row(e, { grip: gripOf(e, i), slot: e === dragged }))}
      {dragged && (
        <Fragment key="lifted">
          {row(dragged, {
            grip: gripOf(dragged, drag.to),
            lifted: { top: drag.y - drag.grab, left: drag.left, width: drag.width },
          })}
        </Fragment>
      )}
    </ul>
  )
}

// "I'm in the store": Groceries, unchecked first, big text, one tap to check off.
function Store({ entries, onDishes }: { entries: Groceries[]; onDishes: (entry: Groceries) => void }) {
  // Entries checked off here stay in place until the screen sleeps or another tab opens
  // (which unmounts Handling), so the List doesn't jump around while shopping.
  const [lingering, setLingering] = useState<Set<string>>(new Set())
  function toggle(id: string, on: boolean) {
    toggleEntry(id, on)
    setLingering((l) => {
      const next = new Set(l)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })
  }
  useEffect(() => {
    const onHide = () => document.hidden && setLingering(new Set())
    document.addEventListener('visibilitychange', onHide)
    return () => document.removeEventListener('visibilitychange', onHide)
  }, [])
  const inPlace = (e: Groceries) => !e.checked || lingering.has(e.id)

  // In Store Order. A drop's orders show at once and until Firestore has them, so the old
  // order doesn't flash back.
  const wares = useWares()
  const [dropped, setDropped] = useState<Map<string, number> | null>(null)
  const order = (e: Groceries) => dropped?.get(e.ware) ?? storeOrder(e, wares)
  const unchecked = inOrder(entries.filter(inPlace), order)
  const checked = inOrder(
    entries.filter((e) => !inPlace(e)),
    order,
  )

  // An Entry not yet timed counts as added now.
  function drop(moved: Groceries, to: number) {
    const now = Date.now()
    const others = unchecked.filter((e) => e !== moved)
    const writes = dropOrders(others, moved, to, wares, (e) => Math.min(order(e), now))
    setDropped(new Map(writes))
    setOrders(writes)
      .catch(console.error)
      .finally(() => setDropped(null))
  }
  const row = (entry: Groceries, drag?: RowDrag) => (
    <HandlingRow key={entry.id} entry={entry} drag={drag} onToggle={(on) => toggle(entry.id, on)}>
      <Details entry={entry} onDishes={onDishes} />
    </HandlingRow>
  )

  return (
    <>
      <DragList entries={unchecked} onDrop={drop} row={row} />
      {/* Folded away below the List, so checking off the first Entry doesn't push the List down. */}
      {checked.length > 0 && (
        <details className="group">
          <summary className="list-none py-2 text-lg font-bold [&::-webkit-details-marker]:hidden">
            <FoldMark /> Avkrysset ({checked.length})
          </summary>
          <div className="flex flex-col gap-3">
            <ul className={listClass}>{checked.map((e) => row(e))}</ul>
            <Button small onClick={() => removeEntries(checked)} className="self-end">
              Fjern avkryssede
            </Button>
          </div>
        </details>
      )}
    </>
  )
}

type Row = { entry: Groceries; ware?: Ware }

// The unchecked Entries for step 1, alphabetically: Wares never from Oda apart (outside), "Nye
// varer" whose Wares have no Oda Product (fresh), and "Tidligere kjøpte varer" (known). Only known
// ones start ticked: a suggestion is checked by ticking it. Chosen are the ticked ones.
function chooseRows(entries: Groceries[], wares: Ware[], ticks: Record<string, boolean>) {
  const rows: Row[] = entries
    .filter((e) => !e.checked)
    .map((entry) => ({ entry, ware: wares.find((w) => w.id === entry.ware) }))
    .sort((a, b) => a.entry.text.localeCompare(b.entry.text, 'nb'))
  const inside = rows.filter((r) => !r.ware?.neverOda)
  const ticked = (r: Row) => ticks[r.entry.id] ?? !!r.ware?.oda
  return {
    outside: rows.filter((r) => r.ware?.neverOda),
    fresh: inside.filter((r) => !r.ware?.oda),
    known: inside.filter((r) => r.ware?.oda),
    chosen: inside.filter(ticked),
    ticked,
  }
}


// Oda: an Oda Order in three steps, kept on this device only, and kept while other tabs are open:
// the Oda Products, the Pack Counts, then filling the Basket, which checks the Entries off and
// hands over to oda.com. "Koble til Oda" when the Family Member has no working Oda Link of their
// own. refresh changes when the Oda Link does, from the ⋮ menu.
function OdaTab({
  entries,
  layers,
  refresh,
  onDishes,
}: {
  entries: Groceries[]
  layers: Layer[]
  refresh: number
  onDishes: (entry: Groceries) => void
}) {
  const wares = useWares()
  const [ticks, setTicks] = useState<Record<string, boolean>>({})
  const { chosen } = chooseRows(entries, wares, ticks)
  // The Pack Counts need an Oda Product for every chosen Entry, which going Forward to them, or an
  // Off Sale product, may not give.
  const countable = chosen.length > 0 && chosen.every((r) => r.ware?.oda)
  const step = layerOf(layers, 'handover') ? 'handover' : layerOf(layers, 'counts') && countable ? 'counts' : 'products'
  // Counts the fills, as each changes the Basket.
  const [fills, setFills] = useState(0)
  const [filling, setFilling] = useState(false)
  const [fillError, setFillError] = useState('')
  // Read again on each step, and after filling.
  const basket = useBasket(`${refresh} ${step} ${fills}`)
  const [linking, setLinking] = useState(false)
  // Oda Products picked or suggested for Wares without one, saved on the Wares at "Neste".
  const [picks, setPicks] = useState<Picks>({})
  // Wares suggestions have been asked for, so each is asked once, and those whose answer is in.
  const suggested = useRef(new Set<string>())
  const [answered, setAnswered] = useState(new Set<string>())
  // Pack Counts the Family Member has set, by Oda Product. The others start from the dishes.
  const [counts, setCounts] = useState<Record<number, number>>({})
  // After an Off Sale product, in step 1's Top Bar; after skipping, on the handover page.
  const [notice, setNotice] = useState('')
  useEffect(warmUp, [])
  // Each step starts at the top, so after an Off Sale product "Nye varer" is in view.
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [step])

  if (basket && basket !== 'error' && !basket.linked) {
    return (
      <div className="flex flex-col gap-2">
        <MainAction
          disabled={linking}
          onClick={() => {
            setLinking(true)
            linkOda().catch(() => setLinking(false))
          }}
          className="self-start"
        >
          Koble til Oda
        </MainAction>
        {linkResult === 'error' && <ErrorLine>Koblingen ble ikke fullført</ErrorLine>}
      </div>
    )
  }

  // Whether the Pack Counts are still what's open: Back leaves them while the Basket is being
  // filled, and the outcome then shows on step 1.
  const atCounts = () => currentSpot().layers.at(-1)?.kind === 'counts'
  const toProducts = (notice: string) => {
    setNotice(notice)
    if (atCounts()) goBack()
  }

  if (step === 'handover') {
    return <Handover url={basket && basket !== 'error' && basket.linked ? basket.url : ODA_CART} notice={notice} onDone={goBack} />
  }
  if (step === 'counts' || filling) {
    return (
      <CountsStep
        chosen={chosen.map((r) => r.entry)}
        wares={wares}
        counts={counts}
        setCounts={setCounts}
        filling={filling}
        setFilling={setFilling}
        error={fillError}
        onDishes={onDishes}
        onBack={goBack}
        onError={(message) => (atCounts() || !message ? setFillError(message) : setNotice(message))}
        onFilled={(skipped) => {
          // The Oda Order is over, and the next starts afresh: the filled Entries are checked off
          // and gone from step 1 anyway.
          setTicks({})
          setPicks({})
          setCounts({})
          setFills((n) => n + 1)
          const note = skipped.length > 0 ? `Allerede avkrysset, så ikke fylt: ${skipped.join(', ')}` : ''
          if (atCounts()) {
            setNotice(note)
            replaceLayer({ kind: 'handover' })
          } else setNotice(['Handlekurven er fylt.', note].filter(Boolean).join(' '))
        }}
        onNothing={(skipped) => toProducts(`Allerede avkrysset: ${skipped.join(', ')}. Handlekurven er ikke endret.`)}
        onOffSale={(names) => {
          // Those Wares lost their Oda Product, and get a suggestion again.
          const ids = new Set(wares.filter((w) => names.includes(w.name)).map((w) => w.id))
          setPicks((all) => Object.fromEntries(Object.entries(all).filter(([id]) => !ids.has(id))))
          for (const id of ids) suggested.current.delete(id)
          setAnswered((all) => new Set([...all].filter((id) => !ids.has(id))))
          // Still chosen, though without an Oda Product they would start unticked.
          const lost = chosen.filter((r) => r.ware && ids.has(r.ware.id)).map((r) => [r.entry.id, true])
          setTicks((all) => ({ ...all, ...Object.fromEntries(lost) }))
          toProducts(`Ikke lenger tilgjengelig på Oda: ${names.join(', ')}. Velg et nytt Oda-produkt. Handlekurven er ikke endret.`)
        }}
      />
    )
  }
  return (
    <ProductsStep
      basketLine={<BasketLine basket={basket} />}
      entries={entries}
      wares={wares}
      ticks={ticks}
      setTicks={setTicks}
      picks={picks}
      setPicks={setPicks}
      suggested={suggested}
      answered={answered}
      setAnswered={setAnswered}
      notice={notice}
      onDishes={onDishes}
      onNext={() => {
        setNotice('')
        setFillError('')
        openLayer({ kind: 'counts' })
      }}
    />
  )
}

const ODA_CART = 'https://oda.com/no/cart/'

// A Icon Box linking to the Basket on oda.com, with how many items it holds; faint while it's
// fetched.
function BasketLine({ basket }: { basket: Basket | 'error' | null }) {
  if (basket === 'error') return <ErrorLine>Oda svarer ikke</ErrorLine>
  if (basket === null || !basket.linked) {
    return (
      <span
        role="status"
        aria-label="Oda: henter handlekurven …"
        className="inline-flex h-11 min-w-11 items-center justify-center border border-faint px-2 text-faint"
      >
        <Cart className="text-2xl" />
      </span>
    )
  }
  return (
    <a
      href={basket.url}
      target="_blank"
      rel="noreferrer"
      aria-label={`Oda: ${varer(basket.items)} i handlekurven`}
      title={`Oda: ${varer(basket.items)} i handlekurven`}
      className="inline-flex h-11 min-w-11 items-center justify-center gap-1 border border-black px-2 text-black no-underline"
    >
      <Cart className="text-2xl" />
      {basket.items > 0 && <span className="text-lg">({basket.items})</span>}
    </a>
  )
}

// Step 1, which unchecked Entries to order from Oda and their Oda Products: "Nye varer" first, then
// "Tidligere kjøpte varer", each alphabetically. A Ware without an Oda Product gets one suggested
// once: the first search hit for its name, preferring one that's available. "Neste" saves the
// picks of ticked Entries on their Wares, and needs every ticked Entry to have an Oda Product.
// Wares never from Oda wait, folded, at the bottom.
function ProductsStep({
  basketLine,
  entries,
  wares,
  ticks,
  setTicks,
  picks,
  setPicks,
  suggested,
  answered,
  setAnswered,
  notice,
  onDishes,
  onNext,
}: {
  basketLine: ReactNode
  entries: Groceries[]
  wares: Ware[]
  ticks: Record<string, boolean>
  setTicks: (ticks: Record<string, boolean>) => void
  picks: Picks
  setPicks: (update: (picks: Picks) => Picks) => void
  suggested: RefObject<Set<string>>
  answered: Set<string>
  setAnswered: (update: (answered: Set<string>) => Set<string>) => void
  notice: string
  onDishes: (entry: Groceries) => void
  onNext: () => void
}) {
  const [unfolded, setUnfolded] = useState(false)
  const [tried, setTried] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const { outside, fresh, known, chosen, ticked } = chooseRows(entries, wares, ticks)
  const pickOf = (r: Row) => (r.ware && !r.ware.oda ? picks[r.ware.id] : undefined)
  const lacking = new Set(chosen.filter((r) => !r.ware?.oda && !pickOf(r)).map((r) => r.entry.id))
  // Until the answer is in, so "Velg Oda-produkt" doesn't flash first.
  const awaiting = fresh.some((r) => r.ware && !answered.has(r.ware.id))

  // Wares that have no Oda Product and haven't been suggested for yet, as they arrive: back from
  // linking Oda the app opens here, and the Wares or Entries can come first.
  useEffect(() => {
    const want = fresh.flatMap((r) => (r.ware && !suggested.current.has(r.ware.id) ? [r.ware] : []))
    if (want.length === 0) return
    for (const w of want) suggested.current.add(w.id)
    suggestOda(want.map((w) => w.name))
      .then((res) => {
        if (!res.linked) return
        const next: Picks = {}
        want.forEach((w, i) => {
          const p = res.products[i].find((p) => p.available) ?? res.products[i][0]
          if (p) next[w.id] = p
        })
        // A pick made while the suggestions were on their way wins.
        setPicks((picks) => ({ ...next, ...picks }))
      })
      .catch(() => {})
      .finally(() => setAnswered((all) => new Set([...all, ...want.map((w) => w.id)])))
  }, [fresh, suggested, setPicks, setAnswered])

  const row = (r: Row) => {
    const marked = tried && lacking.has(r.entry.id)
    return (
      <li key={r.entry.id} className="flex min-h-11 flex-col justify-center gap-1 border-b border-line py-2 text-lg">
        <label className="flex cursor-pointer items-center gap-3">
          <input
            type="checkbox"
            checked={ticked(r)}
            onChange={(e) => setTicks({ ...ticks, [r.entry.id]: e.target.checked })}
            className="size-5 shrink-0"
          />
          <span className={`min-w-0 wrap-anywhere ${marked ? 'font-semibold text-danger' : 'font-normal'}`}>
            {r.entry.text}
            <Details entry={r.entry} onDishes={onDishes} />
          </span>
        </label>
        <div className="pl-8">
          {r.ware?.oda ? (
            <OdaProductLine ware={r.ware} />
          ) : (
            r.ware && (
              <PickLine
                ware={r.ware}
                picks={picks}
                suggesting={awaiting}
                onPick={(p) => {
                  setPicks((picks) => ({ ...picks, [r.ware!.id]: p }))
                  setTicks({ ...ticks, [r.entry.id]: true })
                }}
              />
            )
          )}
        </div>
      </li>
    )
  }
  // Nye varer say once, under their heading, that their suggestions are on the way.
  const section = (title: string, rs: Row[], status?: string) =>
    rs.length > 0 && (
      <section className="flex flex-col gap-2">
        <h3 className="text-lg font-bold">{title}</h3>
        {status && <StatusLine>{status}</StatusLine>}
        <ul className={listClass}>{rs.map(row)}</ul>
      </section>
    )

  async function next() {
    setTried(true)
    setError('')
    if (lacking.size > 0) return
    setSaving(true)
    try {
      const links = chosen.flatMap((r): [string, OdaProduct][] => {
        const p = pickOf(r)
        return r.ware && p ? [[r.ware.id, toOdaProduct(p)]] : []
      })
      if (links.length > 0) await setOdaProducts(links)
      onNext()
    } catch {
      setError('Fikk ikke lagret Oda-produktene')
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      {/* The Basket, the next step and what to notice stay in reach however long the list is. */}
      <TopBar className="gap-2">
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">{basketLine}</div>
          <MainAction onClick={next} disabled={chosen.length === 0 || saving}>
            Neste
          </MainAction>
        </div>
        {notice && <Notice>{notice}</Notice>}
        {tried && lacking.size > 0 && <ErrorLine>Alle varer må ha et Oda-produkt</ErrorLine>}
        {error && <ErrorLine>{error}</ErrorLine>}
      </TopBar>
      {section('Nye varer', fresh, awaiting ? 'Finner Oda-produkter …' : undefined)}
      {section('Tidligere kjøpte varer', known)}
      {outside.length > 0 && (
        <div className="flex flex-col gap-2">
          <TextButton onClick={() => setUnfolded(!unfolded)} aria-expanded={unfolded} className="self-start py-2 text-lg font-bold">
            <FoldMark open={unfolded} /> Utenfor Oda ({outside.length})
          </TextButton>
          {unfolded && (
            <ul className={listClass}>
              {outside.map((r) => (
                <li key={r.entry.id} className="flex min-h-11 flex-col justify-center gap-1 border-b border-line py-2 text-muted">
                  <span>
                    {r.entry.text}
                    <Details entry={r.entry} onDishes={onDishes} />
                  </span>
                  <div className="flex items-center gap-3 text-sm">
                    Aldri fra Oda
                    {/* Moves the Entry up, unticked. */}
                    <ClearButton
                      label="Fjern Aldri fra Oda"
                      onClick={() => {
                        setTicks({ ...ticks, [r.entry.id]: false })
                        setNeverOda(r.entry.ware, false)
                      }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </>
  )
}

// Covers the whole screen, tabs too, while Oda works on the Basket, which can take several seconds.
function FillingBasket() {
  return (
    <div role="status" className="fixed inset-0 z-3 flex items-center justify-center bg-white text-lg">
      Fyller handlekurven …
    </div>
  )
}

// An Oda Product's Pack Count, from 0 to 20. With no count yet it's empty and its buttons are
// disabled. Everything keeps its place, so nothing moves when the count arrives. What it has to say
// shows on its own row.
function PackStepper({ count, note, onChange }: { count: number | null; note: string; onChange: (count: number) => void }) {
  return (
    <div className="flex items-center">
      <IconButton aria-label="Færre pakker" disabled={count === null || count <= 0} onClick={() => onChange(count! - 1)} className="-ml-3">
        <Minus />
      </IconButton>
      <span aria-label="Antall pakker" className="min-w-[2ch] text-center text-lg">
        {count}
      </span>
      <IconButton aria-label="Flere pakker" disabled={count === null || count >= MAX_PACKS} onClick={() => onChange(count! + 1)}>
        <Plus />
      </IconButton>
      {note && <span className="text-accent">{note}</span>}
    </div>
  )
}

const lineClass = 'text-sm text-muted'

// An Oda Product picked or suggested in step 1, not yet saved on the Ware. It reads like a saved
// one, linking to oda.com; × opens the search in its place, starting with the Ware's name.
function PickLine({
  ware,
  picks,
  suggesting,
  onPick,
}: {
  ware: Ware
  picks: Picks
  suggesting: boolean
  onPick: (p: OdaResult) => void
}) {
  const [searching, setSearching] = useState(false)
  const pick: OdaResult | undefined = picks[ware.id]
  if (searching) {
    return (
      <div className={lineClass}>
        <OdaSearch ware={ware} onPick={onPick} onClose={() => setSearching(false)} />
      </div>
    )
  }
  if (pick) {
    return (
      <div className={`${lineClass} flex items-center gap-3`}>
        <a href={odaProductUrl(pick.id)} target="_blank" rel="noreferrer">
          {pick.name}
          {pick.packText && ` · ${pick.packText}`}
        </a>
        {!pick.available && 'ikke tilgjengelig'}
        <ClearButton label="Bytt Oda-produkt" onClick={() => setSearching(true)} />
      </div>
    )
  }
  // Said once for the Section, not on every line.
  if (suggesting) return null
  return (
    <Button small onClick={() => setSearching(true)}>
      Velg Oda-produkt
    </Button>
  )
}

// One Oda Product of the chosen Entries, with those Entries alphabetically.
type ProductNeeds = { product: OdaProduct; entries: Groceries[] }

// The chosen Entries by their Wares' Oda Products, alphabetically by product.
function byProduct(chosen: Groceries[], wares: Ware[]): ProductNeeds[] {
  const needs = new Map<number, ProductNeeds>()
  for (const entry of chosen.toSorted((a, b) => a.text.localeCompare(b.text, 'nb'))) {
    const product = wares.find((w) => w.id === entry.ware)?.oda
    if (!product) continue
    const found = needs.get(product.id)
    if (found) found.entries.push(entry)
    else needs.set(product.id, { product, entries: [entry] })
  }
  return [...needs.values()].sort((a, b) => a.product.name.localeCompare(b.product.name, 'nb'))
}

const needsAmounts = (needs: ProductNeeds) => needs.entries.some((e) => hasAmounts(e.dishes ?? []))

// The products whose Pack Size must be read: an Entry has amounts, and no Ware has saved one.
const unreadOf = (products: ProductNeeds[], wares: Ware[]) => products.filter((needs) => needsAmounts(needs) && !savedSize(needs, wares))

// The first saved Pack Size among the Wares of the product's Entries, which are alphabetical.
function savedSize(needs: ProductNeeds, wares: Ware[]) {
  for (const entry of needs.entries) {
    const oda = wares.find((w) => w.id === entry.ware)?.oda
    if (oda?.id === needs.product.id && oda.packGrams) return oda
  }
}

// Step 2, how many packs: each Oda Product of the chosen Entries with its Pack Count and the
// Entries it's for. A count starts at enough for the dishes, otherwise one, until the Family Member
// sets it; 0 puts none in, but its Entries are still checked off. Pack Sizes nobody has saved are
// read once when the step opens, for products where an Entry has amounts, and saved on the Wares
// whose Oda Product it is. A product whose Pack Size can't be read starts at its count without one,
// with "Sjekk antall", and nothing is blocked. "Fyll handlekurven" fills the Basket in one call.
function CountsStep({
  chosen,
  wares,
  counts,
  setCounts,
  filling,
  setFilling,
  error,
  onDishes,
  onBack,
  onError,
  onFilled,
  onNothing,
  onOffSale,
}: {
  chosen: Groceries[]
  wares: Ware[]
  counts: Record<number, number>
  setCounts: (update: (counts: Record<number, number>) => Record<number, number>) => void
  filling: boolean
  setFilling: (filling: boolean) => void
  error: string
  onDishes: (entry: Groceries) => void
  onBack: () => void
  onError: (message: string) => void
  onFilled: (skipped: string[]) => void
  onNothing: (skipped: string[]) => void
  onOffSale: (wareNames: string[]) => void
}) {
  const products = byProduct(chosen, wares)
  // Read here, by Oda Product id, or null if that failed.
  const [read, setRead] = useState<Record<number, PackSize | null>>({})
  const [reading, setReading] = useState(() => unreadOf(products, wares).length > 0)
  const started = useRef(false)

  useEffect(() => {
    if (started.current || products.length === 0) return
    started.current = true
    const unread = unreadOf(products, wares)
    if (unread.length === 0) return
    const asked = unread.map(({ product }) => ({
      id: product.id,
      name: product.name,
      packText: product.packText,
    }))
    readPackSizes(asked)
      .catch((e) => {
        console.warn('Fikk ikke lest pakningsstørrelser:', e)
        return asked.map(() => null)
      })
      .then((sizes) => {
        setRead(Object.fromEntries(asked.map((p, i) => [p.id, sizes[i]])))
        const links = unread.flatMap((needs, i) => {
          const size = sizes[i]
          if (!size) return []
          return needs.entries.flatMap((entry): [string, OdaProduct][] => {
            const ware = wares.find((w) => w.id === entry.ware)
            return ware?.oda?.id === needs.product.id ? [[ware.id, { ...toOdaProduct(ware.oda), ...size }]] : []
          })
        })
        if (links.length > 0) setOdaProducts(links).catch(console.warn)
      })
      .finally(() => setReading(false))
  }, [products, wares])

  const sizeOf = (needs: ProductNeeds) => savedSize(needs, wares) ?? read[needs.product.id]
  // Null while its Pack Size is being read.
  const countOf = (needs: ProductNeeds) => {
    const set = counts[needs.product.id]
    if (set !== undefined) return set
    const size = sizeOf(needs)
    if (needsAmounts(needs) && size === undefined && reading) return null
    return startingPacks(needs.entries.map((e) => e.dishes ?? []), size ?? {})
  }
  const sizeless = (needs: ProductNeeds) => needsAmounts(needs) && !reading && !sizeOf(needs) && counts[needs.product.id] === undefined

  async function fill() {
    setFilling(true)
    onError('')
    try {
      const packs = products.map((needs) => ({
        productId: needs.product.id,
        count: countOf(needs) ?? 1,
      }))
      const filled = await fillBasket(
        chosen.map((e) => e.id),
        packs,
      )
      if (!filled.linked) onError('Koble til Oda på nytt')
      else if (filled.offSale) onOffSale(filled.offSale)
      else if (filled.skipped.length === chosen.length) onNothing(filled.skipped)
      else onFilled(filled.skipped)
    } catch (e) {
      const { code, message } = e as { code?: string; message?: string }
      onError(
        code === 'functions/unavailable' || code === 'functions/failed-precondition' ? (message ?? '') : 'Fikk ikke fylt handlekurven',
      )
    } finally {
      setFilling(false)
    }
  }

  return (
    <>
      {filling && <FillingBasket />}
      <TopBar className="gap-2">
        <div className="flex items-center gap-2">
          <Button onClick={onBack} disabled={filling}>
            <ChevronLeft /> Tilbake
          </Button>
          <MainAction onClick={fill} disabled={filling || reading || products.length === 0}>
            Fyll handlekurven
          </MainAction>
        </div>
        {reading && <StatusLine>Regner ut antall pakker …</StatusLine>}
        {error && <ErrorLine>{error}</ErrorLine>}
      </TopBar>
      <ul className={listClass}>
        {products.map((needs) => (
          <li key={needs.product.id} className="flex flex-col border-b border-line py-2">
            <a href={odaProductUrl(needs.product.id)} target="_blank" rel="noreferrer" className="text-lg wrap-anywhere">
              {needs.product.name}
              {needs.product.packText && ` · ${needs.product.packText}`}
            </a>
            <PackStepper
              count={countOf(needs)}
              note={sizeless(needs) ? 'Sjekk antall' : ''}
              onChange={(count) => setCounts((all) => ({ ...all, [needs.product.id]: count }))}
            />
            {needs.entries.map((entry) => (
              <div key={entry.id} className={lineClass}>
                {entry.text}
                <Details entry={entry} onDishes={onDishes} />
              </div>
            ))}
          </li>
        ))}
      </ul>
    </>
  )
}

// After filling: Kraft is done, and the next step is the Family Member's own, on oda.com. Leaving
// for another site is said out loud, the one exception to "no success message" (DESIGN.md).
function Handover({ url, notice, onDone }: { url: string; notice: string; onDone: () => void }) {
  return (
    <div className="flex flex-col gap-4">
      <div className="text-lg">Handlekurven er fylt. Neste steg er ditt: bestill på oda.com.</div>
      {notice && <Notice>{notice}</Notice>}
      <div className="flex gap-2">
        <MainActionLink href={url}>Gå til handlekurven</MainActionLink>
        <Button onClick={onDone}>Ferdig</Button>
      </div>
    </div>
  )
}
