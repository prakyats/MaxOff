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

It checks both out beside this repository, builds them, makes **one database** with the new build's migrations and the
same rows for both, reads every page of each and writes `<folder>/<live>-to-<new>.md`. About a minute to build and ten to
read, per build. Not across midnight in India: "today" would be another day for the second build.

By hand, against builds that already run on a prepared database:

```bash
node scripts/page-inventory.mjs studio --studio studio.json     # an organisation of its own, with its people
node scripts/page-inventory.mjs rows --studio studio.json       # its rows
node scripts/page-inventory.mjs read --studio studio.json --base http://localhost:3201 --source <checkout> --out live
node scripts/page-inventory.mjs compare --live live --new new --out table.md
```

`--role`, `--width`, `--only '^/today$'` (paths) and `--log yes` narrow a reading and show its progress. A page only the new
build has goes to both readings as `--also "/clients/:client/about=owner,admin"`: without it its words are read, but nothing
on it is opened. The rows'
times are set from the moment they are made: read both builds within two hours of it. A reading in which a page answered
with an error ends in red, and is not compared.

**Scenes** (`scenes.mjs`): one set of rows can't show everything, so some pages are read again on another day:
`"before the day starts"` (the Start day question), `"nothing there yet"` (what an empty page says), `"first requests
decided"` and `"only tasks left"` (the Owner's Today lists five requests, the first kinds first), `"only a suggestion left"`
(empty lists beside one that has something). `rows --scene <name>` makes the change, `read --scene <name>` reads its pages
into the same folder.

## The table

| Word | It means |
|---|---|
| **GONE** | That role can't find it anywhere any more. It needs the owner's yes before the release. |
| **Lines gone from a list** | The list is still there, the line about one record is not: whose it was, and where that record still has a line. |
| **Not seen** | The button that opened it is still there, but this reading did not see what it opens now. Look by hand. |
| **Not to be read any more** | A picture, an icon or nothing stands there now; only a screen reader still says the words (a name that became a photo). |
| **Moved** | Off its place, but the role still reaches it: on which page, and in how many taps from where it was. |
| **Reworded** | The same address or the same control, in other words. |
| **Fewer** | A part lists fewer rows before it folds, or says the same words once instead of twice. |
| **Another number** | The words are the same, the count beside them is not, although both builds read the same rows. |

- **Every spot is looked for on its own.** "3 overdue" beside a client and "3 overdue" beside a task are two things. One
  of them going is GONE, with the note "the same words under “…” were there before too".
- A line that says "in the row that says …" is about **one row**: the page still says it somewhere, but no longer beside
  the rest. That is how "3 open tasks · 1 overdue" turning into one of the two is found.
- "The words are gone; “…” opens the same page": the link is there, the figure it said is not.
- "The same words stand in …, perhaps for something else": one or two plain words ("Edit") prove nothing. Look there.
- "As before": the other place had it in the live build too; it went from one of two.
- "(on)" and "(off)": the view, tab or box that is chosen as the page opens, and a button that can't be pressed. A changed
  default shows as reworded.
- Under the table, folded: the guide's texts, what is new, and the buttons of the live build the tool did not open.

## What it reads, and how

- **The same rows for both builds** (`rows.mjs`, `days.mjs`): a task in each state, clients in each state, projects,
  deliverables late, due, sent back and undated, each kind of request, a full team day, claims. Made through the app's own
  functions.
- **Data never counts as words.** People, clients, titles, dates, times, amounts and counts become placeholders
  ("Due <date>", "# overdue", "{person}"). Counts are compared on their own, and so is whose line stands in which list.
- **What is pressed:** only what says itself that it opens something, or what the build's own source proves changes
  nothing but the screen (`openers.mjs` follows every call the button can reach; a server action, a request that writes or
  anything unknown is not proved). Submit buttons and solid commit buttons never. The reading's `notOpened` names what was
  left alone.
- **The lock** (`lock.mjs`): the pages are opened through a small local server that passes on reads only, and in the page
  every other request is stopped before it leaves.
- **Every other kind of address** a page links to is opened as well, once.

## What it does not see

- What a button **does** once pressed for real, and calculations. Table 2 of the owner's rule (calculations, order,
  alerts, permissions) is made by hand.
- Order on the page, colours, sizes, pictures without a name, and what shows only while the mouse is over something.
- Steps behind a filled form (New project's second step), messages after saving, and errors.
- What a button opens that the source does not prove safe: it is listed, not opened (`notOpened`).
- What a question says once the server has answered it through an action: "Delete Travel?" stays at "Checking…", because
  the lock stops the asking.
- Of the same button on many lines (a month's days, the rows of one list) six kinds of line are opened. The table names
  what is left closed, under "Buttons the tool did not open". What a task's Chat and History say is read on three of its
  states. A part that is folded away is always opened: behind each is a text of its own.
- A state no row has, and other months than this and the last.
- The signed-out pages and the client's upload page.

## The permanent test

`e2e/z-nothing-lost.spec.ts` reads the pages of every pull request's build and compares them with `e2e/inventory/`: six
files anybody can read, `owner`, `admin` and `crew` at 1280 and 375 px.

- **Something is gone:** red, always. Put it back; or, with the owner's yes, add the line the test prints to
  `e2e/inventory/removed-with-approval.txt` with the date and the owner's words.
- **It left one page and another had it all along:** that is gone as well. Each place counts on its own.
- **Something is new on a page, moved or in other words:** red until the files are made again. `pnpm db:reset && pnpm inventory`,
  look at the difference, commit it, and `pnpm db:reset` once more. `pnpm inventory` refuses to write while something is
  gone without a yes. A file edited by hand to get past it shows in the pull request as deleted lines.
- **A page got stuck** ("owner, /today: stuck for 15 seconds at coming to rest"): red, and the others are still read. The
  step it names is where to look; a longer limit is no answer.
- **Which pages:** every address of the app once, for every role that opens it (a unit test holds that), and of a task,
  a client and a project the states whose buttons differ most (`KEPT` in `routes.mjs`). Each is loaded once and read at
  both widths. The pages that open on this month are opened on last month or the last seven weeks, because on the 1st this
  month says almost nothing.
- **When a page is told about, not judged** (`inMotion` in `routes.mjs`): in the first and last five days of a month the
  ten pages that say how this month goes (a client, a person, the calendar and the Owner's reports: nothing is stuck yet
  on the 1st) and the two of a project, those from seven days before the next month (it may be started then); and from
  nine in the evening to six in the morning, India, the twelve that say how the day goes (Today, My Day, Tasks,
  Approvals…: at half past midnight nothing can be two hours late). What differs there stands in the run's notes, their
  part of the files stays as it was, and the first run after that judges them again. Every other page is judged always.
  Whoever changes one of these pages in those days looks at the notes, and runs `pnpm inventory` once more when the days
  are over.
- **What it opens:** the ⋯ menus, one for each kind of line, and every part of a page that is folded away, also inside
  another one (in the files: “what is folded away”). None is left out for being like the others. One that the source does
  not prove safe to press stays closed, and the run says so in its own words ("Not opened, so not read"). It takes about
  two minutes on two processors.
- **What it keeps out of the lists:** the build's own name ("Version <build>") and all data. The database's scheduled jobs
  are off while it reads, since they send alerts every five minutes; they are on again afterwards.
- **A few lines change with the weekday alone:** "Launch film master" and "Lamp reel four" stand under "This week" or
  "Later". The test takes both; in a diff they mean nothing.
- **What it leaves to the whole comparison:** what stands behind every other button (sheets, dialogs, tabs, pickers);
  the other states of a task (new, late, on hold, sent back, cancelled…), of a client and of a project; the empty pages and
  the other days (scenes); other counts and fewer rows. So a big change of a screen still gets `scripts/page-inventory.sh`.
- **Where it runs:** last in shard 15 (`working-hours-430`), both widths there. Its studio is a second organisation, after
  which the history can't tell whose another spec's service write is, so nothing may run after it on the same database.
