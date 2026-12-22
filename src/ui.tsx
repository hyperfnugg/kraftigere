import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from 'react'
import type { Kind } from './entries'
import { KIND_NAMES } from './kinds'

// The parts DESIGN.md names that recur across screens. Each takes a className for layout only:
// a second utility for a property one of these sets doesn't reliably win.

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement>

// A square box with a 1px black border; `small` in Rows and Chips, `inverted` for the Main
// Action and the Current Tab, `icon` for an Icon Box: one icon in a 44px square (wider only
// when stretched, like the House in the Tab Bar). No fill of its own, so a Chip can take one.
// `colours` replaces its border, fill and text colours, for a category's button.
export function Button({
  small,
  inverted,
  icon,
  colours,
  className = '',
  ...props
}: ButtonProps & { small?: boolean; inverted?: boolean; icon?: boolean; colours?: string }) {
  const size = icon
    ? 'inline-flex size-11 shrink-0 items-center justify-center text-2xl'
    : small
      ? 'min-h-9 px-3 py-1 text-sm'
      : 'min-h-11 px-4 py-2 text-base'
  const tone =
    colours ??
    (inverted
      ? 'border-black bg-black text-white disabled:border-faint disabled:bg-white disabled:text-faint'
      : 'border-black text-black disabled:border-faint disabled:text-faint')
  return <button {...props} className={`${size} border ${tone} ${className}`} />
}

// The one action a screen or Dialog exists for.
export function MainAction(props: ButtonProps) {
  return <Button inverted {...props} />
}

const FULL: Record<Kind, string> = {
  groceries: 'border-black bg-black text-white',
  chore: 'border-chore bg-chore text-white',
  admin: 'border-admin bg-admin text-white',
}
// Its own fill, so it doesn't take the tint of the Row it sits on.
const OUTLINE: Record<Kind, string> = {
  groceries: 'border-black bg-white text-black',
  chore: 'border-chore bg-chore-pale text-chore',
  admin: 'border-admin bg-admin-pale text-admin',
}

// A category's button, small, named after it: filled in its colour, or with `selected` false,
// its pale tint outlined in its colour. Varer, uncoloured, is black on white.
export function KindButton({ kind, selected = true, ...props }: ButtonProps & { kind: Kind; selected?: boolean }) {
  return (
    <Button small colours={selected ? FULL[kind] : OUTLINE[kind]} {...props}>
      {KIND_NAMES[kind]}
    </Button>
  )
}

// A Main Action that leaves Kraft for another site, in a new tab: a link that looks like one.
export function MainActionLink({ className = '', ...props }: AnchorHTMLAttributes<HTMLAnchorElement>) {
  return (
    <a
      target="_blank"
      rel="noreferrer"
      {...props}
      className={`inline-flex min-h-11 items-center border border-black bg-black px-4 py-2 text-base text-white no-underline ${className}`}
    />
  )
}

// A bare icon with a hit area of at least 44px. Takes its colour from around it; always give
// it an aria-label.
export function IconButton({ className = '', ...props }: ButtonProps) {
  return (
    <button
      {...props}
      className={`inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center text-2xl disabled:text-faint ${className}`}
    />
  )
}

// What stays at the top of a screen while it scrolls: what it's about and its actions.
// The caller sets the gap between its lines.
export function TopBar({ className = '', children }: { className?: string; children: ReactNode }) {
  return <div className={`sticky top-0 z-1 -my-2 flex flex-col border-b border-line bg-white py-2 ${className}`}>{children}</div>
}

// A button that reads as the text around it: no box, the surrounding font.
export function TextButton({ className = '', ...props }: ButtonProps) {
  return <button {...props} className={`text-left ${className}`} />
}

// Something to notice that isn't broken; `box` for one that stands as a block.
export function Notice({ box, className = '', children }: { box?: boolean; className?: string; children: ReactNode }) {
  const look = box ? 'border border-accent-light bg-accent-pale p-3 text-accent-dark' : 'text-accent'
  return <div className={`${look} ${className}`}>{children}</div>
}

// Something that failed or blocks the next step, under the control it's about.
export function ErrorLine({ children }: { children: ReactNode }) {
  return <div className="text-danger">{children}</div>
}

// What's happening now. The text ends in " …".
export function StatusLine({ children }: { children: ReactNode }) {
  return <div className="text-muted">{children}</div>
}

// The icons, drawn here so they look the same on every device, as font glyphs don't. Each is a
// line drawing on a 24-unit square in the text's colour, sized by the text: it sits in a line
// like a letter, and is text-2xl alone in a button. Never read out; the button's aria-label is.
type IconProps = { className?: string }

function Icon({ d, filled, className = '' }: IconProps & { d: string; filled?: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={`inline size-[1.1em] shrink-0 align-[-0.2em] ${className}`}
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <path d={d} />
    </svg>
  )
}

// Hjem.
export function House(props: IconProps) {
  return <Icon {...props} d="M3 11.5 L12 4 L21 11.5 M5.5 9.5 V20 H18.5 V9.5 M10 20 V14 H14 V20" />
}

// More.
export function Dots(props: IconProps) {
  return <Icon {...props} filled d="M11.2 5 a.8 .8 0 1 0 1.6 0 a.8 .8 0 1 0 -1.6 0 M11.2 12 a.8 .8 0 1 0 1.6 0 a.8 .8 0 1 0 -1.6 0 M11.2 19 a.8 .8 0 1 0 1.6 0 a.8 .8 0 1 0 -1.6 0" />
}

export function Plus(props: IconProps) {
  return <Icon {...props} d="M12 5 V19 M5 12 H19" />
}

export function Minus(props: IconProps) {
  return <Icon {...props} d="M5 12 H19" />
}

// Closes, clears or removes.
export function Cross(props: IconProps) {
  return <Icon {...props} d="M6 6 L18 18 M18 6 L6 18" />
}

// Iverksett.
export function Check(props: IconProps) {
  return <Icon {...props} d="M4.5 12.5 L9.5 17.5 L19.5 7" />
}

export function ChevronLeft(props: IconProps) {
  return <Icon {...props} d="M15 5 L8 12 L15 19" />
}

export function ChevronRight(props: IconProps) {
  return <Icon {...props} d="M9 5 L16 12 L9 19" />
}

// Another one from the AI.
export function Again(props: IconProps) {
  return <Icon {...props} d="M19.5 12 A7.5 7.5 0 1 1 17.3 6.7 M17.5 2.5 V7 H13" />
}

// Føringer.
export function Gear(props: IconProps) {
  return (
    <Icon
      {...props}
      d="M10.4 5.4 V2.6 H13.6 V5.4 L15.5 6.2 L17.5 4.2 L19.8 6.5 L17.8 8.5 L18.6 10.4 H21.4 V13.6 H18.6 L17.8 15.5 L19.8 17.5 L17.5 19.8 L15.5 17.8 L13.6 18.6 V21.4 H10.4 V18.6 L8.5 17.8 L6.5 19.8 L4.2 17.5 L6.2 15.5 L5.4 13.6 H2.6 V10.4 H5.4 L6.2 8.5 L4.2 6.5 L6.5 4.2 L8.5 6.2 Z M9 12 a3 3 0 1 0 6 0 a3 3 0 1 0 -6 0"
    />
  )
}

// A Favourite: filled once it is one.
export function Star(props: IconProps & { filled?: boolean }) {
  return <Icon {...props} d="M12 3.3 L14.4 9.6 L21 9.9 L15.8 14 L17.6 20.5 L12 16.8 L6.4 20.5 L8.2 14 L3 9.9 L9.6 9.6 Z" />
}

// Dragged to move a Row.
export function Grip(props: IconProps) {
  return <Icon {...props} d="M12 4 V20 M8 8 L12 4 L16 8 M8 16 L12 20 L16 16" />
}

// The Oda Basket.
export function Cart(props: IconProps) {
  return <Icon {...props} d="M2 4 H5 L7.5 15.5 H18.5 L21 7 H5.7 M9 19.5 A1.25 1.25 0 1 0 9 19.49 M17 19.5 A1.25 1.25 0 1 0 17 19.49" />
}

// Recipes, and the dishes an Entry is for.
export function Pot(props: IconProps) {
  return <Icon {...props} d="M5 11 H19 V17 A3 3 0 0 1 16 20 H8 A3 3 0 0 1 5 17 Z M5 13 H2.5 M19 13 H21.5 M4 8.5 H20 M10.5 8.5 V6.5 H13.5 V8.5" />
}

// Starts a Fold's heading, pointing down while it's open: as `open` says, or the <details> it's in,
// which needs the class `group`.
export function FoldMark({ open }: { open?: boolean }) {
  return <ChevronRight className={`-ml-1 ${open ? 'rotate-90' : 'group-open:rotate-90'}`} />
}
