"use client";

import { useId, useState } from "react";

import { Button } from "@/core/ui/primitives/button";

import { lostPhoneText } from "../second-step";

/** "Lost your phone?", wherever a code is asked for: what to do then, folded away until it is asked for. */
export function LostPhone({
  owner,
  forPassword = false,
}: {
  owner: boolean;
  forPassword?: boolean;
}) {
  const [shown, setShown] = useState(false);
  const id = useId();
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        className="w-full"
        aria-expanded={shown}
        aria-controls={shown ? id : undefined}
        data-slot="second-step-lost"
        onClick={() => setShown((was) => !was)}
      >
        Lost your phone?
      </Button>
      {shown ? (
        <p
          id={id}
          data-slot="second-step-lost-help"
          className="bg-muted/60 rounded-lg px-3 py-2.5 text-sm"
        >
          {lostPhoneText({ owner, forPassword })}
        </p>
      ) : null}
    </>
  );
}
