"use client";

import { useActionState, useState } from "react";
import { toast } from "sonner";

import { unlessSignedOut } from "@/core/auth/signed-out";
import type { Result } from "@/core/errors";
import { ErrorText } from "@/core/ui/composites/error-text";
import { FormField } from "@/core/ui/composites/form-field";
import { Button } from "@/core/ui/primitives/button";
import { Input } from "@/core/ui/primitives/input";

import { updateExpensePayDay } from "../actions/claims";
import { PAY_DAY_MAX } from "../domain/schemas";

/**
 * v3.13 Settings → Expenses (owner 8 Dec 2026): the day of the month the Owner reimburses approved
 * claims (1–28, default 1). At 08:00 that day, or on the next working day when it is a day off, the
 * Owner is reminded how many people are owed; never an amount. The page's one solid action stays the
 * receipt amount's Save, so this Save is the neutral secondary one (ADR-0015).
 */
export function PayDayForm({ payDay }: { payDay: number }) {
  // Controlled, so a refused value stays in the field with its message, to be corrected (owner walk,
  // 8 Dec): an uncontrolled field is reset to the saved day after the form's action.
  const [value, setValue] = useState(String(payDay));
  const [state, formAction, pending] = useActionState(
    async (previous: Result<null> | null, formData: FormData) => {
      const text = String(formData.get("payDay") ?? "").trim();
      const value = /^\d{1,2}$/.test(text) ? Number(text) : Number.NaN;
      if (!Number.isInteger(value) || value < 1 || value > PAY_DAY_MAX) {
        return {
          ok: false,
          error: {
            code: "VALIDATION",
            message: "Pick a day from 1 to 28.",
            fieldErrors: { payDay: ["Pick a day from 1 to 28."] },
          },
        } satisfies Result<null>;
      }
      const result = await unlessSignedOut(updateExpensePayDay({ payDay: value }));
      if (!result) return previous;
      if (result.ok) toast.success("Pay day saved");
      return result;
    },
    null,
  );
  const error = state && !state.ok ? state.error : null;

  return (
    <form
      action={formAction}
      noValidate
      className="flex max-w-xl flex-col gap-4"
      data-slot="pay-day-form"
    >
      {error && !error.fieldErrors ? (
        <ErrorText slot="form-alert">{error.message}</ErrorText>
      ) : null}
      <FormField
        label="Pay day: day of the month"
        hint="On this day at 8 am you are reminded who has approved claims to be paid. If it is a day off or a holiday, the reminder comes on the next working day."
        error={error?.fieldErrors?.payDay}
      >
        {(control) => (
          <Input
            {...control}
            name="payDay"
            inputMode="numeric"
            autoComplete="off"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            className="max-w-24"
            required
          />
        )}
      </FormField>
      <div>
        <Button variant="secondary" type="submit" pending={pending} pendingLabel="Saving…">
          Save pay day
        </Button>
      </div>
    </form>
  );
}
