# Changelog

**Migration instructions, not a change log.** Per version, the idempotent **Upgrade**
steps a deployed instance applies when crossing it — what to run, update, or change
(schedules, config keys, state formats). Most versions need nothing. What changed and
why lives in the PR and commit history, not here. Consumed by the version check
([docs/persistence.md](docs/persistence.md) → **Definition version & upgrade**);
authoring rules: [docs/self-modification.md](docs/self-modification.md) §12.

## 1.122.1 — 2026-12-07

**Upgrade:**
1. Republish the page ([desk.md](docs/desk.md) → Publishing the page): a change's pictures show whole in
   their tiles and dialog, and where a picture came from is one icon with its sentence as the tooltip,
   never in its caption ([desk-page.md](docs/desk-page.md) → Where a picture came from). No data
   migration: captions already written keep working, the page leaves their source sentences out.

## 1.122.0 — 2026-12-03

**Upgrade:**
1. Restart the Desk server ([desk.md](docs/desk.md) → Server) and republish the page
   ([desk.md](docs/desk.md) → Publishing the page): Design Desk has one mark, `desk/brand/mark.svg` —
   white DD on an orange disc — wherever it speaks or acts: the favicon, its avatar in every thread,
   the ask panel, What's already known, What Design Desk found, the bell; the spinner is in its
   orange ([desk-page.md](docs/desk-page.md) → The mark). Restart the Satellite too, when it runs
   (`rc-service --user design-desk-satellite restart`): `desk/mcp.mjs` changed, and its server
   names itself Design Desk with the mark as its icon ([mcp.md](docs/mcp.md)). No data migration.
2. **Set the agent's avatar by hand.** A Kit Update never changes an agent's avatar: the operator
   uploads `desk/brand/avatar.png` in the agent's avatar picker. New agents start with it
   (`kit.yaml` `avatar`). It is also what Slack shows beside the agent's replies where the install
   has `chat:write.customize`. The GitHub account's avatar and the Slack app's own icon are the
   platform's and the operator's, not this repository's.

## 1.121.0 — 2026-11-26

**Upgrade:**
1. Restart the Desk server ([desk.md](docs/desk.md) → Server): change cards carry `may_build`,
   `build_link`, `not_builds` and differences that last across pushes (`key`, `fixed`, `new_in`, and
   `fix`, `accepted` or `asked`); requests read `build_prs`, `may_build_prs` and `building`; a new inbox kind,
   `design-check`, comes to the watch run as `builds_due`; Fine as built records a decision in force;
   a UI dev owner approves decisions (`approve-decision`), never their own.
2. Republish the page ([desk.md](docs/desk.md) → Publishing the page): the request's Build section
   and the Build state, the change card's Builds line with Link / Not this one, and the differences
   table with Fix in code, Fine as built and Ask the designer ([desk-page.md](docs/desk-page.md)).
3. Nothing to migrate: a carded open pull request whose `work/CHANGES.tsv` row records no head gets
   one on the next watch pass, without a run ([watch.md](docs/watch.md) → A new push); a draft
   already carded keeps its card; the GitHub copies learn whether a pull request is a draft on their
   next read; differences already on the Desk get their keys on the next comparison.

## 1.120.0 — 2026-11-25

**Upgrade:**
1. Restart the Desk server ([desk.md](docs/desk.md) → Server): the store refuses a sent spec and
   `status: handed-off` while Design Desk's question on the request is open; list rows carry
   `approved_at`; the bell counts the spec's questions.
2. Republish the page ([desk.md](docs/desk.md) → Publishing the page): the spec banner carries the
   flow from Approve to Send, asking the spec's questions one at a time; simple mode's Approve no
   longer sends the spec unread; an approved request stays in its review until the spec is sent,
   its pill saying Writing spec, Answers needed or Spec ready ([desk-page.md](docs/desk-page.md) →
   The spec banner, A request's state in the list).
3. Nothing to migrate: the handoff asks its questions before it writes the spec from the next
   pass on ([handoff.md](docs/handoff.md) step 2); a request already approved in simple mode keeps
   what its Approve asked for.

## 1.119.0 — 2026-11-25

**Upgrade:**
1. Nothing to run: a handoff with `prototype_remote` set now pushes its bundle, its pictures as WebP, to
   `.design-desk/handoff/R-<n>/` on the orphan `design-desk/assets` branch, never a prototype's
   ([handoff.md](docs/handoff.md) step 5). Earlier `handoff/R-<n>/` folders and `design-desk/r<n>-handoff`
   branches stay as they are: old comments link to them.

## 1.118.0 — 2026-11-25

**Upgrade:**
1. Restart the Desk server ([desk.md](docs/desk.md) → Server) and republish the page
   ([desk.md](docs/desk.md) → Publishing the page): whoever may approve a request takes its approval
   back while its spec has not gone to developers — **Back to feedback…** under ⋯, or **Request
   changes** in Submit feedback — and the next approval's spec starts from the draft
   ([desk.md](docs/desk.md) → Taking an approval back). No data migration: an approval from before
   this version names no step (`approved.from`) and goes back to its options.

## 1.117.1 — 2026-11-25

**Upgrade:**
1. Republish the page ([desk.md](docs/desk.md) → Publishing the page): opening, closing or picking in
   Submit feedback's panel no longer draws the whole item again, so answers typed in Design Desk's
   questions stay ([desk-page.md](docs/desk-page.md) → Submit feedback). No data migration.

## 1.117.0 — 2026-11-25

**Upgrade:**
1. Republish the page ([desk.md](docs/desk.md) → Publishing the page): simple mode's menu shows
   **Product** with all of its pages, the bell keeps Product's screens, elements and decisions, and How it
   works says a shipped change updates Product
   ([desk-page.md](docs/desk-page.md) → Simple mode). No data migration.

## 1.116.0 — 2026-11-25

**Upgrade:**
1. Republish the page ([desk.md](docs/desk.md) → Publishing the page): the design workspace's
   **Submit feedback** stands on its bar on top, before ✕, the same button and panel as in every
   dialog's head, and lets the part selected go once sent; the side panel's **Your feedback** tab shows
   the same notes, three lines each at most with Show all, and its **Submit feedback…** opens that panel
   ([desk-page.md](docs/desk-page.md) → Submit feedback). A toast is a compact box in the top right corner with ✕ ([guidelines](desk/guidelines.html) → The toast). No data migration.

## 1.115.1 — 2026-11-24

**Upgrade:**
1. Restart the Desk server ([desk.md](docs/desk.md) → Server) and republish the page
   ([desk.md](docs/desk.md) → Publishing the page): a change whose pull request merged before anyone
   approved it can be approved from Submit feedback, which marks it handled; nothing is posted to the
   pull request ([desk.md](docs/desk.md) → Reviews). No data migration.

## 1.115.0 — 2026-11-24

**Upgrade:**
1. Republish the page ([desk.md](docs/desk.md) → Publishing the page): in simple mode, Submit feedback
   asks **Which design?** for an approval of a request with more than one option, and its buttons stay
   in view in a footer ([desk-page.md](docs/desk-page.md) → Submit feedback). No data migration.

## 1.114.0 — 2026-11-24

**Upgrade:**
1. Republish the page ([desk.md](docs/desk.md) → Publishing the page): simple mode's request page has
   no comment box under the designs and no vote pills; What Design Desk found is a fold with its answer
   in its head; every fold and the comments keep one 800 px width; comments run oldest first, Reply
   and Resolve as words ([desk-page.md](docs/desk-page.md) → Simple mode). No data migration.

## 1.113.0 — 2026-11-24

**Upgrade:**
1. Restart the Desk server ([desk.md](docs/desk.md) → Server) and republish the page
   ([desk.md](docs/desk.md) → Publishing the page): on a pull request's change, its differences from
   Figma are offered to whoever may mark it handled, to take into their feedback or mark fine as it is
   (`figma` drafts; `figma` on a conversation, `figma_fine` on a review); a difference names its change
   in `change`, which the watch run writes from now on (docs/watch.md, step 11); Submit feedback's
   Request changes is a quiet amber ([desk-page.md](docs/desk-page.md) → Submit feedback). A comparison
   written before names no change: its differences stay in the item's box until it is compared again.
   No data migration.

## 1.112.1 — 2026-11-24

**Upgrade:**
1. Republish the page ([desk.md](docs/desk.md) → Publishing the page): a Request changes sent with
   a note alone shows that note once, as its change note ([desk.md](docs/desk.md) → Reviews). No data migration.

## 1.112.0 — 2026-11-24

**Upgrade:**
1. Restart the Desk server ([desk.md](docs/desk.md) → Server) and republish the page
   ([desk.md](docs/desk.md) → Publishing the page): a spec waiting for its review stands under the head as a
   banner, its text closed until Read the spec, and Send to developers wears the paper plane; a spec
   rewritten after Ask for changes keeps its request in Dev review or Design review; what a person
   writes has no limit on the page, one bound of 20,000 characters on the server
   ([desk-page.md](docs/desk-page.md) → The spec banner). No data migration.

## 1.111.0 — 2026-11-24

**Upgrade:**
1. Restart the Desk server ([desk.md](docs/desk.md) → Server) and republish the page
   ([desk.md](docs/desk.md) → Publishing the page): simple mode's New request asks only for the
   words, the pictures and Design options (**Just check**, 1 to 5; 1 by default); its send button
   is split into **Create draft** and **Create proposal** (or **Send to design** for a PM), as
   `start` on `POST /api/requests` ([desk-page.md](docs/desk-page.md) → New request). No data migration.

## 1.110.0 — 2026-11-23

**Upgrade:**
1. Restart the Desk server ([desk.md](docs/desk.md) → Server), which keeps a screen's `unchanged` and
   `new`, then republish the page ([desk.md](docs/desk.md) → Publishing the page). **Submit feedback** replaces
   the **Your feedback** box under the head and the head's Request changes, Approve and Approve for
   dev: one button, coloured by the verdict it sends, with its counts, whose panel sends the review; it
   stands in the element's dialog too, which opens with the cursor in its comment box. A pull
   request's changes are tiles, as All elements, each opened in the element's dialog. Propose and Send
   to design are outlined, with a paper plane. Option tabs shrink to fit and fold the rest into **+n**
   ([desk-page.md](docs/desk-page.md) → Submit feedback, Changes). No data migration.
2. Screens gain `unchanged: true` and `new: true` ([screens.md](docs/screens.md) → What changed,
   [watch.md](docs/watch.md) step 6): read per run; screens already on cards carry neither and show as before.

## 1.109.0 — 2026-11-23

**Upgrade:**
1. Restart the Desk server ([desk.md](docs/desk.md) → Server) and republish the page
   ([desk.md](docs/desk.md) → Publishing the page): every role starts in simple mode until the
   person picks a mode (a choice already made stays); an admin keeps every page in simple mode's
   menu; simple mode's filter has Whose (**Everyone**, **Mine**) and a PM's starts on every state; a
   request In dev offers **Mark as shipped** under ⋯; an admin sets each person's GitHub username on
   People (`POST /api/people/github`), which makes a pull request its author's, for Mine and
   **Changes requested · you** ([desk-page.md](docs/desk-page.md) → Simple mode, [desk.md](docs/desk.md)
   → People). No data migration: the store starts `logins` empty.
2. Tell the operator once, in the run's report: an admin can now enter each person's GitHub
   username on People, so the Desk knows whose pull request is whose.

## 1.108.0 — 2026-11-23

**Upgrade:**
1. Republish the page ([desk.md](docs/desk.md) → Publishing the page): a list row's title stops at two
   lines with an ellipsis, in both modes; simple mode's filter is its icon alone, on the right, a dot on
   it while it hides anything; a pull request change's icon in the list wears its pull request's ink; an unread notification
   puts a red dot on its row's icon; simple mode lists every
   request and pull request change whatever its side, in **Dev review** (was Proposal; also an open
   For Developers item), **Design review** (was In review), In dev or Closed
   ([desk-page.md](docs/desk-page.md) → Simple mode). No data migration: a filter a browser kept
   keeps its keys.

## 1.107.0 — 2026-11-23

**Upgrade:**
1. Republish the page ([desk.md](docs/desk.md) → Publishing the page). The element dialog shows a
   part's states over its After picture (a switcher, As designed first) and under it (**All
   states**, folded); **Draw all states** or **Redraw states** sits beside the switcher; its header
   stays while it scrolls and steps to the option's other elements; a comment written while a
   state is shown is about that state, and Open in design workspace opens at it. The design
   workspace's State menu says "As designed" for none. Every dialog closes with a lone ✕ and with
   Esc. Every way into the design workspace has a very light violet fill, and the workspace closes with ✕ too. Simple mode switched on stays
   on when the server's answer to the save leaves `simple` out (the mock Desk now keeps a person's
   preferences). No data migration.

## 1.106.0 — 2026-11-23

**Upgrade:**
1. Restart the Desk server ([desk.md](docs/desk.md) → Server) and republish the page
   ([desk.md](docs/desk.md) → Publishing the page): simple mode says who asked and where from,
   shows every row's state, titles in English, and leads a request with Design Desk's short summary
   (`gist`), its own words folded under it ([desk-page.md](docs/desk-page.md) → Simple mode). Triage
   writes `gist` from now on ([requests.md](docs/requests.md) → Triage), a few sentences more per
   request. No data migration: a request triaged before has none and shows its words in full.

## 1.105.0 — 2026-11-23

**Upgrade:**
1. Restart the Desk server ([desk.md](docs/desk.md) → Server) and republish the page
   ([desk.md](docs/desk.md) → Publishing the page): a request a person files on the Desk starts as a
   draft, then a proposal, before it goes to design, hidden from who may not see it
   ([desk.md](docs/desk.md) → Draft and Proposal); one asked for in Slack starts as a proposal, unless
   a designer asked. No data migration: a request with no `stage` is
   open, and a stored `lead-developer` role reads as `ui-dev-owner` when the store loads.
2. Re-run `bash scripts/verify-onboarding.sh`: the roster role `lead-developer` is the UI dev owner
   now and passes under either name.
3. Offer the operator to rename `Lead developer` in `## Desk people`, `prototype_requesters` and
   `mcp_role` to `UI dev owner` (`design config write`); the old name keeps working. The step is
   the offer, never the rename.

## 1.104.1 — 2026-11-23

**Upgrade:**
1. Republish the page ([desk.md](docs/desk.md) → Publishing the page): a part of an option on
   another view than the first is drawn under All elements, in the element dialog and enlarged;
   before, its picture was empty. No data migration.

## 1.104.0 — 2026-11-23

**Upgrade:**
1. Restart the Desk server ([desk.md](docs/desk.md) → Server), then republish the page
   ([desk.md](docs/desk.md) → Publishing the page). What people read says *feedback* for a
   review; a pull request's changes are reviewed one at a time, with **Looks good**; the element
   dialog and the design workspace add notes, look edits and comments to work in to the feedback,
   and nothing there asks Design Desk for a change at once any more ([desk.md](docs/desk.md) →
   Reviews). No data migration: a review may now carry `looks_good`, a draft `ok` or `work_in`.

## 1.103.1 — 2026-11-19

**Upgrade:**
1. Republish the page ([desk.md](docs/desk.md) → Publishing the page): in simple mode a row says
   its number after when it last changed (`PR#812`; a request `R-12`, a change with no pull request
   `P-3`). No data migration.

## 1.103.0 — 2026-11-19

**Upgrade:**
1. Republish the page ([desk.md](docs/desk.md) → Publishing the page): a request's design options
   are underline tabs with a number chip, in both modes and in the design workspace: green for the
   approved one, amber while changes asked for on it are owed. The look panel's sections are
   underline tabs, and the bell's For you / All is the Desk's segmented control. Corners are two,
   `--r-sm` 6px and `--radius` 12px. No data migration. The interface guidelines
   (`desk/guidelines.html`, [desk-page.md](docs/desk-page.md) → The guidelines) are read in the
   repository; nothing to publish.

## 1.102.0 — 2026-11-19

**Upgrade:**
1. Restart the Desk server ([desk.md](docs/desk.md) → Server) and republish the page
   ([desk.md](docs/desk.md) → Publishing the page): people keep draft comments and send them as
   one review with a verdict ([desk.md](docs/desk.md) → Reviews). The store starts `drafts` and
   `reviews` empty; no data migration.
2. Offer the operator `review_post` (default `disabled`): `enabled` posts a person's Desk review
   of a pull request's change on that pull request, as a comment, with their name, from the
   agent's account ([watch.md](docs/watch.md) → Reviews on GitHub). The step is the offer, never
   the enabling.
3. Nothing else to do: the next watch run's GitHub read records each pull request's head commit.

## 1.101.0 — 2026-11-18

**Upgrade:**
1. Restart the Desk server ([desk.md](docs/desk.md) → Server): the store takes `now.elements` and
   `before_shots` on a request and the `take-before` action, and a member's new `before` ability
   ([requests.md](docs/requests.md) → The part before, from the product). Then republish the page
   ([desk.md](docs/desk.md) → Publishing the page): an element's dialog shows the part before and
   after, takes it from the product, opens the design workspace at it, and comments on it.
2. Nothing to migrate: a request drawn before has no places in its *how it looks today* and no
   pictures from the product, so its parts say there is no picture from before until it is drawn
   again or a member presses **Take it from the product**.

## 1.100.0 — 2026-11-18

**Upgrade:**
1. Republish the page ([desk.md](docs/desk.md) → Publishing the page): simple mode becomes
   review-first — one list of requests and pull request changes with three states (Open, In dev,
   Closed) and one filter, a head on every item with at most two moves, and a calmer page with
   threaded comments. In simple mode Approve sends the spec as soon as it is written. No data
   migration.

## 1.99.0 — 2026-11-18

**Upgrade:**
1. Restart the Desk server ([desk.md](docs/desk.md) → Server): the store takes a request's
   `shared_elements` and an option's `left_out` and `only_here`, and holds every option to the list
   ([requests.md](docs/requests.md) → The same elements in every option). Then republish the page
   ([desk.md](docs/desk.md) → Publishing the page): a part an option leaves out keeps its place under
   All elements.
2. Nothing to migrate: a request drawn before has no list and keeps each option's own elements.

## 1.98.1 — 2026-11-18

**Upgrade:**
Nothing — `scripts/manifest-check.sh` is re-read per run. `mcp_satellite_name` (default
`design-desk`, the agent's own name) is on its `PUBLIC_KEYS` list, so the manifest scan no longer
fails on the name `design-desk` that a card carries in its definition link.

## 1.98.0 — 2026-11-18

**Upgrade:**
1. Restart the Desk server ([desk.md](docs/desk.md) → Server): it now has the `/peer/` routes and
   mints `work/desk/.peer-token`. Then republish the page ([desk.md](docs/desk.md) → Publishing the
   page): How it works explains the MCP server and, to an admin, how to set it up.
2. Run `bash "$HOME/scripts/desk-service.sh" install`: it adds the `design-desk-satellite` Login
   item, which waits while `mcp_satellite` is `disabled`. An existing `design-desk-server` is kept.
3. Add `mcp_satellite: disabled`, `mcp_role: developer`, `mcp_server:` and, under **Advanced**,
   `mcp_satellite_name: design-desk` to `work/CONFIG.md` (`design config write`) when missing,
   then re-run `bash "$HOME/scripts/verify-onboarding.sh" --config`.
4. Offer it, off by default: with `mcp_satellite`, the owner's other agents read the Desk and file
   questions, requests and bug reports over MCP ([docs/mcp.md](docs/mcp.md) → Turn it on; its key
   and grant are **operator-only**).

## 1.97.2 — 2026-11-18

**Upgrade:**
Nothing — skills are re-read per run. A spec's pictures reach GitHub on the pushed bundle
(`handoff-github` → The pictures); **operator-only:** without `prototype_remote` they fall back
to `gh … --attach`, which a DAM sandbox cannot upload, so set `prototype_remote` to the delivery repository for them.

## 1.97.1 — 2026-11-16

**Upgrade:**
1. Republish the page ([desk.md](docs/desk.md) → Publishing the page): in simple mode a card's
   provenance line leaves out "from:". No data migration.

## 1.97.0 — 2026-11-16

**Upgrade:**
1. Restart the Desk server ([desk.md](docs/desk.md) → Server) and republish the page
   ([desk.md](docs/desk.md) → Publishing the page): a note on a design opens on the view it was
   written on, its part looked for only there, and one that view no longer has says so instead of
   opening another view; a part is named (`data-anchor`) when first commented on, and a note whose
   part a redraw left out pins only on the versions before. Notes already stored work again as
   they are; no data migration.
2. From now on, upload a new version of an option already on a card with `design desk asset …
   --card R-<n> --option <id>` ([requests.md](docs/requests.md) → Names notes hang on): it carries
   the notes' names into the new page. Nothing to run for this step.

## 1.96.1 — 2026-11-16

**Upgrade:**
1. Republish the page ([desk.md](docs/desk.md) → Publishing the page): in the design workspace a
   comment sent lets the part go and shows under Comments, and the busy pill names the work
   without "Design Desk:" and breathes while it waits in the queue. No data migration.

## 1.96.0 — 2026-11-16

**Upgrade:**
1. Restart the Desk server (`rc-service --user design-desk-server restart`) and republish the page
   ([desk.md](docs/desk.md) → Publishing the page): a request's author removes a design option
   from their own request whatever their role, as a designer or an admin does on any.
   No data migration.

## 1.95.4 — 2026-11-16

**Upgrade:**
1. Republish the page ([desk.md](docs/desk.md) → Publishing the page): an option's tab dragged
   for side by side lights half of the whole option panel, not half of the design; the options'
   tabs stay one row that scrolls sideways, with Design workspace fixed at its end; Approve a design names each
   option with its tab's number. No data migration.

## 1.95.3 — 2026-11-13

**Upgrade:**
1. Republish the page ([desk.md](docs/desk.md) → Publishing the page): "Can't reach Design Desk"
   has a Reload button, a read with no answer in 15 seconds counts as not reached, and coming back
   to the tab looks again at once. No data migration.

## 1.95.2 — 2026-11-13

**Upgrade:**
1. Republish the page ([desk.md](docs/desk.md) → Publishing the page): a change whose pull request
   Design Desk's check holds shows a red ! in its list row, and a request's EN link is in ink.
   No data migration.

## 1.95.1 — 2026-11-13

**Upgrade:**
1. Restart the Desk server ([desk.md](docs/desk.md) → Server) and republish the page
   ([desk.md](docs/desk.md) → Publishing the page): a person's vote under another of their addresses
   (a Slack reaction, say) is theirs, so a Desk press changes it and never counts it twice; a vote
   pill's tooltip names who voted. No data migration.

## 1.95.0 — 2026-11-13

**Upgrade:**
1. Restart the Desk server (`rc-service --user design-desk-server restart`) and republish the page
   ([desk.md](docs/desk.md) → Publishing the page): a request written in another language carries
   its English (`translation`, written at triage), and the page shows **EN** on the right of the
   request's head ([requests.md](docs/requests.md) → A request in another language). No data
   migration; requests triaged before have no English until the operator asks for it.

## 1.94.0 — 2026-11-13

**Upgrade:**
1. Nothing to install: docs and the pre-flight are re-read per run.
2. With `ci_gate: enabled`, a failing `design-desk` check now also writes one comment on its pull
   request ([watch.md](docs/watch.md) → CI gate). Ask the operator whether to keep `ci_gate` on
   with it; on a no, set `ci_gate: disabled` ([config.md](docs/config.md)).
3. Offer `ci_gate_unsourced` (off by default) to the operator: with it on, a UI change with
   nothing approved to compare with fails the check too, until a designer marks it handled.
   Never enable it unasked.
4. Rewrite and republish the agent manifest ([manifest.md](docs/manifest.md)): it writes a new
   PR comment block.

## 1.93.0 — 2026-11-13

**Upgrade:**
1. Restart the Desk server (`rc-service --user design-desk-server restart`) and republish the page
   ([desk.md](docs/desk.md) → Publishing the page): Edit text in the design workspace saves the
   words at once with ✓, as the drawing's next version ([desk-page.md](docs/desk-page.md)). No
   data migration.

## 1.92.0 — 2026-11-13

**Upgrade:**
1. Restart the Desk server ([desk.md](docs/desk.md) → Server): a request card takes `reminded` and a
   Slack `origin.user`. No data migration.
2. Off by default: with `slack_stale_days: <days>` in `work/CONFIG.md`, a request asked for in Slack
   whose card has not changed for that many days reminds its author in its thread
   ([requests.md](docs/requests.md) → A request that stands still). Offer it to the operator; add
   `- slack_stale_days: 0` when the key is missing, then re-run `scripts/verify-onboarding.sh`.

## 1.91.0 — 2026-11-13

**Upgrade:**
1. Republish the page ([desk.md](docs/desk.md) → Publishing the page): a section with nothing
   to tell (no places, no Under the hood, an empty body) shows no heading.
2. Once: for each open request whose `impact.behind` only says nothing has to change behind the
   screens, write its `impact` again without `behind` (`design desk upsert`). The write replaces
   the whole `impact`: carry `concept`, `places`, `affects` and `decisions` over unchanged
   ([impact skill](.agents/skills/impact/SKILL.md) → Under the hood).

## 1.90.2 — 2026-11-13

**Upgrade:**
1. Restart the Desk server (`rc-service --user design-desk-server restart`) and republish the page
   ([desk.md](docs/desk.md) → Publishing the page), in this order: an old server refuses the
   page's `concern: true`. ⚠ on an option no longer
   takes the person's 👍 or 👎 away; it opens the comment box and counts once the comment is sent.
   A vote now keeps a concern as `concern: true` beside the thumb; old `vote: "concern"` entries
   read as before. No data migration.

## 1.90.1 — 2026-11-12

**Upgrade:**
1. Republish the page ([desk.md](docs/desk.md) → Publishing the page): the design workspace's
   tool bar stands under the design and the canvas no longer scrolls; each tool has one tooltip;
   the state's arrows stand before its pick, so they never move. Design workspace is one button at
   the end of a request's option tabs (only in the state row while a live prototype folds the
   options away); the folded "What's already known" ends level with the request even after two
   quick folds; and Send to Slack… is under ⋯ and in the workspace's top bar
   ([desk-page.md](docs/desk-page.md)). No data migration.

## 1.90.0 — 2026-11-12

**Upgrade:**
1. Restart the Desk server (`rc-service --user design-desk-server restart`) and republish the page
   ([desk.md](docs/desk.md) → Publishing the page): Product → History shows what happened by day,
   week or release ([desk-page.md](docs/desk-page.md) → Product → History). The watch pre-flight
   now reads the watched repositories' releases on GitHub and lists the new ones as
   `releases_due`; the run keeps them with `design desk releases` ([watch.md](docs/watch.md) →
   Releases). A change card gains `area` and `fix`; cards written before keep neither, and History
   shows them under Elsewhere and No design. No data migration.

## 1.89.0 — 2026-11-12

**Upgrade:**
1. Restart the Desk server (`rc-service --user design-desk-server restart`) and republish the page
   ([desk.md](docs/desk.md) → Publishing the page): the design workspace is laid
   out as a design tool — the options in the top bar, the design's pages, states, alternatives and
   version in one bar under it, one floating tool bar (Click through, Select, Comment, Edit text, with
   their keys), comments written and read in place on the design, and the side panel's Comments and
   Properties. A send to Figma now names its option, so the workspace shows Design Desk at work on it.
   No data migration.

## 1.88.1 — 2026-11-12

**Upgrade:**
1. Republish the page ([desk.md](docs/desk.md) → Publishing the page): on a window where the header
   wraps, the bell's list opens on the screen, not off its left edge, and stays on it when the
   window is resized while it is open. No data migration.

## 1.88.0 — 2026-11-12

**Upgrade:**
1. Restart the Desk server (`rc-service --user design-desk-server restart`) and republish the page
   ([desk.md](docs/desk.md) → Publishing the page): a decision that waits for a designer's approval
   (Not approved) now counts for nothing. No card is checked against it, none shows or keeps a
   conflict because of it, none waits for a designer or enters the CI gate's pre-flight because of
   it, and `design desk upsert`
   refuses a new conflict against one. Conflicts already on cards stay in the data, stop warning,
   and warn again once a designer approves the decision, which also queues a check on the cards
   about the same thing. `design desk decision-check` lists such decisions apart, under `waiting`
   (at most 20, with `waiting_total` and `waiting_truncated`).
   No data migration.
2. Nothing to run for the rest: Design Desk classifies a change, it does not review it. A card's
   findings and open questions rest on a source (the approved design, a Figma frame, the catalog, a
   decision that counts), never on its own opinion, and a pull request named in Slack gets the
   card's classification once ([requests.md](docs/requests.md) → A pull request named in Slack).

## 1.87.1 — 2026-11-12

**Upgrade:**
1. Republish the page ([desk.md](docs/desk.md) → Publishing the page): text, corners, buttons and
   spacing keep to one scale ([desk-page.md](docs/desk-page.md) → The look), a badge reads in dark
   mode, the header and a list's page tabs keep one line, How Design Desk works sits in each tab
   intro's header, every menu count is grey, labels read in one case, a sent request's box keeps
   two rows and Design Desk's mark is a spark. No data migration.

## 1.87.0 — 2026-11-12

**Upgrade:**
1. Restart the Desk server (`rc-service --user design-desk-server restart`) and republish the page
   ([desk.md](docs/desk.md) → Publishing the page): Product → Kit draws each variant as the product
   draws it, says its look in words and counts every file that uses it. The kit gains `uses` and
   a cva component's `base`; the next drawing run's `design kit` sends them. Until then the page
   counts the files listed (*30+* at the cap). No data migration.

## 1.86.1 — 2026-11-12

**Upgrade:**
1. Republish the page ([desk.md](docs/desk.md) → Publishing the page): the design workspace's top
   bar drops its Why it looks like this button and its hint, and the side panel's section hides
   with its own **Hide**; a menu in a design shuts on a move to another page, also in designs
   built before; a played story starts from the design as first loaded, its bar's Light / Dark
   kept, and a part it has but does not show is skipped and said; a Desk page move keeps a dialog
   with something typed in it open; a vote in Slack is a box under the request's header, a closed
   one listing the options by number with their votes; each story's card adds
   one grey line of steps, screens and a score; a notification clicked stays read when a poll
   answers late.
2. Restart the Desk server (`rc-service --user design-desk-server restart`): a click on a
   notification that folded a newer message since the bell drew it reads the row it grew into.
   No data change.
3. Nothing for designs already built: designs built from now on carry the review bar that shuts
   its menus itself.

## 1.86.0 — 2026-11-12

**Upgrade:**
1. Restart the Desk server (`rc-service --user design-desk-server restart`) and republish the page
   ([desk.md](docs/desk.md) → Publishing the page): an option's tab dragged onto its design sets two
   designs side by side, and a request keeps the screen as it looks today (`now`), drawn with its
   first options or on **Draw how it looks today** (`draw-now`, an `explore` item with
   `scope: "now"`; [requests.md](docs/requests.md) → How it looks today). Existing requests have
   no `now` until someone asks for it; no data change.

## 1.85.0 — 2026-11-12

**Upgrade:**
1. Restart the Desk server (`rc-service --user design-desk-server restart`) and republish the page
   ([desk.md](docs/desk.md) → Publishing the page): designers and lead developers, as well as admins,
   now get the look palette in the design workspace and Product → Kit (`GET /api/kit`). No data change.

## 1.84.2 — 2026-11-12

**Upgrade:**
1. Republish the page ([desk.md](docs/desk.md) → Publishing the page): in the design workspace each
   decision is one line until picked, a decision the selected part already names is not listed again,
   and two hint lines are gone. Product → Decisions shows + Add at the right end of its filter row.
   No server restart, no data change.

## 1.84.1 — 2026-11-12

**Upgrade:**
1. Republish the page ([desk.md](docs/desk.md) → Publishing the page): a state box keeps its buttons on
   the state's row while they fit, its facts beside the state on at most two lines cut short with …;
   buttons that wrap start from the left. No server restart, no data change.

## 1.84.0 — 2026-11-12

**Upgrade:**
1. Restart the Desk server (`rc-service --user design-desk-server restart`) and republish the page
   ([desk.md](docs/desk.md) → Publishing the page): a change card of an open PR whose body links its
   own running deployment shows it as **Try the pull request** (`environment`,
   [watch.md](docs/watch.md) step 7), greyed out as no longer running after the Environment's own
   expiry (`list_environments`), or `pr_environment_days` (`7`) days after it was deployed. Cards
   already on the Desk get it the next time their PR is carded; no data change.
2. The new key `pr_environment_days` is never asked: without it the Desk uses `7`
   ([config.md](docs/config.md)); nothing to add to `work/CONFIG.md`.

## 1.83.0 — 2026-11-12

**Upgrade:**
1. Restart the Desk server (`rc-service --user design-desk-server restart`) and republish the page
   ([desk.md](docs/desk.md) → Publishing the page): the design workspace gets a look palette (an
   admin's for now), an option's elements may carry smart controls, and a note keeps what was
   picked in `anchor.style` and `anchor.controls`. An admin also gets Product → Kit; it fills the next
   time a drawing run sends `design desk kit`, with where each value and variant is used. The store gains an optional `kit` (no migration);
   `design kit` needs no install.

## 1.82.2 — 2026-11-12

**Upgrade:**
1. Republish the page ([desk.md](docs/desk.md) → Publishing the page): its Slack vote hints say a
   reply reaches the Desk when it tags the agent, or in a channel the agent reads in full.
   `slack-polls` and `docs/digest.md` are re-read per run.

## 1.82.1 — 2026-11-12

**Upgrade:**
Nothing — `docs/digest.md` is re-read per run.

## 1.82.0 — 2026-11-11

**Upgrade:**
1. Restart the Desk server (`rc-service --user design-desk-server restart`) and republish the page
   ([desk.md](docs/desk.md) → Publishing the page): ▶ Present shows each item as all its pictures
   and takes comments on each one, and Design Desk no longer suggests cards for the presentation
   (`design desk agenda` is gone; [desk.md](docs/desk.md) → The presentation). A card's old
   `call_suggestion` and `call_dismissed` stay in the store, unread; no data change.

## 1.81.1 — 2026-11-11

**Upgrade:**
1. Republish the Desk page ([desk.md](docs/desk.md) → Publishing the page): an option's Why it
   looks like this is a folded section under its buttons, naming its decisions. No server restart, no data change.

## 1.81.0 — 2026-11-11

**Upgrade:**
1. Restart the Desk server (`rc-service --user design-desk-server restart`) and republish the page
   ([desk.md](docs/desk.md) → Publishing the page): a person's row on People folds open to what
   they did on the Desk. No state format changes.

## 1.80.0 — 2026-11-11

**Upgrade:**
1. Restart the Desk server (`rc-service --user design-desk-server restart`). A vote in Slack
   opened from now on shows its tally in its opening message, edited at each sync and at close
   (`slack-polls` → The tally); one opened earlier gets none.

## 1.79.4 — 2026-11-11

**Upgrade:**
1. Republish the Desk page ([desk.md](docs/desk.md) → Publishing the page). No server restart, no data change.

## 1.79.3 — 2026-11-11

**Upgrade:**
1. Republish the Desk page ([desk.md](docs/desk.md) → Publishing the page). No server restart, no data change.

## 1.79.2 — 2026-11-11

**Upgrade:**
1. Republish the page ([desk.md](docs/desk.md) → Publishing the page). Nothing else: the open
   item in the list on the left is grey, like the active tab in the menu.

## 1.79.1 — 2026-11-11

**Upgrade:**
1. Restart the Desk server (`rc-service --user design-desk-server restart`) and republish the page
   ([desk.md](docs/desk.md) → Publishing the page).

## 1.79.0 — 2026-11-11

**Upgrade:**
1. Restart the Desk server (`rc-service --user design-desk-server restart`): a ping names
   its conversation.
2. Republish the page ([desk.md](docs/desk.md) → Publishing the page): each conversation's
   ping runs in a platform session of its own, where the platform offers `sendPrompt`'s
   `conversation` option.

## 1.78.2 — 2026-11-10

**Upgrade:**
1. Republish the page ([desk.md](docs/desk.md) → Publishing the page). Nothing else: How it works
   draws a request in its five stages, With developers included.

## 1.78.1 — 2026-11-10

**Upgrade:**
Nothing — `scripts/verify-onboarding.sh` is re-read per run. Its `gitignore` check now skips the
comment lines above `/*`, and `changes_rows` accepts the `open` status `ledger.sh open` writes.

## 1.78.0 — 2026-11-10

**Upgrade:**
1. Restart the Desk server (`rc-service --user design-desk-server restart`) and republish the page
   ([desk.md](docs/desk.md) → Publishing the page). On its first start the server gives each Figma
   comparison and each design sent to developers its own number (`F-n`, `G-n`); nothing else to run.
2. Nothing to rename: items made before keep their numbers (`C-n`, inbox `I-n`, votes `P-n`, councils
   `S-n`) and their links work. New items take their kind's letter ([desk.md](docs/desk.md) → Links to
   an item); a new prototype's branch and Environment take the card's number in lower case (`r12`).

## 1.77.3 — 2026-11-10

**Upgrade:**
1. Restart the Desk server (`rc-service --user design-desk-server restart`). Nothing else: a Slack
   vote synced before keeps the time of its last sync from now on.

## 1.77.2 — 2026-11-10

**Upgrade:**
1. Restart the Desk server (`rc-service --user design-desk-server restart`) and republish the page
   ([desk.md](docs/desk.md) → Publishing the page). Nothing else: a design built before this hides
   an empty Show hotspots or Show notes switch on the Desk too.

## 1.77.1 — 2026-11-10

**Upgrade:**
1. Restart the Desk server (`rc-service --user design-desk-server restart`) and republish the page
   ([desk.md](docs/desk.md) → Publishing the page).
2. Nothing else to run for Slack votes: the next vote posts one message per option (picture and words)
   with 👍 and 👎 only. On a vote already open, a ⚠️ reaction no longer counts; a concern is a reply
   in the option's thread, relayed as a comment (`slack-polls` → Sync).

## 1.77.0 — 2026-11-10

**Upgrade:**
1. Restart the Desk server (`rc-service --user design-desk-server restart`) and republish the page
   ([desk.md](docs/desk.md) → Publishing the page).
2. Nothing else to run: change cards judged `fyi` now show as Auto handled. With `ci_gate: enabled`,
   the next inbox run sets Design Desk's check on every judged open PR that has none yet,
   PRs that build a Desk design included ([watch.md](docs/watch.md) → CI gate).
3. Nothing for the comment route: a request made from a change whose pull request is still open
   now waits for Send to developers, which offers a comment on that pull request
   ([handoff.md](docs/handoff.md) → Review before it goes).
4. **Operator-only, optional:** make the `design-desk` status a required check on the product's
   default branch, so nothing with UI merges until the Desk passes it.

## 1.76.0 — 2026-11-10

**Upgrade:**
1. Restart the Desk server (`rc-service --user design-desk-server restart`) and republish the page
   ([desk.md](docs/desk.md) → Publishing the page). Nothing else: a card gets `vote_ended` only when
   a person ends a vote ([desk.md](docs/desk.md) → Team feedback).

## 1.75.3 — 2026-11-10

**Upgrade:**
1. Republish the page ([desk.md](docs/desk.md) → Publishing the page).

## 1.75.2 — 2026-11-10

**Upgrade:**
1. Republish the page ([desk.md](docs/desk.md) → Publishing the page).

## 1.75.1 — 2026-11-09

**Upgrade:**
1. Republish the page ([desk.md](docs/desk.md) → Publishing the page). Nothing else.

## 1.75.0 — 2026-11-09

**Upgrade:**
1. Restart the Desk server (`rc-service --user design-desk-server restart`) and republish the page
   ([desk.md](docs/desk.md) → Publishing the page).
2. Nothing else: the watch writes `work/.watch-cursor` itself after its next pass that leaves
   nothing behind, and docs and scripts are read per run. From here on a migration reads
   `bash "$HOME/scripts/upgrade-steps.sh"` ([persistence.md](docs/persistence.md) → Definition version & upgrade).

## 1.74.0 — 2026-11-09

**Upgrade:**
1. Restart the Desk server (`rc-service --user design-desk-server restart`) and republish the page
   ([desk.md](docs/desk.md) → Publishing the page).

## 1.73.2 — 2026-11-09

**Upgrade:**
Nothing — docs, skills and `scripts/preflight.sh` are re-read per run.

## 1.73.1 — 2026-11-09

**Upgrade:**
1. Republish the page ([desk.md](docs/desk.md) → Publishing the page).

## 1.73.0 — 2026-11-09

**Upgrade:**
1. Restart the Desk server (`rc-service --user design-desk-server restart`) and republish the page
   ([desk.md](docs/desk.md) → Publishing the page).
2. Add `- ci_gate: disabled` to `work/CONFIG.md` with `design config write`; ask the operator
   whether to turn it on ([watch.md](docs/watch.md) → CI gate). Once on, the inbox run also
   judges the open cards already on the Desk (`ci_due` entries `G-<card>`); nothing to do by
   hand. `change_auto_handled_days` (14) needs no line.
3. Run `bash "$HOME/scripts/verify-onboarding.sh" --config` and apply each `FAIL` line's `fix:`.
4. The kit's description changed: no schedule changes.

## 1.72.0 — 2026-11-09

**Upgrade:**
1. Republish the page ([desk.md](docs/desk.md) → Publishing the page).

## 1.71.4 — 2026-11-09

**Upgrade:**
1. Republish the page ([desk.md](docs/desk.md) → Publishing the page).

## 1.71.3 — 2026-11-09

**Upgrade:**
1. Republish the page ([desk.md](docs/desk.md) → Publishing the page).

## 1.71.2 — 2026-11-09

**Upgrade:**
1. Republish the page ([desk.md](docs/desk.md) → Publishing the page).

## 1.71.1 — 2026-11-09

**Upgrade:**
Nothing — `scripts/preflight.sh` is read per run.

## 1.71.0 — 2026-11-09

**Upgrade:**
1. Restart the Desk server (`rc-service --user design-desk-server restart`): a triage keeps
   its `build` list.
2. Republish the page ([desk.md](docs/desk.md) → Publishing the page).
3. Nothing for designs already built: designs built from now on keep a note for the team in
   `data-design-note`, shown by the review bar's Show notes switch.

## 1.70.2 — 2026-11-09

**Upgrade:**
1. Republish the page ([desk.md](docs/desk.md) → Publishing the page).

## 1.70.1 — 2026-11-09

**Upgrade:**
1. Restart the Desk server (`rc-service --user design-desk-server restart`): only a lead
   developer or an admin picks or moves For Designers / For Developers.
2. Republish the page ([desk.md](docs/desk.md) → Publishing the page).

## 1.70.0 — 2026-11-09

**Upgrade:**
Nothing — `~/bin/design` runs the toolkit from the checkout, so the stricter guard applies once
the change is pulled ([boundary.md](docs/boundary.md) → The guard). A prototype it now refuses
goes the usual way: rewrite an accident, or take the part out as `needs-developer`.

## 1.69.0 — 2026-11-09

**Upgrade:**
1. Add `- qa_bot:` to `work/CONFIG.md` when missing (`design config write`,
   [docs/config.md](docs/config.md)). **Operator-only:** give the Quality Inspector's Slack user
   id; until then its findings are read as people's bug reports.
2. Run `bash "$HOME/scripts/verify-onboarding.sh" --live` and apply each `FAIL` line's `fix:`.
   **Operator-only:** a backup repository that is not private is made private, with access
   for the operator only ([docs/desk.md](docs/desk.md) → Private asks).
3. List to the operator every skill a product profile brought (`design skill --repo <repo>`:
   each one not confirmed is a line in `notes`). **Operator-only:** confirm each; write its
   `## Skills` row with the `| source |` pin ([docs/actions.md](docs/actions.md) → Another
   skill for an action). Until then `design skill` gives the action to the bundled skill.
4. Rewrite and republish the agent manifest (new trust rules, [docs/manifest.md](docs/manifest.md)).
5. Restart the Desk server (`rc-service --user design-desk-server restart`): the store refuses a
   spec sent, or a hand-off, on a request from Slack until a person's Send to developers.

## 1.68.0 — 2026-11-09

**Upgrade:**
1. Run `bash "$HOME/scripts/install-toolkit.sh"`: packages install by `npm ci --ignore-scripts`
   alone (a `FAIL packages` line means `toolkit/package-lock.json` drifted; report it), then
   `design doctor`.
2. `rm -rf /tmp/design-desk`: build scratch now lives in a private per-user folder.
3. A repo build whose CSS or components import a package its lockfile names no version of now
   fails instead of installing `latest`; a fork's pull request gets no prototype from its head
   and no `pr<n>` screens instance ([requests.md](docs/requests.md) → Adjusting a developer's UI).
4. Stopgaps (record in `work/LESSONS.md`): repository code (component bundles, Tailwind
   configs) runs in a child node with only `PATH` in its env, but can still read files on disk;
   Chromium falls back to `--no-sandbox` when its sandbox cannot start. The fix for both is an
   OS sandbox in the agent image.
5. **Operator-only:** limit the agent's GitHub identity to `design-desk/*` branches with a
   ruleset or a fine-grained token; the pre-push hook is a local guard only
   ([prototype.md](docs/prototype.md) → Push). It accepts the repository only over `https://`
   or ssh: a `prototype_remote` push over another scheme now fails.
6. A `backup failed: … is not this user's own` line: something else holds the backup clone's
   or lock's name in `/dev/shm`; remove it and run the persist again
   ([persistence.md](docs/persistence.md) → Backup & restore).

## 1.67.0 — 2026-11-09

**Upgrade:**
1. Restart the Desk server (`rc-service --user design-desk-server restart`), then republish
   the page ([desk.md](docs/desk.md) → Publishing the page).
2. Decisions from a pull request, issue, commit or architecture page now wait for a designer's
   approval, whoever wrote them; the decisions page publishes only approved ones. Tell the
   operator in the chat UI that the Not approved filter may list some again.
3. A decision's role comes from the roster, except where the Desk saw it said (the Desk, an
   approval, chat, a call): one from Slack no longer keeps a role its message claims.
4. `design desk github-sync` and the watch gate read only the watched `repos`; a card's link
   to any other repository keeps no preview (`skipped`). Tell the operator in the chat UI.
5. Past 2 GiB of pictures and pages every upload is refused, the agent's own too; deleting a
   closed request frees room.

Each conversation on a card says what its reader may do in it (`may`), so the page shows
Reply, Answer, Mark done and Reopen only to who may use them; `resolve` (marking someone
else's conversation done) is listed on People.

## 1.66.2 — 2026-11-09

**Upgrade:**
1. Republish the page ([desk.md](docs/desk.md) → Publishing the page).
2. **Operator-only, optional:** to sharpen an element picture drawn before this version, shoot
   that state again per [requests.md](docs/requests.md) → Every state of a part, step 4.

## 1.66.1 — 2026-11-08

**Upgrade:**
1. Republish the page ([desk.md](docs/desk.md) → Publishing the page).

## 1.66.0 — 2026-11-08

**Upgrade:**
1. Restart the Desk server (`rc-service --user design-desk-server restart`): research links
   are checked (issues, pull requests, Desk numbers, Markdown pages with their section and
   excerpt; no code files), and a ref whose last 3 reads failed no longer opens a watch run.
2. Republish the page ([desk.md](docs/desk.md) → Publishing the page).
3. Run `design desk github-sync` once, so the issues and pull requests that research already
   cites show in their previews.

## 1.65.3 — 2026-11-08

**Upgrade:**
1. Republish the page ([desk.md](docs/desk.md) → Publishing the page).

## 1.65.2 — 2026-11-08

**Upgrade:**
1. Republish the page ([desk.md](docs/desk.md) → Publishing the page).

## 1.65.1 — 2026-11-07

**Upgrade:**
1. Republish the page ([desk.md](docs/desk.md) → Publishing the page).

## 1.65.0 — 2026-11-07

**Upgrade:**
1. Restart the Desk server (`rc-service --user design-desk-server restart`), then republish
   the page ([desk.md](docs/desk.md) → Publishing the page).

## 1.64.0 — 2026-11-07

**Upgrade:**
1. Restart the Desk server (`rc-service --user design-desk-server restart`), then republish
   the page ([desk.md](docs/desk.md) → Publishing the page).

## 1.63.1 — 2026-11-07

**Upgrade:**
Nothing — scripts are re-read per run. The next issues run renders the decisions page again
with the stricter redaction and publishes it if it changed.

## 1.63.0 — 2026-11-07

**Upgrade:**
1. Restart the Desk server (`rc-service --user design-desk-server restart`), then republish
   the page ([desk.md](docs/desk.md) → Publishing the page).
2. Once, for each `handed-off` request without `dev_summary`, write one per
   [handoff.md](docs/handoff.md) step 7 alone (not step 8: its decision is recorded).

## 1.62.0 — 2026-11-07

**Upgrade:**
1. Restart the Desk server (`rc-service --user design-desk-server restart`), then republish
   the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
   ([docs/desk.md](docs/desk.md) → **Publishing the page**). The store adds `noted` on its
   own; the bell's existing `seen` still counts as read.

## 1.61.2 — 2026-11-07

**Upgrade:**
1. Republish the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
   ([docs/desk.md](docs/desk.md) → **Publishing the page**). Nothing to migrate.

## 1.61.1 — 2026-11-07

**Upgrade:**
Nothing — scripts are re-read per run.

## 1.61.0 — 2026-11-07

**Upgrade:**
1. Restart the Desk server (`rc-service --user design-desk-server restart`), then republish
   the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
   ([docs/desk.md](docs/desk.md) → **Publishing the page**). The bell reads what the store
   already keeps; the store adds `seen` on its own.
2. The Figma switch in each person's menu is now off until they turn it on: a person who never
   chose sees no Differences page and no box of differences from Figma. Nothing to migrate.

## 1.60.0 — 2026-11-06

**Upgrade:**
1. Restart the Desk server (`rc-service --user design-desk-server restart`), then republish
   the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
   ([docs/desk.md](docs/desk.md) → **Publishing the page**). The store keeps `figma_check` on
   items and the Figma switch per person.
2. Only with `figma: enabled`: Figma's REST API now reads frames and compares the product with
   them (Product → Differences). Differences need the token even where the Figma MCP server
   works: the MCP server alone imports and sends layers back, the token alone imports and
   shows Differences, both do all of it (the `figma` skill → The connection). Ask the owner to
   add a read-only Figma personal access token as a Custom Header connection `X-Figma-Token`
   for `api.figma.com`, from an account with a Dev or Full seat, and to allow `api.figma.com`
   and Figma's image host (today `figma-alpha-api.s3.us-west-2.amazonaws.com`; `design figma
   render` names it if refused) in the egress. Check it with `design figma frames <a file
   link>`. Nothing to do with `figma: disabled`.

## 1.59.0 — 2026-11-06

**Upgrade:**
1. The role `lead` is now `admin`. Rewrite each `lead` row of `## Desk people` and a `lead` in
   `prototype_requesters` as `admin` with `design config write` (a `lead` left there still
   reads as `admin`, so nothing breaks meanwhile).
2. A PM now may do all a lead developer may, and close, reopen and delete requests and build
   live prototypes. `prototype_requesters` defaults to `designer, pm, admin`: where the key
   is set, ask the operator whether to add `pm` (`design config write`). A designer now also
   moves a request between For Developers and For Designers.
3. Republish the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
   ([docs/desk.md](docs/desk.md) → **Publishing the page**), and restart the Desk server
   (`rc-service --user design-desk-server restart`): roles stored as `lead` on votes and
   decisions read as `admin` from then on.

## 1.58.1 — 2026-11-06

**Upgrade:**
1. `decisions_page` takes `dam`, like `agent_manifest` (the page is DAM's public artifact);
   `public`, the 1.58.0 spelling, still reads as `dam`. If `work/CONFIG.md` has
   `decisions_page: public`, rewrite it: `design config write decisions_page dam`.
2. Run `bash "$HOME/scripts/verify-onboarding.sh" --config`.

## 1.58.0 — 2026-11-06

**Upgrade:**
1. Offer the operator the decisions page: `- decisions_page: public` in `work/CONFIG.md`
   (`design config write`) publishes every decision on the Desk, without names, as one public
   text page for coding agents ([docs/decisions-page.md](docs/decisions-page.md)); the key
   missing is `off`. The daily issues run publishes it, its schedule stays as it is.
2. Run `bash "$HOME/scripts/verify-onboarding.sh" --config`, then rewrite and republish the
   agent manifest ([docs/manifest.md](docs/manifest.md) → **Write, check, publish**): it lists
   the page and its `design-decisions` contract once published.

## 1.57.3 — 2026-11-06

**Upgrade:**
Nothing — the docs are re-read per run.

## 1.57.2 — 2026-11-06

**Upgrade:**
Republish the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
([docs/desk.md](docs/desk.md) → **Publishing the page**), and restart the Desk server
(`rc-service --user design-desk-server restart`): a change card's section holds at most
280 characters. Cards written before keep their text until the next watch run rewrites them.

## 1.57.1 — 2026-11-06

**Upgrade:**
Republish the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
([docs/desk.md](docs/desk.md) → **Publishing the page**).

## 1.57.0 — 2026-11-06

**Upgrade:**
1. Restart the Desk server (`rc-service --user design-desk-server restart`): a person's row in
   `## Desk people` may list several addresses.
2. Republish the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
   ([docs/desk.md](docs/desk.md) → **Publishing the page**).
3. **Operator-only**, optional: tell the operator that a row of `## Desk people` may list a
   person's other addresses in its `email` cell, separated by a comma (such as the one Slack
   knows them by), and a third column `| name |` shows names instead of addresses. Never add
   an address or a name yourself: a wrong one gives that row's role to another person.

## 1.56.0 — 2026-11-06

**Upgrade:**
1. Restart the Desk server (`rc-service --user design-desk-server restart`): the store keeps a
   card's `decision_check`, queues `decision-check` items, refuses a build against a decision in
   force without a confirmation, and takes a designer's approval of a decision.
2. Republish the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
   ([docs/desk.md](docs/desk.md) → **Publishing the page**).

## 1.55.0 — 2026-11-06

**Upgrade:**
1. Restart the Desk server (`rc-service --user design-desk-server restart`): it takes a
   person's edit, changes and send of the developer spec.
2. Republish the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
   ([docs/desk.md](docs/desk.md) → **Publishing the page**).
3. Optional: `- spec_review: disabled` in `work/CONFIG.md` keeps the old way, the spec going
   out on its own. A spec already sent stays as it is.

## 1.53.0 — 2026-11-06

**Upgrade:**
1. Restart the Desk server (`rc-service --user design-desk-server restart`): the store
   accepts the picture sources `issue` and `sketch`.
2. Republish the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
   ([docs/desk.md](docs/desk.md) → **Publishing the page**).

## 1.52.1 — 2026-11-06

**Upgrade:**
Nothing — scripts are re-read per run.

## 1.52.0 — 2026-11-06

**Upgrade:**
Republish the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
([docs/desk.md](docs/desk.md) → **Publishing the page**), and restart the Desk server
(`rc-service --user design-desk-server restart`): it adds a decision and deletes a request. The page
looks the same everywhere: the Presentation's rows carry the state dot and red ! of every list,
a screen's, an element's and a decision's page open with the status box (their buttons in it), an
issue's GitHub link is a pill as a change's PR is, a request's page no longer has a
Needs a developer label under its title (its steps name it), Send to Slack… shows only at Team
feedback, a request with parts a design change cannot do and no live prototype to build has the
next step Contact a developer (it opens those parts, with a question for a developer to copy), a decision's page drops its labels and its empty headings and names a decision it
refers to by number and the start of its text, Product → Decisions is one list with
**+ Add** (a designer or a lead records a decision with up to two pictures, `POST /api/decisions`),
a decision's box names who decided it and where, each role has an icon by a person's name (the
header, People, decisions), a closed request can be deleted from its ⋯ menu
(`DELETE /api/cards/<id>`), a click on a value in a row's source line filters its list by it
(a Filtered by bar with ×), only Slack and GitHub show a source icon, and colours and type sizes come from the
page's tokens. Nothing else to do.

## 1.51.0 — 2026-11-06

**Upgrade:**
Restart the Desk server (`rc-service --user design-desk-server restart`), then republish the
Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
([docs/desk.md](docs/desk.md) → **Publishing the page**). A card in any list but the Presentation that goes against a
decision in force shows a red ! under its state dot that unfolds into `Goes against D-<n>`
(`GET /api/cards` adds `against`, the decisions' numbers; `GET /api/decisions` adds each
conflict's `status`). Product's Screens, Elements, Decisions and History rows look like the other
lists: a state dot and a `created:`/`decided:` `from:` `by:` line, in place of the summary and the
chips. A folded request text or From Design Desk keeps two whole lines and half of the third,
not counting a heading; the private ask's placeholder is in the smaller meta size. Nothing else to do.

## 1.50.0 — 2026-11-05

**Upgrade:**
Restart the Desk server (`rc-service --user design-desk-server restart`), then republish the
Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
([docs/desk.md](docs/desk.md) → **Publishing the page**). Requests has two tabs, **For
Designers** and **For Developers** (the former small change: `size.small`, unchanged in the
data); New request has a switch for it, For Designers by default (`POST /api/requests
{audience}`). A request filed by the agent takes `audience`; without it, one with a Slack
`origin` is For Developers and any other For Designers — the `intake-slack` skill now sets it.
Requests filed before this version keep their tab (no `size`: For Designers). An item's title
in a list is bold until the person first opens it (`POST /api/cards/<id>/read`, the list's
`read`, a new `reads` table the store adds by itself); every item already on the Desk starts
unread for everyone. The private ask stays over the design workspace and asks about the part
picked there; a part with states drawn offers **See every state**, to look through them. In
both modes a request's state in the list is a dot in the row's top-right corner, as large as the
dot on its page, pulsing while Design Desk works; pointing at the dot unfolds the label over the title. A row's provenance
starts with `created:` Today, Yesterday or the date; with no person behind it, `by:` names the run
(hourly check, daily issue read), and a change from today has no New today chip. PR Changes filters are
**Open** (the default) and **Handled**, with no All and no Not seen yet; a change has no Got it
button any more: opening it is what marks it read. A change's and an issue's row show their GitHub
state as the same corner dot: a PR Draft, Open or Merged, an issue Open or Designed. The watch
pre-flight now puts `draft` on each due pull request, and a change card keeps it in
`source.draft` ([docs/watch.md](docs/watch.md) step 7); cards written before stay Open until their
next update. Every row in every list is its title and one line under it, with no chips; an issue's line
ends with where it is planned (`in: This sprint`). Requests filter by **Unread**, **Open**, **Ready** and
**Closed** (Ready: options drawn, a Slack vote ended, or a live prototype up; the list adds `voting` and
`voted`), and the presentation tab is **For presentation**. Issues filter by **All** (first and the default,
designed issues included), This sprint, Next sprint, Assigned and For design; there is no Designed filter. A change's and an issue's page show a status box like a request's
(an issue's says `This sprint`); an issue keeps **Design this** there and **Draw it** under How it
could look. Unread keeps an item just opened until the filter or tab changes. A designer marks an issue
**Handled** (it leaves the other lists for its own filter, and the issues pre-flight no longer draws it). The menu's counts are only what is
still open: PR Changes the changes not handled, Issues the issues neither handled nor designed. A request with a live prototype has **Open the
prototype** as the next step in its step pill, with the demo account on the state's line. The presentation's list and page follow the other pages' style.

## 1.49.0 — 2026-11-05

**Upgrade:**
Republish the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
([docs/desk.md](docs/desk.md) → **Publishing the page**). The Changes tab is named **PR
Changes**. Folds slide by a script in every browser instead of jumping. In simple mode an
option's design (the mockup) starts folded and All elements open, also after switching the mode;
every request in the list shows its state as a dot left of its title in a colour of its own;
nothing says Needs a designer or Needs a developer. A folded request keeps two whole lines. A
row's provenance reads `from: … by: … based on: …`, with an icon for Slack and the Desk. No
server or data change.

## 1.48.0 — 2026-11-05

**Upgrade:**
Restart the Desk server (`rc-service --user design-desk-server restart`), then republish the
Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
([docs/desk.md](docs/desk.md) → **Publishing the page**). A **Simple mode** switch in the menu
under a person's name hides Issues, Product, People, the presentation, Build a live
prototype and the Why it looks like this strip under an option (the design workspace keeps it),
starts an option's design folded and shows a request's state in the list as a dot that unfolds
its words on hover, and offers no rename of a request; links to what it hides, such as a decision named in a request, still open it. The
Desk keeps each person's choice (`POST /api/prefs {simple}`, `simple` in `GET /api/me`); with
none, a viewer starts in simple mode and every other role in full mode. `POST /api/prefs` now
changes only the keys it is sent. In every mode dialogs, menus, folds, the private ask, a newly
opened item and toasts animate, unless the system asks for less motion ([docs/desk.md](docs/desk.md) → **Motion**). No data change.

## 1.47.0 — 2026-11-05

**Upgrade:**
Restart the Desk server (`rc-service --user design-desk-server restart`), then republish the
Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
([docs/desk.md](docs/desk.md) → **Publishing the page**). No option is the winner any more:
Select as the winner and `POST /api/cards/<id>/chosen` are gone, a card's old `chosen` is
ignored, and Approve, Build a live prototype and Add to presentation each ask which option,
none picked ahead ([docs/desk.md](docs/desk.md)); a build item without a note asks which option
([docs/prototype.md](docs/prototype.md) step 3). Share in Slack and Send designs to Slack are one
**Send to Slack…** whose dialog sends the designs or asks for a vote; the items are as before
(`slack-share`, `slack-send`). Close… and Decide and close… are one **Close…** whose dialog
just closes or closes with a decision. Ask the team for feedback sits in the request's step pill,
whose **Step n/m** alone opens the steps. All elements sit above the option's design, twice as
large; Open in the design workspace is the request's main button. A request's text and From
Design Desk show whole on a person's first visit, folded after (`desk-seen-requests` in the
browser). People vote 👍, 👎 or ⚠ and only at the Team feedback step; a vote's kind may now be
`dislike` (the Desk's own and a Slack 👎, [`slack-polls`](.agents/skills/slack-polls/SKILL.md)
adds 👎 to its legend and counts it). Ask the team for feedback reads **Ask for feedback**, and
Close… shows a cross. An element whose every state is drawn for the option's latest version
says so in its dialog instead of a button to draw them again. The user stories sit under the
option's design as cards side by side, in a section that folds like the others (folded at first), with no switch of their own and no second picture of it: a story pressed plays
in the design above, the pointer going through its `parts` in their order
([docs/requests.md](docs/requests.md) → User stories). Send to Slack… opens on Ask for a vote,
which closes in 1, 5 or 24 hours (24 picked). While a story plays, a bar at the bottom of the window pauses,
resumes or stops it, and only the design scrolls, never the Desk. A played story's numbered frames show only while
the design's Show hotspots switch is on. A request at `feedback` reads **Team feedback**, as its
step does, not Options ready.
The review bar's switch that outlines hotspots starts on in designs built from now on (a design
built before keeps its old bar, switch off), so a played story shows its numbered frames from the
start; the Desk's previews of a part hide the outline with the bar (from #68, closed). The switch is
renamed **Show hotspots** (was Clickable) in designs built from now on. The step pill always offers the
move to the next step after a grey "Next:" — Draw design options, Ask for feedback, Build a live
prototype, Try again; Approve, Close and ⋯ stay in the row, and any other action moves under ⋯. Votes from Slack count 👎 too, and every text that names the votes
says 👍, 👎 and ⚠. A request no longer shows its "Asked for: N options" line. On the Desk a design's review bar
leaves out its title (the option tab names it) and the product's own style line (`Style:
<repo>@<commit>`); a fallback style keeps its line. The bar stays one row, its screens centred in it and scrolling
sideways when the design is narrow. A request's text is only the asker's words: the store keeps no
`goal` or `steps` for an idea (a bug report and Design Desk's own proposal keep theirs), the page
shows an idea's problem and how they picture it only, so a goal written for an idea before is no
longer shown, and the `intake-slack` skill copies a Slack message as it is, filling nothing in. The option's three sections — All elements, its design (headed
Wireframe, Mockup, From Figma or Pictures) and User stories — share one heading with a count and a
half-line hint, and each folds with +/− (elements and the design open at first, the stories
folded); playing a story opens a folded design first. A story's card says why the option falls short of it (its
`how`): amber when it meets part of it, red when not at all, nothing when it meets it; the
verdict's words and the panel under the cards are gone, its ✓ ◐ ○ stays. From Design Desk shows without a box: a
heading per part, and what folds as a quiet line with its count in a grey pill. Your name at the
top opens a menu as wide as it, with How it works and day or night mode (the ? and ☾ buttons are
gone); each tab's help draws its own flow from How it works (Requests the request's, Changes a
shipped change's, Issues an issue's). The line under Questions and comments is gone: Ask Design Desk and
Only comment (was Comment for the team) say on hover what happens and that everyone on the Desk sees it. A request's page fills the pane: no part of
it stops at the reading width while others run on.

## 1.46.0 — 2026-11-05

**Upgrade:**
Restart the Desk server (`rc-service --user design-desk-server restart`), then republish the
Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
([docs/desk.md](docs/desk.md) → **Publishing the page**). A request's card names only the
skills switched on for its options, by their names. A request's text is the asker's own words
([docs/requests.md](docs/requests.md) → The three ways work arrives); Design this issue no
longer fills it in with the issue's needs. Requests filed before keep their text. Send designs
to Slack ticks the options to send; its note's `variants` is `"all"` or a list of option ids
([`slack-polls`](.agents/skills/slack-polls/SKILL.md) → Send). Every button that opens a dialog
starts its tooltip with "[Opens a dialog]". A request's first step is called Filed. A request
that asked for no options shows Design options with **+ New option** once triaged, and New
option can add a person's own pictures as an option with nothing drawn (`fidelity: picture`,
[docs/requests.md](docs/requests.md) → Variants). A comment from the design workspace names its
option; a card's "from" names the card it came from by kind and number; a link's preview shows
each issue or pull request once, a pull request's comments not at all, and an issue's only
those the watch run marks as about the design (`design desk github-mark`,
[docs/watch.md](docs/watch.md) → Comments on GitHub); comments kept before show once marked.
In Screens, each stage keeps its column: an After with no Before sits under the other Afters.
A request's author, a designer or a lead can rename it (a small ✎ right after its title, shown on
hover; the copy-link button stays as it is); a run's upsert keeps that name.

## 1.45.0 — 2026-11-05

**Upgrade:**
Restart the Desk server (`rc-service --user design-desk-server restart`), then republish the
Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
([docs/desk.md](docs/desk.md) → **Publishing the page**). An option now lists its elements
(`elements`, [docs/requests.md](docs/requests.md) → The option's elements), shown under it as
All elements with their states in a dialog; options drawn before list the parts their states
draw. An approved design's elements go to Product → Elements on **Add to the design catalog**,
and the watch run compares a shipped change with the approved design it builds
([docs/watch.md](docs/watch.md) step 11). An answer to a worked-in note may carry `warns`
(`design desk answer … --warns`): what the note goes against, shown as a box under the answer.
New fields are optional; no state to migrate, no config change.

## 1.44.0 — 2026-11-05

**Upgrade:**
Republish the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
([docs/desk.md](docs/desk.md) → **Publishing the page**). A folded box now stays folded when
the page draws again, for example on another design tab. Every list on the left shows the
newest item first. A request's steps name its triage verdict; a verdict other than design is
also a label beside its title, and what a design change cannot do folds under the status. The
"Design only" label, the "What can be done" section and the label on "What's already known"
are gone. No server restart, no data change.

## 1.43.3 — 2026-11-05

**Upgrade:**
Republish the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
([docs/desk.md](docs/desk.md) → **Publishing the page**). How it works draws how a request, an
issue and a shipped pull request move. No server restart, no data change.

## 1.43.2 — 2026-11-05

**Upgrade:**
Republish the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
([docs/desk.md](docs/desk.md) → **Publishing the page**). The list is white and the page
lighter, as on the team's design; a list card's second line is grey. In a list, an issue's or
a pull request's preview shows on its link alone and a label's line on the label alone, not
over the whole card. A request's open steps close on a click outside them. No server restart, no data change.

## 1.43.1 — 2026-11-05

**Upgrade:**
Restart the Desk server (`rc-service --user design-desk-server restart`): it refuses a new or
redrawn state of a design option that it would store with neither a picture of the part
(`shot`) nor the part's `selector`, so the Design catalog can no longer store a state it would
show as a whole page in a small box. A state sent unchanged keeps the `shot` and `selector` it
has; states already stored without either stay as they are. Nothing else changes.

## 1.43.0 — 2026-11-04

**Upgrade:**
Restart the Desk server (`rc-service --user design-desk-server restart`), then republish the
Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
([docs/desk.md](docs/desk.md) → **Publishing the page**). The day and night switch now keeps
each person's choice in `db.json` (`prefs`, added on first load), and a choice a browser
kept before is saved for its person on their next visit. The design workspace gains a
Comments switch (`desk-notes`, browser only). A request filed on the Desk now waits at
`variants` after its options are drawn until a person asks the team for feedback
([docs/desk.md](docs/desk.md) → **Team feedback**); requests already at `feedback` and those
from Slack or chat are unchanged. No config change.

## 1.42.1 — 2026-11-04

**Upgrade:**
Republish the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
([docs/desk.md](docs/desk.md) → **Publishing the page**). Opening another item, decision or
tab now starts at the top of the page instead of where the last one was scrolled to. No
server restart, no data change.

## 1.42.0 — 2026-11-04

**Upgrade:**
Restart the Desk server (`rc-service --user design-desk-server restart`), then republish the
Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
([docs/desk.md](docs/desk.md) → **Publishing the page**). The server's card list now carries
`decided`, so a request closed with a decision shows as decided in the list. Recorded cards
and config need nothing.

## 1.41.0 — 2026-11-04

**Upgrade:**
Write `agent_manifest: dam` to `work/CONFIG.md` unless the operator asked to keep the
manifest local (`off`) ([docs/config.md](docs/config.md)). Create `work/PEERS.md` with the
header in [docs/manifest.md](docs/manifest.md) → **Peers**; add or pin the peers the
operator names there. Run `bash "$HOME/scripts/install-toolkit.sh"` (it adds the
jsonschema venv the manifest gate needs). Write `work/manifest.json`, run `manifest-check.sh stamp` and
`publish`, and publish it per **Write, check, publish**. Then run
`bash "$HOME/scripts/verify-onboarding.sh"`; apply every `FAIL` line's `fix:`.

## 1.40.0 — 2026-11-04

**Upgrade:**
Restart the Desk server (`rc-service --user design-desk-server restart`), then republish the
Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
([docs/desk.md](docs/desk.md) → **Publishing the page**). New on a request: **+ New option**
(an `explore` item with `scope: "add"`) and, in the workspace, **Try 3 ways** on a part (a
`revise` item with `scope: "alternatives"`), and a ✕ on an option's tab that takes it off, all in [docs/requests.md](docs/requests.md) → Variants.
Recorded cards need no change.

## 1.39.3 — 2026-11-04

**Upgrade:**
Republish the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
([docs/desk.md](docs/desk.md) → **Publishing the page**). In the design workspace the design's scrollbar always shows, so pointing at the whole page no longer makes it jump. No server restart, no data change.

## 1.39.2 — 2026-11-04

**Upgrade:**
Republish the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
([docs/desk.md](docs/desk.md) → **Publishing the page**). On a change, "Where else this shows up",
"What a change here touches" and "Earlier decisions about it" start folded. No server restart, no data change.

## 1.39.1 — 2026-11-04

**Upgrade:**
Republish the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
([docs/desk.md](docs/desk.md) → **Publishing the page**). No server restart, no data change.

## 1.39.0 — 2026-11-04

**Upgrade:**
Skills and docs are re-read per run. Slack replies about a request now carry its
card link and a PNG where one exists; with `slack_polls: enabled`, finished options start
their vote in that request's own thread, closing 48 hours later. Republish the Desk page
(`update_artifact` on `desk_artifact` with `desk/page.html`): Share in Slack names that thread.

## 1.38.1 — 2026-11-04

**Upgrade:**
Republish the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
([docs/desk.md](docs/desk.md) → **Publishing the page**).

## 1.38.0 — 2026-11-04

**Upgrade:**
Restart the Desk server (`rc-service --user design-desk-server restart`), then republish the
Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
([docs/desk.md](docs/desk.md) → **Publishing the page**). Recorded threads and cards need no
change; the store's GitHub copy starts empty and the next watch run fills it.

## 1.37.1 — 2026-11-04

**Upgrade:**
Republish the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
([docs/desk.md](docs/desk.md) → **Publishing the page**). Tooltips and previews now show half
a second after the pointer rests on them; an item's or a decision's number in text (`C-11`,
`D-26`) previews it. A request's own text (The request, The report) folds, kept per browser; who sized and who approved a request sit on rows with room between them; Pick as the winner reads Select as the winner; the design options are folder tabs over one panel that holds everything about the picked option; a note's ◎ label previews the element it is about; search lists every item or decision whose number starts as typed (`C-`, `D-1`); in the workspace a note's number on the design shows the note on hover and opens it on a click, the notes' filters are the Desk's segmented control and hide with no notes, and Just comment has its own icon; the note is written inside the Selected box; a change's sections show open; the workspace's options are the same folder tabs on their own row, with the version picker beside the design's tools; a note pin's tooltip shows under the pointer; the picked option tab no longer turns bold; the roles in Add a person read as a table. In a design's review bar, Clickable and Light / Dark sit on the right (designs built from now on). The design catalog folds, and a state with no picture of its part is drawn live from its page, cut to the part by the state's new optional `selector`; a change's "Where else this shows up" is three folding sections, and an earlier decision found in a pull request links to the Desk's own decision. Restart the Desk server (`rc-service --user design-desk-server restart`): it now keeps a state's `selector`.

## 1.37.0 — 2026-11-04

**Upgrade:**
Republish the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
([docs/desk.md](docs/desk.md) → **Publishing the page**). Tooltips show at once in the Desk's
own box; a tab's intro folds again, kept per browser; buttons carry icons; More closes on a
click outside it and holds Mark as small change; beside the list an open item has no back
button; a request's text blocks share one width; the Needs a developer label is gone. Every
GitHub issue or pull request link previews what the Desk knows of it. Product → Decisions
keeps the design side's decisions (designers, PMs, leads) apart from developers', so also
restart the Desk server (`rc-service --user design-desk-server restart`): it now tells the
page whose each decision is, and a decision's `author` may name a `role`. Recorded decisions
need no change. A tab's pages are now tabs and its filters one segmented control; the
Decisions search box is gone: the header's search finds items, decisions and GitHub issue or
pull request numbers.

## 1.36.0 — 2026-11-04

**Upgrade:**
Restart the Desk server (`rc-service --user design-desk-server restart`), then republish the
Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
([docs/desk.md](docs/desk.md) → **Publishing the page**). A request's page shows a **Design
catalog**: each drawn state of a part as a picture of the part alone, with the use case of the
brief it covers. A state takes three optional fields (`shot`, `stories`, `use`); states drawn
before have none and show without a picture until their next redraw. Draw every state is now
only in the design workspace. `design shot --element <selector>` shoots one element; nothing to
install.

## 1.35.0 — 2026-11-04

**Upgrade:**
Restart the Desk server (`rc-service --user design-desk-server restart`), then republish the
Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
([docs/desk.md](docs/desk.md) → **Publishing the page**). Approve can tick **Straight to
implementation**: the handoff puts the coding agent's label, named in its manifest, on the
spec's issue ([docs/handoff.md](docs/handoff.md) step 5).

## 1.34.0 — 2026-11-04

**Upgrade:**
Restart the Desk server (`rc-service --user design-desk-server restart`), then republish the
Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
([docs/desk.md](docs/desk.md) → **Publishing the page**). A design option may now carry
`reasons: [{decision, how, parts}]`: the decisions it follows and the parts each shaped
([docs/requests.md](docs/requests.md) → Variants). The request shows them under its options,
the design workspace tags them on the design (**◆ Why it looks like this**), and a decision's
page lists the options that follow it. Options drawn before have none and need no migration.

## 1.33.0 — 2026-11-04

**Upgrade:**
Restart the Desk server (`rc-service --user design-desk-server restart`), then republish the
Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
([docs/desk.md](docs/desk.md) → **Publishing the page**). An option's tab in the design
workspace now shows only its version; the style and state-count labels are gone. Every button
and label says on hover what it does; a tab's intro moved from under the menu into the empty
pane beside the list and no longer folds, so the server stops keeping that choice: the
`prefs` an older `db.json` holds is ignored and can stay. What Design Desk only suggests for
the presentation is greyed.

## 1.32.1 — 2026-11-03

**Upgrade:**
Restart the Desk server (`rc-service --user design-desk-server restart`). An inbox claim is
now a 15-minute renewable lease instead of a two-hour lock: a session renews it with
`design desk claim I-<n> --session <id> --heartbeat`, and a worklist entry past its lease is
taken over by the next inbox pass ([docs/desk.md](docs/desk.md) → **Claims**). Existing
claims need no migration; an old `claimed_at` becomes stale at the new lease length.

## 1.32.0 — 2026-11-03

**Upgrade:**
Restart the Desk server (`rc-service --user design-desk-server restart`), then republish the
Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
([docs/desk.md](docs/desk.md) → **Publishing the page**). A link to a change or its pull
request now shows a preview on hover, like an issue's; the design workspace fills the whole
page again; a change's labels have their own colours (in progress violet, against a decision
red, a presentation suggestion grey); a sent request's status is the one green box with its More menu; the pictures a person
gave with a request are marked `source: "person"` and show in its brief; a relayed Slack
reply takes `mentions` and shows names instead of `<@U…>` ([docs/desk.md](docs/desk.md) →
**Text from Slack**). Nothing to
migrate.

## 1.31.0 — 2026-11-03

**Upgrade:**
Restart the Desk server (`rc-service --user design-desk-server restart`), then republish
the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
([docs/desk.md](docs/desk.md) → **Publishing the page**). A spec now leaves without open
questions: what it does not settle is asked on the Desk as a form (`--step handoff`) and
answered there before it is sent ([docs/handoff.md](docs/handoff.md) step 4). A spec already
sent keeps its text; nothing to migrate. Every issue, comment or pull request the spec goes
to carries the design's pictures, before and after, attached with `gh … --attach`.
A request sent to developers shows a card linking its issue; that issue, and the one it came
from, leave the Issues page's open lists for **✓ Designed** and are never drawn
([docs/issues.md](docs/issues.md) → On the Desk). Derived from the cards; nothing to migrate.

## 1.30.0 — 2026-11-03

**Upgrade:**
Restart the Desk server (`rc-service --user design-desk-server restart`), then republish
the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
([docs/desk.md](docs/desk.md) → **Publishing the page**). A note Design Desk applies to an
option, and a live prototype's update, now answer with the place before and after
(`design compare --anchor`, `design desk answer|comment --shots`; [docs/requests.md](docs/requests.md)
→ Variants). Older answers have no pictures; nothing to migrate.

## 1.29.0 — 2026-11-03

**Upgrade:**
Restart the Desk server (`rc-service --user design-desk-server restart`), then republish
the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
([docs/desk.md](docs/desk.md) → **Publishing the page**). A designer or developer can now have
one part of an option drawn in every state (**Draw every state**, inbox kind `states`, action
`states`, [docs/requests.md](docs/requests.md) → **Every state of a part**); Build a live
prototype opens a final check and records what goes live on the card (`live_pick`,
[docs/prototype.md](docs/prototype.md) → Build). `live_pick` replaces 1.28.0's `built`: Approve in
a prototype step takes `live_pick`'s option and version (`approved.variant`, `approved.version`),
and the spec is written from them. A card built under 1.28.0 has `built` and no `live_pick`;
its Approve falls back to the option picker. Older cards need nothing. The inbox pre-flight lists
`states` items under `variants_due`, and an upsert of options sends each option and state with
its `version` ([docs/requests.md](docs/requests.md) → Variants).

## 1.28.0 — 2026-11-03

**Upgrade:**
Restart the Desk server (`rc-service --user design-desk-server restart`), then republish
the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
([docs/desk.md](docs/desk.md) → **Publishing the page**). A designer, the lead or a
`lead-developer` now approves a checked request without options, a vote or a live prototype, or
decides and closes it; a decision item without a thread is recorded from its note
([docs/desk.md](docs/desk.md) → **Deciding straight away**). While a prototype is live the
options fold under it and Approve takes the option it was built from (`built`); a prototype
built before this has no `built` and keeps the option picker. The Desk now always opens on Requests;
How it works stays under the question mark.

## 1.27.0 — 2026-11-03

**Upgrade:**
Restart the Desk server (`rc-service --user design-desk-server restart`), then republish
the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
([docs/desk.md](docs/desk.md) → **Publishing the page**). A request's page shows what was
asked, with its pasted screenshots, apart from what Design Desk made; rows on Changes,
Requests and Issues drop their description; a link to an issue shows its preview on hover;
a decision without concepts no longer stops the Decisions list. Pictures pasted into an
older request show under Design Desk's part; nothing to migrate.

## 1.26.0 — 2026-11-03

**Upgrade:**
Restart the Desk server (`rc-service --user design-desk-server restart`), then republish
the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
([docs/desk.md](docs/desk.md) → **Publishing the page**). A `developer` now starts and changes
design options and Product as a designer does; approving, closing, the presentation, marking
handled, the winner and decisions stay a designer's, and live prototypes still follow
`prototype_requesters` ([docs/desk.md](docs/desk.md) → **Roles**). A new roster role,
`lead-developer`, marks a request a small change, which any developer but its author approves
([docs/desk.md](docs/desk.md) → **Small changes**); offer the operator to give it to someone in
`## Desk people`, or a lead asks for it on the Desk's People tab. Request cards gain `size` and `approved`; older cards
need no change.

## 1.25.1 — 2026-11-03

**Upgrade:**
Nothing to do. Only a page test changes: the Desk's poll no longer takes the failure
that the test means for a dialog's send. The Desk itself does not change.

## 1.25.0 — 2026-11-03

**Upgrade:**
Restart the Desk server (`rc-service --user design-desk-server restart`), then republish
the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
([docs/desk.md](docs/desk.md) → **Publishing the page**). New request now asks how many
options to draw and whether to ask questions first (the bundled `grill-me` skill, action
`grill`); a request from an issue shows its user stories ([docs/requests.md](docs/requests.md)).
Older requests have neither and need nothing.

## 1.24.0 — 2026-11-03

**Upgrade:**
Restart the Desk server (`rc-service --user design-desk-server restart`), then republish
the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
([docs/desk.md](docs/desk.md) → **Publishing the page**). The menu leads with Requests, New is
now **Changes**, and Next call is the **Presentation** filter on Requests, where each item is
marked presented ([docs/desk.md](docs/desk.md) → **The presentation**). Older `#call/C-12`
links still open there. No state changes.

## 1.23.0 — 2026-11-03

**Upgrade:**
Restart the Desk server (`rc-service --user design-desk-server restart`), then republish
the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
([docs/desk.md](docs/desk.md) → **Publishing the page**). Recorded decisions upgrade
themselves (in force, their source as `origin`, author not recorded); new ones name who
decided and where ([docs/desk.md](docs/desk.md) → **Decisions**).

## 1.22.1 — 2026-11-03

**Upgrade:**
Restart the Desk server (`rc-service --user design-desk-server restart`): it stops counting a
bot's reaction as a vote. Scripts and skills are read per run; nothing else changes.

## 1.22.0 — 2026-11-03

**Upgrade:**
1. Restart the Desk server (`rc-service --user design-desk-server restart`), then republish
   the Desk page ([docs/desk.md](docs/desk.md) → **Publishing the page**). The Issues page
   lists the current sprint (with its epics' issues), the next sprint, assigned and labelled
   issues; the backlog is gone, and the next issues run archives the cards of issues in no
   bucket ([docs/issues.md](docs/issues.md)).
2. New keys `issue_next_sprint` (`milestone`) and `issue_news_label` (`none`: off — offer it
   to the operator) ([docs/config.md](docs/config.md)). Re-run
   `bash "$HOME/scripts/verify-onboarding.sh" --config`.

## 1.21.0 — 2026-11-03

**Upgrade:**
1. Republish the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
   ([docs/desk.md](docs/desk.md) → **Publishing the page**). The weekly digests move from New
   to **Product → History**, named by the days they cover; earlier ones keep their titles.

## 1.20.0 — 2026-11-03

**Upgrade:**
Republish the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
([docs/desk.md](docs/desk.md) → **Publishing the page**). A request's card is simpler; research
and triage are written per [docs/requests.md](docs/requests.md) from the next request on.

## 1.19.1 — 2026-11-03

**Upgrade:**
Republish the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
([docs/desk.md](docs/desk.md) → **Publishing the page**). The workspace keeps the screen
shown when the person switches options. Designs built from now on get the review bar's
Clickable switch, which outlines only what the design wires; built designs keep theirs.

## 1.19.0 — 2026-11-03

**Upgrade:**
1. Restart the Desk server (`rc-service --user design-desk-server restart`), then republish
   the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
   ([docs/desk.md](docs/desk.md) → **Publishing the page**). Every item shows its number.
2. New key `desk_link` ([docs/config.md](docs/config.md)): unless it is set, write the Desk's
   share link ([docs/desk.md](docs/desk.md) → **Publishing the page**); it stays empty until
   the owner shared the Desk. Messages now carry an item's number and link
   ([docs/desk.md](docs/desk.md) → **Links to an item**).
3. Re-run `bash "$HOME/scripts/verify-onboarding.sh" --config`.

## 1.18.0 — 2026-11-02

**Upgrade:**
Restart the Desk server (`rc-service --user design-desk-server restart`), then republish
the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
([docs/desk.md](docs/desk.md) → **Publishing the page**). The store adds `prefs` by itself.

## 1.17.0 — 2026-11-02

**Upgrade:**
Restart the Desk server (`rc-service --user design-desk-server restart`), then republish
the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
([docs/desk.md](docs/desk.md) → **Publishing the page**). Change `work/CONFIG.md` only with
`design config write` from now on ([docs/config.md](docs/config.md) → **Writing the file**).

## 1.16.0 — 2026-11-02

**Upgrade:**
1. Restart the Desk server (`rc-service --user design-desk-server restart`), then republish
   the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
   ([docs/desk.md](docs/desk.md) → **Publishing the page**). The page gains the **Issues** tab.
2. Create the schedule `design-desk-issues-daily` over MCP exactly as
   [ONBOARDING.md](ONBOARDING.md) Step 5b defines it, unless `list_schedules` has it.
3. New keys `issue_news` (`disabled`), `issue_sprint` (`milestone`), `max_issue_drawings`
   (`5`), [docs/config.md](docs/config.md): offer the operator the Issues page — the planned
   issues that change the screens, each with what the UI will need, a picture of now and a
   sketch ([docs/issues.md](docs/issues.md)); `issue_news: enabled` turns it on.
4. Re-run `bash "$HOME/scripts/verify-onboarding.sh" --config`.

## 1.15.0 — 2026-11-02

**Upgrade:**
Restart the Desk server (`rc-service --user design-desk-server restart`), then republish
the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
([docs/desk.md](docs/desk.md) → **Publishing the page**). New request now asks how the person
pictures it and offers switches for installed skills; new key `request_skills`
([docs/config.md](docs/config.md)), never asked: nothing to add.

## 1.14.1 — 2026-11-02

**Upgrade:**
Republish the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
([docs/desk.md](docs/desk.md) → **Publishing the page**). Until then, the page keeps its
narrow text and list columns on a wide window.

## 1.14.0 — 2026-11-02

**Upgrade:**
1. Restart the Desk server (`rc-service --user design-desk-server restart`), then republish
   the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
   ([docs/desk.md](docs/desk.md) → **Publishing the page**).
2. Add `- slack_send: disabled` to `work/CONFIG.md` when missing, then re-run
   `bash "$HOME/scripts/verify-onboarding.sh"`. Off by default: `enabled` lets designers post
   pictures of a request's options to the Slack channel (**Send designs to Slack**); offer it
   to the operator when a channel is bound, never enable it yourself.

## 1.13.0 — 2026-11-02

**Upgrade:**
Restart the Desk server (`rc-service --user design-desk-server restart`), then republish
the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
([docs/desk.md](docs/desk.md) → **Publishing the page**). A picture now keeps `marks` (from
`design diff`'s new `marks`, [docs/screens.md](docs/screens.md)) and an impact place its
`card`; older cards stay as they are and show no outline.

## 1.12.0 — 2026-11-02

**Upgrade:**
Republish the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
([docs/desk.md](docs/desk.md) → **Publishing the page**). The server is unchanged.

## 1.11.1 — 2026-11-02

**Upgrade:**
Nothing — `~/bin/design` runs the toolkit from the checkout, so the new build check applies
once the change is pulled. A page it now refuses is a source missing one of its two
placeholders (`<!-- design:css -->`, `<!-- design:review-bar -->`), so fix the source, not
the build.

## 1.11.0 — 2026-11-02

**Upgrade:**
Restart the Desk server (`rc-service --user design-desk-server restart`), then republish
the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
([docs/desk.md](docs/desk.md) → **Publishing the page**). A change card's text is now capped and
every section needs `source.label` ([docs/watch.md](docs/watch.md) step 7); older cards stay
as they are. New key `change_due_days` (`21`, [docs/config.md](docs/config.md)): nothing to add.

## 1.10.0 — 2026-11-02

**Upgrade:**
1. Restart the Desk server first: `rc-service --user design-desk-server restart`.
2. Then republish the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
   ([docs/desk.md](docs/desk.md) → **Publishing the page**).

Every row in New and Requests shows where it came from and who started it. Requests filed
before keep what their `origin` already says.

## 1.9.0 — 2026-11-02

**Upgrade:**
1. Restart the Desk server first: `rc-service --user design-desk-server restart`.
2. Then republish the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
   ([docs/desk.md](docs/desk.md) → **Publishing the page**).

Elements and screens start keeping their earlier looks from their next redraw; older ones
come only from *Draw how it looked before* ([docs/catalog.md](docs/catalog.md) → History). No scheduled work is added.

## 1.8.0 — 2026-11-02

**Upgrade:**
1. Restart the Desk server: `rc-service --user design-desk-server restart`.
2. Then republish the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
   ([docs/desk.md](docs/desk.md) → **Publishing the page**).

New and Requests get a **Needs a designer** filter, and New opens on **All**. Change cards
written before this version have no `attention`, so they stay out of that filter.

## 1.7.0 — 2026-11-02

**Upgrade:**
Restart the Desk server (`rc-service --user design-desk-server restart`) and republish the
Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
([docs/desk.md](docs/desk.md) → **Publishing the page**). Add `- slack_council: disabled` and
`- council_sync_min: 30` to `work/CONFIG.md` when missing, then re-run
`bash "$HOME/scripts/verify-onboarding.sh" --config`. Offer the operator `slack_council:
enabled` (needs a bound Slack channel): anyone in a request's Slack thread asks for design
changes and gets each new option or version back there as a before/after picture
([`slack-council`](.agents/skills/slack-council/SKILL.md)). While a thread is open, one inbox
run every `council_sync_min` minutes reads it.

## 1.6.0 — 2026-11-02

**Upgrade:**
1. Restart the Desk server: `rc-service --user design-desk-server restart`.
2. Then republish the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
   ([docs/desk.md](docs/desk.md) → **Publishing the page**).

## 1.5.0 — 2026-11-02

**Upgrade:**
Nothing — docs and the bundled skills are read from the checkout. A design asked for in Slack
now becomes a request on the Desk, and its options go back to the thread (the
`request-intake` action).

## 1.4.0 — 2026-11-02

**Upgrade:**
Restart the Desk server (`rc-service --user design-desk-server restart`), then republish
the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
([docs/desk.md](docs/desk.md) → **Publishing the page**). Designers now add a screen or a
part with **+ Add** in Product; a screen needs `screens: enabled`.

## 1.3.2 — 2026-11-02

**Upgrade:**
Republish the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
([docs/desk.md](docs/desk.md) → **Publishing the page**). Until then, the Requests tab counts only the requests that wait for an answer.

## 1.3.1 — 2026-11-02

**Upgrade:**
1. Restart the Desk server: `rc-service --user design-desk-server restart`.
2. Then republish the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
   ([docs/desk.md](docs/desk.md) → **Publishing the page**).

Both steps are safe to repeat. They cover the Desk server restart and the page republish
of every crossed block ([docs/persistence.md](docs/persistence.md) → **Migration**, step 1).

## 1.3.0 — 2026-11-02

**Upgrade:**
Republish the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
([docs/desk.md](docs/desk.md) → **Publishing the page**), then restart the Desk server
(`rc-service --user design-desk-server restart`). From now on `design desk agenda` only
suggests a card; a designer puts it on the next call. Cards already on it stay.

## 1.2.1 — 2026-11-01

**Upgrade:**
Republish the Desk page: `update_artifact` on `desk_artifact` with `desk/page.html`
([docs/desk.md](docs/desk.md) → **Publishing the page**). Until then, its dialogs send nothing.

## 1.2.0 — 2026-11-01

**Upgrade:**
Nothing — docs are re-read per run. The configuration keys moved from `CLAUDE.md` to
[docs/config.md](docs/config.md); `work/CONFIG.md` does not change.

## 1.1.1 — 2026-11-01

**Upgrade:**
Nothing — the test runner and docs are read from the checkout.

## 1.1.0 — 2026-11-01

**Upgrade:**
Republish the Desk page ([docs/desk.md](docs/desk.md) → **Publishing the page**): its header gains a day / night switch.

## 1.0.1 — 2026-10-31

**Upgrade:**
Nothing — the test runner and docs are read from the checkout.

## 1.0.0 — 2026-10-31

**Upgrade:**
Nothing — initial version; onboarding records it (`work/VERSION`).
