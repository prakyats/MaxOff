import type { GuideTopic } from "../types";

/** Help and troubleshooting topics every role's guide ends with (ROADMAP 6b.14). */
export const COMMON_HELP_TOPICS: readonly GuideTopic[] = [
  {
    id: "help-privacy",
    title: "How MaxOff uses your information",
    summary: "What it keeps about you, who can see it, and for how long.",
    blocks: [
      {
        kind: "text",
        text: 'Me → "Your information" shows the studio\'s privacy notice: what MaxOff keeps about you, why, who can see it, how long it is kept, and what you can ask for.',
      },
      {
        kind: "steps",
        steps: ["Open Me.", 'Tap "Your information".', "Tap a line to read the rest of it."],
      },
    ],
    link: { href: "/me/privacy", label: "Open Your information" },
    keywords: ["privacy", "data", "information", "retention", "dpdp", "rights"],
  },
  {
    id: "help-reload",
    title: "Nothing changed after an edit",
    summary: "Pull down to refresh, or reload the app.",
    blocks: [
      {
        kind: "text",
        text: "If a screen looks old or stuck, it usually just needs a fresh look at the data.",
      },
      {
        kind: "steps",
        steps: [
          "Pull down on the screen to refresh it, or close it and open it again.",
          'Still stuck? Open Me and tap "Reload app". MaxOff starts again from the beginning.',
        ],
      },
      {
        kind: "note",
        text: "You rarely need to: going back to a screen you saw 30 seconds or more ago reads it again from the server, and so does coming back to the app after a while, so other people's changes arrive by themselves. What you are typing stays as it is.",
      },
      {
        kind: "note",
        text: '"MaxOff was updated" at the top means a new version came out while this screen was open. Nothing is lost and nothing was saved twice: tap "Reload" to carry on with the new version.',
      },
    ],
    link: { href: "/me", label: "Open Me" },
    keywords: [
      "refresh",
      "stuck",
      "old",
      "not updating",
      "reload",
      "frozen",
      "updated",
      "new version",
    ],
  },
  {
    id: "help-speed",
    title: "Why screens open at once",
    summary: "The outline comes first; names and numbers always come fresh.",
    blocks: [
      {
        kind: "text",
        text: "When you tap, the screen's outline appears at once, then its content fills in. Names and numbers always come fresh from the server, never from an old copy, so what you read is what is true now.",
      },
      {
        kind: "note",
        text: "With your phone's data saver on, MaxOff fetches nothing ahead of a tap: it waits until you open a screen, to save your data.",
      },
    ],
    keywords: ["slow", "fast", "speed", "loading", "outline", "data saver", "mobile data"],
  },
  {
    id: "help-install",
    title: "Install MaxOff on your iPhone",
    summary: "An iPhone only notifies the installed app.",
    blocks: [
      {
        kind: "text",
        text: "An iPhone sends notifications only to MaxOff when it is installed on the Home Screen. On Android, notifications work in the browser; installing is optional.",
      },
      {
        kind: "steps",
        steps: [
          "Open MaxOff in Safari and tap Share.",
          'Tap "Add to Home Screen", then "Add".',
          "Open MaxOff from its new icon.",
          "Sign in again. The installed app keeps its own sign-in.",
        ],
      },
      {
        kind: "note",
        text: "Turn notifications on from the installed app, not from Safari. Turning them on in Safari will not reach your Home Screen app.",
      },
    ],
    link: { href: "/me", label: "Open Me" },
    keywords: ["add to home screen", "iphone", "ios", "app", "install", "safari"],
  },
  {
    id: "help-notifications-off",
    title: "Notifications are not arriving",
    summary: "Turn them on, send a test, and check your devices.",
    blocks: [
      {
        kind: "text",
        text: 'Notifications are turned on for each device separately. Open Me and tap "Notifications": you turn them on for this device there, see the list of your devices and send a test.',
      },
      {
        kind: "steps",
        steps: [
          'On Me, tap "Notifications", then "Turn on". If it says "Turn on here", your phone has them on but this app does not yet.',
          "If the message says they are blocked, allow notifications for MaxOff in your browser or phone, then come back.",
          'On the same screen, find "Send a test notification" and tap "Send test". It goes to every device you turned on, also in quiet hours.',
          'Wait for the question "Did it arrive?" and answer it.',
          'Check the list of your devices, just above it. Tap "Remove" next to a device you no longer use, then confirm.',
        ],
      },
      {
        kind: "note",
        text: "On an iPhone, install MaxOff on the Home Screen first. Notifications will not work from Safari.",
      },
    ],
    link: { href: "/me", label: "Open Me" },
    keywords: ["push", "alerts", "not receiving", "blocked", "test", "devices", "silent"],
  },
  {
    id: "help-photos",
    title: "Profile photos",
    summary: "Your photo shows beside your name for the whole team.",
    blocks: [
      {
        kind: "text",
        text: "Everyone on the team sees everyone's photo beside their name: in task chat, on a task's people, in the calendar's day, in Alerts and on the screens that list people. The Owner and Admins also see it on the rows waiting for their decision (on a task, whoever handed it in), on Today, on the Tasks tab's rows (whose task it is) and when picking people for a task. Without a photo, your initials show on a colour that is always yours. A photo never appears inside the calendar's month boxes or long tables.",
      },
      {
        kind: "steps",
        steps: [
          "Open Me and tap your name.",
          'Tap "Add photo" (or "Change photo"), choose a picture and tap "Save photo".',
        ],
      },
      {
        kind: "note",
        text: "Your phone makes a small copy for lists, so photos load quickly. The original is kept as you chose it.",
      },
    ],
    link: { href: "/me", label: "Open Me" },
    keywords: ["photo", "picture", "avatar", "initials", "profile"],
  },
  {
    id: "help-no-access",
    title: "No access",
    summary: "A screen for another role says who it is for.",
    blocks: [
      {
        kind: "text",
        text: "Opening a screen that is not for your role shows No access. It names what was blocked and who it is for, such as “The team list is for the Owner and Admins”. The button takes you back to your home screen.",
      },
      {
        kind: "note",
        text: "If you think you should see it, ask the Owner.",
      },
    ],
    keywords: ["no access", "blocked", "cannot open", "forbidden", "permission"],
  },
  {
    id: "help-version",
    title: "What to say when you ask for help",
    summary: "Tell the Owner what you did and the version on Me.",
    blocks: [
      {
        kind: "text",
        text: 'The more exactly you describe the problem, the faster it is fixed. At the very bottom of Me is a line that reads "Version …". Include it when you ask for help.',
      },
      {
        kind: "steps",
        steps: [
          "Note the screen you were on and what you tapped.",
          "Note what you expected, and what happened instead.",
          'Open Me, scroll to the bottom and read out the "Version …" line.',
        ],
      },
    ],
    link: { href: "/me", label: "Open Me" },
    keywords: ["support", "bug", "report", "problem", "version", "contact"],
  },
];

/** The "Why is a button missing?" topic: the answer differs by role, so each guide supplies it. */
export function missingButtonTopic(text: string): GuideTopic {
  return {
    id: "help-missing-button",
    title: "Why is a button missing?",
    summary: "Usually your role, or the step the item is at.",
    blocks: [{ kind: "text", text }],
    keywords: ["cannot find", "no button", "greyed", "disabled", "hidden", "missing", "permission"],
  };
}

/**
 * Two-step sign-in, each person's own and the same for every role (owner 24 Dec 2026). `lost` is what to do
 * without the phone: the Owner resets everybody's but their own, so theirs has a step more, the key to keep.
 */
export function twoStepTopic(
  lost = "Lost your phone? Ask the Owner to reset it: you are signed out everywhere, and your password alone signs you in. Then turn it on again in Me, with the new phone.",
  keep: readonly string[] = [],
): GuideTopic {
  return {
    id: "help-two-step",
    title: "Add a code to your sign-in",
    summary: "Two-step sign-in: yours to turn on or off, in Me.",
    blocks: [
      {
        kind: "text",
        text: "With it on, MaxOff asks for a 6-digit code from an authenticator app on your phone after your password, at each new sign-in. Somebody who knows your password cannot sign in without your phone. It is off until you turn it on, and it is only yours: nobody else's sign-in changes.",
      },
      {
        kind: "steps",
        steps: [
          'Open Me and tap "Two-step sign-in".',
          'On a laptop, scan the picture with Google Authenticator. On a phone, tap "Open the app", or "Copy the key" and paste it there.',
          ...keep,
          'Enter the 6 digits the app shows and tap "Turn on". The code changes every 30 seconds.',
        ],
      },
      {
        kind: "next",
        text: "Me says On. The device you are on stays signed in; your other devices ask you to sign in again. Choosing a new password asks for the code too.",
      },
      { kind: "note", text: lost },
      {
        kind: "text",
        text: 'To turn it off: in Me, tap "Two-step sign-in" and enter a code. Then only your password signs you in, and MaxOff in your authenticator app is of no more use.',
      },
    ],
    link: { href: "/me", label: "Open Me" },
    keywords: ["two-step", "2fa", "code", "authenticator", "lost phone", "sign in", "security"],
  };
}
