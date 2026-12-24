import { BellIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/core/lib/utils";
import { PersonAvatar } from "@/core/ui/composites/person-avatar";
import { openNotificationUrl } from "@/core/ui/navigation/deep-link";

import type { AlertActor } from "../domain/calm-lines";

import { NotificationLink } from "./notification-link";
import { NotificationReadButton } from "./notification-read-button";

/** What both Alerts lists draw alike: what a tap does, whose alert it is, the unread dot, the count. */

/** How many rows load their photo at once; the rest when scrolled to. */
export const EAGER_ROWS = 6;

/**
 * A row with a link opens it through the deep-link entry (`/open?n=<id>`: marked read, the record with its
 * parent list underneath, ARCHITECTURE §14.2 h); a row with nothing to open is read by a tap.
 */
export function AlertTarget({
  id,
  opens,
  runSize,
  unread,
  className,
  children,
}: {
  id: string;
  opens: boolean;
  runSize: number;
  unread: boolean;
  className: string;
  children: ReactNode;
}) {
  if (opens) {
    return (
      <NotificationLink href={openNotificationUrl(id, runSize > 1)} className={className}>
        {children}
      </NotificationLink>
    );
  }
  if (unread) {
    // Once read on the device it stays a button for the moment the page holds it: a second tap writes
    // nothing (the server marks only an unread row).
    return (
      <NotificationReadButton id={id} className={className}>
        {children}
      </NotificationReadButton>
    );
  }
  return <div className={className}>{children}</div>;
}

/**
 * The dot in its slot. Unread is the row's `data-unread` (`group/row`), so the dot follows a read made on
 * the device without the page being drawn again.
 */
export function UnreadDot() {
  return (
    <span className="hidden group-data-[unread]/row:flex">
      <span className="bg-danger size-[7px] rounded-full" aria-hidden />
      <span className="sr-only">Unread: </span>
    </span>
  );
}

/** The run's size: the row opens the record, where every one of them is. */
export function RunCount({ count }: { count: number }) {
  return (
    <span
      data-slot="notification-count"
      className="bg-muted text-foreground inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1.5 text-xs leading-5 font-medium tabular-nums"
    >
      {count}
      <span className="sr-only"> alerts about this</span>
    </span>
  );
}

/**
 * Who caused it (V5b-D): their photo, or their initials, when the viewer's directory names them; a quiet
 * bell for a job's alert and for someone the viewer's directory does not show.
 */
export function ActorFace({
  actor,
  eager,
  className = "",
}: {
  actor: AlertActor;
  eager: boolean;
  className?: string;
}) {
  if (actor?.name) {
    return (
      <PersonAvatar
        person={{ id: actor.id, name: actor.name, avatarFileId: actor.avatarFileId }}
        size={28}
        eager={eager}
        className={className}
      />
    );
  }
  return (
    <span
      data-slot="person-avatar"
      data-size={28}
      data-tone="none"
      aria-hidden
      className={cn("relative inline-grid shrink-0 place-items-center rounded-full", className)}
    >
      <BellIcon className="size-3.5" />
    </span>
  );
}
