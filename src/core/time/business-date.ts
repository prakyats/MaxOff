import { type ISODate, isISODate } from "./ist";

/**
 * The years MaxOff's own business dates may be in (v7.5; DATA-MODEL §0 "Limits on write"): the day of a
 * leave, an attendance, a task, a project, a cycle, a deliverable, a bill, an expense, a comp leave or a
 * holiday. The database refuses any other (`app.write_dates`); the forms say so first, beside the field,
 * with what was typed still in it. How far ahead or back a date may be inside them is each form's own rule.
 * **Never for a custom field's date:** a client's founding day can be older.
 */
export const BUSINESS_DATE_FIRST: ISODate = "2000-01-01";
export const BUSINESS_DATE_LAST: ISODate = "2100-01-01";
export const CHECK_THE_YEAR = "Check the year.";

/** A year past 9999: as a date box answers it (`20266-12-22`), or JavaScript (`+020266-12-22T…`). */
const LONG_YEAR = /^[+-]?\d{5,}-\d{2}-\d{2}/;

/** What to say about a value that is no date at all: its year is too long, or there is none. */
export function notADate(value: string, missing: string): string {
  return LONG_YEAR.test(value) ? CHECK_THE_YEAR : missing;
}

/** What to say about a date typed in a form: null when it is fine, `missing` when there is none. */
export function businessDateProblem(value: string, missing: string): string | null {
  if (!isISODate(value)) return notADate(value, missing);
  return value < BUSINESS_DATE_FIRST || value > BUSINESS_DATE_LAST ? CHECK_THE_YEAR : null;
}
