import type { Metadata } from "next";

import { checkThenRead } from "@/core/lib/start-early";
import { can } from "@/core/permissions";
import { ListRows } from "@/core/ui/composites/list-row";
import { PageSection, SectionCard } from "@/core/ui/composites/page-section";
import { type ClientBrand, ContactRow, getBrand, readClientOverview } from "@/modules/clients";
import { AddContactDialog } from "@/modules/clients/components/add-contact-dialog";
import { ArchivedContacts } from "@/modules/clients/components/archived-contacts";
import { BrandRecord } from "@/modules/clients/components/brand-record";
import {
  ClientDetails,
  ClientNotes,
  OwnerNotes,
} from "@/modules/clients/components/client-details";
import { AddClientFieldButton } from "@/modules/settings/components/add-client-field-button";

import { assertClientId, loadClient, loadPeople } from "../../client";
import { ABOUT_COLUMNS_CLASS } from "../../shape";

/**
 * The tab names the client, then this view ("Shetty · About · MaxOff"), from `loadClient`.
 * Next resolves metadata on a prefetch too; the layout's header makes this same `cache()`d read
 * on it (it always has), so the title adds no read to a prefetch (P2 item 6).
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { client } = await loadClient((await params).id);
  return { title: `${client.name} · About` };
}

/**
 * **About a client** (3.4, PRODUCT §4.4; the calm Clients, owner 23 Dec 2026): everything there is to
 * look up, in one place and only what is filled in: every contact with Call, what they asked for, the
 * brand, the details with the custom fields and, for the Owner only, his notes (never read for an
 * Admin, PERMISSIONS §2). Each is read first and changed through its own quiet Edit. Two columns from
 * `lg`; on a phone one, in this order.
 */
export default async function ClientAboutPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // Keyed by the client id in the URL: read together with the client (ARCHITECTURE §19). v2.0 X3: the
  // contacts, the Owner's notes and both sets of fields are one read (`client_overview()`).
  assertClientId(id);
  const [{ viewer, client, canEdit }, [people, overview, saved]] = await checkThenRead(
    loadClient(id),
    Promise.all([loadPeople(), readClientOverview(id), getBrand(id)]),
  );
  const { contacts, clientFields, contactFields, ownerNotes } = overview;
  const live = contacts
    .filter((contact) => contact.archivedAt === null)
    .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary));
  const archived = contacts.filter((contact) => contact.archivedAt !== null);
  const brand: ClientBrand = saved ?? {
    clientId: client.id,
    logoFileId: null,
    colors: [],
    fonts: [],
    toneOfVoice: null,
    brandNotes: null,
  };
  return (
    <div className={ABOUT_COLUMNS_CLASS} data-slot="client-about">
      <div className="flex min-w-0 flex-col gap-6">
        <PageSection
          title="Contacts"
          slot="client-contacts"
          action={
            canEdit ? (
              <AddContactDialog
                clientId={client.id}
                clientName={client.name}
                definitions={contactFields}
                members={people.options}
              />
            ) : undefined
          }
          level
        >
          {live.length === 0 ? (
            <SectionCard slot="client-contacts-empty">
              <span className="text-muted-foreground">
                {archived.length === 0
                  ? "No contacts yet. The first one added becomes the primary contact."
                  : "No active contacts. The next one added becomes the primary contact."}
              </span>
            </SectionCard>
          ) : (
            <ListRows label="Contacts" slot="contact-list">
              {live.map((contact) => (
                <ContactRow key={contact.id} contact={contact} number />
              ))}
            </ListRows>
          )}
          {/* Archived contacts wait under the shared collapsed "Archived (n)", as on every list
              with Archive: Restore for whoever edits the client, Delete for the Owner. */}
          <ArchivedContacts
            contacts={archived}
            canRestore={canEdit}
            canDelete={canEdit && viewer.role === "owner"}
          />
        </PageSection>
        <ClientNotes client={client} canEdit={canEdit} />
      </div>
      <div className="flex min-w-0 flex-col gap-6">
        <BrandRecord
          clientId={client.id}
          clientName={client.name}
          brand={brand}
          canEdit={canEdit}
        />
        <ClientDetails
          client={client}
          definitions={clientFields}
          members={people.options}
          canEdit={canEdit}
          addField={
            // Whoever edits this client and defines fields (the Owner, its Admin) adds one
            // here; every client is the Owner's (PERMISSIONS ²). Settings manages them all.
            canEdit && can(viewer.role, "lists.manage") ? (
              <AddClientFieldButton
                client={{ id: client.id, name: client.name }}
                canGlobal={viewer.role === "owner"}
              />
            ) : undefined
          }
        />
        {can(viewer.role, "clients.private_notes") ? (
          <OwnerNotes client={client} notes={ownerNotes} />
        ) : null}
      </div>
    </div>
  );
}
