# Runbook: nothing lost (what a page had, and where it is now)

**Owner, 23 Dec 2026:** "whatever content, tabs, button, features … after redesigning it should be visible in one or the
other way … don't remove anything explicitly without asking me." A person forgets things in an app this size, so a
machine lists them. The tool opens every page as the Owner, an Admin and the Crew, at 1280 and 375 px, lists everything a
person can press or read there, and compares two builds.

## Run it: two builds, one table

Needs the local stack (`pnpm db:start`, `pnpm storage:start`). **It resets the local database.**

```bash
scripts/page-inventory.sh <live ref> <new ref> [folder]
```

It checks both out beside this repository, builds them, gives each its own database (its own migrations) and the same
rows, reads every page and writes `<folder>/<live>-to-<new>.md`. About 5 minutes a build, plus a minute to build it. A
build already read is kept: delete `<folder>/<sha>` to read it again.

By hand, against a build that already runs on a prepared database:

```bash
node scripts/page-inventory.mjs rows --out ids.json                 # the rows (after a reset and measure-seed.sql)
node scripts/page-inventory.mjs read --base http://localhost:3201 --source <checkout> --ids ids.json --out live
node scripts/page-inventory.mjs compare --live live --new new --out table.md
```

`--role`, `--width`, `--only '^/today$'` (paths) and `--log yes` narrow a reading and show its progress.

## The table

| Word | It means |
|---|---|
| **GONE** | That role can't find it anywhere any more. It needs the owner's yes before the release. |
| **Moved** | Off its place, but the role still reaches it: on which page, and in how many taps from where it was. |
| **Reworded** | The same address or the same control, in other words. |

- A line that says "in the row that says …" is about **one row**: the page still says it somewhere, but no longer beside
  the rest. That is how "3 open tasks · 1 overdue" turning into one of the two is found while another row still says the
  other.
- "The words are gone; “…” opens the same page": the link is there, the figure it said is not.
- Under the table: what is new, folded.

## What it reads, and how

- **Same rows for both builds** (`rows.mjs`): a task in each state, clients in each state, projects, deliverables late,
  due and undated, each approval group, bookings, leave, claims. Made through the app's own functions.
- **Data never counts.** People, clients, titles, dates, times, amounts and counts become placeholders ("Due <date>",
  "# overdue", "{person}").
- **What is pressed:** only what says itself that it opens something, or what the build's own source proves changes
  nothing but the screen (`openers.mjs` follows every call the button can reach; a server action, a request that writes or
  anything unknown is not proved). Submit buttons and solid commit buttons never. The reading's `notOpened` names what was
  left alone.
- **The lock** (`lock.mjs`): the pages are opened through a small local server that passes on reads only, and in the page
  every other request is stopped before it leaves.
- **Every other kind of address** a page links to is opened as well, once.

## What it does not see

- What a button **does** once pressed for real, and calculations: a wrong number looks like a right one. Table 2 of the
  owner's rule (calculations, order, alerts, permissions) is made by hand.
- Order on the page, colours, sizes, and pictures without words.
- Steps behind a filled form (New project's second step), and a sheet a proved button opens only for one state no row has.
- The signed-out pages, the client's upload page, and pages only one state of the day shows (the Start-day prompt).
- The guide's topics are listed by name; only a few are opened.
