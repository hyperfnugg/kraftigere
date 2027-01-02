# Tasks

Where to-dos are heading, and how they share Home and the store tab with Groceries. This is the target, not a plan: work on any part becomes a plan in `plans/active/`. Terms follow `CONTEXT.md`. For Groceries, meals and Oda, see [Groceries and meals](groceries-and-meals.md).

## The idea

Adding something is an afterthought while you're busy with something else. It takes few taps and always behaves the same way. Sorting, details and priority can wait until you sit down with the list.

```
Home ──types "melk"───────────▶ known, a Ware ───▶ Groceries
     ──types "rense sluk"─────▶ known, a Chore ──▶ Chores, on top
     ──types "ring tannlegen"─▶ new ─────────────▶ Groceries ──tap "Husk"──▶ Reminders, on top
```

## The categories

| Term | In the app | What it's for |
|---|---|---|
| **Groceries** | Varer | What to buy, as today |
| **Reminder** | Husk | Something small to do when the chance comes, not in a session: "ring tannlegen" while they're open, "ull til barnehagen". Always in sight |
| **Chore** | Fiks | Physical work, clearly defined, powered through in priority order in a session once or twice a week |
| **Admin** | Admin | Work at the PC, such as online shopping and the family economy, in a session about once a week |

Chores and Admin can stay out of sight until their session. A Reminder has no session, so it has to stay in sight. Reminders, Chores and Admin are **Tasks**. All three are the same simple thing for now: a text and an optional Note.

## Adding

- **One field, one button.** Enter and + on Home add what the field shows, whatever it is.
- **Known text goes where it went last time.** New text goes to Groceries. There is no "uncategorized": milk stuck in an unsorted pile while someone is in the store is worse than a stray Task among the Groceries.
- **Autocomplete covers everything**, Wares and Tasks. Each suggestion has its category's tint, so it's clear where Enter puts it.
- **Moving.** After adding new text, its Row shows "Husk", "Fiks" and "Admin". One tap moves it, and ignoring them leaves it in Groceries. Known text shows no buttons, so "melk" is as quick as today. Opening any Row later shows the category buttons next to the Note.
- **A moved Entry stays visible on Home** until something else is added or Home is left, so a mistap can be corrected.
- **Moving cleans up.** If the add created a Ware and the Entry is then moved to a Task, the Ware goes too, so "ring tannlegen" never turns up among Wares or in Oda.
- **Adding text that's already waiting**, a Task or a Ware, puts it on top of Home's new Entries, closed, like a new add, and focus stays in the field.

## Home

Home stays "quick, before I forget". Above Groceries it shows the top two Reminders, by priority, and nothing about there being more. A short list is more likely to keep being noticed. Whether two is enough is a theory to test.

Those two can be checked off right there. A checked one stays in place, struck through, until it's removed, and then the next one moves up. Groceries still can't be checked off on Home.

## Handling

The Handle tab becomes **Handling**, which in Norwegian means both shopping and action. It holds Groceries and all Tasks.

- **Four buttons at the top**, Varer, Husk, Fiks and Admin, filter it to one category. Tapping the selected one again shows everything, grouped by category. There is no priority across categories.
- **It opens on Groceries** each time the app starts, so the store works as it does today. It doesn't remember the last filter.
- The full list of Reminders is here, so they need no screen of their own.

## Priority

- Each category of Task has its own order, changed by dragging as on Handle today. Groceries keep their Store Order.
- **A new Task goes on top**, so it's seen straight away. The cost is accepted: a trivial new Reminder can push an important one off Home until someone drags it back.
- **"Ny"** marks a Task nobody has prioritized yet. Dragging it or tapping anywhere on its Row clears the mark, and that tap checks it off only on the Box. It never clears with time. Groceries have no "Ny", since their order matters less.

## Checking off

As on Groceries: struck through, then removed 15 minutes after the last check-off. Kraft remembers the text and its category, so "rense sluk" is suggested as a Chore next time. That covers repeats for now.

## Personal

**Personal** is an attribute of an Entry, not of a List.

- Reminders are always Personal. Everything else is shared unless marked "Personlig", on the open Row.
- **Personal hides everything** from the rest of the Family: the Entry, its Note, and its name in autocomplete. "Lego til Peter" must not be suggested to Peter. The security rules enforce it, not just the screen.
- A Personal "sjokolade" and the Family's "sjokolade" can both be waiting, as two lines. Sharing the Personal one joins it with the Family's.
- **Moving never reveals.** A Reminder moved to another category stays Personal until it's shared. A shared Entry moved to Reminders becomes Personal to whoever moved it, and so disappears for everyone else.
- **It must show.** A Personal Entry outside Reminders is clearly marked on its Row, so nobody expects the others to see it, and moving a Reminder visibly gives it the mark. Reminders need no mark, since all of them are Personal. The mark's form is tried on the dev server, starting with the word "Personlig".

Nobody is assigned to a shared Task. A Note can say "Peter".

## Colour

Each category of Task has a colour, so a Row's kind is seen without reading. This breaks with the monochrome look on purpose: usability trumps aesthetics.

- A Task's Row and its suggestions have a pale tint with black text. The category's button has the same colour in full strength.
- Groceries have no colour, so anything tinted is a Task.
- The starting point is purple for Reminders, green for Chores and blue for Admin. Red and ochre are taken by errors and Notices. Shades, and how far the tint goes, are tried on the dev server.
- The buttons always carry the category's name, so nobody depends on colour alone.

`DESIGN.md` says today that no colour is added for grouping. The plan that builds this changes that rule.

## What stays out

Oda and Middag only deal with Groceries.

## Later

- **Admin with more in it**: a checklist, links and longer Notes inside one Task, such as "bytte strømavtale". Checklist items are never Tasks themselves. A step that needs its own priority is added as a Task.
- Notifications for Reminders, and Reminders with a date.
- Tasks that repeat on a schedule.
- A history of finished Tasks.
- Assigning a Task to a Family Member.

## Order of work

1. ~~**Tasks with categories.** Moving after adding, tints, and Handling with its filters. Chores and Admin only, since Reminders need Personal.~~ Done in [plan 46](../../plans/done/46-chores-and-admin.md).
2. ~~**Priority.** Dragging and "Ny".~~ Done in [Priority for Tasks](../../plans/done/XX-task-priority.md).
3. **Personal, then Reminders**, with the top two on Home.
