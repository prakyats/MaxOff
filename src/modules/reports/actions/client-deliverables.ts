"use server";

import { z } from "zod";

import { action, ok, type Result } from "@/core/errors";
import { can } from "@/core/permissions";
import { assertPermission } from "@/core/permissions/server";
import { isISODate } from "@/core/time";

import { getMyClientSummary } from "../data/admin-reports";
import { getClientSummary } from "../data/owner-reports";
import type { ClientSummary } from "../domain/owner-reports";

/**
 * The Owner's client deliverable summary for another period (owner 30 Nov 2026; v3.9): the
 * section's month arrows and Custom range read here instead of navigating, so the client's page never
 * reloads under it. zod → `assertPermission` (`reports.all`, or since v3.14 `reports.scoped` for an
 * Admin's own clients) → the read (the database refuses anyone else too, and any period over 366
 * days). Read only: nothing to revalidate.
 */
const isoDate = z.string().refine(isISODate, "Choose a date.");
const schema = z
  .object({ clientId: z.uuid(), from: isoDate, to: isoDate, prevFrom: isoDate, prevTo: isoDate })
  .refine((input) => input.from <= input.to && input.prevFrom <= input.prevTo, "Choose a period.");

export type ReadClientDeliverablesInput = z.input<typeof schema>;

export const readClientDeliverables = action(
  async (input: ReadClientDeliverablesInput): Promise<Result<ClientSummary | null>> => {
    const data = schema.parse(input);
    const viewer = await assertPermission(["reports.all", "reports.scoped"]);
    // v3.14: an Admin reads only the clients they run (`report_my_client_board`).
    const read = can(viewer.role, "reports.all") ? getClientSummary : getMyClientSummary;
    return ok(await read(data.clientId, data.from, data.to, data.prevFrom, data.prevTo));
  },
);
