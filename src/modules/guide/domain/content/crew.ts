import type { Guide } from "../types";
import { COMMON_HELP_TOPICS, missingButtonTopic, twoStepTopic } from "./common";

/** The guide for the role shown as ROLE_LABELS.staff. Describes only what is built today. */
export const CREW_GUIDE: Guide = {
  role: "staff",
  sections: [
    {
      id: "getting-around",
      title: "Getting around",
      topics: [
        {
          id: "nav-bar",
          title: "Find your way around",
          summary: "Five tabs on a phone, a sidebar on a laptop.",
          blocks: [
            {
              kind: "text",
              text: "On a phone, the bar at the bottom has five tabs. With very large text set on the phone, it shows their icons only. On a laptop, the sidebar lists My Day, Tasks, Calendar, Attendance (the bar's Leave), Claims and Me. To get more room on a laptop, click the panel button at the top of the sidebar, beside MaxOff: the sidebar shrinks to its icons, and pointing at an icon shows its name. Click the M at the top to bring the names back. Ctrl+\\ (⌘\\ on a Mac) does the same. MaxOff remembers your choice on that computer.",
            },
            {
              kind: "steps",
              steps: [
                "My Day: your working day and what needs you today.",
                "Tasks: the work given to you.",
                "Calendar: your events, due dates, leave and holidays.",
                "Leave: attendance and leave requests.",
                "Me: your profile, your own pages, notifications and help.",
              ],
            },
            {
              kind: "note",
              text: '"Claims" is in the laptop sidebar. On a phone it is on Me, under Attendance.',
            },
            {
              kind: "text",
              text: "On a phone each screen has one bar at the top: the back arrow (or, on a main tab, the small MaxOff “M”, which takes you to your home screen), the title, the screen's ⋯ menu when it has one, and the bell. A ⋯ menu opens as a sheet from the bottom; back closes it.",
            },
            {
              kind: "text",
              text: "Help (this guide) is on Me, as How MaxOff works, and on a laptop also at the foot of the sidebar. On a laptop, your photo (or initials) at the top right opens Me in one click.",
            },
          ],
          link: { href: "/my-day", label: "Open My Day" },
          keywords: [
            "menu",
            "tabs",
            "navigation",
            "home",
            "sidebar",
            "where is",
            "collapse",
            "expand",
          ],
        },
        {
          id: "nav-alerts",
          title: "Open your alerts",
          summary: "The bell opens the Alerts screen.",
          blocks: [
            {
              kind: "steps",
              steps: [
                "Look for the bell. On a phone it sits in the title bar of each page. On a laptop it is at the top right.",
                'Tap the bell to open "Alerts".',
              ],
            },
            {
              kind: "note",
              text: "On a laptop the bell shows a count of unread alerts.",
            },
          ],
          link: { href: "/notifications", label: "Open Alerts" },
          keywords: ["bell", "notifications", "unread", "messages"],
        },
        {
          id: "weak-signal",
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
              text: "Retry never makes a second copy. If you were adding something (a task suggestion, an expense claim or a chat message) and it was saved before the signal dropped, Retry finds it instead of adding it again. If you changed something in between, MaxOff says it was already saved with the first details: close the form and check it there. Most forms that got no answer say “It may already be saved” when you close them, and the list behind is read again. If it still looks old, pull it down to read it again, or reload the page.",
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
              text: "Going back never loses what you typed in a leave request, a claim or an extra work note: MaxOff asks first, and “Keep editing” returns to it.",
            },
          ],
          keywords: ["offline", "no network", "signal", "retry", "slow", "duplicate", "connection"],
        },
      ],
    },
    {
      id: "my-day",
      title: "My Day",
      topics: [
        {
          id: "my-day-screen",
          title: "Read My Day",
          summary: "Your day at the top, then only what needs you.",
          blocks: [
            {
              kind: "steps",
              steps: [
                {
                  text: 'Open My Day. Today\'s date is under the title, and the line at the top shows where your day stands, such as "Start your day" (highlighted).',
                  shot: "staff/my-day",
                },
                "Tap the words in that line to open your attendance.",
                'Read the groups below it: "Not noted", "Changes requested", "Overdue" and "Due today".',
                'Each task says what you need to turn up and deliver: when it is, where, who it is for, who is with you ("With Meera, Kiran") and the start of what to hand in. When a shoot\'s deadline is not its end, both show ("2 – 4 pm · due 6 pm"). A link in the brief shows as "(link)".',
                "Tap anywhere on a task's row, its chip included, to open it. The whole brief and its links are there.",
                'If a task of yours is on hold, an "On hold · n" line under the groups opens them.',
                '"This week" is what else is coming: your events from when until when ("4 – 5 pm"), with the place and who they are for under the name; your deadlines ("Due 6 pm"); holidays and your own leave. A task already in the groups above is not repeated, and one marked Done is no longer listed. Tap a row to open it; "Calendar" opens the calendar.',
              ],
            },
            {
              kind: "next",
              text: 'If nothing is waiting, it says "Nothing needs you today."',
            },
            {
              kind: "note",
              text: 'On a laptop "This week" is a column on the right, and says "Nothing else this week." when nothing more is ahead; in a narrow window or on a phone it sits below, only when there is something in it. "Suggest a task" is a quiet link at the bottom.',
            },
          ],
          link: { href: "/my-day", label: "Open My Day" },
          keywords: ["home", "today", "dashboard", "what's next", "due"],
        },
        {
          id: "start-day",
          title: "Start your day",
          summary: "Record that you are working. The start time is the moment you tap.",
          blocks: [
            {
              kind: "steps",
              steps: [
                "Open My Day.",
                {
                  text: 'Tap "Start day" (highlighted) in the line at the top. It shows the time it will record, such as "Start day · 9:41 am".',
                  shot: "staff/start-day",
                },
                'Wait for "Your day has started".',
              ],
            },
            {
              kind: "next",
              text: "Your attendance shows you as working. When you finish, tap End day.",
            },
            {
              kind: "note",
              text: "There is no confirmation, so tap it when you actually begin. With no signal it says “No network, tap again.”: nothing was sent, so tap again when the signal is back (see Starting late). If your day is already started on another device, MaxOff tells you and refreshes. On a half day, Start day and End day still work. Work starts at 10 am; the line says so before you start. If you start more than 15 minutes after that, MaxOff asks for a short reason first (see Starting late).",
            },
          ],
          link: { href: "/my-day", label: "Open My Day" },
          keywords: ["attendance", "check in", "clock in", "begin", "present"],
        },
        {
          id: "started-working-prompt",
          title: 'The "Started working?" prompt',
          summary: "A reminder to start your day, or to choose leave.",
          blocks: [
            {
              kind: "text",
              text: 'On a working day, when you open the app and have not started, MaxOff asks "Started working?". It does not appear on a day off, on approved leave, or on your joining day.',
            },
            {
              kind: "steps",
              steps: [
                'Tap "Start day" if you are working.',
                'Or tap "On leave today? Choose leave".',
                "Pick Leave (the whole day off) or Half day, and add a reason if you like.",
                {
                  text: 'For a half day, choose "Morning off" (start your day after lunch; you won\'t be marked late) or "Afternoon off" (end your day after lunch; no need to ask to leave early) (highlighted).',
                  shot: "staff/start-prompt-half",
                },
                'Tap "Record leave".',
              ],
            },
            {
              kind: "next",
              text: 'You see "Sent to the Owner". If you choose "Just looking", the prompt comes back when you next open the app, but not more than once every 30 minutes.',
            },
            {
              kind: "note",
              text: "Comp leave cannot be chosen here. Request it from Attendance.",
            },
          ],
          keywords: ["popup", "reminder", "ask", "leave today", "just looking"],
        },
        {
          id: "end-day",
          title: "End your day",
          summary: "Record that you have finished. It is final for the day.",
          blocks: [
            {
              kind: "steps",
              steps: [
                'Open My Day and tap "End day". "End your day?" asks you to confirm.',
                'Answer "Any expenses to claim today?". Choose Yes to add them next.',
                'If you worked late, tap "Worked late? Add an overtime note" and say roughly how long and what you did.',
                {
                  text: 'Tap "End day" (highlighted).',
                  shot: "staff/end-day",
                },
              ],
            },
            {
              kind: "example",
              text: 'You finish at 7:15 pm after a long edit. Tap End day, choose Yes for expenses, add the claim, then tap "Done".',
            },
            {
              kind: "next",
              text: 'You see "Your day has ended". You can keep using MaxOff afterwards.',
            },
            {
              kind: "note",
              text: 'The end time is now, and it is final for today: there is no resume. With no signal, End day says "No network, tap again.": nothing was sent, so tap again when the signal is back. If you choose Yes for expenses, the button reads "End day, add expenses" and the claim form opens. Before your day\'s end time (6 pm, or later on a shoot day) the button reads "Ask to leave early" instead: see Leaving before your end time.',
            },
          ],
          link: { href: "/my-day", label: "Open My Day" },
          keywords: ["finish", "check out", "clock out", "overtime", "expenses", "leave work"],
        },
        {
          id: "late-start",
          title: "Starting late",
          summary: "A late start asks for one line for the Owner. It never stops you working.",
          blocks: [
            {
              kind: "text",
              text: 'Work starts at 10 am. If you tap Start day more than 15 minutes after that, MaxOff opens "You\'re starting 22 minutes late" before it records the start.',
            },
            {
              kind: "steps",
              steps: [
                'Tap "Start day".',
                {
                  text: 'Read "You\'re starting … late". If you have a shoot later today, the reason (highlighted) already says "Shoot at 3 pm" (marked "Suggested from your calendar"): keep it or change it.',
                  shot: "staff/late-sheet",
                },
                "Add one line for the Owner if you like. It is optional.",
                {
                  text: 'Tap "Start day" in the sheet. The start time is that tap. My Day then shows an amber "Late 22 min" chip with your reason, and when your day ends (highlighted).',
                  shot: "staff/late-chip",
                },
              ],
            },
            {
              kind: "next",
              text: 'With no reason yet, tap "Add a reason" beside the chip.',
            },
            {
              kind: "text",
              text: 'No signal when you tapped Start day? It says "No network, tap again." Your phone remembers when you first tried. When your start gets through and it is late by then, the reason is already filled in: "No network. First tried 9:52 am (phone time)", marked "From your phone". Keep it or change it. The Owner sees both times, and can clear the Late if you first tried in time. The start time stays the tap that got through.',
            },
            {
              kind: "note",
              text: "Nobody is notified of a late start. The Owner sees it on Today and in the end-of-day report. A morning half day is never late.",
            },
          ],
          link: { href: "/my-day", label: "Open My Day" },
          keywords: ["late", "late start", "reason", "shoot", "traffic", "no network", "no signal"],
        },
        {
          id: "leave-early",
          title: "Leaving before your end time",
          summary: "Ask the Owner to leave early, then wait for the answer.",
          blocks: [
            {
              kind: "text",
              text: 'Your day ends at 6 pm, later when a shoot runs on ("Your shoot runs till 7:30 pm, so today ends at 7:30 pm") or when the Owner asks you to stay. Before then, End day reads "Ask to leave early". Asked to stay late on a day ahead, you get an alert at once, and that morning the strip says "Stay until 8 pm today".',
            },
            {
              kind: "steps",
              steps: [
                'Tap "Ask to leave early". "Leave at" shows the time now: the time you ask is the time recorded.',
                'Under "Why", say what it is for. It is required.',
                {
                  text: 'Tap "Ask the Owner" (highlighted).',
                  shot: "staff/leave-early-sheet",
                },
                {
                  text: 'While you wait, My Day shows "Waiting · Asked to leave at 4:30 pm · 12 min ago. You can end your day at 5 pm if there\'s no answer." (highlighted). You stay checked in.',
                  shot: "staff/leave-early-waiting",
                },
                {
                  text: 'If the Owner approves, your day ends at the time you asked, and the strip shows "Any expenses to claim today?" (highlighted) to add your claims for the day.',
                  shot: "staff/leave-early-approved",
                },
              ],
            },
            {
              kind: "next",
              text: 'If the Owner says stay, carry on until your end time; you are reminded then, and you can ask again. With no answer after 30 minutes, End day comes back; ending your day then is marked "Left early, not answered" for the Owner to review.',
            },
            {
              kind: "note",
              text: 'An afternoon half day never needs to ask. If you simply leave without ending your day, it stays "End of day not recorded".',
            },
          ],
          link: { href: "/my-day", label: "Open My Day" },
          keywords: [
            "leave early",
            "go home",
            "end time",
            "stay",
            "stay until",
            "permission",
            "early",
          ],
        },
        {
          id: "forgot-end-day",
          title: "I forgot to end my day",
          summary: "You can still end it, until the cutoff the next morning.",
          blocks: [
            {
              kind: "text",
              text: "At 8:30 pm MaxOff reminds you: \"You haven't ended your day.\" If you forget completely, you can end yesterday's day the next morning.",
            },
            {
              kind: "steps",
              steps: [
                'Open My Day. The line reads "Yesterday not ended".',
                'Tap "End day".',
                "Read \"End yesterday's day?\". The end time recorded is now, on yesterday's day.",
                "Confirm.",
              ],
            },
            {
              kind: "next",
              text: "Yesterday is closed, and the end time is final.",
            },
            {
              kind: "note",
              text: 'You can do this only before the cutoff (5 am unless the Owner changed it) and before you start today. After that, the day stays "End of day not recorded" and no end time is made up. Put the late work in an overtime note instead. The Owner can see which days were not ended.',
            },
          ],
          link: { href: "/my-day", label: "Open My Day" },
          keywords: ["missed", "late", "yesterday", "not ended", "reminder", "8:30"],
        },
        {
          id: "work-on-day-off",
          title: "Working on a day off or leave day",
          summary: "Tell the Owner you worked, so the day is counted.",
          blocks: [
            {
              kind: "text",
              text: 'On a day off, the button on My Day reads "I worked today". On a day of leave, it reads "I\'m working today".',
            },
            {
              kind: "steps",
              steps: [
                "Open My Day.",
                'Tap "I worked today" or "I\'m working today".',
                "Read the message and confirm.",
              ],
            },
            {
              kind: "next",
              text: 'You see "Sent to the Owner", who decides. Your leave request stays as it is.',
            },
            {
              kind: "note",
              text: 'If you forgot, you can still tell the Owner within the last 7 days: on the Attendance tab, open the day and tap "I worked that day".',
            },
          ],
          link: { href: "/leave/attendance", label: "Open Attendance" },
          keywords: ["sunday", "holiday", "weekly off", "comp leave", "worked", "extra day"],
        },
      ],
    },
    {
      id: "leave",
      title: "Attendance",
      topics: [
        {
          id: "request-leave",
          title: "Request leave",
          summary: "Ask for a full day or a half day off. The Owner decides.",
          blocks: [
            {
              kind: "text",
              text: "Attendance is where you request leave, change or cancel it, and see how each day was recorded.",
            },
            {
              kind: "steps",
              steps: [
                "Open Leave.",
                {
                  text: 'Tap "Request leave". Choose the "Kind of leave" (highlighted): Leave or Half day.',
                  shot: "staff/request-leave",
                },
                {
                  text: 'If you have comp leave, the line above the dates says how much is left. Pick the "First day" and "Last day" (an empty one reads "Choose a date"; tap it to open the calendar). A half day has a single "Date", and asks "Which half?" (highlighted): "Morning off" or "Afternoon off"; its button reads "Request half day".',
                  shot: "staff/request-half",
                },
                'Under the dates MaxOff shows how long it is, such as "2 days".',
                "Add a reason if you like. It is optional.",
                'Tap "Request leave".',
              ],
            },
            {
              kind: "example",
              text: "Two days off from Monday 9 Nov to Tuesday 10 Nov: Kind of leave = Leave, First day = 9 Nov, Last day = 10 Nov.",
            },
            {
              kind: "next",
              text: 'You see "Leave requested". The Owner approves or declines it.',
            },
            {
              kind: "note",
              text: "You can withdraw a request while it waits.",
            },
            {
              kind: "note",
              text: 'One day can have its morning and its afternoon off as two half days, and each half can be a different kind: ½ comp leave in the morning and ½ leave in the afternoon, for example. If a half is already taken, MaxOff says which one: "You already have the morning off on 25 Nov. Request the afternoon instead."',
            },
          ],
          link: { href: "/leave", label: "Open Leave" },
          keywords: [
            "holiday",
            "time off",
            "day off",
            "vacation",
            "half day",
            "sick",
            "absent",
            "morning",
            "afternoon",
          ],
        },
        {
          id: "comp-leave",
          title: "Use comp leave",
          summary: "Spend a comp leave credit. Only shown when you have one.",
          blocks: [
            {
              kind: "text",
              text: 'When the Owner has granted you comp leave, "Request leave" also offers "Comp leave (1 day)", "Comp leave, half day (½)" and "Full day: ½ comp + ½ leave". The hint tells you how much you have and the date to use it by. When your days end on different dates, it says each: "1 day by 31 Dec, 1 day by 31 Jan". The day that ends first is used first.',
            },
            {
              kind: "steps",
              steps: [
                'Open Leave and tap "Request leave".',
                "Choose a comp leave kind. If you do not have credit, these are not shown.",
                "Pick a working day before the use-by date.",
                'Tap "Request leave".',
              ],
            },
            {
              kind: "next",
              text: 'The Owner decides. What you have left is at the top of the page: "Comp leave: 1 day · use by …", or "None".',
            },
            {
              kind: "steps",
              steps: [
                'Have half a day of comp leave and want the whole day off? Choose "Full day: ½ comp + ½ leave" and pick the Date.',
                {
                  text: 'Under "Comp half" (highlighted), choose "Comp in the morning" or "Comp in the afternoon". The other half is ordinary leave.',
                  shot: "staff/request-split",
                },
                'Tap "Request full day".',
              ],
            },
            {
              kind: "next",
              text: 'Your requests show one line, such as "Full day · ½ comp (morning) + ½ leave". The Owner approves or declines both halves together.',
            },
            {
              kind: "note",
              text: "Comp leave cannot be changed. To move it, cancel it and request it again. Once a full day of ½ comp + ½ leave is approved, each half can be cancelled on its own; a cancelled comp half gives its ½ day back.",
            },
          ],
          link: { href: "/leave", label: "Open Leave" },
          keywords: [
            "compensatory",
            "credit",
            "earned",
            "use by",
            "balance",
            "split",
            "half and half",
          ],
        },
        {
          id: "change-leave",
          title: "Withdraw, change or cancel leave",
          summary: "What you can do depends on the request's status.",
          blocks: [
            {
              kind: "steps",
              steps: [
                {
                  text: 'Open Leave and tap the request. While it is "Waiting", tap "Withdraw" (highlighted).',
                  shot: "staff/leave-list",
                },
                'Once it is approved and has not ended, open it and tap "Change" or "Ask to cancel".',
                'A full day of ½ comp + ½ leave, once approved, has a button for each half, such as "Ask to cancel the afternoon".',
              ],
            },
            {
              kind: "next",
              text: 'A change or cancellation goes to the Owner. You see "Change sent to the Owner" or "Cancellation sent to the Owner". It is a line of its own that names what it changes, such as "Change of leave on 1 Feb – 3 Feb 2027"; the approved leave stays as it is until the Owner decides.',
            },
            {
              kind: "note",
              text: 'Only one change can be open at a time. Leave you chose at the start-of-day prompt cannot be withdrawn. Leave that has already ended says "This leave has ended. Ask the Owner to correct it."',
            },
          ],
          link: { href: "/leave", label: "Open Leave" },
          keywords: ["undo", "cancel", "edit", "reschedule", "withdraw", "move"],
        },
        {
          id: "leave-status",
          title: "What the status words mean",
          summary: "Waiting, Approved, Not approved and the rest.",
          blocks: [
            {
              kind: "text",
              text: 'Your leave is listed by its dates: "Coming up", the nearest first, then "Past". All the requests you took back are behind the last line, such as "2 withdrawn": tap it to see them.',
            },
            {
              kind: "steps",
              steps: [
                "Waiting, with an hourglass: the Owner has not decided yet.",
                "Approved: the leave is on. Once it is past, the line says nothing more.",
                "Not approved: the Owner declined. Open it to read the Owner's reason.",
                "Withdrawn: you took the request back.",
                "Replaced: a change you asked for took its place.",
                'Cancelled, or "Leave cancelled": the leave was cancelled.',
              ],
            },
            {
              kind: "note",
              text: '"Set by the Owner" marks leave the Owner created for you.',
            },
          ],
          link: { href: "/leave", label: "Open Leave" },
          keywords: ["rejected", "declined", "pending", "approved", "decision", "reason"],
        },
        {
          id: "attendance-tab",
          title: "Check your attendance",
          summary: "See your days a month at a time. Only the Owner corrects a day.",
          blocks: [
            {
              kind: "steps",
              steps: [
                {
                  text: 'Open Leave and tap the "Attendance" tab (highlighted).',
                  shot: "staff/attendance-tab",
                },
                'Use "Previous month" and "Next month" to move. Each day is one line: the date, and your start and end times. A word is added only when the day was not an ordinary one, such as "Late 22 min", "End not recorded", "Half day" or "Leave", or the hourglass while the Owner has not decided. A time that never came reads "Not recorded"; today\'s end shows "—" in the opened day until you end the day.',
                "Open a day to see how it was recorded, the Owner's reason and its history.",
              ],
            },
            {
              kind: "next",
              text: "If a day looks wrong, ask the Owner: the line under the list says so too. Corrections sit beside the original; history is never overwritten.",
            },
            {
              kind: "note",
              text: 'Only the Owner corrects a day. For the last 7 days, open a day to tap "Add overtime note", or "I worked that day" on a day off.',
            },
          ],
          link: { href: "/leave/attendance", label: "Open Attendance" },
          keywords: ["history", "wrong", "correct", "record", "present", "absent", "mistake"],
        },
      ],
    },
    {
      id: "tasks",
      title: "Tasks",
      topics: [
        {
          id: "my-tasks",
          title: "Find your tasks",
          summary: "See the work given to you, grouped by what needs you.",
          blocks: [
            {
              kind: "steps",
              steps: [
                {
                  text: 'Open Tasks. "My tasks" starts with "Not noted" (highlighted), then "Changes requested", "Overdue", "Due today" and "Upcoming". A group with nothing in it is not shown.',
                  shot: "staff/my-tasks",
                },
                'Above them, "Upcoming shoots and visits" lists your shoots, visits and meetings from today to six days ahead, soonest first, with their day, time, place and who is on them. One you have not noted yet is under "Not noted" too, where you note it; it is not repeated in the other groups.',
                'A shoot, visit or meeting shows its day, time and place instead of the deadline ("Today · 2 – 4 pm · Riverside Cafe"), on Tasks and on My Day, and its deadline too when that is not its end ("2 – 4 pm · due 6 pm"); a place that was not entered is left out.',
                'At the bottom are "N tasks with the reviewers", "All my tasks" and "Your suggestions".',
                'Each task says what you need to turn up and deliver: when it is, where and who it is for, then who is with you ("With Meera, Kiran") and the start of what to hand in. If you look after a freelancer, their shoot says "For Asha" and who else is on it. A link in the brief shows as "(link)". Names, times and places are always shown in full.',
                'On the right are chips, such as a red "2 days late" or "3 h late" on a late task, and the task\'s state, then ›. A speech bubble beside the name counts new comments. Tap anywhere on a row, its chips included, to open the task: the whole brief and its links are there.',
                'On a laptop, "This week" sits beside the list (below it on a narrow window) with what the list doesn\'t have: a holiday or your own leave in the next seven days. With neither it says "Nothing else this week." Your tasks are only in the list, never twice. A phone shows only the list.',
              ],
            },
            {
              kind: "next",
              text: 'An empty list says "Nothing on your list".',
            },
            {
              kind: "note",
              text: "You do not create tasks yourself; you can suggest one.",
            },
          ],
          link: { href: "/tasks", label: "Open Tasks" },
          keywords: ["to do", "work", "assigned", "list", "due", "overdue", "all tasks"],
        },
        {
          id: "task-page",
          title: "Read a task page",
          summary: "When and where it is, what to do, and the conversation.",
          blocks: [
            {
              kind: "steps",
              steps: [
                'Open a task. Under its name: its state, when it is due, such as "Due today 6 pm · in 3 h" (red when overdue), and who it is for. A shoot, visit or meeting says its day, time and place instead, such as "Today · 10 am – 1 pm"; the due time shows too when it is another time, or late. High and Urgent tasks say so.',
                'Your next step is one button, such as "Task Noted" or "Mark done". On a phone it is the bar at the bottom. On a laptop it is at the top right and stays there while you scroll.',
                "Read the work from top to bottom: the files, the brief, then the stages.",
                'The chat and the details: on a laptop they are on the right and take turns; tap "Details" or "Chat" above them. On a phone, or in a narrow laptop window, tap "Chat" or "Details" in the bar over the work. Details says who is on the task, the type and who approves it.',
              ],
            },
            {
              kind: "note",
              text: 'When there is nothing for you to do, one line says where the task is, such as "Waiting for the Owner\'s approval". The clock at the top opens the task\'s History, where your own changes read "You".',
            },
          ],
          link: { href: "/tasks", label: "Open Tasks" },
          keywords: [
            "brief",
            "details",
            "status",
            "due",
            "priority",
            "activity",
            "place",
            "location",
          ],
        },
        {
          id: "task-on-hold",
          title: "A task on hold",
          summary: "Paused by the person who gave it: nothing is due until it resumes.",
          blocks: [
            {
              kind: "text",
              text: "Whoever gave you a task can put it on hold, for example while the footage it needs is on its way. You get a quiet note with the reason. The task shows an amber “On hold” chip and a line with why.",
            },
            {
              kind: "steps",
              steps: [
                {
                  text: "A held task leaves your lists. My Day shows “On hold · n” (highlighted) instead: tap it to see your held tasks.",
                  shot: "staff/my-day-on-hold",
                },
                {
                  text: "On My tasks, the same “On hold · n” line (highlighted) opens them too.",
                  shot: "staff/tasks-on-hold",
                },
                {
                  text: "Open one to read why it is on hold (highlighted). Its stages are greyed out until it is resumed. You can still note it and chat.",
                  shot: "staff/task-on-hold",
                },
              ],
            },
            {
              kind: "next",
              text: "When it is resumed you get a note with its deadline, and it is back in your list.",
            },
            {
              kind: "note",
              text: "While it is on hold, Start, Done and the stage ticks wait, and it is never late. Nothing to do until it is resumed.",
            },
          ],
          link: { href: "/tasks", label: "Open My tasks" },
          keywords: ["on hold", "paused", "hold", "resumed"],
        },
        {
          id: "task-noted",
          title: "Note a task, then start work",
          summary: 'Say you have seen a task with "Task Noted", then begin.',
          blocks: [
            {
              kind: "steps",
              steps: [
                "Open the task and read what it asks.",
                {
                  text: 'Tap "Task Noted" (highlighted).',
                  shot: "staff/task-noted",
                },
                'When you begin, tap "Start work". Anyone on the task can start it; only the primary owner marks it done.',
                "Tick the stages as you finish them.",
              ],
            },
            {
              kind: "next",
              text: 'You see "Noted". In Details, a dot and "Not noted" mark anyone who has not yet. If you have a step to take, a small line beside it says so too, such as "Sneha hasn\'t noted it".',
            },
            {
              kind: "note",
              text: "Noting is not finishing. Every assignee notes the task, but only the primary owner marks it done.",
            },
            {
              kind: "text",
              text: "When somebody leaves, their tasks can come to you in one alert, such as “3 tasks were handed to you”. Open each one and tap Task Noted, also on a task you were on before.",
            },
          ],
          link: { href: "/tasks", label: "Open Tasks" },
          keywords: ["acknowledge", "seen", "accept", "start", "begin", "noted"],
        },
        {
          id: "task-stages",
          title: "Tick off stages",
          summary: "Tick stages as you finish them. You never reorder them.",
          blocks: [
            {
              kind: "steps",
              steps: [
                {
                  text: "Open the task while it is with you. Find the Stages list (highlighted).",
                  shot: "staff/task-stages",
                },
                "Tick each stage as it is done.",
              ],
            },
            {
              kind: "next",
              text: 'The count shows "N of M done", and each ticked stage says who ticked it and when. Once the task is complete the stages fold to one row; tap it to open them.',
            },
            {
              kind: "note",
              text: "You cannot add, remove or reorder a task's stages. A task's stages may be reordered only by the Owner, its creator or its approving Admin. Stages are locked once the task is handed in: \"Locked while it's with the reviewers. Chat stays open.\" If stages look wrong, tell the person who made the task in the chat.",
            },
          ],
          link: { href: "/tasks", label: "Open Tasks" },
          keywords: ["checklist", "steps", "tick", "order", "reorder", "locked", "add stage"],
        },
        {
          id: "mark-done",
          title: "Hand in your work with Mark done",
          summary: "Send your finished work for review. Only the primary owner does this.",
          blocks: [
            {
              kind: "steps",
              steps: [
                'Open the task and tap "Mark done".',
                {
                  text: "Add a note (highlighted) if you like: anything the reviewer should know. On a task that takes no files, the note can carry a link to the work (a Drive folder, for example).",
                  shot: "staff/mark-done",
                },
                'If stages are left, the window says how many ("2 stages not ticked"). Tick them first if they are done; you can also send it as it is.',
                'If the task is overdue, answer "Why is it late?". It is required.',
                "Send it.",
              ],
            },
            {
              kind: "example",
              text: 'Reel 1 edit is due at 6 pm and you finish at 6:40 pm. Add the export in Uploads, wait until it says In Drive, then tap Mark done and answer "Why is it late?" with the reason.',
            },
            {
              kind: "next",
              text: 'What you handed in stays on the task as its next version (v1, v2…), your note is under the files with your name, and the task goes for review. On a task that takes no files, your note shows at the top of the work, such as "You: …". It is locked until then; comments stay open. To add a file you forgot, ask the reviewer for changes.',
            },
            {
              kind: "note",
              text: 'Other assignees note the task, tick stages and comment, but do not mark it done. If you are a coordinator for a freelancer, you hand in for them. When the studio has collected a shoot\'s files through an upload link, you may get "Files received for ‹task›: mark it done": check the work and mark it done.',
            },
          ],
          link: { href: "/tasks", label: "Open Tasks" },
          keywords: ["finish", "complete", "submit", "done", "late", "hand in", "link", "review"],
        },
        {
          id: "hand-in-files",
          title: "Add your photos and videos",
          summary: "Put the files for a task straight into the studio's Drive, then Mark done.",
          blocks: [
            {
              kind: "text",
              text: "An open task has a place called Uploads, unless its type takes no files (a meeting or a call, for example). What you add goes straight into the studio's Google Drive, into the task's folder, at full quality. MaxOff keeps no copy and never changes it.",
            },
            {
              kind: "steps",
              steps: [
                "Open the task.",
                'In Uploads, tap "Uploads" ("Add more" once there are some), then "Upload files", and choose your photos, videos or any other files. On a laptop you can also tap "Pick a folder", or drop files and folders anywhere on the page: folders stay as they are, with every file in them.',
                'Keep MaxOff open until each file says "In Drive". They keep going while you move around MaxOff; closing it or signing out stops them, and you add them again to finish. After a lost connection they carry on by themselves, and so do files that say "Waiting" because Google\'s daily limit is reached.',
                'When everything is in, the primary owner taps "Mark done". It says how many files go with it, and how many aren\'t in and would stay behind.',
              ],
            },
            {
              kind: "next",
              text: "Mark done hands the files in as one version (v1). If changes are requested, the files you add next go into v2; v1 stays exactly as it was.",
            },
            {
              kind: "note",
              text: 'Tap a file for everything about it: its name in Drive, its size, who added it and when. Added the wrong one? Tap ✕ on it, then "Leave it out". One that is in Drive goes to Drive\'s trash, and "Put back" brings it back until the task is marked done: on the message, or behind "1 left out". If Drive no longer has it, it stays left out; add it again if it is needed. You can leave out your own files, and the primary owner anyone\'s.',
            },
            {
              kind: "note",
              text: 'A file that says "Failed" or "Not added" has a "Try again". One that says "Stuck" stopped moving 15 minutes ago: add the same file again and it carries on where it was. A stuck or failed file doesn\'t hold up Mark done, and isn\'t handed in.',
            },
            {
              kind: "note",
              text: 'Someone outside MaxOff may be sending files for the task too. You see how many came ("12 files received by link"), and "More are coming" while they send. Files are optional: a task can always be marked done without any.',
            },
          ],
          link: { href: "/tasks", label: "Open Tasks" },
          keywords: [
            "upload",
            "uploads",
            "photos",
            "videos",
            "files",
            "folder",
            "hand in",
            "drive",
            "footage",
            "leave out",
            "put back",
            "stuck",
            "version",
          ],
        },
        {
          id: "paste-drive-link",
          title: "Paste a Drive link",
          summary: "Files already in someone's Google Drive? MaxOff copies them into the task.",
          blocks: [
            {
              kind: "text",
              text: "When a shoot's files are in the sender's Google Drive, nobody has to download them and upload them again. Paste the link on the task, and MaxOff copies them into the studio's Drive at full quality. Nothing goes through your phone.",
            },
            {
              kind: "steps",
              steps: [
                'Open the task and tap "Uploads" ("Add more" once there are some), then "Paste a Drive link".',
                "Paste the link. MaxOff says what it is and how many files are in it: compare the number with whoever sent it.",
                'For a folder, tick "All files are in this folder" once nothing more is being added to it. Then tap "Copy 118 files". You can close MaxOff now.',
                'Its row counts along ("34 of 118 copied") and says "In Drive" when everything is in. Then the primary owner taps "Mark done".',
              ],
            },
            {
              kind: "next",
              text: "What was copied is handed in with your version, like the files you upload. Google's time is never yours: a link pasted before the due time is on time, however long the copying takes.",
            },
            {
              kind: "note",
              text: '"Private" means MaxOff can\'t open the link. Tap "Ask the sender" and send them the message: they set the link to "Anyone with the link" in Google Drive. MaxOff looks again every day for 7 days, then stops and tells the task\'s Admin; "Check again" looks now.',
            },
            {
              kind: "note",
              text: '"2 not copied" means the rest is in. Tap the row, then "See which" for the names and why. "Try again" takes only what is missing. You are told when more is missing than MaxOff said before the copy.',
            },
            {
              kind: "note",
              text: '"Paused" carries on by itself: Google copies only so much a day. "Stuck" hasn\'t moved for 30 minutes: tap it, then "Try again". Mark done waits while a link is being copied, but not for one that is private or stuck: then only what is in Drive is handed in.',
            },
            {
              kind: "note",
              text: "Wrong link? Tap ✕ on it. The copying stops, and what was copied goes to Drive's trash; \"Put back\" brings it back until the task is marked done. The sender's own files are never touched. You can leave out your own links, and the primary owner anyone's.",
            },
          ],
          link: { href: "/tasks", label: "Open Tasks" },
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
          id: "changes-requested",
          title: "When changes are requested",
          summary: "Read the reason, make the changes, then Mark done again.",
          blocks: [
            {
              kind: "text",
              text: 'If a reviewer wants changes, the task comes back to you as "Changes requested". Stages open up again. Uploads says what they asked for at the top ("‹name› asked: …"), with the files they want redone ("Redo: v1 - photo3.jpg"). The files you add now are your next version (v2). "Version 1 · Sent back" under them opens what you handed in before.',
            },
            {
              kind: "steps",
              steps: [
                "Open the task and read what was asked: at the top of Uploads, or in the box under the title on a task that takes no files.",
                "Make the changes. Ask in the chat if something is unclear.",
                'Tap "Mark done again".',
              ],
            },
            {
              kind: "next",
              text: "Your new version is added to the earlier ones and goes for review again.",
            },
            {
              kind: "note",
              text: 'If a finished task is reopened, it is back with you. What you handed in stays in Uploads as its version; on a task that takes no files your note is folded away under "Handed in before · reopened ‹date›: ‹reason›"; tap it to read it.',
            },
          ],
          link: { href: "/tasks", label: "Open Tasks" },
          keywords: ["rework", "redo", "feedback", "returned", "revise", "fix", "reopened"],
        },
        {
          id: "task-chat",
          title: "Chat on a task",
          summary: "Ask a question or share a link on the task.",
          blocks: [
            {
              kind: "steps",
              steps: [
                "Open the task. On a laptop the chat is on the right and stays there while you scroll. On a phone, tap “Chat”: it opens full screen, and ‹ takes you back to the task.",
                'Tap "Message everyone on this task…" at the bottom and type. The box grows as you write.',
                "Tap the round send button. On a laptop, Enter sends and Shift+Enter starts a new line.",
                "On a laptop, ⤢ at the top right of the chat opens it large. It is there while the chat shows, once somebody has written. Esc, ✕ or back closes it, and you are where you were.",
              ],
            },
            {
              kind: "next",
              text: 'Everyone on the task, its Admin and the Owner see your message. Yours sit on the right; others\' on the left with their photo and first name. On a phone, and on a laptop while Details is showing, "Chat · N new" counts what you have not read.',
            },
            {
              kind: "text",
              text: 'Chat opens at a red "New" line where unread messages start, otherwise at the latest. Days are divided ("Today", "Yesterday", "Mon 20 Oct"). Quiet lines in the middle show when someone noted the task, started it or handed it in, when the deadline moved, and when a reminder went out; the full story is in History (the clock at the top).',
            },
            {
              kind: "text",
              text: 'If you scroll up and a message arrives, tap "Jump to latest". Older messages appear when you tap "Load earlier" at the top.',
            },
            {
              kind: "note",
              text: "Chat stays open even while the task is with the reviewers.",
            },
          ],
          link: { href: "/tasks", label: "Open Tasks" },
          keywords: ["comment", "message", "discussion", "ask", "reply", "new", "load earlier"],
        },
        {
          id: "freelancer-tasks",
          title: "Tasks for a freelancer you coordinate",
          summary: "You note, start and hand in on their behalf.",
          blocks: [
            {
              kind: "text",
              text: 'If you coordinate a freelancer, their tasks appear on your list marked "For ‹their name›" or "You, and for ‹their name›".',
            },
            {
              kind: "steps",
              steps: [
                "Open the task from your list.",
                'Tap the button with their name, such as "Noted for ‹their name›", "Start work for ‹their name›" or "Mark done for ‹their name›".',
                'Mark done opens a window that says whose task it is. Its "Mark done" sends the work for them.',
                'In the chat, use "Writing as" to choose yourself or the freelancer.',
              ],
            },
            {
              kind: "example",
              text: 'A freelancer you coordinate finishes Shoot prep and sends you the link. You open the task and tap "Mark done for ‹their name›".',
            },
            {
              kind: "note",
              text: 'On Me, "Your freelancers" lists them: tap the phone to call, or the name for their number and since when you look after them.',
            },
          ],
          link: { href: "/me", label: "Open Me" },
          keywords: ["coordinator", "external", "outsourced", "on behalf", "freelance"],
        },
        {
          id: "suggest-task",
          title: "Suggest a task",
          summary: "Send an idea; the Owner or an Admin turns it into a task.",
          blocks: [
            {
              kind: "text",
              text: "You cannot create tasks, but you can suggest one. The button is on My tasks, on My Day and on a day in the Calendar.",
            },
            {
              kind: "steps",
              steps: [
                'Tap "Suggest a task".',
                {
                  text: 'Write "What needs doing" (highlighted).',
                  shot: "staff/suggest-task",
                },
                'Add "Details (optional)" if it helps.',
                'Tap "Send suggestion".',
              ],
            },
            {
              kind: "next",
              text: 'You see "Suggestion sent". The Owner or an Admin makes it a task, or says why not. "Your suggestions" opens the "Suggested tasks" page, with "Waiting" and "Decided".',
            },
            {
              kind: "note",
              text: "The words are Waiting, Became a task, Declined and Withdrawn. You can withdraw your own suggestion while it waits.",
            },
          ],
          link: { href: "/tasks/requests", label: "Open Suggested tasks" },
          keywords: ["request", "idea", "new task", "propose", "ask for", "create"],
        },
      ],
    },
    {
      id: "calendar",
      title: "Calendar",
      topics: [
        {
          id: "calendar-what",
          title: "What the Calendar shows you",
          summary: "Your events, due dates, leave and holidays.",
          blocks: [
            {
              kind: "steps",
              steps: [
                {
                  text: "Open Calendar. Today’s date is a red circle on a lightly shaded box.",
                  shot: "staff/calendar",
                },
                "Read it: your own event tasks (name, then time) and your freelancers' tasks, each due task by name (amber, red when overdue; on a phone’s full month one count, “2 due”, or a red alert with the count when overdue), your own leave as a soft grey striped bar, holidays and weekly offs (grey). Done things are dimmed with a ✓, on a phone too. A day with more than fits ends in “+N more”; tap it to see the whole day.",
                'Use the "Type" filter to show fewer things.',
                'Open a day and tap "Suggest a task on ‹day›" at the bottom. The day is filled in for you. There is none on a past day, or on today after 11:59 pm.',
              ],
            },
            {
              kind: "note",
              text: 'You do not see anyone else\'s leave. Your own request still waiting reads "You · Leave requested".',
            },
          ],
          link: { href: "/calendar", label: "Open Calendar" },
          keywords: ["events", "schedule", "holiday", "dates", "filter", "weekly off"],
        },
        {
          id: "calendar-phone",
          title: "Use the Calendar on a phone or laptop",
          summary: "Swipe between sizes on a phone; Day, Week, Month on a laptop.",
          blocks: [
            {
              kind: "text",
              text: "On a phone there is one calendar in three sizes: a week strip, a compact month and a full month.",
            },
            {
              kind: "steps",
              steps: [
                "On a phone, swipe, or tap the handle, to change size.",
                'The day you choose shows under the calendar, with a timeline of the hours around its events; scroll the page to see all of it. The header has "Today" and "Filters", an icon that shows the count, "·1", with a red outline while a filter is on, so you can see the calendar is not showing everything.',
                'On a laptop, choose "Day", "Week" or "Month". It opens on Month. ‹ and › on either side of the month’s name move back and forward, and "Today" just after them brings you back (dimmed while today is already on screen); "Filters" is at the right, reading "Filters · 1" with a red outline while a filter is on.',
                'On a phone, a day of the full month opens in a sheet with its timeline, and "Suggest a task on ‹day›" stays at the bottom of the sheet while you scroll. On a laptop a day opens in a dialog with "Open day"; in the Day view "Suggest a task on ‹day›" sits at the bottom of the day\'s timeline. If you tap a day while the calendar is still loading, it opens as soon as it\'s ready. The same goes for the handle that changes the calendar\'s size. Tap Calendar in the bottom bar (on a laptop, in the sidebar) to go back to today.',
              ],
            },
            {
              kind: "note",
              text: 'Laptop shortcuts: arrow keys to move, T for today, D, W and M for the view. An empty day says "Nothing on this day." A day you are on leave shows "You · On leave" (just "You" beside the leave icon where a laptop’s day is narrow; it is never cut short). On a laptop the Week and Day name each task due in the row above the hours, and the hours open at the start of the working day.',
            },
          ],
          link: { href: "/calendar", label: "Open Calendar" },
          keywords: ["swipe", "month", "week", "day", "timeline", "today", "keyboard"],
        },
      ],
    },
    {
      id: "extra-work",
      title: "Claims",
      topics: [
        {
          id: "extra-work-note",
          title: "Note overtime or a day worked off",
          summary: "Tell the Owner. The Owner decides if it earns comp leave.",
          blocks: [
            {
              kind: "text",
              text: "Claims is where you note overtime and days off worked, and claim what you spent for work.",
            },
            {
              kind: "steps",
              steps: [
                'Open Claims and tap "Add note".',
                'Pick the "Day" (one of the last 7).',
                {
                  text: 'Say roughly how long (optional) and "What you worked on" (highlighted).',
                  shot: "staff/extra-work-note",
                },
                "Send it.",
              ],
            },
            {
              kind: "example",
              text: 'Yesterday you stayed until 9:30 pm on Reel 1 edit. Choose yesterday, write "About 2 hours" and "Reel 1 edit".',
            },
            {
              kind: "next",
              text: 'You see "Note sent to the Owner". On the "Extra work" tab each note says what you did, the day, and the Owner\'s answer: an hourglass while it waits, then "1 comp leave granted" or "Reviewed by the Owner".',
            },
            {
              kind: "text",
              text: 'The "Comp leave" line at the top says what you have and the last day to use it. Tap it to see each day granted.',
            },
            {
              kind: "note",
              text: "Nothing is automatic. The Owner decides whether a note earns comp leave.",
            },
          ],
          link: { href: "/leave/extra-work", label: "Open Extra work" },
          keywords: [
            "overtime",
            "comp leave",
            "late",
            "sunday",
            "day off",
            "extra hours",
            "compensatory",
          ],
        },
        {
          id: "add-expense",
          title: "Claim an expense",
          summary: "Claim what you spent for work. The Owner pays it with your salary.",
          blocks: [
            {
              kind: "steps",
              steps: [
                'Open the "Expenses" tab and tap "Add expense".',
                'Enter "Amount (₹)" (the ₹ is already in the field: type the number), "Category" and "Date".',
                'Write "What was it for?".',
                {
                  text: "Add a receipt photo (highlighted), if one is needed.",
                  shot: "staff/add-expense",
                },
                'Tap "Add claim".',
              ],
            },
            {
              kind: "next",
              text: "The Owner approves it and pays it with your salary. You can withdraw it while it waits.",
            },
            {
              kind: "note",
              text: "A receipt photo is needed when the amount is above the Owner's limit, which is ₹500 unless the Owner changed it. At exactly ₹500, none is needed. The date must be this month, or last month until the 5th. You can also add claims when you end your day.",
            },
          ],
          link: { href: "/leave/expenses", label: "Open Expenses" },
          keywords: [
            "bill",
            "receipt",
            "reimbursement",
            "spent",
            "money",
            "claim",
            "petrol",
            "photo",
          ],
        },
        {
          id: "expense-status",
          title: "Follow an expense claim",
          summary: "To be paid, waiting, rejected or paid, and who sees it.",
          blocks: [
            {
              kind: "steps",
              steps: [
                'Each group says how many claims it has. "To be paid" comes first, with its sum: the Owner agreed, and payment comes next.',
                '"Waiting for the Owner", with an hourglass: you can still open it and "Withdraw" it.',
                '"Rejected": the line says the Owner\'s reason.',
                '"Paid": it was paid with your salary. The line says the day.',
              ],
            },
            {
              kind: "text",
              text: 'Tap a claim to see its receipt photo. Claims you took back are behind the last line, such as "1 withdrawn".',
            },
            {
              kind: "note",
              text: "Only you and the Owner can see your claims. Nobody else does, and a receipt is shown only to you and the Owner.",
            },
            {
              kind: "text",
              text: 'The alert about a claim says its kind, what it was for and its date ("Travel · Auto to the shoot · 24 Dec"). It never shows an amount: one you typed into the words is left out there, and stays on the claim.',
            },
          ],
          link: { href: "/leave/expenses", label: "Open Expenses" },
          keywords: ["status", "paid", "rejected", "withdraw", "privacy", "waiting", "who can see"],
        },
      ],
    },
    {
      id: "notifications",
      title: "Alerts and your phone",
      topics: [
        {
          id: "alerts-screen",
          title: "Read your alerts",
          summary: "Each alert is a tap away from what it is about.",
          blocks: [
            {
              kind: "steps",
              steps: [
                'Open "Alerts" from the bell.',
                "Tap an alert to go straight to the task, leave or claim it is about.",
                {
                  text: 'Switch between "All" and "Unread", and tap "Mark all read" (highlighted) to clear the count.',
                  shot: "staff/alerts",
                },
              ],
            },
            {
              kind: "next",
              text: 'When there is nothing, it says "Nothing yet" or "You\'re all caught up".',
            },
            {
              kind: "note",
              text: "Alerts is one list grouped by day: Today, Yesterday, Earlier this week, then Older. “Show older” at the end adds the next ones. Each row starts with the photo (or initials) of the person who caused it, or a bell when MaxOff sent it itself. An unread alert has a red dot, a bold title and a slightly lighter row; times read like 6 pm. Every alert shows its whole text, and “Unread” says how many there are.",
            },
          ],
          link: { href: "/notifications", label: "Open Alerts" },
          keywords: ["notifications", "unread", "mark all read", "bell", "inbox"],
        },
        {
          id: "notifications-turn-on",
          title: "Turn notifications on",
          summary: "Do it once on each phone or laptop you use.",
          blocks: [
            {
              kind: "steps",
              steps: [
                {
                  text: 'Open Me and tap "Notifications" (highlighted).',
                  shot: "staff/me-notifications",
                },
                'Tap "Turn on", or "Turn on here" if your phone already has them on.',
                "Allow notifications when asked.",
              ],
            },
            {
              kind: "next",
              text: 'You see "Notifications are on for this device."',
            },
            {
              kind: "note",
              text: "On an iPhone, add MaxOff to the Home Screen first. If it still does not work, see Help and troubleshooting at the end of this guide.",
            },
          ],
          link: { href: "/me", label: "Open Me" },
          keywords: ["push", "enable", "allow", "alerts", "iphone", "phone"],
        },
        {
          id: "use-me",
          title: "Use Me",
          summary: "Your profile, your own pages, notifications and help, in one place.",
          blocks: [
            {
              kind: "text",
              text: "Me is a short list, and the rest is one tap in. The first line is you: tap your name for your sign-in email, your phone, Edit profile and your photo. Then come Attendance and Claims, Notifications (whether they are on for this device), Two-step sign-in (On or Off, your own choice), Theme, How MaxOff works (this guide), Your information and Reload app. Sign out of this device is the last button, with the app's version under it.",
            },
            {
              kind: "steps",
              steps: [
                "Tap Me in the bottom bar (on a laptop, in the sidebar, or click your photo at the top right).",
                "Tap your name, then Edit profile, to change your name or phone, then Save.",
                "Tap any other line to open it.",
              ],
            },
          ],
          link: { href: "/me", label: "Open Me" },
          keywords: ["profile", "account", "photo", "phone number", "help", "version"],
        },
        {
          id: "appearance",
          title: "Change light or dark",
          summary: "Choose Light, Dark or System on Me.",
          blocks: [
            {
              kind: "steps",
              steps: [
                'Open Me and find "Theme".',
                "Tap the button beside it and choose Light, Dark or System.",
              ],
            },
            {
              kind: "note",
              text: "System follows your phone.",
            },
          ],
          link: { href: "/me", label: "Open Me" },
          keywords: ["appearance", "dark", "dark mode", "theme", "light", "night", "colours"],
        },
        {
          id: "sign-out",
          title: "Sign out of this device",
          summary: "Notifications stop here. Your working day is not affected.",
          blocks: [
            {
              kind: "steps",
              steps: [
                'Open Me and scroll to the end: "Sign out of this device" is the last button, in red outline.',
                "Tap it.",
                'Read "Sign out of this device?" and confirm.',
              ],
            },
            {
              kind: "next",
              text: "Notifications stop on this device.",
            },
            {
              kind: "note",
              text: "Your working day is not affected, and you can still end it from another sign-in.",
            },
          ],
          link: { href: "/me", label: "Open Me" },
          keywords: ["log out", "logout", "leave app", "switch account", "sign out"],
        },
      ],
    },
    {
      id: "help",
      title: "Help and troubleshooting",
      topics: [
        missingButtonTopic(
          "MaxOff shows you only what is yours to do. Your role does not include deciding leave, expenses or extra work, creating or editing tasks, or seeing other people's leave or attendance, so those buttons are not there. A button also depends on the step the item is at. \"Mark done\" is only for the task's primary owner, and a task's stages are locked while it is with the reviewers. If you think a button should be there, ask the Owner.",
        ),
        twoStepTopic(),
        ...COMMON_HELP_TOPICS,
      ],
    },
  ],
};
