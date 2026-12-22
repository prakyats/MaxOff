/**
 * The files of a drop, its folders opened: a browser hands a dropped folder over as one entry, not as
 * its files. Each file keeps its path from the dropped folder down as `maxoffPath`
 * ("Day 1/Cam B/clip.mp4"), as a picked folder's files carry `webkitRelativePath`.
 *
 * Call it inside the drop's own event: the entries are read from `data` before the first wait, and the
 * browser empties `data` once the event ends.
 */
export async function droppedFiles(
  data: DataTransfer,
  onFound: (count: number) => void = () => undefined,
): Promise<File[]> {
  const entries = [...data.items]
    .map((item) => (item.kind === "file" ? item.webkitGetAsEntry?.() : null))
    .filter((entry): entry is FileSystemEntry => Boolean(entry));
  if (entries.length === 0) return [...data.files];
  const out: File[] = [];
  const walk = async (entry: FileSystemEntry, folder: string): Promise<void> => {
    if (entry.isFile) {
      const file = await new Promise<File>((resolve, reject) =>
        (entry as FileSystemFileEntry).file(resolve, reject),
      ).catch(() => null);
      if (file) {
        Object.defineProperty(file, "maxoffPath", {
          value: folder ? `${folder}/${file.name}` : file.name,
        });
        out.push(file);
        // Told at most every 50 files: a 5,000-file folder doesn't repaint 5,000 times.
        if (out.length % 50 === 0) onFound(out.length);
      }
      return;
    }
    if (entry.isDirectory) {
      const reader = (entry as FileSystemDirectoryEntry).createReader();
      const path = folder ? `${folder}/${entry.name}` : entry.name;
      for (;;) {
        const batch = await new Promise<FileSystemEntry[]>((resolve) =>
          reader.readEntries(resolve, () => resolve([])),
        );
        if (batch.length === 0) break;
        for (const child of batch) await walk(child, path);
      }
    }
  };
  for (const entry of entries) await walk(entry, "");
  return out;
}

/** Where a chosen or dropped file sat: "Day 1/Cam B/clip.mp4", or its own name for a loose file. */
export function pathOfFile(file: File): string {
  const path = file as File & { webkitRelativePath?: string; maxoffPath?: string };
  return path.maxoffPath || path.webkitRelativePath || file.name;
}

/** Folders a footage folder never needs (owner, 10 Dec 2026), in any letter case. */
const SYSTEM_FOLDERS = new Set(["__macosx", "node_modules"]);
/** Files a computer leaves in folders (owner, 10 Dec 2026), in any letter case. */
const SYSTEM_FILES = new Set(["thumbs.db", "desktop.ini"]);

/**
 * Whether a file inside a chosen FOLDER is a hidden or system file, left out by default
 * (owner, 10 Dec 2026): any part of its path starting with "." (.git, .DS_Store, ._clip.mov,
 * .Spotlight-V100…), __MACOSX, node_modules, Thumbs.db or desktop.ini. A file picked on its own
 * (no folder in its path) is never left out. `path` is the folder path and name, "Shoot/.git/HEAD".
 */
export function hiddenInFolder(path: string): boolean {
  const parts = path.split("/").filter((part) => part !== "");
  if (parts.length < 2) return false;
  return parts.some(
    (part, index) =>
      part.startsWith(".") ||
      SYSTEM_FOLDERS.has(part.toLowerCase()) ||
      (index === parts.length - 1 && SYSTEM_FILES.has(part.toLowerCase())),
  );
}
