"use client";

import { PlusIcon } from "lucide-react";
import { useRef, useState } from "react";

import { getInBackground } from "@/core/http/background";
import { tapPart } from "@/core/ui/lazy/tap-part";
import { markLive } from "@/core/ui/navigation/attributes";
import { Button } from "@/core/ui/primitives/button";

import type { NewProjectLists, NewProjectProps, ProjectListsState } from "./new-project-dialog";

/** The form (selects, the custom fields) is no part of the page: asked for as the button is reached (§19). */
const NewProjectDialog = tapPart(() =>
  import("./new-project-dialog").then((module) => module.NewProjectDialog),
);

/** How long lists read ahead stay good for the tap that follows. */
const FRESH_MS = 30_000;

/**
 * "New project" on a client's Work (7.3, `projects.manage`): a trigger that opens a form, so neutral
 * solid (the action colour rule); the commit is inside. The dialog is mounted while open, so each
 * opening starts from an empty draft. **What it chooses from is read as the button is reached** (the calm
 * Clients, owner 23 Dec 2026: a pointer over it, a finger or the keyboard on it), beside the form's own
 * code, so the first step's Next is ready: the form is there at once, and Try again reads the
 * lists again with everything typed kept (they live here, the draft in the form). Lists older than
 * half a minute, or that couldn't be read, are read again on the next reach or tap: a pointer that
 * only passed over the button never leaves the form with yesterday's templates.
 */
export function NewProjectButton(props: NewProjectProps) {
  const [open, setOpen] = useState(false);
  const [lists, setLists] = useState<ProjectListsState>("loading");
  // Only the newest read counts: closed and opened again, an old answer never lands late.
  const latest = useRef(0);
  // When they were last asked for: as the pointer or the finger arrives, a moment before the tap.
  const askedAt = useRef<number | null>(null);

  function read() {
    latest.current += 1;
    const ask = latest.current;
    askedAt.current = performance.now();
    setLists("loading");
    void getInBackground<NewProjectLists>("/api/client-work/new-project").then((result) => {
      if (latest.current !== ask) return;
      if (!result.ok) askedAt.current = null;
      setLists(result.ok ? result.data : "failed");
    });
  }

  function prepare() {
    NewProjectDialog.ahead();
    if (askedAt.current !== null && performance.now() - askedAt.current < FRESH_MS) return;
    read();
  }

  return (
    <>
      <Button
        variant="strong"
        data-slot="new-project"
        onPointerEnter={prepare}
        onPointerDown={prepare}
        onFocus={prepare}
        onClick={() => {
          setOpen(true);
          prepare();
        }}
        type="button"
        ref={markLive}
        data-hold-tap="new-project"
      >
        <PlusIcon aria-hidden />
        New project
      </Button>
      {open ? (
        <NewProjectDialog {...props} lists={lists} onRetry={read} onClose={() => setOpen(false)} />
      ) : null}
    </>
  );
}
