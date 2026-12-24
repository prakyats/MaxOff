"use client";

import { PlusIcon } from "lucide-react";
import { useState } from "react";

import {
  CustomFieldsForm,
  type CustomFieldValues,
  type MemberOption,
} from "@/core/custom-fields/components/custom-fields-form";
import type { FieldDefinition } from "@/core/custom-fields";
import type { ResultError } from "@/core/errors";
import { ActionStatus } from "@/core/ui/action/action-status";
import { useAction } from "@/core/ui/action/use-action";
import { useRequestKey } from "@/core/ui/action/use-request-key";
import { DiscardDraft, useDraftGuard } from "@/core/ui/composites/draft-guard";
import { ErrorText } from "@/core/ui/composites/error-text";
import { FormField } from "@/core/ui/composites/form-field";
import { Button } from "@/core/ui/primitives/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/core/ui/primitives/dialog";
import { Input } from "@/core/ui/primitives/input";
import { describeError, toastResult } from "@/core/ui/toast";

import { createContact } from "../actions/clients";
import { CLIENT_PHONE_MAX, CONTACT_DESIGNATION_MAX, CONTACT_NAME_MAX } from "../domain/limits";

type Draft = { name: string; designation: string; email: string; phone: string };
const EMPTY: Draft = { name: "", designation: "", email: "", phone: "" };

/**
 * **"+ Add"** beside a client's Contacts on About (3.4; the calm Clients, owner 23 Dec 2026): name
 * (required), designation, email, phone and the contact custom fields. The first live contact becomes
 * the primary one by trigger (kickoff 3 decision 4). A bottom sheet on a phone; its one solid button
 * adds the contact, and the sheet closes back to About, which now lists them.
 */
export function AddContactDialog({
  clientId,
  clientName,
  definitions,
  members,
}: {
  clientId: string;
  clientName: string;
  definitions: readonly FieldDefinition[];
  members: readonly MemberOption[];
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [customFields, setCustomFields] = useState<CustomFieldValues>({});
  const [error, setError] = useState<ResultError | null>(null);
  // One per opening of the dialog (v7.0 unit 2): a Retry is never a second contact.
  const { key: requestKey } = useRequestKey(open);
  const action = useAction(
    async () => {
      const result = await createContact({ clientId, ...draft, customFields, requestKey });
      if (result.ok) {
        toastResult(result, { success: `${result.data.name} added` });
        // Closed directly: the guard ignores a close while the action is still pending.
        setOpen(false);
        reset();
      } else {
        setError(result.error);
      }
      return result;
    },
    { resetKey: open, creates: true, keyed: true },
  );
  const { pending } = action;

  function reset() {
    setDraft(EMPTY);
    setCustomFields({});
    setError(null);
  }

  const guard = useDraftGuard({
    busy: pending,
    unanswered: action.unanswered,
    close: () => {
      setOpen(false);
      reset();
    },
  });

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    action.run();
  }

  const fieldErrors = error?.fieldErrors ?? {};
  const summary = error && !error.fieldErrors ? describeError(error) : null;
  const set = (key: keyof Draft) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setDraft({ ...draft, [key]: event.target.value });

  return (
    <>
      <Dialog
        open={open}
        asking={guard.asking}
        onOpenChange={(next) => (next ? setOpen(true) : guard.requestClose())}
      >
        <DialogTrigger asChild>
          <Button variant="ghost" size="sm" data-slot="add-contact" aria-label="Add a contact">
            <PlusIcon aria-hidden />
            Add
          </Button>
        </DialogTrigger>
        <DialogContent {...guard.fields}>
          <form onSubmit={submit} noValidate className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>Add a contact</DialogTitle>
              <DialogDescription>Someone at {clientName} the team talks to.</DialogDescription>
            </DialogHeader>
            {summary ? (
              <ErrorText slot="form-alert">{summary.description ?? summary.title}</ErrorText>
            ) : null}
            <FormField label="Name" error={fieldErrors.name}>
              {(control) => (
                <Input
                  {...control}
                  name="name"
                  value={draft.name}
                  maxLength={CONTACT_NAME_MAX}
                  autoComplete="off"
                  onChange={set("name")}
                  required
                  autoFocus
                />
              )}
            </FormField>
            <FormField label="Designation" error={fieldErrors.designation}>
              {(control) => (
                <Input
                  {...control}
                  name="designation"
                  value={draft.designation}
                  maxLength={CONTACT_DESIGNATION_MAX}
                  autoComplete="off"
                  onChange={set("designation")}
                />
              )}
            </FormField>
            <FormField label="Email" error={fieldErrors.email}>
              {(control) => (
                <Input
                  {...control}
                  name="email"
                  type="email"
                  inputMode="email"
                  value={draft.email}
                  autoComplete="off"
                  onChange={set("email")}
                />
              )}
            </FormField>
            <FormField label="Phone" error={fieldErrors.phone}>
              {(control) => (
                <Input
                  {...control}
                  name="phone"
                  type="tel"
                  inputMode="tel"
                  value={draft.phone}
                  maxLength={CLIENT_PHONE_MAX}
                  autoComplete="off"
                  onChange={set("phone")}
                />
              )}
            </FormField>
            <CustomFieldsForm
              definitions={definitions}
              values={customFields}
              onChange={setCustomFields}
              errors={fieldErrors}
              members={members}
              disabled={pending}
            />
            <ActionStatus action={action} />
            <DialogFooter>
              <Button
                type="button"
                variant="secondary"
                onClick={guard.requestClose}
                disabled={pending}
                data-dismiss=""
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                type="submit"
                pending={pending}
                pendingLabel="Adding contact…"
              >
                Add contact
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <DiscardDraft guard={guard} what="contact" />
    </>
  );
}
