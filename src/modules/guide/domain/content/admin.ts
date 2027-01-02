import { ROLE_LABELS } from "@/core/lib/role-labels";

import type { Guide } from "../types";
import { COMMON_HELP_TOPICS, missingButtonTopic, twoStepTopic } from "./common";

const CREW = ROLE_LABELS.staff;

/** The Admin's guide: only what an Admin can see and do (ROADMAP 6b.14). */
export const ADMIN_GUIDE: Guide = {
  role: "admin",
  sections: [
    {
      id: "getting-around",
      title: "Getting around",
      topics: [
        {
          id: "admin-navigation",
          title: "Find your way around",
          summary:
            "Move between screens with the sidebar on a laptop or the bottom bar on a phone.",
          blocks: [
            {
              kind: "text",
              text: "On a laptop the sidebar lists Today, Approvals, Clients, Tasks, Calendar, People, Reports, Attendance, Claims and Settings. On a phone the bottom bar shows Today, Approvals, Tasks and Calendar, and a More cell holds the rest. With very large text set on the phone, the bar shows its icons only. To get more room on a laptop, click the panel button at the top of the sidebar, beside MaxOff: the sidebar shrinks to its icons, and pointing at an icon shows its name. Click the M at the top to bring the names back. Ctrl+\\ (⌘\\ on a Mac) does the same. MaxOff remembers your choice on that computer.",
            },
            {
              kind: "steps",
              steps: [
                { text: "Open Today. It is the first screen.", shot: "admin/today" },
                "On a phone, tap More in the bottom bar.",
                "Pick Reports, Clients, People or Settings.",
                "Tap the Me row near the bottom of the sheet for your own page, or Help under it for this guide.",
              ],
            },
            {
              kind: "next",
              text: "The screen you picked opens. A number on a tab or on More counts what is waiting for you.",
            },
            {
              kind: "note",
              text: "There is no tab for your own leave. It lives on Me, under Attendance.",
            },
            {
              kind: "text",
              text: "On a phone each screen has one bar at the top: the back arrow (or, on a main tab, the small MaxOff “M”, which takes you to your home screen), the title, the screen's ⋯ menu when it has one, and the bell. A ⋯ menu opens as a sheet from the bottom; back closes it.",
            },
          ],
          link: { href: "/today", label: "Open Today" },
          keywords: [
            "menu",
            "sidebar",
            "more",
            "navigation",
            "tabs",
            "title bar",
            "sheet",
            "collapse",
            "expand",
          ],
        },
        {
          id: "admin-bell-me",
          title: "The bell and Me",
          summary: "Open your alerts and your own page.",
          blocks: [
            {
              kind: "text",
              text: "The bell sits in the title bar on a phone and at the top right on a laptop. Your own Attendance and Claims are in the sidebar on a laptop and under More on a phone (and on Me). Me is your own page, one line each: you (tap your name for your sign-in email, phone, Edit profile and photo), Attendance and Claims, Your freelancers when you coordinate one, Notifications (tap it to turn them on here, see Your devices and send a test), Two-step sign-in (On or Off, your own choice), Theme, How MaxOff works (this guide), Your information and Reload app, then Sign out of this device with the app's version under it. Help, this guide, is also under Me in the More sheet on a phone and at the foot of the sidebar. On a laptop, your photo (or initials) at the top right opens Me in one click. On a phone, More → Appearance opens a small sheet: tap Light, Dark or System; the sheet closes and the More row shows your choice, such as Appearance · Dark. Back then closes More.",
            },
            {
              kind: "steps",
              steps: [
                "Tap the bell to open Alerts.",
                "Tap Me (in the More sheet on a phone; on a laptop, your photo at the top right).",
                "Tap the line you need, for example Attendance.",
              ],
            },
            {
              kind: "next",
              text: "The bell shows how many alerts are unread. The line you tapped opens its screen.",
            },
            {
              kind: "note",
              text: "Your own attendance, leave and devices are all on Me, not in the sidebar.",
            },
          ],
          link: { href: "/me", label: "Open Me" },
          keywords: ["profile", "bell", "alerts", "me", "appearance", "dark", "theme"],
        },
        {
          id: "admin-weak-signal",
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
              text: "Retry never makes a second copy. If you were adding something (a task, a suggestion, a client, a contact, a project, a deliverable, an expense claim or a chat message) and it was saved before the signal dropped, Retry finds it instead of adding it again. If you changed something in between, MaxOff says it was already saved with the first details: close the form and check it there. Most forms that got no answer say “It may already be saved” when you close them, and the list behind is read again. If it still looks old, pull it down on a phone, or reload the page on a laptop.",
            },
            {
              kind: "note",
              text: "In a task’s Chat, a message that has not reached MaxOff stays in the conversation as “Not sent yet”. Tap Retry, or just send the next one: they go in the order you wrote them. Stay on the task until they have gone.",
            },
            {
              kind: "note",
              text: "Some forms, a leave request for example, have no Retry and say it “may or may not have been saved. Check before trying again.”: look for it first. With no connection at all, a band at the bottom says so, and buttons that save wait until you are back online.",
            },
            {
              kind: "note",
              text: "Going back never loses what you typed in a leave request, a claim, an extra work note, a client or a contact: MaxOff asks first, and “Keep editing” returns to it.",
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
          id: "admin-today-overview",
          title: "Read your Today screen",
          summary: "See what needs you now, from your own day down to the work you run.",
          blocks: [
            {
              kind: "text",
              text: "Today updates by itself. Each line is what it is, when, and who has it; tap the line for the rest. The order is: your attendance strip, “Date N deliverables” (only while some of your clients’ deliverables have no planned date), Needs you, Team today (who is booked, free or away today), Client work, My tasks, My clients and Issues, then This week. On a laptop, Team today and This week are a column on the right. A section with nothing in it is not shown: an empty Needs you is one quiet line, “Nothing needs you right now”, and with no client work due you see “No client work due this week.” under My clients.",
            },
            {
              kind: "steps",
              steps: [
                "Start with the attendance strip at the top: it is your own day.",
                "If “Date 4 deliverables” shows, tap a client’s line (or Set dates for all of them), tap a day under each deliverable or pick another day, and tap Save. The card goes once each has a date.",
                {
                  text: "Open Needs you (highlighted) and clear what is waiting for your check.",
                  shot: "admin/today",
                },
                "Glance at Team today to see who is booked and who is free (“See who's free today” explains it).",
                "Look at Client work for deliverables due soon, then at My clients: each one says what is overdue, how many tasks are open and how many deliverables are done.",
                "Check My tasks, then This week for what is coming.",
              ],
            },
            {
              kind: "next",
              text: "As you clear things, they leave the list. The screen updates by itself.",
            },
            {
              kind: "note",
              text: "Today answers one question: what needs me now? Anything not on it can wait.",
            },
            {
              kind: "note",
              text: "If it says “Couldn’t load your client work.”, the signal dropped while Today was opening. The rest still works and nothing was changed: tap “Try again”.",
            },
          ],
          link: { href: "/today", label: "Open Today" },
          keywords: ["home", "dashboard", "first screen"],
        },
        {
          id: "admin-today-needs-you",
          title: "What “Needs you” holds",
          summary: "Tasks to check, suggestions to decide and late work.",
          blocks: [
            {
              kind: "text",
              text: "Needs you lists tasks waiting for your check, suggested tasks to decide, unfinished deliverables to decide and tasks flagged late (a red chip saying how late, such as “2 days late” or “3 h late”) or Not noted. Under a task’s name is when it is and who has it: “Today · 11 am – 1 pm · Meera”. A task that is not noted names whoever still has to note it, and its chip says for how long: “Not noted · 25 h”. The client and the place are on the task itself, one tap in.",
            },
            {
              kind: "steps",
              steps: [
                "Open Today.",
                "Find the Needs you list.",
                "Tap a line to go straight to it.",
              ],
            },
            {
              kind: "example",
              text: "“2 tasks waiting for your check” opens Approvals. “1 suggested task to decide” opens Suggested tasks.",
            },
            {
              kind: "next",
              text: "The line you tap opens the screen where you can act. When nothing is left it says “Nothing needs you right now.”",
            },
            {
              kind: "note",
              text: "A line stays until you have dealt with it.",
            },
          ],
          link: { href: "/approvals", label: "Open Approvals" },
          keywords: ["needs you", "waiting", "overdue", "not noted"],
        },
        {
          id: "admin-team-today",
          title: "See who's free today",
          summary: "The Team today card: who is booked, free or away.",
          blocks: [
            {
              kind: "text",
              text: "Team today is a line per person, by first name (with the last name’s initial when two people share it, “Ravi K”; the full name on hover). Booked first, by start time, with who booked them: “Ravi · 2 – 4 pm · booked by Asha”, and a dot in the booking type’s colour (the type’s name shows on hover), or “Free from 1 pm” once their bookings are over. Someone away who is still booked shows both: “2 – 4 pm · booked by Asha · on leave”. Then everyone free all day, together on one line: “Free all day · Arjun, Asha, Joel”. Then away: “On leave”, “Half day”, or an amber hourglass beside the name of someone whose leave request is still waiting, booked or not. It shows bookings and leave only, never attendance. Freelancers are not on it: their availability is not tracked. Only an event type, such as Shoot / Site Visit or Meeting, books people: a shoot saved as a Normal task leaves the person Free here and on the Calendar, so choose the right type in New task.",
            },
            {
              kind: "steps",
              steps: [
                "Open Today. On a laptop Team today sits on the right above This week; on a phone it comes right after Needs you.",
                "When the list is long, tap “Show all 11 · 6 free · 1 on leave” to see everyone in place: it says how many are free and who is away among the names it hides. “Show fewer” folds it again.",
                "Tap “Calendar ›” to open today on the Calendar, where the Day says who is booked, by whom and when, and who is free, and “+ New task” books someone.",
              ],
            },
            {
              kind: "note",
              text: "The Owner shows on the list only when booked, never as free or on leave. Nothing is booked from the card: it is an overview.",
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
          id: "admin-today-other",
          title: "Client work, My tasks, This week and Issues",
          summary: "What each lower section on Today shows.",
          blocks: [
            {
              kind: "text",
              text: "Client work lists deliverables on your clients that are overdue or due this week, each with its client and the day it is planned; its project and its stages are one tap in. After the first five, “See all N” opens the rest. Each row offers “Next: ‹stage›”, which ticks that stage with Undo, until every stage is ticked; then it offers Mark done. My clients is the clients you run, each with what is overdue first (marked red), then how many tasks are open and how many deliverables are done (“1 overdue · 3 open tasks · Deliverables 4/6 done”); one that is not Active shows its state beside its name (for example “· Paused”). My tasks shows your own tasks that are not noted (the amber “Note it” chip), have changes requested, are overdue or are due today. A shoot, visit or meeting says its day and time, and its deadline when that is not its end (“Mon 21 Dec · 2 – 4 pm · due today, 6 pm”). This week shows the next seven days, one line each, the time and then the name: holidays, events, your own deadlines (“Due 6 pm”) and your own leave. The place is on the event itself, one tap in. Issues appears only when something is wrong on a task you created or check: an assignee on leave on a deadline day, or someone who can’t be reached. Each issue shows the reason as a chip, such as “On leave”, with the plain words under the task. Tap anywhere on a task row, its chips included, to open the task.",
            },
            {
              kind: "note",
              text: "Issues covers only your own tasks. It is hidden when there is nothing to show.",
            },
          ],
          link: { href: "/today", label: "Open Today" },
          keywords: ["issues", "this week", "my tasks", "my clients"],
        },
      ],
    },
    {
      id: "attendance-leave",
      title: "Your attendance and leave",
      topics: [
        {
          id: "admin-start-end-day",
          title: "Start and end your day",
          summary: "Mark when you begin and finish work.",
          blocks: [
            {
              kind: "text",
              text: "Your attendance strip has one button. Before you start it says “Start your day · work starts 10 am”, and Start day shows the time it will record. On an approved leave day the strip says “You’re on leave today” with “I’m working today”, and on a day off “I worked today”. The working hours apply to you as to everyone who records attendance: a start more than 15 minutes late asks for one line (“You’re starting 22 minutes late”, shown after as an amber “Late 22 min”), and before your end time (6 pm, or later on a shoot day) End day reads “Ask to leave early”. With no signal, Start day and End day say “No network, tap again.”: nothing was sent, so tap again when the signal is back. If your start is late by then, the reason already says when you first tried, by your phone’s time, and the Owner can clear the Late if that was in time.",
            },
            {
              kind: "steps",
              steps: [
                "Open Today.",
                "Tap Start day when you begin work.",
                "When you finish, tap End day.",
                {
                  text: "Before your end time, tap “Ask to leave early” (highlighted), say why and tap “Ask the Owner”. Only the Owner answers: approved, your day ends at the time you asked and the strip offers “Any expenses to claim today?”; “Stay”, carry on until your end time. With no answer in 30 minutes, End day comes back and the day is marked “Left early, not answered”.",
                  shot: "admin/start-end-day",
                },
                "Read “End your day?” and confirm. It is final.",
                "Answer “Any expenses to claim today?” with No or Yes.",
              ],
            },
            {
              kind: "next",
              text: "Your day is recorded. The Owner decides attendance.",
            },
            {
              kind: "text",
              text: "Your days are on Me, under Attendance, on the Attendance tab, a month at a time. Each day is one line with its start and end times; on a working day, a time that was never recorded reads “Not recorded”. A word is added only when the day was not an ordinary one, such as “Late 22 min”. Tap a day to see how it was recorded, the Owner’s reason, and, for the last 7 days, “Add overtime note”. Something wrong with a day? Ask the Owner to correct it. Corrections sit beside the original; history is never overwritten.",
            },
            {
              kind: "note",
              text: "Only the Owner decides attendance, early leave and “Stay until”. Asked to stay late on a day ahead, you get an alert at once, and that morning the strip says “Stay until 8 pm today”. You never decide anyone else’s day and get no one else’s late or early-leave alerts, and your own is never overwritten: a correction sits beside the original. On leave, a half day asks “Morning off” or “Afternoon off”.",
            },
          ],
          link: { href: "/leave/attendance", label: "See your attendance" },
          keywords: ["attendance", "check in", "start day", "end day", "working"],
        },
        {
          id: "admin-request-leave",
          title: "Ask for leave",
          summary: "Ask for a full day, a half day or comp leave.",
          blocks: [
            {
              kind: "text",
              text: "Your leave is on Me, under Attendance: request leave, change or cancel it, and see how each day was recorded.",
            },
            {
              kind: "steps",
              steps: [
                "Open Me, then Attendance.",
                "On the Leave requests tab, tap Request leave.",
                "Choose the Kind of leave: Leave, Half day or Comp leave. With half a day of comp leave you can also choose “Full day: ½ comp + ½ leave” and pick which half is comp.",
                "If you have comp leave, the line above the dates says how much is left. Pick the Date, or the First day and Last day (an empty one reads “Choose a date”; tap it to open the calendar); MaxOff shows how long it is under them, such as “2 days”.",
                "Add a reason if you like (it is optional) and send it.",
              ],
            },
            {
              kind: "next",
              text: "The request shows under Coming up, as Waiting. The Owner approves or declines it, and you can open it and withdraw it while it waits.",
            },
            {
              kind: "note",
              text: "Comp leave appears in the list only when you have credit to use. One day can have its morning and its afternoon off as two half days of different kinds; MaxOff says which half is already taken.",
            },
          ],
          link: { href: "/leave", label: "Open Attendance" },
          keywords: ["holiday", "time off", "half day", "comp leave", "vacation"],
        },
        {
          id: "admin-change-leave",
          title: "Change or take back a request",
          summary: "Change, withdraw or ask to cancel a leave request.",
          blocks: [
            {
              kind: "text",
              text: "Change edits a request. Withdraw takes back a request that is still waiting. Ask to cancel asks the Owner to cancel leave that was already approved.",
            },
            {
              kind: "steps",
              steps: [
                "Open Me, then Attendance.",
                "On the Leave requests tab, tap the request. Coming up is first, the nearest on top; then Past.",
                "Tap Change, Ask to cancel or Withdraw.",
                "Confirm.",
              ],
            },
            {
              kind: "example",
              text: "Waiting, with an hourglass, means the Owner has not decided. Approved and Not approved are the Owner’s decision. Withdrawn is you taking it back. Replaced means a change took its place. Cancelled means the leave was cancelled.",
            },
            {
              kind: "next",
              text: "The word on the row updates. A change to approved leave stands as a new request that names what it changes, such as “Change of leave on 1 Feb – 3 Feb 2027”; the approved leave stays as it is until the Owner decides.",
            },
            {
              kind: "note",
              text: "An opened request shows only what you can do next. All the requests you took back are behind the last line of the list, such as “2 withdrawn”.",
            },
          ],
          link: { href: "/leave", label: "Open Attendance" },
          keywords: ["withdraw", "cancel leave", "status", "waiting", "approved"],
        },
        {
          id: "admin-extra-work-expenses",
          title: "Extra work and your own expenses",
          summary: "Note overtime and claim your own expenses from Me.",
          blocks: [
            {
              kind: "text",
              text: "Me has a row called Claims, with two tabs, Extra work and Expenses: note overtime and days off worked, and claim what you spent for work.",
            },
            {
              kind: "steps",
              steps: [
                "Open Me, then Claims.",
                "Choose the Extra work or Expenses tab.",
                "Add your entry and send it.",
              ],
            },
            {
              kind: "next",
              text: "The Owner decides every entry; an hourglass means it still waits. Tap an entry for the rest: the Owner’s answer, the receipt photo, or Withdraw on a claim that waits.",
            },
            {
              kind: "text",
              text: "Expenses are grouped by where they stand, each saying how many: To be paid first, with its sum, then Waiting for the Owner, Rejected and Paid. On Extra work, the Comp leave line at the top says what you have to use; tap it to see each day granted.",
            },
            {
              kind: "note",
              text: "You see only your own entries.",
            },
          ],
          link: { href: "/leave/extra-work", label: "Open Claims" },
          keywords: ["overtime", "expenses", "claim", "extra work", "to be paid", "receipt"],
        },
      ],
    },
    {
      id: "tasks",
      title: "Tasks",
      topics: [
        {
          id: "admin-tasks-screen",
          title: "The Tasks screen",
          summary: "See what needs you, then every open task by deadline.",
          blocks: [
            {
              kind: "text",
              text: "Needs you comes first, a row for each: tasks waiting for your check (the chip says “Waiting for check”, with “Urgent” or “High” beside it and a line under it when someone still hasn’t noted the task; Approvals has them too), suggested tasks to decide, and tasks flagged late (a red chip saying how late, such as “2 days late”), Changes requested or Not noted (your own note to give is the amber “Note it” chip). “Upcoming shoots and visits” comes next: each shoot, visit or meeting you can see from today to six days ahead, soonest first, with its day, time, place and people; one listed there is not repeated under Open tasks, and one that needs you (late, or not noted) is under Needs you only, with everyone on it, until it no longer does. Open tasks follows, ordered by deadline, without the tasks already under Needs you. A shoot, visit or meeting shows its day, time and place instead of the deadline (“Today · 2 – 4 pm · Riverside Cafe”), and its deadline too when that is not its end (“2 – 4 pm · due 6 pm”); a place that was not entered is left out. A section with nothing in it is not shown; an empty Needs you is one quiet line. Each row shows the task, who and when under it, a speech bubble with the number of new comments beside the name, and chips on the right (the reason, then the state), then ›. On a phone the name, the people and the time are always shown in full. Tap anywhere on a row, its chips included, to open the task. Two links take you deeper: “All tasks, with filters” and Suggested tasks.",
            },
          ],
          link: { href: "/tasks", label: "Open Tasks" },
          keywords: ["task list", "open tasks", "deadline", "shoot", "site visit", "upcoming"],
        },
        {
          id: "admin-new-task",
          title: "Create a task",
          summary: "Choose the type first, then say what, when and who.",
          blocks: [
            {
              kind: "text",
              text: "New task asks for the Type first: the rest of the form appears once you choose one, and asks only what that type needs. The type’s list says what each one asks for: “a deadline”, or “date, time, place · on the calendar”. Everything optional is under More options: Start from (only if task templates exist), Priority (Medium by default), Reminders, Purpose for an event, Description, Stages and any custom fields.",
            },
            {
              kind: "steps",
              steps: [
                "Open Tasks and tap New task.",
                "Choose the Type, then enter the Title.",
                "An event type, such as a shoot or a meeting, asks When, then From and To if it has a time, and Where if the type has a place. A date with no time counts as the whole day. “Done by” then shows the deadline: the end of the event. Tap Change to set a different deadline; from then on it stays as you set it.",
                "Any other type asks one Deadline and Time (IST). An empty one reads “Choose a date” or “Choose a time”; times use the 12-hour clock, such as “6 pm”.",
                {
                  text: "Under “Who’s on it?” (highlighted), tick each person. On a laptop the list is beside the form. On a phone, tap Add a person to open it, then Done. With two or more people, choose the Primary owner under their names.",
                  shot: "admin/new-task",
                },
                `Choose the Client (label), or “No client” if it isn’t for one. Create task asks for one of the two. ${CREW} never see client records.`,
                "Tap Create task.",
              ],
            },
            {
              kind: "text",
              text: "“Who’s on it?” shows each person’s day at the task’s time, so you can see who to pick. People are shown by first name, with the last name’s initial when two share it; the full name is on hover, and the search finds it. For an event the list has two parts. “Free then”: people with nothing at that time, by name alone. A booking earlier or later that day is under the name, with its time, and a half day reads “Half day that day”. “Busy then”: people with a booking that overlaps, shown as its type, its time and who booked it, such as “Shoot 2 – 4 pm · booked by Asha”, with a “Clashes” chip. A booking with no time reads “all day”. A person on leave for the whole day reads “On leave that day”, with an “On leave” chip. A leave request the Owner has not answered is not free: it is under “Busy then” too, “Leave requested that day”, with a “Leave requested” chip. The Owner is listed too, never as free: under “Busy then” when a booking clashes, otherwise in a small “Owner” part at the end. Change the date or the time and the list changes with it. For a task with only a deadline it is one list: each person with what they have that day and how many tasks are already due, and beside the name “Free”, “Busy” (a booking that day; tasks due never make anyone busy), “On leave”, “Half day” or “Leave requested”. On a weekly off or a holiday a note says so above the list (“Sunday is a weekly off”). Freelancers are last, under “Freelancers”, by name only: their availability is never tracked, so they have no status.",
            },
            {
              kind: "next",
              text: "The new task opens. Everyone you assigned is asked to note it.",
            },
            {
              kind: "note",
              text: "You can still pick someone who is busy or on leave: the form shows the warning under the names, such as “Ravi clashes with Shoot 2 – 4 pm · booked by Asha Rao”, and saving records that you saw it. The list never shows the title, client or place of someone else’s task. Edit task, in a task’s ⋯ menu, opens the same form. There, and when you change the day after picking people, whoever is busy that day is named under the names (“Ravi Kumar: Busy on 31 Dec”). Stages can be added only while you create the task. After that you can still add, remove and reorder them from the task page.",
            },
          ],
          link: { href: "/tasks", label: "Open Tasks" },
          keywords: ["new task", "assign", "deadline", "priority", "type", "reminders"],
        },
        {
          id: "admin-task-people",
          title: "Primary owner and Task Noted",
          summary: "Who notes a task and who marks it done.",
          blocks: [
            {
              kind: "text",
              text: "Everyone you assign must note the task: they tap Task Noted. Only the primary owner marks it done: the form says “The primary owner marks it done.” under Who’s on it?. The first person you pick is the primary owner; with two or more people, choose another in the Primary owner list under their names. The list shows who is free and who is busy at the task’s time, and the form warns you if you pick someone who is busy or on leave.",
            },
            {
              kind: "example",
              text: "You assign a Designer and an Editor, and make the Designer the primary owner. Both tap Task Noted. Only the Designer can tap Mark done.",
            },
            {
              kind: "note",
              text: "A freelancer’s coordinator notes the task and marks it done for them. On the task page, one line says where the task is while nothing waits for you, such as “Waiting for Sneha to note it” or “Rohan marks it done”; when the person who leads it has left, it says so (“Sneha has left. Choose who leads it.”): choose somebody in ⋯, Edit task, if the task is yours to edit; Details lists everyone once, with a dot on whoever has not noted it.",
            },
            {
              kind: "text",
              text: "When somebody leaves, the Owner hands their tasks on: you get one alert, such as “3 tasks were handed to you”, and tap Task Noted on each. Somebody who left and is still on an open task has “left” behind their name; take them off in Edit task.",
            },
          ],
          keywords: ["acknowledge", "task noted", "primary owner", "assignee"],
        },
        {
          id: "admin-task-route",
          title: "From done to approved",
          summary: "You check a finished task, then the Owner approves it.",
          blocks: [
            {
              kind: "text",
              text: "When the primary owner taps Mark done, the task goes to review and is locked. Tasks you check come to you first.",
            },
            {
              kind: "steps",
              steps: [
                "The primary owner taps Mark done and may add a note. If stages are left, the window says how many (“2 stages not ticked”); it stops nobody.",
                "If the task is late, they also say why.",
                "You check it and approve it or ask for changes.",
                "The Owner gives the final approval.",
              ],
            },
            {
              kind: "next",
              text: "After your check the task goes to the Owner, who gives the final approval.",
            },
            {
              kind: "note",
              text: "If you are one of the assignees, your check is skipped and the task goes straight to the Owner.",
            },
          ],
          keywords: ["approve", "approval route", "review", "done"],
        },
        {
          id: "admin-check-tasks",
          title: "Check a finished task",
          summary: "Approve a finished task or send it back with Request changes.",
          blocks: [
            {
              kind: "text",
              text: "Approvals shows one group for you: Tasks to check. Each row has Review and Approve; with one task waiting its Approve is the green one, with two or more “Approve all” is. Review opens the hand-in with “Open the task”, “Request changes…” and a green Approve, with the same Undo. With nothing to check, Approvals offers “Tasks to check”, which opens All tasks on its “With the reviewers” filter.",
            },
            {
              kind: "steps",
              steps: [
                "Open Approvals.",
                "Tap Review to read the task first.",
                { text: 'Tap "Approve" (highlighted) if it is fine.', shot: "admin/approvals" },
                "To send it back, tap Request changes and say what needs to change.",
              ],
            },
            {
              kind: "next",
              text: "Approve works at once and shows a 6-second Undo. If an approval could not go through and you are on another screen by then, MaxOff tells you there which one it was. An approved task goes to the Owner. A task sent back returns to its people.",
            },
            {
              kind: "note",
              text: "On the task page, “Request changes” and “Approve” are at the top right on a laptop, above the chat, and stay there while you scroll; on a phone they are the bar at the bottom. The status changes the moment you decide. There is no Undo there: the Undo is on Approvals and on Today.",
            },
          ],
          link: { href: "/approvals", label: "Open Approvals" },
          keywords: ["tasks to check", "approve", "undo", "request changes"],
        },
        {
          id: "admin-handin-files",
          title: "Open the files handed in",
          summary: "See what was handed in with a task and open it in the studio's Drive.",
          blocks: [
            {
              kind: "text",
              text: 'A task marked done with files shows them in Uploads by name. Tap a name for the whole list: who handed it in and when, and each file\'s size, who added it and when. Approvals says how many ("v2 · 14 files"), what came by the upload link included. "Version 1 · Sent back" opens an earlier version: its files, who sent by the link, and why it went back.',
            },
            {
              kind: "steps",
              steps: [
                "Open the task.",
                'Tap ↗ on a file to open it in Drive, or "Open in Drive" for the task\'s folder. Every version\'s files sit in it, named "v1 - …", "v2 - …"; what came by the upload link is there in a folder per person, and a pasted Drive link as its own folder. Use the studio\'s Google account in your browser.',
                'Approve, or tap "Request changes", tick the files that need redoing (none is fine, for "add one more photo") and say what to fix. The ticked files are named in the reason ("Redo: v1 - photo3.jpg").',
              ],
            },
            {
              kind: "next",
              text: 'After Request changes, new files are named with the next version ("v2 - …"). When it is handed in, the ticked files move into the task folder\'s "Earlier versions" folder, so the task folder holds the final set; in MaxOff they read "Redone in v2".',
            },
            {
              kind: "note",
              text: `You can add files yourself while the task is open: tap "Uploads" ("Add more" once there are some), then "Upload files". They are handed in with the task, under your name. It is not a way to give the ${CREW} files, as they can't open what is in Drive: for that, put a Drive link in the brief or the chat.`,
            },
            {
              kind: "note",
              text: `Only the Owner and the task's Admins (its creator, its approving Admin, an Admin on it, and one who coordinates a freelancer on it) can open the files; the ${CREW} see names and sizes. "Removed in Drive" means somebody deleted it there. "Check before opening" marks programs and web pages: open them only if you expected them. MaxOff never deletes a file: one left out before Mark done goes to Drive's trash, where it can be restored for 30 days.`,
            },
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
          id: "admin-task-stages",
          title: "Stages on a task",
          summary: "Add, remove and reorder a task’s stages.",
          blocks: [
            {
              kind: "text",
              text: "Assignees tick stages as they go; you read the list, with how many are done and who ticked each one. The ticks lock once the task is marked done. Once the task is complete, its stages fold to one row, such as “Stages 3 of 6 done”: tap it to see who ticked what. A task with no stages shows none; add the first one with Add a stage in its ⋯ menu.",
            },
            {
              kind: "steps",
              steps: [
                "Open the task.",
                'Tap "Edit stages" beside the Stages heading. The controls appear on each stage, with "Add stage" under the list. Tap "Done editing" when you finish.',
                "Add a stage, or open the menu on a stage to Remove it.",
                {
                  text: "Use Move up and Move down to reorder, or drag the handle (highlighted).",
                  shot: "admin/task-stages",
                },
              ],
            },
            {
              kind: "next",
              text: "The stages show in the new order for everyone on the task.",
            },
            {
              kind: "note",
              text: `You may change stages on a task you created or approve, and so may the Owner. ${CREW} never can, even as primary owner.`,
            },
          ],
          keywords: ["stages", "checklist", "reorder", "tick"],
        },
        {
          id: "admin-task-actions",
          title: "Edit, reopen or cancel a task",
          summary: "Use the ⋯ menu on tasks you created or approve.",
          blocks: [
            {
              kind: "text",
              text: "The ⋯ menu (Task actions) offers Edit task, Add a stage while the task has none, Reopen task on a finished task, and Cancel task. These appear only on tasks you created or approve.",
            },
            {
              kind: "steps",
              steps: [
                "Open the task and tap ⋯.",
                "Choose Edit task, Reopen task or Cancel task.",
                "For Cancel task, give a reason.",
              ],
            },
            {
              kind: "next",
              text: "The task changes and the change is added to its history.",
            },
            {
              kind: "note",
              text: 'Nothing is deleted. A cancelled task stays in the history with its reason. A reopened task goes back to its people, and what was handed in stays in Uploads as its version (on a task that takes no files, its note folds away under "Handed in before · reopened ‹date›: ‹reason›").',
            },
          ],
          keywords: ["edit task", "cancel task", "reopen task"],
        },
        {
          id: "admin-task-hold",
          title: "Put a task on hold, and resume it",
          summary: "Pause a task you created with a reason; resume it when it can go on.",
          blocks: [
            {
              kind: "text",
              text: "When a task you created cannot go on for now, put it on hold. Its reminders, escalations and deadline stop, and it leaves the to-do and overdue lists. Its stages are greyed out: nobody can tick one until it resumes. The Owner can hold any task; you can hold the tasks you created while they are with their people.",
            },
            {
              kind: "steps",
              steps: [
                {
                  text: "Open the task, tap ⋯ and choose Put on hold… (highlighted).",
                  shot: "admin/task-hold-menu",
                },
                {
                  text: "Write why, then tap Put on hold (highlighted). Keep working closes the question.",
                  shot: "admin/task-hold-sheet",
                },
                {
                  text: "To go on, tap Resume (highlighted) on the amber “On hold since ‹date›” line (or Resume in ⋯).",
                  shot: "admin/task-hold-line",
                },
                {
                  text: "If the deadline passed while it was on hold, choose a new deadline (highlighted) and time, then tap Resume.",
                  shot: "admin/task-resume-sheet",
                },
              ],
            },
            {
              kind: "next",
              text: "The people on it and its approving Admin are told quietly. Everyone who opens the task sees the amber “On hold” chip, the reason and that Start, Done and the stage ticks wait until it is resumed. On Tasks, “On hold · n” opens every held task.",
            },
            {
              kind: "note",
              text: "Only the task’s creator and the Owner can hold or resume it, never its approving Admin. If you approve a task someone else holds or resumes, you get a quiet note. A task handed in, completed or cancelled cannot be held.",
            },
          ],
          link: { href: "/tasks/all?state=on_hold", label: "See tasks on hold" },
          keywords: ["on hold", "hold", "pause", "resume", "paused"],
        },
        {
          id: "admin-upload-link",
          title: "Get files in with an upload link",
          summary:
            "A private link that lets anyone send files straight into the task's Drive folder.",
          blocks: [
            {
              kind: "text",
              text: "On tasks you created, approve, are on, or whose freelancer you coordinate, Uploads can make an upload link: a private link for someone with no MaxOff login, such as a freelancer or a camera operator. They open it, type their name and send files straight into the task's folder in the studio's Google Drive. The files never pass through MaxOff. Their page shows MaxOff and the company name the Owner set in Settings. On a laptop the upload carries on in another tab; on a phone, the screen must stay on.",
            },
            {
              kind: "steps",
              steps: [
                {
                  text: 'Open the task and tap "Uploads" ("Add more" once there are files), then "Create an upload link".',
                  shot: "admin/upload-get",
                },
                'Tap "Copy link" and send it to whoever has the files. A task has one link at a time: its row in Uploads copies it again, and so does "Add more".',
                {
                  text: 'Everyone who sends gets a row: "Uploading" while files come in, "Stuck" in red when nothing has moved for 15 minutes (you are told), and nothing once everything is in. Tap a row for how many files and how much; tap the person there for the files themselves, each with its own Open in Drive.',
                  shot: "admin/upload-card",
                },
                {
                  text: 'When everyone has finished, "Stop link, tell ‹name›" is on Uploads itself (before that it is under the link, one tap in). Keep the tick to tell whoever marks the task done that the files are in; untick it to only stop the link. If somebody is still sending, the question says so.',
                  shot: "admin/upload-received",
                },
              ],
            },
            {
              kind: "next",
              text: "The link also stops when the task is marked done or cancelled. After Request changes, make a new one and ask for the corrected files only. Whatever was sent stays with the task.",
            },
            {
              kind: "text",
              text: "A person's line counts everything they chose (\"40 of 757 files\"). If they left half-way, choosing the same folder again finishes it. Hidden files their page left out of a folder are counted apart. A file sent again is skipped only when its name, folder and size match one already received that Drive still has. If Google's daily limit is reached, or a file waits for space in the Drive, it carries on by itself.",
            },
            {
              kind: "note",
              text: 'MaxOff never deletes a file. Delete it in the studio\'s Google Drive and it says "Removed in Drive" and is no longer counted. Open footage in Drive\'s own player; never download and run a program from an upload folder ("Check before opening" marks programs, web pages and archives such as .zip). A name is typed by the sender and is not checked.',
            },
            {
              kind: "note",
              text: `Every Admin of the task sees the link and who is sending, and is told when somebody gets stuck or has finished: whoever made it, checks it, is on it, or coordinates a freelancer on it. The Owner sees them too. The ${CREW} see how many files came by it, nothing else.`,
            },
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
          ],
        },
        {
          id: "admin-paste-drive-link",
          title: "Paste a Drive link",
          summary: "Files already in someone's Google Drive? MaxOff copies them into the task.",
          blocks: [
            {
              kind: "text",
              text: `Paste the link of a folder or a file in someone's Google Drive, and MaxOff copies it into the task's folder in the studio's Drive at full quality. Nothing goes through your phone. You can on tasks you created, approve, are on, or whose freelancer you coordinate; the ${CREW} on the task can too.`,
            },
            {
              kind: "steps",
              steps: [
                'Open the task and tap "Uploads" ("Add more" once there are some), then "Paste a Drive link".',
                "Paste the link. MaxOff says what it is and how many files are in it: compare the number with whoever sent it.",
                'For a folder, tick "All files are in this folder" once nothing more is being added to it. Then tap "Copy 118 files". You can close MaxOff now.',
                'Its row shows that it is copying, whoever pasted it; tap it to see how far it is ("34 of 118 files"). Once it is in, ↗ there opens the copy in Drive.',
              ],
            },
            {
              kind: "next",
              text: "What was copied is handed in with the task, under the name of whoever pasted the link. Nobody is told when a copy finishes; whoever pasted the link hears only when more is missing than MaxOff said before the copy. Google's time is nobody's: a link pasted before the due time is on time, and the task isn't overdue while it is copied.",
            },
            {
              kind: "note",
              text: '"Private" means MaxOff can\'t open the link. "Ask the sender" copies a message for them: they set the link to "Anyone with the link" in Google Drive. MaxOff looks again every day for 7 days, then stops and tells you; "Check again" looks now.',
            },
            {
              kind: "note",
              text: '"2 not copied" means the rest is in: tap the row, then "See which" for the names and why. "Paused" carries on by itself, as Google copies only so much a day. "Stuck" hasn\'t moved for 30 minutes. "Try again" is yours too, whoever pasted the link, until the task is marked done.',
            },
            {
              kind: "note",
              text: "Tap ✕ to leave out a link you pasted: the copying stops, and what was copied goes to Drive's trash. \"Put back\" brings it back until the task is marked done. The sender's own files are never touched.",
            },
            {
              kind: "note",
              text: "MaxOff looks into the sender's folder once more 3 hours later and the next morning, for files that came late. What comes in after Mark done is kept, and the link says so, but it isn't part of what was handed in.",
            },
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
            "paused",
            "stuck",
          ],
        },
        {
          id: "admin-task-remind",
          title: "Remind the people on a task",
          summary: "Nudge everyone on a task, once an hour.",
          blocks: [
            {
              kind: "text",
              text: "Remind appears on the task page of a task you created or check, while the task is with its people and someone else is on it. It names whom it reaches, such as “Remind Sam and Ria” or “Remind Sam and 2 others”; when the names are not known it reads “Remind everyone on the task”.",
            },
            {
              kind: "steps",
              steps: [
                "Open the task.",
                "Tap Remind ‹names›: on a laptop at the top right, above the chat; on a phone, under the due time.",
              ],
            },
            {
              kind: "example",
              text: "After you send a reminder the toast says “Reminder sent to Sam and Ria” and the button reads “Reminded · again at 4:05 pm”. You can send the next one then. The reminder is a notification, not a chat message: the task’s History (the clock in its header) reads “sent Sam and Ria a reminder”, and Chat shows only a quiet line that it went out.",
            },
            {
              kind: "next",
              text: "Each of them gets a push and a note in the app.",
            },
            {
              kind: "note",
              text: "You can send one reminder an hour.",
            },
          ],
          keywords: ["remind", "nudge", "reminder"],
        },
        {
          id: "admin-task-chat",
          title: "Chat on a task",
          summary: "Talk with the people on a task, on the task itself.",
          blocks: [
            {
              kind: "steps",
              steps: [
                "Open the task. On a laptop the chat is on the right and stays there while you scroll; “Details” above it shows the people, the client and the approval in its place. On a phone, or in a narrow laptop window, tap “Chat” in the bar over the work; on a phone it opens full screen and ‹ takes you back to the task.",
                "Type in “Message everyone on this task…” at the bottom. The box grows as you write.",
                "Tap the round send button. On a laptop, Enter sends and Shift+Enter starts a new line.",
                "On a laptop, ⤢ at the top right of the chat opens it large. It is there while the chat shows, once somebody has written. Esc, ✕ or back closes it, and you are where you were.",
              ],
            },
            {
              kind: "next",
              text: "Everyone on the task, its Admin and the Owner see it. Yours sit on the right; others’ on the left with their photo and first name. On a phone, and on a laptop while Details is showing, “Chat · N new” counts what you have not read. On a laptop, opening a task shows you its chat, so its messages count as read.",
            },
            {
              kind: "text",
              text: "Chat opens at a red “New” line where unread messages start, otherwise at the latest. Days are divided (“Today”, “Yesterday”, “Mon 20 Oct”). Quiet lines in the middle show when someone noted the task, started it or handed it in, when the deadline moved, and when a reminder went out; the full story stays in History (the clock at the top).",
            },
            {
              kind: "note",
              text: "Scrolled up when a message arrives? Tap “Jump to latest”. Older messages appear with “Load earlier” at the top.",
            },
          ],
          link: { href: "/tasks", label: "Open Tasks" },
          keywords: ["comment", "message", "discussion", "reply", "new", "load earlier"],
        },
        {
          id: "admin-all-tasks",
          title: "All tasks and its filters",
          summary: "Find any open task, or a recently finished one.",
          blocks: [
            {
              kind: "text",
              text: "All tasks shows every open task you can see, and the latest finished ones: the tasks you are on, the ones you made or check, and those on your clients. A task only the Owner is on is not listed, even on your client, unless you made it or check it. The Calendar shows when the Owner is busy.",
            },
            {
              kind: "steps",
              steps: [
                "Open Tasks, then All tasks, with filters.",
                "Pick a filter: State, Deadline (Overdue or Due today), Client, Type, Person or Engagement (Employees or Freelancers).",
                "Or type in Search by title.",
                "Tap a row to open the task.",
              ],
            },
            {
              kind: "next",
              text: "The list narrows to match.",
            },
          ],
          link: { href: "/tasks/all", label: "Open All tasks" },
          keywords: ["filter", "search", "overdue", "person"],
        },
        {
          id: "admin-suggested-tasks",
          title: "Suggested tasks",
          summary: "Turn a suggestion into a task, or decline it.",
          blocks: [
            {
              kind: "text",
              text: "People can suggest tasks. You can also suggest a task yourself.",
            },
            {
              kind: "steps",
              steps: [
                "Open Tasks, then Suggested tasks.",
                "To accept, tap Make it a task. The New task form opens filled in.",
                "Review it and tap Create task.",
                "To refuse, tap Decline suggestion and say why not.",
              ],
            },
            {
              kind: "next",
              text: "Suggestions wait under Waiting and move to Decided once you act.",
            },
            {
              kind: "note",
              text: "When you decline, say why not. The person who suggested it can read it.",
            },
          ],
          link: { href: "/tasks/requests", label: "Open Suggested tasks" },
          keywords: ["request", "suggestion", "decline", "make it a task"],
        },
        {
          id: "admin-task-templates",
          title: "Start a task from a template",
          summary: "Fill New task from a saved task template.",
          blocks: [
            {
              kind: "text",
              text: "A task template saves a Name, Type, Priority, Description, Stages and field defaults.",
            },
            {
              kind: "steps",
              steps: [
                "Open Settings, then Templates, and add a task template.",
                "Later, tap New task and choose a type.",
                "Tap More options and pick the template under Start from. It sets the type it was saved with.",
                "Adjust the form and tap Create task.",
              ],
            },
            {
              kind: "next",
              text: "The form fills in when you pick the template.",
            },
            {
              kind: "note",
              text: "Change anything after the form fills in. The template itself stays as it was.",
            },
          ],
          link: { href: "/settings/templates", label: "Open Templates" },
          keywords: ["task template", "start from", "repeat task"],
        },
      ],
    },
    {
      id: "calendar",
      title: "Calendar",
      topics: [
        {
          id: "admin-calendar-views",
          title: "Use the calendar",
          summary: "Switch views and filter what you see.",
          blocks: [
            {
              kind: "text",
              text: "On a laptop pick Day, Week or Month; it opens on Month. ‹ and › on either side of the month’s name move back and forward, and Today just after them brings you back to today; Filters is at the right. Today is dimmed while the day, week or month on screen already holds today. On a phone there is no switch: swipe up or down, or use the handle, to move between the week strip, the compact month and the full month.",
            },
            {
              kind: "text",
              text: "Week is a table with one row a day. “What’s on” has a line for each booking, in time order: when, the event, and who is on it. A booking you can’t open says the time, “booked by Vikram” and who, never what it is; so does one your filters hide, so nobody who is booked looks free. A finished one is grey, with a tick. What is due comes after, by name. “On leave” names who is away; an amber hourglass beside a name is a request still waiting. “Free” names one or two people, or says how many are free (“All” when everyone is, a dash when nobody is). Click a day’s row to open it in Day. Day has the week’s seven days across the top (click one to see it). On the left are the day’s events and what is due, each with its time, its people, its client and its place. On the right is who booked whom, and when (“Ravi K · 11 am – 1 pm · by Asha”), who is on leave and who is free. People go by first name, and you are “You”.",
            },
            {
              kind: "text",
              text: "Today’s date is a red circle on a lightly shaded box, never outlined; another day you tap is outlined. Each day shows its events by name, then time; what is due, on a laptop each by name, amber (red with an alert when overdue), and on a phone’s full month as one count, “3 due” in amber, or a red alert with the count when overdue (tap the day to see them); and leave as a soft grey striped bar, “Asha · On leave” or “Asha · Half day” (just “Asha” beside the leave icon where a day is narrow, on a laptop or a phone’s full month; where even that has no room, their photo and the icon, and on a phone, where that has no room either, their photo alone; a name on leave is never cut short, and tapping the day shows it in full). A leave request still waiting is amber with a dashed edge: on a laptop the name and an hourglass (point at it for the words), on a phone’s full month the photo and an hourglass. The day you open has them under “On leave” with the same hourglass. Done things are dimmed with a ✓, on a phone too. Weekly days off are grey and lightly shaded. A day with more than fits ends in “+N more”; tap it to open the day and see everything.",
            },
            {
              kind: "text",
              text: "Tasks and your clients’ work look different. A task is a filled chip with a dot in its type’s colour. Client work is an outlined chip with a box icon and the client’s name first, “Sample Client · Reel 1”, outlined in red when it is late. Each day lists timed tasks first, then what is due, then client work. A long name ends in “…”; open the day to read it in full.",
            },
            {
              kind: "text",
              text: "On a laptop, the menu beside Filters reads “All ▾”: choose All, Tasks or Client work to show both kinds or only one. A tick marks the current choice. While it is not All, the button names it, “Client work ▾”, and has a red outline, so you can see the calendar is not showing everything. Filters works the same way: with filters on it reads “Filters · 2” (how many are on) with a red outline; with none it is a plain “Filters”. On a phone the same “All ▾” sits in the header, just before Filters, an icon that shows the count, “·2”, with a red outline while a filter is on. This phone or laptop remembers your All ▾ choice, and leave and holidays always show.",
            },
            {
              kind: "steps",
              steps: [
                "Open Calendar.",
                "Tap Filters to narrow by Client, Person, Type or Status.",
                "Status can be Open and completed, Open, or Completed.",
                {
                  text: `On a laptop, choose Day: the ${CREW} panel (highlighted) says who is Booked, On leave and Free that day, or “Everyone is available” when nobody is booked, on leave or waiting on a leave request. Freelancers are never in these lists or counts (their availability is not tracked); their events still show.`,
                  shot: "admin/calendar-people",
                },
                "Tap a day to open its day sheet. If you tap a day while the calendar is still loading, it opens as soon as it's ready. The same goes for the handle that changes the calendar's size. Tap Calendar in the bottom bar (on a laptop, in the sidebar) to go back to today.",
              ],
            },
            {
              kind: "next",
              text: "The calendar shows only what matches your filters.",
            },
            {
              kind: "note",
              text: "You see full detail on tasks you can open. For everyone’s time a day says who is booked, the time (“All day” when the task has only a date) and who booked them (you, the Owner or the person’s name), never the task’s title, client or place. The day opened from a laptop’s month also says the kind of task (“Shoot / Site Visit”). It also says who is On leave (“· Half day” for a half day), who has asked for leave that day and is still waiting (an hourglass beside the name: the Owner decides it), and who is Free. Your own bookings and the ones you make for others count too. “Everyone is available” shows only when nobody is booked, on leave or waiting on a leave request.",
            },
          ],
          link: { href: "/calendar", label: "Open Calendar" },
          keywords: [
            "busy",
            "booked",
            "on leave",
            "free",
            "booked by",
            "month",
            "week",
            "day",
            "filter",
          ],
        },
        {
          id: "admin-day-sheet",
          title: "A day and a task from it",
          summary: "See who is busy, on leave and free, and add a task on that day.",
          blocks: [
            {
              kind: "text",
              text: `On a phone the day sits under the calendar and the page scrolls: its events and what is due, each with its time, people, client and place, then who is Booked (the time and who booked them), On leave and Free, with “+ New task” in a bar at the bottom of the screen. A day of the phone’s full month opens in a sheet, and a day of the laptop’s month in the middle of the screen, with the same day in it (a shoot’s place is on its task there): your events and what is due, then “Client work · n” for your clients, grouped by client; tap a row to open it. Then the ${CREW}: “Booked · n” has a line for each booking (the person, the time and who booked them), and “On leave” and “Free” name everyone else. People go by first name, and you are “You”. On a laptop (not a tablet) the day opened from the month says it its own way: “Tasks · n” counts your events and what is due together, with “Due” before a deadline, and the people stand under “Busy · n” in place of “Booked · n”, by full name, you too, each with the kind of task and who booked them (“booked by you”). When nobody is booked, on leave or waiting on a leave request a day says “Everyone is available” instead. While a leave request of yours is waiting you are never under Free. “+ New task on ‹day›” is at the bottom of the sheet and of the dialog, beside “Open day”; in the Day view “+ New task” is at the bottom of the ${CREW} panel. There is none on a past day, or on today after 11:59 pm.`,
            },
            {
              kind: "steps",
              steps: [
                "Tap a day on the calendar.",
                "Check who is busy, on leave and free.",
                {
                  text: 'Tap "+ New task" at the bottom (highlighted).',
                  shot: "admin/calendar-day",
                },
                "Choose the type, fill the form and tap Create task. For an event type the day is the event’s date (When); for any other type it is the deadline.",
              ],
            },
            {
              kind: "next",
              text: "The New task form opens with that date set. The footer also has Open day.",
            },
            {
              kind: "text",
              text: "On a laptop with a mouse or trackpad, point at an empty part of a day in the month: a small + appears in its corner. Click it (or Tab to it and press Enter) for the same New task form on that day.",
            },
            {
              kind: "note",
              text: "If you open a task from the calendar, the back control says Calendar and returns you to the day you were on, or to the month if the day was open over it.",
            },
          ],
          link: { href: "/calendar", label: "Open Calendar" },
          keywords: [
            "day sheet",
            "busy",
            "free",
            "on leave",
            "everyone is available",
            "new task on",
          ],
        },
      ],
    },
    {
      id: "people-reports",
      title: "People and reports",
      topics: [
        {
          id: "admin-people",
          title: "See the team",
          summary: "People is read-only for you.",
          blocks: [
            {
              kind: "text",
              text: "People lists the active people on the team with their role and job title, a Today column that says their day in words (“2 – 4 pm · booked by you”, “Free all day”, “Free from 11 am”, “On leave · back Wed 23” or “Half day”) and Next booked, their next booking however far ahead (“Wed 23 · 11 am – 1 pm · booked by Owner”). The dot beside a booking is the colour of the kind of task; on a laptop, point at it to read which. An amber hourglass beside a name is a leave request for today that the Owner has not decided. A dash means nothing to show. On a phone both sit under each person's role, and who is free says so at the right. Freelancers have neither: their availability is not tracked. The Owner shows a booking only, never “Free”. “Show all” at the foot adds the people who are invited or deactivated, each with that word; “Show active only” goes back. On a laptop, “Status” beside “Name” puts the list in that order; tap it again to turn it round, and “Name” to go back. Open a person to see their profile. Only the Owner adds people, changes roles or sees attendance and leave there.",
            },
          ],
          link: { href: "/people", label: "Open People" },
          keywords: ["team", "directory", "profile", "job title"],
        },
        {
          id: "admin-report",
          title: "Read your Reports",
          summary: "Your clients’ work and the tasks you can see, for the period.",
          blocks: [
            {
              kind: "text",
              text: "Reports shows the work you run, and only that: your own clients and the tasks you can see. It never shows money, attendance, leave or another Admin’s clients. It opens on this month.",
            },
            {
              kind: "steps",
              steps: [
                "Open Reports (under More on a phone).",
                "Choose Week, Month or Custom, and use the arrows for an earlier period. A Custom range can be up to 92 days; a longer one shows its latest 92 days, and the line under the dates says which.",
                "Read Your clients: the same card the Owner sees about you under Client work · By Admin. The ring is done of planned; under it Overdue, No date, On track and On hold; the bar adds them up; the line under the bar says what is not done and what is next. Then On time against last period, You approve in (from done to approved) and Sent back.",
                "Tap a client’s row to open that client. A row says the one number that matters most, such as “4 on track” or “3 on hold · since 8 Dec”.",
                "The row at the foot says how many deliverables are stuck: waiting more than 3 days at their next stage, the same rule as the Owner’s. With no stage ticked yet, the days count from the start of the month or from the day you added it, whichever is later. Tap it to open the client whose work has waited longest.",
                "Where your deliverables sit shows your open deliverables by their next stage, with the longest wait at each.",
                "Tasks you can see: Sent back for changes (the share of what was handed in), Task Noted after (the typical time before someone taps Task Noted) and Handed in on time, each against the same point last period; the last two say “nothing to compare with yet” when there was none. Overdue now says who holds them; tap it for the list.",
                "Who is loaded this week: a dot for each open task due by Sunday, overdue ones in red, employees then freelancers. Tap a person to see their tasks.",
              ],
            },
            {
              kind: "next",
              text: "The cards change to the dates you chose. On a client, the month’s line opens the same numbers for that client.",
            },
            {
              kind: "note",
              text: "Month, End of day, Tasks by person, Where work is stuck and Client work are the Owner’s reports. You will not see them.",
            },
          ],
          link: { href: "/reports", label: "Open Reports" },
          keywords: [
            "report",
            "turnaround",
            "rework",
            "load",
            "workload",
            "stuck",
            "on time",
            "approve",
          ],
        },
      ],
    },
    {
      id: "clients",
      title: "Clients",
      topics: [
        {
          id: "admin-clients-list",
          title: "The clients you run",
          summary: "Your clients, what is late first.",
          blocks: [
            {
              kind: "text",
              text: "Clients shows only the clients you run; another Admin’s client is not visible to you. What is late comes first, then the nearest date. Each row has the client, how much is open and done (“7 open · 1 of 6 done”), a red “3 late” when deliverables are late, and the next date (“Next 26 Dec”). A client that is not Active says so beside its name (“Sample Client · Paused”).",
            },
            {
              kind: "steps",
              steps: [
                { text: "Open Clients (highlighted: the client row).", shot: "admin/clients" },
                "Use the State filter (it opens on Active) or Search by name.",
                "On a laptop, tap Client, State, Deliverables or Due above the list to order by it; tap again to turn it round.",
                "Tap a client to open it.",
                "Or tap All deliverables, under the list: every client’s open deliverables in one list. It says how many are late.",
              ],
            },
            {
              kind: "next",
              text: "The client opens on Work.",
            },
            {
              kind: "text",
              text: "“Late” means past its planned date or, with no date, past the end of its month (or week). It is the same count on the client’s page and in All deliverables. “Open” counts every deliverable still open, earlier months included; “1 of 6 done” is the current month’s (or week’s).",
            },
            {
              kind: "note",
              text: "A client the filter hides but that still has open work is counted under the list (“+2 other clients with open work (1 Draft, 1 Paused)”); tap it to see every state. On a phone the list shows ten clients, then “3 more”. If the list is empty, the Owner has not assigned a client to you yet.",
            },
          ],
          link: { href: "/clients", label: "Open Clients" },
          keywords: ["client list", "search", "state", "late", "next", "all deliverables"],
        },
        {
          id: "admin-new-client",
          title: "Add a new client",
          summary: "Add a client. It starts Active and is yours.",
          blocks: [
            {
              kind: "steps",
              steps: [
                "Open Clients.",
                "Tap New client.",
                {
                  text: 'Enter the "Client name" (highlighted). It is the only required field.',
                  shot: "admin/new-client",
                },
                "Fill any custom fields your company uses.",
                "Save.",
              ],
            },
            {
              kind: "next",
              text: "The client starts Active and you run it. Add contacts and details on its About.",
            },
            {
              kind: "note",
              text: "Only the client name is required. You can add the rest later.",
            },
          ],
          link: { href: "/clients", label: "Open Clients" },
          keywords: ["add client", "new client", "sample client"],
        },
        {
          id: "admin-client-page",
          title: "Inside a client",
          summary: "Work is what needs you now. About is everything to look up.",
          blocks: [
            {
              kind: "text",
              text: "Work opens first. Deliverables are the ones that matter most, late first: each with its date, its project and the stages done (“24 Dec · Monthly reels · 4/15”), how late it is, and its next step in one tap. Projects has one line per project, with how far this month is; finished ones wait under “2 finished”. While any have no date, they stand first, in a list of their own. Then come the primary contact with Call, the client’s Drive folder, what they asked for, the month (“December · 1 of 6 done”) and the client’s open tasks.",
            },
            {
              kind: "steps",
              steps: [
                {
                  text: "Open a client. The two tabs (highlighted) are Work and About.",
                  shot: "admin/client-page",
                },
                "Tap “Next: ‹stage›” on a deliverable to tick that stage, with Undo. Once every stage is ticked, the button says Mark done.",
                "Tap the deliverable itself to open it, or “All 7 open” to see the rest.",
                "Under “2 deliverables need a date”, tap “+ Date” beside one, or Set dates for all of them. The list goes once each has one.",
              ],
            },
            {
              kind: "text",
              text: "About has every contact with Call, what they asked for, the brand and the details, and shows only what is filled in; “Add details · 3 not added” opens the rest. The main contact says Primary. Tap a colour to copy its code, or Change logo for a new logo.",
            },
            {
              kind: "steps",
              steps: [
                "Tap About.",
                "Tap Edit beside a part to change it, then Save. Edit shows every field, the empty ones too.",
                "Tap Add beside Contacts for a new contact: only the Name is required. Tap a contact to change or archive it.",
              ],
            },
            {
              kind: "next",
              text: "Your changes show at once and are added to the client’s History (the clock in the header), where they read “You”.",
            },
            {
              kind: "note",
              text: "Tasks are separate from client work: the Tasks line only counts the open tasks labelled with this client. Archived contacts wait under “Archived (1)”, with Restore; only the Owner can delete one, and only if nothing ever pointed at it.",
            },
          ],
          keywords: [
            "work",
            "about",
            "brand",
            "contact",
            "call",
            "requirements",
            "drive",
            "edit details",
            "history",
          ],
        },
        {
          id: "admin-client-month",
          title: "See a client’s month",
          summary: "One client’s deliverables for a month: done, late and what is left.",
          blocks: [
            {
              kind: "text",
              text: "On a client’s Work, one line says how the month stands: “December · 1 of 6 done”. It opens the numbers: the ring, then what is not done (Late, No date, On track, On hold, each only when there is some), a bar that adds up to all of the month’s deliverables, and a line per project. Under them, only when there is something: what is late from earlier months, what is stuck, and how often work was sent back.",
            },
            {
              kind: "steps",
              steps: [
                "Open a client and tap the month’s line.",
                "Tap “‹ November” for the month before, or Custom range for any two dates, up to a year.",
                "Tap a project to open it, or Sent back to see each one with its reason.",
              ],
            },
            {
              kind: "note",
              text: "A deliverable with no date counts in its month (or week), and is late once that has ended.",
            },
          ],
          keywords: ["month", "summary", "done", "late", "stuck", "sent back", "custom range"],
        },
        {
          id: "admin-client-states",
          title: "Client states",
          summary: "Draft, Active, Paused and Inactive, and what each means for you.",
          blocks: [
            {
              kind: "text",
              text: "Only the Owner can change a client’s state. Active is normal. Paused keeps everything visible and editable, but a monthly or weekly project creates no new cycles. Inactive keeps the client searchable and editable, but allows no new projects, deliverables or client-labelled tasks until it is reactivated.",
            },
            {
              kind: "note",
              text: "A banner on the client page tells you the state. For you it says “Only the Owner can change this.” Ask the Owner to reactivate.",
            },
          ],
          keywords: ["paused", "inactive", "draft", "active", "close"],
        },
      ],
    },
    {
      id: "projects",
      title: "Projects and deliverables",
      topics: [
        {
          id: "admin-new-project",
          title: "Create a project",
          summary: "Name a project, choose how it repeats and add its deliverables.",
          blocks: [
            {
              kind: "text",
              text: "New project has three steps. 1 Basics: Start from a template, Project name, Repeats (One-time, Weekly or Monthly), Delivery date (one-time only), Description and any custom fields. 2 Deliverables & stages: the Deliverables and the Default stage groups. 3 Preview & create. Its title names the client (“New project · Sample Client”); on a phone the steps read “1 Basics, 2 Deliverables, 3 Preview” on one line, and Back and Next sit side by side.",
            },
            {
              kind: "steps",
              steps: [
                "Open the client. On Work, tap New project beside Projects.",
                "Optionally tap Start from a template and pick one; it shows as a chip.",
                {
                  text: 'Enter the Project name and choose "Repeats" (highlighted), then tap Next.',
                  shot: "admin/new-project",
                },
                "Add the deliverables, then tap Next to check the preview.",
                "Tap Create project. Back returns to the step before.",
              ],
            },
            {
              kind: "next",
              text: "The project opens. A repeating project gets its current period’s cycle at once.",
            },
            {
              kind: "note",
              text: "How often a project repeats cannot change later. Everything else stays editable. There is no New project on an Inactive client.",
            },
            {
              kind: "note",
              text: "The form opens at once, and its templates, presets and fields follow in a moment. If they can’t load, it says so: tap Try again. What you have typed stays.",
            },
          ],
          link: { href: "/clients", label: "Open Clients" },
          keywords: ["new project", "repeats", "monthly", "weekly", "one-time"],
        },
        {
          id: "admin-project-templates-start",
          title: "Start a project from a template",
          summary: "Pick a template, or search and preview them.",
          blocks: [
            {
              kind: "text",
              text: "A template fills the repeat, the default stage groups, the deliverables, and the description and custom fields if they are empty. The Start from a template button opens the library: “Preview one to see what it gives, then Use this template.” Search by template name or deliverable title. The chosen template shows as a chip on Basics.",
            },
            {
              kind: "steps",
              steps: [
                {
                  text: 'In New project, tap "Start from a template" (highlighted).',
                  shot: "admin/templates",
                },
                "Type a name or deliverable in the search box.",
                "Tap Preview on a row to see what a project started from it gets.",
                "Tap Use this template, or Back to templates to keep looking.",
                "Change anything you need afterwards.",
              ],
            },
            {
              kind: "next",
              text: "The form fills in from the template.",
            },
            {
              kind: "note",
              text: "Using a template overwrites the repeat, the groups and the deliverables you already typed.",
            },
          ],
          keywords: ["template", "library", "start from", "preview"],
        },
        {
          id: "admin-project-deliverables-add",
          title: "Add deliverables with × N",
          summary: "One name and a number makes Reel 1, Reel 2 and so on.",
          blocks: [
            {
              kind: "text",
              text: "In the Add deliverables box, type a Deliverable name and How many (1 to 100). Tick presets to give them their own stages, or leave none ticked to use the default stages.",
            },
            {
              kind: "steps",
              steps: [
                "Type the Deliverable name.",
                { text: 'Set "How many" (highlighted).', shot: "admin/template-builder" },
                "Tick any stage presets you want, in the order you tick them. Each becomes one group.",
                "Tap Add.",
                "Open a deliverable's row to rename it or edit its stages.",
              ],
            },
            {
              kind: "example",
              text: "“Reel” × 4 makes Reel 1 to Reel 4. × 1 keeps the name exactly as typed.",
            },
            {
              kind: "next",
              text: "The rows join the list and the preview.",
            },
            {
              kind: "note",
              text: "Presets become groups in the order you tick them.",
            },
          ],
          keywords: ["deliverable", "reel", "quantity", "how many", "preset"],
        },
        {
          id: "admin-project-preview",
          title: "Read the live preview",
          summary: "See what Create project makes before anything is saved.",
          blocks: [
            {
              kind: "text",
              text: "The preview sits beside the deliverables on a laptop, and step 3, Preview & create, shows it on every screen. It shows one card per deliverable, tagged Default stages or Own stages, with its stage groups.",
            },
            {
              kind: "steps",
              steps: [
                "Fill in the deliverables.",
                {
                  text: "Open the preview (highlighted): tap Next on the deliverables step.",
                  shot: "admin/project-preview",
                },
                "Check the three totals: deliverables, groups, stages.",
                "Tap Back to fix anything, or Create project.",
              ],
            },
            {
              kind: "example",
              text: "Identical neighbours collapse, so Reel 1 to 4 shows as one card with ×4. Tap it to see the names.",
            },
            {
              kind: "next",
              text: "Create project saves exactly what the preview shows.",
            },
            {
              kind: "note",
              text: "Nothing is saved until you tap Create project.",
            },
          ],
          keywords: ["preview", "default stages", "own stages", "collapse"],
        },
        {
          id: "admin-project-page",
          title: "Read the project page",
          summary: "The month, how far it is, and one row per deliverable.",
          blocks: [
            {
              kind: "text",
              text: "A project opens on this month (or week). The ring shows how much of it is ticked, across every stage; it stands beside the project’s name on a laptop and beside Deliverables on a phone. Under the name are the client, how it repeats and a one-time project’s delivery date.",
            },
            {
              kind: "steps",
              steps: [
                "Tap the project on the client’s Work.",
                { text: "Read the ring (highlighted).", shot: "admin/project-page" },
                "Tap the month before or after in the row of months. A project with one month just names it.",
                "Under “Needs a date”, shown only while some have none, tap “+ Date” beside each one.",
              ],
            },
            {
              kind: "text",
              text: "Each deliverable is one row, late first, then by date: its name, its date, how late it is (“3 days late” in red) or “No date” in amber, a short bar with a part for each group of stages, and its next step. Finished ones wait under one line at the end, such as “2 done · 1 closed”. Tap a row to open the deliverable.",
            },
            {
              kind: "text",
              text: "Details, the last line, opens the client contact, how often it repeats, the delivery date, the template it started from, the notes and your project fields. The clock (History) in the header shows what changed.",
            },
            {
              kind: "note",
              text: "Closed and carried deliverables are not counted in the ring. The project says its state only when it changes something: On hold, Ready to complete, Completed or Cancelled. An empty month says “No deliverables yet: add one or start from a template.”",
            },
          ],
          keywords: [
            "progress",
            "ring",
            "cycle",
            "month",
            "late",
            "no date",
            "next",
            "details",
            "client contact",
          ],
        },
        {
          id: "admin-deliverable-rows",
          title: "Tick the next stage from the list",
          summary: "One tap on a row moves the deliverable on.",
          blocks: [
            {
              kind: "text",
              text: "Each open deliverable’s row has one button that names its next stage, so you can move it on without opening it. The same button is on a client’s Work and on Today.",
            },
            {
              kind: "steps",
              steps: [
                {
                  text: "Tap “Next: ‹stage›” on the row to tick that stage.",
                  shot: "admin/deliverable-rows",
                },
                "Read the toast, such as “Ticked Video steps · Edit on Reel 2”, and tap Undo if it was a mistake.",
                "Once every stage is ticked the button says Mark done.",
              ],
            },
            {
              kind: "next",
              text: "The row’s bar and the ring move at once, and the tick is added to the History.",
            },
            {
              kind: "note",
              text: "For any other stage, or to untick one, open the deliverable: tap anywhere else on its row. Stages tick only while it is open.",
            },
          ],
          keywords: ["tick", "untick", "next", "undo", "quick", "one tap"],
        },
        {
          id: "admin-add-deliverable",
          title: "Add a deliverable to this month",
          summary: "Add one mid-cycle without changing the list.",
          blocks: [
            {
              kind: "text",
              text: "Give a Title, a Planned date and Notes. Not sure of the date yet? Tick Not sure yet: the button reads Add without a date, and the deliverable says No date until you give it one. Start from lets you copy the stages of a deliverable template. The default is the project’s default stages.",
            },
            {
              kind: "steps",
              steps: [
                "Open the project and tap Add deliverable (Add on a phone), beside Deliverables.",
                "Enter the Title.",
                "Choose Start from if you want a template’s stages.",
                "Pick its Planned date, or tick Not sure yet.",
                "Tap Add deliverable (Add without a date when Not sure yet is ticked). With neither, the date field asks for one.",
              ],
            },
            {
              kind: "next",
              text: "The deliverable joins this cycle.",
            },
            {
              kind: "note",
              text: "It joins this cycle only. The Deliverables list for next month stays as it is, until the month-end question “Keep ‹Month›’s extra deliverables next month?”. The button is hidden once the cycle has ended.",
            },
          ],
          keywords: [
            "add deliverable",
            "planned date",
            "extra",
            "not sure yet",
            "add without a date",
          ],
        },
        {
          id: "admin-deliverable-sheet",
          title: "Work on a deliverable",
          summary: "It opens at its next stage. Tick, edit and add notes.",
          blocks: [
            {
              kind: "text",
              text: "A deliverable opens in a panel, over the page you were on. Under its name: how late it is and its date, or that it has none. Then its stages, opened where the work is: a finished group is one line with a ✓ (“Pre-production 6/6”), the group in work shows its next stage, highlighted, and what follows, and a group still to come is its name and count. Tap a group’s line to see all of it, and again to fold it.",
            },
            {
              kind: "steps",
              steps: [
                { text: "Tap a deliverable to open it.", shot: "admin/deliverable-sheet" },
                "Tap a stage to tick it, or “Next: ‹stage›” at the foot. What you tick stays where it is until you close the panel, so a wrong tick is one more tap to undo.",
                "Tap Edit details to change the title, date or notes. The clock beside it (History) shows who changed what, and when.",
                {
                  text: "Tap ⋯, then Edit stages, to add, rename or remove stages for this deliverable only.",
                  shot: "admin/edit-stages",
                },
                "⋯ also has Another revision round, Move up or Move down (its place in the list; the toast says, for example, “Moved Reel 2 down”) and Save as template.",
              ],
            },
            {
              kind: "next",
              text: "Your ticks and edits are saved and added to the History. Ticked boxes are plain, never red.",
            },
            {
              kind: "note",
              text: "You can tick or untick stages only while the deliverable is open. Once it is done, closed or carried, only the title and notes can change.",
            },
          ],
          keywords: ["tick", "edit stages", "edit details", "history", "notes", "move up", "order"],
        },
        {
          id: "admin-revision-round",
          title: "Add another revision round",
          summary: "One more revision stage on a deliverable, in one tap.",
          blocks: [
            {
              kind: "text",
              text: "When the client asks for one more round of changes, add a revision stage instead of editing the stages by hand.",
            },
            {
              kind: "steps",
              steps: [
                {
                  text: "Open the deliverable, tap its ⋯ menu, then Another revision round (highlighted).",
                  shot: "admin/revision-round",
                },
                "Read the toast, such as “Added Revision 3”.",
              ],
            },
            {
              kind: "next",
              text: "The new stage follows the deliverable’s own revision stages (“Revision 2” is followed by “Revision 3”) in their group; one with none gets “Revision round 1”. It goes right after the last revision stage, or right after “Edit” when there is none, so it comes before “Posted”. With neither, it goes just before “Posted”, “Published” or “Delivered”, or at the end when there is none of those. Ticks already made stay.",
            },
            {
              kind: "note",
              text: "It works on open deliverables only. Reopen a done one first.",
            },
            {
              kind: "note",
              text: "Use it instead of typing numbered round stages (“Approval round 1”, “Approval round 2”). When a deliverable has two or more stages like that, Edit stages shows this tip.",
            },
          ],
          keywords: ["revision", "another round", "changes", "client feedback", "tip"],
        },
        {
          id: "admin-group-stages",
          title: "Split a long stage list into groups",
          summary: "You choose where each group starts; nothing is grouped by itself.",
          blocks: [
            {
              kind: "text",
              text: "A deliverable with 9 or more stages and no groups has “Group stages…” in its ⋯ menu. Nothing changes until you choose where each group starts.",
            },
            {
              kind: "steps",
              steps: [
                "Open the deliverable, tap ⋯, then Group stages….",
                "Tap the stage where each new group starts (“Start a group here”). The first group always starts at the first stage. Tap it again to undo.",
                "Name each group, such as Concept, Shoot and Post, then tap Group stages.",
                "Read the toast “Grouped the stages of ‹deliverable›”.",
              ],
            },
            {
              kind: "next",
              text: "The deliverable shows each group’s name and its own count. Ticks and the order stay as they were, and only that deliverable changes. The History lists each stage moved into its group.",
            },
            {
              kind: "example",
              text: "A 12-stage reel: Concept starts at Concept note, Shoot at Shoot planning, Post at Rough cut.",
            },
            {
              kind: "note",
              text: "A deliverable that already has groups is changed in Edit stages.",
            },
          ],
          keywords: ["group", "groups", "long", "stages", "split", "concept", "shoot"],
        },
        {
          id: "admin-mark-done",
          title: "Mark a deliverable done",
          summary: "Done is the approval. It counts straight away.",
          blocks: [
            {
              kind: "text",
              text: "For client work there is no separate approval step. Once every stage is ticked, the button on the row (and at the foot of the panel) changes from “Next: ‹stage›” to Mark done. A deliverable with no stages always says Mark done.",
            },
            {
              kind: "steps",
              steps: [
                {
                  text: 'Tap "Mark done" on the row, or open the deliverable and tap Mark done (highlighted).',
                  shot: "admin/deliverable-sheet",
                },
                "Read the toast “Marked ‹title› done”.",
                "Tap Undo within 6 seconds if it was a mistake.",
              ],
            },
            {
              kind: "next",
              text: "The deliverable counts as approved straight away and its ticks lock.",
            },
            {
              kind: "note",
              text: "To mark one done before every stage is ticked, open it and tap ⋯, then Mark done…. It asks first (“1 stage isn’t ticked”).",
            },
            {
              kind: "note",
              text: "After 6 seconds the Undo is gone. Use Reopen… to send it back.",
            },
          ],
          keywords: ["done", "approve", "undo", "complete deliverable"],
        },
        {
          id: "admin-reopen-close-deliverable",
          title: "Reopen or close a deliverable",
          summary: "Send a done deliverable back, or close one for good.",
          blocks: [
            {
              kind: "text",
              text: "Reopen… sends a done deliverable back to open. Close deliverable… (in red) keeps it in the cycle as closed, not done, and asks why: “Not needed this month” (the client dropped or moved it; “this week” on a weekly project, “Not needed” on a one-time one) or “Not delivered” (we didn’t deliver it).",
            },
            {
              kind: "steps",
              steps: [
                "Open the deliverable. A done one is under the line that counts the finished ones, such as “2 done”.",
                "Tap Reopen… (done ones) or Close deliverable….",
                "To close, pick Not needed or Not delivered.",
                "Write the reason.",
                "Confirm. Keep it leaves it as it was.",
              ],
            },
            {
              kind: "next",
              text: "A reopened deliverable stops counting as done until it is done again. A closed one stays in the cycle as closed.",
            },
            {
              kind: "note",
              text: "Closing cannot be undone. Use Reopen… if you only need more changes. The kind shows when you open the closed deliverable; only the Owner can change it afterwards.",
            },
          ],
          keywords: ["reopen", "close", "send back", "reason", "not needed", "not delivered"],
        },
        {
          id: "admin-bulk-actions",
          title: "Select several deliverables",
          summary: "Select rows, then mark done, tick a stage or edit them all.",
          blocks: [
            {
              kind: "text",
              text: "Tap Select beside Deliverables (on a phone, the icon of ticked lines). It says “Select deliverables, then choose an action.” Checkboxes appear and the rows’ own buttons step aside.",
            },
            {
              kind: "steps",
              steps: [
                "Tap the rows you want: a tap anywhere on a row selects it. Select all takes every row.",
                {
                  text: "Use the bar at the bottom: Mark N done (it asks “Mark N deliverables done?” first), Tick a stage then “Tick ‹stage› on N”, or Edit N (highlighted).",
                  shot: "admin/select-edit",
                },
                "Tap Done, or go back, to leave Select.",
              ],
            },
            {
              kind: "next",
              text: "The action applies to every selected row.",
            },
            {
              kind: "note",
              text: "Mark N done asks you to confirm. Read the number before you do.",
            },
          ],
          keywords: ["bulk", "select", "many", "tick a stage", "select all"],
        },
        {
          id: "admin-bulk-edit",
          title: "Edit several deliverables at once",
          summary: "Plan, move dates, add a stage group or rename, all in one go.",
          blocks: [
            {
              kind: "text",
              text: "Select the deliverables, tap Edit N in the bar and pick an edit. Each opens a sheet that names what it changes.",
            },
            {
              kind: "steps",
              steps: [
                "Set planned date…: pick a Planned date; every selected deliverable is planned for it.",
                "Move planned dates…: set “By how many days” and choose Earlier or Later. One without a planned date stays as it is.",
                "Add a stage group…: build the “Groups to add”, typed or from a preset.",
                "Rename…: type a New name with {n} where the number goes ({title} keeps the current name), set Start at, check the Preview and tap Rename N.",
              ],
            },
            {
              kind: "example",
              text: "“Reel {n}” starting at 5 renames three deliverables to Reel 5, Reel 6 and Reel 7, in the list’s order.",
            },
            {
              kind: "next",
              text: "The toast says what changed, such as “Renamed 3 deliverables”.",
            },
            {
              kind: "note",
              text: "Edit N counts only the open deliverables you selected. An edit is all or nothing: if one of them cannot change, nothing changes and the message names it.",
            },
            {
              kind: "note",
              text: "Deliverables with no planned date: every working morning at 8 am, while any are left, you get “3 deliverables need a date” (by client); tapping it opens Set dates on Today. A client and a project list them on top, each with “+ Date”; on a client, Set dates gives them all one at once. If one goes 2 working days without a date, the Owner is told too, naming the oldest. Until then each says No date (amber), and one still not done when its month or week ends counts as late. You can also select them and use Set planned date….",
            },
          ],
          keywords: [
            "no date",
            "undated",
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
          id: "admin-project-activity",
          title: "See what changed on a project",
          summary: "See every change made to a project.",
          blocks: [
            {
              kind: "steps",
              steps: [
                "Open the project and tap the clock (History) in the header.",
                "Use the chips All, Deliverables, Stages and Project to narrow it.",
                "Tap Show older for more.",
              ],
            },
            {
              kind: "next",
              text: "You see the latest 20 entries first.",
            },
            {
              kind: "note",
              text: "Each deliverable also has its own History: open it and tap the clock.",
            },
          ],
          keywords: ["history", "audit", "who changed"],
        },
        {
          id: "admin-complete-cancel-project",
          title: "Complete, cancel or reopen a project",
          summary: "Finish, cancel or bring back a project from its ⋯ menu.",
          blocks: [
            {
              kind: "text",
              text: "The project ⋯ menu has Edit details, Default stages, Deliverables list (repeating projects), Save as template, Copy schedule as text, Complete project, and Cancel project… with a reason.",
            },
            {
              kind: "steps",
              steps: [
                "Open the project and tap ⋯.",
                "Choose Complete project, or Cancel project… and give a reason (Keep project closes the question without cancelling).",
                "To change anything later, tap ⋯ and choose Reopen project….",
              ],
            },
            {
              kind: "next",
              text: "A banner reads “Completed: read-only.” Every change is refused until you reopen the project.",
            },
            {
              kind: "text",
              text: "A one-time project can be finished with its last deliverable. A monthly or weekly project never asks.",
            },
            {
              kind: "steps",
              steps: [
                "On the project page, tap Mark done on the last open deliverable.",
                {
                  text: "It asks “Complete the project too?”. Tap Mark done and complete project (highlighted) to do both at once; it has no Undo.",
                  shot: "admin/complete-prompt",
                },
                "Or tap Mark done only: the deliverable is marked as usual, with its Undo, and the project stays open.",
              ],
            },
            {
              kind: "text",
              text: "If the last deliverable is marked done another way (from Today, with Mark N done, or with Mark done only), nothing is lost: a message says “All deliverables done” with a Complete project button, and the project says “Ready to complete” on its page and on the client’s Work until you complete it.",
            },
            {
              kind: "note",
              text: "A completed or cancelled project is read-only. Reopen project… brings it back.",
            },
          ],
          keywords: [
            "complete",
            "cancel",
            "read-only",
            "reopen project",
            "last deliverable",
            "ready to complete",
            "mark done and complete",
          ],
        },
        {
          id: "admin-project-hold",
          title: "Put a project on hold, and resume it",
          summary: "Pause your client's project with a reason; settle its dates when it resumes.",
          blocks: [
            {
              kind: "text",
              text: "When your client pauses work, put the project on hold. No new cycles are made and no escalations or reminders go out. Its open deliverables say “On hold” in amber, never late, and wait: nothing is ticked or marked done until it resumes. The ring keeps its numbers. The Owner can hold your clients’ projects too; you are told when he does.",
            },
            {
              kind: "steps",
              steps: [
                {
                  text: "Open the project, tap ⋯ and choose Put on hold… (highlighted).",
                  shot: "admin/project-hold-menu",
                },
                {
                  text: "Write why, then tap Put on hold (highlighted).",
                  shot: "admin/project-hold-sheet",
                },
                {
                  text: "To go on, tap Resume… (highlighted) on the amber “On hold since ‹date›” banner (or in ⋯).",
                  shot: "admin/project-hold-banner",
                },
                {
                  text: "Give each deliverable whose planned date passed a new date. For any from a month that has ended, choose Carry forward, Close (with why and its kind) or Leave pending (the list, highlighted). If a one-time project's delivery date passed while it was on hold, choose a new delivery date too: it is required.",
                  shot: "admin/project-resume-sheet",
                },
                "Tap Resume project: everything is settled in one go.",
              ],
            },
            {
              kind: "text",
              text: "A project on hold, yours or one the Owner held, shows it as soon as you open it:",
            },
            {
              kind: "steps",
              steps: [
                {
                  text: "On the client’s Work, its line says “On hold” (highlighted).",
                  shot: "admin/project-held-row",
                },
                {
                  text: "Open one of its deliverables: it says that ticks and Mark done wait until the project is resumed (highlighted), and its stages are greyed out.",
                  shot: "admin/item-held-sheet",
                },
              ],
            },
            {
              kind: "next",
              text: "Your report shows “On hold · n deliverables” for the period: tap it to see them.",
            },
            {
              kind: "note",
              text: "A held project’s deliverables stay out of Today, the overdue list and the carry screen; its resume settles them. Edits and Close still work.",
            },
          ],
          link: { href: "/clients/items?filter=on_hold", label: "See deliverables on hold" },
          keywords: ["on hold", "hold", "pause", "resume", "paused project"],
        },
        {
          id: "admin-copy-schedule",
          title: "Send the schedule on WhatsApp",
          summary: "Copy the shown cycle's plan as plain text.",
          blocks: [
            {
              kind: "steps",
              steps: [
                "Open the project on the cycle you want.",
                {
                  text: "Tap ⋯, then Copy schedule as text (highlighted).",
                  shot: "admin/copy-schedule",
                },
                "Read the toast “Schedule copied: paste it into WhatsApp”, then paste it into the chat.",
              ],
            },
            {
              kind: "example",
              text: "The text starts with the project and the month in bold, then each planned date (“Tue 21 Oct”) with its deliverables, and “Not planned yet” last. A done one says “(done)”.",
            },
            {
              kind: "next",
              text: "Closed and carried deliverables are left out: they are not this cycle’s work.",
            },
            {
              kind: "note",
              text: "If the browser does not allow copying, it says “The schedule could not be copied”. Try again, or copy from a laptop.",
            },
          ],
          keywords: ["whatsapp", "copy", "schedule", "share", "plan", "send to client"],
        },
      ],
    },
    {
      id: "stage-groups",
      title: "Stage groups",
      topics: [
        {
          id: "admin-stage-groups-what",
          title: "What a stage group is",
          summary: "A heading over a list of stages, such as Edit or Review.",
          blocks: [
            {
              kind: "text",
              text: "A stage group is a heading over its stages. A deliverable can have one group or several. An older list made before groups existed is one untitled group; tap Name this group to give it a name. A stage name must be unique inside its group.",
            },
            {
              kind: "example",
              text: "Group “Edit” holds Rough cut and Fine cut. Group “Review” holds Internal check and Final check. The chips show 1/2 and 0/2.",
            },
          ],
          keywords: ["group", "stages", "untitled", "name this group"],
        },
        {
          id: "admin-stage-groups-edit",
          title: "Add, move and remove groups and stages",
          summary: "Add a group, add from a preset, reorder, or remove.",
          blocks: [
            {
              kind: "text",
              text: "Each group and each stage has a ⋯ menu with Move up, Move down and Remove. On a phone, long press the handle to start a drag.",
            },
            {
              kind: "steps",
              steps: [
                'Tap Add a group, or "Add from a preset…" (highlighted). The preset becomes a new group named after it.',
                "Type the Group name and the stages, one per line.",
                "Type a stage under “Add a stage” and press Enter to add more.",
                "Long press the handle and drag, or use Move up and Move down.",
                "Use Remove group or Remove stage to take one away.",
              ],
            },
            {
              kind: "next",
              text: "The groups and stages show in the new order.",
            },
            {
              kind: "note",
              text: "A list holds at most 100 stages. Only one group may be left without a name.",
            },
          ],
          keywords: ["add a group", "preset", "drag", "reorder", "100 stages"],
        },
        {
          id: "admin-default-stages",
          title: "Default stages",
          summary: "What a new deliverable starts with.",
          blocks: [
            {
              kind: "text",
              text: "A project’s Default stages are what a new deliverable starts with when it has none of its own. Open them from the project ⋯ menu.",
            },
            {
              kind: "note",
              text: "Changing the defaults never changes deliverables that already exist. To change one deliverable’s stages, open it and tap ⋯, then Edit stages.",
            },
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
          id: "admin-stage-presets",
          title: "Make a stage preset",
          summary: "Save a reusable list of stages in Settings.",
          blocks: [
            {
              kind: "text",
              text: "A stage preset is a flat list of stages you reuse. Each row shows who made it.",
            },
            {
              kind: "steps",
              steps: [
                "Open Settings, then Templates: Stage presets is the first section (on a phone, the Presets tab).",
                {
                  text: 'Tap "Add preset" (highlighted) to add a preset.',
                  shot: "admin/stage-presets",
                },
                "Enter the Name and the Stages in order (up to 100).",
                "Tap Add preset.",
              ],
            },
            {
              kind: "next",
              text: "The preset appears in the list and can be used when you build stages.",
            },
            {
              kind: "note",
              text: 'You can edit or archive only the presets you made. Archive stops new projects from offering it, with Undo in its message for a few seconds; later, "Archived (n)" at the foot of the list has Restore. Projects that already used it keep their stages.',
            },
          ],
          link: { href: "/settings/templates#presets", label: "Open Stage presets" },
          keywords: ["preset", "stages", "archive"],
        },
        {
          id: "admin-project-template-build",
          title: "Build a project template",
          summary: "Save a whole project shape: repeat, groups and deliverables.",
          blocks: [
            {
              kind: "text",
              text: "A project template has a Name, Repeats, Default stage groups, Deliverables (with × N), a Description and field defaults. A preview follows the form.",
            },
            {
              kind: "steps",
              steps: [
                "Open Settings, then Templates.",
                'Tap "Add project template" beside Project templates.',
                "Enter the Name and choose Repeats.",
                {
                  text: 'Add the deliverables, using "How many" (highlighted) for × N where it helps.',
                  shot: "admin/template-builder",
                },
                "Check the preview, then tap Add template. On a phone the button is Preview and save: the preview opens as its own step, and Back to editing returns to the form.",
              ],
            },
            {
              kind: "next",
              text: "The toast says “Added ‹name›: New project offers it under Start from”, and New project offers it under Start from.",
            },
            {
              kind: "note",
              text: "A template is copied into a project when you use it, so later template edits never change existing projects.",
            },
          ],
          link: { href: "/settings/templates", label: "Open Templates" },
          keywords: ["project template", "build", "× N"],
        },
        {
          id: "admin-deliverable-templates",
          title: "Make a deliverable template",
          summary: "Save a name and stage groups for a deliverable you repeat.",
          blocks: [
            {
              kind: "text",
              text: "A deliverable template holds a Name and its stage groups, with a preview.",
            },
            {
              kind: "steps",
              steps: [
                "Open Settings, then Templates.",
                'Tap "Add deliverable template" beside Deliverable templates.',
                "Name it and build its stage groups.",
                "Check the preview and tap Add template (on a phone, Preview and save).",
              ],
            },
            {
              kind: "next",
              text: "The toast says “Added ‹name›: + Add deliverable offers it”. Use it from Start from in Add deliverable, or when building a project template.",
            },
            {
              kind: "note",
              text: "Using a template copies its stages. Later template edits do not change work already made from it.",
            },
          ],
          link: { href: "/settings/templates", label: "Open Templates" },
          keywords: ["deliverable template", "stage groups"],
        },
        {
          id: "admin-save-as-template",
          title: "Save as template",
          summary: "Turn a good project or deliverable into a template.",
          blocks: [
            {
              kind: "text",
              text: "A project template keeps the structure only: the repeat, the default stage groups and the deliverables with their stages, never the description or custom field values. A deliverable template keeps its stage groups, with no ticks or dates.",
            },
            {
              kind: "steps",
              steps: [
                "Open the project or deliverable and tap ⋯.",
                "Tap Save as template.",
                { text: 'Edit the "Template name" (highlighted).', shot: "admin/save-as-template" },
                "Save.",
              ],
            },
            {
              kind: "next",
              text: "A message offers Open templates.",
            },
            {
              kind: "note",
              text: "The original stays as it is.",
            },
          ],
          keywords: ["save as template", "reuse"],
        },
        {
          id: "admin-templates-yours",
          title: "Your templates and the Owner’s",
          summary: "You edit and archive your own; templates are copied, never linked.",
          blocks: [
            {
              kind: "text",
              text: "Templates is one page: Stage presets, Deliverable templates and Project templates, then, under a line, Task templates (on a phone, four tabs), with one search box for all of them. Every stage preset, deliverable and project template row has a Preview button, and a tap on one of your own opens it to change. On a laptop, point at your own row and a pencil and an archive box (“Archive ‹name›”) appear in place of the ⋯ (a finger taps the ⋯ instead; on a tablet they are always there); on a phone they are in the row’s ⋯. You edit and archive only the templates you made. The Owner can do it for any; one you cannot change says so under its name, such as “by Sample Admin · view only”, and keeps Preview. With none yet, a list says so, such as “No project templates yet: Add one to start projects faster.”",
            },
            {
              kind: "steps",
              steps: [
                {
                  text: "Open Settings, then Templates, and use the search box (highlighted).",
                  shot: "admin/templates",
                },
                "Tap Preview on a stage preset, deliverable or project template to see what work made from it gets.",
                "Edit or archive one of your own. Archive asks first.",
              ],
            },
            {
              kind: "next",
              text: "An archived template stops being offered: the message “‹name› archived” has Undo for a few seconds, and “Archived (n)” at the foot of the list has Restore later. The question's Archive button is plain, not red: nothing is destroyed.",
            },
            {
              kind: "note",
              text: "A template is copied into a project when you use it, so later template edits never change existing projects. Only the Owner can delete a template for good; work made from it keeps everything, and a project's Details then read “Template: ‹name› (deleted)”.",
            },
          ],
          link: { href: "/settings/templates", label: "Open Templates" },
          keywords: ["archive", "restore", "own templates", "linked"],
        },
      ],
    },
    {
      id: "recurring",
      title: "Monthly retainers",
      topics: [
        {
          id: "admin-retainer-walkthrough",
          title: "Set up a monthly retainer, start to finish",
          summary: "Build work that comes back every month, from presets to a renewing project.",
          blocks: [
            {
              kind: "text",
              text: "A retainer is work that comes back every month. You build it once from small parts, and MaxOff makes a fresh cycle each month. This walk-through uses a monthly retainer for Sample Client.",
            },
            {
              kind: "steps",
              steps: [
                {
                  text: "Make stage presets. In Settings, Templates, Stage presets, add “Edit” (Rough cut, Fine cut) and “Review” (Internal check, Final check).",
                  shot: "admin/stage-presets",
                },
                "Make a deliverable template. In Settings, Templates, add “Reel” and give it stage groups, for example Edit and Review.",
                "Build a project template named “Monthly retainer” with Repeats set to Monthly and the deliverables Reel × 4 and Post × 2.",
                "Create the project. Open Sample Client and tap New project beside Projects. Under Start from pick “Monthly retainer” and check the preview.",
                "Tap Create project.",
              ],
            },
            {
              kind: "example",
              text: "The Monthly retainer makes Reel 1 to Reel 4 and Post 1 to Post 2, each with its stage groups. The preview shows the Reels as one collapsed card marked ×4.",
            },
            {
              kind: "next",
              text: "This month’s cycle appears at once. A new one is made every month.",
            },
            {
              kind: "note",
              text: "There is no template picker for deliverables inside New project. Pick the deliverable template when you build the project template, or use Start from in Add deliverable.",
            },
          ],
          link: { href: "/settings/templates", label: "Open Templates" },
          keywords: ["retainer", "monthly", "recurring", "repeat", "walk-through"],
        },
        {
          id: "admin-retainer-adjust",
          title: "Adjust this month",
          summary: "Add a deliverable or edit stages for one month only.",
          blocks: [
            {
              kind: "text",
              text: "This month needs one more Post? Add it to the running cycle.",
            },
            {
              kind: "steps",
              steps: [
                "Open the project and stay on the current cycle.",
                "Tap Add deliverable and enter “Post 3”.",
                "To change one deliverable’s stages, open it and tap Edit stages.",
              ],
            },
            {
              kind: "next",
              text: "The change applies to this month only. Editing stages on a deliverable changes that deliverable only.",
            },
            {
              kind: "note",
              text: "Add deliverable affects this cycle only. To change what every month starts with, edit the Deliverables list.",
            },
          ],
          keywords: ["this month", "adjust", "extra post"],
        },
        {
          id: "admin-retainer-monthly",
          title: "What happens every month",
          summary: "A new cycle starts at 00:00 IST, filled from the Deliverables list.",
          blocks: [
            {
              kind: "text",
              text: "At 00:00 IST on the 1st (Mondays for a weekly project) MaxOff makes a new cycle from the Deliverables list, with each line’s stages. This happens only while the client is Active and the project is open.",
            },
            {
              kind: "steps",
              steps: [
                {
                  text: "Open the project and tap ⋯, then Deliverables list.",
                  shot: "admin/deliverables-list",
                },
                "Rename or add lines, and open Stages on a line to change them.",
                "To get ahead, tap ⋯ and Start ‹period› and confirm “Start ‹period› now?”.",
              ],
            },
            {
              kind: "next",
              text: "The next cycle is made by itself. A recurring project gets its current period’s cycle as soon as you create it.",
            },
            {
              kind: "note",
              text: "A Paused client gets no new cycle. Start ‹period› only appears when the next cycle may start, and the deliverables you named ahead of time are already in place.",
            },
          ],
          keywords: ["new cycle", "00:00", "start early", "deliverables list", "paused"],
        },
        {
          id: "admin-keep-extras",
          title: "Keep a month’s extra deliverables",
          summary: "At month end, say whether this month’s extras repeat.",
          blocks: [
            {
              kind: "text",
              text: "Near the end of a month, a repeating project that gained deliverables this cycle asks “Keep ‹Month›’s extra deliverables next month?” (a weekly one: “next week?”). It lists the ones added this cycle that are not on the Deliverables list and says: “Yes adds them to the deliverables list from ‹Month›; No leaves the list as it is.”",
            },
            {
              kind: "steps",
              steps: [
                "Open the project and read the card at the top.",
                "Tap Yes, keep them to add them to the Deliverables list.",
                "Or tap No: the list stays as it is.",
              ],
            },
            {
              kind: "next",
              text: "Yes adds them for later cycles only: this month and any cycle already started stay as they are. The toast says, for example, “2 deliverables added to the deliverables list from November 2026”.",
            },
            {
              kind: "note",
              text: "The card shows from 6 days before the month’s last day to 7 days after (a weekly project: from its last 2 days to 2 days after), once per cycle. Either answer is kept and the card goes.",
            },
          ],
          keywords: ["extra", "keep", "month end", "deliverables list", "next month", "yes no"],
        },
        {
          id: "admin-retainer-unfinished",
          title: "Decide what to do with unfinished deliverables",
          summary: "Carry forward, Leave pending or Close when a cycle ends.",
          blocks: [
            {
              kind: "text",
              text: "When a cycle ends with open deliverables, the project shows a link: “‹period› has ended: N unfinished deliverables to decide”. It opens the Unfinished deliverables screen, grouped by project and cycle.",
            },
            {
              kind: "steps",
              steps: [
                "Open the link, or Unfinished deliverables from Today.",
                "Select the rows, or select none to act on all.",
                "Tap Carry N forward, or Leave N pending.",
                "For one row, tap Close…, pick Not needed or Not delivered, and say why.",
              ],
            },
            {
              kind: "next",
              text: "A carried deliverable shows “Carried from …” in the next cycle.",
            },
            {
              kind: "note",
              text: "Carry forward is hidden on an Inactive client. Close or leave those pending.",
            },
          ],
          link: { href: "/clients/items/decide", label: "Open Unfinished deliverables" },
          keywords: ["carry forward", "leave pending", "close", "unfinished", "ended cycle"],
        },
        {
          id: "admin-retainer-save-template",
          title: "Save a good month as a template",
          summary: "Keep the shape of a month that worked.",
          blocks: [
            {
              kind: "text",
              text: "Once a month looks right, save it so the next retainer starts from it.",
            },
            {
              kind: "steps",
              steps: [
                {
                  text: "Open the project and tap ⋯, then Save as template.",
                  shot: "admin/save-as-template",
                },
                "Name it, for example “Monthly retainer”.",
                "Next time, pick it under Start from in New project.",
              ],
            },
            {
              kind: "next",
              text: "The next retainer starts from that template.",
            },
            {
              kind: "note",
              text: "The template is a copy. The project you saved it from stays as it is.",
            },
          ],
          keywords: ["save template", "reuse month"],
        },
        {
          id: "admin-deliverables-list",
          title: "The Deliverables list",
          summary: "What every new month starts with.",
          blocks: [
            {
              kind: "text",
              text: "On a recurring project, ⋯ then Deliverables list holds one row per line. Every month starts with these. Open Stages on a line to change its stage groups, and add lines with × N.",
            },
            {
              kind: "text",
              text: "While this month is running, an add asks “Also add ‹title› to ‹October 2026›?”. Add to ‹October› too also adds it to this month, with its stages; From ‹November› starts it next month.",
            },
            {
              kind: "note",
              text: "Add deliverable on the project page adds to the running month only. The list stays as it is.",
            },
          ],
          keywords: ["deliverables list", "lines", "stages per line"],
        },
        {
          id: "admin-carry-screen",
          title: "The carry screen",
          summary: "Where unfinished deliverables from an ended cycle are decided.",
          blocks: [
            {
              kind: "text",
              text: "Unfinished deliverables says: carry forward, leave pending or close what an ended cycle left open. Each cycle has Carry N forward and Leave N pending. Each row has Close…, which asks Not needed or Not delivered, then why. A carried deliverable shows “Carried from …” in the next cycle. When nothing is waiting it says “Nothing to decide.”",
            },
          ],
          link: { href: "/clients/items/decide", label: "Open Unfinished deliverables" },
          keywords: ["decide", "carried", "pending"],
        },
        {
          id: "admin-client-deliverables",
          title: "Every client’s deliverables in one list",
          summary: "All open deliverables of the clients you run, late first.",
          blocks: [
            {
              kind: "text",
              text: "All deliverables groups them by when they need you: Late, This week (up to Sunday), Later, No date and On hold. Each row has its date, client and project (and the month, when it is another one), how far it is and the stage it waits for (“Next: Script”).",
            },
            {
              kind: "steps",
              steps: [
                "Open Clients, then tap All deliverables under the list.",
                {
                  text: 'Under State choose Open, "Overdue" (highlighted: the late ones only) or On hold.',
                  shot: "admin/client-deliverables",
                },
                "Narrow by client or by project, or search by name.",
                "Tap a row to open that deliverable.",
              ],
            },
            {
              kind: "next",
              text: "Its project opens on the deliverable’s own month, with the deliverable open over it.",
            },
            {
              kind: "note",
              text: "On the day a deliverable is planned, at 8 am, you get one alert with all of that day’s, such as “3 deliverables are due today”. Tap it, and mark each one done when it is delivered. It comes once, never by email, and only for your Active clients. One still open the next morning is in the overdue alert; if it stays open, the Owner is told a day later.",
            },
          ],
          link: { href: "/clients/items", label: "Open All deliverables" },
          keywords: [
            "all deliverables",
            "overdue deliverables",
            "across clients",
            "all clients",
            "due today",
            "reminder",
            "8 am",
          ],
        },
      ],
    },
    {
      id: "settings",
      title: "Settings",
      topics: [
        {
          id: "admin-settings-overview",
          title: "What you can change in Settings",
          summary: "Notifications, Job titles, Custom fields and Templates.",
          blocks: [
            {
              kind: "text",
              text: "You see four sections in two groups named by what they hold: Team (Notifications, Job titles) and Lists, fields and templates (Custom fields, Templates), each row with one line on what is set now, such as “5 titles”. A line in amber waits for you: someone on your open tasks can’t be reached. Help, under them, opens How MaxOff works. Notifications shows who on your open tasks can’t be reached. Job titles are the titles people can be given. Templates (stage presets and every kind of template, on one page) has its own topics. Custom fields are extra fields on clients and contacts.",
            },
            {
              kind: "steps",
              steps: [
                { text: "Open Settings.", shot: "admin/settings" },
                "Pick the section you need.",
              ],
            },
            {
              kind: "note",
              text: "The rest of Settings is the Owner’s, including Task types and Thresholds. You will not see them.",
            },
          ],
          link: { href: "/settings", label: "Open Settings" },
          keywords: ["settings", "job titles", "custom fields"],
        },
        {
          id: "admin-settings-reach",
          title: "See who can’t be reached",
          summary: "Find people on your open tasks who will miss a push.",
          blocks: [
            {
              kind: "text",
              text: "Settings, Notifications lists people on your open tasks who can’t be reached by push, and why.",
            },
            {
              kind: "steps",
              steps: [
                "Open Settings, then Notifications.",
                "Read the Can’t be reached list.",
                "Ask that person to turn on notifications on their phone.",
              ],
            },
            {
              kind: "next",
              text: "When all is well it says “Everyone on your open tasks can be reached.”",
            },
          ],
          link: { href: "/settings/notifications", label: "Open Notifications settings" },
          keywords: ["reachable", "push", "can't be reached"],
        },
        {
          id: "admin-settings-lists",
          title: "Job titles and custom fields",
          summary: "Add titles and extra fields that the rest of the app uses.",
          blocks: [
            {
              kind: "text",
              text: "Custom fields add extra fields to clients and contacts, either for everyone or for one client.",
            },
            {
              kind: "steps",
              steps: [
                "Open Settings.",
                "Choose Job titles or Custom fields.",
                'Tap "Add job title" (or "Add field") at the top of the list, or tap a row to change it, and save. Fields for every client are the Owner’s and do not open.',
              ],
            },
            {
              kind: "next",
              text: "The entry is offered across the app.",
            },
            {
              kind: "note",
              text: "Job titles are just labels: they never change what someone can do. To stop offering one, Archive it. Only the Owner can delete an entry, and only one nothing ever used.",
            },
          ],
          link: { href: "/settings/job-titles", label: "Open Job titles" },
          keywords: ["job title", "custom field", "client fields"],
        },
      ],
    },
    {
      id: "notifications",
      title: "Alerts and your phone",
      topics: [
        {
          id: "admin-alerts",
          title: "Read your Alerts",
          summary: "Open each alert and clear your unread count.",
          blocks: [
            {
              kind: "text",
              text: "Alerts holds your notifications, each one a tap away from what it is about. It is one list grouped by day: Today, Yesterday, Earlier this week, then Older. “Show older” at the end adds the next ones. Each row starts with the photo (or initials) of the person who caused it, or a bell when MaxOff sent it itself. An unread alert has a red dot, a bold title and a slightly lighter row; times read like 6 pm.",
            },
            {
              kind: "text",
              text: "An alert is one line: who did what, then the one thing worth knowing. The rest is on the screen it opens. An hourglass means it still waits for you. When one person does the same thing several times in a day, it is one line, such as “Ria finished 3 tasks”: tap it to see them under it. “11+” means older ones of that day are still to come: “Show older” brings them.",
            },
            {
              kind: "steps",
              steps: [
                "Tap the bell.",
                "Choose All or Unread. Unread says how many.",
                "Tap an alert to open what it is about.",
                "Tap Mark all read when you are done.",
              ],
            },
            {
              kind: "next",
              text: "The alert opens its screen, and the back control then reads Alerts. Mark all read clears the count.",
            },
          ],
          link: { href: "/notifications", label: "Open Alerts" },
          keywords: ["bell", "unread", "mark all read", "hourglass", "grouped"],
        },
        {
          id: "admin-push",
          title: "Turn on push on this device",
          summary: "Set up push notifications once on each phone or laptop.",
          blocks: [
            {
              kind: "text",
              text: "Push notifications are set up per device. The list of your devices says where your notifications go.",
            },
            {
              kind: "steps",
              steps: [
                "On an iPhone, first add MaxOff to the Home Screen and open it from there.",
                "Open Me and tap Notifications.",
                "Tap Turn on (or Turn on here).",
                "Allow notifications when asked.",
              ],
            },
            {
              kind: "next",
              text: "When it works it says “Notifications are on for this device”.",
            },
            {
              kind: "note",
              text: "Do this on every device you use.",
            },
          ],
          link: { href: "/me", label: "Open Me" },
          keywords: ["push", "devices", "iphone", "home screen", "allow"],
        },
      ],
    },
    {
      id: "help",
      title: "Help and troubleshooting",
      topics: [
        missingButtonTopic(
          "Some buttons are the Owner’s: client states, assigning an Admin, deciding attendance, leave and expenses, final task approval, Task types and Thresholds. Others depend on the step: Approve appears only after the primary owner marks a task done; Edit task and Cancel task appear only on tasks you created or approve; a completed project is read-only until it is reopened; a deliverable’s button says Mark done only once every stage is ticked (sooner, it is in the deliverable’s own ⋯); Edit N in Select mode counts only open deliverables; and there is no New project on an Inactive client.",
        ),
        twoStepTopic(),
        ...COMMON_HELP_TOPICS,
      ],
    },
  ],
};
