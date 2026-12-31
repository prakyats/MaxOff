import { ROLE_LABELS } from "@/core/lib/role-labels";

import type { Guide, GuideBlock, GuideStep } from "../types";
import { COMMON_HELP_TOPICS, missingButtonTopic, twoStepTopic } from "./common";

const CREW = ROLE_LABELS.staff;

const text = (t: string): GuideBlock => ({ kind: "text", text: t });
const steps = (...s: GuideStep[]): GuideBlock => ({ kind: "steps", steps: s });
const next = (t: string): GuideBlock => ({ kind: "next", text: t });
const example = (t: string): GuideBlock => ({ kind: "example", text: t });
const note = (t: string): GuideBlock => ({ kind: "note", text: t });

/** The guide for the Owner. Describes only what is built today. */
export const OWNER_GUIDE: Guide = {
  role: "owner",
  sections: [
    {
      id: "getting-around",
      title: "Getting around",
      topics: [
        {
          id: "owner-sidebar",
          title: "Find your way on a laptop",
          summary: "The sidebar lists every screen, in the same order each time.",
          blocks: [
            text(
              "On a laptop the sidebar runs down the left. From the top: Today, Approvals, Clients, Tasks, Calendar, People, Reports and Settings. Today is your home.",
            ),
            text(
              "Small counts sit on Approvals, Tasks and Alerts. They show how many items wait for you.",
            ),
            text(
              "To get more room on a laptop, click the panel button at the top of the sidebar, beside MaxOff: the sidebar shrinks to its icons, and pointing at an icon shows its name. Click the M at the top to bring the names back. Ctrl+\\ (⌘\\ on a Mac) does the same. MaxOff remembers your choice on that computer.",
            ),
          ],
          link: { href: "/today", label: "Open Today" },
          keywords: ["menu", "navigation", "sidebar", "home", "collapse", "expand", "icons"],
        },
        {
          id: "owner-phone-bar",
          title: "Find your way on a phone",
          summary: "The bottom bar has four screens and a More cell.",
          blocks: [
            text(
              "The bottom bar holds Today, Approvals, Tasks and Calendar. With very large text set on the phone, the bar shows its icons only; each still says its name to a screen reader.",
            ),
            steps(
              "Tap a cell in the bottom bar to switch screen.",
              "Tap More for Reports, Clients, People and Settings.",
              "Tap Me in the same sheet for your own page, or Help under it for this guide.",
            ),
            next(
              "The last cell, More, opens a sheet with Reports, Clients, People, Settings, then Me, Help and Appearance.",
            ),
            note(
              "The count on More adds up everything behind it, so a number there can mean a waiting item on one of those screens.",
            ),
            text(
              "On a phone each screen has one bar at the top: the back arrow (or, on a main tab, the small MaxOff “M”, which takes you to your home screen), the title, the screen's ⋯ menu when it has one, and the bell. A ⋯ menu opens as a sheet from the bottom; back closes it.",
            ),
            text(
              "On a laptop, your photo (or initials) at the top right opens Me in one click. Help (this guide) is at the foot of the sidebar.",
            ),
          ],
          keywords: ["more", "bottom bar", "menu", "phone", "navigation", "title bar", "sheet"],
        },
        {
          id: "owner-bell",
          title: "Read your alerts",
          summary: "The bell opens Alerts, with the unread count on it.",
          blocks: [
            text(
              "On a phone the bell sits in the title bar of each screen. On a laptop it is at the top right. Both open Alerts and show how many you have not read. Each alert is a tap away from what it is about.",
            ),
            text(
              "Alerts is one list grouped by day: Today, Yesterday, Earlier this week, then Older. “Show older” at the end adds the next ones. Each row starts with the photo (or initials) of the person who caused it, or a bell when MaxOff sent it itself. An unread alert has a red dot, a bold title and a slightly lighter row; times read like 6 pm.",
            ),
            text(
              "At the top, All and Unread choose what the list shows, and Unread says how many. Mark all read clears them.",
            ),
            text(
              "An alert is one line: who did what, then the one thing worth knowing, such as the day of a leave request. The rest is on the screen it opens. An hourglass means it still waits for you; it goes once you have decided. A leave request then says why it was asked for too.",
            ),
            text(
              "When one person does the same thing several times in a day, it is one line, such as “Ria added 5 projects”. Tap it to see them under it, and tap one of them to open it. “11+” means older ones of that day are still to come: “Show older” brings them.",
            ),
          ],
          link: { href: "/notifications", label: "Open Alerts" },
          keywords: ["bell", "notifications", "unread", "hourglass", "mark all read", "grouped"],
        },
        {
          id: "owner-me",
          title: "Use Me",
          summary: "Your own page: one line each, and the rest one tap in.",
          blocks: [
            text(
              "The first line is you: tap your name for your sign-in email, your phone, Edit profile and your photo. Notifications says whether they are on for this device; tap it to turn them on, see the list of your devices and send a test. Two-step sign-in says whether yours is on; tap it to turn it on or off. Theme is Light, Dark or System. Then come How MaxOff works (this guide), Your information and Reload app. Sign out of this device is last, with the app's version under it.",
            ),
            text(
              "On a laptop, click your photo at the top right. On a phone, open Me from More. More also has Appearance: tap it, then tap Light, Dark or System; the sheet closes and the More row shows your choice, such as Appearance · Dark. Back then closes More.",
            ),
          ],
          link: { href: "/me", label: "Open Me" },
          keywords: ["profile", "account", "settings", "appearance", "dark", "theme"],
        },
        {
          id: "owner-weak-signal",
          title: "When the signal is weak",
          summary: "What MaxOff says when a tap cannot reach it, and why Retry is safe.",
          blocks: [
            {
              kind: "text",
              text: "A tap that takes a while says “Still working… slow connection” under the button. One that cannot reach MaxOff says “Couldn’t reach MaxOff. Check your connection and try again.” with Retry, and keeps everything you typed.",
            },
            {
              kind: "note",
              text: "A screen that takes a while shows a grey outline. After 8 seconds a line at the top says “Still loading”: tap Retry to ask again.",
            },
            {
              kind: "note",
              text: "MaxOff keeps the screen you are on up to date by itself. With no signal, the screen and what you typed stay as they are, and MaxOff catches up when the signal is back.",
            },
            {
              kind: "note",
              text: "Retry never makes a second copy. If you were adding something (a task, a client, a contact, a project, a deliverable or a chat message) and it was saved before the signal dropped, Retry finds it instead of adding it again. If you changed something in between, MaxOff says it was already saved with the first details: close the form and check it there. Most forms that got no answer say “It may already be saved” when you close them, and the list behind is read again. If it still looks old, pull it down on a phone, or reload the page on a laptop.",
            },
            {
              kind: "note",
              text: "In a task’s Chat, a message that has not reached MaxOff stays in the conversation as “Not sent yet”. Tap Retry, or just send the next one: they go in the order you wrote them. Stay on the task until they have gone.",
            },
            {
              kind: "note",
              text: "Some forms, a new person or a holiday for example, have no Retry and say it “may or may not have been saved. Check before trying again.”: look for it first. With no connection at all, a band at the bottom says so, and buttons that save wait until you are back online.",
            },
            {
              kind: "note",
              text: "Going back never loses what you typed in a new client, a contact or a billing change: MaxOff asks first, and “Keep editing” returns to it.",
            },
          ],
          keywords: ["offline", "no network", "signal", "retry", "slow", "duplicate", "connection"],
        },
      ],
    },
    {
      id: "today",
      title: "Today",
      topics: [
        {
          id: "owner-today",
          title: "Read your Today screen",
          summary: "Needs you, Attention, Attendance, Team today and This week.",
          blocks: [
            text(
              "Today answers one question: what needs you now. Every line is a name and the one fact that decides it; tap the line for the rest. Nothing appears twice. In this order: Needs you, Attention, one line each for Attendance and this month's revenue, Team today, then This week. On a laptop, Team today and This week are a column on the right; on a phone, Team today comes after Attention.",
            ),
            steps(
              {
                text: 'Read "Needs you" (highlighted): who or what waits for you, and one fact: “Kiran · Leave · Mon 12 – Wed 14”, “Meera · Absent (proposed) · Thu 8”, or a task and its deadline (“Due today, 6 pm”). The button to decide is at the end of the line. The number beside "Needs you" is the same as the Approvals badge. At most 5 lines, then "+3 more" opens Approvals. Your own tasks due today come last, with › instead of a button; a meeting says when it starts, and its deadline when that is later (“Today, 10 am · due 6 pm”).',
                shot: "owner/today",
              },
              'Read "Attention": only when something is wrong. Each Admin behind on deliverables ("Ravi\'s clients · 2 overdue", which opens By Admin), overdue tasks in red ("2 days late"; a task handed in waits for you and is never overdue), tasks not noted yet, with who has to ("Asha +2 not noted · 24 h", amber), a task due today or tomorrow whose person is on leave, and someone who can\'t be reached. Emails held back by a daily limit are in Settings, Notifications.',
              {
                text: 'Read "Attendance" (highlighted): how many are in, then only what is out of the ordinary: "5 not started" in amber, "1 absent" and "1 didn\'t end yesterday" in red. Someone who started but is not approved yet counts as in. Tap the line to see everyone by name.',
                shot: "owner/attendance-board",
              },
              {
                text: 'A late start adds "1 late" to that line (highlighted). Who it is, and by how much, is in the list the line opens.',
                shot: "owner/today-late-line",
              },
              'Read "Team today": who is booked, free or away today. "See who\'s free today" explains it.',
              'Read "This week": the next seven days, one line each: the time, then the name. A deadline reads "Due 6 pm"; someone away from tomorrow reads "On leave · Meera until Fri 16" ("or later" when it goes on after these days). What another block already says is left out: your own tasks under Needs you, late tasks, who is away today, and what waits for you. Work handed in that an Admin still has to check stays, and so does a shoot still to come, even when its deadline has passed. Tap a line for where it is and who is on it. "See the week" opens the rest.',
            ),
            note(
              'With nothing waiting, "Needs you" is one quiet line: "Nothing needs you right now." Your own overdue tasks are under Attention; all your tasks are in Tasks.',
            ),
            note(
              'If a line says "Couldn\'t load 2 leave requests.", the signal dropped while Today was opening. The rest still works and nothing was changed: tap "Try again".',
            ),
          ],
          link: { href: "/today", label: "Open Today" },
          keywords: ["home", "dashboard", "needs you", "attention", "overdue", "in"],
        },
        {
          id: "owner-today-needs-you",
          title: "Decide from the Needs you list",
          summary: "Approve in one tap, approve the routine days together, or review first.",
          blocks: [
            text(
              "Each line has what you decide on: the dates of a leave, the day of an attendance and when it started (“Present · Wed 7, started 2:05 pm”), the hours of extra work, an expense with its kind and day (“₹385 · Food · Thu 8”, and “No receipt” when there is none), or a task's deadline. A request to leave early says why too. The rest, such as a leave's reason, a note and what was handed in, is one tap in. How long it has waited shows only from a day: \"Waiting 1 day\" in amber, red from three.",
            ),
            steps(
              { text: 'Open Today and find "Needs you" (highlighted).', shot: "owner/today" },
              "Tap Approve to decide at once. Extra work shows Review instead, because you choose how much comp leave to grant. Someone with several days waiting is one line, with Review.",
              'Routine days come together as one line, such as "3 days, all on time": everyone chose Present and started on time. Tap "Approve all…": a sheet lists each person and their start time. Tap "Approve 3 days" to approve them all, or Cancel.',
              "Tap anywhere else on a line to see everything about it, with the same Approve; on the routine days, the same sheet as Approve all… opens. A tap on a line never approves anything; only a button does.",
            ),
            next(
              "After Approve, a 6-second Undo appears, for one line or for the routine days together. A request still waiting under Leaving early has none: the person is told at once.",
            ),
          ],
          link: { href: "/approvals", label: "Open Approvals" },
          keywords: ["approve", "approve all", "undo", "waiting", "on time"],
        },
        {
          id: "owner-team-today",
          title: "See who's free today",
          summary: "The Team today card: who is booked, free or away.",
          blocks: [
            {
              kind: "text",
              text: "Team today is a line per person, by first name (with the last name’s initial when two people share it, “Ravi K”; the full name on hover). Booked first, by start time, with who booked them: “Ravi · 2 – 4 pm · booked by Asha”, and a dot in the booking type’s colour (the type’s name shows on hover), or “Free from 1 pm” once their bookings are over. Someone away who is still booked shows both: “2 – 4 pm · booked by Asha · on leave”. Then everyone free all day, together on one line: “Free all day · Arjun, Asha, Joel”. Then away: “On leave”, “Half day”, or an amber hourglass beside the name of someone whose leave request is still waiting, booked or not. It shows bookings and leave only, never attendance. Freelancers are not on it: their availability is not tracked.",
            },
            {
              kind: "steps",
              steps: [
                "Open Today. On a laptop Team today sits on the right above This week; on a phone it comes after Attention.",
                "When the list is long, tap “Show all 11 · 6 free · 1 on leave” to see everyone in place: it says how many are free and who is away among the names it hides. “Show fewer” folds it again.",
                "Tap “Calendar ›” to open today on the Calendar, where the Day says where each booking is and what it is, and “+ New task” books someone.",
              ],
            },
            {
              kind: "note",
              text: "You are on this list only while you are booked yourself: when, and who booked you. Your other tasks are under Needs you and This week. Nothing is booked from the card: it is an overview.",
            },
          ],
          link: { href: "/today", label: "Open Today" },
          keywords: [
            "team today",
            "who is free",
            "available",
            "booked",
            "free now",
            "on leave",
            "availability",
          ],
        },
        {
          id: "owner-everyone-today",
          title: "See everyone today",
          summary: "Who is in, who hasn't started and who is away.",
          blocks: [
            text(
              'Everyone expected today, each once, by where they are: "Not started", "On leave", "Absent (proposed)" (no choice was made, and you decide), "Absent", "Present" (you set the day, they never tapped Start day), then "In". A row is the photo, the first name and one fact: the time they started, or their job title when there is none. Then only what applies: "Half day", "Late 22 min", "Overtime", "Stay until 8 pm", "Stayed past end time", "Asked to leave early" or "Left early, approved".',
            ),
            steps('Open Today and tap the "Attendance" line.', {
              text: "Tap a person (highlighted) to open their attendance, or their leave when they are away.",
              shot: "owner/everyone-today",
            }),
            next(
              'Their page opens. Someone who chose Leave, Half day or Comp leave this morning is under "On leave" with an hourglass until you decide: a tap opens their attendance, where Approve is.',
            ),
            note(
              '"Didn\'t end yesterday" comes first: people who never ended their day. A tap opens that day.',
            ),
          ],
          link: { href: "/today/people", label: "Open Everyone today" },
          keywords: ["present", "absent", "who is in", "attendance board"],
        },
      ],
    },
    {
      id: "attendance-leave",
      title: "Attendance, leave and expenses",
      topics: [
        {
          id: "owner-decide-attendance",
          title: "Decide an attendance day",
          summary: "Only you decide attendance. Approve it, or correct it.",
          blocks: [
            text(
              'Attendance days sit under "Attendance" on Approvals, one line each: the name, what the day is, and the date (“Absent (proposed) · Thu 8”, “31 min late · Fri 9”, “Day off worked · Sun 11”). "(proposed)" means MaxOff marked it itself because nobody signed in: it counts only once you approve it. A reason they gave with the day stands under the line.',
            ),
            steps(
              "Open Approvals.",
              {
                text: "Tap Approve (highlighted) on a day, or tap its line to see it first.",
                shot: "owner/approvals",
              },
              'It opens with when they started, their week (this day marked), their comp leave and any note. Tap Approve there, or "Correct…" if the day was something else.',
            ),
            text(
              "Tap the person's name at the top to open their page; Back returns to Approvals. It works the same for a leave request, an extra-work note and an expense claim.",
            ),
            text(
              'A late start with "no network" beside the name: their phone had no signal when they first tapped Start day, and that was in time. The button is "Clear Late" instead of Approve. Tap it and the day is on time; it still waits for Approve, and today\'s joins "Approve 5 on time…". You can Undo for 6 seconds. Tap the line first to see both times ("First tried 9:52 am, no network (phone time)", "Started 10:22 am · 22 min late"), how far their phone\'s clock is off when it is, and "Approve as late" or "Correct…". It is their phone\'s word, so you decide.',
            ),
            next(
              "Original records are never overwritten: a correction is kept beside the original. A cleared Late leaves Today, their month and the reports; the start time stays as it was. They get no alert. An end-of-day report already saved keeps it, marked “1 Late cleared”.",
            ),
            note(
              "You do not mark your own attendance. The Owner has no Start day or End day. A link to My Day or to the team's Leave screens opens your own Today or Approvals instead.",
            ),
          ],
          link: { href: "/approvals", label: "Open Approvals" },
          keywords: [
            "attendance",
            "present",
            "correct",
            "approve day",
            "clear late",
            "no network",
            "late cleared",
          ],
        },
        {
          id: "owner-early-leave",
          title: "Answer a request to leave early",
          summary: "Approve it, or ask them to stay. Only you decide.",
          blocks: [
            text(
              `Before their day's end time (6 pm, later on a shoot day or after "Stay until"), an Admin or ${CREW} member asks to leave early with a reason. You get a push, the Approvals badge counts it, and it waits at the top of Approvals, under "Leaving early", and first in Today's "Needs you", with the reason (tap "Approve" there, or the line for Stay).`,
            ),
            steps(
              "Open Approvals.",
              {
                text: 'Read the row under "Leaving early" (highlighted): "Kiran · 4:30 pm · waiting 12 min", with the reason under it.',
                shot: "owner/early-leave",
              },
              'Tap "Approve": their day ends at the time they asked. Or tap "Stay": they carry on until their end time and are reminded then.',
              {
                text: 'Once their day is over nobody waits for a Stay any more: the request moves down to "Attendance", on that day\'s own line (highlighted; "Kiran · Leaving early · Wed 30", or "Late, leaving early"). The same when they left after 30 minutes without an answer. "Approve" settles the day and the request together: with no end recorded, the day ends at the time they asked. Tap the line to see when they asked, when they left and why; "Correct…" there sets what the day was, with a reason they will read, beside the original.',
                shot: "owner/left-early-unanswered",
              },
            ),
            next(
              "They are told your answer at once. On a day's line you have a 6-second Undo first, and they are told when their day ended.",
            ),
            note(
              'A late start notifies nobody: Today\'s Attendance line says "1 late", and the end-of-day report names who and why.',
            ),
          ],
          link: { href: "/approvals", label: "Open Approvals" },
          keywords: ["leave early", "early leave", "stay", "left early", "not answered"],
        },
        {
          id: "owner-stay-until",
          title: "Ask someone to stay late",
          summary: "Today, or a day up to 60 days ahead; they are told at once.",
          blocks: [
            text(
              'For a day ahead, open People, tap the person, then ⋯ and "Stay until…". Pick the day (today or up to 60 days ahead) and the time, and tap "Set 8 pm". A line under their today says "Thu 24 Dec: Stays until 8 pm": tap it to change the day or the time, or "Back to 6 pm" to take it back. The sheet says when the day you pick ends now. That morning they see "Stay until 8 pm today" under Start day. A day off, a holiday or leave (the afternoon off too) has no end time to move, so it is refused; one added later makes the line say "Not used: day off" or "Not used: on leave", and "Take it back" removes it.',
            ),
            text("For today, once they have started:"),
            steps(
              'Open Today and tap the "Attendance" line for everyone today.',
              "Tap ⋯ at the end of the person's row. It shows only while their day is started and not ended.",
              {
                text: 'Pick a time later today, after the end time, and tap "Set 8 pm" (highlighted; the button names the time). "Keep 6 pm" leaves it as it is.',
                shot: "owner/stay-until-sheet",
              },
            ),
            next(
              'They are told at once and their day ends at that time; the row reads "Stay until 8 pm". To take it back, tap ⋯ again and "Back to 6 pm".',
            ),
          ],
          link: { href: "/today/people", label: "Open everyone today" },
          keywords: ["stay late", "stay until", "overtime", "end time", "work late"],
        },
        {
          id: "owner-decide-leave",
          title: "Decide a leave request",
          summary: "Approve it, or reject it with a reason.",
          blocks: [
            text(
              'Leave requests sit under "Leave" on Approvals: the name and the dates (“Mon 12 – Wed 14”, “Morning off · Thu 15”). Only you decide them.',
            ),
            steps(
              "Open Approvals and find the request under Leave.",
              "Tap Approve to accept it, or tap its line to read the full dates and the reason first. Approve is there too.",
              {
                text: 'To refuse, tap the line, then "Reject…" (highlighted).',
                shot: "owner/leave-review",
              },
            ),
            next(
              "Approve gives a 6-second Undo. The opened request also links to the person's leave page.",
            ),
            text(
              'A full day of ½ comp + ½ leave is one row, such as "½ comp (morning) + ½ leave · Thu 15": Approve or Reject decides both halves. A half day says which half is off; one that uses comp leave says so too, such as "Half day · comp (afternoon off)".',
            ),
            text(
              'Someone who wants to change or cancel approved leave sends a new request, and it says so: "Change to half day", "Cancel leave". Open it to see which leave it replaces. Approving it replaces or cancels that leave.',
            ),
            note("A reason is required to reject a request."),
          ],
          link: { href: "/approvals", label: "Open Approvals" },
          keywords: ["leave", "reject", "holiday", "time off"],
        },
        {
          id: "owner-extra-work",
          title: "Turn extra work into comp leave",
          summary: "Read the note, then grant a day, half a day, or none.",
          blocks: [
            text(
              'When someone works on a day off they leave an extra-work note. It appears under "Extra work" on Approvals.',
            ),
            steps(
              "Open Approvals and tap the note's line (“Overtime 2 h · Sun 11”) to read it.",
              'Tap "Decide…", then choose "Grant 1 day of comp leave", "Grant ½ day of comp leave" or "No comp leave".',
              'For a grant, choose its last day under "Use by": the end of this month, or the end of next month for a day they will take then.',
              'Tap "Grant comp leave", or "Mark reviewed" if you chose none.',
            ),
            next(
              'Granting adds comp leave for the person. "Mark reviewed" closes the note with none.',
            ),
            note("Its line ends in › instead of Approve, because you choose what it earns."),
          ],
          link: { href: "/approvals", label: "Open Approvals" },
          keywords: ["extra work", "comp leave", "overtime", "day off"],
        },
        {
          id: "owner-expenses",
          title: "Decide an expense claim",
          summary: "Approve a claim, or reject it with a reason.",
          blocks: [
            text(
              'Expense claims sit under "Expenses" on Approvals. Categories, when a claim needs a receipt photo, and your pay day are set in Settings under "Expenses".',
            ),
            steps(
              "Open Approvals and tap the claim under Expenses (“₹385 · Food”): its day, the note and the receipt photo open.",
              "Tap Approve.",
              'To refuse, tap "Reject…". A reason is required.',
            ),
            next("The claim is approved at once, with no Undo, and waits to be paid."),
            text(
              'The alert about a claim says its kind, what it was for and its date ("Travel · Auto to the shoot · 24 Dec"). It never shows an amount: one typed into the words is left out there, and stays on the claim.',
            ),
            text(
              `Set your pay day in Settings → Expenses, under "Pay day" (a day from 1 to 28; the 1st unless you change it). On that day at 8 am, if any approved claims are still unpaid, you get one reminder: "Pay day: 2 people to reimburse · 3 claims from earlier months". If the pay day is a day off or a holiday, it comes on the next working day. If a claim is approved later that month, the reminder comes at the next 8 am, still only once a month. It never shows an amount. Tap it to open Month and mark the claims paid. Admins and ${CREW} never get it.`,
            ),
            note(
              "You see all claims. Each is visible to you and to the person who made it, and to nobody else.",
            ),
          ],
          link: { href: "/settings/expenses", label: "Expense settings" },
          keywords: ["expense", "claim", "receipt", "reimburse", "pay day", "reminder"],
        },
        {
          id: "owner-person-leave",
          title: "Manage a person's leave",
          summary: "Grant or revoke comp leave, edit or cancel approved leave.",
          blocks: [
            steps(
              "Open People, tap the person, then the Leave tab.",
              'What waits for you is first, under "Needs you": tap "Approve", or tap the request to read it and "Reject…". It is the same as in Approvals.',
              {
                text: 'To give comp leave, tap "Grant" (highlighted) on the "Comp leave" line and choose "How much". Under "Use by", choose its last day: the end of this month, or the end of next month for a day they will take then.',
                shot: "owner/person-leave",
              },
              'Tap the "Comp leave" line to see each day you granted and what became of it. To take back one nobody has used, tap "Revoke".',
              'Tap an approved leave to open it, then "Edit" to change it ("Edit this leave"). A half day asks "Which half is off?" and offers "Use ½ comp leave for this half".',
              'Tap "Cancel leave" to cancel it. A full day of ½ comp + ½ leave has each half\'s own Edit and Cancel, such as "Cancel the morning"; a cancelled comp half gives its ½ day back.',
            ),
            next("A change adds a history entry beside the original. Nothing is deleted."),
            text(
              'Leave is listed by its dates: "Coming up" with the nearest first, then "Past" with the latest first, 20 to a page. The ones they took back are the last line, such as "2 withdrawn": tap it to see them. A row says where the leave stands, with your reason, "Set by the Owner" or "Chosen at the start of the day" beside it on a laptop and in the leave you open on a phone.',
            ),
            note("Revoke and Reject need a reason."),
          ],
          link: { href: "/people", label: "Open People" },
          keywords: [
            "comp leave",
            "grant",
            "revoke",
            "cancel leave",
            "edit leave",
            "approve leave",
          ],
        },
        {
          id: "owner-person-attendance",
          title: "Correct a person's attendance",
          summary: "Fix a recorded day, or approve a waiting one, from the Attendance tab.",
          blocks: [
            steps(
              {
                text: "Open People, tap the person, then the Attendance tab. It lists the month, a line a day: the day, its start and end times, and a word only when it was not an ordinary day (today's row, highlighted, says Late and Left early, not answered).",
                shot: "owner/person-attendance",
              },
              "Tap the day that is wrong. Its day opens, with what happened and when.",
              'Tap "Correct…".',
              'Enter the right details and save. Times use the 12-hour clock, such as "9:30 am"; an empty time reads "Choose a time".',
            ),
            next("The original stays in the history. A correction sits alongside it."),
            text(
              'For leave, Correct can set a Half day (it asks "Which half was off?"), "Use ½ comp leave for this half", or "Full day: ½ comp + ½ leave" with the comp half. A day like that reads "Off · ½ comp + ½ leave".',
            ),
            text(
              'Rows carry no buttons: tap a day to open it. A day still waiting for you says "Waiting for you" and, opened, shows their week, their comp leave and the green "Approve as present" (or absent) beside "Correct…": the same approval as on Approvals. A row says "Late 22 min" with their reason, "Left early, not answered", "Overtime", "Worked on a day off" or "Changed by you" when that happened. On a working day, a time that was never recorded reads "Not recorded" or "End not recorded" (today\'s end shows "—" in the opened day while it is still going).',
            ),
            note(
              "Only you can correct a recorded day. A correction sits beside the original; history is never overwritten.",
            ),
          ],
          link: { href: "/people", label: "Open People" },
          keywords: ["correct", "fix", "attendance", "wrong time"],
        },
      ],
    },
    {
      id: "tasks",
      title: "Tasks",
      topics: [
        {
          id: "owner-tasks-screen",
          title: "Read the Tasks screen",
          summary: "What needs you first, then the open tasks day by day.",
          blocks: [
            text(
              'Tasks has two parts: "Needs you", then "Open tasks" (beside it on a laptop, under it on a phone). A part with nothing in it is not shown. Each line is a name and one fact. Tap it to open the task: who is on it, the place, the client and what was handed in are there.',
            ),
            text(
              '"Needs you" says why each task is there: "To approve", with its deadline; how late it is, in red ("2 days late" or "3 h late"); "Not noted · 26 h", for how long; "Note it" for one you still have to note yourself; or "Back with you" for changes asked of you. A shoot, visit or meeting today or still to come says when it is ("Tomorrow, 2 pm"), and its deadline too when that is another day. Ideas from your team are one line, "2 suggested tasks", with "To decide". The photo is the person whose task it is; on "Not noted" it is whoever has waited longest to note it.',
            ),
            text(
              '"Open tasks" goes day by day: the time, then the name. A shoot, visit or meeting stands on its day, at its start ("11 am", or "All day"). Every other task stands on its deadline ("Due 6 pm"). "Urgent" or "High" is at the end of the line, and a small bubble counts new comments. A task already handed in whose day has gone by says "Waiting for check" there: it is not late. The 15 soonest are listed.',
            ),
            text(
              'The last lines lead further: "All tasks" is the full list with every filter, "Suggested tasks" is the ideas from your team, and "On hold · 2" is what you or an Admin put on hold. In All tasks a shoot, visit or meeting shows its day, time and place under "When" ("Today · 2 – 4 pm · Riverside Cafe"); a place that was not entered is left out.',
            ),
          ],
          link: { href: "/tasks", label: "Open Tasks" },
          keywords: ["task list", "open tasks", "shoot", "site visit", "when"],
        },
        {
          id: "owner-new-task",
          title: "Create a task",
          summary: "Choose the type first, then say what, when and who.",
          blocks: [
            steps(
              'Tap "New task" (the round button on a phone).',
              'Choose the "Type" first. The list says what each type asks for: "a deadline", or "date, time, place · on the calendar". Nothing else can be filled in until you choose one.',
              'Fill in "Title".',
              'An event type, such as a shoot or a meeting, asks "When", then "From" and "To" if it has a time, and "Where" if the type has a place. A date with no time counts as the whole day. "Done by" then shows the deadline: the end of the event. Tap "Change" to set a different deadline; from then on it stays as you set it.',
              'Any other type asks one "Deadline" and "Time (IST)": an empty one reads "Choose a date" or "Choose a time"; tap it to open the picker. Times use the 12-hour clock, such as "6 pm".',
              {
                text: 'Under "Who\'s on it?" (highlighted), tick each person. On a laptop the list is beside the form. On a phone, tap "Add a person" to open it, then "Done". You can pick yourself too. With two or more people, choose the "Primary owner" under their names.',
                shot: "owner/new-task-people",
              },
              'Choose the "Client (label)", or "No client" if it isn\'t for one, then tap "Create task". It asks for one of the two.',
              {
                text: 'For the rest, tap "More options": "Start from" (if task templates exist), "Priority" (Medium by default), "Reminders" (the default unless you change them), "Purpose" for an event, "Checked first by" (highlighted): "Nobody: you approve it" or an Admin, a "Description", optional "Stages" and any custom fields.',
                shot: "owner/new-task",
              },
            ),
            text(
              "“Who’s on it?” shows each person’s day at the task’s time, so you can see who to pick. People are shown by first name, with the last name’s initial when two share it; the full name is on hover, and the search finds it. For an event the list has two parts. “Free then”: people with nothing at that time, by name alone. A booking earlier or later that day is under the name, with its time, and a half day reads “Half day that day”. “Busy then”: people with a booking that overlaps, shown as its type, its time and who booked it, such as “Shoot 2 – 4 pm · booked by Asha”, with a “Clashes” chip. A booking with no time reads “all day”. A person on leave for the whole day reads “On leave that day”, with an “On leave” chip. A leave request you have not answered is not free: it is under “Busy then” too, “Leave requested that day”, with a “Leave requested” chip. You are listed too, never as free: under “Busy then” when one of your bookings clashes, otherwise in a small “Owner” part at the end. Change the date or the time and the list changes with it. For a task with only a deadline it is one list: each person with what they have that day and how many tasks are already due, and beside the name “Free”, “Busy” (a booking that day; tasks due never make anyone busy), “On leave”, “Half day” or “Leave requested”. On a weekly off or a holiday a note says so above the list (“Sunday is a weekly off”). Freelancers are last, under “Freelancers”, by name only: their availability is never tracked, so they have no status.",
            ),
            next(
              'The task page opens. Each person you assigned taps "Task Noted" to say they have seen it.',
            ),
            note(
              "You can still pick someone who is busy or on leave: the form shows the warning under the names, such as “Ravi clashes with Shoot 2 – 4 pm · booked by Asha Rao”, and saving records that you saw it. The list never shows the title, client or place of someone else’s task. Edit task, in a task’s ⋯ menu, opens the same form. There, and when you change the day after picking people, whoever is busy that day is named under the names (“Ravi Kumar: Busy on 31 Dec”). A client label is only a label: it does not link the task to client work.",
            ),
          ],
          link: { href: "/tasks", label: "Open Tasks" },
          keywords: ["new task", "assign", "deadline", "priority", "client label"],
        },
        {
          id: "owner-primary-owner",
          title: "Choose the primary owner",
          summary: "Everyone on a task notes it. One person marks it done.",
          blocks: [
            text(
              `For a freelancer, the coordinator notes the task and marks it done on their behalf.`,
            ),
            steps(
              'In the task form, tick each person under "Who\'s on it?". The first person you pick is the primary owner.',
              'With two or more people, a "Primary owner" list appears under their names: choose who marks the task done.',
            ),
            next(
              `Every person on the task taps "Task Noted" to say they have seen it. Only the primary owner can mark it done.`,
            ),
            note(
              `A ${CREW} member who is the primary owner still cannot change the task's stages.`,
            ),
          ],
          keywords: ["primary owner", "task noted", "acknowledge", "freelancer", "coordinator"],
        },
        {
          id: "owner-checked-first",
          title: "Pick who checks a task first",
          summary: "Choose an Admin to check it before it reaches you.",
          blocks: [
            steps(
              {
                text: 'In the New task form, choose a type, open "More options" and tap "Checked first by" (highlighted).',
                shot: "owner/new-task",
              },
              'Choose an Admin, or "Nobody: you approve it".',
              'To change it later, open the task\'s ⋯ menu and tap "Change approver", while the task is unfinished.',
            ),
            next(
              "With an Admin, the route is: Done, then the Admin checks, then you approve. Without one, it comes straight to you.",
            ),
            note("The Admin's check is skipped if that Admin is one of the people on the task."),
          ],
          keywords: ["approver", "admin check", "route", "change approver"],
        },
        {
          id: "owner-task-stages",
          title: "Add and order a task's stages",
          summary: "Stages are a checklist inside a task.",
          blocks: [
            text(
              `Assignees tick stages as they work. Adding, removing and reordering stages is for you, the person who created the task, and its approving Admin. ${CREW} members never do this, even as primary owner.`,
            ),
            steps(
              'In the task form, tap "Add stage" under "Stages (optional)".',
              "Type its name: the cursor is already in the new stage.",
              "Drag a stage to reorder it, or use Move up and Move down.",
              'Tap "Remove stage" to take one out.',
            ),
            next(
              'Later, on the task page, stages are one row for you, such as "Stages 4 of 6 done". Tap it to see who ticked what, then "Edit stages" under the list to change them, and "Done editing" when you finish.',
            ),
            note(
              'Ticks lock once the task is done. A task with no stages shows none: add the first one with "Add a stage" in its ⋯ menu. A completed task shows the day it was completed instead of a due date, and its stages can no longer be changed.',
            ),
          ],
          keywords: ["stages", "checklist", "reorder", "tick"],
        },
        {
          id: "owner-task-flow",
          title: "Follow a task from start to finish",
          summary: "Noted, worked on, marked done, checked, approved.",
          blocks: [
            text(
              'Under the task\'s name: its state, then when it is due (red when late). A shoot, visit or meeting says its day, time and place instead. The task page shows one next step at a time: at the top right on a laptop, where it stays while you scroll, and in a bar at the bottom on a phone. When nothing waits for you, one line says where the task is, such as "Rohan marks it done" or "Waiting for Sneha to note it". When the person who leads it has left, it says so ("Sneha has left. Choose who leads it."): choose somebody in ⋯, Edit task.',
            ),
            steps(
              'Each assignee taps "Task Noted" once.',
              '"Start work" is optional.',
              'Only the primary owner taps "Mark done". They may add a note, and say why if it is late. If stages are left, the window tells them how many ("2 stages not ticked"); it stops nobody.',
              "Then the approving Admin checks it, if there is one.",
              "Then you approve it.",
            ),
            next("Approval is always yours. It is the final step."),
            note(
              'If changes were requested, the primary owner sees "Mark done again". The task is locked while it waits for review; comments stay open.',
            ),
          ],
          keywords: ["done", "complete", "workflow", "status"],
        },
        {
          id: "owner-approve-task",
          title: "Approve a task or ask for changes",
          summary: "At review, either Approve, or Request changes.",
          blocks: [
            text(
              'When a task waits for you, the task page shows "Request changes" and "Approve": at the top right on a laptop, above the chat, where they stay while you scroll (at the top of the work in a narrower window), and in the bar at the bottom on a phone. The files come first, so what to check is on the first screen. "Version 1 · Sent back" under them opens what you sent back before, and why. A long brief shows its first lines; "Show all" opens the rest.',
            ),
            steps(
              "Open the task.",
              {
                text: 'Tap "Approve" (highlighted), then "Approve task". This is the final approval.',
                shot: "owner/task-approve",
              },
              'Or tap "Request changes" and write "What needs to change?".',
            ),
            next(
              "The status changes the moment you decide. After Approve the task is complete. After Request changes it goes back to the primary owner.",
            ),
            note(
              "On the task page there is no Undo. The 6-second Undo is only on Approvals and Today.",
            ),
          ],
          link: { href: "/approvals", label: "Open Approvals" },
          keywords: ["approve", "request changes", "review", "send back"],
        },
        {
          id: "owner-handin-files",
          title: "Open the files handed in",
          summary: "See what was handed in with a task and open it in the studio's Drive.",
          blocks: [
            text(
              'A task marked done with files shows them in Uploads by name. Tap a name for the whole list: who handed it in and when, and each file\'s size, who added it and when. A task waiting for you lists them by name on Approvals and Today too, what came by the upload link included, and a pasted Drive link as one line with how many files it holds: tap its line, then a file to open it in Drive. "Version 1 · Sent back" opens an earlier version: its files, who sent by the link, and why it went back.',
            ),
            steps(
              "Open the task.",
              'Tap ↗ on a file to open it in Drive, or "Open in Drive" for the task\'s folder. Every version\'s files sit in it, named "v1 - …", "v2 - …"; what came by the upload link is there in a folder per person, and a pasted Drive link as its own folder. Use the studio\'s Google account in your browser.',
              'Approve, or tap "Request changes", tick the files that need redoing (none is fine, for "add one more photo") and say what to fix. The ticked files are named in the reason ("Redo: v1 - photo3.jpg").',
            ),
            next(
              'After Request changes, new files are named with the next version ("v2 - …"). When it is handed in, the ticked files move into the task folder\'s "Earlier versions" folder, so the task folder holds the final set; in MaxOff they read "Redone in v2".',
            ),
            note(
              `On a task you are on yourself you can add files too: tap "Uploads" ("Add more" once there are some), then "Upload files". On every other task you have the upload link only. The ${CREW} can't open what is in Drive: a Drive link they should have goes in the brief or the chat.`,
            ),
            note(
              `Only the Owner and the task's Admins (its creator, its approving Admin, an Admin on it, and one who coordinates a freelancer on it) can open the files; the ${CREW} see names and sizes. "Removed in Drive" means somebody deleted it there. "Check before opening" marks programs and web pages: open them only if you expected them. MaxOff never deletes a file: one left out before Mark done goes to Drive's trash, where it can be restored for 30 days.`,
            ),
          ],
          link: { href: "/approvals", label: "Open Approvals" },
          keywords: [
            "files",
            "uploads",
            "drive",
            "hand-in",
            "version",
            "photos",
            "videos",
            "open",
            "review",
          ],
        },
        {
          id: "owner-own-task",
          title: "Finish a task you own",
          summary: "When you are the primary owner, Done completes it.",
          blocks: [
            steps("Open the task.", 'Tap "Mark done" and confirm in the sheet.'),
            next("The task is complete straight away. Nobody checks or approves it."),
            note("The sheet reminds you of this before you confirm."),
          ],
          keywords: ["my tasks", "done", "primary owner"],
        },
        {
          id: "owner-remind",
          title: "Remind people on a task",
          summary: "Nudge everyone on a task, once an hour.",
          blocks: [
            text(
              'The button names whom it reaches, such as "Remind Sam and Ria" or "Remind Sam and 2 others". When the names are not known it reads "Remind everyone on the task".',
            ),
            steps("Open the task page while the task is still with its people.", {
              text: "Tap Remind ‹names› (highlighted): on a laptop it is at the top right, above the chat; on a phone, under the due time.",
              shot: "owner/remind",
            }),
            next(
              'Each of them gets a push and a note in the app, and the toast says "Reminder sent to ‹names›". The reminder is a notification, not a chat message: the task\'s History (the clock in its header) reads "sent ‹names› a reminder", and Chat shows only a quiet line that it went out.',
            ),
            note(
              'You can send one once an hour per task. While you wait, the button reads like "Reminded · again at 4:05 pm"; it is ready again when that time passes.',
            ),
          ],
          keywords: ["remind", "nudge", "chase"],
        },
        {
          id: "owner-task-chat",
          title: "Chat on a task",
          summary: "Talk with the people on a task, on the task itself.",
          blocks: [
            steps(
              'Open the task. On a laptop the chat is on the right and stays there while you scroll; "Details" above it shows the people, the client and the approval in its place. On a phone, or in a narrow laptop window, tap "Chat" in the bar over the work; on a phone it opens full screen and ‹ takes you back to the task.',
              'Type in "Message everyone on this task…" at the bottom. The box grows as you write.',
              "Tap the round send button. On a laptop, Enter sends and Shift+Enter starts a new line.",
              "On a laptop, ⤢ at the top right of the chat opens it large. It is there while the chat shows, once somebody has written. Esc, ✕ or back closes it, and you are where you were.",
            ),
            next(
              'Everyone on the task and its Admin see it. Yours sit on the right; others\' on the left with their photo and first name. On a phone, and on a laptop while Details is showing, "Chat · N new" counts what you have not read. On a laptop, opening a task shows you its chat, so its messages count as read.',
            ),
            text(
              'Chat opens at a red "New" line where unread messages start, otherwise at the latest. Days are divided ("Today", "Yesterday", "Mon 20 Oct"). Quiet lines in the middle show when someone noted the task, started it or handed it in, when the deadline moved, and when a reminder went out; the full story stays in History (the clock at the top).',
            ),
            note(
              'Scrolled up when a message arrives? Tap "Jump to latest". Older messages appear with "Load earlier" at the top.',
            ),
          ],
          link: { href: "/tasks", label: "Open Tasks" },
          keywords: ["comment", "message", "discussion", "reply", "new", "load earlier"],
        },
        {
          id: "owner-task-menu",
          title: "Use a task's ⋯ menu",
          summary: "Decide it yourself, edit, reopen, cancel, change approver.",
          blocks: [
            text('The "Task actions" menu on the task page holds the less common actions.'),
            steps(
              "Open the task page and tap the ⋯ menu.",
              {
                text: 'Tap "Decide it yourself" (highlighted) while an Admin check is still waiting.',
                shot: "owner/task-menu",
              },
              'Tap "Edit task" to change the task, or "Add a stage" while it has none.',
              'Tap "Reopen task" to reopen a finished task.',
              'Tap "Cancel task" to cancel it. It needs a reason.',
              'Tap "Change approver" to choose another Admin.',
            ),
            next('"Decide it yourself" removes the Admin and brings the task to you.'),
            note(
              '"Reopen task" is for finished tasks only. "Change approver" is for unfinished tasks.',
            ),
            note(
              'A reopened task goes back to its people. What was handed in stays in Uploads as its version (on a task that takes no files, its note folds away under "Handed in before · reopened ‹date›: ‹reason›").',
            ),
          ],
          keywords: ["edit", "cancel", "reopen", "change approver", "menu"],
        },
        {
          id: "owner-task-hold",
          title: "Put a task on hold, and resume it",
          summary: "Pause any task with a reason; resume it when it can go on.",
          blocks: [
            text(
              "When a task cannot go on for now (the client has not sent the footage, say), put it on hold. Its reminders, escalations and deadline stop, and it leaves the to-do and overdue lists. Its stages are greyed out: nobody can tick one until it resumes. You can hold any task that is still with its people; an Admin can hold the tasks they created.",
            ),
            steps(
              {
                text: 'Open the task, tap the ⋯ menu and tap "Put on hold…" (highlighted).',
                shot: "owner/task-hold-menu",
              },
              {
                text: 'Write why, then tap "Put on hold" (highlighted). "Keep working" closes the question.',
                shot: "owner/task-hold-sheet",
              },
              {
                text: 'To go on, tap "Resume" (highlighted) on the amber "On hold since ‹date›" line (or "Resume…" in ⋯).',
                shot: "owner/task-hold-line",
              },
              {
                text: 'If the deadline passed while it was on hold, choose a new deadline (highlighted) and time, then tap "Resume".',
                shot: "owner/task-resume-sheet",
              },
            ),
            next(
              'The people on it and its approving Admin are told quietly. Everyone who opens the task sees the amber "On hold" chip, the reason and that Start, Done and the stage ticks wait until it is resumed. On Tasks, "On hold · n" opens every held task.',
            ),
            note(
              "A task that is handed in, completed or cancelled cannot be put on hold. Cancelling a held task ends the hold. History keeps the reason and the old deadline.",
            ),
          ],
          link: { href: "/tasks/all?state=on_hold", label: "See tasks on hold" },
          keywords: ["on hold", "hold", "pause", "resume", "paused"],
        },
        {
          id: "owner-upload-link",
          title: "Get files in with an upload link",
          summary:
            "A private link that lets anyone send files straight into the task's Drive folder.",
          blocks: [
            text(
              "On any open task that takes files, Uploads can make an upload link (so can the task's Admins): a private link for someone with no MaxOff login, such as a freelancer or a camera operator. They open it, type their name and send files straight into the task's folder in the studio's Google Drive. The files never pass through MaxOff. Their page shows MaxOff and the company name from Settings, then Company: rename it there and the page follows. On a laptop the upload carries on in another tab; on a phone, the screen must stay on. The studio's Drive must be connected first (Settings, then Google Drive).",
            ),
            steps(
              {
                text: 'Open the task and tap "Create an upload link" in Uploads. On a task you are on yourself, tap "Uploads" first.',
                shot: "owner/upload-get",
              },
              'Tap "Copy link" and send it to whoever has the files. A task has one link at a time: its row in Uploads copies it again, and so does "Add more".',
              {
                text: 'Everyone who sends gets a row: "Uploading" while files come in, "Stuck" in red when nothing has moved for 15 minutes, "Waiting for space" when the Drive is full, and nothing once everything is in. Tap a row for how many files and how much; tap the person there for the files themselves, their device, and the IP address and browser they sent from (only you see these).',
                shot: "owner/upload-card",
              },
              {
                text: 'When everyone has finished, "Stop link, tell ‹name›" is on Uploads itself (before that it is under the link, one tap in). Keep the tick to tell whoever marks the task done that the files are in; untick it to only stop the link. If somebody is still sending, the question says so. On a task you mark done yourself it only stops the link.',
                shot: "owner/upload-received",
              },
            ),
            next(
              "The link also stops when the task is marked done or cancelled. After Request changes, make a new one and ask for the corrected files only. Whatever was sent stays with the task.",
            ),
            text(
              "A person's line counts everything they chose (\"40 of 757 files\"). If they left half-way, choosing the same folder again finishes it. Hidden files their page left out of a folder are counted apart. A file sent again is skipped only when its name, folder and size match one already received that Drive still has. If Google's daily limit is reached, or a file waits for space in the Drive, it carries on by itself.",
            ),
            note(
              'MaxOff never deletes a file. Delete it in the studio\'s Google Drive and it says "Removed in Drive" and is no longer counted. Open footage in Drive\'s own player; never download and run a program from an upload folder ("Check before opening" marks programs, web pages and archives such as .zip). A name is typed by the sender and is not checked.',
            ),
            note(
              'A sender\'s IP address and device are erased after 90 days, or now with "Erase IP and device details now" on their sheet. While their link still works, their own page still recognises them; that goes too once the link stops.',
            ),
          ],
          keywords: [
            "upload",
            "uploads",
            "upload link",
            "files",
            "footage",
            "freelancer",
            "drive",
            "send files",
            "stuck",
            "ip",
          ],
        },
        {
          id: "owner-paste-drive-link",
          title: "Paste a Drive link",
          summary: "Files already in someone's Google Drive? MaxOff copies them into the task.",
          blocks: [
            text(
              `Whoever is on a task, and its Admins, can paste the link of a folder or a file in someone's Google Drive. MaxOff copies it into the task's folder in the studio's Drive at full quality. Nothing goes through anyone's phone. On a task you are on yourself, you can too.`,
            ),
            steps(
              'Open the task and tap "Uploads" ("Add more" once there are some), then "Paste a Drive link".',
              "Paste the link. MaxOff says what it is and how many files are in it: compare the number with whoever sent it.",
              'For a folder, tick "All files are in this folder" once nothing more is being added to it. Then tap "Copy 118 files". You can close MaxOff now.',
              'Its row shows that it is copying, whoever pasted it; tap it to see how far it is ("34 of 118 files"). Once it is in, ↗ there opens the copy in Drive.',
            ),
            next(
              "What was copied is handed in with the task, under the name of whoever pasted the link. Nobody is told when a copy finishes; whoever pasted the link hears only when more is missing than MaxOff said before the copy. Google's time is nobody's: a link pasted before the due time is on time, and the task isn't overdue while it is copied.",
            ),
            note(
              '"No room" is yours to put right, and you are told. A tenth of the studio\'s Drive always stays free, so a link that doesn\'t fit is refused before anything is copied. Free some space, then tap "Try again" on the link.',
            ),
            note(
              '"Private" means MaxOff can\'t open the link: its owner has to set it to "Anyone with the link" in Google Drive. MaxOff looks again every day for 7 days, then stops and tells the task\'s Admins. "2 not copied" means the rest is in: tap the row, then "See which" for the names and why.',
            ),
            note(
              '"Paused" carries on by itself: Google copies only so much a day, or Drive needs reconnecting (Settings, then Google Drive). "Stuck" hasn\'t moved for 30 minutes. "Try again" is yours on every task, whoever pasted the link, until it is marked done.',
            ),
            note(
              "MaxOff looks into the sender's folder once more 3 hours later and the next morning, for files that came late. What comes in after Mark done is kept, and the link says so, but it isn't part of what was handed in. MaxOff never changes the sender's own files.",
            ),
          ],
          keywords: [
            "paste",
            "drive link",
            "google drive",
            "copy",
            "folder",
            "footage",
            "private",
            "anyone with the link",
            "not copied",
            "no room",
            "paused",
            "stuck",
          ],
        },
        {
          id: "owner-all-tasks",
          title: "Filter all tasks",
          summary: "Find any task by state, deadline, client, type or person.",
          blocks: [
            steps(
              "Open All tasks.",
              'Tap "State" and "Deadline" to filter.',
              'Tap "Client", "Type" and "Person" to narrow further.',
              'Tap "Engagement" for Employees or Freelancers, or type in the "Search by title" box.',
            ),
            next("The list shows every open task and the latest 300 finished ones."),
            note('"Deadline" offers Overdue or Due today.'),
          ],
          link: { href: "/tasks/all", label: "Open All tasks" },
          keywords: ["search", "filter", "find task", "overdue"],
        },
        {
          id: "owner-suggested-tasks",
          title: "Decide a suggested task",
          summary: "Turn a suggestion into a task, or decline it.",
          blocks: [
            text("Admins can suggest tasks. They appear on Suggested tasks under Waiting."),
            steps(
              "Open Suggested tasks.",
              'To accept, tap "Make it a task". The form opens filled in.',
              'To refuse, tap "Decline suggestion" and give a reason under "Why not".',
            ),
            next("Decided suggestions move to Decided."),
            note('Declining needs a reason under "Why not".'),
          ],
          link: { href: "/tasks/requests", label: "Open Suggested tasks" },
          keywords: ["request", "suggest", "decline"],
        },
      ],
    },
    {
      id: "approvals",
      title: "Approvals",
      topics: [
        {
          id: "owner-approvals-screen",
          title: "Read the Approvals screen",
          summary: "One grouped list of everything waiting for you.",
          blocks: [
            text(
              `There are no tabs. Everything waiting for your decision is on one screen, oldest first, in groups: Leaving early, Attendance, Leave, Extra work, Expenses and ${CREW} tasks, each with how many wait. On a laptop the people are on the left, expenses and ${CREW} tasks on the right. When nothing waits, it says "Nothing waiting. You're clear."`,
            ),
            text(
              'Each line is a name and the one fact that decides it: a day, the dates, the hours, the amount, a deadline. Tap the line for the rest. A group of five or more shows its oldest three; "Show all 14" opens the others in place, and they stay open until you close MaxOff. From an alert, the morning message, End of day, Month or "+3 more" on Today, every line is open at once.',
            ),
            note("Client deliverables are not decided here. Mark them done on the project itself."),
          ],
          link: { href: "/approvals", label: "Open Approvals" },
          keywords: ["queue", "waiting", "decisions"],
        },
        {
          id: "owner-review-approve",
          title: "Approve a row, or open it first",
          summary: "Approve in one tap, with a 6-second Undo.",
          blocks: [
            text(
              'Approve at the end of a line decides it at once. Extra work and expenses have › instead: you decide them after opening. How long something has waited shows only from a day ("Waiting 2 days": marked amber, red from three), as on Today. Colours mean one thing everywhere: green approves or marks done, red ends or cancels something for good, and the plain solid button saves or creates.',
            ),
            steps(
              "Open Approvals.",
              {
                text: "Tap Approve (highlighted) to decide at once.",
                shot: "owner/approvals",
              },
              "Or tap the line to see everything about it. Its panel has the green Approve and the other choices for that kind of item. Back returns you to the same place.",
            ),
            next(
              "A toast appears with Undo. You have 6 seconds to take it back. If an approval could not go through and you are on another screen by then, MaxOff tells you there which one it was. Expenses, extra work and a request waiting under Leaving early are decided at once, without one.",
            ),
            note(
              'Opened, attendance shows the person\'s week and comp leave, with "Correct…"; leave and expenses have "Reject…"; a task lists the files handed in by name, a pasted Drive link as one line with its number of files (tap one to open it in Drive; files sent through an upload link are on the task itself), with "Open the task" and "Request changes…". For attendance, leave and tasks, Approve closes the panel with the same 6-second Undo.',
            ),
            note(
              'If a task\'s panel says "Couldn\'t load the files.", the signal dropped: tap "Try again". You can still decide.',
            ),
          ],
          keywords: ["approve", "undo", "review", "reject"],
        },
        {
          id: "owner-approve-all",
          title: "Approve a whole group",
          summary: "Approve a whole group at once. There is no undo.",
          blocks: [
            steps(
              "Open Approvals and find a group with more than one row.",
              {
                text: 'Tap "Approve all…" beside its heading. The group opens, so you can see every row.',
                shot: "owner/approve-all",
              },
              "Confirm when asked: the button says how many.",
            ),
            next('The confirmation says: "There is no undo for approving all at once."'),
            note(
              "Use it only when you have looked at the group. For anything you are unsure of, approve rows one at a time so you keep the Undo.",
            ),
            note(
              'Attendance is different, as on Today: its button is "Approve 5 on time…" and it covers only the days where the person chose Present and started on time. A sheet lists each person and their start time; tap "Approve 5 days", and you can Undo for 6 seconds. An absence, a late start, a half day or any other day is approved on its own line. With fewer than two on-time days the button isn\'t there.',
            ),
          ],
          keywords: ["bulk", "approve all", "undo", "on time", "attendance"],
        },
      ],
    },
    {
      id: "calendar",
      title: "Calendar",
      topics: [
        {
          id: "owner-calendar-views",
          title: "Use the calendar",
          summary: "Month, week and day views, with filters.",
          blocks: [
            text(
              "On a laptop the views are Day, Week and Month, opening on Month. ‹ and › on either side of the month’s name move back and forward, and Today just after them brings you back to today; Filters is at the right. Today is dimmed while the day, week or month on screen already holds today. Use the arrow keys to move, T for today, and D, W or M to switch view. On a phone there is no switch: swipe up or down, or use the handle, to change between a week strip, a compact month and a full month.",
            ),
            text(
              `Week is a table with one row a day. “What’s on” has a line for each booking, in time order: the time (“3 – 5 pm”), the event, and who is on it. A finished one is grey, with a tick. With a filter on, a booking it hides still has a quiet line: the time, “booked by Asha” and who, so nobody who is booked looks free. What is due comes after, by name. “On leave” names who is away; an amber hourglass beside a name is a request still waiting. “Free” names one or two people, or says how many are free (“All” when everyone is, a dash when nobody is). Click a day’s row to open it in Day. Day has the week’s seven days across the top (click one to see it). On the left are the day’s events and what is due, each with its time, its people, its client and its place. On the right a ${CREW} panel says who booked whom, and when (“Ravi K · 11 am – 1 pm · by Asha”), who is on leave and who is free. People go by first name.`,
            ),
            text(
              "Today’s date is a red circle on a lightly shaded box, never outlined; another day you tap is outlined. Each day shows its events by name, then time; what is due, on a laptop each by name, amber (red with an alert when overdue), and on a phone’s full month as one count, “3 due” in amber, or a red alert with the count when overdue (tap the day to see them); and leave as a soft grey striped bar, “Asha · On leave” or “Asha · Half day” (just “Asha” beside the leave icon where a day is narrow, on a laptop or a phone’s full month; where even that has no room, their photo and the icon, and on a phone, where that has no room either, their photo alone; a name on leave is never cut short, and tapping the day shows it in full). A leave request still waiting is amber with a dashed edge: on a laptop the name and an hourglass (point at it for the words), on a phone’s full month the photo and an hourglass. The day you open has them under “On leave” with the same hourglass. Done things are dimmed with a ✓, on a phone too. Weekly days off are grey and lightly shaded. A day with more than fits ends in “+N more”; tap it to open the day and see everything.",
            ),
            text(
              "Tasks and client work look different. A task is a filled chip with a dot in its type’s colour. Client work is an outlined chip with a box icon and the client’s name first, “Sample Client · Reel 1”, outlined in red when it is late. Each day lists timed tasks first, then what is due, then client work. A long name ends in “…”; open the day to read it in full.",
            ),
            text(
              "On a laptop, the menu beside Filters reads “All ▾”: choose All, Tasks or Client work to show both kinds or only one. A tick marks the current choice. While it is not All, the button names it, “Client work ▾”, and has a red outline, so you can see the calendar is not showing everything. Filters works the same way: with filters on it reads “Filters · 2” (how many are on) with a red outline; with none it is a plain “Filters”. On a phone the same “All ▾” sits in the header, just before Filters, an icon that shows the count, “·2”, with a red outline while a filter is on. This phone or laptop remembers your All ▾ choice, and leave and holidays always show.",
            ),
            steps("Open Calendar.", {
              text: 'Tap "Filters" (highlighted) to narrow by Client, Person, Type or Status.',
              shot: "owner/calendar",
            }),
            note("You see everything on the calendar, until you filter it."),
          ],
          link: { href: "/calendar", label: "Open Calendar" },
          keywords: ["month", "week", "day", "filters", "busy", "free", "on leave"],
        },
        {
          id: "owner-calendar-day",
          title: "Open a day and add a task to it",
          summary: "See what is due and who is busy, on leave and free, then add a task.",
          blocks: [
            text(
              `On a phone the day sits under the calendar and the page scrolls: its events and what is due, each with its time, people, client and place, then who is Booked (the time and who booked them), On leave and Free, with "+ New task" in a bar at the bottom of the screen. A day of the phone’s full month opens in a sheet, and a day of the laptop’s month in the middle of the screen, with the same day in it (a shoot’s place is on its task there): the events and what is due, then "Client work · n", grouped by client; tap a row to open it. Then the ${CREW}: "Booked · n" has a line for each booking: the person, the time ("All day" when the task has only a date) and who booked them ("by you" or the person’s name). "On leave" names who is away ("· Half day" or "· Comp leave" where it is one) and "Free" everyone else. Someone who has since left the team is still named under "On leave" on the days before they left. People go by first name. On a laptop (not a tablet) the day opened from the month says it its own way: "Tasks · n" counts the events and what is due together, with "Due" before a deadline, and the people stand under "Busy · n" in place of "Booked · n", by full name, each with the kind of task and who booked them ("booked by you"). Freelancers are never in these lists or counts (their availability is not tracked); their events still show. When nobody is booked, on leave or waiting on a leave request a day says "Everyone is available" instead. Someone whose leave request still waits for you is never under Free: an hourglass marks them under On leave. "+ New task on" the date is at the bottom of the sheet and of the day opened from the month, beside "Open day"; in the Day view "+ New task" is at the bottom of the ${CREW} panel. There is none on a past day, or on today after 11:59 pm.`,
            ),
            steps(
              "Open Calendar and tap a day. If you tap a day while the calendar is still loading, it opens as soon as it's ready. The same goes for the handle that changes the calendar's size. Tap Calendar in the bottom bar (on a laptop, in the sidebar) to go back to today.",
              'Tap "+ New task" at the bottom.',
              'Choose the type and fill in the New task form. For an event type the day you tapped is the event\'s date ("When"); for any other type it is the deadline.',
            ),
            next(
              'After you create it, the task page opens. Tap "Calendar" to go back to the day you were on, or to the month if the day was open over it.',
            ),
            text(
              "On a laptop with a mouse or trackpad, point at an empty part of a day in the month: a small + appears in its corner. Click it (or Tab to it and press Enter) for the same New task form on that day.",
            ),
            note(
              'The New task form opens on the day you tapped, and its "Who\'s on it?" list shows who is free and busy that day.',
            ),
          ],
          link: { href: "/calendar", label: "Open Calendar" },
          keywords: [
            "day sheet",
            "busy",
            "free",
            "on leave",
            "everyone is available",
            "new task",
            "event",
          ],
        },
      ],
    },
    {
      id: "people-reports",
      title: "People and reports",
      topics: [
        {
          id: "owner-people",
          title: "Add and manage people",
          summary: "Invite employees and freelancers, set roles and titles.",
          blocks: [
            text(
              "You fill in Email, Full name, Role, Coordinator, Job title and an optional phone.",
            ),
            steps(
              "Open People.",
              { text: 'Tap "Add person" (highlighted).', shot: "owner/people" },
              'Choose "Who are you adding?": Employee or Freelancer.',
              'Fill in the details, then tap "Send invite" or "Add".',
            ),
            next("The person is added to the People list."),
            text(
              'A row has a status only when someone is not active: "Invited" or "Deactivated". On a laptop the list can be put in another order with the words beside "Name": "Status", or "Joined" with the newest first and the day on each row. Tap a word again to turn the order round, and "Name" to go back.',
            ),
            note("Job titles are only labels. A person's role decides what they can do."),
          ],
          link: { href: "/people", label: "Open People" },
          keywords: ["invite", "add person", "employee", "freelancer", "role"],
        },
        {
          id: "owner-somebody-leaves",
          title: "When somebody leaves",
          summary: "Before the last day, on it, after it, and outside MaxOff.",
          blocks: [
            text(
              "Before the last day: decide their waiting days, leave, extra work and claims while they can still answer you, and ask them to send their last claims, because nobody can send one for them later. Unused comp leave ends on its own last day. If a new Admin takes over, invite them first: only somebody who has joined can be chosen.",
            ),
            text(
              "On the last day, wait until they have tapped End day. If the last day is a leave day, or they never tapped Start day, do it the next morning, so that day is still recorded. The window may then say they haven't started today: if yesterday was their last day, you can pass that over.",
            ),
            steps(
              "Open People and tap their name.",
              "Tap ⋯, then Deactivate.",
              `Choose who takes their clients and who takes their open tasks. One choice for all, or one by one with Choose per client and Choose per task. Tasks on hold and tasks already handed in are in the list too. A task somebody else is on stays with that person unless you change it. If they look after freelancers, choose who does that from now on: an Admin or one of the ${CREW}.`,
              "Read what still waits for you. Each line opens the place where you decide it, and your choices are kept until you come back. None of it has to be done first.",
              "Tap the red button. It works once every client, every freelancer and every task has somebody.",
            ),
            next(
              "They are signed out on every device at once, and everything moves in the same moment. Each new person gets one alert, however many tasks they get, and taps Task Noted on each. Tasks the person was checking come to you, also a finished one you reopen later.",
            ),
            text(
              "If something of theirs changed while the window was open, nothing moves. The window shows the new list, and you tap once more. If the person you choose is booked or on leave at a shoot's time, the window says so; you can still choose them. A task already handed in counts for the new person in Reports once you approve it.",
            ),
            text(
              "After it: what still waits for you stays in Approvals and on their page. They get no more alerts, so tell them your answers yourself. Pay their approved claims from Reports, Month. Cancel approved leave after their last day on their Leave tab. An open task somebody who left is still on says “left” behind their name.",
            ),
            text(
              "Outside MaxOff: Drive folders and upload links they saved still open, so stop the links on tasks that matter. Tell the clients who their new contact is. Change any shared passwords they knew.",
            ),
          ],
          link: { href: "/people", label: "Open People" },
          keywords: ["leaves", "quits", "deactivate", "last day", "hand over", "left", "resign"],
        },
        {
          id: "owner-person-page",
          title: "Use a person's page",
          summary: "What needs you about them, then Profile, Leave, Attendance and Month.",
          blocks: [
            text(
              'Open a person to see one line about their day ("Today: In since 9:52 am") and four tabs: Profile, Leave, Attendance and Month. A line under it says each day you asked them to stay ("Thu 24 Dec: Stays until 8 pm"; see Ask someone to stay late). A status is beside the name only when they are not active. The header\'s clock opens their History (invited, joined, role and job title changes, deactivated); your own changes read "You". The ⋯ menu has Stay until…, Edit, Change sign-in email, Reset two-step sign-in (once they have set up a code), Change coordinator, Invite as employee, Copy invite link, Reactivate, and Deactivate or Revoke invite.',
            ),
            text(
              'Profile opens with "Needs you": the days and the leave of theirs that wait for you, a line each, as many as in Approvals. Tap one to open the tab where you decide it. Under it are their leave this month (a half day counts as ½) and their comp leave with its last day. One card holds their phone, sign-in email, role and joining date; "Edit" in it changes their name, role or job title. A freelancer\'s Coordinator is in a card under it.',
            ),
            text(
              "In Month, the line with their tasks opens all their tasks; the back control returns to the month.",
            ),
            note("Deactivating a person keeps all their history. Nothing is deleted."),
          ],
          link: { href: "/people", label: "Open People" },
          keywords: ["deactivate", "profile", "invite link", "coordinator"],
        },
        {
          id: "owner-lost-phone",
          title: "Somebody lost the phone with their code",
          summary: "Reset their two-step sign-in. Their password alone signs them in again.",
          blocks: [
            text(
              `Admins and ${CREW} turn two-step sign-in on for themselves, in Me. When the phone with their code is lost or broken, only you can let them in again.`,
            ),
            steps(
              "Open People, then the person.",
              'Tap ⋯, then "Reset two-step sign-in". It is there only when they have set up a code.',
              'Tap "Reset".',
            ),
            next(
              "Their old code stops working, and they are signed out on every device, alerts too. Their password signs them in, and they turn it on again in Me with the new phone.",
            ),
            note(
              'If somebody else may have the phone, reset it at once, then ask them to choose a new password: "Forgot your password?" when signing in.',
            ),
          ],
          link: { href: "/people", label: "Open People" },
          keywords: ["two-step", "2fa", "reset", "lost phone", "code", "locked out", "sign in"],
        },
        {
          id: "owner-reports-brief",
          title: "Read the Reports landing",
          summary: "Four cards: client work, tasks, the team and money. Each opens its report.",
          blocks: [
            text(
              "Reports opens on four cards, so you can see where work is pending or stuck and who to talk to. Each card names the report it opens at its top right (Client work, Tasks by person, Month, Revenue). On a phone they come one under the other; on a laptop, two by two. Under them, More reports lists End of day, Exports and App speed. On a phone the small figures of Tasks, Team and Money are a line or two of text; on a laptop, boxes.",
            ),
            steps(
              "Open More, then Reports.",
              {
                text: '"‹Month› so far" is your client work this month (highlighted). Under the title, the working days left ("12 working days left, including today"). The ring shows how many deliverables are done of all planned ("6 of 17 done"). Beside it are four numbers: Overdue (red, with "· 20 from earlier" when deliverables from earlier months are still overdue, so it matches Client work\'s "Overdue now"), No date (amber), On track and On hold. The bar under them adds up to the month. Then how much of the month\'s working days has gone against how much is done ("56% of working days gone · 48% done"), and "9 not done this month". At the bottom, "‹n› stuck over 3 days" opens Where work is stuck, and "‹n› clients with nothing planned" (Active clients with no deliverable this month) opens Client work.',
                shot: "owner/reports",
              },
              {
                text: 'Tasks is your team\'s own tasks, never client work, and only employees\' (freelancers are on Tasks by person). "7 of 12 due this month done" counts the tasks whose deadline falls this month, leaving out cancelled and on-hold ones. Under it, how many employees completed late (counted for each task\'s primary owner). On time is the share handed in by the deadline ("50 of 56"), against last month at the same working day ("84% by now in Nov"); then how many were sent back for changes. Each figure is the sum of the employees\' rows on Tasks by person. At the bottom, the two people with the most open tasks; tap to open Tasks by person (highlighted).',
                shot: "owner/reports-tasks",
              },
              {
                text: 'Team is the month\'s attendance: days worked of the working days so far, then leave, absences (red) and days you have not decided yet (amber), each shown even at 0. Late starts names the person with the most; Overtime notes says how many earned comp leave. At the bottom, the expenses to pay: every approved claim not paid yet, with "· 2 from earlier" for claims from earlier months; tap to mark them paid (highlighted): it opens that person\'s month when one person is owed, otherwise Month\'s "Expenses to pay".',
                shot: "owner/reports-team",
              },
              {
                text: "Money is this month's revenue, hidden until you tap Show (highlighted). Then it shows the revenue achieved of the potential, the bar, what is on hold and how many deliverables still need a price. Hide masks it again. Tap Revenue at the top to open the page.",
                shot: "owner/reports-money",
              },
            ),
            note(
              "Work, Tasks and Team are counts only; amounts are only on Money, and only after Show. Admins never see this page: their Reports shows only their own clients and the tasks they can see, never money.",
            ),
          ],
          link: { href: "/reports", label: "Open Reports" },
          keywords: [
            "landing",
            "at a glance",
            "ring",
            "stuck",
            "nothing planned",
            "tasks",
            "most open",
            "late starts",
            "expenses to pay",
            "money",
            "this month",
          ],
        },
        {
          id: "owner-report-month",
          title: "Read the Month report",
          summary: "Each person's month in IST.",
          blocks: [
            text(
              "Month shows the team's IST month: days worked, leave, absences, days you have not decided yet, and each person's month day by day.",
            ),
            steps(
              "Open Reports.",
              'Tap "Month" at the top right of the Team card.',
              'Read "Team · ‹Month› so far" at the top: which working day today is, how many are gone and how many are left including today, and how many people; then the ring of the days the team worked out of its working days so far ("131½ of 144"), with Leave, Absent (red), Not decided (amber) and Half days beside it, and the bar of those parts.',
              "Under the bar, one line: late starts (and how many people), left early, not answered, overtime notes, and comp leave earned with how much was used. The last row says how many days still wait for your review and whose they are; tap it to open Approvals.",
              'Beside it on a laptop (at the end of the page on a phone, after By person), "Expenses to pay" is every approved claim not paid yet, whatever month it is from ("7 claims · 2 from earlier months"; with nothing to pay it is one line, "₹0 · every approved claim is paid"), with one row per person (four, then "+ 3 more", which opens everyone in a sheet, each with Mark paid); tap the name to open their month. (A row of By person shows only the claims dated in the month you are looking at, "To pay".) Tap "Mark paid" on a person: the sheet lists each of their claims with its month and the total. Check "Paid on" (today unless you change it; not in the future) and tap "Mark ₹‹amount› paid". All of that person\'s approved claims are marked paid; they stay in the claim\'s history. If one cannot be marked, the sheet stays open and says exactly what happened ("2 of 3 paid · Taxi 12 Nov failed: …"), and Mark paid then offers only the claims still unpaid.',
              {
                text: 'Under it, By person has a row for each person: their days worked out of the working days so far ("14 of 16"), then "Also" (highlighted), only what the days cannot show: left early and not answered (amber), overtime notes and the comp leave they earned; it is blank when there is none, and when nobody has any the column is left out. The approved expenses of that month still to pay come last ("To pay").',
                shot: "owner/report-month-counts",
              },
              {
                text: "Across each row, their month day by day (highlighted): one small square a day. Green is worked, amber a late start, half green a half day, grey leave, red absent, an amber outline a day you have not decided (half green inside it when the choice is a half day); an outlined square is a day off, faded ones are still ahead, and today is outlined. The legend is under the rows. Leave, absences, late starts and half days have no column of their own: the squares show them, and the counts are on the person's month. Tap a row to open it.",
                shot: "owner/report-people-days",
              },
            ),
            text(
              'A person\'s Month tab (a row opens it; back returns to Month) has a ring of the days they worked out of the working days so far, with Leave, Absent (red), Late starts and Not decided (amber) beside it. Under it, the month as a calendar, Monday first: each day says how it went ("In", "Leave", "Absent", "Off", "Not decided"), and a late start shows the time they started ("10:42 am"). Tap a day to open it in their Attendance tab. Days off are muted, like every day nobody works. Three boxes follow: Days away (leave and absent days together) with its parts under it ("1 leave + 1 absent"), Comp leave with the days earned ("Comp leave · 1 day"), and Overtime notes.',
            ),
            text(
              'On the right (below on a phone), "Approved, not paid" is the total of every approved claim of theirs still to pay, whatever month it is from, with "Mark paid" for all of them (or "Mark paid" on one approved claim to pay just that one), and under it, under each month\'s name, the claims of the month and any unpaid one from an earlier month: what it was for, then its day, category and where it stands ("Approved", or "Waiting for your decision" in amber). "‹Name›\'s tasks" says how many open tasks they are on now, without those on hold, and how many are overdue (red); a tap opens all their tasks, and back returns to the month.',
            ),
            note(
              'A month you have closed keeps the figures it had: "Closed 2 Dec · saved figures" is with its name, and a tap opens Month close. Days you had not decided then read "2 days not decided at close", and a tap opens Approvals. Expenses to pay and "To pay" are always what is still to pay today, and a person\'s own month is always today\'s.',
            ),
            note("The Month report does not show salary."),
          ],
          link: { href: "/reports/month", label: "Open Month" },
          keywords: [
            "month report",
            "attendance month",
            "ring",
            "days worked",
            "day strip",
            "also",
          ],
        },
        {
          id: "owner-report-eod",
          title: "Read the End of day report",
          summary:
            "The month as a calendar and the pace; a day in four numbers, then one row per Admin.",
          blocks: [
            text(
              'End of day opens on Today and Yesterday, then the pace: deliverables done a day over the last 14 closed working days, against what is needed to finish the month ("2.0 a day · 2.7 a day needed to finish December"). Needed is what is not done, divided by the working days left after today (days off and holidays are not counted).',
            ),
            text(
              "Beside it is the month as a calendar. Each saved day has three small bars: deliverables done and tasks completed share one scale (the month's busiest day fills the cell), and overdue at close (red) has its own, with the day's overdue number in red above it, so a bad day stands out before you open it. Days off say Off. Days saved before December have no bars but still open. Use the arrows to see an earlier month; they never add a step to Back.",
            ),
            steps(
              "Open Reports.",
              "Under More reports, tap End of day, then the day you want in the calendar.",
              "A day opens on four numbers: deliverables done, overdue now, tasks completed and what waits for you. Tap a number to open where it lives.",
              'Read "Deliverables by Admin": one row per Admin with Behind, At risk or On track (the same rule as By Admin) and "9 done · 5 overdue". Tap a row to see its deliverables.',
            ),
            text(
              'The day sits in two columns on a laptop: Deliverables by Admin and Attendance on the left, Tasks, Decisions and Tomorrow on the right. The arrows at the top right step to the day before or after (no day after today). Each Admin\'s row has a small bar of what was done and what is overdue. Attendance is one row with a dot per person (green in, amber late, grey leave, red absent, outlined not decided) and a line such as "In 8 · 1 late (Arjun, 10:38 am) · 1 not decided (Rohan)": "In" counts everyone who started, including days still waiting for your OK. A waiting day is never counted as present or absent until you decide it. Tap a row to open its sheet (back closes it): an Admin\'s deliverables, each person\'s day with Late and how they left, the task lists, or each decision. Tasks shows five boxes, Done, Handed in, Created, Overdue (red) and Cancelled, with "n handed in, waiting for you" under them. In an Admin\'s sheet each overdue deliverable says how late it is ("Reel 2 · Yamuna", "43 days late" in red), oldest first; a task list with a freelancer\'s in it says so in its count ("2 overdue, 1 by a freelancer"). The tile "Waiting in Approvals" counts everything waiting for your decision there.',
            ),
            text(
              "Tasks are one row too. Each task sits in one list only. A task handed in waits for you; it is never counted as overdue.",
            ),
            note(
              'Today is live. Yesterday stays live until it saves at your End-day cutoff (5 am unless changed in Settings); from then on, and for every earlier day, you see the day as it closed. Someone still waiting then reads "waiting at close", even if you have decided the day since.',
            ),
          ],
          link: { href: "/reports/end-of-day", label: "Open End of day" },
          keywords: ["end of day", "daily report", "overdue", "waiting", "calendar", "pace"],
        },
        {
          id: "owner-export-ai",
          title: "Export everything for your AI assistant",
          summary: "One text with the whole business, to copy, share or download.",
          blocks: [
            text(
              "Exports opens on \"Everything, for your AI assistant\": one file with all of MaxOff as it stands right now, for an AI to read and help you plan tomorrow. It holds today so far, what waits for you and for how long, open tasks (most urgent first), client work by client and what is stuck, the team's month, expenses to pay, this month's revenue, tomorrow's events and what changed. The numbers are the same as on the screens.",
            ),
            steps(
              "Open Reports.",
              "Under More reports, tap Exports.",
              'Choose Full or Since my last export. Full is chosen for you on Mondays and on the first and last working day of the month; otherwise Since my last export. "What changed" then starts at your last export instead of 7 days back.',
              {
                text: "Tap Export everything (.md) (highlighted). When it says Ready, with its size, tap Copy for AI and paste it into your assistant. On a phone, Share to… sends it to an app; Download .md saves it as a file.",
                shot: "owner/exports",
              },
            ),
            note(
              "It is built only when you tap, and never stored in MaxOff: only the fact that you exported (when, Full or Since, its size) is kept in the history. It holds amounts, so share it only with an assistant you trust. Only you can export: no one else on the team sees it.",
            ),
          ],
          link: { href: "/reports/exports", label: "Open Exports" },
          keywords: [
            "export",
            "ai",
            "assistant",
            "chatgpt",
            "claude",
            "copy",
            "share",
            "download",
            "markdown",
          ],
        },
        {
          id: "owner-app-speed",
          title: "See how fast MaxOff opens",
          summary:
            "Which screens are slow on the team's phones and laptops, against the release before.",
          blocks: [
            text(
              "App speed says how long each screen takes to answer a tap or a click on the team's phones and laptops. It measures MaxOff, never a person: only the screen, the time, the day, the version and whether it was a phone or a laptop are kept, for 30 days. Nothing says whose it was, and screens only you open are not counted.",
            ),
            steps(
              "Open Reports, then App speed under More reports.",
              'Read the answer at the top: "Calendar is slow on phones", or "Every screen is fast". The limit is 300 ms, about a third of a second.',
              'Under it, a list for Phones and one for Laptops: "All screens" together, then each screen, the slowest first: a bar with a mark at the limit, how it changed since the release before ("45 ms slower") and its typical time. Over the limit, the bar and the time are red.',
              'Tap a screen for its panel ("Calendar, laptops"): the time since the latest release, the time before it, and the last 14 days, a bar a day, with the limit as a dashed line.',
            ),
            note(
              'A release needs 20 openings of a screen to have a time of its own. Until one has, as on a day with many releases, the screen shows the last 7 days, every version together. Its panel then says "In the last 7 days", and its line "last 7 days" beside screens with a release of their own. Such a time is never called faster or slower.',
            ),
            note(
              "A screen shows once it has been opened 20 times in the last 7 days, and a day needs 20 openings too: fewer say too little. An empty place in the chart is a day with fewer.",
            ),
          ],
          link: { href: "/reports/speed", label: "Open App speed" },
          keywords: [
            "speed",
            "slow",
            "fast",
            "loading",
            "phones",
            "laptops",
            "release",
            "app speed",
          ],
        },
        {
          id: "owner-morning-message",
          title: "Your 08:00 morning message",
          summary: "One message a morning: what waits, who is behind, yesterday.",
          blocks: [
            text(
              'Every morning at 08:00 MaxOff sends you one notification: how many decisions wait for you (the same number as Approvals), who is behind on deliverables ("Ravi: 5 overdue"), how many tasks are overdue, and one line on yesterday ("5 in, 1 absent, 12 deliverables done"). Tap it to open Today.',
            ),
            text(
              'To get it, turn on notifications on your phone or laptop: Me, "Notifications". It is not sent by email, and Alerts does not list it. What waits, who is behind and what is overdue are always on Today; yesterday is in Reports, End of day. Your weekly summary still comes by email.',
            ),
            note(
              "You are told once. An Admin's overdue deliverables reach you in this message, not as a separate alert. Urgent task escalations still come at once.",
            ),
          ],
          link: { href: "/today", label: "Open Today" },
          keywords: ["morning", "digest", "summary", "08:00", "behind", "notification"],
        },
        {
          id: "owner-report-people",
          title: "Read the Tasks by person report",
          summary: "Each person's tasks for a week, a month or a range of dates.",
          blocks: [
            text(
              "Tasks by person shows each person's tasks for the period you choose, one row per person so you can compare down the page. Every task is counted once, for its primary owner. Employees come first; freelancers are listed apart with their own subtotal. The list is in name order; Sort (Name · Open · Overdue, beside the Employees heading) puts the most open or most overdue first. Nothing is scored.",
            ),
            steps(
              "Open Reports.",
              "Tap Tasks by person at the top right of the Tasks card.",
              "Choose Week, Month or Custom. The arrows step back and forward a week or a month.",
              'To change the order, tap Name, Open or Overdue after "Sort:" beside the Employees heading. Back still returns to Reports.',
              'Read a person\'s row: Done is what they completed as primary owner (on a wide screen with its on time · late split, and "+n helped" for tasks they helped on, never added up); Open is their open tasks with a dot, red when any is overdue; then Overdue, Sent back (how often their hand-ins came back with changes), First handed in (the typical days to the first hand-in) and Noted within (the typical working hours, 10 am to 6 pm on working days, before they tapped Task Noted). A dash means there is nothing to show. On a phone or a tablet each person is one line: "3 done, 1 late · 1 open · 1 overdue", or "No tasks". Tap "All numbers" beside Sort for the rest ("Sent back 0 · First handed in 2 d · Noted within 3 h") and "Fewer numbers" to go back; the period and the order stay. What each column counts is also in the small note under the table. Tap a row to open the person. This report is tasks only: days, leave and lateness are on Month.',
              'Under each block, its subtotal. The employees\' line ("56 of 86 due done · 50 on time · 6 late · 37 open · 8 overdue · 14 sent back for changes") is the same as the Tasks card on Reports.',
              'Scroll to "Late and overdue tasks": the employees\' tasks completed late in the period, and every task overdue now (a task handed in and waiting for you, or on hold, is never overdue), with how many of each beside the heading. In the list, a red dot is overdue now, an amber dot was completed late, with the late reason in quotes. Tap a task to open it. "See all" ("See the overdue task" for one, "See both tasks" for two) opens the rest in place, with the freelancers\' late tasks at the end. From three late tasks, "By task type and client label" under the list says where most of them are ("most: ‹client›, 3", or "most: No label, 6"); tap it for the two small charts.',
            ),
            note(
              "Completed counts tasks you approved, once, for the task's primary owner. Everyone is listed, even with no tasks in the period.",
            ),
            note(
              'A month you have closed keeps the figures it had, with "Closed 2 Dec · saved figures" by its name. Open and Overdue are what was left that day of the tasks due by the end of that month ("2 overdue at close"); later tasks are on this month. A week and a Custom range always show today\'s figures.',
            ),
            note(
              "A Custom range can be up to a year, in every Owner report. A longer one shows its latest year, ending on the To date, and the line under the dates says which days are shown.",
            ),
          ],
          link: { href: "/reports/people", label: "Open Tasks by person" },
          keywords: [
            "people report",
            "tasks by person",
            "completed",
            "on time",
            "revision",
            "late tasks",
            "delays",
            "sort",
            "noted in",
            "subtotal",
          ],
        },
        {
          id: "owner-report-stages",
          title: "See where work is stuck",
          summary:
            "What waits too long now and who to ask, how long everything open has waited, the slowest steps, and each project's slowest stage.",
          blocks: [
            text(
              'Where work is stuck shows the deliverables that are waiting now, then which steps take longest. It replaces Stage durations. The time of a stage is counted from the stage ticked before it (or the cycle\'s start). Stages with the same name count together, whatever their capitals: "Edit" and "edit" are one.',
            ),
            steps(
              "Open Reports.",
              'Tap "‹n› stuck over 3 days" on the Work card.',
              "Choose Week, Month or Custom.",
              {
                text: 'Read "Stuck now" (highlighted): each open deliverable whose next stage has waited more than 3 days, oldest first, with its client, the stage it is at, who runs the client, and the days: since the stage ticked last, or, with none ticked, since the month began or the deliverable was added, whichever is later. Amber over 3 days, red from 5. Tap one to open it. With nothing stuck, one quiet line says so. Beside "Stuck now" on a laptop, and under the rows as "Who to ask" on a phone: every Admin and how many of their deliverables are stuck, 0 when they are clear ("Lata 3 · Yours 1 · Kiran 0"); tap a name to open Client work By Admin at that Admin\'s card.',
                shot: "owner/report-stages",
              },
            ),
            text(
              'Under Stuck now, four lines each say their answer: "Waiting by age" ("11 under a day · 12 for 5+ days", or how many are over 3 days when there are more ages), "Open work by stage" ("most at Shoot, 8"), "Slowest steps" ("Design, 22.3 d") and "Projects" (the one with the slowest stage). Tap a line to open its card in place, and again to close it.',
            ),
            text(
              '"Waiting by age" shows every open deliverable waiting at a stage now, in five bars: under 1 day, 1 to under 2, 2 to under 3, over 3 to under 5 (amber: stuck) and 5 days or more (red). The two last bars together are Stuck now. Under them, how many reach 3 days tomorrow if nothing moves. "Open work by stage" shows how many open deliverables sit at each stage now, the most first, with "· n stuck" in amber where some have waited more than 3 days.',
            ),
            text(
              '"Slowest steps" lists the steps done 3 or more times in the period that typically take a day or more, as "done 14 times · longest 7 d" with the typical time on the right: the bar is the typical time, the mark on it the longest. The other steps fold into two lines below it: the slow ones done only once, and the quick ones ticked together (under an hour). Tap a line to see them.',
            ),
            text(
              '"Projects" shows one row per project ("Client · Project") with its slowest stage ("slowest: Edit") and its typical time on the right. On a phone, Stuck now shows the 4 oldest; tap "+ n more" to see the rest. Who to ask ("Lata 3 · Yours 1") sits in Stuck now\'s header on a laptop and under its rows on a phone. Tap a project to see all its stages: the typical (median) and longest time and how many were done, slowest first.',
            ),
            note(
              "Stuck now, Waiting by age and Open work by stage are always today's, whatever period you choose. On hold projects never count, nor a deliverable with no stage left to tick.",
            ),
          ],
          link: { href: "/reports/stages", label: "Open Where work is stuck" },
          keywords: [
            "where work is stuck",
            "stuck",
            "waiting",
            "stage durations",
            "slowest stage",
            "how long",
          ],
        },
        {
          id: "owner-report-client-work",
          title: "Read the Client work report",
          summary: "Each client's deliverables for the period.",
          blocks: [
            text(
              "Client work shows each client's deliverables for the period: one line for all clients first, then one row per client. A deliverable with no planned date counts in its cycle's period (a weekly cycle in the month it ends; a one-time project by its delivery date).",
            ),
            steps(
              "Open Reports.",
              "Tap Client work at the top right of the Work card.",
              "Choose Week, Month or Custom, or step back with the arrows. Every past month looks the same.",
              {
                text: 'At the top, one line (on a phone, a line each): how many are not done, how many are overdue (red), the share done and the share on time, each against the period before in words ("19 not done, 4 fewer than Nov", "27% done, 6 pts better than Nov"; better in green), and a line saying what they compare with: this month against the same working day of last month ("Compared with the same point in November (working day 16)."), a past month against the whole month before, a week against the week before. Then "Clients", one row each (highlighted), most in need first ("Overdue ↓ · nothing planned · no date ↓ · stuck ↓ · name"): overdue (most first), then clients with nothing planned, then no date (most first), then stuck (most first), then by name. Each row has the client, who runs it, and a bar of done, overdue, no date, on track and on hold. On a laptop the columns give Done ("4 of 10"), Overdue (red), No date (amber), Stuck (amber: waiting more than 3 days at a stage) and On time; on a phone the row names the one number that matters most ("3 overdue", "Nothing planned" in amber) with the rest in a line under the bar. The rows add up to the line at the top, and to the ring on the Reports Work card. Tap a row to open the client.',
                shot: "owner/report-client-work",
              },
            ),
            steps('Tap "By Admin" at the top.', {
              text: 'At the top, the same line for the whole team: not done, overdue (red), done and on time, each against the period before in words ("4 fewer than Oct", "2 pts better"). Then one line per Admin (tap it to scroll to their card), and one card per Admin, in name order, with "Your clients" last (two cards side by side on a laptop). Each card (highlighted) shows the Admin\'s clients and deliverables, a status (Behind with a red edge: anything overdue; At risk with an amber edge: due in the next 3 days or with no date; or On track), a ring "14 of 28 done" and four numbers: Overdue (red, with "· 16 from earlier" when deliverables from earlier periods are still overdue), No date (amber), On track and On hold. The bar splits the deliverables into done, overdue, no date, on track and on hold, and they always add up. Over the clock, how much of the working days is gone and how much is done ("56% of working days gone · 48% done"). Under it, "14 not done this month" and the next thing to do: "Oldest overdue: ‹deliverable› (‹client›), 16 days" in red when anything is overdue; otherwise "Due this week: 3 · next ‹deliverable› (‹client›), Friday"; or, when every open deliverable has no date, "Add dates to track deadlines". Tap it to open that deliverable. Then on time against the month before, how long approvals take, how many were sent back, and any escalations still open. Each client is one row, worst first, with its own bar and one number. A deliverable with no date is overdue once its period has ended. Clients you run yourself and clients with no Admin share "Your clients".',
              shot: "owner/report-client-work-admin",
            }),
            note(
              'A month you have closed keeps the figures it had, By client and By Admin, with "Closed 2 Dec · saved figures" by its name. An Admin\'s card then leaves out what to do next, open escalations and work dated after that month: those are on this month.',
            ),
            note("This report counts deliverables only. It shows no amounts."),
            note(
              'Every deliverable is given a planned date when it is added (its Admin may tick "Not sure yet"). While an Admin\'s clients have undated ones, the Admin is reminded every working morning at 8 am. If one goes 2 working days without a date, you get one notice for that Admin at 8 am ("Lata: 3 deliverables with no date for 2 working days", naming the oldest), which opens Reports. Clients you run yourself are never chased.',
            ),
          ],
          link: { href: "/reports/client-work", label: "Open Client work" },
          keywords: [
            "client work report",
            "deliverables done",
            "overdue deliverables",
            "by admin",
            "admin summary",
          ],
        },
      ],
    },
    {
      id: "clients",
      title: "Clients",
      topics: [
        {
          id: "owner-clients-list",
          title: "Find a client",
          summary: "Every client on one line, what is late first.",
          blocks: [
            text(
              'Each client is a name and one fact: "3 late" in red when deliverables are late, or its next date ("Next 26 Dec"). What is late comes first, then the nearest date. A client that is not Active says so ("Draft", "Paused", "Inactive").',
            ),
            steps(
              { text: "Open Clients (highlighted: a client's row).", shot: "owner/clients" },
              'Tap "State" and "Admin" to filter ("Yours" shows the clients you run and those with no Admin yet), or type in "Search clients".',
              'On a laptop, tap "Client", "State", "Admin", "Deliverables" (how many are open) or "Due" above the list to order by it; tap again to turn it round.',
              "Tap a client to open it.",
              'Or tap "All deliverables", under the list: every client\'s open deliverables in one list. It says how many are late.',
            ),
            next(
              "The client opens on Work. Who runs it, its state and its ⋯ menu are on its own page.",
            ),
            text(
              '"Late" means past its planned date or, with no date, past the end of its month (or week). It is the same count on the client\'s page and in "All deliverables".',
            ),
            note(
              'The list opens on Active, so Draft, Paused and Inactive clients need the State filter. One the filter hides but that still has open work is counted under the list ("+2 other clients with open work (1 Draft, 1 Paused)"); a tap shows every state. On a phone the list shows ten clients, then "3 more".',
            ),
          ],
          link: { href: "/clients", label: "Open Clients" },
          keywords: ["search", "filter", "client list", "late", "next", "all deliverables"],
        },
        {
          id: "owner-new-client",
          title: "Add a new client",
          summary: "A new client starts as Draft until someone runs it.",
          blocks: [
            steps(
              'Open Clients, tap "New client" and type the "Client name". Only the name is required.',
              'Optionally choose who runs it under "Runs this client" (an Admin, or you: "‹your name› (Owner)"), and fill in the company\'s client fields.',
              "Save, then add contacts and details on the client's About.",
              "Choose who runs it if you have not, then tap Activate.",
            ),
            next(
              "The client starts as Draft. Once someone runs it (an Admin or you) and you activate it, it can start work.",
            ),
            note(
              'A Draft client cannot start work. Choose who runs it first, then activate. A draft made by mistake can be deleted from its ⋯ ("Delete") while nothing else uses it (no contact, project, task, file or note); editing its details does not count.',
            ),
          ],
          link: { href: "/clients", label: "Open Clients" },
          keywords: ["draft", "add client", "onboard"],
        },
        {
          id: "owner-assign-admin",
          title: "Choose who runs a client",
          summary: "An Admin runs the client, or you run it yourself.",
          blocks: [
            steps(
              "Open the client and tap ⋯ at the top.",
              'Tap "Choose who runs it", or "Change who runs it" if someone does.',
              {
                text: 'Pick an Admin, or yourself ("‹your name› (Owner)", highlighted), and confirm.',
                shot: "owner/client-runner",
              },
            ),
            next(
              "An Admin you choose sees the client and its work at once. If you choose yourself, it is your own client: no Admin sees it.",
            ),
            note(
              'Each client is run by one person. Other Admins cannot open it. For a client you run, the 08:00 reminders (overdue deliverables, a missed delivery date, a cycle ready, unfinished deliverables to decide) come to you, never an escalation. On a deliverable\'s own day, its Admin is reminded at 08:00 to mark it done, if the client is Active; for a client you run, nobody is. Reports group it under "Yours", with the clients that have no Admin.',
            ),
            note("Only you choose who runs a client. An Admin's new client is always their own."),
          ],
          keywords: [
            "admin",
            "assign",
            "change admin",
            "owner of client",
            "run it yourself",
            "who runs",
          ],
        },
        {
          id: "owner-client-states",
          title: "Move a client between states",
          summary: "Activate, Pause, Close and Reactivate, and what each means.",
          blocks: [
            text("A client is Draft, Active, Paused or Inactive."),
            steps(
              { text: "Open the client's ⋯ menu (highlighted).", shot: "owner/client-states" },
              'Draft to Active: tap "Activate". It is offered only once someone runs the client (an Admin or you).',
              'Active to Paused: tap "Pause". Active to Inactive: tap "Close".',
              'Paused to Active: tap "Activate". Paused to Inactive: tap "Close".',
              'Inactive to Active: tap "Reactivate".',
            ),
            next(
              "Paused: everything stays editable, but recurring projects make no new cycles. Inactive: still searchable and editable, but no new projects, deliverables or client-labelled tasks until you reactivate.",
            ),
            note("Only the Owner can change a state."),
          ],
          keywords: ["activate", "pause", "close", "reactivate", "inactive", "draft"],
        },
        {
          id: "owner-contacts",
          title: "Add and archive contacts",
          summary: "People at the client, the primary contact first.",
          blocks: [
            text(
              "On the client's About, Contacts lists each person with what they do, their number and Call. The primary contact says Primary, and is the one shown on Work.",
            ),
            steps(
              'Tap "Add" beside Contacts. Name is required; Designation, Email and Phone are optional.',
              "Tap a contact to open and edit it.",
              'To archive the primary contact, choose the "Next primary contact" when asked.',
              'Tap "Archived (1)" under the list, then "Restore", to bring one back.',
            ),
            next('An archived contact waits under "Archived (1)".'),
            note(
              'Archiving the primary contact asks for the next primary contact. A contact no other record uses can be deleted for good ("Delete", beside "Restore" or in its own ⋯): its own edits and archiving never count, and the primary contact can go only while no other live contact is left.',
            ),
          ],
          keywords: ["contact", "primary contact", "archive", "call", "phone"],
        },
        {
          id: "owner-client-page",
          title: "Read a client's page",
          summary: "Work is what is late and next. About is everything to look up.",
          blocks: [
            text(
              'Under the name is who runs it: "Admin ‹name›", or "You run it". The clock in the header opens the client\'s History; ⋯ has "Edit details", who runs it and its state.',
            ),
            text(
              'Work opens first, on the month\'s numbers ("Deliverables summary"). Then "Deliverables", the ones that matter most, late first, each a name and one fact ("3 days late", "24 Dec", "No date"); on a client you run each also has its next step as a button. "Projects" has one line per project, with a bar for how far this month is; finished ones wait under "2 finished". Beside them the primary contact with Call, the client\'s Drive folder, the open tasks and Revenue.',
            ),
            steps(
              'Tap a deliverable to open it, or "All 7 open" for the rest.',
              "Tap a project to open it.",
              'Tap "Tasks" for the client\'s open tasks.',
              'On a client you run, a list under the numbers says what needs a date: tap "+ Date" beside one, or "Set dates" for all of them. For an Admin\'s client, the Admin is reminded.',
            ),
            text(
              'About has every contact, what the client asked for, the brand, the details and "Your notes", and shows only what is filled in; "Add details · 3 not added" opens the rest. Tap "Edit" beside a part to change it. Tap a colour to copy its code, or "Change logo" for a new logo.',
            ),
            note(
              '"Your notes" are yours alone: Admins never see them. You are also the only one who sees the reason a client was closed.',
            ),
          ],
          keywords: [
            "work",
            "about",
            "notes",
            "owner notes",
            "private",
            "history",
            "brand",
            "details",
            "drive",
            "call",
          ],
        },
        {
          id: "owner-client-summary",
          title: "See a client's month",
          summary: "One client's deliverables for a month: done, late and what is left.",
          blocks: [
            text(
              'A client\'s Work opens on "Deliverables summary", the same as the Reports Work card: the ring ("6 of 9 done"), the counts of what is not done (overdue, no date, on track, on hold), and a bar that adds up to all of the month\'s deliverables.',
            ),
            steps(
              {
                text: "Open a client and read the card (highlighted).",
                shot: "owner/client-summary",
              },
              'Read a line per project, with how it repeats, its own bar and its one word ("3 overdue"). Tap one to open the project.',
              "Under them, what is stuck (how many, the oldest and at which stage; tap it for Where work is stuck) and how often work was sent back (tap it to see each one with its reason).",
              'Tap the arrows for another month, or "Custom range" for any two dates, then "Show".',
            ),
            next("The card changes in place. Going back leaves the client."),
            note(
              "A deliverable with no date counts in its month (or week), and is late once that has ended. Counts only, never amounts. A Custom range can be up to a year; a longer one shows its latest year.",
            ),
          ],
          keywords: [
            "client summary",
            "month",
            "planned",
            "late",
            "stuck",
            "sent back",
            "custom range",
          ],
        },
        {
          id: "owner-client-revenue",
          title: "See a client's revenue this month",
          summary: "One line on the client, its amounts hidden until you tap Show.",
          blocks: [
            text(
              'The last line on a client\'s Work reads "Revenue", then "₹ ••• of ₹ •••" and a Show button.',
            ),
            steps(
              'Open a client. On Work, find "Revenue" (on a phone, at the end of the page).',
              "Tap Show: the figures are fetched at that moment and shown. Tap Hide to hide them again.",
            ),
            next(
              'It then reads "₹45,000 of ₹1,20,000": this month\'s Achieved, of its Potential, for this client\'s projects, as on the Revenue page. After it is only what needs a look: "On hold ₹12,000", "2 not priced" or "1 with no amount".',
            ),
            note(
              `The amounts are never part of the page itself, only fetched when you tap, and they are hidden again whenever a client opens. If they can't load, the line says "Couldn't load"; Show tries again. Admins and ${CREW} never see this line.`,
            ),
          ],
          keywords: ["revenue", "client", "money", "achieved", "potential", "hidden", "show"],
        },
      ],
    },
    {
      id: "projects",
      title: "Projects and deliverables",
      topics: [
        {
          id: "owner-how-client-work",
          title: "How client work is built",
          summary: "A client has projects. A project has cycles. A cycle has deliverables.",
          blocks: [
            text(
              "A project is a piece of ongoing or one-off work for a client. A one-time project has one set of deliverables. A weekly or monthly project starts a new cycle each period, and each cycle holds that period's deliverables. Each deliverable has stages, which are its checklist.",
            ),
            text(
              `Client work is separate from tasks. ${CREW} members never see clients, projects or deliverables.`,
            ),
          ],
          keywords: ["project", "cycle", "deliverable", "stage", "overview"],
        },
        {
          id: "owner-new-project",
          title: "Create a project",
          summary: "Name it, choose how often it repeats, list the deliverables.",
          blocks: [
            text(
              'New project has three steps: 1 Basics, 2 Deliverables & stages, 3 Preview & create. Its title names the client ("New project · Sample Client"); on a phone the steps read "1 Basics, 2 Deliverables, 3 Preview" on one line, and Back and Next sit side by side.',
            ),
            steps(
              'Open the client. On Work, tap "New project" beside Projects.',
              {
                text: '"Start from a template" (highlighted), if templates exist: pick one in the library. It shows as a chip; change anything after.',
                shot: "owner/new-project",
              },
              'Type the "Project name" (required). Choose "Repeats": One-time, Weekly or Monthly (Monthly is the default). Add a "Description" and custom fields if you like, then tap "Next".',
              'For a one-time project, set a "Delivery date" that is not in the past.',
              'On step 2, fill in "Deliverables" (or "Deliverables list" for repeating projects). Optionally set "Default stage groups": a deliverable without its own stages starts with these. Tap "Next".',
              'Check the preview on step 3, then tap "Create project".',
            ),
            next("The project opens on its page, ready for work."),
            note(
              "Back (the button or the back gesture) returns to the step before. How often it repeats cannot change later. An Inactive client has no New project: reactivate it first.",
            ),
            note(
              'The form opens at once, and its templates, presets and fields follow in a moment. If they can\'t load, it says so: tap "Try again". What you have typed stays.',
            ),
          ],
          link: { href: "/clients", label: "Open Clients" },
          keywords: ["new project", "repeats", "monthly", "weekly", "one-time", "delivery date"],
        },
        {
          id: "owner-start-from-template",
          title: "Start a project from a template",
          summary: "Browse and preview templates before you use one.",
          blocks: [
            text(
              'The library lists templates with a summary like "Monthly · 6 deliverables · 72 stages".',
            ),
            steps(
              'In New project, tap "Start from a template". The library opens: "Preview one to see what it gives, then Use this template."',
              'Type in "Search templates": a template\'s name or one of its deliverables.',
              {
                text: "Tap Preview (highlighted) on a row to see what a project started from it gets.",
                shot: "owner/templates",
              },
              'Tap "Use this template", or "Back to templates" to keep looking.',
            ),
            next(
              'The template\'s contents are copied into the new project form, and the template shows as a chip on Basics ("Change template" picks another; "Don\'t use a template" drops the chip).',
            ),
            note(
              "Using a template replaces the repeat, the default stage groups and the deliverables. The description and custom fields fill only if they are empty.",
            ),
          ],
          keywords: ["template", "library", "preview", "start from"],
        },
        {
          id: "owner-add-deliverables",
          title: "Add deliverables with × N",
          summary: "Name a deliverable and say how many to make.",
          blocks: [
            steps(
              'In the "Add deliverables" box, type the "Deliverable name".',
              'Set "How many" (1 to 100).',
              "Optionally tick one or more stage presets. Each becomes one stage group, in the order you tick them.",
              'Tap "Add".',
            ),
            example("Reel × 4 makes Reel 1 to Reel 4. × 1 keeps the name as you typed it."),
            next(
              "With no preset ticked, the default stages apply. Each deliverable's ⋯ menu has Move up, Move down, Duplicate and Remove.",
            ),
            note("A project holds at most 100 deliverables."),
          ],
          keywords: ["add deliverables", "how many", "reel", "post", "preset"],
        },
        {
          id: "owner-own-stages",
          title: "Give one deliverable its own stages",
          summary: "Open a deliverable in the form and edit its stages.",
          blocks: [
            text('A row says "Uses the default stages" or "Own stages · n groups · m stages".'),
            steps(
              "Open the deliverable row with the arrow.",
              'Tap "Give it its own stages".',
              "Edit the groups and stages.",
              'Tap "Use the default stages instead" to go back.',
            ),
            next("The changes apply to this deliverable only."),
            note("Going back to the default stages is always one tap away."),
          ],
          keywords: ["own stages", "default stages", "customise"],
        },
        {
          id: "owner-live-preview",
          title: "Check the live preview",
          summary: "See what Create will make before anything is saved.",
          blocks: [
            text(
              'On a laptop the preview sits beside the deliverables on step 2. Step 3, "Preview & create", shows it on every screen: "What Create makes". The top shows three figures: deliverables, groups and stages.',
            ),
            steps(
              'Tap "Next" on step 2 to open it as step 3.',
              {
                text: 'Read each card: it is tagged "Default stages" or "Own stages" (highlighted). Identical neighbours collapse, so "Reel 1–4" shows as one card with "×4"; tap it to see the names.',
                shot: "owner/project-preview",
              },
              'Tap "Back" to return to the deliverables.',
            ),
            next("Nothing is saved until you create."),
            note('Closing after changes asks "Discard this project?".'),
          ],
          keywords: ["preview", "default stages", "own stages", "collapse"],
        },
        {
          id: "owner-project-page",
          title: "Read the project page",
          summary: "The month, how far it is, and one line per deliverable.",
          blocks: [
            text(
              "A project opens on this month (or week). The ring shows how much of it is ticked, across every stage; it stands beside the project's name on a laptop and beside Deliverables on a phone. Under the name are the client, how it repeats and a one-time project's delivery date.",
            ),
            steps(
              "Tap the project on the client's Work.",
              { text: "Read the ring (highlighted).", shot: "owner/project-page" },
              "Tap the month before or after in the row of months. A project with one month just names it.",
              "Tap a deliverable to open it.",
            ),
            text(
              'Each deliverable is one line, late first, then by date: its name, how late it is ("3 days late" in red), its date or "No date" in amber, and a short bar with a part for each group of stages. Finished ones wait under one line at the end, such as "2 done · 1 closed".',
            ),
            text(
              'Two lines close the page. "Billing" says how the month\'s billing stands in a word ("Not billed", "2 not priced") and opens it; only you have it. "Details" opens the client contact, how often it repeats, the delivery date, the template it started from, the notes and the project fields.',
            ),
            text(
              'The clock (History) in the header shows what changed. ⋯ has everything you do to the project: "Edit details", "Add deliverable", "Select deliverables" and the rest. On a client you run, Select and Add deliverable stand on the page, beside Deliverables.',
            ),
            note(
              'Closed and carried deliverables are not counted in the ring. The project says its state only when it changes something: On hold, Ready to complete, Completed or Cancelled. An empty month says "No deliverables yet: add one or start from a template.", with an Add deliverable button.',
            ),
          ],
          keywords: [
            "progress",
            "ring",
            "month",
            "late",
            "no date",
            "details",
            "client contact",
            "billing",
          ],
        },
        {
          id: "owner-deliverable-rows",
          title: "Read a deliverable's line",
          summary: "Its name, one fact and how far each group of stages is.",
          blocks: [
            text(
              "On a project each open deliverable is one line: what it is, when it is due or how late, and how far it is. One that was sent back also says by whom, when and why.",
            ),
            steps({
              text: "Read the short bar at the end of the line: one part for each group of stages, in order, filled as far as that group is ticked.",
              shot: "owner/deliverable-rows",
            }),
            next("Tap the line to open the deliverable at its next stage."),
            note(
              "On a client you run, each line also has its next step as a button, \"Next: ‹stage›\" and then Mark done, with Undo. On an Admin's client that button is the Admin's; you tick inside the deliverable.",
            ),
          ],
          keywords: ["row", "line", "bar", "groups", "progress", "late"],
        },
        {
          id: "owner-add-deliverable",
          title: "Add a deliverable to this month",
          summary: "Add one to the running cycle only.",
          blocks: [
            steps(
              'On the project page, tap ⋯, then "Add deliverable". On a client you run, tap "Add deliverable" beside Deliverables.',
              'Fill in Title, an optional "Planned date", and Notes.',
              '"Start from" can use a deliverable template for its stages; the default is "The project\'s default stages".',
            ),
            next('It joins this cycle only. "The deliverables list stays as it is."'),
            note(
              "Next month will not include it unless it joins the deliverables list. At the month's end the project asks: see \"Keep a month's extra deliverables\".",
            ),
          ],
          keywords: ["add deliverable", "extra", "this cycle"],
        },
        {
          id: "owner-deliverable-sheet",
          title: "Work on a deliverable",
          summary: "It opens at its next stage. Tick, edit, mark done or close.",
          blocks: [
            text(
              'A deliverable opens in a panel, over the page you were on. Under its name: how late it is and its date, or that it has none. Then its stages, opened where the work is: a finished group is one line with a ✓ ("Pre-production 6/6"), the group in work shows its next stage, highlighted, and what follows, and a group still to come is its name and count. Tap a group\'s line to see all of it, and again to fold it.',
            ),
            steps(
              "Tap a deliverable to open it.",
              'Tap a stage to tick it, or "Next: ‹stage›" at the foot. What you tick stays where it is until you close the panel, so a wrong tick is one more tap to undo.',
              'Tap "Edit details" to change the title, notes, and the planned date while it is open. The clock beside it (History) shows who changed what, and when.',
              'Tap ⋯, then "Edit stages", to change the stages of this deliverable only.',
              '⋯ also has "Another revision round", "Move up" or "Move down" (its place in the list, with a toast like "Moved Reel 2 down") and "Save as template".',
            ),
            next("What you change is saved and added to the History."),
            note(
              "You can tick or untick stages only while the deliverable is open. Ticked boxes are plain, never red: red is kept for what is late.",
            ),
          ],
          keywords: ["tick", "history", "edit stages", "edit details", "move up", "order", "next"],
        },
        {
          id: "owner-revision-round",
          title: "Add another revision round",
          summary: "One more revision stage on a deliverable, in one tap.",
          blocks: [
            text(
              "When the client asks for one more round of changes, add a revision stage instead of editing the stages by hand.",
            ),
            steps(
              {
                text: 'Open the deliverable and tap its ⋯ menu, then "Another revision round" (highlighted).',
                shot: "owner/revision-round",
              },
              'Read the toast, such as "Added Revision 3".',
            ),
            next(
              'The new stage follows the deliverable\'s own revision stages ("Revision 2" is followed by "Revision 3") in their group; one with none gets "Revision round 1". It goes right after the last revision stage, or right after "Edit" when there is none, so it comes before "Posted". With neither, it goes just before "Posted", "Published" or "Delivered", or at the end when there is none of those. Ticks already made stay.',
            ),
            note(
              "It works on open deliverables only. To add it to a done one, send it back first.",
            ),
            note(
              'Use it instead of typing numbered round stages ("Approval round 1", "Approval round 2"). When a deliverable has two or more stages like that, "Edit stages" shows this tip.',
            ),
          ],
          keywords: ["revision", "another round", "changes", "client feedback", "tip"],
        },
        {
          id: "owner-group-stages",
          title: "Split a long stage list into groups",
          summary: "You choose where each group starts; nothing is grouped by itself.",
          blocks: [
            text(
              'A deliverable with 9 or more stages and no groups has "Group stages…" in its ⋯ menu. Nothing changes until you choose where each group starts.',
            ),
            steps(
              'Open the deliverable, tap ⋯, then "Group stages…".',
              'Tap the stage where each new group starts ("Start a group here"). The first group always starts at the first stage. Tap it again to undo.',
              'Name each group, such as "Concept", "Shoot" and "Post", then tap "Group stages".',
              'Read the toast "Grouped the stages of ‹deliverable›".',
            ),
            next(
              "The deliverable shows each group's name and its own count. Ticks and the order stay as they were, and only that deliverable changes. The History lists each stage moved into its group.",
            ),
            note('A deliverable that already has groups is changed in "Edit stages".'),
          ],
          keywords: ["group", "groups", "long", "stages", "split", "concept", "shoot"],
        },
        {
          id: "owner-mark-done",
          title: "Mark a deliverable done",
          summary: "Done is the approval. It counts straight away.",
          blocks: [
            text(
              "There is no separate approval step for client work: marking it done is the approval. The client's Admin usually does it, and is reminded at 8 am on the deliverable's day while the client is Active.",
            ),
            steps(
              'Open the deliverable. Once every stage is ticked, the button at the foot changes from "Next: ‹stage›" to Mark done. One with no stages always says Mark done.',
              'Tap "Mark done" and watch for the toast "Marked … done".',
              "Tap Undo within 6 seconds if it was a mistake.",
            ),
            next("It locks the ticks and counts at once."),
            note(
              "To mark one done before every stage is ticked, tap ⋯ in the deliverable, then “Mark done…”. It asks first (“1 stage isn't ticked”).",
            ),
            note("Approvals does not list deliverables. Do this on the deliverable."),
          ],
          keywords: ["done", "approve", "undo", "complete deliverable"],
        },
        {
          id: "owner-send-back",
          title: "Send a done deliverable back",
          summary: "Return it to open with a reason.",
          blocks: [
            steps(
              'On the project, tap the line that counts the finished ones, such as "2 done", then the deliverable.',
              { text: 'Tap "Send back…" (highlighted).', shot: "owner/send-back" },
              'Write "What needs to change".',
            ),
            next(
              "The deliverable returns to open and stops counting as done until it is done again.",
            ),
            note("A reason is required."),
          ],
          keywords: ["send back", "reopen", "rework", "return"],
        },
        {
          id: "owner-close-deliverable",
          title: "Close a deliverable",
          summary: "Drop it from the cycle with a reason. This cannot be undone.",
          blocks: [
            steps(
              "Open an open or done deliverable.",
              'Tap "Close deliverable…".',
              'Pick why: "Not needed this month" (the client dropped or moved it; "this week" on a weekly project, "Not needed" on a one-time one) or "Not delivered" (we didn\'t deliver it).',
              'Write "Why close it", then tap "Close deliverable".',
            ),
            next(
              "It stays in the cycle as closed, not done, and is not counted in progress. Open it to see the kind above the reason.",
            ),
            note(
              "Closing cannot be undone. If you only want to redo the work, use Send back instead.",
            ),
          ],
          keywords: ["close", "drop", "cancel deliverable", "not needed", "not delivered"],
        },
        {
          id: "owner-set-close-kind",
          title: "Set or change a close kind",
          summary: "Say why an older deliverable was closed, or correct it.",
          blocks: [
            text(
              "Closes made before the kinds came in have none. Only you can set, change or clear a closed deliverable's kind, on any project, a completed or cancelled one's included.",
            ),
            steps(
              "On the project, tap the line that counts the finished ones, such as “2 done · 1 closed”, then the closed deliverable.",
              'Tap ⋯, then "Set close kind".',
              'Pick "Not needed this month" or "Not delivered" (or "No kind" to clear one), then tap "Save".',
            ),
            next(
              "The kind shows when you open the deliverable, and the project's History says, for example, \"marked Reel 1's close as not delivered\". Nobody is notified.",
            ),
            note("Admins see the kind but cannot change it after the close."),
          ],
          keywords: ["close kind", "not needed", "not delivered", "older close", "set close kind"],
        },
        {
          id: "owner-bulk",
          title: "Select several deliverables",
          summary: "Select rows, then mark done, tick a stage or edit them all.",
          blocks: [
            steps(
              'On the project page, tap ⋯, then "Select deliverables" (on a client you run, "Select" beside Deliverables). Checkboxes appear, and it says "Select deliverables, then choose an action."',
              'Tap the rows you want: a tap anywhere on a row selects it. "Select all" takes every row.',
              {
                text: 'Use the bar at the bottom: "Mark N done" (it asks "Mark N deliverables done?" first), "Tick a stage" then "Tick ‹stage› on N", or "Edit N" (highlighted) for the edits in the next topic.',
                shot: "owner/select-edit",
              },
              'Tap "Done", or go back, to leave Select.',
            ),
            next("The action applies to all the selected rows."),
            note("Select changes only the view: back leaves it before it leaves the page."),
          ],
          keywords: ["bulk", "select", "many", "tick stage", "select all"],
        },
        {
          id: "owner-bulk-edit",
          title: "Edit several deliverables at once",
          summary: "Plan, move dates, add a stage group or rename, all in one go.",
          blocks: [
            text(
              'Select the deliverables, tap "Edit N" in the bar and pick one of four edits. Each opens a sheet that names what it changes.',
            ),
            steps(
              '"Set planned date…": pick a "Planned date"; every selected deliverable is planned for it.',
              '"Move planned dates…": set "By how many days" and choose Earlier or Later. One without a planned date stays as it is.',
              '"Add a stage group…": build the "Groups to add", typed or from a preset; each selected deliverable gets them.',
              {
                text: '"Rename…": type a "New name" with {n} where the number goes ({title} keeps the current name), set "Start at", and check the Preview (highlighted) before you tap Rename N.',
                shot: "owner/bulk-rename",
              },
            ),
            example(
              "“Reel {n}” starting at 5 renames three deliverables to Reel 5, Reel 6 and Reel 7, in the list's order.",
            ),
            next("The toast says what changed, such as “Renamed 3 deliverables”."),
            note(
              '"Edit N" counts only the open deliverables you selected. An edit is all or nothing: if one of them cannot change, nothing changes and the message names it.',
            ),
          ],
          keywords: [
            "bulk edit",
            "rename",
            "planned date",
            "move dates",
            "shift",
            "add group",
            "{n}",
          ],
        },
        {
          id: "owner-project-activity",
          title: "Read a project's History",
          summary: "Every change to the project, newest first.",
          blocks: [
            steps(
              "Open the project and tap the clock (History) in the header.",
              "Filter by All, Deliverables, Stages or Project.",
              'Tap "Show older" to see more.',
            ),
            next("It shows the latest 20 first."),
            note("Use it to see who changed what."),
          ],
          keywords: ["history", "audit", "who changed"],
        },
        {
          id: "owner-project-state",
          title: "Complete, cancel or reopen a project",
          summary: "Use the project's ⋯ menu.",
          blocks: [
            text(
              'The ⋯ menu also has "Add deliverable" and "Select deliverables" (on a client you run they are on the page), "Edit details", "Default stages", "Deliverables list" for repeating projects, "Save as template" and "Copy schedule as text".',
            ),
            steps(
              "Open the project's ⋯ menu.",
              'Tap "Complete project" when the work is finished.',
              'Tap "Cancel project…" to cancel it. It needs a reason; "Keep project" closes the question without cancelling.',
              'Tap "Reopen project…" to bring a completed or cancelled project back.',
            ),
            next("A completed or cancelled project becomes read-only."),
            text(
              "A one-time project can be finished with its last deliverable. A monthly or weekly project never asks.",
            ),
            steps(
              'Open the last open deliverable and tap "Mark done".',
              {
                text: 'It asks "Complete the project too?". Tap "Mark done and complete project" (highlighted) to do both at once; it has no Undo.',
                shot: "owner/complete-prompt",
              },
              'Or tap "Mark done only": the deliverable is marked as usual, with its Undo, and the project stays open.',
            ),
            text(
              'If the last deliverable is marked done another way (from Today, with "Mark N done", or with "Mark done only"), nothing is lost: a message says "All deliverables done" with a "Complete project" button, and the project says "Ready to complete" on its page and on the client\'s Work until you complete it.',
            ),
            note('"Reopen it from ⋯ to change anything."'),
          ],
          keywords: [
            "complete",
            "cancel",
            "reopen",
            "read-only",
            "finish project",
            "last deliverable",
            "ready to complete",
            "mark done and complete",
          ],
        },
        {
          id: "owner-project-hold",
          title: "Put a project on hold, and resume it",
          summary: "Pause a client's project with a reason; settle its dates when it resumes.",
          blocks: [
            text(
              'When a client pauses work, put the project on hold. No new monthly or weekly cycles are made and no escalations or reminders go out. Its open deliverables say "On hold" in amber, never late, and wait: nothing is ticked, marked done or sent back until it resumes. The ring keeps its numbers.',
            ),
            steps(
              {
                text: 'Open the project\'s ⋯ menu and tap "Put on hold…" (highlighted).',
                shot: "owner/project-hold-menu",
              },
              {
                text: 'Write why, then tap "Put on hold" (highlighted). The client\'s Admin is told.',
                shot: "owner/project-hold-sheet",
              },
              {
                text: 'To go on, tap "Resume…" (highlighted) on the amber "On hold since ‹date›" banner (or in ⋯).',
                shot: "owner/project-hold-banner",
              },
              {
                text: "Give each deliverable whose planned date passed a new date. For any from a month that has ended, choose Carry forward, Close (with why and its kind) or Leave pending (the list, highlighted). If a one-time project's delivery date passed while it was on hold, choose a new delivery date too: it is required.",
                shot: "owner/project-resume-sheet",
              },
              'Tap "Resume project": everything is settled in one go.',
            ),
            text("Everyone who opens a held project sees it at once, the client's Admin included:"),
            steps(
              {
                text: 'On the client\'s Work, its line says "On hold" (highlighted).',
                shot: "owner/project-held-row",
              },
              {
                text: "Open one of its deliverables: it says that ticks and Mark done wait until the project is resumed (highlighted), and its stages are greyed out.",
                shot: "owner/item-held-sheet",
              },
            ),
            next(
              'Reports count them as "On hold" on the Work card at the top of Reports, beside Overdue, No date and On track. They are neither done nor closed, and never money.',
            ),
            note(
              'While a project is on hold there is no carry-forward and no "decide these" reminder at the month\'s end; the resume asks instead. Edits and Close still work.',
            ),
          ],
          link: { href: "/clients/items?filter=on_hold", label: "See deliverables on hold" },
          keywords: ["on hold", "hold", "pause", "resume", "paused project"],
        },
        {
          id: "owner-copy-schedule",
          title: "Send the schedule on WhatsApp",
          summary: "Copy the shown cycle's plan as plain text.",
          blocks: [
            steps(
              "Open the project on the cycle you want.",
              {
                text: 'Open the project\'s ⋯ menu and tap "Copy schedule as text" (highlighted).',
                shot: "owner/copy-schedule",
              },
              'Read the toast "Schedule copied: paste it into WhatsApp", then paste it into the chat.',
            ),
            example(
              "The text starts with the project and the month in bold, then each planned date (“Tue 21 Oct”) with its deliverables, and “Not planned yet” last. A done one says “(done)”.",
            ),
            next("Closed and carried deliverables are left out: they are not this cycle's work."),
            note(
              'If the browser does not allow copying, it says "The schedule could not be copied". Try again, or copy from a laptop.',
            ),
          ],
          keywords: ["whatsapp", "copy", "schedule", "share", "plan", "send to client"],
        },
      ],
    },
    {
      id: "billing",
      title: "Billing",
      topics: [
        {
          id: "owner-project-billing",
          title: "Set a project's billing",
          summary:
            "The category and the amount, one line at the end of the project page. Only you see it.",
          blocks: [
            text(
              'Billing is a line at the end of a project\'s page. It says how the month stands in a word, never an amount: "No amount set", "2 not priced", "Not billed" or "Billed". It opens the Category and the amount: "Amount per month" on a monthly project, "Amount per week" on a weekly one, "Amount" on a one-time project.',
            ),
            steps(
              "Open the client, then the project, and tap Billing.",
              {
                text: 'Tap "Set amount" beside the amount (highlighted).',
                shot: "owner/billing-amount",
              },
              'Type the amount in whole rupees, such as 40000, and tap "Save amount".',
              'To change the category, tap "Change" beside Category, pick Retainer, Project or Extra work, and tap "Save category".',
            ),
            text(
              'A month or week that began before you entered the first amount stays "No amount set". To give one of them its own amount:',
            ),
            steps(
              "Tap that month in the row of months, then tap Billing.",
              'Under the three figures, the row with the month\'s name says "No amount set". Tap "Set this month\'s amount" (on a weekly project, "Set this week\'s amount").',
              'Type the amount in whole rupees and tap "Save amount". Only that month changes: the project\'s amount and the other months stay as they are.',
            ),
            next(
              "On a monthly or weekly project, under the amount, the month or week you are looking at shows Potential (what it can bring in), Achieved (the part whose deliverables are done) and Remaining (only what is still open). When the project is on hold, or the month has a cancelled deliverable, a line under them says On hold and Closed, not achieved. To see another one, close Billing and tap it in the row of months.",
            ),
            example(
              "You set ₹40,000 a month in November. November and later months read ₹40,000; October stays “No amount set”. If you change it to ₹45,000 in January, January and later months read ₹45,000 and the earlier ones keep ₹40,000.",
            ),
            note(
              "Amounts are whole rupees: no paise. ₹0 is allowed and reads “Not billable”. A new project starts as Retainer when it repeats and as Project when it is one-time.",
            ),
            note(
              'If the line says "Couldn\'t load", the rest of the project page still works and nothing was changed. Tap it, then "Try again".',
            ),
            note(
              `Only the Owner sees Billing. Admins and ${CREW} never see the line or any amount, on any screen.`,
            ),
          ],
          keywords: [
            "billing",
            "amount",
            "price",
            "money",
            "retainer",
            "category",
            "potential",
            "achieved",
            "remaining",
            "revenue",
            "rupees",
          ],
        },
        {
          id: "owner-price-added",
          title: "Price added deliverables",
          summary: "Work added during a month is priced on top of the month's amount.",
          blocks: [
            text(
              'A deliverable added to a month or week after it started is not part of that month\'s amount. Billing lists these under "Added this month" (or "Added this week"), each with its price, or "Not priced" until you set one.',
            ),
            steps(
              "Open the project and tap Billing.",
              {
                text: 'Under "Added this month", find the deliverable that says "Not priced" and tap "Set price" (highlighted).',
                shot: "owner/billing-price",
              },
              'Type the price in whole rupees and tap "Save price".',
            ),
            next(
              "The price is added to that month's Potential, on top of the amount. It moves to Achieved when the deliverable is marked done.",
            ),
            example(
              "The month's amount is ₹40,000. Your Admin adds “Extra poster” and you price it at ₹5,000: Potential becomes ₹45,000.",
            ),
            note(
              'If the extra work is free, set the price to 0: it then reads "Not billable" instead of "Not priced". Tap "Change" beside a price to correct it.',
            ),
            note(
              "This is for monthly and weekly projects. A one-time project has one amount for everything in it.",
            ),
            note(
              'When someone else adds a deliverable to a month or week that has an amount, you get a notification: "‹project›: a deliverable isn\'t priced". Tap it: the project opens on that month with Billing open, where the new deliverable says "Not priced". The notification never shows an amount, and nobody else gets it.',
            ),
          ],
          keywords: [
            "extra",
            "added",
            "not priced",
            "price",
            "billing",
            "additional",
            "on top",
            "notification",
            "isn't priced",
          ],
        },
        {
          id: "owner-revenue-page",
          title: "Read the Revenue page",
          summary: "One month of client work in rupees, client by client. Only you see it.",
          blocks: [
            steps("Open More, then Reports.", {
              text: 'Tap Revenue at the top right of the Money card (its amounts stay hidden there until you tap Show). The page shows one month. At the top (highlighted), the ring shows how much of the month is achieved ("54% achieved"). Beside it are Achieved, Remaining (still open), On hold and Closed, not achieved; the bar under them splits Potential into those four, and they add up. Under the bar, Potential itself and how many lines are not priced yet, then one row per category (Retainer, Project, Extra work): its achieved of its potential and a bar. The categories add up to the month, whichever chip is on.',
              shot: "owner/revenue",
            }),
            text(
              'At the end of the page (on a laptop, beside the month), "Last 6 months" has one row per month, newest first ("So far" on this one; an ended month says "Closed 4 Nov · v2", or "Not closed" in amber until you close it): "₹4.1 L of ₹7.6 L" achieved of potential, and a bar on one scale for all six ("Filled: earned · Mark: could have earned"). Two or more months in a row with nothing are one line, such as "No revenue Jul–Sep". Tap a month to open it.',
            ),
            text(
              "Potential is what the month can bring in: every monthly or weekly project's amount for the month, plus the priced extras, plus every one-time project due this month.",
            ),
            text(
              "Achieved is the part that is earned. On a monthly or weekly project it is the value of the deliverables that are done. On a one-time project it is the whole amount, once the project is completed.",
            ),
            text(
              "Remaining is what is still open: Potential less Achieved, less what waits on held projects and what was closed.",
            ),
            text(
              '"Advances received" is the last line of that card, with what was returned. An advance is never part of Achieved. "Closed, not achieved" is work with a value that was cancelled.',
            ),
            text(
              '"Needs a look" lists what to check first. Each row names the client and the project; tap it to open that project at its Billing section.',
            ),
            text(
              '"No amount set" is a month, week or one-time project without an amount. "2 not priced" means deliverables added during the month still need a price. "Ready to complete" is a one-time project whose deliverables are all done: completing it moves its amount to Achieved. "Was due 15 Nov" is a one-time project past its delivery date and not completed.',
            ),
            text(
              '"By client" is one card with a row per client, in name order: "₹1,00,000 of ₹1,50,000" achieved of potential, a bar on one scale for every client (achieved filled, a mark where potential is), and one small note when some of it is on hold ("₹45,000 on hold") or not priced. Tap a client to open their lines in a sheet: Remaining (still open, as above), then one line per project. A monthly or weekly project shows the month and how many deliverables are done ("November 2026 · 4 of 12 done"). A one-time project shows "Due 15 Nov", "Completed" or "Cancelled". A line can also say "+₹2,718 added", "Advance ₹30,000" or "On hold". Tap a line to open the project; back returns to Revenue with the sheet closed.',
            ),
            text(
              '"On hold ₹12,000" under Remaining is the part of Remaining whose project is on hold: it is neither earned nor lost, it waits until the project is resumed. Each client\'s card says it too, after its Remaining.',
            ),
            text(
              'Every line says "Not billed" or "Billed 3 Dec", and "Adjusted" when you changed its Achieved by hand.',
            ),
            steps(
              {
                text: 'To mark the month billed in one go, tap "Mark all 3 billed" under the three figures (highlighted). It counts the lines of the month, in the category you are looking at, that are not billed yet and have something to bill: a line with no amount set or at ₹0 is left out, a line on hold is included. A line billed on another screen meanwhile keeps its own date and note.',
                shot: "owner/revenue-mark-all",
              },
              'Check "Date billed" (today unless you change it; it can\'t be in the future) and tap "Mark 3 billed". Each line then reads "Billed" with that day.',
            ),
            steps(
              "To see another month, tap the arrows beside the month's name.",
              "To see one kind of work, tap a chip in the row under the month: All, Retainer, Project or Extra work, or tap a category's row under the bar. The figures and the lists then count only that category.",
            ),
            note(
              'The phone\'s back button leaves the page in one step, however many months or categories you looked at. A month with nothing says "No revenue this month."',
            ),
            note(
              'A month you have closed shows its saved figures, with "Closed 3 Oct · v1" beside its name. See "Close a month".',
            ),
            note(
              `Only the Owner sees the Revenue page. Admins and ${CREW} have no Revenue line in Reports and cannot open it.`,
            ),
          ],
          link: { href: "/reports/revenue", label: "Open Revenue" },
          keywords: [
            "revenue",
            "potential",
            "achieved",
            "remaining",
            "month",
            "money",
            "report",
            "advances",
            "not priced",
            "no amount set",
            "category",
            "rupees",
            "on hold",
            "billed",
            "not billed",
            "mark all billed",
            "adjusted",
          ],
        },
        {
          id: "owner-month-close",
          title: "Close a month",
          summary: "Save an ended month's reports as they are. Only you see it.",
          blocks: [
            steps(
              "Open More, then Reports, then Revenue.",
              'Go to an ended month with the arrows, then tap "Close month" beside its name.',
              {
                text: 'The close screen lists what is still waiting for that month, each with a count: attendance, leave, early leaving never answered, extra work, expense claims, open work, carry decisions, no amount set and ready to complete. The total is beside "Still waiting", and a bar for each kind above the rows shows where most is waiting. Tap a row to go where it is settled.',
                shot: "owner/month-close",
              },
            ),
            text(
              'Nothing on the list stops the close. The button says how many things are still waiting, for example "Close September with 4 things still waiting" (highlighted).',
            ),
            steps('Tap the button, read the sheet, and tap "Close September".'),
            note(
              'A closed month keeps its own work only: "Work due after 30 Sep stays in October." So Open and Overdue on Tasks by person can drop at that tap; those tasks are on this month.',
            ),
            next(
              "The month's reports are saved as version 1: Revenue, Month, Tasks by person and Client work. The screen says \"Closed 3 Oct · v1\", and on the Revenue page the month's name says the same.",
            ),
            note(
              'Until the 5th of the next month the screen also says "Expense claims for September can still be added until 5 Oct."',
            ),
            note(
              "Work goes on after a close: amounts, advances and deliverables stay editable, and an Admin can still reopen a deliverable. The saved reports do not move; what moved shows under Changed since close.",
            ),
            text(
              "A closed month's Revenue page shows the saved figures, not today's. When today's figures differ, a line under the month's name says \"Changed since close · See Month close\"; tap it to see what moved.",
            ),
            text(
              "Month, Tasks by person and Client work show a closed month's saved figures too, with \"Closed 3 Oct · saved figures\" by its name. Tap it to open this screen; back returns to the report. This month, a week and a Custom range always show today's figures, and so do a person's own month, a client's page and Where work is stuck.",
            ),
            text(
              'Each line of a closed month says "Billed 3 Dec" or "Not billed" as it is today, as on any month. If that changed since the close, the line also says how it was then, for example "Billed 3 Dec · Not billed at close".',
            ),
            text(
              'When you change something that belongs to a closed month, the sheet says "September is closed. Its report changes only when you correct it." That is a cycle\'s own amount, a one-time project\'s amount, a price, the value of a planned deliverable, Achieved (Adjust) or an advance dated in that month. Saving still works; the saved report changes only when you correct the month. A retainer\'s "Change the amount" never shows it: the new amount applies from the current cycle on, and the current month cannot be closed.',
            ),
            note(
              "A month can be closed once it has ended, from the first month that has an amount. The current month says it hasn't ended yet. A closed month is never reopened: a mistake is fixed with a correction.",
            ),
            text(
              'The last row of the Money card on Reports shows whether a month is waiting to be closed. From the 6th of the next month it reminds you of a month you have not closed: "September isn\'t closed yet", with "Close September" under it. With more than one, it names the oldest: "September and 1 more month aren\'t closed yet". Tap it to open that month\'s close screen; once it is closed, the next one shows. When none is left it names the last month you closed, for example "November closed 3 Dec · v1", and opens that month\'s close screen (before your first close it says "No month waiting to close" and opens Revenue).',
            ),
            note(
              "Your weekly summary email says the same line under Now, when the week has anything else to tell you. Neither ever shows an amount.",
            ),
            note(
              `Only you see month close. Admins and ${CREW} are never told that a month is closed, and closing notifies nobody.`,
            ),
          ],
          keywords: [
            "close",
            "close month",
            "month close",
            "snapshot",
            "waiting",
            "closed",
            "version",
            "report",
            "saved figures",
            "revenue",
            "billed",
            "changed since close",
            "reminder",
            "isn't closed yet",
          ],
        },
        {
          id: "owner-month-correct",
          title: "Correct a closed month",
          summary:
            "Save a closed month again from today's data, with a note. Earlier versions stay.",
          blocks: [
            text(
              'A closed month\'s screen lists "Changed since close": first who moved in Month, Tasks by person and Client work, by name (someone whose day you decided since, a client whose deliverable was reopened); then each revenue line that moved since it was saved, before → after, and who changed a deliverable when MaxOff knows, for example "Reopened by Ravi". A line whose amount, price or advance changed says "Amount changed"; a line where only its figures moved, such as Achieved after a reopened deliverable, says "Figures changed". Last, one "Month total" row lists each of the month\'s totals that moved. On a computer it sits beside the versions, with how many reports and lines moved beside its name.',
            ),
            steps(
              "Open the month's close screen: tap \"Closed 3 Oct\" by the month's name on Revenue, Month, Tasks by person or Client work.",
              'Tap "Correct September". The sheet shows what moved.',
              'Write why you are correcting it, 10 to 500 characters, and tap "Save version 2".',
            ),
            next(
              'Today\'s data is saved as version 2 with your note, shown as "Corrected: …". Version 1 stays exactly as it was. Month, Tasks by person and Client work then say the new day, "Corrected 8 Oct · saved figures".',
            ),
            note(
              'If nothing differs at all, the sheet says "Nothing changed." and nothing is saved. Every report is compared, with details like billing and each person\'s expense totals. A new name, or a task opened since, is not a difference.',
            ),
            note(
              "A saved figure is never edited by hand: a correction always rebuilds the whole month.",
            ),
          ],
          keywords: [
            "correct",
            "correction",
            "changed since close",
            "version",
            "note",
            "closed month",
            "nothing changed",
          ],
        },
        {
          id: "owner-record-advance",
          title: "Record an advance",
          summary: "Money a client pays before a one-time project is delivered.",
          blocks: [
            text(
              'On a one-time project, Billing has an Advances list. Set the project\'s amount first: until then it says "Set the amount to record an advance."',
            ),
            steps(
              {
                text: 'Open the one-time project, tap Billing, then "Record advance" (highlighted).',
                shot: "owner/billing-advance",
              },
              'Type the amount received in whole rupees. "Date received" starts as today; change it if the money came earlier. Add a note if you like, such as how it was paid.',
              'Tap "Record advance".',
            ),
            next(
              'The advance appears in the list with its date, and a line above it reads, for example, "Advance received ₹30,000 · Balance on delivery ₹30,000".',
            ),
            steps(
              'If you give an advance back, tap "Mark returned" on its row.',
              'Check "Date returned", add a note if you like, and tap "Mark returned".',
            ),
            next(
              'The row stays in the list and reads "Returned on 3 Dec". It is no longer counted as received.',
            ),
            note(
              "Advances together cannot be more than the project's amount, and a date cannot be in the future. An advance is not revenue: the project's amount counts as Achieved when the project is completed.",
            ),
            note(
              'When the delivery date has passed, Billing says "Was due 15 Nov". When every deliverable is done it says "Ready to complete".',
            ),
          ],
          keywords: ["advance", "deposit", "balance", "returned", "refund", "one-time", "billing"],
        },
        {
          id: "owner-mark-billed",
          title: "Mark a month billed",
          summary: "Keep track of what you have invoiced, month by month or project by project.",
          blocks: [
            text(
              'Billing has a "Billing" row that says "Not billed" or "Billed on 3 Dec", with your note after it. On a monthly or weekly project it is for the month or week you are looking at; on a one-time project it is for the whole project.',
            ),
            steps(
              "Open the project. On a monthly or weekly one, tap the month in the row of months first. Then tap Billing.",
              { text: 'Tap "Mark billed" (highlighted).', shot: "owner/billing-billed" },
              '"Date billed" starts as today; change it if you sent the invoice earlier (it can\'t be in the future). Add a note if you like, such as the invoice number, and tap "Mark billed".',
            ),
            next('The row reads "Billed on 3 Dec · Invoice 42".'),
            note(
              'Marked by mistake? Tap "Mark not billed", then "Mark not billed" again in the sheet. Billing history keeps both.',
            ),
            note(
              'To mark a whole month at once, use "Mark all billed" on the Revenue page (Read the Revenue page).',
            ),
          ],
          keywords: ["billed", "invoice", "not billed", "mark billed", "billing status", "sent"],
        },
        {
          id: "owner-adjust-achieved",
          title: "Adjust what was achieved",
          summary:
            "Set Achieved by hand when the month earned something other than the calculation.",
          blocks: [
            text(
              'MaxOff calculates Achieved from approved work. When the month really earned something else (a discount, a part payment), you can set your own figure. Billing\'s Achieved row then says "Owner adjusted", with your note, and "System calculated" with MaxOff\'s figure under it, so you always see both.',
            ),
            steps(
              "Open the project. On a monthly or weekly one, pick the month first. Then tap Billing.",
              {
                text: 'In the Achieved row, tap "Adjust" (highlighted).',
                shot: "owner/billing-adjust",
              },
              'Type the achieved amount in whole rupees and a note saying why (the note is required), then tap "Save adjustment".',
            ),
            next(
              "Your figure counts everywhere: the month's Achieved and Remaining, the Revenue page (where the line says Adjusted) and the Today line.",
            ),
            steps(
              'To undo it, tap "Back to calculated", write why, and tap "Back to calculated". The calculated figure counts again; Billing history keeps your adjustment.',
            ),
            note(
              "A one-time project can be adjusted once it is completed: until then nothing is achieved.",
            ),
          ],
          keywords: [
            "adjust",
            "override",
            "achieved",
            "discount",
            "system calculated",
            "owner adjusted",
            "back to calculated",
          ],
        },
        {
          id: "owner-planned-values",
          title: "Give a deliverable its own value",
          summary: "A month's amount is shared evenly; give one deliverable a value of its own.",
          blocks: [
            text(
              'A monthly or weekly project\'s amount is shared evenly by the month\'s planned deliverables. Billing lists them under "Planned deliverables · 4", each with its value and "Share" or "Own value".',
            ),
            steps(
              'Open the project, pick the month, tap Billing, then "Planned deliverables" to open the list.',
              {
                text: 'Tap "Set value" on the deliverable (highlighted).',
                shot: "owner/billing-planned",
              },
              'Type its value in whole rupees and tap "Save value".',
            ),
            next(
              "Its value comes off the top of the month's amount; the other planned deliverables share what is left. Potential stays the month's amount.",
            ),
            example(
              "The month is ₹30,000 for three reels, ₹10,000 each. Give Reel 1 ₹12,000: Reel 2 and Reel 3 are then ₹9,000 each.",
            ),
            note(
              "To undo it, tap \"Back to share\" on that deliverable. The values together can't be more than the month's amount: Billing says so if they would be.",
            ),
          ],
          keywords: ["value", "own value", "share", "split", "planned", "deliverable", "price"],
        },
        {
          id: "owner-billing-history",
          title: "See a project's Billing history",
          summary: "Every change to a project's money, who made it and when.",
          blocks: [
            steps("Open the project and tap Billing.", {
              text: 'Tap "Billing history" to open it: the changes, newest first (highlighted).',
              shot: "owner/billing-history",
            }),
            next(
              'The newest 20 changes, newest first: each with its day and time, who made it, and what changed, such as "Amount set to ₹10,000 (was ₹8,000)", "Marked billed on 3 Dec", "Advance ₹30,000 received", "Adjusted to ₹9,000: Discount agreed" or "Price of Reel 2 set to ₹2,000". Tap "Show older" for the 20 before them.',
            ),
            note(
              "Opening and closing the history doesn't change anything, and the phone's back button doesn't close it: it closes Billing.",
            ),
            note(
              `Billing history is yours alone. It is not part of the project's own History, which Admins see.`,
            ),
          ],
          keywords: ["history", "billing history", "changes", "audit", "who changed", "log"],
        },
        {
          id: "owner-today-revenue",
          title: "This month's revenue on Today",
          summary: "One line under Attendance, its amounts hidden until you tap Show.",
          blocks: [
            text(
              'The line under "Attendance" on Today reads "December revenue", then "₹ ••• of ₹ •••" and a Show button. The amounts are hidden, so they are not on screen when someone looks over your shoulder.',
            ),
            steps({
              text: "Tap Show (highlighted): the figures are fetched at that moment (a short grey bar while they come) and shown; tap Hide to hide them again. Tap the words to open Revenue.",
              shot: "owner/today-revenue",
            }),
            next(
              'It then reads "₹45,000 of ₹1,20,000": the month\'s Achieved, of its Potential, the same figures as the Revenue page. Under it is only what needs a look: "On hold ₹12,000" is the part still waiting on projects you put on hold, the same amount as the Revenue page\'s On hold; "2 not priced" means deliverables added this month still need a price; "1 with no amount" is a project of the month without an amount.',
            ),
            note(
              `The figures are never part of Today itself, only fetched when you tap, and they are hidden again whenever Today opens. If they can't load, the line says "Couldn't load"; Show tries again. Admins and ${CREW} never see this line.`,
            ),
          ],
          keywords: ["today", "revenue", "achieved", "hidden", "masked", "this month", "money"],
        },
      ],
    },
    {
      id: "stage-groups",
      title: "Stage groups",
      topics: [
        {
          id: "owner-what-group",
          title: "What a stage group is",
          summary: "A heading over a set of stages.",
          blocks: [
            text(
              'A stage group is a heading with its stages under it, such as "Shoot prep" with its steps. A list made before groups existed is one untitled group, with a "Name this group" button.',
            ),
            text(
              "A deliverable's line has a short bar with a part for each group. Open it to see each group's count (\"4/6\").",
            ),
          ],
          keywords: ["group", "stages", "heading"],
        },
        {
          id: "owner-add-group",
          title: "Add and fill a group",
          summary: "Add a group by hand, or from a preset.",
          blocks: [
            steps(
              'Tap "Add a group". In "New group", type a "Group name" and "One stage per line", then tap "Add group".',
              'Or tap "Add from a preset…". The preset is added as a new group named after it, and you can rename it.',
              'Type in "Add a stage" and press Enter to add one stage. Paste several lines to add several.',
            ),
            next("The new group appears with its stages under it."),
            note(
              "Only one group may be left without a name. A stage name must be unique within its group.",
            ),
          ],
          keywords: ["add a group", "preset", "name this group", "untitled"],
        },
        {
          id: "owner-reorder-stages",
          title: "Reorder groups and stages",
          summary: "Drag, or use Move up and Move down.",
          blocks: [
            steps(
              "On a laptop, drag the handle.",
              "On a phone, press and hold a stage until it lifts, then drag.",
              "Or open the ⋯ menu and tap Move up or Move down.",
              'To delete, tap "Remove stage", or "Remove group" (it confirms, and its stages go with it).',
            ),
            next("The order changes at once."),
            note("A stage moves within its own group. The limit is 100 stages in a list."),
          ],
          keywords: ["drag", "long press", "move up", "move down", "remove", "limit"],
        },
        {
          id: "owner-default-stages",
          title: "Change a project's default stages",
          summary: "New deliverables start with them. Old ones never change.",
          blocks: [
            steps("Open the project's ⋯ menu.", 'Tap "Default stages" and make your changes.'),
            next(
              "New deliverables start with these. Existing deliverables keep their own stages, so a change never touches them.",
            ),
            note("Removing a stage from a deliverable keeps its tick in the history."),
          ],
          keywords: ["default stages", "existing deliverables"],
        },
      ],
    },
    {
      id: "templates",
      title: "Presets and templates",
      topics: [
        {
          id: "owner-stage-presets",
          title: "Make a stage preset",
          summary: "A reusable checklist of stages.",
          blocks: [
            text(
              "A preset is a flat list of stages with a name (up to 80 characters), and up to 100 stages.",
            ),
            steps(
              "Open Settings, then Templates: Stage presets is the first section (on a phone, the Presets tab).",
              'Tap "Add preset" on the section\'s heading.',
              "Type the Name and the stages in order. Drag or use Move to reorder.",
              'Tap "Add preset" or "Save preset".',
            ),
            next(
              'Archive on a preset stops "New project" offering it; the message "‹name› archived" has Undo for a few seconds, and "Archived (n)" at the foot of the list has Restore later.',
            ),
            note("Projects that used a preset keep their stages."),
          ],
          link: { href: "/settings/templates#presets", label: "Open Stage presets" },
          keywords: ["preset", "checklist", "archive", "undo"],
        },
        {
          id: "owner-project-template",
          title: "Build a project template",
          summary: "A reusable project: repeat, stage groups and deliverables.",
          blocks: [
            text(
              'A project template has a Name, Repeats, "Default stage groups", "Deliverables" (with × N, and a deliverable-template picker), a Description and project field defaults.',
            ),
            steps(
              'Open Settings, then Templates, and tap "Add project template" beside Project templates.',
              'On a laptop a preview shows beside the form; tap "Add template" (or "Save template" when editing).',
              'On a phone, tap "Preview and save": the preview opens as its own step. Tap "Back to editing" to change something, or save from there.',
            ),
            next(
              'The toast says "Added ‹name›: New project offers it under Start from" ("Saved ‹name›" after an edit).',
            ),
            note(
              'With none yet, Templates says "No project templates yet: Add one to start projects faster." Save as template on a project makes one too. Templates are copies: editing one later never changes a project.',
            ),
          ],
          link: { href: "/settings/templates", label: "Open Templates" },
          keywords: ["project template", "build", "preview"],
        },
        {
          id: "owner-deliverable-template",
          title: "Make a deliverable template",
          summary: "A named kind of deliverable with its stage groups.",
          blocks: [
            text(
              "Use one when you repeat a kind of deliverable, such as a reel with the same steps every time.",
            ),
            steps(
              'Open Settings, then Templates, and tap "Add deliverable template" beside Deliverable templates.',
              'Give it a Name and its "Stage groups". A preview shows as you build.',
              'Tap "Add template" (on a phone, "Preview and save").',
            ),
            next(
              'The toast says "Added ‹name›: + Add deliverable offers it". Archiving asks "Why archive it" and says "Archived ‹name›: + Add deliverable no longer offers it".',
            ),
            note("Admins can edit and archive their own templates; you can do it for any."),
          ],
          link: { href: "/settings/templates", label: "Open Templates" },
          keywords: ["deliverable template", "reel", "post"],
        },
        {
          id: "owner-templates-list",
          title: "Preview, edit or archive a template",
          summary: "One Templates page: stage presets, deliverable, project and task templates.",
          blocks: [
            steps(
              "Open Settings, then Templates. It lists Stage presets, Deliverable templates and Project templates, then, under a line, Task templates. On a phone each is a tab.",
              "Type in the search box to find any of them by name, stage or deliverable.",
              'Tap "Preview" on a stage preset, deliverable or project template to see what work made from it gets.',
              'Tap a row to change it. To stop offering it, point at its row on a laptop and tap the archive box ("Archive ‹name›"); on a phone it is in the row\'s ⋯. Archive asks first.',
            ),
            next(
              'The message "‹name› archived" has Undo for a few seconds; later, "Archived (n)" at the foot of the list has Restore. Work already made from it does not change.',
            ),
            note(
              "The question's Archive button is plain, not red: nothing is destroyed. The template is only no longer offered, and Undo brings it back.",
            ),
          ],
          link: { href: "/settings/templates", label: "Open Templates" },
          keywords: [
            "archive",
            "undo",
            "edit template",
            "preview",
            "task template",
            "stage preset",
          ],
        },
        {
          id: "owner-templates-delete",
          title: "Delete a template for good",
          summary: "Only you can; work made from it keeps everything.",
          blocks: [
            steps(
              "Open Settings, then Templates.",
              'Point at the template or preset and tap its grey bin ("Delete ‹name›"); on a phone it is Delete in the row\'s ⋯. Only the Delete in the confirmation is red.',
              'Read the question: it says what uses it, such as "Used by 3 projects (2 still open)", and exactly what happens. Tap the red "Delete ‹name›", or "Keep it".',
            ),
            next(
              'It is gone from Templates and from every list that offered it, and it cannot be brought back. Projects, deliverables and tasks made from it keep all their stages, deliverables and months; a project\'s Details read "Template: ‹name› (deleted)".',
            ),
            note(
              "Deleting a task template first gives its reminders to every open task that follows it, so nobody's reminders change. Admins can archive their own templates but never delete one. To stop offering a template you may want again, use Archive instead.",
            ),
          ],
          link: { href: "/settings/templates", label: "Open Templates" },
          keywords: ["delete", "delete template", "remove template", "deleted", "bin"],
        },
        {
          id: "owner-save-as-template",
          title: "Save work as a template",
          summary: "Turn a good project or deliverable into a template.",
          blocks: [
            steps(
              "Open the project's ⋯ menu, or a deliverable's ⋯ menu.",
              'Tap "Save as template".',
              'Edit the "Template name", then save.',
            ),
            next(
              'The toast "Saved as the template …" has an "Open templates" action. The original stays as it is.',
            ),
            note(
              "A project template keeps the structure only: the repeat, its default stage groups and deliverables with their stages, never the description or custom field values. A deliverable template keeps its stage groups, with no ticks or dates.",
            ),
          ],
          keywords: ["save as template", "copy from project"],
        },
        {
          id: "owner-template-copies",
          title: "Templates are copies, never links",
          summary: "Editing a template never changes a project.",
          blocks: [
            text(
              "When you use a template or preset, its contents are copied in. Editing or archiving the template or preset later changes nothing that already exists. To change a running project, edit the project.",
            ),
            text(
              'In "Add deliverable", "Start from" can take a deliverable template. Admins can edit and archive their own templates; you can do it for any.',
            ),
          ],
          keywords: ["copy", "link", "edit template", "archive template"],
        },
      ],
    },
    {
      id: "recurring",
      title: "Monthly retainer, step by step",
      topics: [
        {
          id: "owner-retainer-walkthrough",
          title: "Set up a monthly retainer",
          summary: "From a stage preset to a project that renews itself.",
          blocks: [
            text(
              "This is the whole path for a client who gets the same work every month. You set it up once. After that, each month starts by itself.",
            ),
            steps(
              'Open Settings, then Templates, Stage presets: add a preset for each kind of checklist, such as "Shoot prep".',
              "Open Settings, then Templates: add a deliverable template for Reel and one for Post, using those presets.",
              'Add a project template called "Monthly retainer", with Repeats set to Monthly and the deliverables Reel × 4 and Post × 2.',
              {
                text: 'Open the client and tap "New project" beside Projects. Tap "Start from a template" (highlighted) and use "Monthly retainer". Name it, tap "Next" twice, check the preview, then tap "Create project".',
                shot: "owner/new-project",
              },
              'To adjust this month, tap ⋯ on the project, then "Add deliverable", for a one-off; or open a deliverable, tap ⋯, then "Edit stages". This changes this month only.',
              'At month end, answer "Keep ‹Month›\'s extra deliverables next month?" if the project asks, then open "Unfinished deliverables" and decide what is unfinished.',
              'After a good month, tap "Save as template" on the project so the next client starts from it.',
            ),
            example(
              "Sample Client has a Monthly retainer: Reel 1 to Reel 4 and Post 1 and Post 2. In this month's cycle you add one extra Reel with Add deliverable. Next month's cycle still starts with the usual six.",
            ),
            next("Each month a new cycle appears, with the deliverables list copied in."),
            note(
              "A project template's deliverables are built in the template builder. In New project you pick the template through “Start from a template”; New project itself has no deliverable-template picker.",
            ),
          ],
          link: { href: "/clients", label: "Open Clients" },
          keywords: ["retainer", "monthly", "recurring", "repeat", "setup", "walkthrough"],
        },
        {
          id: "owner-every-month",
          title: "What happens every month",
          summary: "A new cycle appears at 00:00 IST for Active clients.",
          blocks: [
            text(
              "A monthly project gets a new cycle on the 1st, and a weekly one on Mondays, at 00:00 IST. Each new cycle is filled from the deliverables list, with each line's stages. It runs only for Active clients and projects that are open. A Paused client gets no new cycles.",
            ),
            text(
              'You get a "cycle ready" notice at 8 am. A repeating project also gets its current period\'s cycle as soon as you create it.',
            ),
          ],
          keywords: ["new cycle", "automatic", "paused", "00:00", "1st"],
        },
        {
          id: "owner-start-early",
          title: "Start next month early",
          summary: "Name next month's deliverables before the month begins.",
          blocks: [
            steps(
              "Open the project's ⋯ menu.",
              'Tap "Start" followed by the period, such as the next month.',
              'Confirm "Start … now?".',
            ),
            next(
              "The cycle starts with the deliverables list, so you can name the deliverables ahead.",
            ),
            note("It is offered only shortly before the period begins (up to 7 days early)."),
          ],
          keywords: ["start early", "next month", "ahead"],
        },
        {
          id: "owner-deliverables-list",
          title: "Edit the deliverables list",
          summary: "What every new month starts with.",
          blocks: [
            text('It has one row per line. Each line has "Stages" and can be added with × N.'),
            steps(
              'Open the repeating project\'s ⋯ menu and tap "Deliverables list".',
              "Add lines with × N, or rename them.",
              'While this month is running, an add asks "Also add ‹title› to ‹October 2026›?": "Add to ‹October› too" also adds it to this month with its stages; "From ‹November›" starts it next month.',
              'Tap "Stages" on a line to set its stages.',
            ),
            next("Every month starts with these, from the next period."),
            note('To add something to the running month only, use "Add deliverable" instead.'),
          ],
          keywords: ["deliverables list", "every month", "lines"],
        },
        {
          id: "owner-keep-extras",
          title: "Keep a month's extra deliverables",
          summary: "At month end, say whether this month's extras repeat.",
          blocks: [
            text(
              'Near the end of a month, a repeating project that gained deliverables this cycle asks "Keep ‹Month›\'s extra deliverables next month?" (a weekly one: "next week?"). It lists the ones added this cycle that are not on the deliverables list, and says: "Yes adds them to the deliverables list from ‹Month›; No leaves the list as it is."',
            ),
            steps(
              "Open the project and read the card at the top.",
              'Tap "Yes, keep them" to add them to the deliverables list.',
              'Or tap "No": the list stays as it is.',
            ),
            next(
              'Yes adds them for later cycles only: this month and any cycle already started stay as they are. The toast says, for example, "2 deliverables added to the deliverables list from November 2026".',
            ),
            note(
              "The card shows from 6 days before the month's last day to 7 days after (a weekly project: from its last 2 days to 2 days after), once per cycle. Either answer is kept and the card goes. Carried and closed deliverables are not extras.",
            ),
          ],
          keywords: ["extra", "keep", "month end", "deliverables list", "next month", "yes no"],
        },
        {
          id: "owner-carry",
          title: "Decide what to do with unfinished deliverables",
          summary: "Carry forward, leave pending, or close.",
          blocks: [
            text(
              'When a cycle ends with deliverables unfinished, the project shows a link: "… has ended: N unfinished deliverables to decide". It opens "Unfinished deliverables", grouped by project and cycle.',
            ),
            steps(
              "Open the link, then select the deliverables, or none to act on all rows.",
              'Tap "Carry N forward" to move them into the next cycle.',
              'Tap "Leave N pending" to leave them where they are.',
              'Tap "Close…" on a row to close it. Pick "Not needed this month" or "Not delivered", then write "Why close it".',
            ),
            next('Empty screen: "Nothing to decide."'),
            note(
              "On an Inactive client, Carry forward is hidden: close them or leave them pending. If the client is not Active, the next cycle takes only carried deliverables.",
            ),
          ],
          link: { href: "/clients/items/decide", label: "Open Unfinished deliverables" },
          keywords: ["carry forward", "leave pending", "unfinished", "month end"],
        },
        {
          id: "owner-client-deliverables",
          title: "See every client's deliverables",
          summary: "One list of open deliverables, late first.",
          blocks: [
            text(
              '"All deliverables" groups every client\'s open deliverables by when they are due: Late, This week (up to Sunday), Later, No date and On hold. Each line is a name, its client (and the month, when it is another one) and its date, or who runs the client and how late it is.',
            ),
            steps(
              'Open Clients, then tap "All deliverables" under the list.',
              "Under State choose Open, Overdue (the late ones only) or On hold.",
              'Narrow by client, by Admin ("Yours" holds the clients you run and the clients without an Admin) or by project, or search by name.',
              "Tap a line to open that deliverable on its project.",
            ),
            next(
              "When any are late, Today's Attention names whose they are in red (\"Ravi's clients · 2 overdue\"). Tap the line for By Admin.",
            ),
          ],
          link: { href: "/clients/items", label: "Open All deliverables" },
          keywords: ["overdue", "late", "across clients", "all deliverables"],
        },
      ],
    },
    {
      id: "settings",
      title: "Settings",
      topics: [
        {
          id: "owner-settings-overview",
          title: "What each Settings section does",
          summary: "One line on every section.",
          blocks: [
            steps(
              { text: "Open Settings (Thresholds highlighted).", shot: "owner/settings" },
              "Company: the company name and the timezone everything runs on.",
              "Days off & holidays: weekly off days and the holiday list.",
              "Thresholds: reminders, escalations, the logout nudge and the email cap.",
              "Notifications: who cannot be reached by push, and why, and the emails held back by the daily limit.",
              "Expenses: expense categories, when a claim needs a receipt photo, and your pay day.",
              "Job titles: the titles people can be given.",
              "Task types: the kinds of task, their order and what each asks for.",
              "Custom fields: extra fields on clients and contacts.",
              "Templates: stage presets, deliverable, project and task templates, on one page.",
              "Google Drive: the studio's Google account client work is archived to, and its space.",
            ),
            text(
              "The sections sit in groups named by what they hold: Company and working days; Team (Notifications, Job titles); Lists, templates and integrations. Each row says in one line what is set now, such as “Sunday · next Fri 25 Dec, Christmas”. A line in amber waits for you: someone can't be reached, emails were held back today, or Google Drive needs reconnecting. Help opens How MaxOff works: beside the lists on a laptop, at the foot on a phone. Admins can open Notifications, Job titles, Custom fields and Templates. The rest are yours alone.",
            ),
          ],
          link: { href: "/settings", label: "Open Settings" },
          keywords: ["settings", "company", "configure"],
        },
        {
          id: "owner-thresholds",
          title: "Set reminders and limits",
          summary: "How soon MaxOff nudges, escalates and goes quiet.",
          blocks: [
            text(
              'Thresholds holds the timings that drive reminders, in five groups: Working day, Approvals, Tasks, Client work and Notifications. Each group is one row with a line saying its current values, such as "Not noted: remind every 2 h → Admin at 4 h → Owner at 8 h".',
            ),
            steps(
              "Open Settings, then Thresholds.",
              'Tap "Tasks" to open it.',
              {
                text: 'Set "Acknowledgement reminder (hours)" (highlighted).',
                shot: "owner/thresholds",
              },
              'Set "Escalate to the Admin after (hours)", "Escalate to the Owner after (hours)", "Overdue escalation (hours)", "Workload warning (tasks due that day)" and the Default reminders.',
              {
                text: 'In "Working day": the "Working hours" switch (highlighted; late starts, the end time and "Ask to leave early"; off, Start day and End day work as before), "Work starts", "Work ends", "Late after (minutes)" (it says, for example, "Started at 10:16 am counts as late"), how long an early-leave request waits for you, "End-of-day reminder" and "Late End day until".',
                shot: "owner/thresholds-working-day",
              },
              {
                text: 'In "Approvals": how often urgent tasks remind you (highlighted), the times for high priority and the daily time for medium and low.',
                shot: "owner/thresholds-approvals",
              },
              'In "Client work": when an Admin\'s overdue deliverables reach you (in your 08:00 morning message) and when undecided cycles escalate. In "Notifications": quiet hours, the email cap and the weekly summary\'s day.',
              'Tap "Save thresholds". It stays at the bottom of the screen and saves every group\'s changes at once.',
            ),
            next("A group with a value to fix opens by itself, with the message under the field."),
            note("The timings drive the reminders and escalations people receive."),
          ],
          link: { href: "/settings/thresholds", label: "Open Thresholds" },
          keywords: ["reminder", "escalate", "quiet hours", "email cap", "workload"],
        },
        {
          id: "owner-google-drive",
          title: "Connect Google Drive",
          summary: "Link the studio's Google account, where every file of a task is saved.",
          blocks: [
            text(
              'Settings, then Google Drive shows whether Drive is connected, which Google account it uses and how much space is left ("640 GB free of 2 TB"). Only you see this section.',
            ),
            steps(
              "Open Settings, then Google Drive.",
              {
                text: 'Tap "Connect Google Drive" (highlighted). Google opens: choose the studio\'s account and allow access.',
                shot: "owner/drive",
              },
              'Google sends you back to MaxOff, which says "Google Drive is connected."',
            ),
            next(
              'MaxOff makes one folder called "MaxOff" in that Drive. Files handed in on tasks, sent through upload links or copied from Drive links are saved there, filed as Clients, then the client, then the month (2026-12), then the task, starting with the day its folder was made ("10 - Brand reel"); a task with no client goes under Internal.',
            ),
            text(
              "MaxOff only ever sees the files it made there, never your other files. That changes only once the studio's own Google app is set up: this section then asks you to reconnect once, and Google asks to let MaxOff see and manage the whole Drive, which copying files from Drive links needs: from then on, tasks offer \"Paste a Drive link\". MaxOff never changes a file it didn't make.",
            ),
            text(
              'Every morning MaxOff checks the space and tells you once when the Drive is 80% full and once more at 90%. If Google stops letting MaxOff in (a changed password, or access removed in your Google account), you get a notification and the section says "Needs reconnecting": tap "Reconnect" and choose the same Google account. With another one nothing changes, and the section names the account it expects.',
            ),
            text(
              '"Use another account" switches to a different Google account; nothing is moved or deleted from the old one. It is there until the studio\'s own Google app is set up: only the account that made that app can connect through it. "Disconnect" stops MaxOff using the account until you connect again; everything already in Drive stays where it is.',
            ),
            note(
              "Connect the studio's own Google account, not a personal one: the files belong to whoever owns that account.",
            ),
          ],
          link: { href: "/settings/drive", label: "Open Google Drive settings" },
          keywords: ["drive", "google", "archive", "storage", "space", "backup", "connect"],
        },
        {
          id: "owner-reachability",
          title: "See who cannot be reached",
          summary: "People who will not get push notifications.",
          blocks: [
            text(
              'Settings, Notifications starts with "Can\'t be reached": each person once, why, their device and the last delivery that worked. Everyone else is one line under it, "Can be reached" with how many: tap it to see them, tap it again to close. When everyone is fine it says "Everyone can be reached." There is also a warning if the server is not set up for push. An Admin sees only the people on their open tasks.',
            ),
            text(
              "Emails the daily limit held back are here too, for today and yesterday, with the limit that held them (\"3 emails held back today\"). The limit per person can be changed: tap the line to open Thresholds. The email plan's own limit can't be changed in MaxOff. They are no longer on Today; the Notifications line in Settings says today's in amber.",
            ),
          ],
          link: { href: "/settings/notifications", label: "Open Notifications settings" },
          keywords: ["push", "unreachable", "device", "reachability", "held back", "email limit"],
        },
        {
          id: "owner-task-types",
          title: "Edit task types",
          summary: "The kinds of task, their order and what each asks for.",
          blocks: [
            text(
              "Only you can change task types. They set the list in New task, and event types ask for a date, a location and a purpose.",
            ),
            text(
              '"Takes files" is on for every type to start with: its tasks have a place called Uploads, for photos, videos and files that go to the studio\'s Drive. Open a type that never has any, such as a meeting or a call, untick "Takes files" and Save. Its tasks then have no Uploads: nobody can add files or make an upload link on them, and its row says "no files". A task can always be marked done without files.',
            ),
          ],
          link: { href: "/settings/task-types", label: "Open Task types" },
          keywords: ["task type", "event", "types", "takes files", "uploads", "hand-in"],
        },
        {
          id: "owner-job-titles",
          title: "Edit job titles",
          summary: "Titles are labels. They do not change what anyone can do.",
          blocks: [
            text(
              "Job titles are the titles you can give people. They are only labels. What a person can do depends on their role: Owner, Admin or " +
                CREW +
                ".",
            ),
            text(
              'Every Settings list works the same way: "Add ‹thing›" at the top of the list ("Add job title", "Add task type") opens a form. Tap a row to change it, on a laptop and on a phone. The rest is on the row: on a laptop, point at it and Move up, Move down, Rename or Edit, Archive and Delete appear in place of the ⋯ (a finger taps the ⋯ instead; on a tablet they are always there); on a phone, tap its ⋯. Archive asks first, and its message has Undo for a few seconds; whoever already has the value keeps it. Later, open "Archived (n)" at the foot of the list: Restore brings a row back, and Delete removes one nothing else ever used. Holidays are simpler: a holiday still ahead has only its bin.',
            ),
          ],
          link: { href: "/settings/job-titles", label: "Open Job titles" },
          keywords: ["job title", "designer", "editor", "role"],
        },
        {
          id: "owner-delete-unused",
          title: "Delete something nobody used",
          summary: "Only what nothing ever pointed at goes; the rest you archive.",
          blocks: [
            steps(
              {
                text: 'In Settings, open Job titles, Expenses, Task types or Custom fields and point at a row and tap its grey bin ("Delete ‹name›", highlighted); on a phone it is Delete in the row\'s ⋯. Only the Delete in the confirmation is red.',
                shot: "owner/delete-unused",
              },
              'For a draft client or a contact, open its ⋯ menu and tap the red "Delete".',
              'MaxOff checks first. If nothing ever used it, tap the red "Delete ‹name›", or "Keep it".',
            ),
            next("It is gone for good, from every list and picker. Its name stays in the history."),
            note(
              'Anything something else ever used stays: a title someone once held, a category on any claim (paid ones too), a type on any task or template, a field with a value now or in the past, a draft with a contact or a note. Its own history never stops a Delete: renaming, editing, reordering, archiving or restoring it is fine. The question then says "In use — archive it instead." and offers only Close. A draft client has no Archive; it simply stays a draft. Admins never see Delete.',
            ),
          ],
          link: { href: "/settings/job-titles", label: "Open Job titles" },
          keywords: [
            "delete",
            "unused",
            "remove",
            "in use",
            "job title",
            "expense category",
            "task type",
            "custom field",
            "draft client",
            "contact",
          ],
        },
        {
          id: "owner-custom-fields",
          title: "Add custom fields",
          summary: "Extra fields on clients and contacts.",
          blocks: [
            text(
              "Custom fields add your own questions to client and contact forms. A field can be for everyone, or for one client only. They appear in New client and on the client's details.",
            ),
          ],
          link: { href: "/settings/custom-fields", label: "Open Custom fields" },
          keywords: ["custom field", "extra field", "gstin"],
        },
        {
          id: "owner-days-off",
          title: "Set days off and holidays",
          summary: "Weekly off days and the holiday list.",
          blocks: [
            text(
              'Days off & holidays holds the weekly off days and the list of holidays, year by year ("Fri 25 Dec"). On those days the Attendance line on Today reads "Day off", and counts only who came in.',
            ),
            note(
              'A holiday still ahead has a bin ("Remove ‹name›"). On its day and after it stays, with no bin: it already counted for attendance and leave.',
            ),
          ],
          link: { href: "/settings/days-off", label: "Open Days off" },
          keywords: ["holiday", "weekly off", "sunday", "day off"],
        },
      ],
    },
    {
      id: "notifications",
      title: "Alerts and your phone",
      topics: [
        {
          id: "owner-alerts",
          title: "Use the Alerts screen",
          summary: "Every notification, one tap from what it is about.",
          blocks: [
            text("Alerts lists your notifications, grouped by day, 20 to a page."),
            steps(
              "Open Alerts.",
              "Tap All or Unread to switch the list.",
              'Tap "Mark all read" to clear the unread count.',
              "Tap a notification to open what it is about.",
            ),
            next('The back control then reads "Alerts".'),
            note('Empty states read "Nothing yet" and "You\'re all caught up".'),
          ],
          link: { href: "/notifications", label: "Open Alerts" },
          keywords: ["alerts", "unread", "mark all read"],
        },
        {
          id: "owner-push",
          title: "Turn on push notifications",
          summary: "Set it up once on each device, from Me.",
          blocks: [
            steps(
              'Open Me and tap "Notifications".',
              'Tap "Turn on" (or "Turn on here").',
              "Allow notifications when your phone asks.",
            ),
            next('It then says "Notifications are on for this device".'),
            note(
              "On an iPhone, add MaxOff to your Home Screen first. The same screen shows the steps. The list of your devices says where your notifications go.",
            ),
          ],
          link: { href: "/me", label: "Open Me" },
          keywords: ["push", "device", "iphone", "allow notifications"],
        },
      ],
    },
    {
      id: "help",
      title: "Help and troubleshooting",
      topics: [
        missingButtonTopic(
          "Almost every button is yours as the Owner. If one is missing, it usually depends on the step the item is at. A completed project is read-only until you Reopen it. Mark done is inside an open deliverable: at its foot once every stage is ticked, in its ⋯ before that. Add deliverable and Select deliverables are in the project's ⋯, or on its page when you run the client. Approve on a task appears only after the primary owner marks it done. On the client side, there is no New project on an Inactive client, and Activate appears only once an Admin is assigned. If the button should be there and is not, reload the app from Me.",
        ),
        twoStepTopic(
          "Your own phone broke, and nobody else can have it: add the key you kept to an authenticator app on the new one, and enter its code. If the key is gone too, or somebody may have the phone, one written step in Supabase signs you out everywhere and lets you in with your password. It is in MaxOff's two-step sign-in runbook: keep that page with the key, since this guide needs you signed in.",
          ['Tap "Copy the key" and keep it where you keep your passwords. A lost phone needs it.'],
        ),
        ...COMMON_HELP_TOPICS,
      ],
    },
  ],
};
