"use client";

import { ChevronRightIcon, PhoneIcon, RotateCwIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

import { ReviewSheet } from "@/core/ui/composites/review-sheet";
import { SettingRow } from "@/core/ui/composites/setting-row";
import { useActiveEditor } from "@/core/ui/edit/active-editor";
import { askUnsaved } from "@/core/ui/edit/ask-unsaved";
import { OfflineLine } from "@/core/ui/connection/offline-line";
import { closeOverlaysThen } from "@/core/ui/overlay/overlay-history";
import { ThemeLabel } from "@/core/ui/theme/theme-label";
import { ThemeToggle } from "@/core/ui/theme/theme-toggle";

/**
 * Who you are, on one line; `children` (the email, the phone, Edit profile and the photo) opens in a
 * sheet. Closing the sheet with an edit typed asks "Discard changes?" first, as back and Cancel do.
 */
export function ProfileRow({
  photo,
  name,
  role,
  children,
}: {
  /** Drawn on the server (`PersonAvatar` ships no JavaScript). */
  photo: ReactNode;
  name: string;
  role: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const editing = useActiveEditor() !== null;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        data-slot="me-identity"
        aria-label={`Your profile: ${name}, ${role}`}
        className="pressable-row focus-visible:ring-ring flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset"
      >
        {photo}
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-name font-semibold break-words">{name}</span>
          <span className="text-muted-foreground text-(length:--fact-size) leading-(--fact-line) break-words">
            {role}
          </span>
        </span>
        <ChevronRightIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
      </button>
      <ReviewSheet
        open={open}
        onOpenChange={(next) => {
          // As back would take it, its history entry with it.
          const close = () => closeOverlaysThen(() => setOpen(false));
          if (next) setOpen(true);
          else if (askUnsaved(close)) return;
          // An edit with nothing typed has an entry of its own over the sheet's: that one goes first.
          else if (editing) closeOverlaysThen(close);
          else setOpen(false);
        }}
        // Escape is back's twin (§14.3 rule 4): it leaves the edit first, then the sheet.
        onEscapeKeyDown={(event) => {
          if (!editing) return;
          event.preventDefault();
          window.history.back();
        }}
        title="Your profile"
      >
        <div className="flex flex-col gap-3">
          <OfflineLine />
          {children}
        </div>
      </ReviewSheet>
    </>
  );
}

/**
 * The whole line opens the menu, as its neighbours open theirs: the icon's button reaches over it. Pressed, the
 * line tints and the button keeps its size, or it would shrink back to the icon under the finger.
 */
const OVER_THE_LINE =
  "after:absolute after:inset-0 after:content-[''] active:transform-none! active:bg-none! active:after:bg-(--press-tint)";

export function ThemeRow() {
  return (
    <div className="relative">
      <SettingRow
        slot="me-theme"
        title="Theme"
        value={<ThemeLabel />}
        trailing={<ThemeToggle at="me" className={OVER_THE_LINE} />}
      />
    </div>
  );
}

/**
 * "Reload app" (ARCHITECTURE §14.2 i, owner 2026-09-28): the last resort when a screen looks stuck,
 * a full reload. Everyday freshness is pull-to-refresh and refresh on return, which keep what the
 * person was doing; this one starts again from scratch, so it lives here, not on a tab's first
 * screen. Unsaved edits still get the browser's own "Leave site?" (`useLeaveGuard`).
 */
export function ReloadRow() {
  return (
    <SettingRow
      slot="reload-app"
      title="Reload app"
      onOpen={() => window.location.reload()}
      icon={<RotateCwIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />}
    />
  );
}

/**
 * Someone whose tasks you note, update and hand in (ADR-0013): their name, and a tap to call. The name
 * opens the rest: what they do and since when, and the number itself, for a laptop.
 */
export function FreelancerRow({
  name,
  about,
  phone,
  deactivated,
}: {
  name: string;
  /** "Video Editor · since 23 Sep 2026". */
  about: string;
  phone: string | null;
  deactivated: boolean;
}) {
  const [open, setOpen] = useState(false);
  const call = phone ? `tel:${phone.replace(/\s+/g, "")}` : undefined;
  return (
    <>
      <SettingRow
        slot="me-freelancer"
        title={name}
        value={deactivated ? "Deactivated" : undefined}
        onOpen={() => setOpen(true)}
        trailing={
          call ? (
            <a
              href={call}
              aria-label={`Call ${name}`}
              className="pressable-row text-muted-foreground inline-flex size-11 shrink-0 items-center justify-center rounded-lg"
            >
              <PhoneIcon className="size-4" aria-hidden />
            </a>
          ) : null
        }
      />
      <ReviewSheet open={open} onOpenChange={setOpen} title={name}>
        <div className="flex flex-col gap-1" data-slot="me-freelancer-about">
          <p className="text-muted-foreground first-letter:uppercase">{about}</p>
          {call ? (
            <a
              href={call}
              className="pressable-row inline-flex min-h-11 min-w-11 items-center self-start underline underline-offset-4"
            >
              {phone}
            </a>
          ) : null}
          <p className="text-muted-foreground">
            You note, update and hand in their tasks for them.
          </p>
        </div>
      </ReviewSheet>
    </>
  );
}
