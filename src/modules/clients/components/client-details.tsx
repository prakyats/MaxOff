"use client";

import type { ReactNode } from "react";

import { customFieldsExtra } from "@/core/custom-fields/components/custom-fields-extra";
import type { MemberOption } from "@/core/custom-fields/components/custom-fields-form";
import {
  CustomFieldCells,
  CustomFieldsView,
} from "@/core/custom-fields/components/custom-fields-view";
import { describeValue, type FieldDefinition } from "@/core/custom-fields";
import {
  EditableRecord,
  type EditableField,
  RECORD_CELL,
  RecordCells,
} from "@/core/ui/composites/editable-record";

import { updateClient, updateOwnerNotes } from "../actions/clients";
import { type Client, clientEditKey } from "../domain/clients";
import {
  CLIENT_ADDRESS_MAX,
  CLIENT_CITY_MAX,
  CLIENT_LEGAL_NAME_MAX,
  CLIENT_NAME_MAX,
  CLIENT_OWNER_NOTES_MAX,
  CLIENT_PHONE_MAX,
  CLIENT_TEXT_MAX,
  CLIENT_URL_MAX,
} from "../domain/limits";

import { LabelledText } from "./labelled-text";

type DetailField =
  "name" | "legalName" | "gstin" | "phone" | "email" | "website" | "driveUrl" | "address" | "city";

type NotesField = "requirements" | "notes";

/**
 * What About says, in this order: the name is the page's title, and the Drive folder a row of its own
 * on Work. Edit holds them all, in the form's own order.
 */
const SHOWN: readonly DetailField[] = [
  "website",
  "city",
  "legalName",
  "gstin",
  "phone",
  "email",
  "address",
];

/**
 * A client's details (3.4, PRODUCT §4.4) through the edit pattern: read-only first, Edit for
 * the Owner and the client's Admin (`clients.edit_assigned`), or from the header's ⋯ (Edit
 * details). The client's custom fields are part of the same record, so a required one is checked
 * when this form is saved (WORKFLOWS §4a). Paused and Inactive clients stay editable (kickoff 3).
 * **Only what is filled in** shows, two to a line (the calm Clients, owner 23 Dec 2026), and the empty
 * ones are one line, "Add details · 3 not added" (21 Oct 2026); Edit shows every field. `addField` (composed by the page, from `modules/settings`) closes the edit form's
 * fields.
 */
export function ClientDetails({
  client,
  definitions,
  members,
  canEdit,
  addField,
}: {
  client: Client;
  definitions: readonly FieldDefinition[];
  members: readonly MemberOption[];
  canEdit: boolean;
  /** "Add a field for this client", shown at the bottom of the edit form only. */
  addField?: ReactNode;
}) {
  const fields: EditableField<DetailField>[] = [
    {
      name: "name",
      label: "Name",
      noun: "name",
      value: client.name,
      input: { maxLength: CLIENT_NAME_MAX, required: true, autoComplete: "off" },
    },
    {
      name: "legalName",
      label: "Legal or business name",
      noun: "legal name",
      value: client.legalName,
      input: { maxLength: CLIENT_LEGAL_NAME_MAX, autoComplete: "off" },
    },
    {
      name: "gstin",
      label: "GSTIN",
      noun: "GSTIN",
      value: client.gstin,
      hint: "15 characters, e.g. 29ABCDE1234F1Z5.",
      input: { maxLength: 15, autoComplete: "off" },
    },
    {
      name: "phone",
      label: "Phone",
      noun: "phone",
      value: client.phone,
      display: "tel",
      input: { type: "tel", inputMode: "tel", maxLength: CLIENT_PHONE_MAX, autoComplete: "off" },
    },
    {
      name: "email",
      label: "Email",
      noun: "email",
      value: client.email,
      display: "email",
      input: { type: "email", inputMode: "email", maxLength: 254, autoComplete: "off" },
    },
    {
      name: "website",
      label: "Website",
      noun: "website",
      value: client.website,
      display: "link",
      input: {
        type: "url",
        inputMode: "url",
        maxLength: CLIENT_URL_MAX,
        placeholder: "https://",
      },
    },
    {
      name: "driveUrl",
      label: "Google Drive folder",
      noun: "Drive link",
      value: client.driveUrl,
      display: "link",
      hint: "The client's asset folder, a full https:// link.",
      input: {
        type: "url",
        inputMode: "url",
        maxLength: CLIENT_URL_MAX,
        placeholder: "https://drive.google.com/…",
      },
    },
    {
      name: "address",
      label: "Address",
      noun: "address",
      value: client.address,
      kind: "textarea",
      display: "multiline",
      rows: 3,
      input: { maxLength: CLIENT_ADDRESS_MAX },
    },
    {
      name: "city",
      label: "City",
      noun: "city",
      value: client.city,
      input: { maxLength: CLIENT_CITY_MAX, autoComplete: "off" },
    },
  ];

  const custom = customFieldsExtra({
    definitions,
    values: client.customFields,
    subject: client.name,
    members,
  }) ?? {
    value: client.customFields,
    changes: () => [],
    edit: () => null,
    read: () => null,
  };
  const shown = SHOWN.flatMap((name) =>
    fields.filter((field) => field.name === name && field.value),
  );
  const filled = definitions.filter(
    (definition) => describeValue(definition, client.customFields[definition.key]) !== null,
  );

  return (
    <EditableRecord<DetailField, Record<string, unknown>>
      look="section"
      slot="client-details"
      title="Details"
      subject={client.name}
      empty={shown.length + filled.length === 0 ? "No details yet." : undefined}
      // The Drive folder is Work's own row; its field counts here, where it is added.
      missing={
        fields.filter((field) => !field.value).length +
        definitions.filter((definition) => definition.archivedAt === null).length -
        filled.filter((definition) => definition.archivedAt === null).length
      }
      read={
        <>
          {/* The archived ones that still hold a value stay under their own heading (kickoff 3). */}
          <RecordCells fields={shown}>
            <CustomFieldCells
              definitions={filled}
              values={client.customFields}
              cellClassName={RECORD_CELL}
            />
          </RecordCells>
          <CustomFieldsView
            definitions={definitions}
            values={client.customFields}
            archivedOnly
            className="mt-4"
          />
        </>
      }
      fields={fields}
      extra={
        addField
          ? {
              ...custom,
              edit: (props) => (
                <>
                  {custom.edit(props)}
                  {addField}
                </>
              ),
            }
          : custom
      }
      canEdit={canEdit}
      editKey={clientEditKey(client.id)}
      savedMessage="Details saved"
      onSave={(values, customFields) =>
        updateClient({ clientId: client.id, ...values, customFields })
      }
    />
  );
}

/**
 * What the client asked for: the requirements, then the notes, quieter; long text, so their own record
 * (3.4; the calm Clients, owner 23 Dec 2026).
 */
export function ClientNotes({ client, canEdit }: { client: Client; canEdit: boolean }) {
  const fields: EditableField<NotesField>[] = [
    {
      name: "requirements",
      label: "Requirements",
      noun: "requirements",
      value: client.requirements,
      kind: "textarea",
      display: "multiline",
      rows: 4,
      input: { maxLength: CLIENT_TEXT_MAX },
    },
    {
      name: "notes",
      label: "Notes",
      noun: "notes",
      value: client.notes,
      kind: "textarea",
      display: "multiline",
      rows: 4,
      input: { maxLength: CLIENT_TEXT_MAX },
    },
  ];
  return (
    <EditableRecord<NotesField>
      look="section"
      slot="client-asked"
      title="What they asked for"
      subject={client.name}
      fields={fields}
      canEdit={canEdit}
      empty={client.requirements || client.notes ? undefined : "Nothing noted yet."}
      missing={[client.requirements, client.notes].filter((value) => !value).length}
      read={
        <div className="flex flex-col gap-3">
          <LabelledText
            slot="client-requirements"
            label="Requirements"
            text={client.requirements}
          />
          <LabelledText slot="client-notes" label="Notes" text={client.notes} />
        </div>
      }
      savedMessage="Saved"
      onSave={(values) => updateClient({ clientId: client.id, ...values })}
    />
  );
}

/**
 * The Owner's private notes (`client_private`, `clients.private_notes`): never in an Admin's
 * payload, since the page reads them only for the Owner (PERMISSIONS §2).
 */
export function OwnerNotes({ client, notes }: { client: Client; notes: string | null }) {
  return (
    <EditableRecord<"ownerNotes">
      look="section"
      slot="client-own-notes"
      title="Your notes"
      subject={client.name}
      empty={notes ? undefined : "Only you see these."}
      read={<p className="break-words whitespace-pre-wrap">{notes}</p>}
      fields={[
        {
          name: "ownerNotes",
          label: "Only you see these",
          noun: "Owner's notes",
          value: notes,
          kind: "textarea",
          display: "multiline",
          rows: 4,
          input: { maxLength: CLIENT_OWNER_NOTES_MAX },
        },
      ]}
      savedMessage="Notes saved"
      onSave={(values) => updateOwnerNotes({ clientId: client.id, ownerNotes: values.ownerNotes })}
    />
  );
}
