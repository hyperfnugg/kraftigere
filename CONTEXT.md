# Family coordination

The family's one place for what to buy, plan and do. It starts with shared Lists, shopping first. A Family's Lists are shared by all its Family Members.

## Language

The app speaks Norwegian (bokmål); code, docs, Firestore and URLs use the English terms. Each term's _UI_ line gives the word the Family sees.

### Lists

**List**:
A collection of Entries belonging to at most one Family, which can have many Lists, including several of the same List Kind (kids' clothes and IKEA are separate shopping Lists). Lists are never shared across Families.
_UI_: "liste" ("lista" when it means the Family's one List)
_Avoid_: Shopping list (one List Kind, not the general concept)

**List Kind**:
What a List is for, such as shopping or to-do. Every Entry on a List is of the List's kind, and the List Kind decides how the List behaves. Groceries is the only List Kind in use today, and the Family's one List is its Groceries List.
_Avoid_: List type, category

**Groceries**:
A List Kind that is a kind of shopping, for food and household goods bought again and again. A Groceries List has everything a shopping List has, plus behaviour of its own.
_UI_: "Dagligvarer"
_Avoid_: Food list

**Ware**:
Anything the Family buys, named the way they say it, such as "melk", "løk, gul" or "vinterjakke". It need not be groceries and may be bought only once. A Ware has a name unique within the Family and lasts beyond any one Entry. It is the Family's own idea of the thing, not a shop's product, so several Wares may share one Oda Product. A Ware can be renamed, and its Entries and remembered matches follow; a name another Ware has is refused.
_UI_: "Vare"
_Avoid_: Product, grocery, item, article

**Staple**:
A Ware the Family has added by hand, and so knows well. A Staple remembers how often it is added and whether it is usually at home. Autocomplete suggests Staples.
_UI_: "Basisvare"
_Avoid_: Favourite, regular, item

**Store Order**:
Where a Ware sits in the store, so Handling lists Groceries in the order the Family walks it. It belongs to the Ware, not the Entry, so a Ware added again goes back to its place. A new Ware comes last. A Family Member sets it by dragging on Handle.
_UI_: not named; the drag handle says "Flytt"
_Avoid_: Sort order, position, aisle

**Task**:
An Entry for something to do rather than buy, with no Ware. Its category is Reminder, Chore or Admin, and it has a priority among the others of that category, set by dragging on Handling. A new Task, or one moved to another category, goes on top, and is marked until someone prioritizes it by dragging it or tapping its Row.
_UI_: "oppgave", never shown: a Task is told by its category's colour, and moved with buttons named "Varer", "Fiks" and "Admin"; the mark is "Ny"
_Avoid_: To-do, item

**Task name**:
The text of a Task and the category it went to last, so the same text goes there when added again. When text is also a Ware, the one added or moved most recently wins.
_UI_: not shown; Task names are suggested as the add field is typed in
_Avoid_: Template, saved task

**Reminder**:
A Task for something small to do when the chance comes, such as "ring tannlegen", so it stays in sight instead of waiting for a session. Reminders are always Personal.
_UI_: "Husk"
_Avoid_: Notification, alarm

**Chore**:
A Task that is physical work, clearly defined, done in priority order in a session set aside for it.
_UI_: "Fiks"
_Avoid_: Job, housework

**Admin**:
A Task for sitting down at the PC, such as online shopping or the family economy, done in a session set aside for it.
_UI_: "Admin"
_Avoid_: Paperwork, the person who maintains Families (that is the Maintainer)

**Personal**:
An Entry only one Family Member can see, with its Note and its name in autocomplete. An Entry is either Personal or shared by the whole Family, never by only some Family Members. Reminders are always Personal; other Entries are shared unless marked.
_UI_: "Personlig"
_Avoid_: Private, hidden, Personal List

**Template**:
A saved List to start new Lists from, such as packing for a cabin trip. Creating a List from a Template copies its Entries. Later changes to the Template don't affect Lists already made from it.
_Avoid_: Preset, blueprint

**Entry**:
One line on a List. On Groceries an Entry is for one Ware, and a Ware has at most one Entry waiting: adding it again, by hand or at Confirm, adds to that Entry, and a Checked Entry for it is replaced by a new one. An Entry may have a Note and the dishes Confirm added it for.
_UI_: not named; the add field asks "Hva trenger vi?" and its button says "Legg til"
_Avoid_: Item, product, task (one kind of Entry, not the general concept)

**Note**:
Free text on an Entry saying anything more about it, such as "lots" or "the lactose-free one".
_UI_: "Notat"
_Avoid_: Amount, comment, description

**Checked**:
The state of an Entry that has been dealt with, whether bought, done, or otherwise. A Family Member *checks off* an Entry and can *uncheck* it. Checking off an Entry because it is already at home is still checking it off.
_UI_: "Avkrysset"; checking off is "krysse av"
_Avoid_: Done, bought, completed

**Remove**:
Permanently deleting an Entry from a List. This is the only way an Entry leaves a List. It is distinct from checking it off.
_UI_: "Fjern"; removing all Checked Entries is "Fjern avkryssede"
_Avoid_: Delete, clear, archive

### Meals

**Guidelines**:
The Family's standing guidance for planning meals, applying to every week, such as cooking time, dislikes and intolerances. The people it mentions are whoever eats, who need not be Family Members.
_UI_: "Føringer"
_Avoid_: Preferences, profile, rules

**Day Note**:
Guidance for planning one day, such as guests or someone away, shown next to the day. It can be edited until the day is Locked.
_UI_: "Notat"
_Avoid_: Note (that is on an Entry), Week Notes (the single note on a whole week it replaced)

**Menu**:
Which Meal is eaten on which day of one week. Each day has its own state and goes on at its own pace; the week only groups seven days. The AI gives a dish name to each day from today on that has never had one, from the Guidelines, its Day Note and the week's other dishes, as soon as the week is this week or next, and ↻ asks it for another. "Lag oppskrifter" has the AI make the Recipe of every day from today on that has a Meal and none yet, and Locks each of them. Days before today are left as they are, and one without a Recipe is done with: it can't be edited, and shows no dinner unless it was Without Recipe.
_UI_: "Meny"
_Avoid_: Meal plan, plan, week plan

**Without Recipe**:
A day whose Meal needs no Recipe, such as "Rester" or eating out, or with no name at all for no dinner. Clearing a day's dish makes it one, as does the AI giving a day no dinner. The AI gives it no dish, "Lag oppskrifter" and Confirm pass it by, and it sends nothing to Groceries. Marking a day with a Recipe hides that Recipe, and unmarking brings the same Recipe back. It can be changed until the day is Confirmed.
_UI_: "Uten oppskrift", a toggle when editing the day
_Avoid_: Skipped, excluded, day off

**Locked**:
The state of a day that has a Recipe, made by the AI or placed from a Favourite. Its Meal and Day Note are no longer edited from the Menu, but its Recipe can be edited by hand, changed by the AI, or renamed, which renames the Meal too. Resetting the day drops the Recipe and unlocks it, until it is Confirmed.
_UI_: "Nullstill dag", in the Recipe; its name is changed under "Rediger"
_Avoid_: Frozen, done

**Meal**:
The dinner eaten on one day of a Menu: one dish, with its own Recipe unless the day is Without Recipe. A day can have no Meal.
_UI_: "middag"
_Avoid_: Dinner, dish

**Recipe**:
How to cook one course of a Meal, as Steps, for a number of servings.
_UI_: "Oppskrift"
_Avoid_: Dish

**Favourite**:
A copy of a Recipe the Family likes, kept apart from any week, to put on a day of a Menu again. It is made with ☆ on a Recipe and keeps that version, whatever happens to the week's Recipe afterwards. No two Favourites share a name: ☆ on a Recipe named like one offers to replace it. Picking it while typing a Meal's dish name puts its Recipe on that day as it is, without the AI. Favourites are offered most used first, a use being a Confirm of a Meal placed from it. A Recipe placed from a Favourite and changed by hand must then either update the Favourite, which also updates every day placed from it that isn't Confirmed, or become that day's own, no longer from the Favourite. A Confirmed day keeps its Recipe whatever happens to the Favourite, so its Groceries still make sense.
_UI_: "Favoritt"; ☆ on the Recipe makes one, ★ marks a Recipe placed from one (on the Recipe, where it removes the Favourite, and next to the dish on the Menu), "Oppdater favoritten" or "Bare denne dagen" after changing a Recipe from one
_Avoid_: Saved recipe, cookbook, bookmark

**Step**:
One part of a Recipe, as in Modernist Cuisine: the Ingredients used together, and short instructions for them. Instructions are numbered across the Recipe; Steps aren't numbered. A Step may have no Ingredients, and an Ingredient used in two Steps is in both.
_UI_: none (Steps are separated by rules; "+ steg" when editing)
_Avoid_: Stage, section

**Ingredient**:
One line of a Step saying what is needed and how much: grams first, and a kitchen measure ("2 dl", "en klype") where it helps. A measure that's a count ("2 stk", or just "2") is pieces. It is named in the singular, the thing first, and worded to say how strict the need is ("melk, hel" versus "melk, hvilken som helst"). At Confirm each Ingredient is matched to the Ware that is the same thing to buy. What doesn't change the purchase is dropped ("salt, fin" is "salt"), but the Recipe's intent is kept: "melk, hel" is its own Ware even when the Family has "melk". The Family's matches are remembered.
_UI_: "Ingrediens"
_Avoid_: Grocery, item

**Confirm**:
Sending the Ingredients of one or more Locked days' Recipes to Groceries: each Ware's Entry gets the dishes that need it, with their grams and stk. A Ware already waiting on the List isn't shown at Confirm; its dishes are just added. It happens once per day and can't be undone. Afterwards the day's Recipe can still be edited by hand, but the edits don't change Groceries. ✓ on a day Confirms that day; the week's ✓ Confirms every Locked day not yet Confirmed, and is offered once every day from today on that wants a Recipe has one.
_UI_: "Iverksett" (✓ on a day and on the week in Middag, and its screen); the screen's Main Action is "Til handlelisten"
_Avoid_: Commit, submit, finalize

**Outdated**:
The state of a Recipe whose Guidelines, Day Note or own Meal changed after it was made. A Recipe placed from a Favourite is never Outdated by the Guidelines or a Day Note. It stays as it is until a Family Member asks the AI for a change to it, or resets the day. A changed Day Note never changes the Meal itself. Renaming a Recipe doesn't make it Outdated.
_UI_: "utdatert" next to a dish on the Menu and next to the Recipe's name
_Avoid_: Stale, dirty

### Tabs

**Home**:
The tab for "quick, before I forget": adding Groceries and Tasks from one field, editing Groceries, and moving what was just added to its category, never checking off.
_UI_: ⌂, read out as "Hjem"
_Avoid_: Add, inbox

**Meals**:
The tab for what's for dinner: planning the Menus of this week and next, and cooking from their Recipes. Earlier weeks that have a Menu can be looked back at. A week runs Monday to Sunday and is the ISO week.
_UI_: "Middag", behind ⋮ in the tab bar with Handling and Oda, with weeks labelled like "Uke 44 · 26. okt–1. nov"
_Avoid_: Week (the tab's old name), planner, calendar

**Handling**:
The tab for doing what's on the Lists, one tap to check off: one category at a time, Groceries in Store Order with unchecked first and Tasks by priority, or with none chosen, everything grouped by category. It opens on Groceries at every app start.
_UI_: "Handling", with "Varer", "Fiks" and "Admin" to choose a category
_Avoid_: Shop and Handle (its old names), store, buy

### Oda

**Oda Product**:
Something Oda sells, such as "Tine Lettmelk 1% fett, 1 l". A Ware may point to one Oda Product, and several Wares may share one, since "melk" and "melk, hel" can rightly be the same carton. A Ware may instead be *never from Oda*, such as socks bought elsewhere, which keeps it out of every Oda Order.
_UI_: "Oda-produkt"; never from Oda is "Aldri fra Oda", and such Wares on the List are "varer utenfor Oda"
_Avoid_: Article, item, product (without "Oda")

**Basket**:
A Family Member's own shopping cart on oda.com, which Kraft fills and they order from in Oda. Once it is filled, Kraft forgets it: what Oda can't deliver for now, and any change of mind, are dealt with in Oda.
_UI_: "handlekurv"
_Avoid_: Cart

**Pack Count**:
How many packs of one Oda Product an Oda Order puts in the Basket: at first enough for its Entries' dishes, and otherwise one, then whatever the Family Member sets before filling. Zero puts none in, but its Entries are still checked off, as when they're already at home. A Note doesn't change it. It belongs to one Oda Order and isn't remembered.
_UI_: "− 3 +"
_Avoid_: Quantity, amount (that's what the dishes need)

**Pack Size**:
How much one pack of an Oda Product holds: its grams, and its pieces if it is sold by the piece. The AI reads it from what Oda says about the product, when the Pack Counts are set and an Entry's dishes have amounts, and the Ware remembers it next to its Oda Product.
_UI_: none
_Avoid_: Unit, weight

**Oda Link**:
A Family Member's connection to their own Oda account, which lets them fill their own Basket. Each Family Member links on their own, and can unlink. One without an Oda Link can't fill a Basket.
_UI_: "Koble til Oda"; unlinking is "Koble fra Oda"
_Avoid_: Oda login, integration

**Oda Order**:
Getting Groceries Entries a Family Member chooses into their Basket, in three steps: an Oda Product for each Entry's Ware, the Pack Counts, then filling the Basket, which checks off those Entries. Filling is all or nothing. It ends with the handover: Kraft is done, and the Family Member goes on to order in Oda, never in Kraft, which doesn't follow it. Groceries stays open to everyone throughout, and two Family Members may each have one under way. An Entry someone else has checked off by then is skipped.
_UI_: "odabestilling"; its tab "Oda", behind ⋮ with Handling and Middag, and "Fyll handlekurven" fills the Basket
_Avoid_: Checkout, basket run, sync

**Off Sale**:
An Oda Product Oda has stopped selling, as opposed to one that's unavailable for now, which is left to Oda. Kraft finds out when filling the Basket. Then nothing is filled or checked off, the Ware loses its Oda Product, and the Family Member chooses another before filling again.
_UI_: "ikke lenger tilgjengelig"
_Avoid_: Discontinued, deleted

### People

**Family**:
The group of people who share Lists. It is always a family, never a team, group, or organisation.
_UI_: "Familie"
_Avoid_: Group, household, team, tenant

**Family Member**:
A person, identified by their Google account, who belongs to exactly one Family. Being a Family Member is the only way into the app.
_UI_: "Familiemedlem"
_Avoid_: User, member (without "Family")

**Maintainer**:
The single person who maintains Families and their Family Members. This is a system-wide role. No Family has its own head.
_UI_: "den som har satt opp Kraft"
_Avoid_: Admin (that is a kind of Task), owner, head of family
