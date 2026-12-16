import type { Timestamp } from 'firebase/firestore'
import {
  Fragment,
  type FormEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { makeDishes, makeRecipe, warmUp } from './ai'
import { ConfirmView } from './Confirm'
import { addWeeks, dateId, isoWeekId, parseDateId, weekDates, weekLabel, weekName } from './dates'
import { formatNumber, measureText } from './amounts'
import {
  DAY_NAMES,
  MAX_STEP_INGREDIENTS,
  MAX_STEP_INSTRUCTIONS,
  MAX_STEPS,
  dayOf,
  editDay,
  isLocked,
  isPast,
  readLatest,
  readyToConfirm,
  renameRecipe,
  recipeOutdatedSince,
  resetDay,
  setGuidelines,
  setMadeDishes,
  setMadeRecipe,
  shownRecipe,
  updateRecipe,
  weekAction,
  useGuidelines,
  useFirstStoredDay,
  useWeekDays,
  wantsRecipe,
  type Guidelines,
  type Ingredient,
  type MealDay,
  type Recipe,
  type Step,
} from './days'
import {
  type Favourite,
  differsFrom,
  makeFavourite,
  matchingFavourites,
  namedLike,
  placeFavourite,
  removeFavourite,
  saveToFavourite,
  splitFromFavourite,
  useFavourites,
} from './favourites'
import { type Spot, goTo, layerOf, openLayer, replaceWith } from './navigation'
import { recipePlace } from './places'
import {
  Again,
  Button,
  Check,
  ChevronLeft,
  ChevronRight,
  ErrorLine,
  Gear,
  IconButton,
  Notice,
  Pot,
  Star,
  StatusLine,
  TopBar,
} from './ui'
import { useCompletion } from './completion'

const textareaClass = 'box-border w-full p-2 text-base'
const headingClass = 'text-lg font-bold'

// A text that saves when you leave it. While you type, others' changes don't overwrite it.
export function SavedText({
  label,
  value,
  onSave,
  rows = 4,
  maxLength = 5000,
  placeholder,
}: {
  label: string
  value: string
  onSave: (text: string) => void
  rows?: number
  maxLength?: number
  placeholder?: string
}) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <textarea
      aria-label={label}
      placeholder={placeholder}
      value={draft ?? value}
      rows={rows}
      maxLength={maxLength}
      onFocus={() => setDraft(value)}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (draft !== null && draft.trim() !== value) onSave(draft)
        setDraft(null)
      }}
      className={textareaClass}
    />
  )
}

// A day's name, like "mandag".
const dayName = (date: string) => DAY_NAMES[dayOf(date)].toLowerCase()

// "What's for dinner": planning a week's days from Guidelines and Day Notes, and cooking from
// their Recipes. The week, and the day whose Recipe is open, are the spot's. Behind another tab
// (not open) it's the spot Middag was left at.
export function MealsTab({ spot, open }: { spot: Spot; open: boolean }) {
  const { weekId, date } = spot.place.tab === 'Meals' ? spot.place : { weekId: isoWeekId(new Date()) }
  const guidelines = useGuidelines()
  const week = useWeekDays(weekId)
  const favourites = useFavourites()

  useEffect(warmUp, [])

  // This week and the next, and earlier weeks back to the first that has a stored day. Week
  // ids sort by time.
  const today = dateId(new Date())
  const thisWeek = isoWeekId(new Date())
  const nextWeek = addWeeks(thisWeek, 1)
  const { first, synced: firstSynced } = useFirstStoredDay()
  const firstWeek = first ? isoWeekId(parseDateId(first)) : thisWeek
  const previous = weekId > thisWeek || firstWeek < weekId ? addWeeks(weekId, -1) : undefined
  const next = weekId < nextWeek ? addWeeks(weekId, 1) : undefined
  // Flipping through weeks adds no Back steps.
  const flipTo = (week: string) => replaceWith({ tab: 'Meals', weekId: week })

  // A URL to a day without a Recipe, or one that's since been reset, opens its week, and one to
  // a week that can't be reached opens this week. Only once that's sure, not while loading.
  const noRecipe = !!date && !!week?.synced && !week.days.some((d) => d.date === date && shownRecipe(d))
  const noWeek = !date && (weekId > nextWeek || (firstSynced && weekId < thisWeek && weekId < firstWeek))
  useEffect(() => {
    if (!open) return
    if (noRecipe) replaceWith({ tab: 'Meals', weekId })
    else if (noWeek) replaceWith({ tab: 'Meals', weekId: thisWeek })
  }, [open, noRecipe, noWeek, weekId, thisWeek])

  // Days of this week and the next, from today on, get a dish as soon as they're missing.
  const thisJob = useAutoMake(thisWeek, today)
  const nextJob = useAutoMake(nextWeek, today)
  const pastJob = useJob()
  const job = weekId === thisWeek ? thisJob : weekId === nextWeek ? nextJob : pastJob

  const switcher = (
    <>
      <IconButton onClick={() => previous && flipTo(previous)} disabled={!previous} aria-label="Forrige uke">
        <ChevronLeft />
      </IconButton>
      {/* Two lines, so the Top Bar's buttons fit beside it: the week, then its dates. */}
      <h2 aria-label={weekLabel(weekId)} className="flex min-w-0 flex-1 flex-col items-center">
        <span className={headingClass}>{weekName(weekId)}</span>
        <span className="text-sm text-muted">{weekDates(weekId)}</span>
      </h2>
      <IconButton onClick={() => next && flipTo(next)} disabled={!next} aria-label="Neste uke">
        <ChevronRight />
      </IconButton>
    </>
  )

  return (
    <>
      {!week && (
        <TopBar>
          <div className="flex items-center gap-2">
            {switcher}
            <IconBoxSpace />
            <IconBoxSpace />
          </div>
        </TopBar>
      )}
      {week && (
        <MenuSection
          switcher={switcher}
          key={`menu-${weekId}`}
          weekId={weekId}
          days={week.days}
          today={today}
          guidelines={guidelines}
          favourites={favourites}
          job={job}
          openRecipe={date}
          confirming={layerOf(spot.layers, 'confirm')?.dates}
        />
      )}
    </>
  )
}

const sectionClass = 'flex flex-col gap-2'

// Where a Icon Box goes when there's none, so the Week Switcher keeps its width.
function IconBoxSpace() {
  return <div className="size-11 shrink-0" />
}

// The day's one dish, or none.
function parseDish(text: string) {
  return text.trim().replace(/\s+/g, ' ').slice(0, 200)
}

type Job = ReturnType<typeof useJob>
type Progress = (label: string) => void
// Marks days (their dish) and Recipes as being made, or done.
type Mark = (keys: string[], on: boolean) => void
const recipeKey = (date: string) => `recipe:${date}`

// Runs one AI job at a time for a part of the week, showing what's going on: a label, and
// which dishes and Recipes are being made.
function useJob() {
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [pending, setPending] = useState<string[]>([])
  const mark: Mark = (keys, on) =>
    setPending((p) => (on ? [...p, ...keys] : p.filter((k) => !keys.includes(k))))
  // Marks the keys for as long as the work goes on.
  async function track<T>(keys: string[], work: () => Promise<T>) {
    mark(keys, true)
    try {
      return await work()
    } finally {
      mark(keys, false)
    }
  }
  async function run(label: string, job: (progress: (label: string) => void) => Promise<void>) {
    setBusy(label)
    setError('')
    try {
      await job(setBusy)
    } catch (e) {
      console.error(e)
      setError('Noe gikk galt. Prøv igjen.')
    } finally {
      setBusy(null)
    }
  }
  return { busy, error, run, pending, mark, track }
}

// The instruction box: a one-off instruction to the AI for remaking something.
function Instruct({
  label,
  disabled,
  onInstruct,
}: {
  label: string
  disabled: boolean
  onInstruct: (instruction: string) => Promise<void>
}) {
  const [text, setText] = useState('')
  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const t = text.trim()
    if (!t) return
    await onInstruct(t)
    setText('')
  }
  return (
    <form onSubmit={onSubmit} className="flex gap-2">
      <input
        aria-label={label}
        placeholder="Be om en endring"
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={500}
        className="min-w-0 flex-1 p-2 text-base"
      />
      <Button type="submit" disabled={disabled}>
        Endre
      </Button>
    </form>
  )
}

// What the AI makes dishes and Recipes from, as of now: the Guidelines and the week's days.
async function readContext(weekId: string) {
  const latest = await readLatest(weekId)
  const context = {
    guidelines: latest.guidelines.text,
    dayNotes: Object.fromEntries(latest.days.filter((d) => d.note).map((d) => [dayOf(d.date), d.note!])),
    weekLabel: weekLabel(weekId),
  }
  return { days: latest.days, context }
}

// Dishes for the given days of the week, from the latest Guidelines, Day Notes and the
// week's dishes, following the instruction if there is one. A day that has a dish shows it,
// so ↻ can ask for another.
async function makeDayDishes(weekId: string, dates: string[], instruction?: string) {
  const { days, context } = await readContext(weekId)
  const known = days.filter((d) => d.dish !== undefined)
  const current = Object.fromEntries(known.map((d) => [dayOf(d.date), d.dish!]))
  const made = await makeDishes(context, current, dates.map(dayOf), instruction)
  setMadeDishes(Object.fromEntries(dates.map((date) => [date, made[dayOf(date)] ?? '']))).catch(console.error)
}

// Writes a Recipe for each of the days, all at once, counting them as they land. Each
// Locks its day.
async function makeDayRecipes(weekId: string, dates: string[], progress: Progress, mark: Mark) {
  const { days, context } = await readContext(weekId)
  mark(dates.map(recipeKey), true)
  let done = 0
  const label = dates.length === 1 ? 'Lager oppskrift' : 'Lager oppskrifter'
  progress(`${label} … 0 av ${dates.length}`)
  const results = await Promise.allSettled(
    dates.map(async (date) => {
      try {
        const dish = days.find((d) => d.date === date)?.dish
        if (!dish) return
        const recipe = await makeRecipe(context, { day: dayOf(date), course: dish })
        setMadeRecipe(date, recipe).catch(console.error)
        progress(`${label} … ${++done} av ${dates.length}`)
      } finally {
        mark([recipeKey(date)], false)
      }
    }),
  )
  if (results.some((r) => r.status === 'rejected')) throw new Error('Some Recipes failed')
}

// Gives a dish to each day of the week from today on that has never been stored. Recipes
// wait for "Lag oppskrifter". Tried once while the tab is open, so a failure doesn't retry
// forever.
function useAutoMake(weekId: string, today: string) {
  const job = useJob()
  const week = useWeekDays(weekId)
  const tried = useRef(false)
  useEffect(() => {
    if (!week?.synced || job.busy || tried.current) return
    const dates = week.days.filter((d) => !d.stored && d.date >= today).map((d) => d.date)
    if (dates.length === 0) return
    tried.current = true
    job.run('Lager meny …', () => job.track(dates, () => makeDayDishes(weekId, dates)))
  })
  return job
}

// Shows that something is being made, in words: no ⏳ or spinner.
function Working() {
  return (
    <span role="status" aria-label="Lager…" className="shrink-0 text-muted">
      Lager …
    </span>
  )
}

function MenuSection({
  weekId,
  days,
  today,
  guidelines,
  favourites,
  job,
  openRecipe,
  confirming,
  switcher,
}: {
  weekId: string
  days: MealDay[]
  today: string
  guidelines: Guidelines
  favourites: Favourite[]
  job: Job
  // The day whose Recipe is open, and the days at Iverksett.
  openRecipe?: string
  confirming?: string[]
  switcher: ReactNode
}) {
  const { busy, error, run, pending } = job
  const [editing, setEditing] = useState<string | null>(null)
  const [guidelinesOpen, setGuidelinesOpen] = useState(false)
  const open = days.find((d) => d.date === openRecipe && shownRecipe(d))
  // "‹ Meny", up from a Recipe or Iverksett.
  const toMenu = () => replaceWith({ tab: 'Meals', weekId })
  const weekNext = weekAction(days, today)
  const past = (d: MealDay) => isPast(d, today)
  const toggleEditing = (date: string) => setEditing(editing === date ? null : date)
  // The Favourite a day's Recipe is from, while it still exists.
  const favouriteOf = (d: MealDay) => (d.favourite ? favourites.find((f) => f.id === d.favourite) : undefined)

  // Tapping a day opens its Recipe if it has one, and otherwise edits it. Its name always
  // edits it, until it's Confirmed. Taps inside the open editor are for its fields.
  function onDayClick(d: MealDay, e: MouseEvent) {
    if ((e.target as Element).closest('form')) return
    if (shownRecipe(d)) goTo(recipePlace(d.date))
    else if (!d.confirmedAt && !past(d)) toggleEditing(d.date)
  }

  const makeRecipes = (dates: string[], progress: Progress) => makeDayRecipes(weekId, dates, progress, job.mark)

  // ↻ beside the dish in the day's editor: a new dish from the AI, following the day's Note,
  // saved at once.
  const suggest = (date: string) =>
    run('Lager middag …', () =>
      job.track([date], () => makeDayDishes(weekId, [date], `Lag en annen middag for ${dayName(date)} enn den som står der, ut fra notatet for dagen.`)),
    )

  // The Pot beside a day that wants a Recipe: makes it, which Locks the day.
  const makeButton = (date: string) => (
    <IconButton
      onClick={() => run('Lager oppskrift …', (p) => makeRecipes([date], p))}
      disabled={!!busy}
      aria-label={`Lag oppskrift ${dayName(date)}`}
      title="Lag oppskrift"
    >
      <Pot />
    </IconButton>
  )

  // ✓ beside a Locked day: Iverksett for that day alone.
  const confirmButton = (date: string) => (
    <IconButton
      onClick={() => openLayer({ kind: 'confirm', dates: [date] })}
      disabled={!!busy}
      aria-label={`Iverksett ${dayName(date)}`}
      title="Iverksett"
    >
      <Check />
    </IconButton>
  )

  // The week's next step is its one action (weekAction): Lag oppskrifter (the Pot), then
  // Iverksett (✓). The Main Action, so inverted. None once there's nothing left: no action is
  // what says so.
  const action =
    weekNext?.kind === 'make' ? (
      <Button
        icon
        inverted
        onClick={() => run('Lager oppskrifter …', (p) => makeRecipes(weekNext.dates, p))}
        disabled={!!busy}
        aria-label="Lag oppskrifter"
        title="Lag oppskrifter"
      >
        <Pot />
      </Button>
    ) : weekNext?.kind === 'confirm' ? (
      <Button
        icon
        inverted
        onClick={() => openLayer({ kind: 'confirm', dates: weekNext.dates })}
        disabled={!!busy}
        aria-label="Iverksett"
        title="Iverksett"
      >
        <Check />
      </Button>
    ) : null

  // None once they're all Confirmed, so Forward doesn't open Iverksett for them again.
  const atConfirm = confirming?.map((date) => days.find((d) => d.date === date))
  const confirmDays = atConfirm
    ?.some((d) => d && readyToConfirm(d)) && atConfirm
    .flatMap((d) => (d && shownRecipe(d) ? [{ date: d.date, recipe: d.recipe!, favourite: d.favourite }] : []))

  return (
    <section className={sectionClass}>
      {/* The week, its action and ⚙ for the Føringer, which hold for every week. */}
      <TopBar className="gap-2">
        <div className="flex items-center gap-2">
          {switcher}
          {action ?? <IconBoxSpace />}
          <Button
            icon
            inverted={guidelinesOpen}
            onClick={() => setGuidelinesOpen(!guidelinesOpen)}
            aria-expanded={guidelinesOpen}
            aria-label="Føringer"
            title="Føringer"
          >
            <Gear />
          </Button>
        </div>
        {busy && <StatusLine>{busy}</StatusLine>}
        {error && <ErrorLine>{error}</ErrorLine>}
      </TopBar>
      {guidelinesOpen && (
        <SavedText
          label="Føringer"
          placeholder="Det som gjelder hver uke: hvem som spiser, hva de ikke tåler, hvor lang tid maten kan ta."
          value={guidelines.text}
          onSave={setGuidelines}
          rows={6}
        />
      )}
      {days.map((d) => {
        const recipe = shownRecipe(d)
        const confirmed = !!d.confirmedAt
        const locked = isLocked(d)
        const outdated = recipe && !confirmed && recipeOutdatedSince(d, guidelines)
        const makingDish = pending.includes(d.date)
        const makingRecipe = pending.includes(recipeKey(d.date))
        const done = past(d)
        // A dish shown: on a past day only one that was Without Recipe, like "Rester".
        const dish = done && !d.withoutRecipe ? undefined : d.dish
        // A day with no dinner, which a past day without a Recipe or such a dish is.
        const noDinner = done ? !dish : d.stored && !d.dish
        return (
          <div key={d.date} className="flex min-h-11 items-center gap-3 border-b border-line py-2">
            <div
              onClick={(e) => onDayClick(d, e)}
              className={`flex min-w-0 flex-1 flex-col gap-1 ${(!confirmed && !done) || recipe ? 'cursor-pointer' : ''}`}
            >
              <span
                {...(!confirmed && !done && {
                  role: 'button',
                  tabIndex: 0,
                  'aria-expanded': editing === d.date,
                  'aria-label': `Endre ${dayName(d.date)}`,
                  onClick: (e: MouseEvent) => {
                    e.stopPropagation()
                    toggleEditing(d.date)
                  },
                  onKeyDown: (e: KeyboardEvent) => {
                    if (e.key !== 'Enter') return
                    // Otherwise the Enter lands in the dish as it gets focus.
                    e.preventDefault()
                    toggleEditing(d.date)
                  },
                })}
                className="text-sm text-muted"
              >
                {DAY_NAMES[dayOf(d.date)]}
                {d.note && <span className="text-muted"> · {d.note}</span>}
              </span>
              {editing === d.date && !confirmed && !done && (
                <DayEditor
                  date={d.date}
                  note={d.note ?? ''}
                  dish={d.dish ?? ''}
                  withoutRecipe={!!d.withoutRecipe}
                  locked={locked}
                  busy={!!busy}
                  makingDish={makingDish}
                  favourites={favourites}
                  onPickFavourite={(f) => placeFavourite(d.date, f).catch(console.error)}
                  onSave={(edit, close = true) => {
                    if (Object.keys(edit).length > 0) editDay(d.date, edit).catch(console.error)
                    if (close) setEditing(null)
                  }}
                  onSuggest={() => suggest(d.date)}
                  onMakeRecipe={
                    d.recipe || d.confirmedAt ? undefined : () => run('Lager oppskrift …', (p) => makeRecipes([d.date], p))
                  }
                />
              )}
              {/* While the day is edited, its dish is in the editor. */}
              {noDinner && editing !== d.date && <div className="text-faint">Ingen middag</div>}
              {dish && editing !== d.date && (
                <div role="group" aria-label={`Oppskrift ${dish}`} className="flex items-center gap-2">
                  {recipe ? (
                    <span
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => e.key === 'Enter' && goTo(recipePlace(d.date))}
                      className="text-lg wrap-anywhere"
                    >
                      {dish}
                    </span>
                  ) : (
                    <span className={`text-lg wrap-anywhere ${d.withoutRecipe ? '' : 'text-faint'}`}>{dish}</span>
                  )}
                  {recipe && favouriteOf(d) && (
                    <span role="img" aria-label="Favoritt" title="Favoritt" className="shrink-0">
                      <Star filled />
                    </span>
                  )}
                  {d.withoutRecipe && <span className="text-sm text-muted">uten oppskrift</span>}
                  {outdated && !makingRecipe && <span className="text-sm text-accent">utdatert</span>}
                </div>
              )}
            </div>
            {/* The day's next step: the Pot while it wants a Recipe, then ✓ until it's Confirmed, and
                Lager … while its Recipe is made. */}
            {/* None while the day is edited, so the editor has the width; it has its own. */}
            {editing === d.date || done ? null : makingRecipe ? (
              <Working />
            ) : readyToConfirm(d) ? (
              confirmButton(d.date)
            ) : (
              wantsRecipe(d) && makeButton(d.date)
            )}
          </div>
        )
      })}
      {/* Not under Iverksett, which covers it. */}
      {open && !confirmDays && (
        <RecipeView
          key={open.date}
          weekId={weekId}
          day={open}
          favourite={favouriteOf(open)}
          sameName={namedLike(favourites, open.recipe!.course, open.favourite)}
          outdated={open.confirmedAt ? undefined : recipeOutdatedSince(open, guidelines)}
          job={job}
          onClose={toMenu}
          onConfirm={readyToConfirm(open) ? () => openLayer({ kind: 'confirm', dates: [open.date] }) : undefined}
        />
      )}
      {confirmDays && <ConfirmView days={confirmDays} onClose={toMenu} />}
    </section>
  )
}


// Wide enough for the Recipe as a table, as on a tablet held horizontally.
const wideQuery = window.matchMedia('(min-width: 40rem)')

function useWide() {
  return useSyncExternalStore(
    (onChange) => {
      wideQuery.addEventListener('change', onChange)
      return () => wideQuery.removeEventListener('change', onChange)
    },
    () => wideQuery.matches,
  )
}

// Keeps the screen on while cooking. The lock goes when the app is hidden, so it's taken
// again on return.
function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | undefined
    let gone = false
    const take = () => {
      if (document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return
      navigator.wakeLock
        .request('screen')
        .then((l) => {
          if (gone) return l.release()
          lock = l
        })
        .catch(() => {})
    }
    take()
    document.addEventListener('visibilitychange', take)
    return () => {
      gone = true
      document.removeEventListener('visibilitychange', take)
      lock?.release().catch(() => {})
    }
  }, [])
}

// "200 g" with the kitchen measure after it in grey, "(2 dl)", or just the measure when
// there are no grams ("etter smak").
function Quantity({ ingredient }: { ingredient: Ingredient }) {
  const { grams, measure } = ingredient
  const extra = measureText(measure)
  const grey = 'text-[0.85em] text-muted'
  if (grams === null) return <span className={grey}>{extra}</span>
  return (
    <>
      {formatNumber(grams)} g{extra && <span className={grey}> ({extra})</span>}
    </>
  )
}

// An instruction's number in a circle, as in Modernist Cuisine.
function InstructionNumber({ n }: { n: number }) {
  return (
    <span className="mt-[0.1em] box-border inline-flex h-[1.5em] min-w-[1.5em] shrink-0 items-center justify-center border border-current text-[0.75em]">
      {n}
    </span>
  )
}

// One instruction with its number, wrapped lines indented past the number.
function Instruction({ n, text }: { n: number; text: string }) {
  return (
    <div className="flex gap-2">
      <InstructionNumber n={n} />
      <span>{text}</span>
    </div>
  )
}

// The steps to cook from, in the style of Modernist Cuisine: each step's Ingredients beside
// its instructions, which are numbered across the Recipe. A table when wide, blocks when
// not.
function RecipeSteps({ steps, wide }: { steps: Step[]; wide: boolean }) {
  // The number of each step's first instruction.
  const firsts = steps.map((_, i) => 1 + steps.slice(0, i).reduce((n, s) => n + s.instructions.length, 0))
  if (!wide) {
    return (
      <div className="border-b border-line text-lg leading-[1.4]">
        {steps.map((step, i) => (
          <div
            key={i}
            role="group"
            aria-label={`Steg ${i + 1}`}
            className={`${sectionClass} border-t border-line py-3`}
          >
            {step.ingredients.length > 0 && (
              <div className="grid grid-cols-[1fr_auto] gap-x-4">
                {step.ingredients.map((ing, k) => (
                  <Fragment key={k}>
                    <span>{ing.text}</span>
                    <span className="whitespace-nowrap">
                      <Quantity ingredient={ing} />
                    </span>
                  </Fragment>
                ))}
              </div>
            )}
            {step.instructions.map((text, k) => (
              <Instruction key={k} n={firsts[i] + k} text={text} />
            ))}
          </div>
        ))}
      </div>
    )
  }

  const cell = 'py-1.5 pr-4 pl-0 text-left align-top'
  const head = `${cell} text-sm font-normal tracking-wider text-muted`
  return (
    <table className="w-full border-collapse border-b border-line text-xl leading-[1.4]">
      <thead>
        <tr>
          <th className={`${head} w-[30%]`}>INGREDIENS</th>
          <th className={`${head} w-[15%]`}>MENGDE</th>
          <th className={head}>FREMGANGSMÅTE</th>
        </tr>
      </thead>
      {steps.map((step, i) => {
        const rows = Math.max(1, step.ingredients.length, step.instructions.length)
        return (
          <tbody key={i} aria-label={`Steg ${i + 1}`} className="border-t border-line">
            {Array.from({ length: rows }, (_, r) => {
              const ing = step.ingredients[r]
              const text = step.instructions[r]
              return (
                <tr key={r}>
                  <td className={cell}>{ing?.text}</td>
                  <td className={`${cell} whitespace-nowrap`}>{ing && <Quantity ingredient={ing} />}</td>
                  <td className={cell}>{text !== undefined && <Instruction n={firsts[i] + r} text={text} />}</td>
                </tr>
              )
            })}
          </tbody>
        )
      })}
    </table>
  )
}


// A Recipe filling the screen above the tabs, to cook from, with a way back to the Menu.
// Its steps are read-only, with the form behind "Rediger". Until the day is Confirmed the AI
// can remake it, and "Nullstill dag" drops it, which unlocks the day.
function RecipeView({
  weekId,
  day,
  favourite,
  sameName,
  outdated,
  job,
  onClose,
  onConfirm,
}: {
  weekId: string
  day: MealDay
  // The Favourite the Recipe is from, while it exists, and another one named like the Recipe.
  favourite?: Favourite
  sameName?: Favourite
  outdated?: Timestamp
  job: Job
  onClose: () => void
  // Iverksett for the day, there while it's Locked and not yet Confirmed.
  onConfirm?: () => void
}) {
  const { busy, error, run, pending } = job
  const wide = useWide()
  const [editing, setEditing] = useState(false)
  useWakeLock()
  const recipe = day.recipe!
  const ai = !day.confirmedAt
  const making = pending.includes(recipeKey(day.date))

  async function remake(instruction: string) {
    const { days, context } = await readContext(weekId)
    const course = days.find((d) => d.date === day.date)?.dish || recipe.course
    const current = { course: recipe.course, servings: recipe.servings, steps: recipe.steps }
    const made = await makeRecipe(context, { day: dayOf(day.date), course }, { current, instruction })
    setMadeRecipe(day.date, made).catch(console.error)
  }

  // ☆ copies the Recipe into a Favourite, replacing the one of its name if asked to.
  function star() {
    if (sameName && !window.confirm('Erstatt favoritten?')) return
    makeFavourite(day.date, recipe, sameName).catch(console.error)
  }

  // A Recipe from a Favourite, changed by hand, goes either over the Favourite and its
  // planned days or off on its own, and nothing else happens until one is chosen. Not while
  // it's being edited.
  const changed = !!favourite && differsFrom(recipe, favourite)
  const choosing = changed && !editing

  // "Oppdater favoritten", over a Favourite named like the Recipe now too, if asked to.
  function updateFavourite() {
    if (!favourite || (sameName && !window.confirm('Erstatt favoritten?'))) return
    saveToFavourite(favourite.id, recipe, sameName).catch(console.error)
  }

  // Leaving while editing a Recipe from a Favourite, or with a change waiting for the choice,
  // ends the editing instead, which shows the choice if there's a change: the last field's
  // edit may not be shown yet.
  function close() {
    if (!changed && !(favourite && editing)) return onClose()
    setEditing(false)
  }

  function unstar() {
    if (!favourite || !window.confirm(`Fjerne favoritten ${favourite.name}? Oppskriften her blir stående.`)) return
    removeFavourite(favourite.id).catch(console.error)
  }

  function reset() {
    if (!window.confirm('Nullstille dagen? Oppskriften forsvinner, og middagen kan endres igjen.')) return
    resetDay(day.date).catch(console.error)
    onClose()
  }

  return (
    <div
      role="dialog"
      aria-label={recipe.course}
      className="fixed inset-0 z-1 overflow-y-auto bg-white"
    >
      {/* sm is 40rem, as for useWide. */}
      <div className="mx-auto box-border flex w-[min(100%,32rem)] flex-col gap-4 px-4 pt-4 pb-24 sm:w-[min(100%,72rem)]">
        <div className="flex justify-between">
          <Button small onClick={close} disabled={choosing}>
            <ChevronLeft /> Meny
          </Button>
          <div className="flex gap-2">
            <Button small onClick={() => setEditing(!editing)} disabled={choosing}>
              {editing ? 'Ferdig' : 'Rediger'}
            </Button>
            {onConfirm && (
              <Button small onClick={onConfirm} disabled={!!busy || making || changed}>
                <Check /> Til handlelisten
              </Button>
            )}
          </div>
        </div>
        <div className="text-sm text-muted">{DAY_NAMES[dayOf(day.date)]}</div>
        <div className="flex items-center gap-2">
          <h2 className="text-xl font-bold">{recipe.course}</h2>
          {making && <Working />}
          {favourite ? (
              <IconButton onClick={unstar} aria-label="Fjern favoritt" title="Fjern favoritt">
                <Star filled />
              </IconButton>
            ) : (
              <IconButton onClick={star} aria-label="Gjør til favoritt" title="Gjør til favoritt">
                <Star />
              </IconButton>
            )}
          {outdated && !making && <span className="text-sm text-accent">utdatert</span>}
        </div>
        {choosing && (
          <Notice box className="flex flex-col gap-2">
            Endret fra favoritten {favourite.name}. Gjelder endringen favoritten og dagene som er planlagt med den, eller bare denne dagen?
            <div className="flex flex-wrap gap-2">
              <Button small onClick={updateFavourite}>
                Oppdater favoritten
              </Button>
              <Button small onClick={() => splitFromFavourite(day.date).catch(console.error)}>
                Bare denne dagen
              </Button>
            </div>
          </Notice>
        )}
        {editing ? (
          <RecipeEditor date={day.date} recipe={recipe} madeAt={day.madeAt} />
        ) : (
          <>
            <div className="text-muted">{recipe.servings} porsjoner</div>
            <RecipeSteps steps={recipe.steps} wide={wide} />
          </>
        )}
        {ai && (
          <Instruct
            label={`Endring i oppskriften ${recipe.course}`}
            disabled={!!busy}
            onInstruct={(instruction) => run('Endrer oppskrift …', () => remake(instruction))}
          />
        )}
        {ai && (
          <Button small onClick={reset} disabled={!!busy || making} className="self-start">
            Nullstill dag
          </Button>
        )}
        {busy && <StatusLine>{busy}</StatusLine>}
        {error && <ErrorLine>{error}</ErrorLine>}
      </div>
    </div>
  )
}

// The day's Note, dish and Without Recipe, edited under the day. Saved, and closed, on Enter
// or when focus leaves the editor. Only what was edited is saved, as the dish may arrive
// while the editor is open. A Locked day keeps its Note and dish; only Without Recipe
// changes.
function DayEditor({
  date,
  note,
  dish,
  withoutRecipe,
  locked,
  busy,
  makingDish,
  favourites,
  onPickFavourite,
  onSave,
  onSuggest,
  onMakeRecipe,
}: {
  date: string
  note: string
  dish: string
  withoutRecipe: boolean
  locked: boolean
  busy: boolean
  makingDish: boolean
  favourites: Favourite[]
  // A Favourite picked under the dish, which goes on the day as it is.
  onPickFavourite: (favourite: Favourite) => void
  // close is false when saving before ↻, which keeps the editor open.
  onSave: (edit: { note?: string; dish?: string; withoutRecipe?: boolean }, close?: boolean) => void
  onSuggest: () => void
  // There while the day has no Recipe and isn't Confirmed.
  onMakeRecipe?: () => void
}) {
  const [noteDraft, setNoteDraft] = useState<string | null>(null)
  const [dishDraft, setDishDraft] = useState<string | null>(null)
  const [withoutDraft, setWithoutDraft] = useState<boolean | null>(null)
  // Opened on a day that isn't Locked, the dish has focus and is selected, so typing replaces
  // it. A Locked day's focus goes to Without Recipe, the one thing to change there.
  const dishInput = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (locked) return
    dishInput.current?.focus()
    dishInput.current?.select()
    // Only as the editor opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const edits = () => {
    const n = noteDraft?.trim()
    const d = dishDraft === null ? undefined : parseDish(dishDraft)
    return {
      ...(n !== undefined && n !== note && { note: n }),
      ...(d !== undefined && d !== dish && { dish: d }),
      ...(withoutDraft !== null && withoutDraft !== withoutRecipe && { withoutRecipe: withoutDraft }),
    }
  }
  const save = () => onSave(edits())
  // The Favourites matching the dish as typed, as Chips under it. Up and Down highlight one
  // while focus stays in the dish, and Enter picks it. The dish completes to the first
  // starting with what's typed, which Enter then picks; leaving keeps only what's typed.
  const choices = !locked && dishDraft ? matchingFavourites(favourites, dishDraft) : []
  const { completion, value, drop, onInput } = useCompletion(dishInput, dishDraft ?? dish, choices)
  // A Favourite typed out in full, which Enter picks too.
  const named = choices.length > 0 ? namedLike(choices, value) : undefined
  const [active, setActive] = useState(-1)
  const highlighted = choices[active]
  const listId = useId()
  // Picking a Favourite saves the Note as typed first, since the day Locks with it.
  function pick(favourite: Favourite) {
    const { note: n } = edits()
    onSave(n !== undefined ? { note: n } : {})
    onPickFavourite(favourite)
  }
  function onDishKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown' && choices.length > 0) {
      e.preventDefault()
      setActive(Math.min(active + 1, choices.length - 1))
    } else if (e.key === 'ArrowUp' && active >= 0) {
      e.preventDefault()
      setActive(active - 1)
    } else if (e.key === 'Escape' && highlighted) {
      e.nativeEvent.stopPropagation()
      setActive(-1)
    } else if (e.key === 'Escape' && completion) {
      e.nativeEvent.stopPropagation()
      drop()
    }
  }
  // "Lag oppskrift" for the dish as typed, which is saved first.
  const canMake = !!onMakeRecipe && !!parseDish(dishDraft ?? dish) && !(withoutDraft ?? withoutRecipe)
  // ↻: the Note as typed is saved first, since the new dish follows it. The typed dish gives
  // way to the one that comes.
  function suggest() {
    const { note: n, withoutRecipe: w } = edits()
    onSave({ ...(n !== undefined && { note: n }), ...(w !== undefined && { withoutRecipe: w }) }, false)
    setDishDraft(null)
    onSuggest()
    // ↻ gives way to "Lager …", and focus would go with it without a blur, so the editor
    // wouldn't close on a tap outside. The dish keeps it instead.
    dishInput.current?.focus()
  }
  return (
    <form
      aria-label={`Endre ${dayName(date)}`}
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          // The completion and a Favourite typed out count only from the dish itself.
          const inDish = e.target === dishInput.current
          if (highlighted) pick(highlighted)
          else if (inDish && completion) pick(completion)
          else if (inDish && named) pick(named)
          else save()
        }
      }}
      onBlur={(e) => {
        // Not when the whole window loses focus, to another app or tab: focus comes back to
        // the editor on return.
        if (!e.currentTarget.contains(e.relatedTarget) && document.hasFocus()) save()
      }}
      className={`${sectionClass} border border-black p-2`}
    >
      {/* The dish first, as it stands on the Menu, with ↻ beside it. */}
      <div className="flex items-center gap-2">
        <input
          ref={dishInput}
          aria-label="Middag"
          value={value}
          onInput={(e) => {
            setDishDraft(onInput(e))
            setActive(-1)
          }}
          onKeyDown={onDishKeyDown}
          role="combobox"
          aria-expanded={choices.length > 0}
          aria-controls={listId}
          aria-autocomplete="both"
          aria-activedescendant={highlighted ? `${listId}-${active}` : undefined}
          readOnly={locked}
          maxLength={200}
          placeholder="Ingen middag"
          className="min-w-0 flex-1 p-2 text-lg"
        />
        {makingDish ? (
          <Working />
        ) : (
          !locked &&
          !(withoutDraft ?? withoutRecipe) && (
            <IconButton
              type="button"
              onClick={suggest}
              disabled={busy}
              aria-label={`Ny middag ${dayName(date)}`}
            >
              <Again />
            </IconButton>
          )
        )}
      </div>
      {choices.length > 0 && (
        // The padding keeps the highlight's outline from being clipped.
        <div id={listId} role="listbox" aria-label="Favoritter" className="flex flex-wrap gap-2 p-[3px]">
          {choices.map((f, i) => (
            <Button
              small
              type="button"
              key={f.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              tabIndex={-1}
              // Focus stays in the dish, so the editor doesn't close before the tap lands.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(f)}
              className={`max-w-full truncate ${i === active ? 'outline-2 outline-offset-1 outline-black' : ''}`}
            >
              {f.name}
            </Button>
          ))}
        </div>
      )}
      <label className={sectionClass}>
        <span className="text-sm text-muted">Notat</span>
        <textarea
          aria-label="Notat"
          value={noteDraft ?? note}
          onChange={(e) => setNoteDraft(e.target.value)}
          readOnly={locked}
          rows={2}
          maxLength={5000}
          placeholder="Gjester, hvem som er borte, rester som skal brukes."
          className={textareaClass}
        />
      </label>
      <label className="flex min-h-11 items-center gap-3">
        <input
          type="checkbox"
          autoFocus={locked}
          aria-label="Uten oppskrift"
          checked={withoutDraft ?? withoutRecipe}
          onChange={(e) => setWithoutDraft(e.target.checked)}
          className="size-6"
        />
        Uten oppskrift
      </label>
      {canMake && (
        <Button
          type="button"
          small
          onClick={() => {
            save()
            onMakeRecipe!()
          }}
          disabled={busy}
          className="self-start"
        >
          <Pot /> Lag oppskrift
        </Button>
      )}
    </form>
  )
}

// An input that saves when you leave it, like SavedText.
function SavedInput({
  label,
  value,
  onSave,
  width,
  inputMode,
  placeholder,
}: {
  label: string
  value: string
  onSave: (text: string) => void
  // A width class; without one the input takes the space left.
  width?: string
  inputMode?: 'decimal' | 'numeric'
  placeholder?: string
}) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <input
      aria-label={label}
      value={draft ?? value}
      inputMode={inputMode}
      placeholder={placeholder}
      maxLength={200}
      onFocus={() => setDraft(value)}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (draft !== null && draft.trim() !== value) onSave(draft.trim())
        setDraft(null)
      }}
      className={`${width ?? 'flex-1'} min-w-0 p-1 text-base`}
    />
  )
}

// "1,5" or "1.5"; anything else, or nothing above 0, is no amount.
function parseAmount(text: string) {
  const n = Number(text.replace(',', '.'))
  return text && Number.isFinite(n) && n > 0 ? n : null
}

// One instruction per line, empty lines left out.
function parseInstructions(text: string) {
  return text
    .split('\n')
    .map((t) => t.trim().slice(0, 500))
    .filter(Boolean)
    .slice(0, MAX_STEP_INSTRUCTIONS)
}

const amountText = (n: number | null) => (n === null ? '' : String(n).replace('.', ','))

const newIngredient: Ingredient = { text: 'ny ingrediens', grams: null, measure: '' }


// A Recipe edited as a form: servings, then each step's Ingredient rows and text, each
// saved as you leave it. Steps can be added anywhere and removed, but not moved.
function RecipeEditor({ date, recipe, madeAt: made }: { date: string; recipe: Recipe; madeAt?: Timestamp }) {
  const save = (fields: Partial<Recipe>) => updateRecipe(date, fields).catch(console.error)
  // The steps are saved whole, so each edit builds on the last one saved until a snapshot
  // shows it: leaving one field for the next saves both before either is shown, and a
  // snapshot can arrive without the latest save. Not after the AI remade the Recipe.
  const saved = useRef<{ steps: Step[]; madeAt?: number } | null>(null)
  useEffect(() => {
    if (saved.current && JSON.stringify(recipe.steps) === JSON.stringify(saved.current.steps)) saved.current = null
  }, [recipe.steps])
  function saveSteps(edit: (steps: Step[]) => Step[]) {
    const madeAt = made?.toMillis()
    const last = saved.current?.madeAt === madeAt ? saved.current : null
    const steps = edit(last?.steps ?? recipe.steps)
    saved.current = { steps, madeAt }
    save({ steps })
  }
  const setStep = (i: number, edit: (step: Step) => Step) =>
    saveSteps((steps) => steps.map((s, j) => (j === i ? edit(s) : s)))
  const setIngredients = (i: number, edit: (ingredients: Ingredient[]) => Ingredient[]) =>
    setStep(i, (s) => ({ ...s, ingredients: edit(s.ingredients) }))
  const setIngredient = (i: number, k: number, fields: Partial<Ingredient>) =>
    setIngredients(i, (ings) => ings.map((ing, j) => (j === k ? { ...ing, ...fields } : ing)))
  const canAddStep = recipe.steps.length < MAX_STEPS
  const addStep = (at: number, label: string) =>
    canAddStep && (
      <Button
        small
        onClick={() => saveSteps((steps) => steps.toSpliced(at, 0, { ingredients: [], instructions: [] }))}
        aria-label={label}
        className="self-start"
      >
        + steg
      </Button>
    )

  return (
    <div className={sectionClass}>
      {/* Renaming the Recipe renames its day's dish too, and doesn't make it Outdated: what it
          was made from hasn't changed. */}
      <SavedInput
        label="Navn"
        value={recipe.course}
        onSave={(text) => {
          const name = parseDish(text)
          if (name && name !== recipe.course) renameRecipe(date, name).catch(console.error)
        }}
      />
      <label className="flex items-center gap-2">
        <SavedInput
          label="Porsjoner"
          value={String(recipe.servings)}
          inputMode="numeric"
          width="w-12"
          onSave={(text) => {
            const n = Math.round(Number(text))
            if (n >= 1 && n <= 50) save({ servings: n })
          }}
        />
        porsjoner
      </label>

      {addStep(0, 'Nytt steg før steg 1')}
      {recipe.steps.map((step, i) => (
        <div
          key={i}
          role="group"
          aria-label={`Steg ${i + 1}`}
          className={`${sectionClass} border-t border-line pt-2`}
        >
          <div className="flex items-center gap-2">
            <span className="flex-1 text-sm text-muted">Steg {i + 1}</span>
            <Button
              small
              onClick={() => saveSteps((steps) => steps.filter((_, j) => j !== i))}
              aria-label={`Fjern steg ${i + 1}`}
            >
              Fjern steg
            </Button>
          </div>
          {step.ingredients.map((ing, k) => (
            <div key={k} role="group" aria-label={`Ingrediens ${ing.text}`} className="flex gap-1">
              <SavedInput
                label="Gram"
                value={amountText(ing.grams)}
                inputMode="decimal"
                placeholder="g"
                width="w-14"
                onSave={(text) => setIngredient(i, k, { grams: parseAmount(text) })}
              />
              <SavedInput
                label="Mål"
                value={ing.measure}
                placeholder="mål"
                width="w-22"
                onSave={(measure) => setIngredient(i, k, { measure })}
              />
              <SavedInput
                label="Ingrediens"
                value={ing.text}
                onSave={(text) => text && setIngredient(i, k, { text })}
              />
              <Button
                small
                onClick={() => setIngredients(i, (ings) => ings.filter((_, j) => j !== k))}
                aria-label={`Fjern ${ing.text}`}
              >
                Fjern
              </Button>
            </div>
          ))}
          {step.ingredients.length < MAX_STEP_INGREDIENTS && (
            <Button small onClick={() => setIngredients(i, (ings) => [...ings, newIngredient])} className="self-start">
              Legg til ingrediens
            </Button>
          )}
          <SavedText
            label={`Fremgangsmåte steg ${i + 1}`}
            value={step.instructions.join('\n')}
            rows={Math.max(2, step.instructions.length)}
            maxLength={5000}
            placeholder="Én instruksjon per linje"
            onSave={(text) => setStep(i, (s) => ({ ...s, instructions: parseInstructions(text) }))}
          />
          {addStep(i + 1, `Nytt steg etter steg ${i + 1}`)}
        </div>
      ))}
    </div>
  )
}
