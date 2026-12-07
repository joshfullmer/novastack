# Runbook: ruling on a disputed Melee username

Written 2026-12-07. **Every step that touches production is yours to run.** Local is the default for every command
below; `--remote` is production and asks before it writes.

## What this is

A **Melee Link** (`CONTEXT.md`) is an account's self-declared claim on a Melee username. Nothing proves it, by design
(`docs/wayfinder/teams/tickets/07-*`: Melee refuses an automated read of a profile, and nobody in this space has a proof
method to copy). The first account to claim a name holds it. That is cheap and usually right, and it has one failure:
someone claims a name that is not theirs, or claims it before its real owner gets round to it.

The remedy is a **dispute**. Someone who finds their name taken presses "Dispute this" on their Account page, with a
note. The link **stays with its holder**, marked disputed, until you rule. The site never moves a name by itself.

## How you find out

- **Email**, if `OPERATOR_EMAIL` is set on the Worker (a plain variable; unset, nothing is sent): "Melee username disputed:
  `<name>`", with both accounts and the note. It is best effort and never blocks the dispute.
- **Always, whether or not mail is set up**: `pnpm melee:links disputes --remote` lists every open report: the name,
  how many events we hold under it, who holds it and since when, who reported and when, both email addresses, and the note.

Nothing else surfaces them. There is no admin page, and there should not be until disputes are frequent enough to
justify one (see "When to automate" below). Run the command now and then, or set `OPERATOR_EMAIL`.

## How to rule

1. `pnpm melee:links disputes --remote`. Read the note. The events count is useful: a name with no events held says
   little; one with 30 is someone's real history.
2. **Ask for evidence**, by email to the reporter (and, if you doubt them, the holder). See "What counts" below.
3. Decide, then run one of:

   | Ruling                                     | Command                                                            | Effect                                                                                    |
   | ------------------------------------------ | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------- |
   | The holder is right                        | `pnpm melee:links dismiss <name> --remote`                         | They keep it. The mark clears and the reports close.                                      |
   | Neither can show it, or the holder is gone | `pnpm melee:links release <name> --remote`                         | Nobody holds it. Anyone, the reporter included, may claim it.                             |
   | The reporter is right                      | `pnpm melee:links give <name> <their novastack username> --remote` | It moves to their account (whatever their cap: a ruling outranks it) and the mark clears. |

4. **Tell both of them.** The site does not. `dismiss` and `give` change what a team's tournament views show the next
   time they load (results follow the link); say so if it matters to them.
5. Every ruling closes all open reports on that name. The reports stay in `melee_link_disputes` as the record, with
   `resolved_at` set.

`<name>` is case-insensitive. A name nobody holds can only be `release`d (a no-op that closes its reports).

## What counts as evidence

Honest limits first: **nothing here can be verified from our side.** Standings are public, so knowing which events
someone played proves little. Melee's profile cannot be read by us. What you can do is ask for something only the
account's owner can produce, and weigh it.

- **Strongest**: they sign in to Melee in front of you (a screen share) or send a screenshot of **their own** account
  settings page showing the username _and_ the email the account was registered with, taken now, with a short phrase
  you give them written beside it.
- **Good**: a screenshot of the Melee event registration or decklist page from an event we hold, showing the name while
  signed in, with the event's name matching our record.
- **Weak**: a description of events they played, a rank, a deck. All public.
- **Context that helps**: who claimed first and when (the `disputes` output shows it), whether the holder's account
  looks like a real person (decks, teams) or a throwaway, and whether the two names look like a rename (the holder
  `Kapi` and the reporter `KapiSWU`).

A rename is the common innocent case: the player's _old_ name is held by someone else, or they claimed the new one on a
second account. If one person simply holds two accounts, `release` one link and let them add it to the other.

## When the reporter's account is deleted

The report stays (`reported_by` becomes null) and `disputes` shows "(deleted account)". You cannot ask them for
anything, so close it with `dismiss`.

## The mistake to avoid

If Melee **releases an old username for reuse** (not documented either way, and unverifiable from public pages), a
stranger could take a retired name and the _old_ holder's history would attach to whoever links it. The `claimed_at`
date in `disputes` is there for exactly that: a link claimed long after the events under that name were played is a
reason to ask harder questions.

## When to automate

Not now. Disputes should be rare, and a human judging a screenshot is the only thing that works without proof. If they
become frequent, the upgrade (decided in ticket 07, not built) is **proof only when contested**: both sides put a code
in their display name when they next register for a Melee event, the ingest verifies it, and the site rules by itself. It
takes weeks per dispute, which is why it is the second line and not the first.

The better upgrade, if WeirdCo offers it, is a real identity link. CyberpunkTCG.com accounts already connect to Melee
("Cyberpunk TCG ID"), and ticket 11's outreach asks whether a third party can read or sign in with that connection. That
would turn a claim into proof and make most disputes disappear; it needs no schema change here, only a new way to create a
link.

## Rolling out the migration and the email

1. **Migrations first.** Two, applied together by one command: `drizzle/0017_melee_links.sql` (two new tables and an index
   on `players`) and `drizzle/0018_team_tournament_lookups.sql` (replaces that index with a generated `players.username_key`
   column and its index, and adds `standings_player_idx`). Additive and nothing rebuilt: the generated column is virtual, so
   it rewrites no row and the ingest is unchanged. `migration-melee-links.spec.ts` and
   `migration-team-tournament-lookups.spec.ts` repeat the rehearsal on every test run, and both applied cleanly to the local
   D1 (`wrangler d1 migrations apply DB --local`), which is workerd's own SQLite. Before you apply it, **the live Account page does not read these tables**, so the migration is safe at any
   time; after you deploy this code, `/account` reads them and breaks without it.
   ```
   pnpm exec wrangler d1 migrations apply DB --remote
   ```
   Check afterwards (read-only):
   ```
   pnpm exec wrangler d1 execute DB --remote --command "SELECT name FROM sqlite_master WHERE name IN ('melee_links','melee_link_disputes','players_username_key_idx','standings_player_idx')"
   ```
   `username_key` is computed on read, so the new index is built over every `players` row (a few thousand) in one statement.
   Confirm `SELECT username, username_key FROM players LIMIT 3` shows the lowercased name.
2. **Optional: dispute email.** Set `OPERATOR_EMAIL` as a Worker variable (the dashboard or `wrangler secret put`; it is
   an address, not a secret, but keep it out of the committed `wrangler.jsonc`). It uses the same Resend key as every other
   email. Unset, disputes are only recorded.
3. **Deploy**, then link a name from your own Account page and dispute it from a second account, and run
   `pnpm melee:links disputes --remote`, to see the whole path once on production.

## Back-out

Nothing else reads these tables, so unlinking is just removing the panel. To undo the schema (loses every link and report;
take `wrangler d1 export` first):

```
DROP INDEX players_username_key_idx; DROP INDEX standings_player_idx; ALTER TABLE players DROP COLUMN username_key;
DROP TABLE melee_link_disputes; DROP TABLE melee_links;
```

## Where things live

- Decisions and the evidence behind them: `docs/wayfinder/teams/tickets/07-link-account-to-melee-player.md`.
- What was built: `docs/wayfinder/teams/tickets/14-melee-link-build.md`.
- Code: `src/lib/server/db/melee-links.ts`, the SQL of a ruling in `melee-link-ruling.ts`, the CLI in
  `scripts/melee-links.ts`, the email in `src/lib/server/dispute-mail.ts`.
