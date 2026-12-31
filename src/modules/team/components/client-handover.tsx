"use client";

import { Loader2Icon } from "lucide-react";
import { useEffect, useId, useMemo, useState } from "react";

import { getInBackground } from "@/core/http/background";
import { ErrorText } from "@/core/ui/composites/error-text";
import { Button } from "@/core/ui/primitives/button";
import { Label } from "@/core/ui/primitives/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/core/ui/primitives/select";

import type { ClientHandoverData } from "../actions/background";

import { CouldNotLoad } from "./could-not-load";
import { useKeptChoice } from "./kept-choices";

export type HandoverMove = { clientId: string; adminId: string };

function clientCount(count: number): string {
  return count === 1 ? "1 client" : `${count} clients`;
}

/**
 * "Move Ravi's 3 clients to: [Admin ▾]" inside the Owner's demotion or deactivation (phase 3
 * review, owner: no client is ever left without an Admin). The Owner himself is a choice too
 * (v3.0.1, "‹Name› (Owner)"). One pick for all, or one per client.
 * Reports the moves through `onChange`: `[]` when the person runs no client, `null` while the
 * list loads or any client has no new Admin yet, so the dialog's commit waits.
 */
export function ClientHandover({
  member,
  onChange,
  keep,
  onRetry,
}: {
  member: { id: string; fullName: string };
  onChange: (moves: HandoverMove[] | null) => void;
  /** Keeps the choices under this name while the window is away (`kept-choices.ts`). */
  keep?: string;
  /** "Try again" reads the list again in place; without it the window is closed and opened. */
  onRetry?: () => void;
}) {
  const [data, setData] = useState<ClientHandoverData | null>(null);
  const [failed, setFailed] = useState(false);
  const [all, setAll] = useKeptChoice(keep, "clients", "");
  const [perClient, setPerClient] = useKeptChoice(keep, "clients-each", false);
  const [picks, setPicks] = useKeptChoice<Record<string, string>>(keep, "clients-picks", {});
  const allId = useId();

  useEffect(() => {
    let live = true;
    // A plain request, never a server action (ARCHITECTURE §4.4): an effect sends it.
    void getInBackground<ClientHandoverData>("/api/team/client-handover", {
      member: member.id,
    }).then((result) => {
      if (!live) return;
      if (result.ok) setData(result.data);
      else setFailed(true);
    });
    return () => {
      live = false;
    };
  }, [member.id]);

  const moves = useMemo<HandoverMove[] | null>(() => {
    if (!data) return null;
    const chosen = data.clients.map((client) => ({
      clientId: client.id,
      adminId: (perClient ? picks[client.id] : undefined) || all,
    }));
    // A choice kept while the window was away counts only while that person can still take them.
    const offered = new Set(data.admins.map((admin) => admin.id));
    return chosen.every((move) => offered.has(move.adminId)) ? chosen : null;
  }, [data, perClient, picks, all]);

  // `moves` changes only when a pick does; the parent passes a state setter, so this runs once
  // per real change.
  useEffect(() => {
    onChange(moves);
  }, [moves, onChange]);

  if (failed) {
    return onRetry ? (
      <CouldNotLoad what={`${member.fullName}'s clients`} onRetry={onRetry} />
    ) : (
      <ErrorText>
        Couldn&apos;t load {member.fullName}&apos;s clients. Close and try again.
      </ErrorText>
    );
  }
  if (!data) {
    return (
      <p
        className="text-muted-foreground flex min-h-11 items-center gap-2 text-sm"
        data-slot="client-handover-loading"
      >
        <Loader2Icon className="size-4 animate-spin" aria-hidden />
        Checking {member.fullName}&apos;s clients…
      </p>
    );
  }
  if (data.clients.length === 0) return null;

  const count = clientCount(data.clients.length);
  if (data.admins.length === 0) {
    return (
      <ErrorText>
        {member.fullName} runs {count} and there is no one else to take{" "}
        {data.clients.length === 1 ? "it" : "them"}. Make someone an Admin first.
      </ErrorText>
    );
  }

  // Somebody chosen before who can't take them any more reads as not chosen.
  const shown = (id: string) => (data.admins.some((admin) => admin.id === id) ? id : "");
  const adminItems = data.admins.map((admin) => (
    <SelectItem key={admin.id} value={admin.id}>
      {admin.name}
    </SelectItem>
  ));

  return (
    <div className="flex flex-col gap-3 rounded-md border p-3" data-slot="client-handover">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={allId}>
          Move {member.fullName}&apos;s {count} to
        </Label>
        <Select value={shown(all)} onValueChange={setAll}>
          <SelectTrigger id={allId} className="w-full">
            <SelectValue
              placeholder={
                data.clients.length === 1 ? "Choose who runs it" : "Choose who runs them"
              }
            />
          </SelectTrigger>
          <SelectContent>{adminItems}</SelectContent>
        </Select>
      </div>
      {data.clients.length > 1 ? (
        <Button
          type="button"
          variant="ghost"
          className="self-start"
          onClick={() => setPerClient(!perClient)}
          aria-expanded={perClient}
        >
          {perClient ? "One choice for all" : "Choose per client"}
        </Button>
      ) : null}
      {perClient ? (
        <ul className="flex flex-col gap-2" data-slot="client-handover-list">
          {data.clients.map((client) => (
            <li key={client.id} className="flex flex-col gap-1.5">
              <Label htmlFor={`${allId}-${client.id}`}>
                {client.name}
                {client.state ? (
                  <span className="text-muted-foreground font-normal"> · {client.state}</span>
                ) : null}
              </Label>
              <Select
                value={shown(picks[client.id] || all)}
                onValueChange={(next) => setPicks({ ...picks, [client.id]: next })}
              >
                <SelectTrigger id={`${allId}-${client.id}`} className="w-full">
                  <SelectValue placeholder="Choose who runs this client" />
                </SelectTrigger>
                <SelectContent>{adminItems}</SelectContent>
              </Select>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
