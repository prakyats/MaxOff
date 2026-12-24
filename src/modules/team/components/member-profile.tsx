"use client";

import { type ReactNode, useState } from "react";

import { ROLE_LABELS } from "@/core/lib/role-labels";
import { EditableRecord, type EditableField } from "@/core/ui/composites/editable-record";

import { updateMember } from "../actions/members";
import { offerableJobTitles, type JobTitleOption } from "../domain/job-titles";
import { INVITABLE_ROLES, NAME_MAX_LENGTH } from "../domain/limits";
import { memberActions, memberEditKey, roleLabel, type TeamMember } from "../domain/members";
import { ClientHandover, type HandoverMove } from "./client-handover";

type Field = "fullName" | "role" | "jobTitleId";

/**
 * A person's details on their page (3.4, owner decision 2026-09-25; one card, owner 23 Dec 2026): what the page
 * says of them (`children`: the photo and the facts, `PersonFacts`) with **Edit** for the Owner beside it,
 * which opens their name, role and job title in the same card through the edit pattern (`EditableRecord`); the
 * header's ⋯ menu opens the same (`memberEditKey`). The confirmation names each change in the person's name ("Ravi's role
 * will change from Staff to Admin"): a role changes what they may do. Everyone else with
 * `team.view` reads the same facts with no Edit. Making an Admin Staff moves their clients first,
 * chosen in the same confirmation (phase 3 review, owner: no client is ever left without an Admin).
 */
export function MemberProfile({
  member,
  viewer,
  jobTitles,
  children,
}: {
  member: TeamMember;
  viewer: { id: string; canManage: boolean };
  jobTitles: readonly JobTitleOption[];
  children: ReactNode;
}) {
  const { edit, editRole } = memberActions(viewer, member);
  const [moves, setMoves] = useState<HandoverMove[] | null>(null);
  const leavesAdmin = (role: string | undefined) =>
    editRole && member.role === "admin" && role !== undefined && role !== "admin";
  const role: EditableField<Field> = editRole
    ? {
        name: "role",
        label: "Role",
        noun: "role",
        value: member.role,
        kind: "select",
        options: INVITABLE_ROLES.map((value) => ({ value, label: ROLE_LABELS[value] })),
      }
    : { name: "role", label: "Role", noun: "role", value: roleLabel(member) };
  const fields: EditableField<Field>[] = [
    {
      name: "fullName",
      label: "Full name",
      noun: "name",
      value: member.fullName,
      input: { autoComplete: "off", maxLength: NAME_MAX_LENGTH, required: true },
    },
    // A role that cannot change (a freelancer's, ADR-0013) is said in the card, never offered as an input.
    ...(edit && !editRole ? [] : [role]),
    {
      name: "jobTitleId",
      label: "Job title",
      noun: "job title",
      value: member.jobTitleId,
      kind: "select",
      // The empty choice reads "None"; with no title the card says "Not added", never "No job
      // title" (owner 2026-10-01).
      noneLabel: "None",
      options: offerableJobTitles(jobTitles, member.jobTitleId).map((title) => ({
        value: title.id,
        label: title.name,
      })),
    },
  ];

  return (
    <EditableRecord<Field>
      title="Profile"
      // The photo and Edit on a phone's first line, the facts under them; all on one line on a laptop.
      summary={(edit) => (
        <div className="flex min-w-0 flex-wrap items-start gap-4 md:flex-nowrap">
          {children}
          {edit ? <div className="ms-auto shrink-0">{edit}</div> : null}
        </div>
      )}
      subject={member.fullName}
      fields={fields}
      canEdit={edit}
      editKey={memberEditKey(member.id)}
      savedMessage="Saved"
      confirmation={(values) =>
        leavesAdmin(values.role)
          ? {
              content: <ClientHandover member={member} onChange={setMoves} />,
              ready: moves !== null,
            }
          : null
      }
      onSave={(values) =>
        updateMember({
          memberId: member.id,
          fullName: values.fullName,
          ...(editRole ? { role: values.role as (typeof INVITABLE_ROLES)[number] } : {}),
          jobTitleId: values.jobTitleId,
          ...(leavesAdmin(values.role) && moves?.length ? { handover: moves } : {}),
        })
      }
    />
  );
}
