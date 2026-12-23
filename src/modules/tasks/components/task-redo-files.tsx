"use client";

import { useId } from "react";

import { Checkbox } from "@/core/ui/primitives/checkbox";
import { Label } from "@/core/ui/primitives/label";

/**
 * One handed-in file the reviewer can tick to redo: its id, its name in Drive (whose it is before the name of
 * one that came by link) and the folder it came in: two cameras name their files alike.
 */
export type RedoChoice = { id: string; name: string; folder: string | null };

/**
 * Request changes, the files to redo (v5.0, owner 18 Dec 2026): the latest handed-in version's
 * files in Drive, each a 44 px row with a checkbox; none ticked is fine ("add one more photo").
 * The ticked files are named in the reason ("Redo: v1 - photo3.jpg") and, once the next version
 * is handed in, move into the task folder's "Earlier versions". Drawn inside the Request changes
 * sheet, above the reason (the sheet is the layer: back closes it).
 */
export function TaskRedoFiles({
  files,
  ticked,
  onTickedChange,
}: {
  files: readonly RedoChoice[];
  ticked: ReadonlySet<string>;
  onTickedChange: (next: Set<string>) => void;
}) {
  const id = useId();
  if (files.length === 0) return null;
  return (
    <fieldset className="flex min-w-0 flex-col gap-1" data-slot="task-redo-files">
      <legend id={`${id}-legend`} className="mb-1 text-sm font-medium">
        Which files need redoing?
      </legend>
      <p className="text-muted-foreground mb-1 text-xs">
        Tick none if something new is needed instead.
      </p>
      <ul
        // Five rows and a half: a longer list is cut through a name, so it is seen to go on.
        className="flex max-h-60.5 min-w-0 flex-col overflow-y-auto"
        aria-labelledby={`${id}-legend`}
      >
        {files.map((file) => (
          <li key={file.id} className="min-w-0">
            <Label className="flex min-h-11 min-w-0 cursor-pointer items-center gap-3 font-normal">
              <Checkbox
                checked={ticked.has(file.id)}
                onCheckedChange={(checked) => {
                  const next = new Set(ticked);
                  if (checked === true) next.add(file.id);
                  else next.delete(file.id);
                  onTickedChange(next);
                }}
                data-slot="task-redo-file"
              />
              <span className="flex min-w-0 flex-col [overflow-wrap:anywhere]">
                <span className="text-sm">{file.name}</span>
                {file.folder ? (
                  <span className="text-muted-foreground text-xs">{file.folder}</span>
                ) : null}
              </span>
            </Label>
          </li>
        ))}
      </ul>
    </fieldset>
  );
}
