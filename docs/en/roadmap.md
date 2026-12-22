# Erpegownik: status and roadmap

🇵🇱 [Wersja polska](../pl/roadmap.md)

The order of work was this from the start: first what works for a single user and is useful at once (the diary and statistics), then the group, sign-ups and the community, and character sheets last. All five stages are done; work now goes mostly into the sheets of more systems.

## What is done

| Stage | Scope |
|---|---|
| 1. Diary | accounts (e-mail, Google), sessions and campaigns, your own list of systems, calendar, statistics, administrator panel, PL/EN, light and dark theme |
| 2. Group | campaign invitations by link, date polls with guests, GM announcements, in-app notifications |
| 3. Sign-ups | open sessions with seats and a waiting list, `.ics` export and a Google Calendar link, sign-in with Discord |
| 4. Community | friends and findable profiles, invitations to friends, the friend link, a public list of open sessions, account data export, handing a campaign over and the GM role, AI agents over MCP |
| 5. Character sheets | sheets and dice for ten systems, creation wizards, the Discord dice bot, the campaign roll log, shared group cards, view links to a sheet, team dice |

The detailed list of changes is in the [releases on GitHub](https://github.com/RadzuPL/erpegownik/releases).

## What the sheets do not have yet

The full tables (what is built, what is not, with page numbers) are in [rules.md](rules.md). In short:

- **Mage, Mroczny Graal**: Mage has no extended or resisted actions yet; Mroczny Graal has no development or Resisting the Winds (optional rules of the Polish edition).
- **Tales from the Loop and Things from the Flood**: no death roll of the Flood, no experience and no end of a Mystery; team dice rooms do not roll the Year Zero pool.
- **Vaesen**: no Resources table with buying gear, no Headquarters rolls and no shared card for a one-shot.
- **Delta Green**: no Lethality roll and no Sanity loss rules.
- **Kepler**: no damage roll, no trait effects in a roll and no spending of experience.
- **Fallout 2D20**: no guided spending of experience, no injuries, hunger or tiredness in the rolls, no power armour and no start above level 1.
- **Iron Angels**: no attack damage, Critical Wounds, Traumas, Determination Points or experience.

## Next steps

1. **AI agents, stage 2**: OAuth 2.1 sign-in (PKCE, dynamic client registration, a consent screen), so that clients which do not accept a token can connect; rolling a sheet's dice through an agent. See [mcp.md](mcp.md).
2. **World of Darkness**: more games of the line as separate sheets in the same system (for example *Vampire: The Masquerade*, *Werewolf: The Apocalypse*), each after its rules are checked in the book.
3. **Dice**: opposed rolls between two sheets, a personal roll history kept on the server.
4. **More optional and house rules** on the sheets.

## Ideas for some day

- Statistics shared by a group (with the participants' consent).
- Notifications by e-mail or on Discord (the data model has room for it).
- Export of a sheet to Roll20 or Foundry.
- More systems, for example D&D 3.5 (the engine needs checking against its stacking bonuses first).

## Known limitations

- The roll history of a sheet is kept only in the browser (the last 60 entries per sheet); what goes to a campaign's roll log is on the server.
- Rate limits live in memory and reset on restart.
- Team dice rooms exist only in the server's memory and are gone after a restart.
