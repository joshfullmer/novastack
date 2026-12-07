---
status: accepted
---

# Team decks stay creator-owned, and Team-only is an effective visibility

A **Team** owns **Team Folders**. It never owns a **Deck**. A deck filed in a Team Folder keeps its
creator as `decks.ownerId`, is edited only by that creator, and is **Team-only** for as long as it is
filed there. Team-only is computed from `folderId` at read time. It is never written over
`decks.visibility`.

This is swuforge's model (a teammate's deck "always stays in its team" and only its creator can take it
out), chosen for the same reason: the person who built a list is the one person who can always be
trusted with it.

## Considered Options

**The Team owns decks** (rejected). Decks in a Team Folder would be co-owned or orphaned into the Team.
That needs a concurrent-edit story on top of `deck_versions`, contradicts `docs/spec/deckbuilder.md`
§10.1 (ownership is information, never a gate), and makes "someone left" a data migration: whose deck
is it now, and who may delete it.

**Force `visibility = 'private'` on filing, and restore it on exit** (rejected). It needs a column to
remember the old value and a rule for when it changed while filed, and any code path that forgets to
restore leaves a deck quietly more private than its owner chose. A computed rule has nothing to restore.

**Remember the old personal folder as well** (rejected). Same trap: another column, and a rule for when
that folder was deleted in the meantime, for a small convenience. Exit lands the deck unfiled.

## Consequences

**Leaving a Team is clean.** A creator who leaves, is removed or loses a Team to deletion gets every deck
back, unfiled, with their own visibility intact, because nothing about them was ever transferred.
Account deletion keeps its existing cascade. The Team's folders outlive any one creator.

**There is no co-editing in Phase A**, and this is not an oversight. Anyone can Duplicate a Team deck
into their own space. A per-team "let Members edit each other's decks" switch can be added later as
one column without reopening ownership.

**Every read path must apply the rule.** "Visible" for a deck is no longer a function of `visibility`
alone: the deck page, the deck image route, OG tags, `/explore`, search, sitemap and any API that
returns decks must also account for team filing. A deck whose `visibility` is `public` and which sits in
a Team Folder must not leak through any of them. Outsiders get a 404, not a 403, so a code does not
confirm a deck exists. Ticket 04 owns the guard and its tests.

**Who may read it depends on the folder's audience, not only on membership.** A Team Folder is visible
to Everyone or to Owners and Competitors only, and a deck's effective visibility follows the folder
it is in. A Viewer asking for a deck in an Owners-and-Competitors folder gets the same 404 as an outsider.

**A Team Folder cannot be `shared`.** Its visibility is fixed to Team-only, so it has no share code.

**Teams are not discoverable.** A Team has no public page, directory or name URL, which is why names are
not unique. Adding a directory later means adding uniqueness then.
