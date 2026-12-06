---
status: open
type: task
blocked_by: [02-schema-and-additive-migration]
---

## Question

Ship the flows, with the abuse prevention that the other maps bake in per ticket:

- Create a Team (name validation, per-person cap).
- Invite by link: create, revoke, expiry, use limits. Joining requires sign-in and lands back on the
  invite after auth. Decide whether a viewer can be pre-assigned a role by the invite.
- Join, leave, remove a member, change a role, transfer ownership, delete the team.
- Edge cases to decide and test: last owner leaving, a member at the team cap, a member deleting their
  account (hook into `docs/wayfinder/account-actions` deletion), an invite used after the team is gone,
  rate limiting on join attempts and invite creation.
- No email is sent in v1 (links only), which also sidesteps the email-delivery dependency.

Keep it server-checked: every action goes through the permission module from ticket 04, not ad-hoc
role comparisons in route files (follow the `requireOwnedDeck` precedent).

## Resolution

_(open)_
