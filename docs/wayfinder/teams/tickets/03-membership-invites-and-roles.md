---
status: closed
type: task
blocked_by: [02-schema-and-additive-migration]
---

## Question

Ship the flows, with the abuse prevention that the other maps bake in per ticket:

- Create a Team (name 1-40 characters, trimmed, not unique; 5-team cap counts Owner and Competitor only).
- Invite by link: Owner-only, single-use, revocable, 7-day expiry, role chosen per link, 200 unredeemed
  per Team. Joining requires sign-in and lands back on the invite after auth. Settled in ticket 01.
- Join, leave, remove a member, change a role, delete the team. There is no transfer action: any Owner
  promotes anyone to Owner, then steps down.
- Edge cases, rules settled in ticket 01, to test: last Owner cannot leave, be demoted or be removed;
  redeeming at the 5-team cap leaves the link unspent (Viewer links never hit the cap); account deletion
  as last Owner of a Team with other Members is blocked until promote or delete, as sole Member deletes
  the Team, otherwise just leaves (hooks into `docs/wayfinder/account-actions` deletion); a link used after
  the Team is gone or already used returns the generic invalid page; two simultaneous redeemers, first
  wins; redeeming for a Team you are on changes nothing. Still to build: rate limiting on join attempts and
  invite creation.
- No email is sent in v1 (links only), which also sidesteps the email-delivery dependency.

Ticket 04 left two decisions here: whether **demoting** a Competitor to Viewer unfiles their decks (today
they stay filed and the creator can still take them out), and the `can()` module in
`src/lib/teams/permissions.ts`, which every action below must use. It takes a Role, so each write path
re-derives the actor's Role from `team_members` first (`getDeckFiling` in
`src/lib/server/db/team-access.ts` shows how).

Keep it server-checked: every action goes through the permission module from ticket 04, not ad-hoc
role comparisons in route files (follow the `requireOwnedDeck` precedent).

## Resolution

Shipped 2026-12-07 as the **data layer and rules**, not pages: no route calls it yet. The pages and the
join landing are ticket 06 (below). Production behaviour is unchanged except the account-deletion hook,
which does nothing for anyone not on a Team.

**Code.**

- `src/lib/teams/limits.ts`: `TEAM_CAP` 5, `INVITE_CAP` 200, `INVITE_TTL_DAYS` 7, `TEAM_NAME_MAX` 40,
  `cleanTeamName`, `countsTowardTeamCap` (Viewer does not).
- `src/lib/server/db/teams.ts`: `createTeam`, `renameTeam`, `createInvite`, `revokeInvite`, `previewInvite`,
  `redeemInvite`, `changeRole`, `removeMember` (also leaving), `deleteTeam`, `prepareAccountDeletion`, plus
  `getMemberRole`, `getTeamRunBy`, `countFiledDecks`. Every one takes the acting user, re-derives their Role
  from `team_members`, asks `can()` (ticket 04), and returns `{ ok: false, reason, message }` rather than
  throwing.
- `src/lib/server/account-deletion.ts`, wired into `createAuth` as `user.deleteUser.beforeDelete`.

**Rules and how each is held** (D1 has no multi-statement transaction, so each is one conditional statement):

- **A Team keeps an Owner:** the `DELETE`/`UPDATE` carries `... AND (role <> 'owner' OR owners > 1)`, so two
  Owners removing or demoting each other leave one. Tested with `Promise.all`; removing the guard fails 4 tests.
- **An Invite is used once:** `UPDATE ... WHERE redeemed_at IS NULL AND revoked_at IS NULL AND expires_at >
now RETURNING`; the second of two simultaneous redeemers gets nothing. Removing the condition fails the test.
- **Every dead Invite answers the same** (`previewInvite` is `null`, `redeemInvite` is `invalid-invite`):
  used, revoked, expired, unknown, malformed or its Team deleted.
- **Already on the Team:** no-op, Role unchanged, Invite unspent. **At the 5-Team cap:** an Owner or Competitor
  Invite is refused and stays unspent; a Viewer Invite never is.
- **The two soft caps** (5 Teams, 200 Invites) insert then recount, and take their own row back if the count
  went over: two racing requests can both fail, never both succeed.
- **Leaving is removing.** The leaver's decks return unfiled with their own visibility, and the count comes
  back for the message. Unfiling follows the removal as its own statement, so for a moment the Team's other
  Members could still read the deck; nothing is lost or newly exposed.
- **Account deletion:** blocks the last Owner of a Team with other Members (the message names the Team and
  reaches the Delete-account form), deletes a Team they are alone on, otherwise they just leave. A blocked
  deletion deletes nothing. The unit test covers the hook; the wiring into better-auth was not exercised
  live (it needs a real account and sends email).

**Decisions made here.**

- **Demoting a Competitor does not unfile their decks.** They can still read them and take them out
  (ticket 04's `canFileDeck`); nothing they made moves without their say.
- **No rate limiter was built.** A code is 10 characters of Crockford base32 (~50 bits), so guessing an
  Invite is not feasible at any rate this app could serve, and creation is bounded by the 200-open cap and
  the Owner-only rule. A limiter would add a moving part without closing a real hole. Revisit if Invites
  ever carry less entropy or are creatable by non-Owners.
- **Invite codes reuse `freshCodeFor`** (`share-codes.ts`), the same generator as deck codes.

**Tests (48 new).** `teams.spec.ts` (45, real SQLite, foreign keys on) and `account-deletion.spec.ts` (3). Full unit suite: 103 files, 1715 passed; lint and check clean. No e2e.

**Moved to ticket 06**, because they need pages that do not exist yet:

- The join landing (`previewInvite` to a page, `redeemInvite` behind a POST) and **returning to the Invite
  after sign-in**. There is no general return-to-where-you-were after login today (only the deck-draft
  `RESUME_COOKIE`), so this needs a small, deliberate mechanism covering email sign-in, registration, Discord,
  and the username gate.
- The roster query and its tiering (Viewers see Owners, Competitors, a Viewer count and themselves), its
  Viewer search and paging, and the `/teams` list with "run by".
- The removal and Team-deletion confirmations, using `countFiledDecks` for "N of their decks go back".
