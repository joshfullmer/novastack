# Research: can Encrypted Legend recipients be derived from our data?

Measured **2026-12-18** against EOR Chicago's main event (Melee 465376, 1,716 standings) once WeirdCo
published the 26 real recipients (<https://cyberpunktcg.com/blog/chicago-el-winners>). That gave ground
truth to test candidate rules against. The article is client-rendered; its body came from the content
endpoint the site's own SPA calls (`POST api.netdeck.gg/api/cyberpunk/content/query`, a single read).

**Verdict: no.** The awarding rule is fully understood and fits the data exactly, but who wins each
_choice_ depends on a per-player Legend priority that nothing we ingest, or WeirdCo publishes, contains.

## The rule

From cyberpunktcg.com/eor: players rank their three Legends when submitting the Main Event list on Melee.
Walking the final standings from the champion down, each player takes the Encrypted Legend of their
highest-priority Legend not already awarded; with none left, nothing.

## What the data confirms

- **The walk model is exact.** Over all 1,716 standings: every awarded Legend was in its player's trio and
  still available; every unawarded player had all three Legends already gone. Zero violations. The pool
  empties at rank 152.
- **19 of 26 awards are forced by the rule alone** (one Legend left to take). Only **7 are real choices**,
  ranks 1, 2, 3, 4, 5, 7 and 8; from rank 9 down, every award is forced.
- **The rule is not enough.** Enumerating every outcome the walk allows that awards all 26 Legends gives
  **1,396** outcomes. The truth is one of them, but only 13 of the 32 ranks that can receive an award are
  the same in every outcome. The top-8 choices cascade down the field.

## Priority candidates tried (none work)

Scored on the 7 real choices, then as a full walk (ranks matched out of 26):

| Rule used as the priority      | Choices right (of 7) | Full walk |
| ------------------------------ | -------------------- | --------- |
| Stored decklist text order     | 4                    | 20        |
| Alphabetical                   | 4                    | 21        |
| Most-played Legend first       | 4                    | 22        |
| Least-played Legend first      | 2                    | 16        |
| EOR01 collector number, asc    | 3                    | 17        |
| EOR01 collector number, desc   | 3                    | 19        |
| Base-set collector number, asc | 3                    | 20        |
| Reverse of text order          | 1                    | 15        |

The champion alone rules out text order: Ryan Miles' list reads Hanako, Alt, Jackie, and he got **Alt**.

## Other sources checked

- **Melee decklist page.** No priority field (grepped, earlier session). The visible Legends list is always
  alphabetical.
- **WeirdCo's own deck record** (`GET api.netdeck.gg/api/cyberpunk/tournaments/{event}/decks/{deck}`): fields
  are `id, name, player_name, rank, made_day_two, published_at, event, zones`. Each Legend has a `position`,
  but it is the deck's slot order (Ryan: Hanako 15, Alt 17, Jackie 23), identical to the text order, not the
  priority. No awarded or encrypted field. Its `player_name` is the real name (the article's "Noah Minor" is
  the account we show as OrionxHybrid).

The priority most likely lives in a Melee registration question that anonymous scraping can't see.

## Consequence

Recipients are hand-kept per event in `src/lib/tournaments/encrypted.ts`, transcribed from WeirdCo's
roundup, and shown on the event's Encrypted tab. A future EOR needs its own roundup. If WeirdCo ever
publishes the ranking (or Melee exposes it), the 7-choices-per-event result above is how little would need
to be trusted from it: the rest is forced.

Collector numbers: the Encrypted Legends are `EOR01-WNC` 029 to 054 (all `00/99`); 028 Lucyna is a
separate `000/200` promo.
