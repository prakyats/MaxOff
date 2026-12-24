import { useState } from "react";

import { markRead } from "../actions/allowed-mark-read";

declare function useAction(fn: (id: string) => Promise<unknown>): { run: (id: string) => void };
declare function useWork(): { run: (work: () => Promise<unknown>) => void };
declare function answered<T>(call: () => Promise<T>): Promise<T>;
declare function Confirm(props: { onConfirm: () => unknown; ops?: object }): null;

type Save = (name: string) => Promise<string>;

/** Every way a lost connection is caught. */
export function Waits({ id, save }: { id: string; save: Save }) {
  const [said, setSaid] = useState("");
  const action = useAction(async (name) => setSaid(await markRead(name)));
  const named = useAction(read);
  const work = useWork();

  // Run by `useAction` above, by name.
  async function read(name: string) {
    await markRead(name);
  }
  // Through a helper of this file, which answers.
  async function send(call: () => Promise<string>) {
    setSaid(await answered(call));
  }
  async function tried() {
    try {
      await save(id);
    } catch {
      setSaid("Couldn't reach MaxOff.");
    }
  }
  // Declared here, run by the confirmation.
  const remove = async () => {
    await markRead(id);
  };
  return (
    <>
      <button onClick={() => action.run(id)} />
      <button onClick={() => named.run(id)} />
      <button onClick={() => work.run(() => markRead(id))} />
      <button onClick={() => void answered(() => markRead(id)).then(setSaid)} />
      <button onClick={() => void send(() => markRead(id))} />
      <button onClick={() => void tried()} />
      <button onClick={() => void markRead(id).catch(() => setSaid("lost"))} />
      <button onClick={() => void save(id).then(setSaid, () => setSaid("lost"))} />
      <Confirm onConfirm={remove} />
      <Confirm onConfirm={async () => setSaid(await markRead(id))} />
      <Confirm onConfirm={() => null} ops={{ rename: (name: string) => markRead(name) }} />
      {said}
    </>
  );
}
