/**
 * Where a task's files go in the studio Drive (v4.0; ADR-0010): `Clients / ‹client› / ‹YYYY-MM›
 * / ‹DD - task›`, or `Internal / ‹YYYY-MM› / ‹DD - task›` for a task with no client (PRODUCT
 * §4.10). The task folder starts with the IST day it was first made (owner, 10 Dec 2026: the
 * month folder already holds the year and month); made once, it is never renamed for the date.
 * MaxOff names every folder; nobody types a path. Each step is cached by what it stands for
 * (the client's and the task's ids, the month), never by its name, so a renamed client keeps
 * its one folder.
 */
export type FolderKind = "root" | "clients" | "internal" | "client" | "month" | "task";

export type FolderStep = {
  kind: FolderKind;
  name: string;
  clientId: string | null;
  month: string | null;
  taskId: string | null;
};

export type TaskFolderInput = {
  client: { id: string; name: string } | null;
  /** `YYYY-MM-DD`, today in IST (`todayIST`): picks the month folder and the task folder's day. */
  today: string;
  task: { id: string; title: string };
};

/** MaxOff's own top folder in the connected Drive, made on connect. */
export const ROOT_FOLDER = "MaxOff";
export const CLIENTS_FOLDER = "Clients";
export const INTERNAL_FOLDER = "Internal";
/** Drive allows long names; a folder name this long is unreadable in Drive's own lists. */
export const FOLDER_NAME_MAX = 120;

export function folderName(text: string): string {
  // One line, no slashes (they read as paths in Drive's breadcrumbs), no runs of spaces.
  const clean = text
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/[\\/]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
  const name =
    clean.length > FOLDER_NAME_MAX ? `${clean.slice(0, FOLDER_NAME_MAX - 1).trimEnd()}…` : clean;
  return name === "" ? "Untitled" : name;
}

export function isMonth(month: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(month);
}

function isDay(date: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(date);
}

/** The task folder's name: the day it is made, then the cleaned title ("10 - Brand reel"); the cap covers the whole name. */
export function taskFolderName(today: string, title: string): string {
  return folderName(`${today.slice(8, 10)} - ${folderName(title)}`);
}

export function taskFolderPath(input: TaskFolderInput): FolderStep[] {
  if (!isDay(input.today)) throw new Error(`Not a date: ${input.today}`);
  const month = input.today.slice(0, 7);
  const clientId = input.client?.id ?? null;
  const top: FolderStep[] = input.client
    ? [
        { kind: "clients", name: CLIENTS_FOLDER, clientId: null, month: null, taskId: null },
        {
          kind: "client",
          name: folderName(input.client.name),
          clientId,
          month: null,
          taskId: null,
        },
      ]
    : [{ kind: "internal", name: INTERNAL_FOLDER, clientId: null, month: null, taskId: null }];
  return [
    ...top,
    { kind: "month", name: month, clientId, month, taskId: null },
    // Keyed by the task alone: filed once, it stays in the month and keeps the day it was first
    // made in (Q2; owner, 10 Dec 2026), so a later day never renames it.
    {
      kind: "task",
      name: taskFolderName(input.today, input.task.title),
      clientId: null,
      month: null,
      taskId: input.task.id,
    },
  ];
}
