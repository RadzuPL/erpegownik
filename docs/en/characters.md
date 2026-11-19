# Character sheets, campaigns and who sees what

🇵🇱 [Wersja polska](../pl/characters.md)

Character sheets came into Erpegownik from the former Charmancer, a separate app that was merged into this one. A sheet belongs to **one account**; a campaign is the one from the session diary (see [concept](concept.md)). The two meet in one place: a member of a campaign **puts one of their own sheets into it**.

## Who sees what

| | Own sheet | Sheet of someone else | Picture, name of the character and of the player of someone else |
|---|---|---|---|
| **Owner** | all, and the only one who changes it | – | – |
| **Administrator** | all | all, **read only**, every sheet there is (**Administrator settings** → **All sheets**) | all |
| **GM** of a campaign | all | the whole sheet of every character that a member of that campaign put in, **read only** | yes |
| **Player** of a campaign | all | nothing (the sheet answers "not found") | yes, for the characters put into the same campaign |
| Anyone else | – | nothing ("not found") | nothing |

Read only means it: the sheet opens with everything disabled, no **Settings** tab, no roll column, nothing is saved. Where the rolls of a sheet go is the owner's business and is not shown to others. The **notes** of a sheet (the *Session notes* tab) are the one thing that an administrator and a GM never see: they are the owner's alone, and a copy of a sheet sent to someone does not carry them.

An administrator reading every sheet is a rule brought over from Erpegownik. It is **only** about sheets: the diary (sessions, polls, busy times) of other people stays closed to an administrator ("not found"), as it was.

## Campaigns

- A campaign is made, edited and deleted in the diary part (**Sessions** → **My campaigns**), by its organiser. Members come in through an invitation link, an invitation addressed to a friend, or by being listed by name and taking over that entry when they join. See [concept](concept.md).
- **GM** is the role of a member in the campaign: the organiser who picked *GM* as their own role, or a person who joined as an entry that the organiser listed as a GM. Everybody else is a **player**. A campaign can have more than one GM.
- **A member chooses the character** that goes into the campaign, on the campaign page (section **Characters in this campaign**, field **Your character in this campaign**), from their own sheets: one per campaign, changed or taken back at any time. Nobody puts somebody else's sheet in. The same sheet can be in several campaigns.
- The section lists every member with the card they put in. A GM, and the owner of the sheet, open it (read only for the GM); a player sees the others' character name, player name and picture, and the name is not a link.
- Leaving a campaign, being removed from it, or deleting the sheet takes the sheet out. A person who is not a member sees nothing of the section ("not found").
- E-mail addresses are never shown to players or GMs, only to an administrator.

The name of the player in the list is what is typed in the **Player** field of the sheet; when that is empty, the display name of the account.

## The name of an account

Every account has a **display name** (your name at the right of the top bar → **Change name**). It is what the others see in a campaign instead of the e-mail address, and it fills the **Player** field of the sheets by itself: the field shows it until something is typed there, and what is typed wins (like the other calculated fields, only what the user typed is stored). A person without a display name shows as "(no name)".

## Sending a copy of a sheet

On **My sheets**, **Send a copy** on a sheet, then the **e-mail address of the recipient's account**. The recipient gets a **copy of their own** in their list, marked "From: *name*": the values and the picture, none of the settings of the sender (where the rolls go, the optional rules), and the **Player** field left empty, so it shows the recipient's name. The original does not change, and the copy is entirely the recipient's (changing it changes nothing in the original). This is how a GM hands a finished character to a player.

- Any account can send its own sheets, to any active account (10 a minute at most). The API also takes the id of a person who is in a campaign with the sender; the screen asks for the e-mail address.
- An unknown address answers "there is no active account with that address": whoever is logged in can find out whether an address has an account here. That is the price of saying plainly why nothing was sent.
- A recipient who already has 200 sheets does not get another.

## A link to a read-only view

On **My sheets**, **Share** on a sheet, then **Create a link**. The link (`https://<host>/v/<token>`) opens the sheet **read only for anybody who has it, signed in or not**, laid out like the print version (white paper, every section one after the other; on a phone one column, enlarged, a wide table scrolls inside its section).

- **It is a snapshot.** The link shows the typed values as they were when it was made or last refreshed. Later changes stay hidden until the owner presses **Refresh the snapshot** (the link stays the same); the panel says when the sheet has changed since. A snapshot is a copy kept apart (`character_shares`), so it does not move by accident and deleting the sheet takes it away.
- **What is in it:** the typed values (checked like a save) and the template. **What never is:** the notes, the settings (where the rolls go, the optional rules), the picture, the e-mail address and the name of the account (the *Player* field shows only what was typed in it).
- **One link per sheet.** **Turn the link off** asks twice and kills it for good; a new link is a new address, the old one stays dead. A deleted sheet or account takes its link with it.
- **The token is a key** (43 characters, stored as it is so that the owner can see the link again, never in the data export). Whoever has it can read the view, so it is to be sent only to people the owner wants to show the sheet to. An unknown, turned-off or deleted link answers *not found*; the answers are limited per address (300 an hour), carry `X-Robots-Tag: noindex` (the page as well), and the API is never cached.
- API: `GET`, `POST`, `PUT`, `DELETE /api/characters/:id/share` (owner only, someone else's sheet answers 404; `POST` answers 409 `already_shared` when there is a link, `PUT` refreshes) and the public `GET /api/shared/:token`, which brings its own template because a visitor may not read `/api/templates`. Code: `apps/server/src/routes/character-share.ts`, `apps/web/src/sheet/share.tsx` (the panel), `SharedCard` in `apps/web/src/sheet/print.tsx` (the page). Tests: `apps/server/test/character-share.test.ts`, `scripts/e2e/share.py`.

## Two windows on one sheet

Everything a sheet keeps carries a counter, so a window that has been open for a while cannot silently overwrite what another window or device saved. The server refuses a change that names an older number (409) and writes nothing; without a number the last change wins, as before.

- **The values** (`characters.rev`, 409 `card_changed`): autosave stops and the sheet offers **Load the saved one** or **Keep mine**.
- **A note** (`character_notes.rev`, 409 `note_changed`): the same two buttons under that note, which stops saving until you choose. A note deleted in another window shows **Deleted** and keeps its text on the screen, to be copied, and nothing is retried.
- **The settings** (`characters.settings_rev`, 409 `settings_changed`) and **the picture** (`characters.avatar_rev`, 409 `avatar_changed`): these are single actions, not typing, so there are no buttons: the sheet loads the saved state, says it was changed in another window, and you do it again if you still want to. The picture has its counter on the sheet, not on its own row, so that removing a picture and setting a new one does not bring an old number back.

The counters are whole numbers that only grow (a timestamp could be the same for two saves in one millisecond). The notes, the settings and the picture are changed by the owner only, like everything else on a sheet.

## Where it is in the code

`apps/server/src/access.ts` (`accessTo`, `mayReadCard`, `shareCampaign`) decides who may read a sheet, in one place; everything that writes goes through the owner check in `apps/server/src/routes/characters.ts`. The cards of a campaign are `apps/server/src/routes/campaign-cards.ts`, the column `campaign_members.character_id` (migration 9) holds the choice. The cards of a session are `apps/server/src/routes/session-cards.ts` (`GET /api/sessions/:id/cards`, `PUT /api/sessions/:id/character`, `PUT /api/sessions/:id/participants/:rowId/role`, which only the organiser may call) and the column `session_participants.character_id` (migration 17); `accessTo` reads both. See also [data-model](data-model.md).
