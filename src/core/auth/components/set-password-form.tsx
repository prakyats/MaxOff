"use client";

import { useActionState } from "react";

import type { Result } from "@/core/errors";
import { FormField } from "@/core/ui/composites/form-field";
import { PasswordInput } from "@/core/ui/composites/password-input";
import { Button } from "@/core/ui/primitives/button";

import { setPassword } from "../actions";
import { PASSWORD_MIN_LENGTH } from "../password-rules";
import { unlessSignedOut } from "../signed-out";

import { FormAlert } from "./form-alert";

/** New password + confirmation for the session a recovery or invite link opened. */
export function SetPasswordForm() {
  const [state, formAction, pending] = useActionState(
    async (previous: Result<never> | null, formData: FormData) =>
      (await unlessSignedOut(
        setPassword({
          password: String(formData.get("password") ?? ""),
          confirm: String(formData.get("confirm") ?? ""),
        }),
      )) ?? previous,
    null,
  );
  const error = state && !state.ok ? state.error : null;
  const fieldErrors = error?.fieldErrors ?? {};

  return (
    <form action={formAction} noValidate className="flex flex-col gap-4">
      {error && !error.fieldErrors ? <FormAlert>{error.message}</FormAlert> : null}
      <FormField
        label="New password"
        hint={`At least ${PASSWORD_MIN_LENGTH} characters. A short sentence works well.`}
        error={fieldErrors.password}
      >
        {(control) => (
          <PasswordInput
            {...control}
            name="password"
            autoComplete="new-password"
            required
            autoFocus
          />
        )}
      </FormField>
      <FormField label="Repeat it" error={fieldErrors.confirm}>
        {(control) => (
          <PasswordInput {...control} name="confirm" autoComplete="new-password" required />
        )}
      </FormField>
      <Button
        variant="primary"
        type="submit"
        className="w-full"
        pending={pending}
        pendingLabel="Saving…"
      >
        Save password and sign in
      </Button>
    </form>
  );
}
