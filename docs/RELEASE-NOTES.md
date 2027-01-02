# MaxOff release notes

Newest first. Each entry says what ships, what the Crew will notice, and what happens on its own after the
release. A release is a `v*` tag on a `main` commit with green CI, approved by the Owner (CLAUDE.md). Earlier
releases (v1.0.0 to v1.3.0) are recorded in their tag messages and in `PROGRESS.md`.

## v5.1.4: Back goes back once (`back-once`)

Not released yet. No migration. The owner, 2 Jan 2027: "Yes, fix Back next", and after the walk "Yes, widen it first" (0.4 seconds for 0.25).

- **Two quick taps on Back go back one page.** Until now the second one landed on the red M, which stands where Back stood, and opened Today.
- **The same for every link:** a line tapped twice opens its page, and the second tap does nothing on the page that has just come.
- It is the second tap within 0.4 seconds, on the same spot. Everything that counts two quick taps today still does: ‹ and › in Calendar and Reports, tabs, the bar and the side menu.

## v5.1.3: Leaving early on one line (`leaving-early-line`)

**Live since 2 Jan 2027, 17:26 IST** (#296, main `99894733`; the Owner's walk passed on every step). One migration (`20261231140000_leaving_early_one_line`), expand-only. The owner, 31 Dec 2026: "build it, but ensure that you change the wording so that it consumes less space and it is clear."

- **Once somebody's day is over, their ask to leave early is one line of that day** in Attendance: "Leaving early · Wed 30", or "Late, leaving early · Wed 30". On Approvals and on Today.
- **One Approve settles the day and the ask.** With no end recorded, the day ends at the time they asked. Correct… settles both too. The person is told that their early leave was approved, and when their day ended.
- When they asked, when they left and why are in the opened day.
- A day approved before they asked keeps the line until the ask is answered.
- While their day lasts nothing changes: "Leaving early" on top, with Stay and Approve. Stay is refused once the day is over.
- The heading "Left early, not answered" on Approvals is gone.

## v5.1.2: A page never stays grey after a chosen day or filter (`plain-address`)

**Live since 2 Jan 2027, 14:02 IST** (#294, main `74cdcb4a`; the Owner's walk passed). No migration, nothing new on a screen. Two small changes in the patch of Next (ADR-0018).

- **A page that stayed a grey outline, or a tap that did nothing.** Somebody chose another day in Calendar, a filter in a list, or Details on a task;
  then something changed (a live update), or they came back to MaxOff after half a minute, or saved something on another page and went Back. The same page, opened again
  from its plain link soon after, stayed grey until the next update, and a tap on Calendar did nothing for up to half a minute. Now it opens.
- **Calendar in the bar goes back to today** when another day was tapped, or opened in the full month. Until now that day stayed.
- After an update, a tap on Calendar works again at once. So a day tapped right after it, while Calendar is still loading, can give way to it, and today stands. Before, that tap on
  Calendar did nothing and the day stayed.
- After Back to such a page, the pages seen since the last update are read once more: their outline shows for a moment, and Forward to one of them starts at its top.

## v5.1.1: Small repairs from the Owner's walk (`after-v500`)

**Live since 31 Dec 2026, 18:59 IST** (the Owner's walk passed, the keyboard on the phone as well). No migration. The Owner's "Yes to all your picks" (27 Dec 2026).

- **A long name no longer pushes a window's button out of its side.** On a laptop the words take a second line, as on a phone, and Cancel stays in
  sight. In every window whose button carries a name. Short names look as before.
- **Mark done for a freelancer:** the window's button says "Mark done". Its title still says for whom, and the button on the task's page keeps the name.
- **Mark done on the Owner's own task** no longer speaks of a reviewer: nobody checks it.
- **"Choose who takes it"** (or "runs it") in the Deactivate window when there is one task, or one client.
- **Add stage puts the cursor in the new stage,** on a phone too, so the keyboard comes up: in New task, a task template and a stage preset. A field that takes the cursor never
  stands behind a window's pinned buttons, on a laptop as on a phone, and Add stage stays in sight under the new
  stage, so one stage follows the other with no scrolling.
- **New task says what is wrong, always in sight:** also when Retry comes after the deadline has passed, and when More options was closed again over
  a stage without a name.
- **After a failed approval on a bad connection** the page is read again only once MaxOff's database answers, also when another re-read was already on
  its way.
- Not seen by anybody: two steadier tests and one walk. (CI's speed comparison no longer counts a read of its own readiness check: that line went out with v5.1.0.)

## v5.1.0: Comp leave with a chosen last day (`comp-use-by`)

**Live since 30 Dec 2026, 22:47 IST** (the Owner's walk passed on every step). One migration (`20261230150000_comp_leave_use_by`), expand-only. The owner approved the picture the same day.

- **Use by.** When the Owner grants comp leave, on the person's Leave tab or for an extra work note, they choose its last day: the end of this month (chosen first, as it always was) or the end of next month. So a day
  granted in December can be taken on 1 January. The person's message says the chosen day, and their leave form offers dates up to it.
- **Two last days are said each.** Somebody with days that end on different dates reads "1 day by 31 Dec, 1 day by 31 Jan", everywhere the balance is said. With one last day
  nothing looks different.
- **The day that ends first is used first**, then the one granted first. Until now it was always the one granted first.

## v5.0.0: When somebody leaves, and approvals that say how they ended (`leaving-list`)

Version 5 by the Owner's word (26 Dec 2026: "Release the next version as version 5"). It is not the old roadmap phase "v5.0 Hand in work", which
went out as v4.7.0.

**Live since 27 Dec 2026** (the Owner's walk: 11 of 15 steps, the other four by the scripted walk, with their yes). One migration, `20261226120000_leaving_list.sql`: it adds and replaces functions, and takes nothing away.

- **When somebody leaves, their open tasks move with them** (the Owner's pictures of 26 December). Deactivate asked only for a new Admin for the
  clients; it now also lists the open tasks, each with its deadline and client. Choose one person for all of them, or one by one. The red button
  waits until every task has somebody. Clients, tasks and the sign-in all go in one step, or none of them.
- **"Still waiting for you"** in the same window: days to approve, leave, extra work, claims, and asks to leave early. A line opens the place
  where it is decided; what was typed and chosen is kept.
- **It says what could go wrong:** the person hasn't tapped End day, hasn't started today, or is on leave today; the new person is already booked at a
  shoot's time, or on leave then.
- **A task whose lead has left says so:** "Farah has left. Choose who leads it." for the Owner and whoever can edit the task. Their name on an
  open task has a quiet "left", for the Owner and the Admins, and "Remind" no longer names them.
- **New in the guide:** "When somebody leaves", what to do before the last day, on it and after it.
- **After a short outage a page is back as soon as MaxOff is.** The menu and Back brought the old "This page couldn't load" for up to
  half a minute; now the page is asked for again.
- **A new task asks for its client.** The field starts empty; pick a client, or "No client" on purpose. Create with it empty says so and
  sends nothing. The Crew's suggestions stay as they are, and Edit never asks.
- **Mark done says how many stages are left:** "2 stages not ticked". It stops nobody.
- **An approval that failed is never silent.** Tap Approve and go on to another screen: if MaxOff refused it, or could not be reached, you are
  told where you are, with what its line said. The count on the menu is put right too.
- **"Approve all" on the on-time days counts to the last one.** With one answer lost and the others slow, the count stayed wrong.
- **Days on their way are not offered twice.** Start it on Today and open Approvals within its 6 seconds: the lines wait there too, instead of
  offering an Approve whose Undo did nothing. Once sent, the button waits until the list has been read again.

**What the Crew will notice:** whoever takes over the tasks gets one alert for all of them, and taps Task Noted on each as always. Mark done
says how many stages aren't ticked.

**After the release, on its own:** nothing runs.

## v4.34.0: Paste a Google Drive link (`phase-v55`)

**Live since 26 Dec 2026** (the Owner's walk: 19 of 19). Four migrations; they add tables and columns and replace functions, and take nothing away. It needs the
studio's own Google app connected and Google's key saved (both done on 25 December): without them nobody is offered to paste, and
everything else works as before.

**What ships (the Owner's answers of 22 December):** files that are already in somebody's Google Drive no longer have to be
downloaded and uploaded again. Somebody pastes the link on the task, and MaxOff copies the files into the task's folder in the
studio's Drive, at full quality. Google does the copying; nothing passes through anyone's phone.

### What everybody will notice on a task
- **The Crew:** the card's button is now **Uploads** ("Add more" once there are files). It asks where the files are: **Upload files**,
  as before, or **Paste a Drive link**.
- **Admins:** the same question, with **Create an upload link** as a third way. That button no longer stands on the card by itself.
- **The Owner:** can paste on a task they are on. On others nothing changes, but a pasted link shows there like a file.
- **Before the copy** MaxOff says what the link is: its name, how many files, how big, and what can't be copied. A folder asks for
  the tick "All files are in this folder". Then "Copy 118 files", and MaxOff can be closed.
- **A link that isn't open** says "This link is private" and nothing else of it. "Ask the sender" has a message ready.
- **In Approvals** the Owner's panel has one line for each pasted link, with how many files, and ↗ to the copy in Drive.

### Late or in time
- **Pasted before the deadline, a link counts as in time, also while MaxOff is still copying it.** Until then the task isn't shown as
  overdue on the task, Today, Calendar, Reports and the lists, and Mark done afterwards doesn't ask why it is late.
- **If the copy fails in the end** ("Private", "Couldn't be copied", "Stuck"), the task is overdue by its deadline like any other, at
  once. If nothing of the link was copied, Mark done after the deadline asks "Why is it late?". If part of it was copied, that part
  still counts from when the link was pasted.

### What also changes on a task without a pasted link
- A file that waits for Google's daily limit in an account that is no longer connected says Stuck and no longer holds Mark done.
- After another Google account was connected, older files are no longer called "Removed in Drive".
- An upload link that no longer works no longer counts as somebody sending files.
- A file and a folder uploaded with the same name: the file gets " (2)" in Drive.
- A task handed in with only a note, sent back and then cancelled says why it came back.
- "1 left out" comes at the tap. An upload that hangs on a bad line is given up after 20 seconds and asked again; one that carries on
  after a pause isn't called Stuck too early. A file left out on another device stays out.
- MaxOff never puts a file in Drive's trash that a second record also points to: it says Try again.

### What stays
Uploading, the upload link, Leave out, Put back, Request changes and who may see which files. The sender's own files are never changed,
moved or deleted. Revenue, attendance and leave are not touched.

### What happens by itself
- **Copying runs every minute.** At most 500 GB in 24 hours, so uploads always have room. A tenth of the studio's Drive stays free; a
  link that doesn't fit is refused before anything is copied, and the Owner is told.
- **A folder is looked at again** 3 hours after its copy and at 9 the next morning, for files that came late. A private link is looked at
  daily for 7 days, then the task's Admins are told. A folder that looks empty is looked at every minute for ten minutes, then daily for
  7 days.
- **Nobody is told that a copy has finished.** Whoever pasted the link hears when it is private, stuck, or when more is missing than was
  said before.
- **Leave out** puts the copy in Drive's trash, until Mark done; "Put back" brings it back. **Request changes** can tick a pasted link as
  one line, and its folder moves to "Earlier versions" with the next version.

## v4.33.0: Early taps count, and a name opens the person (`every-tap-at-once`)

**Live since 26 Dec 2026.** No migration, no new screen; the lists read nothing more.
The Owner's walk: `docs/handoff/every-tap-at-once-walk.md`.

- **Tap the person's name at the top of a window on Approvals or Today, and their page opens** (the Owner): a waiting day, an extra-work note, an
  expense claim, a leave request. A small › behind the name says so. Back returns to the list, with the window closed.
- **Approve keeps an early tap, and so does opening a request** (Today, Approvals and a person's Leave tab). On a slow phone they stand there for most of a
  second before they work, and a tap in it did nothing. An Approve still waits its 6 seconds with Undo. If the
  row says something else by the time the page works, is gone, or the app was put away, nothing is approved: it still waits. (A row
  changed in the very same instant can still be approved, with its Undo.) Tapped once more as its panel opens, a request stays open.
- **Of two quick taps in a page's first moment the last one counts.** On a person's tabs the first one opened, though the second was
  marked. Approve and then the request's own line opens the request and approves nothing.
- **A ⋯ tapped just as its menu's code arrives opens,** and the theme's two buttons on Me no longer take each other's tap.
- **A click on the menu while a page is just changing counts.** For a blink of an eye the browser heard no click at all: on the side
  menu, the phone's bar, a laptop's bell and photo it is now made again, once, as soon as the new page stands.
- **The Calendar stays on the day you tapped.** If it was just being read again as you tapped another day, it could jump back to the
  one before. The live app has done this for a long time.
- **A task you tap no longer throws you back.** Pick a day (or a list's filter) while the page is being read again, then tap a task: it could
  open and at once take you back. Back now also returns to the day or filter you had picked. This one is old too. (On a weak signal, tapping a
  second time while you wait can still do it, on some lists.)

**What the Crew will notice:** nothing to learn. A quick tap no longer gets lost.

**After the release, on its own:** nothing runs.

## v4.32.0: Quick first moments (`quick-first-moments`)

**Live since 26 Dec 2026.** No migration, no new screen, no new words.

- **A screen's own outline is the first thing you see when you open or reload it.** An empty "Loading" came first, for a third of a
  second. That is gone, on every screen.
- **The line of the menu, or the tab, you tapped is marked at once,** also while its screen is still on its way. Tapped the wrong one? Tap the
  one you are on, and you stay.
- **A tap on a ⋯ in a page's first moment is kept.** On People, for example, it did nothing.
- **The Owner:** after a first opening with many tasks of your own waiting, the first tap on Tasks no longer waits for its outline.

**What the Crew will notice:** opening MaxOff shows the screen's own outline at once, without the empty "Loading".

**After the release, on its own:** nothing new runs.

## v4.31.1: A tap always reaches the button it was made on; a window no longer stops the page (`freeze-fix`)

**Released 26 Dec 2026.** No migration, no new screen, no new words. Nothing looks or moves differently.

- **A quick second tap could reach the next line's button.** Since v4.31.0, for the fifth of a second in which a list closes up or makes room: on a
  phone a tap on a deliverable's "Next: Shoot" could tick the next deliverable, or mark that one done if all its stages were ticked (its message
  with Undo stood there), one on a client could open the next client, and in Task types the ⋯ could be the next type's. With a mouse such a click was lost. Approvals and Today never did this.
- **A button pressed in a window that is still coming in takes the press.** The window went on a little under the finger, and the lift was beside
  the button: "Not sure yet" in Add a deliverable, for example, stayed unticked.
- **On a phone-sized screen, a page could stop for good as a window came up from the foot:** no tap answered until MaxOff was
  closed and opened again. Seen in tests only, about once in 300 openings on a busy machine, since v4.31.0; nobody has
  reported it.

**What the Crew will notice:** nothing. The Admins: ticking one deliverable right after another always ticks the one tapped.

**After the release, on its own:** nothing new runs.

## v4.31.0: Smooth movement (`smooth-motion`)

**Not released yet.** No migration, no new screen, no new permission, no new read. Nothing on any page has another place, size, word or colour than before.

**What ships (the Owner's order of 24 Dec 2026):** what changes on the screen comes and goes softly instead of being swapped at once.

### What everyone will notice (Owner, Admins, Crew)
- **From page to page** the old page fades while the new one comes in; the menu and the bell stand still. On a laptop a tapped name near the page's title travels to it.
- **Windows, panels, menus and questions** come in gently and leave faster than they came. A few that were simply gone on closing now fade.
- **Inside a page:** Show all, the folds, a tab's plate, a line that leaves or comes: what stands below moves to its new place instead of jumping.
- **New task** grows into its full form in one calm movement once the type is chosen, and so do Edit task, Request leave, Add a deliverable and the windows that ask for a reason.
- **From the laptop's menu** a line's name glides to the title of its page (not from Reports, Settings and Help).
- **A task's outline** no longer shows a tall chat that then shrinks, and carries the tapped task's name.


### What stays plain, on purpose
Light and dark, the browser's own Back, a phone's back gesture, the first load, and everything for a person whose device asks for less motion.
A second tap, a key or Back ends a movement at once: nobody waits for one.

## v4.30.0: App speed with laptops, and Google Drive's Reconnect protected (`app-speed-laptops`)

**Not released yet.** One migration (it only adds). App speed as the Owner approved it from the picture on 24 December 2026.

- **Reports, App speed shows Phones and Laptops, a list each**, each with its "All screens" and its screens, slowest first. The
  answer says where: "Calendar is slow on phones". A tap opens the same panel as before, "Calendar, laptops".
- **Laptops are counted from this release on**, so their list fills up over the first days. The two are never added together.
- **Kept, as for phones:** only how long each screen took, for 30 days, and that it was a laptop. No name, never how often, and
  nothing with fewer than 20 openings. Tablets are not counted.

**Everyone** can read it in Me, "Your information": "How long a screen takes to open on your phone or laptop. Never which record,
or whose device." The Crew and the Admins notice nothing else. **What happens by itself:** a laptop sends its timings in one small
request when MaxOff's tab is covered, closed or reloaded.

**Settings, Google Drive (the Owner only), two protections. Nobody sees them unless something goes wrong:**
- **A Reconnect never changes the Google account.** Google opens with the account in use chosen. When the answer comes from another
  one, nothing changes, and the section names the account it expects. "Use another account" and Disconnect, then Connect, change it as
  before.
- **It never makes a second MaxOff folder.** Moving to the studio's own Google app, when that app can't see MaxOff's folder yet while
  the one used until now still does, changes nothing, and the section says so.

## v4.29.0: Small repairs, and round shapes that fit (`small-after-walk3`)

**Not released yet.** One expand-only migration, of functions only. No new screen, no new permission, no new read.

### What everybody will notice (Owner, Admins, Crew)
- **The chosen button in a switch follows the shape of the bar behind it** (All | Unread, Week | Month | Custom, a person's
  tabs and the others), with the same gap all round. On a phone only Week | Month | Custom, a project's months and
  Settings' Templates change, by a few pixels at their corners. Nothing has another size, place, word or colour.
- **The laptop's side menu** stands in the middle of its room: as much on the left of its lines as on their right, open and
  narrow. Its line and the page stay where they were.
- **An alert about an expense claim says what the claim was for:** "Travel · Auto to the shoot · 24 Dec". Never an amount; one
  typed into the words is left out. For the one who claimed and the Owner only, as before. Alerts already sent keep their words.
- **Two-step sign-in:** a wrong code also says what to do with two MaxOff entries in the app, and "Lost your phone?" stands in
  "Turn off two-step sign-in?" too.

### What the Owner will notice
- **A person's Leave** says "Approved" on past leave again.
- **Reports, Month:** "Expenses to pay" ends without an empty strip, and "Approvals" keeps its dot after names cut short.
- **Billing** on a narrow phone: the line under "Planned deliverables" is whole.

### What the Owner and the Admins will notice
- **A client's page on a laptop:** "No date" stands level with "+ Date".

## v4.28.0: App speed on a day with many releases (`app-speed-seven-days`)

**Not released yet.** One migration (it only adds the page's new read; the old one stays, so v4.27.0's page still works beside it). The Owner only.

- **Reports, App speed no longer stays empty when several releases go out close together.** A screen that no release has 20
  openings of yet shows the last 7 days, every version together, once those are 20. It says "In the last 7 days", or "last 7 days"
  on its line beside screens with a release of their own.
- **Such a time is never called faster or slower:** it mixes versions, so it can hide that the newest one is slower. As soon as a
  release has its own 20 openings, that release's time is shown again, by itself.
- Still never how often a screen was opened, and nothing with fewer than 20 openings.

**The Crew and the Admins** notice nothing. **What happens by itself:** nothing.

## v4.27.0: Two-step sign-in is each person's own (`two-step-own`)

**Not released yet.** One expand-only migration, of functions only. No new screen, no new permission. Two-step sign-in is off
for everybody until they turn it on themselves: the release changes nothing about how anybody signs in.

### What everybody will notice (Owner, Admins, Crew)
- **Me → Two-step sign-in** says On or Off, and is yours alone. On, each new sign-in asks for a code from an authenticator app
  after your password; off again there, with a code. Nobody's choice changes anybody else's. When you turn it on, your other
  devices ask you to sign in again.
- **Help has one topic for it,** "Add a code to your sign-in", the same for everybody.
- **Me → Theme:** the whole line opens Light, Dark and System, not the icon alone.

### What the Owner will notice
- **Settings → Sign-in is gone.** The one switch for the whole team has become each person's own line in Me. An old link to it opens Me.
- **A person's page → ⋯ → Reset two-step sign-in** is there for Crew too, once they have set up a code.
- **Turned off, your code goes,** as everybody's does: on again is a new set-up, with a new key to keep.
- **A new role changes nothing about it:** an Admin made Crew keeps theirs.

### What Admins will notice
- You may turn it on whenever you like: it no longer waits for the Owner. The set-up says "Copy the key" on a laptop, as the Owner's
  does, in place of "Can't scan it?".

**What the Crew will notice:** one more line in Me, Two-step sign-in, and its topic in Help. It says Off, and asks for nothing until
they turn it on.

**After the release, on its own:** nothing.

## v4.26.0: Soft, the laptop's new look (`soft-main`)

**Not released yet.** No migration, no new screen, no new permission. Every page of every role on a laptop.

**What ships (the Owner's approved pictures, 22 to 24 Dec 2026):** on a laptop MaxOff has a new look, called Soft: sheets that
float over an almost black page (a cool white one in light) with two dull lights at its top that stand still while it scrolls, quiet
titles, round buttons. **Nothing moved and nothing is gone:** every word,
number, button and link of every page was read beside the page without Soft and is the same, but for what is named here.

### What everyone will notice on a laptop (Owner, Admins, Crew)
- **The new look, on every page at once.** The side menu is a quieter side of the page with a fine line,
  only the line you are on is raised, the bell floats, and a page's title stands beside the bell, so the
  page itself starts a little higher.
- **A line's details** open in a panel as tall as what it holds, not in a wall over the whole height.
- **A label's words carry its colour alone:** the small dot inside "To do", "In progress" and the like is gone. A dot that stands
  on its own stays. "4 days late" and "Waiting 2 days" are coloured labels.
- **A name too long for its line goes on in a second one** instead of being cut.
- **The bell** is at the top right.
- **Two small things:** the page's scrollbar is thinner and keeps its room on short pages, so nothing moves sideways from one page
  to the next; and in light, alerts already read lie on a very soft grey, so the unread ones stand out.
- **Red words and red outlines** (Reject, Withdraw, an error) are a little lighter in dark, so they read well on the new sheets.
  The solid red buttons keep their red.
- **A day opened from the calendar's month** counts its events and what is due together, "Tasks · n", with the time first and "Due"
  before a deadline ("Due 6 pm"). The separate heading "Due · n" is gone.

### What the Owner and the Admins will notice
- **The people of that day, beside its work:** the work on the left, the people on the right, as wide as what it holds and never more
  than 60 % of the screen. It says **"Busy · n" where it said "Booked · n", full names where it said first names and "You", and
  the kind of task** ("Shoot / Site Visit") with who booked them under each name. Somebody whose leave request waits stands under
  On leave with the amber hourglass.

### What stays as it is
- **Phones and tablets, to the last pixel, but for Help.** Also a window as narrow as a phone's, the upload page outsiders see, and
  every email. Help has one text for every screen: a few of its sentences now say where the bell is, what is "marked red" or
  "marked amber", and how a laptop opens a day.
- **Every address, every alert, every right.** Whoever asks their laptop for less transparency or more contrast gets solid sheets.

**What the Crew will notice:** the new look on a laptop, and there a day opened from the month with "Tasks · n" and "Due 6 pm" on the
line, no "Due · n" heading. On their phones nothing, but for a sentence or two in Help.

**After the release, on its own:** nothing runs. A laptop that has MaxOff open gets the look when it next loads a page.

## v4.25.0: Your answers of 24 December, and small things from the walks (`your-answers`)

**Not released yet.** Two expand-only migrations, both of functions only. No new screen, no new permission.

### What the Owner will notice
- **New task on a laptop:** choose the type and type on. The cursor stands in Title by itself. The window opens and grows as it did.
- **"Stuck" says what is true for work added during the month.** With no stage ticked yet, the days count from the start of the
  month or from the day the deliverable was added, whichever is later. So there are fewer stuck, and smaller days, for work added
  later: on Reports, Where work is stuck, Client work, a client's page and in the export for an AI. Work carried on from the month
  before counts from the month's start, as before. A month already closed keeps its figures.
- **The Calendar names somebody who has since left** on the days before they left, in the day and in the Week, as the Month does.
- **A person's Month:** the line with their tasks counts exactly what its tap opens: every open task they are on, also as a helper,
  none on hold. It can read higher than before, or lower.
- **Reports: long names are whole** in Tasks by person and in the Month's list of people. The strip of days beside a name is a little narrower.
- **Billing:** the line under Billing history is whole.
- **A long sign-in email** on a person's card goes on at the @.
- **A day somebody was in,** on their Month: the word "In" is easier to read.

### What Admins will notice
- **The reminder at 8 am on a deliverable's day** comes for Active clients only, no longer for a Paused or Inactive one.
- **New project's form is there as you press the button.** It took up to half a second the first time.
- **New task on a laptop,** and **"stuck"** on Reports and in a client's month, as above, and in
  "Where your deliverables sit". Help said "3 working days" for stuck; it was always 3 days, and now says so.
- **On a client that needs dates,** "+ Date" stands in the middle of its line.

### What everybody will notice
- **With no signal the page stays, and so does what you typed.** When you came back to MaxOff on a dead signal, "You're offline"
  could take the page's place, with a filled-in New task in it. Now nothing MaxOff reads by itself replaces the page. It reads the
  screen again once the signal is back, and not over a form you are typing in: after you close it.
- **A pull or Try again that gets no answer** says "Couldn't reach MaxOff"; the page stays.
- **After an update of MaxOff** an open tab loads the new version by itself when you come back to it, as before, but no longer
  over something you have typed: then "MaxOff was updated" offers Reload.
- **Request leave on a small phone:** after a lost answer, Cancel is whole again.
- **A window behind a ⋯ comes at once, also the first time after a page was loaded** (Change approver, Change who runs it, Edit
  details, Change sign-in email and the others). The first time it took up to half a second.
- **The strip on My Day and Attendance** no longer ends a line with a dot alone, after a late start's reason.
- **On a laptop the columns of Leave requests and Expenses** line up from one group to the next.
- **With the keyboard alone** (Tab, Shift+Tab): what you stand on no longer hides under the top bar or a list's heading, and on Me the whole ring shows.

**What the Crew will notice:** with no signal, the page and what they typed stay. The columns on Leave requests and Expenses, on a laptop.

**After the release, on its own:** the next 8 am reminder follows the new rule. Nothing else runs.

## v4.24.0: A weak signal, and Clear Late (`weak-signal-clear-late`)

**Not released yet.** Two pieces in one release, so one walk covers both (24 Dec 2026): v7.0's first, "a weak signal, and nothing made twice"
(planned as v4.23.0, a number that stays unused), and v7.2, "Clear Late, Stay until for any day, the days ahead". After v4.22.1.

**What ships, a weak signal:**
- **Back returns to your place in a list.** After noting a task, sending a message, or reading for more than half a minute,
  going back put you at the top of the list. Now you are where you were, and so are the tabs at the bottom.
- **Retry after a lost connection, on everything the team adds often:** a task, a task suggestion, a client, a contact, a
  project, a deliverable, an expense claim and a chat message. If it was saved before the signal dropped, Retry finds it;
  it is never made twice. Until now these said "it may or may not have been saved" and offered nothing. If the form was
  changed in between, MaxOff says it was already saved with the first details, instead of pretending the new ones were.
- **MaxOff never waits for ever.** When the database doesn't answer within 10 seconds, the form says so and keeps what was
  typed, and a screen offers to try again.
- **No button stays on "Saving…".** When the signal drops while something is saved, the button comes back, the form says
  "Couldn't reach MaxOff", and what was typed is still there. About twenty forms and buttons waited for ever and could not be
  closed (a project's details, a deliverable, dates, stages, templates, an upload link). As many taps said nothing (Restore, Undo,
  Move up); they do now.
- **An answer that breaks off halfway no longer takes the page away.** A form stays as it was, with its words, instead of
  "This page couldn't load".
- **What you type stays:** a Thresholds change typed straight after Save, or after a Save that was refused.
- **A chat message that didn't get through says so:** "Not sent yet", where it stands in the conversation. Retry sends it, or
  the next message takes it along, in the order they were written. (It said "Sending…" for as long as the task was open.)
- **The line about a lost connection shows where you are.** In New task on a phone it came up under the buttons, out of
  sight, so the tap seemed to do nothing.
- **A slow screen says so.** When a screen is still grey after 8 seconds, a small line at the top says "Still loading" with
  Retry. On most screens it never came: a task opened on a weak signal just stayed grey.
- **Back asks before it loses what you typed** in a leave request, an expense claim, an extra work note, a new client, a
  contact and the billing sheets: "Discard this claim?", with Keep editing. It works with no connection too: until now New task and
  the other long forms could not be closed offline once something was typed.
- **Most forms that got no answer say "It may already be saved"** when you close them, instead of "has not been saved", and the list
  behind is read again. If it still looks old, pull it down on a phone, or reload the page on a laptop. While such a form is being sent, nothing closes it.
- **Two quick backs always count as two.** On a busy phone the second one was sometimes lost, and the app stayed one screen
  short.
- **Back no longer seems to do nothing** after you left a task while it was still opening. On a busy phone the task was
  sometimes noted in the history twice, so a later Back showed the same screen once more.
- **After closing a form, one back is enough.** After "Discard" in New task, New project and the other long forms, after saving
  a project's details, dates or stages, after Approve in a review sheet or Mark done in a ⋯ menu, and on a phone after picking
  anything from a list in a form (a type, a category), the first back did nothing.
- **Closing a form no longer stops the app on a weak signal.** When MaxOff comes back it reads the screen again. If that took
  long, Back did not close an open form, "Discard" waited, and after a form's ✕ no tap was answered until it was done. (Opening
  another page in that moment still waits: that is the next release.)
- **Back while a form saves keeps what you typed.** Pressed twice, or once more after the save had failed, it left the page and
  the words were gone.
- **A tap right after closing a form goes where it says.** On a busy phone the arrow at the top could go back two pages, a tab
  or a row do nothing, "End your day?" close by itself, and "Make it a task" leave you on the list instead of the new task.
- **More, Sign out and a task's Work, Chat and Details answer the first tap,** also in the second before the page is ready.
- **Help has a page on it** for every role: "When the signal is weak".

**What ships, Clear Late and Stay until (the Owner's approved pictures, 23 Dec 2026):**
- **Start day with no signal** (Admins, Crew): it says "No network, tap again." Nothing was sent, and nothing is sent later by itself.
  If the start that gets through is late, the reason is filled in with when they first tried, by their phone's time. End day
  says the same line.
- **Clear Late** (Owner): such a day has "no network" beside the name and Clear Late in Approve's place, when the first try was in
  time. One tap, with Undo. The day is then on time, still waits for Approve and joins "Approve n on time". The start and the
  minutes stay in the record; Today, the month and the reports leave the Late out. A saved end-of-day report keeps it, marked.
- **Stay until for any day** (Owner): from ⋯ on a person's page, today or up to 60 days ahead. A line on the page while one is set.
  Refused on a day off, a holiday and leave, the afternoon off too; one of those added later leaves it unused.
- **The days ahead** (Owner), in a person's month and End of day's month, can be read.

**And one small mend:** Escape closes a window from the first moment it is there. Pressed in the instant a window opened from a ⋯
menu, it was sometimes lost.

**What the Crew will notice, a weak signal:** Back brings them to the same place in a list, and asks before it loses a leave request or a
claim; Retry by the button after a lost connection; "Still loading" on a screen that is slow; and "Not sent yet" on a chat
message that didn't get through.

**What the Crew will notice, Start day and Stay until:** the line under Start day when there is no signal, the filled-in reason, an alert when they are asked to
stay on a day ahead, and "Stay until 8 pm today" that morning. When a Late is cleared, the mark is gone; no alert. Two moments
that used to start the day without a question now ask why when it is late by then: **Retry** under Start day after a tap that got
no answer, and "Started working?" opened with no signal.

**Under the hood:** three shared reads name the row they mean (security review of v2.0), and the two speed diagnostics
answer a member at most 60 times a minute. New automatic checks: every one of these creates with its answer lost, and
Start day, a leave request, Task Noted and Mark done, End day and an approval on a slow phone at Slow 4G.

**Database:** four migrations that only add (`v70_security_hardening`, `v70_request_keys`, `v72_clear_late`,
`v72_stay_until_any_day`). The app before this one runs on them unchanged. **After the release, on its own:** nothing runs.

## v4.22.1: Windows come at once (`small-fixes`)

**Not released yet.** Together with v4.22.0. No new screen. One small migration (`v75_refusals_not_counted`): it takes a morning job
off the schedule that never ran live.

- **"Edit task" and the other windows behind a ⋯ come at once.** The first time on a page the menu went, and for up to half a
  second nothing was on the screen. Now the window is there before the menu is gone: a task's, a person's, a client's, a project's
  and a deliverable's.
- **On a slow laptop** such a window could open with no cursor in its field, so what you typed went nowhere until you clicked.
  The cursor now stays in the field.
- **On a laptop a list is as wide as its longest line.** All tasks' State filter broke "With the reviewers" and "Changes
  requested" in two.
- **A client's page** no longer moves a hair when who runs it comes in under the name (since v4.21.0).
- **A sign-in that is over at that very moment** (a password reset, or a new one set elsewhere) says "Please sign in again." The form
  came back empty, without a word.
- **The daily Google Drive check** renewed its access twice when files from an upload link were waiting to be checked. It renews once.

**What the Crew will notice:** nothing they need to know.

**After the release, on its own:** nothing new runs. The rest is in the tests.

## v4.22.0: A shorter Me, Your information, and two-step sign-in (`phase-v75b`)

**Not released yet.** Expand-only migrations. Two-step sign-in is **off** until the Owner turns it on: the release changes
nothing about how anybody signs in.

### What everyone will notice (Owner, Admins, Crew)
- **Me is a short list:** a name and how it stands on each line, and the rest one tap in. Your photo, sign-in email, phone and
  Edit profile open from your name; the list of your devices and the test open from Notifications.
- **Me → Your information:** what MaxOff keeps about you, why, who sees it, how long, and what you can ask for. Five lines, each
  opening to the rest.

### What the Owner will notice
- **Settings → Sign-in:** two-step sign-in, off until you turn it on. On, each new sign-in of yours asks for a code from an
  authenticator app after the password. You set up your own code first; your other devices then ask you to sign in again.
  Keep the key it shows you: a lost phone needs it. Each Admin chooses for themselves, in Me.
- **A person's page → ⋯ → Reset two-step sign-in,** once they have set up a code: for a lost phone. Their old code stops working,
  and they are signed out on every device, alerts too. Only their password signs them in until they turn it on again.
- **Your old links to Attendance and Claims** open Approvals, or Everyone today, instead of "No access".

### What Admins will notice
- **Two-step sign-in** on Me says On or Off. Once the Owner has turned it on you may turn it on for yourself there, and off
  again with a code. You are asked for a code only if you did. When you turn it on, your other devices ask you to sign in again.

**What the Crew will notice:** the shorter Me, and Your information. Crew are never asked for a code.

### What happens on its own
- The libraries MaxOff is built on are checked for known problems on every change, and once a week.
- From this release each browser reports what the page's safety rules would stop. It is a report only: nothing is stopped. The
  reports are read on 31 December.

## v4.21.0: The calm Clients (`calm-clients`)

**Not released yet.** Release candidate: `calm-clients` at the head named in the READY FOR OWNER
post. The Owner tags it after the phone walk (`docs/handoff/calm-clients-owner-walk-script.md`).

**What ships (the Owner's approved pictures, 22 and 23 Dec 2026), for the Owner and the Admins:** the Owner reads a name and
the one fact that decides it; an Admin reads the name, when and where, with the next step in one tap. Whatever a line leaves
off is one tap in, with Back to the same place.
- **Clients:** what is late comes first, then the nearest date. Each client is one line ("3 late", "Next 26 Dec"); an Admin
  also reads how much is open and done. **All deliverables** stands under the list, with how many are late.
- **A client has two tabs, Work and About.** The Owner's Work opens on the month's numbers, as today. Then what needs a date,
  the five deliverables that matter most, late first, the projects, whom to call and the open tasks. An Admin's month is one
  line ("December · 1 of 6 done", its numbers one tap in). About is everything to look up: contacts, what they asked for, the
  brand, the details and, for the Owner, the private notes. What is empty waits under "Add details", which says how many are not added.
- **The money, for the Owner only:** one line, "Revenue ₹ ••• of ₹ •••", hidden until Show. It always starts hidden.
- **Nothing the live pages had is lost** (the Owner's rule, 23 Dec): a laptop's list still sorts by client, state, Admin,
  deliverables and date, the missing dates have their own list, a project says whose it is and how it repeats, its months are tabs, and
  finished work still says the day it was planned for.
- **A project** is the month and one line a deliverable, late first, the finished ones folded away. Billing and Details are
  one line each and open over the page. On an Admin's client the Owner's Select and Add deliverable are in ⋯; **on a client the
  Owner runs, the next step, Select and Add deliverable stand on the page,** as an Admin has them.
- **A deliverable opens at its next step:** its stage groups a line each, the one in work open, one tap ticks. Edit stages,
  another revision round and the rest are in its ⋯.
- **All deliverables** (it was "Client deliverables") is grouped by when they are due: Late, This week, Later, No date, On hold.
- **New project opens at once,** and says so if its presets can't load.
- **A reminder on the day.** At 08:00 on the day a deliverable is planned, its client's Admin gets one alert with all of that
  day's ("3 deliverables are due today"), to mark each one done when it is delivered. It comes once, in the app and as a
  notification, never by email. What stops it: done, closed, on hold, or the date moved. The next morning the overdue alert
  follows, as before. For a client the Owner runs, nobody is reminded.
- **Lighter pages:** every page of MaxOff brings 16 KB less code; the same code came three times.
- **Fixed:** when the signed-in area itself couldn't load, "Go home" on that error screen left the person where they were; it opens
  Today now. A deliverable marked done and reopened in the same visit came back grey, without its button, until the page was
  read again. Back from All deliverables returns to the client it was opened from. A tap made while a page is still loading
  opens the line it was on, and on the month's numbers it changes the month. The month's numbers say so, with Try again, when the connection drops (the whole page used to go).

**What the Crew will notice:** nothing.

**After the release, on its own:** the first reminders go at 08:00 the next morning, inside the job that already runs then.
Migrations `v416_due_today_reminder` and `v416_client_month_revenue` (both expand-only: a new kind of notice, and one
Owner-only read of one client's month; no table, column or job). Old addresses still open: a client's Projects opens Work,
its Brand opens About.
## v4.20.0: The calm People pages (`calm-people`)

**Not released yet.** After v4.19.1. It ships on its own tag after its PR run, speed gate and the Owner's walk.

**What ships (the Owner's approved pictures, 23 Dec 2026), for the Owner and the Admins:**
- **People:** a status is said only when someone is not active. The list can be put in order by name, status or joining day. To an
  Admin, a booking says its time and who booked it; its kind is the dot's colour.
- **Everyone today** (the Owner) says where people are: Didn't end yesterday, Not started, On leave, Absent (proposed), Absent,
  Present, In. No filters. A tap opens the person's Attendance, or their Leave when they are away.
- **A person's page** (the Owner) opens on everything that waits about them, of any month, as many as in Approvals, and says each
  fact about them once. Their leave goes by its dates and what waits is approved or rejected there. Their days are a line each.
- **Their tasks from Month,** and Back returns to the month.
- **The day opened from the calendar's month** has the same lines as the Day, with who booked whom ("by Asha").
- **Fixed with it:** a half day beside a full day reads "1½ days", as in Month, not "2 days"; the browser's tab says "Leave" on a
  person's leave; at large text a long name that asked for leave no longer pushes a day of the phone's calendar past the screen's edge.

**What the Crew will notice:** nothing.

**After the release, on its own:** nothing runs. One migration, two new reads for the Owner; no data changes.

## v4.19.1: Settings' quiet rows on a laptop with a touchscreen (`calm-settings-touch-laptop`)

**Not released yet.** As approved on 23 December, now on a touchscreen laptop too (your choice of 24 December). No migration.

### What the Owner and Admins will notice
- **On a laptop with a touchscreen** the rows of Task types, Job titles, Expenses, Custom fields and Templates are quiet too: the icons
  show on the row under the mouse. With a finger, tap the row's ⋯ for the same actions. Tablets and phones are as they were.

### What the Crew will notice
- Nothing.

## v4.19.0: The calm Attendance, Claims and Alerts (`calm-attendance`)

**Not released yet.** After Uploads, Settings and the small repairs. Release candidate: `calm-attendance` at the head named in
the READY FOR OWNER post. The Owner tags it after the walk (`docs/handoff/calm-attendance-owner-walk-script.md`).

**What ships (the Owner's approved pictures, 23 Dec 2026):**
- **Alerts, for the Owner and the Admins: a line an alert.** Who did what, by first name, then the one thing worth reading.
  One person's alerts of one kind on one day are one line ("Asha added 5 projects"): a tap opens them in place, and each opens
  its own record. Different answers never share a line. The amber hourglass stands on what still waits for you, until you decide
  it; a leave request's alert then says why it was asked for.
- **Alerts, for everyone:** All, Unread with its number, and Mark all read are one row. The two lines of an alert no longer run
  into each other. The Crew's alerts say their whole text.
- **Attendance › Leave requests (Admins, Crew):** what is coming up, the nearest first; then what is past; all the ones taken back
  are one line at the end. A tap opens a request, with Change, Ask to cancel or Withdraw.
- **Attendance › Attendance (Admins, Crew):** a line a day with its start and end, on the phone too, and a word only when the day
  was not an ordinary one. **On a laptop, too, a day of the last week now takes an overtime note.**
- **Claims › Extra work (Admins, Crew):** what they did comes first. Comp leave is one line; a tap lists each day granted.
- **Claims › Expenses (Admins, Crew):** To be paid first, with its sum, then Waiting, Rejected and Paid, each saying how many. A
  claim opens with its receipt. Everyone sees only their own claims, as before.
- The Owner's view of one person's leave and days is as it was.

**What the Crew will notice:** their leave, days and claims are shorter and in the order they need them. Withdraw, Change and Ask to
cancel are in the request or claim they open. They can look at a receipt they sent.

**After the release, on its own:** nothing runs. Three migrations, which only add. The Owner's end-of-day report, on the phone
too, says "1 task completed", "1 deliverable done" and "1 waits for you" when there is one.

## v4.18.0: One Uploads place, and the task page's new layout (`uploads-one-place`)

**Not released yet.** Ships on its own tag after its PR run, speed gate and the Owner's walk
(`docs/handoff/uploads-one-place-owner-walk-script.md`). The pictures were approved on 22 Dec 2026.

### What everyone will notice (Owner, Admins, Crew)
- **A task on a laptop has two sides.** The work on the left; your next step at the top right, and under it Chat or
  Details. The right side stays while you scroll. On a phone everything is where it was, with less on it.
- **The first line says when and where:** a shoot's day, time and place without a tap.
- **The status changes the moment you tap** Mark done, Approve or Request changes.
- **Files have one place, "Uploads".** One button opens only the ways you can use. A file is one row from the pick to
  Drive, with one ✕ that asks first.

### What the Crew will notice
- **Upload files** ("Add more" once there are some). A picked or dropped folder keeps its folders, and every file in it goes.
- **MaxOff asks before it is closed while files are on their way,** on any screen.
- **A stuck file no longer holds Mark done.** One that hasn't moved for 15 minutes says "Stuck"; add it again and it goes on.
- **"12 files received by link":** how many came from outside, and nothing else. It stays under a version that was sent back.

### What the Owner and Admins will notice
- **An Admin can add files to a task they run** without being on it, and create its upload link.
- **What came by the upload link belongs to the version:** counted, handed in, and ticked to redo like the others.
- **Stop link asks first,** with a tick to tell whoever marks the task done that the files are in.
- **"Has hand-in" is now "Takes files"** in Settings → Task types. On release day: off for Meeting, on for Shoot.

### What happens on its own
- A file that came damaged is sent again when it is added again. Once the good one is in, the damaged copy goes to Drive's
  trash.
- Two database changes. No file and no record is touched, except that files received by link before are placed in the
  version they came for.

### Also
- **One very long word** in a task's name no longer makes Tasks by day wider than the phone.
- **"Who's on it?" in New task** always asks who is free now, also after a task's ⋯ was opened for the same day.

## v4.17.1: Small repairs (`small-repairs`)

**Not released yet.** No new read, nothing looks different unless the fault was there. One migration, for the part nobody sees.

- **All tasks, on a laptop:** all six columns are on the page. What is long takes a second line in its own column: an address goes on
  under its time. Until now Type was cut off, and one long unbroken address pushed Primary owner and Client away too.
- **Edit on a task opens at once.** Its form is fetched while the ⋯ menu is read, no longer after the tap.
- **At a phone's largest text:** "Started working?" stays as wide as the phone, and in a review panel an answer stands under a long
  label instead of a letter a line.
- **On a laptop, a menu is as wide as its longest line.** In a project's Select, "Tick a stage" and "Edit" were as narrow as their
  button, and most lines broke into two or three; a deliverable's ⋯ did it too.
- **An Admin's Today:** a deliverable that was sent back says its project again, between the client and who sent it back. It went
  missing with the calm Today (v4.11.0).
- A menu's button that is greyed out while something is saved opens nothing.

**Nothing to see, with it** (`task-rule-once`): the rule that says who may see a task looks up who is asking once, instead of in each
of its conditions. The same people see the same tasks; long lists read less. One migration, `task_rule_once`: one function, replaced
with the same signature and grants.

## v4.17.0: The calm Settings (`calm-settings`)

**Not released yet.** Ships on its own tag after its PR run, the speed gate and the Owner's short walk
(`docs/handoff/calm-settings.md`). One migration, which only adds two reads.

### What the Owner will notice
- **Settings says what is set now.** Under each name: "Sunday · next Fri 25 Dec, Christmas", "7 types", "1.2 TB free of 2 TB".
  Amber waits for you: "2 can't be reached · 3 emails held back today". On a laptop Help stands beside the lists.
- **A tap on a row opens it.** Task types, Job titles, Expenses, Custom fields and Templates, on the phone too. On a laptop the
  icons show on the row you point at; the other rows show a quiet ⋯.
- **Notifications starts with who can't be reached,** each person once. Everyone else is one line, "Can be reached"; tap it to see
  their device and last delivery.
- **Emails held back by the daily limit move from Today to here,** as you asked on 23 December ("Move it to Settings"): today's and
  yesterday's, always in view, with the limit that held them and whether you can change it. On Today they are gone, also as the
  last line of Attention that the calm Approvals put back; the other things it put back stay.
- **Holidays read "Fri 25 Dec".**

### What Admins will notice
- The same lines and the same rows on their four sections. Their Notifications page is as it was.

### What the Crew will notice
- Nothing.

### What happens on its own
- Nothing. No data is touched.

## v4.16.0: The calm Reports, with App speed (`calm-reports`)

**Not released yet.** Right after v4.15.1, on its own tag. As approved on 23 December. No migration, and no figure, order or permission changes.

### What the Owner will notice
- **Reports, on the phone:** the small boxes of Tasks, Team and Money are quiet lines. The laptop keeps its boxes.
- **App speed**, new under More reports: which screens open slowly on the team's phones, against the release before. Tap a screen
  for its last 14 days. It never says whose phone it was.
- **One row of buttons** above every report, on the laptop and the phone.
- **Client work:** the four boxes at the top are one line, for By client and By Admin.
- **Where work is stuck:** Stuck now is as it was. The four cards under it are a line each with its answer; tap one to open it.
- **Tasks by person, on the phone:** a line a person. "All numbers" beside Sort brings the rest back. The two charts of late
  tasks open from one line under the list, on the laptop too.
- **Month:** the four small boxes are one line.

### What Admins will notice
- **Reports, Tasks you can see:** "Rework" is now "Sent back for changes" and "Acknowledgement lag" is "Task Noted after".
- **Reports:** Week, Month, Custom and the month with its arrows stand in one row; on the phone the month comes first.

### Mended
- An Admin's Reports said "Nothing handed in" under a real share, when only the period before had none.
- Tasks by person lost the people's names on a tablet, and said "See all 0" when only a freelancer was late.
- Reports moved as it loaded in a month without a late task, and with two long names under Most open.
- At very large text the four counts beside a ring lay over each other.
- Month close said "Achieved ₹0 → ₹0" for a deliverable without an amount; it says "Not priced".

**What the Crew will notice:** nothing.

## v4.15.1: A page that has come is always shown; one tap, one thing, on phones (`fix-grey-page`, `menu-one-tap`)

**Not released yet.** Two live faults, one tag, after one PR run and a short walk (`docs/handoff/fix-grey-page.md`,
`docs/handoff/menu-one-tap.md`). No migration. One more line in our correction of Next's router (ADR-0018, the Owner's yes of
23 Dec 2026).

### What the Owner, Admins and the Crew will notice
- **Fixed: on a weak signal, a task, a client or a person opens as soon as its page is there.** Until now a tap in the moment
  its row came into view could wait for a second answer that was slow or lost. The page had arrived and was not shown: a task
  kept its grey outline and then the list came back, a client or a person kept the list under "Still loading".
- **Fixed, on phones: a ⋯ menu, and any button that opens a menu, opens as the finger lifts.** It used to open as the finger
  went down, and for a button low on the screen the menu came up under the finger, so the same tap also chose a line. In a
  project's Select, "Tick a stage" could tick at once and "Edit" never showed its choices; a deliverable's ⋯ could add a revision
  round. Since v1.8.0 (24 Oct 2026). Laptops are as they were.
- **On a laptop, the browser tab then says the page's own name.** After a lost answer it kept the list's.
- **A mouse passing over Approvals asks for nothing** (`hover-rests`): on a laptop, a line's details are read ahead once the mouse
  rests on it, no longer for every line it crosses. Nothing looks different.
- Tap within a tenth of a second of a row appearing, and the page's loading picture can come a little sooner and its content a
  little later, 0.3 s at most.

### What happens on its own
- Nothing.

## v4.15.0: The calm Calendar (`calm-calendar`)

**Live since 24 Dec 2026, 00:22 IST** (pull request #256, `main` 453e705e). The Owner's walk passed 13 of 13 on 23 Dec.

**What ships (the Owner's approved pictures, 22 Dec 2026), for the Owner and the Admins:**
- **The Week** says each booking once: when, what, who. A booking an Admin can't open, or one your filters hide, says the time,
  who booked it and who is on it, never what it is, so nobody who is booked looks free. "Free" names one or two people, or says
  how many. A finished shoot is grey with a tick.
- **The Day, and the day on a phone,** say who booked whom, and when ("Ravi K · 11 am – 1 pm · by Asha"), who is on leave and
  who is free, by first name, beside or under the day's own lines. No headings, no counts.
- **A leave request still waiting** is an amber hourglass beside the name, on the laptop's month too; the words are one tap in.
- **"+ New task"** on the Day and the phone's day no longer repeats the date that is on the screen; it still opens on that day.
- The pop-up from the month and the phone's day sheet are exactly as they were.
- **Mended from the calm Tasks (v4.13.0): Edit's people list no longer moves under the pointer** (Owner and Admins). Who is free
  is asked for as the ⋯ menu opens, so the list stands sorted when the form comes; on a slow connection it is a grey outline
  until then. In New task the list still sorts itself when you set the date.
- **Fixed for everyone:** Back from a task opened in the Day view, or in the day under the calendar on a phone, returns to the
  day you had chosen. It used to show the day the calendar had opened on.

**What the Crew will notice:** Back returns to the day they were on, and on their calendar the white "now" line no longer runs
through a booking's name.

**After the release, on its own:** nothing runs. No migration.

## v4.14.0: The calm Approvals, with the Crew's week (`calm-approvals`)

**Not released yet.** Built on top of the calm Today and the calm Tasks. The Owner tags it after the phone walk
(`docs/handoff/calm-approvals-owner-walk-script.md`).

**What ships (the Owner's approved sample, version A, 22 Dec 2026):** the Owner's Approvals in the calm Today's rows. An
Admin's Approvals is exactly as it was.
- **One line a row:** a name and the one fact that decides it ("Meera · Absent (proposed) · Fri 18", "Kiran · ₹385 ·
  Food"), under each kind's heading with its count. A reason someone gave with a day stands under the line. Tap the line for
  everything else; Back returns to the same place.
- **A long group shows its oldest three, then "Show all 14",** so every kind that waits is near the top. One you opened stays
  open while MaxOff does. From an alert, the morning message, End of day, Month or Today's "+3 more", every line is open.
- **On a laptop, two columns:** people on the left, expenses and the Crew's tasks on the right.
- **A task's panel lists the files handed in, by name;** tap one to open it in Drive. Before, the task had to be opened first.
- **A leave can be approved in its panel too,** as attendance, expenses and tasks already could.
- **Approve all is quieter:** "Approve all…" beside the heading. It opens the whole group before it asks, so nothing is
  approved unseen. On-time days are still "Approve 5 on time…", with Undo.
- **Today's Needs you reads as it does.** A tap on a line opens the same panels as on Approvals (a leave can be approved
  there, a task lists its files), and "3 days proposed absent" opens Approvals with all three in view.
- **The Crew's "This week" on My Day is as calm as the Owner's** (approved as drawn, 23 Dec 2026): "4 – 5 pm · Rooftop site
  visit" with the place and the client under it, "Due 6 pm · Menu reel, first cut", "Holiday · Christmas". The amber "Due"
  label, "until 5 pm" and the arrows are gone; the whole line opens. On Tasks (laptop) the same line says a holiday or
  their own leave: their tasks stand once, in the list beside it.
- **Back on Today, which had left them out since v4.11.0** (the Owner's rule of 23 Dec 2026: nothing is lost without a yes):
  why someone asks to leave early, beside Approve; when an earlier day started; which day an expense is from and which half
  of a split day is comp leave; who has not noted a task ("Asha +2 not noted"); the emails held back always in view, with
  whether their limit can be changed; how many are free in "Show all 11 · 6 free · 1 on leave"; who booked you, in Team
  today; work an Admin still has to check, in This week; and an Admin's own comp leave by its name.
- **On a closed month, Reports → Month opens Approvals again** from "2½ days not decided at close", as on an open month.

**What the Crew will notice:** "This week" is shorter and quieter, and says the same.

**After the release, on its own:** nothing runs. No migration.

## The task lists stay quick (`task-list-plan`), its version set at the release

**Not released yet.** Nothing looks or works differently, and nobody sees one task more or less.
- **What ships:** Tasks, My Day, Today, Approvals and Calendar read the open tasks only, instead of every task ever made. So they stay as
  quick as tasks add up over the years.
- **On its own at the release:** two small indexes are added to the tasks table, in a few milliseconds.

## Speed, counted by MaxOff itself (`app-speed-data`)

**Not released yet.** Ships on its own tag, or with the next one: nothing on any screen changes. One migration, which only adds.

**What ships:**
- **MaxOff counts how fast its own screens open** on the team's phones, for the App speed page you approved on 23 December
  (Reports, the release after this one). The counting goes first, so the page has numbers from its first day.
- **Timings only, as you decided.** The screen, the milliseconds, the day and the version. No name, no role, no clock time,
  nothing that says whose phone it was; kept 30 days. A number needs 20 openings behind it before MaxOff will show it.
- **Never in anyone's way.** A phone sends one tiny message as MaxOff is put away, never while it is in use. If that fails,
  nothing is said and nothing is tried again.

**What the Crew and Admins will notice:** nothing.

**After the release, on its own:** phones start counting as they are used.

## v4.13.0: The calm Tasks (`calm-tasks`)

**Not released yet.** After the calm Today and the calm Approvals. Release candidate: `calm-tasks` at the head named in the
READY FOR OWNER post. The Owner tags it after the phone walk (`docs/handoff/calm-tasks-owner-walk-script.md`).

**What ships (the Owner's approved sample, 22 Dec 2026):** one Tasks page a role. A task is listed once, and whatever a line
leaves off is one tap in, with Back to the same place.
- **The Owner's Tasks:** "Needs you" is a name and why it needs you ("To approve" and its deadline, "2 days late", or
  "Not noted · 26 h" beside the photo of who hasn't). A shoot still to come says when it is ("Tomorrow, 2 pm").
  "Open tasks" goes day by day, the time and then the name, beside it on a laptop. A task handed in whose day has gone by
  says "Waiting for check".
- **The Admin's Tasks:** every detail stays. A task waiting for their check is a row under "Needs you", so no line counts it
  a second time and "Open tasks" no longer repeats it; "Urgent" and "High" and who still hasn't noted it stand on it. A shoot
  that is late or not noted is under "Needs you" only, with everyone on it, and back under "Upcoming shoots and visits" once
  it needs nobody. On a phone a task's name is never cut.
- **The Crew's My tasks:** each task says who is with them and what to hand in, and nothing is cut. "This week" beside the
  list (laptop) says only what the list doesn't: a holiday, their own leave.
- **A shoot whose deadline is not its end** says both, on the Admin's and the Crew's rows and in All tasks ("Today · 2 – 4 pm ·
  due 6 pm · Riverside Cafe"), as Today and My Day do.
- **New task, "Who's on it?":** "Free" is said once, by the heading, and people go by first name, so more of them are in view.
  Who is booked, by whom and when is still said.
- **In New task and Edit, the form stays still while MaxOff checks someone's day** (Owner and Admins). The answer used to push
  the form down, so a tap could land on the wrong field. In Edit, what is wrong with someone's day is said once, under the
  names. The people list beside the form still sorts itself when the answer comes, as before (Edit's is mended in v4.15.0).

**What the Crew will notice:** My tasks tells them more on each task, as My Day does.

**After the release, on its own:** nothing runs. No migration.

## A closed month stays as you closed it (`month-close-saves-reports`, its number comes with its slot)

**Not released yet.** Ships on its own tag before 6 January 2027, after its PR run, speed gate and the Owner's short walk
(`docs/handoff/month-close-saves-reports.md`). Two migrations: one only adds, one switches off the email of the 08:00 message.

### What the Owner will notice
- **Closing a month keeps every report of it.** Month, Tasks by person and Client work stay as they were at the close, as
  Revenue does. By the month's name they say "Closed 2 Jan · saved figures".
- **Tap that line to see what has moved since:** Month close lists who, report by report, before the amounts. Correct saves
  today's figures as a new version, and the pages then say "Corrected 8 Jan · saved figures".
- **A closed month holds its own work only.** Open and Overdue on Tasks by person can drop at the tap on Close: a task due
  after that month is on this month. The sheet says so.
- **Revenue, Last 6 months:** a closed month shows its saved figure, as its page does.
- **Always today's figures:** Expenses to pay and "To pay", a person's own month, a client's page, Where work is stuck.
- **Your 08:00 morning message comes as a notification only,** no longer by email too, as you asked on 23 Dec. The words are the
  same, and tapping it opens Today. Without a phone with notifications on, no email replaces it. Your weekly summary still
  comes by email.

### What Admins will notice
- **Today, My clients: both numbers are back.** Each client says what is overdue first, then its open tasks and the deliverables
  done ("1 overdue · 3 open tasks · Deliverables 4/6 done"), in one line under the name. The Owner asked for this summary on
  17 Dec; the calm Today had left one of the two out (`docs/handoff/today-client-counts.md`).

### What Admins and the Crew will notice
- **Extra work fits the phone.** A note answered with "Counted as a day worked" made the whole page wider than the screen. The
  answer wraps now, and the bottom menu and the Add note form stay whole.
- Nothing about closing a month: only the Owner sees that a month is closed.

### What happens on its own
- The emails of the 08:00 message stop with the release.
- A month is closed only when the Owner closes it, from the first month that has an amount.

## Google Drive: ready for the studio's own Google app (`phase-v55`)

**Not released yet.** Ships on its own tag after its PR run and the proof on staging (`docs/handoff/phase-v55.md`). It
prepares the Drive connection for pasted Drive links, which come later. Nothing about adding, opening or leaving out files
changes.

### What the Owner will notice
- **Settings → Google Drive says what is true today:** handed-in files and files sent by an upload link are saved there. It
  no longer promises that archiving comes later.
- **Later, once the studio's own Google app is set up:** the same page asks you to reconnect once, says what Google will ask,
  and then reads "Through the studio's own Google app." Reconnect with the same Google account.

### What Admins and the Crew will notice
- Nothing.

### What happens on its own
- One database change: MaxOff remembers which Google app made the connection, and renews it with that one. No data is touched.

## v4.11.0: The calm Today (`calm-today`)

**Not released yet.** The Owner walked it on 23 Dec 2026 and approved it (`docs/handoff/calm-today-owner-walk-script.md`). It goes
out on its own tag once its pull request's full run is green and it is on `main`.

**What ships (the Owner's approved sample, 22 Dec 2026):** three calmer first screens. Nothing is said twice, and whatever
a line leaves off is one tap in, with Back to the same place.
- **The Owner's Today:** every line is a name and the one fact that decides it ("Meera · Leave · Thu 24 – Sat 26").
  How long something has waited shows only from a day, in words ("Waiting 1 day"). Attendance and the month's revenue are
  one line each. Team today is a line a person, with when and who booked them; someone away who is still booked says both, and a
  leave request still waiting is an amber hourglass beside the name. On a full day it shows five lines, then "Show all 11 ·
  1 on leave". This week is the time and the name, only for what is still to come, and who is away from tomorrow, until when.
- **The Admin's Today:** the same sections, each task saying when and who, with one chip for why it is there. A client
  says one thing: what is late, or how much is open. A deliverable names its client; its project is in its panel.
- **The Crew's My Day:** each task says when, where, for whom, who is with them and what to hand in. This week shows what
  else is coming, without repeating the list.
- **A deadline that is not the end of the shoot** is said beside its time ("Mon 21 Dec · 2 – 4 pm · due today, 6 pm").
- **First names in these lists** (the last initial only when two people share one); full names one tap in.
- **The date stands alone under Today's title** on a laptop, as on a phone: "Hello, ‹name›" is gone. My Day keeps it.
- **Fixed on the way:** on a phone the day's line cut "waiting for approval"; By Admin, Revenue, Thresholds and
  Notifications opened from Today now go back to Today.
- **A request to change an approved leave says so.** The Owner sees "Change to half day" and which leave it changes; the
  person sees "Change of leave on 1 Feb – 3 Feb 2027" on the new request. It used to look like one more new request.
- **When a weak signal or an update loses part of Today,** only that part says so ("Couldn't load 2 leave requests." with
  Try again) and the rest stays. For the Owner's approvals and an Admin's client work the whole screen used to become
  "MaxOff was updated".
- **A Crew member with nothing ahead** sees "Nothing else this week." beside the list on a laptop, on My Day and Tasks;
  the column used to be empty. A phone leaves it out, as before.

**What the Crew will notice:** My Day tells them more on each task: who else is on it and the start of the brief. This week
there no longer repeats the list, and a task they finish leaves it. A change they ask for to approved leave says so on
its own line in Leave.

**After the release, on its own:** nothing runs. No migration.
## Phone speed timing (`phone-speed`)

**Not released yet.** Ships on its own tag, or with the next one: nothing on any screen changes.

**What ships:**
- **Real speed from the team's own phones** (owner 2 Dec 2026). Each screen a phone opens from the server, by a tap or
  by opening the app, reports two times: tap to the server's first answer, and tap to the whole answer being in. With
  them go the kind of screen ("a task", never which one), the MaxOff version, whether it was a tap or the app being
  opened, and whether the server was only just starting. Laptops send nothing, and the wait on a back is not measured.
- **Nobody is named.** No name, member, role, record, search text or IP address is sent, and nothing in a time links it to
  a person or to an error report. The screens only the Owner opens are left out, because their name alone would say who
  it was. Sentry keeps the times 30 days.
- **Less sent on every tap.** The error reporter used to send two small requests each time a screen opened, with the
  member's id and the time. Nothing used them; they are switched off. Errors are reported exactly as before.

**What the Crew will notice:** nothing.

**After the release, on its own:** phones start reporting as they are used; the first comparison is possible after the
release that follows. The day-after look: `docs/runbooks/phone-speed.md`. No migration.

## v4.10.3: Text and date limits, and the Owner's own tasks (`v75-protections`)

**Not released yet.** Ships on its own tag, after v4.10.2. No screen moves or looks different. Four expand-only migrations.

### What anyone might notice
- **"Check the year."** beside a date outside 2000 to 2100. What you typed stays there.
- **Text limits.** Spaces at the two ends are taken off. A text with no limit of its own takes up to 5,000 characters, a
  name in a list up to 200.
- **Chat:** up to 60 messages in five minutes from one person on a task. The next waits in the box.
- **A task only the Owner is on is the Owner's own.** An Admin sees it when they made it or check it; the Calendar and
  People show that the Owner is busy.
- **Alerts about a task go to the people who can open it.**
- **When your session has ended,** a tap says "You're signed out" and keeps what you typed. Sign in brings you back to the
  page.

### What happens on its own
- An upload link takes 120 files on their way at once; the next starts when one is done, or has stopped moving for 15
  minutes. A handed-in file that has not finished in 8 days is let go, as a link's already was.
- Error reports say what broke and where, without people's names, file names or amounts.
- A rare "Couldn't reach MaxOff" on a good connection is gone: a tap that MaxOff passes on inside, right after one of its
  timed jobs.

**What the Crew will notice:** nothing, unless their session has ended while a page was open.

## v4.10.2: Every tap counts (`fix-taps-text`)

**Live since 23 Dec 2026, 07:52 IST** (tag `v4.10.2`, main `b2f3cd46`), after the Owner's walk the same morning
(`docs/handoff/fix-taps-text-walk.md`). The Owner's first morning message came at 08:00 that day. Bug fixes only: no screen is redesigned.

### What everyone will notice (Owner, Admins, Crew)
- **A quick tap never shows an empty page.** Tapped while a page was still opening, the next one could stay blank until
  it was ready. Its outline now shows at once.
- **A click held while the page arrives still counts.** With a mouse, a back arrow pressed on the loading screen and let
  go on the page did nothing.
- **A row in More answers at once.** The tap shows first, then the sheet closes.
- **Chat keeps what you are typing.** Words typed while the message before them was still being sent disappeared.
- **A claim or an extra-work note you are typing stays open** when the list behind it updates. It used to disappear with
  everything you had typed, when it was your first one.
- **Large text on a phone:** This week, Team today, the risks on Today, the End of day chips, the line about hidden clients, "Sign
  out of this device" and "Export everything" wrap instead of being cut or running off the screen. At normal text size
  nothing changes.

### What the Owner will notice
- **Amounts on Revenue are whole, and line up.** On a laptop, amounts of ₹1 lakh and more lost their last digit in By
  category and By client.
- **Your 08:00 morning message now arrives,** every day, by notification and email: how many decisions wait for you, who is
  behind, and one line on yesterday. It was approved on 30 Nov, but nothing was starting it. The first one comes the
  morning after this release.

### What the Owner and Admins will notice
- **A decision is saved even if you refresh or move to another page at once.** Two rare cases lost one without a word:
  Mark done on a deliverable, tapped in the first moment of a page; and Approve, Approve all or Mark done followed by a
  reload within the 6 seconds of Undo.

### What changes in Hand-in
- **Google's daily upload limit:** the files say "Waiting" and carry on by themselves while MaxOff stays open; one you
  leave out meanwhile stays out. Before, they failed.
- **Put back always ends, so it never blocks Mark done for good.** A file that can't be brought back stays left out,
  and the row says so. A file somebody renamed or moved in Drive can be put back too, and so can one left out just as it
  finished uploading. A file that was damaged on the way can't: it is added again.
- **A freelancer's coordinator** who isn't on the task can add files for them while it is on hold, and leave out what
  they added.

### What happens on its own
- The Owner's morning message, every day at 08:00.
- Two database changes: hand-in's Put back, and the timer of that message. No data is touched.

## v4.10.1: Steadier when part of a page doesn't load (`fix-startup-crash`)

**Merged 22 Dec 2026** (PR #244, main `086fa78e`; the tag `v4.10.1` goes on that commit). No screen is redesigned, no migration.

### What everyone will notice (Owner, Admins, Crew)
- **A dropped connection no longer brings up the "MaxOff was updated" card** (it could, when the live bell or pull to
  refresh was lost to a weak signal). MaxOff asks its server first and shows the card only when there really was an
  update.
- **Two small notification parts no longer take the whole app away when they don't load:** the background check of this
  device, and the "Turn on notifications" band. The page stays as it is.
- **In a tab left open over an update,** a small part that can no longer load, such as the sidebar's names on a laptop,
  now brings up that same card instead of doing nothing. The card never reloads by itself.
- **Me → Your devices:** after you turn notifications on there, this phone says "This device" straight away. It used to
  offer "Remove" until the next visit.
- **Hand-in:** a left-out file is matched with Drive before it is put away.

**Not in this release:** when a bigger part can't load, such as the New task form or the approvals on the Owner's Today,
the full-page "MaxOff was updated" still takes the screen's place, on a dropped connection too.

### What happens on its own
- A script error that every page threw in the background is gone. Nothing looked different because of it.
- MaxOff's server program is about a tenth smaller. Opening MaxOff should feel the same as before.
- **This release touches the production smoke script:** the check after each deploy (`scripts/smoke-deploy.sh`) now fails
  if that script error comes back.

## v6.5: Team view

**Released 20 Dec 2026** (tag `v4.10.0` on `2d438499`, PR #241). Notes as written before the release:
Release candidate: `phase-v65b` at the head named in the READY FOR OWNER post. Ships on its own tag
after the sidebar release. The Owner tags it after the Owner's phone walk (`docs/handoff/v6.5-owner-walk-script.md`).

**What ships (the approved samples S1, S2 and S3, 19–20 Dec 2026):**
- **Team today on Today** (the Owner and Admins): Free now, Booked today and On leave, then one line per person: who is
  booked and when ("Ravi · 2 – 4 pm · booked by Asha", the type shown by its colour dot), who is free, who is away; "Leave requested" in amber, counted in no tile; five lines, then
  "Show all"; "Calendar ›" opens today's Day. Bookings and leave only, never attendance. No freelancers.
- **Tasks**: "Upcoming shoots and visits" for Admins and the Crew (today and the next six days, listed once; the tasks each
  person can already open, so an Admin never sees the Owner's own: those show only in People as "booked by Owner"); for
  everyone, a shoot, visit or meeting row says its day, time and place instead of "Due …", on Tasks, All tasks (whose
  column is now "When") and My Day.
- **People for Admins**: Today in words ("Shoot … · booked by you", "Free all day", "On leave · back Wed 23", "Leave
  requested") and Next booked, the next booking however far ahead. Freelancers show neither. The Owner's People page is
  unchanged.
- **First names in these short lists** (owner 20 Dec 2026): Team today, the Upcoming rows and People's Today and Next
  booked name people by first name, with the last name's initial only when two people share it ("Ravi K"). Person
  pages, reports and People's name column keep full names.
- **Shorter times everywhere** (owner 20 Dec 2026): "6 pm", "2 – 4 pm", "11 am – 1 pm", "9:30 am": the minutes only
  when not :00, am/pm once when a range shares it. Calendar, bookings, deadlines ("Due Sat 19 Dec, 6 pm"), attendance
  ("work starts 10 am"), reminders, This week, notifications and chat. Time fields keep their usual picker, and the
  master export keeps "6:00 pm". Alerts already sent keep their words.

**What the Crew will notice:** Upcoming shoots and visits on their Tasks (their own), their shoots' rows saying the
time and place, on Tasks and My Day, and shorter times everywhere ("Due 6 pm", "work starts 10 am").

**After the release, on its own:** nothing runs; two expand-only migrations: `v65_team_view_reads` adds the two reads
People uses, and `v65_compact_db_times` makes the times in new alerts short.

## Laptop sidebar: slimmer, with an icon rail (`sidebar-rail`)

**Released 20 Dec 2026** (tag `v4.9.0` on `877612e2`, PR #240). Notes as written before the release:
Ships on its own tag after its PR run, speed gate and the Owner's walk. Laptop only;
phones keep their bottom bar.

### What everyone will notice (Owner, Admins, Crew)
- **A slimmer sidebar.** As narrow as each role's own longest row allows, every label whole: 184 px for the
  Owner and Admins, 156 px for the Crew (it was 240). Two names are shorter everywhere (sidebar,
  More, Me, page titles, the guide): **"Attendance & leave" is now "Attendance"** and **"Extra work &
  expenses" is now "Claims"**. Their tabs are unchanged (Leave requests · Attendance, Extra work · Expenses).
- **Collapse it to icons.** A small panel button at the top right of the sidebar, beside "MaxOff", shrinks it
  to a 64 px row of icons; the page gets the room. Point at an icon for its name; counts stay on the icons;
  the screen you are on stays marked. Point at (or tab to) the M at the top and it becomes the expand button.
  **Ctrl+\\ (⌘\\ on a Mac)** switches both ways, except while typing in a field.
- **Smooth, and remembered.** The names fade, then the sidebar slides (about a fifth of a second); opening, it
  slides, then the names fade in. Each computer remembers its choice, and pages load at the right width with
  no jump. With "reduce motion" on, it switches at once. The back button is unaffected.
- **Fixed v6.0 walk items:** on a laptop, a page's top-right button (e.g. Attendance's Request leave) no longer
  covers the bell and photo when the page is scrolled; on a phone's month, a day with only a leave request
  shows an amber bar, not a grey one, and the full month shows the person's photo with an hourglass (the words
  "Requested" where there is room, in the day sheet and for a screen reader). The Owner's tab title for one person's
  attendance and leave says "Name · Attendance".

### What happens on its own
- Nothing: no database change, no job.

## v4.8.1: Crash reports

**Released 20 Dec 2026** (tag `v4.8.1` on `a184d2df`, PR #239). When a request or a timed job fails outside MaxOff's own pages (error 1101), a crash report now goes out, so the cause can be found.

### What everyone will notice (Owner, Admins, Crew)
- Nothing. What people see is unchanged.

### What happens on its own
- A crash report is sent only when such a failure happens. No database change.

## v6.0: Admin calendar

**Released 20 Dec 2026** (tag `v4.8.0` on `5055dbe5`, PR #238). Notes as written before the release:
Release candidate: `phase-v60` at the head named in #89's READY FOR OWNER post. Ships on its
own tag in the one-at-a-time queue (after v5.5). The Owner tags it after his phone walk
(`docs/handoff/v6.0-owner-walk-script.md`).

The calendar now says, for every day, who is busy, who is away and who is free, and New task asks what kind of
task it is first, then shows who is free at that time.

### What the Owner will notice
- **Every day says Busy, On leave and Free.** Open a day (a day of the month on a phone, a day box on a laptop):
  under the day's own events and tasks come three lists. **Busy** names each booking: the person, the kind of
  task with its colour, its time ("2:00 pm – 4:00 pm", or "All day" when it has a date but no time) and who
  booked it ("booked by you", "booked by Asha"). **On leave** names who is away ("· Half day", "· Comp leave").
  **Free** names everyone else. This replaces the one "Who's free" line.
- **"Everyone is available" only when it is true.** It shows only when nobody is booked and nobody is away. With
  someone away and nobody booked, the day says "Nobody busy". An empty list says "Nobody". A leave request still waiting is
  not leave, but the day never says "Everyone is available" while anyone has one: the person is listed under "Leave
  requested", never under Free. In New task's "Who's on it?" a request is under Busy then with a "Leave requested"
  chip, and a deadline type shows Free, Busy, On leave, Half day or Leave requested beside each name (Busy only
  from bookings, never from tasks due). (The owner's audit of the live app, 19 Dec.)
- **Leave is said once, in one set of words.** Approved leave is in On leave and no longer also a chip in the day.
  A holiday, the weekly off and a leave request keep their chips. Leave reads "On leave", "Half day", "Comp leave"
  (you only) or "Leave requested" everywhere in the calendar; where a day is narrow the bar shows the name beside
  the leave icon, never a shorter word.
- **From your audit of the live app (19 Dec):** the laptop's day popup is as wide as it needs: today's width, wider only when the Busy table's one-line rows need it (up to 720 px); what was not entered is left out (no empty "On leave", "Free" or "Busy" group, a "—" in an empty Week cell); a whole day off made of two approved halves reads "On leave", never "Half day"; a shoot marked done frees its people that day (your decision, 20 Dec); freelancers are never in Busy, On leave, Leave requested or Free, nor any count (their events still show), and New task lists them last under "Freelancers", by name only (your decision, 20 Dec); a waiting leave request is the same amber everywhere and keeps its status in the month; a deadline's day carries to When when the type moves to Shoot; a done shoot has a ✓ on the phone's month; "Leave requested" is said once, as its amber chip; a weekly off says "Weekly off"; Day event rows are two lines (the title, then place · client · people); the Week lists one event a line and a booking as name · time; a cut month strip shows its full words on hover; New task on a weekly off or a holiday says so above Who's on it?;
  Filters apply the moment you choose (no more "Applied when you close this"); a deliverable on the laptop month
  still reads client first, "Client · Reel 1", as today (you read the month as which client is due when);
  the Week names what is due ("Due: Edit reel, Client · Reel 1") instead of "2 due"; the Crew's hour grid names each task due above the
  hours and opens at the start of the working day.
- **The laptop's Day is a page, not an hour grid.** The week's seven days sit along the top as buttons. On the
  left, the day's **Events** (time, kind, title, place, then the client and the people), **Due · n** and
  **Client work · n**. On the right, the **Crew** card ("Crew · Sat 14": Busy, On leave, Free) with
  "+ New task on Sat 14 Nov".
- **The laptop's Week is a table.** One row a day: the events and what is due, who is booked, who is on leave and
  who is free. Click a row to open that Day.
- **The day on a phone is rows.** Under the week strip or the small month: "Tasks · n", "Client work · n", a
  "Crew busy · n" card, "On leave" and "Free", and **"+ New task on ‹day›" pinned above the bottom bar**. A day of
  the full month opens a sheet with the same rows.
- **New task asks the type first.** Until a type is chosen the form shows only a greyed Title, and Create task
  waits. Then it asks only what that kind of task needs:
  - a **shoot, visit or meeting** (any type that goes on the calendar as an event) asks When, From and To, and
    Where when the type has a place. Its deadline is the end of the event: "Done by Tue 15 Dec, 4:00 pm · the
    end of the event" ("the end of the meeting" for a meeting). Tap **Change** to set it yourself;
  - **any other type** asks one deadline, as before.
  - Start from (a template), Purpose and Checked first by now sit under **More options**, after the type.
- **"Who's on it?" shows who is free at that time.** On a phone, **Add a person** opens it as a sheet; on a
  laptop it sits beside the form. It follows the date and time as you change them.
  - For an event, two groups. **Free then**: nothing clashes (a booking earlier or later that day is still said;
    a half day reads "Half day that day", a request "Leave requested"). **Busy then**: a booking at that time,
    said by its kind, time and who booked it, with an amber **Clashes** chip; a full day away reads "On leave
    that day" with an amber **On leave** chip.
  - For a deadline only, one list with each person's day: their bookings, "2 tasks already due" or
    "Nothing that day".
  - It never stops you. Anyone can still be picked; the warning reads "Ravi clashes with Shoot 2:00 pm – 4:00 pm ·
    booked by Asha" and is recorded as today.
- **The people chosen are chips** with what the list said of them ("Free", "Clashes", "On leave"…). From two
  people, a **Primary owner** list says who marks it done (it replaces the round buttons).
- **Edit task uses the same form**, and "+ New task on ‹day›" from the calendar opens it on that day.
- **A shoot with a date and no time is busy all day.** It now clashes with anything else that person has that
  day, in the calendar's Busy ("All day"), in Who's on it? and in the clash warning ("Busy all day on 3 Oct").
  Before, it clashed with nothing.

### What Admins will notice
- Everything in the Owner's list above, over the people they can see. **Other people's bookings say only the kind
  of task, its time and who booked it, never its title, client or place.** The Owner's shoots read "booked by
  Owner". The Owner is never listed as Free or On leave. An Admin reads "On leave" and "· Half day", never the
  kind of leave.
- **The bookings an Admin made count.** Before, an Admin who had booked two people for a day could read
  "Everyone is available" on it.
- Their Day says **"Your events"** on the left; the phone's day says "Your tasks · n".
- **People:** someone with a shoot today that has no time shows Busy for the whole day.

### What the Crew will notice
- **Nothing changes.** Their calendar (with its hour grid), My Day and Suggest a task are as before, and they
  still see nobody else's bookings. Crew never put anyone on a task, so the new clash rule reaches them only
  through the Owner and Admins: someone booked for a whole-day shoot now shows as busy to whoever books them for
  something else that day.

### Not in this release
- **Team today** on Today, **Upcoming shoots and visits** on Tasks and People's **Next booked**: v6.5.
- The phone's calendar keeps its three sizes (week, small month, full month); there are no Day · Week · Month
  tabs on a phone.
- A half day has no morning or afternoon, so Who's on it? never says which half.
- The Free list names everyone, with no "and 12 more".
- The Owner's guide has no picture of the laptop's Day or Week; it describes them in words.
- The faint dates of the next and previous month in the phone's month are unchanged (on the list for later).

### Speed
**The gate: closed by a same-machine comparison** (25 Nov). The paired CI probes beside a preview of `main`
passed `/calendar` and `/tasks` for the Owner and an Admin (the screens this release changes), and failed a
different set of other screens on each run, including screens with no v6.0 code. Both trees were then built and
served side by side on one machine against one database, every database read logged:

- **Every screen asks the database exactly the same things** for every role, except the calendar, where one read
  also asks who created each event (one read either way).
- **No screen finished later.** Last byte, `main` → v6.0, median ms, at local latency and with every read held
  150 ms and six at a time (as the Worker does):

| Screen (role) | Local | Reads held 150 ms |
|---|---|---|
| Calendar (Owner) | 64 → 52 | 650 → 645 |
| Calendar (Admin) | 76 → 75 | 825 → 817 |
| Tasks (Owner) | 46 → 45 | 498 → 500 |
| Tasks (Admin) | 48 → 50 | 499 → 500 |
| Leave (Admin) | 30 → 27 | 188 → 188 |
| Approvals (Owner) | 23 → 27 | 179 → 176 |
| Today (Owner) | 56 → 56 | 657 → 658 |
| Today (Admin) | 63 → 58 | 662 → 665 |
| Calendar (Crew) | 65 → 63 | · |
| My Day (Crew) | 53 → 57 | · |

  Leave (Admin) and Approvals (Owner) were the two screens slow in two CI runs; the same reads in the same order
  and these numbers say that was preview-to-preview noise. The full table is in `PROGRESS.md` (25 Nov).
- **First-load JS:** the calendar 709.1 KB (budget 712.0, was 711.8), Tasks 658.1 KB; no budget raised.

### Under the hood
1. One database change, an addition: the availability function keeps its name, columns and permissions, and
   says for each booking its kind of task and who booked it; a date-only event counts as busy all day. It never
   returns a title, client, place or task.
2. No new read: the calendar builds Busy, On leave and Free from what it already reads, and Who's on it? asks
   once for everyone per day, the same answer the clash warnings use.
3. A flaky back-gesture test was fixed at its cause (it pressed back before the page was ready). No app change.

### Deploying
- **Any time of day.** The one migration re-creates `member_availability()` with the same signature, columns and
  grants; no table, policy, index or data write.
- **No new secret, variable, cron or Worker setting.**

### Migrations (expand-only)
1. `20261219120000_v60_availability_bookings`

### Rolling back
The new database stays; only the Worker goes back, and **nothing needs switching off first.** The release
before reads each booking's start and end only and drops a booking with no start, so it shows what it showed
before (a date-only event is not busy for it).

### The Owner's phone walk
`docs/handoff/v6.0-owner-walk-script.md`: the day's Busy / On leave / Free, Day and Week, Who's on it?, New task
type first, Edit, the "Everyone is available" fix, the guide, back on each sheet, and the owner's choices to
confirm.

### The team message (WhatsApp, after the deploy)
> MaxOff is updated (v6.0). Admins: the calendar now shows who is busy, on leave and free each day, and New task
> asks the type first and shows who is free at that time. Crew: nothing changes for you. Everything is in
> Me → How MaxOff works.

## v4.7.2: The Owner's audit fixes

**Released 19 Dec 2026** (tag `v4.7.2` on `480b4687`, PR #237). Notes as written before the release:
Release candidate: `fix-v472`, on top of v4.7.1.

### What the Owner will notice
- **Clients:** each client's "N open" counts open deliverables in every cycle, not only this period's, and "N late" counts them as the client's page does: a deliverable left undated in an ended cycle is late (it read "Nothing due"). Under the list, "+N other clients with open work (1 Paused)" names the clients the State filter hides; a tap shows every state.
- **A client's page:** a project with nothing planned this cycle but work still open from another says "Nothing planned in this cycle yet · still open from another cycle:".
- **Reports:** the outside-period line on Client deliverables is red; "Revision loops" is now "Sent back for changes".
- **Approvals → Attendance:** "Approve all" works as on Today: "Approve all N on-time days…" covers only the days where the person chose Present and started on time, lists each person and their start time, and can be undone for 6 seconds. Every other day stays its own row. An on-time Present waiting reads grey, not amber.
- **Approvals → Tasks:** the review sheet has a green Approve beside "Request changes…".
- **Tasks:** a task waiting for your approval shows its state chip once (no extra "To approve" chip or note).

### What Admins and the Crew will notice
- **The task page shows the priority only for High and Urgent** tasks.
- **Admins:** Approve in the task review sheet, as the Owner.
- **The tab title** says "Task" while a task opens from an alert, never blank.

## v4.7.1: The tab's name, Leave out

**Released 19 Dec 2026** (tag `v4.7.1` on `d8c0fa80`, PR #234). Follow-ups from the Owner's check of v4.7.0.

### What everyone will notice (Owner, Admins, Crew)
- **The browser tab names the task you open.** It says "Task" while the task loads, then the task's title. It never shows the name of a page seen before.
- **Leave out is one button from adding to sending.** A tap on it just as a file starts to send is no longer lost. Once a file says "Left out", its Leave out button is gone.

### What happens on its own
- Nothing: no database change.

## v4.7.0: Hand in work (v5.0 on the roadmap)

**Released 19 Dec 2026** (tag `v4.7.0` on `8d8b948a`, PRs #230 and #232). The people on a task hand in their photos and videos inside MaxOff, and the task page is tidier.

### What the Crew will notice
- **Add photos and videos on the task.** The Hand-in panel sends them straight to the studio's Google Drive at full quality; MaxOff keeps no copy. Keep MaxOff open until every file says "In Drive".
- **Mark done hands them in as a version** ("Hand-in v1 · 12 files"). If changes are requested, new files go into v2, and v1 stays as it was. Files are never required.
- **Leave out** takes back a wrong file before Mark done. One still uploading stops; one already in Drive goes to Drive's trash for 30 days, and **Put back** returns it until the task is marked done.
- Everyone on the task can add files. Only the primary owner marks it done.

### What the Owner and Admins will notice
- **Each version on the task page:** who handed it in, when, the note and the files. The Owner and the task's Admins can open each file in Drive. Approvals says it too ("v2 · 14 files").
- **Request changes lists the files.** Tick the ones to redo; they are named in the reason.
- **The Owner:** Settings → Task types has "Has hand-in", on for every type. Untick it for a type that never has files, such as a meeting.

### What everyone will notice
- **The task page keeps one order:** Hand-in, the brief, the stages. Your next step sits in a box at the top right on a laptop, and in the bar at the bottom on a phone.
- A completed task shows no due date, and its stages fold to one line. The stage controls sit behind "Edit stages".

### What happens on its own
- When a redo is handed in, the files ticked for redoing move into the task folder's "Earlier versions" folder in Drive.
- When the studio's Drive is nearly full, a file that would not fit is refused, and the Owner is told once a day.

## v4.6.3: Back from a day, to the person's month

**Released 17 Dec 2026** (tag `v4.6.3` on `c5233bef`, PR #229). In Reports → Month → a person → a day, the back button at the top returns to that person's month. It went to People before. Owner only; Admins and the Crew notice nothing. Nothing runs on its own.

## v4.6.2: Reports polish, the second half

**Released 17 Dec 2026** (tag `v4.6.2` on `525c8ae8`, PR #228).

### What the Owner will notice
- **Where work is stuck:** Stuck now shows 8 rows on a laptop and 4 on a phone, then "+ n more"; "Show fewer" closes them again.
- **Month:** when every approved claim is paid, Expenses to pay is one line. The "Also" column goes when nobody has anything in it.
- **A person's month:** "Days away" says what it is made of ("1 leave + 1 absent"). The line for their tasks says how many are open and how many are overdue.
- **Revenue:** two or more months in a row with no revenue fold into one line ("No revenue Jul–Sep"), and a key says what the bars mean. "Additional Work" is now "Extra work" everywhere.
- **Exports:** "Export everything (.md)" is one full-width button.

### What Admins and the Crew will notice
- Nothing.

### What happens on its own
- Nothing: no database change.

## v4.6.1: Reports polish, the first half

**Released 17 Dec 2026** (tag `v4.6.1` on `84803b2f`, PR #227).

### What the Owner will notice
- **End of day:** the tile "Wait for you" is now "Waiting in Approvals". On the month's calendar the bars are no longer capped, and a day with overdue work shows the number in red. In an Admin's sheet, each overdue deliverable says how late it is ("3 days late"), oldest first.
- **Tasks by person:** one heading line (Person · Done · Open · Overdue · Sent back · First handed in · Noted within), numbers instead of bars, and a small note under the table on what each one counts.
- **Late and overdue tasks:** the two charts show only from three late tasks.

### What Admins and the Crew will notice
- Nothing.

### What happens on its own
- From this release on, each day's saved report keeps the dates of its overdue deliverables. Days saved before it show no "days late".

## v4.6.0: The Admin release (v3.14 and v3.16 on the roadmap)

**Released 17 Dec 2026** (tag `v4.6.0` on `2bda9ea9`, PR #223). Three things change for Admins at once: their Reports, dates on deliverables, and a client's Overview.

### What Admins will notice
- **Reports** opens on this month with four cards: Your clients, Where your deliverables sit, Tasks you can see, and Who is loaded this week. It never shows money.
- **Dates first.** Add deliverable asks for a planned date; "Not sure yet" adds it without one. A project lists "Needs a date" first, and Today shows "Date 3 deliverables" until each has a date. **Set dates** gives several their dates in one go.
- **A client's Overview** has the work on the left and the client on the right on a laptop, and one column on a phone. It starts with what needs a date, then each active project with its next deliverable and a one-tap tick of its next stage.
- **Their own client's page** has the Deliverables card the Owner sees, without money.

### What the Owner will notice
- A client's Overview opens on the deliverables summary. "Needs a date" shows only for a client the Owner runs.
- On Reports, the On time line reads "84% by now in Nov".

### What everyone will notice (the Crew too)
- On a laptop, a click anywhere on a date or time field opens its calendar.

### What happens on its own
- At 08:00 on each working day, an Admin with undated deliverables gets one notice, until every one has a date.
- After 2 working days without a date, the Owner gets one notice a morning for each Admin, naming the oldest.

## v4.5.2: Mark one claim paid

**Released 15 Dec 2026** (tag `v4.5.2` on `95eb35c9`, PR #221). Notes as written before the release:
Release candidate: `fix-v452-claim-mark-paid`, on top of v4.5.1.

### What the Owner will notice (People → a person → Month)
- **"Mark paid" is back on each approved claim**, so one claim can be paid on its own (it went missing in v3.12's redraw). "Mark paid" at the top still pays them all.
- **Reports → Month:** the Expenses to pay card no longer sticks out at large text when an earlier month's claim is unpaid.

### What Admins and the Crew will notice
- Nothing.

## v4.5.1: Upload counts

**Released 11 Dec 2026** (tag `v4.5.1` on `472652b2`, PR #220). Notes as written before the release:
Release candidate: `fix-v451-upload-counts`, on top of v4.5.0.

### What the Owner and Admins will notice
- **A folder binned or deleted in the studio's Drive reads "Removed in Drive" for every file at once** on the uploader's sheet. Before, files looked at in the last 10 minutes could still say "Done" beside the ones already marked removed.
- **The Uploads card counts only what Drive still has.** Files removed in Drive are left out of the totals and named apart: "1 person · 118 of 118 files · 363 MB · 118 removed in Drive" and, on the person's row, "118 of 118 done · 118 removed in Drive" (before: "236 of 236 files · 725 MB"). A stopped card's summary does the same.
- A file sent again right after its folder was found binned goes into a folder made again, not into the bin.
- **Totals across links count each person once** (one person who used two links was "2 people"), and the **All files received** box shows the same totals as the card, on every link (it read "0 files · 0 bytes from nobody yet" after Make a new link).
- **A person's file list** shows the files Drive has first; the ones removed in Drive wait behind "Show the 118 removed in Drive".

### What uploaders will notice (the upload page)
- The total at the top moves with the file rows (it lagged them by about 20 MB on a big file); a file whose bytes have all gone says "Finishing…" while the studio checks it, instead of "Uploading 100%".
- "1 file received", not "All 1 file received".

### Every screen
- **A script error on every page is gone** ("__name is not defined", seen in the browser console on the live app): the page's first script carried a helper the Cloudflare build adds. Nothing visible changed.

### For the studio's tests
- The staging round trip and pen test cancel the test tasks they make (with a reason), so they no longer sit in the Owner's Needs you. They run on staging only.

### What the Crew will notice
- Nothing.

### Checked, not changed
- Back after typing `/tasks` and then a task's address: not reproduced in 80 runs, and not caused by v4.5's dialog change (that rule needs a dialog closed with ✕, Escape, a swipe or a tap outside). Waiting on the walker's exact steps.
- The tab keeps the previous task's title for a moment after a tap: as before v4.5 (the title arrives with the page's data); listed in IDEAS.

## v4.5: Upload link

**Released 11 Dec 2026** (tag `v4.5.0` on `cd518ae8`, PR #219). Notes as written before the release: Release candidate: `phase-v45`, on top of v4.0.0 "Google Drive connected".

### What the Owner and Admins will notice
- **An Uploads card on a task's Work view.** It appears for the Owner and for the Admins who look after the task.
  - **Get upload link** makes a private link; **Copy link** sends it to a freelancer or camera operator.
  - They open it on a phone or laptop, type their name and send files, or whole folders, straight into the task's folder in the studio's Google Drive. There is no login, and the files never pass through MaxOff.
  - Their page shows MaxOff and your company name from Settings → Company. Files go as fast as the person's line allows (owner, 10 Dec 2026): small files from six up to ten at a time while that helps, large ones three at a time in chunks that grow on a fast line; the page slows down only if MaxOff's flood guard answers, and the time left counts files when they are small.
  - Folders: hidden and system files (.git, .DS_Store, Thumbs.db, __MACOSX, node_modules…) are left out and counted ("4 hidden system files skipped · See list"), with **Send these too**. After a close or a reload the page counts the whole batch ("369 of 757 arrived") and asks for the same files or folder again; what arrived is skipped.
  - A link takes up to 3,000 new files an hour and 10,000 a day (owner, 10 Dec 2026).
- **The card shows who is sending and how far they have got**, counting the whole batch they chose ("40 of 757 done · 713 still to send"). Tap a person to see their files: done, still uploading, "Removed in Drive" if someone deleted it there, and "Check before opening" on programs, web pages and archives (.zip, .rar, .7z…). A name typed with nothing sent is not shown. Whether a name matches someone on the task is never highlighted or notified (owner, 10 Dec 2026: most uploaders are outside freelancers); the person's list says "Name typed by the uploader, not checked". Files whose sender went away read "not finished", not "in progress". **Copy link** says "Copied".
- **All files received** stops the link. On your own task it also completes the task. Otherwise the task's primary owner is told "Files received: mark it done".
  - **Stop link** is in the card's ⋯ menu; a stopped card offers **Make a new link**.
- **New notices:** a file waiting for room in the studio's Drive; Google's daily upload limit reached.
- **The card, after the walk (10 Dec 2026):** the link shows masked ("app.maxoff.in/upload#…"); **Copy link** copies it whole. Uploaders show their initials. The header is two lines (Uploads and ⋯, then the chip and the totals). **All files received** appears once something has arrived. After **Make a new link**, people from the earlier link sit under "From the previous link", so the new link starts clean. The card always leads the Work view.
- **Open folder in Drive, without the studio's Google account (owner, 10 Dec 2026).** Each task's Drive folder is shared as "anyone with the link can view", by the owner's decision, and the link is shown only on the task's Uploads card (the Owner and the task's Admins). MaxOff's top folder, Clients and the month folders are not shared this way.
- **A person's files:** long names are cut in the middle so the ending shows ("VID_2026_…_01.mp4"); a received file has its own **Open in Drive** button. For the Owner: the browser in words ("Chrome on Windows", the full text under Details) and **Erase IP and device details now** as a button, confirmed in red.
- **The upload page, after three independent reviews (10 Dec 2026):** a file's row moves while a piece is on its way (not only when Google confirms it); a piece that hangs for a minute is sent again by itself; a studio that can't be reached for a moment no longer turns the whole list to Failed (new files wait, failed ones are tried again by themselves); the same file chosen twice is sent once; a long list shows the first 100 with **Show more**; a dropped folder says "Reading the folder… N files found" while it is read; the file's check (MD5) is worked out off the page, so a big file no longer makes the page stutter. Photos and videos are sent exactly as the phone keeps them (the page asks for no format, so the phone has no reason to convert them). The task's Drive folder is made when the link is made, so the first file starts sooner; the time left appears once files are arriving (no more "9 min" for a one-minute job); and the card's person rows say "769 KB so far" while files are still to send, instead of a size that only counted files already started. Sizes now read as Google Drive shows them (1 KB = 1,024 bytes), on the upload page, the card, the person's sheet and Settings → Google Drive (a 2 TB plan reads "2 TB"). When every file left is waiting for room in the Drive, the page says "waiting for space" instead of a time. A new batch starts its own "hidden system files skipped" note. Long lists end with "Show the other 58" instead of "Show 58 more of 58". When the link is stopped, files that were waiting to try again say **Not sent** at once, and a new link pasted into the same tab opens that link. If someone deletes or bins a task's folder (or a person's folder) in the studio's Drive, the next file makes it again instead of going into the bin, and a remade task folder gets its link again.
- **The owner's re-check walk (10 Dec 2026):** a file counts as "Already sent" only while the studio's Drive still has its copy; one deleted or in the Drive bin is sent again (before, it was skipped and lost). After a reload the page says "12 sent · 745 already received earlier" instead of "All 757 files received". With hundreds of files chosen, **Upload** and **Add more** stay on screen: the list shows its first 4 rows with "+ N more", and the button bar stays at the bottom on every width. The time left disappears at once when the link is stopped. On the card, a stopped link reads "93 not sent" (not "still to send"), the person row "751 KB received", and the headline totals every link ("286 files · 822 MB from 1 person"). Tapping **Keep it** or **Cancel** in the card's ⋯ dialogs no longer takes Back one step too far.
- **Task folders in Drive start with the day (owner, 10 Dec 2026):** "Clients / Cafe Mocha / 2026-12 / 10 - Brand reel", the day the folder was first made (India time). Folders already made keep their names.
- **Settings → Google Drive** says files from upload links are saved in the connected account, and reads a free Google account's space as "15 GB", as Google shows it.
- **Every screen: a toast's ✕ sits inside the toast**, a full-size tap target, instead of hanging over the text above it.

### What the Crew will notice
- Nothing on their own screens. A Crew primary owner gets one new notice: "Files received for ‹task›: mark it done".

### What happens on its own
- **Error reports from the server now always arrive (every screen).** An unexpected error in an action or a background call was reported but often lost before it was sent, on the Worker; it is now sent before the answer. Nothing changes on screen.
- **The studio's staging copy of the upload functions is brought up to date** (staging had an early form; production is unaffected).
- A link stops by itself when the task is Done or cancelled.
- MaxOff checks a file in Drive only when someone opens that uploader's list (at most once every 10 minutes), and when the same file is chosen again (to decide whether it is already sent).
- Old rate-limit counters are cleared daily.

### Before the tag (the Owner)
- **Owner decisions (10 Dec 2026):** links stay on `app.maxoff.in/upload` (J9); a link has no time limit, it stops when the task is done or cancelled or someone stops it (A10); "Link active" stays blue.
- **Owner decision (10 Dec 2026):** the MaxOff Drive folder stays "Anyone with the link can view", by the owner's choice. The risk, accepted: any file link that gets out can be opened without signing in. MaxOff itself never changes sharing.
- **Duplicate folders from the walk (staging test Drive):** before this fix, files sent at the same moment could each make the same folder, so a level can appear two or three times (e.g. "Brand reel shoot" ×3). MaxOff never deletes, and from now on it keeps using one folder per level. To tidy the test Drive by hand: in each set of same-named folders, keep the one with the most files, move the files from the others into it, then delete the empty copies.
- No Cloudflare rule for `/api/upload/*`: the zone is on the Free plan, whose one rate-limit rule guards sign-in, so the upload API relies on the app's own limits (10 bad links a minute block a network for 15 minutes; 60 opens and 6,000 calls a minute, raised from 1,200 on 10 Dec so the line is the only limit), proved by the staging pen test (`docs/runbooks/cloudflare-rate-limit.md`).
- The leftover risks A9/E5, B3, D, B1 and S7: **accepted by the Owner in writing, 10 Dec 2026** (in chat, relayed by the advisor).
- `UPLOAD_LINK_KEY`: **set in the production environment by the Owner, 10 Dec 2026.**
- To confirm at the walk: J9 (keep `app.maxoff.in/upload`, the advisor's recommendation) and A10 (no time limit on a link).
- Staging uses a test override of the space guard (S7); production ignores it.
- **This release touches the production smoke script:** `scripts/smoke-deploy.sh` gains read-only `/upload` checks.

## v4.1.0: Reports, as drawn

**Released 10 Dec 2026** (tag `v4.1.0` on `10566240`, PR #218). The live Reports pages brought to the locked drawing.

### What the Owner will notice
- **Client work:** the tiles compare in words ("4 fewer than Nov"): this month against the same working day of last month. By Admin lists the Admins under its tiles; tap one to reach their card. A laptop shows two cards a row.
- **A client's page:** the deliverables summary comes first, and its arrows name the month.
- **Where work is stuck:** a phone shows the 4 oldest, then "+ n more".
- **End of day, one day:** arrows step to the day before or after, and each row opens its details in a sheet.

### What Admins will notice
- A client's page says who runs it ("Admin ‹name›") under the client's name.

### What the Crew will notice
- Nothing.

### What happens on its own
- Nothing: no database change.

## v4.0.1: A tab left open during a release

**Released 10 Dec 2026** (tag `v4.0.1` on `fcd3003b`, PR #217).

### What everyone will notice (Owner, Admins, Crew)
- A MaxOff tab that was open when a new version went out says **"MaxOff was updated"**, with a Reload button. Before, the first Save from such a tab failed and the page could not load. What you typed stays on the screen until you tap Reload; MaxOff never reloads by itself.

### What happens on its own
- When you come back to an open tab, MaxOff checks for a newer version, at most once a minute. No database change.

## v4.0.0: Google Drive connected

**Released 10 Dec 2026** (tag `v4.0.0` on `5d1cb72f`, PR #216).

### What the Owner will notice (Settings → Google Drive)
- A new Settings section, the Owner's only: Connect the studio's Google account. Google asks for access to the files MaxOff makes (`drive.file`) and nothing else; MaxOff makes one "MaxOff" folder and never sees the rest of the Drive.
- The section shows the account, and the space left ("640 GB free of 2 TB") with a bar. MaxOff checks it every morning and notifies you once at 80 % full and once more at 90 %.
- If Google stops letting MaxOff in, you get a notification and the section says "Needs reconnecting" with one Reconnect button.
- "Use another account" switches accounts (nothing moved or deleted); "Disconnect" stops MaxOff using it, after a named red confirmation. Everything already in Drive stays.
- Archiving client work into Drive (Clients → client → month → task) starts in a later update; this release only connects and watches the space.

### What Admins and the Crew will notice
- Nothing.

### After the release
- The Owner connects the studio account once on production (the Google Cloud consent screen and production redirect URI must be in place first). Until then the section says it is not connected; nothing else changes.

## v3.13.0: End of day calendar and pace, pay-day reminder

**Released 8 Dec 2026** (tag `v3.13.0` on `44e2b029`, PR #212). End of day opens on the month calendar with the day's pace; the pay-day reminder. Owner only.

## v3.12.0: Month and Revenue, the rest

**Released 8 Dec 2026** (tag `v3.12.0` on `17844fb6`, PR #214). A person's month calendar and Revenue's last six months, as the Owner's walk asked. Owner only.

## v3.11.0: Tasks by person, one row per person

**Released 8 Dec 2026** (tag `v3.11.0` on `2d5bc8f5`).

### What the Owner will notice (Reports → Tasks by person)
- One row per person instead of a card: what they completed (green on time, amber late, "+n helped" apart), how many of their own were on time, open tasks as dots (red = overdue), revision loops, first hand-in and "noted in" (working hours, 10 am to 6 pm on working days).
- Every task counts once, for its primary owner; employees and freelancers each get a subtotal line. The employees' line matches the Tasks card on Reports.
- Sort: Name (default) · Open · Overdue, beside the Employees heading. Back still returns to Reports.
- Everyone is listed, even with no tasks in the period.
- Late and overdue tasks: counts beside the heading, two small charts (by task type, by client label), then the list with red (overdue) and amber (late) dots and the late reason; "See all" opens the rest, freelancers last.
- On the Reports landing, "Most open" counts each task once, for its primary owner, so it matches that person's row; the Tasks and Team cards' small lines wrap instead of being cut.

### What Admins and the Crew will notice
- Nothing.

## v3.10.0: Where work is stuck, who to ask

**Released 8 Dec 2026** (tag `v3.10.0` on `fa75af21`, PR #211). Stuck now split by Admin, waiting by age (five buckets), open work by stage. Owner only.

## v3.9.0: Client work by need

**Released 7 Dec 2026** (tag `v3.9.0` on `6013c021`, PR #210). Reports → Client work: By client ordered by need (overdue, then no date, then stuck); the client page as locked. Owner only.

## v3.5.0: Month close

**Released 7 Dec 2026** (tag `v3.5.0` on `49ca6bb2`, PR #204). The Owner closes a month on Revenue; the Money card's close row. Owner only.

## v3.8.0: Exports, everything for your AI assistant

**Released 3 Dec 2026** (tag `v3.8.0` on `37d6b081`, PR #207). The master export. Owner only.

## v3.7.1: Today's instant skeleton every morning

**Released 3 Dec 2026** (tag `v3.7.1` on `6f83858c`, PR #206). Today's task rows prefetch after the bar, so the kept skeleton shows on a cold reopen; CI hardening. Everyone: no visible change except a steadier first open.

## v3.7.0: Reports landing, final

**Released 3 Dec 2026** (tag `v3.7.0` on `51caed43`, PR #205). Reports opens on four cards (Work, Tasks, Team, Money), each opening its page, and More reports. Owner only.

## v3.6.0: Reports at a glance, part 2

**Released 3 Dec 2026** (tag `v3.6.0` on `667ea463`, PR #202). Revenue's ring and last six months, Month decluttered with day strips, People renamed Tasks by person (tasks only). Owner only.

## v3.4.0: Reports at a glance, part 1

**Released 3 Dec 2026** (tag `v3.4.0` on `8de71a2e`, PR #199). The brief and the client page. Owner only.

## v3.2.1: Today, readable on a phone

**Released 3 Dec 2026** (tag `v3.2.1` on `c7584e6f`; the Owner checked staging and approved the deploy). A same-day fix for the live app, from the owner's phone (412 px) and his approved sample (2 Dec).

### What the Owner will notice (Today)
- **Needs you on two lines:** the name in full on the first line (cut with "…" only when it truly can't fit), and under it what it is and when ("Leave · Sat 6 Dec", "Task · due Wed 2 Dec, 6:00 pm"), then "1 day" in amber from a day of waiting, red from three. "Approvals ›" on the heading. The routine days: "3 days, all on time" over "Started on time · ready to approve".
- **Attention** rows in the same two-line shape: "Ravi's clients" over "Deliverables overdue · By Admin", with the red "3 overdue" chip.
- **Attendance is one card:** In · Not started · On leave in big numbers, then rows inside the card, each only above zero: "2 await your OK" (opens Approvals), "1 started late", "3 stayed past end time", and in red anyone absent or who didn't end yesterday. "Everyone ›" on the heading; nothing floats under the card.
- **This month's revenue on one row:** "December · ₹ ••• of ₹ •••" over "Revenue achieved", the words open Revenue, and a real **Show** button reveals the figures in place (Hide hides them). Still the Owner's alone, read only on the tap.
- **This week, one row per item:** the time ("Due 6 pm" for a deadline), the name or title, one chip: "On leave", "Half day", "Overdue", "Holiday". No more "Ravi on leave" beside an "On leave" chip.
- At the largest text size the rows wrap instead of cutting a name to a letter.

### What Admins and the Crew will notice
- Nothing.

## v3.2: Today

**Released 2 Dec 2026** (tag `v3.2.0` on `029ce7ca`).

The Owner's Today, redesigned (owner-approved spec §A): four blocks, nothing twice, every number the same as everywhere else.

### What the Owner will notice
- **Needs you:** one line per thing waiting, its button at the end; how long it waited shows only from a day (amber; red from three). At most 5 rows, then "+N more · Approvals". The number beside "Needs you" is always the Approvals badge's.
- **Approve the routine days together:** "3 days, all on time · Approve all…" opens a sheet listing each person and their start time; "Approve 3 days", then a 6-second Undo. You still decide each day; a tap on a row never approves.
- **Your own tasks due today** are rows in Needs you, each with Open, in the same five rows (decisions first, the rest behind "+N more · My tasks"); an overdue one is under Attention instead, never both.
- **Attention**, only when something is there: overdue tasks (a task handed in is never overdue), each Admin behind on deliverables ("Ravi's clients · 2 overdue", opening By Admin), tasks nobody has noted, a task due today or tomorrow whose person is on leave, someone who can't be reached, emails held back by the daily limit.
- **Attendance:** "In 5 (2 await your OK) · Not started 3 · On leave 1". Someone who started but is not approved yet is In, never "Waiting · Present 0".
- **This week:** a chip only for an exception (overdue, on leave, a holiday); on a laptop the arrow no longer drops onto its own line.
- **Gone from Today** (nothing twice): the "Today's tasks" line and the "Client work" line (the Admins behind are under Attention).

### What Admins will notice
- Nothing.

### Speed gate (every route, every role; paired with `main-maxoff-staging`, a build of `main` 005c7b34)
The (app) layout changed (the badge's sum is one function now, no new read), so every route was probed for every role.

| Role | Run | Verdict |
|---|---|---|
| Owner | 46747086863 | PASS (25 routes). Today: warm first byte 295 vs 445 ms, finished page 1196 vs 1284 (−88) |
| Admin | 46808323078 → 46810979910 → 46811987089 → samples 10: 46822130059 | each run's reds were one-off, on screens v3.2 does not touch ("a person", /approvals, /settings, a client, a project); slow twice: /leave and /diagnostics/timing, settled by the A/B below. **Samples 10: PASS, all 25** (Today +22 last byte, /leave +26, /diagnostics/timing +23) |
| Crew | 46812987003 | /my-day PASS (−19); /leave +110 (its second slow run), settled by the A/B below |

**Same-machine A/B** (`main` 005c7b34 as A vs branch ab566c96 as B; production builds, each behind its own +150 ms logging proxy, measure seed, `perf-probe --pair`, 10 samples): /leave as Crew 182 vs 181 ms (+1), /diagnostics/timing as Admin 166 vs 166 (+0), every other route within ±4 ms (Admin Today 653 vs 652). **Reads identical**: Crew 1,353 each, Admin 2,870 each, the same by method and path.

**A/A noise floor** (46813900172, `main` probed on its own): `main`'s /leave finished page moved from 347 ms (LAX) to 590 ms (PDX) between two runs, the same build.

India check: **waived by the owner, 2 Dec** (replaced by real-phone timing in a later version).

## v3.1.1: a live update never reloads the page

**Released 2 Dec 2026** (tag `v3.1.1` on `c17187ad`).

After you switch a view on a screen (a task's Details or Chat on a phone, a list's filter), a live update that arrived while you closed a sheet, or two updates close together, could reload the whole page: a white flash, your place and anything half-typed lost. Now the screen just refreshes in place. This is a fix inside the app's router, not in any screen (ADR-0018).

### What everyone will notice
- Nothing new on screen. The occasional full reload after a view switch, when a notification arrives, is gone.

### Speed gate (every route, every role; paired with a fresh build of `main` 005c7b34, `main-maxoff-staging`)
| Role | Run | Verdict |
|---|---|---|
| Crew | 46734175123 | PASS (16 routes) |
| Owner | 46731801405 → re-probe 46736993104 | first run: /reports/people +110 ms, /settings +118 ms (most other routes faster, /clients −220); **re-probe PASS, all 25** (two-run rule: not slower) |
| Admin | 46734961734 → re-probe 46738320051 | uniform +30–275 ms shift on server-only routes too (/login, /diagnostics/timing); slow twice: /approvals, /leave/expenses, a task, a person → **same-machine A/B PASS** |

Same-machine A/B, Admin (`main` 005c7b34 as A vs branch a38f9483 as B; production builds, each behind its own +150 ms logging proxy, measure seeds, `perf-probe --pair`, 10 samples): every route within ±45 ms last byte (/approvals +25, /leave/expenses +1, a task −1, a person +1, /today −45). **Reads identical: 3,373 each, the same by method and path.** The patch is client-only router code; the CI shift was the runners. No India check (no read changed; Today, My Day and the shared layout untouched). First-load JS: /calendar 728,978 of 729,088 B, no budget raised.

### How to check it (staging)
- On a phone, open a task, tap Details, and open and close History while someone sends you a notification: the page stays on Details, with no reload.

## v2.5: revenue every day

**Released 2 Dec 2026** (tag `v2.5.0` on `22b27ad8`).

The second part of Revenue (phase 9): the Owner keeps track of billing and sees the month's money every day. **Only the Owner sees any of it.**

### What the Owner will notice
- **Billed / Not billed** in each project's Billing section: for the month or week in view, or a one-time project as a whole. "Mark billed" (a day, today unless changed, and a note such as the invoice number) and "Mark not billed".
- **Adjust what was achieved**: set the month's (or a completed one-time project's) Achieved by hand with a note; Billing then shows "Owner adjusted" with "System calculated" beside it. "Back to calculated" undoes it, with a note.
- **A planned deliverable's own value**: under "Planned deliverables", give one deliverable its own value off the top of the month's amount (the others share the rest), or put it back to its share.
- **Billing history** on every project: each change to its money, who made it and when, newest first, with "Show older".
- **On the Revenue page**: "On hold ₹X" inside Remaining (work waiting on held projects, neither earned nor lost), "Billed" / "Not billed" and "Adjusted" on every line, and "Mark all N billed" for the month. "Mark all" counts only the lines not billed yet that have something to bill: a line with no amount set or at ₹0 is left out, a line on hold is included, and a line you billed on another screen meanwhile keeps its own date and note.
- **The last line of Today's main list** (above "This week" on a phone): "November · ₹ ••• achieved of ₹ ••• · Show". The figures are fetched only when you tap it (they are never part of Today itself), then it reads "November · ₹45,000 achieved of ₹1,20,000 · On hold ₹12,000 · 2 not priced · Hide". Its figures are the Revenue page's own: "On hold" is the same amount as the Revenue page's On hold for the month (one truth). Tap again to hide them; they are hidden again whenever Today opens. "Open Revenue" opens the month. If the figures can't load, the line says "Revenue couldn't load" beside "Open Revenue".
- **A notification when someone adds a deliverable to a priced month**: "‹project›: a deliverable isn't priced". It opens that month's Billing, where the deliverable waits for its price. It never shows an amount.

### What Admins will notice
- Nothing. No amount, no billing word and no new notification.

### What the Crew will notice
- Nothing.

### Deploying
- **Any time of day.** Three expand-only migrations: `20261125160001_revenue_every_day` (the "isn't priced" notification kind, two new Owner-only reads, three reads re-created with new keys), `20261125170001_revenue_every_day_review` ("Mark all billed", the history read on its index) and `20261125220000_billing_mark_unbilled_one_call` (one call, one transaction). Their timestamps sort before v3.0's and v3.1's; production applies them with `--include-all`, and no later migration touches the functions they define.
- **Nothing happens on its own:** no job, no backfill.

## v3.1: one truth (numbers)

**Released 1 Dec 2026** (tag `v3.1.0` on `db236cfc`).

One number, one meaning, one place: every report, email and notification now counts "overdue", "waiting" and "done" the same way (the glossary in PRODUCT §2.1).

### Three wrong counts fixed
- **A task handed in is no longer "overdue".** The end-of-day report, the morning summary and the weekly summary counted a task waiting for your approval as overdue. It now reads "waiting for you".
- **A day waiting for your OK is no longer "present".** The end-of-day report and the morning summary counted a waiting day as present (or absent) by the person's choice. It now reads "waiting" until you decide it.
- **A task sits in one list only.** The end-of-day report could show the same task under both "Handed in" and "Overdue".

### What the Owner will notice
- **One morning message at 08:00** (notification and email) replaces the morning summary: "‹n› decisions wait for you" (the same number as Approvals), who is behind ("Ravi: 3 overdue · 2 escalated (told 2 days ago)", the escalated part in red), overdue tasks, and one line on yesterday ("5 in, 1 absent, 12 deliverables done"). Tapping it opens Today.
- **Told once:** an Admin's overdue deliverables reach you in the morning message, no longer as a separate 08:00 alert. Urgent task escalations still arrive at once.
- **A new End of day report:** four numbers on top (deliverables done · overdue now · tasks completed · wait for you), then one row per Admin with Behind / At risk / On track and "9 done · 5 overdue", attendance in one row ("In 5 · 1 on leave · 2 waiting") and tasks in one row; tap a row for the details. The "Approved" group is gone (it was the same as Done).
- **"Deliverables" everywhere,** never "client items".

### What Admins will notice
- Their overdue notice says "N deliverables overdue" (was "client items"). Nothing else changes.

### What the Crew will notice
- Nothing.

## v3.0: Reports

**Released 1 Dec 2026** inside `v3.0.1` (tag on `460059c5`).

### What the Owner will notice
- **Three new reports under More → Reports: People, Stage durations and Client work.** Each one opens on this month and has Week · Month · Custom (up to a year). Back returns to Reports.
- **People:** a card per person, in name order, with freelancers in their own block. Each card shows tasks completed, on time, revision loops, the time to the first hand-in, how quickly tasks are noted, and what is open and overdue now. In the Month view it also shows days worked, additional and comp leave, late days, early leaves and half days. Nothing is ranked or coloured. Below the cards, "Late and overdue tasks" counts the late tasks by person, by type and by client, each with its late reason.
- **Stage durations:** how long each deliverable stage took, from the stage before it. Same-named stages count together whatever their capitals ("Edit" and "edit"): first across every project, then per project, slowest first.
- **Client work:** each client's deliverables for the period: planned and done, on time, done in the period, overdue now, on hold now and projects completed, with the totals first. No amounts yet; revenue joins this report later.
- **Client work → By Admin.** A switch at the top, By client | By Admin. By Admin opens with four tiles for the team (Not done, Overdue in red, Done %, On time), each against the period before, then one bar per Admin on one scale, then a card per Admin: a % done ring, a status (Behind, At risk or On track), the period's planned split into done, overdue, on track and on hold (they add up), a mark for today, the pace ("Due so far 22 · done 13"), the oldest overdue, and each client on one line with its own bar. Overdue from earlier periods is shown apart. No amounts.
- **A deliverables summary on each client's page** (Overview, under the active projects; only you see it): the overdue count in red with how many are done beside it, the same four-part bar, and one small line (on time, on hold, projects completed, oldest overdue). Week, Month and Custom change it in place. No amounts.
- **On time reads the same everywhere:** "3 of 4 done (75%)", counted against what is done.
- **The guide** has a topic for each report.

### What Admins will notice
- In their report, "Where deliverables wait longest" now counts stage names that differ only in capitals as one line. Nothing else changes; the new reports are the Owner's.

### What the Crew will notice
- Nothing.

### After the release
- Nothing runs on its own. The reports are counted live when opened.

## v2.1: money in

**Released 1 Dec 2026** inside `v3.0.1` (tag on `460059c5`).

The first part of Revenue (phase 9): the Owner can enter what each project is worth and see the month's money. **Only the Owner sees any amount.** Admins and the Crew see no money anywhere.

### What the Owner will notice
- **A Billing section at the end of every project page.** Category (Retainer, Project or Additional Work; it starts from the kind of project), and the amount: per month or week for a retainer, one lump sum for a one-time project.
- **Amounts start from this month.** The first amount you enter covers this month and later ones. Earlier months read "No amount set" until you set each one ("Set this month's amount").
- **Added deliverables are priced on top.** A deliverable added after the month's list was made is "Not priced" until you give it a price; that price is added to the month's amount.
- **Advances on one-time projects.** Record an advance (amount, date, note) and mark one returned. Advances are shown apart and are never counted as earned.
- **Reports → Revenue.** One month at a time: Potential, Achieved and Remaining, advances received, a "Needs a look" list (no amount set, not priced, ready to complete, was due), then each client with its projects.
- **A one-time project earns its amount when it is completed** (by you or the client's Admin). A cancelled one counts ₹0.
- **"Complete the project too?"** Marking the last open deliverable of a one-time project done offers "Mark done and complete project" or "Mark done only". If the last one is marked done elsewhere, the project reads "Ready to complete" and a message offers "Complete project".

### What Admins will notice
- **"Complete the project too?"** on the last open deliverable of a one-time project, and the "ready to complete" message. Nothing else changes, and no amount is ever shown.

### What the Crew will notice
- Nothing.

### Not in this release (coming in v2.5)
The Owner's adjusted figure, Billed / Not billed, a planned deliverable's own value, "On hold ₹X", the notification for an unpriced added deliverable, the revenue line on Today, billing history.

### Also fixed
- The client page's loading screen keeps "Key people" in place at phone width (the project row's chip is now the real chip).

## v2.0.1: flexible comp leave

**Ships in one combined release with v2.1 to v4.5 (owner, 26 Nov 2026, #89 7182409206);** no `v2.0.1` tag of its
own. Walk passed on `91b22fb1`, speed gate by the same-machine A/B (method accepted), India check waived for this
part (owner, 26 Nov, #89 7182356694). PR #151 (branch `claude/lucid-turing-sfdv10`). One expand-only migration,
`split_leave_days`.

The owner's words (23 and 25 Nov 2026): "make the requirements as flexible as possible so people can make use of
their comp leave, half day or full day; if it's a half-day comp leave, the other half can be their normal leave."

### What the Crew (and Admins) will notice
- **Two halves of one day can be different kinds.** Morning and afternoon can each be off on their own: ½ comp
  leave in the morning and ½ leave in the afternoon, two comp halves, or two ordinary halves. A half that is already
  taken is named: "You already have the morning off on 25 Nov. Request the afternoon instead."
- **"Full day: ½ comp + ½ leave" in one go.** With half a day of comp leave, Request leave offers it: pick the date
  and which half is comp; the other half is ordinary leave. It shows as one card, "Full day · ½ comp + ½ leave".
- **Each half says which half it is:** "Half day · morning off", "Half day · comp · afternoon off".
- **Once approved, each half can be cancelled on its own** ("Ask to cancel the afternoon"); a cancelled comp half
  gives its ½ day back.

### What the Owner will notice
- **Approvals shows a split day as one row** ("Full day · ½ comp (morning) + ½ leave"): one Approve or Reject
  decides both halves, and the badge counts it once.
- **Edit** on a half day asks which half is off and can use ½ comp leave; **Correct** can set a half day (which
  half), a ½ comp day, or a full day of ½ comp + ½ leave.
- **The month counts it fairly:** a day of ½ comp + ½ leave is ½ comp leave and ½ additional leave; nothing worked.
- A holiday added on such a day gives the comp half back and keeps the ordinary half.

### Fixed
- **A change request lost the half of a half day.** Asking to change (or cancel) a half day kept no record of which
  half was off, so the Late and leaving-early rules stopped applying correctly. The half is now kept.
- **The Owner's Edit turned a ½ comp day into ordinary leave.** Editing a half comp day dropped its half and released
  its comp credit; the edited day became ordinary leave. Edit now keeps the half and the ½ comp unless the Owner
  changes them.

### Security (folded in on 25 Nov, the advisor's word; #89)
`pnpm audit --prod` on `main` showed 4 critical advisories. This release:
- **Closes the image optimizer**, because MaxOff serves no `next/image`. That kills Next's image
  remote code execution and SSRF whatever the Next version:
  - `images.unoptimized` makes Next answer 404;
  - the Worker refuses `/_next/image` with a 404 before OpenNext, which answers that route itself
    and does not read the setting.
  - Today `main`'s build answers that route `200 image/png` on staging.
- **@sentry/nextjs → 10.78.0:** the tunnel bypass (critical); MaxOff sets no tunnel route.
- **zod → 4.6.7:** memory exhaustion.
- **undici → 7.30.2:** four highs, through `shadcn`'s tooling.

**Next stays 16.3.5 for now.** 16.4.6 broke a tab tap after a cold reopen of the installed app
(`e2e/instant-skeleton.spec.ts`, at 375 and 430). The upgrade is its own follow-up. Until then, two
critical advisories on next remain for features MaxOff does not use (`use cache`, `next/og`), plus the
Server Actions denial of service (high).

**The Crew will notice nothing.**

### Nothing happens on its own
No job, no backfill: existing requests and days are untouched. A day already recorded keeps its status.

### v3.5: month close

**Part of the combined release above** (owner decision, #89: one production release covers v2.0.1 → v4.5; v3.5 merges after v3.0). Release candidate: `phase-v35` (built on `phase-v21-money`). The
head named in #89's READY FOR OWNER post (full CI green, the speed gate passed, the guide's pictures retaken).

The second part of Revenue (phase 9, 9.4): the Owner can **close a month**, which saves its revenue report as it
is, and **correct** it later as a new version. **Only the Owner sees any of it.** Admins and the Crew are never
told that a month is closed, and their work is never locked by a close.

#### What the Owner will notice
- **Revenue → an ended month → "Close month"** beside the month's name opens the new **Month close** screen
  (`/reports/close/2026-10`). The current month has no link: it hasn't ended.
- **What is still waiting.** The close screen lists, as counts with no amount, what is still open for the month:
  attendance, leave, leaving early never answered, extra work, expense claims, open work, carry decisions, no
  amount set and ready to complete. Each row opens the place it is settled. Until the 5th it also says
  "Expense claims for October can still be added until 5 Nov."
- **Nothing blocks the close.** The button says "Close October with 4 things still waiting"; a sheet asks once,
  then the month reads **"Closed 26 Nov · v1"**, on the close screen and beside its name on Revenue.
- **A closed month on Revenue shows the saved figures**, not today's. When today's figures differ, a line says
  **"Changed since close · See Month close"**; the close screen lists what moved, before → after, and who changed
  a deliverable ("Reopened by Ravi").
- **Billing at close and now.** Each line of a closed month shows "Billed 3 Dec" or "Not billed" as it is today
  (as every month does since v2.5), and adds how it was at the close when that differs: "Billed 3 Dec · Not billed
  at close".
- **Work goes on.** Amounts, prices and advances of a closed month stay editable; their sheets say "October is
  closed. Its report changes only when you correct it."
- **Correct October** rebuilds the month from today's data as version 2, with your note (10 to 500 characters,
  "Corrected: …"); version 1 is kept. With nothing different it says "Nothing changed." and saves nothing.
- **The reminder.** From the 6th of the next month, Reports shows "October isn't closed yet" (the oldest month not
  closed, "and 1 more month" when there are several), opening its close screen; the weekly summary email has the
  same line last under "Now". No push, and closing or correcting notifies nobody.
- **Months can be closed from the first month with an amount.** A month before it has no "Close month" on Revenue,
  and its close screen says "Nothing to close."
- **What moved, in plain words.** Under "Changed since close", a line whose amount changed says "Amount changed";
  one where only its figures moved (a deliverable reopened) says "Figures changed". The month's totals that moved
  are one "Month total" row.
- **The guide** has two new topics, "Close a month" and "Correct a closed month", and a note in "Read the Revenue
  page".

#### What Admins will notice
- Nothing. They can still reopen or send back a deliverable of a closed month exactly as before, and nothing on
  any screen, message or email says a month is closed.

#### What the Crew will notice
- Nothing.

#### Not in this release
The Month, People and Client-work reports reading a closed month's saved figures (later releases); the people
report and client-work progress inside the saved month (after v3.0 "Reports"); the raw rows for the AI export
(with exports).

#### Also fixed
- The Revenue page's Admin test waits for the page to settle before it looks for the period control (a test
  timing fix; nothing changes in the app).

## v2.0: fast and settled

**Released Sat 14 Nov 2026, about 12:40 IST** (tag `v2.0` on `main` 6e9f19cc, PR #143; the Owner approved the production deploy, run 43569568961: 14 migrations applied, smoke checks passed). The tag is `v2.0`, not `v2.0.0`.

RC: `phase-v2`, the head named in #89's READY FOR OWNER post: 1533d987 (measured in CI and from India) plus the
held stages' dimming (a class change; CI and the paired CI probes re-run on it).

No new feature in this release: the app is faster, and a handful of rough edges are fixed.

### What the Owner will notice
- **Screens open faster.** Most of all a task, Tasks, a client, a project and Templates.
- **Today's "Needs you" stays still.** The list no longer shows an empty box and then pushes the page down. The
  rows keep their place from the start.
- **A client's page and a project's page load without a jump.**
- **A project on hold says "On hold" everywhere.** On the client's Overview and Projects tab the row shows an amber
  "On hold", never "Open". Open one of its deliverables and the sheet says at the top: "The project is on hold:
  ticks and Mark done wait until it is resumed." Its stages are greyed out.
- **A held project's stages are easier to read.** They are greyed once instead of twice, so their names stay clear
  while they wait (they still cannot be ticked).
- **A task on hold explains itself to you too.** The amber line now also says "Start, Done and the stage ticks wait
  until the task is resumed."
- **More → Appearance (phone).** The row now opens a small sheet. Tap Light, Dark or System. The sheet closes and
  the row shows your choice, for example "Appearance · Dark". Back then closes More.
- **Phone menus look even.** "Put on hold…", "Resume" and a few items in the project and deliverable ⋯ menus were
  smaller than the rest. They are the same size now.
- **Tap a chip, open the task.** A tap on a task row's chip ("2 days late", "Note it", "On hold"…) used to do
  nothing. Now the whole row opens the task.
- **The calendar keeps an early tap.** Tap a day while the calendar is still loading and it opens as soon as it is
  ready.

### What Admins will notice
- Everything in the Owner's list above, on their own clients and tasks.
- **A project the Owner put on hold is now plain to see.** Its row on the client's page reads "On hold", and its
  deliverables say why the ticks wait. Before, an Admin found out only when a tick was refused.
- **Today's "Client work" stays still** while it loads.
- **End day is ready sooner.**

### What the Crew will notice
- **Screens open faster**, My Day most of all on a phone.
- **My Day shows "On hold · 1".** A task on hold used to disappear from My Day. Now a line under the lists says how
  many are on hold. Tap it to see them.
- **Tap a chip, open the task.** The whole task row opens the task, chips included.
- **The calendar keeps an early tap.** Tap a day (or the handle) while it is still loading and it answers as soon
  as it is ready.
- **End day is ready sooner.**
- Nothing else changes in how the Crew work. Their Appearance setting is still on Me.

### Everyone, signed out
- On the sign-in page, if the phone switches between light and dark, the colours now fade in instead of snapping.
  Signed in, nothing changed.

### Speed
The finished page (the last byte, median of warm samples), v1.9 → v2.0, measured on the release candidate beside
a preview of `main` (v1.9.0) at the same time. The gate: no screen slower than v1.9 in two runs in a row, and every
first byte under its cap. **Passed for every role.**

**From India** (the Owner's Chrome, 12 Nov, about 07:15–07:45 IST, 10 warm samples per screen; the advisor, #89
6812225408). Every first byte was at most 260 ms in every clean round (cap 300 ms).

| Screen | Owner | Admin | Crew |
|---|---|---|---|
| Today / My Day | 372 → 259 | 458 → 331 | 165 → 157, 166 → 153 |
| Tasks | 208 → 188 | 201 → 157 | 186 → 183 |
| Calendar | 177 → 232, 203 → 241 | 218 → 256 | 199 → 209 |
| Clients | 160 → 258, 134 → 141 | 206 → 159 | · |
| Approvals | · | 173 → 154 | · |
| Reports | · | 228 → 204 | · |
| Me | · | 184 → 132 | 140 → 132, 124 → 136 |
| Leave / Attendance | · | 171 → 148 | 206 → 183 |
| A project | 226 → 191 | 268 → 189 | · |

Two numbers in a cell are two rounds. A screen slower in one round only was probed again (the rule); none was
slower twice. The Crew's second round was disturbed (My Day's samples ran from 534 to 3073 ms, while Tasks in the
same run held at 138), and the owner ruled rounds 3 and 4 settle it. **To watch in v2.1:** the calendar finishes
about 40 ms later than v1.9 for the Owner and an Admin, within the rule; it is on the v2.1 list.

**From CI** (US runners, 10 samples, runs 43119734374, 43124126059 and 43128397499; the paired probe, preview of
`main` beside the release candidate). Farther from the database than the team, so every number is larger; the
comparison is what counts.

| Screen | Owner | Admin | Crew |
|---|---|---|---|
| Today / My Day | 1080 → 999 | 1816 → 1297 | 1021 → 586 |
| Approvals | 550 → 316 | 764 → 403 | · |
| Tasks | 983 → 636 | 1236 → 681 | 844 → 442 |
| Calendar | 1096 → 1046 | 1576 → 1500 | 969 → 921 |
| Clients | 505 → 323 | 739 → 559 | · |
| People | 566 → 323 | 618 → 659 | · |
| Reports | 578 → 612 | 1317 → 1222 | · |
| Leave | · | 714 → 553 | 618 → 452 |
| Settings → Templates | 741 → 388 | 891 → 386 | · |
| Me | 518 → 299 | 1003 → 636 | 582 → 358 |
| A task | 1208 → 741 | 1449 → 942 | 1449 → 913 |
| A client | 882 → 650 | 1054 → 731 | · |
| A project | 1491 → 1089 | 1897 → 1319 | · |

**Taps on a phone** (CPU slowed 4×, 375 px; 5 to 15 runs each): no tap is slower than v1.9, and every tap's median
is at most 168 ms (the web's "good" is 200 ms; #89 6808590041).

### Under the hood
1. Each screen now asks the database for everything it needs in one or two trips, and never more than six at once.
2. The first thing a screen sends already has its content, and the likely next screens are fetched ahead for every
   role.
3. The database's permission checks were rewritten to run faster; they give exactly the same answers (tests compare
   old and new).
4. Fourteen database changes, all additions. Nothing is removed or rewritten, so rolling back to v1.9 needs no
   extra step.
5. Flaky tests were fixed at their causes, and the speed checks now run on every change.
6. A task tapped on Today, My Day, Tasks or Approvals opens with its skeleton at once, even right after the
   app reopens or a live update arrives; before, the old screen stayed up until the server answered (v1.9 too).

### Known issue
- **Settings → Thresholds:** if you press Save and type a new edit straight away, that new edit can be thrown away.
  Wait a moment after Save before typing again. A fix is planned in v2.1.

### Deploying
- **Any time of day.** No migration changes a rule, a setting or a row: every v2.0 migration only adds functions
  or re-creates existing ones with the same results. The old Worker keeps working on the new database during the
  deploy window (it never calls the new functions).
- **No new secret, variable, cron or Worker setting** (`wrangler.jsonc` is unchanged from v1.9.0 for staging and
  production; the placement experiment left nothing behind).

### Migrations (expand-only, in order)
1. `20261105123636_session_early` (the shell's one early read)
2. `20261105170715_session_early_own_hours`
3. `20261105180000_own_week`
4. `20261105190000_attendance_board_today`
5. `20261105200000_x3_my_day_folds`
6. `20261105210000_own_week_tasks_counts`
7. `20261105220000_templates_library`
8. `20261105230000_task_page`
9. `20261106000000_leave_folds`
10. `20261106010000_client_overview`
11. `20261106020000_project_page`
12. `20261106030000_rls_helpers_plpgsql` (15 RLS helpers re-written in PL/pgSQL, the same bodies and results)
13. `20261106040000_attendance_hours_once` (the attendance settings read once per call; same columns)
14. `20261111030554_requests_to_decide_admin_rule` (v2.0's new count follows `task_request_visible`)

All expand-only: `create function` / `create or replace function`, grants and comments; no `drop`, `alter
table`, policy change, index or data write (checked over the 14 files, 11 Nov). `session_bundle()` is unchanged.

### Rolling back to v1.9
The v2.0 database stays; only the Worker goes back, and **nothing needs switching off first.** Checked against
`v1.9.0`'s code (11 Nov, static, by reading and diffing every re-created object against its v1.9.0 definition):
- **The new functions** (`session_early`, `own_week`, `task_page`, `project_page`, `client_overview`,
  `templates_library`, the leave and attendance folds, `app.requests_to_decide_count`) are never called by v1.9.0;
  they stay unused (security invoker under RLS, except the count helper, which returns a number by the same rule).
- **The 15 re-written RLS helpers** keep their names, arguments, return types, `strict` / `security definer`
  attributes and bodies; only the language changed (pgTAP 141 compares each with its old SQL body). The one
  behavioural difference of PL/pgSQL (an error on more than one row) cannot arise: `coordinator_of`'s only
  multi-row case is ruled out by the unique index on current coordinators.
- **`app.attendance_hours` and `attendance_hours_today()`** keep their signatures and columns; v1.9.0's call
  (`modules/attendance/data/hours.ts`, `rpc("attendance_hours_today")`) is unchanged.
- **The requests count:** v1.9.0 counts with its own query under `task_request_visible`, which already had the
  rule v2.0's new function now follows; nothing a v1.9.0 user sees changes.

### The Owner's phone walk (installed app at 375 and 430, then the laptop)
1. **Speed:** open Today, Tasks, a task, Clients, a client, a project and Approvals; each arrives with its content,
   without a grey outline that jumps.
2. **On hold:** hold a project; as an Admin of that client, open the client (its row reads On hold) and a
   deliverable (the sheet says why it waits; stages greyed). As a Crew member with a held task, My Day shows
   "On hold · 1".
3. **More → Appearance → Dark, then back twice:** the first back closes More, the second leaves the screen; the
   More row reads "Appearance · Dark".
4. **A ⋯ menu on a task and on a deliverable:** every item the same size.
5. **A task row's chip:** tap "Note it" or a state chip; the task opens.
6. **The calendar on a slow connection:** tap a day at once; it opens as soon as the calendar is ready.
7. **The guide:** Me → How MaxOff works → the On hold and Appearance topics for each role.

### The team message (WhatsApp, after the deploy)
> MaxOff is updated (v2.0). Screens open faster. If a task of yours is on hold, My Day now shows "On hold" with the
> count, so nothing goes missing. Tapping anywhere on a task row, its labels too, opens the task. Nothing else
> changes in how you work. Everything is in Me → How MaxOff works.

## v1.9.0: working hours, On hold, two kinds of Close, approval reminders, the calendar's day row

**Released** (tag `v1.9.0` on `a7dafc62`, 5 Nov 2026).
Written in W6 (2 Nov 2026); the speed-probe table and the CI run are added by the integrator in the READY post.

### What ships
- **Working hours (W0, W4), on from the release:** work starts 10:00, ends 18:00, 15 minutes' grace (Settings →
  Thresholds → Working day). A Start day after the grace is **Late** and asks for one line for the Owner (never
  blocks); the strip says "Your day ends at 6:00 pm" (later on a shoot day or with the Owner's **Stay until**).
  Before the end time End day becomes **Ask to leave early**: the Owner approves or says stay; no answer in the
  wait (30 min) lets the person end the day as "Left early, not answered" for the Owner to approve or correct.
  **Half days are Morning off / Afternoon off** (a morning half is never Late, an afternoon one never an early
  leave). Late and early leaves show on the Owner's Today, the end-of-day report, the Month report and a person's
  Month tab (all from the one recorded figure, set at the start).
- **Approval reminders and the email policy (W3):** the Owner gets reminders for tasks waiting for approval
  (urgent hourly in working hours; high at 11, 14 and 17; medium and low at 11, grouped), in-app and push, never
  email. Early-leave requests count on the Approvals badge and lead Today's "Needs you".
- **Two kinds of Close (W1):** closing a deliverable asks why: "Not needed this month/week" (the client dropped
  or moved it) or "Not delivered" (we didn't). The Owner can set the kind later on older closes. "Also add to
  this period?" when a recurring deliverable is added mid-period.
- **On hold (W7, W8):** a task (its creator, or the Owner) or a project (the Owner, or the client's Admin) can be
  put **On hold** with a reason. While held: no overdue, reminders or escalations, no new cycles; amber "On hold"
  chips everywhere; Resume asks for a new deadline or dates when they passed (and the carry choices for a month
  that ended). Reports show "On hold · n deliverables" (a count, no money).
- **Calendar (W5, W9, W10):** "+ New task on ‹day›" (Crew: "+ Suggest a task on ‹day›") pinned at the foot of a
  day, never on a past day; a narrowed view (Tasks or Client work only, or filters on) is outlined red so hidden
  work is never a surprise; one ellipsis at most on a month chip.
- **The guide** ("How MaxOff works") covers every change for each role; every picture re-shot for v1.9.

### What the Owner will notice
- Today: amber "N started late today", a quiet "N ended after the end time", and "Leaving early" / "Left early"
  first in Needs you; Approvals has the two early-leave groups (Approve / Stay; Approve / Correct…).
- ⋯ on Everyone today: **Stay until** for one person today.
- Thresholds: the Working day group (switch, times, grace, the early-leave wait) and an Approvals group (reminders).
- The end-of-day report and the Month report: Late and Left early columns.
- Hold / Resume in a task's and a project's ⋯; "On hold" lines on Tasks and in Reports.
- Close asks the kind; older closes can be given one ("Set close kind").
- Reminders about tasks waiting for approval.

### What Admins will notice
- Their own day follows the same working hours (Late, Ask to leave early) as the Crew's.
- Hold / Resume on tasks they created and on their clients' projects; held work leaves Overdue and Needs you.
- Close asks the kind; the carry screen's Close too.
- The calendar's pinned "+ New task on ‹day›" row and the red outline on a narrowed view.

### What the Crew will notice
- **Late:** starting more than 15 minutes after 10:00 asks "You're starting N minutes late" for one line for the
  Owner; it never stops them working. The strip shows "Late N min".
- **Ask to leave early:** before 6:00 pm End day is "Ask to leave early" with a reason; the Owner approves or asks
  them to stay; with no answer in 30 minutes they can end their day.
- **Half days:** "Morning off" or "Afternoon off" when asking for a half day.
- **On hold:** a task can show an amber "On hold" line with the reason; Start, Done and the stage ticks wait until
  it is resumed.
- **The calendar row:** "+ Suggest a task on ‹day›" at the foot of a day (not on past days).

### Deploying
- **Deploy outside 10:00–18:00 IST.** The release's migrations switch the working hours on (`working_hours_on`):
  a deploy during the working day would change Start day and End day under people who are mid-day.
- **During the deploy window** (database migrated, the old Worker still serving): with the hours on, a v1.8 End day
  tapped before 6:00 pm is refused inside its confirmation, which stays open and shows the database's words in its
  red error line ("Your day ends at 6:00 pm. Ask to leave early instead."); nothing crashes and the day is not
  ended (checked against `origin/main`: `endDay` → `action()` → `mapPostgresError` maps `app.fail`'s INVALID_STATE
  detail to the message; `EndDayButton` keeps the dialog open with it). v1.8 has no Ask to leave early, which is why
  the deploy is outside working hours. Start day is not refused (Late never blocks).

### Migrations (expand-only, in order)
1. `20261022085108_approval_reminders` (W3)
2. `20261022090443_working_hours` (W0; every rule behind `working_hours_on`, off)
3. `20261022090843_decision_emails_owner_answer` (W3 follow-up)
4. `20261022091951_w1_close_kinds` (W1)
5. `20261022121645_w0_test_clock` (W0 review: one clock, `app.now()`)
6. `20261022124744_month_summary_hours_counts` (month counts per person)
7. `20261102124015_working_hours_on` (W4: the switch on, every organisation, audited)
8. `20261102144808_session_bundle_early_leaves` (W4 Q2: the badge counts early leaves)
9. `20261102171704_on_hold` (W7)

All expand-only: new nullable columns, tables with RLS, re-created functions with defaulted new arguments; no
drop, rename or rewrite of data (`working_hours_on` flips a setting per organisation, audited).

### Rolling back to v1.8
The v1.9 database stays (every migration is expand-only); only the Worker goes back. With the working hours ON,
v1.8's End day would be refused before the day's end time ("Your day ends at 6:00 pm. Ask to leave early
instead.") and v1.8 has no "Ask to leave early", so **before rolling the Worker back, the Owner turns the working
hours OFF in v1.9's Settings → Thresholds** (Working day). The switch is stored in the database, so it stays off
under v1.8, and v1.8 then behaves exactly as today. Verified against the code (builder, 2 Nov):
- **End day:** v1.8 calls `attendance_end_day(overtime_note, overtime_minutes)`, the same signature v1.9 re-created.
  With the switch off, `app.attendance_hours()` reports no rules (`early_applies` false), so End day ends the day at
  once, as in v1.8; a request still waiting is closed as `lapsed` (nobody is told).
- **Start day:** `attendance_start_day()` marks Late only while the rules apply; off, nothing is marked.
- **The v1.9 jobs:** `attendance_hours_tick` (the "Start your day" and end-time reminders) runs only for an
  organisation with the switch on, so it sends nothing.
- **Independent of the switch, harmless under v1.8:** the approval reminders (`app.approval_reminders`, W3) keep
  reaching the Owner in-app and by push (the rows carry their own title and body, which v1.8's Alerts shows; the
  kind is neither actionable nor always-emailed, so `email_claim()` never emails it); the decision-email policy
  (`notifications.no_email`, set by `app.notify()` and read by `email_claim()`) is in the database, which v1.8
  calls the same way.
- **The functions v1.9 re-created with a new last argument** (`leave_submit`, `leave_submit_comp`,
  `attendance_submit`, `attendance_choose_leave_today` with `half`; `item_cancel`, `cycle_carry_decide` with
  `close_kind`) default it to null, so v1.8's calls resolve; `session_bundle()` gained a last column
  (`pending_early_leaves`), which v1.8 does not read.
- **Fix forward, not rollback, for one thing:** early-leave requests already "Left early, not answered" when the
  Worker goes back stay undecided until v1.9 returns (v1.8 has no screen for them and does not count them on its
  badge); the attendance day itself is unaffected and the Owner can still correct it from the person's history.

### The Owner's phone walk (installed app at 375 and 430, then the laptop)
Signed in as each role on the phase preview (never production); the Crew and Admin parts with the test people.
1. **Crew, morning, before 10:15:** Start day → the strip: "Started … · Your day ends at 6:00 pm". After 10:15 (or
   with the start time moved in Thresholds): Start day → "You're starting N minutes late" → one line → the strip's
   amber "Late N min · reason". Back closes the sheet.
2. **Crew, before 6:00 pm:** the strip's **Ask to leave early** → reason → "Waiting for the Owner". Then, as the
   Owner: Approvals → "Leaving early" → Approve (and once, Stay). Back on the Crew phone: "The Owner approved. Your
   day ended at …" and "Any expenses to claim today?".
3. **Owner:** Today → the Late line and "Leaving early" first in Needs you; ⋯ on Everyone today → **Stay until**;
   Settings → Thresholds → Working day and Approvals groups (Save sticks at the foot).
4. **Owner:** Reports → End of day (Late / Left early) and Month (the counts); a person's Month tab.
5. **Crew:** Request leave → Half day → **Morning off / Afternoon off**; the Owner's leave row says the half.
6. **On hold:** a task's ⋯ → Put on hold… → reason; the amber line and the chip on Tasks, My Day (Crew sees "On
   hold" and no Start/Done); Resume (with a new deadline once it passed). A project's ⋯ → Put on hold… → the
   banner; Resume… → the one sheet (New date / Carry forward / Close / Leave). Reports → "On hold · n".
7. **Close kinds:** a deliverable's sheet → Close deliverable… → the two kinds → reason → closed label; the carry
   screen's Close…; an older close → Set close kind.
8. **Calendar:** open a future day → "+ New task on ‹day›" pinned at the foot (Crew: "+ Suggest a task on ‹day›");
   a past day has none; All ▾ → Tasks → the red outline; Filters with a filter → "Filters · 1" red. Back order:
   the day sheet closes first.
9. **Laptop (1280):** the same Today, Approvals, Thresholds, a task's ⋯ hold and the calendar's Day footer.
10. **The guide:** Me → How MaxOff works → open, for the role walked: Starting late, Leaving before your end time,
    Start / End your day, Request leave, On hold (task, project), the calendar's day, Close a deliverable; the
    Owner's Today, Approvals' early leaves, Stay until, Thresholds, the reports. Each says what the screen shows.

### The team message (WhatsApp, after the deploy)
> MaxOff update (v1.9), live tonight:
> • **Working hours are on:** work starts 10:00 and ends 6:00 pm. If you start more than 15 minutes late, MaxOff
>   asks for one line for me. It never stops you working.
> • **Leaving early?** Before 6:00 pm, the End day button is "Ask to leave early". Give a reason; I'll approve or
>   ask you to stay. If I don't answer in 30 minutes, you can end your day.
> • **Half days** are now "Morning off" or "Afternoon off".
> • **On hold:** a paused task shows an amber "On hold" line. Don't start or finish it until it's resumed.
> • **Calendar:** tap a day to "Suggest a task" for that day.
> Everything is in Me → How MaxOff works.

## v1.7.1: projects polish, Owner tasks, fresh data, drag reorder, faster pages, in-app guide (phase 6b, Release 2)

**Released 2026-10-16 ~19:30 IST** (the owner's tag `v1.7.1` on `36b4b95`; production Deploy green, eight expand-only migrations applied in order).

Notes as written before the release (PR `phase-6b-r2` → `main`; the Owner tags after his staging walk). Eight expand-only
migrations; nothing is removed or rewritten. Money is not part of this release. Build log: issue #89.

### What ships
- **6b.2 Tasks for the Owner:** the Owner can be assigned a task; Done on a task he owns completes it at once;
  **Remind ‹names›** on a task page (the Owner, its creator, its approving Admin; once an hour); "My tasks"
  on the Owner's Today; the Owner shows as Busy to Admins on his shoots.
- **6b.12 fixes:** the back control always lands (a drill-down opened from an undeclared screen goes to its
  labelled parent); back from a task returns to the exact calendar view and date.
- **6b.18 drag to reorder** a staff task's stages, task templates and stage presets (long press on phones;
  ⋯ Move up / Move down). **Only the Owner, Admins within the task's scope and the task's creator reorder a
  task's stages; Crew never** (owner decision 2026-10-15).
- **6b.16 deliverable templates and project tools:** save a project or a deliverable as a template; Start
  from a template with search and preview; **+ Another revision round**; the month-end **"Keep ‹Month›'s extra
  deliverables next month?"** card; **Select** with **Mark N done**, **Tick ‹stage› on N** and **Edit N** (set or
  move planned dates, add a stage group, rename with `{n}`); **Copy schedule as text**.
- **6b.11 the project page:** a progress ring per cycle; one line per stage group; tap a stage to tick it
  from the list (with Undo); **Next: ‹stage›** on each deliverable; Mark done on the row only once every
  stage is ticked; the whole row opens the deliverable; "Done and closed (N)" folded.
- **"Say what it does":** worded buttons, tooltips, empty-state hints and toasts that say what just
  happened, on the project page, the deliverable sheet, Select, templates, My tasks and Remind; a task
  template's Archive is no longer red.
- **6b.17a fresh data:** going back to a screen seen 30 s or more ago re-reads it; Settings' forms show
  their saved values.
- **6b.19 faster pages (P2):** one database trip for every screen's shell; with the app installed, a tapped
  screen's outline appears at once (the service worker keeps only data-free outlines, per build and role,
  dropped on sign-out); a tiny warm-up when the app comes back into view; a lighter server start; pg_cron's
  own run log trimmed daily and two idle jobs run only in their send windows.
- **6b.14 "How MaxOff works":** an in-app guide by role (Me → Help & troubleshooting; Settings → Help and
  troubleshooting), with numbered steps and real screenshots from the local seed.

### What happens on its own after the release
- `cron_history_trim` runs daily at 03:45 IST and keeps pg_cron's run log to 7 days (system data only).
  `client_work_alerts` runs only 08:00–08:30 IST and `digest_weekly` 07:30–00:25 IST (they never sent
  outside those windows).
- On the first open after the deploy, the installed app's service worker updates (v10) and drops every
  saved outline once.

### Speed (perf-probe on the branch preview vs staging = v1.7.0, same run, US runner, TTFB p50)
- Warm, signed in: Today 940 → 357 ms, Tasks 915 → 373, Clients 670 → 383, a client 918 → 342, a project
  921 → 354, Templates 919 → 351. From India each database hop is about 5× shorter.
- A tapped screen's outline (installed): about 3.2 s → 154–228 ms when the server is slow.

### What the Owner will notice
- Everything Admins notice below, plus: tasks can be assigned to him; "My tasks" on Today; Remind.
- Pages open noticeably faster, and the outline of a screen appears as soon as he taps.

### What Admins will notice
- The project page reads differently: a progress line per stage group, "Next:", tick from the list with
  Undo, Mark done only when everything is ticked, Select for bulk actions.
- Templates can be made from a project or a deliverable, and previewed before use.
- They can drag a task's stages into order (on tasks they manage).
- The month-end question about extra deliverables, on monthly projects.

### What the Crew will notice
- The drag handle and ⋯ Move up / Move down are gone from their task checklists (only managers reorder).
- "How MaxOff works" under Me → Help & troubleshooting, with only their own topics.
- Faster screens, and the outline appearing at once on a tap.

### Migrations (expand-only, in order; all already on staging)
`20261015045552_tasks_for_owner`, `20261015092234_task_stage_move`, `20261015113241_deliverable_templates`,
`20261015155412_task_stage_move_managers`, `20261015174021_client_work_bulk_and_rounds`,
`20261015182915_p2_session_bundle`, `20261016032240_p2_db_memory`, `20261016090349_r2_review_fixes`.

### Open for the Owner's walk
- "Save as template" on a project copies its description and custom-field values into a shared template
  every Admin can read (keep, or copy the structure only?).
- The builders' choices under PROGRESS Ideas: "Unit D2", "Unit E+" and "Unit U part A builder decisions"
  (e.g. the weekly keep-extras window is its last 2 days to 2 days after).

## v1.7.0: deliverables with stage groups, and templates that hold them (phase 6b, Release 1)

**Released 2026-10-15 ~12:01 IST** (the owner's tag `v1.7.0` on `af22adb`; production Deploy green, four expand-only migrations applied in order; owner decisions 2026-10-12/13, pre-authorised). Client work gets stage groups, project
templates that hold deliverables, a live preview and a stage limit of 100. Three expand-only migrations;
nothing is removed or rewritten. Money is not part of this release.

### What ships
- **6b.0:** Playwright runs in four CI shards (`ci.yml` matrix 1 to 4, one worker each); owner-bulk and
  push-cron run alone after shard 4. Job names are unchanged.
- **The stage limit is 100** (was 12) in presets, templates, a project's default stages, item-list lines
  and a deliverable's stages. Deliverables per cycle stay at most 100.
- **Deliverables and stage groups.** Screens say Deliverables for items. A deliverable's stages come in
  groups, each from a stage preset or typed, under its heading with its own "n/m" count.
- **Project templates hold deliverables,** each with its own stage groups. A new project from a template
  fills its Item list; the first cycle starts with them and every new cycle copies them.
- **× N and a live preview** in New project and Add a project template.
- **Drag to reorder** stages and groups on the client-work stage lists.
- **Fixes:** an item's status no longer reads twice ("Open Open", PR #72).

### What happens on its own after the release
- Nothing runs differently. The nightly cycle job copies the deliverables and groups a project has.

### What the Owner will notice
- Everything Admins notice below, in every client's projects and in Settings.
- The four CI shards are invisible to him; a full run is just faster.

### What Admins will notice
- "Deliverables" instead of "Items" on the client-work screens. An empty project says "Add deliverables
  to see their stages."
- Stages sit in groups under headings, each with its own "n/m". The same stage name in two groups shows
  as "Group · Stage".
- **Fill from a preset adds a group** named after the preset (rename it if you like); it no longer
  replaces the list. Groups can be typed, renamed and removed.
- **Drag to reorder** stages and groups: a handle on each; long press on a phone. Move up / Move down stay
  for keyboards.
- **Project templates hold deliverables,** each with its own stage groups. Creating a project from one
  fills its Item list. A template is copied, never linked: editing it never changes a project.
- **"× N":** a typed name × 4 makes "Name 1" to "Name 4". Presets can be chosen per deliverable.
- **A live preview** (beside the form on a laptop, a Preview step on a phone) shows what will be created:
  a pinned summary of three figures (deliverables, groups, stages), then one card per deliverable with its
  groups as headings and its stages as a row of step chips; identical deliverables in a numbered run
  ("Item 1–4") collapse into one card, and each card says "Default stages" or "Own stages". Nothing is
  saved until Create. In the builder, a deliverable row says "Uses the default stages" or "Own stages ·
  2 groups · 7 stages", and the ⌄ opens that deliverable's own stage groups (owner feedback, 15 Oct).
- Up to 100 stages per list.
- Nothing is pre-filled. With no presets or templates yet, the screen says "No stage presets yet: make
  one for steps you repeat." Make your own, or copy the Owner's; you edit only your own.

### What the Crew will notice
- Nothing: client work is not theirs.

### Your existing templates and projects work as they are
Every existing stage list shows as one untitled group, with no heading, until someone adds a second group
or names it. Nothing is rewritten or re-created, and every tick, date, note and history row stays. An old
template opens in the new builder with its stages applied to each deliverable; saving it stores the new
shape alongside the old.

### Migrations
Three, expand-only, applied in order by `scripts/production-migrations.sh`:
- `client_work_stage_groups`: stage groups for a project's default stages and a deliverable's stages, the
  deliverables and stage groups on project templates (the old `stages` and `items` kept as flattened
  copies), the 100-stage limit in every check and function, and the functions `project_stage_group_*`,
  `item_stage_group_*` and `project_create_grouped`.
- `client_work_stage_groups_fixes` (the review): a deliverable added to a cycle keeps the groups; the
  project's history names the stage on group changes; an old-shape template write wins after a Worker
  rollback to v1.6; a group key that never runs out; one grant narrowed.
- `client_work_stage_meta_group`: a single stage's tick, rename, move or removal names its group in the
  history.
Nothing is dropped or edited in place. **Rolling back the Worker to v1.6 is safe:** the old screens read
the old columns, which the new ones keep in step; grouped stage lists then show flat, in group order.

### Not in this release (v1.7.1 follows)
- **Speed (unit P, measured 15–16 Oct):** every screen felt slow after v1.7.0; the measurements (ARCHITECTURE §19
  "Measuring the Worker") show the Worker's cold start (2.5–4.7 s on a first request after idle, on every release
  since v1.6) rather than the screens' own reads. v1.7.1 carries the measuring tools and one small fix (the layout's
  push read in parallel); the cold-start fix is a bundle diet of its own, decided on #89. **P2 (owner 15 Oct: "make it faster for free"), done 16 Oct for v1.7.1:**
  on the installed app a tap on Tasks, Calendar, Approvals, a task, or Clients / People / Settings / Me / Alerts shows
  that screen's outline at once (names and numbers still come fresh from the server); coming back to the app wakes the
  server first; every signed-in screen answers in one database wave and about twice as fast once the server is awake;
  with the phone's data saver on nothing is fetched ahead of a tap. Today, My Day, Reports, client and person pages,
  Leave and reloads still wait for the server, and a server that has gone fully cold still takes about a second.
- The calendar fixes (6b.12 items 1 and 2).
- 6b.2, the rest of 6b.16 (other things saved as templates), 6b.11, 6b.17a (correct data on every screen; live
  updates later), 6b.18 on staff task stages, task templates and stage presets (never a
  deliverable's: client work stays invisible to Crew, invariant 4), and 6b.14.

## v1.6.0: client work (phase 7) and the Owner's Today refresh, with v1.5.1's walk fixes

**Released 2026-10-09** (tag `v1.6.0` on `a3f7932`; Deploy 37923367516 applied the migrations in order
and every smoke check passed; the Owner's phone walk passed first). Fourteen expand-only migrations
(`client_work_schema` to `client_work_rework_fixes`); nothing is removed or rewritten. Money stays
Owner-only and is not part of this release: amounts and billing come in phase 9.

### What ships
- **Everything in v1.5.1 below** (never released on its own, owner 2026-10-09): the phone calendar's
  single scroll, the laptop keyboard rules, the installed launch screen and the first-day guide on one
  page.
- **Client work (Owner and Admins only; the Crew never see it):** a client's page has Overview, Projects,
  Brand and Activity. A project is one-time, weekly or monthly; a weekly or monthly project starts a new
  cycle each period (Monday to Sunday, or the calendar month, IST) from its item list, and ⋯ Start begins
  the next one up to 7 days early. Each item can carry its own optional stages (Script, Shoot, Edit,
  Posted…), ticked one by one; a project's stages are only the defaults new items start with.
- **Mark done = approved:** the client's Admin (or the Owner) marks an item done and it counts at once;
  there are no client items in Approvals. The Owner can **Send back…** and the client's Admin can
  **Reopen…** a done item, each with a reason.
- **Ended cycles:** unfinished items are carried forward, closed with a reason, or left pending.
- **The project's Activity panel** (from the header): every change, 20 at a time, filtered by Items,
  Stages or Project; an item shows its last change with a link to its history.
- **Admins run their own clients:** an Admin can add a client (Active and theirs at once; the Owner is
  told) and create, run, complete, cancel and reopen projects on the clients they run. The Owner sees and
  can do everything.
- **The 08:00 client-work alerts:** "cycle ready" and "unfinished items to decide" to the client's Admin;
  overdue items to the Admin, then to the Owner if still open; a cycle left undecided and a one-time
  project past its delivery date to the Owner. Every scheduled client-work notice goes between 08:00 and
  08:30 IST, never around midnight.
- **Also on the screens:** the cross-client item list (Clients → Client items, and Overdue), client items on the
  calendar, Today's Client work (the Owner's overdue count; the Admin's Needs you and My clients' cycle
  progress), the end-of-day report's and the weekly digest's client work, the Admin report's item
  figures, Settings → Stage presets and project templates.
- **The Owner's Today, refreshed** (ROADMAP 6b.7, owner 2026-10-09; no migrations): the Owner's Today opens on **Needs you**: every waiting approval as one compact row
  (Attendance, Leave, Extra work, Expense or Task, then the name or title) with two short lines under it:
  what and when ("Absent (proposed) · Thu 8 Oct", "Present · today, started 10:12", "₹385 · Food · Thu 8
  Oct · No receipt"), never cut short, and how long it has waited ("Waiting 11 h", amber from a day, red
  from three). One outlined button per row, the same in every row: Approve (the same 6-second Undo) or
  Review where the decision needs the review (extra work and expense claims, as on Approvals). A tap on a
  row opens its review. "See all N" shows only when more than five wait; "Nothing needs you." when none do.
  Then **Attendance** as one row of four numbers (Not started · Waiting · Present · On leave, same taps and
  colours); yesterday's unended days are one red line under it ("1 didn't end their day yesterday ›"), and
  decided absences the same ("2 are absent today ›"), each only above zero. Then Today's tasks, **Client work** (the overdue client items line, red), **Overdue
  and risks** (each row one signal: the red or amber line with its dot, "PShetty · overdue by 7 days"; no
  icon, no chip) and **This week** as at most five labelled lines ("Today · 3 due · Shoot 11:49",
  "Tomorrow · 1 due", "Prakyat on leave · Wed 14 – Thu 15", then "See the week"; "Calendar ›" in the
  header; an event with no time counts as due). A task waiting for the Owner after an Admin's check reads
  **"Admin approved · needs you"** (no Admin step: "Needs you") on Today, Approvals, the Tasks lists and the
  task's page, instead of "Checked".
- **Bottom sheets and phone dialogs sit above the on-screen keyboard** (app-wide): the field being
  typed in is no longer hidden behind the keyboard. Production (v1.5.0) has this bug in every sheet with
  a field.

### What happens on its own after the release
- From the first night (00:00 IST), every weekly or monthly project of an Active client gets its cycle for
  the current period; the first "cycle ready" notices go at 08:00.
- Nothing changes for existing tasks, attendance, leave or expense claims.
- Installed apps pick up v1.5.1's new start address as described under v1.5.1.

### What the Owner will notice
- Clients → a client → Projects: projects, cycles and items for every client; Send back… on a done item.
- "‹Admin› added the client ‹name›" when an Admin adds a client.
- Today's "N client items overdue", and 08:00 escalations about overdue items, undecided cycles and
  missed delivery dates.
- The refreshed Today: approvals first and shorter, each with its date and its wait in full; no solid
  white buttons down the list; the attendance card a single line, unended days as one red line; risks with
  their icon and one red or amber line each; the week as a block per day, each row a time and its words
  (a holiday, a person's leave as one row, an event opening its task, "N tasks due").
- Tapping a tab the moment Today appears, on a slow phone or connection, now always keeps the bar on
  until the screen is there, with "Still loading" and Retry after 8 s (before, the bar could vanish after
  0.6 s with the screen still on its way).
- A notice when an Admin creates a project. It says "Set the amount and billing category."; there is
  nowhere to set either until phase 9, which brings the billing screen (the Owner keeps the wording).
- Settings → Stage presets, and project templates beside task templates; Thresholds has the two
  escalation settings.

### What Admins will notice
- New client, and projects on the clients they run: Mark done, Reopen…, stage ticks, the item list, the
  carry screen for ended cycles, and the Activity panel.
- Today's Client work (Needs you, My clients' progress) and the 08:00 "cycle ready" and "items to decide"
  notices.
- Bottom sheets and dialogs stay above the keyboard while typing.
- Today's Issues rows lose the icon and the chip and keep one red or amber line with its dot, as the
  Owner's; a task waiting for the Owner still reads "Checked" to them.

### What the Crew will notice
- Bottom sheets and phone dialogs with a field (Request leave, Add expense, the reason dialogs, and the
  rest) now sit above the on-screen keyboard instead of behind it.
- Nothing else: client work is for the Owner and Admins only. v1.5.1's changes below reach them too.

### Before the tag (the Owner's checks)
- **The phone walk on the phase-7 preview** (375 and 430, installed, gesture back): a client's Projects,
  a project page, an item's sheet (Edit, stages, History), the Item list, the Activity panel and the carry
  screen, as the Owner and as an Admin.
- **The keyboard:** on the phone, Request leave and Add expense, a reason dialog and the Item list: the
  sheet sits above the keyboard and the field stays visible.
- **The new Today** at 375 and 430 px (installed, gesture back from a row's review; approved on the
  `today-refresh` preview 2026-10-09).
- **v1.5.1's checks** below (the calendar, the laptop keys, the installed launch).

## v1.5.1: the owner's phone-walk fixes (phase 6)

**Not released (owner 2026-10-09).** Merged to `main` (PR #59) but never tagged: its fixes ship in
**v1.6.0** with phase 7. No migrations.

### What ships
- **The calendar on a phone fits the screen:** in the week and the compact month the page stays still and
  only the day's timeline scrolls, down to the bottom bar; the header, the calendar, the handle, the day's
  title and its all-day chips stay put. The timeline opens on a whole hour with its label whole. A swipe on
  the timeline scrolls it; one on the calendar or the handle resizes. The full month fits with no timeline.
  "Due", "Who's free" and "+ New task on <day>" now follow the timeline's hours; the New-task pill never
  runs past the screen's edge.
- **Keys on a laptop:** in a task's chat Enter sends and Shift+Enter makes a new line (on a phone Enter
  stays a new line and Send sends); Enter in a form's one-line field submits it, Ctrl+Enter (⌘+Enter on a
  Mac) in a note or a reason (never on a cancel or a reject, where the key only moves to the named
  button); Escape closes the top sheet or dialog, and cancels an edit (asking "Discard changes?" when
  something changed); a dialog opens with its first field ready; Escape clears a search box. Quiet hints
  show on a laptop only. On a phone nothing opens the keyboard by itself any more (a dialog, Edit).
- **The first-day guide fits one page again:** `docs/guide/first-day.html` printed on two after v1.5.0's
  additions; its lines are slightly tighter and three notification items are merged, with nothing a new
  joiner needs dropped.
- **Never a blank window at launch:** when the installed app opens (on a computer or a phone) and the
  server is slow to answer, the MaxOff launch screen shows at once, then home; a fast launch looks the
  same as today. The installed app now starts at `/?source=pwa` (the service worker, v8, recognises the
  launch by it); it never shows stale or anyone's data, adds nothing to the back history (one back from
  home still exits), and signed-out and offline launches land on sign-in and the offline page as before.

### What happens on its own after the release
- Installed apps pick up the new start address when the browser refreshes the app's manifest (on use,
  about once a day on a computer); until then a launch behaves as before. An iPhone install probably
  keeps the old start address until it is added to the home screen again.

### What the Owner and Admins will notice
- The phone calendar no longer scrolls away; only the day's hours scroll.
- On the laptop: Enter sends a chat comment, Escape closes sheets and dialogs (back afterwards leaves the
  page), and dialogs open ready to type.

### What the Crew will notice
- On a laptop, Enter sends a chat comment (Shift+Enter for a new line); on the phone, tapping Edit or
  opening a form no longer brings the keyboard up until they tap a field.
- The phone calendar stays still; only the day's hours scroll.
- Opening the installed app after a while shows the MaxOff mark straight away instead of an empty window.

### Before the tag (the Owner's checks)
- **Calendar on the phone:** only the timeline scrolls; the first hour's label is whole; the week and the
  compact month keep the header, the calendar, the handle, the day's title and its all-day chips in place;
  a swipe on the timeline scrolls it, one on the calendar or the handle resizes; the full month fits.
- **Keys:** on the laptop, Enter sends a task chat comment and Shift+Enter makes a new line (the hint under
  the box says so); Escape closes a sheet or dialog, and back afterwards leaves the page; Escape while
  editing your profile with a change asks "Discard changes?"; a dialog opens with its first field ready to
  type in. On the phone, Enter in the chat makes a new line (Send sends), and no dialog or Edit opens the
  keyboard by itself.
- **Installed launch on the MacBook and the phone:** the MaxOff launch screen, never a blank window, then
  home; one back from home still exits. Check it after the app has been idle for a while (a cold start);
  if a blank window still shows, reinstall the app once so it takes the new start address.
- **Guide PDFs rebuilt on the laptop** (`docs/guide/build-pdf.ps1`, Edge): `first-day.pdf` is one page.

## v1.5.0: My Day, Today, the calendar and the end-of-day report (phase 6)

**Draft, not released.** Not merged and not tagged: the branch `phase-6` waits for the Owner's phone walk on
its preview, then the merge to `main`, then the Owner's `v1.5.0` tag. Six expand-only migrations
(`dashboards_today`, `eod_report_weekly_digest`, `eod_reports_grants`, `digest_since_last`,
`end_not_recorded_yesterday`, `task_type_colors`); nothing is removed or rewritten.

### What ships
- **My Day (Crew):** under the attendance strip, only what needs you: Not noted, Changes requested, Overdue,
  Due today, then one line for the next seven days; today's and tomorrow's shoots and meetings; a quiet
  line for a holiday or your own leave this week; "Suggest a task". Empty: "Nothing needs you today."
- **The Owner's Today:** exceptions only. The attendance card's counts (Not started, Waiting for a
  decision, Present, On leave, and Absent or End of day not recorded when above zero) each open the board
  on that group; amber means "have a look", red a problem. Then the oldest approvals (Approve with Undo,
  or Review), one line for today's tasks, Overdue and risks (overdue, not noted, an assignee on leave or
  can't be reached, emails held back by the daily limit) and the week's events. Empty sections are
  hidden: "Nothing else needs you today."
- **End of day not recorded (yesterday):** the red count on the Owner's Today lists the people who started
  yesterday and never ended it, from the End-day cutoff (05:00 by default) until the Owner decides the day.
- **The Admin's Today:** Needs you, My tasks, My clients (open and overdue task counts per client), the
  week's events and Issues (an assignee on leave or can't be reached on the Admin's tasks); the Admin's
  work report under Reports (rework, turnaround, overdue now, how long people take to tap Task Noted, who
  is loaded this week).
- **The calendar:** on a phone one calendar that grows from a week to a compact month to the full month
  by a swipe or the handle; on a computer Month, Week and Day. Shoots, site visits and meetings in their
  task type's colour, leave, holidays, due and overdue counts; filters (client, person, type, status; type
  only for the Crew). A day shows its events, Due, and for the Owner and Admins "Who's free"; the Owner
  and Admins get "+ New task on <day>" with the date filled in (today and later only), the Crew
  "Suggest a task". Admins see others' work as "Busy" only; the Crew see only their own.
- **Task type colours:** Settings → Task types (Owner) gives each type a colour from a palette with no
  red; the seven launch types get theirs at the release.
- **The end-of-day report:** Reports → End of day (Owner): attendance, decisions, tasks, approvals and
  tomorrow's events for each day, live for today and for yesterday until the cutoff, then saved and never
  rewritten. "Yesterday's report is ready" arrives after the cutoff (held by quiet hours; skipped on an
  empty day). No money, ever.
- **The daily digest becomes a weekly digest:** one email at 08:00 on the Owner's chosen day (Settings →
  Thresholds → the weekly summary's day, Monday by default), built from the saved end-of-day reports, then
  what's waiting now and the week ahead. Changing the day never skips a week.
- **The bell:** its unread count sits on the bell itself, inside the tap area.
- **The iPhone app follows the phone's text size** (up to twice the normal size); above that, pinch-zoom
  stays on.
- **"Can't reach the server. You're still signed in.":** Try again now really asks the server again (it
  only redrew the page before), and an expired sign-in token on a page now lands on this screen instead of
  "This page couldn't load".
- **Push onboarding steps:** the go-live runbook's "every person, every phone" checklist and the first-day
  guide (install on iPhone or Android, allow notifications, Send a test, "Did it arrive?").
- **Behind the scenes:** readable stack traces in Sentry for server errors (staging first; production once
  its Sentry token is set); a phone's own network drops are no longer reported as errors.

### What happens on its own after the release
- **The 08:00 daily digest stops;** the first weekly digest goes on the next digest day (Monday unless the
  Owner changes it).
- **The end-of-day job catches up the last seven days** on its first run after the cutoff and saves one
  report a day from then on. In those first catch-up reports "handed in" and "overdue" are counted as of
  the save, not as of each day.

### What the Owner will notice
- Today shows only what needs a look; the counts open the board, and an empty Today says "Nothing else
  needs you today."
- A red "End of day not recorded" count about yesterday, from 05:00 until the day is decided.
- The calendar, with "+ New task" on a day and "Who's free".
- Reports → End of day, and each morning "Yesterday's report is ready" instead of the 08:00 email; the
  weekly digest instead, on the day set in Settings → Thresholds.
- Settings → Task types has a colour for each type.

### What Admins will notice
- Their Today: Needs you, My tasks, My clients, the week's events and Issues.
- Their work report under Reports.
- The calendar: full detail on the tasks they can see, others' work as "Busy", others' leave as "On
  leave" or "Half day", "Who's free" and "+ New task" on a day.

### What the Crew will notice
- My Day lists only what needs them, with their next shoots and meetings and "Suggest a task".
- The calendar shows their own shoots, meetings, leave and the holidays; "Suggest a task" on a day.
- On an iPhone the app follows the phone's text size.
- "Can't reach the server. You're still signed in." recovers with Try again.

### Before the tag (the Owner's checks)
- **The phone walk** on the phase-6 preview (375 and 430, installed, gesture back) and the laptop calendar.
- **Task type colours on staging:** after the merge, the seven launch task types have their colours, and
  `activity_log` has seven rows with action `backfilled` for them (the backfill has never met real rows
  before).
- **The staging Sentry source-map check after the merge** (README → "Confirming the Sentry pipeline" →
  "The first check on staging"): the deploy log's debug id, the artifact bundle in Sentry,
  `/diagnostics/sentry` reading `src/core/observability/diagnostic.ts`.
- **The guide PDFs rebuilt on the laptop** (`docs/guide/build-pdf.ps1`, Edge), and `first-day.pdf` still
  one page.

## v1.4.0: reminders, the Owner's digest, reachability and the Crew navigation (phase 5B)

Not yet tagged. Everything merged to `main` since v1.3.0: PRs #41 and #43 (no surprise reloads, the view's
address), #44 (phase 5B), #45 (test fixes), and the release switches below.

### What ships
- **The Crew navigation:** the bar is My Day · Tasks · Calendar · Leave · Me; Alerts moved to the bell. Leave
  has two tabs (Leave requests, Attendance); Extra work & expenses moved under Me; Me has Help &
  troubleshooting with the app version.
- **Alerts:** grouped by day, All | Unread, repeated rows for the same record collapsed with a count.
- **Task reminders (5.3):** before due, due now, overdue, the event "tomorrow" email, acknowledgement repeats,
  the 4 h / 8 h not-noted escalations and the 24 h overdue escalation; leave, comp leave and holidays hold a
  reminder to the person's next working day; reminders set per task, template, task type or organisation.
- **The Owner's 08:00 digest:** one email a day, counts only, never an amount.
- **Reachability (5.4):** Settings → Notifications shows who push can reach; the Owner gets one weekly
  "can't be reached" alert per person; each person's 48 h clock starts at the release.
- **Onboarding (5.5):** a walkthrough for new joiners; Me lists your devices (Remove is confirmed and
  sticks); "Did it arrive?" after a test, with troubleshooting for each platform.
- **Settings → Thresholds:** the quiet-hours editor (Owner only).
- **Email:** task assigned is emailed only when push can't reach; escalations are the last thing the daily
  limit drops; one combined email per person per run.
- **Fixes:** no surprise reloads on a view switch; a background call never holds a page open; a failing
  reminder row never costs the rest of a run.

### The release switches (owner decisions 2026-10-06)
- **Reminders for the tasks already open.** Until now only tasks created after the reminders shipped had
  them. The migration `reminders_backfill_release` arms every open task once, at the release, with only the
  reminders still ahead (an already overdue task's escalation counts from the release). The deploy log
  records the counts in a NOTICE: tasks armed, reminders created, and the acknowledgement messages it
  starts. **Expect a wave after the release:** every assignee who has not noted an old task gets the
  repeat at +2 h, the lead's escalation follows at +4 h and the Owner's at +8 h (one combined email per
  person per run; quiet hours hold pushes). Staging's dry run counted 3 tasks, 7 reminders, 3 repeats,
  3 lead escalations (naming 3) and 2 Owner escalations (naming 2); production's numbers will differ.
- **The 90-day removal of read alerts.** Migration `notifications_read_removal_schedule` schedules it daily
  at 03:30 IST, after the 03:00 storage clean-up. **Unread alerts are never removed**; tasks, comments,
  activity and every business record are kept. Production went live on 2026-10-01, so nothing is old
  enough to remove before the end of December 2026.

### What the Crew will notice
- Alerts are under the bell; Leave has its own tab; Extra work & expenses are under Me.
- Old tasks they haven't noted start asking to be noted, two hours after the release.
- The band asks for a test until a push has actually arrived on one of their devices.
- A device removed from Me stays off until it is turned on again on that device.
- A new joiner's sign-ins land on the walkthrough until they finish it or tap Later.
