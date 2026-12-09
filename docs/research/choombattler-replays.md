# Research: ChoomBattler (choombattler.com) replays as a source for Game Records

Gathered **2026-12-09**, from one shared replay link the user supplied
(`choombattler.com/replay/09de87a2-…`, game 1 of a friendly best-of-three) and its sibling game 2. Extends
`cyberpunk-sim-replays.md` (2026-12-06), which did not cover this sim. Tags: **[obs]** seen first-hand in a response or the
published client; **[inferred]** my reading.

## Read this first: what I did, and what the operator's rules say

- With `curl`, **before** reading the site's rules, I fetched the replay page, the published client bundle and three of its
  chunks, and made **two** calls to the replay API (`replays.get` for game 1 and for game 2), after two wrong-path guesses that
  the site answered with its HTML. That was out of order: the earlier research checks `robots.txt`, `llms.txt` and terms first,
  and this one did not.
- **`/about` says:** "Collecting games, replays or other data with a script is not allowed. Accounts caught doing it are
  banned and their addresses blocked." **[obs]** Two API calls from one machine, with no account, for a link the user was
  given, is small. It is still a script reading replays, and it is on this note's record.
- `robots.txt` on `choombattler.com` allows `/` and disallows `/game/`, `/watch/`, `/stream/`, `/stats`, `/decks` and others.
  **`/replay/` is not disallowed** **[obs]**. The API host `api.choombattler.com` has no `robots.txt` (404) and no `llms.txt`.
- **No further requests were made, and none should be until the operator answers** (ticket 11). Everything below is from the
  responses already in hand.
- The two real replay responses are in `/tmp` only (they hold player ids and display names). Nothing from them is in the repo.

**What this means for Novastack:** a Novastack server fetching a ChoomBattler replay from a pasted link is "a script collecting
replays", and is not allowed without the operator's say-so. So is a browser extension or any bulk collection. The only paths that
fit their rules as written are (a) the operator agreeing, or (b) the user handing us a replay as a file they exported
themselves, if ChoomBattler offers an export (none was found: the replay page has a share button and a review button, no
download). Until then this sim is a lead, not a source.

## What a replay is **[obs]**

The replay page is a client-rendered app. Its data comes from a public tRPC call, `replays.get({ gameId })`, on
`api.choombattler.com`. No login was needed for a shared replay. The response is JSON, about 9 KB for a 13-turn game:

| Field                                 | What it holds                                                                                                                                                                                                     |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `gameId`, `matchId`, `matchGames[]`   | This game, its match, and the other games in it (`number`, `gameId`)                                                                                                                                              |
| `queueId`, `format`                   | `friendly` / ranked, `bo3`                                                                                                                                                                                        |
| `seed`                                | The shuffle seed. The game is a seed plus an action log, run by their engine                                                                                                                                      |
| `winnerSeat`, `turnCount`, `playedAt` | Result, length, UTC time                                                                                                                                                                                          |
| `setup.players[1\|2]`                 | `userId`, `legends` (3 slugs), `deck` (40 entries in shuffled order)                                                                                                                                              |
| `seats[]`                             | Display name, chosen art per card, table cosmetics                                                                                                                                                                |
| `actions[]`                           | 97 and 114 entries: `CHOOSE_PLAY_ORDER`, `MULLIGAN`, `GAIN_GIG`, `SELL_CARD`, `PLAY_CARD`, `ACTIVATE`, `ATTACK`, `CALL_LEGEND`, `GO_SOLO`, `RESOLVE_PROMPT`, `END_TURN`; cards are named by instance id (`p1-28`) |
| `cardReveal`                          | `{ ended, revealed: {1,2}, viewerSeat }`. Each player can choose to reveal their hidden cards (`setCardsRevealed`)                                                                                                |
| `rulesChanged`                        | `null` here; presumably flags a rules revision                                                                                                                                                                    |

Card ids are ChoomBattler's own slugs, prefixed `cb-` (`cb-jackie-welles-mama-s-favorite`, `cb-towerfall`). They are **not**
Cyberdeck Tools set codes and not necessarily Novastack slugs. Mapping them needs a table or a normaliser, as for Cyberdeck Tools.

### What is hidden

`deck` entries the viewer may not see are the literal string `hidden-card`. In the two games: game 1, 24 of 40 hidden for
seat 1 and 29 of 40 for seat 2; game 2, 18 and 27. The count differs between games of the same match with the same decks, so
**[inferred]** a card is shown once it has been seen in play, and the rest stay hidden unless that player reveals
(`cardReveal.revealed`, both `false` here). The **Legends are always present**, three per player.

## What it would give a Game Record (ticket 09)

- **Always, and reliably:** result, first/second player (`CHOOSE_PLAY_ORDER`, with `choice: "first"`), turn count, played-at,
  both Legend trios, both display names, format, queue, and which match and game number it was.
- **Sometimes:** a partial decklist, only the cards that came out in play (45% to 75% of the deck unseen in these games),
  and the whole list only if its owner revealed it. So **deck linking by Legend trio plus name, with a manual override**, as
  ticket 09 already recommends, is the realistic route. A decklist should not be assumed.
- **Not in the data:** damage, board state or per-turn results. They exist only by re-running the engine over the seed and
  actions, which we do not have and should not try to reproduce.
- **Identity:** `userId` is ChoomBattler's. Linking a Novastack user to a ChoomBattler account is the same problem as the Melee
  Link and has the same answer (self-declared) unless the operator offers more. The display name is not stable proof.

## Their own surface, relevant to the ask

ChoomBattler already has teams (a "team invite", and "your team's role on Discord"), tournaments, a public per-account page
(it "never shows your decks"), a public meta and matchup pages, and a "request for a decklist you played". It is a fuller
platform than a replay viewer, and its operator is building the same kind of thing Novastack's Teams are. That makes the
conversation in ticket 11 both more useful (they may want an exchange) and more delicate (overlap).

## Open, for ticket 11

1. May a Novastack user submit a ChoomBattler replay by link, with their browser or our server reading it? If not, is there an
   export they would add?
2. Would they publish a documented read endpoint or an exportable file, and under what terms (rate, attribution)?
3. Can `hidden-card` slots be revealed to the recorder for the recorder's own games? (A player can already see their own deck;
   a "recorder's perspective" export would carry it.)
4. A stable account id we could link, rather than a display name.
5. Their position on the "scripts" rule for a user-initiated, one-link-at-a-time read.

Contact per their About page: the in-app Feedback page, or the email on `/about` (not recorded here).
