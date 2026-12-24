import { unstable_rethrow } from "next/navigation";
import { ZodError } from "zod";

import { captureException, flushCaptured } from "@/core/observability/capture";

import { AppError, type FieldErrors } from "./app-error";
import { isAuthError, mapAuthError } from "./auth";
import { DB_TIMEOUT_MESSAGE, isDbTimeout } from "./db-timeout";
import { isPostgresError, mapPostgresError } from "./postgres";
import { noteRefusal } from "./refusals";
import { type Result, failFrom } from "./result";

function zodFieldErrors(error: ZodError): FieldErrors {
  const fieldErrors: FieldErrors = {};
  for (const issue of error.issues) {
    // Root-level issues (e.g. a refine on the whole object) go under `_form`.
    const field = issue.path.length > 0 ? issue.path.map(String).join(".") : "_form";
    (fieldErrors[field] ??= []).push(issue.message);
  }
  return fieldErrors;
}

/**
 * Turns anything thrown into an `AppError`.
 * - `AppError` passes through.
 * - `ZodError` → `VALIDATION` with per-field messages.
 * - Supabase Auth errors → mapped codes (see `auth.ts`), checked before the Postgres shape
 *   because an `AuthError` also carries `code` + `message`.
 * - Postgres / PostgREST errors → mapped codes (see `postgres.ts`).
 * - Everything else → `INTERNAL`, keeping the original as `cause` for logs.
 */
export function toAppError(error: unknown): AppError {
  if (AppError.is(error)) return error;
  if (error instanceof ZodError) {
    return new AppError("VALIDATION", undefined, {
      fieldErrors: zodFieldErrors(error),
      cause: error,
    });
  }
  if (isAuthError(error)) return mapAuthError(error);
  // v7.0 unit 2: the database did not answer in 10 s (`core/db/timeout.ts`).
  if (isDbTimeout(error)) return new AppError("INTERNAL", DB_TIMEOUT_MESSAGE, { cause: error });
  if (isPostgresError(error)) return mapPostgresError(error);
  return new AppError("INTERNAL", undefined, { cause: error });
}

/**
 * The failing step and the database's error code, for the INTERNAL log line: an error a data
 * layer threw as `new Error("<step>: <message>")`, or a Postgres error's `code`. Never the
 * message itself past the step name: a PostgREST message can quote the failing row (§18.2).
 */
function stepOf(cause: unknown): string {
  if (!cause || typeof cause !== "object") return "";
  const parts: string[] = [];
  const message = (cause as { message?: unknown }).message;
  const step =
    typeof message === "string" ? /^([a-z_][a-z0-9_.]{1,60}):/i.exec(message)?.[1] : undefined;
  if (step) parts.push(`step ${step}`);
  const code = (cause as { code?: unknown }).code;
  if (typeof code === "string" && /^[A-Z0-9]{5}$/.test(code)) parts.push(`pg ${code}`);
  return parts.length > 0 ? ` [${parts.join(", ")}]` : "";
}

export type ActionFn<Args extends unknown[], T> = (...args: Args) => Promise<Result<T>>;

/**
 * Wraps a server action (ARCHITECTURE §4.2) so it always resolves to a
 * `Result` and never throws a raw error to the UI. Next.js's own control-flow
 * throws (`redirect()`, `notFound()`) are re-thrown untouched.
 *
 * A FORBIDDEN is counted against the signed-in member first (v7.5 Q6, `refusals.ts`), unless the app
 * sent the call by itself (`byItself`, `core/http/background-route.ts`): the count is of what a person opens
 * or taps, and files still waiting when somebody is taken off a task would each add one.
 *
 * An unexpected error (INTERNAL) is reported to Sentry through the scrubber and the log line
 * carries only the code and the Sentry event id. The raw cause never reaches Workers Logs:
 * a PostgREST error can quote the failing row (ARCHITECTURE §18.2). In `next dev`, where the
 * SDK is off and the console is the developer's own terminal, the cause is printed as well.
 */
export function action<Args extends unknown[], T>(
  fn: ActionFn<Args, T>,
  { byItself = false }: { byItself?: boolean } = {},
): ActionFn<Args, T> {
  return async (...args: Args): Promise<Result<T>> => {
    try {
      return await fn(...args);
    } catch (error) {
      unstable_rethrow(error);
      const appError = toAppError(error);
      if (appError.code === "FORBIDDEN" && !byItself) await noteRefusal();
      if (appError.code === "INTERNAL") {
        const eventId = captureException(appError.cause ?? appError);
        console.error(`[action] INTERNAL (sentry event ${eventId})${stepOf(appError.cause)}`);
        await flushCaptured();
        if (process.env.NODE_ENV === "development") console.error(appError.cause ?? appError);
      }
      return failFrom(appError);
    }
  };
}
