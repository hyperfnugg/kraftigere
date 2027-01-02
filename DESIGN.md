# Design

How Kraft looks and what its parts are called. `CONTEXT.md` names the domain (Ware, Entry, Menu); this file names the screen (Row, Chip, Main Action), so a change can be talked about in either. To see every part and state rendered, run `npm run dev` and open `/design.html` (`src/design.tsx`, dev only).

**Functional first, then friendly, then stylish.** The look is brutalist and early-web: system font, black on white, square boxes with 1px black borders, no shadows, no rounding, no motion. It is monochrome: colour appears only for something that needs attention, and to tell categories of Task apart.

## Language

UI terms are English in code and docs. A term's _UI_ line gives the Norwegian the Family sees, its _Look_ line how it's drawn, and `ui.tsx` the component, where there is one.

### Frame

**Tab Bar**:
The bar at the bottom of every screen, holding the Tabs. It is the only way to tell which screen you're on: screens have no titles.
_Look_: a row of equal square cells with 1px black borders, fixed to the bottom, above a `line` rule.

**Tab**:
One cell of the Tab Bar: the House (Home), whichever tab in More was open last, from More, Back or a link ("Handling" until one is, and kept on the device), and the Dots (More).
_Look_: black text on white; the Current Tab is inverted.

**More**:
The popover from the Dots in the Tab Bar, holding the Avatar and the tabs: Handling, Middag and Oda.
_UI_: "Mer" (its label)
_Look_: a square white box with a 1px black border, no shadow, its tabs as full-width Buttons.
_Avoid_: Menu (that's the week's dinners), overflow

**Top Bar**:
What stays at the top of a screen while it scrolls: on Hjem the Add Field and its Chips, on Middag the Week Switcher, the week's one action and the Gear; on Iverksett "Meny", after a Chevron, and the Main Action; on the Oda tab each step's actions: the Basket and "Neste", then "Tilbake", after a Chevron, and "Fyll handlekurven". A Notice, Status or Error Line goes under them, so it stays in view while the list scrolls.
_Look_: `<TopBar>`: white, a `line` rule below, sticky at the top.

**Avatar**:
The signed-in Family Member's initials in More, opening who's signed in, "Koble fra Oda" while their Oda Link works, and "Logg ut".
_Look_: the one round thing in the app, since it stands for a person; `subtle` fill, black initials.

**Dialog**:
A box over the screen for one task, such as picking which dinner an Ingredient came from. Closed by the Cross in its corner, Esc, Back, or tapping outside.
_Look_: a square white box with a 1px black border on a dimmed screen, at most 24rem wide.
_Avoid_: modal, popup, sheet

**Section**:
A group of Rows or fields under a heading inside a screen, like "Nye varer" on the Oda tab.
_Look_: no box; a `text-lg` black heading over its content.
_Avoid_: card, panel

**Fold**:
A Section that opens in place when its heading is tapped (a `<details>`), like the checked Entries on Handling.
_Look_: a Section whose heading starts with a Chevron (`<FoldMark>`), pointing right while folded and down while open.

### Lists

**Row**:
One line of a list: an Entry, a Meal, an Oda line.
_Look_: at least 44px tall, separated from the next by a `line` hairline; long words wrap rather than widen the page.
_Avoid_: item, line (a Row on Iverksett is still a Row)

**New**:
The Rows on top of Hjem's List of what was just added there, or opened by adding, newest first, Tasks too. They stay there until Hjem is left, when they sort into place, so a batch stays in view to sort into categories. Each add scrolls to the top. New text's Row offers the other categories as buttons, and keeps offering them after a move, so a mistap can be undone.
_Look_: Rows like any other, ended by a 2px `black` rule instead of the hairline.
An older Row moved to another category from its opened Row stays where it is, in its new tint, until Hjem is left; it doesn't join New.
_Avoid_: recent, Ny (that is the mark for an unprioritized Task)

**Box**:
The checkbox at the start of a Row. Ticked when its Entry is Checked.
_Look_: the browser's checkbox, sized up to 1.25rem.

**Name**:
What a Row is about, such as the Ware's name: the first text in the Row. In an opened Row on Hjem, a Ware's Name is a Text Button that renames it, and a tap on it no longer closes the Row: it gives way to a field holding the name. Enter or a tap outside the Row saves, and Esc puts the old name back. A name that can't be saved keeps the Row open under an Error Line, and another tap outside then drops it.
_UI_: "Endre navn" (the button's label), "Navn" (the field's)
_Look_: black, `text-lg`, on every screen; underlined while it renames.

**Detail**:
Everything secondary in a Row after its Name: the Source Mark, the Note, the amount. Parts are separated by " · ".
_Look_: `muted`, the same size as the Name, wrapping under it when long.

**Source Mark**:
The Pot in a Detail saying an Entry came from Middag; tapping it opens which dinners.
_Look_: an Icon in `muted`.

**Grip**:
The up-and-down arrow at the end of an unchecked Row on Handling, dragged to change the Store Order of Groceries or the priority of a Task.
_UI_: "Flytt" (its label)
_Look_: a bare Icon in a 44px square, like an Icon Button. It reaches into the Row's padding, so it doesn't make the Row taller than one on Hjem.
_Avoid_: handle (it reads like Handling, a tab)

**Ny**:
The mark before the Grip of a Task on Handling that nobody has prioritized. Dragging the Row or tapping it clears the mark; that tap doesn't check the Task off unless it's on the Box. Not shown on Hjem.
_UI_: "Ny"
_Look_: bold `text-base` in the category's full shade.
_Avoid_: New (that is what was just added on Hjem)

### Fields

**Add Field**:
The text field on Home for adding an Entry. It has focus when the app opens, and the House in the Tab Bar focuses it, also when already on Home.
_UI_: "Hva trenger vi?" (its placeholder)
_Look_: a 1px black border, square, `text-base`, filling the line beside its Plus Icon Box ("Legg til"). What's typed is completed to the first Chip starting with it, the rest selected; Backspace or Esc drops the completion. Enter and Plus add what the field shows, and the field keeps focus; text already waiting isn't added again, its Entry going on top of New, closed, like a new one; with nothing typed, Enter goes to the List and Plus opens the most added Staples. Its Chips show only once something is typed, and leave out Staples already waiting, which the field still completes to.

**Chip**:
A pickable suggestion under a field, such as a Staple under the Add Field or a Favourite under a dish name. The field completes what's typed to the first Chip starting with it, the rest selected; Backspace or Esc drops the completion, and Enter picks it.
_Look_: a small Button.
_Avoid_: tag, pill

**Search Field**:
A field that searches as you type, such as for an Oda Product.
_UI_: "Søk, eller lim inn lenke fra oda.com"
_Look_: like the Add Field.

**Stepper**:
Minus, a number and Plus, such as a Pack Count.
_Look_: two Icon Buttons around the number.

**Week Switcher**:
The week between two Chevrons at the top of Middag, moving between weeks.
_UI_: "Uke 46" over "9.–15. nov" ("30. nov–6. des" across a month); "Forrige uke" and "Neste uke" (the Chevrons' labels)
_Look_: two Icon Buttons around a two-line label: the week `text-lg` bold, its dates `text-sm` `muted` under it.

### Actions

**Button**:
A tappable box with a text label, for any action that isn't the Main Action.
_Look_: `<Button>`: no fill, 1px black border, square, black text, 44px tall; `small` (36px, `text-sm`) for those in Rows and Chips.

**Main Action**:
The one action a screen or Dialog exists for, such as "Fyll handlekurven", "Iverksett" or "Logg inn med Google". At most one per screen or Dialog. On Middag it's the week's next step as an inverted Icon Box in the Top Bar: the Pot, "Lag oppskrifter", while a day from today on wants a Recipe, then the Check, "Iverksett", for every Locked day not yet Confirmed, then none. A single day's Pot and Check are Icon Buttons, not Main Actions.
_Look_: `<MainAction>`: a Button inverted: black fill, white text.

**Icon Button**:
An action shown as a single Icon instead of words: the Cross, Again, the Chevrons, Minus, Plus, the Star (outlined to make a Favourite, filled to remove it, beside the Recipe's name), and beside a day on Middag the Pot, "Lag oppskrift", while it wants a Recipe, then the Check, "Iverksett". Always has a Norwegian `aria-label`.
_Look_: `<IconButton>`: the bare Icon in black, no box, `text-2xl`, with a hit area of at least 44×44px.

**Icon Box**:
A Button holding an Icon instead of words, where it stands with other Buttons: the House and the Dots in the Tab Bar, Plus beside the Add Field, on Middag the Pot "Lag oppskrifter", the Check "Iverksett" and the Gear "Føringer" in the Top Bar, and on the Oda tab the Cart linking to the Basket on oda.com, its item count after it ("(5)"), faint while it's fetched. Always has a Norwegian `aria-label`.
_Look_: `<Button icon>`: the Icon alone at `text-2xl`, in a 44px square (wider only when stretched, like the House in the Tab Bar); where an Icon Box sometimes isn't, its space stays, so what's beside it keeps its width; inverted while what it opens is open or current.

**Text Button**:
A button that reads as the text around it, such as a dish name that opens its Recipe.
_Look_: `<TextButton>`: no box, the surrounding font.

**Icon**:
A line drawing used as a picture, such as the House or the Pot. Drawn by hand as an SVG in `ui.tsx`, so it looks the same on every device. Never a text glyph (⌂, ↻), an emoji, an icon font, a library or a picture file. `/design.html` shows them all.
_Look_: lines 1.75 wide with round ends on a 24-unit square, in the text's colour and sized by the text, so it also sits in a line of text. Never read out: what it's in has the label.

### Messages

**Status Line**:
One line saying what's happening now, while it happens, such as "Søker …" or "Finner Oda-produkter …". One per Section at most, never one per Row.
_Look_: `<StatusLine>`: `muted`, `text-base`, ending in " …".

**Notice**:
Something to notice that isn't broken: offline, Outdated, a partial result.
_Look_: `<Notice>`: `accent` text; as a block, `accent-pale` fill with an `accent-light` border.

**Error Line**:
Something that failed or blocks the next step, said in words of what to do.
_Look_: `<ErrorLine>`: `danger` text, directly under the control that failed.

## States

Each UI state has one look, wherever it appears. Domain states (Checked, Outdated) keep their names from `CONTEXT.md` and borrow these looks.

**Current**:
The Tab you're on.
_Look_: inverted: black fill, white text.

**Disabled**:
Shown but not tappable right now.
_Look_: `faint` text and border, no fill change.

**Busy**:
A control waiting on the network after a tap. Its label says what it's doing, ending in " …" ("Fyller handlekurven …"), and it can't be tapped again.
_Look_: Disabled, with the Busy label. Never ⏳, a spinner or a progress bar.

**Highlighted**:
The Chip or Row the arrow keys are on.
_Look_: a 2px black outline.

**Dragging**:
The Row being moved by its Grip.
_Look_: a copy of the Row, white or in its Task's tint, with a 2px black outline follows the finger; where it would land, the Row's slot stays open, empty and `subtle`, and the other Rows jump to make room.

**Offline**:
The app has no network; changes are saved when it's back.
_UI_: "Frakoblet: endringer lagres når nettet er tilbake"
_Look_: a Notice above the Tab Bar.

**Empty**:
A list or Section with nothing in it.
_Look_: one `muted` line saying what would be here, such as "Ingen varer".

### Transitions

Every action goes **Ready → Busy → Ready**. On success the change itself shows; there is no success message. The one exception is a handover to another site: after "Fyll handlekurven" the Oda tab says the Basket is filled and the next step is on oda.com, with "Gå til handlekurven" as its Main Action, since leaving Kraft must be explicit. On failure an Error Line appears under the control, and clears on the next try. Changes are instant: no animations, no transitions.

## Rules

### Colour

Only the colours in the `@theme` of `src/index.css` exist. Each has one job:

| Name | Job |
|---|---|
| `black` | Text, borders, Icons, the inverted fill |
| `white` | The page, and every box's fill |
| `muted` | Secondary text: Details, Status Lines, Empty |
| `faint` | Disabled text and borders |
| `line` | Hairlines between Rows and above the Tab Bar |
| `subtle` | A quiet fill: the Avatar, the slot of a Row being dragged |
| `accent` (`-dark`, `-light`, `-pale`) | Notices only |
| `danger` | Error Lines only, and a Row that blocks the Main Action |
| `chore` (`-pale`) | Chores (Fiks) |
| `admin` (`-pale`) | Admin |

A category of Task has a colour, so Tasks are told apart without reading: the pale shade fills its Rows and Suggestions behind black text, and its buttons have the pale shade with a border and text in the full shade, which fills only Handling's selected filter, behind white text. "Ny" is in the full shade too. Varer's button is black on white. Groceries stay uncoloured.

No other colour is added for decoration, grouping or success. If something needs to stand out without needing attention, use weight, inversion or position instead.

### Type

`system-ui` throughout. Sizes come from the theme: `text-sm` only for a `small` Button and the Week Switcher's dates, `text-base` for nearly everything, `text-lg` for Section headings and the Week Switcher, `text-xl` for a Recipe's name, `text-2xl` only for the Icon in an Icon Button or Icon Box. Bold is for Section headings, the Week Switcher, "Ny", and Names that must stand out (a line that blocks the Main Action). No titles on screens.

### Space and layout

- Phone first. Content is at most 32rem wide and centred; Dialogs at most 24rem.
- The page has 1rem (`p-4`) at the sides, and room at the bottom for the Tab Bar.
- Spacing is `gap` on the parent, not margins on children: `gap-1` inside a Row's Detail, `gap-2` between Rows' contents and in Sections, `gap-4` between Sections.
- Anything tappable is at least 44×44px, except a `small` Button (36px tall) and a Chip.
- Text never widens the page: long words wrap (`wrap-anywhere`).

### Going back

**A Chevron with a word goes up a level; Back goes to where you were.** "Meny", after a Chevron, on a Recipe opens its week's Menu even when the Recipe was opened from Handling, while the browser's or phone's Back returns to Handling. Back also steps out of what covers the screen: Iverksett, the Oda Order's Pack Counts, a Dialog. It doesn't close what opens in place, such as More, a Note or a day's editor.

Exceptions:

- The Chevrons in the Week Switcher move sideways between weeks, and add no Back steps.
- Back never returns to something finished: a sent Iverksett, or the Pack Counts of a filled Basket.

### Surfaces

Square corners everywhere (except the Avatar). Borders are 1px `black`; hairlines between Rows are 1px `line`. No shadows, no gradients, no tinted panels: a Section is a heading, not a box.

### Copy

- Norwegian bokmål, in sentence case: "Fyll handlekurven", not "Fyll Handlekurven".
- Labels are verbs for actions ("Legg til", "Iverksett") and nouns for places ("Handling", "Middag").
- Busy and Status texts end in " …" with a space, and say what's happening: "Finner Oda-produkter …".
- Error Lines say what failed and what to do, without apologising.
- Domain words follow the _UI_ lines in `CONTEXT.md`.
