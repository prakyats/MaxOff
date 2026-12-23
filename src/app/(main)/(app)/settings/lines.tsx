import "server-only";

import { readDriveEnv } from "@/core/drive/env";
import { cn } from "@/core/lib/utils";
import { operationalWarning } from "@/core/notifications/env";
import { captureException } from "@/core/observability/capture";
import { todayIST } from "@/core/time";
import { ErrorText } from "@/core/ui/composites/error-text";
import { TryAgain } from "@/core/ui/composites/try-again";
import type { SettingsSection } from "@/core/ui/shell/nav";
import type { ShellRole } from "@/core/ui/shell/viewer";
import type { readSettingsOverview } from "@/modules/settings";

import { settingsLines, type SettingsLine } from "./line-words";

/** Each section's line by its key; null when the read failed. */
export type Lines = Promise<Readonly<Record<string, SettingsLine>> | null>;

/**
 * The words of the page's one read, for the role. A read that fails is reported once and stays in the
 * lines: the names and their links are the page (`SettingLine`, `LinesLost`).
 */
export function linesFrom(
  overview: ReturnType<typeof readSettingsOverview>,
  role: ShellRole,
): Lines {
  const owner = role === "owner";
  return overview
    .then((facts) =>
      settingsLines(facts, {
        today: todayIST(),
        owner,
        // The Owner's page alone says it, and only names it (never a value).
        notSetUp: owner && operationalWarning() !== null,
        drive: readDriveEnv(),
      }),
    )
    .catch((error: unknown) => {
      captureException(error);
      return null;
    });
}

/** One 20 px line whose last words go out of sight whole when there is no room for them, never cut short. */
const FITS_CLASS = "flex h-5 flex-wrap overflow-hidden";

/**
 * One section's line: what is set now, amber when somebody must act. Without its fact (the read failed,
 * or a section that has none) it says what the section holds, as it did before.
 */
export async function SettingLine({ lines, section }: { lines: Lines; section: SettingsSection }) {
  const line = (await lines)?.[section.key];
  if (!line) return section.description;
  return (
    <span
      data-slot="settings-value"
      data-needs={line.needs ? "" : undefined}
      className={cn(line.needs && "text-attention", line.more ? FITS_CLASS : "block truncate")}
    >
      {line.more ? (
        <>
          <span className="max-w-full truncate">{line.text}</span>
          <span className="whitespace-pre">{line.more}</span>
        </>
      ) : (
        line.text
      )}
    </span>
  );
}

/** Under the lists, only when the read failed: that alone, with a way to ask again. */
export async function LinesLost({ lines }: { lines: Lines }) {
  if ((await lines) !== null) return null;
  return (
    <div
      data-slot="settings-lines-lost"
      className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 px-1"
    >
      <ErrorText slot="settings-lines-lost-text">
        Couldn&apos;t load what is set now. Everything still opens.
      </ErrorText>
      <TryAgain slot="settings-lines-retry" />
    </div>
  );
}
