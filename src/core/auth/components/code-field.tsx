"use client";

import { type Ref, useId } from "react";

import { ErrorText } from "@/core/ui/composites/error-text";
import { Input } from "@/core/ui/primitives/input";

/** The six digits from the authenticator app, in one box: paste and the phone's own autofill work. */
export function CodeField({
  value,
  onChange,
  error,
  ref,
}: {
  value: string;
  onChange: (value: string) => void;
  error?: string | undefined;
  ref?: Ref<HTMLInputElement>;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <Input
        ref={ref}
        name="code"
        aria-label="6-digit code"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        inputMode="numeric"
        autoComplete="one-time-code"
        // Six digits and the space some apps put between them.
        maxLength={7}
        required
        autoFocus
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-12 text-center text-2xl! tracking-[0.35em] tabular-nums"
      />
      {error ? <ErrorText id={`${id}-error`}>{error}</ErrorText> : null}
    </div>
  );
}
