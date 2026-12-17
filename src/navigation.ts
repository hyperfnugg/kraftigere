import { useSyncExternalStore } from 'react'
import { linkResult } from './oda'
import { type Place, parsePlace, placePath } from './places'

// Something covering a Place that Back steps out of. It has no URL, since what's chosen in it
// isn't saved anywhere.
export type Layer =
  | { kind: 'staples' }
  | { kind: 'dishes'; entryId: string }
  | { kind: 'confirm'; dates: string[] }
  | { kind: 'counts' }
  | { kind: 'handover' }

// Where the app is: a Place, and the Layers over it, the topmost last.
export type Spot = { place: Place; layers: Layer[] }

// What each history entry keeps: its Layers, the load of the page they belong to, and the spot
// before it in the history.
type State = { load: number; layers: Layer[]; from?: string }

const load = performance.timeOrigin
const listeners = new Set<() => void>()

const stateOf = () => history.state as State | null
const keyOf = ({ place, layers }: Spot) => JSON.stringify([placePath(place), layers])

// After a reload the Layers' choices are gone, so the Place is shown without them.
function read(): Spot {
  const state = stateOf()
  return { place: parsePlace(location.pathname), layers: state?.load === load ? state.layers : [] }
}

// Back from linking Oda, at /?oda=…, the app opens on the Oda tab.
let spot: Spot = linkResult ? { place: { tab: 'Oda' }, layers: [] } : read()
// From history.back() until the browser has gone back, which isn't at once.
let leaving = false

const write = (how: 'pushState' | 'replaceState', from?: string) =>
  history[how]({ load, layers: spot.layers, from } satisfies State, '', placePath(spot.place))

// Corrects the URL to the one of what's shown.
write('replaceState', stateOf()?.from)

function show(next: Spot) {
  spot = next
  for (const listener of listeners) listener()
}

window.addEventListener('popstate', () => {
  // Fields save when they're left, which the browser's and phone's Back don't do on their own.
  if (!leaving && document.activeElement instanceof HTMLElement) document.activeElement.blur()
  leaving = false
  show(read())
})

export function useSpot() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => spot,
  )
}

export const currentSpot = () => spot

export function goBack() {
  if (leaving) return
  leaving = true
  history.back()
}

// Goes to the spot as a new Back step. Going where the app already is does nothing, and leaving
// a Layer for the Place under it is going back.
function push(next: Spot) {
  if (leaving || keyOf(next) === keyOf(spot)) return
  if (spot.layers.length > 0 && stateOf()?.from === keyOf(next)) return goBack()
  const from = keyOf(spot)
  show(next)
  write('pushState', from)
}

// Goes to the spot in place of this one, so Back goes where it did from here. If that is the
// spot itself, this goes back to it, so no Back step does nothing.
function replace(next: Spot) {
  if (leaving || keyOf(next) === keyOf(spot)) return
  const from = stateOf()?.from
  if (from === keyOf(next)) return goBack()
  show(next)
  write('replaceState', from)
}

export const goTo = (place: Place) => push({ place, layers: [] })
export const replaceWith = (place: Place) => replace({ place, layers: [] })
// Goes back to a spot left earlier, a Back step for its Place and each Layer, so Back and ✕ step
// out of the Layers in turn.
export function goToSpot({ place, layers }: Spot) {
  goTo(place)
  for (const layer of layers) openLayer(layer)
}
export const openLayer = (layer: Layer) => push({ place: spot.place, layers: [...spot.layers, layer] })
export const replaceLayer = (layer: Layer) => replace({ place: spot.place, layers: [...spot.layers.slice(0, -1), layer] })

// The spot's Layer of a kind, if it's there.
export function layerOf<K extends Layer['kind']>(layers: Layer[], kind: K) {
  return layers.find((l): l is Extract<Layer, { kind: K }> => l.kind === kind)
}
