import { PhoneIcon } from "lucide-react";

import { avatarInitials } from "@/core/lib/avatar";
import { RowMark } from "@/core/ui/composites/compact-line";
import { ROW_BUTTON } from "@/core/ui/composites/row-metrics";
import { WorkRow } from "@/core/ui/composites/work-row";
import { Button } from "@/core/ui/primitives/button";

import type { ClientContact } from "../domain/clients";

/**
 * A person at a client (the calm Clients, owner 23 Dec 2026): their initials, the name, what they do
 * and **Call**, one tap. The row opens the contact. The same row on both views: Work shows the primary
 * contact alone (`number` left out: Call is right there), About every one with their number and
 * "Primary" on the main one. No
 * "use client": the page draws it.
 */
export function ContactRow({
  contact,
  number = false,
}: {
  contact: Pick<
    ClientContact,
    "id" | "clientId" | "name" | "designation" | "phone" | "email" | "isPrimary"
  >;
  /** With the phone number (or the email, with none) under the name. */
  number?: boolean;
}) {
  // About lists them all: who the main contact is stands first there.
  const meta = [
    number && contact.isPrimary ? "Primary" : null,
    contact.designation,
    number ? (contact.phone ?? contact.email) : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <WorkRow
      slot="contact-row"
      data={{ "data-contact": contact.id, "data-primary": contact.isPrimary ? "" : undefined }}
      href={`/clients/${contact.clientId}/contacts/${contact.id}`}
      lead={
        <RowMark>
          <span className="text-xs font-medium">{avatarInitials(contact.name)}</span>
        </RowMark>
      }
      title={contact.name}
      meta={meta || undefined}
      chevron={false}
      action={
        contact.phone ? (
          <Button variant="secondary" size="sm" className={ROW_BUTTON} asChild>
            <a
              href={`tel:${contact.phone.replace(/\s+/g, "")}`}
              data-slot="call-contact"
              aria-label={`Call ${contact.name}`}
            >
              <PhoneIcon aria-hidden />
              Call
            </a>
          </Button>
        ) : null
      }
    />
  );
}
