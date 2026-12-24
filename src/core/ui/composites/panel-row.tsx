"use client";

import dynamic from "next/dynamic";
import { type ReactNode, useEffect, useState } from "react";

import type { ApprovalWaiting } from "@/core/ui/composites/compact-line";
import { FactRow } from "@/core/ui/composites/fact-row";
import { replaceViewAddress } from "@/core/ui/navigation/view-address";

/** The panel's code arrives on the first tap (ARCHITECTURE §19). */
const ReviewSheet = dynamic(
  () => import("@/core/ui/composites/review-sheet").then((module) => module.ReviewSheet),
  { ssr: false },
);

/**
 * **One line for what used to be a block of the page** (the calm Clients, owner 23 Dec 2026): its name,
 * its one fact and ›; a tap opens the rest in a panel over the page (`ReviewSheet`; back closes it,
 * §14.2 a). A project's Billing ("Not billed") and Details ("Ishaan Rao"). `children` may come from the
 * server: they are drawn when the panel opens, and drawn again in it when the page's data changes.
 *
 * `anchor`: the page's address may ask for this panel ("…#project-billing", where the Revenue page's
 * lines and the "not priced" notice lead). It is this row's id, opens the panel on arrival, and
 * leaves the address when the panel closes, so a reload does not open it again.
 */
export function PanelRow({
  slot,
  title,
  fact,
  alert,
  about,
  anchor,
  children,
}: {
  slot: string;
  /** The row's name and the panel's title. */
  title: string;
  fact?: string | undefined;
  alert?: ApprovalWaiting | null | undefined;
  /** Whose it is, under the panel's title ("Monthly reels"). */
  about: string;
  anchor?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  // Mounted on the first opening and kept, so its closing stays animated.
  const [used, setUsed] = useState(false);
  const show = () => {
    setUsed(true);
    setOpen(true);
  };

  useEffect(() => {
    if (!anchor || window.location.hash !== `#${anchor}`) return;
    const frame = requestAnimationFrame(show);
    return () => cancelAnimationFrame(frame);
  }, [anchor]);

  return (
    <>
      <FactRow
        slot={slot}
        {...(anchor ? { id: anchor } : {})}
        title={title}
        fact={fact}
        alert={alert}
        onOpen={show}
        holdTap={`panel:${slot}`}
      />
      {used ? (
        <ReviewSheet
          open={open}
          onOpenChange={(next) => {
            setOpen(next);
            if (!next && anchor && window.location.hash === `#${anchor}`) {
              replaceViewAddress(`${window.location.pathname}${window.location.search}`);
            }
          }}
          title={title}
          description={about}
        >
          {children}
        </ReviewSheet>
      ) : null}
    </>
  );
}
