"use client";

import { useActionState, useState } from "react";
import { toast } from "sonner";

import { unlessSignedOut } from "@/core/auth/signed-out";
import type { Result } from "@/core/errors";
import { FormField } from "@/core/ui/composites/form-field";
import { StickyActions } from "@/core/ui/composites/sticky-actions";
import { Button } from "@/core/ui/primitives/button";
import { Input } from "@/core/ui/primitives/input";

import { updateCompany } from "../actions/settings";
import type { Company } from "../domain/settings";
import { FormError } from "./form-error";

/** Company name and timezone (PRODUCT §4.16). The logo joins in 3.3. */
export function CompanyForm({ company }: { company: Company }) {
  // Controlled, so what was typed stays in the field when it wasn't saved: an uncontrolled one goes
  // back to the saved name after the form's action.
  const [name, setName] = useState(company.name);
  const [state, formAction, pending] = useActionState(
    async (previous: Result<null> | null, formData: FormData) => {
      const result = await unlessSignedOut(
        updateCompany({ name: String(formData.get("name") ?? "") }),
      );
      if (!result) return previous;
      if (result.ok) toast.success("Company profile saved");
      return result;
    },
    null,
  );
  const error = state && !state.ok ? state.error : null;

  return (
    <form action={formAction} noValidate className="flex max-w-md flex-col gap-4">
      <FormError error={error} />
      <FormField label="Company name" error={error?.fieldErrors?.name}>
        {(control) => (
          <Input
            {...control}
            name="name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoComplete="organization"
            required
          />
        )}
      </FormField>
      <FormField
        label="Timezone"
        hint="MaxOff runs on IST everywhere: attendance days, deadlines and reports all use it."
      >
        {(control) => <Input {...control} value={company.timezone} readOnly disabled />}
      </FormField>
      <StickyActions>
        <Button variant="primary" type="submit" pending={pending} pendingLabel="Saving…">
          Save company
        </Button>
      </StickyActions>
    </form>
  );
}
