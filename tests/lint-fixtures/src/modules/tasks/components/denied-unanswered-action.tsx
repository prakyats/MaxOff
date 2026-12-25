import { startTransition, useState } from "react";

import { markRead } from "../actions/allowed-mark-read";

type Save = (name: string) => Promise<string>;

/** One error a shape: a lost connection leaves the button waiting, or the tap without a word. */
export function Waits({ id, save }: { id: string; save: Save }) {
  const [pending, setPending] = useState(false);

  // 1. a `pending` of its own around a bare await
  async function read() {
    setPending(true);
    await markRead(id);
    setPending(false);
  }
  // 2. the same around a function handed in
  async function submit() {
    setPending(true);
    await save(id);
    setPending(false);
  }
  // 3. cleared at last, but still not said
  async function tidy() {
    try {
      await markRead(id);
    } finally {
      setPending(false);
    }
  }
  return (
    <>
      <button disabled={pending} onClick={() => void read()} />
      <form onSubmit={() => void submit()} />
      <button onClick={tidy} />
      {/* 4. an element's handler, which waits for nothing */}
      <button onClick={async () => void (await markRead(id))} />
      {/* 5. inside a confirmation that catches, but nobody waits for it: an Undo */}
      <Confirm onConfirm={() => void markRead(id).then(String)} />
      {/* 6. React puts the error screen in the page's place for what a transition throws */}
      <button onClick={() => startTransition(async () => void (await markRead(id)))} />
    </>
  );
}

function Confirm({ onConfirm }: { onConfirm: () => void }) {
  return <button onClick={onConfirm} />;
}
