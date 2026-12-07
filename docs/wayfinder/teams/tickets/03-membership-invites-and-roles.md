---
status: open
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

Keep it server-checked: every action goes through the permission module from ticket 04, not ad-hoc
role comparisons in route files (follow the `requireOwnedDeck` precedent).

## Resolution

_(open)_
