"use client";

import { CheckIcon, CopyIcon } from "lucide-react";
import Link from "next/link";
import { type FormEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";

import type { ResultError } from "@/core/errors";
import { ActionStatus } from "@/core/ui/action/action-status";
import { useAction } from "@/core/ui/action/use-action";
import { Button } from "@/core/ui/primitives/button";

import { logout } from "../actions";
import { ME_PATH, SET_PASSWORD_PATH, SIGN_IN_SETTINGS_PATH } from "../second-step-paths";
import { keyInFours } from "../second-step";
import {
  type SecondStepSetup,
  startSecondStepSetup,
  verifySecondStep,
} from "../second-step-actions";

import { CodeField } from "./code-field";
import { FormAlert } from "./form-alert";

function Step({ n, children }: { n: number; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span
        aria-hidden
        className="bg-muted text-muted-foreground flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-medium"
      >
        {n}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-3 text-sm">{children}</div>
    </li>
  );
}

/** The key, to paste into the app or to keep. Shown once it is asked for, so it can be typed or written down. */
function TheKey({ secret, shown = false }: { secret: string; shown?: boolean }) {
  const [asked, setAsked] = useState(shown);
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col items-stretch gap-2 md:items-start">
      <Button
        type="button"
        variant="secondary"
        data-slot="second-step-copy"
        onClick={async () => {
          setAsked(true);
          setCopied(
            await navigator.clipboard.writeText(secret).then(
              () => true,
              () => false,
            ),
          );
        }}
      >
        {copied ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
        {copied ? "Copied" : "Copy the key"}
      </Button>
      {asked ? (
        <code
          data-slot="second-step-key"
          className="text-muted-foreground font-mono text-sm break-words select-all"
        >
          {keyInFours(secret)}
        </code>
      ) : null}
    </div>
  );
}

/**
 * Step 1 of the set-up: a laptop shows a picture to scan, a phone opens the app itself. `onRetry` when no
 * key came: the way on is where the key would be.
 */
function AddToTheApp({
  setup,
  owner,
  onRetry,
}: {
  setup: SecondStepSetup | null;
  owner: boolean;
  onRetry: (() => void) | null;
}) {
  const [cannotScan, setCannotScan] = useState(false);
  const tryAgain = onRetry ? (
    <Button type="button" variant="secondary" data-slot="second-step-retry" onClick={onRetry}>
      Try again
    </Button>
  ) : null;
  return (
    <>
      <p className="pt-0.5">
        <span className="hidden md:inline">Scan this with Google Authenticator.</span>
        <span className="md:hidden">Add MaxOff to Google Authenticator.</span>
      </p>
      <div className="hidden flex-col items-start gap-3 md:flex">
        {setup ? (
          // eslint-disable-next-line @next/next/no-img-element -- a generated data: URL, nothing to optimise
          <img
            src={setup.qrCode}
            alt="QR code for your authenticator app"
            width={176}
            height={176}
            className="bg-qr-surface rounded-md p-2"
          />
        ) : (
          (tryAgain ?? <div aria-hidden className="bg-muted size-44 rounded-md" />)
        )}
        {owner || cannotScan ? (
          setup ? (
            <TheKey secret={setup.secret} shown={cannotScan} />
          ) : null
        ) : (
          <button
            type="button"
            className="text-muted-foreground pressable underline underline-offset-4"
            onClick={() => setCannotScan(true)}
          >
            Can&apos;t scan it?
          </button>
        )}
      </div>
      <div className="flex flex-col gap-2 md:hidden">
        {setup ? (
          <>
            <Button asChild variant="secondary" data-slot="second-step-open">
              <a href={setup.uri}>Open the app</a>
            </Button>
            <TheKey secret={setup.secret} />
          </>
        ) : (
          (tryAgain ?? (
            <Button type="button" variant="secondary" disabled>
              Open the app
            </Button>
          ))
        )}
      </div>
      {owner ? <p className="text-muted-foreground">Keep the key. A lost phone needs it.</p> : null}
    </>
  );
}

/**
 * The code at sign-in, and setting the authenticator app up (v7.5, ADR-0019): as few words as say what
 * to do. `why` is what the code is for: a sign-in that owes it, somebody turning two-step sign-in on (the
 * Owner from Settings, an Admin from Me: "Not now" goes back there), or a new password for somebody who has
 * an app set up.
 * On success the action redirects, so only a refusal ever comes back.
 */
export function SecondStepForm({
  mode,
  why,
  owner,
  next,
}: {
  mode: "verify" | "setup";
  why: "sign-in" | "turn-on" | "password";
  /** The Owner has nobody to reset it for them: they keep the key. */
  owner: boolean;
  next?: string | undefined;
}) {
  const [code, setCode] = useState("");
  const [setup, setSetup] = useState<SecondStepSetup | null>(null);
  const [noKey, setNoKey] = useState(false);
  const [error, setError] = useState<ResultError | null>(null);
  const [lost, setLost] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const lostId = useId();

  const start = useAction(async () => {
    const result = await startSecondStepSetup();
    setNoKey(!result.ok);
    if (result.ok) setSetup(result.data);
    else setError(result.error);
  });
  const startSetup = start.run;
  const verify = useAction(async () => {
    const result = await verifySecondStep({
      code,
      ...(setup ? { setupId: setup.id } : {}),
      ...(next ? { next } : {}),
      ...(why === "turn-on" ? { turnOn: true } : {}),
      ...(why === "sign-in" ? { signIn: true } : {}),
    });
    if (result.ok) return;
    setError(result.error);
    setCode("");
    field.current?.focus();
    // Their key is no longer in use: the new one is on the screen as they read it.
    if (mode === "setup" && result.error.code === "CONFLICT") startSetup();
  });
  const leave = useAction(async () => {
    await logout();
  });

  useEffect(() => {
    if (mode === "setup") startSetup();
  }, [mode, startSetup]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    verify.run();
  }

  const codeField = (
    <CodeField ref={field} value={code} onChange={setCode} error={error?.fieldErrors?.code?.[0]} />
  );

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <h1 className="text-lg font-semibold tracking-tight">
        {mode === "setup" ? "Set up two-step sign-in" : "Enter your code"}
      </h1>
      {error && !error.fieldErrors ? <FormAlert>{error.message}</FormAlert> : null}
      {mode === "setup" ? (
        <ol className="flex flex-col gap-5">
          <Step n={1}>
            <AddToTheApp
              setup={setup}
              owner={owner}
              onRetry={
                noKey && !start.pending
                  ? () => {
                      setError(null);
                      startSetup();
                    }
                  : null
              }
            />
          </Step>
          <Step n={2}>
            <p className="pt-0.5">Enter the 6 digits it shows.</p>
            {codeField}
          </Step>
        </ol>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="text-muted-foreground -mt-4 text-sm">From your authenticator app.</p>
          {codeField}
        </div>
      )}
      <ActionStatus action={start.failed || start.slow ? start : leave.failed ? leave : verify} />
      <div className="flex flex-col gap-1">
        <Button
          variant="primary"
          type="submit"
          className="w-full"
          pending={verify.pending}
          pendingLabel="Checking…"
        >
          {mode === "setup" || why === "turn-on" ? "Turn on" : "Continue"}
        </Button>
        {mode === "verify" ? (
          <Button
            type="button"
            variant="ghost"
            className="w-full"
            aria-expanded={lost}
            aria-controls={lost ? lostId : undefined}
            data-slot="second-step-lost"
            onClick={() => setLost((shown) => !shown)}
          >
            Lost your phone?
          </Button>
        ) : null}
        {lost ? (
          <p
            id={lostId}
            data-slot="second-step-lost-help"
            className="bg-muted/60 rounded-lg px-3 py-2.5 text-sm"
          >
            {owner
              ? "Add the key you kept to your new phone, then enter its code. No key, or somebody may have the phone? One step in Supabase lets you in: MaxOff's two-step sign-in runbook."
              : next === SET_PASSWORD_PATH
                ? // The reset ends the session their link opened, and they still have no password.
                  "Ask the Owner to reset it. Then ask for a new link."
                : "Ask the Owner to reset it. Then turn it on again in Me."}
          </p>
        ) : null}
        {why === "turn-on" ? (
          // Replace: this screen is a one-time step and never stays under Settings or Me (§14.2 e).
          <Button asChild variant="ghost" className="w-full">
            <Link href={owner ? SIGN_IN_SETTINGS_PATH : ME_PATH} replace>
              Not now
            </Link>
          </Button>
        ) : (
          <Button
            type="button"
            variant="ghost"
            className="w-full"
            pending={leave.pending}
            pendingLabel="Signing out…"
            onClick={() => leave.run()}
          >
            Sign out
          </Button>
        )}
      </div>
    </form>
  );
}
