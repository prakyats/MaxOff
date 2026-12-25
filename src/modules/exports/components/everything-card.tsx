"use client";

import { CopyIcon, DownloadIcon, Share2Icon } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { toast } from "sonner";

import { postInBackground } from "@/core/http/background";
import { cn } from "@/core/lib/utils";
import { formatDateTime } from "@/core/time";
import { Button } from "@/core/ui/primitives/button";

import { EVERYTHING_COPY, EVERYTHING_MODES, INCLUDES_BY_MODE } from "../domain/copy";
import { type ExportAction, type ExportMode, sizeWords } from "../domain/everything";

/** The device's share support never changes while the page is open. */
function noChange(): () => void {
  return () => undefined;
}

/** What the route returns (`/api/exports/everything`). */
type Built = { text: string; fileName: string; bytes: number; asOf: string };

/**
 * "Everything, for your AI assistant" (master export, advisor-approved plan 3 Dec 2026). Two steps,
 * because a browser lets a page copy or share only straight after a tap: **Build** asks the server
 * for the text (and records the export), then **Copy for AI** (the commit), **Share to…** (where the
 * device can share) and **Download .md** act at once on it. The Full / Since toggle is a view
 * control: it adds no history. Nothing is kept once the page is left.
 */
export function EverythingCard({
  defaultMode,
  lastAt,
}: {
  defaultMode: ExportMode;
  /** The last export's time (an instant), or null. */
  lastAt: string | null;
}) {
  const [mode, setMode] = useState<ExportMode>(defaultMode);
  const [built, setBuilt] = useState<Built | null>(null);
  const [busy, setBusy] = useState(false);
  // The last export recorded in this visit (a copy, share or download), over the page's own read.
  const [recordedAt, setRecordedAt] = useState<string | null>(null);
  // Share to… only where the device can share (a phone); false on the server and before hydration.
  const canShare = useSyncExternalStore(
    noChange,
    () => typeof navigator.share === "function",
    () => false,
  );

  async function build() {
    setBusy(true);
    const result = await postInBackground<Built>("/api/exports/everything", { mode });
    setBusy(false);
    if (!result.ok) {
      toast.error("Could not build the export", { description: "Try again in a moment." });
      return;
    }
    setBuilt(result.data);
  }

  /**
   * The audit (advisor review 3 Dec): what the Owner did with the text, once it left MaxOff. A
   * failed record never undoes the copy; the next one is recorded as usual.
   */
  async function record(action: ExportAction) {
    if (!built) return;
    const result = await postInBackground<{ at: string }>("/api/exports/everything/record", {
      mode,
      action,
      bytes: built.bytes,
    });
    if (result.ok) setRecordedAt(result.data.at);
  }

  async function copy() {
    if (!built) return;
    try {
      await navigator.clipboard.writeText(built.text);
      toast.success("Copied. Paste it into your AI assistant.");
      await record("copy");
    } catch {
      toast.error("Could not copy", { description: "Use Download .md instead." });
    }
  }

  async function share() {
    if (!built) return;
    try {
      await navigator.share({ title: built.fileName, text: built.text });
      await record("share");
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      toast.error("Could not share", { description: "Use Copy for AI instead." });
    }
  }

  function download() {
    if (!built) return;
    const url = URL.createObjectURL(new Blob([built.text], { type: "text/markdown" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = built.fileName;
    link.click();
    URL.revokeObjectURL(url);
    void record("download");
  }

  const last = recordedAt ?? lastAt;

  return (
    <section
      aria-labelledby="everything-title"
      data-slot="everything-card"
      className="border-border bg-card shadow-raised flex min-w-0 flex-col gap-3 rounded-xl border p-4 sm:px-5"
    >
      <div className="flex flex-col gap-0.5">
        <h2 id="everything-title" className="text-base leading-tight font-semibold">
          {EVERYTHING_COPY.title}
        </h2>
        <p className="text-muted-foreground text-sm">{EVERYTHING_COPY.body}</p>
      </div>
      {/* Both modes' words in one grid cell, the other one invisible: the line keeps the taller
          one's height whichever mode is on, so the card (and its trace) never moves with it. */}
      <p className="text-muted-foreground grid text-xs" data-slot="everything-includes">
        {EVERYTHING_MODES.map((choice) => (
          <span
            key={choice.value}
            aria-hidden={choice.value !== mode || undefined}
            className={cn("col-start-1 row-start-1", choice.value !== mode && "invisible")}
          >
            {INCLUDES_BY_MODE[choice.value]}
          </span>
        ))}
      </p>
      <div
        role="radiogroup"
        aria-label="What to include"
        className="bg-muted flex min-w-0 gap-1 rounded-lg p-1"
        data-slot="everything-mode"
      >
        {EVERYTHING_MODES.map((choice) => {
          const on = mode === choice.value;
          return (
            <button
              key={choice.value}
              type="button"
              role="radio"
              aria-checked={on}
              data-choice={choice.value}
              disabled={choice.value === "since_last" && last === null}
              onClick={() => {
                setMode(choice.value);
                setBuilt(null);
              }}
              className={cn(
                "pressable text-muted-foreground focus-visible:ring-ring rounded-segment flex min-h-11 min-w-0 flex-1 items-center justify-center px-2 text-center text-sm font-medium outline-none focus-visible:ring-2 disabled:opacity-50",
                on && "bg-segment text-foreground shadow-sm",
              )}
            >
              {choice.label}
            </button>
          );
        })}
      </div>
      {built ? (
        <div className="flex flex-col gap-3" data-slot="everything-built">
          <p className="text-sm" data-slot="everything-size">
            Ready: {sizeWords(built.text)} · as of {formatDateTime(built.asOf, "EEE d MMM")}
          </p>
          <div className="flex flex-col gap-2 sm:flex-row">
            {/* pending: none: the text is already built; copying is instant, nothing to wait for. */}
            <Button variant="primary" onClick={copy} data-slot="everything-copy">
              <CopyIcon aria-hidden />
              {EVERYTHING_COPY.copy}
            </Button>
            {canShare ? (
              <Button onClick={share} data-slot="everything-share">
                <Share2Icon aria-hidden />
                {EVERYTHING_COPY.share}
              </Button>
            ) : null}
            <Button onClick={download} data-slot="everything-download">
              <DownloadIcon aria-hidden />
              {EVERYTHING_COPY.download}
            </Button>
          </div>
          <Button
            variant="ghost"
            onClick={build}
            pending={busy}
            pendingLabel={EVERYTHING_COPY.building}
            data-slot="everything-again"
          >
            {EVERYTHING_COPY.again}
          </Button>
        </div>
      ) : (
        <Button
          variant="primary"
          onClick={build}
          pending={busy}
          pendingLabel={EVERYTHING_COPY.building}
          data-slot="everything-build"
          // v3.15 O2: a full-width, 44 px solid neutral button (the colour rule: Save/Create/Send).
          // At large system text on a phone the words wrap inside it.
          className="h-auto min-h-11 w-full py-1.5 whitespace-normal"
        >
          <DownloadIcon aria-hidden />
          {EVERYTHING_COPY.build}
        </Button>
      )}
      <p className="text-muted-foreground text-xs" data-slot="everything-last">
        {last ? `Last: ${formatDateTime(last, "EEE d MMM")}` : "No export yet"}
      </p>
    </section>
  );
}
