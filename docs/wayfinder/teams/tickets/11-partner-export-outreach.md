---
status: open
type: task
blocked_by: []
---

## Question

Human task, the user's to do (not Claude's): ask for a read-only export, since the research found no
documented partner API and scraping an authenticated client breaches several sims' terms.

- **choom.gg** (named dev; Novastack already imports its collection exports): replays, per-deck stats
  and deck ids all live in one place, and it has "verified replays". Ask whether game history can be
  exported or fetched with the user's consent.
- **Cyberdeck Tools** (single dev, the only sim with published volume: ~66k games and ~4.7k players in
  a week): ask for blessing on replay-file import and for a stable schema or a versioned export.
- **WeirdCo** (the publisher; cyberpunktcg.com): CyberpunkTCG.com accounts already link to Melee ("Connect Melee"), and the
  Cyberpunk TCG ID is shared with them on registration. Ask whether a third party can offer "sign in with
  CyberpunkTCG.com" or read that link with the player's consent. It would turn Melee Links (ticket 14) from self-declared
  to proven, and nothing else in Phase B waits on the answer.
- **ChoomBattler** (choombattler.com; added 2026-12-09, see `docs/research/choombattler-replays.md`): a full simulator with
  ranked play, teams and tournaments of its own, and public replay links. Its About page says "Collecting games, replays or
  other data with a script is not allowed", so ask before building anything on it: may a user submit a replay by link, read in
  their own browser; would they add an export or a documented read endpoint; can the recorder's own `hidden-card` slots be
  revealed in it; is there a stable account id to link. They also run teams, so say plainly what Novastack's Teams are and are
  not (decks, tournament results, a battle log) before they hear it second-hand. Contact: the in-app Feedback page, or the
  email on their `/about`.
- Do not ask CHOOMDECK/CHOOMDEX first: they ban scraping and automated tools outright, so only a
  commercial ask would fit.

Record who was asked, when and what they said under Resolution. Nothing else in Phase C waits on this,
but a stable partner format would replace the reverse-engineered adapter in ticket 10.

## Resolution

_(open)_
