import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { ListRowActions } from "./list-rows";

const labels = (html: string) =>
  [...html.matchAll(/<button[^>]*>/g)]
    .filter(([tag]) => !tag.includes('aria-hidden="true"'))
    .map(([tag]) => /aria-label="([^"]*)"/.exec(tag)?.[1]);

const row = (props: Partial<Parameters<typeof ListRowActions>[0]>) =>
  renderToStaticMarkup(<ListRowActions name="Editor" kind="Job title" slot="actions" {...props} />);

describe("ListRowActions (the calm rows, owner 23 Dec 2026)", () => {
  it("opens from the row itself, which the keyboard and a screen reader meet once and first", () => {
    const html = row({
      edit: { label: "Rename", onSelect: vi.fn() },
      move: { onMove: vi.fn(), first: true, last: false },
      onArchive: vi.fn(),
    });
    expect(labels(html)).toEqual([
      "Rename Editor",
      "Move Editor up",
      "Move Editor down",
      "Archive Editor",
      "Actions for Editor",
    ]);
    expect(html).toContain('data-slot="row-open"');
    expect(html).toContain('data-slot="row-sign"');
  });

  it("has the Owner's Delete only when it is given", () => {
    const edit = { label: "Edit" as const, onSelect: vi.fn() };
    expect(labels(row({ edit, onArchive: vi.fn() }))).not.toContain("Delete Editor");
    expect(labels(row({ edit, onArchive: vi.fn(), onDelete: vi.fn() }))).toContain("Delete Editor");
  });

  it("opens nothing for whoever may not change the row: its Preview alone", () => {
    const html = row({ preview: { title: "See it", onSelect: vi.fn() } });
    expect(labels(html)).toEqual(["Preview Editor"]);
    expect(html).not.toContain("row-open");
    expect(html).not.toContain("row-sign");
  });

  it("an archived row keeps its controls in view and opens nothing", () => {
    const html = row({ onRestore: vi.fn(), onDelete: vi.fn() });
    expect(labels(html)).toEqual(["Restore Editor", "Delete Editor", "Actions for Editor"]);
    expect(html).not.toContain("row-open");
    expect(html).not.toContain("row-sign");
    expect(html).not.toContain("pointing:opacity-0");
  });
});
