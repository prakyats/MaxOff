/**
 * The staff privacy notice (v7.5 Q1; the owner's words and periods of 26 Nov 2026, shortened to five
 * lines on 22 Dec 2026; docs/PRIVACY.md): what each heading comes down to in one line, and the rest a
 * tap away. **A lawyer checks the wording before v8.0.** Every sentence is true of the app as it is:
 * a change to what MaxOff keeps, sends or removes changes the line that says it, in the same task.
 */
export type NoticeSection = { heading: string; short: string; full: readonly string[] };

/** How long each kind of record is kept (the owner's periods; the rule per record is docs/PRIVACY.md). */
export const RETENTION = {
  attendanceLeaveExpenses: "8 years",
  tasksChat: "3 years",
  signIn: "1 year",
  screenTimes: "30 days",
  errorReports: "at most 90 days",
} as const;

export const PRIVACY_NOTICE_SECTIONS: readonly NoticeSection[] = [
  {
    heading: "What we keep",
    short: "Your profile, attendance, leave, claims, tasks, chat and files.",
    full: [
      "Your name, email, phone, photo, role and job title.",
      "When you start and end each day, and corrections.",
      "Leave, comp leave, extra work and claims, with receipts.",
      "Your tasks, notes, chat and the files you hand in.",
      "When you sign in, with which browser, and your internet address in scrambled form.",
      "How often MaxOff says no to a page you open or a button you tap.",
      "The devices that get your notifications.",
      "How long a screen takes to open on your phone. Never which record, or whose phone.",
      "When something breaks: a report with your member number, not your name.",
    ],
  },
  {
    heading: "Why",
    short: "To pay you, plan the work and keep MaxOff safe.",
    full: ["We never sell it or use it for advertising."],
  },
  {
    heading: "Who sees it",
    short: "The Owner sees everything. Your claims stay between you and the Owner.",
    full: [
      "Admins see your work, your phone number and when you are away, never why.",
      "Five companies run parts of MaxOff for us: Supabase (database), Cloudflare (hosting and files), Google Drive (files), Resend (email) and Sentry (error reports and screen times).",
    ],
  },
  {
    heading: "How long",
    short: "As long as you work here, then 1 to 8 years.",
    full: [
      `Attendance, leave and claims: ${RETENTION.attendanceLeaveExpenses}.`,
      `Tasks and chat: ${RETENTION.tasksChat}.`,
      `Sign-ins, and how often MaxOff says no: ${RETENTION.signIn}.`,
      `Screen times: ${RETENTION.screenTimes}. Error reports: ${RETENTION.errorReports}.`,
      "After that your personal details are removed where the law allows.",
    ],
  },
  {
    heading: "Your rights",
    short: "Ask the Owner to show it, correct it or remove it.",
    full: ["You can also complain to the Data Protection Board of India."],
  },
];
