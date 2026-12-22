"use client";

import { useEffect, useRef, useState } from "react";

import { droppedFiles } from "@/core/upload/folders";

/** The browser says "still over" several times a second; without a word for this long, they left. */
const LEFT_MS = 700;

/**
 * Files or folders dropped anywhere on the page are added (a laptop): true while some are held over it.
 */
export function useDrop(on: boolean, add: (files: readonly File[]) => void): boolean {
  const [over, setOver] = useState(false);
  const latest = useRef(add);
  useEffect(() => {
    latest.current = add;
  });
  useEffect(() => {
    if (!on) return;
    let left: ReturnType<typeof setTimeout> | null = null;
    const isOver = (now: boolean) => {
      if (left !== null) clearTimeout(left);
      left = now ? setTimeout(() => isOver(false), LEFT_MS) : null;
      setOver(now);
    };
    const carriesFiles = (event: DragEvent) =>
      Array.from(event.dataTransfer?.types ?? []).includes("Files");
    const onOver = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      isOver(true);
    };
    const onDrop = (event: DragEvent) => {
      if (!carriesFiles(event) || !event.dataTransfer || event.defaultPrevented) return;
      event.preventDefault();
      isOver(false);
      void droppedFiles(event.dataTransfer).then((files) => latest.current(files));
    };
    window.addEventListener("dragover", onOver);
    window.addEventListener("drop", onDrop);
    return () => {
      if (left !== null) clearTimeout(left);
      window.removeEventListener("dragover", onOver);
      window.removeEventListener("drop", onDrop);
    };
  }, [on]);
  return over;
}
