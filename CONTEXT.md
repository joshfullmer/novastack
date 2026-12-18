# Novastack

An unofficial fan-made card database and deckbuilder for the Cyberpunk TCG, built on card data
from `api.netdeck.gg`. This glossary is the project's ubiquitous language — the terms here win
over the names the API happens to use.

## Language

### Cards and printings

**Card**:
A card's mechanical identity — everything that affects play. One per distinct card in the game
(151 today). Two Cards are never mechanically identical.
_Avoid_: card object, gameplay card

**Printing**:
One physical manifestation of a Card — a specific art treatment in a specific set, with its own
collector number, rarity, and artist. A Card has two to fourteen Printings. Purely cosmetic: no
Printing ever changes how a Card plays.
_Avoid_: variant, version, edition, art

**Reveal Date**:
The day (UTC) a Printing first reached the dataset — stamped by our own ingest, because the source API
exposes no date. Carried forward by printing id and never recomputed. Its resolution is the ingest
cadence (daily), and it says when we _saw_ a Printing, not when the publisher announced it. A Card's
Reveal Date is its earliest Printing's, so a later reprint doesn't make an old Card new. Printings
that predate the first snapshot carry that snapshot's date.
_Avoid_: release date, added date, created date

**Default Printing**:
The Printing shown for a Card when nobody has chosen one. Supplied by the source data, not by
us; always the first entry in a Card's Printings.
_Avoid_: selected printing, primary printing, main printing

**Set**:
A named release that Printings belong to, identified by its printed Set Identifier — a main set, a
starter deck, a demo deck, a box-topper set, a promo set, two prerelease sets, a tournament prize
set. **Thirteen today with cards, plus one Announced.** The source API reports eighteen, because it splits most Sets into separate
retail and beta entries; that split is the API's own and does not exist on the cards — see Print
Treatment. (The two prerelease Sets are the one exception: `PRR01` and `PRR02` really are distinct
Sets, not a treatment pair — the API's `retail`/`beta` naming on them is coincidental, not the
usual split. Checked against the printed card, not assumed.)
_Avoid_: expansion, release, product

Not to be confused with the **Set** _action_ in Nova Notation (`=B3`), which is the official rules'
name for setting a Gig die's value — see Notation.

**Main Set**:
A primary release — a Set of its own rather than a repackaging of another, printed with the `MS`
Set Category (`MS01`, `MS02`). Main Sets are peers: none is "the base" of the others. Each holds the
overwhelming majority of its own Cards and is the parent its Derivative Sets hang from. One today —
Welcome to Night City — with Edgerunners: Burn Bright announced as the second.
_Avoid_: base set, core set, expansion

**Announced**:
Said of a Main Set that has been revealed but has no Printings yet — Edgerunners: Burn Bright, until
its first card is ingested. A state a Set is _in_, not a flag it carries: it ends by itself the
moment a Printing exists. Only a Main Set can be Announced; a Derivative or Misc Set with no
Printings is a mapping error, not a product awaiting cards.

**Derivative Set**:
A Set that repackages or supplements one specific Main Set rather than being a release of its own — a
starter deck, a demo deck, a box-topper set, or a promo set. Most Cards in a Derivative Set also
appear in that Main Set, but not all: a Card that appears _only_ in a Derivative Set is
**Set-Exclusive**. Its parent is the one Main Set its Cards appear in; where none of them appear in
any Main Set (the box toppers, all Set-Exclusive), the Main Set sharing its Set Code. Note a beta
twin is _not_ a Derivative Set — see Print Treatment.
_Avoid_: sub-set, secondary set, supplemental set

**Misc Set**:
A Set whose Cards come from more than one Main Set — so it has no single parent and is neither a
Main Set nor a Derivative Set. A property of what a Set _contains_, not a label assigned to it: a
Set becomes Misc the moment its Cards span two Main Sets, and not before.
_Avoid_: promo set, event set, other

**Print Treatment**:
Whether a Printing is a retail or a beta copy. Orthogonal to Set: a retail and a beta card carry
the **identical** printed Set Identifier (`MS01 - WNC [A]` for both) and are distinguished only by
a `β` prefix on the Collector Number. The source API models these as two separate sets, which is
its own invention — treat them as one Set with two treatments.
_Avoid_: edition, variant, version

**Set Identifier**:
The code printed on a Printing: `<Set Category> - <Set Code> [<Cycle>]`, as in `MS01 - WNC [A]` or
`PRM - DD2 [A]`. Not exposed by the source API at all — it supplies only a slugified set _name_ — so
the mapping from API set to printed identifier is curated. Components can be absent: `PRR01 - WNC`
has no Cycle, and `PRM01` has only a Category. Eighteen API sets reduce to **thirteen** printed
identifiers, because retail and beta usually share one — see Set's note on the two prerelease
Sets being the exception.

**Set Code**:
The second component of a Set Identifier, naming the product line or deck — `WNC`, `HEI`, `EBP`,
`DD1`, `DD2`. **Not unique on its own**: `WNC` is shared by the main set, the box toppers, and both
prerelease Sets, which differ only by Set Category. Identity requires the Category and Set Code
_together_.

**Set Category**:
The leading component of a Set Identifier, naming the product type and its number — `MS01` (main
set), `SD01`/`SD02` (starter decks), `PRM` (promotional), `PRR01`/`PRR02` (the two prerelease
Sets). **Part of a Printing's identity, not just a grouping** — `PRM` alone spans three different
Sets, and `WNC` alone spans four different Categories. The pair `<Category>-<Set Code>` is what
identifies a Set and what appears in a Printing's URL.

**Cycle**:
The bracketed component of a Set Identifier, e.g. `[A]`. Believed to govern format rotation — which
Sets are legal in the current format. **The source API exposes no cycle data**, so rotation-aware
legality cannot be derived from it.

**Set-Exclusive**:
Said of a Card whose only Printings are in Derivative Sets — it was never printed in any Main
Set. Eleven today, all from the two retail starter decks plus one promo.

**Rarity**:
A property of a Printing, never of a Card. The same Card can be Rare in one Printing and Iconic
Legend in another.

**Collector Number**:
The identifier printed on a Printing, unique **within its Set only** — every Derivative Set
restarts at `001`, so `001` identifies six different Cards today. Any ordering or lookup keyed
on a Collector Number must be qualified by its Set. Beta Printings carry a `β` prefix; letter
suffixes distinguish art treatments of the same card (`005a`, `β144`) — which occurs on exactly
one Card today.
_Avoid_: print number, card number

### Card properties

**Color**:
A Card's single color identity — Red, Blue, Green, or Yellow. Determines which color of RAM the
Card draws on.
_Avoid_: faction, colour

**Cost**:
The resource cost to play a Card during a game.

**Power**:
A Card's strength in battle, used for both attack and defense.

**RAM**:
The deck-construction resource. A non-Legend Card _requires_ RAM of its own Color; a Legend
_provides_ RAM of its Color. The same word for both sides of the exchange, so prefer the
precise forms below when the direction matters.

**RAM Required**:
The threshold a Card imposes to be included in a deck. A Blue Card requiring 3 RAM is legal in
any deck whose Legends supply at least 3 Blue RAM. A **threshold, not a budget** — clearing the
bar admits unlimited copies, and including a Card consumes nothing.

**RAM Provided**:
The RAM a Legend contributes to a deck, in the Legend's own Color.

**Tag**:
A descriptive label placing a Card in a bucket — Netrunner, Corpo, and the like. Carries no
mechanical meaning on its own; other cards may reference it. **Tag** is the term the printed
rules use, so it is the term the interface uses. The source API calls the field
`classifications`, and that name survives in the data model where it mirrors the API — but
anything a player reads says Tag.
_Avoid_: subtype, trait, category

**Keyword**:
Shorthand for a mechanic the Card actually has. Unlike a Tag, a Keyword means something on
its own.
_Avoid_: ability, mechanic

**Eddiable**:
Said of a Card that can be sold. A sold Card goes face-down to the resource area and can be
turned sideways once per turn to produce resources.
_Avoid_: sellable, pitchable

**Legend**:
A Card type chosen during deck construction rather than played from hand. A deck picks three
Legends, and their combined RAM Provided per Color sets which Cards the deck may include.

**Tournament Legal**:
Whether a Card may be played in a tournament deck: the source API's `legality` field (`"legal"` /
`"not-legal"`) **and** at least one Printing in a **Legal Set** — Welcome to Night City and its two
starter decks, The Heist and Embracing Power (`LEGAL_SET_IDS`). Inclusive, not "everything but":
the mechanically unique Cards in those Sets are the format, and promo, prize and demo Sets only
reprint or preview them. So a Card seen only elsewhere (Lucyna Kushinada: Fresh Beginnings, Guts:
Rebecca's Carnage — previews of the next Main Set) is not legal although the API says it is. Add
the next Main Set and its starter decks to `LEGAL_SET_IDS` when they ship.
Distinct from deck legality (§4 of `docs/spec/deckbuilder.md`), which is about a _deck's_ size, RAM
budget, and Legend names, not a _Card's_ own status. Also distinct from **Night City's Most Wanted**
below: a banned Card is still `tournamentLegal` (printed legal); the `legal:` filter and the deck's issues
combine the two. The API's own `"not-legal"` first appeared in
2026-09, on a promo stub with no other stats yet, and gives no reason code.

**Night City's Most Wanted** (NCMW):
The Cyberpunk TCG's ban list, announced 2026-12-04 (`https://cyberpunktcg.com/blog/legality-philosophy`).
A Card on it is illegal in sanctioned Organized Play. Curated, not derived: the source API's `legality`
carries no ban data, so the list is a log of dated changes in `src/lib/cards/most-wanted-list.ts`
(model: `most-wanted.ts`; runbook: `docs/runbooks/most-wanted.md`). The site says **Ban List** for the page
and **banned** for the state, and **Night City's Most Wanted** for the official name. Distinct from a
Card's own **Tournament Legal** status: that is "never legal" (a promo stub, a Set outside the format), this
is "legal, then not" — it has a start date, may be announced ahead, and may be lifted.
_Avoid_: "banlist" as one word in prose (the route is `/banlist`).

**Heat**:
A listed Card's star rating, 1–3: 1 ★ is expected to be temporary, 2 ★ may return, 3 ★ is very unlikely
to. WeirdCo can move a Card between them. A higher Heat is a stronger statement, not a longer ban.

**Change** (Most Wanted):
One dated entry in the log: from `effectiveOn`, this Card's Heat is `heat` (`null` = off the list). A
Card's whole history — banned, cooled, lifted, re-banned — is its Changes in order; its **Standing** on a
day is the latest one in effect plus the next one announced. WeirdCo promises two weeks between a Change
being announced and taking effect, which is what makes an _incoming_ ban worth showing.

### Identity

**Card Id**:
A Card's slug (`v-streetkid`). Canonical everywhere — URLs, stored data, and decklists — because
it is readable and is the only key the source API accepts for a Card lookup.
_Avoid_: card UUID, external id

**Printing Id**:
A Printing's UUID. Canonical for Printings, including mirrored image paths, because collector
numbers are only unique within a Set and are renumbered on reprint.

### Decks (stage 2)

**Deck Entry**:
A Card plus a quantity, plus optionally a chosen Printing. The Card carries identity and
legality; the Printing is cosmetic and may be left unset to fall back to the Default Printing.
_Avoid_: deck card, deck slot, deck item

**Main Deck**:
The 40–50 Deck Entries played from, as distinct from the Legends and the Sideboard. Say "main
deck" whenever a count could otherwise be read as including either.

**Sideboard**:
The 7 Deck Entries held aside and swapped into the Main Deck between games. Never contains
Legends, and is bound by the same RAM and copy limits as the Main Deck — the ≤3-copy limit counts
the two together. Exactly 7 for constructed play; zero is also legal (a deck simply without one).
_Avoid_: side deck, sideboard deck, extra deck

**Bookmark**:
A flag on a Card marking it as one to consider for one particular Deck — a maybeboard kept as a mark
on the card rather than as a pile of its own. A Bookmark belongs to its Deck, so the same Card can be
bookmarked in one Deck and not another. Not part of the Deck: it counts toward no size, copy or
legality limit. Not a Wantlist entry, which is about what you want to _own_ rather than what you
might _play_.
_Avoid_: maybeboard, shortlist, favorite

**Guide**:
The prose a Deck's author writes about playing that one Deck — matchups, mulligans, sideboarding.
Written in Markdown. Part of the Deck's page, not of its card list: it is not a Deck Entry and is
not versioned with one.
_Avoid_: description, notes, primer

**Deck Image**:
The shareable picture of a deck, composed in the browser. It comes in two **Layouts**: a **Spread**,
which shows the deck's cards as art grouped by type, and a **List**, which shows it as a decklist
of names, costs and copy counts.
_Avoid_: deck screenshot, deck card, deck banner

### Visibility

**Unlisted**:
Said of something reachable by direct link but absent from every browse surface, **where a public
tier also exists** — the middle of Decks' three tiers. The word only means anything by contrast
with "public"; where there is no public tier, the term is Shared.

**Shared**:
Said of something reachable by direct link, where no public tier exists at all — Binders,
Wantlists, and deck Folders. None of them is ever discoverable or browsable, so "unlisted" would
name the absence of a tier that was never offered. Describes current state, not capability: a
private Binder is perfectly _shareable_, it simply isn't shared.
_Avoid_: unlisted, shareable, link-only

### Collection (stage 3)

Three concepts, one job each: a **Collection** records what you own, a **Binder** shows off what
you choose to display, a **Wantlist** records what you are still looking for. Membership in one
says nothing about membership in another, and no two of them are ever summed together.

**Collection**:
The single flat record of what a user owns — a quantity per Printing, counted in Printings and
not in Cards. **Exactly one per user**, unnamed, never created or deleted. Presence in a
Collection means ownership and nothing else. Binders do **not** partition it: a Printing is never
in a Binder _instead of_ the Collection, and a Collection total is never assembled by adding
Binders up. **Always private**, and not because privacy is a setting it happens to default to — a
Collection has no sharing of its own at all, because showing cards off is precisely what a Binder
is for.
_Avoid_: library, inventory, cards owned, binder

**Binder**:
A named showcase of Printings a user wants to display. **Several per user**, each independently
shareable. Presence in a Binder means _a wish to show the card off_ — never ownership, which is
the Collection's business alone. Deliberately **not** the three other meanings the word carries
in this genre: a Binder is not a partition of the Collection, not a saved filter over it, and not
a printable Set checklist.
_Avoid_: folder, box, container, collection, showcase

**Binder Page**:
One spread of Pockets in a Binder, and the unit a Binder is paged through. Pages are ordered and
a Binder always has at least one.
_Avoid_: sheet, spread, sleeve

**Pocket**:
One addressable slot on a Binder Page, holding **at most one Printing**. A Pocket may be
deliberately empty — a held space for a card not yet pulled — so emptiness is a state a Pocket
_has_, not the absence of a Pocket. Carries no quantity: a Pocket displays a card, and "showing
off three copies" is not a thing. The same Printing may sit in Pockets in several Binders at
once, because displaying is not owning.
_Avoid_: slot, cell, binder entry, holding

**Wantlist**:
A named list of Printings a user is looking for, with a target quantity for each. **Several per
user.** Named alongside Binders and deliberately unlike one: a Wantlist is unordered and its
Printings carry a target quantity, where a Binder is arranged and its Pockets carry none. It
describes cards that are absent rather than cards on display.
_Avoid_: wishlist, needs, trade list

**Owned Count**:
How many copies of a Printing a user's Collection records. What the interface shows against a
card and what the `owned:` query field compares. Unaffected by Binders — putting a card on
display neither adds to nor subtracts from what you own. Zero is a real answer: a Printing is
never "unknown", only owned zero times.
_Avoid_: quantity, have count

**Printing Run**:
One Set in one Print Treatment and one Locale — "Welcome to Night City's French run", "the Heist starter
deck's beta run". The unit a collector actually decides about, because it is the unit that was
physically manufactured as a batch. **Seventeen exist today**, unevenly: Welcome to Night City has three
(English beta 172, English retail 150, French retail 150), three other Sets have two apiece, and
the remaining eight have one each, so most Sets present no choice at all. Combinations that were
never printed are not Printing Runs — there is no French beta run — so they are never offered.
_Avoid_: edition, variant, print batch, version

**Collecting Goal**:
Which **Printing Runs** a user is trying to collect, and therefore what **Complete** means for
them. Exactly one per user. It exists because the alternative is imposing one definition of a
finished collection on everybody: of 700 Printings, 218 are Kickstarter-only beta and 150 are
French reprints, so a collector after English retail cards is chasing 332 — and would otherwise be
shown a permanent ceiling of 47% for cards they never wanted and in many cases cannot buy.

A set of Printing Runs, rather than a Set list crossed with a Treatment list and a Locale list.
Treatment and Locale live _inside_ a Set — a beta Printing carries the identical printed Set
Identifier as its retail twin — so a Set-level choice cannot express them; and a cross product
cannot express a **diagonal**, which is a real thing to want: Welcome to Night City's beta and French runs
_without_ its English retail run is three runs of 172, 150 and 150 Printings, and any cross
product that admits the first two admits the third.
_Avoid_: collection scope, filter, target, completion settings

**In Goal**:
Said of a Printing whose Printing Run is in the user's Collecting Goal, and so counts toward
Completion.
_Avoid_: tracked, in scope, wanted

**Off Goal**:
Said of a Printing whose Printing Run the user is not collecting. Off Goal means **uncounted, not
untracked**: the Printing still appears, can still be owned, and still contributes to a copy
total — a stray promo is a real card you may want recorded — it simply leaves both sides of the
Completion fraction. A user may hide Off Goal Printings from a listing, which is a view
preference and changes nothing about what they own. Also said of a whole Set, when none of its
Printing Runs are In Goal.
_Avoid_: uncounted, untracked, excluded, extra, out of scope

**Complete**:
The share of the Printings In Goal that a user's Collection holds at least one copy of. Always
relative to a Collecting Goal, never to the whole dataset, so two users with identical Collections
can honestly report different Completion.
_Avoid_: percentage, progress, done

**Missing**:
Said of a Card that a Deck needs more copies of than the viewer's Collection holds. Computed at
**Card** level, rolling up every Printing of that Card, because a Printing is cosmetic and any
copy can be played: a Deck asking for a retail Printing is satisfied by a beta one. Counted per
Deck independently — two Decks wanting the same Card both see it as held, even though only one
of them can be built at a time. **Unaffected by the Collecting Goal**: a Deck needs cards you can
actually play, and declining to collect a Set does not conjure copies of it. Goal governs
Completion, never legality or availability.
_Avoid_: needed, short, unowned

### Tournaments (stage 4)

**Tournament**:
One Melee event we have ingested — identified by Melee's tournament id, which we keep as our own.
Read-only: nothing on Novastack edits one, and its data is whatever Melee said when it ended.
_Avoid_: event, competition

**Standing**:
A player's final result in a Tournament — rank, points, match and game record — taken from the last
Round's standings. The word is Melee's own.
_Avoid_: placement, result, ranking

**Tournament Deck**:
The list one player registered for one Tournament. Not a **Deck**: no Novastack account owns it,
it has no versions or visibility, and it is never edited. Stored as the text Melee showed; the Cards
it names are a **derived index** that is rebuilt whenever how we read names changes, so a change to
how a Card is named never freezes a stale reading. A player with no registered list has a Standing but
no Tournament Deck.
_Avoid_: decklist (ambiguous with a pasted Deck), event deck, pro deck

**Encrypted Legend**:
A serialized (`00/99`) Printing of a Legend, in Edgerunner Open Season 1 (`EOR01`, collector numbers 029 to 054; 028
is a separate `000/200` promo). Awarded at an Edgerunner Open Regional's main event to the best-placed player who
registered that Legend and had not taken one already, so a champion's other two Legends pass down the Standings. Who
got which is hand-kept (`tournaments/encrypted.ts`): the priority players ranked their Legends in is not in what we
ingest.
_Avoid_: serialized Legend, prize Legend

### Teams

A **Team** lets a handful of players, or a creator and their audience, keep lists in one place without
giving anyone else a way to change them. Nothing about a Team is public, and a Team never shares a
**Collection** (`docs/adr/0003`).

**Team**:
A named group of signed-in users who share **Team Folders**. A display label, not unique, with no
name-based URL; addressed by an opaque short code. Never listed, browsable or searchable.
_Avoid_: group, squad, club, guild, org

**Member**:
Anyone on a Team, in any **Role**. Distinct from the Competitor role, which is only one kind of Member.
_Avoid_: teammate, user (when you mean someone on a particular Team)

**Role**:
What a Member may do on one Team: **Owner**, **Competitor** or **Viewer**, one per Member per Team.

- **Owner** manages the Team: Invites, Roles, removals, rename and delete. A Team always has at
  least one, and any Owner can promote anyone to Owner.
- **Competitor** contributes: files their own decks in and out, and manages Team Folders. A Team role
  only; it says nothing about playing in a **Tournament** (Melee data says **Player**).
- **Viewer** reads: Team Folders, decks, history and Guides. Cannot contribute.

_Avoid_: admin, editor, co-owner, collaborator

**Team Folder**:
A flat **Folder** owned by the Team, not by whoever made it. A deck is in at most one Folder, so filing
a deck into a Team Folder replaces its personal Folder. Its **audience** is Everyone or Owners and
Competitors: Viewers cannot see decks in the second kind. The plain word Folder still means a personal one.
_Avoid_: shared folder (Shared is a visibility word), team collection

**Team deck**:
A **Deck** currently filed in a Team Folder. Its creator stays its owner and the only person who can
edit it; the Team owns the Folder, never the Deck. Leaving the Team, being removed or deleting the Folder
returns it unfiled to its creator.
_Avoid_: shared deck, co-owned deck

**Team-only**:
The **effective** visibility of a Team deck: readable by the Members its folder's audience allows and by
its creator, absent from every
browse and search surface, and a 404 to anyone else. Computed from where the deck is filed and never
written to the deck's own `visibility`, so taking the deck out restores whatever it was. A visibility
state, not a fourth tier, and not **Shared** or **Unlisted**.

**Invite**:
A single-use link that makes whoever redeems it a Member with the Role its Owner chose. Revocable until
used and expires after 7 days. Never changes an existing Member's Role. Other future ways in (a Discord
role, a Metafy status) would mint the same membership.
_Avoid_: join link, referral, join request

**Melee Link**:
An account's claim that a Melee `Username` (the name on a player's Melee account) is theirs, made on the Account page and never proven (self-declared). An
account may hold several, because a Melee username can be changed and history under the old name keeps matching only if
the old name stays linked; a username belongs to at most one account. Never public. A Team's tournament views use the
Melee Links of its Owners and Competitors, and of nobody else.
_Avoid_: claimed player, verified player (it is not verified), player profile

### Notation

Nova Notation is a handwriting-first way to record a game's dice state, for scoresheets and for
machine checking. The words below are the Cyberpunk TCG's own — **Gig** and **Fixer** are printed
on the cards and in the Comprehensive Rules — so the glossary borrows them rather than inventing
names. ("Nova" is this site's brand, not the game's: the game is the Cyberpunk TCG.)

**Transcript**:
A game written in the notation: an optional `first:` header, then one Turn per line. Not a
replay — it records dice state only; draws, concessions and time live in the scoresheet's result
box and notes.
_Avoid_: log, record, game file

**Turn**:
One player's turn, one line of a Transcript. Turn 1 belongs to whoever went first and turns
alternate, so **the actor is never written**: it is implied by position and the `first:` header.
A Turn with no moves is a **Pass**, written `..` — possible only once the Fixer is empty, since every
earlier Turn must roll; a blank line is an error, never a Pass.

**WE / THEY**:
The sheet's author and their Rival, fixed for the whole sheet. Relative to the author, not to
who went first — a best-of-three lets the loser choose, so an absolute scheme would flip between
games on one sheet. THEY's dice carry a trailing `'`.

**Fixer**:
A player's unrolled dice (the CR's "fixer area"). Everyone starts with d4, d6, d8, d10, d12 and d20.
Every Turn begins by **rolling in** exactly one die from the Fixer (CR §8.6.5), so six Turns empty it.
The d20 may only be rolled in when it is the last die left.

**Gig**:
A rolled die, showing a value. Gigs are what a player _controls_ and what the other player can
steal. Seven or more at the start of your own turn wins.

**Die Owner**:
Whose dice set a die came from. Never changes. Unrelated to the **Collection**'s ownership, which
is who holds a physical card.
_Avoid_: owner, on its own

**Controller**:
Whose Gigs a die currently sits in. Changes on a steal; the Die Owner does not.

**Reaction**:
A move made by the non-active player during the other player's Turn — the CR's React Step (§9.7) —
written in parentheses where it resolved. A Reaction may only change values; it cannot Roll, Steal or
Swap. **Reserved syntax:** cards can be played in the React Step, but none in the current pool changes
a die there, so the notation holds Reactions for the future and the public pages do not teach them
up front.

**Roll**, **Steal**, **Increment**, **Decrement**, **Set**, **Reroll**, **Swap**:
The seven moves, written `B4`, `xB'`, `+B5`, `-B2`, `=B3`, `~B6`, `A<>B'`. **Set** here is an action on a
Gig, named so by the Comprehensive Rules, and has nothing to do with a **Set** of Printings;
context decides, and the two never share a page. **Reroll** differs from Set only in provenance.
**Swap** exchanges one Gig from each side's Gig area at once, values kept (CR §6.7); it is **not** a
Steal (§6.7.2), so it never counts toward the overtime win. The pair is unordered — which die is the
actor's is read off the board — and `<->` and `↔` are accepted for `<>`.

**Overtime**:
Begins as turn 14 ends: one die a Turn, six each, has emptied both Fixers (CR §1.11.1), so turn 15 is
always its first. From then on a Steal that brings the actor to seven Gigs wins immediately, and a
player already holding seven as it begins wins at once.
