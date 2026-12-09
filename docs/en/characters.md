# Character sheets, campaigns and who sees what

🇵🇱 [Wersja polska](../pl/characters.md)

Character sheets came into Erpegownik from the former Charmancer, a separate app that was merged into this one. A sheet belongs to **one account**; a campaign is the one from the session diary (see [concept](concept.md)). The two meet in one place: a member of a campaign **puts one of their own sheets into it**.

## Who sees what

| | Own sheet | Sheet of someone else | Picture, name of the character and of the player of someone else |
|---|---|---|---|
| **Owner** | all, and the only one who changes it | – | – |
| **Administrator** | all | all, **read only**, every sheet there is (**Administrator settings** → **All sheets**) | all |
| **GM** of a campaign | all | the whole sheet of every character that a member of that campaign put in, **read only** | yes |
| **Player** of a campaign | all | the **basics** only: the sections a template marks `public` (the identity section: character, player, age, archetype), also from a session the sheet is brought to; the rest answers "not found" | yes, for the characters put into the same campaign |
| Anyone else | – | nothing ("not found") | nothing |

Read only means it: the sheet opens with everything disabled, no **Settings** tab, no roll column, nothing is saved. Where the rolls of a sheet go is the owner's business and is not shown to others. The **notes** of a sheet (the *Session notes* tab) are the one thing that an administrator and a GM never see: they are the owner's alone, and a copy of a sheet sent to someone does not carry them.

An administrator reading every sheet is a rule brought over from Erpegownik. It is **only** about sheets: the diary (sessions, polls, busy times) of other people stays closed to an administrator ("not found"), as it was.

## Campaigns

- A campaign is made, edited and deleted in the diary part (**Sessions** → **My campaigns**), by its organiser. Members come in through an invitation link, an invitation addressed to a friend, or by being listed by name and taking over that entry when they join. See [concept](concept.md).
- **GM** is the role of a member in the campaign: the organiser who picked *GM* as their own role, or a person who joined as an entry that the organiser listed as a GM. Everybody else is a **player**. A campaign can have more than one GM.
- **A member chooses the character** that goes into the campaign, on the campaign page (section **Characters in this campaign**, field **Your character in this campaign**), from their own sheets: one per campaign, changed or taken back at any time. Nobody puts somebody else's sheet in. The same sheet can be in several campaigns.
- The section lists every member with the card they put in. A GM, and the owner of the sheet, open it (read only for the GM); a player sees the others' character name, player name and picture, and the name opens the basics of that sheet (read only).
- Leaving a campaign, being removed from it, or deleting the sheet takes the sheet out. A person who is not a member sees nothing of the section ("not found").
- E-mail addresses are never shown to players or GMs, only to an administrator.

The name of the player in the list is what is typed in the **Player** field of the sheet; when that is empty, the display name of the account.

## The name of an account

Every account has a **display name** (your name at the right of the top bar → **Change name**). It is what the others see in a campaign instead of the e-mail address, and it fills the **Player** field of the sheets by itself: the field shows it until something is typed there, and what is typed wins (like the other calculated fields, only what the user typed is stored). A person without a display name shows as "(no name)".

## Sharing a sheet: a copy, or a link

On **My sheets**, **Share** on a sheet opens one panel with two parts.

**Send a copy.** One field, *Friend, player or e-mail*. Focusing it lists your friends and then the people of your campaigns; typing narrows the list, and from 3 letters it also searches the people who agreed to be found (never by e-mail address); a typed e-mail address turns into the option *Send to the address…*. Pick a person (or type an address) and press **Send**. The recipient gets a **copy of their own** in their list, marked "From: *name*": the values and the picture, none of the settings of the sender (where the rolls go, the optional rules), and the **Player** field left empty, so it shows the recipient's name. The original does not change, and the copy is entirely the recipient's. This is how a GM hands a finished character to a player.

- Any account can send its own sheets, to any active account (10 a minute at most). By id the server accepts a friend, a person who is in a campaign with the sender and a findable profile; anybody else only by the exact e-mail address.
- An unknown address answers "there is no active account with that address": whoever is logged in can find out whether an address has an account here. That is the price of saying plainly why nothing was sent.
- A recipient who already has 200 sheets does not get another.

**Links to a view.** Two links per sheet at most, each made with **Create** and turned off with **Turn off** (asks twice). Both open **the real sheet, read only, as a GM sees it**, for anybody who has the link, signed in or not: the same tabs and fields, nothing can be typed, no dice, no *Notes* and no *Settings* tab, a note on top says what the view is. The visitor needs no account and sees the top bar of a visitor.

- **Always current** shows the sheet as it is right now, every time it is opened. It is the one to send to a GM who does not want to sign in.
- **Snapshot** shows the typed values as they were when the link was made or last refreshed. Later changes stay hidden until the owner presses **Refresh** (the link stays the same); the panel says when the sheet has changed since. A snapshot is a copy kept apart (`character_links`), so it does not move by accident.
- **What a link shows:** the typed values (checked like a save, so an old template is read the way a save would), the template with its labels, the names of the system and the **picture of the sheet as it is now** (also in a snapshot: the picture is not copied). **What never is:** the notes, the settings (where the rolls go, the optional rules), the e-mail address and the name of the account (the *Player* field shows only what was typed in it).
- **Turning a link off** kills it for good; a new link is a new address, the old one stays dead. A deleted sheet or account takes its links with it.
- **The token is a key** (43 characters, stored as it is so that the owner can see the link again, never in the data export). Whoever has it can read the view, so it is to be sent only to people the owner wants to show the sheet to. An unknown, turned-off or deleted link answers *not found*; the answers are limited per address (300 an hour), carry `X-Robots-Tag: noindex` (the page as well), and the data of the sheet is never cached.
- API: `GET /api/characters/:id/links`, `POST` (`{kind: 'snapshot' | 'live'}`, 409 `already_shared` when there is one of that kind), `PUT .../links/snapshot` (refresh), `DELETE .../links/:kind` (owner only, someone else's sheet answers 404), and the public `GET /api/shared/:token` and `GET /api/shared/:token/avatar`; the public answer brings its own template, labels and system names because a visitor may not read `/api/templates` or the catalog. Code: `apps/server/src/routes/character-share.ts`, `apps/web/src/sheet/share.tsx` (the panel), `Sheet` in `apps/web/src/sheet/Sheet.tsx` with its `token` prop (the page `/v/<token>`). Tests: `apps/server/test/character-share.test.ts`, `scripts/e2e/share.py`, `scripts/e2e/cards.py`.

## Shared cards of a campaign

Some games have a card that belongs to the whole group: the Headquarters of Vaesen, one day the ship of another system. A template marks such a card with `shared` (see [templates.md](templates.md#shared-cards-and-conditions-of-kinds)); a campaign has **at most one card of each kind**.

- **Only a GM of the campaign puts a card in, and only one of their own** (campaign page → **People** → **Shared cards**: pick a card, **Set for everybody**; **Replace the current one** when there is one). That is what stops several competing Headquarters from appearing. Every other member is told (the notification *The GM set the shared card …*).
- **Every member of the campaign opens it and changes its values**, independently of the GM and of the owner, with the same check as for any save (two windows: the later one is told and chooses *load the saved one* or *keep mine*). A member has **no notes, no settings, no picture change, no links, no export, no sending and no deleting** of it: those stay with the owner (the pages answer "not found"). The sheet says so in a note at the top.
- **A player who wants a Headquarters of their own** makes the card on *My sheets*, then on the campaign page picks it and a GM and presses **Send a copy** (the same copy as *Send a copy* on *My sheets*). The GM receives it as a sheet of their own and sets it from the panel. The player's original stays theirs.
- The GM takes the card out with the **⋯** menu of the row (**Take out of the campaign**); the card stays with its owner and nobody else opens it any more. It also goes out when its owner leaves the campaign, is removed, stops being a GM, hands the campaign over, or deletes the card or the account.
- The card is read by those who may read any sheet of the campaign and, besides, by every member (as `editor`; `access.ts`). Administrators read it read only, as always.
- **A GM who has nothing to put in can make the card on the spot**: when the game system of the campaign is one that has such a card (Vaesen), the panel *Shared cards* (on the campaign page and on the page of a session) shows a field with a name and a button **Make Headquarters**. The card is made on the GM's account, put in at once and opened with *Open*; only one can be made per kind (a second try answers 409 `slot_taken`: replace it with a card of your own instead). A player is offered nothing. The game system of the diary is matched to the sheet systems by name, loosely (capitals, punctuation and a name that contains the other count), so *Vaesen. Mityczne istoty* and *Vaesen* both work.
- **The owner of a shared card is told on its sheet** (a note above the sheet: in which campaigns the others change its values), because "my sheet" is not only mine any more.
- A one-shot session has no campaign, so it has no shared card (not built: it would need a table of its own).

## Free dice

The *Free dice* box and the damage of a weapon read an expression of dice (`D` or `K`), whole numbers, `+`, `-`, `*` (or `×`) and brackets, for example `1K6+2` or `(2K6+6)*5`; `2K6/2` halves the sum, rounded down. Multiplication binds tighter than plus and minus. The dice are drawn once each, left to right (`packages/engine/src/dice.ts`: `parseTree`, `rollTree`), and the log shows the whole thing with what each die showed: `(2K6 [1, 4] + 6) × 5`, then `Total: 55`. Limits (safety, not rules): 100 dice in 20 terms, a die of at most 1000 sides, a number of at most 9999, brackets nested at most 10 deep, and a result of at most a billion (`too_big`). A plain `1K6+2` is rolled and stored exactly as before; only an expression with brackets or multiplication has a `layout` in its result. Division is not supported (the `/2` after dice is the half marker).

## The roll log of a campaign

A sheet has a setting *Campaign log* (`logCampaign` in the settings, *Settings* tab): none, or one of the campaigns the sheet is put in (`GET /api/characters/:id/log-campaigns`; the server refuses any other with 400 `invalid_target`). Putting a sheet in the only campaign it is in sets it when there is no target yet; taking it out clears it (`PUT /api/campaigns/:id/character`).

With a target, a roll goes through the server (`POST /api/characters/:id/roll`, with `today`, the browser's date) and `recordRoll` (`routes/roll-log.ts`) writes it to `roll_log`: the session of the campaign dated `today` (the earliest by time; a cancelled one does not count; a date more than two days from the server's is ignored), or no session (*Outside a session*). Never a future session, never a one-shot. A push and a bought-up Luck are rolls too and are written the same way. The answer says `logged`; the sheet marks the entry *written to the campaign log*, or says that it did not reach the log. On the roll bar the button *To campaign* is on by default and goes back on after every roll; off means a roll made in the browser, which reaches neither the log nor Discord.

Reading: `GET /api/sessions/:id/rolls` (the latest 300) and `GET /api/campaigns/:id/rolls?sessions=5` (up to 50 sessions with rolls, each with its latest 50, *Outside a session* last), for the owner and the members of the campaign; anybody else gets 404. The page asks again every 15 seconds while it is open and visible. Kept: 300 rows per session, 180 days (`purgeRolls`, at start and daily); see [legal.md](legal.md).

## Two windows on one sheet

Everything a sheet keeps carries a counter, so a window that has been open for a while cannot silently overwrite what another window or device saved. The server refuses a change that names an older number (409) and writes nothing; without a number the last change wins, as before.

- **The values** (`characters.rev`, 409 `card_changed`): autosave stops and the sheet offers **Load the saved one** or **Keep mine**.
- **A note** (`character_notes.rev`, 409 `note_changed`): the same two buttons under that note, which stops saving until you choose. A note deleted in another window shows **Deleted** and keeps its text on the screen, to be copied, and nothing is retried.
- **The settings** (`characters.settings_rev`, 409 `settings_changed`) and **the picture** (`characters.avatar_rev`, 409 `avatar_changed`): these are single actions, not typing, so there are no buttons: the sheet loads the saved state, says it was changed in another window, and you do it again if you still want to. The picture has its counter on the sheet, not on its own row, so that removing a picture and setting a new one does not bring an old number back.

The counters are whole numbers that only grow (a timestamp could be the same for two saves in one millisecond). The notes, the settings and the picture are changed by the owner only, like everything else on a sheet.

## Where it is in the code

`apps/server/src/access.ts` (`accessTo`, `mayReadCard`, `shareCampaign`) decides who may read a sheet, in one place; everything that writes goes through the owner check in `apps/server/src/routes/characters.ts`. The cards of a campaign are `apps/server/src/routes/campaign-cards.ts`, the column `campaign_members.character_id` (migration 9) holds the choice. The cards of a session are `apps/server/src/routes/session-cards.ts` (`GET /api/sessions/:id/cards`, `PUT /api/sessions/:id/character`, `PUT /api/sessions/:id/participants/:rowId/role`, which only the organiser may call) and the column `session_participants.character_id` (migration 17); `accessTo` reads both. See also [data-model](data-model.md).

**Opening a sheet from a session or a campaign.** *Back* on a sheet goes to the page the person came from (the session, the campaign page, the list of sheets), not always to the list of sheets; when the sheet was opened directly (a new tab, a bookmark) it goes to the list. A sheet that has just been made replaces the form that made it in the history, so *Back* never returns to an empty wizard. On the page of a session a GM sees the shared cards of the campaign (the Headquarters) in the panel *Shared cards* and opens them from there.

**OBSCURE** (found-footage horror): the roll bar is an Effort Test (the PE you spend are taken off the sheet by itself, the Fear Dice come from the PL, an Advantage and the modifier of the gear you pick are options). When a character dies, mark it on the *Character* tab (it asks first): a tab *Umarłeś* appears with the back of the card, a button rolls the die after death (the chat and the campaign's log get only the number) and the result sets the active kind of ghost, which you can also switch by hand; the three boxes can be ticked only in the active kind. *Take the death back* returns to the living card. Before the character dies there is nothing to look at. A tie in an Effort Test (the result equals the ST) is a *Tie*: nothing happens and no PE are lost. Devices and weapons have a supply: type the number of boxes or press the dice button (a battery is d6 half hours, a camera with a display or a Polaroid 2d6 pictures, a firearm d6 rounds, hand flares d3) and tick the boxes as they are used; the wizard can roll the equipment itself (a d6 per column of each table of p. 16) and rolls the supply of every picked item at once.

**Kepler** (the author's homebrew; see [rules.md](rules.md)): a sheet with the basic, combat, advanced and extra skills as circles (six each; a level you have not changed is the printed one), the Condition tab with Vitality and Willpower (each with its maximum: Endurance and Will, plus the modifiers of the traits; the current value is yours to lose and spend), Initiative (worked out) and the Pain Threshold (3 plus the modifier of the traits), the Traits with their effects, experience, credits, equipment and a table of weapons. The wizard has four steps: the name and an **archetype** (it raises four skills; the ones the sheet has no line for go into a place of your choice), the **traits** (three, those that replace each other are not offered together), the **free points** (four, nothing above level 4; an extra skill written into a place costs a point, whatever the dots of the place) and the equipment (a firearm, the base kit and the kit of the archetype, which you can edit). The points are dots, like on the sheet, and the printed dots and the archetype's are fixed: you click only the ones you buy.

**Iron Angels** (a friend's own RPG; see [rules.md](rules.md), with page numbers): a sheet with the four Attributes and their skills as dots, the Power Dice of Strength and Dexterity, a Professional Skill slot under each Attribute, Resilience worked out (physical and mental) with damage boxes, talents, the Flaw and Hyperdopamine, the Auron-7 (Armour Points, Energy, GearPort, upgrades) and tables of weapons and gear. The roll bar takes an Attribute and a skill (or a click on their names), a modifier and a weapon; it adds the Power Die, the Armour Die while *W Auronie* is on (k12 with *Overheat*, also for Assessment and Technology with the Cortex) and PR d6 to Charisma, shows the successes of each die, and offers a push in the log that ticks one damage on the sheet (twice with the talent that allows it); *Rzut Obrony* rolls the Armour Points. The wizard follows the book's creation path in nine steps: PR, age, service and name; archetype and a Flaw (rolled or picked); specialisation and talent; role (the book's three up to PR 2, or an own one); turning point, relations and goal; the coin for the Power Dice and 14 points over the Attributes; 13 points over the skills; the description; the Auron's upgrades (as many as PR), weapons and gear within the GearPort, and the squad's name.

**The dots only go up.** A dot filled on the sheet cannot be taken back, you can only buy more (a dot added in the current visit can still be taken back; there is no reset arrow). Above the skills there is a **padlock**, shut whenever the sheet is opened: while it is shut no dot can be changed at all, so open it only to buy a level. This is a safeguard of the sheet in the browser, not something the server enforces: the saved values can still be changed by an import or another client.

**Dice.** The roll bar has the number of dice (six, one less for a quick attack) and the kind of dice (ordinary, strong, weak); the dice button next to a skill (and next to an extra skill, under the name typed in its place) rolls the pool against its level. A success is a die at or below the level, a 1 counts as two successes (a 1 and a 2 on strong dice, never two on a weak die); the face "0" is the value 10. In the log a die that gave a success is marked, a double one more, a failure is struck through. A die that is not a zero can be rerolled once (click it) and every point of Willpower buys one success, two at most (the button *Buy a success*, which crosses a point of Willpower out). Both follow the roll as new entries of the log. See [rules.md](rules.md) for what is the author's word and what is my reading.
